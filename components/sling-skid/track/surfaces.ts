import * as THREE from 'three/webgpu';
import { mix, positionWorld, uniform } from 'three/tsl';
import { DAYLIGHT } from '../scene/roadLight';
import { seededRandom } from '../store/random';

/** World-space field rows stay planted as the ground plane follows the car. */
export function pastureMaterial() {
  const field = positionWorld.x.mul(.021).add(positionWorld.z.mul(.014)).floor();
  const across = positionWorld.x.mul(.73).add(positionWorld.z.mul(.39));
  const rows = across.add(field.mul(2.1)).sin().smoothstep(-.4,.4);
  const first = uniform(new THREE.Color(DAYLIGHT.field[0]));
  const second = uniform(new THREE.Color(DAYLIGHT.field[1]));
  const palette = mix(first, second, field.mul(3.71).sin().mul(.5).add(.5));
  const material = new THREE.MeshLambertNodeMaterial();
  material.colorNode = palette.mul(rows.mul(.045).add(.955));
  return {
    material,
    setPalette([dark, light]: readonly [string, string]) { first.value.set(dark); second.value.set(light); },
  };
}

/** A tile spanning four metres. Mipmaps average the fine aggregate at distance. */
export function roadGrain(gravel: boolean) {
  const size = 64, data = new Uint8Array(size*size*4), rand = seededRandom(gravel ? 83 : 32);
  for (let i = 0; i < data.length; i+=4) {
    const grit = gravel ? 198 + rand()*55 - (rand()<.065 ? 42 : 0) : 234+rand()*21;
    data[i]=data[i+1]=data[i+2]=grit; data[i+3]=255;
  }
  const tex = new THREE.DataTexture(data,size,size);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter; tex.generateMipmaps=true; tex.needsUpdate=true;
  return tex;
}
