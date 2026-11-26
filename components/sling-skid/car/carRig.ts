import * as THREE from 'three/webgpu';

const wheelNames = ['FL', 'FR', 'RL', 'RR'] as const;
export function bindCarRig(scene: THREE.Group) {
  const node = (name: string) => {
    const object = scene.getObjectByName(name);
    if (!object) throw new Error(`Car asset is missing ${name}`);
    return object;
  };
  const beacon = (name: string) => {
    const material = (node(name) as THREE.Mesh).material as THREE.MeshStandardMaterial;
    if (!material?.isMeshStandardMaterial) throw new Error(`Invalid car light: ${name}`);
    return material;
  };
  scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    object.castShadow = true;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (['Police_Livery', 'Original_Wheels'].includes(material.name) && !(material as THREE.MeshStandardMaterial).map) {
        throw new Error('The police car texture could not load');
      }
    }
  });
  const body = node('BodyPivot');
  return { scene, body, bodyRestY: body.position.y, socket: node('TetherSocket'),
    wheelRadius: Number(node('PoliceCar').userData.wheelRadius) || 0.278,
    wheels: wheelNames.map(name => {
      const steer = node(`Steer_${name}`);
      return { steer, spin: node(`Wheel_${name}`), front: name[0] === 'F' };
    }),
    beacons: [beacon('Lightbar_Red'), beacon('Lightbar_Blue')],
  };
}
export type CarRig = ReturnType<typeof bindCarRig>;

/** Owned by one mounted Car; retries reuse it. Shared atlas/materials are disposed once. */
export function disposeCarAsset(scene: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const images = new Set<{ close?: () => void }>();
  scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) { if (texture.image) images.add(texture.image); texture.dispose(); }
  for (const image of images) image.close?.();
  for (const geometry of geometries) geometry.dispose();
}

// Render-only attachment shared with the tether; it never changes the simulation footprint.
export const carTether = { socket: null as THREE.Object3D | null };
