import type { EdgeRecovery } from './types';

const SKIM_CLEARANCE = .25;
export const emptyEdgeRecovery = (turnId = -1): EdgeRecovery => ({
  turnId, skimTime: 0, recoveryTime: 0, armed: false, awarded: false,
  closestClearance: SKIM_CLEARANCE, closestWheel: -1,
});

/** Only called after all wheel collision checks pass. Timers use simulation seconds. */
export function advanceEdgeRecovery(edge: EdgeRecovery, bendId: number | null, clearance: number, wheels: readonly number[], dt: number): number | null {
  if (bendId !== null && bendId !== edge.turnId) Object.assign(edge, emptyEdgeRecovery(bendId));
  if (edge.turnId < 0 || edge.awarded) return null;
  const skimming = bendId === edge.turnId && clearance > 0 && clearance < SKIM_CLEARANCE;
  if (skimming && clearance < edge.closestClearance) {
    edge.closestClearance = clearance;
    edge.closestWheel = wheels.indexOf(clearance);
  }
  if (!edge.armed) {
    if (skimming) edge.skimTime += dt;
    else if (edge.skimTime > 0) cancelEdgeRecovery(edge);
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
  edge.closestClearance = SKIM_CLEARANCE; edge.closestWheel = -1;
}
