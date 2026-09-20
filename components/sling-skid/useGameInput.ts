import { useCallback, useEffect, useRef } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Platform } from 'react-native';
import { getGameRuntimeState, pauseGameRuntime, releaseSlingRuntime, resumeGameRuntime, triggerSlingRuntime, useGameStore } from './store/gameStore';
import { setGameAudioForeground, unlockGameAudio } from './audio/gameAudio';
export function useGameInput() {
  const source = useRef<string | null>(null);
  const begin = useCallback((id: string) => {
    if (getGameRuntimeState().phase !== 'playing' || source.current !== null) return;
    source.current = id; unlockGameAudio(); triggerSlingRuntime();
  }, []);
  const end = useCallback((id: string, reward = true) => {
    if (source.current !== id) return;
    source.current = null; releaseSlingRuntime(reward);
  }, []);
  const cancel = useCallback(() => { source.current = null; releaseSlingRuntime(false); }, []);
  useEffect(() => {
    const unsubscribe = useGameStore.subscribe((next, previous) => {
      if (next.runId !== previous.runId || next.phase !== 'playing') source.current = null;
    });
    const app = AppState.addEventListener('change', state => {
      setGameAudioForeground(state === 'active');
      if (state !== 'active') { cancel(); pauseGameRuntime(); }
    });
    const back = Platform.OS === 'android' ? BackHandler.addEventListener('hardwareBackPress', () => {
      const s = getGameRuntimeState();
      if (s.phase === 'playing' || s.phase === 'crashing') { cancel(); pauseGameRuntime(); return true; }
      if (s.phase === 'paused') { unlockGameAudio(); resumeGameRuntime(); return true; }
      return false;
    }) : null;
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
      if (alive && enabled) useGameStore.getState().setSettings({ reducedMotion: true });
    }).catch(() => {});
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => useGameStore.getState().setSettings({ reducedMotion: enabled }));
    return () => { alive = false; cancel(); unsubscribe(); app.remove(); back?.remove(); motion.remove(); };
  }, [cancel]);
  return { begin, end, cancel };
}
