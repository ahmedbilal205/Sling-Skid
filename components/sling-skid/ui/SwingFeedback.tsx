import { useEffect, useState } from 'react';
import { Platform, Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGameStore } from '../store/gameStore';
import { useThrottledGameSnapshot } from '../store/useThrottledGameSnapshot';
import { useProfileStore } from '../profile/profileStore';
import { selectDrivingFeedback } from './feedbackPolicy';
import { UI } from './styles';
export default function SwingFeedback() {
  const insets = useSafeAreaInsets();
  const phase = useGameStore(s => s.phase), reduced = useGameStore(s => s.settings.reducedMotion);
  const stage = useProfileStore(s => s.profile.teachingStage), notices = useProfileStore(s => s.notices);
  const feedback = useThrottledGameSnapshot(s => selectDrivingFeedback(s, stage, notices));
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    progress.setValue(reduced ? 1 : 0);
    if (!feedback.key || phase !== 'playing') return;
    const animation = Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: reduced ? 0 : 140, useNativeDriver: Platform.OS !== 'web' }),
      Animated.delay(feedback.key.startsWith('notice') ? 1600 : 580),
      Animated.timing(progress, { toValue: 0, duration: reduced ? 0 : 180, useNativeDriver: Platform.OS !== 'web' }),
    ]);
    animation.start(); return () => animation.stop();
  }, [feedback.key, phase, reduced, progress]);
  if (phase !== 'playing') return null;
  return <View pointerEvents="none" style={styles.layer}>
    {!!feedback.title && <Animated.View style={[styles.popup, { top: insets.top + 106, opacity: progress,
      transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 10, 0] }) },
        { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 1 : .94, 1] }) }] }]}>
      <Text style={[styles.popupTitle, { color: feedback.positive ? UI.cyan : UI.cream }]}>{feedback.title}</Text>
      {!!feedback.points && <Text style={styles.points}>{feedback.points}</Text>}
    </Animated.View>}
    {(!!feedback.text || !!feedback.practiceTitle) && <View style={[styles.cue, { bottom: insets.bottom + 91 }, feedback.ready && styles.ready]}>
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
  popupTitle: { fontSize: 13, fontWeight: '900', textAlign: 'center' },
  points: { color: UI.cream, fontSize: 25, lineHeight: 30, fontWeight: '900' },
});
