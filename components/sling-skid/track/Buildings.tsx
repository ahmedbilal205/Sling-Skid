/* eslint-disable react/no-unknown-property */
import { useEffect, useLayoutEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { getGameRuntimeState } from '../store/gameStore';
import { usePresentationStore } from '../scene/presentationStore';
import { loadBuildingAsset } from './loadBuildingAsset';
import { animateWindmills, createBuildingLibrary, updateBuildingInstances, type BuildingLibrary } from './buildingLibrary';
import { type BuildingPlacement } from './buildingPlacement';

export default function Buildings({ buildings, low }: { buildings: BuildingPlacement[]; low: boolean }) {
  const [library, setLibrary] = useState<BuildingLibrary | null>(null);
  useEffect(() => {
    let cancelled = false, owned: BuildingLibrary | null = null;
    usePresentationStore.getState().setBuildingsStatus('loading');
    loadBuildingAsset().then(scene => {
      const loaded = createBuildingLibrary(scene);
      if (cancelled) { loaded.dispose(); return; }
      owned = loaded; setLibrary(loaded);
    }).catch(error => {
      if (!cancelled) {
        console.error('[Sling Skid] Building asset failed', error);
        usePresentationStore.getState().setBuildingsStatus('error');
      }
    });
    return () => { cancelled = true; owned?.dispose(); usePresentationStore.getState().setBuildingsStatus('loading'); };
  }, []);
  useLayoutEffect(() => { if (library) updateBuildingInstances(library, buildings, low); }, [library, buildings, low]);
  useFrame((_, delta) => {
    if (!library) return;
    const state = getGameRuntimeState();
    if (usePresentationStore.getState().buildingsStatus !== 'ready') usePresentationStore.getState().setBuildingsStatus('ready');
    if (state.phase !== 'paused' && !state.settings.reducedMotion && !low) animateWindmills(library, delta, true);
  });
  return <group>{library?.pools.map(pool => <primitive key={pool.uuid} object={pool} dispose={null} />)}</group>;
}
