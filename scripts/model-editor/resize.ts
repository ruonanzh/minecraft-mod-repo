import { defaultUV, quad } from "./vendor/geometry.ts";
import { t } from "./locale.ts";
import type { FaceDir, ModelElement, ModelFace, Vec3 } from "./vendor/modelResolver";

const unit: ModelElement = { from: [0, 0, 0], to: [1, 1, 1], faces: {} };
const epsilon = 1e-9;
const clean = (x: number) => Math.round(Math.min(16, Math.max(0, x)) * 1e10) / 1e10;

// Ask the renderer which UV endpoints correspond to the low and high ends
// of this local axis. Face rotation matters, the part's world transform does not.
function endpoints(dir: FaceDir, rotation: number | undefined, axis: number) {
  const { corners, uv } = quad(unit, dir, { texture: "#unit", rotation, uv: [0, 0, 16, 16] });
  const j = [1, 3].find((k) => corners[k][axis] !== corners[0][axis]);
  if (j === undefined) return; // The two end faces keep their entire texture.
  const u = uv[0][0] !== uv[j][0];
  const index = (k: number) => (u ? 2 * uv[k][0] : 1 + 2 * (1 - uv[k][1]));
  return corners[0][axis] === 0 ? [index(0), index(j)] : [index(j), index(0)];
}

// Use a stable reference so a reversal restores the original crop even
// after the UV window had to move away from the edge of the texture.
export function resizeEdge(
  p: ModelElement,
  axis: number,
  edge: "from" | "to",
  next: number,
  base: ModelElement,
) {
  const from: Vec3 = [...p.from],
    to: Vec3 = [...p.to];
  (edge === "from" ? from : to)[axis] = next;
  if (to[axis] <= from[axis])
    throw Error(
      t(
        "尺寸不能缩到零。可在右侧调小吸附步长。",
        "尺寸不能縮到零。可在右側調小吸附間距。",
        "Keep the size above zero. Try a smaller snap step.",
      ),
    );
  if (next < -16 || next > 32)
    throw Error(
      t("已到模型坐标边界。", "已到模型座標邊界。", "That is the edge of the model area."),
    );
  if (next === p[edge][axis]) return;
  const length = base.to[axis] - base.from[axis];
  const pending: [ModelFace, ModelFace["uv"]][] = [];
  for (const dir of Object.keys(p.faces) as FaceDir[]) {
    const f = p.faces[dir]!,
      ref = base.faces[dir]!;
    const pair = endpoints(dir, f.rotation, axis);
    if (!pair) continue;
    const [lo, hi] = pair;
    const raw = ref.uv ?? defaultUV(dir, base.from, base.to);
    if (!length && ref.uv && raw[lo] !== raw[hi])
      throw Error(
        t(
          "零厚度的面没有可用的像素密度。请另加方块。",
          "厚度為零的面無法調整像素密度。請另外新增方塊。",
          "This face has no thickness. Add another cube.",
        ),
      );
    const slope = length ? (raw[hi] - raw[lo]) / length : ref.uv ? 0 : Math.sign(hi - lo);
    const a = raw[lo] + (from[axis] - base.from[axis]) * slope;
    const b = raw[hi] + (to[axis] - base.to[axis]) * slope;
    if (Math.abs(b - a) > 16 + epsilon)
      throw Error(
        t(
          "按原像素密度取图会超过 16 格。请缩短部件或另加方块。",
          "維持像素密度會超過 16 格。請縮短部件或另外新增方塊。",
          "This would stretch the texture beyond 16 units. Shorten the part or add a cube.",
        ),
      );
    const shift = Math.min(a, b) < 0 ? -Math.min(a, b) : Math.min(0, 16 - Math.max(a, b));
    const out: NonNullable<ModelFace["uv"]> = f.uv ? [...f.uv] : defaultUV(dir, p.from, p.to);
    const original = base.from[axis] === from[axis] && base.to[axis] === to[axis];
    out[lo] = original ? raw[lo] : clean(a + shift);
    out[hi] = original ? raw[hi] : clean(b + shift);
    const auto = defaultUV(dir, from, to);
    const implicit = !ref.uv && auto.every((v, k) => Math.abs(out[k] - v) < epsilon);
    pending.push([f, implicit ? undefined : out]);
  }
  // Commit only after all adjacent faces fit.
  p[edge][axis] = next;
  for (const [face, rect] of pending) {
    if (rect) face.uv = rect;
    else delete face.uv;
  }
}
