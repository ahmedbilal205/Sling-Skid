import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGameStore } from '../store/gameStore';
import type { LessonId } from '../store/types';
import { LESSONS } from '../track/practiceRoad';
import GameButton from './GameButton';
import { UI, uiStyles } from './styles';

export default function PracticeResults() {
  const phase = useGameStore(s => s.phase), mode = useGameStore(s => s.mode);
  const practice = useGameStore(s => s.practice);
  const insets = useSafeAreaInsets();
  if (mode !== 'practice' || !['crashing', 'gameOver', 'practiceComplete'].includes(phase)) return null;
  const s = useGameStore.getState(), lesson = LESSONS[practice.lessonId];
  const success = phase === 'practiceComplete' && practice.completed;
  return <View style={[uiStyles.overlay, styles.overlay, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
    <View style={styles.container}><ScrollView contentContainerStyle={uiStyles.panel}>
      <Text style={uiStyles.eyebrow}>PRACTICE · LESSON {practice.lessonId + 1} OF 3</Text>
      <Text style={[uiStyles.title, { marginVertical: 14 }]}>{success ? 'You’ve got it.' : 'Try that bend again.'}</Text>
      <Text style={styles.lesson}>{lesson.title}</Text>
      <Text style={uiStyles.body}>{success ? 'Lesson complete. These are the same controls you’ll use on the open road.' : `${lesson.goal} ${s.crashCause === 'inside' ? 'Release sooner when you are aimed down the exit.' : s.crashCause ? 'Hold at the bend and keep all four wheels on the asphalt.' : lesson.instruction}`}</Text>
      {success && practice.lessonId < 2 && <GameButton label="Next lesson" style={{ marginTop: 22 }} onPress={() => s.startPractice((practice.lessonId + 1) as LessonId)} />}
      {(!success || practice.lessonId === 2) && <GameButton label={success ? 'Let’s roll' : 'Retry lesson'} style={{ marginTop: 22 }} onPress={() => success ? s.startGame() : s.startPractice(practice.lessonId)} />}
      {success && practice.lessonId < 2 && <GameButton label="Play an endless run" secondary style={{ marginTop: 8 }} onPress={() => s.startGame()} />}
      <GameButton label="Main menu" secondary style={{ marginTop: 8 }} onPress={s.returnToMenu} />
    </ScrollView></View>
  </View>;
}
const styles = StyleSheet.create({
  overlay: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  container: { width: '100%', maxWidth: 400, maxHeight: '100%', borderRadius: 24, overflow: 'hidden' },
  lesson: { color: UI.cyan, fontSize: 17, fontWeight: '800', marginBottom: 8 },
});
