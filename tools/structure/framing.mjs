import { isAir } from "./composition.mjs";

// Match the explicit-camera field of view in scripts/structure/viewer.js.
const slope = Math.tan((55 * Math.PI) / 360) / 1.1;
const aspect = 1024 / 768;

// Fit all eight corners against the four planes of the camera frustum.
function fit({ min, max }, target, yaw, pitch) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  const h = Math.sin(pitch),
    d = Math.cos(pitch);
  let distance = 2;
  for (const x of [min[0], max[0]]) {
    for (const z of [min[2], max[2]]) {
      const along = (x - target[0]) * s + (z - target[2]) * c;
      const side = (x - target[0]) * c - (z - target[2]) * s;
      for (const y of [min[1], max[1]]) {
        const vertical = (y - target[1]) * d - along * h;
        const depth = (y - target[1]) * h + along * d;
        distance = Math.max(
          distance,
          depth + Math.max(Math.abs(side) / aspect, Math.abs(vertical)) / slope,
        );
      }
    }
  }
  return [s * d, h, c * d].map((v, i) => target[i] + v * distance);
}

export function siteFraming(options) {
  const occupied = new Set();
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  let lowestExposed = Infinity;

  // The overlay already handles rotation, world offsets and clipping.
  function onBlock(pos, wasAir) {
    occupied.add(String(pos));
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], pos[i]);
      max[i] = Math.max(max[i], pos[i] + 1);
    }
    if (wasAir) lowestExposed = Math.min(lowestExposed, pos[1]);
  }

  function view(scene) {
    if (!occupied.size) return;
    // Skip piles and foundations that replace the water or soil.
    if (Number.isFinite(lowestExposed)) min[1] = lowestExposed;
    const target = options.target ?? min.map((v, i) => (v + max[i]) / 2);
    const limit = Math.hypot(...scene.getSize()) * 3;

    function clear(eye, point) {
      const steps = Math.min(
        Math.ceil(limit),
        Math.ceil(Math.hypot(...eye.map((v, i) => point[i] - v)) * 3),
      );
      if (!steps) return false;
      for (let k = 0; k < steps; k++) {
        const cell = eye.map((v, i) =>
          Math.floor(v + ((point[i] - v) * k) / steps),
        );
        const block = scene.getBlock(cell);
        if (!block || isAir(block.state)) continue;
        // A visible building face can hide its own interior.
        return k > 0 && occupied.has(String(cell));
      }
      return true;
    }

    const { camera } = options;
    if (camera && clear(camera, target))
      return { camera, target, adjusted: false };

    // Try the long side first. Check the center and both ends for obstructions.
    const axis = max[0] - min[0] >= max[2] - min[2] ? 0 : 2;
    const angle = axis === 0 ? 0.48 : Math.PI / 2 - 0.48;
    const ends = [min[axis] + 0.5, max[axis] - 0.5].map((v) =>
      target.map((n, i) => (i === axis ? v : n)),
    );
    const angles = [angle, -angle, angle + Math.PI, Math.PI - angle];
    if (camera)
      angles.unshift(Math.atan2(camera[0] - target[0], camera[2] - target[2]));
    let best,
      score = -1;
    for (const pitch of [0.49, 0.8, 1.1, 1.45]) {
      for (const yaw of angles) {
        const eye = fit({ min, max }, target, yaw, pitch);
        const visible =
          (clear(eye, target) ? 3 : 0) +
          ends.filter((p) => clear(eye, p)).length;
        if (visible > score) {
          best = { camera: eye, target, adjusted: !!camera };
          score = visible;
        }
        if (score === 5) return best;
      }
    }
    return best;
  }
  return { onBlock, view };
}
