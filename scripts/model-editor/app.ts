import { icon } from "./icons";
import { resizeEdge } from "./resize";
import { reviews } from "./review";
import { display, sheet, reset } from "./stage";
import { modelTextures, resolve as resolveModel } from "./model";
import { modelPath } from "./vendor/resourceLocation";
import { ANGLES, newCube, textureVariables, withOwnElements } from "./vendor/modelEdit";
import { resolveFaceTexture } from "./vendor/modelResolver";
let parents = new Map();
const resolve = (json) => resolveModel(json, (path) => parents.get(path));
const $ = (id) => document.getElementById(id),
  esc = (v) =>
    String(v)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
const title = (e, i) => String(e.name || "部件 " + (i + 1));
const dirs = { north: "北面", east: "东面", south: "南面", west: "西面", up: "顶面", down: "底面" };
const clone = structuredClone,
  encode = JSON.stringify,
  round = (n) => Math.round(n * 10000) / 10000;
let doc,
  m,
  original,
  baseline = "",
  selected = -1,
  face = "north",
  one = false,
  compare = false,
  history = [],
  future = [],
  hidden = new Set(),
  timer,
  ids = [],
  initialIds = [],
  uvOrigins = new Map(),
  nextId = 1,
  snap = 1,
  textures = {},
  name = "";
let revision = "",
  filePath = "",
  writable = false,
  reading = false,
  conflict = false,
  saving = null,
  seq = 0,
  requests = new Map();
