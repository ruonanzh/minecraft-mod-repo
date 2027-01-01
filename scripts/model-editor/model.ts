import * as T from "three";
import { resolveModel, resolveFaceTexture } from "./vendor/modelResolver";
import { elementProblems, DIRS } from "./vendor/modelEdit";
import { quad } from "./vendor/geometry";
export { modelTextures } from "./vendor/modelResolver";
const chess = { w: 2, h: 2, p: [223, 66, 167, 255, 54, 35, 60, 255, 54, 35, 60, 255, 223, 66, 167, 255] };
export const lit = { north: 1, south: 0.93, east: 0.83, west: 0.79, up: 1.13, down: 0.61 };
function vec(a, n = 3) {
  return Array.isArray(a) && a.length === n && a.every(Number.isFinite);
}
export function resolve(json, lookup = (_path: string) => undefined) {
  if (
    !json ||
    Array.isArray(json) ||
    typeof json !== "object" ||
    (json.parent != null && typeof json.parent !== "string")
  )
    throw Error("Expected a Java model JSON object.");
  const m = resolveModel(
    { json: (path) => (path === "assets/@current/models/root.json" ? json : lookup(path)) },
    "@current:root",
  );
  if (!m.elements.length) throw Error("No static elements found. Check the model and its parent.");
  for (const [i, e] of m.elements.entries()) {
    const r = e?.rotation;
    if (
      !vec(e?.from) ||
      !vec(e?.to) ||
      elementProblems(e).length ||
      e.from.some((v, j) => v > e.to[j]) ||
      (r && (!vec(r.origin) || !["x", "y", "z"].includes(r.axis)))
    )
      throw Error("Check the coordinates, faces and rotation of element " + (i + 1) + ".");
    for (const [d, f] of Object.entries(e.faces)) {
      if (
        !DIRS.includes(d) ||
        !f ||
        typeof f.texture !== "string" ||
        (f.uv && !vec(f.uv, 4)) ||
        ![0, 90, 180, 270].includes(f.rotation ?? 0)
      )
        throw Error("Check the texture and UVs of element " + (i + 1) + ".");
    }
  }
  return m;
}
export function scene(m, textures = {}, hidden = new Set()) {
  const pos = [],
    uv = [],
    idx = [],
    faceMap = [],
    quads = [],
    missing = new Set<string>();
  m.elements.forEach((el, elementIndex) => {
    if (hidden.has(elementIndex)) return;
    for (const [face, f] of Object.entries(el.faces)) {
      const { corners, uv: coords } = quad(el, face, f),
        n = pos.length / 3,
        info = { elementIndex, face };
      const key = resolveFaceTexture(m.textures, f.texture),
        tex = textures[key];
      if (!tex) missing.add(key ?? f.texture);
      for (let i = 0; i < 4; i++) {
        pos.push(...corners[i]);
        uv.push(...coords[i]);
      }
      idx.push(n, n + 3, n + 2, n, n + 2, n + 1);
      faceMap.push(info, info);
      quads.push({ ...info, tex: tex ?? chess, shade: el.shade === false ? 1 : lit[face] });
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const obj = new T.Mesh(g, new T.MeshBasicMaterial());
  obj.userData.faceMap = faceMap;
  return { obj, quads, missing };
}
export function camera(w, h, { yaw = -29, pitch = 22, zoom = 1, x = 0, y = 0 } = {}) {
  const rad = Math.PI / 180,
    sc = Math.min(w / 20, h / 21) * zoom,
    dx = w / 2 / sc,
    dy = h / 2 / sc;
  const cam = new T.OrthographicCamera(-dx - x, dx - x, dy - y, -dy - y, 0.01, 300);
  const c = Math.cos(pitch * rad),
    v = new T.Vector3(8, 7.9, 8);
  cam.position
    .set(Math.sin(yaw * rad) * c, Math.sin(pitch * rad), -Math.cos(yaw * rad) * c)
    .multiplyScalar(100)
    .add(v);
  cam.lookAt(v);
  cam.updateMatrixWorld();
  return cam;
}
export function project(v, cam, w, h) {
  const p = new T.Vector3(...v).project(cam);
  return [((p.x + 1) * w) / 2, ((1 - p.y) * h) / 2, -p.z];
}
export function render(model, cam, w, h, selected = -1, only = "", outline = 2, picking?: Int32Array) {
  const depth = new Float32Array(w * h).fill(-Infinity),
    ids = (picking ?? new Int16Array(w * h)).fill(-1),
    rgba = new Uint8ClampedArray(w * h * 4);
  const a = model.obj.geometry.attributes,
    positions = a.position.array,
    uv = a.uv.array;
  function tri(a, b, c, tex, lit, k, mark) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      det = ux * vy - uy * vx;
    if (det >= -1e-6) return;
    const left = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))),
      top = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))),
      right = Math.min(w, Math.ceil(Math.max(a[0], b[0], c[0]))),
      bottom = Math.min(h, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++) {
        const X = x + 0.5 - a[0],
          Y = y + 0.5 - a[1],
          s = (X * vy - Y * vx) / det,
          t = (Y * ux - X * uy) / det,
          l = 1 - s - t;
        if (Math.min(s, t, l) < -1e-6) continue;
        const z = a[2] * l + b[2] * s + c[2] * t,
          n = y * w + x;
        if (z < depth[n]) continue;
        const u = Math.min(tex.w - 1, Math.max(0, Math.floor((a[3] * l + b[3] * s + c[3] * t) * tex.w))),
          v = Math.min(tex.h - 1, Math.max(0, Math.floor((1 - a[4] * l - b[4] * s - c[4] * t) * tex.h))),
          q = (tex.w * v + u) * 4;
        if (tex.p[q + 3] < 128) continue;
        depth[n] = z;
        ids[n] = picking || mark ? k : -2;
        for (let j = 0; j < 3; j++) rgba[4 * n + j] = tex.p[q + j] * lit;
        if (mark && only) {
          rgba[n * 4] = 0.67 * rgba[n * 4] + 84;
          rgba[n * 4 + 1] = 0.67 * rgba[n * 4 + 1] + 66;
          rgba[n * 4 + 2] = 0.67 * rgba[n * 4 + 2] + 18;
        }
        rgba[4 * n + 3] = 255;
      }
  }
  model.quads.forEach(({ tex, shade, elementIndex: k, face }, f) => {
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => {
      let n = f * 4 + i;
      return [...project(positions.subarray(n * 3, n * 3 + 3), cam, w, h), uv[n * 2], uv[n * 2 + 1]];
    });
    const mark = k === selected && (!only || face === only);
    tri(a, d, c, tex, shade, k, mark);
    tri(a, c, b, tex, shade, k, mark);
  });
  if (selected >= 0)
    for (let i = 0; i < ids.length; i++)
      if (ids[i] === selected) {
        for (let offset of [outline, -outline, outline * w, -outline * w])
          if (ids[i + offset] !== selected) {
            rgba.set([255, 240, 148, 255], 4 * i);
            break;
          }
      }
  return rgba;
}

