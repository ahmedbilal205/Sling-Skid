/* eslint-disable @typescript-eslint/no-require-imports -- Metro needs static asset requires. */
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three/webgpu';

/** Decode the bundled atlas bytes directly with react-native-webgpu. The loader
 * plugin avoids GLTFLoader's browser Blob/object-URL path on native. */
export async function loadCarAsset(): Promise<THREE.Group> {
  const model = Asset.fromModule(require('../../../assets/models/police_car.rigged.glb'));
  const atlasSource = Asset.fromModule(require('../../../assets/models/police_car.texture.jpg'));
  // On Android release, fromModule marks drawable names as already downloaded
  // for React Native Image. FileSystem needs actual bytes at a file URI instead.
  // A separate Asset runs Expo's native resource-to-cache extraction without
  // changing the shared registry entry used by other image consumers.
  const atlas = new Asset({ name: atlasSource.name, type: atlasSource.type,
    hash: atlasSource.hash, uri: atlasSource.uri });
  await Promise.all([model.downloadAsync(), atlas.downloadAsync()]);
  const bytes = await new File(model.localUri ?? model.uri).arrayBuffer();
  const atlasBytes = await new File(atlas.localUri ?? atlas.uri).arrayBuffer();
  const bitmap = await createImageBitmap(atlasBytes);
  const texture = new THREE.Texture(bitmap);
  texture.name = 'Police atlas'; texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true;
  const loader = new GLTFLoader();
  loader.register(() => ({ name: 'SlingSkidNativeAtlas', loadTexture: () => Promise.resolve(texture) }));
  try { return (await loader.parseAsync(bytes, '')).scene; }
  catch (error) { texture.dispose(); bitmap.close?.(); throw error; }
}
