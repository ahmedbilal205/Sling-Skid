import { useEffect, useState } from 'react';
import { Platform, Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../store/gameStore';
import { useThrottledGameSnapshot } from '../store/useThrottledGameSnapshot';
import { useProfileStore } from '../profile/profileStore';
import OverdriveMeter from './OverdriveMeter';
import Speedometer from './Speedometer';
import { UI, uiStyles } from './styles';
import { playUiSound } from '../audio/gameAudio';
export default function HUD() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const shortLandscape = width > height && height < 400;
  const phase = useGameStore(s => s.phase);
  const pause = useGameStore(s => s.pauseGame);
  const reduced = useGameStore(s => s.settings.reducedMotion);
  const { score, turns, multiplier } = useGameStore(useShallow(s => ({
    score: Math.floor(s.score), turns: s.turnsCompleted, multiplier: s.multiplier,
  })));
  const edge = useThrottledGameSnapshot(s => Math.round(s.edgeWarning * 10) / 10);
  const mode = useGameStore(s => s.mode);
  const lesson = useGameStore(s => s.practice.lessonId);
  const bestBends = useProfileStore(s => s.previousBends);
  const chasingBest = mode === 'endless' && bestBends > 0;
  const tiedBest = chasingBest && turns === bestBends;
  const newBest = chasingBest && turns > bestBends;
  const bendsLabel = !chasingBest ? 'BENDS' : newBest ? 'BENDS · NEW BEST' : tiedBest ? 'BENDS · BEST TIED' : `BENDS · BEST ${bestBends}`;
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => {
    scale.setValue(reduced ? 1 : 1.12);
    Animated.spring(scale, { toValue: 1, friction: 7, tension: 150, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [turns, reduced, scale]);
  if (phase !== 'playing' && phase !== 'crashing') return null;
  const driving = phase === 'playing';
  return <View pointerEvents="box-none" style={styles.hud}>
    <View pointerEvents="none" style={[styles.edge, { opacity: edge * 0.55 }]} />
    <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 14 }, !driving && styles.crashTop]}>
      {driving && <Animated.View pointerEvents="none" style={{ transform:[{scale}] }}>
        <Text style={[styles.label, (tiedBest || newBest) && styles.recordTag, newBest && styles.recordLabel]}>{bendsLabel}</Text>
        <View style={shortLandscape && styles.scoreRow}>
          <Text style={[styles.score, uiStyles.shadowText, shortLandscape && styles.compactScore]}>{turns}</Text>
          <Text style={styles.distance}>{score.toLocaleString()} pts{multiplier > 1 ? ' · ×'+multiplier : ''}</Text>
        </View>
      </Animated.View>}
      {driving && (mode === 'endless' || lesson === 2) && <OverdriveMeter />}
      <Pressable accessibilityRole="button" accessibilityLabel="Pause game" onPress={() => { pause(); playUiSound(); }} hitSlop={8} style={({ pressed }) => [styles.pause, pressed && { opacity: 0.7 }]}>
        <View style={styles.pauseBar} /><View style={styles.pauseBar} />
      </Pressable>
    </View>
    {driving && <View pointerEvents="none" style={[styles.bottom, { bottom: insets.bottom + 14 }]}>
      <Speedometer />
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  hud: { ...StyleSheet.absoluteFill, zIndex: 5 },
  edge: { ...StyleSheet.absoluteFill, borderLeftWidth: 3, borderRightWidth: 3, borderColor: UI.orange },
  top: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  crashTop: { justifyContent: 'flex-end' },
  label: { color: UI.cream, fontSize: 8, fontWeight: '900', letterSpacing: 2, marginBottom: 3 },
  recordTag: { alignSelf: 'flex-start', backgroundColor: UI.ink, borderRadius: 5, paddingHorizontal: 6, lineHeight: 14 },
  recordLabel: { color: UI.cyan },
  scoreRow: { flexDirection: 'row', gap: 9, alignItems: 'baseline' },
  score: { color: UI.cream, fontSize: 34, lineHeight: 37, letterSpacing: -1.5, fontWeight: '900', fontVariant: ['tabular-nums'] },
  compactScore: { fontSize: 28, lineHeight: 30 },
  distance: { color: UI.cream, fontSize: 11, fontWeight: '600', marginTop: 2 },
  pause: { minWidth: 46, minHeight: 46, borderRadius: 16, backgroundColor: 'rgba(28,54,43,0.88)', flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
  pauseBar: { backgroundColor: UI.cream, width: 4, height: 16, borderRadius: 1 },
  bottom: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
