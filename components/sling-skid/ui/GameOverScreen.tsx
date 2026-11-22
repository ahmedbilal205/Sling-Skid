import { Platform, Animated, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGameStore } from '../store/gameStore';
import { useProfileStore } from '../profile/profileStore';
import GameButton from './GameButton';
import { UI, uiStyles } from './styles';
export default function GameOverScreen() {
  const phase = useGameStore(s => s.phase), mode = useGameStore(s => s.mode);
  const reduced = useGameStore(s => s.settings.reducedMotion), score = useGameStore(s => Math.floor(s.score));
  const best = useProfileStore(s => s.profile.best.score), previousBest = useProfileStore(s => s.previousBest);
  const goals = useProfileStore(s => s.completedGoals);
  const [opacity] = useState(() => new Animated.Value(0));
  const [counter] = useState(() => new Animated.Value(0));
  const [displayScore, setDisplayScore] = useState(0);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  useEffect(() => {
    if (phase !== 'gameOver' || mode !== 'endless') return;
    opacity.setValue(0); counter.setValue(0);
    const listener = counter.addListener(({ value }) => setDisplayScore(Math.round(value)));
    const animation = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: reduced ? 0 : 180, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(counter, { toValue: score, duration: reduced ? 0 : 600, useNativeDriver: false }),
    ]);
    animation.start();
    return () => { animation.stop(); counter.removeListener(listener); };
  }, [phase, mode, reduced, opacity, counter, score]);
  if (phase !== 'gameOver' || mode !== 'endless') return null;
  const s = useGameStore.getState();
  const cause = s.crashCause === 'inside' ? 'Pulled too far inside.' : s.crashCause === 'outside' ? 'Drifted too far outside.' : 'A wheel crossed the road edge.';
  const heading = s.crashCause === 'inside' ? 'A little too much swing.' : s.crashCause === 'outside' ? 'The bend got away.' : 'The grass can wait.';
  const tip = !s.hasPulledIn ? 'Hold at the bend to turn. Released, the car travels straight.'
    : s.crashCause === 'inside' ? 'Holding keeps you turning. Release when aimed down the exit.'
    : s.crashCause === 'outside' ? 'Grab earlier or hold longer. Aim down the straight before releasing.'
    : 'Aim down the next straight before releasing.';
  const improvement = Math.max(0, score - previousBest);
  return <View style={[uiStyles.overlay, styles.overlay, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
    <Animated.View style={[styles.container, { opacity, maxHeight: height - insets.top - insets.bottom - 32 }]}>
      <ScrollView bounces={false} contentContainerStyle={uiStyles.panel}>
        <Text style={uiStyles.eyebrow}>{improvement > 0 ? 'NEW PERSONAL BEST' : 'ONE MORE TURN?'}</Text>
        <Text style={styles.heading}>{heading}</Text>
        <View style={styles.scoreRow}><Text style={styles.score}>{(reduced ? score : displayScore).toLocaleString()}</Text><Text style={styles.points}>POINTS</Text></View>
        <Text style={styles.best}>Best {best.toLocaleString()}{improvement > 0 ? ` · Improved by ${improvement.toLocaleString()}` : previousBest > 0 ? ` · ${Math.max(0, previousBest - score).toLocaleString()} from your best` : ''}</Text>
        <GameButton label="Retry" style={{ marginTop: 18 }} onPress={() => s.startGame()} />
        <GameButton label="Replay this road" secondary style={{ marginTop: 8 }} onPress={() => s.startGame(s.seed)} />
        <View style={styles.stats}>
          {[['DISTANCE', `${Math.floor(s.distance)} m`], ['PERFECT', `${s.perfectTurns}/${s.turnsCompleted}`], ['SLINGSHOTS', String(s.slingshots)]].map(([label, value]) =>
            <View key={label} style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>)}
        </View>
        <Text style={styles.best}>Best chain {s.bestCombo} · Close calls {s.closeCalls}</Text>
        {goals.length > 0 && <View style={styles.goals}>{goals.map((goal, i) => <Text key={`${i}:${goal}`} style={styles.goal}>✓ {goal}</Text>)}</View>}
        <View style={styles.reason}><Text style={styles.cause}>{cause}</Text><Text style={uiStyles.body}>{tip}</Text></View>
        <GameButton label="Main menu" secondary onPress={s.returnToMenu} />
      </ScrollView>
    </Animated.View>
  </View>;
}
const styles = StyleSheet.create({
  overlay: { justifyContent: 'center', paddingHorizontal: 20 },
  container: { width: '100%', maxWidth: 420, alignSelf: 'center', borderRadius: 24, overflow: 'hidden' },
  heading: { color: UI.cream, fontSize: 26, lineHeight: 30, fontWeight: '900', marginTop: 9 },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: 9, marginTop: 12 },
  score: { fontSize: 46, lineHeight: 54, fontWeight: '900', letterSpacing: -2, color: UI.cream, fontVariant: ['tabular-nums'] },
  points: { color: UI.muted, fontSize: 11, fontWeight: '800' }, best: { color: UI.muted, fontSize: 13, lineHeight: 19 },
  stats: { flexDirection: 'row', gap: 8, paddingVertical: 15 }, stat: { flex: 1 },
  statValue: { color: UI.cyan, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { color: UI.muted, fontSize: 10, fontWeight: '700', marginTop: 4 },
  reason: { marginVertical: 18, gap: 4 }, cause: { color: UI.cream, fontWeight: '700', fontSize: 14 },
  goals: { gap: 4, marginTop: 14 }, goal: { color: UI.cyan, fontSize: 13, lineHeight: 18 },
});