const msg = (type, payload = {}) => {
  parent.postMessage({ type: "editor:" + type, ...payload }, "*");
};
function toast(text) {
  clearTimeout(timer);
  $("toast").textContent = text;
  $("toast").hidden = false;
  timer = setTimeout(() => ($("toast").hidden = true), 3200);
}
const changed = () => !!doc && encode(doc) !== baseline;
function status() {
  $("filename").textContent = name;
  $("undo").disabled = !history.length;
  $("redo").disabled = !future.length;
  $("state").textContent = conflict ? "文件已变动" : saving ? "正在保存" : changed() ? "未保存" : "已载入";
  $("state").classList.toggle("dirty", changed());
  $("save").disabled = !doc || !writable || !!saving || conflict || reading;
  $("menuDelete").disabled = m.elements.length < 2;
  $("inherit").textContent = (doc.elements ? "" : "继承父模型　·　") + m.elements.length + " 个部件";
  msg("dirty", { dirty: changed() });
}
function load(json, filename) {
  const parsed = resolve(json);
  doc = json;
  m = parsed;
  original = clone(json);
  name = filename;
  baseline = encode(json);
  history = [];
  future = [];
  hidden.clear();
  review.reset();
  ids = parsed.elements.map(() => nextId++);
  initialIds = [...ids];
  uvOrigins = new Map();
  compare = false;
  conflict = false;
  selected = -1;
  face = "north";
  one = false;
  $("filter").value = "";
  reset();
  update(true);
  document.body.dataset.ready = "1";
}
function paint() {
  const miss = display(
    compare ? resolve(original) : m,
    textures,
    compare ? new Set() : hidden,
    compare ? -1 : selected,
    one ? face : "",
    compare ? null : gestures,
  );
  const state = selected < 0 ? "none" : one ? "face" : "part";
  document.body.dataset.selection = state;
  const hints = {
    none: "左拖旋转 · 滚轮缩放视图 · 单击选面 · Alt + 单击选部件",
    face: "滚轮拉伸 · Shift + 滚轮缩放视图 · Shift + 左拖移动 · Esc 取消",
    part: "Shift + 左拖移动 · 滚轮缩放视图 · 右键菜单 · Esc 取消",
  };
  $("hint").textContent = compare ? "原稿预览 · 左拖旋转 · 滚轮缩放视图" : hints[state];
  $("before").classList.toggle("active", compare);
  $("before").textContent = compare ? "返回编辑" : "对比原稿";
  const warning = conflict
    ? "原文件已变动。当前修改仍在，请先复制 JSON。"
    : compare
      ? "正在查看原稿"
      : miss.size
        ? "缺少 " + miss.size + " 张贴图，已用粉黑格标记"
        : hidden.size
          ? "已隐藏 " + hidden.size + " 个部件"
          : "";
  $("warn").hidden = !warning;
  $("warn").textContent = warning;
}
function list(scroll = false) {
  let s = "",
    q = $("filter").value.trim().toLowerCase();
  m.elements.forEach((e, i) => {
    const label = title(e, i);
    if (q && !label.toLowerCase().includes(q)) return;

    s +=
      '<div class="part ' +
      (selected === i ? "current " : "") +
      (hidden.has(i) ? "off" : "") +
      '"><button data-part="' +
      i +
      '" title="' +
      esc(label) +
      '">' +
      icon("cube") +
      "<span>" +
      esc(label) +
      '</span></button><button data-hide="' +
      i +
      '" title="切换可见性">' +
      icon(hidden.has(i) ? "off" : "eye") +
      "</button></div>";
  });
  $("parts").innerHTML = s || '<p class="fine">没有匹配部件</p>';
  $("count").textContent = m.elements.length;
  review.refresh();
  if (scroll) {
    const item = document.querySelector(".current"),
      p = $("parts");
    if (item) {
      const box = item.getBoundingClientRect(),
        area = p.getBoundingClientRect();
      if (box.bottom > area.bottom || box.top < area.top)
        p.scrollTop += box.top - area.top - p.clientHeight * 0.55;
    }
  }
}
function clearSelection() {
  if (selected < 0) return;
  selected = -1;
  one = false;
  face = "";
  $("properties").scrollTop = 0;
  update();
}
function choose(i, d = "") {
  if (i < 0) {
    clearSelection();
    return;
  }
  $("properties").scrollTop = 0;
  selected = i;
  face = d || "north";
  one = !!d;
  compare = false;
  hidden.delete(i);
  $("filter").value = "";
  update(true);
}
function update(scroll = false) {
  m = resolve(doc);
  selected = Math.min(selected, m.elements.length - 1);
  const e = m.elements[selected];
  if (!e) {
    face = "";
    one = false;
  } else if (!(face in e.faces)) face = Object.keys(e.faces)[0];
  document.body.dataset.selected = String(selected);
  document.body.dataset.face = one ? face : "";
  list(scroll);
  panel();
  paint();
  status();
}
function snapshot() {
  return { doc, selected, face, one, ids, uvOrigins };
}
function change(fn, own = true, resizeBase = null) {
  try {
    const prev = snapshot(),
      next = own && !doc.elements ? withOwnElements(doc, m.elements) : clone(doc);
    const k = fn(next.elements?.[selected], next);
    const resolved = resolve(next);
    if (encode(next) === encode(doc)) return;
    if (!own) uvOrigins = new Map();
    else if (resizeBase) uvOrigins = new Map(uvOrigins).set(ids[selected], resizeBase);
    else if (
      uvOrigins.has(ids[selected]) &&
      (resolved.elements.length < ids.length ||
        (!Number.isInteger(k) &&
          encode(m.elements[selected].from) !== encode(resolved.elements[selected].from)))
    ) {
      // A translation establishes a new local origin. Keep unrelated parts' references.
      uvOrigins = new Map(uvOrigins);
      uvOrigins.delete(ids[selected]);
    }
    history.push(prev);
    if (history.length > 50) history.shift();
    future = [];
    doc = next;
    compare = false;
    if (Number.isInteger(k)) {
      if (!own) ids = [...initialIds];
      else if (resolved.elements.length > ids.length) ids = [...ids, nextId++];
      else if (resolved.elements.length < ids.length) ids = ids.filter((_, index) => index !== selected);
      selected = k;
      hidden.clear();
      one = false;
      $("filter").value = "";
    }
    update(Number.isInteger(k));
  } catch (e) {
    toast(e.message);
    panel();
  }
}
function step(from, to) {
  if (!from.length) return;
  to.push(snapshot());
  const prev = from.pop();
  if (prev.doc.elements?.length !== doc.elements?.length) {
    hidden.clear();
  }
  ({ doc, selected, face, one, ids, uvOrigins } = prev);
  compare = false;
  update(true);
}
const options = (pairs, value) =>
  pairs
    .map(
      ([k, s]) =>
        '<option value="' + esc(k) + '" ' + (k === value ? "selected" : "") + ">" + esc(s) + "</option>",
    )
    .join("");
const fields = (key, a) =>
  '<div class="fields">' +
  a
    .map(
      (v, j) =>
        "<label><i>" +
        "XYZ"[j] +
        '</i><input type="number" aria-label="' +
        key +
        " " +
        "XYZ"[j] +
        '" id="' +
        key +
        j +
        '" value="' +
        round(v) +
        '" step="0.25"></label>',
    )
    .join("") +
  "</div>";
