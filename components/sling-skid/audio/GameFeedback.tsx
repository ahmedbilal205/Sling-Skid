import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { getGameRuntimeState, useGameStore } from '../store/gameStore';
import { useGameEvents } from '../scene/useGameEvents';
import { playGameSound, prepareGameAudio, resetGameAudio, syncGameAudio } from './gameAudio';
export default function GameFeedback() {
  const timer = useRef(0), edgeCooldown = useRef(0);
  useEffect(() => {
    const cleanup = prepareGameAudio();
    const unsubscribe = useGameStore.subscribe((s, previous) => {
      if (s.runId !== previous.runId) { resetGameAudio(); timer.current = 0; edgeCooldown.current = 0; }
      if (s.runId !== previous.runId || s.phase !== previous.phase || s.settings.sound !== previous.settings.sound) syncGameAudio();
    });
    return () => { unsubscribe(); cleanup(); };
  }, []);
  useGameEvents(event => {
    const s = getGameRuntimeState();
    if (s.phase === 'paused') return;
    if (event.type !== 'turn' || event.result.quality !== 'weak') playGameSound(event.type);
    if (!s.settings.haptics || Platform.OS === 'web') return;
    if (event.type === 'attach') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (event.type === 'burst') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (event.type === 'crash') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  });
  useFrame((_, delta) => {
    timer.current += delta; edgeCooldown.current -= delta;
    if (timer.current < 0.1) return;
    timer.current = 0; syncGameAudio();
    const s = getGameRuntimeState();
    if (s.phase === 'playing' && s.settings.haptics && s.edgeWarning > 0.55 && edgeCooldown.current <= 0 && Platform.OS !== 'web') {
      edgeCooldown.current = 0.65;
      void Haptics.selectionAsync().catch(() => {});
    }
  });
  return null;
}
