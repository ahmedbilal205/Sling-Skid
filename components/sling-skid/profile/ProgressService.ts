import type { GameRuntimeState, GameSettings } from '../store/types';
import { sanitizeSettings } from '../store/settings';
import { activeChapter, CHAPTERS, chapterComplete, cosmeticUnlocked, defaultProfile, type CableStyle, type PlayerProfile, type VehicleAccent } from './profile';

export interface ProgressNotice {
  id: number; runId: number; time: number; type: 'bestApproach' | 'personalBest' | 'objective' | 'chapter'; text: string;
}
export type BendRecord = { runId: number; turnId: number; time: number };
type Change = (profile: PlayerProfile) => PlayerProfile;
type RunCounts = { turns: number; perfect: number; good: number; slingshots: number };
const emptyCounts = (): RunCounts => ({ turns: 0, perfect: 0, good: 0, slingshots: 0 });
export const SCORE_RECORD_WINDOW = 250;

export function recordsBeaten(run: Pick<GameRuntimeState, 'score' | 'turnsCompleted'>, previousScore: number, previousBends: number) {
  return {
    score: previousScore > 0 && Math.floor(run.score) > previousScore,
    bends: previousBends > 0 && run.turnsCompleted > previousBends,
  };
}

/** Reads authoritative counters, never the bounded presentation event queue. No platform APIs. */
export class ProgressService {
  profile = defaultProfile();
  notices: ProgressNotice[] = [];
  completedGoals: string[] = [];
  previousBest = 0;
  previousBends = 0;
  bendRecord: BendRecord | null = null;
  persistRevision = 0;
  hydrated = false;
  private pending: Change[] = [];
  private runId = -1;
  private finalized = false;
  private processed = emptyCounts();
  private chapter = 0;
  private approachSent = false;
  private bestSent = false;
  private noticeId = 0;

