# Police car source and rig

The production car is a derivative of the project's original police model, edited in Blender 5.1 through Blender MCP and checked in Blender's viewport. Driving animations remain procedural in `components/sling-skid/car/Car.tsx`; the asset supplies separate mesh parts and correctly placed pivots.

- `police-car-original.blend`: untouched backup of the open original scene.
- `police-car-before-lamp-refinement.blend`: backup of the scene immediately before replacing the attached light blocks.
- `police-car-rigged.blend`: editable derivative with the original `police_car` object hidden and preserved.
- `build_police_car.py`: reproducible separation, material/detail construction, and GLB export.
- `../../assets/models/police_car.rigged.glb`: shared native/web production asset.
- `../../assets/models/police_car.texture.jpg`: existing original atlas, unchanged.

The original single mesh had 3,942 triangles. The derivative has 4,418 triangles across 12 meshes / 15 material primitives. It preserves the original UV livery, wheels, mirrors, grille, and push bar. Refinements include consistent glass, separately emissive red/blue lightbar lenses, head/tail illumination fitted to the original contoured lens surfaces, a roof ID, antenna, and a tow ring seated on the trunk. The earlier added headlight/taillight boxes have been removed. Lens detail, amber corners, reverse-light strips, and dark seals come from the original UV atlas; base color and restrained emission use the same texture. No external art was downloaded or generated.

## Rebuild

**Rebuilding replaces the generated car collection, derivative `.blend`, and production GLB.** Save any manual derivative edits separately before rebuilding. The original object and original backup are preserved.

Run from the repository root with Blender available:

```sh
blender --background art/car/police-car-original.blend --python art/car/build_police_car.py
```

On macOS, the executable is usually `/Applications/Blender.app/Contents/MacOS/Blender`. To run in the open Blender scene through its Python Console or MCP `execute_blender_code`:

```python
p = '/absolute/path/to/Sling-Skid/art/car/build_police_car.py'
exec(compile(open(p).read(), p, 'exec'), {'__file__': p})
```

The script expects the original object named `police_car` with its original mesh-local coordinates and UVs. It joins coincident vertices only for connected-part classification; it does not weld or modify the source. It normalizes the original wheel contacts to the existing game footprint, keeps tires round, separates body/wheels/lightbar, samples the original UV atlas to identify glass, and exports only the generated collection. Blender uses Z up / -Y forward; glTF export converts to Y up / +Z forward. Textures are packed into the `.blend` and embedded into the GLB.

After art changes, inspect front and rear in material preview, check wheel rotation/steering and the tow attachment, then run `npm test`, `npm run typecheck`, and `npm run lint`. Reload the native app fully as well as the web preview. Tests parse the real exported GLB; they stub only image decoding, not its geometry/hierarchy.

## Runtime contract

| Node | Use in game axes |
| --- | --- |
| `PoliceCar` | Root with wheel dimensions in glTF extras; local +Z forward |
| `BodyPivot` | Rest Y = 0.3; additive pitch, drift yaw, body roll, and suspension |
| `Steer_FL`, `Steer_FR` | Front steering around local Y |
| `Steer_RL`, `Steer_RR` | Fixed rear axle pivots |
| `Wheel_FL/FR/RL/RR` | Independent wheel rotation around local X; radius ≈ 0.278 |
| `Tire_FL/FR/RL/RR` | Original textured wheel meshes under spin pivots |
| `Lightbar_Red`, `Lightbar_Blue` | Independent emissive materials; reduced motion keeps them steady |
| `TetherSocket` | Body child at rear tow ring; rope reads its animated world position |

Wheel pivot centers are X ±0.72, Z ±1.02 and Y ≈0.278. Geometry rests on local Y=0. The game places the root at `CAR_Y`; never bake that road height into this asset. Wheels remain outside `BodyPivot`, so visual suspension/drift does not move the road-contact checks. Preserve node and material names when editing.

The game loads one rig per mounted scene, retains it over retries and quality changes, and disposes owned resources on teardown. Web decodes the embedded texture normally. Native GLTFLoader uses the same bundled JPEG through an RN Blob because the installed `react-native-wgpu` 0.4.x cannot decode GLB image bytes through browser-style Blob construction. Keep the embedded atlas and native JPEG identical when replacing the texture. `components/webgpu/native-textures.ts` also corrects the installed native bridge's optional-boolean bug: explicitly passing `flipY: false` flips anyway in 0.4.2, so the upload adapter omits that option when false. Do not flip the asset or its UVs to compensate. A full native app reload is needed after renderer compatibility changes.

## Blender MCP setup

The editing workstation is configured with the community [Blender MCP](https://github.com/ahujasid/blender-mcp), pinned to `blender-mcp==1.9.1`, using Python 3.12 through `uvx`. It is also registered as `blender` in the user's Codex MCP configuration. The server tools become available to new Codex sessions; this edit used an MCP client to call the same server from the current session.

To reproduce setup with `uv` installed:

```sh
uvx --python 3.12 blender-mcp==1.9.1 install-addon
codex mcp add blender --env DISABLE_TELEMETRY=true --env BLENDER_HOST=127.0.0.1 --env BLENDER_PORT=9876 -- uvx --python 3.12 blender-mcp==1.9.1
```

Enable the `blender_mcp` addon in Blender, disable its **Allow telemetry** preference, and start its local server. On this workstation it listens on localhost port 9876; no external asset-service credentials or integrations were enabled. Server telemetry is also disabled via the environment above. If Blender restarts, start the addon server again before using MCP. Computer Use can inspect the viewport and operate the Blender interface alongside MCP scene operations.
