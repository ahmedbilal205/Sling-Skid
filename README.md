# Sling Skid

A one-touch arcade driving game set in a miniature countryside. Hold to hook an anchor and swing around a bend; release to launch straight ahead. The car does not steer itself. Release into a clean exit to slingshot. Link three launches for Overdrive. A wheel crossing the asphalt edge ends the run.

Built with Expo SDK 58, React Native, React Three Fiber, Three/WebGPU, and Zustand. Native rendering uses `react-native-webgpu`.

## Run

```sh
npm install
npm run android
# or
npm run ios
# or
npm run web
```

Native requires a development build; Expo Go does not include the WebGPU bridge. Rebuild the native app after installing or updating native dependencies, including `expo-audio`. Web requires a WebGPU-capable browser such as Chrome or Edge.

Use Node.js 22.13+ (or a supported newer LTS), Java 17 for Android, and Xcode 26.4+ with CocoaPods 1.15.2+ for iOS. SDK 58 targets React Native 0.88.0 and React 19.3.0. Native libraries follow Expo’s SDK 58 compatibility set, including Reanimated 4.7.1 and Worklets 0.13.0. Rendering uses Three 0.186.1, React Three Fiber 9.8.2, and WebGPU 0.16.1. TypeScript stays on 6.0 and ESLint on 9 because the current Expo lint plugins do not support TypeScript 7 or ESLint 10.

Use `npx expo install <package>` for Expo-managed native dependencies and `npx expo install --check` to verify the set. After an SDK upgrade, regenerate the native projects with `npx expo prebuild --no-install`, then rebuild. The current native dependencies require Android 8.0 (API 26) or later and iOS 16.4 or later. The `react-native-webgpu` config plugin preserves Android’s minimum and disables Metal API Validation in iOS debug schemes for simulator compatibility; `expo-build-properties` also pins the Android minimum. Android builds use compile SDK 37.

## Controls

- **Touch/mouse:** hold in the play area to turn around the anchor; release to travel straight. Holding past the exit keeps turning.
- **Regrip:** if you release too early, hold again while you’re still in the bend to pull back in. Finish the save with a clean slingshot to keep the boost going a little longer. Once you cross onto the straight, a new hold queues the next anchor.
- **Keyboard:** hold Space to turn, release Space to launch; Escape pauses/resumes.
- **Slingshot:** hold through the striped entry and build tension. Release when the projected line lines up with the next bend. A verified launch gives a kick and fills one segment of the Overdrive meter.
- **Quick switch:** carry the first launch’s speed into the next catch. Link two launches across the marked pair for a bigger burst and bonus points. On some roads both bends turn the same way, with a separate catch for each.
- **Triple Link:** catch three anchors in quick succession. The first sequence reverses twice. Later sequences can put two catches on the same side. Launch through all three to earn Overdrive and 150 base bonus points on the final release.
- **Gold Line:** on marked recovery bends, catch at the gold stripes and release through the gold lane for 100 points at your current multiplier and a longer burst. The centre line stays open.
- **Overdrive:** land three launches in a row for a bigger surge. A missed launch clears the meter. The run saves your best bend and Overdrive counts.
- **Exit guide:** the dashed release-direction preview is off by default. Enable **Exit guide** in the pause settings for optional aiming help.
- **Practice** has three checkpointed lessons for steering, accurate exits, and charged slingshots. Link three launches in the last lesson to rehearse Overdrive at the starting pace. Once all lessons are complete, **Practice Overdrive** opens that lesson directly. Practice uses the standard steering and road-edge collision rules, and only saves lesson completion.
- **Pause:** sound, independent Effects/Music switches and levels, haptics, reduced motion, exit guide, and Auto/High/Low graphics. All settings and audio credits are available from the start screen. Backgrounding pauses the run; resuming uses a countdown.
- **Results:** Retry starts a fresh road from the first crash frame. On web, Space also retries when a results control has no focus. Run details holds the full stats and the optional replay, which places a pennant at your furthest point. The results show which wheel crossed the edge.
- **Progress & Garage:** inspect saved personal bests and three mastery chapters; equip earned Meadow/Sunset trim or a woven cable. Cosmetics do not change handling.
- **Close call:** recover from a sustained near-edge skim to earn 20 flat points, once per bend. All four wheels must stay on the road.

