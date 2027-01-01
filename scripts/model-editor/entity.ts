import { Box3, Vector3 } from "three";
import { readModel, entityMesh, samplePose, type Texture } from "../../tools/entity-model/pose.ts";
import { camera, render, scene } from "./model";
import { msg, texture } from "./host";
import { annotations } from "./annotations";

const labels = {
  "zh-CN": {
    bones: "身体部位",
    hint: "拖动旋转 · 滚轮缩放 · 点击选部位",
    reset: "复位",
    refresh: "刷新模型",
    rest: "静止姿势",
    all: "整体",
    clip: "动作",
    time: "时间",
    play: "播放",
    pause: "暂停",
    sent: "已发送",
    updated: "源文件已更新",
    missing: "原动作或骨骼已更改",
    camera: "视角",
    failed: "无法打开模型",
  },
  "zh-TW": {
    bones: "身體部位",
    hint: "拖曳旋轉 · 滾輪縮放 · 點選部位",
    reset: "重設",
    refresh: "重新載入",
    rest: "靜止姿勢",
    all: "整體",
    clip: "動作",
    time: "時間",
    play: "播放",
    pause: "暫停",
    sent: "已傳送",
    updated: "原始檔已更新",
    missing: "原動作或骨骼已更改",
    camera: "視角",
    failed: "無法開啟模型",
  },
  "en-US": {
    bones: "Body parts",
    hint: "Drag to rotate · Scroll to zoom · Click a part",
    reset: "Reset",
    refresh: "Reload",
    rest: "Rest pose",
    all: "Whole model",
    clip: "Animation",
    time: "Time",
    play: "Play",
    pause: "Pause",
    sent: "Sent",
    updated: "Source changed",
    missing: "The original clip or bone has changed",
    camera: "View",
    failed: "Cannot open model",
  },
};
const $ = (id: string) => document.getElementById(id)!;
const select = $("clip") as HTMLSelectElement,
  time = $("time") as HTMLInputElement;
const canvas = document.querySelector("canvas")!,
  ctx = canvas.getContext("2d")!;
const main = document.querySelector("main")!;
const play = $("play") as HTMLButtonElement;
let lang = labels["zh-CN"],
  path = "",
  writable = false;
let model: ReturnType<typeof readModel>,
  skin: Texture,
  bone = "",
  seconds = 0;
const clip = () => model?.clips[select.selectedIndex - 1];
const view = { yaw: -29, pitch: 16, zoom: 1 };
const target = new Vector3(),
  center = new Vector3(8, 7.9, 8);
const geometry = scene({ elements: [] });
let fit = 1,
  hits = new Int32Array(0);
const boneIds = new Map<string, number>();
const buttons = () => document.querySelectorAll<HTMLButtonElement>("[data-bone]");

// These names are for display. Model IDs stay intact for selection and feedback.
const actions = {
  idle: ["待机", "待機"],
  walk: ["行走", "行走"],
  run: ["奔跑", "奔跑"],
  pet: ["抚摸", "撫摸"],
  jump: ["跳跃", "跳躍"],
  sit: ["坐下", "坐下"],
  swim: ["游泳", "游泳"],
  fly: ["飞行", "飛行"],
  attack: ["攻击", "攻擊"],
};
const parts = {
  body: ["身体", "身體"],
  head: ["头部", "頭部"],
  tail: ["尾巴", "尾巴"],
  tail_tip: ["尾尖", "尾尖"],
  bell: ["铃铛", "鈴鐺"],
  left_leg: ["左腿", "左腿"],
  right_leg: ["右腿", "右腿"],
  front_left: ["左前腿", "左前腿"],
  front_right: ["右前腿", "右前腿"],
  back_left: ["左后腿", "左後腿"],
  back_right: ["右后腿", "右後腿"],
  ear_left: ["左耳", "左耳"],
  ear_right: ["右耳", "右耳"],
};
function displayName(names: Record<string, string[]>, id: string) {
  if (lang === labels["en-US"] || !Object.hasOwn(names, id)) return id;
  return names[id][lang === labels["zh-TW"] ? 1 : 0];
}
function showNames() {
  for (const option of select.options) {
    option.text = option.value ? displayName(actions, option.value) : lang.rest;
    option.title = option.value;
  }
  for (const b of buttons()) {
    b.title = b.dataset.bone!;
    b.textContent = displayName(parts, b.title);
  }
}

function language(d) {
  lang = labels[d.language] ?? lang;
  document.documentElement.dataset.theme = d.theme ?? "light";
  if (d.language) document.documentElement.lang = d.language;
  document
    .querySelectorAll<HTMLElement>("[data-t]")
    .forEach((el) => (el.textContent = lang[el.dataset.t!]));
  select.setAttribute("aria-label", lang.clip);
  time.setAttribute("aria-label", lang.time);
  review.language();
  if (model) {
    showNames();
    playback();
    draw();
  }
}

