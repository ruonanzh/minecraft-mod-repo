import { icon } from "./icons";
import { sendFeedback } from "./host";
import { t as translated } from "./locale";
import css from "./review.css";

const words = {
  title: ["当前批注：", "目前註解：", "Comment on "],
  pick: [
    "点击模型上的部件或面，就能添加批注。",
    "點選模型上的部件或面，就能新增註解。",
    "Select a part or face to add a note.",
  ],
  add: ["添加批注", "新增註解", "Add note"],
  edit: ["编辑", "編輯", "Edit"],
  save: ["保存批注", "儲存註解", "Save note"],
  cancel: ["取消", "取消", "Cancel"],
  remove: ["删除批注", "刪除註解", "Delete note"],
  jump: ["定位批注", "定位註解", "Show target"],
  body: ["希望这里怎么改？", "希望這裡怎麼改？", "What would you change here?"],
  overall: ["整体建议", "整體建議", "General feedback"],
  hint: ["对整个模型有什么建议？", "對整個模型有什麼建議？", "Suggestions for the whole model"],
  send: ["发送到会话", "傳送至對話", "Send to chat"],
  required: ["请输入批注", "請輸入註解", "Enter a note"],
};

type Options<T> = {
  current(): T | undefined;
  label(target: T): string;
  jump(target: T): void;
  describe(target: T): string[];
  path(): string;
  pause?(): void;
  canSend?(): boolean;
  visible?(target: T): boolean;
  markers?(targets: T[]): void;
};

