import { useEffect, useRef, useState } from 'react';
import { Platform, Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGameStore } from '../store/gameStore';
import { useThrottledGameSnapshot } from '../store/useThrottledGameSnapshot';
import { CHARGE_SECONDS } from '../store/constants';
import { describeBend } from '../track/trackGenerator';
import { UI } from './styles';
export default function SwingFeedback() {
  const insets = useSafeAreaInsets();
  const phase = useGameStore(s => s.phase);
  const lastTurn = useGameStore(s => s.lastTurn);
  const runId = useGameStore(s => s.runId);
  const reduced = useGameStore(s => s.settings.reducedMotion);
  const exitGuide = useGameStore(s => s.settings.exitGuide);
  const ready = useGameStore(s => s.swing.releaseReady);
  const [popup, setPopup] = useState<{ title: string; points: number; color: string } | null>(null);
  const progress = useRef(new Animated.Value(0)).current;

  const { active, held, window, charged, edge, inside, turns, approach, exiting, preview } = useThrottledGameSnapshot(s => {
    const arc = s.segments[s.activeArcIndex], next = s.segments[s.nextArcIndex];
    const distance = next ? next.startS - s.pathS : Infinity;
    return { active: arc?.type === 'arc', held: s.inputHeld, window: s.swing.releaseWindow,
      charged: s.swing.chargedTime >= CHARGE_SECONDS, edge: s.edgeWarning > 0.35,
      inside: s.swing.radialError < 0, turns: s.turnsCompleted,
      approach: arc?.type === 'arc' && s.pathS < arc.startS,
      exiting: arc?.type === 'arc' && arc.id <= s.lastScoredTurnId,
      preview: next?.type === 'arc' && distance > 0 && distance < s.speed * 2.5
        ? `${describeBend(next)} · ${Math.ceil(distance)} M` : null };
  });
  useEffect(() => {
    if (!lastTurn) { setPopup(null); return; }
    const r = lastTurn;
    setPopup({ title: r.slingshot ? 'SLINGSHOT!' : r.quality === 'perfect' ? 'BEAUTIFUL LINE' : r.quality === 'good' ? 'NICE TURN' : 'TURN COMPLETE',
      points: r.points, color: r.slingshot ? UI.cyan : UI.cream });
    progress.setValue(0);
    const animation = Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: reduced ? 0 : 140, useNativeDriver: Platform.OS !== 'web' }),
      Animated.delay(600), Animated.timing(progress, { toValue: 0, duration: reduced ? 0 : 180, useNativeDriver: Platform.OS !== 'web' }),
    ]);
    animation.start(({ finished }) => { if (finished) setPopup(null); });
    return () => animation.stop();
  }, [lastTurn, runId, progress, reduced]);
  useEffect(() => { setPopup(null); }, [runId]);
  if (phase !== 'playing') return null;
  const text = ready && held ? charged ? 'RELEASE NOW · SLINGSHOT' : 'RELEASE · EXIT STRAIGHT'
    : exiting && held ? 'RELEASE · YOU’RE STILL TURNING'
    : edge && active ? inside ? 'RELEASE · OPEN YOUR LINE' : 'HOLD · TURN MORE'
    : preview ? preview
    : window && held ? exitGuide ? 'AIM THE DASHES DOWN THE EXIT' : 'AIM DOWN THE EXIT'
    : window && !held ? 'FREE FLIGHT · TAP TO TURN MORE'
    : approach ? 'HOLD AT THE BEND'
    : exiting ? 'STRAIGHT AHEAD'
    : active ? held ? 'HOLD THE ARC · AIM FOR THE EXIT' : 'COASTING · HOLD TO TURN'
    : turns < 3 ? 'HOLD TO TURN · RELEASE TO GO STRAIGHT' : null;
  return <View pointerEvents="none" style={styles.layer}>
    {popup && <Animated.View style={[styles.popup, { top: insets.top + 102, opacity: progress,
      transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 8, 0] }) }] }]}>
      <Text style={[styles.popupTitle, { color: popup.color }]}>{popup.title}</Text><Text style={styles.points}>+{popup.points}</Text>
    </Animated.View>}
    {text && <View style={[styles.cue, { bottom: insets.bottom + 91 }, ready && charged && styles.ready]}>
      <View style={[styles.dot, { backgroundColor: ready && charged ? UI.cyan : edge ? UI.orange : UI.cream }]} />
      <Text style={[styles.cueText, ready && charged && { color: UI.cyan }]}>{text}</Text>
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, zIndex: 6 },
  cue: { position: 'absolute', alignSelf: 'center', backgroundColor: 'rgba(26,50,41,0.88)', borderRadius: 20,
    paddingHorizontal: 14, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '92%' },
  ready: { borderWidth: 1, borderColor: 'rgba(133,221,209,0.55)' },
  cueText: { color: UI.cream, fontSize: 10, letterSpacing: 0.8, fontWeight: '900', flexShrink: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  popup: { position: 'absolute', alignSelf: 'center', alignItems: 'center', backgroundColor: 'rgba(27,53,44,0.86)', borderRadius: 15, paddingVertical: 9, paddingHorizontal: 18 },
  popupTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  points: { color: UI.cream, fontSize: 25, lineHeight: 28, fontWeight: '900', letterSpacing: -0.7 },
});