// One camera fit for the clip. Following the moving bounds would hide foot drift.
function frame() {
  const box = new Box3(),
    v = new Vector3(),
    c = clip();
  for (let i = 0; i <= (c ? 8 : 0); i++) {
    for (const [, , vertices] of samplePose(model, c, ((c?.length ?? 0) * i) / 8))
      for (const [x, y, z] of vertices) box.expandByPoint(v.set(8 - x, 24 - y, 8 + z));
  }
  box.getCenter(target);
  fit = 16.5 / Math.max(0.01, box.getSize(v).length());
}

function draw() {
  if (!model || !canvas.width || !canvas.height) return;
  const w = canvas.width,
    h = canvas.height;
  const cam = camera(w, h, { ...view, zoom: view.zoom * fit });
  cam.position.add(target).sub(center);
  cam.updateMatrixWorld();
  const mesh = entityMesh(samplePose(model, clip(), seconds), skin);
  // The shared renderer uses element IDs for both the outline and picking.
  const attrs = geometry.obj.geometry.attributes;
  attrs.position.array = Float32Array.from(mesh.positions);
  attrs.uv.array = Float32Array.from(mesh.uvs);
  geometry.quads = mesh.quads;
  for (const quad of geometry.quads) quad.elementIndex = boneIds.get(quad.face)!;
  const selected = boneIds.get(bone) ?? -1;
  const image = render(geometry, cam, w, h, selected, "", 2, hits);
  ctx.putImageData(new ImageData(image, w, h), 0, 0);
  time.value = String(seconds);
  $("stamp").textContent = seconds.toFixed(2) + " / " + (clip()?.length ?? 0).toFixed(2) + " s";
  $("target").textContent = targetDescription(snapshot());
}

new ResizeObserver(() => {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = Math.min(devicePixelRatio, 940 / Math.max(width, height));
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  hits = new Int32Array(canvas.width * canvas.height);
  draw();
}).observe(canvas);

let playing = false,
  request = 0,
  start = 0;
function playback() {
  play.disabled = time.disabled = !clip();
  play.setAttribute("aria-pressed", String(playing));
  play.title = playing ? lang.pause : lang.play;
  play.setAttribute("aria-label", play.title);
}
function pause() {
  playing = false;
  cancelAnimationFrame(request);
  playback();
}
function animate(now: number) {
  const c = clip();
  if (!playing || !c) return;
  seconds = Math.max(0, (now - start) / 1000);
  if (c.loop) seconds %= c.length;
  else if (seconds >= c.length) {
    seconds = c.length;
    pause();
  }
  draw();
  if (playing) request = requestAnimationFrame(animate);
}
play.onclick = () => {
  if (playing) return pause();
  if (!clip()) return;
  if (seconds >= clip()!.length) seconds = 0;
  start = performance.now() - seconds * 1000;
  playing = true;
  playback();
  request = requestAnimationFrame(animate);
};
function choose(name: string) {
  bone = name;
  buttons().forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.bone === name)));
  draw();
}
function seek(t: number, selected = bone) {
  pause();
  seconds = Math.min(t, clip()?.length ?? 0);
  time.max = String(clip()?.length ?? 0);
  frame();
  choose(selected);
}
select.onchange = () => seek(0);
time.oninput = () => {
  pause();
  seconds = +time.value;
  draw();
};
$("reset").onclick = () => {
  Object.assign(view, { yaw: -29, pitch: 16, zoom: 1 });
  choose("");
};

