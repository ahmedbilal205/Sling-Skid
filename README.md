# Sling Skid

A one-touch arcade driving game set in a miniature countryside. Hold to hook an anchor and swing around a bend; release to launch straight ahead. The car does not steer itself. Aim a clean exit to earn a short slingshot burst. A wheel crossing the asphalt edge ends the run.

Built with Expo SDK 54, React Native, React Three Fiber, Three/WebGPU, and Zustand. Native rendering uses `react-native-wgpu`.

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

## Controls

- **Touch/mouse:** hold in the play area to turn around the anchor; release to travel straight. Holding past the exit keeps turning.
- **Keyboard:** hold Space to turn, release Space to launch; Escape pauses/resumes.
- **Slingshot:** build tension, aim down the exit, then release in the final part of the bend. Cyan signals exit alignment. A clean exit earns a brief speed burst and bonus points.
- **Exit guide:** the dashed release-direction preview is off by default. Enable **Exit guide** in the pause settings for optional aiming help.
- **Pause:** sound, haptics, reduced motion, exit guide, and Auto/High/Low graphics. Backgrounding pauses the run; resuming uses a countdown.
- **Results:** start another random run or replay the same road.

There are no accounts, purchases, progression systems, or online services. Settings last for the current app session.

Light bends, sweepers, and sharp bends are shuffled throughout every run, with both alternating and same-direction combinations. Pace builds over time while turn variety remains mixed.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npx expo export --platform web
npx expo export --platform android --output-dir .expo/android-export
```

The 17 tests exercise seeded generation and unassisted handling across 100 seeds, deterministic simulation at different render rates, turn variety/scoring, slingshots, strict collisions, pause/resume, retries, pruning, centerline sampling, and native frame presentation. A test-only driver checks that deliberate timing can sustain varied courses through maximum pace.

The bundled sound effects are original synthesized WAV files. Recreate them with `npm run audio:generate`; no recordings or external assets are required.

See [PROJECT_GUIDE.md](PROJECT_GUIDE.md) for the runtime architecture, tuning constants, and rendering details.
