# Sling Skid

A one-touch arcade driving game set in a miniature countryside. Hold to hook an anchor and swing around a bend; release to launch straight ahead. The car does not steer itself. Aim a clean exit to earn a short slingshot burst. A wheel crossing the asphalt edge ends the run.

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
- **Keyboard:** hold Space to turn, release Space to launch; Escape pauses/resumes.
- **Slingshot:** build tension, aim down the exit, then release in the final part of the bend. Cyan signals exit alignment. A clean exit earns a brief speed burst and bonus points.
- **Exit guide:** the dashed release-direction preview is off by default. Enable **Exit guide** in the pause settings for optional aiming help.
- **Pause:** sound, separate Effects/Music levels, haptics, reduced motion, exit guide, and Auto/High/Low graphics. Sound settings and credits are also available from the start screen. Backgrounding pauses the run; resuming uses a countdown.
- **Results:** start another random run or replay the same road.

There are no accounts, purchases, progression systems, or online services. Settings last for the current app session.

Light bends, sweepers, and sharp bends are shuffled throughout every run, with both alternating and same-direction combinations. Pace builds over time while turn variety remains mixed.

## Checks

```sh
npx expo install --check
npx expo-doctor@latest
npm test
npm run typecheck
npm run lint
npx expo export --platform web
npx expo export --platform android --output-dir .expo/android-export
```

The regression tests exercise seeded generation and unassisted handling across 100 seeds, deterministic simulation at different render rates, turn variety/scoring, slingshots, strict collisions, pause/resume, retries, pruning, centerline sampling, camera continuity, and native rendering compatibility. Long-run checks cover a 30-minute simulation and 2,000 road-buffer updates with complete resource teardown. A test-only driver checks that deliberate timing can sustain varied courses through maximum pace. Asset tests verify the articulated car’s footprint, pivots, tether attachment, integrated lamps, native texture orientation, and resource cleanup.

Building tests cover model bounds, wall normals, 100-seed placement and tree clearance, reusable buffers, windmill pivots, frozen motion, and the full sail rotation envelope. Tree tests cover all six Blender meshes, vertex colors, ground origins, triangle budgets, placement clearance across 100 seeds, and 300 updates to persistent instance buffers with complete teardown.

The audio bank uses downloaded recordings from NOX SOUND, Kenney, Tom Haigh/qubodup, Mike Koenig/qubodup and bart, with Breath by Holizna as music. Skids build and settle with each turn; music makes room for them and grows from 110 to 124 BPM as driving pace increases, preserving musical pitch. Charge, release alignment and earned slingshots have distinct feedback. Crashes settle into the continuing soundtrack. See [audio provenance and rebuild instructions](art/audio/README.md) and [credits](art/audio/CREDITS.md). Rebuild with `npm run audio:build` after installing the documented Python dependencies. Development builds include a 48-second full-mix comparison, individual cue audition, BPM/group diagnostics and fixed-seed input replay; production controls omit both.

The car is an articulated version of the original police model. Its editable Blender source, untouched backup, and rebuild instructions are in [art/car/](art/car/README.md).

The countryside uses six Blender-made tree variants, mixed groves, and gentle canopy wind. Editable models and rebuild instructions are in [art/environment/](art/environment/README.md). Low graphics retains fewer trees and disables their wind and shadows.

Six Blender-made building types add cottages, farmhouses, barns with silos, village shops, workshops, and animated windmills. Their editable source and export conventions are in [the building guide](art/environment/BUILDINGS.md). Buildings use shared instanced rendering; Low and reduced motion stop the sails.

The sling uses a Blender-made winch station, a swiveling docking eye, a segmented charge gauge and a separate metal clasp. A braided tow cable extends, tightens and recoils between the animated sockets; scenery stays outside its sweep. Editable hardware and runtime details are in [the sling guide](art/sling/README.md). Tests cover socket motion, persistent resources, cable width and 100-seed scenery clearance.

The native app keeps the screen awake on every screen, including menus and pause. Normal sleep behavior resumes when the app is no longer visible; manual locking still works.

See [PROJECT_GUIDE.md](PROJECT_GUIDE.md) for the runtime architecture, tuning constants, and rendering details.
