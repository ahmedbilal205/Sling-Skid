# Sling Skid Project Guide

Contributor handoff updated September 12, 2026. This describes the implemented core overhaul; the verification and remaining-work sections distinguish completed checks from device playtesting still needed.

## What the game is

Sling Skid is an endless one-touch arcade driver. A stylized police car travels through a seeded countryside course. Holding near a bend attaches a tether and turns the car around its anchor; releasing sends the car straight along its current heading. The road does not steer or recenter the car. A well-timed, charged release earns a slingshot burst after a safe exit. Crossing the asphalt edge with a wheel contact immediately ends the run.

The app remains Expo Router + React Native + React Three Fiber + Three/WebGPU + Zustand. `react-native-wgpu` provides the native canvas. The visual world uses procedural geometry and original synthesized sound effects. The older police GLBs and grass textures remain available in the asset folders but are not loaded by the game.

No economy, progression, backend, daily challenge, or extra driving buttons are implemented.

The current direction is mobile-first portrait play, with landscape web support, warm countryside scenery, and one-touch hold/release controls. Following player feedback, automatic road-following was removed and all run stages now mix light bends, sweepers, and sharp bends. Preserve player-controlled trajectory, strict off-road failure, and precision-based rewards when tuning. The handling values and presentation still need human playtesting before being treated as final.

## Entry points and commands

Unless a repository-root path is given, component paths below are relative to `components/sling-skid/`. Start with [README.md](README.md) for setup and controls. Dependency versions and scripts are defined in [package.json](package.json); the current stack uses Expo SDK 54, React Native 0.81, React 19, and Three 0.183.

- `app/index.tsx` mounts the platform-specific `SlingSkidGame`.
- `SlingSkidGame.web.tsx` owns the browser canvas, pointer capture, keyboard controls, and browser lifecycle events.
- `SlingSkidGame.native.tsx` owns the native canvas and a single responder-based touch stream.
- `useGameInput.ts` handles input ownership, interruption, app backgrounding, Android Back, and the system reduced-motion preference.
- `ui/GameOverlays.tsx` composes the menu, HUD, feedback, results, and pause UI.

```sh
npm install
npm run web
npm run android
npm run ios
npm test
npm run typecheck
npm run lint
npm run audio:generate
```

Native needs a development build, not Expo Go. Adding `expo-audio` requires a new native build. The app config disables recording permissions and explicitly blocks Android `RECORD_AUDIO`; playback does not request microphone access. For the connected Samsung A51, the working Expo device selector was `SM_A515F`; its adb serial was not accepted by that CLI invocation. Use the device name reported by Expo when selecting a device.

For subsequent JavaScript-only work with an installed development build, run `npx expo start --dev-client`. To validate all production bundles, run `npx expo export --platform all --output-dir dist`. An export validates bundling; it does not build, install, or benchmark a native release app.

`android/`, `ios/`, `.expo/`, and `dist/` are ignored/generated directories. Keep native configuration changes in `app.json` or config plugins so they survive regeneration. The unused `expo-three` dependency was removed; rendering uses the existing WebGPU bridge directly.

### Where to make changes

| Area | Primary files |
| --- | --- |
| Simulation, collisions, turn completion, reset | `store/gameEngine.ts`, `store/types.ts` |
| React actions and snapshot publication | `store/gameStore.ts`, `store/useThrottledGameSnapshot.ts` |
| Shared handling, scoring, camera constants | `store/constants.ts` |
| Course generation and shared geometry math | `track/trackGenerator.ts`, `track/roadMath.ts`, `track/centerline.ts` |
| Scene timing, readiness, quality, events | `scene/GameLoop.tsx`, `scene/presentationStore.ts`, `scene/quality.ts`, `scene/useGameEvents.ts` |
| Vehicle and transient effects | `car/Car.tsx`, `car/Tether.tsx`, `car/TireMarks.tsx`, `car/SlingParticles.tsx`, `car/ExitGuide.tsx` |
| Road, scenery, anchors, camera | `track/TrackMesh.tsx`, `track/Environment.tsx`, `track/AnchorNode.tsx`, `camera/FollowCamera.tsx` |
| Touch, keyboard, lifecycle | `useGameInput.ts`, `SlingSkidGame.native.tsx`, `SlingSkidGame.web.tsx` |
| Menus, HUD, guidance, results | `ui/` |
| Sound and haptics | `audio/gameAudio.ts`, `audio/GameFeedback.tsx` |
| Native canvas and presentation | Repository-root `components/webgpu/webgpu-fiber-canvas.tsx`, `components/webgpu/present-frame.ts` |
| Regression tests and audio generation | Repository-root `scripts/test-game.cjs`, `scripts/generate-audio.py` |