function panel() {
  const none = selected < 0;
  $("copy").disabled = none;
  $("annotate").hidden = none;
  $("annotate").lastChild.textContent = one ? "面批注" : "部件批注";
  $("propertyTitle").textContent = none ? "模型概览" : one ? "选中的面" : "部件属性";
  if (none) {
    $("details").innerHTML = $("emptyPanel").innerHTML;
    $("details").querySelector("i").innerHTML = icon("cube");
    $("snap").value = String(snap);
    $("snap").onchange = () => {
      snap = +$("snap").value;
    };
    return;
  }
  const e = m.elements[selected],
    size = e.to.map((v, j) => v - e.from[j]),
    r = e.rotation,
    dirsHere = Object.entries(dirs).filter(([d]) => e.faces[d]);
  const variables = textureVariables(doc.textures, m.textures),
    ref = e.faces[face].texture;
  const current = one || Object.values(e.faces).every((f) => f.texture === ref) ? ref : "";
  $("details").innerHTML =
    '<div class="name">' +
    icon("cube") +
    "<div><h2>" +
    esc(title(e, selected)) +
    '</h2><span class="code">' +
    esc(e.name || "elements[" + selected + "]") +
    "</span></div>" +
    (one ? '<b class="sideLabel">' + dirs[face] + " " + plane[face][2] + "</b>" : "") +
    "</div>" +
    (one ? '<div class="faceHint">滚轮拉伸此面 · Shift + 滚轮缩放视图</div>' : "") +
    '<div class="group"><div class="sectionLabel">位置<span class="spacer"></span><label class="snapLabel">吸附<select id="snap" aria-label="移动和拉伸吸附步长" title="每次移动或拉伸的距离">' +
    options(
      [0.125, 0.25, 0.5, 1].map((n) => [n, String(n)]),
      snap,
    ) +
    "</select></label></div>" +
    fields("pos", e.from) +
    '<div class="sectionLabel">尺寸<span class="spacer"></span><small title="改变尺寸时同步调整 UV，保持纹理像素的大小">保持像素密度</small></div>' +
    fields("size", size) +
    '<div class="sectionLabel">旋转</div><div class="rot"><select id="axisSelect" aria-label="旋转轴">' +
    options(
      ["x", "y", "z"].map((d) => [d, d.toUpperCase() + " 轴"]),
      r?.axis || "y",
    ) +
    '</select><select aria-label="旋转角度" id="angle">' +
    options(
      ANGLES.map((a) => [a, a + "°"]),
      r?.angle || 0,
    ) +
    "</select></div></div>" +
    '<div class="group" id="surface"><div class="sectionLabel">贴图<span class="spacer"></span><small>' +
    esc(current || "多个材质") +
    '</small></div><div class="seg"><button id="all" class="' +
    (!one ? "active" : "") +
    '">整个部件</button><button id="one" class="' +
    (one ? "active" : "") +
    '">仅选中面</button></div>' +
    (one
      ? '<select id="direction" aria-label="选中的面">' +
        options(
          dirsHere.map(([d, s]) => [d, s + " · " + d]),
          face,
        ) +
        "</select>"
      : "") +
    '<div class="swatches">' +
    variables
      .map(
        (v, i) =>
          '<button data-mat="' +
          esc(v) +
          '" title="' +
          esc(m.textures[v]) +
          '" class="' +
          (current === "#" + v ? "active" : "") +
          '"><canvas id="sw' +
          i +
          '"></canvas>' +
          esc(v) +
          "</button>",
      )
      .join("") +
    "</div></div>";
  $("snap").onchange = () => {
    snap = +$("snap").value;
    panel();
  };
  for (let j = 0; j < 3; j++) for (const key of ["pos", "size"]) $(key + j).step = String(snap);
  for (let j = 0; j < 3; j++)
    for (let key of ["pos", "size"]) {
      let el = $(key + j);
      el.onkeydown = (ev) => {
        if (ev.key === "Enter") el.blur();
      };
      el.onchange = () => {
        const n = el.valueAsNumber;
        if (!Number.isFinite(n)) return panel();
        if (key === "size") return resizeSelected(j, "to", round(e.from[j] + n));
        change((p) => {
          const d = n - p.from[j];
          p.from[j] = n;
          p.to[j] = round(p.to[j] + d);
          if (p.rotation) p.rotation.origin[j] = round(p.rotation.origin[j] + d);
        });
      };
    }
  function rotate() {
    const axis = $("axisSelect").value,
      angle = +$("angle").value;
    if (!angle && !r) return;
    change((p) => {
      p.rotation = { ...(p.rotation ?? { origin: e.from.map((v, j) => v + size[j] / 2) }), axis, angle };
    });
  }
  $("axisSelect").onchange = rotate;
  $("angle").onchange = rotate;
  $("one").onclick = () => {
    one = true;
    update();
  };
  $("all").onclick = () => {
    one = false;
    update();
  };
  if (one)
    $("direction").onchange = (ev) => {
      face = ev.target.value;
      update();
    };
  variables.forEach((v, i) => {
    const tex = textures[resolveFaceTexture(m.textures, "#" + v)],
      can = $("sw" + i);
    if (tex) {
      can.width = tex.w;
      can.height = tex.h;
      can.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(tex.p), tex.w, tex.h), 0, 0);
    }
    can.parentNode.onclick = () =>
      change((p) => {
        for (const d of Object.keys(p.faces)) if (!one || d === face) p.faces[d].texture = "#" + v;
      });
  });
}
$("parts").onclick = (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  if (b.dataset.part != null) choose(+b.dataset.part);
  else {
    const i = +b.dataset.hide;
    if (hidden.has(i)) hidden.delete(i);
    else hidden.add(i);
    if (selected === i && hidden.has(i)) clearSelection();
    else {
      list();
      paint();
    }
  }
};
$("filter").oninput = () => list();
$("show").onclick = () => {
  hidden.clear();
  list();
  paint();
};
$("undo").onclick = () => step(history, future);
$("redo").onclick = () => step(future, history);
$("add").onclick = () =>
  change((e, d) => {
    const first = m.elements[0];
    const p = newCube(e?.faces[face]?.texture ?? Object.values(first.faces)[0].texture);
    p.name = "cube_" + (d.elements.length + 1);
    p.from = [7, 13, 7];
    p.to = [9, 15, 9];
    return d.elements.push(p) - 1;
  });