let drag: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | undefined;
canvas.onpointerdown = (e) => {
  if (e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch, moved: false };
};
canvas.onpointermove = (e) => {
  if (!drag) return;
  const x = e.clientX - drag.x,
    y = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(x, y) < 3) return;
  drag.moved = true;
  view.yaw = (drag.yaw + x * 0.55) % 360;
  view.pitch = Math.max(-89, Math.min(89, drag.pitch + y * 0.55));
  draw();
};
canvas.onpointercancel = () => {
  drag = undefined;
};
function pick(e: MouseEvent) {
  pause();
  const r = canvas.getBoundingClientRect();
  const x = Math.floor(((e.clientX - r.left) * canvas.width) / r.width);
  const y = Math.floor(((e.clientY - r.top) * canvas.height) / r.height);
  const index = hits[y * canvas.width + x];
  choose(model.bones[index]?.name ?? "");
  buttons()[index]?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
canvas.onpointerup = (e) => {
  if (drag && !drag.moved) pick(e);
  drag = undefined;
};
canvas.oncontextmenu = (e) => {
  e.preventDefault();
  pick(e);
  review.open(e.clientX, e.clientY);
};
canvas.onwheel = (e) => {
  e.preventDefault();
  view.zoom = Math.min(6, Math.max(0.3, view.zoom * Math.exp(-e.deltaY * 0.0015)));
  draw();
};

function snapshot() {
  return { animation: clip()?.name, seconds: +seconds.toFixed(3), bone, ...view };
}
function targetDescription(n: ReturnType<typeof snapshot>) {
  if (lang === labels["en-US"]) {
    const action = n.animation ? n.animation + " at " + n.seconds + " s" : lang.rest;
    return action + " · " + (n.bone || "Whole pose");
  }
  const traditional = lang === labels["zh-TW"];
  const part = n.bone ? displayName(parts, n.bone) : traditional ? "全身姿勢" : "全身姿势";
  if (!n.animation) return (traditional ? "靜止時的" : "静止时的") + part;
  const name = displayName(actions, n.animation);
  return name + (traditional ? "動畫第 " : "动画第 ") + n.seconds + " 秒的" + part;
}
function feedbackLabel(n: ReturnType<typeof snapshot>) {
  return [
    n.animation ? n.animation + " · " + n.seconds + " s" : lang.rest,
    n.bone || lang.all,
  ].join(" · ");
}
function jump(n: ReturnType<typeof snapshot>) {
  const index = n.animation ? model.clips.findIndex((c) => c.name === n.animation) : -1;
  if ((n.animation && index < 0) || (n.bone && !boneIds.has(n.bone))) {
    $("status").textContent = lang.missing;
    return;
  }
  select.selectedIndex = index + 1;
  Object.assign(view, { yaw: n.yaw, pitch: n.pitch, zoom: n.zoom });
  seek(n.seconds, n.bone);
}
const review = annotations<ReturnType<typeof snapshot>>({
  current: snapshot,
  label: targetDescription,
  jump,
  pause,
  path: () => path,
  describe: (n) => [
    feedbackLabel(n),
    lang.camera +
      " " +
      n.yaw.toFixed(1) +
      "° / " +
      n.pitch.toFixed(1) +
      "° · " +
      n.zoom.toFixed(2) +
      "×",
  ],
  markers(rows) {
    for (const b of buttons()) {
      const n = rows.filter((r) => r.bone === b.dataset.bone).length;
      if (n) b.dataset.notes = String(n);
      else delete b.dataset.notes;
    }
  },
});

async function load(data: string) {
  const old = clip()?.name;
  const source = readModel(JSON.parse(data));
  const png = await texture(source.texture.split(",")[1]);
  skin = png;
  model = source;
  boneIds.clear();
  const depth = new Map<string, number>(),
    paths = new Map<string, string>();
  $("bones").replaceChildren();
  model.bones.forEach(({ name, parent }, i) => {
    const level = parent ? depth.get(parent)! + 1 : 0;
    const full = (parent ? paths.get(parent) : "") + "/" + name;
    paths.set(name, full);
    depth.set(name, level);
    boneIds.set(full, i);
    boneIds.set(name, i);
    const b = document.createElement("button");
    b.dataset.bone = name;
    b.style.setProperty("--level", String(level));
    b.onclick = () => {
      pause();
      choose(bone === name ? "" : name);
    };
    b.oncontextmenu = (e) => {
      e.preventDefault();
      pause();
      choose(name);
      review.open(e.clientX, e.clientY);
    };
    $("bones").append(b);
  });
  $("count").textContent = String(model.bones.length);
  select.replaceChildren(
    new Option(lang.rest, ""),
    ...model.clips.map((c) => new Option("", c.name)),
  );
  showNames();
  select.selectedIndex = model.clips.findIndex((c) => c.name === old) + 1;
  $("error").hidden = true;
  main.hidden = false;
  $("status").textContent = model.warnings.join(" ");
  seek(seconds, boneIds.has(bone) ? bone : "");
  document.body.dataset.ready = "1";
  review.refresh();
  review.enable(writable);
}
function read() {
  pause();
  $("refresh").hidden = true;
  msg("readFile", { requestId: "read" });
}
$("refresh").onclick = read;
window.addEventListener("message", async (e) => {
  if (e.source !== parent) return;
  const d = e.data ?? {};
  try {
    if (d.type === "editor:init") {
      writable = !!d.writable;
      language(d);
      review.enable(writable && $("error").hidden);
      if (!path) {
        path = d.file.path.replaceAll("\\", "/").replace(/^.*\/your_mods\//, "your_mods/");
        $("title").textContent = path.split("/").at(-1);
        read();
      }
    } else if (d.type === "editor:theme") language(d);
    else if (d.type === "editor:fileContent" && d.requestId === "read") {
      const json =
        d.encoding === "base64"
          ? new TextDecoder().decode(Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0)))
          : d.data;
      await load(json);
    } else if (d.type === "editor:fileChanged") {
      $("refresh").hidden = false;
      $("status").textContent = lang.updated;
    } else if (d.type === "editor:sent" && d.requestId === "feedback") {
      review.finish(true);
      $("status").textContent = lang.sent;
    } else if (d.type === "editor:error") {
      if (d.requestId === "read") throw Error(d.message || d.code);
      if (d.requestId === "feedback") review.finish(false);
      $("status").textContent = d.message || d.code;
    }
  } catch (error) {
    pause();
    $("error").textContent = lang.failed + " · " + error.message;
    $("error").hidden = false;
    $("refresh").hidden = false;
    review.enable(false);
  }
});