## Runtime architecture

### Pure simulation

`store/gameEngine.ts` exports `GameEngine`, a renderer-independent deterministic simulation. It imports no React, React Native, Three, audio, or haptics APIs. Tests instantiate isolated engines directly.

`store/gameStore.ts` owns the production engine and exposes its actions to React. The runtime is mutable inside the engine; Zustand receives snapshots with cloned mutable leaves. Normal HUD values publish at about 10 Hz. Phase transitions, run resets, track changes, gameplay events, and release-alignment cue changes publish immediately.

Read `getGameRuntimeState()` inside render callbacks. Read `getGameRenderPose()` for interpolated car placement. Use Zustand selectors for UI. `useThrottledGameSnapshot()` updates critical phase/run changes immediately while coalescing numeric updates.

`scene/GameLoop.tsx` advances the engine before other R3F callbacks (`useFrame` priority -100). `Car.tsx` only renders; it never owns simulation timing. Simulation steps at 1/60 second, with at most five catch-up steps per rendered frame. Excess time from a long stall is discarded. Rendering interpolates the previous/current car pose. Background time never advances an active run.

### Phases

- `menu`: a procedural road and idling police car; Play becomes available after a rendered frame.
- `playing`: driving, scoring, and input active.
- `paused`: input cleared and simulation frozen. Explicit resume runs a 1.5-second countdown without moving the car.
- `crashing`: scoring and input already stopped; a 0.8-second visual skid/spin plays.
- `gameOver`: results remain over the crash location; retry uses a new seed or the current seed.

Pausing during a crash preserves that phase for resumption. Starting a run resets all gameplay state, advances `runId`, and retains session settings.

### Actions and events

Public store actions: `startGame(seed?)`, `triggerSling()`, `releaseSling(allowReward?)`, `pauseGame()`, `resumeGame()`, `returnToMenu()`, `endGame()`, and `setSettings(patch)`.

Gameplay events have a monotonically increasing ID, run ID, simulation time, and world position. Event types are `start`, `attach`, `release`, `turn`, `burst`, and `crash`; turn/crash events also carry their result/cause. The engine retains the latest 32 events. `scene/useGameEvents.ts` reads them directly at frame priority -20, after simulation, with a cursor per mounted consumer. This avoids depending on throttled UI snapshots for transient cues. The queue is bounded, not a persistent event log; remounting a consumer creates a new cursor, so keep effect consumers mounted across ordinary quality and phase changes.

Use `runId` to clear visual pools, input ownership, and pending audio on a new run. Segment array indices change during pruning; use segment IDs for turn identity and duplicate-score protection. `endGame()` triggers the crash phase rather than jumping straight to results.

## Handling and scoring

The simulation integrates world position and heading. With no active held tether, angular velocity is zero: approaching a curve does not turn the car, and straights do not recenter it. Release removes turning force immediately even while the visual tension fades. Pace accelerates independently of steering.

While held, the anchor applies a centripetal turn rate based on speed and actual distance to the anchor. Radial damping aligns motion around that anchor only while held; it does not use the road centerline or exit tangent to steer. Grip builds from an immediate initial response to full tension. Angular-rate and lateral-acceleration caps bound handling. Tight bends require more turning force and more precise release timing; broad bends provide a wider timing margin.

Road progress and lateral offset are measurements projected from the world position with `projectRoadDistance()`. Crossing a segment's exit plane advances the segment; wheel checks run before any completion reward. Do not reconstruct car position from `pathS` and lateral offset: that would reintroduce automatic turning.

An anchor becomes available six meters before its bend and remains available for ten meters after the exit for a deliberate regrab correction. Holding past the exit retains the same anchor and keeps turning until release; there is no automatic detachment or transfer to the next anchor. Regrabbing after an exit cannot rescore that turn and ends any active burst.

