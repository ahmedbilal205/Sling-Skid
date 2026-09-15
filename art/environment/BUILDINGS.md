# Countryside buildings

Six original buildings modeled in Blender 5.1 through Blender MCP. They replace the old box-and-cone houses, with doors, framed windows, roof overhangs, gable fascia, and individual details. The car and tree source files are unchanged.

- `countryside-buildings.blend`: editable, labeled model library.
- `build_buildings.py`: reproducible construction and GLB export.
- `../../assets/models/countryside_buildings.glb`: shared native/web asset, about 362 KiB.

| Mesh | Details | Triangles |
| --- | --- | ---: |
| `Building_Cottage` | Terracotta roof, porch, shutters, chimney, flower box | 688 |
| `Building_Farmhouse` | Offset kitchen wing, slate roofs, long porch | 896 |
| `Building_Barn` | Red timber siding, braced double doors, banded grain silo | 900 |
| `Building_Shop` | Two floors, striped awning, shopfront, wheat sign | 808 |
| `Building_Workshop` | Stone walls, slatted garage, roof seams, vent, crates | 560 |
| `Building_Windmill` | Tapered masonry tower, roof cap, axle, windows | 536 |
| `Building_WindmillSails` | Separate four-sail assembly, cloth and timber ribs | 372 |

Total: 4,760 triangles, seven meshes / seven material primitives, one vertex-color material, no textures or transparent surfaces. Window glass is opaque painted geometry, suitable for miniature scenery on mobile.

## Rebuild

Rebuilding replaces the generated building scene and GLB. Save manual art edits separately first. Run from the repository root:

```sh
blender --background art/environment/countryside-buildings.blend --python art/environment/build_buildings.py
```

On macOS the executable is normally `/Applications/Blender.app/Contents/MacOS/Blender`. In the open building project, use Blender's Python Console or MCP `execute_blender_code`:

```python
p = '/absolute/path/to/Sling-Skid/art/environment/build_buildings.py'
exec(compile(open(p).read(), p, 'exec'), {'__file__': p})
```

The script refuses to run inside a different saved project. If switching files with MCP, finish `open_mainfile` in a separate call before executing the script so Blender can restore its window context. The workstation's MCP setup is described in [the car guide](../car/README.md#blender-mcp-setup).

## Export contract

Keep the seven mesh names and the `Color` vertex-color attribute. Export each body as one material primitive with outward-facing normals. The game replaces the source material with one shared Lambert material. Apply rotations/scales, remove unused UVs, and export only model meshes with identity transforms at the origin. The labeled display layout is created after the GLB export and must not appear in the game asset.

Blender Z-up / -Y-front converts to glTF Y-up / +Z-front. Bodies sit at local ground Y=0. The sails are centered at local origin and rotate about glTF Z, independently of the tower. Both windmill meshes record the hub `[0, 5.25, 1.97]` in glTF coordinates; preserve it or update `WINDMILL_HUB` and the regression tests together. The display scene places sails at that hub, but the exported sail node remains at identity.

`buildingPlacement.ts` declares conservative radii covering roof overhangs, porches, silo, crates, and the full rotating sail envelope. Update these bounds if editing the models. Road setback also includes building height to preserve camera sightlines. Trees, bushes, and rocks reserve space around these footprints.

## Runtime and validation

`loadBuildingAsset.ts` / `.web.ts` load the same GLB once per mounted game scene. Native reads bytes with Expo FileSystem; there are no embedded-image, UV orientation, or alpha-sorting dependencies. Play waits for building readiness and displays an error if loading fails.

`buildingLibrary.ts` owns seven persistent instanced pools with 24 slots each and one shared material. Matrices/colors update on horizon, seed, or quality changes. Sails use cached base transforms and preallocated scratch matrices. Their centered culling sphere covers the full rotation. Do not remount these pools on retries or quality changes, because repeated recreation can retain shadow resources in the installed Three version.

`buildingPlacement.ts` uses an independent decorative random stream, regional species preferences, varied scale/tint/rotation, road-facing fronts, and priority-based spacing. The opening includes a cottage; windmills are occasional landmarks. Low keeps a stable subset and removes building shadows. Windmill motion freezes during pause, on Low, and with reduced motion, retaining its current pose.

Run `npm test`, `npm run typecheck`, `npm run lint`, and `npx expo export --platform all --output-dir dist` after changes. Tests load the shipped GLB, verify geometry and outward wall normals, check 100 seeded courses for placement/vegetation clearance, exercise 300 instance-buffer updates, and verify sail pivots, full-rotation bounds, paused pose, and complete teardown. Inspect Blender and desktop/portrait game views, then fully reload native for shader validation.
