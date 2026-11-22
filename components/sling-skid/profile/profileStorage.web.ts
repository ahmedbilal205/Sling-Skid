import type { ProfileStorage } from './ProfilePersistence';
const KEY = 'sling-skid.profile.v1';
export const profileStorage: ProfileStorage = {
  async load() { return typeof window === 'undefined' ? null : window.localStorage.getItem(KEY); },
  async save(value) { if (typeof window !== 'undefined') window.localStorage.setItem(KEY, value); },
};
