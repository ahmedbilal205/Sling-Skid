import { useEffect, useId } from 'react';
import { AppState } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

export function useKeepScreenAwake() {
  const owner = useId();
  useEffect(() => {
    let currentTag: string | null = null, generation = 0;
    const release = (tag: string) => { void deactivateKeepAwake(tag).catch(() => {}); };
    const sync = (state: typeof AppState.currentState) => {
      if (currentTag) release(currentTag);
      currentTag = null;
      if (state !== 'active') return;
      const tag = `SlingSkidApp:${owner}:${++generation}`;
      currentTag = tag;
      // Do not activate against a sleeping/background Activity. Distinct tags
      // keep a late activation from releasing a newer foreground session.
      void activateKeepAwakeAsync(tag).then(() => {
        if (currentTag !== tag) release(tag);
      }).catch(error => {
        if (__DEV__) console.warn('[Sling Skid] Keep-awake activation failed', error);
      });
    };
    sync(AppState.currentState);
    const subscription = AppState.addEventListener('change', sync);
    return () => { subscription.remove(); sync('background'); };
  }, [owner]);
}
