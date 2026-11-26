import { ARC_CONTROL_LEAD, BURST_EXIT_ANGLE, CENTERED_CARRY_PRECISION, CHARGE_SECONDS, GOOD_CENTRAL_RATIO, OVERDRIVE_EXTENSION_PRECISION, ROAD_HALF_WIDTH, SLING_REFERENCE_SPEED, WHEEL_HALF_BASE, WHEEL_HALF_TRACK } from '../store/constants';
import type { ArcSegment, ExitAim, GameRuntimeState, StraightSegment } from '../store/types';
import { clamp, normalizeAngle } from './roadMath';
import { wheelClearances } from './wheelContacts';

const wheelBuffer = .12;
const arrivalMargin = 1.05;
const openingLinkReserve = .6;
const openingLinkReserveFullPace = 20;
const quickLinkReserveStart = 27;
const quickLinkOutsideReserve = .8;
const tripleCatchOutsideReserve = .5;
const tripleCarryOutsideReserve = .22;
const maxExitSlope = Math.tan(BURST_EXIT_ANGLE);
const secondCarryTurnRateLimit = 1 / 1.52;

/** Project the actual coast. A straight's furthest lateral offsets are at its two ends. */
export function exitAim(state: GameRuntimeState, arc: ArcSegment, index: number, clearances: number[]): ExitAim {
  const straight = state.segments[index + 1];
  if (straight?.type !== 'straight') return 'none';

  const forwardX = Math.cos(straight.startHeading), forwardZ = Math.sin(straight.startHeading);
  const velocityX = Math.cos(state.heading), velocityZ = Math.sin(state.heading);
  const alignment = forwardX * velocityX + forwardZ * velocityZ;
  if (alignment < .5) return 'none';

  const dx = state.carX - straight.start.x, dz = state.carZ - straight.start.z;
  const along = dx * forwardX + dz * forwardZ;
  const lateral = dz * forwardX - dx * forwardZ;
  const slope = (velocityZ * forwardX - velocityX * forwardZ) / alignment;
  if (Math.abs(slope) > maxExitSlope) return slope * arc.direction > 0 ? 'inside' : 'outside';
  const arrival = state.mode === 'practice' && index + 2 >= state.segments.length ? 14 : straight.length;
  const atExit = lateral + slope * Math.max(-along, 0);
  const atArrival = lateral + slope * Math.max(arrival - along, 0);
  // Wheel offset measured at a fixed road station. The front and rear wheels follow the same ray.
  const lane = ROAD_HALF_WIDTH - WHEEL_HALF_TRACK / alignment - wheelBuffer;
  // Leave room to grip the following corner. The most extreme passable line is
  // still a valid drive and can earn a turn grade.
  // Early links favour a more central entry into the second pull. At high pace,
  // reserve room for a wide departure using the separate fast-link allowance.
  const opensWide = atArrival * arc.direction < 0;
  // Practice rehearses the same arrival reserve as the first endless Triple Link.
  const setsUpTripleCatch = straight.quickSwitch === 2 && (straight.bendCount === 8 || straight.bendCount === 11 ||
    (state.mode === 'practice' && state.practice.lessonId === 2));
  const linkReserve = straight.quickSwitch && opensWide
    ? openingLinkReserve * clamp((quickLinkReserveStart - state.paceSpeed) / (quickLinkReserveStart - openingLinkReserveFullPace), 0, 1)
      + quickLinkOutsideReserve * clamp((state.paceSpeed - quickLinkReserveStart) / (SLING_REFERENCE_SPEED - quickLinkReserveStart), 0, 1)
      + (setsUpTripleCatch ? tripleCatchOutsideReserve : 0)
    : 0;
  const entry = state.segments[index - 1], nextBend = state.segments[index + 2];
  // A wide landing after the long Triple Link recovery can still overload the
  // next catch. Keep room on that bend's outside, where a late grip needs it.
  const finishReserve = entry?.type === 'straight' && entry.quickSwitch === 2 && nextBend?.type === 'arc' && atArrival * nextBend.direction < 0
    ? tripleCarryOutsideReserve * clamp((state.paceSpeed - SLING_REFERENCE_SPEED) / 4, 0, 1) : 0;
  const miss = Math.abs(atExit) > lane ? atExit : Math.abs(atArrival) > lane - arrivalMargin - linkReserve - finishReserve ? atArrival : 0;
  if (miss) return miss * arc.direction > 0 ? 'inside' : 'outside';

  // Check the remainder of the curved asphalt with the same wheel geometry used on impact.
  const checkDistance = Math.max(0, -along / alignment) + WHEEL_HALF_BASE;
  const samples = Math.ceil(checkDistance / .85);
  for (let i = 0; i <= samples; i++) {
    const distance = checkDistance * i / Math.max(1, samples);
    if (wheelClearances(state.carX + distance * velocityX, state.carZ + distance * velocityZ,
      state.heading, state.segments, index, clearances) >= wheelBuffer) continue;
    const point = { x: state.carX + distance * velocityX, z: state.carZ + distance * velocityZ };
    const radius = Math.hypot(point.x - arc.center.x, point.z - arc.center.z);
    return radius < arc.radius ? 'inside' : 'outside';
  }
  return 'clear';
}

