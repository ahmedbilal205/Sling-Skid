# Sling Skid Project Guide

Contributor handoff updated October 18, 2026. This describes the core overhaul and the offline progression/game-feel update; the verification and remaining-work sections distinguish completed checks from device playtesting still needed.

## What the game is

Sling Skid is an endless one-touch arcade driver. A stylized police car travels through a seeded countryside course. Holding near a bend attaches a tether and turns the car around its anchor; releasing sends the car straight along its current heading. The road does not steer or recenter the car. A well-timed, charged release earns a slingshot burst after a safe exit. Crossing the asphalt edge with a wheel contact immediately ends the run.

The app remains Expo Router + React Native + React Three Fiber + Three/WebGPU + Zustand. `react-native-webgpu` provides the native canvas. The scenery combines Blender-made trees and buildings with procedural props and processed recorded sound effects. The car uses an articulated derivative of the original police GLB, edited in Blender; the original assets remain preserved. Legacy grass textures are not loaded.

Offline records, mastery chapters, cosmetics, saved settings, and optional practice are implemented. There is no economy, backend, daily challenge, daily goal, streak, or extra driving button.

The current direction is mobile-first portrait play, with landscape web support, warm countryside scenery, and one-touch hold/release controls. Following player feedback, automatic road-following was removed and all run stages now mix light bends, sweepers, and sharp bends. Preserve player-controlled trajectory, strict off-road failure, and precision-based rewards when tuning. The handling values and presentation still need human playtesting before being treated as final.

## Entry points and commands

