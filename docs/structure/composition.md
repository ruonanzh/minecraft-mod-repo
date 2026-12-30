# Local parts and placement

A part is a [structure](structure.md) with its own origin. A unique building can move as one part, including its furniture.
The gate and the watch post below each use local coordinates. The road connects two local points in the scene.
Change the gate origin from `[3, 1, 3]` to `[1, 1, 3]` and rebuild the [recipe](recipe-api.md).
The road extends to the new entrance. The watch post stays in place.

```js
export default function build(api) {
  const scene = api.createStructure([16, 6, 9])
  api.fill(scene, [0, 0, 0], [15, 0, 8], 'grass_block')

  const gate = api.createStructure([1, 4, 3])
  for (const z of [0, 2]) api.fill(gate, [0, 0, z], [0, 2, z], 'stone_bricks')
  api.fill(gate, [0, 3, 0], [0, 3, 2], 'stone_bricks')
  const entrance = api.place(scene, gate, [3, 1, 3])

  const post = api.createStructure([2, 4, 3])
  api.fill(post, [1, 0, 0], [1, 2, 2], 'spruce_planks')
  api.fill(post, [0, 3, 0], [1, 3, 2], 'spruce_slab')
  api.fill(post, [0, 0, 0], [0, 1, 0], 'oak_fence')
  api.setBlock(post, [0, 2, 0], 'lantern')
  const station = api.place(scene, post, [13, 1, 3])

  // The road runs one block below both origins.
  api.line(scene, entrance.toWorld([0, -1, 1]), station.toWorld([0, -1, 1]), 'gravel')
  return scene
}
```

- `api.bounds(part)` returns `{ min, max }` with inclusive local `[x, y, z]` corners. It ignores air and returns `null` for an empty part.
- `api.place(scene, part, origin)` translates local `[0, 0, 0]` to `origin`, including any padding. Each stored block must fit inside the scene.
- `placement.toWorld([x, y, z])` returns the position in the receiving scene. For nested parts, use `outer.toWorld(inner.toWorld(point))`.

Call `api.place` again with the same part and a different origin to make a second copy.
Placement copies block states and block entity NBT. Later changes to a copy leave the original intact.
Explicit air clears existing blocks. Unwritten cells leave them in place.
Translation preserves orientation and the values inside NBT. It does not rewrite coordinates embedded in tags.
See [terrain placement](terrain.md) for uneven ground.
In [Celestial Forge](../../reference/structure/celestial-forge.mjs), `makeAnvil` builds one part. The beam follows its local anchor through `toWorld`.
