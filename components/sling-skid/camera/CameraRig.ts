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
  CAMERA_HOOK_VISUAL_TOP_Y,
  CAMERA_SAFE_NDC_X_LANDSCAPE,
  CAMERA_SAFE_NDC_X_PORTRAIT,
  CAMERA_SAFE_NDC_Y_LANDSCAPE,
  CAMERA_SAFE_NDC_Y_PORTRAIT,
  CAMERA_TURN_LOCK_ENTER,
  CAMERA_TURN_LOCK_EXIT,
  CAMERA_TURN_LOCK_HOLD,
  CAMERA_TURN_MAX_FOV_LANDSCAPE,
  CAMERA_TURN_MAX_FOV_PORTRAIT,
} from '../store/constants';
import type { CarPose, GameRuntimeState } from '../store/types';
import { segmentLength, segmentPose } from '../track/roadMath';

const _baseDesired = new THREE.Vector3();
const _baseLook = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _car = new THREE.Vector3();
const _hook = new THREE.Vector3();
const _hookTop = new THREE.Vector3();
const _carTop = new THREE.Vector3();
const _pair = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _viewPoint = new THREE.Vector3();
const _back = new THREE.Vector3();
const _carTravel = new THREE.Vector3();
const _springChange = new THREE.Vector3();
const _springStep = new THREE.Vector3();
const _fitPoints = [_car, _carTop, _hook, _hookTop];
const _carPoints = [_car, _carTop];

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
  private smoothTilt = 0;
  private smoothFov = CAMERA_BASE_FOV_LANDSCAPE;
  private turnFrameWeight = 0;
  private turnFrameHold = 0;
  private lockedHook = new THREE.Vector3(0, 0, 0);
  private hasLockedHook = false;
  private previousCar = new THREE.Vector3();

  update(camera: THREE.PerspectiveCamera, size: { width: number; height: number }, runtime: GameRuntimeState, renderPose: CarPose, delta: number) {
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

    const portrait = size.height > size.width;

    if (!this.scratchCameraRef) {
      this.scratchCameraRef = new THREE.PerspectiveCamera(
        camera.fov,
        Math.max(size.width, 1) / Math.max(size.height, 1),
        camera.near,
        camera.far,
      );
    }

    const cam = camera;
    const scratch = this.scratchCameraRef;
    scratch.coordinateSystem = cam.coordinateSystem;
    scratch.aspect = Math.max(size.width, 1) / Math.max(size.height, 1);
    scratch.near = cam.near;
    scratch.far = cam.far;

    if (this.lastRun !== state.runId) {
      this.lastRun = state.runId;
      this.smoothPos.set(carX - 12, portrait ? 27 : 23, carZ + 8);
      this.smoothLook.set(carX + 8, 0.4, carZ);
      this.positionVelocity.set(0, 0, 0);
      this.lookVelocity.set(0, 0, 0);
      this.smoothTilt = 0;
      this.turnFrameWeight = 0;
      this.turnFrameHold = 0;
      this.hasLockedHook = false;
      this.previousCar.set(carX, 0, carZ);
      this.smoothFov = portrait ? CAMERA_BASE_FOV_PORTRAIT : CAMERA_BASE_FOV_LANDSCAPE;
      cam.up.set(0, 1, 0);
    }
    if (phase === 'paused') return;
    if (phase === 'menu') {
      this.menuTime += dt;
      const movement = state.settings.reducedMotion ? 0 : Math.sin(this.menuTime * 0.18) * 1.2;
      _desired.set(carX - 7 + movement, 18, carZ + 16);
      _lookAt.set(carX + 5, 0, carZ);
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
      return;
    }

    const baseFov = portrait ? CAMERA_BASE_FOV_PORTRAIT : CAMERA_BASE_FOV_LANDSCAPE;
    const turnMaxFov = portrait ? CAMERA_TURN_MAX_FOV_PORTRAIT : CAMERA_TURN_MAX_FOV_LANDSCAPE;
    const safeX = portrait ? CAMERA_SAFE_NDC_X_PORTRAIT : CAMERA_SAFE_NDC_X_LANDSCAPE;
    const safeY = portrait ? CAMERA_SAFE_NDC_Y_PORTRAIT : CAMERA_SAFE_NDC_Y_LANDSCAPE;
    const carSafeX = portrait ? CAMERA_CAR_SAFE_NDC_X_PORTRAIT : CAMERA_CAR_SAFE_NDC_X_LANDSCAPE;
    const carSafeTop = portrait ? CAMERA_CAR_SAFE_NDC_TOP_PORTRAIT : CAMERA_CAR_SAFE_NDC_TOP_LANDSCAPE;
    const carSafeBottom = portrait
      ? CAMERA_CAR_SAFE_NDC_BOTTOM_PORTRAIT
      : CAMERA_CAR_SAFE_NDC_BOTTOM_LANDSCAPE;
    _forward.set(Math.cos(heading), 0, Math.sin(heading));
    _right.set(-_forward.z, 0, _forward.x);
    _car.set(carX, 0.55, carZ);
    _carTop.set(carX, 1.35, carZ);

    const baseBehind = portrait ? 9 + speed * 0.06 : 14 + speed * 0.11;
    const baseSide = swing.tension * (portrait ? 0.8 : 1.8);
    const baseHeight = portrait ? 27 + speed * 0.06 : 23 + speed * 0.07;
    const lookAhead = portrait ? 16 + speed * 0.18 : 17 + speed * 0.2;

    const hookSegment = segments[swing.anchorIndex >= 0 ? swing.anchorIndex : activeArcIndex];
    const hookTarget = hookSegment?.type === 'arc' ? hookSegment.center : null;
    const shouldLockTurnFrame =
      hookTarget !== null &&
      (swing.engaged ||
        swing.tension > CAMERA_TURN_LOCK_ENTER ||
        activeArcIndex >= 0 ||
        swing.anchorIndex >= 0);

    if (shouldLockTurnFrame && hookTarget) {
      _hook.set(hookTarget.x, 0, hookTarget.z);
      if (!this.hasLockedHook || this.turnFrameWeight < 0.1) this.lockedHook.copy(_hook);
      else this.lockedHook.lerp(_hook, dampingAlpha(5, dt));
      this.hasLockedHook = true;
      this.turnFrameHold = CAMERA_TURN_LOCK_HOLD;
    } else if (this.turnFrameHold > 0) {
      this.turnFrameHold = Math.max(0, this.turnFrameHold - dt);
    } else if (swing.tension < CAMERA_TURN_LOCK_EXIT && this.turnFrameWeight < 0.001) {
      this.hasLockedHook = false;
    }

    const dualTargetGoal = shouldLockTurnFrame || (this.hasLockedHook && this.turnFrameHold > 0) ? 1 : 0;
    this.turnFrameWeight +=
      (dualTargetGoal - this.turnFrameWeight) * dampingAlpha(dualTargetGoal > this.turnFrameWeight ? 7.5 : 5, dt);

    let targetFov = baseFov + (state.settings.reducedMotion ? 0 : Math.min(1, state.burstRemaining / 0.2) * 2.5);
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

    const nextSeg = segments[nextArcIndex];
    if (nextSeg?.type === 'arc') {
      const nodeDx = nextSeg.center.x - carX;
      const nodeDz = nextSeg.center.z - carZ;
      const nodeDist = Math.sqrt(nodeDx * nodeDx + nodeDz * nodeDz);
      if (nodeDist < 120) {
        const anticipation = clamp(1 - (nextSeg.startS - renderPathS) / 65, 0, 1);
        const cameraNodeWeight = (portrait ? 0.26 : 0.16) * anticipation;
        _lookAt.x = _lookAt.x * (1 - cameraNodeWeight) + nextSeg.center.x * cameraNodeWeight;
        _lookAt.z = _lookAt.z * (1 - cameraNodeWeight) + nextSeg.center.z * cameraNodeWeight;

        const nodeSideBias = (portrait ? 0.16 : 0.08) * anticipation;
        _desired.x += nodeDx * nodeSideBias;
        _desired.z += nodeDz * nodeSideBias;
      }
    }

    _baseDesired.copy(_desired);
    _baseLook.copy(_lookAt);
    const baseTargetFov = targetFov;

    if (this.hasLockedHook) {
      _hook.copy(this.lockedHook);
      _hookTop.set(this.lockedHook.x, CAMERA_HOOK_VISUAL_TOP_Y, this.lockedHook.z);
      _pair.subVectors(_hook, _car);
      _mid.copy(_car).add(_hook).multiplyScalar(0.5);

      const forwardSep = Math.abs(_pair.dot(_forward));
      const sideSep = Math.abs(_pair.dot(_right));
      const signedSide = _pair.dot(_right);
      const weight = this.turnFrameWeight;

      const solveBehind =
        baseBehind * (1.12 + weight * 0.12) +
        sideSep * (portrait ? 0.46 : 0.32) +
        forwardSep * (portrait ? 0.34 : 0.24);
      const solveHeight =
        baseHeight +
        sideSep * (portrait ? 0.36 : 0.22) +
        forwardSep * (portrait ? 0.18 : 0.12);
      const solveFov = Math.min(turnMaxFov, baseFov + 2 + weight * (portrait ? 4 : 3));
      const lookLift = 0.7 + sideSep * 0.05;
      const lateralBias = clamp(signedSide * 0.18, -5, 5);

      _lookAt.set(
        _mid.x + _forward.x * lookAhead * 0.14,
        lookLift,
        _mid.z + _forward.z * lookAhead * 0.14,
      );

      _desired.set(
        _mid.x - _forward.x * solveBehind + _right.x * lateralBias,
        solveHeight,
        _mid.z - _forward.z * solveBehind + _right.z * lateralBias,
      );
      scratch.fov = Math.min(solveFov, this.smoothFov);
      fitView(scratch, _desired, _lookAt, _fitPoints, safeX, safeY, safeY);

      // Keep the last hook until its composition has completely faded out.
      // The weight blends positions and look targets, not just the zoom parameters.
      _desired.lerpVectors(_baseDesired, _desired, weight);
      _lookAt.lerpVectors(_baseLook, _lookAt, weight);
      targetFov = THREE.MathUtils.lerp(baseTargetFov, solveFov, weight);
    }

    // Reserve a margin before smoothing, so the car stays readable during turns
    // without a second camera writer snapping it back inside a screen boundary.
    scratch.fov = Math.min(targetFov, this.smoothFov);
    fitView(scratch, _desired, _lookAt, _carPoints, carSafeX * 0.85, carSafeTop * 0.9, carSafeBottom * 0.9);

    // Follow interpolated car translation exactly; damp the composition offsets.
    // World-space damping otherwise leaves the car behind while the camera turns.
    _carTravel.set(carX, 0, carZ).sub(this.previousCar);
    this.previousCar.set(carX, 0, carZ);
    this.smoothPos.add(_carTravel);
    this.smoothLook.add(_carTravel);

    const fovAlpha = dampingAlpha(2.6 + this.turnFrameWeight * 0.8, dt);

    springVector(this.smoothPos, _desired, this.positionVelocity, 8, dt);
    springVector(this.smoothLook, _lookAt, this.lookVelocity, 10, dt);
    const easedTargetFov = this.smoothFov + (targetFov - this.smoothFov) * fovAlpha;
    this.smoothFov = moveTowards(
      this.smoothFov,
      easedTargetFov,
      (7 + this.turnFrameWeight * 3) * dt,
    );

    const turn = segments[activeArcIndex];
    const direction = turn?.type === 'arc' ? turn.direction : 0;
    const targetTilt = state.settings.reducedMotion ? 0 : direction * (swing.lineState === 'drifting' ? -0.035 : -swing.tension * 0.025);
    this.smoothTilt += (targetTilt - this.smoothTilt) * dampingAlpha(5.8, dt);

    cam.position.copy(this.smoothPos);
    cam.fov = this.smoothFov;
    cam.updateProjectionMatrix();
    _up.set(Math.sin(this.smoothTilt), Math.cos(this.smoothTilt), 0);
    cam.up.copy(_up);
    cam.lookAt(this.smoothLook);
  }
}
