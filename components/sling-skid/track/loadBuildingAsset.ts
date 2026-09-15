/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles this static asset. */
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function loadBuildingAsset() {
  const asset = Asset.fromModule(require('../../../assets/models/countryside_buildings.glb'));
  await asset.downloadAsync();
  return (await new GLTFLoader().parseAsync(await new File(asset.localUri ?? asset.uri).arrayBuffer(), '')).scene;
}
