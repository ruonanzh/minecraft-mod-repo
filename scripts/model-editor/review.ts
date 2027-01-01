import { annotations } from "./annotations";
import { view } from "./stage";

const $ = (id) => document.getElementById(id);
type Part = { id: number; face: string; view: typeof view };

export function reviews({ get, choose, title, remove, copy, path, canSend, dirs }) {
  function current(): Part | undefined {
    const { selected, ids, face } = get();
    if (selected >= 0) return { id: ids[selected], face, view: { ...view } };
  }
  const titleOf = (id: number) => {
    const { ids, elements } = get();
    const index = ids.indexOf(id);
    return title(elements[index], index);
  };
  const label = ({ id, face }: Part) => titleOf(id) + (face ? " · " + dirs[face] : "");
  const review = annotations<Part>({
    current,
    label,
    path,
    canSend,
    visible: (t) => get().ids.includes(t.id),
    jump(t) {
      Object.assign(view, t.view);
      choose(get().ids.indexOf(t.id), t.face);
      if (innerWidth <= 730) window.scrollTo(0, 0);
    },
    describe(t) {
      const { ids, elements } = get(),
        i = ids.indexOf(t.id),
        e = elements[i];
      return [
        titleOf(t.id) + " · elements[" + i + "]",
        ...(t.face ? [dirs[t.face] + " · " + t.face] : []),
        JSON.stringify(e.from) + " → " + JSON.stringify(e.to),
        "视角 " + Math.round(t.view.yaw) + "° / " + Math.round(t.view.pitch) + "°",
      ];
    },
    markers(rows) {
      $("number").textContent = String(rows.length);
      $("reviewJump").classList.toggle("has-notes", rows.length > 0);
      document.querySelectorAll<HTMLElement>("[data-part]").forEach((b) => {
        const id = get().ids[+b.dataset.part];
        const n = rows.filter((t) => t.id === id).length;
        if (n) b.dataset.notes = String(n);
        else delete b.dataset.notes;
      });
    },
  });
  function selection() {
    const target = current();
    $("annotate").hidden = !target;
    $("target").textContent = target ? label(target) : "";
  }
  $("reviewJump").onclick = () => $("review").scrollIntoView({ block: "nearest" });
  $("closeHelp").onclick = () => $("manual").close();
  function open(i, x, y, face = "") {
    choose(i, face);
    for (const id of ["menuDuplicate", "menuDelete", "menuTexture"]) $(id).hidden = i < 0;
    $("menuTexture").lastChild.textContent = face ? "更换此面贴图" : "更换部件贴图";
    $("menuDelete").disabled = get().elements.length < 2;
    review.open(x, y, "空白区域");
  }
  $("parts").oncontextmenu = (e) => {
    const row = e.target.closest(".part");
    if (!row) return;
    e.preventDefault();
    open(+row.querySelector("[data-part]").dataset.part, e.clientX, e.clientY);
  };
  $("menuAdd").onclick = () => {
    review.close();
    $("add").click();
  };
  $("menuTexture").onclick = () => {
    review.close();
    const target = $("surface"),
      p = $("properties");
    p.scrollTop += target.getBoundingClientRect().top - p.getBoundingClientRect().top - 8;
    target.querySelector(".active[data-mat],button[data-mat]")?.focus({ preventScroll: true });
    target.animate([{ background: "#ffe6ae" }, { background: "transparent" }], { duration: 900 });
  };
  $("menuDelete").onclick = () => {
    review.close();
    remove();
  };
  $("menuDuplicate").onclick = () => {
    review.close();
    copy();
  };
  return { ...review, open, selection };
}
