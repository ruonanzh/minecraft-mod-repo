import { icon } from "./icons";
import { locale, t } from "./locale";
import { translateStatic } from "./static-labels";
import { texture, msg, hostError } from "./host";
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
const title = (e, i) => String(e.name || t("部件 ", "部件 ", "Part ") + (i + 1));
const directions = () => ({
  north: t("北面", "北面", "North"),
  east: t("东面", "東面", "East"),
  south: t("南面", "南面", "South"),
  west: t("西面", "西面", "West"),
  up: t("顶面", "頂面", "Top"),
  down: t("底面", "底面", "Bottom"),
});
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
  saved = false,
  loadError = "",
  saving = null,
  seq = 0,
  requests = new Map();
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
  $("state").textContent = conflict
    ? t("文件已变动", "檔案已變更", "File changed")
    : saving
      ? t("正在保存", "正在儲存", "Saving")
      : changed()
        ? t("未保存", "尚未儲存", "Unsaved")
        : saved
          ? t("已保存", "已儲存", "Saved")
          : t("已载入", "已載入", "Loaded");
  $("state").classList.toggle("dirty", changed());
  $("save").disabled = !doc || !writable || !!saving || conflict || reading;
  $("menuDelete").disabled = m.elements.length < 2;
  const n = m.elements.length;
  $("inherit").textContent =
    (doc.elements ? "" : t("继承父模型　·　", "繼承父模型　·　", "Inherited model · ")) +
    n +
    t(" 个部件", " 個部件", n === 1 ? " part" : " parts");
  msg("dirty", { dirty: changed() });
}
function load(json, filename) {
  const parsed = resolve(json);
  doc = json;
  saved = false;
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
    none: t(
      "左拖旋转 · 滚轮缩放视图 · 单击选面 · Alt + 单击选部件",
      "拖曳旋轉 · 滾輪縮放 · 點選面 · Alt + 點選部件",
      "Drag to rotate · Scroll to zoom · Click a face · Alt + click a part",
    ),
    face: t(
      "滚轮拉伸 · Shift + 滚轮缩放视图 · Shift + 左拖移动 · Esc 取消",
      "滾輪拉伸 · Shift + 滾輪縮放 · Shift + 拖曳移動 · Esc 取消",
      "Scroll to resize · Shift + scroll to zoom · Shift + drag to move · Esc to clear",
    ),
    part: t(
      "Shift + 左拖移动 · 滚轮缩放视图 · 右键菜单 · Esc 取消",
      "Shift + 拖曳移動 · 滾輪縮放 · 右鍵選單 · Esc 取消",
      "Shift + drag to move · Scroll to zoom · Right-click for options · Esc to clear",
    ),
  };
  $("hint").textContent = compare
    ? t(
        "原稿预览 · 左拖旋转 · 滚轮缩放视图",
        "預覽原稿 · 拖曳旋轉 · 滾輪縮放",
        "Original · Drag to rotate · Scroll to zoom",
      )
    : hints[state];
  $("before").classList.toggle("active", compare);
  $("before").lastChild.textContent = compare
    ? t("返回编辑", "返回編輯", "Back to editing")
    : t("对比原稿", "比較原稿", "Compare");
  const warning = conflict
    ? t(
        "原文件已变动。当前修改仍在，请先复制 JSON。",
        "原始檔已變更。目前的修改仍在，請先複製 JSON。",
        "The file has changed. Copy the JSON to keep your edits.",
      )
    : compare
      ? t("正在查看原稿", "正在檢視原稿", "Viewing original")
      : miss.size
        ? t(
            `缺少 ${miss.size} 张贴图，已用粉黑格标记`,
            `缺少 ${miss.size} 張貼圖，已用粉黑格標記`,
            `Missing textures marked in pink and black · ${miss.size}`,
          )
        : hidden.size
          ? t(
              `已隐藏 ${hidden.size} 个部件`,
              `已隱藏 ${hidden.size} 個部件`,
              `Hidden parts · ${hidden.size}`,
            )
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
      '" title="' +
      (hidden.has(i)
        ? t("显示部件", "顯示部件", "Show part")
        : t("隐藏部件", "隱藏部件", "Hide part")) +
      '">' +
      icon(hidden.has(i) ? "off" : "eye") +
      "</button></div>";
  });
  $("parts").innerHTML =
    s || '<p class="fine">' + t("没有匹配部件", "找不到符合的部件", "No matching parts") + "</p>";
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
      else if (resolved.elements.length < ids.length)
        ids = ids.filter((_, index) => index !== selected);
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
        '<option value="' +
        esc(k) +
        '" ' +
        (k === value ? "selected" : "") +
        ">" +
        esc(s) +
        "</option>",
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
        (key === "pos" ? t("位置", "位置", "Position") : t("尺寸", "尺寸", "Size")) +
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
  review.selection();
  $("propertyTitle").textContent = none
    ? t("模型概览", "模型概覽", "Model overview")
    : one
      ? t("选中的面", "選取的面", "Selected face")
      : t("部件属性", "部件屬性", "Part properties");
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
    dirs = directions(),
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
    (one
      ? '<div class="faceHint">' +
        t(
          "滚轮拉伸此面 · Shift + 滚轮缩放视图",
          "滾輪拉伸此面 · Shift + 滾輪縮放",
          "Scroll to resize · Shift + scroll to zoom",
        ) +
        "</div>"
      : "") +
    '<div class="group"><div class="sectionLabel">' +
    t("位置", "位置", "Position") +
    '<span class="spacer"></span><label class="snapLabel">' +
    t("吸附", "吸附", "Snap") +
    '<select id="snap" aria-label="' +
    t("移动和拉伸吸附步长", "移動和拉伸的吸附間距", "Snap step for moving and resizing") +
    '" title="' +
    t("每次移动或拉伸的距离", "每次移動或拉伸的距離", "Distance per step") +
    '">' +
    options(
      [0.125, 0.25, 0.5, 1].map((n) => [n, String(n)]),
      snap,
    ) +
    "</select></label></div>" +
    fields("pos", e.from) +
    '<div class="sectionLabel">' +
    t("尺寸", "尺寸", "Size") +
    '<span class="spacer"></span><small title="' +
    t(
      "改变尺寸时同步调整 UV，保持纹理像素的大小",
      "調整尺寸時同步調整 UV，維持紋理像素大小",
      "Resizing updates UVs to keep texture pixels the same size",
    ) +
    '">' +
    t("保持像素密度", "維持像素密度", "Keep pixel size") +
    "</small></div>" +
    fields("size", size) +
    '<div class="sectionLabel">' +
    t("旋转", "旋轉", "Rotation") +
    '</div><div class="rot"><select id="axisSelect" aria-label="' +
    t("旋转轴", "旋轉軸", "Rotation axis") +
    '">' +
    options(
      ["x", "y", "z"].map((d) => [d, d.toUpperCase() + t(" 轴", " 軸", " axis")]),
      r?.axis || "y",
    ) +
    '</select><select aria-label="' +
    t("旋转角度", "旋轉角度", "Rotation angle") +
    '" id="angle">' +
    options(
      ANGLES.map((a) => [a, a + "°"]),
      r?.angle || 0,
    ) +
    "</select></div></div>" +
    '<div class="group" id="surface"><div class="sectionLabel">' +
    t("贴图", "貼圖", "Texture") +
    '<span class="spacer"></span><small>' +
    esc(current || t("多个材质", "多個材質", "Mixed")) +
    '</small></div><div class="seg"><button id="all" class="' +
    (!one ? "active" : "") +
    '">' +
    t("整个部件", "整個部件", "Whole part") +
    '</button><button id="one" class="' +
    (one ? "active" : "") +
    '">' +
    t("仅选中面", "只限選取面", "This face") +
    "</button></div>" +
    (one
      ? '<select id="direction" aria-label="' +
        t("选中的面", "選取的面", "Selected face") +
        '">' +
        options(
          dirsHere.map(([d, s]) => [d, locale() === "en-US" ? s : s + " · " + d]),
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
          esc(v + " · " + m.textures[v]) +
          '" class="' +
          (current === "#" + v ? "active" : "") +
          '"><canvas id="sw' +
          i +
          '"></canvas><span>' +
          esc(v) +
          "</span></button>",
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
      p.rotation = {
        ...(p.rotation ?? { origin: e.from.map((v, j) => v + size[j] / 2) }),
        axis,
        angle,
      };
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
      can
        .getContext("2d")
        .putImageData(new ImageData(new Uint8ClampedArray(tex.p), tex.w, tex.h), 0, 0);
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
      Object.defineProperty(d, k, {
        value: v,
        writable: true,
        enumerable: true,
        configurable: true,
      });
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
    if (ok) toast(t("已复制", "已複製", "Copied"));
    else window.prompt(t("请复制内容", "請複製內容", "Copy this text"), s);
  };
  if (navigator.clipboard?.writeText)
    navigator.clipboard
      .writeText(s)
      .then(() => toast(t("已复制", "已複製", "Copied")))
      .catch(fallback);
  else fallback();
}
const review = reviews({
  get: () => ({ ids, elements: m.elements, selected, face: one ? face : "" }),
  directions,
  choose,
  title,
  remove: removePart,
  copy: () => $("copy").click(),
  path: () => filePath || name,
  canSend() {
    if (!changed()) return true;
    toast(
      t(
        "先保存当前模型，再发给会话",
        "請先儲存目前的模型，再傳送至對話",
        "Save the model before sending feedback",
      ),
    );
    return false;
  },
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
      if (source.rotation)
        moved.rotation = { ...source.rotation, origin: translate(source.rotation.origin) };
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
function showSheet(dialog) {
  const canvas = sheet();
  canvas.style.width = "100%";
  dialog.replaceChildren(canvas);
  const b = document.createElement("button");
  b.textContent = t("关闭", "關閉", "Close");
  b.onclick = () => dialog.close();
  dialog.append(b);
}
$("views").onclick = () => {
  if (!doc) return;
  const dialog = document.createElement("dialog");
  dialog.id = "fourViews";
  showSheet(dialog);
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
    if (typeof id !== "string" || !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id) || id.includes(".."))
      return;
    const [ns, path] = id.split(":");
    const requestId = "tex" + seq + "_" + requests.size;
    requests.set(requestId, token);
    msg("readFile", {
      requestId,
      path: "src/main/resources/assets/" + ns + "/textures/" + path + ".png",
    });
  }
  function itemTitle() {
    $("flatItem").querySelector("strong").textContent =
      filePath.split(/[\\/]/).at(-1) + " · " + t("只读", "唯讀", "Read only");
  }
  function showItem(data) {
    const view = $("flatItem");
    view.hidden = false;
    itemTitle();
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
  function showLoadError() {
    $("state").textContent = t("不能打开", "無法開啟", "Cannot open");
    $("warn").hidden = false;
    $("warn").textContent =
      t(
        "请检查当前模型的静态部件和父模型。",
        "請檢查目前模型的靜態部件和父模型。",
        "Check this model's parts and parent model. ",
      ) + loadError;
    $("save").disabled = true;
  }
  function language(value) {
    const lang = locale(value);
    document.documentElement.lang = lang;
    translateStatic(lang);
    $("save").querySelector("span").textContent = writable
      ? t("保存", "儲存", "Save")
      : t("只读", "唯讀", "Read only");
    review.language();
    if (!$("flatItem").hidden) itemTitle();
    else if (doc) {
      const focused = document.activeElement;
      const field = focused?.matches('#details input[type="number"]') ? focused : null;
      list();
      panel();
      if (field && $(field.id)) {
        $(field.id).value = field.value;
        $(field.id).focus({ preventScroll: true });
      }
      paint();
      status();
    }
    if (loadError) showLoadError();
    if ($("fourViews")) showSheet($("fourViews"));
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
          const t = await texture(d.data);
          if (seq === token.gen) {
            textures[token.id] = t;
            paint();
            panel();
            document.body.dataset.textures = String(Object.keys(textures).length);
          }
        }
      } catch {
        toast(t("未读取贴图 ", "未讀取貼圖 ", "Could not read texture ") + token.id);
      }
      return;
    }
    if (d.type === "editor:init") {
      writable = !!d.writable;
      review.enable(writable);
      filePath = d.file.path;
      language(d.language);
      if (!doc && !reading) read();
    } else if (d.type === "editor:theme") {
      if (d.language && locale(d.language) !== document.documentElement.lang) language(d.language);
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
        loadError = "";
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
        loadError = e.message;
        showLoadError();
      }
    } else if (d.type === "editor:saved") {
      revision = d.revision;
      baseline = saving;
      saving = null;
      saved = true;
      status();
      toast(t("模型已保存", "已儲存模型", "Model saved"));
    } else if (d.type === "editor:fileChanged") {
      if (!saving && !reading) read();
    } else if (d.type === "editor:sent" && d.requestId === "feedback") {
      review.finish(true);
      toast(t("已发送到会话", "已傳送至對話", "Sent to chat"));
    } else if (d.type === "editor:error") {
      if (d.requestId === "feedback") review.finish(false);
      if (d.requestId === "read") reading = false;
      if (d.requestId === "save") saving = null;
      if (doc) {
        if (d.code === "CONFLICT") warn();
        else status();
      }
      toast(hostError(d));
    }
  });
}