`turnRate` is the actual angular velocity used by wheel steering, body roll, and slip effects. Visual body yaw, suspension, and crash motion never modify collision behavior. Aim using the road; an optional dashed exit preview can help. Do not rely on the animated body yaw as an exact heading indicator.

Four wheel contact points use identical dimensions on web and native. All must remain within the eight-meter asphalt. There is no tension-dependent boundary tolerance or recovery window. A crash is checked before distance or turn rewards are committed.

Scoring:

- One fractional point per actual meter traveled; display values are floored.
- Perfect: at least 80% of the arc inside the road's central half, and exit alignment within 10 degrees.
- Good: at least 50% central time and alignment within 20 degrees.
- Other completed turns: Weak.
- Base rewards: 200 / 100 / 60. Perfect and Good continue the chain, with a multiplier capped at 8x; Weak resets to 1x.
- Regrabbing never awards points. Stable turn IDs prevent duplicate completion rewards after pruning.

Slingshot:

1. Accumulate at least 0.35 seconds with tension at or above 0.65 inside the actual curve.
2. Release in the final 20% of the curve. Regrabbing cancels the attempt; input cancellation/backgrounding cannot earn a release reward.
3. Exit on-road within 12 degrees of the exit tangent.
4. Earn 50 times the current multiplier and an 8% pace burst for 0.6 seconds, tapering during the last 0.15 seconds. Entering the next approach cancels any remaining burst.

Shared gameplay and camera tuning lives in `store/constants.ts`. Road dimensions are meters, speed is meters per second, time is simulation seconds, and angles are radians; the speedometer converts to km/h. The common wheel contact footprint is 1.44 meters wide by 2.04 meters long. Starting pace is 14 m/s, increasing by 0.22 m/s each second up to 32 m/s before burst effects. The opening straight is 28 meters, keeping retries brisk.

The release window still covers the last 20% of an arc. `releaseReady` is a separate presentation cue: heading is within three degrees of the exit tangent while inside that window. It turns the prompt/preview cyan and is published immediately. This cue does not steer the car or change the 12-degree burst eligibility rule.

Some implementation values remain local: turn radius/sweep ranges are in `trackGenerator.ts`, while the burst taper and multiplier ceiling are in `gameEngine.ts`. Keep tests in sync with intended behavior, not incidental implementation details. Grades use velocity alignment at the exit, not the car's animated body yaw. Perfect/Good increment the chain before calculating the reward: the first qualifying turn uses 2x, and Weak resets to 1x before its reward.

## Track and geometry

`track/trackGenerator.ts` generates stable-ID straight and arc segments with absolute `startS` distances. `store/random.ts` supplies a per-segment seeded stream. Decorative randomness uses a separate seed and cannot change the course.

Courses use seeded, shuffled three-turn groups containing one light bend, one sweeper, and one sharp bend. This mix applies from the first turn through maximum speed; there is no progression from only gentle turns to only tight ones. Random direction choices permit both alternating and same-direction combinations, subject to forward-heading safety limits. Expected speed derives from planned route distance, making generation independent of rendering and player drift.

`BEND_PROFILES` defines starting ranges: light radius 44–56 m and sweep 0.4–0.62 rad; sweeper 32–40 m and 0.75–1.1 rad; sharp 20–26 m and 1.05–1.65 rad. Sweeps are limited to keep headings within ±1.1 rad; validation retries may slightly increase radius. Recovery straights vary in length, with extra room after sharp bends. Rising pace increases pressure while the range of turn shapes stays mixed.

Straights reserve the six-meter control lead plus at least one second of readable approach at expected speed, including the burst allowance. Generation checks nonadjacent clearance with cached samples and a broad X-axis rejection. Candidate retries are bounded; the fallback is a full-length forward straight, never a microscopic segment or a rewrite of visible track. Seeds now produce different courses than the earlier generator, so include the code revision when comparing old bug reports.

The runtime adds at most one hidden segment per simulation step, keeps 16 ahead, and prunes behind even while input is held. Road and scenery render a shorter horizon. Their shared visible-track selector preserves geometry and instance buffers when only the hidden tail changes. IDs and absolute path distances survive pruning.

