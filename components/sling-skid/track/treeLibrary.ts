import * as THREE from 'three/webgpu';
import { attribute, positionLocal, uniform, vec3 } from 'three/tsl';
import { TREE_POOL_CAPACITY, TREE_VARIANTS, type TreePlacement } from './treePlacement';

export function createTreeLibrary(scene: THREE.Group) {
  const sources = TREE_VARIANTS.map(variant => {
    const mesh = scene.getObjectByName(variant.name) as THREE.Mesh | undefined;
    if (!mesh?.isMesh || Array.isArray(mesh.material) || !mesh.geometry.getAttribute('color')) {
      throw new Error(`Tree asset is missing vertex-painted mesh ${variant.name}`);
    }
    return mesh;
  });
  const time = uniform(0), wind = uniform(1);
  const material = new THREE.MeshLambertNodeMaterial({ vertexColors: true });
  const height = positionLocal.y.sub(0.45).max(0);
  const sway = time.mul(0.85).add(attribute('treePhase', 'float')).add(positionLocal.y.mul(0.3))
    .sin().mul(height.mul(height)).mul(0.0035).mul(wind);
  material.positionNode = positionLocal.add(vec3(sway, 0, sway.mul(0.43)));
  const pools = sources.map(source => {
    const geometry = source.geometry;
    geometry.setAttribute('treePhase', new THREE.InstancedBufferAttribute(new Float32Array(TREE_POOL_CAPACITY), 1).setUsage(THREE.DynamicDrawUsage));
    const pool = new THREE.InstancedMesh(geometry, material, TREE_POOL_CAPACITY);
    pool.name = `${source.name}_Instances`; pool.count = 0;
    pool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Allocate colors before the first WebGPU shader compilation, including empty pools.
    pool.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(TREE_POOL_CAPACITY * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    pool.receiveShadow = true;
    return pool;
  });
  for (const material of new Set(sources.map(source => source.material as THREE.Material))) material.dispose();
  let disposed = false;
  return { pools, material, time, wind, dispose() {
    if (disposed) return;
    disposed = true;
    for (const pool of pools) { pool.removeFromParent(); pool.dispose(); pool.geometry.dispose(); }
    material.dispose();
  } };
}
export type TreeLibrary = ReturnType<typeof createTreeLibrary>;

/** Refill persistent pools on horizon/quality changes; never allocate per-tree meshes. */
export function updateTreeInstances(library: TreeLibrary, trees: TreePlacement[], low: boolean) {
  const counts = TREE_VARIANTS.map(() => 0);
  const transform = new THREE.Object3D(), color = new THREE.Color();
  for (const tree of trees) {
    if (low && !tree.low) continue;
    const pool = library.pools[tree.variant], index = counts[tree.variant];
    if (index >= TREE_POOL_CAPACITY) continue;
    transform.position.set(tree.x, 0.01, tree.z);
    transform.rotation.set(0, tree.rotation, 0);
    transform.scale.set(tree.width, tree.height, tree.width); transform.updateMatrix();
    pool.setMatrixAt(index, transform.matrix);
    color.setRGB(tree.tint, tree.tint, tree.tint * 0.98); pool.setColorAt(index, color);
    (pool.geometry.getAttribute('treePhase') as THREE.InstancedBufferAttribute).setX(index, tree.phase);
    counts[tree.variant]++;
  }
  library.pools.forEach((pool, index) => {
    pool.count = counts[index]; pool.visible = pool.count > 0; pool.castShadow = !low;
    pool.instanceMatrix.needsUpdate = true;
    pool.instanceColor!.needsUpdate = true;
    pool.geometry.getAttribute('treePhase').needsUpdate = true;
    pool.computeBoundingSphere();
    if (pool.boundingSphere) pool.boundingSphere.radius += 0.25;
  });
}
