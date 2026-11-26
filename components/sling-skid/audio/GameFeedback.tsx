import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { getGameRuntimeState, useGameStore } from '../store/gameStore';
import { useGameEvents } from '../scene/useGameEvents';
import { handleGameAudioEvent, playMechanicalCue, playProgressSound, prepareGameAudio, syncGameAudio } from './gameAudio';
import { getWreck } from '../crash/wreckScene';
import { isSkidTurn } from './AudioController';
import { requestGameHaptic } from './gameHaptics';
import { useProfileStore } from '../profile/profileStore';
import { visibleProgressNotice } from '../ui/feedbackPolicy';
export default function GameFeedback() {
  const timer = useRef(0), edgeCooldown = useRef(0), skidTurn = useRef(false);
  const impact = useRef({ run:-1, time:-1 });
  const noticeCursor = useRef(0), bestCueRun = useRef(-1), previousPhase = useRef('menu');
  useEffect(() => {
    const cleanup = prepareGameAudio();
    const unsubscribe = useGameStore.subscribe((s, previous) => {
      if (s.runId !== previous.runId) { timer.current = 0; edgeCooldown.current = 0; }
      if (s.runId !== previous.runId || s.phase !== previous.phase || s.settings !== previous.settings
        || isSkidTurn(s) !== isSkidTurn(previous)) syncGameAudio();
    });
    return () => { unsubscribe(); cleanup(); };
  }, []);
  useGameEvents(event => {
    handleGameAudioEvent(event);
    const s = getGameRuntimeState();
    if (event.runId !== s.runId || s.phase === 'paused' || s.elapsed - event.time > .16
      || ((s.phase === 'crashing' || s.phase === 'gameOver') && event.type !== 'crash')) return;
    if (event.type === 'start' || event.type === 'attach' || event.type === 'closeCall') requestGameHaptic(1);
    if (event.type === 'carry' && event.recovered) requestGameHaptic(1);
    if (event.type === 'turn' && !event.result.slingshot) {
      const record = useProfileStore.getState().bendRecord;
      if (record?.runId === s.runId && record.turnId === event.result.turnId && s.edgeWarning <= .45) {
        if (event.result.quality !== 'perfect' && bestCueRun.current !== s.runId) {
          bestCueRun.current = s.runId;
          playProgressSound('personalBest');
        }
        requestGameHaptic(2);
      }
    }
    if (event.type === 'burst') requestGameHaptic(event.linked ? 3 : 2);
    if (event.type === 'goldLine') requestGameHaptic(2);
    if (event.type === 'overdrive') requestGameHaptic(3);
    if (event.type === 'crash') requestGameHaptic(3, false, true);
    if (event.type === 'practiceComplete' && event.success) requestGameHaptic(3);
  });
  useFrame((_, delta) => {
    const s = getGameRuntimeState();
    const wreck = getWreck(s.runId);
    if (impact.current.run !== s.runId) impact.current = {run:s.runId,time:-1};
    if (wreck && s.phase !== 'paused' && wreck.lastImpactTime > impact.current.time) {
      const gap = wreck.lastImpactTime-impact.current.time;
      impact.current.time = wreck.lastImpactTime;
      if (gap > .12 && wreck.impact > 3) playMechanicalCue('propImpact',Math.min(1,wreck.impact/12));
    }
    const progress = useProfileStore.getState();
    const notice = visibleProgressNotice(s, progress.notices);
    if (s.phase === 'playing' && notice && notice.id > noticeCursor.current) {
      noticeCursor.current = notice.id;
      if (notice.type === 'chapter') { playProgressSound('chapter'); requestGameHaptic(3); }
      if (notice.type === 'personalBest' && bestCueRun.current !== s.runId) {
        bestCueRun.current = s.runId;
        playProgressSound('personalBest'); requestGameHaptic(2);
      }
    }
    if (s.phase === 'gameOver' && previousPhase.current !== 'gameOver') playProgressSound('results');
    previousPhase.current = s.phase;
    timer.current += delta; edgeCooldown.current -= delta;
    const inSkidTurn = isSkidTurn(getGameRuntimeState());
    const crossedSkidBoundary = inSkidTurn !== skidTurn.current;
    skidTurn.current = inSkidTurn;
    // Turn transitions must not wait for the continuous mix's 30 Hz throttle.
    if (!crossedSkidBoundary && timer.current < 1 / 30) return;
    const dt = timer.current; timer.current = 0; syncGameAudio(dt);
    if (s.phase === 'playing' && s.edgeWarning > .55 && edgeCooldown.current <= 0) {
      edgeCooldown.current = .65;
      requestGameHaptic(1);
    }
  }, -19);
  return null;
}
