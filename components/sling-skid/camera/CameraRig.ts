import * as THREE from 'three/webgpu';
import {
  CAMERA_BASE_FOV_LANDSCAPE,
  CAMERA_BASE_FOV_PORTRAIT,
  CAMERA_CAR_SAFE_NDC_BOTTOM_LANDSCAPE,
  CAMERA_CAR_SAFE_NDC_BOTTOM_PORTRAIT,
  CAMERA_CAR_SAFE_NDC_TOP_LANDSCAPE,
  CAMERA_CAR_SAFE_NDC_TOP_PORTRAIT,
  CAMERA_CAR_SAFE_NDC_X_LANDSCAPE,
  CAMERA_CAR_SAFE_NDC_X_PORTRAIT,
  OVERDRIVE_SPEED_RATIO,
} from '../store/constants';
import type { CarPose, GameRuntimeState } from '../store/types';
import type { ParkingLandmark } from '../scene/recordParking';
import { currentAnchor, segmentLength, segmentPose } from '../track/roadMath';
import { isVillageArrival } from '../track/roadsidePlacement';
import { ANCHOR_SOCKET } from '../track/anchorRig';
import { stationPosition } from '../track/stationPlacement';

const _baseDesired = new THREE.Vector3();
const _baseLook = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _car = new THREE.Vector3();
const _carTop = new THREE.Vector3();
const _landmarkBase = new THREE.Vector3();
const _landmarkTop = new THREE.Vector3();
const _pair = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _carForward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _viewPoint = new THREE.Vector3();
const _aimReference = new THREE.Vector3();
const _anchorView = new THREE.Vector3();
const _noseView = new THREE.Vector3();
const _tailView = new THREE.Vector3();
const _incoming = new THREE.Vector3();
const _nextView = new THREE.Vector3();
const _back = new THREE.Vector3();
const _carTravel = new THREE.Vector3();
const _springChange = new THREE.Vector3();
const _springStep = new THREE.Vector3();
const _carPoints = [_car, _carTop];
const _parkingPoints = [_car, _carTop, _landmarkBase, _landmarkTop];

const ANCHOR_FRAME_X = 0.65;
const CAR_LENS_MARGIN = .9;
const ANCHOR_FRAME_TOP = 0.61;
const ANCHOR_FRAME_BOTTOM = 0.55;
const LANDSCAPE_ANCHOR_TOP_MARGIN_PX = 90;
const MIN_FRAME_ZOOM = 0.47;
const MIN_CAR_LENGTH_PX = 29.5;
const WIDE_WINCH_RADIUS = 55;
const REVERSAL_PREVIEW_SECONDS = 1.38;
const REVERSAL_CATCH_HOLD_SECONDS = .12;
const REVERSAL_ZOOM_RETURN_SECONDS = .65;

