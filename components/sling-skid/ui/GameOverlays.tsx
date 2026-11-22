import { View, StyleSheet, Text } from 'react-native';
import HUD from './HUD';
import SwingFeedback from './SwingFeedback';
import StartScreen from './StartScreen';
import GameOverScreen from './GameOverScreen';
import PauseScreen from './PauseScreen';
import PracticeResults from './PracticeResults';
import { usePresentationStore } from '../scene/presentationStore';
export function GameError({ message }: { message: string }) {
  return <View style={styles.error}><Text style={styles.title}>The road couldn’t load</Text><Text style={styles.message}>{message}</Text></View>;
}
export default function GameOverlays() {
  const slingError = usePresentationStore(s => s.slingStatus === 'error');
  const carError = usePresentationStore(s => s.carStatus === 'error');
  const buildingsError = usePresentationStore(s => s.buildingsStatus === 'error');
  const treesError = usePresentationStore(s => s.treesStatus === 'error');
  if (slingError) return <GameError message="The sling couldn’t load. Please reopen the game to try again." />;
  if (carError) return <GameError message="The car couldn’t load. Please reopen the game to try again." />;
  if (buildingsError) return <GameError message="The buildings couldn’t load. Please reopen the game to try again." />;
  if (treesError) return <GameError message="The countryside couldn’t load. Please reopen the game to try again." />;
  return <><HUD /><SwingFeedback /><StartScreen /><GameOverScreen /><PracticeResults /><PauseScreen /></>;
}
const styles = StyleSheet.create({
  error: { ...StyleSheet.absoluteFill, zIndex: 30, backgroundColor: '#203c35', justifyContent: 'center', padding: 32 },
  title: { color: '#fff2d4', fontSize: 26, fontWeight: '900', marginBottom: 12 },
  message: { color: '#b8c9ad', fontSize: 15, lineHeight: 23 },
});
