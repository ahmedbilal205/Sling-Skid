import type { EdgeRecovery } from './types';

export const emptyEdgeRecovery = (turnId = -1): EdgeRecovery => ({ turnId, skimTime: 0, recoveryTime: 0, armed: false, awarded: false });

/** Only called after all wheel collision checks pass. Timers use simulation seconds. */
export function advanceEdgeRecovery(edge: EdgeRecovery, bendId: number | null, clearance: number, dt: number): number | null {
  if (bendId !== null && bendId !== edge.turnId) Object.assign(edge, emptyEdgeRecovery(bendId));
  if (edge.turnId < 0 || edge.awarded) return null;
  if (!edge.armed) {
    edge.skimTime = bendId === edge.turnId && clearance > 0 && clearance < .25 ? edge.skimTime + dt : 0;
    if (edge.skimTime + 1e-9 >= .1) edge.armed = true;
  }
  if (edge.armed) {
    edge.recoveryTime = clearance >= .75 ? edge.recoveryTime + dt : 0;
    if (edge.recoveryTime + 1e-9 >= .2) { edge.awarded = true; edge.armed = false; return edge.turnId; }
  }
  return null;
}

export function cancelEdgeRecovery(edge: EdgeRecovery) {
  edge.skimTime = 0; edge.recoveryTime = 0; edge.armed = false;
}
