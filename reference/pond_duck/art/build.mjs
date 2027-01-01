import { writeFileSync } from "node:fs";
import { createModel } from "../../../tools/entity-model/create.ts";

const palette = {
  k: "#201f32",
  w: "#fff8dc",
  h: "#71dcc7",
  g: "#33ac92",
  e: "#107969",
  f: "#185362",
  o: "#f99729",
  y: "#ffd052",
  u: "#bf5424",
  r: "#a6462d",
  c: "#ce6941",
  b: "#713531",
  a: "#e7cfab",
  s: "#b6a08d",
  t: "#806d69",
  n: "#4b434b",
  p: "#3768ad",
  i: "#6cb6da",
};
const box = (from, to, fill, faces) => ({ from, to, fill, faces });
const sides = (right) => ({
  right,
  left: right.map((row) => [...row].reverse().join("")),
});
const torso = {
  name: "body",
  pivot: [0, 6, 0],
  cubes: [
    box([-4, 3, -5], [4, 9, 6], "s", {
      front: [
        "rrccccrr",
        "rc....cr",
        "rrccccrr",
        "brrrrrrb",
        "abbrrbba",
        "saaaaaas",
      ],
      ...sides([
        "cccrssssstt",
        "rrcrassssst",
        "rrraaaaaass",
        "brraasaaaaw",
        "abaaaaaaaas",
        "saaaasasast",
      ]),
      bottom: "t",
      top: "t",
    }),
    box([-3, 5, -6], [3, 9, -5], "r", {
      front: ["cccccc", "ccrrcc", "rrrrrr", "brrrrb"],
    }),
    box([-3.5, 9, -6], [3.5, 10, -1], "w", { bottom: "a" }),
    ...[-5, 4].map((x) =>
      box([x, 4, -2], [x + 1, 8, 6], "t", {
        ...sides(["saassstt", "assttiip", "sttnpppn", "ttnnwwnn"]),
        top: "s",
      }),
    ),
  ],
};
const head = {
  name: "head",
  parent: "body",
  pivot: [0, 10, -4],
  cubes: [
    box([-3.5, 10, -7], [3.5, 16, -1], "e", {
      front: ["ghhgggg", "ggggggg", "wkgegkw", "kk.e.kk", "geeeeeg", "efffffe"],
      ...sides(["ggghge", "ggggge", "kggee.", "kgee.f", "gheeff", "efffff"]),
      top: ["eeeggee", "egggghe", "ggghggg", "gghgggg", "ghggghg", "gghgggg"],
      bottom: "f",
    }),
    box([-2.5, 11, -10], [2.5, 12, -7], "o", {
      top: ["yoyoy", "ououo", "yyyyy"],
      front: "y",
      bottom: "u",
    }),
    box([-2, 10, -9], [2, 11, -7], "u", { front: "o" }),
  ],
};
const tail = {
  name: "tail",
  parent: "body",
  pivot: [0, 7, 5],
  rotation: [-27, 0, 0],
  cubes: [
    box([-3, 6, 5], [3, 8, 11], "n", {
      top: ["kkknkk", "nnknnn", "wawwww", "ssasss", "tttttt", "tttttt"],
    }),
  ],
};
const legs = [2, -2].map((x, i) => ({
  name: i ? "right_leg" : "left_leg",
  parent: "body",
  pivot: [x, 4, 0],
  cubes: [
    box([x - 0.5, 1, -0.5], [x + 0.5, 4, 0.5], "u"),
    box([x - 1.5, 0, -3], [x + 1.5, 1, 1], "o", {
      top: ["ooo", "ouo", "yoy", "yoy"],
      front: "u",
    }),
  ],
}));

const rotate = (bone, keys) => ({ bone, channel: "rotation", keys });
const clips = [
  {
    name: "idle",
    length: 2,
    loop: true,
    tracks: [
      rotate("head", [
        [0, 0, 0, 0],
        [0.5, 2, 12, 3],
        [1, 0, 12, 3],
        [1.5, -2, -9, 0],
        [2, 0, 0, 0],
      ]),
      rotate("tail", [
        [0, 0, 0, 0],
        [1, 5, -8, 0],
        [2, 0, 0, 0],
      ]),
    ],
  },
  {
    name: "walk",
    length: 0.8,
    loop: true,
    tracks: [
      ...legs.flatMap(({ name }, i) => {
        const angle = i ? 20 : -20;
        const lift = i ? [0.12, 0, 0.8, 1, 0.12] : [0.8, 1, 0.12, 0, 0.8];
        return [
          rotate(name, [
            [0, angle, 0, 0],
            [0.4, -angle, 0, 0],
            [0.8, angle, 0, 0],
          ]),
          {
            bone: name,
            channel: "position",
            keys: lift.map((height, frame) => [frame / 5, 0, height, 0]),
          },
        ];
      }),
      rotate("tail", [
        [0, 0, 10, 0],
        [0.4, 0, -10, 0],
        [0.8, 0, 10, 0],
      ]),
    ],
  },
  {
    name: "dip",
    length: 0.6,
    tracks: [
      rotate("head", [
        [0, 0, 0, 0],
        [0.25, -38, 0, 0],
        [0.35, -38, 0, 0],
        [0.6, 0, 0, 0],
      ]),
    ],
  },
];

const model = createModel({
  name: "duck",
  width: 128,
  height: 64,
  palette,
  bones: [torso, head, tail, ...legs],
  clips,
});
writeFileSync(
  process.argv[2] ?? new URL("duck.bbmodel", import.meta.url),
  JSON.stringify(model),
);