Records, mastery, practice checkpoints, cosmetics, and settings save locally on the device/browser. The game has no accounts, purchases, daily challenges, daily goals, login streaks, or online services. iOS respects the silent switch; Android follows media volume. System reduced motion overrides decorative animations.

Light bends, sweepers, and sharp bends are shuffled throughout every run, with both alternating and same-direction combinations. Pace builds over time while turn variety remains mixed. After every sixth bend, a longer approach provides a breather without reducing speed.

The first six bends pass through Mill Farm. Fence rails, posts, bales and village signs are independent Blender parts. A missed exit leaves the crossing wheel's path on the road as the car skids and interacts with the verge. Open `/?road=42` on the web build to replay the reference farmstead.

## Checks

```sh
npx expo install --check
npx expo-doctor@latest
npm test
npm run typecheck
npm run lint
npx expo export --platform all --output-dir dist
```

The regression tests cover profile hydration and backup recovery, serialized saves, once-only run accounting, mastery and cosmetic eligibility, practice at 30/60/120 FPS, edge-skim recovery, independent audio switches, iOS silent mode, and haptic/feedback priorities. They also exercise seeded generation and unassisted handling across 100 seeds, deterministic simulation at different render rates, turn variety/scoring, slingshots, strict collisions, pause/resume, retries, pruning, centerline sampling, camera continuity, and native rendering compatibility. Long-run checks cover a 30-minute simulation and 2,000 road-buffer updates with complete resource teardown. A test-only driver checks that deliberate timing can sustain varied courses through maximum pace. Asset tests verify the articulated car’s footprint, pivots, tether attachment, integrated lamps, native texture orientation, and resource cleanup.

Building tests cover model bounds, wall normals, 100-seed placement and tree clearance, reusable buffers, windmill pivots, frozen motion, and the full sail rotation envelope. Tree tests cover all six Blender meshes, vertex colors, ground origins, triangle budgets, placement clearance across 100 seeds, and 300 updates to persistent instance buffers with complete teardown.

The audio bank uses downloaded recordings from NOX SOUND, Kenney, Tom Haigh/qubodup, Mike Koenig/qubodup and bart, with Breath by Holizna as music. Skids build and settle with each turn; music makes room for them and grows from 110 to 124 BPM as driving pace increases, preserving musical pitch. Charge, release alignment and earned slingshots have distinct feedback. Crashes settle into the continuing soundtrack. See [audio provenance and rebuild instructions](art/audio/README.md) and [credits](art/audio/CREDITS.md). Rebuild with `npm run audio:build` after installing the documented Python dependencies. Development builds include a 48-second full-mix comparison, individual cue audition, BPM/group diagnostics and fixed-seed input replay; production controls omit both.

The car is an articulated version of the original police model. Its editable Blender source, untouched backup, and rebuild instructions are in [art/car/](art/car/README.md).

The countryside uses six Blender-made tree variants, mixed groves, and gentle canopy wind. Editable models and rebuild instructions are in [art/environment/](art/environment/README.md). Low graphics retains fewer trees and disables their wind and shadows.

Six Blender-made building types add cottages, farmhouses, barns with silos, village shops, workshops, and animated windmills. Their editable source and export conventions are in [the building guide](art/environment/BUILDINGS.md). Buildings use shared instanced rendering; Low and reduced motion stop the sails.

The sling uses a Blender-made winch station, a swiveling docking eye, a segmented charge gauge and a separate metal clasp. A braided tow cable extends, tightens and recoils between the animated sockets; scenery stays outside its sweep. Editable hardware and runtime details are in [the sling guide](art/sling/README.md). Tests cover socket motion, persistent resources, cable width and 100-seed scenery clearance.

The native app keeps the screen awake on every screen, including menus and pause. Normal sleep behavior resumes when the app is no longer visible; manual locking still works.

See [PROJECT_GUIDE.md](PROJECT_GUIDE.md) for the runtime architecture, tuning constants, and rendering details.
