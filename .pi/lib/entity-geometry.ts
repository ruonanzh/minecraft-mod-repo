import * as renderer from "../../vendor/minecraft-model/render.js";
import { previewUnit } from "./art-views.ts";
import type { EntityLayers } from "./entity-layers.ts";
import { staticTexture } from "./model-preview.ts";
import { encodePng } from "./png.ts";

type Layer = EntityLayers[string];

// VertexConsumer emits counterclockwise corners as seen from outside.
// Choose the nearest preview camera by the transformed normal. In that
// camera, minimize screen X + Y to find the upper-left corner.
function surface(vertices: number[][], width: number, height: number) {
  const [, , , , , nx, ny, nz] = vertices[0];
  const axis = Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz));
  const face =
    axis === Math.abs(nz)
      ? nz < 0
        ? "front"
        : "back"
      : axis === Math.abs(nx)
        ? nx < 0
          ? "left"
          : "right"
        : ny < 0
          ? "top"
          : "bottom";
  const projected = vertices.map(([x, y, z]) => {
    switch (face) {
      case "front":
        return x + y;
      case "back":
        return -x + y;
      case "left":
        return -z + y;
      case "right":
        return z + y;
      case "top":
        return x - z;
      case "bottom":
        return x + z;
    }
  });
  const start = projected.indexOf(Math.min(...projected));
  const uv = [0, 3, 2, 1].flatMap((i) => {
    const [, , , u, v] = vertices[(start + i) % 4];
    return [u * width, v * height];
  });
  return { face, uv };
}

// Opposite corners identify the same atlas region even after a mirror or turn.
export function uvBounds(uv: number[]) {
  const [x, y, , , u, v] = uv;
  return [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)].map(
    (n) => +n.toFixed(3),
  );
}

export function entityParts(cubes: Layer, width: number, height: number) {
  const regions = new Map<string, string[]>();
  const ids = new Map<string, number>();
  const parts = cubes.map(([path, cube, vertices]) => {
    const faces = [];
    const areas = [];
    for (let j = 0; j < vertices.length; j += 4) {
      const face = surface(vertices.slice(j, j + 4), width, height);
      const key = uvBounds(face.uv).join(",");
      const region = ids.get(key) ?? ids.size + 1;
      ids.set(key, region);
      faces.push({ ...face, region });
      areas.push(key);
    }
    const key = areas.sort().join(";");
    const group = regions.get(key) ?? [];
    group.push(path + "#" + cube);
    regions.set(key, group);
    return { path, cube, faces, group };
  });
  return parts.map(({ path, cube, faces, group }) => ({
    path,
    cube,
    faces,
    sharedWith: group.filter((name) => name !== path + "#" + cube),
  }));
}

export function renderEntityModel(
  cubes: Layer,
  bytes: Buffer,
  view: renderer.ModelView = "four",
  focus?: string,
): Buffer {
  return encodePng(entityPixels(cubes, staticTexture(bytes), view, focus), {
    opaque: true,
    background: "#eff2e9",
  });
}

// A guide can assign an unlit color to each face, including overlapping UVs.
type Texture = ReturnType<typeof staticTexture> & {
  crop?: { x: number; y: number; width: number; height: number };
};
export function entityPixels(
  cubes: Layer,
  source: Texture | ((part: number, face: number) => Texture),
  view: renderer.ModelView = "four",
  focus?: string,
  sequence?: Layer[],
) {
  const part = focus?.trim().toLowerCase();
  if (part === "")
    throw Error(
      "MODEL_FOCUS: Supply a nonempty part name fragment or omit focus.",
    );
  const names = cubes.map(([path, cube]) => path + "#" + cube);
  const frame = new Set<number>();
  names.forEach((name, i) => {
    if (!part || name.toLowerCase().includes(part)) frame.add(i);
  });
  if (!frame.size)
    throw Error(
      "MODEL_FOCUS: No matching parts for " +
        JSON.stringify(focus) +
        ". Parts: " +
        names.slice(0, 8).join(", ") +
        ". Use a part name fragment or omit focus.",
    );

  const geometry = renderer.scene(
    { elements: [], textures: {}, chain: [] },
    {},
  );
  const positions = [],
    uvs = [];
  for (const [elementIndex, [path, , vertices]] of cubes.entries()) {
    for (let j = 0; j < vertices.length; j += 4) {
      const [, , , , , nx, ny, nz] = vertices[j];
      const shade =
        1 +
        Math.max(0, -ny) * 0.13 -
        Math.max(0, ny) * 0.39 -
        Math.abs(nx) * 0.18 -
        Math.max(0, nz) * 0.07;
      const flat = typeof source === "function";
      const tex = flat ? source(elementIndex, j / 4) : source;
      geometry.quads.push({
        tex,
        elementIndex,
        face: path,
        shade: flat ? 1 : shade,
      });
      // Match the block renderer's winding, upward Y axis and UV origin.
      for (const k of [0, 3, 2, 1]) {
        const [x, y, z, u, v] = vertices[j + k];
        positions.push(8 - x, 24 - y, 8 + z);
        const crop = tex.crop;
        if (crop) {
          uvs.push(
            (u * crop.width - crop.x) / tex.w,
            1 - (v * crop.height - crop.y) / tex.h,
          );
        } else uvs.push(u, 1 - v);
      }
    }
  }
  if (sequence) {
    // The renderer frames selected quads. Zero-area corner quads contribute
    // to the shared camera bounds without drawing or changing depth.
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const pose of sequence)
      for (const i of frame)
        for (const v of pose[i][2])
          for (let axis = 0; axis < 3; axis++) {
            lo[axis] = Math.min(lo[axis], v[axis]);
            hi[axis] = Math.max(hi[axis], v[axis]);
          }
    const elementIndex = cubes.length;
    frame.add(elementIndex);
    for (const x of [lo[0], hi[0]])
      for (const y of [lo[1], hi[1]])
        for (const z of [lo[2], hi[2]]) {
          geometry.quads.push({ ...geometry.quads[0], elementIndex });
          for (let i = 0; i < 4; i++) {
            positions.push(8 - x, 24 - y, 8 + z);
            uvs.push(0, 0);
          }
        }
  }
  const attributes = geometry.obj.geometry.attributes;
  attributes.position = new attributes.position.constructor(positions, 3);
  attributes.uv = new attributes.uv.constructor(uvs, 2);
  const size = view === "four" ? 4 * previewUnit : 768;
  const pixels =
    view === "four"
      ? renderer.contact(geometry, size / 2, frame)
      : renderer.renderView(geometry, view, frame);
  return { width: size, height: size, rgba: Buffer.from(pixels) };
}
