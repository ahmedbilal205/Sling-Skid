import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Platform } from 'react-native';
import { getGameRuntimeState } from '../store/gameStore';
const sources = {
  engine: require('../../../assets/audio/engine.wav'),
  tires: require('../../../assets/audio/tires.wav'),
  attach: require('../../../assets/audio/attach.wav'),
  release: require('../../../assets/audio/release.wav'),
  turn: require('../../../assets/audio/turn.wav'),
  burst: require('../../../assets/audio/burst.wav'),
  crash: require('../../../assets/audio/crash.wav'),
  start: require('../../../assets/audio/start.wav'),
};
type Sound = keyof typeof sources;
let bank: Record<Sound, AudioPlayer[]> | null = null;
let unlocked = false;
let ownerCount = 0;
let generation = 0;
const cursors: Partial<Record<Sound, number>> = {};
export function prepareGameAudio() {
  ownerCount++;
  if (!bank) {
    const players = {} as Record<Sound, AudioPlayer[]>;
    try {
      for (const key of Object.keys(sources) as Sound[]) {
        const loop = key === 'engine' || key === 'tires';
        players[key] = [];
        for (let i = 0; i < (loop ? 1 : 2); i++) {
          const player = createAudioPlayer(sources[key], { updateInterval: 1000, downloadFirst: Platform.OS !== 'web' });
          players[key].push(player);
          player.loop = loop; player.volume = 0; player.shouldCorrectPitch = false;
        }
      }
      bank = players;
    } catch (error) {
      for (const group of Object.values(players)) for (const player of group) player.release();
      console.warn('[Sling Skid] Audio unavailable; continuing without sound.', error);
    }
    void setAudioModeAsync({ playsInSilentMode: false, shouldPlayInBackground: false, allowsRecording: false,
      shouldRouteThroughEarpiece: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
  }
  return () => {
    ownerCount--;
    if (ownerCount > 0) return;
    generation++;
    for (const players of Object.values(bank ?? {})) for (const player of players) { player.pause(); player.release(); }
    bank = null; unlocked = false;
  };
}
/** Invalidate pending seeks as well as stopping sounds from the previous run. */
export function resetGameAudio() {
  generation++;
  for (const players of Object.values(bank ?? {})) for (const player of players) {
    if (player.playing) player.pause();
  }
  for (const key of Object.keys(cursors) as Sound[]) delete cursors[key];
}
/** Called by the actual Play/Resume/input gesture so browsers can authorize playback. */
export function unlockGameAudio() {
  unlocked = true;
  if (!bank || !getGameRuntimeState().settings.sound) return;
  for (const key of ['engine', 'tires'] as const) {
    const player = bank[key][0];
    if (player.isLoaded && !player.playing) { player.volume = 0; player.play(); }
  }
}
export function playGameSound(sound: Exclude<Sound, 'engine' | 'tires'>) {
  if (!bank || !unlocked || !getGameRuntimeState().settings.sound) return;
  const players = bank[sound];
  const cursor = cursors[sound] ?? 0;
  cursors[sound] = cursor + 1;
  const player = players[cursor % players.length];
  if (!player.isLoaded) return;
  player.volume = sound === 'crash' ? 0.48 : sound === 'turn' ? 0.32 : 0.42;
  const token = generation;
  void player.seekTo(0).then(() => {
    const s = getGameRuntimeState();
    if (token === generation && s.settings.sound && s.phase !== 'paused' && s.phase !== 'menu') player.play();
  }).catch(() => {});
}
export function syncGameAudio() {
  if (!bank || !unlocked) return;
  const s = getGameRuntimeState();
  const active = s.settings.sound && s.phase === 'playing';
  for (const key of ['engine', 'tires'] as const) {
    const player = bank[key][0];
    if (!active) { if (player.playing) player.pause(); continue; }
    if (!player.isLoaded) continue;
    if (!player.playing) player.play();
    player.volume = key === 'engine' ? 0.12 + Math.min(0.1, s.speed / 300) : s.swing.slip * 0.12 + s.edgeWarning * 0.08;
    if (key === 'engine') player.setPlaybackRate(0.8 + s.speed / 40);
  }
  if (!active) for (const [key, players] of Object.entries(bank)) {
    if (key === 'engine' || key === 'tires') continue;
    if (!s.settings.sound || s.phase === 'paused' || s.phase === 'menu') for (const player of players) if (player.playing) player.pause();
  }
}
