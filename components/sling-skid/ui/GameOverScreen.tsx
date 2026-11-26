import { Animated, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { startResultActionRuntime, useGameStore } from '../store/gameStore';
import { OVERDRIVE_CHAIN, OVERDRIVE_STREAK_POINTS } from '../store/constants';
import { useProfileStore } from '../profile/profileStore';
import { district, places } from '../track/roadsidePlacement';
import { crashTip, selectResultFocus } from './feedbackPolicy';
import GameButton from './GameButton';
import { UI, uiStyles } from './styles';

const COUNT_UP_MS = 600;

export default function GameOverScreen() {
  const phase = useGameStore(s => s.phase), mode = useGameStore(s => s.mode), runId = useGameStore(s => s.runId);
  if ((phase !== 'gameOver' && phase !== 'crashing') || mode !== 'endless') return null;
  return <RunResults key={runId} settled={phase === 'gameOver'} />;
}

function RunResults({ settled }: { settled: boolean }) {
  const s = useGameStore.getState();
  const reduced = useGameStore(s => s.settings.reducedMotion), score = useGameStore(s => Math.floor(s.score));
  const profile = useProfileStore(s => s.profile);
  const previousBest = useProfileStore(s => s.previousBest), previousBends = useProfileStore(s => s.previousBends);
  const goals = useProfileStore(s => s.completedGoals);
  const [expanded, setExpanded] = useState(false);
  const [counter] = useState(() => new Animated.Value(0));
  const [displayScore, setDisplayScore] = useState(() => Math.round(score * Math.min(1, s.crashElapsed * 1000 / COUNT_UP_MS)));
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  useEffect(() => {
    if (reduced) return;
    const elapsed = Math.min(COUNT_UP_MS, useGameStore.getState().crashElapsed * 1000);
    const listener = counter.addListener(({ value }) => setDisplayScore(Math.round(value)));
    counter.setValue(score * elapsed / COUNT_UP_MS);
    const animation = Animated.timing(counter, { toValue: score, duration: COUNT_UP_MS - elapsed, useNativeDriver: false });
    animation.start();
    return () => { animation.stop(); counter.removeListener(listener); };
  }, [reduced, counter, score]);

  const heading = s.crashCause === 'inside' ? 'A little too much swing.' : s.crashCause === 'outside' ? 'Wide of the bend.' : 'Into the verge.';
  const edge = s.crashCause === 'roadEdge' ? 'asphalt edge' : s.crashCause + ' edge';
  const cause = s.crashContact ? `The ${s.crashContact.wheel} wheel crossed the ${edge}.` : 'A wheel crossed the asphalt edge.';
  const tip = crashTip(s.crashContact?.correction);
  const place = places[district(s.segments[s.currentSegmentIndex]?.bendCount ?? 0, s.seed)];
  const focus = selectResultFocus(s, profile, previousBest, previousBends);
  const recordTarget = focus.bendTarget > 0
    ? `${focus.bendTarget} more ${focus.bendTarget === 1 ? 'bend' : 'bends'} for a record`
    : focus.scoreTarget > 0 ? `${focus.scoreTarget.toLocaleString()} pts for a score record` : '';
  const improvement = score - previousBest;
  const highlight = settled ? focus.headline : focus.earned;
  const overdrivePoints = (s.overdrives - s.tripleLinks) * OVERDRIVE_STREAK_POINTS;
  const goldMissCm = s.goldLines === 0 && s.closestGoldMiss !== null ? Math.max(1, Math.round(s.closestGoldMiss * 100)) : 0;
  const landscape = width > height;
  const shortLandscape = landscape && height < 400;
  const bodyHeight = height - insets.top - insets.bottom - 138;
  return <View pointerEvents="box-none" style={[uiStyles.overlay, styles.overlay, {
    paddingBottom: insets.bottom + 10, paddingLeft: insets.left + 12, paddingRight: insets.right + 12,
  }]}>
    <View style={[styles.container, landscape && { alignSelf: 'flex-end', maxWidth: Math.min(390, width * .46) }]}>
      <ScrollView bounces={false} style={{ maxHeight: Math.max(104, Math.min(480, bodyHeight)) }} contentContainerStyle={styles.body}>
        <View style={styles.metrics}>
          <View style={styles.metricRow}>
            <Text style={[styles.bends, (!settled || shortLandscape) && styles.compactBends]}>{s.turnsCompleted}</Text>
            <Text style={styles.label}>{s.turnsCompleted === 1 ? 'BEND' : 'BENDS'}</Text>
          </View>
          <View style={styles.bestGroup}>
            {focus.record ? <Text style={styles.record}>{focus.record}</Text>
              : <Text style={styles.best}>Best {Math.max(profile.best.bends, s.turnsCompleted)}</Text>}
            {!!recordTarget && <Text style={styles.recordTarget}>{recordTarget}</Text>}
          </View>
        </View>
        {!!highlight && <View style={styles.highlightRow}>
          {focus.oneLaunchAway && <View style={styles.streak} accessible={false}>
            {Array.from({ length: OVERDRIVE_CHAIN }, (_, i) =>
              <View key={i} style={[styles.pip, i === OVERDRIVE_CHAIN - 1 && styles.openPip]} />)}
          </View>}
          <Text style={[styles.highlight, focus.goldHeadline ? styles.overdrive : styles.accent]}>{highlight}</Text>
        </View>}
        {goldMissCm > 0 && <Text style={styles.score}>{goldMissCm} cm from the Gold Line</Text>}
        <Text style={styles.score}>{(reduced ? score : displayScore).toLocaleString()} pts · Best {Math.max(score, profile.best.score).toLocaleString()}
          {improvement > 0 && previousBest > 0 ? ` · +${improvement.toLocaleString()}` : ''}</Text>
        <View style={styles.reason}>
          {settled && !shortLandscape && <Text style={styles.heading}>{heading}</Text>}
          <Text style={styles.cause}>{cause}</Text>
          {settled && tip && <Text style={styles.accent}>{tip}</Text>}
        </View>
        {expanded && <View style={styles.breakdown}>
          <Text style={styles.location}>{place}</Text>
          <View style={styles.stats}>
            {[['PERFECT', String(s.perfectTurns)], ['SLINGSHOTS', String(s.slingshots)], ['DISTANCE', `${Math.floor(s.distance)} m`]].map(([label, value]) =>
              <View key={label} style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.label}>{label}</Text></View>)}
          </View>
          <Text style={styles.score}>Overdrives {s.overdrives}{s.overdriveExtensions ? ` · Extensions ${s.overdriveExtensions}` : ''}
            {s.linkedLaunches ? ` · Linked launches ${s.linkedLaunches}` : ''}
            {s.tripleLinks ? ` · Triple links ${s.tripleLinks}` : ''}
            {s.goldLines ? ` · Gold lines ${s.goldLines}` : ''}{s.closeCalls ? ` · Close calls ${s.closeCalls}` : ''}</Text>
          {overdrivePoints > 0 && <Text style={styles.overdrive}>Overdrive bonuses +{overdrivePoints.toLocaleString()}</Text>}
          {previousBest > score && !focus.scoreTarget && <Text style={styles.score}>{(-improvement).toLocaleString()} points from your best</Text>}
          {goals.map(goal => <Text key={goal} style={styles.accent}>✓ {goal}</Text>)}
          {focus.headline !== focus.mastery || !focus.mastery
            ? <Text style={styles.accent}>{focus.mastery || 'All mastery chapters complete'}</Text>
            : null}
          <GameButton label="Replay this road" secondary compact onPress={s.replayRoad} />
        </View>}
      </ScrollView>
      <View style={styles.actions}>
        <GameButton label="Retry" onPress={startResultActionRuntime} />
        {settled && <View style={styles.links}>
          <GameButton label={expanded ? 'Hide details' : 'Run details'} secondary compact style={styles.link} onPress={() => setExpanded(value => !value)} />
          <GameButton label="Main menu" secondary compact style={styles.link} onPress={s.returnToMenu} />
        </View>}
      </View>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  overlay: { justifyContent: 'flex-end', backgroundColor: 'transparent' },
  container: { width: '100%', maxWidth: 430, alignSelf: 'center', backgroundColor: UI.ink, borderRadius: 24, overflow: 'hidden' },
  body: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, gap: 4 },
  metrics: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  metricRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  bestGroup: { alignSelf: 'center', alignItems: 'flex-end', flexShrink: 1, gap: 3 },
  bends: { color: UI.cream, fontSize: 47, lineHeight: 51, letterSpacing: -2, fontWeight: '900', fontVariant: ['tabular-nums'] },
  compactBends: { fontSize: 33, lineHeight: 35 },
  label: { color: UI.muted, fontSize: 10, fontWeight: '800', letterSpacing: .6 },
  best: { color: UI.cream, fontSize: 14, fontWeight: '800' },
  recordTarget: { color: UI.cyan, fontSize: 11, lineHeight: 15, fontWeight: '800', textAlign: 'right' },
  record: { color: UI.cyan, fontSize: 13, lineHeight: 18, fontWeight: '900', textAlign: 'right', flexShrink: 1 },
  score: { color: UI.muted, fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  accent: { color: UI.cyan, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  overdrive: { color: '#ffda92', fontSize: 13, lineHeight: 18, fontWeight: '800' },
  highlightRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  highlight: { flexShrink: 1 },
  streak: { flexDirection: 'row', gap: 3 },
  pip: { width: 13, height: 5, borderRadius: 2, backgroundColor: UI.cyan },
  openPip: { backgroundColor: 'transparent', borderColor: '#ffca79', borderWidth: 1 },
  reason: { marginTop: 7, gap: 3 },
  heading: { color: UI.cream, fontSize: 18, lineHeight: 22, fontWeight: '900' },
  cause: { color: UI.cream, fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: 'column-reverse', paddingHorizontal: 12, paddingBottom: 12, gap: 7 },
  links: { flexDirection: 'row', gap: 7 },
  link: { flex: 1 },
  breakdown: { gap: 7, paddingTop: 10, borderTopWidth: 1, borderColor: 'rgba(255,242,212,.17)', marginTop: 7 },
  location: { color: UI.cream, fontSize: 14, fontWeight: '800' },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1 },
  statValue: { color: UI.cream, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
