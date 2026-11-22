import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGameStore } from '../store/gameStore';
import { playUiSound, unlockGameAudio } from '../audio/gameAudio';
import { useProfileStore } from '../profile/profileStore';
import GameButton from './GameButton';
import AudioSettings from './AudioSettings';
import { UI, uiStyles } from './styles';
export default function PauseScreen() {
  const phase = useGameStore(s => s.phase);
  const countdown = useGameStore(s => s.resumeCountdown);
  const settings = useGameStore(s => s.settings);
  const preferredMotion = useProfileStore(s => s.profile.settings.reducedMotion);
  const systemMotion = useGameStore(s => s.systemMotionRequired);
  const mode = useGameStore(s => s.mode), lesson = useGameStore(s => s.practice.lessonId);
  const setSettings = useGameStore(s => s.setSettings);
  const resume = useGameStore(s => s.resumeGame);
  const restart = useGameStore(s => s.startGame);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  if (phase !== 'paused') return null;
  if (countdown > 0) return <View style={[uiStyles.overlay, styles.center]}><Text style={uiStyles.eyebrow}>BACK ON THE ROAD IN</Text><Text style={styles.countdown}>{Math.ceil(countdown)}</Text></View>;
  return <View style={[uiStyles.overlay, styles.center, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
    <View style={{ width: '100%', maxWidth: 380, maxHeight: height - insets.top - insets.bottom - 32, borderRadius: 24, overflow: 'hidden' }}>
      <ScrollView contentContainerStyle={uiStyles.panel} showsVerticalScrollIndicator={false}>
        <Text style={uiStyles.eyebrow}>TAKE A BREATHER</Text><Text style={[uiStyles.title, { marginTop: 8, marginBottom: 20 }]}>Parked for a bit.</Text>
        {([['sound', 'Sound'], ['haptics', 'Haptics'], ['reducedMotion', 'Reduced motion'], ['exitGuide', 'Exit guide']] as const).map(([key, label]) =>
          <Pressable key={key} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: settings[key] }} aria-checked={settings[key]}
            disabled={key === 'reducedMotion' && systemMotion}
              onPress={() => { if (key === 'sound') unlockGameAudio(); setSettings({ [key]: !(key === 'reducedMotion' ? preferredMotion : settings[key]) }); playUiSound(); }} style={styles.option}>
            <Text style={styles.optionText}>{label}</Text><View style={[styles.switch, settings[key] && styles.switchOn]}><View style={[styles.knob, settings[key] && { alignSelf: 'flex-end', backgroundColor: UI.ink }]} /></View>
          </Pressable>)}
        {systemMotion && <Text style={uiStyles.body}>Reduced motion is enabled by your device settings.</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel={`Graphics quality ${settings.quality}. Change quality.`}
          onPress={() => { setSettings({ quality: settings.quality === 'auto' ? 'high' : settings.quality === 'high' ? 'low' : 'auto' }); playUiSound(); }} style={styles.option}>
          <Text style={styles.optionText}>Graphics</Text><Text style={styles.quality}>{settings.quality.toUpperCase()} ↻</Text>
        </Pressable>
        <View style={{ marginTop: 10 }}><AudioSettings /></View>
        <GameButton label="Back to the road" style={{ marginTop: 22 }} onPress={() => { unlockGameAudio(); resume(); }} />
        <GameButton label={mode === 'practice' ? 'Retry lesson' : 'Start a fresh run'} secondary style={{ marginTop: 10 }} onPress={() => { unlockGameAudio(); if (mode === 'practice') useGameStore.getState().startPractice(lesson); else restart(); }} />
        <GameButton label="Main menu" secondary style={{ marginTop: 10 }} onPress={() => useGameStore.getState().returnToMenu()} />
      </ScrollView>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  countdown: { color: UI.cream, fontSize: 88, fontWeight: '900', marginTop: 12 },
  option: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 53, borderBottomWidth: 1, borderColor: 'rgba(255,242,212,0.09)' },
  optionText: { color: UI.cream, fontSize: 15, fontWeight: '600' },
  switch: { width: 43, height: 26, borderRadius: 15, backgroundColor: '#58685b', justifyContent: 'center', paddingHorizontal: 4 },
  switchOn: { backgroundColor: UI.cyan }, knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: UI.cream },
  quality: { color: UI.cyan, fontSize: 11, letterSpacing: 1, fontWeight: '800' },
});
