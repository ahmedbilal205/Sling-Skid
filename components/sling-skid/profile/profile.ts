import { DEFAULT_SETTINGS, sanitizeSettings } from '../store/settings';
import type { GameSettings } from '../store/types';

export type VehicleAccent = 'original' | 'meadow' | 'sunset';
export type CableStyle = 'original' | 'braided';
export const CHAPTERS = [
  { title: 'Find your line', reward: 'Meadow accents', cosmetic: 'meadow', goals: [
    { label: 'Good or Perfect turns', target: 5 }, { label: 'Turn chain in one run', target: 3 }, { label: 'Meters in one run', target: 500 },
  ] },
  { title: 'Build momentum', reward: 'Sunset accents', cosmetic: 'sunset', goals: [
    { label: 'Perfect turns', target: 10 }, { label: 'Turn chain in one run', target: 5 }, { label: 'Slingshots', target: 1 },
  ] },
  { title: 'Sling specialist', reward: 'Woven cable', cosmetic: 'braided', goals: [
    { label: 'Perfect turns in one run', target: 20 }, { label: 'Turn chain in one run', target: 8 }, { label: 'Slingshots', target: 5 },
  ] },
] as const;
export interface PlayerProfile {
  version: 1;
  best: { bends: number; overdrives: number; score: number; distance: number; chain: number; slingshots: number };
  lifetime: { turns: number; perfect: number; slingshots: number };
  chapters: number[][];
  vehicleAccent: VehicleAccent;
  cableStyle: CableStyle;
  practiceCompleted: boolean[];
  teachingStage: number;
  settings: GameSettings;
}
export function defaultProfile(): PlayerProfile {
  return { version: 1, best: { bends: 0, overdrives: 0, score: 0, distance: 0, chain: 0, slingshots: 0 }, lifetime: { turns: 0, perfect: 0, slingshots: 0 },
    chapters: CHAPTERS.map(() => [0, 0, 0]), vehicleAccent: 'original', cableStyle: 'original', practiceCompleted: [false, false, false],
    teachingStage: 0, settings: { ...DEFAULT_SETTINGS } };
}
export function chapterComplete(profile: PlayerProfile, chapter: number) {
  return CHAPTERS[chapter].goals.every((goal, i) => profile.chapters[chapter][i] >= goal.target);
}
export function activeChapter(profile: PlayerProfile) { return CHAPTERS.findIndex((_, i) => !chapterComplete(profile, i)); }
export function cosmeticUnlocked(profile: PlayerProfile, id: VehicleAccent | CableStyle) {
  return id === 'original' || CHAPTERS.some((chapter, i) => chapter.cosmetic === id && chapterComplete(profile, i));
}
const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
/** Invalid data cannot unlock cosmetics or leak non-finite values into the game. */
export function parseProfile(text: string | null): PlayerProfile | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text);
    if (!raw || raw.version !== 1 || !raw.best || !raw.lifetime || !Array.isArray(raw.chapters)) return null;
    const p = defaultProfile();
    for (const key of ['bends', 'overdrives', 'score', 'distance', 'chain', 'slingshots'] as const) p.best[key] = count(raw.best[key]);
    p.best.bends = Math.max(p.best.bends, p.best.chain);
    for (const key of ['turns', 'perfect', 'slingshots'] as const) p.lifetime[key] = count(raw.lifetime[key]);
    let unlocked = true;
    p.chapters = CHAPTERS.map((chapter, i) => {
      const values = chapter.goals.map((goal, j) => unlocked ? Math.min(goal.target, count(raw.chapters[i]?.[j])) : 0);
      unlocked = values.every((value, j) => value >= chapter.goals[j].target);
      return values;
    });
    p.practiceCompleted = [0, 1, 2].map(i => raw.practiceCompleted?.[i] === true);
    p.teachingStage = Math.min(3, count(raw.teachingStage));
    p.settings = sanitizeSettings(raw.settings);
    if (['meadow', 'sunset'].includes(raw.vehicleAccent) && cosmeticUnlocked(p, raw.vehicleAccent)) p.vehicleAccent = raw.vehicleAccent;
    if (raw.cableStyle === 'braided' && cosmeticUnlocked(p, 'braided')) p.cableStyle = 'braided';
    return p;
  } catch { return null; }
}
