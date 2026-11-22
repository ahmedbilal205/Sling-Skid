import type { GameSettings } from './types';

export const DEFAULT_SETTINGS: GameSettings = {
  sound: true, effectsEnabled: true, musicEnabled: true, sfxVolume: .8, musicVolume: .35,
  haptics: true, reducedMotion: false, exitGuide: false, quality: 'auto',
};

export function sanitizeSettings(value: unknown): GameSettings {
  const settings = { ...DEFAULT_SETTINGS };
  if (!value || typeof value !== 'object') return settings;
  const raw = value as Record<string, unknown>;
  for (const key of ['sound', 'effectsEnabled', 'musicEnabled', 'haptics', 'reducedMotion', 'exitGuide'] as const) {
    if (typeof raw[key] === 'boolean') settings[key] = raw[key];
  }
  for (const key of ['sfxVolume', 'musicVolume'] as const) {
    if (typeof raw[key] === 'number' && Number.isFinite(raw[key])) settings[key] = Math.max(0, Math.min(1, raw[key]));
  }
  if (raw.quality === 'auto' || raw.quality === 'high' || raw.quality === 'low') settings.quality = raw.quality;
  return settings;
}
