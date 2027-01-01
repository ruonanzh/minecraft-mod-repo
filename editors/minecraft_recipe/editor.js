"use strict";
const $ = (id) => document.getElementById(id);
const post = (message) => parent.postMessage(message, "*");
let context,
  revision,
  original,
  draft,
  raw,
  latest,
  notice,
  busy = false,
  changed = false,
  sequence = 0;
const t = (zh, en, tw = zh) =>
  context.language === "zh-TW" ? tw : context.language === "zh-CN" ? zh : en;
const json = (value) => JSON.stringify(value, null, 2);
const dirty = () => !!draft && json(draft) !== json(original);
const pending = new Map();
// Relabel the current controls in place, keeping focus and shared selections.
const fieldLabels = [];
function fieldLabel(apply) {
  fieldLabels.push(apply);
  apply();
}
function errorText(error) {
  if (error instanceof SyntaxError)
    return t(
      "配方文件不是有效的 JSON。",
      "Invalid recipe JSON.",
      "配方檔案不是有效的 JSON。",
    );
  const typePrefix = "Unsupported recipe type: ";
  if (error.message.startsWith(typePrefix)) {
    const type = error.message.slice(typePrefix.length);
    if (!type || type === "undefined" || type === "null")
      return t(
        "没有指定配方类型。",
        "Recipe type missing.",
        "沒有指定配方類型。",
      );
    return t("不支持这种配方 · ", typePrefix, "不支援這種配方 · ") + type;
  }
  const messages = {
    "Host timed out.": t(
      "编辑器未收到回复，请重试。",
      "No reply from the app. Try again.",
      "編輯器未收到回覆，請重試。",
    ),
    "Missing save confirmation.": t(
      "未能确认保存结果，请重新读取。",
      "Save not confirmed. Reload to check.",
      "無法確認儲存結果，請重新讀取。",
    ),
    "Incomplete or non-UTF-8 file.": t(
      "文件不完整或不是 UTF-8 格式。",
      "Incomplete or non-UTF-8 file.",
      "檔案不完整或不是 UTF-8 格式。",
    ),
    "Unsupported ingredient.": t(
      "不支持这种材料格式。",
      "Unsupported ingredient format.",
      "不支援這種材料格式。",
    ),
    "Expected one item or tag per ingredient.": t(
      "每份材料请填写一个物品 ID 或 #标签。",
      "Enter one item ID or #tag per ingredient.",
      "每份材料請填寫一個物品 ID 或 #標籤。",
    ),
    "Cannot preserve numeric precision.": t(
      "保存会改变文件中的数值。",
      "Saving would change numbers in this file.",
      "儲存會改變檔案中的數值。",
    ),
    "Duplicate JSON property.": t(
      "配方中有重复的字段。",
      "Duplicate field in the recipe.",
      "配方中有重複的欄位。",
    ),
    "Grid exceeds 3 × 3.": t(
      "合成格不能超过 3 × 3。",
      "The grid cannot exceed 3 × 3.",
      "合成格不能超過 3 × 3。",
    ),
    "Expected a rectangular 1–3 × 1–3 pattern.": t(
      "合成格需要 1 到 3 行，每行格数相同。",
      "Use 1–3 rows with the same number of cells in each row.",
      "合成格需要 1 到 3 列，每列格數相同。",
    ),
    "Check empty cells and unused keys.": t(
      "请至少放入一种材料，检查格子与材料是否对应。",
      "Add at least one ingredient and check that the cells match the ingredients.",
      "請至少放入一種材料，檢查格子與材料是否相符。",
    ),
    "More than nine ingredients.": t(
      "材料最多 9 份。",
      "Use at most 9 ingredients.",
      "材料最多 9 份。",
    ),
    "Expected 1–9 ingredients.": t(
      "请添加 1 到 9 份材料。",
      "Add 1–9 ingredients.",
      "請加入 1 到 9 份材料。",
    ),
    "Invalid result ID.": t(
      "请填写有效的合成结果物品 ID。",
      "Enter a valid result item ID.",
      "請填寫有效的合成結果物品 ID。",
    ),
    "Expected a result count of 1–99.": t(
      "合成数量须为 1 到 99 的整数。",
      "Enter a whole number from 1 to 99 for the result count.",
      "合成數量須為 1 到 99 的整數。",
    ),
    SCOPE_DENIED: t(
      "编辑器无权读取此文件。",
      "The editor cannot access this file.",
      "編輯器無權讀取此檔案。",
    ),
    READ_FAILED: t(
      "读取失败，请检查文件是否还在。",
      "Could not read the file. Check that it still exists.",
      "讀取失敗，請檢查檔案是否還在。",
    ),
    TOO_LARGE: t(
      "此文件超过了编辑器的大小限制。",
      "This file exceeds the editor’s size limit.",
      "此檔案超過了編輯器的大小限制。",
    ),
    WRITE_DENIED: t(
      "没有权限在此位置保存配方。",
      "You do not have permission to save a recipe here.",
      "沒有權限在此位置儲存配方。",
    ),
    READ_ONLY: t(
      "文件只读，无法保存。",
      "This file is read only.",
      "檔案唯讀，無法儲存。",
    ),
    SAVE_FAILED: t(
      "保存失败，草稿仍在本页。",
      "Save failed. Your draft is still on this page.",
      "儲存失敗，草稿仍在本頁。",
    ),
  };
  if (error.code)
    return (
      messages[error.code] ??
      t("操作失败 · ", "Operation failed · ", "操作失敗 · ") + error.code
    );
  return messages[error.message] ?? error.message;
}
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
  document.title = t("Minecraft · 合成配方", "Minecraft · Crafting");
  const texts = {
    reload: t("重新读取", "Reload", "重新讀取"),
    save: t("保存", "Save", "儲存"),
    output: t("合成结果", "Result", "合成結果"),
    idLabel: t("物品 ID", "Item ID"),
    countLabel: t("数量", "Count", "數量"),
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
  for (const apply of fieldLabels) apply();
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
function update(note = null, notify = true) {
  notice = note;
  const edited = dirty();
  let error = "";
  if (draft) {
    const fields = [];
    if (
      ["pattern", "key", "ingredients"].some(
        (k) => json(original[k]) !== json(draft[k]),
      )
    )
      fields.push(t("材料", "Ingredients"));
    if (original.result.id !== draft.result.id)
      fields.push(t("合成结果", "Result item", "合成結果"));
    if (original.result.count !== draft.result.count)
      fields.push(t("数量", "Count", "數量"));
    $("changes").textContent = edited
      ? t("未保存 · ", "Unsaved changes · ", "未儲存 · ") +
        fields.join(t("、", ", "))
      : "";
    try {
      parseRecipe(json(draft));
    } catch (e) {
      error = errorText(e);
    }
  }
  $("source").textContent = edited ? json(draft) : (raw ?? "");
  $("sourceTitle").textContent = edited ? t("草稿 JSON", "Draft JSON") : "JSON";
  $("conflict").hidden = !latest;
  $("disk").textContent = latest?.data ?? "";
  $("diff").textContent = compareDisk();
  $("message").textContent =
    note?.() ||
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
  if (notify) post({ type: "editor:dirty", dirty: edited });
}
function control(title, action) {
  const b = document.createElement("button");
  fieldLabel(() => (b.textContent = title()));
  b.onclick = () => {
    action();
    render();
    update();
  };
  $("actions").append(b);
}
function caption(id) {
  return id.replace(/^(#?)minecraft:/, "$1") || t("空格", "Empty");
}
function slot(title, item, apply, shared) {
  const box = document.createElement("label"),
    input = document.createElement("input");
  input.value = item?.item ?? (item ? "#" + item.tag : "");
  const name = document.createElement("span");
  name.className = "material";
  const label = document.createTextNode("");
  fieldLabel(() => {
    label.data = title();
    input.setAttribute("aria-label", label.data);
    name.textContent = caption(input.value);
  });
  input.oninput = () => {
    name.textContent = caption(input.value);
    const s = input.value;
    apply(
      s === "" ? null : s.startsWith("#") ? { tag: s.slice(1) } : { item: s },
    );
    update();
  };
  box.append(label, name, input);
  if (shared) {
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    const scope = document.createTextNode("");
    fieldLabel(() => {
      scope.data = t("同时修改所有 ", "Edit all ", "同時修改所有 ") + shared;
      toggle.setAttribute("aria-label", scope.data);
    });
    toggle.onchange = () => {
      for (const other of $("slots").querySelectorAll("input[type=checkbox]"))
        if (other !== toggle) other.checked = false;
    };
    box.append(toggle, scope);
  }
  $("slots").append(box);
  return box;
}
function render() {
  fieldLabels.length = 0;
  $("fields").hidden = !draft;
  $("slots").replaceChildren();
  $("actions").replaceChildren();
  if (!draft) return;
  const shaped = draft.type === "minecraft:crafting_shaped";
  fieldLabel(() => {
    $("kind").textContent = shaped
      ? t("有序合成", "Shaped crafting")
      : t("无序合成", "Shapeless crafting", "無序合成");
    $("help").textContent = shaped
      ? t(
          "按工作台的位置填写物品 ID 或 #标签。没有材料的格子留空。",
          "Enter an item ID or #tag in each crafting slot. Leave unused slots empty.",
          "依照工作台的位置填寫物品 ID 或 #標籤。沒有材料的格子留空。",
        )
      : t(
          "材料顺序不限。每份填一个物品 ID 或 #标签。不需要的材料可以移除。",
          "Order does not matter. Enter one item ID or #tag per ingredient. Remove any unused entries.",
          "材料順序不限。每份填一個物品 ID 或 #標籤。不需要的材料可以移除。",
        );
  });
  $("slots").style.gridTemplateColumns =
    "repeat(" + (shaped ? draft.pattern[0].length : 1) + ",minmax(0,1fr))";
  if (shaped) {
    draft.pattern.forEach((row, r) =>
      row.split("").forEach((symbol, c) => {
        const shared =
          symbol !== " " && draft.pattern.join("").split(symbol).length > 2;
        const box = slot(
          () =>
            t(
              `第 ${r + 1} 行 ${c + 1} 列`,
              `Row ${r + 1}, col ${c + 1}`,
              `第 ${r + 1} 列 ${c + 1} 欄`,
            ) + (symbol === " " ? "" : " · " + symbol),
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
          shared ? symbol : null,
        );
        box.dataset.symbol = symbol;
        if (
          shared &&
          draft.pattern.join("").indexOf(symbol) === r * row.length + c
        ) {
          control(
            () => t("清空全部 ", "Clear all ") + symbol,
            () => {
              draft = changeCell(draft, r, c, null, true);
            },
          );
        }
      }),
    );
    if (draft.pattern.length < 3)
      control(
        () => t("+ 行", "+ Row", "+ 列"),
        () => draft.pattern.push(" ".repeat(draft.pattern[0].length)),
      );
    if (draft.pattern[0].length < 3)
      control(
        () => t("+ 列", "+ Column", "+ 欄"),
        () => (draft.pattern = draft.pattern.map((row) => row + " ")),
      );
  } else {
    draft.ingredients.forEach((item, i) => {
      const box = slot(
        () => t("材料 ", "Ingredient ") + (i + 1),
        item,
        (next) => {
          draft.ingredients[i] = next ?? { item: "" };
        },
      );
      const remove = document.createElement("button");
      fieldLabel(() => (remove.textContent = t("移除", "Remove")));
      remove.onclick = () => {
        draft.ingredients.splice(i, 1);
        render();
        update();
      };
      box.after(remove);
    });
    $("slots").style.gridTemplateColumns = "1fr auto";
    if (draft.ingredients.length < 9)
      control(
        () => t("+ 材料", "+ Ingredient"),
        () => draft.ingredients.push({ item: "" }),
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
  let reason;
  try {
    if (file.encoding !== "utf8" || file.truncated)
      throw Error("Incomplete or non-UTF-8 file.");
    original = parseRecipe(raw);
    draft = structuredClone(original);
    if (!context.writable || !revision)
      reason = () =>
        t(
          "没有写入权限，或无法确认文件版本。",
          "Missing write permission or file version.",
          "沒有寫入權限，或無法確認檔案版本。",
        );
  } catch (e) {
    reason = () => errorText(e);
  }
  render();
  update(reason && (() => t("只读 · ", "Read only · ", "唯讀 · ") + reason()));
}
async function run(operation) {
  if (busy) return;
  busy = true;
  update();
  let note;
  try {
    note = await operation();
  } catch (e) {
    note = () => errorText(e);
  } finally {
    busy = false;
    update(note || notice);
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
      return () => t("已保存", "Saved", "已儲存");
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
    context.language = data.language ?? context.language;
    labels();
    update(notice, false);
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
