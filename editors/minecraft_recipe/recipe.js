"use strict";
// Shared by the offline editor and Node checks. No host or DOM dependencies.
class UnsupportedRecipeError extends Error {}
function validId(id) {
  return typeof id === "string" && /^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(id);
}
function ingredient(value) {
  if (
    Array.isArray(value) ||
    (value &&
      typeof value === "object" &&
      Object.keys(value).some((k) => k !== "item" && k !== "tag"))
  )
    throw new UnsupportedRecipeError("Unsupported ingredient.");
  if (
    !value ||
    Object.keys(value).length !== 1 ||
    !(validId(value.item) || validId(value.tag))
  )
    throw Error("Expected one item or tag per ingredient.");
}
function parseRecipe(text) {
  const value = JSON.parse(text, (_, v, context) => {
    if (
      typeof v === "number" &&
      (!Number.isFinite(v) ||
        (Number.isInteger(v) && !Number.isSafeInteger(v)) ||
        (context?.source && String(v) !== context.source))
    )
      throw new UnsupportedRecipeError("Cannot preserve numeric precision.");
    return v;
  });
  // A repeated property disappears during JSON.parse. Count property tokens,
  // skipping entire quoted strings including embedded escaped quotes.
  const keys = (s) =>
    Array.from(s.matchAll(/"(?:[^"\\]|\\.)*"\s*(:)?/g)).filter((m) => m[1])
      .length;
  if (keys(text) !== keys(JSON.stringify(value)))
    throw Error("Duplicate JSON property.");
  if (value?.type === "minecraft:crafting_shaped") {
    const { pattern, key } = value;
    if (
      Array.isArray(pattern) &&
      (pattern.length > 3 ||
        pattern.some((row) => typeof row === "string" && row.length > 3))
    )
      throw new UnsupportedRecipeError("Grid exceeds 3 × 3.");
    if (
      !Array.isArray(pattern) ||
      pattern.length < 1 ||
      pattern.some(
        (row) =>
          typeof row !== "string" ||
          row.length < 1 ||
          row.length !== pattern[0].length,
      )
    )
      throw Error("Expected a rectangular 1–3 × 1–3 pattern.");
    const used = new Set(
      pattern
        .join("")
        .split("")
        .filter((c) => c !== " "),
    );
    if (
      !used.size ||
      !key ||
      Array.isArray(key) ||
      used.size !== Object.keys(key).length
    )
      throw Error("Check empty cells and unused keys.");
    for (const symbol of used) ingredient(key[symbol]);
  } else if (value?.type === "minecraft:crafting_shapeless") {
    if (Array.isArray(value.ingredients) && value.ingredients.length > 9)
      throw new UnsupportedRecipeError("More than nine ingredients.");
    if (!Array.isArray(value.ingredients) || value.ingredients.length < 1)
      throw Error("Expected 1–9 ingredients.");
    value.ingredients.forEach(ingredient);
  } else
    throw new UnsupportedRecipeError("Unsupported recipe type: " + value?.type);
  const result = value.result;
  if (!validId(result?.id)) throw Error("Invalid result ID.");
  if (
    "count" in result &&
    (!Number.isInteger(result.count) || result.count < 1 || result.count > 99)
  )
    throw Error("Expected a result count of 1–99.");
  return value;
}
function changeCell(source, row, col, next, all) {
  const copy = structuredClone(source);
  const { pattern, key } = copy;
  const old = pattern[row][col];
  const shared = old !== " " && pattern.join("").split(old).length > 2;
  if (all && old !== " ") {
    if (next) key[old] = next;
    else {
      delete key[old];
      copy.pattern = pattern.map((line) => line.replaceAll(old, " "));
    }
    return copy;
  }
  let symbol = " ";
  if (next) {
    symbol =
      shared || old === " "
        ? Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ").find((c) => !(c in key))
        : old;
    key[symbol] = next;
  } else if (!shared) delete key[old];
  pattern[row] =
    pattern[row].slice(0, col) + symbol + pattern[row].slice(col + 1);
  return copy;
}
if (typeof module !== "undefined")
  module.exports = { UnsupportedRecipeError, parseRecipe, changeCell, validId };