/** A steep early lift can miss the outside edge before it even points at the exit. */
export function releasedExitAim(state: GameRuntimeState, arc: ArcSegment, index: number, clearances: number[]): ExitAim {
  const aim = exitAim(state, arc, index, clearances);
  if (aim !== 'none' || state.currentSegmentIndex !== index || state.segments[index + 1]?.type !== 'straight') return aim;
  const dx = Math.cos(state.heading), dz = Math.sin(state.heading);
  // Check a bounded forward coast with the real wheel footprint.
  const limit = Math.min(state.speed, 28);
  for (let distance = .8; distance <= limit; distance += .8) {
    const x = state.carX + distance * dx, z = state.carZ + distance * dz;
    if (Math.hypot(x - arc.center.x, z - arc.center.z) > arc.radius &&
      wheelClearances(x, z, state.heading, state.segments, index, clearances) < -1e-6) return 'outside';
  }
  return aim;
}

/** Keep the short preview off the grass. The far arrow represents the next bend's entry. */
export function exitPreviewLength(state: GameRuntimeState, clearances: number[]) {
  const limit = clamp(state.speed * .6, 8, 15);
  const dx = Math.cos(state.heading), dz = Math.sin(state.heading);
  for (let d = 2.4; d <= limit; d += .8) {
    if (wheelClearances(state.carX + dx * d, state.carZ + dz * d, state.heading,
      state.segments, state.currentSegmentIndex, clearances) < 0)
      return Math.max(0, d - .8);
  }
  return limit;
}

/** Centre of the next entry is the strongest line, within the safe release window. */
export function exitPrecision(state: GameRuntimeState, straight: StraightSegment) {
  const forwardX = Math.cos(straight.startHeading), forwardZ = Math.sin(straight.startHeading);
  const dx = state.carX - straight.start.x, dz = state.carZ - straight.start.z;
  const remaining = Math.max(0, straight.length - (dx * forwardX + dz * forwardZ));
  const offset = dz * forwardX - dx * forwardZ
    + Math.tan(state.heading - straight.startHeading) * remaining;
  return clamp(1 - Math.abs(offset) / 2, 0, 1);
}

export function canExtendOverdrive(state: GameRuntimeState) {
  return state.mode === 'endless' && state.lastTurn?.overdrive === true && !state.lastTurn.overdriveExtended;
}

export function isOrdinaryConnector(straight: StraightSegment) {
  return !straight.quickSwitch && !straight.goldLine && straight.bendCount !== undefined && straight.bendCount % 6 !== 0;
}

