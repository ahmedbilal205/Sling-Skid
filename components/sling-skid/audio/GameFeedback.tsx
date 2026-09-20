import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { getGameRuntimeState, useGameStore } from '../store/gameStore';
import { useGameEvents } from '../scene/useGameEvents';
import { handleGameAudioEvent, prepareGameAudio, syncGameAudio } from './gameAudio';
import { isSkidTurn } from './AudioController';
export default function GameFeedback() {
  const timer = useRef(0), edgeCooldown = useRef(0), skidTurn = useRef(false);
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
    if (!s.settings.haptics || Platform.OS === 'web') return;
    if (event.type === 'attach') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (event.type === 'burst') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (event.type === 'crash') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  });
  useFrame((_, delta) => {
    timer.current += delta; edgeCooldown.current -= delta;
    const inSkidTurn = isSkidTurn(getGameRuntimeState());
    const crossedSkidBoundary = inSkidTurn !== skidTurn.current;
    skidTurn.current = inSkidTurn;
    // Turn transitions must not wait for the continuous mix's 30 Hz throttle.
    if (!crossedSkidBoundary && timer.current < 1 / 30) return;
    const dt = timer.current; timer.current = 0; syncGameAudio(dt);
    const s = getGameRuntimeState();
    if (s.phase === 'playing' && s.settings.haptics && s.edgeWarning > .55 && edgeCooldown.current <= 0 && Platform.OS !== 'web') {
      edgeCooldown.current = .65;
      void Haptics.selectionAsync().catch(() => {});
    }
  }, -19);
  return null;
}
