import { useEffect, useState } from 'react';
import { Platform, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGameStore } from '../store/gameStore';
import { useThrottledGameSnapshot } from '../store/useThrottledGameSnapshot';
import Speedometer from './Speedometer';
import { UI, uiStyles } from './styles';
import { playUiSound } from '../audio/gameAudio';
export default function HUD() {
  const insets = useSafeAreaInsets();
  const phase = useGameStore(s => s.phase);
  const pause = useGameStore(s => s.pauseGame);
  const reduced = useGameStore(s => s.settings.reducedMotion);
  const { score, distance, speed, combo, multiplier, edge, burst } = useThrottledGameSnapshot(s => ({
    score: Math.floor(s.score), distance: Math.floor(s.distance), speed: s.speed, combo: s.combo,
    multiplier: s.multiplier, edge: Math.round(s.edgeWarning * 10) / 10, burst: s.burstRemaining > 0,
  }));
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => {
    scale.setValue(reduced ? 1 : 1.18);
    Animated.spring(scale, { toValue: 1, friction: 7, tension: 150, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [multiplier, reduced, scale]);
  if (phase !== 'playing' && phase !== 'crashing') return null;
  return <View pointerEvents="box-none" style={styles.hud}>
    <View pointerEvents="none" style={[styles.edge, { opacity: edge * 0.55 }]} />
    <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 14 }]}>
      <View pointerEvents="none"><Text style={styles.label}>SCORE</Text><Text style={[styles.score, uiStyles.shadowText]}>{score.toLocaleString()}</Text><Text style={styles.distance}>{distance} m</Text></View>
      {combo > 0 && <Animated.View pointerEvents="none" style={[styles.combo, { transform: [{ scale }] }]}><Text style={styles.comboValue}>×{multiplier}</Text><Text style={styles.comboLabel}>{combo} TURN CHAIN</Text></Animated.View>}
      <Pressable accessibilityRole="button" accessibilityLabel="Pause game" onPress={() => { pause(); playUiSound(); }} hitSlop={8} style={({ pressed }) => [styles.pause, pressed && { opacity: 0.7 }]}>
        <View style={styles.pauseBar} /><View style={styles.pauseBar} />
      </Pressable>
    </View>
    <View pointerEvents="none" style={[styles.bottom, { bottom: insets.bottom + 14 }]}>
      <Speedometer speed={speed} />
      <View style={styles.signature}><View style={[styles.statusDot, burst && { backgroundColor: UI.cyan }]} /><Text style={styles.status}>{burst ? 'SLINGSHOT' : 'SLING SKID'}</Text></View>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  hud: { ...StyleSheet.absoluteFill, zIndex: 5 },
  edge: { ...StyleSheet.absoluteFill, borderLeftWidth: 3, borderRightWidth: 3, borderColor: UI.orange },
  top: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  label: { color: UI.cream, fontSize: 8, fontWeight: '900', letterSpacing: 2, marginBottom: 3 },
  score: { color: UI.cream, fontSize: 34, lineHeight: 37, letterSpacing: -1.5, fontWeight: '900', fontVariant: ['tabular-nums'] },
  distance: { color: UI.cream, fontSize: 11, fontWeight: '600', marginTop: 2 },
  pause: { minWidth: 46, minHeight: 46, borderRadius: 16, backgroundColor: 'rgba(28,54,43,0.88)', flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
  pauseBar: { backgroundColor: UI.cream, width: 4, height: 16, borderRadius: 1 },
  combo: { backgroundColor: UI.cream, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, alignItems: 'center', marginTop: 4 },
  comboValue: { color: UI.ink, fontSize: 23, fontWeight: '900', letterSpacing: -1 },
  comboLabel: { color: UI.ink, fontSize: 7, fontWeight: '900', letterSpacing: 0.9 },
  bottom: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  signature: { flexDirection: 'row', alignItems: 'center', gap: 6 }, statusDot: { width: 5, height: 5, backgroundColor: UI.cream, borderRadius: 3 },
  status: { color: UI.cream, fontSize: 8, fontWeight: '900', letterSpacing: 1.5 },
});