`track/roadMath.ts` provides pure segment poses, shared samples, analytic point-to-segment distance, and road checks. `track/centerline.ts` provides the Three-vector path helpers; segment offsets correctly reference shared endpoints.

## Visual presentation

- `TrackMesh.tsx`: continuous indexed shoulder, asphalt, and edge ribbons; vertex color variation; instanced dashes; a charged cyan release strip. The initial rendered apron extends behind the parked car.
- `Environment.tsx`: pooled, deterministically placed trees, bushes, rocks, ground patches, fences, chevrons, and houses. Decoration stays clear of road and anchors. Broad surfaces use Lambert shading to control mobile GPU cost.
- `Car.tsx`: procedural black-and-white police car, independent wheels/steering, suspension, body drift, lightbar, contact shadow, and short burst trail. Local +Z is forward.
- `AnchorNode.tsx`: mechanical anchor pedestal, anticipating ring, tension response, charged color, and completion ripple.
- `Tether.tsx`: reusable buffer ribbon with visible width, attachment extension, sag, tension vibration, and release recoil.
- `TireMarks.tsx`: distance-spaced paired marks above the asphalt; bounded pool, fade/shrink, and run reset.
- Particle and tire-mark instance colors are allocated before the first WebGPU material compilation, so initially empty pools render their intended colors when effects begin. Tire-mark RGB values are linear-space dark rubber tones.
- `SlingParticles.tsx`: pooled smoke, edge dust, attachment sparks, burst particles, and crash debris. Effects never consume track randomness.
- `ExitGuide.tsx`: optional seven-dash preview of straight released motion during the latter part of a turn and its correction zone. `settings.exitGuide` defaults to `false`; the pause menu's **Exit guide** switch enables it. `GameScene` only mounts the component when enabled, avoiding its geometry and per-frame projection work otherwise. Cyan indicates exit alignment; orange warns where the projected line approaches/crosses the road boundary. This is visual guidance, not an automatic trajectory correction or a guarantee of a safe full straight.
- `FollowCamera.tsx` connects R3F to the render-only `camera/CameraRig.ts`. The rig follows interpolated car translation and heading, blends car/anchor compositions through entry and exit, and uses critically damped springs for position/look offsets. Perspective fitting computes the required distance before smoothing, with a car visibility margin; do not restore stepwise post-smoothing corrections, which caused camera oscillation at screen boundaries. Retain the outgoing hook until its framing weight fades away. Menu motion and crash framing are separate; retry resets framing and spring velocities together.

Pause freezes world effects. Reduced motion removes camera impulses, body exaggeration, tether vibration, and pulsing light changes while retaining readable state cues.

## Audio and UI

`audio/gameAudio.ts` preloads original WAV clips into reusable `expo-audio` players. Engine and tire loops vary with driving state. Discrete events trigger pooled cues. The real Play/Resume/input gesture unlocks web playback. Run resets stop previous sounds and invalidate pending playback requests. Audio initialization failure allows play to continue without sound. `GameFeedback.tsx` handles event sounds, native haptics, edge chatter cooldowns, and player disposal.

The WAV files under `assets/audio/` are generated by `scripts/generate-audio.py` using deterministic synthesis; they do not contain third-party recordings.

The HUD shows score, distance, chain, a compact animated speedometer, and pause. Upcoming-turn cues identify light/sweeping/sharp, left/right, and distance. Driving cues teach holding around an anchor, aiming down the exit, and releasing to travel straight; prompts only mention the dashed line when the exit guide is enabled. A held tether after a completed turn prompts release. Results show score, distance, Perfect turns, slingshots, and a crash explanation matched to the unassisted controls. Settings are session-only: sound, haptics, reduced motion, exit guide, and graphics quality. Exit guide starts off and retains the player's choice across retries within the session. It only controls the preview line; turn prompts, the release window, and reward rules remain independent.

## Performance and platform compatibility

Native DPR is capped at 1.5, dropping to 1 in Low. High enables a small directional shadow map; Low removes shadows, reduces scenery density, and halves particle/mark budgets. Auto degrades after three consecutive two-second samples below 45 FPS, including menu rendering. Physics, scores, geometry boundaries, and track seeds are identical across quality tiers.

