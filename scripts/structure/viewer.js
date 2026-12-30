// Shared by the Mod Page editor and headless preview. The page supplies data only.
import {
  NbtFile,
  Structure,
  ThreeStructureRenderer,
  loadDefaultPackResources,
} from "@mattzh72/lodestone";
import { Vector3 } from "three";
import { siteControls } from "./site.js";

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const packs = loadDefaultPackResources({
  baseUrl: "file:///default-pack/",
  async fetch(url) {
    const key = url.split("/").pop();
    const data = bytes(DEFAULT_PACK[key]);
    return key.endsWith(".png")
      ? new Response(data, { headers: { "Content-Type": "image/png" } })
      : new Response(
          new Blob([data])
            .stream()
            .pipeThrough(new DecompressionStream("gzip")),
        );
  },
});
const day = {
  direction: [0.42, 0.85, 0.27],
  intensity: 1.12,
  ambientIntensity: 0.62,
  fillIntensity: 0.34,
};
const night = {
  direction: [-0.32, 0.5, -0.42],
  color: [0.62, 0.72, 1],
  ambientColor: [0.34, 0.43, 0.72],
  intensity: 0.28,
  ambientIntensity: 0.52,
  fillIntensity: 0.25,
  exposure: 0.91,
  emissive: { range: 18, intensity: 1.35 },
};
const Y = new Vector3(0, 1, 0);
function fit(blocks, center, direction, aspect, fov) {
  const right = direction.clone().cross(Y).normalize();
  const up = right.clone().cross(direction);
  const tangent = Math.tan((fov * Math.PI) / 360) / 1.09;
  // Fit the occupied blocks to each pair of frustum planes, ignoring empty corners.
  const point = new Vector3(),
    target = center.clone();
  function reach(axis, slope) {
    const n = direction.clone().addScaledVector(axis, 1 / slope);
    let far = -Infinity;
    for (const block of blocks) {
      if (block.state.getName().path === "air") continue;
      point.fromArray(block.pos).addScalar(0.5).sub(center);
      far = Math.max(far, point.dot(n));
    }
    return Number.isFinite(far)
      ? far + 0.5 * (Math.abs(n.x) + Math.abs(n.y) + Math.abs(n.z))
      : 1;
  }
  function span(axis, slope) {
    const a = reach(axis, slope),
      b = reach(axis, -slope);
    target.addScaledVector(axis, ((a - b) * slope) / 2);
    return (a + b) / 2;
  }
  return {
    target,
    distance: Math.max(span(right, tangent * aspect), span(up, tangent), 1),
  };
}
async function mount(root) {
  const canvas = root.querySelector("canvas");
  const button = (key) => root.querySelector('[data-view="' + key + '"]');
  const opts = JSON.parse(root.dataset.viewOptions || "{}");
  const building = Structure.fromNbt(
    NbtFile.read(bytes(root.dataset.mcStructure)).root,
  );
  let site;
  if (root.dataset.site) {
    const info = JSON.parse(root.dataset.site);
    const ground = NbtFile.read(bytes(info.terrain)).root;
    const positions = ground
      .getIntArray("pi_block_entities")
      .toSimplifiedJson();
    const entities = [];
    for (let i = 0; i < positions.length; i += 3)
      entities.push(positions.slice(i, i + 3));
    site = siteControls(
      root,
      Structure.fromNbt(ground),
      building,
      info,
      entities,
    );
  }
  const structure = site ? site.scene() : building;
  const size = structure.getSize();
  const { resources, assets } = await packs;
  // Lodestone's pack omits its defaults. Use the first listed visual variant
  // only for absent properties. ChunkBuilder preserves explicit NBT values.
  const defaults = new Map();
  const getDefaultBlockProperties = (id) => {
    const key = id.path;
    if (!defaults.has(key)) {
      const variant = Object.keys(assets.blockstates[key]?.variants ?? {})[0];
      defaults.set(
        key,
        variant
          ? Object.fromEntries(variant.split(",").map((s) => s.split("=")))
          : {},
      );
    }
    return defaults.get(key);
  };
  const r = new ThreeStructureRenderer(
    canvas,
    structure,
    { ...resources, getDefaultBlockProperties },
    {
      drawDistance: 1000,
      useInvisibleBlockBuffer: false,
      sunlight: opts.lighting === "night" ? night : day,
      preserveDrawingBuffer: true,
      asyncBuild: true,
    },
  );
  const fov = opts.camera ? 55 : 38;
  r.setFOV(fov);
  // A solid background also works with software WebGL and off-screen canvases.
  r.skyScene.visible = false;
  let dark = opts.lighting === "night",
    pitch = 0.42,
    yaw = 0.68,
    zoom = 1,
    frame = 0;
  const center = new Vector3(...size.map((n) => n / 2));
  const target = new Vector3(...(opts.target || center.toArray()));
  const initial = target.clone();
  let distance = 1;
  const orbit = () =>
    new Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    );
  const startDirection = orbit();
  function draw() {
    frame = 0;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const eye =
      opts.camera ||
      orbit()
        .multiplyScalar(distance * zoom)
        .add(target)
        .toArray();
    // Lodestone stores coordinates as floats. A vertical view needs a nonparallel up axis.
    const vertical =
      Math.fround(eye[0]) === Math.fround(target.x) &&
      Math.fround(eye[2]) === Math.fround(target.z);
    const up = vertical ? [0, 0, eye[1] > target.y ? -1 : 1] : [0, 1, 0];
    r.lookAt(eye, target.toArray(), up);
    // Lodestone 0.6 resets the clear color to black while rebuilding shadows.
    if (r.shadowDirty) r.drawStructure();
    r.renderer.setClearColor(dark ? 0x14223b : 0xbdd8e8, 1);
    r.drawStructure();
  }
  function queue() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    r.setViewport(0, 0, w, h, Math.min(devicePixelRatio, 2));
    if (!opts.camera) {
      const view = fit(
        structure.getBlocks(),
        center,
        startDirection,
        w / h,
        fov,
      );
      distance = view.distance;
      if (!opts.target) {
        target.sub(initial).add(view.target);
        initial.copy(view.target);
      }
    }
  }
  resize();
  await r.whenReady();
  draw();
  root.dataset.ready = "true";
  if (!button("night")) return;
  const observer = new ResizeObserver(() => {
    resize();
    queue();
  });
  observer.observe(canvas);
  let disposed = false,
    pending;
  async function rebuild(next) {
    if (pending) {
      pending = next;
      return;
    }
    pending = next;
    root.dataset.ready = "false";
    while (!disposed && pending) {
      const current = pending;
      r.setStructure(current);
      await r.whenReady();
      if (pending === current) pending = null;
    }
    if (!disposed) {
      draw();
      root.dataset.ready = "true";
    }
  }
  site?.bind(rebuild);
  button("night").onclick = () => {
    dark = !dark;
    button("night").setAttribute("aria-pressed", String(dark));
    r.setSunlight(dark ? night : day);
    queue();
  };
  button("reset").onclick = () => {
    pitch = 0.42;
    yaw = 0.68;
    zoom = 1;
    target.copy(initial);
    queue();
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    site?.start(e);
  };
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    const scale =
      (2 * distance * zoom * Math.tan((fov * Math.PI) / 360)) /
      canvas.clientHeight;
    if (site?.move(e, yaw, pitch, scale)) return;
    if (e.shiftKey || e.buttons === 2) {
      const delta = (zoom * Math.max(...size)) / canvas.clientHeight;
      target.x -= Math.cos(yaw) * e.movementX * delta;
      target.z += Math.sin(yaw) * e.movementX * delta;
      target.y += e.movementY * delta;
    } else {
      yaw -= e.movementX * 0.008;
      pitch = Math.max(-1.55, Math.min(1.55, pitch + e.movementY * 0.008));
    }
    queue();
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom = Math.max(
      0.015,
      Math.min(6, zoom * Math.exp(Math.sign(e.deltaY) * 0.12)),
    );
    queue();
  };
  return () => {
    disposed = true;
    site?.dispose();
    observer.disconnect();
    cancelAnimationFrame(frame);
    r.dispose();
  };
}
window.mountMinecraftStructure = mount;
