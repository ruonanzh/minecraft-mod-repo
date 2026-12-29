# Local parts and placement

A part is a [structure](structure.md) with its own origin. Build it once and place copies in a larger scene.
To move a whole assembly, change its origin in the [recipe](recipe-api.md) and rebuild the scene.

```js
export default function build(api) {
  const scene = api.createStructure([9, 6, 4])
  const arch = api.createStructure([3, 4, 1])
  for (const x of [0, 2]) api.fill(arch, [x, 0, 0], [x, 2, 0], 'stone_bricks')
  api.fill(arch, [0, 3, 0], [2, 3, 0], 'stone_bricks')
  const left = api.place(scene, arch, [1, 0, 1])
  api.place(scene, arch, [5, 0, 1])
  api.setBlock(scene, left.toWorld([1, 3, 0]), 'chiseled_stone_bricks')
  return scene
}
```

- `api.bounds(part)` returns `{ min, max }` with inclusive local `[x, y, z]` corners. It ignores air and returns `null` for an empty part.
- `api.place(scene, part, origin)` translates local `[0, 0, 0]` to `origin`, including any padding. Each stored block must fit inside the scene.
- `placement.toWorld([x, y, z])` returns the position in the receiving scene. For nested parts, use `outer.toWorld(inner.toWorld(point))`.

Placement copies block states and block entity NBT. Later changes to a copy leave the original intact.
Explicit air clears existing blocks. Unwritten cells leave them in place.
Translation preserves orientation and the values inside NBT. It does not rewrite coordinates embedded in tags.
See [terrain placement](terrain.md) for uneven ground.