Development builds log one frame sample per run after warmup. This is diagnostic data, not a claim that all devices reach 60 FPS. Measure release builds on target hardware when setting shipping budgets.

The initial physical test phone was a Samsung Galaxy A51 (`SM-A515F`), an older midrange device running an Expo development build. Improve avoidable work where practical—allocations, geometry rebuilds, draw calls, shadows, and resolution—but do not let deep optimization on this development configuration stall gameplay work. Release builds may perform differently; sustained 60 FPS has not been established on this phone.

Auto quality currently degrades for the session and does not automatically recover after a faster sample or a retry. Selecting High overrides it; a full app reload resets the performance store. Native antialiasing is disabled. Quality changes must remain decorative and must not alter collision checks, simulation frequency, reward eligibility, or course generation.

`components/webgpu/present-frame.ts` guards native presentation: shadow/offscreen renders can recurse into `renderer.render()`, but only the completed outer canvas frame may call `context.present()`. Presenting a shadow pass can otherwise produce an unconfigured-surface error.

`components/webgpu/native-shadows.ts` configures Android shadow compatibility before the first render. Three's [Adreno shadow workaround](https://github.com/mrdoob/three.js/pull/32548) detects Android through `navigator.userAgent`, but `react-native-wgpu` supplies `react-native`. The bridge disables hardware depth comparison at the backend so shaders, samplers, and bindings all select Three's manual comparison path. High retains its directional shadows; web and iOS are unaffected. Do not fix this by spoofing the global user agent or changing only `renderer.hasCompatibility()`.

