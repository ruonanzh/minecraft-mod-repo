import build from './build.mjs'

export default function terrain(api) {
  const { structure: house, metadata } = build(api)
  const site = api.createStructure([9, 13, 12])

  // The floor moves up three blocks in the template. Offset it with start_height.absolute = -3.
  api.place(site, house, [0, 3, 3])
  api.fill(site, [1, 0, 3], [7, 2, 10], 'cobblestone')

  // Extend the porch north. Clear headroom above the path and leave both sides unwritten.
  api.fill(site, [3, 0, 0], [5, 2, 2], 'cobblestone')
  api.fill(site, [3, 3, 0], [5, 3, 2], 'stone_bricks')
  api.fill(site, [3, 4, 0], [5, 6, 2], 'air')

  return { structure: site, metadata }
}
