"use strict";
const $ = (id) => document.getElementById(id);
const post = (message) => parent.postMessage(message, "*");
let context,
  revision,
  original,
  draft,
  raw,
  latest,
  busy = false,
  changed = false,
  sequence = 0;
const t = (zh, en, tw = zh) =>
  context.language === "zh-TW" ? tw : context.language === "zh-CN" ? zh : en;
const json = (value) => JSON.stringify(value, null, 2);
const dirty = () => !!draft && json(draft) !== json(original);
const pending = new Map();
// STS2 editor-creator API v1 bridge. Only the host selects the current file.
function request(type, body = {}) {
  const requestId = String(++sequence);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(requestId);
      reject(Error("Host timed out."));
    }, 15000);
    pending.set(requestId, { resolve, reject, timer });
    post({ type, requestId, ...body });
  });
}
function labels() {
  document.documentElement.lang = context.language;
  const texts = {
    reload: t("重新读取", "Reload", "重新讀取"),
    save: t("保存", "Save", "儲存"),
    output: t("合成结果", "Result", "合成結果"),
    idLabel: t("物品 ID", "Item ID"),
    countLabel: t("数量", "Count", "數量"),
    help: t(
      "输入物品 ID 或 #标签。有序格子可留空。",
      "Enter an item ID or #tag. Shaped cells may be empty.",
      "輸入物品 ID 或 #標籤。有序格子可留空。",
    ),
    diskTitle: t(
      "文件已更改 · 磁盘版本",
      "File changed · On disk",
      "檔案已變更 · 磁碟版本",
    ),
    discard: t(
      "放弃草稿并重新读取",
      "Discard draft and reload",
      "放棄草稿並重新讀取",
    ),
    pipeline: t(
      "构建 · 未核实　安装 · 未核实　重启 · 未核实",
      "Build · unverified   Install · unverified   Restart · unverified",
      "建置 · 未核實　安裝 · 未核實　重新啟動 · 未核實",
    ),
  };
  for (const [id, text] of Object.entries(texts)) $(id).textContent = text;
}
function compareDisk() {
  if (!latest) return "";
  let disk;
  try {
    disk = JSON.parse(latest.data);
  } catch {
    return t("磁盘文件无法解析", "Cannot parse disk file.", "磁碟檔案無法解析");
  }
  const paths = [];
  function compare(a, b, path) {
    if (json(a) === json(b)) return;
    if (a && b && typeof a === "object" && typeof b === "object") {
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
        compare(a[k], b[k], path ? path + "." + k : k);
    } else paths.push(path);
  }
  compare(disk, draft, "");
  return paths.length
    ? t("差异字段 · ", "Different fields · ", "差異欄位 · ") + paths.join(", ")
    : t("字段相同", "Same fields", "欄位相同");
}
function update(note = "") {
  const edited = dirty();
  let error = "";
  if (draft) {
    const fields = ["pattern", "key", "ingredients"].filter(
      (k) => json(original[k]) !== json(draft[k]),
    );
    for (const k of ["id", "count"])
      if (original.result[k] !== draft.result[k]) fields.push("result." + k);
    $("changes").textContent = edited
      ? t("将修改 ", "Changes · ", "將修改 ") + fields.join(", ")
      : "";
    try {
      parseRecipe(json(draft));
    } catch (e) {
      error = e.message;
    }
  }
  $("source").textContent = edited ? json(draft) : (raw ?? "");
  $("sourceTitle").textContent = edited ? t("草稿 JSON", "Draft JSON") : "JSON";
  $("conflict").hidden = !latest;
  $("disk").textContent = latest?.data ?? "";
  $("diff").textContent = compareDisk();
  $("message").textContent =
    note ||
    (latest
      ? t(
          "已保留草稿，请对照两个版本。",
          "Draft kept. Compare both versions.",
          "已保留草稿，請對照兩個版本。",
        )
      : error);
  $("fields").disabled = busy || !context.writable || !revision || !draft;
  $("save").disabled = $("fields").disabled || !!error || !!latest || !edited;
  $("reload").disabled = $("discard").disabled = busy;
  post({ type: "editor:dirty", dirty: edited });
}
function control(title, action) {
  const b = document.createElement("button");
  b.textContent = title;
  b.onclick = () => {
    action();
    render();
    update();
  };
  $("actions").append(b);
}
function caption(id) {
  return id.replace(/^(#?)minecraft:/, "$1") || "—";
}
function slot(title, item, apply, shared) {
  const box = document.createElement("label"),
    input = document.createElement("input");
  input.setAttribute("aria-label", title);
  input.value = item?.item ?? (item ? "#" + item.tag : "");
  const name = document.createElement("span");
  name.className = "material";
  name.textContent = caption(input.value);
  input.oninput = () => {
    name.textContent = caption(input.value);
    const s = input.value;
    apply(
      s === "" ? null : s.startsWith("#") ? { tag: s.slice(1) } : { item: s },
    );
    update();
  };
  box.append(title, name, input);
  if (shared) {
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.setAttribute("aria-label", shared);
    toggle.onchange = () => {
      for (const other of $("slots").querySelectorAll("input[type=checkbox]"))
        if (other !== toggle) other.checked = false;
    };
    box.append(toggle, shared);
  }
  $("slots").append(box);
  return box;
}
function render() {
  $("fields").hidden = !draft;
  $("slots").replaceChildren();
  $("actions").replaceChildren();
  if (!draft) return;
  const shaped = draft.type === "minecraft:crafting_shaped";
  $("kind").textContent = shaped
    ? t("有序合成", "Shaped crafting")
    : t("无序合成", "Shapeless crafting", "無序合成");
  $("slots").style.gridTemplateColumns =
    "repeat(" + (shaped ? draft.pattern[0].length : 1) + ",minmax(0,1fr))";
  if (shaped) {
    draft.pattern.forEach((row, r) =>
      row.split("").forEach((symbol, c) => {
        const shared =
          symbol !== " " && draft.pattern.join("").split(symbol).length > 2;
        const box = slot(
          r + 1 + " × " + (c + 1) + " · " + symbol,
          draft.key[symbol],
          (next) => {
            const all = !!box.querySelector("input[type=checkbox]")?.checked;
            const old = draft.pattern[r][c];
            if (all) {
              // Keep the shared key while the player is between Backspace and typing.
              draft.key[old] = next ?? { item: "" };
              const value = box.querySelector("input").value;
              for (const peer of $("slots").children) {
                if (peer === box || peer.dataset.symbol !== old) continue;
                peer.querySelector("input").value = value;
                peer.querySelector(".material").textContent = caption(value);
              }
              return;
            }
            draft = changeCell(draft, r, c, next, false);
            if (old !== draft.pattern[r][c]) {
              // Rebind after a split or clear so later edits use the new key.
              const i = r * row.length + c;
              render();
              const field = $("slots").children[i].querySelector("input");

              field.focus();
              field.setSelectionRange(field.value.length, field.value.length);
            }
          },
          shared ? t("全部 ", "All ") + symbol : null,
        );
        box.dataset.symbol = symbol;
        if (
          shared &&
          draft.pattern.join("").indexOf(symbol) === r * row.length + c
        ) {
          control(t("清空全部 ", "Clear all ") + symbol, () => {
            draft = changeCell(draft, r, c, null, true);
          });
        }
      }),
    );
    if (draft.pattern.length < 3)
      control(t("+ 行", "+ Row"), () =>
        draft.pattern.push(" ".repeat(draft.pattern[0].length)),
      );
    if (draft.pattern[0].length < 3)
      control(
        t("+ 列", "+ Column"),
        () => (draft.pattern = draft.pattern.map((row) => row + " ")),
      );
  } else {
    draft.ingredients.forEach((item, i) => {
      const box = slot("#" + (i + 1), item, (next) => {
        draft.ingredients[i] = next ?? { item: "" };
      });
      const remove = document.createElement("button");
      remove.textContent = t("移除", "Remove");
      remove.onclick = () => {
        draft.ingredients.splice(i, 1);
        render();
        update();
      };
      box.after(remove);
    });
    $("slots").style.gridTemplateColumns = "1fr auto";
    if (draft.ingredients.length < 9)
      control(t("+ 材料", "+ Ingredient"), () =>
        draft.ingredients.push({ item: "" }),
      );
  }
  $("result").value = draft.result.id;
  $("count").value = draft.result.count ?? 1;
}
$("result").oninput = () => {
  draft.result.id = $("result").value;
  update();
};
$("count").oninput = () => {
  const text = $("count").value;
  if (text === "1" && original.result.count === undefined)
    delete draft.result.count;
  else draft.result.count = /^\d+$/.test(text) ? Number(text) : text;
  update();
};
function accept(file) {
  raw = file.data;
  revision = file.revision;
  latest = original = draft = null;
  $("changes").textContent = "";
  let reason = "";
  try {
    if (file.encoding !== "utf8" || file.truncated)
      throw Error("Incomplete or non-UTF-8 file.");
    original = parseRecipe(raw);
    draft = structuredClone(original);
    if (!context.writable || !revision)
      reason = t(
        "宿主未授权写入或缺少修订号",
        "Missing write permission or revision.",
        "未授權寫入或缺少修訂號",
      );
  } catch (e) {
    reason = e.message;
  }
  render();
  update(reason ? t("只读 · ", "Read only · ", "唯讀 · ") + reason : "");
}
async function run(operation) {
  if (busy) return;
  busy = true;
  update();
  let note = "";
  try {
    note = await operation();
  } catch (e) {
    note = e.message;
  } finally {
    busy = false;
    const current = $("message").textContent;
    update(note || current);
    if (changed) {
      changed = false;
      void load();
    }
  }
}
function load(discard = false) {
  return run(async () => {
    const file = await request("editor:readFile");
    if (!discard && dirty()) {
      latest = file.revision === revision ? null : file;
      update();
    } else accept(file);
  });
}
$("reload").onclick = () => load();
$("discard").onclick = () => load(true);
$("save").onclick = () =>
  run(async () => {
    const data = json(draft) + "\n";
    parseRecipe(data);
    try {
      const result = await request("editor:save", {
        data,
        baseRevision: revision,
      });
      if (result.type !== "editor:saved" || !result.revision)
        throw Error("Missing save confirmation.");
      accept({ ...result, data, encoding: "utf8" });
      return t("已保存", "Saved", "已儲存");
    } catch (e) {
      if (e.code === "CONFLICT") {
        latest = { data: e.message };
        latest = await request("editor:readFile");
        update();
        return;
      }
      throw e;
    }
  });
window.addEventListener("message", ({ source, data }) => {
  if (source !== parent || !data) return;
  if (data.type === "editor:init") {
    context = data;
    document.documentElement.style.colorScheme = data.theme;
    $("name").textContent = data.file.name;
    labels();
    void load();
  } else if (data.type === "editor:theme" && context) {
    document.documentElement.style.colorScheme = data.theme;
    context.language = data.language;
    labels();
    render();
  } else if (data.type === "editor:fileChanged" && context) {
    if (busy) changed = true;
    else void load();
  } else if (
    ["editor:fileContent", "editor:saved", "editor:error"].includes(
      data.type,
    ) &&
    pending.has(data.requestId)
  ) {
    const item = pending.get(data.requestId);
    clearTimeout(item.timer);
    pending.delete(data.requestId);
    if (data.type === "editor:error")
      item.reject(Object.assign(Error(data.message), { code: data.code }));
    else item.resolve(data);
  }
});
post({ type: "editor:ready" });