const $ = (id: string) => document.getElementById(id)!;
export function annotations<T>(options: Options<T>) {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  const panel = $("review"),
    menu = $("partMenu");
  panel.innerHTML = `
    <button id="annotate" aria-haspopup="dialog">
      <span><span id="reviewTitle"></span><span id="target"></span></span>
      ${icon("plus")}
    </button>
    <div id="pickHint"></div>
    <div id="comments"></div>
    <label for="note"></label><textarea id="note" rows="2"></textarea>
    <button id="share">${icon("note")}<span></span></button>`;
  menu.insertAdjacentHTML(
    "afterbegin",
    `<div id="menuTitle"></div>
    <button id="menuNote" role="menuitem">${icon("note")}<span></span></button>`,
  );
  document.body.insertAdjacentHTML(
    "beforeend",
    `
    <dialog id="commentDialog" aria-labelledby="commentTitle">
      <div class="reviewRow"><strong id="commentTitle"></strong><span id="commentTarget"></span></div>
      <textarea id="commentText" rows="4" required aria-labelledby="commentTitle commentTarget"></textarea>
      <div class="reviewRow"><small>${navigator.platform.includes("Mac") ? "⌘" : "Ctrl"} + Enter</small>
        <button id="commentCancel"></button><button id="commentOK"></button></div>
    </dialog>`,
  );
  const dialog = $("commentDialog") as HTMLDialogElement;
  const field = $("commentText") as HTMLTextAreaElement,
    note = $("note") as HTMLTextAreaElement;
  const list = $("comments");
  type Entry = { target: T; text: string };
  const entries: Entry[] = [];
  const active = () => entries.filter((e) => options.visible?.(e.target) ?? true);
  let editing: Entry | undefined,
    writable = false,
    sending = false;
  const t = (key: keyof typeof words) => {
    const [cn, tw, en] = words[key];
    return translated(cn, tw, en);
  };
  function dialogLabels(entry: Entry) {
    $("commentTitle").textContent = $("commentOK").textContent = t(
      entries.includes(entry) ? "save" : "add",
    );
    $("commentTarget").textContent = options.label(entry.target);
    if (field.validity.customError) field.setCustomValidity(t("required"));
  }
  function language() {
    $("reviewTitle").textContent = t("title");
    panel.querySelector("label")!.textContent = t("overall");
    note.placeholder = t("hint");
    field.placeholder = t("body");
    $("commentCancel").textContent = t("cancel");
    $("share").querySelector("span")!.textContent = t("send");
    $("annotate").title = t("add");
    $("pickHint").textContent = t("pick");
    $("menuNote").querySelector("span")!.textContent = t("add");
    menu.setAttribute("aria-labelledby", "menuTitle");
    if (dialog.open && editing) dialogLabels(editing);
    if (!menu.hidden) {
      const target = options.current();
      if (target) $("menuTitle").textContent = options.label(target);
    }
    refresh();
  }
  function sync() {
    const locked = !writable || sending;
    note.disabled = locked;
    ($("share") as HTMLButtonElement).disabled =
      locked || (!list.childElementCount && !note.value.trim());
    panel
      .querySelectorAll<HTMLButtonElement>("#annotate,[data-edit-note],[data-remove-note]")
      .forEach((b) => (b.disabled = locked));
    ($("menuNote") as HTMLButtonElement).disabled = locked;
  }
  function refresh() {
    const rows = active();
    list.replaceChildren();
    rows.forEach((entry, i) => {
      const item = document.createElement("article");
      item.className = "annotation";
      item.innerHTML = `<div class="reviewRow">
        <button class="jump" data-target-note="${i}"><b>${i + 1}</b><span></span></button>
        <button data-edit-note="${i}">${t("edit")}</button>
        <button data-remove-note="${i}" aria-label="${t("remove")}">${icon("trash")}</button>
        </div><p></p>`;
      const [locate, change, remove] = item.querySelectorAll("button");
      const text = options.label(entry.target);
      locate.querySelector("span")!.textContent = text;
      locate.title = t("jump") + " · " + text;
      item.querySelector("p")!.textContent = entry.text;
      locate.onclick = () => options.jump(entry.target);
      change.onclick = () => edit(entry);
      remove.onclick = () => {
        entries.splice(entries.indexOf(entry), 1);
        refresh();
      };
      list.append(item);
    });
    options.markers?.(rows.map((e) => e.target));
    sync();
  }
  function edit(entry?: Entry) {
    if (!writable || sending) return;
    options.pause?.();
    const target = entry?.target ?? options.current();
    if (!target) return;
    editing = entry ?? { target, text: "" };
    dialogLabels(editing);
    field.value = editing.text;
    field.setCustomValidity("");
    dialog.showModal();
    field.focus();
  }
  $("annotate").onclick = () => edit();
  $("commentCancel").onclick = () => dialog.close();
  field.oninput = () => field.setCustomValidity("");
  field.onkeydown = (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.isComposing) {
      e.preventDefault();
      $("commentOK").click();
    }
  };
  $("commentOK").onclick = () => {
    if (!editing || !writable || sending) return;
    const text = field.value.trim();
    if (!text) {
      field.setCustomValidity(t("required"));
      field.reportValidity();
      return;
    }
    editing.text = text;
    if (!entries.includes(editing)) entries.push(editing);
    dialog.close();
    refresh();
    list.children[active().indexOf(editing)]?.scrollIntoView({ block: "nearest" });
  };
  note.oninput = sync;
  $("share").onclick = () => {
    if (!writable || sending || options.canSend?.() === false) return;
    const general = note.value.trim();
    const blocks = general ? [t("overall") + "\n" + general] : [];
    active().forEach(({ target, text }, i) =>
      blocks.push(i + 1 + ". " + [...options.describe(target), text].join("\n")),
    );
    if (!blocks.length) return;
    sending = true;
    sync();
    sendFeedback(options.path(), blocks.join("\n\n"));
  };
  function close() {
    menu.hidden = true;
  }
  function open(x: number, y: number, emptyLabel?: string) {
    options.pause?.();
    const target = options.current();
    if (!target && !emptyLabel) return;
    $("menuTitle").textContent = target ? options.label(target) : emptyLabel!;
    $("menuNote").hidden = !target;
    menu.hidden = false;
    menu.style.left = Math.max(6, Math.min(innerWidth - menu.offsetWidth - 10, x)) + "px";
    menu.style.top = Math.max(6, Math.min(innerHeight - menu.offsetHeight - 10, y)) + "px";
    menu
      .querySelector<HTMLButtonElement>("button:enabled:not([hidden])")
      ?.focus({ preventScroll: true });
  }
  $("menuNote").onclick = () => {
    close();
    edit();
  };
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!menu.contains(e.target as Node)) close();
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (menu.hidden) return;
    if (e.key === "Escape" || e.key === "Tab") close();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const all = [...menu.querySelectorAll<HTMLButtonElement>("button:enabled:not([hidden])")];
      if (all.length)
        all[
          (all.indexOf(document.activeElement as HTMLButtonElement) +
            (e.key === "ArrowDown" ? 1 : -1) +
            all.length) %
            all.length
        ].focus();
      e.preventDefault();
    }
  });
  window.addEventListener("blur", close);
  window.addEventListener("resize", close);
  window.addEventListener("scroll", close);
  function reset() {
    close();
    dialog.close();
    entries.length = 0;
    note.value = "";
    sending = false;
    refresh();
  }
  language();
  return {
    open,
    close,
    refresh,
    reset,
    language,
    enable(value: boolean) {
      writable = value;
      sync();
    },
    finish(ok: boolean) {
      if (!sending) return;
      sending = false;
      if (ok) reset();
      else sync();
    },
  };
}
