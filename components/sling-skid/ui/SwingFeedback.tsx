import { useLayoutEffect, useRef, useState } from 'react';
import { Platform, Animated, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../store/gameStore';
import { useProfileStore } from '../profile/profileStore';
import { selectDrivingFeedback } from './feedbackPolicy';
import { UI } from './styles';
export default function SwingFeedback() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const phase = useGameStore(s => s.phase), reduced = useGameStore(s => s.settings.reducedMotion);
  const practice = useGameStore(s => s.mode === 'practice');
  const shortLandscape = width > height && height < 400;
  const goldStraight = useGameStore(s => {
    const segment = s.segments[s.currentSegmentIndex];
    return s.mode === 'endless' && segment?.type === 'straight' && !!segment.goldLine;
  });
  const stage = useProfileStore(s => s.profile.teachingStage), notices = useProfileStore(s => s.notices);
  // The store publishes scoring and release events immediately between periodic HUD snapshots.
  const feedback = useGameStore(useShallow(s => selectDrivingFeedback(s, stage, notices)));
  const sideCard = goldStraight || feedback.showCloseCall || !!feedback.points;
  const popupPosition = shortLandscape ? { bottom: insets.bottom + 14,
    ...(sideCard ? { right: insets.right + 20, maxWidth: Math.min(width * .46, 240) } : {}) }
    : !practice && height > width ? { bottom: insets.bottom + 73 } : { top: insets.top + 106 };
  const compactReward = shortLandscape && !!feedback.points && !!feedback.recovery;
  const cueBottom = shortLandscape && !feedback.title ? 18 : 91;
  const [progress] = useState(() => new Animated.Value(0));
  const shownCard = useRef('');
  useLayoutEffect(() => {
    const pop = shownCard.current !== feedback.key;
    shownCard.current = feedback.key;
    if (reduced || !feedback.key || phase !== 'playing') return;
    progress.setValue(pop ? .78 : 1);
    const animation = Animated.sequence([
      ...(pop ? [Animated.timing(progress, { toValue: 1, duration: 85, useNativeDriver: Platform.OS !== 'web' })] : []),
      Animated.delay(feedback.key.startsWith('notice') ? 1655 : 635),
      Animated.timing(progress, { toValue: 0, duration: 180, useNativeDriver: Platform.OS !== 'web' }),
    ]);
    animation.start(); return () => animation.stop();
  }, [feedback.key, feedback.recovery, phase, reduced, progress]);
  if (phase !== 'playing') return null;
  return <View pointerEvents="none" style={styles.layer}>
    {!!feedback.title && <Animated.View style={[styles.popup, shortLandscape && sideCard && styles.sidePopup, popupPosition, !reduced && { opacity: progress,
      transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
        { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [.94, 1] }) }] }]}>
      <View style={compactReward ? styles.rewardRow : styles.rewardStack}>
        <Text style={[styles.popupTitle, { color: feedback.title.includes('OVERDRIVE') || feedback.title.startsWith('GOLD LINE') || feedback.title === 'TRIPLE LINK'
          ? '#ffda92' : feedback.positive ? UI.cyan : UI.cream }]}>{feedback.title}</Text>
        {!!feedback.points && <Text style={feedback.points.startsWith('×') ? styles.kept : styles.points}>{feedback.points}</Text>}
      </View>
      {!!feedback.recovery && <Text style={styles.recovery}>{feedback.recovery}</Text>}
    </Animated.View>}
    {(!!feedback.text || !!feedback.practiceTitle) && <View style={[styles.cue, { bottom: insets.bottom + cueBottom }, feedback.ready && styles.ready]}>
      {!!feedback.practiceTitle && <Text style={styles.practice}>{feedback.practiceTitle}</Text>}
      {!!feedback.text && <View style={styles.row}><View style={[styles.dot, { backgroundColor: feedback.ready ? UI.cyan : feedback.critical ? UI.orange : UI.cream }]} />
        <Text style={[styles.cueText, feedback.ready && { color: UI.cyan }]}>{feedback.text}</Text></View>}
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 6 },
  cue: { position: 'absolute', alignSelf: 'center', backgroundColor: 'rgba(26,50,41,.94)', borderRadius: 18,
    paddingHorizontal: 14, paddingVertical: 11, maxWidth: '92%', gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 }, ready: { borderWidth: 1, borderColor: UI.cyan },
  cueText: { color: UI.cream, fontSize: 12, lineHeight: 17, fontWeight: '800', flexShrink: 1 },
  practice: { color: UI.muted, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  popup: { position: 'absolute', alignSelf: 'center', alignItems: 'center', maxWidth: '86%', backgroundColor: 'rgba(27,53,44,.94)', borderRadius: 15, paddingVertical: 9, paddingHorizontal: 18 },
  sidePopup: { paddingHorizontal: 13 },
  rewardStack: { alignItems: 'center' },
  rewardRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  popupTitle: { fontSize: 13, fontWeight: '900', textAlign: 'center', flexShrink: 1 },
  kept: { color: UI.cream, fontSize: 11, letterSpacing: .6, fontWeight: '900', textAlign: 'center', marginTop: 4 },
  points: { color: UI.cream, fontSize: 25, lineHeight: 30, fontWeight: '900' },
  recovery: { color: UI.cyan, fontSize: 11, letterSpacing: .6, fontWeight: '900', marginTop: 3 },
});
