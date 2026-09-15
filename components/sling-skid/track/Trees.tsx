"use no memo"; // Three objects are intentionally mutated outside React render.
/* eslint-disable react-hooks/immutability -- Three owns mutable GPU objects updated by effects and frame callbacks. */

/* eslint-disable react/no-unknown-property */
import { useEffect, useLayoutEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { getGameRuntimeState } from '../store/gameStore';
import { usePresentationStore } from '../scene/presentationStore';
import { loadTreeAsset } from './loadTreeAsset';
import { createTreeLibrary, updateTreeInstances, type TreeLibrary } from './treeLibrary';
import type { TreePlacement } from './treePlacement';

export default function Trees({ trees, low }: { trees: TreePlacement[]; low: boolean }) {
  const [library, setLibrary] = useState<TreeLibrary | null>(null);
  useEffect(() => {
    let cancelled = false;
    let owned: TreeLibrary | null = null;
    usePresentationStore.getState().setTreesStatus('loading');
    loadTreeAsset().then(scene => {
      const loaded = createTreeLibrary(scene);
      if (cancelled) { loaded.dispose(); return; }
      owned = loaded; setLibrary(loaded);
    }).catch(error => {
      if (!cancelled) {
        console.error('[Sling Skid] Tree asset failed', error);
        usePresentationStore.getState().setTreesStatus('error');
      }
    });
    return () => { cancelled = true; owned?.dispose(); usePresentationStore.getState().setTreesStatus('loading'); };
  }, []);
  useLayoutEffect(() => { if (library) updateTreeInstances(library, trees, low); }, [library, trees, low]);
  useFrame((_, delta) => {
    if (!library) return;
    const state = getGameRuntimeState();
    if (usePresentationStore.getState().treesStatus !== 'ready') usePresentationStore.getState().setTreesStatus('ready');
    if (state.phase !== 'paused') library.time.value += Math.min(delta, 0.05);
    library.wind.value = state.settings.reducedMotion || low ? 0 : 1;
  });
  return <group>{library?.pools.map(pool => <primitive key={pool.uuid} object={pool} dispose={null} />)}</group>;
}
