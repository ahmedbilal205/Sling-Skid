import { Asset } from 'expo-asset';
import { AUDIO_ASSETS, AUDIO_MUSIC, type AssetId } from './audioAssets';
import { BUS_IDS, LOOP_BUS, type AudioBackend, type AudioBus, type LoopId, type MusicState, type Voice } from './audioTypes';

type Playing = { source: AudioBufferSourceNode; gain: GainNode; clock: number; offset: number; rate: number; stop(): void };
type MusicPlayer = {
  media: HTMLAudioElement; source: MediaElementAudioSourceNode; gain: GainNode;
  token: number; active: boolean; priming: boolean; loaded: boolean; blocked: boolean; failed: boolean; cleanup(): void;
};
const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Effects use decoded buffers; music media players provide pitch-preserving tempo changes. */
export function createAudioBackend(): AudioBackend {
  let context: AudioContext | null = null, master: GainNode | null = null;
  let disposed = false, failed = 0, headroom = .82;
  let preparing: Promise<void> | undefined;
  const buses = new Map<AudioBus, GainNode>();
  const buffers = new Map<string, AudioBuffer>();
  const loops = new Map<LoopId, Playing>();
  const offsets = new Map<LoopId, number>();
  const effects = new Set<Playing>();
  const abort = new AbortController();
  const players: MusicPlayer[] = [];
  let musicIndex = 0, crossfading = false;
  let musicState: MusicState = { gain: 0, bpm: AUDIO_MUSIC.baseBpm, running: false };
  let ticker: ReturnType<typeof setInterval> | undefined;

  function setGain(node: GainNode, gain: number, seconds = .025) {
    if (!context) return;
    const now = context.currentTime;
    node.gain.cancelScheduledValues(now);
    if (seconds <= 0) node.gain.setValueAtTime(gain, now);
    else node.gain.setTargetAtTime(gain, now, seconds / 3);
  }
  function position(playing: Playing) {
    return playing.offset + ((context?.currentTime ?? playing.clock) - playing.clock) * playing.rate;
  }
  function spawn(id: string, gain: number, rate: number, bus: AudioBus, offset = 0, repeat = false): Playing | undefined {
    const buffer = buffers.get(id), route = buses.get(bus);
    if (!context || !route || !buffer || disposed || context.state !== 'running') return;
    const source = context.createBufferSource(), volume = context.createGain();
    source.buffer = buffer; source.playbackRate.value = rate; source.loop = repeat;
    volume.gain.value = gain; source.connect(volume); volume.connect(route);
    let stopped = false;
    const playing: Playing = { source, gain: volume, rate, clock: context.currentTime, offset,
      stop() {
        if (stopped) return; stopped = true; source.onended = null;
        try { source.stop(); } catch {} source.disconnect(); volume.disconnect(); effects.delete(playing);
      } };
    source.onended = () => playing.stop();
    try { source.start(context.currentTime, offset); } catch { playing.stop(); failed++; return; }
    return playing;
  }
  function pause(entry: MusicPlayer) {
    entry.token++; entry.active = false; entry.priming = false; entry.media.pause();
  }
  function play(entry: MusicPlayer) {
    if (disposed || entry.active || entry.blocked || entry.failed) return;
    const token = ++entry.token; entry.active = true; entry.priming = false;
    try {
      void Promise.resolve(entry.media.play()).then(() => {
        // pause() invalidates pending play() without stopping a newer authorized request.
        if ((disposed || entry.token !== token) && !entry.active) entry.media.pause();
      }).catch(error => {
        if (disposed || entry.token !== token) return;
        entry.active = false;
        if (error?.name === 'AbortError') return;
        entry.blocked = true;
        if (error?.name !== 'NotAllowedError') {
          entry.failed = true; failed++;
          console.warn('[Sling Skid] Music playback unavailable', error);
        }
      });
    } catch (error) {
      entry.active = false; entry.failed = true; failed++;
      console.warn('[Sling Skid] Music playback unavailable', error);
    }
  }
  function syncMusic() {
    if (!context || disposed || players.length !== 2) return;
    const a = players[musicIndex], b = players[1 - musicIndex];
    const rate = Math.max(.5, Math.min(2, musicState.bpm / AUDIO_MUSIC.baseBpm));
    for (const entry of players) {
      if (Math.abs(entry.media.playbackRate - rate) > .0001) entry.media.playbackRate = rate;
    }
    if (!musicState.running || context.state !== 'running') {
      for (const entry of players) if (entry.active || entry.priming) pause(entry);
      return;
    }
    if (!a.loaded || !b.loaded || a.failed || b.failed) return;
    const gain = musicState.gain;
    if (!crossfading && a.media.currentTime >= AUDIO_MUSIC.loopEnd) {
      const period = AUDIO_MUSIC.loopEnd - AUDIO_MUSIC.loopStart;
      // Incoming position includes render/timer lateness. The crossfade uses a tail
      // AFTER loopEnd, so each musical phrase retains its complete bars.
      b.media.currentTime = AUDIO_MUSIC.loopStart + Math.max(0, a.media.currentTime - AUDIO_MUSIC.loopEnd) % period;
      setGain(b.gain, 0, 0); play(b);
      crossfading = b.active;
    }
    if (crossfading) {
      if (a.media.currentTime < AUDIO_MUSIC.loopEnd + AUDIO_MUSIC.tail - .005) play(a);
      play(b);
      const weight = clamp((b.media.currentTime - AUDIO_MUSIC.loopStart) / Math.max(.001, AUDIO_MUSIC.tail));
      setGain(a.gain, gain * (1 - weight), .015); setGain(b.gain, gain * weight, .015);
      if (weight >= 1 || a.media.ended) {
        pause(a); setGain(a.gain, 0, 0); a.media.currentTime = AUDIO_MUSIC.loopStart;
        musicIndex = 1 - musicIndex; crossfading = false; setGain(b.gain, gain, .015);
      }
    } else {
      setGain(a.gain, gain); setGain(b.gain, 0, 0);
      if (a.media.currentTime < AUDIO_MUSIC.loopEnd) play(a);
    }
  }
  async function prepareMusic() {
    if (!context) return;
    const asset = Asset.fromModule(AUDIO_ASSETS.music.source);
    await Promise.all([0, 1].map(async () => {
      const media = new Audio(); media.preload = 'auto'; media.crossOrigin = 'anonymous';
      media.preservesPitch = true; media.loop = false; media.src = asset.uri;
      const source = context!.createMediaElementSource(media), gain = context!.createGain();
      gain.gain.value = 0; source.connect(gain); gain.connect(buses.get('music')!);
      const entry: MusicPlayer = { media, source, gain, token: 0, active: false, priming: false, loaded: false, blocked: false, failed: false, cleanup() {} };
      players.push(entry);
      await new Promise<void>(resolve => {
        let finished = false;
        const finish = (ok: boolean) => {
          if (finished) return; finished = true; clearTimeout(timeout);
          media.removeEventListener('loadeddata', loaded); media.removeEventListener('error', errored);
          abort.signal.removeEventListener('abort', aborted);
          if (!disposed) { entry.loaded = ok; if (!ok) { entry.failed = true; failed++; } }
          resolve();
        };
        const loaded = () => { if (AUDIO_MUSIC.loopStart > 0) media.currentTime = AUDIO_MUSIC.loopStart; finish(true); };
        const errored = () => finish(false), aborted = () => finish(false);
        const timeout = setTimeout(() => finish(false), 12000);
        media.addEventListener('loadeddata', loaded); media.addEventListener('error', errored);
        abort.signal.addEventListener('abort', aborted, { once: true });
        entry.cleanup = () => finish(false);
        media.load();
        if (media.readyState >= 2) loaded();
      });
    }));
  }
  return {
    prepare() {
      if (preparing) return preparing;
      if (disposed) return Promise.resolve();
      preparing = (async () => {
        try {
          context = new AudioContext({ latencyHint: 'interactive' });
          master = context.createGain(); master.gain.value = headroom; master.connect(context.destination);
          for (const id of BUS_IDS) { const bus = context.createGain(); bus.gain.value = 1; bus.connect(master); buses.set(id, bus); }
        } catch (error) { failed++; console.warn('[Sling Skid] Audio unavailable', error); return; }
        const musicPrepared = prepareMusic().catch(error => { if (!disposed) { failed++; console.warn('[Sling Skid] Could not load music', error); } });
        const pending = (Object.keys(AUDIO_ASSETS) as AssetId[]).filter(id => id !== 'music');
        await Promise.all([musicPrepared, ...Array.from({ length: 3 }, async () => {
          while (pending.length && !disposed) {
            const id = pending.shift()!;
            try {
              const asset = Asset.fromModule(AUDIO_ASSETS[id].source);
              const response = await fetch(asset.uri, { signal: abort.signal });
              if (!response.ok) throw new Error(`HTTP ${response.status}`);
              const buffer = await context!.decodeAudioData(await response.arrayBuffer());
              if (!disposed) buffers.set(id, buffer);
            } catch (error) { if (!disposed) { failed++; console.warn(`[Sling Skid] Could not load audio ${id}`, error); } }
          }
        })]);
        if (!disposed) ticker = setInterval(syncMusic, 20);
      })();
      return preparing;
    },
    async unlock() {
      if (!context || disposed) return;
      // Both calls happen synchronously inside the real user gesture. Starting the
      // silent standby player here also unlocks its later crossfade on mobile web.
      const resumed = context.resume();
      for (const entry of players) {
        entry.blocked = false;
        if (entry.active || entry.failed) continue;
        const token = ++entry.token; entry.priming = true; setGain(entry.gain, 0, 0);
        try {
          void Promise.resolve(entry.media.play()).then(() => {
            if (disposed || entry.token === token) { entry.priming = false; entry.media.pause(); }
          }).catch(() => {});
        } catch {}
      }
      await resumed;
    },
    master(gain) {
      if (disposed) return; headroom = clamp(gain);
      if (master) setGain(master, headroom, .03);
    },
    bus(id, gain, rampSeconds = .03) { const bus = buses.get(id); if (!disposed && bus) setGain(bus, clamp(gain), rampSeconds); },
    music(state) {
      if (disposed) return;
      musicState = { ...state, gain: clamp(state.gain) }; syncMusic();
    },
    loop(id, gain, rate, running) {
      if (!context || disposed) return;
      let playing = loops.get(id);
      if (!running) {
        if (playing) { offsets.set(id, position(playing) % (buffers.get(id)?.duration ?? 1)); playing.stop(); loops.delete(id); }
        return;
      }
      if (!playing) {
        playing = spawn(id, 0, rate, LOOP_BUS[id], offsets.get(id) ?? 0, true);
        if (!playing) return;
        loops.set(id, playing);
      }
      setGain(playing.gain, gain, .035);
      playing.offset = position(playing); playing.clock = context.currentTime;
      playing.source.playbackRate.setTargetAtTime(rate, context.currentTime, .08); playing.rate = rate;
    },
    play(id, gain, rate, bus): Voice | undefined {
      const playing = spawn(id, gain, rate, bus);
      if (!playing) return;
      effects.add(playing); return { stop: playing.stop };
    },
    dispose() {
      if (disposed) return; disposed = true; clearInterval(ticker); abort.abort();
      for (const entry of players) {
        pause(entry); entry.cleanup(); entry.source.disconnect(); entry.gain.disconnect();
        entry.media.removeAttribute('src'); entry.media.load();
      }
      players.length = 0;
      for (const playing of loops.values()) playing.stop();
      for (const playing of [...effects]) playing.stop();
      loops.clear(); offsets.clear(); buffers.clear();
      for (const bus of buses.values()) bus.disconnect(); buses.clear(); master?.disconnect();
      if (context) void context.close().catch(() => {});
    },
    diagnostics: () => ({ loaded: buffers.size + (players.some(entry => entry.loaded) ? 1 : 0), failed, voices: effects.size,
      loops: loops.size + players.filter(entry => entry.active).length,
      musicBpm: musicState.bpm, musicPosition: players[musicIndex]?.media.currentTime ?? 0 }),
  };
}
