import { create } from 'zustand';
import { ProgressService, recordsBeaten } from './ProgressService';
import { ProfilePersistence } from './ProfilePersistence';
import { profileStorage } from './profileStorage';
import { parseProfile, type VehicleAccent, type CableStyle } from './profile';
import type { GameRuntimeState, GameSettings } from '../store/types';

const service = new ProgressService();
const persistence = new ProfilePersistence(profileStorage, () => useProfileStore.setState({ saveUnavailable: true }));
let savedRevision = 0;
function snapshot() {
  return { profile: service.profile, notices: service.notices, completedGoals: service.completedGoals, previousBest: service.previousBest,
    previousBends: service.previousBends, bendRecord: service.bendRecord, hydrated: service.hydrated };
}
export const useProfileStore = create(() => ({ ...snapshot(), saveUnavailable: false }));
function publish() {
  const old = useProfileStore.getState();
  if (old.profile !== service.profile || old.notices !== service.notices || old.completedGoals !== service.completedGoals
    || old.previousBest !== service.previousBest || old.previousBends !== service.previousBends || old.bendRecord !== service.bendRecord
    || old.hydrated !== service.hydrated) useProfileStore.setState(snapshot());
  if (service.hydrated && service.persistRevision !== savedRevision) {
    savedRevision = service.persistRevision;
    void persistence.save(JSON.stringify(service.profile));
  }
}
let hydration: Promise<void> | null = null;
export function hydrateProfile() {
  hydration ??= persistence.load().then(raw => { service.hydrate(parseProfile(raw)); publish(); });
  return hydration.then(() => service.profile.settings);
}
export function isRunBest(run: Pick<GameRuntimeState, 'score' | 'turnsCompleted'>) {
  const records = recordsBeaten(run, service.previousBest, service.previousBends);
  return records.score || records.bends;
}
export function observeProgress(state: GameRuntimeState, finalize = false) { service.observe(state, finalize); publish(); }
export function saveSettings(patch: Partial<GameSettings>) { service.setSettings(patch); publish(); return service.profile.settings; }
export function equipCosmetic(kind: 'vehicleAccent' | 'cableStyle', value: VehicleAccent | CableStyle) { service.equip(kind, value); publish(); }
