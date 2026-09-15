/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs static asset requires. */
import { Asset } from 'expo-asset';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type * as THREE from 'three/webgpu';

export async function loadCarAsset(): Promise<THREE.Group> {
  const model = Asset.fromModule(require('../../../assets/models/police_car.rigged.glb'));
  const response = await fetch(model.uri);
  if (!response.ok) throw new Error(`Car download failed (${response.status})`);
  return (await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')).scene;
}
