import * as THREE from 'three/webgpu';
import { BUILDING_POOL_CAPACITY, BUILDING_VARIANTS, WINDMILL_HUB, WINDMILL_SPEED, WINDMILL_VARIANT, type BuildingPlacement } from './buildingPlacement';

/** Seven persistent draws at most: six building bodies and all windmill sails. */
export function createBuildingLibrary(scene: THREE.Group) {
  const sources = [...BUILDING_VARIANTS.map(v => v.name), 'Building_WindmillSails'].map(name => {
    const mesh = scene.getObjectByName(name) as THREE.Mesh | undefined;
    if (!mesh?.isMesh || Array.isArray(mesh.material) || !mesh.geometry.getAttribute('color')) {
      throw new Error(`Building asset is missing vertex-painted mesh ${name}`);
    }
    return mesh;
  });
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const pools = sources.map(source => {
    const pool = new THREE.InstancedMesh(source.geometry, material, BUILDING_POOL_CAPACITY);
    pool.name = `${source.name}_Instances`; pool.count = 0;
    pool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    pool.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BUILDING_POOL_CAPACITY * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    pool.receiveShadow = true;
    return pool;
  });
  for (const sourceMaterial of new Set(sources.map(source => source.material as THREE.Material))) sourceMaterial.dispose();
  let disposed = false;
  return {
    pools, material, time: 0,
    rotorBases: Array.from({ length: BUILDING_POOL_CAPACITY }, () => new THREE.Matrix4()),
    rotorPhases: new Float32Array(BUILDING_POOL_CAPACITY),
    rotorMatrix: new THREE.Matrix4(), rotorRotation: new THREE.Matrix4(),
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const pool of pools) { pool.removeFromParent(); pool.dispose(); pool.geometry.dispose(); }
      material.dispose();
    },
  };
}
export type BuildingLibrary = ReturnType<typeof createBuildingLibrary>;

/** Rotate only the few active windmills, with preallocated scratch matrices. */
export function animateWindmills(library: BuildingLibrary, delta: number, moving: boolean) {
  if (moving) library.time += Math.min(Math.max(delta, 0), 0.05);
  const sails = library.pools[BUILDING_VARIANTS.length];
  for (let i = 0; i < sails.count; i++) {
    library.rotorRotation.makeRotationZ(library.time * WINDMILL_SPEED + library.rotorPhases[i]);
    library.rotorMatrix.multiplyMatrices(library.rotorBases[i], library.rotorRotation);
    sails.setMatrixAt(i, library.rotorMatrix);
  }
  if (sails.count) sails.instanceMatrix.needsUpdate = true;
}

export function updateBuildingInstances(library: BuildingLibrary, buildings: BuildingPlacement[], low: boolean) {
  const counts = BUILDING_VARIANTS.map(() => 0);
  const transform = new THREE.Object3D(), color = new THREE.Color();
  const hub = new THREE.Matrix4().makeTranslation(...WINDMILL_HUB);
  const sails = library.pools[BUILDING_VARIANTS.length];
  let rotorCount = 0;
  for (const building of buildings) {
    if (low && !building.low) continue;
    const index = counts[building.variant];
    if (index >= BUILDING_POOL_CAPACITY) continue;
    const pool = library.pools[building.variant];
    transform.position.set(building.x, 0.01, building.z);
    transform.rotation.set(0, building.rotation, 0); transform.scale.setScalar(building.scale); transform.updateMatrix();
    pool.setMatrixAt(index, transform.matrix);
    color.setRGB(building.tint, building.tint, building.tint); pool.setColorAt(index, color);
    counts[building.variant]++;
    if (building.variant === WINDMILL_VARIANT) {
      library.rotorBases[rotorCount].multiplyMatrices(transform.matrix, hub);
      library.rotorPhases[rotorCount] = building.phase;
      sails.setColorAt(rotorCount, color); rotorCount++;
    }
  }
  sails.count = rotorCount;
  animateWindmills(library, 0, false);
  library.pools.forEach((pool, index) => {
    pool.count = index < BUILDING_VARIANTS.length ? counts[index] : rotorCount;
    pool.visible = pool.count > 0; pool.castShadow = !low;
    pool.instanceMatrix.needsUpdate = true; pool.instanceColor!.needsUpdate = true;
    // The sails' centered bounding sphere is unchanged by rotation about their hub.
    pool.computeBoundingSphere();
  });
}