$("copy").onclick = () =>
  change((e, d) => {
    const p = clone(e);
    p.name = String(p.name || "cube") + "_copy";
    if (p.to[1] <= 30) {
      p.from[1] += 2;
      p.to[1] += 2;
      if (p.rotation) p.rotation.origin[1] += 2;
    }
    return d.elements.push(p) - 1;
  });
const removePart = () =>
  change((e, d) => {
    d.elements.splice(selected, 1);
    return Math.min(selected, d.elements.length - 1);
  });
$("reset").onclick = () => {
  change((e, d) => {
    for (let k of Object.keys(d)) delete d[k];
    for (let [k, v] of Object.entries(clone(original)))
      Object.defineProperty(d, k, { value: v, writable: true, enumerable: true, configurable: true });
    return 0;
  }, false);
  hidden.clear();
  reset();
  update(true);
};
$("before").onclick = () => {
  compare = !compare;
  paint();
};
$("help").onclick = () => $("manual").showModal();

function copyText(s) {
  const fallback = () => {
    const ta = document.createElement("textarea");
    ta.value = s;
    ta.readOnly = true;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (ok) toast("已复制");
    else window.prompt("请复制内容", s);
  };
  if (navigator.clipboard?.writeText)
    navigator.clipboard
      .writeText(s)
      .then(() => toast("已复制"))
      .catch(fallback);
  else fallback();
}
function feedback(body) {
  if (changed()) return toast("先保存当前模型，再发给会话");
  const text = (filePath || name) + "\n" + body;
  msg("sendPrompt", { text, requestId: "feedback" });
}
const review = reviews({
  get: () => ({ ids, elements: m.elements, selected, face: one ? face : "" }),
  dirs,
  choose,
  title,
  esc,
  remove: removePart,
  copy: () => $("copy").click(),
  deliver: feedback,
  toast,
});

