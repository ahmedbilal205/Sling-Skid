import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { AUDIO_ASSETS, AUDIO_MUSIC, type AssetId } from './audioAssets';
import { BUS_IDS, LOOP_BUS, type AudioBackend, type AudioBus, type LoopId, type MusicState, type Voice } from './audioTypes';

type Entry = {
  player: AudioPlayer; token: number; ready: boolean; pending: boolean; gain: number;
  requestedGain: number; rate: number; active: boolean; startTimer?: ReturnType<typeof setTimeout>; bus: AudioBus; subscription: { remove(): void };
};
type BusLevel = { from: number; value: number; target: number; began: number; duration: number };
const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Reusable native players. Logical buses multiply player gains without changing their transport. */
export function createAudioBackend(): AudioBackend {
  let disposed = false, failed = 0, headroom = .82;
  let preparing: Promise<void> | undefined;
  const bank = new Map<string, Entry>();
  const broken = new Set<string>();
  const buses = Object.fromEntries(BUS_IDS.map(id => [id, { from: 1, value: 1, target: 1, began: 0, duration: 0 }])) as Record<AudioBus, BusLevel>;
  let musicIndex = 0, crossfading = false;
  let musicState: MusicState = { gain: 0, bpm: AUDIO_MUSIC.baseBpm, running: false };
  let ticker: ReturnType<typeof setInterval> | undefined;

  function volume(entry: Entry, gain = entry.requestedGain) {
    entry.requestedGain = gain;
    const output = clamp(gain * buses[entry.bus].value * headroom);
    if (Math.abs(entry.gain - output) > .001 || output === 0) {
      entry.player.volume = output; entry.gain = output;
    }
  }
  function stop(entry: Entry) {
    entry.token++; clearTimeout(entry.startTimer); entry.pending = false; entry.active = false; entry.player.pause();
  }
  function safely<T>(id: string, action: () => T): T | undefined {
    if (disposed || broken.has(id)) return;
    try { return action(); } catch (error) {
      broken.add(id); failed++;
      for (const [key, entry] of bank) if (key === id || (id === 'music' && key.startsWith('music'))) {
        entry.token++; entry.active = false; entry.pending = false;
        try { entry.player.pause(); entry.player.volume = 0; } catch {}
      }
      console.warn(`[Sling Skid] Disabled unavailable audio ${id}`, error);
    }
  }
  function prime(entry: Entry, position = 0) {
    // ExoPlayer keeps playWhenReady at EOF. Seeking without pausing would
    // immediately replay the cue, even though our voice is marked inactive.
    stop(entry); volume(entry, 0);
    const token = entry.token; entry.ready = false; entry.pending = true;
    void Promise.resolve().then(() => {
      if (!disposed && entry.token === token) return entry.player.seekTo(position);
    }).then(() => {
      if (!disposed && entry.token === token) { entry.ready = true; entry.pending = false; }
    }).catch(() => { if (entry.token === token) entry.pending = false; });
  }
  function startMusic(entry: Entry) {
    if (entry.active || entry.pending || !musicState.running) return;
    entry.player.play(); entry.active = true;
  }
  function transitionMusic(outgoing: Entry, incoming: Entry) {
    if (incoming.pending) return;
    const token = ++incoming.token;
    const period = AUDIO_MUSIC.loopEnd - AUDIO_MUSIC.loopStart;
    const sourceAtRequest = outgoing.player.currentTime, requestedAt = Date.now();
    const initialLateness = Math.max(0, sourceAtRequest - AUDIO_MUSIC.loopEnd);
    // Continue the musical clock if the outgoing file reaches the end of its tail
    // while the platform is completing a seek.
    const boundaryPhase = () => initialLateness + Math.max(
      outgoing.player.currentTime - sourceAtRequest,
      (Date.now() - requestedAt) / 1000 * outgoing.rate,
    );
    const current = () => !disposed && incoming.token === token && musicState.running;
    incoming.ready = false; incoming.pending = true; volume(incoming, 0);
    const begin = () => {
      if (!current()) return;
      incoming.pending = false;
      safely('music', () => { startMusic(incoming); crossfading = true; syncMusic(); });
    };
    const align = (attempt: number, anticipatedSeekAdvance = 0) => {
      if (!current()) return;
      const before = boundaryPhase();
      const position = AUDIO_MUSIC.loopStart + (before + anticipatedSeekAdvance) % period;
      const aligned = () => {
        if (!current()) return;
        const after = boundaryPhase();
        const delta = incoming.player.currentTime - AUDIO_MUSIC.loopStart - after % period;
        if (delta < -.008 && attempt < 2) {
          // AVPlayer seeks are asynchronous. Compensate their observed latency;
          // simply starting at the original request position stretches each bar.
          align(attempt + 1, Math.min(.2, Math.max(0, after - before)));
        } else if (delta > .008) {
          // A faster-than-predicted seek may finish ahead of the musical clock.
          // Keep it silent until that exact source position is due.
          incoming.startTimer = setTimeout(begin, delta / incoming.rate * 1000);
        } else begin();
      };
      if (Math.abs(incoming.player.currentTime - position) < .003) aligned();
      else void incoming.player.seekTo(position, 0, 0).then(aligned).catch(() => {
        if (incoming.token === token) incoming.pending = false;
      });
    };
    // The tail follows loopEnd. Never subtract crossfade length from the phrase.
    align(0);
  }
  function syncMusic() {
    const a = bank.get(`music${musicIndex}`), b = bank.get(`music${1 - musicIndex}`);
    if (!a || !b) return;
    const { gain, bpm, running } = musicState;
    // Stop commands must reach buffering/ended players too: readiness is only
    // a condition for starting, never for canceling pending playback.
    if (!running) {
      for (const entry of [a, b]) {
        if (entry.active || entry.pending) stop(entry);
        volume(entry, 0);
      }
      return;
    }
    // Android's isLoaded getter is false at STATE_ENDED. An exhausted outgoing
    // phrase still needs to hand over to the standby player after a late tick.
    const available = (entry: Entry) => entry.player.isLoaded
      || entry.player.currentTime >= AUDIO_MUSIC.loopEnd;
    if (!available(a) || !available(b)) return;
    const rate = Math.max(.5, Math.min(2, bpm / AUDIO_MUSIC.baseBpm));
    for (const entry of [a, b]) if (Math.abs(rate - entry.rate) > .0001) {
      entry.player.setPlaybackRate(rate, 'high'); entry.rate = rate;
    }
    if (!crossfading && a.player.currentTime >= AUDIO_MUSIC.loopEnd) {
      volume(a, gain); transitionMusic(a, b); return;
    }
    if (crossfading) {
      if (a.player.currentTime < AUDIO_MUSIC.loopEnd + AUDIO_MUSIC.tail - .005) startMusic(a);
      startMusic(b);
      const weight = clamp((b.player.currentTime - AUDIO_MUSIC.loopStart) / Math.max(.001, AUDIO_MUSIC.tail));
      volume(a, gain * (1 - weight)); volume(b, gain * weight);
      if (weight >= 1 || a.player.currentTime >= AUDIO_MUSIC.loopEnd + AUDIO_MUSIC.tail - .005) {
        stop(a); volume(a, 0); prime(a, AUDIO_MUSIC.loopStart);
        musicIndex = 1 - musicIndex; crossfading = false; volume(b, gain);
      }
    } else {
      volume(a, gain); volume(b, 0);
      // A missed boundary must not restart the exhausted outgoing recording.
      if (a.player.currentTime < AUDIO_MUSIC.loopEnd) startMusic(a);
    }
  }
  function tick() {
    if (disposed) return;
    const now = Date.now();
    for (const bus of Object.values(buses)) {
      const progress = bus.duration ? clamp((now - bus.began) / bus.duration) : 1;
      bus.value = bus.from + (bus.target - bus.from) * progress;
    }
    safely('music', syncMusic);
    for (const [id, entry] of bank) if (entry.active) safely(id, () => volume(entry));
  }
  const api: AudioBackend = {
    prepare() {
      if (preparing) return preparing;
      if (disposed) return Promise.resolve();
      preparing = (async () => {
        await setAudioModeAsync({ playsInSilentMode: Platform.OS !== 'ios', shouldPlayInBackground: false, allowsRecording: false,
          shouldRouteThroughEarpiece: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
        await Promise.all((Object.keys(AUDIO_ASSETS) as AssetId[]).map(async id => {
          try {
            const asset = Asset.fromModule(AUDIO_ASSETS[id].source); await asset.downloadAsync();
            if (disposed) return;
            for (let i = 0; i < (id === 'music' ? 2 : 1); i++) {
              // Asset.downloadAsync already resolved the local file. A second
              // asynchronous replace creates an unnecessary loading race.
              const player = createAudioPlayer({ uri: asset.localUri ?? asset.uri }, { updateInterval: 50 });
              player.loop = AUDIO_ASSETS[id].loop && id !== 'music'; player.volume = 0;
              player.shouldCorrectPitch = id === 'music';
              const entry: Entry = { player, token: 0, ready: true, pending: false, gain: 0, requestedGain: 0,
                rate: 1, active: false, bus: id === 'music' ? 'music' : LOOP_BUS[id as LoopId] ?? 'sling', subscription: { remove() {} } };
              entry.subscription = player.addListener('playbackStatusUpdate', status => {
                if (disposed) return;
                if (status.didJustFinish) {
                  entry.active = false;
                  if (id === 'music') safely('music', syncMusic);
                  else if (!AUDIO_ASSETS[id].loop) prime(entry);
                }
              });
              bank.set(id === 'music' ? `music${i}` : id, entry);
              if (id === 'music' && AUDIO_MUSIC.loopStart > 0) prime(entry, AUDIO_MUSIC.loopStart);
            }
          } catch (error) {
            if (!disposed) { failed++; console.warn(`[Sling Skid] Could not load audio ${id}`, error); }
          }
        }));
        if (!disposed) ticker = setInterval(tick, 20);
      })();
      return preparing;
    },
    async unlock() {},
    master(gain) {
      if (disposed || Math.abs(gain - headroom) < .001) return;
      headroom = clamp(gain);
      for (const [id, entry] of bank) safely(id, () => volume(entry));
    },
    bus(id, gain, rampSeconds = .03) {
      if (disposed) return;
      const bus = buses[id];
      bus.from = bus.value; bus.target = clamp(gain); bus.began = Date.now(); bus.duration = Math.max(0, rampSeconds * 1000);
      // Native has no scheduled shared gain node. Apply short attacks before the
      // next cue instead of waiting for the 20 ms maintenance tick.
      if (!bus.duration || (bus.duration <= 20 && bus.target < bus.value)) {
        bus.value = bus.target; bus.duration = 0;
      }
      for (const [key, entry] of bank) if (entry.bus === id) safely(key, () => volume(entry));
    },
    music(state) {
      if (disposed) return;
      musicState = { ...state, gain: clamp(state.gain) };
      safely('music', syncMusic);
    },
    loop(id, gain, rate, running) {
      safely(id, () => {
        const entry = bank.get(id); if (!entry) return;
        if (!running) { if (entry.active || entry.pending) stop(entry); volume(entry, 0); return; }
        if (!entry.player.isLoaded) return;
        volume(entry, gain);
        if (Math.abs(rate - entry.rate) >= .005) { entry.player.setPlaybackRate(rate); entry.rate = rate; }
        if (!entry.active) { entry.player.play(); entry.active = true; }
      });
    },
    play(id, gain, rate, bus): Voice | undefined {
      return safely(id, () => {
        const entry = bank.get(id); if (!entry?.player.isLoaded) return;
        if (entry.active) stop(entry);
        const token = ++entry.token, requestedAt = Date.now();
        entry.bus = bus; volume(entry, gain); entry.player.setPlaybackRate(rate);
        const start = () => {
          if (disposed || entry.token !== token) return;
          if (Date.now() - requestedAt > 80) { prime(entry); return; }
          entry.ready = false; entry.pending = false; entry.active = true; safely(id, () => entry.player.play());
        };
        if (entry.ready && entry.player.currentTime < .005) start();
        else { entry.pending = true; void entry.player.seekTo(0).then(start).catch(() => { if (entry.token === token) entry.pending = false; }); }
        return { stop() { if (!disposed && token === entry.token) safely(id, () => { stop(entry); prime(entry); }); } };
      });
    },
    dispose() {
      if (disposed) return; disposed = true; clearInterval(ticker);
      for (const entry of bank.values()) {
        entry.token++; clearTimeout(entry.startTimer); entry.subscription.remove();
        try { entry.player.pause(); } catch {} try { entry.player.release(); } catch {}
      }
      bank.clear();
    },
    diagnostics: () => ({ loaded: [...bank.values()].filter(entry => entry.player.isLoaded).length, failed,
      voices: [...bank.entries()].filter(([id, entry]) => entry.active && !id.startsWith('music') && !AUDIO_ASSETS[id as AssetId]?.loop).length,
      loops: [...bank.entries()].filter(([id, entry]) => entry.active && (id.startsWith('music') || AUDIO_ASSETS[id as AssetId]?.loop)).length,
      musicBpm: musicState.bpm, musicPosition: bank.get(`music${musicIndex}`)?.player.currentTime ?? 0 }),
  };
  return api;
}
