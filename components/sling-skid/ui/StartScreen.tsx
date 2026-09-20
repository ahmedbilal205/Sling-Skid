import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGameStore } from '../store/gameStore';
import { usePresentationStore } from '../scene/presentationStore';
import { unlockGameAudio } from '../audio/gameAudio';
import GameButton from './GameButton';
import AudioSettings from './AudioSettings';
import { UI, uiStyles } from './styles';
export default function StartScreen() {
  const phase = useGameStore(s => s.phase);
  const start = useGameStore(s => s.startGame);
  const ready = usePresentationStore(s => s.ready && s.carStatus === 'ready' && s.treesStatus === 'ready' && s.buildingsStatus === 'ready' && s.slingStatus === 'ready');
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  if (phase !== 'menu') return null;
  const landscape = width > height;
  return <View style={[uiStyles.overlay, styles.overlay]}>
    <View style={[styles.brand, { top: insets.top + (landscape ? 24 : 48), left: landscape ? 40 : 28 }]}>
      <View style={styles.badge}><View style={styles.dot} /><Text style={styles.badgeText}>THE COUNTRYSIDE IS YOURS</Text></View>
      <Text maxFontSizeMultiplier={1.1} style={[styles.title, uiStyles.shadowText, landscape && { fontSize: 64, lineHeight: 59 }]}>SLING{ '\n' }SKID<Text style={{ color: UI.orange }}>.</Text></Text>
      <Text style={styles.tagline}>Little car. Big swings.</Text>
    </View>
    <View style={[styles.bottom, { bottom: insets.bottom + 24 }, landscape && { left: 'auto', right: 32, width: 300 }]}>
      <View style={styles.instructions}>
        <View><Text style={styles.step}>01 / HOLD</Text><Text style={styles.instruction}>Swing around bends</Text></View>
        <View style={styles.rule} />
        <View><Text style={styles.step}>02 / RELEASE</Text><Text style={styles.instruction}>Launch straight ahead</Text></View>
      </View>
      <GameButton label={ready ? 'Let’s roll' : 'Warming up…'} disabled={!ready} onPress={() => { unlockGameAudio(); start(); }} />
      <View style={{ marginTop: 10 }}><AudioSettings /></View>
      <Text style={styles.footer}>ONE TOUCH. ONE MORE TURN.</Text>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  overlay: { backgroundColor: 'rgba(22,43,34,0.13)' },
  brand: { position: 'absolute' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 20 },
  dot: { height: 6, width: 6, borderRadius: 3, backgroundColor: UI.orange },
  badgeText: { color: UI.cream, fontSize: 9, letterSpacing: 1.5, fontWeight: '800' },
  title: { color: UI.cream, fontSize: 84, lineHeight: 75, fontWeight: '900', letterSpacing: -5 },
  tagline: { color: UI.cream, fontSize: 15, fontWeight: '600', marginTop: 17 },
  bottom: { position: 'absolute', left: 24, right: 24, maxWidth: 440, alignSelf: 'center' },
  instructions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20,
    backgroundColor: 'rgba(29,53,43,0.83)', borderRadius: 16, padding: 16 },
  step: { color: UI.cream, fontSize: 10, letterSpacing: 1.1, fontWeight: '900' },
  instruction: { color: '#becdaf', fontSize: 11, marginTop: 5 },
  rule: { width: 1, height: 25, backgroundColor: 'rgba(255,242,212,0.16)', marginHorizontal: 8 },
  footer: { textAlign: 'center', color: UI.cream, fontWeight: '800', fontSize: 8, letterSpacing: 2.1, marginTop: 16 },
});