Unless a repository-root path is given, component paths below are relative to `components/sling-skid/`. Start with [README.md](README.md) for setup and controls. Dependency versions and scripts are defined in [package.json](package.json); the current stack uses Expo SDK 58, React Native 0.88.0, React 19.3.0, and Three 0.186.1.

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
npm run audio:build # Python setup: art/audio/README.md
```

Native needs a development build, not Expo Go. Adding `expo-audio` requires a new native build. The app config disables recording permissions and explicitly blocks Android `RECORD_AUDIO`; playback does not request microphone access. For the connected Samsung A51, the working Expo device selector was `SM_A515F`; its adb serial was not accepted by that CLI invocation. Use the device name reported by Expo when selecting a device.

For subsequent JavaScript-only work with an installed development build, run `npx expo start --dev-client`. To validate all production bundles, run `npx expo export --platform all --output-dir dist`. An export validates bundling; it does not build, install, or benchmark a native release app.

`android/`, `ios/`, `.expo/`, and `dist/` are ignored/generated directories. Keep native configuration changes in `app.json` or config plugins so they survive regeneration. The unused `expo-three` dependency was removed; rendering uses the existing WebGPU bridge directly.

Native dependencies follow Expo SDK 58’s supported set: Reanimated 4.7.1, Worklets 0.13.0, Gesture Handler 3.3, Screens 4.30, and Safe Area Context 5.10.1. The native bridge is `react-native-webgpu` 0.16.1, with its Expo config plugin enabled. React Three Fiber is 9.8.2. Router imports use `expo-router/react-navigation` and `expo-router/js-tabs`; direct React Navigation dependencies were removed as required by Router 56+. React Native’s removed `absoluteFillObject` was replaced with `absoluteFill`, unspecified color schemes use the light palette, and icon mappings retain only string SF Symbol names.

WebGPU uses `AHardwareBuffer` APIs introduced in Android 8.0, so `expo-build-properties` sets `android.minSdkVersion` to 26 in app.json. The WebGPU config plugin also enforces this minimum and disables Metal API Validation for iOS simulator debug builds. Node.js 22.13+, Java 17, and Android compile SDK 37 are required for the Android toolchain; native iOS builds require Xcode 26.4+ and target iOS 16.4+. TypeScript remains on 6.0.3 and ESLint on 9.39.5 to satisfy the current Expo lint plugins. WebGPU globals are explicit through `@webgpu/types` and `types/webgpu.d.ts`. Rendering tests use Three 0.186’s sampler binding API and snapshot GPU descriptors during each call because Three resets them afterward. Components that mutate Three-owned GPU objects have a local compiler opt-out and a documented immutability-rule exception; the rest of the Expo lint rules stay enabled. Animated values use lazy state initialization, frame callbacks receive committed hook callbacks, and browser hydration uses `useSyncExternalStore`.

### Where to make changes

| Area | Primary files |
| --- | --- |
| Simulation, collisions, turn completion, reset | `store/gameEngine.ts`, `store/types.ts` |
| React actions and snapshot publication | `store/gameStore.ts`, `store/useThrottledGameSnapshot.ts` |
| Shared handling, scoring, camera constants | `store/constants.ts` |
| Course generation and shared geometry math | `track/trackGenerator.ts`, `track/roadMath.ts`, `track/centerline.ts` |
| Scene timing, readiness, quality, events | `scene/GameLoop.tsx`, `scene/presentationStore.ts`, `scene/quality.ts`, `scene/useGameEvents.ts` |
| Tree library and placement | `track/Trees.tsx`, `track/treeLibrary.ts`, `track/treePlacement.ts`, `track/loadTreeAsset.ts` / `.web.ts`; repository-root `art/environment/` |
| Building library and placement | `track/Buildings.tsx`, `track/buildingLibrary.ts`, `track/buildingPlacement.ts`, `track/loadBuildingAsset.ts` / `.web.ts`; repository-root `art/environment/BUILDINGS.md` |
| Vehicle asset and rig | `car/loadCarAsset.ts` / `.web.ts`, `car/carRig.ts`; repository-root `art/car/` |
| Vehicle and transient effects | `car/Car.tsx`, `car/Tether.tsx`, `car/TireMarks.tsx`, `car/SlingParticles.tsx`, `car/ExitGuide.tsx` |
| Sling hardware and cable | `track/anchorRig.ts`, `track/loadAnchorAsset.ts` / `.web.ts`, `track/slingClearance.ts`, `car/towCable.ts`; repository-root `art/sling/README.md` |
| Road, scenery, anchors, camera | `track/TrackMesh.tsx`, `track/Environment.tsx`, `track/AnchorNode.tsx`, `camera/FollowCamera.tsx` |
| Touch, keyboard, lifecycle | `useGameInput.ts`, `SlingSkidGame.native.tsx`, `SlingSkidGame.web.tsx` |
| Menus, HUD, guidance, results | `ui/` |
| Sound and haptics | `audio/AudioController.ts`, platform `audioBackend` files, `audio/gameAudio.ts`, `audio/GameFeedback.tsx` |
| Native canvas and presentation | Repository-root `components/webgpu/webgpu-fiber-canvas.tsx`, `components/webgpu/present-frame.ts` |
| Regression tests and audio processing | `scripts/test-game.cjs`, `scripts/test-audio.cjs`, `scripts/build-audio.py`, `art/audio/` |

## Runtime architecture

### Pure simulation

`store/gameEngine.ts` exports `GameEngine`, a renderer-independent deterministic simulation. It imports no React, React Native, Three, audio, or haptics APIs. Tests instantiate isolated engines directly.

`store/gameStore.ts` owns the production engine and exposes its actions to React. The runtime is mutable inside the engine; Zustand receives snapshots with cloned mutable leaves. Normal HUD values publish at about 10 Hz. Phase transitions, run resets, track changes, gameplay events, and release-alignment cue changes publish immediately.

Read `getGameRuntimeState()` inside render callbacks. Read `getGameRenderPose()` for interpolated car placement. Use Zustand selectors for UI. `useThrottledGameSnapshot()` updates critical phase/run changes immediately while coalescing numeric updates.

`scene/GameLoop.tsx` advances the engine before other R3F callbacks (`useFrame` priority -100). `Car.tsx` only renders; it never owns simulation timing. Simulation steps at 1/60 second, with at most five catch-up steps per rendered frame. Excess time from a long stall is discarded. Rendering interpolates the previous/current car pose. Background time never advances an active run.

### Phases

- `menu`: a procedural road and idling police car; Play becomes available after a rendered frame with car, tree, and building assets ready. Asset failures show a visible loading error.
- `playing`: driving, scoring, and input active.
- `paused`: input cleared and simulation frozen. Explicit resume runs a 1.5-second countdown without moving the car.
- `crashing`: scoring and input already stopped; a 0.8-second visual skid/spin plays.
- `gameOver`: results remain over the crash location; retry uses a new seed or the current seed. Final score counting never blocks retry.
- `practiceComplete`: the finite practice road is frozen, with either lesson completion or a retry explanation. Practice crash results appear during `crashing`, allowing an immediate lesson retry.

Pausing during a crash preserves that phase for resumption. Starting a run resets all gameplay state, advances `runId`, and retains the loaded player settings.

### Actions and events

Public store actions: `startGame(seed?)`, `startPractice(lessonId?)`, `triggerSling()`, `releaseSling(allowReward?)`, `pauseGame()`, `resumeGame()`, `returnToMenu()`, `endGame()`, and `setSettings(patch)`.

Gameplay events have a monotonically increasing ID, run ID, simulation time, and world position. Event types are `start`, `attach`, `release`, `charged`, `releaseReady`, `turn`, `burst`, `crash`, `closeCall`, and `practiceComplete`; turn/crash events carry their result/cause, close calls carry turn ID/points, and practice completion carries lesson ID/success. Charge/readiness carry stable turn IDs; release carries tension and whether it was canceled. Charge fires once after 0.35 seconds of sufficient tension in the bend. Readiness fires once on entering the existing cyan alignment state, and does not promise a burst. The engine retains the latest 32 events. `scene/useGameEvents.ts` reads them directly at frame priority -20, after simulation, with a cursor per mounted consumer. This avoids depending on throttled UI snapshots for transient cues. The queue is bounded, not a persistent event log; remounting a consumer creates a new cursor, so keep effect consumers mounted across ordinary quality and phase changes.

Use `runId` to clear visual pools, input ownership, and pending audio on a new run. Segment array indices change during pruning; use segment IDs for turn identity and duplicate-score protection. `endGame()` triggers the crash phase rather than jumping straight to results.

## Handling and scoring

The simulation integrates world position and heading. With no active held tether, angular velocity is zero: approaching a curve does not turn the car, and straights do not recenter it. Release removes turning force immediately even while the visual tension fades. Pace accelerates independently of steering.

While held, the anchor applies a centripetal turn rate based on speed and actual distance to the anchor. Radial damping aligns motion around that anchor only while held; it does not use the road centerline or exit tangent to steer. Grip builds from an immediate initial response to full tension. Angular-rate and lateral-acceleration caps bound handling. Above the former 32 m/s pace ceiling, these limits scale with speed and speed squared respectively, preserving the achievable turning radius as pace increases. Tight bends need more turning force; broad bends have a wider angular alignment interval, but their short sweep can still make overholding difficult to avoid. Bend labels describe shape, not a guaranteed difficulty ranking.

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

Shared gameplay and camera tuning lives in `store/constants.ts`; `store/speedProgression.ts` defines the time/distance curve. Road dimensions are meters, speed is meters per second, time is simulation seconds, and angles are radians; the speedometer converts to km/h. The common wheel contact footprint is 1.44 meters wide by 2.04 meters long. Starting pace remains 14 m/s (50.4 km/h), rising linearly through 74 km/h at 15 seconds, 98 at 60 seconds, and 115 at 82 seconds of active play. After 82 seconds there is no speed ceiling: pace in km/h is `115 + 60 * log(1 + (t - 82) / 120)`. Acceleration begins at 0.5 km/h per second and halves over the next two minutes, then continues declining while speed grows. Approximate pace is 132 km/h at two minutes, 177 at five minutes, and 215 at ten minutes. Pauses/countdowns freeze progression, retry resets it, and bursts remain a separate temporary multiplier. The opening straight is 28 meters, keeping retries brisk.

The release window still covers the last 20% of an arc. `releaseReady` is a separate presentation cue: heading is within three degrees of the exit tangent while inside that window. It turns the prompt/preview cyan and is published immediately. This cue does not steer the car or change the 12-degree burst eligibility rule.

Some implementation values remain local: turn radius/sweep ranges are in `trackGenerator.ts`, while the burst taper and multiplier ceiling are in `gameEngine.ts`. Keep tests in sync with intended behavior, not incidental implementation details. Grades use velocity alignment at the exit, not the car's animated body yaw. Perfect/Good increment the chain before calculating the reward: the first qualifying turn uses 2x, and Weak resets to 1x before its reward.

## Track and geometry

`track/trackGenerator.ts` generates stable-ID straight and arc segments with absolute `startS` distances. `store/random.ts` supplies a per-segment seeded stream. Decorative randomness uses a separate seed and cannot change the course.

Courses use seeded, shuffled three-turn groups containing one light bend, one sweeper, and one sharp bend. This mix applies throughout the run; there is no progression from only gentle turns to only tight ones. Random direction choices permit both alternating and same-direction combinations, subject to forward-heading safety limits. Expected speed derives from planned route distance by inverting the integral of the shared pace curve, making generation independent of rendering and player drift. Approach spacing continues growing beyond the former speed ceiling. Changed spacing changes seeded road coordinates, so compare courses using both seed and code revision.

`BEND_PROFILES` defines starting ranges: light radius 44–56 m and sweep 0.4–0.62 rad; sweeper 32–40 m and 0.75–1.1 rad; sharp 20–26 m and 1.05–1.65 rad. Sweeps are limited to keep headings within ±1.1 rad; validation retries may slightly increase radius. Recovery straights vary in length, with extra room after sharp bends. Rising pace increases pressure while the range of turn shapes stays mixed.

Straights reserve the six-meter control lead plus at least one second of readable approach at expected speed, including the burst allowance. Every sixth bend reserves at least two seconds. A carried `bendCount` makes this rhythm stable through pruning and bounded fallback straights; it never depends on player performance. Generation checks nonadjacent clearance with cached samples and a broad X-axis rejection. Candidate retries are bounded; the fallback is a full-length forward straight, never a microscopic segment or a rewrite of visible track. Seeds now produce different courses than the earlier generator, so include the code revision when comparing old bug reports.

The runtime adds at most one hidden segment per simulation step, keeps 16 ahead, and prunes behind even while input is held. Road and scenery render a shorter horizon. Their shared visible-track selector preserves geometry and instance buffers when only the hidden tail changes. IDs and absolute path distances survive pruning.

`track/roadMath.ts` provides pure segment poses, shared samples, analytic point-to-segment distance, and road checks. `track/centerline.ts` provides the Three-vector path helpers; segment offsets correctly reference shared endpoints.

## Visual presentation

- `TrackMesh.tsx` / `roadGeometry.ts`: continuous indexed shoulder, asphalt, and edge ribbons; vertex color variation; instanced dashes; a charged cyan release strip. Road bands and the release strip reuse fixed geometry/attribute buffers, updating the active draw range and bounds as the horizon moves. The initial rendered apron extends behind the parked car.
- `Environment.tsx`: pooled, deterministically placed trees, bushes, rocks, ground patches, fences, chevrons, and houses. The six Blender tree variants render through `Trees.tsx`, and six building variants through `Buildings.tsx`; smaller props retain procedural geometry. Decoration stays clear of road and anchors. Broad surfaces use Lambert shading to control mobile GPU cost. Low keeps stable subsets of the High placements.
- `Car.tsx`: the original textured police car, articulated in Blender, with independent wheels/steering, suspension, body drift, lightbar, contact shadow, and short burst trail. Local +Z is forward. One frame callback updates the whole rig; retries reset its pose without reloading or reallocating the model.
- `AnchorNode.tsx` / `anchorRig.ts`: three reusable Blender-made winch stations for the active, upcoming, and last completed turns. Shared base/head geometry, bolted foundations, swiveling docking eyes, mechanical rebound, an instanced charge gauge and restrained ground brackets/ripples. Keep the slots mounted across turns and retries; keying meshes by each new segment ID accumulates shadow-render references in Three r183.
- `Tether.tsx` / `towCable.ts`: one camera-facing ribbon with dark edges and gold/cream braid, attachment extension, sag, tension vibration and release recoil. It follows both animated sockets and carries a separate metal clasp. Width remains readable as the camera pulls back, with a world-size cap.
- `TireMarks.tsx`: distance-spaced paired marks above the asphalt; bounded pool, fade/shrink, and run reset.
- Particle and tire-mark instance colors are allocated before the first WebGPU material compilation, so initially empty pools render their intended colors when effects begin. Tire-mark RGB values are linear-space dark rubber tones.
- `SlingParticles.tsx`: pooled smoke, edge dust, attachment sparks, burst particles, and crash debris. Effects never consume track randomness.
- `ExitGuide.tsx`: optional seven-dash preview of straight released motion during the latter part of a turn and its correction zone. `settings.exitGuide` defaults to `false`; the pause menu's **Exit guide** switch enables it. `GameScene` mounts the component when enabled or in practice (without overwriting the saved preference), avoiding its geometry and per-frame projection work otherwise. Cyan indicates exit alignment; orange warns where the projected line approaches/crosses the road boundary. This is visual guidance, not an automatic trajectory correction or a guarantee of a safe full straight.
- `FollowCamera.tsx` connects R3F to the render-only `camera/CameraRig.ts`. The rig follows interpolated car translation and heading, blends car/anchor compositions through entry and exit, and uses critically damped springs for position/look offsets. Perspective fitting computes the required distance before smoothing, with a car visibility margin; do not restore stepwise post-smoothing corrections, which caused camera oscillation at screen boundaries. Retain the outgoing hook until its framing weight fades away. Menu motion and crash framing are separate; retry resets framing and spring velocities together.

Pause freezes world effects. Reduced motion removes camera impulses, body exaggeration, tether vibration, and pulsing light changes while retaining readable state cues.

### Sling station asset

`assets/models/sling_station.glb` contains `Anchor_Base`, `Anchor_Head` and `Grapple_Clasp`: about 149 KiB / 2,068 triangles, three primitives and one vertex-color material with no textures. The editable Blender project and reproducible builder are documented in [art/sling/README.md](art/sling/README.md). Export all hardware at identity before arranging the Blender display. The docking-eye coordinate `[0, 1.63, 1.025]` is stored on the head and matched by `ANCHOR_SOCKET`; the clasp points along local +Z.

`anchorRig.ts` retains three slots and one 24-instance gauge across turns, retries and quality changes. Register the library's sockets only after an uncanceled load; its idempotent teardown owns the geometry/materials and the clasp even when Tether reparents it. Keep AnchorNodes and Car before Tether in frame order so both socket world transforms are current. Play readiness includes the station and surfaces loading errors.

Amber gauge segments show accumulated high-tension charge. Cyan requires full charge plus the real release-ready alignment/window, or a verified slingshot completion. Attachment/release sparks come from the physical sockets. Reduced motion disables rebound, glints, vibration and ripples, and Low removes station shadows; neither hides essential feedback. The 80-sample cable updates persistent position/color buffers (474 triangles), never simulation state.

`slingClearance.ts` reserves the fan swept between car and anchor, including approach/regrab margins. Tree canopies, building footprints and small props stay outside it, preventing the rope from passing through scenery. This helper is decorative only and must not alter road generation or handling.

### Original car asset and Blender workflow

`assets/models/police_car.rigged.glb` is the production car on native and web: about 327 KiB, 4,418 triangles, 12 mesh objects / 15 material primitives, and one original 2048×2048 atlas. It preserves the original silhouette, police lettering, stripes, alloy wheels, mirrors, and push bar. Added details include separately emissive lightbar lenses, head/tail illumination in the original body’s lamp surfaces, a roof ID, antenna, and rear tow ring. No skinned mesh, animation mixer, external model service, or extra native dependency is needed.

The editable derivative is `art/car/police-car-rigged.blend`. `art/car/police-car-original.blend` is the untouched scene backup; the original web/native GLBs and texture are also unchanged. See [art/car/README.md](art/car/README.md) for regeneration, MCP setup, and rig conventions. Rebuilding replaces the generated derivative and GLB, so save manual art edits separately first.

`car/carRig.ts` binds named pivots once. `BodyPivot` retains its 0.3-unit rest height; body yaw/roll/suspension are additive visual motion. `Steer_FL/FR` rotate around Y; `Wheel_FL/FR/RL/RR` spin around X. The wheel pivots sit at X ±0.72, Z ±1.02, matching existing physics; wheel radius is about 0.278. `TetherSocket` is a body child, and `Tether.tsx` reads its world position so the rope follows the animated tow ring. The headlights and taillights are material regions within `Bodywork`, preserving the original contoured lens geometry and atlas detail; do not add overlapping lamp boxes. Keep Car before Tether in the scene's frame subscription order. None of these visual transforms may change collision or steering calculations.

The native loader reads the GLB and bundled JPEG with Expo FileSystem, then passes encoded JPEG bytes directly to `react-native-webgpu` 0.10’s `createImageBitmap`. Its GLTFLoader texture plugin avoids browser Blob/object-URL construction. Web uses standard GLTFLoader embedded-image loading. The native upload adapter still omits an explicit false flip flag to preserve the established pixel orientation; the old RN-WGPU 0.4.2 optional-bool bug is fixed in the current bridge. The embedded and native JPEG bytes are checked for equality in tests. Reload the native app fully after changing the bridge or texture path. The car owns its loaded resources for the entire mounted scene; teardown disposes unique geometries/materials/textures and closes decoded images where supported. Do not key the car by run ID or quality.

For the native JPEG, create a separate `Asset` from the resolved name/type/hash/URI before calling `downloadAsync()`. On Android release, `Asset.fromModule()` marks drawable resource names as already downloaded for React Native Image, so calling `downloadAsync()` on that shared instance does not extract a file. Passing the bare resource name to FileSystem fails with `URI is not absolute`. The separate instance invokes Expo's native resource-to-cache extraction and retains hash-based cache reuse without changing shared image metadata. Debug uses Metro URLs and does not exercise this Android packaging path. The regression test runs the installed Expo Asset implementation with native I/O doubles for Android release/debug and bundled iOS assets.

### Blender tree library

`assets/models/countryside_trees.glb` contains six original tree variants: meadow oak, silver birch, Lombardy poplar, Scots pine, young oak, and orchard tree. Branching trunks, root flares, irregular crowns, bark colors, and occasional fruit replace the former single-crown trees. The library is approximately 305 KiB with 3,216 triangles total, six meshes / six material primitives, vertex colors, and no textures or alpha foliage. See [art/environment/README.md](art/environment/README.md) for editable sources, the build script, and export conventions.

`track/treePlacement.ts` has a separate seeded decorative stream, regional species preferences, per-tree size/rotation/tint/wind phase, and conservative canopy clearance from roads, anchors, and houses. All random properties are chosen before candidate rejection. Tall trees get extra setback for the camera sightline. Retained trees preserve their transforms when quality changes; decorative seeds never affect the course or physics.

`track/treeLibrary.ts` binds six persistent instanced meshes, each with 96 slots and stable matrix/color/phase buffers. One shared Lambert node material applies a small height-weighted GPU sway; trunks stay grounded. Pause freezes time, reduced motion disables sway, and Low also disables sway and tree shadows. `Trees.tsx` loads once per mounted scene, updates instance buffers only when placements/quality change, and disposes every owned resource once on teardown. Do not remount pools on retry, quality changes, or segment transitions. Both loaders parse the same GLB; native uses Expo FileSystem with no image decoding. Play waits for tree readiness, and asset failures produce a visible error.

### Blender building library

`assets/models/countryside_buildings.glb` supplies a cottage, farmhouse, red barn with silo, village shop, stone workshop, and windmill. They have distinct rooflines and painted doors/windows, with porches, shutters, striped awnings, trim, planters, and farm details. The windmill has a separate sail mesh. The whole set is about 362 KiB / 4,760 triangles, seven material primitives and one vertex-color material, with no textures or transparent glass. Editable source and rebuild instructions are in [art/environment/BUILDINGS.md](art/environment/BUILDINGS.md).

`track/buildingPlacement.ts` chooses roadside plots from a separate decorative seed stream, favors different building types by region, and points fronts toward the road. The opening includes a cottage; windmills appear occasionally. Every placement is checked against road/anchor clearance and neighboring building footprints, including roof/silo/sail overhangs and extra setback for tall silhouettes. Trees use each building's radius rather than a fixed house distance; bushes and rocks also avoid the footprint. Low retains a stable subset without moving its buildings or surrounding vegetation.

`track/buildingLibrary.ts` owns seven persistent instanced pools, with 24 slots each, shared Lambert shading, and preallocated color/matrix buffers. All windmill sails share one pool; cached base transforms and scratch matrices rotate them about the glTF hub `[0, 5.25, 1.97]`. Body geometry never moves with the sails. Pause, Low and reduced motion retain the current sail pose. Retries reuse the loaded asset and buffers. Preserve centered sail geometry and full-rotation culling bounds, and do not key building pools by segment/run/quality. Both platform loaders use the same GLB, and menu readiness includes buildings.

## Audio and UI

The 29-clip bank contains downloaded recordings and **Breath by Holizna** (CC0), 4,771,354 bytes shipped. Original NOX/Kenney/spring sources are retained; a newly downloaded Tom Haigh/qubodup tire loop supplies longer rubber textures. Source pages, originals, checksums and editing recipes live under `art/audio/`; only processed files in `assets/audio/` enter Metro. Read [processing and mixing rules](art/audio/README.md) and [credits](art/audio/CREDITS.md). `npm run audio:build` processes licensed recordings and does not synthesize music.

`audio/AudioController.ts` owns sound policy outside React and the simulation. Tires transition through rolling, bite, sustained scrub and grip recovery. Audio-only cornering load and road-relative slide come from existing `turnRate`, `speed` and `lateralVelocity`; these do not represent a new physical wheel-slip model. Strong squeal requires sustained stress. Tire playback also requires an engaged sling inside the current road arc; release or crossing onto a straight immediately clears the tire loops/cues and accumulated intensity. Approach/exit control zones and residual lateral velocity cannot extend playback. Boundary transitions bypass the 30 Hz mix throttle. Adjacent engine layers crossfade with speed, cable creaks follow tension, and countryside ambience plays only in menus/results. Good/Weak turns have no jingle; ordinary Perfect gets a small mechanical flourish, and confirmed slingshots receive the coordinated musical/engine payoff.

Six logical groups keep music, engine/road, tires, sling/feedback, crash and UI independent. Sustained skid lowers music by up to 9 dB; timing cues briefly make room in music/tires. The strongest request per group wins. Fixed calibrated master gain replaces amplitude-sum volume riding. Crashes carry the incoming tire/engine sounds into a short fade and add a body hit/rattle, with only a contextual 0–4 dB music dip. Music is never forcibly cut for impact.

Music tempo maps `paceSpeed` from the initial speed to the separate `AUDIO_REFERENCE_SPEED` of 32 m/s onto 110–124 BPM, using two-second smoothing and a 2 BPM/s change limit. Music/engine audio normalization remains capped independently of the now-uncapped gameplay speed. Bursts do not jerk the tempo. Crash holds tempo, results ease toward 110, retries preserve phrase position and ease toward the new pace, and pause/background freezes playback. Native reuses expo-audio players with pitch correction for music. Web effects use decoded Web Audio buffers; two music-only media players use `preservesPitch` and feed the music gain group. Explicit phrase boundaries and an outgoing tail preserve complete bars at every tempo. Lifecycle tokens guard seeks/play promises; native music transitions compensate seek latency.

Run, pause, mute, background and disposal cancel pending effects. Late events are discarded; charge/alignment remain deduplicated per run/turn; six effect voices and reusable music players bound resources. Audio mixing updates up to 30 Hz; backends maintain music transitions separately. First browser playback requires a real gesture. Haptics retain their independent setting.

Sound & music is reachable from start and pause, with master mute, Effects (0.8 default), Music (0.35 default), and accessible source credits. Development builds include a 48-second audio-only storyboard, group/BPM/tire diagnostics, individual cues and seed-42/7 ten-minute input replays through the real simulation. The storyboard uses the same controller/backend with isolated event state and never changes gameplay. Production controls omit these tools. Offline full-mix renders compare assets at fixed tempos; they do not establish live tempo-transition quality or speaker latency.

The HUD shows score, distance, chain, a compact animated speedometer, and pause. Upcoming-turn cues identify light/sweeping/sharp, left/right, and distance. Driving cues teach holding around an anchor, aiming down the exit, and releasing to travel straight; prompts only mention the dashed line when the exit guide is enabled. A held tether after a completed turn prompts release. Results show score, distance, Perfect turns, slingshots, and a crash explanation matched to the unassisted controls. Settings are persisted: master sound, independent effects/music enable switches and volumes, haptics, reduced motion preference, exit guide, and graphics quality. System reduced motion takes precedence without overwriting the saved preference. Exit guide starts off and retains the player's choice across app restarts. It only controls the preview line; turn prompts, the release window, and reward rules remain independent.

The root layout uses `hooks/use-keep-screen-awake.native.ts` with [Expo KeepAwake for SDK 57](https://docs.expo.dev/versions/v57.0.0/sdk/keep-awake/). The native app prevents idle screen sleep while visible, including menu, play, pause, and results. It does not change the device timeout setting, block the power button, or keep other apps awake. The web hook is a no-op. `expo-keep-awake` remains an explicit dependency and is aligned with SDK 57.

## Offline progression and practice — October 18, 2026

`profile/ProgressService.ts` consumes authoritative counters after engine advancement and before UI publication. It never depends on the 32-event presentation queue. Runs finalize once on entering the crash phase or voluntarily restarting/returning to the menu. Pausing/backgrounding does not finalize a run. Turn checkpoints save earned records and cumulative counters; finalization also captures remaining distance/score. Records use whole displayed points/meters.

`profile/profileStore.ts` owns the UI snapshot and hydration. `ProfilePersistence` has one writer and a replaceable pending snapshot. Native storage uses the installed Expo FileSystem asynchronous legacy API, writing a temporary file before replacing the main JSON and preserving the previous valid JSON as a backup. Web uses `sling-skid.profile.v1` in local storage. Invalid/missing data falls back safely, early changes merge into a late-loaded profile, and storage errors leave the session playable with a note in Progress & Garage. Saves happen at completed turns, goal completion, run finalization, settings changes and cosmetic selection, never every frame. No live run is resumed from disk.

Three chapters unlock in order. Find your line requires 5 Good/Perfect turns, a 3-turn chain and 500 m in one run; Build momentum requires 10 Perfect turns, a 5-turn chain and one slingshot; Sling specialist requires 20 Perfect turns in one run, an 8-turn chain and 5 slingshots. Cumulative counters start when their chapter activates. Single-run goals use that run's totals/best chain, never totals accumulated across separate runs. Rewards are Meadow trim, Sunset trim and a woven cable. Unlocks derive from completed chapters. `carCosmetics.ts` changes only untextured Graphite_Trim; livery, lamps, wheel geometry and atlas remain intact. The cable reuses its buffers and preserves amber charge/cyan alignment in both appearances.

`track/practiceRoad.ts` defines three fixed roads, each with a left and right bend. Base pace stays 14 m/s; the normal temporary slingshot burst remains available. The first lesson accepts a deliberate release at or just after the safe bend exit, the second requires two Good/Perfect turns, and the third requires both bends plus at least one earned slingshot. Normal wheel collision and steering are shared. The road ends 14 m into its final straight. Failed objectives show retry rather than granting a checkpoint. Practice saves lesson completion only: no bests, lifetime counts or mastery. Retry preserves the selected lesson; completion offers the next lesson and normal play.

Close calls use minimum clearance across all four wheels against the same neighboring road union as collision. Staying at positive clearance below 0.25 m for 0.1 s arms recovery; reaching at least 0.75 m clearance for 0.2 s awards 20 flat points once per turn. Recovery may finish on the following straight, but a new bend replaces pending state. Cancellation/pause clears pending recovery, and collision always wins before score. Grades, multipliers and physics are unchanged.

`ui/feedbackPolicy.ts` gives danger/release instructions priority over one reward popup, then personal-best and objective notices. Teaching follows demonstrated hold/release, alignment and charge skills. The previous best is captured at run start, with one approaching-best and one new-best notice. Results show a 600 ms score count-up, best/improvement, goals and actionable crash advice; Retry is immediately enabled. Main-menu return is available from pause/results. New panels scroll inside safe areas on compact screens.

The feedback update reuses licensed recordings for close-call, personal-best, chapter and results cues; no audio was synthesized and no new asset dependency was added. Mechanical variations span ±5%, successful chain accents rise by at most four semitones, and sustained high chains add a small smoothed music-level lift. Critical timing pitches remain fixed. Haptics coalesce to the strongest event with a cooldown. Camera crash impulses are capped and speed-scaled; reduced motion suppresses them. iOS now respects the silent switch, while Android retains the repaired media-volume policy.

### Verification and remaining acceptance

All **118 tests**, TypeScript, lint, diff checks and web/Android/iOS production exports pass. New regressions cover edge thresholds/collision precedence, six-bend spacing, practice with actual hold/release inputs at 30/60/120 FPS, hydration/backup/failed writes, rapid retries, chapter eligibility, cosmetic isolation, feedback/haptic priority, independent sound switches and iOS silent policy. Existing 100-seed and long-run engine/resource checks remain in the suite.

Browser checks verified start, practice failure/retry, normal retry/pause, saved bests and saved independent audio toggles across reload, plus 320×568, 390×844, 768×1024 and landscape layouts. The exported production build loaded its assets, omitted developer audio controls, and passed start/pause, reduced-motion and quality controls, Escape closing an audio dialog while leaving the run paused, the resume countdown, and results with immediately available retry. Quality cycling exposed a disposed-shadow-map error in Three. Keeping the directional light’s shadow node/map mounted, hiding its intensity and skipping shadow updates in Low fixed the reproduced failure. The final production build passed repeated High/Low/Auto transitions and a cold reload with Low saved, with no new browser errors. React Native Web emitted its animated-native-driver fallback warning when fading modals. These are browser checks, not native-touch or listening sign-off. No Android device was attached (`adb devices -l` was empty), and only Xcode Command Line Tools are installed. Full native reload, A51/S23+/iOS release performance, physical silent-switch behavior, phone/headphone listening, acoustic latency, and first-time-player acceptance remain unverified. Keep the existing handling constants until human playtesting supports a change.

## Performance and platform compatibility

Native DPR is capped at 1.5, dropping to 1 in Low. High renders a small directional shadow map; Low hides shadows, skips the shadow render pass, reduces scenery density, and halves particle/mark budgets. Keep the light’s `castShadow` and renderer shadow support enabled across quality changes: toggling the light flag can dispose a Three shadow node still used by cached render objects. Low retains the bounded 512px map and uses zero shadow intensity with `autoUpdate` disabled. Auto degrades after three consecutive two-second samples below 45 FPS, including menu rendering. Physics, scores, geometry boundaries, and track seeds are identical across quality tiers.

Development builds log an initial frame sample after warmup, then every 30 rendered seconds during play. Samples include run ID, simulated time, turns, retained segments, geometries, and textures so long-run growth is visible. Geometry/texture counts are resource counts, not RAM byte measurements. This is diagnostic data, not a claim that all devices reach 60 FPS. Measure release builds on target hardware when setting shipping budgets.

The initial physical test phone was a Samsung Galaxy A51 (`SM-A515F`), an older midrange device running an Expo development build. Improve avoidable work where practical—allocations, geometry rebuilds, draw calls, shadows, and resolution—but do not let deep optimization on this development configuration stall gameplay work. Release builds may perform differently; sustained 60 FPS has not been established on this phone.

Auto quality currently degrades for the session and does not automatically recover after a faster sample or a retry. Selecting High overrides it; a full app reload resets the performance store. Native antialiasing is disabled. Quality changes must remain decorative and must not alter collision checks, simulation frequency, reward eligibility, or course generation.

`components/webgpu/present-frame.ts` guards native presentation: shadow/offscreen renders can recurse into `renderer.render()`, but only the completed outer canvas frame may call `context.present()`. Presenting a shadow pass can otherwise produce an unconfigured-surface error.

`components/webgpu/native-shadows.ts` configures Android shadow compatibility before the first render. Three's [Adreno shadow workaround](https://github.com/mrdoob/three.js/pull/32548) detects Android through `navigator.userAgent`, but the native WebGPU bridge supplies `react-native`. The bridge disables hardware depth comparison at the backend so shaders, samplers, and bindings all select Three's manual comparison path. High retains its directional shadows; web and iOS are unaffected. Do not fix this by spoofing the global user agent or changing only `renderer.hasCompatibility()`.

On the attached Galaxy S23+ (`SM-S916U`), enabling that fallback also exposed a [Three compatibility-mode shader error](https://github.com/mrdoob/three.js/issues/33980): a depth load returning scalar `f32` received a vector `.x` suffix. The same helper corrects only comparison depth loads with that suffix, preserving ordinary depth/color loads and the backend's other capabilities. These adaptations use app-owned instance wrappers, not changes inside `node_modules`. Recheck them when upgrading Three or native WebGPU. Development startup logs report the selected shadow comparison path; fully reload the app after renderer initialization changes, since Fast Refresh can retain existing renderer resources.

`scene/registerThree.ts` registers all procedural JSX classes for native R3F. Keep the existing Metro mapping from Three to `three/webgpu` and the native R3F CommonJS resolution. WebGPU availability remains a platform requirement; no separate fallback renderer was added.

### Android release startup correction — September 13, 2026

Reproduced the reported first-launch error on the attached Galaxy A51 (`SM_A515F`, Android 13) with the existing release APK: `Car asset failed`, caused by FileSystem rejecting the JPEG's bare drawable name with `URI is not absolute`. The screen's shared heading was “The road couldn’t load”; its smaller message identified the car. The native atlas extraction change described above fixes that release-specific path.

All 41 tests, TypeScript, lint, diff checks, the arm64 Android release APK build, and the iOS production export passed. Installed the patched release APK on the A51 and verified the textured car/road/menu, starting a run through normal off-road results, and a second cold process launch using the cached asset. Both patched processes had no captured ReactNativeJS, AndroidRuntime, Dawn, or WebGPU errors. The patched release remains installed on the phone. This is startup and short gameplay verification, not a sustained performance benchmark or an iOS device check.

### Long-run memory investigation — September 13, 2026

The reported repeated crashes happened after very long runs on the Galaxy A51; the user has not experienced this issue on the attached S23+. No A51 crash trace was available during this investigation, so its exact termination cause is still unconfirmed.

The simulation already prunes segments and caps events at 32. Particles, tire marks, and audio players are bounded. A new 30-minute simulation test verifies bounded track/event storage and reset across retries.

Two rendering problems were found:

- Anchor meshes were recreated per turn. R3F schedules geometry/material disposal at idle priority, which can fall behind during sustained rendering. Three r183 also keeps shadow-pass render objects attached to the shared shadow material after the visible material is disposed ([upstream retention issue](https://github.com/mrdoob/three.js/issues/32409)). Three persistent anchor slots now avoid this recurring allocation/retention path.
- Road bands and release cues replaced their geometry as the visible track advanced. In the installed Three version, `Geometries.initGeometry()`'s disposal listener reads attributes from the mutable render object. A local reproduction that swaps the geometry before disposing the old one leaves three old vertex buffers undeleted and deletes three new ones. Stable road geometry and attributes avoid that ordering hazard, as well as repeated GPU allocation. A 2,000-update regression probe exercises Three's real geometry manager with a tracking attribute backend and verifies constant allocations and complete teardown.

An accelerated, rendered seed-42 probe on the S23+ development build, with High quality and sound/haptics disabled, reproduced resource growth without crashing: over 48 turns, geometry count rose from 76 to 466 and the shared shadow material's disposal-listener count reached 120. The map stayed at 16–21 segments and textures at five. This shows rendering resource growth under sustained load; it does not establish an A51 out-of-memory termination, and accelerated probes are not frame-rate benchmarks.

After a full app restart with the fix, the same probe completed 69 turns / 180 simulated seconds before the test controller went off-road (a normal in-game collision, not an app crash). From the 30-second sample onward, geometries stayed at 76, shadow-material disposal listeners at 15, textures at five, and cached pipelines at 29. Native screenshot inspection showed the updated road rendering correctly. All 23 tests, TypeScript, lint, and web/Android/iOS production exports passed. These checks validate the bounded-resource changes; they do not replace an A51 long-run playtest.

For A51 validation, fully restart the app, play a long run, and compare the recurring frame samples with Android process memory. Capture the exit reason immediately after a failure:

```sh
adb shell dumpsys meminfo com.anonymous.sling_skid
adb shell dumpsys activity exit-info com.anonymous.sling_skid
adb logcat -d -b crash
adb logcat -s ReactNativeJS
```

Check whether memory plateaus after warmup. Distinguish a low-memory kill / allocation failure from a native GPU-driver fault or JavaScript exception using that device's records. The older September 12 Adreno/Vulkan null-pointer crash found in S23+ history is separate evidence and is not a diagnosis of the A51 report. Release-build testing on the A51 remains necessary.

## Verification

### Expo SDK 58 dependency upgrade — October 18, 2026

Updated Expo to 58.0.14 and its supported native dependency set, including React Native 0.88.0, React 19.3.0, Worklets 0.13.0 and Reanimated 4.7.1. WebGPU is 0.16.1 with its config plugin enabled; Three, React Three Fiber, React types and WebGPU types also use their latest compatible stable releases. ESLint 9.39.5 and TypeScript 6.0.3 remain because Expo's lint plugins do not support ESLint 10 or TypeScript 7. The keep-awake hook accepts React Native's nullable initial app state, and the real Expo Asset regression now supplies React Native's public AssetRegistry export.

A clean lockfile installation, dependency rebuild, full npm dependency tree, Expo version check, all **96 tests**, TypeScript, lint and **web/Android/iOS production exports** passed. Native projects were regenerated, and the **Android arm64 debug APK** built successfully with all 349 tasks executed. Expo Doctor passed 19 of 20 checks; the remaining check reports missing CocoaPods, and Xcode is unavailable, so native iOS compilation remains unverified. No Android device is attached for a runtime smoke check, and no browser automation surface is available for this session. Compatible audit fixes removed the critical finding; npm still reports 29 affected dependency entries (21 high, eight moderate) from upstream `braces`, `node-forge` and `uuid` advisories, with no compatible automated fixes. No forced downgrades or peer-dependency bypasses were added.

### Uncapped speed progression — September 20, 2026

Added five regressions covering linear milestones, continued speed growth with decreasing acceleration, matching distance-based road planning, 30/60/120 FPS timing with pause/retry/burst isolation, and achievable sharp-turn curvature above the former ceiling. The deliberate input driver completes 150 seconds on 100 seeds under the new progression. The long resource test holds elapsed time at the 82-second pace after warmup and runs for at least 30 minutes / 650 turns, separating bounded resource checks from the simple driver's eventual high-speed timing failures. It does not establish human survival at late-run speeds. All **96 tests**, TypeScript, lint and **web/Android/iOS production exports** pass, and the arm64 Android release APK builds successfully. A real-UI seed-42 browser replay continued beyond 105 seconds / 39 turns, with the speedometer observed at 127 km/h, 29 loaded audio assets, zero audio failures and no browser errors; it was then paused and the temporary tab closed. The updated release was installed successfully over the existing game on the connected Galaxy A51 (SM-A515F), preserving app data. The new curve's touch-device feel still needs human playtesting.

### Android audio playback repair — September 20, 2026

The connected Galaxy S23+ (SM-S916U) release app showed repeated short-effect playback in native logs. The captured app log contained 1,525 AudioTrack stops: effects were being rewound at EOF without pausing, so ExoPlayer's retained `playWhenReady` restarted them indefinitely while the JavaScript voice was marked inactive. Native cue priming now pauses and mutes before seeking. Music also recovers when its outgoing player reaches EOF (`isLoaded` is false in Android's ended state); pause/mute reaches buffering players; game media audio works in silent/vibrate ringtone mode. Removed a redundant asynchronous source replacement after assets were already downloaded.

Four Android-state regressions fail against the previous implementation and pass with the fix. All **91 tests**, TypeScript, lint and **web/Android/iOS production exports** pass. An **arm64 Android release APK** built successfully and was installed over the existing app on the connected S23+ without clearing its data. The first minute of post-install app logs showed 15 AudioTrack stops with no repeated track IDs and no playback failures. After playing a run on the phone, the user confirmed **“Sounds fixed”** for the repeating/overlapping audio. This confirms the reported Android playback repair; a full ten-minute listening/latency assessment and iOS device listening remain separate checks. The regression player models ExoPlayer's retained playback intent, ended readiness and buffering, which the earlier native test doubles omitted.

### Expressive skid / adaptive soundtrack redesign — September 19, 2026

Skid-boundary correction: tire loops and bite/grip cues now require an engaged sling inside the current road arc. Release and the first straight snapshot stop them immediately, clear intensity, and cannot retrigger from residual lateral velocity or a retained anchor. Boundary updates bypass continuous-mix throttling; music/engine attenuation still recovers smoothly. Added five regressions for early release, held arc exits at 30/60/120 FPS, false straight triggers, canceled grip tails and crashes after an ended skid. **87 tests**, TypeScript, lint and all three production exports pass. The live 48-second comparison completed with all 29 clips loaded and no playback errors; the user's paused run was preserved.

Second listening revision: replaced all three crash clips with NOX car-door/trunk recordings layered with the newly browser-downloaded CC0 **Crash Collision** by qubodup. The old Kenney/spring crash is retired. The replacement has a denser first 150 ms and short natural decay. Opened the scrub recording to 3.4 kHz with midrange presence, raised tire gains, and fixed the .20 entry threshold that excluded ordinary .08–.18-intensity bends. Tire entry/exit/re-entry now uses .065/.045/.075 with a concave gain response. A real-physics opening-bend regression passes at 30/60/120 FPS; **82 tests**, TypeScript and lint pass. Maximum-volume 110/124 BPM renders peak at **−7.95/−8.21 dBTP**, without clipping. The current bank is **29 clips / 4,739,798 bytes**. Web/Android/iOS production exports pass. The refreshed in-app browser loaded all 29 clips with zero failures and completed the live 48-second comparison with no playback errors. Earlier numerical results below describe earlier revisions.

Follow-up listening feedback: reduced engine layers by about 8 dB and road texture by about 7 dB; raised tire sustain/bite/grip by about 3 dB and crash impact by 4 dB. Music, master gain and automatic attenuation behavior are unchanged. All 81 tests, TypeScript and lint pass after this balance adjustment. Maximum-volume storyboard renders at 110/124 BPM peak at −8.38/−8.46 dBTP with zero clipping (`work/audio-balance-revision/`). The production exports and ten-minute replay documented below precede this gain-only adjustment.

Replaced the soundtrack with downloaded **Breath by Holizna**, prepared a complete 16-bar phrase, and added pitch-preserving 110–124 BPM progression. Downloaded Holizna's Funk Collection, Simple Action Beat and the Tom Haigh/qubodup tire recording through the asset-page browser flows. Breath, Sleep and Simple Action Beat have full-mix, loudness-matched 110/124 BPM audition renders under ignored `work/`. The selected music's natural tempo is about 106 BPM; it receives a modest fixed preparation to 110 before runtime tempo changes. No code-generated replacement composition was introduced.

Added longer tire sustain, bite/grip transitions, sparse cable creaks, mechanical charge/alignment feedback, quieter routine rewards and contextual crash mixing. Music continues during collisions, with independent groups and strongest-request attenuation. Existing gameplay physics/reward rules are unchanged by this redesign.

All **81 tests**, TypeScript, lint, diff checks and **web/Android/iOS production exports** pass. The bank remains 29 clips, **4,771,354 bytes**, and rebuilds byte-identically. Development comparison/replay controls are absent from all three production bundles. New backend regressions cover source-time phrase boundaries, native seek latency compensation, interrupted browser play promises, independent group gains and literal master gain.

The offline 48-second storyboard at default volumes measures about −28.66 LUFS before audition matching. At maximum Effects and Music volume, 110/117/124 BPM renders measure −23.21/−23.27/−23.22 LUFS; worst true peak is **−8.22 dBTP**, with zero clipping and no limiter. Every mechanical loop's boundary sample jump remains below its own 99.9th-percentile internal jump. These numerical results establish headroom and basic continuity; they do not establish human preference, inaudible seams or acoustic latency.

The redesigned bank completed a fresh ten-minute Chrome seed-7 replay on September 19: **242 Perfect turns, 23 slingshots, 18,505 m**. All 29 clips loaded with zero reported audio failures. Late-run samples at 435–585 seconds held 124 BPM, 0–2 active effects and 5–7 active loop/music players; geometry/texture counts remained 55/six. The largest recorded event-to-render dispatch delay was 17 ms, which excludes output-device latency. The 48-second live comparison, retry, quick pause/resume, mute/unmute and volume changes produced no audio errors. The existing React Native Web `pointerEvents` warning remains.

The current production web export passed real-UI start, pause and independent Effects/Music control checks, restored to the default 80%/35% settings. Developer controls were absent. This desktop run verifies browser behavior and resource stability; it is not a human listening-quality or acoustic-latency sign-off.

Native speaker/headphone listening remains **unverified**: `adb devices -l` listed no attached device. Successful native exports and mocked native playback checks are separate from real-device listening. Blind cue recognition, acoustic event-to-speaker latency, listening fatigue and final subjective soundtrack preference require human listening feedback.

### Recorded audio overhaul — September 15, 2026

All 60 tests, TypeScript, lint, diff checks and web/Android/iOS production exports passed. A clean rebuild produced 29 byte-identical assets. The shipped bank is 4,766,314 bytes; selected source originals remain outside Metro's shipped asset imports. Development audition/replay strings are absent from all three production bundles. No native dependency or recording permission was added.

Chrome checks verified asset loading, start/pause settings, independent volume changes, accessible credits, master mute (zero active loops/effects), distinct cue audition, resume countdown, and seeded driving. A clean session loaded all 29 clips with zero audio failures. The existing React Native Web pointerEvents warning remains. The processor now replaces completed audio files atomically, preventing partial files from reaching Metro during an edit/rebuild.

A ten-minute Chrome session using the seed-7 input replay reached 242 completed Perfect turns and 23 earned slingshots. Twenty frame samples from 15–585 simulation seconds retained 29 decoded clips with zero failures; observed active effects peaked at two and loops/music players at nine (the effect cap is separately stress-tested at six). Geometry/texture counters settled at 55/six. The largest recorded simulation-to-render dispatch delay was 17 ms. This is dispatch timing on this desktop, not acoustic onset latency or a native performance result. Afterward, immediate retry/pause and rapid mute/unmute produced no new audio errors.

The exported web build also passed start, pause, settings and volume-control checks at 320×568 CSS pixels. Controls retained 44 px targets, the settings panel scrolled, and developer controls were absent. The viewport was restored after testing. This is browser layout emulation, not native touch or listening validation.

Offline checks decoded the AAC successfully (peak −3.11 dBFS), verified mechanical loop boundary sample jumps below each loop's 99.9th-percentile internal sample jump, and generated an old/new effects comparison at −23.88 LUFS. These numerical checks do not establish inaudible seams, timbral quality or listener recognition.

Native listening is **unverified**: adb listed no attached device, and local Xcode/CocoaPods remain unavailable. Android/iOS speaker and headphone balance, an acoustic event-to-speaker latency below 100 ms, and blind recognition of charge/alignment/success remain acceptance work. Exports, mocked native players, and browser rendering-delay measurements are not substitutes for these checks.


`npm test` includes audio transition, 30/60/120 FPS cue delivery, cue deduplication, cancellation, grades, six-voice priority, independent buses, sustained skid ducking, strongest-wins attenuation, tempo smoothing, load/play rejection, asynchronous seek invalidation, ten-minute variable-tempo transport, full-mix storyboard isolation, disposal and asset provenance tests. It uses Node's test runner with TypeScript transpiled in memory. It covers:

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
- Shipped GLB hierarchy, wheel footprint/roundness, textured livery and triangle budget, integrated head/tail lens surfaces, body/socket motion isolated from wheel contacts, shared GPU resource disposal, native/web atlas equality, and correct native pixel-row orientation for both false and true flip requests.
- Six real Blender tree meshes, identity export roots, vertex colors, ground/canopy bounds, triangle budgets, 100-seed placement clearance/variety, stable Low subsets, and 300 streaming/quality/reset updates without replacing GPU buffers, followed by idempotent teardown.
- Six real Blender building bodies and separate sails, vertex colors, identity export roots, outward wall normals, footprint/height/triangle budgets, 100-seed road/anchor/neighbor/tree clearance, 300 instance-buffer updates, correct sail hub/full-rotation bounds/frozen pose, and idempotent resource teardown.
- Real Blender sling hardware, vertex-color/triangle budgets and docking-eye metadata; stable slot/socket identity across turns, pause, Low and retry; read-only simulation access and idempotent teardown including canceled loads; cable endpoints, finite camera-facing width and persistent buffers across 1,000 poses; and a clear sling sweep across 100 seeded courses.
- Camera position/orientation continuity and car visibility across seeded turns at 30/60/120 render FPS in portrait and landscape, fixed-target convergence, pause, crash hold, and retry reset.

Also run TypeScript, lint, web and native exports, and a development build after native dependency changes. Device validation should cover portrait touch, landscape web, reduced motion, pause/background/foreground, rapid retry, sound toggles, and sustained frame pacing. Human learnability and release-build performance require real playtesting.

### Expo SDK 57 upgrade verification — September 13, 2026

Upgraded to Expo 57.0.22, React Native 0.86.3, React 19.2.3, and the SDK's supported native dependency set. Other direct dependencies use their latest compatible stable releases. The lockfile was regenerated with a normal npm install; no forced peer-dependency resolution or node_modules patches are required. Both generated native projects were recreated for the new SDK.

All 40 tests, TypeScript, lint, diff checks, Expo's dependency-version check, the complete npm dependency tree, and web/Android/iOS production exports passed. Expo Doctor passed 20 of 21 checks; the remaining check reports missing local CocoaPods. Xcode is also unavailable on this machine, so an iOS native build and device check remain unverified.

The Android arm64 debug build succeeded and was installed over the existing app on the connected Galaxy A51 (Android 13). The menu, textured car, road and scenery rendered, and the checked process logs contained no JavaScript exceptions, asset-loading failures or shader-validation failures. Auto selected Low quality; samples reported about 15 FPS in the menu and 17 FPS during driving. These development-build samples are not sustained release-performance measurements. Android's GPU-format capability probes logged unsupported small-buffer allocations while rendering continued.

Chrome checks covered loading, start, pause, resume countdown, results and retry. Three's removed soft-shadow setting was replaced with PCF shadows on both platforms. One immediate start/pause sequence produced an Expo Audio browser `AbortError` from an interrupted `HTMLMediaElement.play()` promise; the previous SDK's implementation also leaves that promise unhandled. The existing React Native Web `pointerEvents` deprecation warning remains. These audio/deprecation issues are recorded separately from the successful upgrade/build checks.

### Sling station verification — September 13, 2026

All 40 tests, TypeScript, lint, diff checks and web/Android/iOS production exports passed. The station was built and rebuilt through Blender MCP and inspected in Blender. Portrait browser previews on seeds 42 and 7 covered attached cable visibility, both turn directions and the charged cyan release cue; landscape framing also retained the car and station. The temporary seeded input/preview probe was removed before final checks and exports. Normal loading, start, pause, High/Low, reduced motion, resume and retry were checked separately. No browser errors were captured; the existing React Native Web `pointerEvents` deprecation warning remains.

The S23+ development app was fully restarted with the final asset. Its menu sample reported 59 FPS, 45 geometries and six textures, with Auto retaining shadows. The new process's checked logs contained no JavaScript, asset-loading or shader-validation errors. This is a native loading/rendering smoke check; sustained driving, human assessment of latch/recoil feel, and A51/iOS device checks remain separate.

### Building library verification — September 13, 2026

All 35 tests, TypeScript, lint, diff checks, and web/Android/iOS production exports passed. Blender inspection covered all six labeled buildings and the separate windmill sails. The real GLB tests verify outward-facing gable walls and the full sail envelope. Browser checks covered loading, portrait road visibility, start/results/retry, pause/resume, High/Low changes, and reduced motion; no browser errors were captured.

The S23+ development app was fully restarted with the building asset. Its menu sample reported 59 FPS, 50 geometries and six textures, with Auto retaining shadows. No JavaScript or shader-validation errors were found in the new process's checked logs. The earlier Fast Refresh process is excluded from this clean-start result. This is a loading/rendering smoke check, not sustained driving performance certification or an A51/iOS device playtest.

### Tree library and screen-awake verification — September 13, 2026

All 31 tests, TypeScript, lint, diff checks, and web/Android/iOS production exports passed. The six labeled models were inspected in their saved Blender project. Web checks covered desktop and 390×844 portrait, tree visibility beside the road, start/results/retry, pause, High/Low changes, and reduced motion. No browser errors were captured; the existing React Native Web `pointerEvents` deprecation warning remains.

The S23+ development app was fully restarted with the new trees and foreground keep-awake hook. Its menu sample reported 60 FPS with Auto still using shadows, 49 geometries, and six textures. The current process had no captured JavaScript or shader-validation errors. Android reported `FLAG_KEEP_SCREEN_ON` on the visible game window and kept the screen awake beyond the unchanged 30-second system timeout. This is a native loading/rendering and idle-sleep smoke check; it is not a sustained driving benchmark or an A51/iOS device check.

### Texture and lamp correction — September 13, 2026

The Android mapping report was traced to the installed native bridge's optional `flipY` handling, not different atlas bytes. A regression test exercises Three's real image-upload utility against the bridge's presence-check behavior and verifies correct row order after the adapter, explicit true flipping, repeated setup, and unchanged web dispatch. The exported GLB and separate native JPEG are byte-identical.

The added front/rear light boxes were removed in Blender. The original contoured lamp surfaces now use the atlas for both base color and restrained emission (38 headlamp faces and 42 taillamp faces), preserving corner lenses and surrounding trim. The rig now has 4,418 triangles / 15 material primitives. Front/rear Blender inspection and the web game preview passed. All 28 tests, TypeScript, lint, diff checks, and all three platform exports passed. The attached S23+ was dozing during the final check, so live GPU readback and on-device visual confirmation remain pending; temporary probe code was removed from the shipped source. A full app restart is required for the upload adapter. The user subsequently accepted the car appearance before the tree work; the dedicated native GPU readback was not completed.

### Car asset verification — September 13, 2026

All 26 tests, TypeScript, lint, `git diff --check`, and web/Android/iOS production exports passed after restoring and articulating the original car. Blender material previews were inspected from front and rear; a temporary steering/spin/body pose was checked and then restored before saving the editable file. Browser checks covered desktop and 390×844 portrait loading, start, normal off-road results, retry, and pause. No browser errors were captured.

The attached S23+ development app was fully restarted with the final asset. The menu frame sample reported 60 FPS, 48 geometries, and six textures with Auto not degraded (shadows active); no car-load, JavaScript, or GPU validation errors were found in the checked logs. This is a menu smoke test, not a sustained driving benchmark. Native visual/playtesting feedback and an iOS device check remain separate from these automated/export checks.

### Earlier core verification

These are results from the September 12, 2026 implementation pass; later car and memory checks are recorded separately above.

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

The offline progression update extends the original core-overhaul scope. Daily challenges/goals/streaks, accounts, an economy, pickups, branching routes, stat upgrades, additional environments, and engine migration remain excluded.
