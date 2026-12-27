import { icon } from "./icons";
import { view } from "./stage";
const $ = (id) => document.getElementById(id);
export function reviews({ get, choose, title, esc, remove, copy, deliver, toast, dirs }) {
  const menu = $("partMenu"),
    dialog = $("commentDialog"),
    field = $("commentText");
  let comments = [],
    editing = null;
  const active = () => comments.filter((c) => get().ids.includes(c.id));
  const label = (id) => {
    const { ids, elements } = get();
    const i = ids.indexOf(id);
    return i < 0 ? "" : title(elements[i], i);
  };
  function reset() {
    comments = [];
    $("note").value = "";
    menu.hidden = true;
    dialog.close();
  }
  function refresh() {
    const rows = active();
    $("number").textContent = rows.length;
    $("reviewJump").classList.toggle("has-notes", rows.length > 0);
    $("comments").innerHTML = rows
      .map((c, n) => {
        const i = comments.indexOf(c);
        return (
          '<article class="annotation"><div class="row"><button class="jump" data-target-note="' +
          i +
          '" title="定位部件"><b>' +
          (n + 1) +
          "</b><span>" +
          esc(label(c.id) + (c.face ? " · " + dirs[c.face] : "")) +
          '</span></button><span class="spacer"></span>' +
          '<button data-edit-note="' +
          i +
          '" title="编辑批注">编辑</button><button data-remove-note="' +
          i +
          '" aria-label="移除批注" title="移除批注">' +
          icon("trash") +
          "</button></div><p>" +
          esc(c.text) +
          "</p></article>"
        );
      })
      .join("");
    document.querySelectorAll("[data-part]").forEach((b) => {
      const id = get().ids[+b.dataset.part];
      const n = rows.filter((c) => c.id === id).length;
      if (n) b.dataset.notes = String(n);
      else delete b.dataset.notes;
    });
  }
  function jump(last = false) {
    const p = $("properties");
    const target = last ? $("comments").lastElementChild : $("review");
    if (!target) return;
    const top = target.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop;
    p.scrollTop = top - 10;
    if (innerWidth <= 730 && p.getBoundingClientRect().bottom > innerHeight)
      p.scrollIntoView({ block: "end" });
  }
  function edit(c = null) {
    editing = c;
    const id = c?.id ?? get().ids[get().selected];
    const face = c ? c.face : get().face;
    $("commentTarget").textContent = label(id) + (face ? " · " + dirs[face] : "");
    $("commentOK").textContent = $("commentTitle").textContent = c ? "保存批注" : "添加批注";
    field.value = c?.text ?? "";
    field.setCustomValidity("");
    dialog.showModal();
    field.focus();
  }
  $("commentCancel").onclick = () => dialog.close();
  field.oninput = () => field.setCustomValidity("");
  field.onkeydown = (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.isComposing) {
      e.preventDefault();
      $("commentOK").click();
    }
  };
  $("closeHelp").onclick = () => $("manual").close();
  $("commentOK").onclick = () => {
    const text = field.value.trim();
    if (!text) {
      field.setCustomValidity("请输入批注");
      field.reportValidity();
      return;
    }
    const { selected, ids } = get();
    if (editing) editing.text = text;
    else comments.push({ id: ids[selected], face: get().face, text, yaw: view.yaw, pitch: view.pitch });
    dialog.close();
    refresh();
    if (!editing) jump(true);
  };
  $("comments").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const { editNote, removeNote, targetNote } = b.dataset;
    if (editNote != null) edit(comments[+editNote]);
    else if (removeNote != null) {
      comments.splice(+removeNote, 1);
      refresh();
    } else if (targetNote != null) {
      const i = get().ids.indexOf(comments[+targetNote].id);
      if (i >= 0) {
        choose(i, comments[+targetNote].face);
        $("properties").scrollTop = 0;
        if (innerWidth <= 730) window.scrollTo(0, 0);
      }
    }
  };
  $("reviewJump").onclick = () => jump();
  $("annotate").onclick = () => edit();
  $("share").onclick = () => {
    const note = $("note").value.trim(),
      rows = active();
    if (!note && !rows.length) return toast("请写下整体建议或给部件添加批注");
    const { ids, elements } = get();
    const lines = note ? ["整体建议", note] : [];
    for (const [n, c] of rows.entries()) {
      const i = ids.indexOf(c.id),
        e = elements[i];
      lines.push(
        "",
        "" + (n + 1) + ". " + label(c.id) + " · elements[" + i + "]",
        ...(c.face ? [dirs[c.face] + " · " + c.face] : []),
        JSON.stringify(e.from) + " → " + JSON.stringify(e.to),
        "视角 " + Math.round(c.yaw) + "° / " + Math.round(c.pitch) + "°",
        c.text,
      );
    }
    deliver(lines.join("\n").trim());
  };
  function open(i, x, y, face = "") {
    choose(i, face);
    const empty = i < 0;
    for (const id of ["menuNote", "menuDuplicate", "menuDelete", "menuTexture"]) $(id).hidden = empty;
    $("menuTitle").textContent = empty
      ? "空白区域"
      : title(get().elements[i], i) + (face ? " · " + dirs[face] : "");
    $("menuTexture").lastChild.textContent = face ? "更换此面贴图" : "更换部件贴图";
    $("menuNote").lastChild.textContent = face ? "给此面批注" : "添加批注";
    $("menuDelete").disabled = get().elements.length < 2;
    menu.hidden = false;
    menu.style.left = Math.max(6, Math.min(innerWidth - menu.offsetWidth - 10, x)) + "px";
    menu.style.top = Math.max(6, Math.min(innerHeight - menu.offsetHeight - 10, y)) + "px";
    $(empty ? "menuAdd" : "menuNote").focus({ preventScroll: true });
  }
  $("parts").oncontextmenu = (e) => {
    const row = e.target.closest(".part");
    if (!row) return;
    e.preventDefault();
    open(+row.querySelector("[data-part]").dataset.part, e.clientX, e.clientY);
  };
  const close = () => {
    menu.hidden = true;
  };
  $("menuAdd").onclick = () => {
    close();
    $("add").click();
  };
  $("menuTexture").onclick = () => {
    close();
    const target = $("surface"),
      p = $("properties");
    p.scrollTop += target.getBoundingClientRect().top - p.getBoundingClientRect().top - 8;
    target.querySelector(".active[data-mat],button[data-mat]")?.focus({ preventScroll: true });
    target.animate([{ background: "#ffe6ae" }, { background: "transparent" }], { duration: 900 });
  };
  $("menuNote").onclick = () => {
    close();
    edit();
  };
  $("menuDelete").onclick = () => {
    close();
    remove();
  };
  $("menuDuplicate").onclick = () => {
    close();
    copy();
  };
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!menu.contains(e.target)) close();
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (menu.hidden) return;
    if (e.key === "Escape" || e.key === "Tab") close();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const all = [...menu.querySelectorAll("button:enabled:not([hidden])")];
      all[
        (all.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length
      ].focus();
      e.preventDefault();
    }
  });
  window.addEventListener("blur", close);
  window.addEventListener("resize", close);
  window.addEventListener("scroll", close);
  return { open, refresh, reset };
}
