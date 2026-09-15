/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles this static asset. */
import { Asset } from 'expo-asset';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function loadTreeAsset() {
  const asset = Asset.fromModule(require('../../../assets/models/countryside_trees.glb'));
  const response = await fetch(asset.uri);
  if (!response.ok) throw new Error(`Tree download failed (${response.status})`);
  return (await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')).scene;
}
