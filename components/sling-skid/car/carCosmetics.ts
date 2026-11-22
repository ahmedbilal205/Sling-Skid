import * as THREE from 'three/webgpu';
import type { VehicleAccent } from '../profile/profile';

const originals = new WeakMap<THREE.Material, THREE.Color>();
/** Only untextured trim changes. The police atlas, lamps, wheels and geometry stay intact. */
export function applyCarAccent(scene: THREE.Object3D, accent: VehicleAccent) {
  const seen = new Set<THREE.Material>();
  scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const item of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const material = item as THREE.MeshStandardMaterial;
      if (seen.has(material) || material.name !== 'Graphite_Trim' || material.map || !material.color) continue;
      seen.add(material);
      if (!originals.has(material)) originals.set(material, material.color.clone());
      if (accent === 'original') material.color.copy(originals.get(material)!);
      else material.color.set(accent === 'meadow' ? '#426b50' : '#96583b');
    }
  });
}
