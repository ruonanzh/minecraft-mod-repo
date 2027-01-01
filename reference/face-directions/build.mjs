import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createModel } from "../../tools/entity-model/create.ts";
import { parseModel } from "../../tools/entity-model/bbmodel.ts";
import { renderMotion } from "../../.pi/lib/entity-motion.ts";
import { comparison } from "../../.pi/lib/asset-sheet.ts";
import { decodePng } from "../../.pi/lib/png.ts";

// White marks the first pixel. Each edge takes the color of the adjacent face.
// The four edge keys run left, right, top, bottom as seen from outside the cube.
const faces = {
  front: face("FRONT", "f", "l", "r", "t", "d"),
  back: face("BACK", "b", "r", "l", "t", "d"),
  left: face("LEFT", "l", "b", "f", "t", "d"),
  right: face("RIGHT", "r", "f", "b", "t", "d"),
  top: face("TOP", "t", "l", "r", "b", "f"),
  bottom: face("BOTTOM", "d", "l", "r", "f", "b"),
};

const model = createModel({
  name: "directions",
  width: 192,
  height: 96,
  palette: {
    f: "#ff7658",
    b: "#9697ff",
    l: "#ffd253",
    r: "#35dcdf",
    t: "#76e790",
    d: "#ff92d6",
    w: "#ffffff",
    k: "#15233b",
  },
  bones: [
    {
      name: "guide",
      pivot: [0, 24, 0],
      cubes: [{ from: [-24, 0, -24], to: [24, 48, 24], faces }],
    },
  ],
});

const views = Object.keys(faces);
const source = parseModel(model);
const sheet = comparison(
  views.length,
  (i) => decodePng(renderMotion(source, { view: views[i] }).png),
  "models",
);
const dir = process.argv[2] ?? ".";
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "faces.bbmodel"), JSON.stringify(model));
writeFileSync(join(dir, "faces.png"), Buffer.from(sheet.data, "base64"));

function face(name, center, left, right, top, bottom) {
  const axis = { f: "-Z", b: "+Z", l: "+X", r: "-X", t: "+Y", d: "-Y" };
  const middle = left.repeat(3) + center.repeat(42) + right.repeat(3);
  const rows = [
    ...Array(3).fill("www" + top.repeat(45)),
    ...Array(42).fill(middle),
    ...Array(3).fill(bottom.repeat(48)),
  ].map((row) => [...row]);

  // The labels are part of the skin. Each glyph has five rows of bits.
  const font = {
    A: "25755",
    B: "65656",
    C: "34443",
    E: "74647",
    F: "74644",
    G: "34553",
    H: "55755",
    I: "72227",
    K: "55655",
    L: "44447",
    M: [17, 27, 21, 17, 17],
    N: [17, 25, 21, 19, 17],
    O: "75557",
    P: "75744",
    R: "75655",
    T: "72222",
    X: [17, 10, 4, 10, 17],
    Y: "55222",
    Z: [31, 2, 4, 8, 31],
    "+": "02720",
    "-": "00700",
  };
  function label(text, cx, y) {
    const glyphs = [...text].map((c) => font[c]);
    const width = (g) => (typeof g === "string" ? 3 : 5);
    let x = cx - glyphs.reduce((sum, g) => sum + width(g) + 1, 0) / 2;
    for (const glyph of glyphs) {
      const w = width(glyph);
      for (let j = 0; j < 5; j++)
        for (let i = 0; i < w; i++)
          if (glyph[j] & (1 << (w - 1 - i))) rows[y + j][x + i] = "k";
      x += w + 1;
    }
  }
  label(name, 24, 16);
  label(axis[center], 24, 26);
  label(axis[left], 9, 22);
  label(axis[right], 40, 22);
  label(axis[top], 24, 5);
  label(axis[bottom], 24, 38);
  return rows.map((row) => row.join(""));
}
