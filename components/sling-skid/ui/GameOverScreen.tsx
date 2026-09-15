import { Platform, Animated, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGameStore } from '../store/gameStore';
import { unlockGameAudio } from '../audio/gameAudio';
import GameButton from './GameButton';
import { UI, uiStyles } from './styles';
export default function GameOverScreen() {
  const phase = useGameStore(s => s.phase);
  const reduced = useGameStore(s => s.settings.reducedMotion);
  const [opacity] = useState(() => new Animated.Value(0));
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  useEffect(() => {
    opacity.setValue(0);
    if (phase === 'gameOver') Animated.timing(opacity, { toValue: 1, duration: reduced ? 0 : 240, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [phase, reduced, opacity]);
  if (phase !== 'gameOver') return null;
  const s = useGameStore.getState();
  const cause = s.crashCause === 'inside' ? 'Pulled too far inside.' : s.crashCause === 'outside' ? 'Drifted too far outside.' : 'A wheel crossed the road edge.';
  const tip = !s.hasPulledIn ? 'Hold at the bend to turn. Released, the car travels straight.'
    : s.crashCause === 'inside' ? 'Holding keeps you turning. Release when aimed down the exit.'
    : s.crashCause === 'outside' ? s.settings.exitGuide
      ? 'Grab earlier or hold longer. Use the dashed line to aim your release.'
      : 'Grab earlier or hold longer. Aim down the straight before releasing.'
    : 'Aim down the next straight before releasing. There is no automatic steering.';
  return <View style={[uiStyles.overlay, styles.overlay, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
    <Animated.View style={[styles.container, { opacity, maxHeight: height - insets.top - insets.bottom - 32,
      transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 16, 0] }) }] }]}>
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={uiStyles.panel}>
        <Text style={uiStyles.eyebrow}>THAT WAS A GOOD RIDE</Text>
        <Text style={[uiStyles.title, { marginTop: 9 }]}>One more turn?</Text>
        <View style={styles.scoreRow}><Text style={styles.score}>{Math.floor(s.score).toLocaleString()}</Text><Text style={styles.points}>POINTS</Text></View>
        <View style={styles.stats}>
          {[['DISTANCE', `${Math.floor(s.distance)} m`], ['PERFECT TURNS', `${s.perfectTurns}/${s.turnsCompleted}`], ['SLINGSHOTS', String(s.slingshots)]].map(([label, value]) =>
            <View key={label} style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>)}
        </View>
        <View style={styles.reason}><Text style={styles.cause}>{cause}</Text><Text style={uiStyles.body}>{tip}</Text></View>
        <GameButton label="Another run" onPress={() => { unlockGameAudio(); s.startGame(); }} />
        <GameButton label="Replay this road" secondary style={{ marginTop: 10 }} onPress={() => { unlockGameAudio(); s.startGame(s.seed); }} />
      </ScrollView>
    </Animated.View>
  </View>;
}
const styles = StyleSheet.create({
  overlay: { justifyContent: 'center', paddingHorizontal: 20 },
  container: { width: '100%', maxWidth: 400, alignSelf: 'center', borderRadius: 24, overflow: 'hidden' },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: 9, marginTop: 23 },
  score: { fontSize: 48, lineHeight: 56, fontWeight: '900', letterSpacing: -2.8, color: UI.cream, fontVariant: ['tabular-nums'] },
  points: { color: UI.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  stats: { flexDirection: 'row', gap: 8, paddingVertical: 18, borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(255,242,212,0.13)' },
  stat: { flex: 1 }, statValue: { color: UI.cyan, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { color: UI.muted, fontSize: 8, letterSpacing: 0.6, fontWeight: '700', marginTop: 6 },
  reason: { marginVertical: 20, gap: 4 }, cause: { color: UI.cream, fontWeight: '700', fontSize: 14 },
});