export function canCarryCentredLaunch(state: GameRuntimeState, straight: StraightSegment, precision: number) {
  if (state.mode !== 'endless' || state.swing.recoveryCatch || !isOrdinaryConnector(straight) || precision < CENTERED_CARRY_PRECISION) return false;
  if (state.launchChain === 0) return true;
  if (state.launchChain !== 1 || !(state.lastTurn?.centredCarry || state.lastTurn?.overdriveExtended)) return false;
  const arc = state.segments[state.swing.anchorIndex];
  // A sharp second pull earns the opening carry on one continuous catch.
  if (state.overdrives === 0 && (state.turnsCompleted !== 1 || arc?.type !== 'arc' || arc.profile !== 'sharp' ||
      state.swing.attachmentCount !== 1)) return false;
  const next = state.segments[state.swing.anchorIndex + 2];
  const exit = state.segments[state.swing.anchorIndex + 3];
  // The next pull needs room to settle at the higher arrival speed. Keep
  // the Gold catch at its usual pace so the marked alternate line still works.
  return next?.type === 'arc' && state.paceSpeed / next.radius <= secondCarryTurnRateLimit
    && exit?.type === 'straight' && !exit.goldLine;
}

export function canEarnComeback(state: GameRuntimeState) {
  const { swing, lastTurn } = state;
  return state.mode === 'endless' && lastTurn?.missedOverdrive === true && lastTurn.turnId < swing.turnId &&
    swing.centralTime < swing.turnTime * GOOD_CENTRAL_RATIO;
}

/** Bring the next catch forward when a missed launch leaves an outward coast. */
export function recoveryCatchLead(state: GameRuntimeState, arc: ArcSegment): number {
  const entry = state.segments[state.currentSegmentIndex];
  const previous = state.lastTurn;
  if (state.mode !== 'endless' || !previous || (!previous.missedOverdrive && !previous.missedSecondLaunch) ||
      previous.turnId + 2 !== arc.id ||
      entry?.type !== 'straight' || entry.id + 1 !== arc.id) return 0;
  const remaining = arc.startS - state.pathS;
  const heading = normalizeAngle(state.heading - arc.startHeading) * arc.direction;
  if (remaining <= 0 || heading >= -.04 || heading <= -Math.PI / 2) return 0;
  const offsetAtEntry = state.lateralOffset * arc.direction + Math.tan(heading) * remaining;
  const leadSeconds = previous.missedOverdrive ? (state.overdrives > 0 ? .13 : .15) : .12;
  return offsetAtEntry < -2.45 ? Math.min(ARC_CONTROL_LEAD, state.paceSpeed * leadSeconds) : 0;
}

export function overdriveReleaseReady(state: GameRuntimeState): boolean {
  const { swing } = state;
  if (!canExtendOverdrive(state) || !swing.engaged || !swing.releaseReady || swing.chargedTime < CHARGE_SECONDS) return false;
  const exit = state.segments[swing.anchorIndex + 1];
  return exit?.type === 'straight' && exitPrecision(state, exit) >= OVERDRIVE_EXTENSION_PRECISION;
}

/** Use the car's coast line to suggest a catch that can reach the fixed Gold stripe. */
export function goldCatchDistance(state: Pick<GameRuntimeState, 'carX' | 'carZ' | 'heading' | 'inputHeld' | 'swing'>,
  arc: ArcSegment, exit: StraightSegment) {
  if (state.inputHeld || (state.swing.turnId === arc.id && state.swing.releasedAt !== null)) return undefined;
  return goldCatchPosition(state, arc, exit);
}

