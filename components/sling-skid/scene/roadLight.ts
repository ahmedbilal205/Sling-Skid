import { PALETTE } from '../store/constants';
import { segmentRandom } from '../store/random';
import type { GameRuntimeState } from '../store/types';

type RoadLight = {
  haze: string;
  canopy: string;
  ground: string;
  field: readonly [string, string];
  sun: string;
  sunPosition: readonly [number, number, number];
  direct: number;
  ambient: number;
};

export const DAYLIGHT: RoadLight = {
  haze: PALETTE.sky, canopy: '#f5f0d1', ground: '#738b59', field: ['#809951', '#99a960'],
  sun: '#fff0cb', sunPosition: [-18, 45, 24], direct: 2.2, ambient: .3,
};

const ROAD_LIGHTS: readonly RoadLight[] = [
  {
    haze: '#c5ddd9', canopy: '#d5f0f5', ground: '#627c71', field: ['#5e8b67', '#7ba481'],
    sun: '#f4fff7', sunPosition: [-22, 39, -28], direct: 2.02, ambient: .34,
  },
  DAYLIGHT,
  {
    haze: '#e5c9a2', canopy: '#fff0d7', ground: '#8c7557', field: ['#a39559', '#c4ae71'],
    sun: '#ffd09c', sunPosition: [-34, 30, 35], direct: 2.25, ambient: .35,
  },
];

export function roadLight(state: Pick<GameRuntimeState, 'mode' | 'runId' | 'seed'>): RoadLight {
  if (state.mode === 'practice' || state.runId === 0) return DAYLIGHT;
  const pick = segmentRandom(state.seed ^ 0xfaa712, 0)();
  return ROAD_LIGHTS[Math.floor(pick * ROAD_LIGHTS.length)];
}
