import { usePresentationStore } from '../scene/presentationStore';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CHAPTERS, activeChapter, chapterComplete, cosmeticUnlocked } from '../profile/profile';
import { equipCosmetic, useProfileStore } from '../profile/profileStore';
import { useGameStore } from '../store/gameStore';
import { LESSONS } from '../track/practiceRoad';
import type { LessonId } from '../store/types';
import { playUiSound } from '../audio/gameAudio';
import GameButton from './GameButton';
import { UI, uiStyles } from './styles';

export default function ProgressGarage({ ready }: { ready: boolean }) {
  const open = usePresentationStore(s => s.garageOpen);
  const setOpen = (garageOpen: boolean) => usePresentationStore.setState({garageOpen});
  const {width,height} = useWindowDimensions(), landscape = width > height;
  const profile = useProfileStore(s => s.profile), unavailable = useProfileStore(s => s.saveUnavailable);
  const reduced = useGameStore(s => s.settings.reducedMotion);
  const insets = useSafeAreaInsets();
  const current = activeChapter(profile);
  return <>
    <GameButton label="Progress & Garage" secondary onPress={() => setOpen(true)} />
    <Modal visible={open} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => { playUiSound(); setOpen(false); }}>
      <View style={[styles.overlay, landscape && {alignItems:'flex-end'}, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]} role="dialog" accessibilityViewIsModal>
        <View style={[styles.panel,{maxHeight:landscape ? '100%' : '58%', maxWidth:landscape ? width*.46 : 440}]}>
          <View style={styles.header}><Text style={styles.title}>Progress & Garage</Text>
            <Pressable accessibilityRole="button" onPress={() => {playUiSound(); setOpen(false);}} style={styles.done}><Text style={styles.value}>Done</Text></Pressable></View>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={uiStyles.body}>Best {profile.best.bends} bends · {profile.best.overdrives} Overdrives · {profile.best.score.toLocaleString()} pts · {profile.best.distance.toLocaleString()} m · {profile.best.chain} turn chain · {profile.best.slingshots} slingshots</Text>
            <Text style={styles.muted}>{profile.lifetime.turns.toLocaleString()} turns · {profile.lifetime.perfect.toLocaleString()} Perfect · {profile.lifetime.slingshots.toLocaleString()} slingshots, all time</Text>
            {unavailable && <Text style={styles.notice}>Saving is unavailable right now. Your progress stays available during this session.</Text>}
            {current < 0 && <Text style={styles.cardTitle}>All chapters complete · Garage collection unlocked</Text>}
            {CHAPTERS.map((chapter, index) => {
              const complete = chapterComplete(profile, index), locked = current >= 0 && index > current;
              return <View key={chapter.title} style={[styles.card, locked && { opacity: .6 }]}>
                <Text style={styles.cardTitle}>{index + 1}. {chapter.title} {complete ? '✓' : locked ? '· Later' : '· Active'}</Text>
                {chapter.goals.map((goal, i) => <View key={goal.label} style={styles.goal}>
                  <Text style={styles.goalLabel}>{goal.label}</Text><Text style={styles.value}>{profile.chapters[index][i]} / {goal.target}</Text>
                </View>)}
                <Text style={styles.muted}>{complete ? 'Unlocked' : 'Reward'}: {chapter.reward}</Text>
              </View>;
            })}
            <Text style={styles.section}>Vehicle accents</Text>
            {(['original', 'meadow', 'sunset'] as const).map(id => <View key={id} style={styles.option}>
              <View style={[styles.swatch, { backgroundColor: id === 'original' ? '#414a4b' : id === 'meadow' ? '#507d64' : '#ad7150' }]} />
              <View style={{ flex: 1 }}><GameButton label={`${id[0].toUpperCase()}${id.slice(1)}${profile.vehicleAccent === id ? ' · Equipped' : ''}`} secondary
                disabled={!cosmeticUnlocked(profile, id)} onPress={() => equipCosmetic('vehicleAccent', id)} /></View>
            </View>)}
            <Text style={styles.section}>Tow cable</Text>
            {(['original', 'braided'] as const).map(id => <GameButton key={id} style={{ marginBottom: 8 }} secondary
              label={`${id === 'original' ? 'Classic braid' : 'Woven cable'}${profile.cableStyle === id ? ' · Equipped' : ''}`}
              disabled={!cosmeticUnlocked(profile, id)} onPress={() => equipCosmetic('cableStyle', id)} />)}
            <Text style={styles.muted}>Cosmetics change appearance. Charge stays amber; release alignment stays cyan.</Text>
            <Text style={styles.section}>Practice road</Text>
            {LESSONS.map((lesson, index) => <GameButton key={lesson.title} style={{ marginBottom: 8 }} secondary
              disabled={!ready}
              label={`${index + 1}. ${lesson.title}${profile.practiceCompleted[index] ? ' ✓' : ''}`}
              onPress={() => { setOpen(false); useGameStore.getState().startPractice(index as LessonId); }} />)}
          </ScrollView>
        </View>
      </View>
    </Modal>
  </>;
}
const styles = StyleSheet.create({
  overlay: { flex: 1, paddingHorizontal: 20, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'transparent' },
  panel: { width: '100%', maxWidth: 440, maxHeight: '100%', borderRadius: 24, overflow: 'hidden', backgroundColor: UI.ink },
  header: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,paddingHorizontal:18,paddingTop:8},
  done: {minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  content: { padding: 18, gap: 10 }, title: { color: UI.cream, fontSize: 28, fontWeight: '900' },
  muted: { color: UI.muted, fontSize: 12, lineHeight: 18 }, notice: { color: UI.cream, fontSize: 13, lineHeight: 19 },
  card: { padding: 15, borderRadius: 16, backgroundColor: 'rgba(255,242,212,.06)', gap: 8, marginTop: 6 },
  cardTitle: { color: UI.cream, fontSize: 17, fontWeight: '800' }, goal: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  goalLabel: { flex: 1, color: UI.muted, fontSize: 13 }, value: { color: UI.cyan, fontSize: 13, fontWeight: '800' },
  section: { color: UI.cream, fontSize: 20, fontWeight: '800', marginTop: 16 },
  option: { flexDirection: 'row', gap: 12, alignItems: 'center' }, swatch: { width: 24, height: 24, borderRadius: 8, borderWidth: 1, borderColor: UI.muted },
});
