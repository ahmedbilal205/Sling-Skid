import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGameStore } from '../store/gameStore';
import { usePresentationStore } from '../scene/presentationStore';
import { useProfileStore } from '../profile/profileStore';
import { unlockGameAudio } from '../audio/gameAudio';
import type { LessonId } from '../store/types';
import GameButton from './GameButton';
import AudioSettings from './AudioSettings';
import ProgressGarage from './ProgressGarage';
import { UI, uiStyles } from './styles';
export default function StartScreen() {
  const phase = useGameStore(s => s.phase);
  const ready = usePresentationStore(s => s.ready && s.carStatus === 'ready' && s.treesStatus === 'ready' && s.buildingsStatus === 'ready' && s.slingStatus === 'ready');
  const profile = useProfileStore(s => s.profile);
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  if (phase !== 'menu') return null;
  const landscape = width > height, compact = height < 720;
  const lesson = Math.max(0, profile.practiceCompleted.findIndex(done => !done)) as LessonId;
  return <View style={[uiStyles.overlay, styles.overlay]}>
    <ScrollView bounces={false} contentContainerStyle={[styles.content, { minHeight: height, paddingTop: insets.top + 22, paddingBottom: insets.bottom + 20 }, landscape && styles.landscape]}>
      <View style={styles.brand}>
        <Text style={styles.badge}>THE COUNTRYSIDE IS YOURS</Text>
        <Text maxFontSizeMultiplier={1.1} style={[styles.title, uiStyles.shadowText, (compact || landscape) && styles.compactTitle]}>SLING{ '\n' }SKID<Text style={{ color: UI.orange }}>.</Text></Text>
        <Text style={styles.tagline}>Little car. Big swings.</Text>
      </View>
      <View style={[styles.controls, landscape && { width: 320 }]}>
        <Text style={styles.instructions}>Hold to turn. Release to go straight.</Text>
        {profile.best.score > 0 && <Text style={styles.best}>PERSONAL BEST · {profile.best.score.toLocaleString()}</Text>}
        <GameButton label={ready ? 'Let’s roll' : 'Warming up…'} disabled={!ready} onPress={() => { unlockGameAudio(); useGameStore.getState().startGame(); }} />
        <GameButton label="Learn to sling" secondary disabled={!ready} onPress={() => { unlockGameAudio(); useGameStore.getState().startPractice(lesson); }} />
        <ProgressGarage ready={ready} /><AudioSettings />
        <Text style={styles.footer}>ONE TOUCH. ONE MORE TURN.</Text>
      </View>
    </ScrollView>
  </View>;
}
const styles = StyleSheet.create({
  overlay: { backgroundColor: 'rgba(22,43,34,.2)' },
  content: { paddingHorizontal: 24, justifyContent: 'space-between', gap: 24 },
  landscape: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  brand: { flexShrink: 1 }, badge: { color: UI.cream, fontSize: 10, letterSpacing: 1.5, fontWeight: '800', marginBottom: 12 },
  title: { color: UI.cream, fontSize: 84, lineHeight: 76, fontWeight: '900', letterSpacing: -5 },
  compactTitle: { fontSize: 58, lineHeight: 53, letterSpacing: -3 },
  tagline: { color: UI.cream, fontSize: 15, fontWeight: '600', marginTop: 12 },
  controls: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 8, padding: 16, borderRadius: 22, backgroundColor: 'rgba(27,53,44,.88)' },
  instructions: { color: UI.cream, fontSize: 14, fontWeight: '700', textAlign: 'center', marginBottom: 4 },
  best: { color: UI.cyan, textAlign: 'center', fontWeight: '800', fontSize: 12, marginBottom: 4 },
  footer: { textAlign: 'center', color: UI.cream, fontWeight: '800', fontSize: 10, letterSpacing: 1, marginTop: 4 },
});
