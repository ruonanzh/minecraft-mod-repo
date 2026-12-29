import { NbtCompound } from '../../vendor/structure/lodestone.mjs'

const air = new Set(['minecraft:air', 'minecraft:cave_air', 'minecraft:void_air'])

export function isAir(state) {
  return air.has(state.getName().toString())
}

export function bounds(part) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const { pos, state } of part.getBlocks()) {
    if (isAir(state)) continue
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], pos[i])
      max[i] = Math.max(max[i], pos[i])
    }
  }
  return min[0] === Infinity ? null : { min, max }
}

function isPosition(value) {
  return Array.isArray(value) && value.length === 3 && [...value].every(Number.isInteger)
}

export function place(scene, part, origin) {
  if (!isPosition(origin)) throw new Error('place: expected an integer [x, y, z] origin')
  const [dx, dy, dz] = origin
  const translate = ([x, y, z]) => [x + dx, y + dy, z + dz]
  const blocks = part.getBlocks()

  // Check only explicitly placed blocks, including any air meant to clear space.
  for (const { pos } of blocks) {
    const target = translate(pos)
    if (!scene.isInside(target)) {
      throw new Error(`Cannot add block at ${target} outside the structure bounds ${scene.getSize()}`)
    }
  }
  for (const { pos, state, nbt } of blocks) {
    // Structure.clone() shares block entity tags. Keep each copy independent.
    const copy = nbt ? NbtCompound.fromJson(nbt.toJson()) : undefined
    scene.addBlock(translate(pos), state.getName(), { ...state.getProperties() }, copy)
  }
  return {
    toWorld(position) {
      if (!isPosition(position)) throw new Error('toWorld: expected an integer [x, y, z] position')
      return translate(position)
    },
  }
}
