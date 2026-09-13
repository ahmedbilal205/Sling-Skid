import { View, StyleSheet, Text } from 'react-native';
import HUD from './HUD';
import SwingFeedback from './SwingFeedback';
import StartScreen from './StartScreen';
import GameOverScreen from './GameOverScreen';
import PauseScreen from './PauseScreen';
export function GameError({ message }: { message: string }) {
  return <View style={styles.error}><Text style={styles.title}>The road couldn’t load</Text><Text style={styles.message}>{message}</Text></View>;
}
export default function GameOverlays() {
  return <><HUD /><SwingFeedback /><StartScreen /><GameOverScreen /><PauseScreen /></>;
}
const styles = StyleSheet.create({
  error: { ...StyleSheet.absoluteFillObject, zIndex: 30, backgroundColor: '#203c35', justifyContent: 'center', padding: 32 },
  title: { color: '#fff2d4', fontSize: 26, fontWeight: '900', marginBottom: 12 },
  message: { color: '#b8c9ad', fontSize: 15, lineHeight: 23 },
});
