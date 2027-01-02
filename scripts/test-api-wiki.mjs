import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

test("generation refuses a mismatched local archive before parsing it", async () => {
  const { verifySource } = await import("./api-wiki/generate.mjs");
  assert.throws(() => verifySource(new URL("../mod-repo.json", import.meta.url)), /SHA-256/);
});

test("source comments and nested names render without method bodies or synthetic documentation", async () => {
  const { render } = await import("./api-wiki/generate.mjs");
  const rows = [
    ["event/Hook.java", "type", "Hook", 3, "Hook", "A hook.", "A hook."],
    ["event/Hook.java", "type", "Hook$Start", 5, "Start", "", ""],
    ["event/Hook.java", "member", "Hook$Start", 8, "void act()", "@see Hook", ""],
  ];
  const pages = render(rows, new Map([["event", "Event handling."]]));
  assert.match(pages.get("event/INDEX.md"), /Hook\.Start.*Hook\$Start/);
  assert.match(pages.get("event/Hook.md"), /## Hook\.Start[\s\S]*No local type comment\.[\s\S]*void act\(\).*L8[\s\S]*@see Hook/);
  assert.throws(() => render(rows, new Map()), /event/);
});

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const api = path => read("docs/api/" + path);
const page = path => api("neoforge/" + path + ".md");

test("mod creator and documentation lead to task indexes and the matching NeoForge archive", () => {
  const { runtime, game } = JSON.parse(read("mod-repo.json"));
  assert.ok(read(".pi/skills/mod-creator/SKILL.md").includes("](../../../docs/api/INDEX.md)"));
  assert.ok(read("docs/INDEX.md").includes("](api/INDEX.md)"));
  const hub = api("INDEX.md");
  for (const topic of ["events", "client", "content"]) {
    assert.ok(hub.includes("](topics/" + topic + ".md)"));
    const text = api("topics/" + topic + ".md");
    assert.match(text, /\]\(\.\.\/neoforge\//);
    for (const [, type, path] of text.matchAll(/\[([^\]]+)\]\(\.\.\/neoforge\/([^)]+)\)/g)) {
      assert.ok(api("neoforge/" + path).includes("\n## " + type + "\n"), type);
    }
  }
  assert.ok(hub.includes("](neoforge/INDEX.md)"));
  const catalog = page("INDEX");
  assert.ok(catalog.includes(game.version));
  assert.ok(catalog.includes("neoforge-" + runtime.version + "-sources.jar"));
  assert.match(catalog, /[a-f0-9]{64}/);
});

test("every package has keywords and every type, including nested types, is discoverable", () => {
  const base = new URL("../docs/api/neoforge/", import.meta.url);
  const packages = [...page("INDEX").matchAll(/^- \[([^\]]+)\]\((.+?)\/INDEX.md\) — (.+)$/gm)];
  const linked = new Set(["INDEX.md"]);
  assert.equal(packages.length, 109);
  let types = 0;
  for (const [, name, dir, keywords] of packages) {
    assert.equal(dir.replaceAll("/", "."), name);
    assert.ok(keywords.trim().length > 10, name);
    linked.add(join(dir, "INDEX.md"));
    const entries = page(dir + "/INDEX");
    for (const [, label, file] of entries.matchAll(/^- \[\x60([^\x60]+)\x60\]\(([^)]+)\)/gm)) {
      linked.add(join(dir, file));
      const doc = api("neoforge/" + dir + "/" + file);
      assert.ok(doc.includes("\n## " + label + "\n"), label);
      types++;
    }
  }
  assert.equal(types, 1231);
  const all = readdirSync(base, { recursive: true }).filter(f => f.endsWith(".md"));
  assert.deepEqual([...linked].sort(), all.sort());
});

test("original notes keep stage distinctions and source lines separate from abbreviated declarations", () => {
  const root = "event/entity/living/";
  const damage = page(root + "LivingDamageEvent");
  assert.ok(damage.includes("LivingDamageEvent$Pre"));
  assert.match(damage, /Absorption modifiers are handled after this event/);
  assert.match(damage, /## LivingDamageEvent\.Post\b/);
  assert.match(damage, /setNewDamage\(float [^)]+\).*L\d+/);
  assert.doesNotMatch(damage, /this\.container\.|public void setNewDamage/);
  assert.ok(page(root + "LivingIncomingDamageEvent").includes("LivingIncomingDamageEvent.java"));
  assert.match(api("topics/events.md"), /LivingIncomingDamageEvent/);
  assert.match(api("topics/events.md"), /LivingDamageEvent\.Pre/);
});
