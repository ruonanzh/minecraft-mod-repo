import { scene, camera, project, render, contact } from "./model";
import { pickFace } from "./vendor/face-picker";
import { t } from "./locale";
const el = (id) => document.getElementById(id),
  cv = el("view") as HTMLCanvasElement,
  ctx = cv.getContext("2d"),
  layer = document.createElement("canvas"),
  lc = layer.getContext("2d");
let cam,
  model,
  index = -1,
  face = "",
  onPick,
  drag,
  frame = 0,
  grid = true;
export let view = { yaw: -30, pitch: 20, zoom: 1, x: 0, y: 0 };
export function display(m, textures, hidden, k, only, fn) {
  model?.obj.geometry.dispose();
  model?.obj.material.dispose();
  model = scene(m, textures, hidden);
  index = k;
  face = only;
  onPick = fn;
  draw();
  return model.missing;
}
function fit() {
  return Math.min(1, (1 - 135 / Math.max(cv.clientHeight, 280)) * 1.05);
}
function draw() {
  if (!model) return;
  const w = cv.width,
    h = cv.height;
  cam = camera(w, h, { ...view, zoom: view.zoom * fit() });
  ctx.clearRect(0, 0, w, h);
  const at = (v) => project(v, cam, w, h),
    s = Math.min(w / 20, h / 21) * view.zoom * fit();
  if (grid) {
    ctx.save();
    ctx.lineWidth = Math.max(0.7, w / 1000);
    for (let i = -4; i <= 20; i++) {
      ctx.strokeStyle = i === 0 || i === 16 ? "#738d7d60" : "#78957d24";
      for (let [a, b] of [
        [
          [i, 0, -4],
          [i, 0, 20],
        ],
        [
          [-4, 0, i],
          [20, 0, i],
        ],
      ]) {
        ctx.beginPath();
        let [x, y] = at(a),
          [u, v] = at(b);
        ctx.moveTo(x, y);
        ctx.lineTo(u, v);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  if (view.pitch > 0) {
    ctx.save();
    const [x, y] = at([8, 0.25, 8]);
    ctx.translate(x, y);
    ctx.scale(s * 9, s * (0.55 + Math.sin((view.pitch * Math.PI) / 180) * 5));
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, "#182e2560");
    grad.addColorStop(1, "#24392400");
    ctx.fillStyle = grad;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  lc.putImageData(
    new ImageData(
      render(model, cam, w, h, index, face, Math.max(2, Math.round((2 * w) / cv.clientWidth))),
      w,
      h,
    ),
    0,
    0,
  );
  ctx.drawImage(layer, 0, 0);
  showNormal();
  const axis = (el("axis") as HTMLCanvasElement).getContext("2d"),
    base = at([0, 0, 0]);
  axis.clearRect(0, 0, 160, 160);
  ["X", "Y", "Z"].forEach((t, i) => {
    let [x, y] = at([+(i === 0), +(i === 1), +(i === 2)]);
    x = 80 + (54 * (x - base[0])) / s;
    y = 80 + (54 * (y - base[1])) / s;
    axis.strokeStyle = axis.fillStyle = ["#cb6748", "#348665", "#497fa0"][i];
    axis.lineWidth = 3;
    axis.beginPath();
    axis.moveTo(80, 80);
    axis.lineTo(x, y);
    axis.stroke();
    axis.beginPath();
    axis.arc(x, y, 14, 0, Math.PI * 2);
    axis.fill();
    axis.fillStyle = "white";
    axis.font = "bold 18px Arial";
    axis.textAlign = "center";
    axis.fillText(t, x, y + 6);
  });
  el("scale").textContent = Math.round(view.zoom * 100) + "%";
  for (const btn of document.querySelectorAll(".presets button"))
    btn.classList.toggle(
      "active",
      btn.id === "home"
        ? (view.yaw === -30 || view.yaw === 330) && view.pitch === 20
        : btn.dataset.angle === "top"
          ? view.pitch === 89.99
          : view.pitch === 0 && Number(btn.dataset.angle) === view.yaw,
    );
}
// Project the actual oriented vertices, including the element's own rotation.
function showNormal() {
  const arrow = el("normal");
  const q =
    face && index >= 0
      ? model.quads.findIndex((item) => item.elementIndex === index && item.face === face)
      : -1;
  arrow.hidden = q < 0;
  if (q < 0) return;
  const attr = model.obj.geometry.attributes.position;
  const points = [0, 1, 2, 3].map((i) => [0, 1, 2].map((j) => attr.array[(4 * q + i) * 3 + j]));
  const center = points[0].map((_, j) => points.reduce((sum, v) => sum + v[j] / 4, 0));
  const a = points[3].map((v, j) => v - points[0][j]),
    b = points[1].map((v, j) => v - points[0][j]);
  const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = Math.hypot(...n);
  if (len === 0) {
    arrow.hidden = true;
    return;
  }
  const w = cv.clientWidth,
    h = cv.clientHeight;
  const [x, y, z] = project(center, cam, w, h);
  const [tx, ty, tz] = project(
    center.map((v, j) => v + n[j] / len),
    cam,
    w,
    h,
  );
  const dx = tx - x,
    dy = ty - y;
  arrow.style.left = x + "px";
  arrow.style.top = y + "px";
  const headOn = Math.hypot(dx, dy) < 0.12 * Math.min(w / 20, h / 21) * view.zoom * fit();
  arrow.dataset.mode = headOn ? (tz >= z ? "out" : "in") : "side";
  arrow.style.transform = "rotate(" + Math.atan2(dy, dx) + "rad)";
  arrow.classList.toggle("rear", tz < z);
}
function schedule() {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
}
function resize() {
  let w = cv.clientWidth,
    h = cv.clientHeight,
    r = Math.min(Math.max(devicePixelRatio, 1.4), 1400 / Math.max(w, h));
  cv.width = layer.width = Math.max(1, Math.round(w * r));
  cv.height = layer.height = Math.max(1, Math.round(h * r));
  draw();
}
new ResizeObserver(resize).observe(cv);
resize();
export function reset(yaw = -30, pitch = 20) {
  view = { yaw, pitch, x: 0, y: 0, zoom: 1 };
  draw();
}
el("home").onclick = () => reset();
cv.ondblclick = (e) => {
  if (model && !pickFace(e, cv, cam, model.obj)) reset();
};
for (let b of document.querySelectorAll("[data-angle]"))
  b.onclick = () => (b.dataset.angle === "top" ? reset(0, 89.99) : reset(+b.dataset.angle, 0));
function zoom(f) {
  view.zoom = Math.min(4, Math.max(0.4, Math.round(f * 10) / 10));
  schedule();
}
el("grid").onclick = () => {
  grid = !grid;
  el("grid").classList.toggle("active", grid);
  el("stage").classList.toggle("dots", grid);
  draw();
};
el("stage").classList.add("dots");
el("less").onclick = () => zoom(view.zoom - 0.1);
el("scale").onclick = () => zoom(1);
el("more").onclick = () => zoom(view.zoom + 0.1);
cv.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (drag || !model) return;
    const direction = -Math.sign(e.deltaY || e.deltaX);
    if (!direction) return;
    if (!e.shiftKey && onPick && index >= 0 && face) {
      document.activeElement?.blur();
      onPick?.stretch(direction);
    } else zoom(view.zoom + direction * 0.1);
  },
  { passive: false },
);
// Invert the projection of the two axes that face the viewport most directly.
function movementPlane(camera, w, h) {
  const origin = project([0, 0, 0], camera, w, h);
  const axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((v) => {
    const p = project(v, camera, w, h);
    return [p[0] - origin[0], p[1] - origin[1]];
  });
  const pair = [
    [0, 1],
    [1, 2],
    [0, 2],
  ]
    .map(([i, j]) => {
      const [a, b] = axes[i],
        [c, d] = axes[j];
      return { i, j, a, b, c, d, det: a * d - b * c };
    })
    .sort((a, b) => Math.abs(b.det) - Math.abs(a.det))[0];
  const { i, j, a, b, c, d, det } = pair;
  return (dx, dy, step) => {
    const delta = [0, 0, 0];
    delta[i] = Math.round((dx * d - dy * c) / det / step) * step;
    delta[j] = Math.round((dy * a - dx * b) / det / step) * step;
    return delta;
  };
}
const snap = (x, step) => Math.round(x / step) * step;
const hud = el("movement");
cv.oncontextmenu = (e) => e.preventDefault();
cv.onauxclick = (e) => e.preventDefault();
cv.onpointerdown = (e) => {
  if (!model || drag || e.button > 2) return;
  e.preventDefault();
  document.activeElement?.blur();
  const hit = onPick && pickFace(e, cv, cam, model.obj);
  const mode =
    e.button === 2
      ? "pan"
      : e.button === 0 && e.shiftKey
        ? onPick && index >= 0
          ? "move"
          : "empty"
        : "rotate";
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    v: { ...view },
    mode,
    hit,
    alt: e.altKey,
    step: +el("snap").value,
    project: movementPlane(cam, cv.clientWidth, cv.clientHeight),
  };
  cv.setPointerCapture(e.pointerId);
};
function motion(e) {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  if (!drag.moved) {
    drag.moved = true;
    cv.dataset.drag = drag.mode;
    if (drag.mode === "move") drag.transaction = onPick.start(index);
  }
  const { mode, v, step } = drag;
  if (mode === "move") {
    const delta = drag.project(dx, dy, step);
    if (drag.last === delta.join()) return;
    drag.last = delta.join();
    const applied = drag.transaction.preview(delta);
    hud.textContent = applied.map((d, j) => "XYZ"[j] + " " + (d > 0 ? "+" : "") + d).join("    ");
  } else if (mode === "rotate") {
    view.yaw = ((snap(v.yaw + dx * 0.46, 5) % 360) + 360) % 360;
    view.pitch = Math.min(89.99, Math.max(-89.99, snap(v.pitch + dy * 0.4, 5)));
    if (dx === 0 && dy === 0) Object.assign(view, v);
    hud.textContent =
      t("水平 ", "水平 ", "Yaw ") +
      Math.round(view.yaw) +
      t("°    俯仰 ", "°    俯仰 ", "°    Pitch ") +
      Math.round(view.pitch) +
      "°";
    schedule();
  } else if (mode === "pan") {
    const s = Math.min(cv.clientWidth / 20, cv.clientHeight / 21) * v.zoom * fit();
    view.x = v.x + snap(dx / s, step);
    view.y = v.y - snap(dy / s, step);
    schedule();
    return;
  } else return;
  hud.hidden = false;
}
cv.onpointermove = motion;
function finish(cancel = false) {
  if (!drag) return;
  const t = drag;
  drag = null;
  if (cv.hasPointerCapture(t.id)) cv.releasePointerCapture(t.id);
  delete cv.dataset.drag;
  hud.hidden = true;
  if (cancel) Object.assign(view, t.v);
  if (t.transaction) t.transaction.end(cancel);
  else if (cancel) draw();
}
cv.onpointerup = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  motion(e);
  const { mode, moved, hit, alt } = drag;
  finish();
  if (!moved && onPick) {
    if (e.button === 0) onPick.choose(hit?.elementIndex ?? -1, alt ? "" : (hit?.face ?? ""));
    if (mode === "pan") {
      const d = hit && face && index === hit.elementIndex ? hit.face : "";
      onPick.menu(hit?.elementIndex ?? -1, e.clientX, e.clientY, d);
    }
  }
};
cv.onpointercancel = cv.onlostpointercapture = (e) => {
  if (drag?.id === e.pointerId) finish(true);
};
window.addEventListener("blur", () => finish(true));
document.addEventListener(
  "keydown",
  (e) => {
    if (drag && (e.key === "Escape" || e.ctrlKey || e.metaKey)) {
      finish(true);
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true,
);
export function sheet() {
  const can = document.createElement("canvas");
  can.width = can.height = 896;
  const x = can.getContext("2d");
  x.fillStyle = "#eff2e9";
  x.fillRect(0, 0, 896, 896);
  const temp = document.createElement("canvas");
  temp.width = temp.height = 896;
  temp.getContext("2d").putImageData(new ImageData(contact(model, 448), 896, 896), 0, 0);
  x.drawImage(temp, 0, 0);
  x.fillStyle = "#6e8177";
  x.font = "bold 14px Arial";
  [
    t("01    立体", "01    立體", "01    3D"),
    t("02    正面", "02    正面", "02    Front"),
    t("03    侧面", "03    側面", "03    Side"),
    t("04    背面", "04    背面", "04    Back"),
  ].forEach((v, i) => x.fillText(v, 18 + (i % 2) * 448, 29 + Math.floor(i / 2) * 448));
  x.fillStyle = "#ccd4cb";
  x.fillRect(447, 0, 1, 896);
  x.fillRect(0, 447, 896, 1);
  return can;
}
