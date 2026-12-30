import { createOverlay } from "../../tools/structure/overlay.mjs";

// The Mod Page editor restores these named controls before mounting the renderer.
// Reuse its normal dirty flag, save and feedback behavior.
export function siteControls(root, terrain, building, info, entities) {
  const field = (name) => root.querySelector('[name="site' + name + '"]');
  const button = (name) => root.querySelector('[data-view="' + name + '"]');
  const coords = ["X", "Y", "Z"].map(field),
    angle = field("Rotation");
  const position = () => coords.map((c) => c.valueAsNumber);
  const place = createOverlay(terrain, building, info.origin, entities);
  let original = false,
    moving = false,
    drag;
  function scene() {
    const { scene, stats } = place(position(), Number(angle.value));
    for (const el of root.querySelectorAll("[data-count]")) {
      const count = stats[el.dataset.count];
      el.textContent = String(count);
      el.toggleAttribute("data-zero", count === 0);
    }
    root.querySelector(".mc-site output").textContent = angle.value + "°";
    root.querySelector("[data-materials]").textContent = Object.entries(
      stats.materials,
    )
      .sort((a, b) => b[1] - a[1])
      .map(([id, n]) => id.replace(/^minecraft:/, "") + " × " + n)
      .join(" · ");
    return original ? terrain : scene;
  }
  function bind(redraw) {
    function refresh() {
      if (position().every(Number.isSafeInteger)) redraw(scene());
    }
    function changed() {
      original = false;
      button("compare").setAttribute("aria-pressed", "false");
      angle.dispatchEvent(new Event("input", { bubbles: true }));
      refresh();
    }
    for (const c of coords)
      c.onchange = () => {
        c.value = String(
          Number.isFinite(c.valueAsNumber)
            ? Math.round(c.valueAsNumber)
            : Number(c.defaultValue),
        );
        changed();
      };
    for (const [name, d] of [
      ["up", 1],
      ["down", -1],
    ])
      button(name).onclick = () => {
        coords[1].value = String(Number(coords[1].value) + d);
        changed();
      };
    button("turn").onclick = () => {
      angle.value = String((Number(angle.value) + 90) % 360);
      changed();
    };
    button("compare").onclick = () => {
      original = !original;
      button("compare").setAttribute("aria-pressed", String(original));
      refresh();
    };
    button("move").onclick = () => {
      moving = !moving;
      root.dataset.moving = String(moving);
      button("move").setAttribute("aria-pressed", String(moving));
      if (moving && original) button("compare").click();
    };
  }
  // Project a drag onto the horizontal plane. Snap relative to its start, not each event.
  function start(event) {
    drag =
      moving && !original && event.button === 0 && !event.shiftKey
        ? { x: event.clientX, y: event.clientY, pos: position() }
        : null;
  }
  function move(event, yaw, pitch, scale) {
    if (!drag) return false;
    const dx = (event.clientX - drag.x) * scale;
    const dz =
      (((event.clientY - drag.y) * scale) /
        Math.max(0.2, Math.abs(Math.sin(pitch)))) *
      (pitch < 0 ? -1 : 1);
    const x = drag.pos[0] + Math.round(Math.cos(yaw) * dx + Math.sin(yaw) * dz);
    const z =
      drag.pos[2] + Math.round(-Math.sin(yaw) * dx + Math.cos(yaw) * dz);
    if (x !== coords[0].valueAsNumber || z !== coords[2].valueAsNumber) {
      coords[0].value = String(x);
      coords[2].value = String(z);
      angle.dispatchEvent(new Event("input", { bubbles: true }));
      schedule();
    }
    return true;
  }
  let timer, update;
  function schedule() {
    // Coalesce pointer events while moving across a dense selection.
    if (!timer)
      timer = setTimeout(() => {
        timer = 0;
        update(scene());
      }, 65);
  }
  return {
    scene,
    bind(fn) {
      update = fn;
      bind(fn);
    },
    start,
    move,
    dispose() {
      clearTimeout(timer);
    },
  };
}
