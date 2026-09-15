/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles this static asset. */
import { Asset } from 'expo-asset';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export async function loadAnchorAsset() {
  const asset = Asset.fromModule(require('../../../assets/models/sling_station.glb'));
  const response = await fetch(asset.uri);
  if (!response.ok) throw new Error(`Sling download failed (${response.status})`);
  return (await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')).scene;
}
