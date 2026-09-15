import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three/webgpu';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import { CameraRig } from './CameraRig';

export default function FollowCamera() {
  const { camera, size } = useThree();
  const rig = useRef<CameraRig | null>(null);
  if (rig.current === null) rig.current = new CameraRig();
  useFrame((_, delta) => {
    rig.current!.update(camera as PerspectiveCamera, size, getGameRuntimeState(), getGameRenderPose(), delta);
  });
  return null;
}
