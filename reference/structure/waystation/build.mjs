// The entrance faces north before the game rotates the template.
export default function build(api) {
  const house = api.createStructure([9, 10, 9])
  const set = (x, y, z, block) => api.setBlock(house, [x, y, z], block)
  const fill = (from, to, block) => api.fill(house, from, to, block)

  // Include air so the rigid template clears the interior and porch.
  fill([1, 0, 0], [7, 0, 7], 'stone_bricks')
  fill([2, 0, 1], [6, 0, 6], 'spruce_planks')
  fill([1, 1, 0], [7, 4, 7], 'air')
  set(4, 0, 4, 'lodestone')

  for (const x of [1, 7]) {
    fill([x, 1, 2], [x, 3, 7], 'calcite')
    fill([x, 2, 4], [x, 2, 5], 'light_blue_stained_glass')
    fill([x, 4, 0], [x, 4, 8], 'dark_oak_log[axis=z]')
  }
  for (const z of [2, 7]) {
    fill([1, 1, z], [7, 3, z], 'calcite')
    fill([1, 4, z], [7, 4, z], 'dark_oak_log[axis=x]')
    for (const x of [1, 3, 5, 7]) fill([x, 1, z], [x, 3, z], 'stripped_spruce_log')
    for (const x of [2, 6]) set(x, 2, z, 'light_blue_stained_glass')
    for (let y = 5; y <= 7; y++) {
      fill([y - 3, y, z], [11 - y, y, z], 'spruce_planks')
    }
    set(4, 6, z, 'ochre_froglight')
  }
  for (const x of [1, 7]) {
    fill([x, 1, 0], [x, 3, 0], 'dark_oak_log')
    set(x, 3, 1, 'lantern[hanging=true,waterlogged=false]')
  }
  fill([4, 1, 2], [4, 2, 2], 'air')
  set(2, 1, 6, 'crafting_table')
  const supplies = api.createBlockNbt({
    id: 'minecraft:chest',
    LootTable: 'waystation:chests/supplies',
  })
  api.setBlock(house, [4, 1, 6], 'minecraft:chest', { facing: 'north' }, supplies)
  set(6, 1, 6, 'bookshelf')
  set(6, 2, 6, 'lantern')

  for (let x = 0; x <= 8; x++) {
    const y = 4 + Math.min(x, 8 - x)
    const facing = x < 4 ? 'east' : 'west'
    for (let z = 0; z <= 8; z++) {
      const trim = z === 0 || z === 8
      const material = trim ? 'dark_oak' : 'waxed_weathered_cut_copper'
      set(x, y, z, x === 4 ? 'dark_oak_slab' : `${material}_stairs[facing=${facing}]`)
    }
  }
  fill([6, 5, 5], [6, 8, 5], 'bricks')
  set(6, 9, 5, 'brick_slab')
  return { structure: house, metadata: { name: 'waystation' } }
}
