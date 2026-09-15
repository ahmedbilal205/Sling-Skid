import { useEffect, useState } from 'react';
import { Platform, Animated, StyleSheet, Text, View } from 'react-native';
import { UI } from './styles';
const ticks = Array.from({ length: 11 }, (_, i) => i);
export default function Speedometer({ speed }: { speed: number }) {
  const value = Math.round(speed * 3.6);
  const [needle] = useState(() => new Animated.Value(-90));
  useEffect(() => {
    const animation = Animated.timing(needle, { toValue: -90 + Math.min(1, value / 125) * 180, duration: 110, useNativeDriver: Platform.OS !== 'web' });
    animation.start(); return () => animation.stop();
  }, [needle, value]);
  return <View style={styles.instrument} accessibilityLabel={`Speed ${value} kilometers per hour`}>
    <View style={styles.dial}>
      {ticks.map(i => <View key={i} style={[styles.tickOrbit, { transform: [{ rotate: `${-90 + i * 18}deg` }] }]}>
        <View style={[styles.tick, i > 8 && { backgroundColor: UI.orange }]} />
      </View>)}
      <Animated.View style={[styles.needleOrbit, { transform: [{ rotate: needle.interpolate({ inputRange: [-90, 90], outputRange: ['-90deg', '90deg'] }) }] }]}><View style={styles.needle} /></Animated.View>
      <View style={styles.pin} />
    </View>
    <View><Text style={styles.value}>{value}</Text><Text style={styles.unit}>KM/H</Text></View>
  </View>;
}
const styles = StyleSheet.create({
  instrument: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(26,49,40,0.88)', borderRadius: 15,
    paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: 'rgba(255,242,212,0.14)' },
  dial: { width: 44, height: 32, overflow: 'hidden' },
  tickOrbit: { position: 'absolute', width: 42, height: 42, top: 2, left: 1 },
  tick: { alignSelf: 'center', width: 2, height: 5, backgroundColor: UI.muted },
  needleOrbit: { position: 'absolute', top: 3, left: 2, width: 40, height: 40 },
  needle: { alignSelf: 'center', backgroundColor: UI.orange, width: 2, height: 18, marginTop: 2 },
  pin: { position: 'absolute', width: 6, height: 6, backgroundColor: UI.cream, borderRadius: 3, top: 20, left: 19 },
  value: { color: UI.cream, fontSize: 23, lineHeight: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  unit: { color: UI.muted, fontSize: 7, fontWeight: '800', letterSpacing: 1.3 },
});