function dampingAlpha(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function moveTowards(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

/** Critically damped spring: changing a framing target cannot instantly reverse camera velocity. */
function springVector(current: THREE.Vector3, target: THREE.Vector3, velocity: THREE.Vector3, rate: number, dt: number) {
  const decay = Math.exp(-rate * dt);
  _springChange.subVectors(current, target);
  _springStep.copy(velocity).addScaledVector(_springChange, rate).multiplyScalar(dt);
  velocity.addScaledVector(_springStep, -rate).multiplyScalar(decay);
  current.copy(target).addScaledVector(_springChange.add(_springStep), decay);
}

/** Exact perspective fit along the viewing axis; no quantized push-back steps. */
function fitView(
  camera: THREE.PerspectiveCamera, position: THREE.Vector3, look: THREE.Vector3,
  points: THREE.Vector3[], safeX: number, safeTop: number, safeBottom: number,
) {
  camera.position.copy(position);
  camera.up.set(0, 1, 0);
  camera.lookAt(look);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const tanHalfFov = Math.tan(camera.fov * Math.PI / 360);
  let retreat = 0;
  for (const point of points) {
    _viewPoint.copy(point).applyMatrix4(camera.matrixWorldInverse);
    const requiredDepth = Math.max(
      Math.abs(_viewPoint.x) / (tanHalfFov * camera.aspect * safeX),
      Math.abs(_viewPoint.y) / (tanHalfFov * (_viewPoint.y > 0 ? safeTop : safeBottom)),
      camera.near * 2,
    );
    retreat = Math.max(retreat, requiredDepth + _viewPoint.z);
  }
  position.addScaledVector(_back.subVectors(position, look).normalize(), retreat);
}

/** Stateful render-only framing, independent of React and the simulation clock. */
export class CameraRig {
  private lastRun = -1;
  private menuTime = 0;
  private scratchCameraRef: THREE.PerspectiveCamera | null = null;
  private smoothPos = new THREE.Vector3(0, 38, -10);
  private smoothLook = new THREE.Vector3(0, 0, 8);
  private positionVelocity = new THREE.Vector3();
  private lookVelocity = new THREE.Vector3();
  private smoothAim = new THREE.Quaternion();
  private hasSmoothAim = false;
  private smoothTilt = 0;
  private smoothFov = CAMERA_BASE_FOV_LANDSCAPE;
  private turnFrameWeight = 0;
  private resultsOffset = 0;
  private framedAnchor = new THREE.Vector3(0, 0, 0);
  private previousCar = new THREE.Vector3();
  private lensOffset = new THREE.Vector2();
  private carScreen = new THREE.Vector2();
  private lensZoom = 1;
  private reversalLens: { turnId: number; scale: number; returnAt: number; returnScale?: number } | null = null;

  update(camera: THREE.PerspectiveCamera, size: { width: number; height: number }, runtime: GameRuntimeState, renderPose: CarPose, delta: number,
    garage = false, landmark?: ParkingLandmark | null) {
    const dt = Math.min(delta, 0.05);
    const state = runtime;
    const { x: carX, z: carZ, heading } = renderPose;
    const {
      speed,
      phase,
      swing,
      segments,
      nextArcIndex,
      activeArcIndex,
    } = state;

    const aspect = Math.max(size.width, 1) / Math.max(size.height, 1);
    const portrait = size.height > size.width;
    // Near-square landscape views have less spare width during a handoff.
    const squareLandscape = portrait ? 0 : 1 - THREE.MathUtils.smoothstep(aspect, 1.3, 1.56);
    const anchorFrameBottom = portrait ? .41 : ANCHOR_FRAME_BOTTOM;
    const anchorFrameTop = portrait ? ANCHOR_FRAME_TOP
      : clamp(1 - 2 * LANDSCAPE_ANCHOR_TOP_MARGIN_PX / Math.max(size.height, 1), .12, ANCHOR_FRAME_TOP);
    const landscapeFov = (size.height < 540 ? 48 : CAMERA_BASE_FOV_LANDSCAPE + 2) + squareLandscape * 5;
    const resultsView = state.mode === 'endless' && state.crashContact && (phase === 'crashing' || phase === 'gameOver');

    if (!this.scratchCameraRef) {
      this.scratchCameraRef = new THREE.PerspectiveCamera(
        camera.fov,
        aspect,
        camera.near,
        camera.far,
      );
    }

    const cam = camera;
    const scratch = this.scratchCameraRef;
    scratch.coordinateSystem = cam.coordinateSystem;
    scratch.aspect = aspect;
    scratch.near = cam.near;
    scratch.far = cam.far;

    const newRun = this.lastRun !== state.runId;
    if (newRun) {
      this.lastRun = state.runId;
      this.smoothPos.set(carX - 12, portrait ? 27 : 23, carZ + 8);
      this.smoothLook.set(carX + 8, 0.4, carZ);
      this.positionVelocity.set(0, 0, 0);
      this.lookVelocity.set(0, 0, 0);
      this.hasSmoothAim = false;
      this.smoothTilt = 0;
      this.turnFrameWeight = 0;
      this.resultsOffset = 0;
      this.lensOffset.set(0, 0);
      this.lensZoom = 1;
      this.reversalLens = null;
      this.previousCar.set(carX, 0, carZ);
      this.smoothFov = portrait ? CAMERA_BASE_FOV_PORTRAIT : landscapeFov;
      cam.up.set(0, 1, 0);
    }
    if (phase === 'paused') return;
    if (phase !== 'menu' && !resultsView && cam.view?.enabled) cam.clearViewOffset();
    if ((cam.aspect < 1) !== portrait && this.reversalLens) {
      this.reversalLens.scale = Infinity;
      this.reversalLens.returnScale = undefined;
    }
    cam.aspect = aspect;
    if (phase === 'menu') {
      this.menuTime += dt;
      const movement = state.settings.reducedMotion ? 0 : Math.sin(this.menuTime * 0.18) * 1.2;
      const dx = Math.cos(heading), dz = Math.sin(heading);
      _desired.set(carX - dx * 4 - dz * 10 + movement, 9.5, carZ - dz * 4 + dx * 10);
      _lookAt.set(carX + (portrait ? -1.3 : 5), 0, carZ);
      if (!garage && !landmark && portrait) {
        cam.setViewOffset(size.width,size.height,0,size.height*(size.height < 680 ? .22 : .12),size.width,size.height);
      } else if (!garage && !landmark && cam.view?.enabled) cam.clearViewOffset();
      if (garage) {
        _desired.set(carX - dx*4 - dz*7.2, 5.8, carZ - dz*4 + dx*7.2);
        _lookAt.set(carX-dx*.55,.6,carZ-dz*.55);
        cam.setViewOffset(size.width,size.height,portrait ? 0 : size.width*.23,portrait ? size.height*.27 : 0,size.width,size.height);
      } else if (landmark) {
        // Look across the road so the parked car is in the foreground and the
        // building or roadside landmark reads behind it, even in portrait.
        const distance = Math.max(1, Math.hypot(landmark.x - carX, landmark.z - carZ));
        const acrossX = (landmark.x - carX) / distance, acrossZ = (landmark.z - carZ) / distance;
        const elevation = 7 + Math.min(landmark.height * .12, 1.3);
        const back = portrait ? 3.2 : 4.6;
        const center = distance * .38;
        _desired.set(carX - acrossX * 10.5 - dx * (back + movement * .3), elevation,
          carZ - acrossZ * 10.5 - dz * (back + movement * .3));
        _lookAt.set(carX + acrossX * center, .65 + landmark.height * .36, carZ + acrossZ * center);
        _car.set(carX, .1, carZ);
        _carTop.set(carX, 1.6, carZ);
        _landmarkBase.set(landmark.x, 0, landmark.z);
        _landmarkTop.set(landmark.x, landmark.height, landmark.z);
        scratch.clearViewOffset();
        scratch.fov = portrait ? 58 : 48;
        const compact = size.height < 680;
        const halfHeight = portrait ? compact ? .235 : .35 : .60;
        fitView(scratch, _desired, _lookAt, _parkingPoints, .52, halfHeight, halfHeight);
        cam.setViewOffset(size.width, size.height, portrait ? 0 : size.width * .135,
          portrait ? size.height * (compact ? .205 : .10) : 0, size.width, size.height);
        if (newRun) { this.smoothPos.copy(_desired); this.smoothLook.copy(_lookAt); }
      }
      this.smoothPos.lerp(_desired, dampingAlpha(3, dt));
      this.smoothLook.lerp(_lookAt, dampingAlpha(3, dt));
      cam.position.copy(this.smoothPos); cam.up.set(0, 1, 0);
      cam.fov = portrait ? 58 : 48; cam.updateProjectionMatrix(); cam.lookAt(this.smoothLook);
      return;
    }
    if (phase === 'crashing' || phase === 'gameOver' || phase === 'practiceComplete') {
      // Keep the last valid composition at the crash location; never fly to the origin.
      _lookAt.set(carX + Math.cos(heading) * 2, 0.6, carZ + Math.sin(heading) * 2);
      this.smoothLook.lerp(_lookAt, dampingAlpha(1.8, dt));
      cam.position.copy(this.smoothPos);
      if (phase === 'crashing' && !state.settings.reducedMotion) {
        const t = state.crashElapsed;
        const amplitude = Math.min(.24, .08 + speed * .003) * Math.exp(-t * 13);
        cam.position.x += Math.sin(t * 83) * amplitude;
        cam.position.y += Math.sin(t * 61) * amplitude * .6;
      }
      cam.lookAt(this.smoothLook);
      if (resultsView) {
        // Reserve space for the result card while keeping the car and contact marker in view.
        const target = portrait ? clamp(.26 - (size.height - 568) * .00025, .18, .28)
          : clamp(.17 - (size.width - 568) * .00014, .075, .18);
        this.resultsOffset = state.settings.reducedMotion ? target
          : this.resultsOffset + (target - this.resultsOffset) * dampingAlpha(13, dt);
        cam.setViewOffset(size.width, size.height, portrait ? 0 : size.width * this.resultsOffset,
          portrait ? size.height * this.resultsOffset : 0, size.width, size.height);
      }
      return;
    }

    const baseFov = portrait ? CAMERA_BASE_FOV_PORTRAIT : landscapeFov;
    const carSafeX = portrait ? CAMERA_CAR_SAFE_NDC_X_PORTRAIT : CAMERA_CAR_SAFE_NDC_X_LANDSCAPE;
    const carSafeTop = portrait ? CAMERA_CAR_SAFE_NDC_TOP_PORTRAIT : CAMERA_CAR_SAFE_NDC_TOP_LANDSCAPE;
    const carSafeBottom = portrait
      ? CAMERA_CAR_SAFE_NDC_BOTTOM_PORTRAIT
      : CAMERA_CAR_SAFE_NDC_BOTTOM_LANDSCAPE;
    _carForward.set(Math.cos(heading), 0, Math.sin(heading));
    // Portrait keeps a steady overview of the forward course axis through the pull.
    const cameraHeading = portrait ? heading * .48 : heading;
    _forward.set(Math.cos(cameraHeading), 0, Math.sin(cameraHeading));
    _right.set(-_forward.z, 0, _forward.x);
    _car.set(carX, 0.55, carZ);
    _carTop.set(carX, 1.35, carZ);

    const road = segments[state.currentSegmentIndex];
    const bend = road.bendCount ?? 0;
    const onFarmExit = state.mode === 'endless' && bend > 0 && bend % 18 === 6 && portrait;
    const remaining = road.startS + segmentLength(road) - state.pathS;
    const recoveryView = !onFarmExit ? 0 : road.type === 'arc'
      ? clamp((swing.cornerProgress-.55)/.4,0,1) : clamp(remaining/14,0,1);
    const marketView = portrait && state.mode === 'endless' && !state.settings.reducedMotion &&
      isVillageArrival(road, state.seed)
      ? clamp((state.pathS - road.startS + 3) / 9, 0, 1) * clamp((remaining - 4) / 12, 0, 1) : 0;
    const scenicFrame = Math.max(recoveryView, .6 * marketView) * clamp((size.height-440)/310,.4,1);
    const surge = state.settings.reducedMotion ? 0 : state.mode === 'practice' ? Math.min(1, state.burstRemaining / .32) * .55
      : clamp((speed / state.paceSpeed - 1) / OVERDRIVE_SPEED_RATIO, 0, 1);
    const baseBehind = portrait ? 9 + speed * 0.06 : 12 + speed * 0.085;
    const baseSide = swing.tension * (portrait ? 0.8 : 1.8);
    const baseHeight = portrait ? 28 + 23 * scenicFrame + Math.min(speed, 40) * 0.04 : 21 + speed * 0.05;
    const lookAhead = portrait ? 8 + 8*scenicFrame + Math.min(speed, 40) * 0.10 : 17 + speed * 0.2;

    const nextSeg = segments[nextArcIndex];
    const hookSegment = currentAnchor(state, true);
    const hookTarget = hookSegment ? stationPosition(hookSegment) : null;
    const reveal = road.type === 'straight' ? Math.max(recoveryView, marketView) : 0;
    const secondsToHook = hookSegment?.type === 'arc' ? (hookSegment.startS - state.pathS) / speed : Infinity;
    // Leave room for the station's footing and for the lens to settle before the catch.
    const approachMargin = portrait ? 0 : THREE.MathUtils.smoothstep(secondsToHook, -.32, .32)
      * (1 - THREE.MathUtils.smoothstep(secondsToHook, .7, 1.5));
    const anchorFrameX = ANCHOR_FRAME_X - (portrait ? .12 : .03) - squareLandscape * .16 - approachMargin * .10;
    const previewTime = portrait ? 2.65 : 3.1;
    const anchorLead = THREE.MathUtils.smoothstep(previewTime - secondsToHook, 0, previewTime - 1.2) *
        (1 - reveal * .48 * THREE.MathUtils.smoothstep(secondsToHook, 1.25, 2.5));
    if (hookTarget && anchorLead > 0) this.framedAnchor.set(hookTarget.x, 0, hookTarget.z);
    if (newRun) this.turnFrameWeight = anchorLead;
    this.turnFrameWeight += (anchorLead - this.turnFrameWeight)
      * dampingAlpha(anchorLead > this.turnFrameWeight ? 7.5 : 5, dt);

    _desired.set(
      carX - _forward.x * baseBehind - _right.x * baseSide,
      baseHeight,
      carZ - _forward.z * baseBehind - _right.z * baseSide,
    );
    let lookIndex = state.currentSegmentIndex;
    const renderPathS = state.pathS - (runtime.carX - carX) * Math.cos(state.roadHeading) - (runtime.carZ - carZ) * Math.sin(state.roadHeading);
    const aheadS = renderPathS + lookAhead;
    while (lookIndex < segments.length - 1 && segments[lookIndex].startS + segmentLength(segments[lookIndex]) < aheadS) lookIndex++;
    const ahead = segmentPose(segments[lookIndex], aheadS - segments[lookIndex].startS);
    _lookAt.set(ahead.x, 0.45, ahead.z);
    const arrivalBend = segments[state.currentSegmentIndex - 1];
    if (marketView > 0 && arrivalBend?.type === 'arc') {
      const glance = 6 * marketView * arrivalBend.direction;
      _lookAt.x -= Math.sin(road.startHeading) * glance;
      _lookAt.z += Math.cos(road.startHeading) * glance;
    }

    if (nextSeg?.type === 'arc') {
      const nextStation = stationPosition(nextSeg);
      const nodeDx = nextStation.x - carX;
      const nodeDz = nextStation.z - carZ;
      const nodeDist = Math.sqrt(nodeDx * nodeDx + nodeDz * nodeDz);
      if (nodeDist < 120) {
        const anticipation = clamp(1 - (nextSeg.startS - renderPathS) / 65, 0, 1);
        const cameraNodeWeight = (portrait ? .015 : .09) * anticipation;
        _lookAt.x = THREE.MathUtils.lerp(_lookAt.x, nextStation.x, cameraNodeWeight);
        _lookAt.z = THREE.MathUtils.lerp(_lookAt.z, nextStation.z, cameraNodeWeight);

        const nodeSideBias = (portrait ? .02 : .045) * anticipation;
        _desired.x += nodeDx * nodeSideBias;
        _desired.z += nodeDz * nodeSideBias;
      }
    }

    _baseDesired.copy(_desired);
    _baseLook.copy(_lookAt);

    // A late hold can still use the outgoing winch after the car enters
    // the connector. Keep preparing the same handoff until the cable lifts.
    const handoffArcIndex = swing.engaged ? swing.anchorIndex : state.currentSegmentIndex;
    const outgoing = segments[handoffArcIndex];
    const link = segments[handoffArcIndex + 1];
    const incoming = segments[handoffArcIndex + 2];
    const incomingStation = incoming?.type === 'arc' ? stationPosition(incoming) : null;
    const receiving = road.type === 'straight' ? nextSeg : segments[state.currentSegmentIndex + 2];
    if (receiving?.type === 'arc' && receiving.reversalEntry &&
        receiving.startS - state.pathS <= speed * REVERSAL_PREVIEW_SECONDS && this.reversalLens?.turnId !== receiving.id) {
      // Consecutive reversals share the current lens width across the first catch.
      const scale = this.reversalLens?.scale ?? Infinity;
      this.reversalLens = { turnId: receiving.id, scale, returnAt: Infinity };
    }
    const reversalLens = this.reversalLens;
    if (reversalLens?.returnAt === Infinity) {
      if (swing.turnId === reversalLens.turnId && swing.attachmentCount > 0) {
        reversalLens.returnAt = state.elapsed + REVERSAL_CATCH_HOLD_SECONDS;
      } else if (road.id > reversalLens.turnId || (road.type === 'arc' && road.id === reversalLens.turnId &&
          state.pathS - road.startS > segmentLength(road) * .4)) {
        // A missed catch still leaves the wide view up through the approach.
        reversalLens.returnAt = state.elapsed;
      }
    }
    const wideRecoverySwing = portrait && swing.engaged && swing.earlyRecoveryCatch && (hookSegment?.radius ?? 0) > 58;
    const recoveryArrival = portrait && state.lastTurn?.earlyRecoveryCatch === true && hookSegment?.id === state.lastTurn.turnId + 2;
    let incomingFrame = 0;
    // Give opposite-side catches room in the lens while the car is still on the outgoing cable.
    const reversalPreview = portrait && hookSegment === outgoing && incoming?.type === 'arc' && incoming.reversalEntry
      ? 1 - THREE.MathUtils.smoothstep((incoming.startS - state.pathS) / speed, .52, REVERSAL_PREVIEW_SECONDS) : 0;
    const quickArrival = road.type === 'straight' ? road.quickSwitch
      : hookSegment === incoming && link?.type === 'straight' && link.quickSwitch;
    // Widen before the catch, while there is time to do it gradually, and
    // keep the extra room through the start of the new pull.
    const approachFrame = hookSegment && (recoveryArrival || quickArrival || hookSegment.radius > WIDE_WINCH_RADIUS)
      ? THREE.MathUtils.smoothstep(secondsToHook, -.7, .18) * (1 - THREE.MathUtils.smoothstep(secondsToHook, .7, 2.9))
      : 0;
    const approachWidening = portrait && hookSegment?.reversalEntry ? .38 : .30 + squareLandscape * .12;
    let handoffZoom = 1 - approachFrame * approachWidening;
    if (this.turnFrameWeight > .001) {
      _pair.subVectors(this.framedAnchor, _car);
      _pair.y = 0;
      _pair.normalize();
      let handoff = 0;
      let incomingLook = 0;
      if (hookSegment === outgoing && outgoing?.type === 'arc' && link?.type === 'straight' && incoming?.type === 'arc' && incomingStation) {
        const handoffStart = link.quickSwitch === 2 ? .34 : link.quickSwitch ? .42 : .53;
        handoff = THREE.MathUtils.smoothstep(1.65 - (incoming.startS - state.pathS) / speed, 0, 1.3) *
          THREE.MathUtils.smoothstep(swing.cornerProgress, handoffStart, 1);
        if (link.quickSwitch) handoffZoom = Math.min(handoffZoom, 1 - handoff * .38);
        _incoming.set(incomingStation.x - carX, 0, incomingStation.z - carZ).normalize();
        // Keep the outgoing winch in view through the first reversal of the
        // late sequence. Its last two winches are already on the same side.
        const finishLink = segments[handoffArcIndex + 3];
        const wideReverse = link.quickSwitch === 1 && finishLink?.type === 'straight'
          && finishLink.quickSwitch === 2 && finishLink.sameDirection;
        // A wide rescue can stay on the cable through the exit. Keep more of
        // the view on that winch until release, using the existing pan limit.
        let anticipation = wideRecoverySwing ? .22 : outgoing.bendCount === 1 && link.quickSwitch ? .3
          : portrait && wideReverse ? .36 : .46;
        if (link.quickSwitch || (!portrait && incoming.radius > WIDE_WINCH_RADIUS)) {
          const toIncoming = (incoming.startS - state.pathS) / speed;
          incomingFrame = (1 - THREE.MathUtils.smoothstep(toIncoming, .6, 3.5)) *
            THREE.MathUtils.smoothstep(swing.cornerProgress, .10, .86) * (portrait ? .65 : 1);
          handoff = Math.max(handoff, incomingFrame);
          handoffZoom = Math.min(handoffZoom, 1 - incomingFrame * (.31 + squareLandscape * .10));
          // Reserve more of the composition when the next station is much
          // farther from the road than the winch the player is using now.
          const extraReach = THREE.MathUtils.smoothstep(incoming.radius - outgoing.radius, 20, 45);
          incomingLook = incomingFrame * (1.5 + 3 * extraReach) * (portrait ? .43 : .65);
          if (wideReverse) anticipation = .32;
          else if (link.quickSwitch === 2 && !link.sameDirection) anticipation = .54;
          else anticipation = .42;
        }
        _pair.lerp(_incoming, handoff * anticipation);
      }
      const weight = this.turnFrameWeight;
      const across = (portrait ? 11 : 10) - handoff * 1.8;
      const behind = portrait ? 10 : 14;
      const lift = Math.max(handoff * (portrait ? 4 : 8), approachFrame * 3);
      // Share space between the road and winch before the lens adjusts. Keep
      // some rearward angle through both directions of a quick switch.
      _desired.set(
        carX - _forward.x * behind - _pair.x * across,
        (portrait ? baseHeight + 1 : 20.5) + lift,
        carZ - _forward.z * behind - _pair.z * across,
      );
      // Give a wide incoming winch part of the composition before the catch.
      const aheadBias = 5.5 + Math.max(incomingFrame, approachFrame * .48) * 9;
      const winchBias = (portrait ? 3.5 : 3) + approachFrame * 2;
      _lookAt.set(carX + _forward.x * aheadBias + _pair.x * winchBias, .65,
        carZ + _forward.z * aheadBias + _pair.z * winchBias);
      if (incomingLook > 0) _lookAt.addScaledVector(_incoming, incomingLook);
      _desired.lerpVectors(_baseDesired, _desired, weight);
      _lookAt.lerpVectors(_baseLook, _lookAt, weight);
    }

    // Ease off the burst push-in while the next station comes into view.
    const handoffFrame = Math.max(approachFrame, incomingFrame);
    const surgeFraming = .72 * surge * ((portrait ? .15 : .22) - scenicFrame * .10) * (1 - handoffFrame * .65);
    _desired.lerp(_car, surgeFraming);
    _lookAt.lerp(_car, surgeFraming);

    // Reserve a margin before smoothing, so the car stays readable during turns
    // without a second camera writer snapping it back inside a screen boundary.
    scratch.fov = Math.min(baseFov, this.smoothFov);
    fitView(scratch, _desired, _lookAt, _carPoints, carSafeX * 0.85, carSafeTop * 0.9, carSafeBottom * 0.9);

    // Follow interpolated car translation exactly; damp the composition offsets.
    // World-space damping otherwise leaves the car behind while the camera turns.
    _carTravel.set(carX, 0, carZ).sub(this.previousCar);
    this.previousCar.set(carX, 0, carZ);
    this.smoothPos.add(_carTravel);
    this.smoothLook.add(_carTravel);

    const fovAlpha = dampingAlpha(2.6 + this.turnFrameWeight * 0.8, dt);

    if (newRun) {
      this.smoothPos.copy(_desired);
      this.smoothLook.copy(_lookAt);
    } else {
      springVector(this.smoothPos, _desired, this.positionVelocity, 8, dt);
      springVector(this.smoothLook, _lookAt, this.lookVelocity, portrait ? 8.5 : 10, dt);
    }
    const handoffFov = baseFov + handoffFrame * 6.5;
    const easedTargetFov = this.smoothFov + (handoffFov - this.smoothFov) * fovAlpha;
    this.smoothFov = moveTowards(
      this.smoothFov,
      easedTargetFov,
      (7 + this.turnFrameWeight * 3) * dt,
    );

    const turn = segments[activeArcIndex];
    const direction = turn?.type === 'arc' ? turn.direction : 0;
    const targetTilt = state.settings.reducedMotion ? 0 : direction * (swing.lineState === 'drifting' ? -.017 : -swing.tension * .012);
    this.smoothTilt += (targetTilt - this.smoothTilt) * dampingAlpha(5.8, dt);

    cam.position.copy(this.smoothPos);
    cam.fov = this.smoothFov;
    cam.updateProjectionMatrix();
    _up.set(Math.sin(this.smoothTilt), Math.cos(this.smoothTilt), 0);
    cam.up.copy(_up);
    cam.lookAt(this.smoothLook);
    const firstFramedView = !this.hasSmoothAim;
    // Cap the pan in both orientations even when two successive winches reverse.
    const maxRotation = (portrait ? 1.3 : 1.20) * dt;
    cam.updateMatrixWorld();
    _aimReference.copy(_car).project(cam);
    if (this.hasSmoothAim && this.smoothAim.angleTo(cam.quaternion) > maxRotation) {
      // A quick change of anchor can turn the view faster than the framing pan.
      // Shift the lens during the pan so the car keeps its screen position.
      this.smoothAim.rotateTowards(cam.quaternion, maxRotation);
      cam.quaternion.copy(this.smoothAim);
      cam.updateMatrixWorld();
    } else this.smoothAim.copy(cam.quaternion);
    this.hasSmoothAim = true;

    _viewPoint.copy(_car).project(cam);
    const aimX = _aimReference.x;
    const aimY = _aimReference.y;
    const carLensX = carSafeX * (portrait ? .96 : CAR_LENS_MARGIN);
    let targetShiftX = 0;
    let targetShiftY = 0;
    let targetZoom = 1;
    let minimumZoom = MIN_FRAME_ZOOM;
    let reversalMinimumZoom = MIN_FRAME_ZOOM;
    if (hookTarget && anchorLead > 0) {
      _anchorView.set(hookTarget.x, ANCHOR_SOCKET[1], hookTarget.z).project(cam);
      if (_anchorView.z >= -1 && _anchorView.z <= 1) {
        const dx = _anchorView.x - _viewPoint.x;
        const dy = _anchorView.y - _viewPoint.y;
        // Make room with the lens before a short handoff so that the aim can
        // stay slower. The car's projected size limits how far the lens opens.
        let fitZoom = Math.min(handoffZoom,
          (anchorFrameX + carLensX) / Math.max(Math.abs(dx), 1e-5),
          ((dy > 0 ? anchorFrameTop : anchorFrameBottom) +
            (dy > 0 ? carSafeBottom : carSafeTop) * .82) / Math.max(Math.abs(dy), 1e-5));
        let frameNext = false;
        const lensHandoff = Math.max(incomingFrame * .74, reversalPreview);
        if (lensHandoff > 0 && incomingStation) {
          _nextView.set(incomingStation.x, ANCHOR_SOCKET[1], incomingStation.z).project(cam);
          frameNext = _nextView.z >= -1 && _nextView.z <= 1;
        }
        if (frameNext) {
          const sharedZoom = Math.min(1.56 / Math.max(Math.abs(_nextView.x - _anchorView.x), 1e-5),
            1.28 / Math.max(Math.abs(_nextView.y - _anchorView.y), 1e-5));
          fitZoom = Math.min(fitZoom, THREE.MathUtils.lerp(1, sharedZoom, lensHandoff));
        }
        if (fitZoom < 1 || this.lensZoom < 1 || reversalLens) {
          // On a close composition, use the car's spare screen size to fit a
          // wide winch during a fast handoff. The full silhouette sets the limit.
          _noseView.copy(_car).addScaledVector(_carForward, 1.9).project(cam);
          _tailView.copy(_car).addScaledVector(_carForward, -1.9).project(cam);
          const carPixels = Math.hypot((_noseView.x - _tailView.x) * size.width, (_noseView.y - _tailView.y) * size.height) * .5;
          minimumZoom = clamp(MIN_CAR_LENGTH_PX / Math.max(carPixels, 1), MIN_FRAME_ZOOM, 1);
          const reversalCarPixels = portrait ? MIN_CAR_LENGTH_PX : Math.min(MIN_CAR_LENGTH_PX, size.height * .06);
          reversalMinimumZoom = clamp(reversalCarPixels / Math.max(carPixels, 1), MIN_FRAME_ZOOM, 1);
        }
        targetZoom = THREE.MathUtils.lerp(1, Math.max(minimumZoom, fitZoom), anchorLead);
        const hookX = aimX + dx * targetZoom;
        const hookY = aimY + dy * targetZoom;
        targetShiftX = (clamp(hookX, -anchorFrameX, anchorFrameX) - hookX) * anchorLead;
        targetShiftY = clamp(clamp(hookY, -anchorFrameBottom, anchorFrameTop) - hookY, portrait ? -.24 : -.32, .24) * anchorLead;
        if (frameNext) {
          // Use spare frame space for the incoming station while reserving
          // room around the outgoing winch for its charge cue and tether.
          const nextX = aimX + (_nextView.x - _viewPoint.x) * targetZoom;
          const nextY = aimY + (_nextView.y - _viewPoint.y) * targetZoom;
          const previewX = nextX + targetShiftX * reversalPreview;
          const previewMargin = THREE.MathUtils.lerp(.78, .72, reversalPreview);
          const preferredX = (clamp(previewX, -previewMargin, previewMargin) - previewX) * lensHandoff;
          const preferredY = (clamp(nextY, -.63, anchorFrameTop) - nextY) * incomingFrame * .6;
          const outgoingWidth = THREE.MathUtils.smoothstep(hookSegment?.radius ?? 0, 42, 59);
          const outgoingMargin = THREE.MathUtils.lerp(.84, .78, outgoingWidth);
          const currentMargin = THREE.MathUtils.lerp(anchorFrameX, outgoingMargin, reversalPreview);
          targetShiftX = clamp(targetShiftX + preferredX, -currentMargin - hookX, currentMargin - hookX);
          targetShiftY = clamp(targetShiftY + preferredY, -anchorFrameBottom - hookY, anchorFrameTop - hookY);
        }
      }
    }
    targetShiftX = clamp(aimX + targetShiftX, -carLensX, carLensX) - aimX;
    targetShiftY = clamp(aimY + targetShiftY, -carSafeBottom * .82, carSafeTop * .82) - aimY;
    if (newRun) {
      this.lensOffset.set(targetShiftX, targetShiftY);
      this.lensZoom = targetZoom;
    } else {
      // The anchor ID can change on release. Ease the lens independently of
      // camera position so that handoff never jumps the whole screen.
      const lensAlpha = dampingAlpha(24, dt);
      this.lensOffset.x = moveTowards(this.lensOffset.x, THREE.MathUtils.lerp(this.lensOffset.x, targetShiftX, lensAlpha), 4.7 * dt);
      this.lensOffset.y = moveTowards(this.lensOffset.y, THREE.MathUtils.lerp(this.lensOffset.y, targetShiftY, lensAlpha), 2.4 * dt);
      this.lensZoom = moveTowards(this.lensZoom, THREE.MathUtils.lerp(this.lensZoom, targetZoom, lensAlpha), 1.85 * dt);
    }
    // The smoothed aim and lens can both move toward a new composition.
    // Bound their combined movement so the car cannot slide across the frame.
    const framedX = clamp(aimX + this.lensOffset.x, -carSafeX, carSafeX);
    const framedY = clamp(aimY + this.lensOffset.y, -carSafeBottom, carSafeTop);
    if (firstFramedView) this.carScreen.set(framedX, framedY);
    else {
      this.carScreen.x = moveTowards(this.carScreen.x, framedX, 2.7 * dt);
      this.carScreen.y = moveTowards(this.carScreen.y, framedY, 1.75 * dt);
    }
    let zoom = Math.max(minimumZoom, this.lensZoom);
    if (reversalLens) {
      // Preserve the effective projection, including FOV changes. The outgoing
      // and incoming hooks can request a wider shot without pulling the lens in.
      const baseScale = 1 / Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
      const focalScale = cam.projectionMatrix.elements[5] / baseScale;
      const normalScale = zoom * focalScale;
      if (!Number.isFinite(reversalLens.scale)) reversalLens.scale = normalScale;
      const settle = THREE.MathUtils.smoothstep(state.elapsed - reversalLens.returnAt, 0, REVERSAL_ZOOM_RETURN_SECONDS);
      if (settle === 1) {
        this.reversalLens = null;
      } else {
        if (settle > 0) reversalLens.returnScale ??= reversalLens.scale;
        const returnScale = reversalLens.returnScale ?? reversalLens.scale;
        const ceiling = THREE.MathUtils.lerp(returnScale, Math.max(1, returnScale), settle);
        zoom = Math.max(reversalMinimumZoom, Math.min(normalScale, ceiling) / focalScale);
        reversalLens.scale = zoom * focalScale;
      }
    }
    const offsetX = _viewPoint.x * zoom - this.carScreen.x;
    const offsetY = _viewPoint.y * zoom - this.carScreen.y;
    if (zoom !== 1 || Math.abs(offsetX) + Math.abs(offsetY) > 1e-7) {
      cam.setViewOffset(size.width, size.height,
        (offsetX + zoom - 1) * size.width / (2 * zoom),
        (-offsetY + zoom - 1) * size.height / (2 * zoom),
        size.width / zoom, size.height / zoom);
    }
  }
}
