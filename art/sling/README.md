# Sling station and tow cable

An original compact industrial winch, modeled in Blender 5.1 through Blender MCP. The concrete foundation, bolted teal pedestal, orange spool, docking eye and separate grapple clasp replace the old procedural anchor marker.

- `sling-station.blend`: editable hardware and a display-only charge gauge.
- `build_station.py`: reproducible construction and GLB export.
- `../../assets/models/sling_station.glb`: the shared native/web asset, 152,432 bytes (about 149 KiB).

| Mesh | Role | Triangles |
| --- | --- | ---: |
| `Anchor_Base` | Concrete pad, feet, bolts, pedestal and bearing | 580 |
| `Anchor_Head` | Swiveling spool, wound cable, gauge recess and docking eye | 1,332 |
| `Grapple_Clasp` | Traveling cable ferrule and metal jaws | 156 |

Total: 2,068 triangles, three material primitives, one vertex-color material and no textures. The runtime charge segments, ground brackets, ripple and cable are reusable generated geometry.

## Rebuild

Save manual art edits separately first: rebuilding replaces this generated scene and its GLB. From the repository root:

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background art/sling/sling-station.blend --python art/sling/build_station.py
```

Alternatively, open `sling-station.blend` and run through Blender's Python Console or MCP:

```python
p = '/absolute/path/to/Sling-Skid/art/sling/build_station.py'
exec(compile(open(p).read(), p, 'exec'), {'__file__': p})
```

The script refuses to run inside a different saved project. Finish an MCP `open_mainfile` call before executing the builder in a separate call. The installed MCP connection is documented in [the car guide](../car/README.md#blender-mcp-setup).

When this work began, Blender had unsaved building edits. They were preserved in `../environment/countryside-buildings-before-sling-20260913-163555.blend` before opening the station project. The original building source was left intact.

## Export contract

Keep the three mesh names, the `Color` vertex-color attribute and one opaque material. Export only the three hardware meshes at identity, before positioning/scaling the separate clasp for the Blender display. Do not export the display gauge. No UVs, image textures, armatures or baked animation are required.

Blender Z-up / -Y-front converts to glTF Y-up / +Z-front. Both station meshes use the same ground origin; the head rotates about local Y and receives a small vertical compression. The docking eye is at glTF `[0, 1.63, 1.025]`, also stored in `Anchor_Head` extras. Update `ANCHOR_SOCKET` and tests together if moving it. The clasp points along glTF +Z toward the station.

## Runtime

`track/anchorRig.ts` owns three persistent station slots for active, upcoming and recently completed turns. Slots retain their identity as roles change and share hardware geometry and a Lambert material. One instanced mesh draws all 24 charge segments. The library connects its socket registry only after a successful, uncanceled load; teardown detaches and disposes each shared resource once. The clasp is library-owned even while parented under `Tether.tsx`.

The head tracks the interpolated car position. Attaching compresses/rebounds the head, tension loads the spool, and release expands a short ground ripple. Amber gauge segments fill with real charge; cyan requires both full charge and the actual release-ready alignment/window, or a verified slingshot completion. These are visual responses only.

`car/towCable.ts` updates one 80-sample, three-lane ribbon (474 triangles) in place. It faces the camera, with dark edges, woven gold/cream colors, slack, tension vibration and release recoil. A bounded screen-size correction preserves readability when the camera pulls back. `Tether.tsx` reads the animated car tow socket and station docking eye, extends in about 80 ms, retracts in about 200 ms and moves the clasp at its tip. Keep AnchorNodes and Car before Tether in the scene's frame subscription order. Sparks originate at the sockets; successful bursts retain the existing cyan particles, audio and haptics.

Pause freezes these effects; retries clear them by run ID. Reduced motion disables decorative vibration, rebound, glints and ripples while keeping extension, charge and attachment cues. Low disables station shadows; it retains all useful sling feedback. Play waits for asset readiness and shows an error if loading fails.

`track/slingClearance.ts` reserves the cable's swept fan, including the approach/regrab margins, from trees, buildings and small props. This is a scenery-only test; it cannot change course generation, steering, collision, scoring or the optional exit guide.

## Validation

Run `npm test`, `npm run typecheck`, `npm run lint`, and `npx expo export --platform all --output-dir dist`. Regression coverage loads the actual GLB, checks socket metadata and budgets, exercises slot identity across turns/retry/pause, checks read-only simulation access and idempotent disposal, checks cable endpoints and camera-facing width across 1,000 poses, and tests scenery clearance across 100 seeds. Inspect the Blender project and portrait/landscape game views; fully restart native after renderer/asset changes rather than relying on Fast Refresh.
