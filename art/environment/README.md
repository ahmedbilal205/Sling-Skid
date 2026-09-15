# Countryside tree library

For houses, barns, shops, workshops, and windmills, see [the building library](BUILDINGS.md).

Six original trees modeled in Blender 5.1 through Blender MCP, with branching trunks, root flares, irregular crowns, painted faces, and distinct silhouettes. No downloaded assets or textures are used.

- `countryside-trees.blend`: editable model library, arranged and labeled for inspection.
- `build_trees.py`: seeded geometry/material construction and production export.
- `../../assets/models/countryside_trees.glb`: shared native/web asset, approximately 305 KiB.

| Exported mesh | Shape | Triangles |
| --- | --- | ---: |
| `Tree_Oak` | Broad, spreading meadow oak | 632 |
| `Tree_Birch` | Slender pale trunk and airy crown | 496 |
| `Tree_Poplar` | Tall, narrow column | 528 |
| `Tree_Pine` | Layered evergreen needles | 448 |
| `Tree_YoungOak` | Small, forked oak | 424 |
| `Tree_Orchard` | Rounded crown with small golden fruit | 688 |

Together: 3,216 triangles, six meshes, six primitives, one vertex-color material, no images or unused UV buffers. Opaque foliage avoids alpha sorting and texture overdraw on phones.

## Rebuild and edit

Rebuilding replaces the generated library and GLB. Save manual art changes separately before running it. From the repository root:

```sh
blender --background art/environment/countryside-trees.blend --python art/environment/build_trees.py
```

On macOS, Blender is normally `/Applications/Blender.app/Contents/MacOS/Blender`. For an open tree project, Blender's Python Console or MCP `execute_blender_code` can run:

```python
p = '/absolute/path/to/Sling-Skid/art/environment/build_trees.py'
exec(compile(open(p).read(), p, 'exec'), {'__file__': p})
```

The script refuses to run in a different saved project, protecting the separate car source. It exports the six trees at the origin before arranging the editable display. The viewport labels and display positions are excluded from the GLB. See [the car guide](../car/README.md#blender-mcp-setup) for the workstation's existing MCP setup.

Preserve the six mesh names. The exported nodes must have identity transforms, Y-up geometry, and their trunk base at local Y=0; Blender Z-up converts during glTF export. Each tree needs one material primitive, flat normals, and the `Color` vertex-color attribute exported as `COLOR_0`. Apply rotations/scales before exporting. For manual edits, export a copy with the display positions removed and only the tree meshes selected; never include labels. The runtime ignores GLB materials and uses the vertex colors with a shared Lambert node material.

If canopy dimensions change, update the conservative bounds in `track/treePlacement.ts`. Those bounds reserve space around asphalt, anchors, and buildings, including extra clearance for tall crowns and wind. Tests read the actual shipped GLB and check the contract and triangle budget.

## Runtime

`track/loadTreeAsset.ts` / `.web.ts` load the same GLB once per mounted scene. Native reads bytes through Expo FileSystem; there are no image-decoding or atlas-orientation dependencies.

`track/treeLibrary.ts` owns six persistent instanced pools with 96 slots each, one shared material, per-instance tint and wind phase, and complete disposal on teardown. Horizon changes, retries, and quality changes refill existing buffers. Do not key the pools by segment, run, or quality: repeated recreation can retain shadow resources in the installed Three version.

`track/treePlacement.ts` uses a separate decorative seed stream. Small regions favor different species while retaining a mixed population. Scale, rotation, tint, and phase vary per tree. Low retains a stable subset, turns off tree shadows and wind, and keeps the same placement for surviving trees. High uses a small GPU vertex sway with grounded trunks; pause freezes it and reduced motion disables it. One frame callback updates the shared time uniform, with no per-tree React state or CPU animation.

After changes, run `npm test`, TypeScript, lint, and all-platform exports. Check portrait road/anchor visibility and both quality tiers in the game, then fully reload the native app for shader validation.
