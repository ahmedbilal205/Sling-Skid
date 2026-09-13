/** Independent streams: track generation never consumes scenery/effect randomness. */
export function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    let t = value += 0x6d2b79f5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function segmentRandom(seed: number, id: number) {
  return seededRandom((seed ^ Math.imul(id + 1, 0x9e3779b1)) >>> 0);
}
