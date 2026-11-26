import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { selectResultAction, startResultActionRuntime, useGameStore } from '../store/gameStore';
import { LESSONS } from '../track/practiceRoad';
import { GOOD_EXIT_ANGLE, GOOD_CENTRAL_RATIO } from '../store/constants';
import GameButton from './GameButton';
import { crashTip } from './feedbackPolicy';
import { UI, uiStyles } from './styles';

export default function PracticeResults() {
  const phase = useGameStore(s => s.phase), mode = useGameStore(s => s.mode);
  const practice = useGameStore(s => s.practice);
  const insets = useSafeAreaInsets();
  if (mode !== 'practice') return null;
  const primary = selectResultAction({ phase, mode, practice });
  if (!primary) return null;
  const s = useGameStore.getState(), lesson = LESSONS[practice.lessonId];
  const success = phase === 'practiceComplete' && practice.completed;
  const completion = practice.lessonId === 2
    ? s.overdrives > 0 ? 'You earned Overdrive. Take that rhythm to the open road.'
      : 'You earned a slingshot. Link three in a row for Overdrive.'
    : 'Lesson complete. These are the same controls you’ll use on the open road.';
  const turn = s.lastTurn;
  const correction = crashTip(s.crashContact?.correction) ?? (
    turn && turn.exitAngle > GOOD_EXIT_ANGLE ? 'Your exit was ' + Math.round(turn.exitAngle*180/Math.PI) + '° off. Aim along the next straight.'
    : turn && turn.centralRatio < GOOD_CENTRAL_RATIO ? 'You spent ' + Math.round(turn.centralRatio*100) + '% of that turn near the center. Grab closer to bend entry.'
    : lesson.instruction);
  if (phase === 'crashing') return <View style={{position:'absolute',bottom:insets.bottom+12,alignSelf:'center',zIndex:12}}>
    <GameButton label={primary.label} onPress={startResultActionRuntime} /></View>;
  return <View style={[uiStyles.overlay, styles.overlay, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
    <View style={styles.container}><ScrollView contentContainerStyle={uiStyles.panel}>
      <Text style={uiStyles.eyebrow}>PRACTICE · LESSON {practice.lessonId + 1} OF 3</Text>
      <Text style={[uiStyles.title, { marginVertical: 14 }]}>{success ? 'You’ve got it.' : 'Try that bend again.'}</Text>
      <Text style={styles.lesson}>{lesson.title}</Text>
      <Text style={uiStyles.body}>{success ? completion : [s.crashContact && 'The ' + s.crashContact.wheel + ' wheel crossed the edge.', correction].filter(Boolean).join(' ')}</Text>
      <GameButton label={primary.label} style={{ marginTop: 22 }} onPress={startResultActionRuntime} />
      {success && practice.lessonId < 2 && <GameButton label="Play an endless run" secondary style={{ marginTop: 8 }} onPress={() => s.startGame()} />}
      {success && practice.lessonId === 2 && <GameButton label="Practice again" secondary style={{ marginTop: 8 }} onPress={() => s.startPractice(2)} />}
      <GameButton label="Main menu" secondary style={{ marginTop: 8 }} onPress={s.returnToMenu} />
    </ScrollView></View>
  </View>;
}
const styles = StyleSheet.create({
  overlay: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  container: { width: '100%', maxWidth: 400, maxHeight: '100%', borderRadius: 24, overflow: 'hidden' },
  lesson: { color: UI.cyan, fontSize: 17, fontWeight: '800', marginBottom: 8 },
});
