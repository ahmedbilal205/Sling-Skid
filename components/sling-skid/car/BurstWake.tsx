"use no memo"; // The trail updates its Three buffers in place.
/* eslint-disable react/no-unknown-property */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { BurstWakeGeometry } from './burstWakeGeometry';
import { createOverdriveFlare, updateOverdriveFlare } from './overdriveFlare';

export default function BurstWake() {
  const mesh = useRef<THREE.Mesh>(null);
  const wake = useMemo(() => new BurstWakeGeometry(), []);
  const flare = useMemo(() => createOverdriveFlare(), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }), []);
  useEffect(() => () => {
    wake.geometry.dispose(); material.dispose();
    flare.geometry.dispose(); flare.material.dispose();
  }, [wake, material, flare]);
  useFrame(() => {
    const state = getGameRuntimeState(), pose = getGameRenderPose();
    if (mesh.current) mesh.current.visible = wake.update(state, pose);
    updateOverdriveFlare(flare, state, pose);
  });
  return <>
    <mesh name="Launch wake" ref={mesh} geometry={wake.geometry} material={material}
      visible={false} frustumCulled={false} dispose={null} />
    <primitive object={flare} name="Overdrive flares" dispose={null} />
  </>;
}
