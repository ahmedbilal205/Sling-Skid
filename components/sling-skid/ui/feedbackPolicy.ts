import type { GameRuntimeState } from '../store/types';
import type { ProgressNotice } from '../profile/ProgressService';
import { CHARGE_SECONDS } from '../store/constants';
import { describeBend } from '../track/trackGenerator';
import { LESSONS } from '../track/practiceRoad';

export function selectProgressNotice(notices: ProgressNotice[], runId: number, time: number) {
  const rank = { personalBest: 3, bestApproach: 2, chapter: 1, objective: 0 };
  let selected: ProgressNotice | undefined;
  for (const n of notices) {
    if (n.runId !== runId || time - n.time < 0 || time - n.time >= 2.5) continue;
    if (!selected || rank[n.type] >= rank[selected.type]) selected = n;
  }
  return selected;
}
export function hasCriticalInstruction(s: GameRuntimeState) {
  const arc = s.segments[s.activeArcIndex];
  return (s.swing.releaseReady && s.inputHeld) || (arc?.type === 'arc' &&
    ((arc.id <= s.lastScoredTurnId && s.inputHeld) || s.edgeWarning > .35));
}
export function recentReward(s: GameRuntimeState) {
  let closeCall: Extract<GameRuntimeState['events'][number], { type: 'closeCall' }> | undefined;
  for (let i = s.events.length - 1; i >= 0; i--) {
    const event = s.events[i];
    if (event.runId !== s.runId || s.elapsed - event.time >= .95) continue;
    if (event.type === 'turn') return event;
    if (event.type === 'closeCall' && !closeCall) closeCall = event;
  }
  return closeCall;
}
export function visibleProgressNotice(s: GameRuntimeState, notices: ProgressNotice[]) {
  return s.mode === 'endless' && !hasCriticalInstruction(s) && !recentReward(s) ? selectProgressNotice(notices, s.runId, s.elapsed) : undefined;
}
export function selectDrivingFeedback(s: GameRuntimeState, teachingStage: number, notices: ProgressNotice[]) {
  const arc = s.segments[s.activeArcIndex], next = s.segments[s.nextArcIndex];
  const active = arc?.type === 'arc', charged = s.swing.chargedTime >= CHARGE_SECONDS;
  const exiting = active && arc.id <= s.lastScoredTurnId, held = s.inputHeld;
  const distance = next ? next.startS - s.pathS : Infinity;
  const guide = s.settings.exitGuide || s.mode === 'practice';
  const stage = s.mode === 'practice' ? s.practice.lessonId : teachingStage;
  const critical = hasCriticalInstruction(s);
  const text = s.swing.releaseReady && held ? charged ? 'RELEASE NOW · SLINGSHOT' : 'RELEASE · EXIT STRAIGHT'
    : exiting && held ? 'RELEASE · YOU’RE STILL TURNING'
    : s.edgeWarning > .35 && active ? s.swing.radialError < 0 ? 'RELEASE · OPEN YOUR LINE' : 'HOLD · TURN MORE'
    : next?.type === 'arc' && distance > 0 && distance < s.speed * 2.5 ? `${describeBend(next)} · ${Math.ceil(distance)} M`
    : stage === 0 ? active ? held ? 'HOLD THE BEND · RELEASE TO GO STRAIGHT' : 'HOLD TO TURN' : 'HOLD AT THE BEND'
    : stage === 1 && active ? guide ? 'AIM THE DASHES DOWN THE EXIT' : 'AIM DOWN THE EXIT'
    : stage === 2 && active ? charged ? 'CHARGED · WAIT FOR CYAN ALIGNMENT' : 'HOLD · BUILD AMBER CHARGE' : '';
  const reward = recentReward(s);
  const notice = selectProgressNotice(notices, s.runId, s.elapsed);
  let title = '', points = '', key = '', positive = false;
  if (!critical && reward?.type === 'turn') {
    title = reward.result.slingshot ? 'SLINGSHOT!' : reward.result.quality === 'perfect' ? 'BEAUTIFUL LINE' : reward.result.quality === 'good' ? 'NICE TURN' : 'TURN COMPLETE';
    points = `+${reward.result.points}`; key = `turn:${reward.id}`; positive = reward.result.quality !== 'weak';
  } else if (!critical && reward?.type === 'closeCall') {
    title = 'CLOSE CALL'; points = `+${reward.points}`; key = `edge:${reward.id}`; positive = true;
  } else if (!critical && notice && s.mode === 'endless') {
    title = notice.text; key = `notice:${notice.id}`; positive = true;
  }
  return { text, title, points, key, positive, critical, ready: s.swing.releaseReady && charged,
    practiceTitle: s.mode === 'practice' ? `${s.practice.lessonId + 1}/3 · ${LESSONS[s.practice.lessonId].title}` : '' };
}
