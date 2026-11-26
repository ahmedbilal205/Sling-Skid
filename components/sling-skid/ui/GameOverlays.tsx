import { View, StyleSheet, Text } from 'react-native';
import GameButton from './GameButton';
import HUD from './HUD';
import SwingFeedback from './SwingFeedback';
import StartScreen from './StartScreen';
import GameOverScreen from './GameOverScreen';
import PauseScreen from './PauseScreen';
import PracticeResults from './PracticeResults';
import { usePresentationStore } from '../scene/presentationStore';
export function GameError({ message, retry }: { message: string; retry?: () => void }) {
  return <View style={styles.error}><Text style={styles.title}>The road couldn’t load</Text><Text style={styles.message}>{message}</Text>{retry && <GameButton label="Reload scenery" style={{ marginTop: 18 }} onPress={retry} />}</View>;
}
export default function GameOverlays() {
  const failed = usePresentationStore(s => [s.slingStatus,s.carStatus,s.buildingsStatus,s.treesStatus,s.roadsideStatus].includes('error'));
  if (failed) return <GameError message="A model could not be loaded." retry={usePresentationStore.getState().retryAssets} />;
  return <><HUD /><SwingFeedback /><StartScreen /><GameOverScreen /><PracticeResults /><PauseScreen /></>;
}
const styles = StyleSheet.create({
  error: { ...StyleSheet.absoluteFill, zIndex: 30, backgroundColor: '#203c35', justifyContent: 'center', padding: 32 },
  title: { color: '#fff2d4', fontSize: 26, fontWeight: '900', marginBottom: 12 },
  message: { color: '#b8c9ad', fontSize: 15, lineHeight: 23 },
});
