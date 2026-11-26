import * as THREE from 'three/webgpu';
import type { CarPose } from '../store/types';

// Keeps headroom for the wide high-speed links in the 12-segment visible horizon.
// Keep the geometry AND its attributes alive as the horizon moves. In Three r183,
// disposing replaced geometry can consult the render object's *new* attributes.
export const ROAD_POINT_CAPACITY = 1024;

export function createRoadBand(capacity = ROAD_POINT_CAPACITY) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(capacity * 6), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(capacity * 4), 2).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(capacity * 6), 3).setUsage(THREE.DynamicDrawUsage));
  const normals = new Float32Array(capacity * 6);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  const indices = new Uint32Array((capacity - 1) * 6);
  for (let i = 0; i < capacity - 1; i++) {
    const a = i * 2;
    indices.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i * 6);
  }
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setDrawRange(0, 0);
  geometry.boundingBox = new THREE.Box3();
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0);
  return geometry;
}

export function updateRoadBand(geometry: THREE.BufferGeometry, points: CarPose[], offset: number,
  width: number, y: number, textured = false) {
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  const uvs = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const colors = geometry.getAttribute('color') as THREE.BufferAttribute;
  if (points.length * 2 > positions.count) throw new RangeError('Visible road exceeds its geometry capacity');
  const box = geometry.boundingBox!;
  const sphere = geometry.boundingSphere!;
  box.makeEmpty();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    for (let side = 0; side < 2; side++) {
      const d = offset + (side === 0 ? 1 : -1) * width / 2;
      const x = p.x - Math.sin(p.heading) * d, z = p.z + Math.cos(p.heading) * d;
      uvs.setXY(i*2+side,x*.25,z*.25);
      positions.setXYZ(i * 2 + side, x, y, z);
      const value = textured ? 0.94 + Math.sin(p.x * 1.9 + p.z * 2.3 + side * 4) * 0.045 : 1;
      colors.setXYZ(i * 2 + side, value, value, value);
      box.min.x = Math.min(box.min.x, x); box.min.z = Math.min(box.min.z, z);
      box.max.x = Math.max(box.max.x, x); box.max.z = Math.max(box.max.z, z);
    }
  }
  uvs.needsUpdate = true;
  // Bounds must exclude unused capacity and samples from the previous horizon.
  if (points.length) {
    box.min.y = y; box.max.y = y;
    box.getBoundingSphere(sphere);
  } else { sphere.center.set(0, 0, 0); sphere.radius = 0; }
  geometry.setDrawRange(0, Math.max(0, points.length - 1) * 6);
  for (const attribute of [positions, colors]) {
    attribute.clearUpdateRanges();
    if (points.length) { attribute.addUpdateRange(0, points.length * 6); attribute.needsUpdate = true; }
  }
}
