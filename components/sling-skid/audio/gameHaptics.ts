import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { getGameRuntimeState } from '../store/gameStore';
import { HapticPolicy, type HapticStrength } from './HapticPolicy';
const policy = new HapticPolicy();
let scheduled = false;
let pendingError = false;
let foreground = true;
export function setHapticsForeground(active: boolean) { foreground = active; if (!active) policy.clear(); }
export function requestGameHaptic(strength: HapticStrength, allowPaused = false, error = false) {
  const s = getGameRuntimeState();
  if (!foreground || Platform.OS === 'web' || !s.settings.haptics || (s.phase === 'paused' && !allowPaused)) return;
  policy.queue(strength);
  pendingError ||= error;
  if (scheduled) return;
  scheduled = true;
  const runId = s.runId;
  void Promise.resolve().then(() => {
    scheduled = false;
    const isError = pendingError; pendingError = false;
    const current = getGameRuntimeState();
    if (!foreground || current.runId !== runId || !current.settings.haptics || (current.phase === 'paused' && !allowPaused)) { policy.clear(); return; }
    const pulse = policy.take(Date.now() / 1000);
    if (pulse === 3) return Haptics.notificationAsync(isError ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    if (pulse) return Haptics.impactAsync(pulse === 2 ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
  }).catch(() => {});
}
