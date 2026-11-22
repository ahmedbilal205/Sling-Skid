import * as FileSystem from 'expo-file-system/legacy';
import { parseProfile } from './profile';
import type { ProfileStorage } from './ProfilePersistence';

function path(name: string) {
  if (!FileSystem.documentDirectory) throw new Error('Local profile storage is unavailable');
  return `${FileSystem.documentDirectory}sling-skid-profile${name}.json`;
}
export const profileStorage: ProfileStorage = {
  async load() {
    for (const candidate of [path(''), path('.backup')]) {
      if ((await FileSystem.getInfoAsync(candidate)).exists) {
        try { const value = await FileSystem.readAsStringAsync(candidate); if (parseProfile(value)) return value; } catch { /* Try last known good save. */ }
      }
    }
    return null;
  },
  async save(value) {
    const current = path('');
    if ((await FileSystem.getInfoAsync(current)).exists) {
      const previous = await FileSystem.readAsStringAsync(current);
      if (parseProfile(previous)) await FileSystem.writeAsStringAsync(path('.backup'), previous);
    }
    const temporary = path('.pending');
    await FileSystem.writeAsStringAsync(temporary, value);
    await FileSystem.deleteAsync(current, { idempotent: true });
    await FileSystem.moveAsync({ from: temporary, to: current });
  },
};
