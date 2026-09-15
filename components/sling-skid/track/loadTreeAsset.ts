/* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles this static asset. */
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function loadTreeAsset() {
  const asset = Asset.fromModule(require('../../../assets/models/countryside_trees.glb'));
  await asset.downloadAsync();
  // Vertex-colored meshes: no embedded images, texture decoding, or alpha foliage.
  return (await new GLTFLoader().parseAsync(await new File(asset.localUri ?? asset.uri).arrayBuffer(), '')).scene;
}
