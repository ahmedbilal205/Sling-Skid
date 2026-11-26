"""Rebuild recorded Sling Skid audio. Requires numpy and FFmpeg (or imageio-ffmpeg).
No sound synthesis and no network access. Source inventory: art/audio/sources.json.
"""
from pathlib import Path
import hashlib,json,os,shutil,subprocess,wave
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
SOURCES=json.loads((ROOT/'art/audio/sources.json').read_text())
DEST=ROOT/'assets/audio'; RATE=44100
FFMPEG=os.environ.get('FFMPEG') or shutil.which('ffmpeg')
if not FFMPEG:
    import imageio_ffmpeg
    FFMPEG=imageio_ffmpeg.get_ffmpeg_exe()
metadata={}; used={}; cache={}
MUSIC_BPM=110
MUSIC_SOURCE_BPM=106
MUSIC_LOOP_SECONDS=64*60/MUSIC_BPM
MUSIC_TAIL=.18
def load(id,seconds=None,start=0,filters='',pitch=1,stereo=False):
    source=SOURCES[id]; path=ROOT/'art/audio'/source['file']
    if hashlib.sha256(path.read_bytes()).hexdigest()!=source['sha256']:raise ValueError('Changed source: '+id)
    channels=2 if stereo else 1
    args=[FFMPEG,'-v','error','-i',str(path),'-ss',str(start)]
    if seconds is not None:args+=['-t',str(seconds)]
    chain=[]
    if pitch!=1:chain += [f'asetrate={48000*pitch}',f'aresample={RATE}'] # All input first resampled below.
    chain=['aresample=48000']+chain
    if filters:chain.append(filters)
    args+=['-af',','.join(chain),'-ar',str(RATE),'-ac',str(channels),'-f','f32le','-']
    raw=subprocess.run(args,check=True,capture_output=True).stdout
    x=np.frombuffer(raw,dtype='<f4').copy().reshape(-1,channels)
    used[id]=True
    return x

def level(x,rms=.16,peak=.72):
    x=x-np.mean(x,axis=0)
    gain=min(rms/max(float(np.sqrt(np.mean(x*x))),1e-9),peak/max(float(np.max(np.abs(x))),1e-9))
    return x*gain

def fade(x,attack=.003,release=.025):
    x=x.copy();a=min(int(attack*RATE),len(x));b=min(int(release*RATE),len(x))
    if a:x[:a]*=np.linspace(0,1,a)[:,None]
    if b:x[-b:]*=np.linspace(1,0,b)[:,None]
    return x

def trim(x,seconds):
    energy=np.max(np.abs(x),axis=1);idx=np.flatnonzero(energy>max(float(energy.max())*.025,.00002))
    if len(idx):x=x[max(0,int(idx[0])-88):]
    length=round(seconds*RATE)
    return np.pad(x[:length],((0,max(0,length-len(x))),(0,0)))

