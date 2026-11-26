"use no memo"; // Three objects are intentionally mutated outside React render.
/* eslint-disable react/no-unknown-property */
import './registerThree';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import Car from '../car/Car';
import BurstWake from '../car/BurstWake';
import ExitGuide from '../car/ExitGuide';
import Tether from '../car/Tether';
import TireMarks from '../car/TireMarks';
import SlingParticles from '../car/SlingParticles';
import FollowCamera from '../camera/FollowCamera';
import TrackMesh from '../track/TrackMesh';
import AnchorNodes from '../track/AnchorNode';
import Environment from '../track/Environment';
import { getGameRuntimeState, useGameStore } from '../store/gameStore';
import { DAYLIGHT, roadLight } from './roadLight';
import GameLoop from './GameLoop';
import GameFeedback from '../audio/GameFeedback';
import { useLowQuality } from './quality';
function GameSun({ lighting }: { lighting: ReturnType<typeof roadLight> }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const low = useLowQuality();
  const center = useRef({ x: Infinity, z: Infinity, lighting });
  useFrame(() => {
    if (!light.current) return;
    const s = getGameRuntimeState();
    if (center.current.lighting === lighting && Math.hypot(s.carX - center.current.x, s.carZ - center.current.z) < 1.2) return;
    center.current = { x: s.carX, z: s.carZ, lighting };
    const [x, y, z] = lighting.sunPosition;
    target.position.set(s.carX + 8, 0, s.carZ);
    light.current.position.set(s.carX + x, y, s.carZ + z);
    light.current.target = target; target.updateMatrixWorld();
  });
  return <>
    {/* Retain the shadow node/map across quality changes. Toggling castShadow disposes
        a node still referenced by cached Three render objects. Low hides the shadow
        and skips its render pass while keeping the bounded 512px allocation. */}
    <directionalLight ref={light} color={lighting.sun} intensity={lighting.direct} castShadow
      shadow-intensity={low ? 0 : 1} shadow-autoUpdate={!low} shadow-needsUpdate={false}
      shadow-mapSize-width={512} shadow-mapSize-height={512} shadow-bias={-0.0006} shadow-normalBias={0.12}
      shadow-camera-left={-30} shadow-camera-right={30} shadow-camera-top={35} shadow-camera-bottom={-30}
      shadow-camera-near={5} shadow-camera-far={100} />
    <primitive object={target} />
  </>;
}
function GameScene() {
  const exitGuide = useGameStore(s => s.settings.exitGuide || s.mode === 'practice');
  const lighting = useGameStore(roadLight);
  const sky = useRef<THREE.Color>(null);
  const fog = useRef<THREE.Fog>(null);
  useLayoutEffect(() => {
    sky.current?.set(lighting.haze);
    fog.current?.color.set(lighting.haze);
  }, [lighting]);
  return <>
    <color ref={sky} attach="background" args={[DAYLIGHT.haze]} /><fog ref={fog} attach="fog" args={[DAYLIGHT.haze, 95, 220]} />
    <hemisphereLight color={lighting.canopy} groundColor={lighting.ground} intensity={1.45} /><ambientLight intensity={lighting.ambient} />
    <GameLoop /><GameSun lighting={lighting} /><FollowCamera /><Environment /><TrackMesh /><AnchorNodes />
    <Car /><Tether /><TireMarks /><BurstWake />{exitGuide && <ExitGuide />}<SlingParticles /><GameFeedback />
  </>;
}
export default memo(GameScene);
