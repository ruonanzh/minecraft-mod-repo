import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import recipe from "../editors/minecraft_recipe/recipe.js";
const { parseRecipe, changeCell } = recipe;
const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");
const lamp = parseRecipe(
  read(
    "reference/pi-lamp/src/main/resources/data/pi_lamp/recipe/waystation_lamp.json",
  ),
);
const tag = { tag: "c:glass_blocks" };
const split = changeCell(lamp, 1, 0, tag, false);
assert.equal(split.pattern[0], " C ");
assert.deepEqual(split.key[split.pattern[1][0]], tag);
assert.deepEqual(split.key.G, { item: "minecraft:glass" });
assert.deepEqual(split.result, lamp.result);
const all = changeCell(lamp, 1, 0, tag, true);
assert.deepEqual(all.pattern, lamp.pattern);
assert.deepEqual(all.key.G, tag);
assert.equal(changeCell(lamp, 0, 1, null, false).key.C, undefined);
assert.deepEqual(changeCell(lamp, 0, 0, tag, false).pattern[0].slice(1), "C ");
const loose = {
  type: "minecraft:crafting_shapeless",
  ingredients: [tag, tag, { item: "x:y" }],
  result: { id: "a:b", components: { custom: { text: "<test>" } } },
  group: "1",
};
const parse = (value) => parseRecipe(JSON.stringify(value));
assert.deepEqual(parse(loose), loose);
for (const bad of [
  { type: "x:custom" },
  { ingredients: [] },
  { ingredients: [[tag]] },
  { ingredients: [{ ...tag, item: "x:y" }] },
  { ingredients: [{ item: "X:Y" }] },
  { result: { id: "x:y", count: 0 } },
  { result: { id: "x:y", count: 100 } },
])
  assert.throws(() => parse({ ...loose, ...bad }));
for (const pattern of [["?"], [" "], ["G", "GT"]])
  assert.throws(() => parse({ ...lamp, pattern }));
assert.throws(() =>
  parseRecipe(
    JSON.stringify(loose).replace('"group"', '"group":"lost","group"'),
  ),
);
assert.throws(() =>
  parseRecipe(JSON.stringify(loose).replace('"1"', "123456789123456789")),
);
assert.deepEqual(
  JSON.parse(read("editors/minecraft_recipe/.editor.tool.json")).match,
  ["your_mods/*/src/main/resources/data/*/recipe/**.json"],
);

assert.throws(
  () => parse({ ...lamp, pattern: ["CGTR"] }),
  recipe.UnsupportedRecipeError,
);
assert.throws(
  () => parse({ ...loose, ingredients: Array(10).fill(tag) }),
  recipe.UnsupportedRecipeError,
);

console.log("Recipe editor checks passed");
