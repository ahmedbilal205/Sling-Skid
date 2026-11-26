"use no memo"; // Three manages frame-driven material updates.
/* eslint-disable react-hooks/immutability -- Three owns the mutable render materials. */
/* eslint-disable react/no-unknown-property */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { CHARGE_SECONDS, GOLD_LINE_HALF_WIDTH, PALETTE, PERFECT_CENTRAL_RATIO, ROAD_Y } from '../store/constants';
import { getGameRenderPose, getGameRuntimeState } from '../store/gameStore';
import type { GameEvent } from '../store/types';
import { useGameEvents } from '../scene/useGameEvents';
import { canCarryCentredLaunch, exitPrecision, exitPreviewLength, goldCatchDistance, goldLineApproach, goldReleaseReady, overdriveReleaseReady, recoveryCatchLead } from './exitLine';
import { queuedAnchor, segmentPose } from './roadMath';

const ENTRY_COLOR = new THREE.Color('#ffca79');
const CARRY_COLOR = new THREE.Color(PALETTE.cyan);
const CARRY_MARK_SECONDS = .48;
const GOLD_MARK_SECONDS = .42;
const GOLD_MISS_MARK_SECONDS = .6;
const GOLD_PAINT = '#ecc479';
const GOLD_APPROACH_INK = new THREE.Color('#ffd67c');

