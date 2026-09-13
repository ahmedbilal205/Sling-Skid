import { Platform, StyleSheet, type TextStyle } from 'react-native';
export const UI = { cream: '#fff2d4', ink: '#203c35', orange: '#ed763f', muted: '#b8c9ad', cyan: '#85ddd1' };
export const uiStyles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 20, backgroundColor: 'rgba(22,43,34,0.35)' },
  panel: { backgroundColor: 'rgba(27,53,44,0.97)', borderRadius: 24, padding: 24, borderWidth: 1, borderColor: 'rgba(255,241,207,0.15)' },
  eyebrow: { color: UI.muted, fontSize: 10, fontWeight: '800', letterSpacing: 2.3, textTransform: 'uppercase' },
  title: { color: UI.cream, fontSize: 36, lineHeight: 40, fontWeight: '900', letterSpacing: -1.8 },
  body: { color: '#d4dfc8', fontSize: 14, lineHeight: 21 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shadowText: Platform.OS === 'web' ? ({ textShadow: '0px 2px 6px rgba(20,39,29,0.35)' } as TextStyle) : { textShadowColor: 'rgba(20,39,29,0.35)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 6 },
});
