/**
 * Minecraft Java Edition mod-page editor.
 *
 * Displays one generated page and collects comments, replacements, and control values.
 * Feedback is saved in the same HTML file under the `pi-page-feedback` script id.
 * The host bridge supplies the file, revision, theme, language, and write permission.
 */
const FEEDBACK_ID = "pi-page-feedback";
const SCRIPT_RE = new RegExp(`<script[^>]*id="${FEEDBACK_ID}"[^>]*>[\\s\\S]*?</script>\\s*`, "i");
const BLOCK_RE = new RegExp(`<script[^>]*id="${FEEDBACK_ID}"[^>]*>([\\s\\S]*?)</script>`, "i");

const state = document.getElementById("state");
const count = document.getElementById("count");
const saveButton = document.getElementById("save");
const removeButton = document.getElementById("remove");
const reloadButton = document.getElementById("reload");
const page = document.getElementById("page");
const scroll = document.getElementById("scroll");
const toolbar = document.getElementById("toolbar");
const promptForm = document.getElementById("prompt");
const promptLabel = document.getElementById("promptLabel");
const promptText = document.getElementById("promptText");

let pagePath = "";
let revision = null;
let source = "";
let writable = false;
let comments = [];
let baseline = {};
let pending = null;
let pendingReload = null;
let readRequestId = null;
let savedComments = "[]";
let busy = false;
let conflict = false;
let refreshPending = false;
let retrySend = false;
let dirty = false;

function hasDraft() {
  return JSON.stringify(comments) !== savedComments ||
    !sameControls(readControls(), baseline) || Boolean(pending);
}

function reportDirty() {
  const next = writable && revision !== null && hasDraft();
  if (next !== dirty) {
    dirty = next;
    post({ type: "editor:dirty", dirty });
  }
}
let selectedId = null;
let lastRange = null;
let seq = 0;
let statusKey = "loading";
let statusValues;
const waiting = new Map();

function post(message) {
  window.parent.postMessage(message, "*");
}

function request(type, payload) {
  const requestId = `r${++seq}`;
  return new Promise((resolve) => {
    waiting.set(requestId, resolve);
    post({ type, requestId, ...payload });
  });
}

function settle(requestId, value) {
  const resolve = waiting.get(requestId);
  if (resolve) {
    waiting.delete(requestId);
    resolve(value);
  }
}

function kindLabel(kind) {
  return kind === "comment" || kind === "delete" || kind === "replace" ? t(kind) : kind;
}

function renderStatus() {
  state.textContent = conflict ? t("conflict") : statusKey === "selected"
    ? t(statusKey, { ...statusValues, kind: kindLabel(statusValues.kind) })
    : t(statusKey, statusValues);
}

function say(key, values) {
  statusKey = key;
  statusValues = values;
  renderStatus();
}

function readFile() {
  readRequestId = `r${++seq}`;
  post({ type: "editor:readFile", requestId: readRequestId });
}

function draftSnapshot() {
  return JSON.stringify([comments, readControls(), pending, pending && promptText.value]);
}

/** Process watcher notifications after the save acknowledgement. */
function reloadFromDisk(reason) {
  if (busy) {
    refreshPending = true;
    return;
  }
  pendingReload = {
    reason,
    discard: reason === "manual" ? draftSnapshot() : null,
  };
  readFile();
}

reloadButton.addEventListener("click", () => reloadFromDisk("manual"));

/* ---------- Read and write the file ---------- */

function readBlock(content) {
  const match = content.match(BLOCK_RE);
  if (!match) return { comments: [], controls: {} };
  try {
    const parsed = JSON.parse(match[1]);
    return {
      comments: Array.isArray(parsed && parsed.comments) ? parsed.comments : [],
      controls:
        parsed && typeof parsed.controls === "object" && parsed.controls !== null ? parsed.controls : {},
    };
  } catch {
    return { comments: [], controls: {} };
  }
}

function withBlock(content, nextComments, controls) {
  const cleaned = content.replace(SCRIPT_RE, "");
  if (nextComments.length === 0 && Object.keys(controls).length === 0) return cleaned;
  const payload = JSON.stringify({ version: 1, comments: nextComments, controls }, null, 2).replace(/</g, "\\u003c");
  const block = `<script type="application/json" id="${FEEDBACK_ID}">\n${payload}\n</script>\n`;
  const bodyEnd = cleaned.toLowerCase().lastIndexOf("</body>");
  if (bodyEnd === -1) return `${cleaned.replace(/\s*$/, "\n")}${block}`;
  return `${cleaned.slice(0, bodyEnd)}${block}${cleaned.slice(bodyEnd)}`;
}