const gestures = { choose, menu: review.open, start: startMove, stretch: stretchFace };
const plane = {
  north: [2, -1, "−Z"],
  south: [2, 1, "+Z"],
  west: [0, -1, "−X"],
  east: [0, 1, "+X"],
  up: [1, 1, "+Y"],
  down: [1, -1, "−Y"],
};
function stretchFace(direction) {
  if (!doc || compare || selected < 0 || !one || hidden.has(selected)) return;
  const [axis, sign] = plane[face],
    edge = sign > 0 ? "to" : "from",
    e = m.elements[selected];
  const next = Math.round((e[edge][axis] + direction * sign * snap) * 1e10) / 1e10;
  resizeSelected(axis, edge, next);
}
function resizeSelected(axis, edge, next) {
  const ref = uvOrigins.get(ids[selected]) ?? m.elements[selected];
  $("toast").hidden = true;
  change((p) => resizeEdge(p, axis, edge, next, ref), true, ref);
}
document.addEventListener(
  "keydown",
  (ev) => {
    if (
      ev.key !== "Escape" ||
      ev.defaultPrevented ||
      document.querySelector("dialog[open]") ||
      !$("partMenu").hidden
    )
      return;
    if (ev.target.matches("input,textarea,select")) ev.target.blur();
    if (!compare) clearSelection();
  },
  true,
);
function startMove(i) {
  const source = m.elements[i],
    step = snap,
    originDoc = doc;
  let moved = source,
    last = [0, 0, 0];
  return {
    preview(delta) {
      if (doc !== originDoc) return [0, 0, 0];
      last = delta.map((v, j) =>
        Math.max(
          Math.ceil((-16 - source.from[j]) / step) * step,
          Math.min(Math.floor((32 - source.to[j]) / step) * step, v),
        ),
      );
      const translate = (xyz) =>
        xyz.map((v, j) => (last[j] === 0 ? v : Math.round((v + last[j]) * 1e10) / 1e10));
      moved = { ...source, from: translate(source.from), to: translate(source.to) };
      if (source.rotation) moved.rotation = { ...source.rotation, origin: translate(source.rotation.origin) };
      let ghost = { ...m, elements: m.elements.map((p, j) => (j === i ? moved : p)) };
      display(ghost, textures, hidden, i, one ? face : "", gestures);
      moved.from.forEach((v, j) => {
        $("pos" + j).value = round(v);
      });
      return last;
    },
    end(cancel) {
      if (doc !== originDoc || cancel || last.every((v) => v === 0)) {
        update();
        return;
      }
      change((p) => {
        Object.assign(p, moved);
      });
    },
  };
}
$("views").onclick = () => {
  if (!doc) return;
  const canvas = sheet();
  const dialog = document.createElement("dialog");
  canvas.style.width = "100%";
  dialog.append(canvas);
  const b = document.createElement("button");
  b.textContent = "关闭";
  b.onclick = () => dialog.close();
  dialog.append(b);
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
};
$("save").onclick = () => {
  if (!doc) return;
  const data = encode(doc, null, 2) + "\n";
  if (!writable || conflict || reading || saving || !revision) return;
  saving = encode(doc);
  status();
  msg("save", { requestId: "save", data, baseRevision: revision });
};
document.addEventListener("keydown", (e) => {
  if (!$("flatItem").hidden) return;
  if (!e.ctrlKey && !e.metaKey) return;
  let k = e.key.toLowerCase();
  if (k === "s") {
    e.preventDefault();
    document.activeElement?.blur();
    $("save").click();
  }
  if (e.target.matches("input,textarea,select")) return;
  if (k === "z" || k === "y") {
    e.preventDefault();
    $(e.shiftKey || k === "y" ? "redo" : "undo").click();
  }
});
setupPi();

