import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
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
  const { road } = useLocalSearchParams<{road?:string}>();
  const seed = typeof road === 'string' && /^\d{1,10}$/.test(road) && Number(road) <= 0xffffffff ? Number(road) : undefined;
  const phase = useGameStore(s => s.phase);
  const recordPlace = useGameStore(s => s.recordParking?.place);
  const garage = usePresentationStore(s => s.garageOpen);
  const ready = usePresentationStore(s => s.ready && s.roadsideStatus === 'ready' && s.carStatus === 'ready' && s.treesStatus === 'ready' && s.buildingsStatus === 'ready' && s.slingStatus === 'ready');
  const profile = useProfileStore(s => s.profile);
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  if (phase !== 'menu') return null;
  const landscape = width > height, compact = height < 720;
  const unfinishedLesson = profile.practiceCompleted.findIndex(done => !done);
  const lesson = (unfinishedLesson < 0 ? 2 : unfinishedLesson) as LessonId;
  return <View style={[uiStyles.overlay, styles.overlay]}>
    <ScrollView style={{flex:1}} bounces={false} contentContainerStyle={[styles.content, { flexGrow: 1, paddingTop: insets.top + 22, paddingBottom: insets.bottom + 20 }, landscape && styles.landscape]}>
      <View style={[styles.brand,garage && {opacity:0}]}>
        <View style={compact && !landscape ? {flexDirection:'row',gap:8} : undefined}>
          <Text maxFontSizeMultiplier={1.1} style={[styles.title,uiStyles.shadowText,(compact || landscape) && styles.compactTitle]}>SLING</Text>
          <Text maxFontSizeMultiplier={1.1} style={[styles.title,uiStyles.shadowText,(compact || landscape) && styles.compactTitle]}>SKID<Text style={{color:UI.orange}}>.</Text></Text>
        </View>

      </View>
      <View style={[styles.controls,garage && {opacity:0}, landscape && { width: 320 }]}>
        {profile.best.score > 0 && <Text style={styles.best}>{recordPlace ? `NEW PERSONAL BEST · ${recordPlace.toUpperCase()}`
          : `PERSONAL BEST · ${profile.best.bends > 0 ? profile.best.bends + ' BENDS' : profile.best.score.toLocaleString() + ' PTS'}`}</Text>}
        <GameButton label={ready ? 'Let’s roll' : 'Warming up…'} disabled={!ready} onPress={() => { unlockGameAudio(); useGameStore.getState().startGame(seed); }} />
        <GameButton label={unfinishedLesson < 0 ? 'Practice Overdrive' : 'Learn to sling'} secondary disabled={!ready}
          onPress={() => { unlockGameAudio(); useGameStore.getState().startPractice(lesson); }} />
        <ProgressGarage ready={ready} /><AudioSettings full />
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
  compactTitle: { fontSize: 44, lineHeight: 46, letterSpacing: -2 },
  tagline: { color: UI.cream, fontSize: 15, fontWeight: '600', marginTop: 12 },
  controls: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 8, padding: 16, borderRadius: 22, backgroundColor: 'rgba(27,53,44,.88)' },
  instructions: { color: UI.cream, fontSize: 14, fontWeight: '700', textAlign: 'center', marginBottom: 4 },
  best: { color: UI.cyan, textAlign: 'center', fontWeight: '800', fontSize: 12, marginBottom: 4 },
  footer: { textAlign: 'center', color: UI.cream, fontWeight: '800', fontSize: 10, letterSpacing: 1, marginTop: 4 },
});
