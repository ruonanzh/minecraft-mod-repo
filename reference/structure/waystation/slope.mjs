// A separate preview for the 9 x 10 x 9 waystation and its merchant variant.
export default function slope(api) {
  const origin = [-12, 56, -12]
  const structure = api.createStructure([25, 20, 25])
  const ground = api.heightmap([25, 25], x => 8 + Math.round((x + origin[0]) / 4))
  ground.fill(structure, (x, y, z, top) => y === top ? 'grass_block' : 'stone')

  // Use the minimum X and Z of the rotated footprint and the template's original size.
  const rotation = 270
  const at = api.projectStart(ground, [9, 10, 9], {
    origin, at: [-4, -4], rotation, startHeight: 0,
  })
  if (!process.argv.includes('--json')) console.log(JSON.stringify({ at, rotation }))
  return { structure, terrain: { origin } }
}
