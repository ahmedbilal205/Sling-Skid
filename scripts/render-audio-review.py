"""Render a fixed audio review sequence, with an optional loudness-matched old bank.
Usage: python scripts/render-audio-review.py --baseline work/audio-baseline
This is a listening aid; it does not simulate runtime audio or measure speaker latency.
"""
import argparse,json,os,shutil,subprocess,wave
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('--baseline',type=Path);p.add_argument('--output',type=Path,default=ROOT/'work/audio-review');a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True)
ffmpeg=os.environ.get('FFMPEG') or shutil.which('ffmpeg')
if not ffmpeg:
    import imageio_ffmpeg
    ffmpeg=imageio_ffmpeg.get_ffmpeg_exe()
rate=44100

def read(path):
    return np.frombuffer(subprocess.run([ffmpeg,'-v','error','-i',str(path),'-ar',str(rate),'-ac','1','-f','f32le','-'],check=True,capture_output=True).stdout,dtype='<f4')

def render(folder,old=False):
    out=np.zeros(rate*14,dtype=np.float32)
    def add(name,at,gain=1,duration=None):
        x=read(folder/(name+'.wav'))
        if duration is not None:x=np.resize(x,round(duration*rate))
        start=round(at*rate);out[start:start+len(x)]+=x*gain
    add('engine' if old else 'engineMid',0,.24,14)
    add('tires' if old else 'tireScrub',1,.14,3)
    add('attach' if old else 'attach0',1,.72)
    if not old:add('tension',1.3,.2,2.5);add('charged',2,.5);add('releaseReady',3,.73)
    add('release' if old else 'release0',3.5,.65)
    if old:add('turn',4,.5)
    add('attach' if old else 'attach1',6,.72)
    if not old:add('charged',7,.5);add('releaseReady',8,.73)
    add('release' if old else 'release1',8.5,.65)
    add('burst' if old else 'burstPerfect',9,.74)
    add('crash' if old else 'crash0',12,.82)
    out[:441]*=np.linspace(0,1,441);out[-4410:]*=np.linspace(1,0,4410)
    return out
tracks={'recorded-effects':render(ROOT/'assets/audio')}
if a.baseline:tracks['previous-synth-effects']=render(a.baseline,True)
# Measure gated integrated loudness, then use a static gain so the mix is unchanged.
measured={}
for name,x in tracks.items():
    result=subprocess.run([ffmpeg,'-v','info','-f','f32le','-ar',str(rate),'-ac','1','-i','-',
        '-af','loudnorm=I=-23:TP=-1:LRA=11:print_format=json','-f','null','-'],input=x.astype('<f4').tobytes(),capture_output=True,check=True)
    stderr=result.stderr.decode();measured[name]=json.JSONDecoder().raw_decode(stderr[stderr.rfind('{'):])[0]
target=min(-23,*[float(m['input_i'])-1-float(m['input_tp']) for m in measured.values()])
report={}
for name,x in tracks.items():
    x=x*10**((target-float(measured[name]['input_i']))/20)
    with wave.open(str(a.output/(name+'.wav')),'wb') as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(rate);w.writeframes((x*32767).astype('<i2').tobytes())
    report[name]={'integratedLUFS':round(target,2),'rmsDb':round(float(20*np.log10(np.sqrt(np.mean(x*x)))),2),'peakDb':round(float(20*np.log10(np.max(np.abs(x)))),2)}
(a.output/'levels.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
