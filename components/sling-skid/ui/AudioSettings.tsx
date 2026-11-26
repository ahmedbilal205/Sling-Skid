import { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useGameStore } from '../store/gameStore';
import { playUiSound, unlockGameAudio } from '../audio/gameAudio';
import { UI } from './styles';
import GameButton from './GameButton';
// Conditional loading keeps audition controls out of production bundles.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const AudioLab = __DEV__ ? require('../audio/AudioLab').default as typeof import('../audio/AudioLab').default : null;
const credits = [
  ['Vehicle, road and countryside recordings', 'NOX SOUND · CC0', 'https://nox-sound-design.itch.io/essentials-series-sfx-nox-sound'],
  ['Crash Collision', 'qubodup · CC0', 'https://opengameart.org/content/crash-collision'],
  ['Impacts, interface sounds and jingles', 'Kenney · CC0', 'https://kenney.nl/assets'],
  ['Door spring recordings', 'bart · CC0', 'https://opengameart.org/content/spring-sounds'],
  ['Car Tire Skid Squealing', 'Mike Koenig (SoundBible); edited by qubodup · CC BY 3.0', 'https://opengameart.org/content/car-tire-skid-squealing'],
  ['Car tire squeal skid loop', 'Tom Haigh (audible-edge); loop edit by qubodup · CC BY 3.0', 'https://opengameart.org/content/car-tire-squeal-skid-loop'],
  ['Breath · Funk Collection', 'Holizna · CC0', 'https://opengameart.org/content/funk-collection'],
];
export default function AudioSettings({ full = false }: { full?: boolean }) {
  const [open, setOpen] = useState(false), [showCredits, setShowCredits] = useState(false), [lab, setLab] = useState(false);
  const settings = useGameStore(s => s.settings), setSettings = useGameStore(s => s.setSettings);
  const systemMotion = useGameStore(s => s.systemMotionRequired);
  function close() { setOpen(false); setLab(false); }
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={full ? 'Settings' : 'Sound settings'} onPress={() => { unlockGameAudio(); playUiSound(); setOpen(true); }} style={styles.launch}>
      <Text style={styles.launchText}>{full ? 'Settings' : 'Sound & music'}</Text>
    </Pressable>
    <Modal visible={open} transparent animationType={settings.reducedMotion ? 'none' : 'fade'} onRequestClose={() => { playUiSound(); close(); }}>
      <View style={styles.overlay} role="dialog" accessibilityViewIsModal>
        <View style={styles.panel}>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.title}>{full ? 'Settings' : 'Sound & music'}</Text>
            {full && <>
              {([['exitGuide','Exit guide'], ['haptics','Haptics'], ['reducedMotion','Reduced motion']] as const).map(([key,label]) =>
                <Pressable key={key} accessibilityRole="switch" accessibilityLabel={label} aria-checked={settings[key]}
                  disabled={key === 'reducedMotion' && systemMotion} style={styles.row}
                  onPress={() => { setSettings({[key]: !settings[key]}); playUiSound(); }}>
                  <Text style={styles.label}>{label}</Text><Text style={styles.value}>{key === 'reducedMotion' && systemMotion ? 'DEVICE' : settings[key] ? 'ON' : 'OFF'}</Text>
                </Pressable>)}
              <Pressable accessibilityRole="button" style={styles.row} onPress={() => { setSettings({ quality: settings.quality === 'auto' ? 'high' : settings.quality === 'high' ? 'low' : 'auto' }); playUiSound(); }}>
                <Text style={styles.label}>Graphics quality</Text><Text style={styles.value}>{settings.quality.toUpperCase()}</Text>
              </Pressable>
            </>}
            <Pressable accessibilityRole="switch" accessibilityLabel="All sound" accessibilityState={{ checked: settings.sound }} aria-checked={settings.sound}
              onPress={() => { unlockGameAudio(); setSettings({ sound: !settings.sound }); playUiSound(); }} style={styles.row}>
              <Text style={styles.label}>All sound</Text><Text style={styles.value}>{settings.sound ? 'ON' : 'OFF'}</Text>
            </Pressable>
            {([['sfxVolume', 'Effects', 'effectsEnabled'], ['musicVolume', 'Music', 'musicEnabled']] as const).map(([key, label, enabled]) => <View key={key} style={styles.volume}>
              <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: settings[enabled] }} aria-checked={settings[enabled]}
                onPress={() => { setSettings({ [enabled]: !settings[enabled] }); playUiSound(); }} style={styles.row}>
                <Text style={styles.label}>{label}</Text><Text style={styles.value}>{settings[enabled] ? `${Math.round(settings[key] * 100)}% · ON` : 'OFF'}</Text>
              </Pressable>
              <View style={styles.controls}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${label.toLowerCase()} volume`} disabled={settings[key] === 0}
                  onPress={() => { unlockGameAudio(); setSettings({ [key]: Math.max(0, Math.round((settings[key] - .05) * 100) / 100) }); playUiSound(); }} style={styles.adjust}><Text style={styles.adjustText}>−</Text></Pressable>
                <View style={styles.meter} accessible accessibilityLabel={`${label} volume ${Math.round(settings[key] * 100)} percent`}><View style={[styles.fill, { width: `${settings[key] * 100}%` }]} /></View>
                <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${label.toLowerCase()} volume`} disabled={settings[key] === 1}
                  onPress={() => { unlockGameAudio(); setSettings({ [key]: Math.min(1, Math.round((settings[key] + .05) * 100) / 100) }); playUiSound(); }} style={styles.adjust}><Text style={styles.adjustText}>+</Text></Pressable>
              </View>
            </View>)}
            <Text style={styles.hint}>The groove picks up as you drive faster. Music makes room for skids and timing cues. Your settings are saved on this device.</Text>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: showCredits }} onPress={() => { playUiSound(); setShowCredits(!showCredits); }} style={styles.row}><Text style={styles.label}>Audio credits</Text><Text style={styles.value}>{showCredits ? '−' : '+'}</Text></Pressable>
            {showCredits && <View>{credits.map(([title, author, url]) => <Pressable key={title} accessibilityRole="link" accessibilityLabel={`${title}. ${author}. Open source page.`}
              onPress={() => { playUiSound(); void Linking.openURL(url).catch(() => {}); }} style={styles.credit}><Text style={styles.creditTitle}>{title} ↗</Text><Text style={styles.hint}>{author}</Text></Pressable>)}
              <Text style={styles.hint}>Edited for Sling Skid: trimming, EQ, layering, pitch changes and loop crossfades. Tire recordings are adapted under Creative Commons Attribution 3.0.</Text>
              <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => { playUiSound(); void Linking.openURL('https://creativecommons.org/licenses/by/3.0/').catch(() => {}); }}><Text style={styles.creditTitle}>Read CC BY 3.0 ↗</Text></Pressable>
            </View>}
            {AudioLab && <><Pressable accessibilityRole="button" onPress={() => { playUiSound(); setLab(!lab); }} style={styles.row}><Text style={styles.hint}>Developer sound lab</Text><Text style={styles.value}>{lab ? '−' : '+'}</Text></Pressable>{lab && <AudioLab onReplay={close} />}</>}
            <GameButton label="Done" onPress={close} style={{ marginTop: 20 }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  </>;
}
const styles = StyleSheet.create({
  launch: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, borderRadius: 14, backgroundColor: 'rgba(29,53,43,.9)' },
  launchText: { color: UI.cream, fontSize: 12, fontWeight: '800' },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(10,24,20,.78)', padding: 24 },
  panel: { width: '100%', maxWidth: 400, maxHeight: '95%', borderRadius: 24, overflow: 'hidden', backgroundColor: '#1e392f' },
  content: { padding: 24 }, eyebrow: { color: UI.cyan, fontSize: 9, fontWeight: '800', letterSpacing: 2 },
  title: { color: UI.cream, fontSize: 27, fontWeight: '900', marginTop: 8, marginBottom: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48 },
  label: { color: UI.cream, fontSize: 15, fontWeight: '700' }, value: { color: UI.cyan, fontWeight: '800', fontSize: 12 },
  volume: { paddingBottom: 12 }, controls: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  adjust: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 12, backgroundColor: '#345044' },
  adjustText: { color: UI.cream, fontSize: 24 }, meter: { flex: 1, height: 6, backgroundColor: '#526355', borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: UI.cyan }, hint: { color: '#b8c9ad', fontSize: 12, lineHeight: 18 },
  credit: { paddingVertical: 9 }, creditTitle: { color: UI.cream, fontSize: 12, fontWeight: '700', lineHeight: 20 },
});