def loop(x,overlap=.12):
    n=min(round(overlap*RATE),len(x)//4);r=np.linspace(0,1,n)[:,None]
    return np.concatenate([x[n:-n],x[-n:]*(1-r)+x[:n]*r])

def mix(parts,seconds):
    out=np.zeros((round(seconds*RATE),1),dtype=np.float32)
    for x,offset,gain in parts:
        at=round(offset*RATE);n=min(len(x),len(out)-at)
        if n>0:out[at:at+n]+=x[:n]*gain
    return out

def tempo(x,ratio):
    """Time stretch a downloaded recording while retaining its musical pitch."""
    raw=subprocess.run([FFMPEG,'-v','error','-f','f32le','-ar',str(RATE),'-ac',str(x.shape[1]),'-i','-',
                        '-af',f'atempo={ratio}','-f','f32le','-'],input=x.astype('<f4').tobytes(),capture_output=True,check=True).stdout
    return np.frombuffer(raw,dtype='<f4').copy().reshape(-1,x.shape[1])

def save(id,x,isloop=False,music=False):
    x=np.clip(x,-.92,.92); filename=id+('.m4a' if music else '.wav')
    path=DEST/(id+('.tmp.m4a' if music else '.tmp.wav'))
    if music:
        subprocess.run([FFMPEG,'-v','error','-y','-f','f32le','-ar',str(RATE),'-ac','2','-i','-',
                        '-c:a','aac','-b:a','160k','-movflags','+faststart',str(path)],input=x.astype('<f4').tobytes(),check=True)
    else:
        with wave.open(str(path),'wb') as w:
            w.setnchannels(x.shape[1]);w.setsampwidth(2);w.setframerate(RATE);w.writeframes((x*32767).astype('<i2').tobytes())
    path.replace(DEST/filename)  # Never expose a partial file to Metro while editing.
    metadata[id]={'filename':filename,'duration':round(len(x)/RATE,6),'loop':isloop,'peakDb':round(float(20*np.log10(np.max(np.abs(x))+1e-9)),2)}
    print(id,metadata[id]['duration'],'s')

DEST.mkdir(parents=True,exist_ok=True)
for id,source,start in [('engineLow','idle',2),('engineMid','mid',3),('engineHigh','high',2)]:
    save(id,level(loop(load(source,4.12,start,'highpass=f=65,lowpass=f=4200')),rms=.2),True)
skid=level(load('skid',filters='highpass=f=320,lowpass=f=3600'),rms=.16)
# Longer genuine tire recording. Warm friction and restrained upper strain occupy
# different bands; the older Koenig recording is only used for short bite/grip.
save('tireScrub',level(loop(load('skidLong',filters='highpass=f=220,lowpass=f=3400,equalizer=f=1600:t=q:w=.8:g=2',pitch=.86),.12),rms=.19,peak=.68),True)
save('tireSqueal',level(loop(load('skidLong',filters='highpass=f=900,lowpass=f=3600,equalizer=f=2400:t=q:w=1.3:g=-4',pitch=.94),.08),rms=.125,peak=.58),True)
save('tireBite',fade(level(trim(skid,.18),rms=.14,peak=.6),.008,.10))
save('tireGrip',fade(level(trim(load('skid',.2,.42,'highpass=f=480,lowpass=f=2900',pitch=.92),.2),rms=.12,peak=.52),.006,.14))
save('road',level(loop(load('road',6.12,2,'highpass=f=450,lowpass=f=4800')),rms=.16),True)
save('ambience',level(loop(load('birds',10.12,2,'highpass=f=350,lowpass=f=6000')),rms=.12),True)
creaks=[fade(level(trim(load('spring'+str(i),filters='highpass=f=280,lowpass=f=2200',pitch=.83+i*.04),.48),rms=.1,peak=.45),.04,.24) for i in range(3)]
save('tension',mix([(creaks[0],.1,.7),(creaks[1],1.17,.48),(creaks[2],2.43,.62)],3.8),True)
for i in range(3):
    metal=level(trim(load('metal'+str(i)),.2))
    recoil=level(trim(load('spring'+str(i),filters='highpass=f=200,lowpass=f=5500',pitch=1.18),.32))
    save('attach'+str(i),fade(level(mix([(metal,0,1),(recoil,0,.22)],.2)),release=.035))
    save('release'+str(i),fade(level(mix([(recoil,0,.85),(metal,0,.22)],.32)),release=.09))
    # Real car-panel body plus a separate recorded collision crunch. Keep the
    # impact dense through its first 150 ms rather than a click with empty tail.
    body=load('carBody'+str(i),filters='highpass=f=65,lowpass=f=1800,acompressor=threshold=.08:ratio=3:attack=2:release=90:makeup=2',pitch=.82+i*.025)
    onset=max(0,int(np.argmax(np.abs(body)))-round(.012*RATE))
    body=fade(level(trim(body[onset:],.48),rms=.22,peak=.7),.001,.16)
    trunk=fade(level(trim(load('carTrunk',filters='highpass=f=60,lowpass=f=1000',pitch=.86),.5),rms=.18,peak=.6),.003,.2)
    crunch=fade(level(trim(load('collision',filters='highpass=f=220,lowpass=f=5800,volume=.35,acompressor=threshold=.08:ratio=4:attack=1:release=70:makeup=2.5',pitch=.90+i*.04),.65),rms=.16,peak=.64),.002,.2)
    crash=mix([(body,0,1),(trunk,.012,.38),(crunch,.008,.75)],.8)
    save('crash'+str(i),fade(level(crash,rms=.19,peak=.78),attack=.001,release=.17))
pluck=level(trim(load('pluck'),.18))
bright=level(trim(load('pluck',pitch=1.5),.18))
ready=level(trim(load('ready'),.18))
tick=level(trim(load('metal1',filters='highpass=f=650,lowpass=f=4200',pitch=1.1),.07),rms=.16,peak=.65)
# A low latch and a spring settling distinguish charge from the high alignment ticks.
latch=fade(level(trim(load('metal0',filters='highpass=f=285,lowpass=f=1950',pitch=.88),.11),rms=.17,peak=.64),.0015,.049)
settle=fade(level(trim(load('spring1',filters='highpass=f=250,lowpass=f=1800',pitch=.94),.10),rms=.13,peak=.44),.004,.066)
save('charged',fade(level(mix([(latch,0,1),(settle,.01,.50)],.13),rms=.18,peak=.67),.0015,.035))
save('releaseReady',fade(level(mix([(tick,0,.72),(tick,.083,1)],.18),rms=.16,peak=.67),release=.025))
save('perfect',fade(level(mix([(creaks[1],0,.32),(tick,0,.75)],.38),rms=.1,peak=.52),release=.16))
wind=level(load('wind',.6,3,'highpass=f=350,lowpass=f=8000',pitch=2),rms=.16)
wind=trim(wind,.6)*np.sin(np.linspace(0,np.pi,len(trim(wind,.6))))[:,None]
boost=level(trim(load('high',.6,2,'highpass=f=180,lowpass=f=2800',pitch=1.28),.6))
save('burst',fade(level(mix([(wind,0,1),(boost,0,.4),(pluck,0,.4)],.6)),.005,.15))
save('burstPerfect',fade(level(mix([(wind,0,1),(boost,0,.4),(pluck,0,.4),(bright,.11,.5)],.6)),.005,.15))
# A solid strike and an answering pluck give the link its own rhythm.
linkStrike=fade(level(trim(load('metal2',filters='highpass=f=240,lowpass=f=3400',pitch=.82),.10),rms=.18,peak=.60),.002,.042)
linkAnswer=fade(level(trim(load('pluck',pitch=1.2),.15),rms=.16,peak=.62),.004,.07)
save('linkedLaunch',fade(level(mix([(wind,0,.92),(boost,0,.42),(linkStrike,0,.85),(linkAnswer,.135,.78)],.6)),.004,.15))
# Two mechanical strikes and a plucked answer mark the three linked pulls.
tripleSecond=fade(level(trim(load('metal0',filters='highpass=f=400,lowpass=f=3600',pitch=1.12),.10),rms=.17,peak=.58),.002,.047)
tripleAnswer=fade(level(trim(load('pluck',filters='highpass=f=240,lowpass=f=3900'),.24),rms=.15,peak=.62),.004,.09)
tripleWind=level(trim(load('wind',.82,3,'highpass=f=350,lowpass=f=6800',pitch=2),.82),rms=.13)
tripleWind*=np.sin(np.linspace(0,np.pi,len(tripleWind)))[:,None]
tripleMix=mix([(tripleWind,0,.92),(boost,0,.38),(linkStrike,0,1),(tripleSecond,.135,.86),(tripleAnswer,.31,1.06)],.82)
save('tripleLink',fade(level(tripleMix,rms=.16,peak=.72),.003,.16))
save('start',fade(level(trim(load('ignition',filters='highpass=f=140,lowpass=f=3500'),.3)),release=.08))
save('click',fade(level(trim(load('click'),.075)),release=.015))
save('countdown',fade(level(trim(load('pluck',pitch=.84),.1)),release=.04))
save('go',fade(level(trim(load('pizzi',filters='lowpass=f=5000'),.18)),release=.07))
# Holizna's downloaded instrumental, measured 106 BPM. Start on a downbeat
# after eight bars; retain a complete 16-bar phrase at 110 BPM plus its natural
# outgoing tail. The tail is NOT subtracted from the phrase at playback.
music=load('musicGroove',stereo=True,filters='highpass=f=50,lowpass=f=11000,equalizer=f=2500:t=q:w=1:g=-2')
start=round((32*60/MUSIC_SOURCE_BPM+.03)*RATE)
count=round((64*60/MUSIC_SOURCE_BPM+.7)*RATE)
music=tempo(music[start:start+count],MUSIC_BPM/MUSIC_SOURCE_BPM)
music=music[:round((MUSIC_LOOP_SECONDS+MUSIC_TAIL)*RATE)]
music=level(music,rms=.15,peak=.65)
save('music',music,True,True)
# Obsolete notification jingles must not remain in the processed bank.
for obsolete in ['good.wav','weak.wav']:
    (DEST/obsolete).unlink(missing_ok=True)
(ROOT/'art/audio/processed.json').write_text(json.dumps(metadata,indent=2)+'\n')
lines=['// Generated by scripts/build-audio.py from licensed recordings.','export const AUDIO_ASSETS = {']
for id,m in metadata.items():
    lines.append(f"  {id}: {{ source: require('../../../assets/audio/{m['filename']}'), duration: {m['duration']}, loop: {str(m['loop']).lower()} }},")
lines+=['} as const;',f'export const AUDIO_MUSIC = {{ baseBpm: {MUSIC_BPM}, loopStart: 0, loopEnd: {MUSIC_LOOP_SECONDS:.9f}, tail: {MUSIC_TAIL} }} as const;',
        'export type AssetId = keyof typeof AUDIO_ASSETS;','']
(ROOT/'components/sling-skid/audio/audioAssets.ts').write_text('\n'.join(lines))
