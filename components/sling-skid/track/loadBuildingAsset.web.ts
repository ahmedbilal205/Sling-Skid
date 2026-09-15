/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles this static asset. */
import { Asset } from 'expo-asset';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function loadBuildingAsset() {
  const asset = Asset.fromModule(require('../../../assets/models/countryside_buildings.glb'));
  const response = await fetch(asset.uri);
  if (!response.ok) throw new Error(`Building download failed (${response.status})`);
  return (await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')).scene;
}