  hydrate(saved: PlayerProfile | null) {
    if (this.hydrated) return;
    this.previousBest = Math.max(this.previousBest, saved?.best.score ?? 0);
    this.previousBends = Math.max(this.previousBends, saved?.best.bends ?? 0);
    this.profile = this.pending.reduce((profile, apply) => apply(profile), saved ?? defaultProfile());
    this.pending = []; this.hydrated = true;
  }
  private change(apply: Change) {
    this.profile = apply(this.profile);
    if (!this.hydrated) this.pending.push(apply);
    this.persistRevision++;
  }
  private notify(s: GameRuntimeState, type: ProgressNotice['type'], text: string) {
    this.notices = [...this.notices.slice(-7), { id: ++this.noticeId, runId: s.runId, time: s.elapsed, type, text }];
  }
  setSettings(patch: Partial<GameSettings>) {
    this.change(p => ({ ...p, settings: sanitizeSettings({ ...p.settings, ...patch }) }));
  }
  equip(kind: 'vehicleAccent' | 'cableStyle', value: VehicleAccent | CableStyle) {
    if (kind === 'vehicleAccent' && !['original', 'meadow', 'sunset'].includes(value)) return;
    if (kind === 'cableStyle' && !['original', 'braided'].includes(value)) return;
    if (!cosmeticUnlocked(this.profile, value)) return;
    this.change(p => cosmeticUnlocked(p, value) ? { ...p, [kind]: value } as PlayerProfile : p);
  }
  observe(s: GameRuntimeState, finalize = false) {
    if (s.runId !== this.runId) {
      this.runId = s.runId; this.finalized = false; this.processed = emptyCounts();
      this.chapter = activeChapter(this.profile); this.previousBest = this.profile.best.score; this.previousBends = this.profile.best.bends;
      this.approachSent = false; this.bestSent = false; this.notices = []; this.completedGoals = []; this.bendRecord = null;
    }
    if (s.phase === 'menu' || this.finalized) return;
    if (s.mode === 'practice') {
      if (s.phase === 'practiceComplete' && s.practice.completed && !this.profile.practiceCompleted[s.practice.lessonId]) {
        const lesson = s.practice.lessonId;
        this.change(p => ({ ...p, practiceCompleted: p.practiceCompleted.map((done, i) => done || i === lesson) }));
      }
      if (finalize || s.phase === 'practiceComplete' || s.phase === 'crashing') this.finalized = true;
      return;
    }
    if (this.hydrated && s.phase === 'playing') {
      if (!this.bendRecord && this.previousBends > 0 && s.turnsCompleted > this.previousBends && s.lastTurn) {
        this.bendRecord = { runId: s.runId, turnId: s.lastTurn.turnId, time: s.elapsed };
      }
      const score = Math.floor(s.score);
      if (!this.approachSent && this.previousBest > SCORE_RECORD_WINDOW &&
        score >= this.previousBest - SCORE_RECORD_WINDOW && score <= this.previousBest) {
        this.approachSent = true; this.notify(s, 'bestApproach', `${this.previousBest - score} points to your best`);
      }
      if (!this.bestSent && this.previousBest > 0 && score > this.previousBest) {
        this.bestSent = true; this.notify(s, 'personalBest', 'New score record!');
      }
    }
    const ended = finalize || s.phase === 'crashing' || s.phase === 'gameOver';
    const distanceGoal = this.chapter === 0 && this.profile.chapters[0][2] < 500 && s.distance >= 500;
    if (!ended && s.turnsCompleted === this.processed.turns && !distanceGoal) return;
    const delta = { turns: Math.max(0, s.turnsCompleted - this.processed.turns), perfect: Math.max(0, s.perfectTurns - this.processed.perfect),
      good: Math.max(0, s.goodTurns - this.processed.good), slingshots: Math.max(0, s.slingshots - this.processed.slingshots) };
    this.processed = { turns: s.turnsCompleted, perfect: s.perfectTurns, good: s.goodTurns, slingshots: s.slingshots };
    const sample = { bends: s.turnsCompleted, overdrives:s.overdrives, score: Math.floor(s.score), distance: Math.floor(s.distance), chain: s.combo, bestChain: s.bestCombo,
      perfect: s.perfectTurns, slingshots: s.slingshots, teaching: s.slingshots > 0 ? 3 : s.goodTurns + s.perfectTurns > 0 ? 2 : s.turnsCompleted > 0 ? 1 : 0 };
    const before = this.profile;
    this.change(p => {
      const chapters = p.chapters.map(values => [...values]);
      const current = activeChapter(p);
      if (current >= 0) {
        const v = chapters[current];
        if (current === 0) { v[0] += delta.good + delta.perfect; v[2] = Math.max(v[2], sample.distance); }
        if (current === 1) { v[0] += delta.perfect; v[2] += delta.slingshots; }
        if (current === 2) { v[0] = Math.max(v[0], sample.perfect); v[2] += delta.slingshots; }
        v[1] = Math.max(v[1], sample.bestChain);
        chapters[current] = v.map((value, i) => Math.min(value, CHAPTERS[current].goals[i].target));
      }
      return { ...p, chapters, teachingStage: Math.max(p.teachingStage, sample.teaching),
        best: { bends: Math.max(p.best.bends, sample.bends), overdrives: Math.max(p.best.overdrives, sample.overdrives),
          score: Math.max(p.best.score, sample.score), distance: Math.max(p.best.distance, sample.distance),
          chain: Math.max(p.best.chain, sample.bestChain), slingshots: Math.max(p.best.slingshots, sample.slingshots) },
        lifetime: { turns: p.lifetime.turns + delta.turns, perfect: p.lifetime.perfect + delta.perfect, slingshots: p.lifetime.slingshots + delta.slingshots } };
    });
    const current = activeChapter(before);
    if (current >= 0) {
      CHAPTERS[current].goals.forEach((goal, i) => {
        if (before.chapters[current][i] < goal.target && this.profile.chapters[current][i] >= goal.target) {
          const text = `${goal.label}: complete`;
          this.completedGoals = [...this.completedGoals, text]; this.notify(s, 'objective', text);
        }
      });
      if (chapterComplete(this.profile, current)) {
        this.notify(s, 'chapter', `${CHAPTERS[current].reward} unlocked!`);
        this.completedGoals = [...this.completedGoals, `${CHAPTERS[current].reward} unlocked`];
      }
    }
    this.chapter = activeChapter(this.profile);
    if (ended) this.finalized = true;
  }
}