function setupPi() {
  $("save").disabled = true;
  $("open").onclick = () => {
    if (doc) copyText(encode(doc, null, 2));
  };

  for (let id of ["left", "right", "stage"]) $(id).inert = true;
  function read() {
    reading = true;
    if (doc) status();
    msg("readFile", { requestId: "read" });
  }
  function warn() {
    conflict = true;
    status();
    paint();
  }
  async function texture(id, s) {
    const bitmap = await createImageBitmap(
      new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: "image/png" }),
    );
    if (bitmap.width > 1024 || bitmap.height > 1024) {
      bitmap.close();
      throw Error("贴图过大");
    }
    const c = document.createElement("canvas");
    c.width = bitmap.width;
    c.height = bitmap.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return { w: c.width, h: c.height, p: ctx.getImageData(0, 0, c.width, c.height).data };
  }
  async function readParents(root) {
    const out = new Map();
    let next = root.parent;
    while (typeof next === "string" && out.size < 32) {
      if (!/^[a-z0-9_.:/-]+$/.test(next) || next.includes("..")) break;
      const path = modelPath(next);
      if (out.has(path)) break;
      const text = await new Promise((resolve) => {
        const requestId = "parent" + ++seq;
        requests.set(requestId, { resolve });
        msg("readFile", { requestId, path: "src/main/resources/" + path });
      });
      if (!text) break;
      const parentModel = JSON.parse(text);
      out.set(path, parentModel);
      next = parentModel.parent;
    }
    return out;
  }
  function readTexture(id, token) {
    if (typeof id !== "string" || !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id) || id.includes("..")) return;
    const [ns, path] = id.split(":");
    const requestId = "tex" + seq + "_" + requests.size;
    requests.set(requestId, token);
    msg("readFile", { requestId, path: "src/main/resources/assets/" + ns + "/textures/" + path + ".png" });
  }
  function showItem(data) {
    const view = $("flatItem");
    view.hidden = false;
    view.querySelector("strong").textContent = filePath.split(/[\\/]/).at(-1) + " · 只读";
    view.querySelector("pre").textContent = encode(data, null, 2);
    $("save").disabled = true;
    const img = view.querySelector("img");
    img.hidden = true;
    img.removeAttribute("src");
    requests.clear();
    ++seq;
    readTexture(data.textures?.layer0, { img });
  }
  function refresh() {
    const gen = ++seq;
    requests.clear();
    textures = {};
    document.body.dataset.textures = "0";
    for (let id of new Set([...modelTextures(m), ...Object.values(m.textures)])) {
      readTexture(id, { id, gen });
    }
    paint();
    panel();
  }
  window.addEventListener("message", async (ev) => {
    if (ev.source !== parent) return;
    const d = ev.data || {},
      token = requests.get(d.requestId);
    if (token && (d.type === "editor:fileContent" || d.type === "editor:error")) {
      requests.delete(d.requestId);
      if (token.img) {
        if (d.encoding === "base64") {
          token.img.src = "data:image/png;base64," + d.data;
          token.img.hidden = false;
        }
        return;
      }
      if (token.resolve) return token.resolve(d.encoding === "utf8" ? d.data : undefined);
      try {
        if (d.type === "editor:fileContent" && d.encoding === "base64") {
          const t = await texture(token.id, d.data);
          if (seq === token.gen) {
            textures[token.id] = t;
            paint();
            panel();
            document.body.dataset.textures = String(Object.keys(textures).length);
          }
        }
      } catch {
        toast("未读取贴图 " + token.id);
      }
      return;
    }
    if (d.type === "editor:init") {
      writable = !!d.writable;
      $("share").disabled = !writable;
      $("save").querySelector("span").textContent = writable ? "保存" : "只读";
      filePath = d.file.path;
      if (!doc && !reading) read();
    } else if (d.type === "editor:fileContent" && d.requestId === "read") {
      reading = false;
      if (changed()) {
        if (d.revision !== revision) warn();
        else status();
        return;
      }
      try {
        if (d.revision === revision && doc && $("flatItem").hidden) {
          status();
          return;
        }
        const data = JSON.parse(d.data);
        if (!data.elements && /^(?:minecraft:)?item\/(?:generated|handheld)$/.test(data.parent)) {
          revision = d.revision;
          return showItem(data);
        }
        $("flatItem").hidden = true;
        reading = true;
        const sources = await readParents(data);
        reading = false;
        if (changed()) return warn();
        resolveModel(data, (path) => sources.get(path));
        parents = sources;
        revision = d.revision;
        load(data, filePath.split(/[\\/]/).at(-1));
        refresh();
        for (let id of ["left", "right", "stage"]) $(id).inert = false;
      } catch (e) {
        reading = false;
        $("state").textContent = "不能打开";
        $("warn").hidden = false;
        $("warn").textContent = "请检查当前模型的静态部件和父模型。" + e.message;
        $("save").disabled = true;
      }
    } else if (d.type === "editor:saved") {
      revision = d.revision;
      baseline = saving;
      saving = null;
      status();
      $("state").textContent = changed() ? "未保存" : "已保存";
      toast("模型已保存");
    } else if (d.type === "editor:fileChanged") {
      if (!saving && !reading) read();
    } else if (d.type === "editor:sent") {
      toast("已发送到会话");
    } else if (d.type === "editor:error") {
      if (d.requestId === "read") reading = false;
      if (d.requestId === "save") saving = null;
      if (doc) {
        if (d.code === "CONFLICT") warn();
        else status();
      }
      toast(d.message || d.code);
    }
  });
}
