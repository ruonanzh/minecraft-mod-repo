// Coordinate-based selection keeps a material in place when the traversal order changes.
export function pick(x, y, z, entries) {
  let total = 0
  for (const [weight] of entries) {
    if (!Number.isFinite(weight) || weight < 0) throw new Error('pick: expected a finite nonnegative weight')
    total += weight
  }
  if (!Number.isFinite(total) || total <= 0) throw new Error('pick: expected a positive total weight')

  let h = Math.imul(Math.round(x), 374761393)
    + Math.imul(Math.round(y), 668265263)
    + Math.imul(Math.round(z), 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  const target = ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
  let end = 0
  for (const [weight, value] of entries) {
    end += weight
    if (target < end / total) return value
  }
}

function point(p) {
  return Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
}

function visitCircle(center, inner, outer, visit) {
  const [cx, cz] = center
  for (let x = Math.ceil(cx - outer); x <= cx + outer; x++) {
    for (let z = Math.ceil(cz - outer); z <= cz + outer; z++) {
      const distance = Math.hypot(x - cx, z - cz)
      if (distance > inner && distance <= outer) {
        visit({ x, z, distance, angle: Math.atan2(z - cz, x - cx) })
      }
    }
  }
}

export function forRing(center, { innerRadius, outerRadius }, visit) {
  if (!point(center)) throw new Error('forRing: expected a center [x, z]')
  if (!Number.isFinite(innerRadius) || !Number.isFinite(outerRadius)
      || innerRadius < 0 || innerRadius >= outerRadius) {
    throw new Error('forRing: expected 0 <= innerRadius < outerRadius')
  }
  visitCircle(center, innerRadius, outerRadius, visit)
}

export function forDisk(center, radius, visit) {
  if (!point(center)) throw new Error('forDisk: expected a center [x, z]')
  if (!Number.isFinite(radius) || radius < 0) throw new Error('forDisk: expected a nonnegative radius')
  visitCircle(center, -1, radius, visit)
}

// Uniform Catmull-Rom interpolation through b and c.
function interpolate(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

export function curve(points) {
  if (!Array.isArray(points) || points.length < 2 || !points.every(point)) {
    throw new Error('curve: expected at least two [x, z] points')
  }
  // Build once. Query the nearest point on each short segment, including the endpoints.
  const segments = []
  const steps = points.length === 2 ? 1 : 16
  let [x, z] = points[0]
  for (let i = 0; i < points.length - 1; i++) {
    const b = points[i], c = points[i + 1]
    const a = points[i - 1] ?? b, d = points[i + 2] ?? c
    for (let j = 1; j <= steps; j++) {
      const nextX = j === steps ? c[0] : interpolate(a[0], b[0], c[0], d[0], j / steps)
      const nextZ = j === steps ? c[1] : interpolate(a[1], b[1], c[1], d[1], j / steps)
      const dx = nextX - x, dz = nextZ - z
      segments.push({ x, z, dx, dz, lengthSq: dx * dx + dz * dz })
      x = nextX
      z = nextZ
    }
  }
  return {
    distance(x, z) {
      let best = Infinity
      for (const s of segments) {
        const dx = x - s.x, dz = z - s.z
        const t = s.lengthSq ? Math.max(0, Math.min(1, (dx * s.dx + dz * s.dz) / s.lengthSq)) : 0
        best = Math.min(best, (dx - t * s.dx) ** 2 + (dz - t * s.dz) ** 2)
      }
      return Math.sqrt(best)
    },
  }
}