function goldCatchPosition(state: Pick<GameRuntimeState, 'carX' | 'carZ' | 'heading'>, arc: ArcSegment, exit: StraightSegment) {
  const line = exit.goldLine;
  if (!line) return undefined;
  const headingDiff = state.heading - arc.startHeading;
  if (Math.cos(headingDiff) < .98) return undefined;
  const dx = state.carX - arc.start.x, dz = state.carZ - arc.start.z;
  const forwardX = Math.cos(arc.startHeading), forwardZ = Math.sin(arc.startHeading);
  const across = dz * forwardX - dx * forwardZ;
  const along = dx * forwardX + dz * forwardZ;
  const inside = (across - Math.tan(headingDiff) * along) * arc.direction;
  if (Math.abs(inside) > 2.35) return undefined;
  // An inside approach can coast farther before the catch. The longitudinal
  // distance needed for the same lateral change grows with the square root of the radius.
  const atMillFarm = arc.bendCount === 6;
  const insideGain = atMillFarm ? 6.05 : 4.7 * Math.sqrt(arc.radius / 50);
  const outsideGain = atMillFarm ? 9 : 7;
  const coast = Math.max(0, inside - .13) * insideGain + Math.min(0, inside + .13) * outsideGain;
  return clamp(line.catchDistance + coast, 0, atMillFarm ? 16 : 22);
}

export function caughtAtGoldMark(state: GameRuntimeState, arc: ArcSegment, exit: StraightSegment) {
  const marked = goldCatchPosition(state, arc, exit);
  // There is a distinct choice when the catch mark sits beyond ordinary entry.
  return marked !== undefined && marked >= 1.5 && Math.abs(state.pathS - arc.startS - marked) <= 1;
}

export function goldCatchReady(state: GameRuntimeState) {
  if (state.phase !== 'playing' || state.mode !== 'endless') return false;
  const arc = state.segments[state.nextArcIndex], exit = state.segments[state.nextArcIndex + 1];
  if (arc?.type !== 'arc' || exit?.type !== 'straight' || !exit.goldLine) return false;
  const lead = state.speed * .14;
  if (state.pathS + lead < arc.startS) return false;
  const mark = goldCatchDistance(state, arc, exit);
  if (mark === undefined) return false;
  const remaining = arc.startS + mark - state.pathS;
  return remaining >= -.65 && remaining <= lead;
}

/** Project the current heading onto the fixed scoring plane. */
function projectGoldLine(state: GameRuntimeState, road: StraightSegment) {
  const line = road.goldLine;
  if (!line) return null;
  const dx = Math.cos(road.startHeading), dz = Math.sin(road.startHeading);
  const x = state.carX - road.start.x, z = state.carZ - road.start.z;
  const remaining = line.distance - (x * dx + z * dz);
  const angle = state.heading - road.startHeading;
  const alignment = Math.cos(angle);
  if (remaining <= 0 || alignment <= .5) return null;
  const crossing = z * dx - x * dz + Math.tan(angle) * remaining;
  return { offset: crossing - line.lateral, halfWidth: line.halfWidth, headingSensitivity: remaining / (alignment * alignment) };
}

export function aimsAtGoldLine(state: GameRuntimeState, road: StraightSegment): boolean {
  const aim = projectGoldLine(state, road);
  return !!aim && Math.abs(aim.offset) <= aim.halfWidth;
}

/** Visual anticipation only. The actual release still checks the current heading. */
export function goldLineApproach(state: GameRuntimeState, road: StraightSegment) {
  const { swing, turnRate } = state;
  if (!swing.engaged || swing.chargedTime < CHARGE_SECONDS || swing.cornerProgress < .65 || turnRate === 0) return 0;
  const aim = projectGoldLine(state, road);
  if (!aim) return 0;
  if (Math.abs(aim.offset) <= aim.halfWidth) return 1;
  const toward = -aim.offset * Math.sign(turnRate) - aim.halfWidth;
  const reach = aim.headingSensitivity * Math.abs(turnRate) * .22;
  return toward > 0 ? clamp(1 - toward / reach, 0, 1) : 0;
}

export function goldReleaseReady(state: GameRuntimeState): boolean {
  const { swing } = state;
  if (!swing.engaged || !swing.releaseReady || swing.chargedTime < CHARGE_SECONDS) return false;
  const exit = state.segments[swing.anchorIndex + 1];
  return exit?.type === 'straight' && aimsAtGoldLine(state, exit);
}
