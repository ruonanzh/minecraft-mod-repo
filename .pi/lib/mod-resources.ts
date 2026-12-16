import { createRequire } from "node:module";
import type { openZip } from "./zip.ts";

const { parseRecipe, UnsupportedRecipeError, validId } = createRequire(
  import.meta.url,
)("../../editors/minecraft_recipe/recipe.js");

export function checkResources(
  zip: Pick<ReturnType<typeof openZip>, "names" | "read">,
  files: Iterable<string>,
  source: (name: string) => Buffer,
) {
  const resource = /^(assets|data)\//;
  for (const name of files) {
    if (
      resource.test(name) &&
      !zip.read(name, 256 * 1024 * 1024).equals(source(name))
    )
      throw Error("RESOURCE_MISMATCH: " + name);
  }
  for (const name of zip.names) {
    if (!resource.test(name) || !name.endsWith(".json")) continue;
    const text = zip
      .read(name, 256 * 1024 * 1024)
      .toString("utf8")
      .replace(/^\uFEFF/, "");
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw Error("INVALID_RESOURCE_JSON: " + name);
    }
    if (!/^data\/[^/]+\/recipe\/.+\.json$/.test(name)) continue;
    if (!validId(json?.type)) throw Error("INVALID_RECIPE: " + name);
    try {
      parseRecipe(text);
    } catch (error) {
      // Custom serializers and extended ingredients are checked in game.
      if (!(error instanceof UnsupportedRecipeError))
        throw Error("INVALID_RECIPE: " + name);
    }
  }
}
