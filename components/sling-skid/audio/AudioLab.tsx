import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CUE_IDS } from './audioTypes';
import { auditionGameSound, getAudioDiagnostics, pauseAudioComparison, startAudioComparison, stopAudioComparison, unlockGameAudio } from './gameAudio';
import { getAudioReplayStatus, startAudioReplay, stopAudioReplay } from './devAudioDriver';
export default function AudioLab({ onReplay }: { onReplay: () => void }) {
  const [status, setStatus] = useState(getAudioDiagnostics);
  const refresh = () => setStatus(getAudioDiagnostics());
  useEffect(() => {
    const timer = setInterval(() => setStatus(getAudioDiagnostics()), 200);
    return () => { clearInterval(timer); stopAudioComparison(); };
  }, []);
  const scene = status.comparison, replay = getAudioReplayStatus();
  return <View>
    <Text style={styles.heading}>Full mix · 48-second comparison</Text>
    <Text style={styles.note}>Straight → gentle scrub → hard skid → release → slingshot → fast driving → crash → retry. Both turn directions. Audio only; the game stays where it is.</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Play full audio comparison" onPress={() => { stopAudioReplay(); startAudioComparison(); refresh(); }} style={styles.button}><Text style={styles.text}>{scene.active ? 'Restart full mix' : 'Play full mix'}</Text></Pressable>
    {scene.active && <>
      <Text style={styles.section}>{scene.ready ? scene.section : 'Loading comparison sounds…'}</Text>
      <Text style={styles.note}>{scene.elapsed.toFixed(1)} / {scene.duration} s · {scene.paused ? 'Paused' : 'Playing'} · {status.musicBpm.toFixed(1)} BPM</Text>
      <View style={styles.meter} accessible accessibilityLabel={`Comparison ${Math.round(scene.elapsed / scene.duration * 100)} percent complete`}><View style={[styles.fill, { width: `${scene.elapsed / scene.duration * 100}%` }]} /></View>
      <View style={styles.grid}>
        <Pressable accessibilityRole="button" onPress={() => { pauseAudioComparison(!scene.paused); refresh(); }} style={styles.button}><Text style={styles.text}>{scene.paused ? 'Resume sequence' : 'Pause sequence'}</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => { stopAudioComparison(); refresh(); }} style={styles.button}><Text style={styles.text}>Stop sequence</Text></Pressable>
      </View>
    </>}
    <Text style={styles.note}>Tires: {status.tireState} · intensity {Math.round(status.tireIntensity * 100)}% · music {status.musicBpm.toFixed(1)} BPM</Text>
    <View style={styles.buses}>{Object.entries(status.busGains).map(([bus, gain]) => <View key={bus} style={styles.bus}>
      <Text style={styles.busText}>{bus}</Text><Text style={styles.busValue}>{gain > .001 ? `${(20 * Math.log10(gain)).toFixed(1)} dB` : 'off'}</Text>
    </View>)}</View>
    <Text style={styles.note}>Group values show automatic mix attenuation, before your Effects/Music settings. Closing the lab, muting, or backgrounding cancels the comparison.</Text>
    <Text style={styles.heading}>Individual cues</Text>
    <View style={styles.grid}>{CUE_IDS.map(cue => <Pressable key={cue} accessibilityRole="button" accessibilityLabel={`Audition ${cue}`} onPress={() => auditionGameSound(cue)} style={styles.button}><Text style={styles.text}>{cue}</Text></Pressable>)}</View>
    <Text style={styles.heading}>Real driving replay</Text>
    <Text style={styles.note}>Seeded input runs for up to 10 minutes. {replay.active ? `Seed ${replay.seed} running · ${Math.floor(replay.elapsed)} s.` : 'Uses the actual simulation and event queue.'}</Text>
    {[42, 7].map(seed => <Pressable key={seed} accessibilityRole="button" accessibilityLabel={`Audio replay seed ${seed}`} onPress={() => { stopAudioComparison(); unlockGameAudio(); startAudioReplay(seed); onReplay(); }} style={styles.button}><Text style={styles.text}>Drive seed {seed} · up to 10 minutes</Text></Pressable>)}
    <Pressable accessibilityRole="button" onPress={() => { stopAudioReplay(); refresh(); }} style={styles.button}><Text style={styles.text}>Stop driving replay</Text></Pressable>
    <Text style={styles.note}>Loaded {status.loaded} · failed {status.failed} · effects {status.activeEffects}/6 · loops {status.loops} · {status.unlocked ? 'unlocked' : 'tap to unlock'}</Text>
    <Text style={styles.note}>Dispatched {status.eventsPlayed} cues · max simulation-to-frame delay {status.maxEventDelayMs} ms (not speaker latency). Input replay is a listening aid, not evidence of human playability. Production builds omit these controls.</Text>
  </View>;
}
const styles = StyleSheet.create({
  heading: { color: '#fff2d4', fontSize: 13, fontWeight: '800', marginTop: 18 },
  note: { color: '#b8c9ad', fontSize: 10, lineHeight: 16, marginVertical: 8 },
  section: { color: '#8ce6d1', fontSize: 12, fontWeight: '700', marginTop: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  button: { padding: 12, minHeight: 44, backgroundColor: '#345044', borderRadius: 8, marginVertical: 3 },
  text: { color: '#fff2d4', fontSize: 12 },
  meter: { height: 5, borderRadius: 3, backgroundColor: '#526355', overflow: 'hidden', marginBottom: 10 },
  fill: { height: '100%', backgroundColor: '#8ce6d1' },
  buses: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  bus: { backgroundColor: '#183027', borderRadius: 5, padding: 7, minWidth: 75 },
  busText: { color: '#b8c9ad', fontSize: 10 }, busValue: { color: '#fff2d4', fontSize: 11, marginTop: 3 },
});
