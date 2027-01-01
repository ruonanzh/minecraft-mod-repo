import buildWaystation from '../structure/waystation/build.mjs'

// Use the waystation's existing world generation data and supply chest.
export default function build(api) {
  const station = buildWaystation(api)
  const door = { facing: 'north', hinge: 'left', open: 'false', powered: 'false' }
  api.setBlock(station.structure, [4, 1, 2], 'spruce_door', { ...door, half: 'lower' })
  api.setBlock(station.structure, [4, 2, 2], 'spruce_door', { ...door, half: 'upper' })
  api.fill(station.structure, [3, 1, 4], [5, 1, 4], 'stripped_spruce_log[axis=x]')

  const merchant = {
    id: 'minecraft:villager',
    pos: [4.5, 1, 5.5],
    rotation: [180, 0],
    nbt: {
      CustomName: JSON.stringify({ text: 'Rowan' }),
      // This stationary merchant has no work schedule or automatic restock.
      NoAI: true,
      VillagerData: { type: 'minecraft:plains', profession: 'minecraft:cartographer', level: 1 },
      Offers: {
        Recipes: [{
          buy: { id: 'minecraft:emerald', count: 2 },
          sell: { id: 'minecraft:compass', count: 1 },
          maxUses: 2,
          xp: 0,
          rewardExp: false,
          priceMultiplier: 0,
        }],
      },
    },
  }
  return { ...station, entities: [merchant] }
}
