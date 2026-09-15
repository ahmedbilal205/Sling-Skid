"use no memo"; // Three objects are intentionally mutated outside React render.
/* eslint-disable react-hooks/immutability -- Three owns mutable GPU objects updated by effects and frame callbacks. */

/* eslint-disable react/no-unknown-property */
import './registerThree';
import { memo, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import Car from '../car/Car';
import ExitGuide from '../car/ExitGuide';
import Tether from '../car/Tether';
import TireMarks from '../car/TireMarks';
import SlingParticles from '../car/SlingParticles';
import FollowCamera from '../camera/FollowCamera';
import TrackMesh from '../track/TrackMesh';
import AnchorNodes from '../track/AnchorNode';
import Environment from '../track/Environment';
import { getGameRuntimeState, useGameStore } from '../store/gameStore';
import { PALETTE } from '../store/constants';
import GameLoop from './GameLoop';
import GameFeedback from '../audio/GameFeedback';
import { useLowQuality } from './quality';
function GameSun() {
  const light = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const low = useLowQuality();
  const { gl } = useThree();
  const center = useRef({ x: Infinity, z: Infinity });
  useFrame(() => {
    const renderer = gl as unknown as THREE.WebGPURenderer;
    renderer.shadowMap.enabled = !low;
    if (!light.current) return;
    const s = getGameRuntimeState();
    if (Math.hypot(s.carX - center.current.x, s.carZ - center.current.z) < 1.2) return;
    center.current = { x: s.carX, z: s.carZ };
    target.position.set(s.carX + 8, 0, s.carZ);
    light.current.position.set(s.carX - 18, 45, s.carZ + 24);
    light.current.target = target; target.updateMatrixWorld();
  });
  return <>
    <directionalLight ref={light} position={[-18, 45, 24]} color="#fff0cb" intensity={2.2} castShadow={!low}
      shadow-mapSize-width={512} shadow-mapSize-height={512} shadow-bias={-0.0006} shadow-normalBias={0.12}
      shadow-camera-left={-30} shadow-camera-right={30} shadow-camera-top={35} shadow-camera-bottom={-30}
      shadow-camera-near={5} shadow-camera-far={100} />
    <primitive object={target} />
  </>;
}
function GameScene() {
  const exitGuide = useGameStore(s => s.settings.exitGuide);
  return <>
    <color attach="background" args={[PALETTE.sky]} /><fog attach="fog" args={[PALETTE.sky, 95, 220]} />
    <hemisphereLight args={['#f5f0d1', '#738b59', 1.45]} /><ambientLight intensity={0.3} />
    <GameLoop /><GameSun /><FollowCamera /><Environment /><TrackMesh /><AnchorNodes />
    <Car /><Tether /><TireMarks />{exitGuide && <ExitGuide />}<SlingParticles /><GameFeedback />
  </>;
}
export default memo(GameScene);
