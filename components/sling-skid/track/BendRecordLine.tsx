"use no memo"; // The renderer owns the instanced transforms and paint material.
/* eslint-disable react/no-unknown-property */
import { useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { useProfileStore } from '../profile/profileStore';
import { PALETTE, ROAD_Y } from '../store/constants';
import { getGameRuntimeState } from '../store/gameStore';
import { bendRecordLine } from './bendRecordMark';

const TILE_COUNT = 8;

export default function BendRecordLine() {
  const paint = useRef<THREE.InstancedMesh>(null);
  const ink = useRef<THREE.MeshBasicMaterial>(null);

  useLayoutEffect(() => {
    const mesh = paint.current;
    if (!mesh) return;
    const tile = new THREE.Object3D();
    let index = 0;
    // Leave the centre open for the steering chevron and the edge clear for the exit strip.
    for (const side of [-1, 1]) for (let row = 0; row < 2; row++) {
      for (let column = row; column < 4; column += 2) {
        tile.position.set((row - .5) * .59, 0, side * (1.12 + column * .63));
        tile.updateMatrix();
        mesh.setMatrixAt(index++, tile.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);

  useFrame(() => {
    const mesh = paint.current, material = ink.current;
    const state = getGameRuntimeState();
    if (!mesh || !material || state.phase === 'paused') return;
    const { previousBends, bendRecord } = useProfileStore.getState();
    const mark = bendRecordLine(state, previousBends, bendRecord);
    mesh.visible = mark !== null;
    if (!mark) return;
    mesh.position.set(mark.x, ROAD_Y + .035, mark.z);
    mesh.rotation.y = -mark.heading;
    material.color.set(mark.earned ? PALETTE.cyan : PALETTE.cream);
    material.opacity = mark.opacity;
  });

  return <instancedMesh name="Bend record line" ref={paint} args={[undefined, undefined, TILE_COUNT]} visible={false}>
    <boxGeometry args={[.58, .008, .62]} />
    <meshBasicMaterial ref={ink} transparent depthWrite={false} />
  </instancedMesh>;
}
