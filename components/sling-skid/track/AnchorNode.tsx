/* eslint-disable react/no-unknown-property */
import { useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { usePresentationStore } from '../scene/presentationStore';
import { useLowQuality } from '../scene/quality';
import { createAnchorLibrary, updateAnchorLibrary, type AnchorLibrary } from './anchorRig';
import { loadAnchorAsset } from './loadAnchorAsset';

export default function AnchorNodes() {
  const [library, setLibrary] = useState<AnchorLibrary | null>(null);
  const low = useLowQuality();
  useEffect(() => {
    let cancelled = false, owned: AnchorLibrary | null = null;
    usePresentationStore.getState().setSlingStatus('loading');
    loadAnchorAsset().then(scene => {
      const loaded = createAnchorLibrary(scene);
      if (cancelled) { loaded.dispose(); return; }
      loaded.connect(); owned = loaded; setLibrary(loaded);
    }).catch(error => {
      if (!cancelled) {
        console.error('[Sling Skid] Sling asset failed', error);
        usePresentationStore.getState().setSlingStatus('error');
      }
    });
    return () => { cancelled = true; owned?.dispose(); usePresentationStore.getState().setSlingStatus('loading'); };
  }, []);
  useFrame((_, delta) => {
    if (!library) return;
    updateAnchorLibrary(library, getGameRuntimeState(), getGameRenderPose(), delta, low);
    if (usePresentationStore.getState().slingStatus !== 'ready') usePresentationStore.getState().setSlingStatus('ready');
  });
  return library ? <primitive object={library.root} dispose={null} /> : null;
}
