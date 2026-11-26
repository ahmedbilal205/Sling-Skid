import type { CrashContact, GameRuntimeState } from '../store/types';
import { recordsBeaten, SCORE_RECORD_WINDOW, type ProgressNotice } from '../profile/ProgressService';
import { activeChapter, CHAPTERS, type PlayerProfile } from '../profile/profile';
import { CHARGE_SECONDS, OVERDRIVE_CHAIN } from '../store/constants';
import { canEarnComeback, goldCatchDistance, goldCatchReady, goldReleaseReady, overdriveReleaseReady } from '../track/exitLine';
import { describeBend } from '../track/trackGenerator';
import { LESSONS } from '../track/practiceRoad';

const crashTips: Record<NonNullable<CrashContact['correction']>, string> = {
  grab: 'Hold before the striped entry.',
  earlier: 'Release a little earlier.',
  later: 'Release a little later.',
  previousEarlier: 'Release a little earlier on the previous bend.',
  previousLater: 'Release a little later on the previous bend.',
};

export function crashTip(correction?: CrashContact['correction']) {
  return correction ? crashTips[correction] : null;
}

export function selectResultFocus(
  run: Pick<GameRuntimeState, 'launchChain' | 'bestLaunchChain' | 'overdrives' | 'comebackOverdrives' | 'turnsCompleted' | 'score' | 'lastTurn'
    | 'slingshots' | 'linkedLaunches' | 'tripleLinks' | 'goldLines'>,
  profile: PlayerProfile,
  previousScore: number,
  previousBends: number,
) {
  const chapter = activeChapter(profile);
  const nearest = chapter < 0 ? null : CHAPTERS[chapter].goals
    .map((goal, index) => ({ ...goal, value: profile.chapters[chapter][index] }))
    .filter(goal => goal.value < goal.target)
    .sort((a, b) => b.value / b.target - a.value / a.target)[0];
  const mastery = nearest ? `Next goal · ${nearest.label} · ${nearest.value}/${nearest.target}` : '';
  const nearOverdrive = run.launchChain === OVERDRIVE_CHAIN - 1 || !!run.lastTurn?.missedOverdrive
    || (run.overdrives === 0 && run.bestLaunchChain === OVERDRIVE_CHAIN - 1);
  const remainingBends = previousBends + 1 - run.turnsCompleted;
  const { bends: bendRecord, score: scoreRecord } = recordsBeaten(run, previousScore, previousBends);
  const record = bendRecord && scoreRecord ? 'New bend and score records'
    : bendRecord ? 'New bend record' : scoreRecord ? 'New score record' : '';
  const bendTarget = previousBends > 0 && remainingBends > 0 && remainingBends <= 2 ? remainingBends : 0;
  const remainingPoints = previousScore + 1 - Math.floor(run.score);
  const scoreTarget = !bendTarget && previousScore > 0 && remainingPoints > 0 && remainingPoints <= SCORE_RECORD_WINDOW
    ? remainingPoints : 0;
  const earned = run.tripleLinks > 0 ? (run.tripleLinks === 1 ? 'Triple Link earned' : `${run.tripleLinks} Triple Links earned`)
    : run.goldLines > 0 ? (run.goldLines === 1 ? 'Gold Line earned' : `${run.goldLines} Gold Lines earned`)
    : run.comebackOverdrives > 0 ? 'Overdrive rebuilt'
    : nearOverdrive ? `One launch short of ${run.overdrives > 0 ? 'another ' : ''}Overdrive`
    : run.overdrives > 0 ? (run.overdrives === 1 ? 'Overdrive earned' : `${run.overdrives} Overdrives earned`)
    : run.linkedLaunches > 0 ? (run.linkedLaunches === 1 ? 'Linked Launch earned' : `${run.linkedLaunches} Linked Launches earned`)
    : run.slingshots === 1 ? (run.launchChain === 1 ? 'Slingshot earned · 1 of 3 for Overdrive' : 'Slingshot earned')
    : run.slingshots > 1 ? `${run.slingshots} slingshots earned` : '';
  const headline = earned || (!record && !bendTarget && !scoreTarget && nearest && nearest.value > 0 ? mastery : '');
  const goldHeadline = run.tripleLinks > 0 || run.goldLines > 0 || nearOverdrive || run.overdrives > 0;
  const oneLaunchAway = nearOverdrive && !run.comebackOverdrives && run.tripleLinks === 0 && run.goldLines === 0;
  return { record, earned, headline, goldHeadline, mastery, bendTarget, scoreTarget, oneLaunchAway };
}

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
  const pulling = s.swing.engaged && s.inputHeld;
  return s.edgeWarning > .45 || (s.swing.releaseReady && pulling) || (arc?.type === 'arc' &&
    ((arc.id <= s.lastScoredTurnId && pulling) || s.edgeWarning > .35));
}
const REWARD_SECONDS = .95;
function recentRewards(s: GameRuntimeState) {
  let primary: Extract<GameRuntimeState['events'][number], { type: 'turn' | 'goldLine' | 'carry' }> | undefined;
  let closeCall: Extract<GameRuntimeState['events'][number], { type: 'closeCall' }> | undefined;
  for (let i = s.events.length - 1; i >= 0; i--) {
    const event = s.events[i];
    if (event.runId !== s.runId) continue;
    const fresh = s.elapsed - event.time < REWARD_SECONDS;
    if (!fresh && (primary || !closeCall || closeCall.time - event.time >= REWARD_SECONDS)) break;
    if (event.type === 'closeCall' && fresh && !closeCall) closeCall = event;
    if (!primary) {
      const paired = closeCall && event.type === 'turn' && event.result.turnId === closeCall.turnId &&
        closeCall.time - event.time < REWARD_SECONDS;
      if ((fresh || paired) && (event.type === 'turn' || event.type === 'goldLine' || (event.type === 'carry' && event.recovered))) primary = event;
    }
    if (primary && closeCall) break;
  }
  return { reward: primary ?? closeCall, closeCall };
}
export function recentReward(s: GameRuntimeState) {
  return recentRewards(s).reward;
}
export function recentlyMissedOverdrive(s: GameRuntimeState) {
  if (s.phase !== 'playing' || s.launchChain !== 0 || !s.lastTurn?.missedOverdrive) return false;
  const reward = recentReward(s);
  return reward?.type === 'turn' && reward.result.turnId === s.lastTurn.turnId && s.elapsed - reward.time < .65;
}
export function visibleProgressNotice(s: GameRuntimeState, notices: ProgressNotice[]) {
  return s.mode === 'endless' && !hasCriticalInstruction(s) && !goldCatchReady(s) && !recentReward(s) && s.turnsCompleted > 0
    ? selectProgressNotice(notices, s.runId, s.elapsed) : undefined;
}
export function selectDrivingFeedback(s: GameRuntimeState, teachingStage: number, notices: ProgressNotice[]) {
  const arc = s.segments[s.activeArcIndex], next = s.segments[s.nextArcIndex];
  const active = arc?.type === 'arc', charged = s.swing.chargedTime >= CHARGE_SECONDS;
  const releaseReady = s.swing.engaged && s.swing.releaseReady;
  const exiting = active && arc.id <= s.lastScoredTurnId && s.swing.engaged, held = s.inputHeld;
  const distance = next ? next.startS - s.pathS : Infinity;
  const guide = s.settings.exitGuide || s.mode === 'practice';
  const stage = s.mode === 'practice' ? s.practice.lessonId : teachingStage;
  const catchGold = goldCatchReady(s);
  const critical = hasCriticalInstruction(s) || catchGold;
  const approach = next?.type === 'arc' && distance > 0 && distance < s.speed * 2.5
    ? `${describeBend(next)} · ${Math.ceil(distance)} M` : '';
  const link = s.segments[s.nextArcIndex + 1];
  const goldCatch = next?.type === 'arc' && link?.type === 'straight' && distance < s.speed
    ? goldCatchDistance(s, next, link) : undefined;
  const approachingGold = goldCatch !== undefined && distance + goldCatch > 0;
  const approachingSwitch = distance > 0 && distance < s.speed * .85
    && next?.type === 'arc' && link?.type === 'straight' && link.quickSwitch;
  const nextLink = s.segments[s.nextArcIndex + 3];
  const previousLink = s.segments[s.nextArcIndex - 1];
  const current = s.segments[s.currentSegmentIndex];
  const practiceHandoff = stage === 2 && current?.type === 'straight' && !!current.quickSwitch && !s.swing.engaged;
  const tripleApproach = approachingSwitch && (link.quickSwitch === 2 ||
    (nextLink?.type === 'straight' && nextLink.quickSwitch === 2));
  const linkMissed = tripleApproach && link.quickSwitch === 2 && previousLink?.type === 'straight'
    && previousLink.quickSwitch === 1 && s.lastTurn?.slingshot === false && s.lastTurn.turnId === next.id - 2;
  const linkFinish = distance > 0 && distance < s.speed &&
    previousLink?.type === 'straight' && previousLink.quickSwitch === 2 && s.lastTurn?.slingshot && s.lastTurn.turnId === next.id - 2;
  const exit = s.segments[s.activeArcIndex + 1];
  const gold = active && exit?.type === 'straight' && exit.goldLine;
  const shootsGold = goldReleaseReady(s);
  const extendsOverdrive = overdriveReleaseReady(s);
  const comebackReady = charged && canEarnComeback(s);
  const text = s.mode === 'endless' ? held && releaseReady ? shootsGold ? 'GOLD LINE · RELEASE' : extendsOverdrive ? 'RELEASE · EXTEND OVERDRIVE'
    : comebackReady ? 'RELEASE · COMEBACK' : 'RELEASE'
    : exiting && held ? 'RELEASE'
    : !s.hasPulledIn && s.turnsCompleted === 0 && approach && !held ? 'HOLD TO CATCH THE ANCHOR'
    : s.edgeWarning > .45 ? 'ROAD EDGE' : catchGold ? 'GOLD LINE · HOLD'
      : linkFinish ? s.lastTurn?.linkedLaunch ? 'TRIPLE LINK · ONE TO GO' : 'LINKED LAUNCH · ONE TO GO'
      : linkMissed ? 'LINK THE LAST TWO'
      : approachingGold ? 'GOLD LINE · CATCH AT GOLD' : tripleApproach ? link.sameDirection
        ? link.quickSwitch === 2 ? 'TRIPLE LINK · SAME-SIDE FINISH' : 'TRIPLE LINK · SAME-SIDE START' : 'TRIPLE LINK · CONNECT THREE'
      : approachingSwitch ? link.sameDirection ? 'SAME-SIDE LINK · RELEASE AND REGRAB' : 'QUICK SWITCH · LINK TWO LAUNCHES'
      : gold && s.swing.cornerProgress > .62 && s.swing.cornerProgress < .75 ? 'AIM FOR THE GOLD LINE' : ''
    : releaseReady && held ? charged ? 'RELEASE NOW · SLINGSHOT' : 'RELEASE · EXIT STRAIGHT'
    : exiting && held ? 'RELEASE · YOU’RE STILL TURNING'
    : active && !held && s.swing.turnId === arc.id && s.swing.cornerProgress < .88 && s.swing.missedRelease === 'outside' ? 'HOLD AGAIN TO PULL IN'
    : s.edgeWarning > .35 && active ? s.swing.radialError < 0 ? 'RELEASE · OPEN YOUR LINE' : 'HOLD · TURN MORE'
    : practiceHandoff ? held ? 'NEXT CATCH QUEUED' : 'HOLD AGAIN FOR THE NEXT CATCH'
    : next?.type === 'arc' && distance > 0 && distance < s.speed * 2.5 ? `${describeBend(next)} · ${Math.ceil(distance)} M`
    : stage === 0 ? active ? held ? 'HOLD THE BEND · RELEASE TO GO STRAIGHT' : 'HOLD TO TURN' : 'HOLD AT THE BEND'
    : stage === 1 && active ? guide ? 'AIM THE DASHES DOWN THE EXIT' : 'AIM DOWN THE EXIT'
    : stage === 2 && active && arc.id > s.lastScoredTurnId && !s.swing.releaseCandidate
      ? !held ? 'HOLD TO CATCH' : charged ? 'CHARGED · WAIT FOR CYAN ALIGNMENT' : 'HOLD · BUILD AMBER CHARGE' : '';
  const { reward, closeCall } = recentRewards(s);
  const pairedCloseCall = reward?.type === 'turn' && closeCall?.turnId === reward.result.turnId ? closeCall : undefined;
  const notice = selectProgressNotice(notices, s.runId, s.elapsed);
  let title = '', points = '', recovery = '', key = '', positive = false;
  if (!critical && reward?.type === 'turn') {
    const turn = reward.result;
    const carriesSpeed = turn.centredCarry || (s.lastTurn?.centredCarry && s.lastTurn.turnId === turn.turnId);
    title = turn.overdriveExtended ? 'OVERDRIVE EXTENDED' : turn.tripleLink ? 'TRIPLE LINK'
      : turn.comebackOverdrive ? 'COMEBACK OVERDRIVE'
      : turn.overdrive ? turn.linkedLaunch ? 'OVERDRIVE · LINKED LAUNCH' : 'OVERDRIVE'
      : turn.linkedLaunch ? 'LINKED LAUNCH'
      : turn.recoverySlingshot ? 'RECOVERY SLINGSHOT'
      : turn.comebackLaunch ? 'COMEBACK SLINGSHOT'
      : turn.slingshot ? (turn.quality === 'perfect' ? 'PERFECT TURN · SLINGSHOT' : 'SLINGSHOT!') : turn.quality === 'perfect' ? 'PERFECT TURN' : turn.quality === 'good' ? 'NICE TURN' : 'WEAK TURN';
    points = `+${turn.overdrivePoints ?? turn.points}`;
    if (pairedCloseCall) recovery = `CLOSE CALL +${pairedCloseCall.points}`;
    else if (turn.overdrivePoints) {
      const grade = turn.quality === 'weak' ? 'WIDE TURN' : turn.quality === 'perfect' ? 'PERFECT TURN' : 'GOOD TURN';
      recovery = `${grade} +${turn.points.toLocaleString()}${turn.quality === 'weak' ? ' · ×1' : carriesSpeed ? ' · SPEED CARRIED' : ''}`;
    } else if (turn.linkedRecoveryCarry) recovery = turn.quality === 'weak' ? 'LONGER BOOST · WIDE TURN ×1' : 'LONGER BOOST';
    else if (turn.slingshot && turn.quality === 'weak') recovery = 'WIDE TURN · ×1';
    else if (turn.overdriveExtended && turn.linkedLaunch) recovery = 'LINKED LAUNCH';
    else if (carriesSpeed) recovery = 'SPEED INTO NEXT BEND';
    key = `turn:${reward.id}`; positive = turn.slingshot || turn.quality !== 'weak';
  } else if (!critical && reward?.type === 'goldLine') {
    title = reward.overdrive ? 'GOLD LINE · OVERDRIVE' : 'GOLD LINE';
    points = `+${reward.points}`; key = `gold:${reward.id}`; positive = true;
  } else if (!critical && reward?.type === 'carry') {
    title = 'TURN SAVED';
    points = s.multiplier > 1 ? `×${s.multiplier} MULTIPLIER KEPT` : '';
    key = 'carry:' + reward.id; positive = true;
  } else if (!critical && reward?.type === 'closeCall') {
    title = 'CLOSE CALL'; points = `+${reward.points}`; key = `edge:${reward.id}`; positive = true;
  } else if (!critical && notice && s.mode === 'endless' && s.turnsCompleted > 0) {
    title = notice.text; key = `notice:${notice.id}`; positive = true;
  }
  return { text: title && s.mode === 'endless' ? '' : text, title, points, recovery, key, positive, critical, ready: releaseReady && charged,
    showCloseCall: !critical && (!!pairedCloseCall || reward?.type === 'closeCall'),
    practiceTitle: s.mode === 'practice' ? `${s.practice.lessonId + 1}/3 · ${LESSONS[s.practice.lessonId].title}` : '' };
}