/** Painted stripes indicate where a held cable can first take load. */
export default function DrivingMarks() {
  const goldCatch = useRef<THREE.Group>(null);
  const goldMark = useRef<THREE.Group>(null);
  const goldPulse = useRef<THREE.Group>(null);
  const goldMissMark = useRef<THREE.Group>(null);
  const goldInk = useMemo(() => new THREE.MeshBasicMaterial({ color: GOLD_PAINT }), []);
  const catchInk = useMemo(() => new THREE.MeshBasicMaterial({ color: GOLD_PAINT }), []);
  const pulseInk = useMemo(() => new THREE.MeshBasicMaterial({ color: '#fff0b9', transparent: true, depthWrite: false }), []);
  const missInk = useMemo(() => new THREE.MeshBasicMaterial({ color: PALETTE.cream, transparent: true, depthWrite: false }), []);
  useEffect(() => () => { goldInk.dispose(); catchInk.dispose(); pulseInk.dispose(); missInk.dispose(); }, [goldInk, catchInk, pulseInk, missInk]);
  const switchMarks = useRef<THREE.Group>(null);
  const entry = useRef<THREE.Group>(null);
  const entryInk = useMemo(() => new THREE.MeshBasicMaterial({ color: ENTRY_COLOR }), []);
  useEffect(() => () => entryInk.dispose(), [entryInk]);
  const carry = useRef({ runId: -1, turnId: -1, time: -1 });
  const goldReward = useRef<Extract<GameEvent, { type: 'goldLine' }> | null>(null);
  const goldMiss = useRef<Extract<GameEvent, { type: 'goldNearMiss' }> | null>(null);
  useGameEvents(event => {
    if (event.type === 'carry') carry.current = { runId: event.runId, turnId: event.entryTurnId, time: event.time };
    if (event.type === 'goldLine') goldReward.current = event;
    if (event.type === 'goldNearMiss') goldMiss.current = event;
  });
  const guide = useRef<THREE.Group>(null);
  const goldGuide = useRef<THREE.Group>(null);
  const goldGuideInk = useMemo(() => new THREE.MeshBasicMaterial({ color: GOLD_APPROACH_INK, transparent: true, depthWrite: false }), []);
  useEffect(() => () => goldGuideInk.dispose(), [goldGuideInk]);
  const line = useRef<THREE.Mesh>(null);
  const ink = useRef<THREE.MeshBasicMaterial>(null);
  const switchInk = useMemo(() => new THREE.MeshBasicMaterial({ color:'#efca8a' }), []);
  useEffect(() => () => switchInk.dispose(), [switchInk]);
  const clearance = useMemo(() => [0, 0, 0, 0], []);
  useFrame(() => {
    const state = getGameRuntimeState();
    if (!entry.current || !guide.current || !goldGuide.current || !line.current || !ink.current || !switchMarks.current ||
      !goldMark.current || !goldCatch.current || !goldPulse.current || !goldMissMark.current) return;
    if (state.phase === 'paused') {
      // Pausing clears the held request while the rest of the scene stays still.
      if (entry.current.scale.x > 1) {
        entry.current.scale.x = 1;
        entryInk.color.copy(ENTRY_COLOR);
      }
      return;
    }
    const playing = state.phase === 'playing';
    const upcoming = state.segments[state.nextArcIndex];
    const current = state.segments[state.currentSegmentIndex];
    const arrival = carry.current;
    const carryAge = state.elapsed - arrival.time;
    const carryMark = arrival.runId === state.runId && current?.id === arrival.turnId && carryAge < CARRY_MARK_SECONDS;
    const paintedEntry = carryMark ? current : upcoming;
    const lead = !carryMark && paintedEntry?.type === 'arc' ? recoveryCatchLead(state, paintedEntry) : 0;
    const caught = state.swing.engaged && state.swing.turnId === paintedEntry?.id;
    entry.current.visible = playing && paintedEntry?.type === 'arc' && (carryMark ||
      (!caught && state.pathS < paintedEntry.startS - lead && paintedEntry.startS - state.pathS < state.speed * 2.8));
    if (entry.current.visible && paintedEntry?.type === 'arc') {
      entry.current.position.set(paintedEntry.start.x - Math.cos(paintedEntry.startHeading) * lead, ROAD_Y + .04,
        paintedEntry.start.z - Math.sin(paintedEntry.startHeading) * lead);
      entry.current.rotation.y = -paintedEntry.startHeading;
      const queued = !carryMark && queuedAnchor(state)?.id === paintedEntry.id;
      const turn = state.lastTurn;
      const carriesSpeed = turn?.centredCarry && turn.turnId + 1 === current.id;
      entry.current.scale.x = queued ? 1.28 : 1;
      const colorMix = carryMark ? state.settings.reducedMotion ? 1 : 1 - (carryAge / CARRY_MARK_SECONDS) ** 2 : 0;
      entryInk.color.copy(ENTRY_COLOR).lerp(CARRY_COLOR, colorMix);
      if (queued) entryInk.color.set(carriesSpeed ? PALETTE.cyan : PALETTE.cream);
    }
    const connector = current?.type === 'straight' && current.quickSwitch
      ? current : state.segments[state.nextArcIndex + 1];
    switchMarks.current.visible = playing && connector?.type === 'straight' && !!connector.quickSwitch;
    if (connector?.type === 'straight' && connector.quickSwitch) {
      switchMarks.current.position.set(connector.start.x, ROAD_Y + .037, connector.start.z);
      switchMarks.current.rotation.y = -connector.startHeading;
      // Spread the markings along the connector and leave the edge paint clear.
      switchMarks.current.scale.x = connector.length;
      switchInk.color.set(current === connector && state.lastTurn?.slingshot ? '#9effdc' : '#efca8a');
    }
    const swing = state.swing;
    const arc = state.segments[swing.anchorIndex];
    const road = current?.type === 'straight' && current.goldLine ? current : state.segments[state.currentSegmentIndex + 1];
    const nextExit = state.segments[state.nextArcIndex + 1];
    const catchDistance = upcoming?.type === 'arc' && nextExit?.type === 'straight'
      && state.pathS >= upcoming.startS - state.speed ? goldCatchDistance(state, upcoming, nextExit) : undefined;
    goldCatch.current.visible = playing && upcoming?.type === 'arc' && catchDistance !== undefined &&
      state.pathS < upcoming.startS + catchDistance;
    if (goldCatch.current.visible && upcoming?.type === 'arc' && catchDistance !== undefined) {
      const pose = segmentPose(upcoming, catchDistance);
      goldCatch.current.position.set(pose.x, ROAD_Y+.039,pose.z);
      goldCatch.current.rotation.y = -pose.heading;
    }
    const gold = road?.type === 'straight' ? road.goldLine : undefined;
    const reward = goldReward.current;
    const age = reward?.runId === state.runId && reward.segmentId === road?.id ? state.elapsed - reward.time : Infinity;
    const earned = age >= 0 && age < GOLD_MARK_SECONDS;
    const missed = goldMiss.current;
    const missAge = missed?.runId === state.runId && missed.segmentId === road?.id ? state.elapsed - missed.time : Infinity;
    const near = missAge >= 0 && missAge < GOLD_MISS_MARK_SECONDS;
    goldMark.current.visible = false;
    goldPulse.current.visible = false;
    goldMissMark.current.visible = false;
    let liningUpGold = false;
    let goldLead = 0;
    if (playing && road?.type === 'straight' && gold && (earned || near || state.pathS <= road.startS + gold.distance + 8)) {
      const pose = segmentPose(road,gold.distance);
      goldMark.current.visible = true;
      goldMark.current.position.set(pose.x-Math.sin(pose.heading)*gold.lateral,ROAD_Y+.032,
        pose.z+Math.cos(pose.heading)*gold.lateral);
      goldMark.current.rotation.y = -pose.heading;
      goldMark.current.scale.z = gold.halfWidth / GOLD_LINE_HALF_WIDTH;
      liningUpGold = goldReleaseReady(state);
      goldInk.color.set(earned ? '#fff7cf' : liningUpGold ? '#fff0aa' : GOLD_PAINT);
      if (!earned && !liningUpGold && arc && state.segments[swing.anchorIndex + 1] === road) {
        goldLead = goldLineApproach(state, road);
        if (goldLead > 0) goldInk.color.lerp(GOLD_APPROACH_INK, state.settings.reducedMotion ? .7 : goldLead);
      }
      if (earned && !state.settings.reducedMotion) {
        const progress = age / GOLD_MARK_SECONDS;
        const travel = Math.min(road.length - gold.distance, progress * (reward?.overdrive ? 10 : 7));
        goldPulse.current.visible = true;
        goldPulse.current.position.copy(goldMark.current.position);
        goldPulse.current.position.y += .018;
        goldPulse.current.position.x += Math.cos(pose.heading) * travel;
        goldPulse.current.position.z += Math.sin(pose.heading) * travel;
        goldPulse.current.rotation.y = -pose.heading;
        goldPulse.current.scale.z = 1 + progress * .42;
        pulseInk.opacity = .94 * (1 - progress);
      }
      if (missed && near) {
        goldMissMark.current.visible = true;
        goldMissMark.current.position.set(pose.x - Math.sin(pose.heading) * missed.lateral, ROAD_Y + .049,
          pose.z + Math.cos(pose.heading) * missed.lateral);
        goldMissMark.current.rotation.y = -pose.heading;
        missInk.opacity = state.settings.reducedMotion ? .88 : Math.min(.88, 1 - missAge / GOLD_MISS_MARK_SECONDS);
      }
    }
    guide.current.visible = playing && swing.engaged && arc?.type === 'arc' && swing.cornerProgress > .65;
    if (!guide.current.visible || arc?.type !== 'arc') return;
    const length = exitPreviewLength(state, clearance);
    guide.current.visible = length > 2.4;
    const pose = getGameRenderPose();
    guide.current.position.set(pose.x, ROAD_Y + .048, pose.z);
    guide.current.rotation.y = -pose.heading;
    line.current.position.x = 2 + (length - 2) / 2;
    line.current.scale.x = length - 2;
    goldGuide.current.visible = goldLead > 0 && length > 3.6;
    goldGuideInk.opacity = state.settings.reducedMotion ? .75 : .3 + .6 * goldLead;
    const launchStraight = state.segments[swing.anchorIndex + 1];
    const precision = swing.releaseReady && swing.chargedTime >= CHARGE_SECONDS && state.mode === 'endless'
      && launchStraight?.type === 'straight' ? exitPrecision(state, launchStraight) : 0;
    const extendsOverdrive = overdriveReleaseReady(state);
    const canCarry = !extendsOverdrive && launchStraight?.type === 'straight' &&
      swing.centralTime >= swing.turnTime * PERFECT_CENTRAL_RATIO && canCarryCentredLaunch(state, launchStraight, precision);
    line.current.scale.z = 1 + (liningUpGold ? 0 : .85 * precision + (canCarry ? .32 : 0));
    ink.current.color.set(extendsOverdrive || liningUpGold ? '#ffdd89'
      : canCarry ? '#c5fff5'
      : swing.releaseReady ? PALETTE.cyan : swing.chargedTime >= CHARGE_SECONDS ? '#fac176' : PALETTE.cream);
    ink.current.opacity = swing.releaseReady ? .96 : .49;
  });
  return <>
    <group ref={entry} name="Sling entry marks" visible={false}>
      {[-1, 1].map(side => <group key={side} position={[0, 0, side * 2.8]}>
        {[0, -.42].map(x => <mesh key={x} position-x={x} rotation-y={side * .48} material={entryInk}>
          <boxGeometry args={[.2, .012, 1.46]} />
        </mesh>)}
      </group>)}
    </group>
    <group ref={goldCatch} visible={false}>
      {[-1,1].map(side => <mesh key={side} position-z={side*2.5} rotation-y={side*.37} material={catchInk}>
        <boxGeometry args={[.35,.015,1.08]} />
      </mesh>)}
    </group>
    <group ref={goldMark} visible={false}>
      {[-GOLD_LINE_HALF_WIDTH, GOLD_LINE_HALF_WIDTH].map(z =>
        <mesh key={z} position={[-2.7,0,z]} material={goldInk}><boxGeometry args={[5.4,.012,.11]} /></mesh>
      )}
      {[-.43,-2.1,-3.77].map(x =>
        <mesh key={x} position-x={x} material={goldInk}><boxGeometry args={[.22,.015,.68]} /></mesh>
      )}
      <mesh material={goldInk}><boxGeometry args={[.14, .015, GOLD_LINE_HALF_WIDTH * 2]} /></mesh>
    </group>
    <group ref={goldPulse} visible={false}>
      {[0, -1.1].map(x => [-1, 1].map(side =>
        <mesh key={`${x}/${side}`} position={[x, 0, side * .43]} rotation-y={side * .62} material={pulseInk}>
          <boxGeometry args={[1.12, .014, .15]} />
        </mesh>
      ))}
    </group>
    <group ref={goldMissMark} name="Gold near-miss mark" visible={false}>
      {[-1, 1].map(side => <mesh key={side} rotation-y={side * .45} material={missInk}>
        <boxGeometry args={[.88, .012, .11]} />
      </mesh>)}
    </group>
    <group ref={switchMarks} visible={false}>
      {[.23, .45, .67].map(ratio => <mesh key={ratio} position-x={ratio} material={switchInk}>
        <boxGeometry args={[.022, .008, 1.8]} />
      </mesh>)}
    </group>
    <group ref={guide} visible={false}>
      <mesh ref={line}>
        <boxGeometry args={[1, .009, .115]} /><meshBasicMaterial ref={ink} color={PALETTE.cream} transparent depthWrite={false} />
      </mesh>
      <group ref={goldGuide} name="Gold approach guide" position-x={2.8} visible={false}>
        {[-.24, .24].map(z => <mesh key={z} position-z={z} material={goldGuideInk}>
          <boxGeometry args={[1.2, .01, .087]} />
        </mesh>)}
      </group>
    </group>
  </>;
}