On the attached Galaxy S23+ (`SM-S916U`), enabling that fallback also exposed a [Three compatibility-mode shader error](https://github.com/mrdoob/three.js/issues/33980): a depth load returning scalar `f32` received a vector `.x` suffix. The same helper corrects only comparison depth loads with that suffix, preserving ordinary depth/color loads and the backend's other capabilities. These adaptations use app-owned instance wrappers, not changes inside `node_modules`. Recheck them when upgrading Three or native WebGPU. Development startup logs report the selected shadow comparison path; fully reload the app after renderer initialization changes, since Fast Refresh can retain existing renderer resources.

`scene/registerThree.ts` registers all procedural JSX classes for native R3F. Keep the existing Metro mapping from Three to `three/webgpu` and the native R3F CommonJS resolution. WebGPU availability remains a platform requirement; no separate fallback renderer was added.

## Verification

`npm test` uses Node's test runner with TypeScript transpiled in memory. It covers:

- 100 seeded courses, each extended to 116 segments, across the difficulty range.
- Continuity, IDs, clearance, minimum approach lengths, and immutable existing segments.
- Equal outcomes at 30/60/120 render FPS and fractional distance scoring.
- No road steering, straight recentering, or residual pull after release; holding stays attached past a completed turn.
- Mixed turn categories throughout 100 seeds, including varied openings and same-direction combinations.
- No-input and permanent-hold strategies failing across 100 seeds; a deliberate test driver completing 150 seconds on each of 100 courses through maximum pace.
- Greater turn rate and a narrower release timing margin on sharp bends than light bends.
- Charged exits, early/late/uncharged/canceled/regrabbed releases, one reward per turn, and burst termination before the next approach.
- Crash-before-reward behavior, grading, chain reset, input interruption, countdown, frame stalls, and repeated run reset.
- Bounded pruning with valid active anchors and no duplicate turn scores.
- Centerline offsets and one native presentation per completed canvas frame.
- Android shadow capability selection, the real Three sampler builder and depth-load shader snippets, repeated setup, and preservation of other platforms/capabilities.
- Camera position/orientation continuity and car visibility across seeded turns at 30/60/120 render FPS in portrait and landscape, fixed-target convergence, pause, crash hold, and retry reset.

Also run TypeScript, lint, web and native exports, and a development build after native dependency changes. Device validation should cover portrait touch, landscape web, reduced motion, pause/background/foreground, rapid retry, sound toggles, and sustained frame pacing. Human learnability and release-build performance require real playtesting.

### Last completed verification

These are results from the September 12, 2026 implementation pass, not a guarantee for subsequent edits.

| Check | Result and limits |
| --- | --- |
| `npm test` | All 21 regression tests passed, including camera continuity/visibility, Android shadow compatibility, unassisted motion, turn variety, 100-seed playability probes, and equal simulated outcomes at 30/60/120 render FPS. The test driver is not part of the game. |
| `npm run typecheck`, `npm run lint`, `git diff --check` | Passed. |
| `npx expo export --platform all --output-dir dist` | Web, Android, and iOS production exports succeeded. No iOS device build or playtest was performed. |
| Android development build | Built and installed on the A51. Subsequent app logs showed no recurrence of the native WebGPU presentation error after the recursive-render fix. This is not release-performance certification. |
| Galaxy S23+ shadow correction | User confirmed that High-quality flickering stopped on the attached `SM-S916U`. The Android comparison fallback and scalar depth-load correction ran without shader/pipeline validation errors during the device smoke test; an Auto sample with shadows active measured about 50 FPS while playing. Android production export also passed. This is a development-build observation, not a sustained performance benchmark. |
| Camera smoothing correction | User confirmed smooth camera movement through turns on the S23+. Automated camera checks cover four seeded minute-long runs in three viewport shapes at 30/60/120 FPS, plus stationary convergence and lifecycle resets. A separate 100-seed, 100-second probe kept the car inside its safe framing bounds in all three shapes. A 390×844 browser smoke check rendered correctly with no captured errors. |
| Browser visual and interaction checks | During the original presentation pass, reviewed desktop, 390×844 phone, 320×568 compact phone, and 768×1024 tablet layouts. For the momentum revision, checked turn callouts, unassisted first-bend failure, crash guidance, pause/resume, and sharp-turn car/anchor framing at 390×844 with no captured browser errors. Deliberate hold/release timing and the exit preview still need human playtesting. Browser viewport emulation does not replace native touch testing. |

## Contributor workflow and safeguards

1. Reproduce handling changes on a fixed seed. From application code, `useGameStore.getState().startGame(42)` starts a repeatable course; the results screen's **Replay this road** reuses the current seed. For pure probes/tests, instantiate `new GameEngine(42)`, call `start(42)`, and supply explicit input timing. A seed reproduces the road, not the player's inputs.
2. Change gameplay in the engine and presentation in frame callbacks. Do not move simulation back into `Car.tsx`, restore automatic road-following/recentering, round accumulated score each frame, or write React state for every particle/wheel update.
3. Route new controls through input ownership. Cancellation must release with `allowReward = false`. Keep menu presses out of the driving input stream, and preserve explicit resume after backgrounding.
4. Build road, camera lookahead, and scenery from the shared path helpers. Preserve immutable visible segments, stable IDs, full approach lengths, and wheel-based asphalt checks. The starting road apron is a presentation detail, not an off-road recovery mechanic.
5. Reuse geometry and bounded pools. Dispose owned Three resources, clear transient state on `runId`, and retain `useVisibleTrack()` so hidden-tail generation does not rebuild visible geometry. Register new Three JSX classes in `scene/registerThree.ts` for native.
6. Keep native frame presentation guarded and canvas props stable. Do not call `context.present()` from recursive shadow/offscreen renders. Preserve Android shadow compatibility and apply it before shader/sampler creation. A native rendering change needs a full app reload and device smoke test in addition to a web preview.
7. Add meaningful regression coverage for changed mechanics, then run tests, TypeScript, lint, and the relevant exports. Record seed, platform, build type, quality, reduced-motion setting, and input sequence when reporting a bug.

### Remaining playtesting priorities

- Confirm that a new player understands holding and feathering within three attempts and can deliberately reproduce a charged slingshot exit. Tune guidance and handling from observations rather than assuming the automated controller represents a person.
- Exercise both turn directions on real portrait touch hardware, including secondary touches, interruption while holding, background/foreground, crash-time pause, and repeated retries. Confirm that cues, anchors, and road edges stay readable.
- Listen to loop transitions and event balance on phone speakers; check haptic strength, sound toggles, reduced motion, and cleanup across pause/retry. Loading and device-specific failures need further physical-device coverage.
- Measure sustained release-build frame pacing on the A51 and other representative devices before setting a shipping performance budget. Keep the current Auto/High/Low options while evaluating visual tradeoffs.

Progression systems, additional environments, and engine migration remain outside the agreed core-overhaul scope.
