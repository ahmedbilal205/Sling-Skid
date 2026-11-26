import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState, useGameStore } from '../store/gameStore';
import { getWreck } from '../crash/wreckScene';
import { usePresentationStore } from '../scene/presentationStore';
import { CameraRig } from './CameraRig';

export default function FollowCamera() {
  const rig = useRef<CameraRig | null>(null);
  if (rig.current === null) rig.current = new CameraRig();
  useFrame(({camera, size}, delta) => {
    const s = getGameRuntimeState(), wreck = getWreck(s.runId);
    const menu = s.phase === 'menu';
    rig.current!.update(camera as PerspectiveCamera, size, s, wreck ?? getGameRenderPose(), delta,
      menu && usePresentationStore.getState().garageOpen, menu ? useGameStore.getState().recordParking?.landmark : undefined);
    if (wreck && wreck.impact > 2 && !s.settings.reducedMotion && s.phase !== 'paused') {
      const age = wreck.time - wreck.lastImpactTime;
      camera.position.y += Math.min(.24, wreck.impact*.012)*Math.sin(age*62)*Math.exp(-age*13);
    }
  });
  return null;
}