/* ---------- Render the page ---------- */

// Resolve page-relative URLs for the host, which reads from this mod's root.
function modPath(href) {
  const mod = pagePath.replaceAll("\\", "/").match(/(?:^|\/)your_mods\/([^/]+)\/\.preview\/[^/]+$/)?.[1];
  if (!mod) return null;
  let path;
  try {
    if (/%2f|%5c/i.test(href)) return null;
    path = decodeURIComponent(href);
  } catch {
    return null;
  }
  const prefix = "your_mods/" + mod + "/";
  if (path.startsWith("your_mods/")) {
    if (!path.startsWith(prefix)) return null;
    path = path.slice(prefix.length);
  } else if (path.startsWith("../")) path = path.slice(3);
  else if (!path.startsWith("src/") && !path.startsWith(".preview/"))
    path = ".preview/" + path.replace(/^\.\//, "");
  if (path.split("/").some(s => !s || /[\\:\x00-\x1f?#]|[. ]$/.test(s))) return null;
  return path;
}

function pageFile(path) {
  return path && (
    /^src\/.+\.(?:java|json|toml)$/.test(path) ||
    /^\.preview\/(?:Behavior\.java|test-runs\/.+\.json)$/.test(path) ||
    /^\.preview\/[^/]+\.modpage\.html$/.test(path) ||
    /\.(?:png|nbt|bbmodel)$/i.test(path)
  );
}

const imageErrors = new Map();

async function loadPreviewImage(image, reads) {
  const src = image.getAttribute("src").trim();
  if (/^data:/i.test(src)) return;
  image.removeAttribute("src");
  const path = modPath(src);
  const failed = () => {
    const message = document.createElement("span");
    message.textContent = t("imageFailed", { name: src });
    imageErrors.set(message, src);
    image.replaceWith(message);
  };
  if (!path || !/\.png$/i.test(path)) return failed();
  if (!reads.has(path)) reads.set(path, request("editor:readFile", { path }));
  const result = await reads.get(path);
  if (!image.isConnected) return;
  if (result.encoding !== "base64" || !result.data) return failed();
  image.addEventListener("error", failed, { once: true });
  image.src = "data:image/png;base64," + result.data;
}

let card, structureScript, disposeStructure;

// Card labels are also present on older cards, which have no translation keys.
// Touch only known captions and control labels. Keep inputs, the canvas and player text intact.
function renderCardLanguage() {
  if (!card) return;
  const labels = cardLabels(document.documentElement.lang);
  const translations = new Map();
  for (const [key, row] of Object.entries(cardMessages)) {
    for (const label of row) translations.set(label, labels[key]);
  }
  const heading = card.querySelector(":scope > header")?.firstChild;
  const size = heading?.nodeValue?.match(/\d+ × \d+/)?.[0];
  if (size && cardMessages.heading.includes(heading.nodeValue.replace(size, "{size}"))) {
    heading.nodeValue = labels.heading.replace("{size}", size);
  }
  const fields = card.matches(".mc-art")
    ? "figcaption, :scope > small, label"
    : "button[data-view], [data-error], footer small, .mc-site span, .mc-site > small:last-child";
  for (const field of card.querySelectorAll(fields)) {
    const node = field.firstChild;
    const value = node?.nodeValue?.trim();
    if (translations.has(value)) node.nodeValue = node.nodeValue.replace(value, translations.get(value));
  }
  for (const image of card.querySelectorAll("img[alt]")) {
    if (translations.has(image.alt)) image.alt = translations.get(image.alt);
  }
}

async function showStructure(root) {
  // Only the editor's trusted renderer runs. A generated page supplies NBT, never code.
  try {
    structureScript ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "structure.js";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    await structureScript;
    if (!root.isConnected) return;
    const dispose = await window.mountMinecraftStructure(root);
    if (root.isConnected) disposeStructure = dispose;
    else dispose?.();
  } catch {
    const error = root.querySelector("[data-error]");
    if (error) error.hidden = false;
  }
}

function renderPage(content) {
  const doc = new DOMParser().parseFromString(content, "text/html");
  doc.querySelector(`#${FEEDBACK_ID}`)?.remove();
  doc.querySelectorAll("script").forEach((element) => element.remove());

  disposeStructure?.();
  disposeStructure = undefined;
  imageErrors.clear();
  page.replaceChildren();
  doc.head.querySelectorAll("style").forEach((element) => page.append(element.cloneNode(true)));
  const reads = new Map();
  doc.querySelectorAll("[srcset]").forEach(element => element.removeAttribute("srcset"));
  doc.querySelectorAll("img[src]").forEach(image => loadPreviewImage(image, reads));
  const structure = doc.querySelector("[data-mc-structure]");
  card = structure ?? doc.querySelector("main.mc-art");
  Array.from(doc.body.childNodes).forEach(node => page.append(node));
  if (structure) showStructure(structure);
}

/* ---------- Form controls ---------- */

/** Read every named control so choices survive in the feedback block. */
function readControls() {
  const values = Object.create(null);
  const groups = new Map();
  page.querySelectorAll("input[name], select[name], textarea[name]").forEach((element) => {
    const name = element.getAttribute("name");
    if (!name) return;
    if (element.type === "checkbox") {
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(element);
      return;
    }
    if (element.type === "radio") {
      if (element.checked) values[name] = element.value || "on";
      else if (!(name in values)) values[name] = "";
      return;
    }
    values[name] = element.value;
  });
  for (const [name, boxes] of groups) {
    const selected = boxes.filter(box => box.checked).map(box => box.value || "on");
    values[name] = boxes.length === 1 ? selected[0] ?? "" : selected;
  }
  return values;
}

function applyControls(values) {
  if (!values) return;
  page.querySelectorAll("input[name], select[name], textarea[name]").forEach((element) => {
    const name = element.getAttribute("name");
    if (!name || !Object.hasOwn(values, name)) return;
    const saved = values[name];
    if (element.type === "checkbox" || element.type === "radio") {
      const value = element.value || "on";
      element.checked = Array.isArray(saved) ? saved.includes(value) : saved === value;
      return;
    }
    element.value = saved;
  });
}

function sameControls(left, right) {
  const names = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const name of names) {
    if (JSON.stringify(left[name]) !== JSON.stringify(right[name])) return false;
  }
  return true;
}

/* ---------- Comments ---------- */

/** Join page text nodes so each quote can be located. */
function textIndex() {
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let text = "";
  let node = walker.nextNode();
  while (node) {
    nodes.push({ node, from: text.length });
    text += node.nodeValue;
    node = walker.nextNode();
  }
  return { nodes, text };
}

/** Find the start of the requested quote occurrence. */
function findQuoteStart(quote, occurrence) {
  const { text } = textIndex();
  let at = -1;
  let seen = 0;
  for (;;) {
    at = text.indexOf(quote, at + 1);
    if (at === -1) return null;
    if (seen === occurrence) return at;
    seen += 1;
  }
}

/** Table structure elements cannot contain comment marks. */
const TABLE_STRUCTURE = new Set(["TABLE", "TBODY", "THEAD", "TFOOT", "TR", "COLGROUP", "CAPTION"]);

/** Split a global range across text nodes without changing surrounding tags. */
function segmentsFor(start, length) {
  const { nodes } = textIndex();
  const end = start + length;
  const out = [];
  for (const { node, from } of nodes) {
    const nodeEnd = from + node.nodeValue.length;
    if (nodeEnd <= start || from >= end) continue;
    const slice = node.nodeValue.slice(Math.max(0, start - from), Math.min(node.nodeValue.length, end - from));
    // Skip whitespace so highlighting does not change layout.
    if (!slice.trim()) continue;
    // Do not insert marks into table structure.
    if (TABLE_STRUCTURE.has(node.parentNode?.tagName)) continue;
    out.push({
      node,
      start: Math.max(0, start - from),
      end: Math.min(node.nodeValue.length, end - from),
    });
  }
  return out;
}

/** Highlight a comment one text segment at a time. */
function wrapQuote(quote, comment, occurrence) {
  if (!quote) return false;
  const start = findQuoteStart(quote, occurrence ?? 0);
  if (start === null) return false;
  segmentsFor(start, quote.length).forEach(({ node, start: from, end: to }) => {
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    const element = document.createElement("mark");
    element.dataset.comment = comment.id;
    element.dataset.kind = comment.kind;
    element.title = comment.text || kindLabel(comment.kind);
    range.surroundContents(element);
  });
  return true;
}

/** Return the global text offset for repeated-quote tracking. */
function globalOffset(node, offset) {
  const { nodes, text } = textIndex();
  for (const entry of nodes) {
    if (entry.node === node) return entry.from + offset;
  }
  return Math.min(offset, text.length);
}

function paintComments() {
  page.querySelectorAll("mark[data-comment]").forEach((element) => {
    const parent = element.parentNode;
    while (element.firstChild) parent.insertBefore(element.firstChild, element);
    parent.removeChild(element);
    parent.normalize();
  });
  comments.forEach((comment) => wrapQuote(comment.quote, comment, comment.occurrence ?? 0));
  updateBar();
}

function renderCount() {
  const total = comments.length;
  count.textContent = total === 0 ? "" : t(total === 1 ? "annotation" : "annotations", {
    count: new Intl.NumberFormat(document.documentElement.lang).format(total),
  });
}

function updateBar() {
  renderCount();
  reportDirty();
  saveButton.disabled = !writable || busy || conflict || revision === null;
  reloadButton.disabled = busy;
  removeButton.hidden = !writable || selectedId === null;
}

const SEND_ERROR_TEXT = {
  AGENT_BUSY: "sendBusy",
  NO_SESSION: "sendNoSession",
  NOT_ALLOWED: "sendNotAllowed",
  SEND_FAILED: "sendFailed",
};

const SAVE_ERROR_TEXT = {
  READ_ONLY: "readOnly",
  WRITE_DENIED: "writeDenied",
  CONFLICT: "conflict",
  TOO_LARGE: "tooLargeToSave",
};

const READ_ERROR_TEXT = {
  SCOPE_DENIED: "readDenied",
  READ_FAILED: "readFailed",
  TOO_LARGE: "tooLargeToRead",
};

function sayError(labels, fallback, code) {
  say(Object.hasOwn(labels, code) ? labels[code] : fallback, { code });
}

/** Identify which occurrence of a repeated quote was selected. */
function occurrenceFor(range) {
  const quote = range.toString();
  if (!quote) return 0;
  if (typeof range.startContainer.nodeValue !== "string") return 0;
  const start = globalOffset(range.startContainer, range.startOffset);
  const { text } = textIndex();
  let seen = 0;
  let at = text.indexOf(quote);
  while (at !== -1 && at < start) {
    seen += 1;
    at = text.indexOf(quote, at + 1);
  }
  return seen;
}

function addComment(kind, quote, text, occurrence) {
  comments.push({
    id: `c${Date.now().toString(36)}${comments.length}`,
    kind,
    quote,
    text: text || "",
    ...(occurrence ? { occurrence } : {}),
  });
  paintComments();
  say("added");
}

function closePrompt() {
  pending = null;
  lastRange = null;
  promptForm.hidden = true;
  reportDirty();
}

document.getElementById("promptCancel").addEventListener("click", closePrompt);

// Close the prompt after an outside click.
document.addEventListener("mousedown", (event) => {
  if (promptForm.hidden) return;
  if (promptForm.contains(event.target)) return;
  closePrompt();
});

// Close on focus changes within the editor, but preserve the draft while
// the host has focus (for example, while changing the app language).
promptForm.addEventListener("focusout", (event) => {
  if (!event.relatedTarget || promptForm.contains(event.relatedTarget)) return;
  if (document.activeElement && promptForm.contains(document.activeElement)) return;
  closePrompt();
});

function commitPrompt() {
  if (!pending) return;
  addComment(pending.kind, pending.quote, promptText.value.trim(), pending.occurrence);
  closePrompt();
  window.getSelection()?.removeAllRanges();
}

// Avoid a form because the editor sandbox blocks form submission.
document.getElementById("promptAdd").addEventListener("click", commitPrompt);

promptText.addEventListener("keydown", (event) => {
  if (event.key === "Enter") commitPrompt();
  if (event.key === "Escape") closePrompt();
});

/* ---------- Selection toolbar ---------- */

function hideToolbar() {
  toolbar.hidden = true;
}

function currentRange() {
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    if (!range.collapsed && page.contains(range.commonAncestorContainer)) {
      lastRange = range.cloneRange();
      return range;
    }
  }
  return null;
}

function showToolbar() {
  if (!writable) return;
  const range = currentRange();
  if (!range) {
    hideToolbar();
    return;
  }
  // Position relative to the scrolling container.
  const box = typeof range.getBoundingClientRect === "function" ? range.getBoundingClientRect() : null;
  const frame = typeof scroll.getBoundingClientRect === "function" ? scroll.getBoundingClientRect() : null;
  toolbar.hidden = false;
  if (!box || !frame) return; // Show without positioning when geometry is unavailable.
  const width = toolbar.offsetWidth || 200;
  const left = box.left - frame.left + scroll.scrollLeft;
  const top = box.bottom - frame.top + scroll.scrollTop + 6;
  toolbar.style.left = `${Math.max(8, Math.min(left, scroll.clientWidth - width - 8))}px`;
  toolbar.style.top = `${Math.max(8, top)}px`;
}

function askForText(kind) {
  // Use the saved range because the button click clears the selection.
  if (!lastRange) return;
  pending = { kind, quote: lastRange.toString(), occurrence: occurrenceFor(lastRange) };
  if (!pending.quote) return;
  renderPromptLabel();
  promptText.value = "";
  promptForm.hidden = false;
  reportDirty();
  promptText.focus();
  hideToolbar();
}

function renderPromptLabel() {
  promptLabel.textContent = t(pending?.kind === "replace" ? "replacementText" : "commentText");
}

toolbar.addEventListener("mousedown", (event) => {
  // Preserve the text selection.
  event.preventDefault();
});

toolbar.addEventListener("click", (event) => {
  const kind = event.target.dataset?.kind;
  if (!kind) return;
  if (kind === "delete") {
    if (!lastRange) return;
    const quote = lastRange.toString();
    if (!quote) return;
    addComment("delete", quote, "", occurrenceFor(lastRange));
    lastRange = null;
    window.getSelection()?.removeAllRanges();
    hideToolbar();
    return;
  }
  askForText(kind);
});

document.addEventListener("selectionchange", () => {
  if (!promptForm.hidden) return;
  showToolbar();
});

page.addEventListener("input", reportDirty);
page.addEventListener("change", () => {
  updateBar();
  if (comments.length === 0) say("changedControl");
});

page.addEventListener("click", (event) => {
  const mark = event.target.closest?.("mark[data-comment]");
  const href = event.target.closest?.("a[href]")?.getAttribute("href")?.trim();
  if (href && !href.startsWith("#")) {
    event.preventDefault();
    if (!mark) {
      const path = modPath(href);
      if (pageFile(path)) post({ type: "editor:openFile", requestId: "file-" + ++seq, path });
      else say("fileOpenFailed");
      return;
    }
  }
  selectedId = mark ? mark.dataset.comment : null;
  if (selectedId) {
    const found = comments.find((item) => item.id === selectedId);
    if (found) say("selected", { kind: found.kind, text: found.text || found.quote });
  }
  updateBar();
});

removeButton.addEventListener("click", () => {
  comments = comments.filter((item) => item.id !== selectedId);
  selectedId = null;
  paintComments();
  say("removed");
});

/* ---------- Save ---------- */

saveButton.addEventListener("click", async () => {
  if (!writable) {
    say("readOnly");
    return;
  }
  if (busy || conflict || revision === null) return;
  const controls = readControls();
  if (!retrySend && comments.length === 0 && !hasDraft()) {
    say("empty");
    return;
  }
  busy = true;
  // An older read may arrive after the write. Request a fresh copy instead.
  if (readRequestId !== null) {
    refreshPending = true;
    readRequestId = null;
  }
  const submitted = JSON.stringify(comments);
  updateBar();
  say("sending");
  const next = withBlock(source, comments, controls);
  const result = await request("editor:save", { data: next, baseRevision: revision });
  if (result?.type === "editor:saved") {
    revision = result.revision;
    source = next;
    baseline = controls;
    savedComments = submitted;
    reportDirty();
    say("notifying");
    const text = pagePath ? `/page-annotated ${JSON.stringify(pagePath.replaceAll("\\", "/"))}` : "/page-annotated";
    const sent = await request("editor:sendPrompt", { text });
    retrySend = sent?.type !== "editor:sent";
    if (!retrySend) {
      say(hasDraft() ? "draft" : "sent");
    } else {
      const code = sent?.code ?? "NO_REPLY";
      sayError(SEND_ERROR_TEXT, "sendUnknown", code);
    }
  } else {
    const code = result?.code ?? "SAVE_FAILED";
    conflict = code === "CONFLICT";
    sayError(SAVE_ERROR_TEXT, "saveUnknown", code);
  }
  busy = false;
  updateBar();
  if (refreshPending) {
    refreshPending = false;
    reloadFromDisk("changed");
  }
});

/* ---------- Host bridge ---------- */

/** Apply the host theme and font stack. */
function setTheme(data) {
  if (data.theme) document.body.dataset.theme = data.theme;
  if (typeof data.fontFamily === "string" && data.fontFamily) {
    document.documentElement.style.setProperty("--app-font", data.fontFamily);
  }
}

function renderSaveTitle() {
  saveButton.title = writable ? "" : t("readOnly");
}

function updateLanguage(language) {
  if (!setEditorLanguage(language)) return;
  renderCardLanguage();
  for (const [element, name] of imageErrors) element.textContent = t("imageFailed", { name });
  renderStatus();
  renderCount();
  renderPromptLabel();
  renderSaveTitle();
  const byId = new Map(comments.map((comment) => [comment.id, comment]));
  for (const mark of page.querySelectorAll("mark[data-comment]")) {
    const comment = byId.get(mark.dataset.comment);
    if (comment && !comment.text) mark.title = kindLabel(comment.kind);
  }
}

window.addEventListener("message", (event) => {
  const data = event.data ?? {};
  if (data.type === "editor:init") {
    writable = data.writable === true;
    pagePath = typeof data.file?.path === "string" ? data.file.path : "";
    setTheme(data);
    updateLanguage(data.language);
    renderSaveTitle();
    readFile();
    return;
  }
  if (data.type === "editor:theme") {
    setTheme(data);
    updateLanguage(data.language);
    return;
  }
  if (data.type === "editor:fileContent") {
    if (!readRequestId || data.requestId !== readRequestId) return settle(data.requestId, data);
    readRequestId = null;
    const reload = pendingReload?.reason;
    const discard = reload === "manual" && pendingReload.discard === draftSnapshot();
    pendingReload = null;
    const incoming = data.revision ?? null;
    // Ignore an unchanged notification caused by our own save.
    if (reload === "changed" && incoming !== null && incoming === revision) return;
    const dropped = revision !== null && hasDraft();
    if (!discard && dropped) {
      conflict = true;
      updateBar();
      renderStatus();
      return;
    }
    conflict = false;
    retrySend = false;
    selectedId = null;
    closePrompt();
    hideToolbar();
    revision = incoming;
    source = typeof data.data === "string" ? data.data : "";
    const block = readBlock(source);
    comments = block.comments;
    renderPage(source);
    applyControls(block.controls);
    baseline = readControls();
    savedComments = JSON.stringify(comments);
    if (!writable) {
      page.querySelectorAll("input, select, textarea, button").forEach(element => { element.disabled = true; });
    }
    paintComments();
    renderCardLanguage();
    if (!writable) say("readOnly");
    else if (reload) {
      const key = reload === "changed" ? "rewritten" : "reloaded";
      say(dropped ? "reloadedDropped" : key);
    } else {
      say(comments.length ? "previous" : "ready");
    }
    return;
  }
  if (data.type === "editor:fileChanged") {
    // Check the revision before replacing any local draft.
    reloadFromDisk("changed");
    return;
  }
  if (data.type === "editor:saved" || data.type === "editor:sent" || data.type === "editor:error") {
    if (data.type === "editor:error" && data.requestId?.startsWith("file-")) {
      if (data.code !== "CANCELLED") say("fileOpenFailed");
      return;
    }
    if (data.type === "editor:error" && readRequestId !== null && data.requestId === readRequestId) {
      readRequestId = null;
      pendingReload = null;
      sayError(READ_ERROR_TEXT, "readUnknown", data.code ?? "READ_FAILED");
      return;
    }
    settle(data.requestId, data);
  }
});