const angles = {
  perspective: [-29, 22],
  front: [0, 0],
  back: [180, 0],
  left: [90, 0],
  right: [-90, 0],
  top: [0, 89.99],
  bottom: [0, -89.99],
};

function previewFrame(model, size, [yaw, pitch], focus?: Set<number>) {
  const cam = camera(size, size, { yaw, pitch });
  if (focus) {
    // Fit the transformed face vertices in camera space, including rotated parts.
    const positions = model.obj.geometry.attributes.position;
    const bounds = new T.Box2();
    const v = new T.Vector3();
    model.quads.forEach(({ elementIndex }, face) => {
      if (!focus.has(elementIndex)) return;
      for (let i = 0; i < 4; i++) {
        v.fromBufferAttribute(positions, face * 4 + i).applyMatrix4(cam.matrixWorldInverse);
        bounds.expandByPoint(new T.Vector2(v.x, v.y));
      }
    });
    if (!bounds.isEmpty()) {
      const { x, y } = bounds.getCenter(new T.Vector2());
      const span = bounds.getSize(new T.Vector2());
      const half = Math.max(span.x, span.y, 0.01) * 0.6;
      cam.left = x - half;
      cam.right = x + half;
      cam.top = y + half;
      cam.bottom = y - half;
      cam.updateProjectionMatrix();
    }
  }
  return render(model, cam, size, size);
}

export function renderView(model, view = "four", focus?: Set<number>) {
  const size = 768;
  if (view === "four") return contact(model, size / 2, focus);
  return previewFrame(model, size, angles[view], focus);
}

export const views = [angles.perspective, angles.front, angles.left, [151, 22]];
export function contact(model, n = 384, focus?: Set<number>) {
  const w = 2 * n,
    rgba = new Uint8ClampedArray(w * w * 4);
  views.forEach((angle, i) => {
    const frame = previewFrame(model, n, angle, focus);
    for (let y = 0; y < n; y++)
      rgba.set(
        frame.subarray(y * n * 4, (y + 1) * n * 4),
        ((Math.floor(i / 2) * n + y) * w + (i % 2) * n) * 4,
      );
  });
  return rgba;
}
