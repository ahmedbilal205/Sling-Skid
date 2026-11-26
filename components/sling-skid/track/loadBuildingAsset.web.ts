/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles this static asset. */
import { Asset } from 'expo-asset';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

async function loadModel(id: number) {
  const asset = Asset.fromModule(id);
  const response = await fetch(asset.uri);
  if (!response.ok) throw new Error(`Model download failed (${response.status})`);
  return (await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')).scene;
}

export const loadBuildingAsset = () => loadModel(require('../../../assets/models/countryside_buildings.glb'));
export const loadRoadsideAsset = () => loadModel(require('../../../assets/models/roadside.glb'));
