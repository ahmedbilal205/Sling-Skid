/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles this static asset. */
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

async function loadModel(id: number) {
  const asset = Asset.fromModule(id);
  await asset.downloadAsync();
  return (await new GLTFLoader().parseAsync(await new File(asset.localUri ?? asset.uri).arrayBuffer(), '')).scene;
}

export const loadBuildingAsset = () => loadModel(require('../../../assets/models/countryside_buildings.glb'));
export const loadRoadsideAsset = () => loadModel(require('../../../assets/models/roadside.glb'));
