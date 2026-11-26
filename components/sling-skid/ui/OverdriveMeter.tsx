import { useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { CHARGE_SECONDS, OVERDRIVE_CHAIN } from '../store/constants';
import { useGameStore } from '../store/gameStore';
import { canEarnComeback, canExtendOverdrive } from '../track/exitLine';
import { recentlyMissedOverdrive } from './feedbackPolicy';
import { UI } from './styles';

export default function OverdriveMeter() {
  const { launchChain, overdrive, extended, extension, reset, comeback, reduced } = useGameStore(useShallow(s => ({
    launchChain: s.launchChain,
    overdrive: s.overdriveActive,
    extended: s.overdriveActive && s.lastTurn?.overdriveExtended === true,
    extension: canExtendOverdrive(s),
    reset: recentlyMissedOverdrive(s),
    comeback: s.swing.chargedTime >= CHARGE_SECONDS && canEarnComeback(s),
    reduced: s.settings.reducedMotion,
  })));
  const full = overdrive || extension;
  const activated = overdrive && !extended;
  const oneAway = !full && launchChain === OVERDRIVE_CHAIN - 1;
  const lastLit = activated ? OVERDRIVE_CHAIN - 1 : launchChain - 1;
  const previous = useRef(lastLit);
  const [impact] = useState(() => new Animated.Value(1));
  useLayoutEffect(() => {
    const banked = lastLit > previous.current;
    previous.current = lastLit;
    impact.setValue(1);
    if (reduced) return;
    if (reset) {
      const fade = Animated.timing(impact, {
        toValue: 0, duration: 230, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web',
      });
      fade.start();
      return () => fade.stop();
    }
    if (!banked) return;
    impact.setValue(1.85);
    const settle = Animated.sequence([
      Animated.delay(55),
      Animated.timing(impact, {
        toValue: 1, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web',
      }),
    ]);
    settle.start();
    return () => settle.stop();
  }, [lastLit, reset, reduced, impact]);

  return <View accessible accessibilityLabel={extended ? 'Overdrive extended. One slingshot banked for the next streak'
    : activated ? 'Overdrive active'
    : extension ? 'Extend Overdrive with a centred release' : reset ? 'Slingshot streak reset'
    : comeback ? 'Comeback ready. Release on cyan to restart the streak'
    : oneAway ? 'One more slingshot for Overdrive' : `${launchChain} of ${OVERDRIVE_CHAIN} consecutive slingshots for Overdrive`}
    style={[styles.chain, full && styles.chainActive]}>
    <Text style={[styles.label, (oneAway || full || reset) && styles.labelReady, comeback && styles.labelComeback]}>
      {extended ? '1 BANKED' : activated ? 'OVERDRIVE!' : extension ? 'EXTEND IT' : reset ? 'STREAK RESET'
        : comeback ? 'COMEBACK' : oneAway ? 'ONE TO GO' : 'OVERDRIVE'}
    </Text>
    <View style={styles.cells}>
      {Array.from({ length: OVERDRIVE_CHAIN }, (_, index) => <Animated.View key={index} style={[
        styles.cell, index < launchChain && styles.cellFilled,
        activated ? styles.cellGold : extension && styles.cellExtension,
        oneAway && index === OVERDRIVE_CHAIN - 1 && styles.cellTarget,
        comeback && index === 0 && styles.cellComeback,
        index === lastLit && !reduced && { transform: [{ scaleY: impact }] },
      ]}>
        {reset && index < OVERDRIVE_CHAIN - 1 &&
          <Animated.View style={[styles.spent, !reduced && { opacity: impact }]} />}
      </Animated.View>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  chain: { paddingHorizontal: 12, paddingVertical: 8, gap: 6, borderRadius: 12, backgroundColor: 'rgba(27,53,44,.92)', alignItems: 'center' },
  chainActive: { backgroundColor: '#513a22' },
  label: { color: UI.muted, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  labelReady: { color: '#ffda92' },
  labelComeback: { color: UI.cyan },
  cells: { flexDirection: 'row', gap: 4 },
  cell: { width: 22, height: 5, borderRadius: 2, backgroundColor: '#52665a' },
  cellFilled: { backgroundColor: UI.cyan },
  cellGold: { backgroundColor: '#ffca79' },
  cellTarget: { backgroundColor: 'transparent', borderColor: '#ffca79', borderWidth: 1 },
  cellComeback: { backgroundColor: 'transparent', borderColor: UI.cyan, borderWidth: 1 },
  cellExtension: { backgroundColor: '#886437' },
  spent: { ...StyleSheet.absoluteFill, borderWidth: 1, borderColor: '#b08050', borderRadius: 2 },
});
