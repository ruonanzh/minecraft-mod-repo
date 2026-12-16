import test from "node:test";
import assert from "node:assert/strict";
import { checkResources } from "../.pi/lib/mod-resources.ts";
test("nested recipes and assets match packaged bytes", () => {
  const recipe = "data/other/recipe/nested/item.json",
    texture = "assets/acme/textures/item/x.png";
  const files = new Map([
    [recipe, Buffer.from('{"type":"other:custom"}')],
    [texture, Buffer.from([0, 1])],
  ]);
  const zip = { names: [...files.keys()], read: (key) => files.get(key) };
  const check = () =>
    checkResources(zip, files.keys(), (key) => files.get(key));
  check();
  assert.throws(
    () => checkResources(zip, files.keys(), () => Buffer.from("changed")),
    /RESOURCE_MISMATCH/,
  );
  files.set(recipe, Buffer.from("{"));
  assert.throws(check, /INVALID_RESOURCE_JSON/);
  files.set(recipe, Buffer.from("{}"));
  assert.throws(check, /INVALID_RECIPE/);
});
