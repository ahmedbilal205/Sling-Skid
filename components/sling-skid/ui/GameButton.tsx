import { useState } from 'react';
import { Platform, Animated, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useGameStore } from '../store/gameStore';
import { playUiSound } from '../audio/gameAudio';
import { UI } from './styles';
export default function GameButton({ label, onPress, secondary = false, disabled = false, compact = false, style }: {
  label: string; onPress: () => void; secondary?: boolean; disabled?: boolean; compact?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const [scale] = useState(() => new Animated.Value(1));
  const reduced = useGameStore(s => s.settings.reducedMotion);
  const animate = (value: number) => Animated.timing(scale, { toValue: value, duration: reduced ? 0 : 85, useNativeDriver: Platform.OS !== 'web' }).start();
  return <Animated.View style={[{ transform: [{ scale }] }, style]}>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={() => { playUiSound(); onPress(); }}
      onPressIn={() => animate(0.97)} onPressOut={() => animate(1)}
      style={[styles.button, secondary && styles.secondary, compact && styles.compact, disabled && styles.disabled]}>
      <Text style={[styles.text, compact && styles.compactText, secondary && styles.secondaryText]}>{label}</Text>
      {(!compact || label.startsWith('Replay')) &&
        <Text accessible={false} style={[styles.arrow, secondary && styles.secondaryText]}>{label.startsWith('Replay') ? '↻' : '→'}</Text>}
    </Pressable>
  </Animated.View>;
}
const styles = StyleSheet.create({
  button: { minHeight: 56, backgroundColor: UI.orange, borderRadius: 16, paddingHorizontal: 20,
    paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  secondary: { backgroundColor: 'rgba(255,242,212,0.07)', borderWidth: 1, borderColor: 'rgba(255,242,212,0.17)' },
  disabled: { opacity: 0.55 },
  compact: { minHeight: 44, paddingHorizontal: 10, paddingVertical: 9, justifyContent: 'center' },
  compactText: { fontSize: 13 },
  text: { fontSize: 16, fontWeight: '900', color: UI.ink, flexShrink: 1 },
  secondaryText: { color: UI.cream },
  arrow: { fontSize: 25, fontWeight: '500', lineHeight: 27, color: UI.ink },
});
