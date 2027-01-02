import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import { createHash } from "node:crypto";
function zip(parts) {
  const members = [];
  const directory = [];
  let offset = 0;
  for (const [path, xml] of Object.entries(parts)) {
    const name = Buffer.from(path);
    const data = Buffer.from(xml, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(33, 12); // 1980-01-01 in the ZIP date format.
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    local.copy(central, 6, 4, 28);
    central.writeUInt32LE(offset, 42);
    members.push(local, name, data);
    directory.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(
    directory.reduce((length, member) => length + member.length, 0),
    12,
  );
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...members, ...directory, end]);
}
import { inspectGame } from "../.pi/lib/inspect.ts";
test("local evidence, paging and cancellation", async (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "inspect-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const paths = {
    launcherRoot: root,
    minecraftVersion: "1.21.1",
    loaderVersion: "21.1.268",
    gradleHome: root,
  };
  const put = (file, data) => {
    const dest = join(root, file);
    fs.mkdirSync(join(dest, ".."), { recursive: true });
    fs.writeFileSync(dest, data);
  };
  const ask = (action, query, extra = {}, signal) =>
    inspectGame(paths, { scope: "data", action, query, ...extra }, signal);
  put(
    "versions/1.21/1.21.jar",
    zip({ "data/minecraft/recipe/paper.json": "wrong" }),
  );
  assert.ok((await ask("search", "paper")).missing.length);
  const recipe = "data/minecraft/recipe/paper.json";
  put(
    "versions/1.21.1/1.21.1.jar",
    zip({
      [recipe]: "{}",
      "assets/minecraft/lang/en_us.json": JSON.stringify({
        "item.minecraft.paper": "Paper",
        "item.example.paper": "Second",
      }),
    }),
  );
  assert.equal((await ask("search", "paper")).total, 1);
  assert.deepEqual((await ask("search", "paper")).missing, []);
  assert.match(
    (await ask("search", "paper", { scope: "api" })).missing.join(),
    /development JAR/,
  );
  assert.match(
    (await ask("search", "paper", { scope: "code" })).missing.join(),
    /sources/,
  );
  assert.match((await ask("read", recipe)).page.join(""), /\{\}/);
  assert.equal((await ask("translate", "paper", { limit: 1 })).next, 1);
  assert.match(
    (await ask("translate", "paper", { offset: 1 })).page.join(""),
    /Second/,
  );
  put(
    "caches/modules-2/files-2.1/net.neoforged/neoforge/21.1.268/abc/neoforge-21.1.268-sources.jar",
    zip({ "x/Test.java": "class Test {\n void run(){}\n}" }),
  );
  assert.match(
    (await ask("read", "x/Test.java", { scope: "code" })).page.join(""),
    /run/,
  );
  await assert.rejects(ask("read", "x/Test.java"), /INVALID_QUERY/);
  await assert.rejects(ask("read", recipe, { scope: "code" }), /INVALID_QUERY/);
  await assert.rejects(ask("members", "Test"), /INVALID_QUERY/);
  await assert.rejects(ask("read", recipe, { scope: "api" }), /INVALID_QUERY/);
  await assert.rejects(ask("read", "../../private"));
  await assert.rejects(ask("search", "paper", { limit: 0 }));
  const controller = new AbortController();
  const pending = ask("search", "paper", {}, controller.signal);
  controller.abort();
  await assert.rejects(pending);
});
test("literal search uses only matching NeoForge Java sources with line numbers", async (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "neo-source-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const paths = {
    launcherRoot: root,
    gradleHome: root,
    minecraftVersion: "1.21.1",
    loaderVersion: "21.1.268",
  };
  const ask = (query, extra = {}) =>
    inspectGame(paths, {
      scope: "code",
      action: "search_source",
      query,
      ...extra,
    });
  function sources(v) {
    const folder = join(
      root,
      "caches/modules-2/files-2.1/net.neoforged/neoforge",
      v,
      "abc",
    );
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(
      join(folder, "neoforge-" + v + "-sources.jar"),
      zip({
        "x/A.java": "// comment\r\n  Hit::handle();\r\nother\nHit::handle();",
        "x/A.json": "Hit::handle();",
        "x/B.java": "hit::handle();",
        "x/Long.java": "a".repeat(2100) + "needleAtEnd",
      }),
    );
  }
  sources("21.1.267");
  assert.match((await ask("handle")).missing.join(), /sources/);
  sources("21.1.268");
  const first = await ask("Hit::handle()", { limit: 1 });
  assert.equal(first.total, 3);
  assert.equal(first.next, 1);
  assert.match(first.page[0], /x\/A\.java:2: .*Hit::handle/);
  assert.match(first.source[0], /268-sources.jar/);
  const rest = await ask("Hit::handle()", { offset: first.next });
  assert.match(rest.page[0], /A\.java:4:/);
  assert.match(rest.page[1], /B\.java:1:/);
  assert.equal(rest.next, null);
  assert.match(
    (await ask("needleAtEnd")).page[0],
    /Long.java:1: .*needleAtEnd/,
  );
  const none = await ask(".*");
  assert.equal(none.total, 0);
  assert.deepEqual(none.missing, []);
  assert.equal((await ask("// comment")).total, 1);
});
test("filter javap by member name only and keep overloads before paging", async () => {
  const { memberRows } = await import("../.pi/lib/inspect.ts");
  const lines = [
    'Compiled from "Test.java"',
    "public class net.Test {",
    "  private int count;",
    "  public void count(int);",
    "  public void count(long);",
    "  public net.Count other(net.Count);",
    "  static {};",
    "}",
  ];
  assert.deepEqual(memberRows(lines.join("\r\n"), "CoUnT"), lines.slice(2, 5));
  assert.deepEqual(memberRows(lines.join("\n"), "absent"), []);
  assert.deepEqual(memberRows(lines.join("\n")), lines);
});
test("bytecode isolates exact declarations, overloads and special methods", async () => {
  const { methodCode } = await import("../.pi/lib/inspect.ts");
  const output = [
    'Compiled from "Child.java"',
    "public class demo.Child<T extends demo.Bound> extends demo.Base<T> {",
    "  private int run;",
    "  public demo.Child();",
    "    Code:",
    "       0: return",
    "",
    "  public int run(int) throws java.io.IOException;",
    "    Code:",
    "       0: iload_1",
    "       1: lookupswitch  { // 1",
    "                   2: 18",
    "             default: 20",
    "        }",
    "",
    "  protected void runMore();",
    "    Code:",
    "       0: invokevirtual #21 // Method run:(I)I",
    "  public void run();",
    "    Code:",
    "       0: return",
    "  native int value();",
    "  static {};",
    "    Code:",
    "       0: return",
    "}",
  ].join("\r\n");
  const read = (name) => methodCode(output, "demo.Child", name);
  const hit = read("run");
  assert.equal(hit.parent, "demo.Base");
  assert.match(
    hit.rows.join("\n"),
    /throws java.io.IOException;[\s\S]*default: 20[\s\S]*void run\(\);/,
  );
  assert.doesNotMatch(
    hit.rows.join("\n"),
    /runMore|invokevirtual|static|native/,
  );
  assert.equal(hit.hasCode, true);
  assert.deepEqual(read("Run").rows, []);
  assert.match(read("<init>").rows[0], /demo.Child\(/);
  assert.match(read("<clinit>").rows[0], /static/);
  assert.equal(read("value").hasCode, false);
  assert.equal(read("value").rows.length, 1);
});
test("select one overload before paging, including arrays and erased Java types", async () => {
  const { methodCode } = await import("../.pi/lib/inspect.ts");
  const output = [
    "public class demo.Offer {",
    "  public demo.Offer();",
    "    descriptor: ()V",
    "    Code:",
    "       0: return",
    "  public demo.Offer(demo.Cost, demo.Stack, int, int, float);",
    "    descriptor: (Ldemo/Cost;Ldemo/Stack;IIF)V",
    "    Code:",
    "       0: aload_0",
    "  public demo.Offer(demo.Cost, demo.Stack, int, int, int);",
    "    descriptor: (Ldemo/Cost;Ldemo/Stack;III)V",
    "    Code:",
    "       0: iconst_1",
    "  public void set(java.util.Map<K, V>, demo.Outer$Part[], int[][]);",
    "    descriptor: (Ljava/util/Map;[Ldemo/Outer$Part;[[I)V",
    "    Code:",
    "       0: return",
    "}",
  ].join("\r\n");
  const read = (types, name = "<init>") =>
    methodCode(output, "demo.Offer", name, types).rows;
  const exact = read(["Cost", "demo.Stack", "int", "int", "float"]);
  assert.deepEqual(exact, [
    "  public demo.Offer(demo.Cost, demo.Stack, int, int, float);",
    "    Code:",
    "       0: aload_0",
  ]);
  assert.equal(read([]).length, 3);
  assert.deepEqual(read(["int"]), []);
  assert.deepEqual(read(["other.Cost", "Stack", "int", "int", "float"]), []);
  assert.equal(read(["Map", "Outer$Part[]", "int[][]"], "set").length, 3);
  assert.deepEqual(read(["Map", "Outer$Part", "int[][]"], "set"), []);
});
test("bytecode finds literal lines before paging and keeps context in the matching overload", async () => {
  const { methodCode, methodPage } = await import("../.pi/lib/inspect.ts");
  const output = [
    "class demo.Task extends demo.Base {",
    "  void run();",
    "    Code:",
    "       0: aload_0",
    "       1: invokevirtual #4 // Method a.B$Part.move:()V",
    "       4: aload_0",
    "       5: invokevirtual #4 // Method a.B$Part.move:()V",
    "       8: return",
    "  void run(int);",
    "    Code:",
    "       0: return",
    "}",
  ];
  const { rows } = methodCode(output.join("\n"), "demo.Task", "run");
  const read = (options) => methodPage(rows, {
    scope: "code", action: "bytecode", query: "Task", method: "run", ...options,
  });
  assert.deepEqual(read({}).page, rows);
  const contains = "B$Part.move:(";
  const both = read({ contains });
  assert.equal(both.matches, 2);
  assert.deepEqual(both.page, [output[1], ...output.slice(3, 8)]);
  assert.deepEqual(read({ contains, context: 1 }).page, both.page);
  const first = read({ contains, context: 0, limit: 2 });
  assert.deepEqual(first.page, [output[1], output[4]]);
  assert.equal(first.next, 2);
  assert.equal(first.total, 3);
  const last = read({ contains, context: 0, offset: first.next });
  assert.deepEqual(last.page, [output[6]]);
  assert.equal(last.next, null);
  assert.equal(read({ contains: "return", context: 0 }).matches, 2);
  assert.deepEqual(read({ contains: "return", context: 0 }).page,
    [output[1], output[7], output[8], output[10]]);
  for (const text of ["void run", "MOVE", ".*"]) {
    const miss = read({ contains: text });
    assert.equal(miss.total, 0);
    assert.equal(miss.matches, 0);
    assert.equal(miss.next, null);
  }
});
test("only bytecode accepts nonempty contains and optional context", async () => {
  const query = { scope: "code", action: "bytecode", query: "Task", method: "run" };
  for (const extra of [
    { contains: "  " }, { contains: 1 }, { context: -1 },
    { action: "search_source", method: undefined, context: 1 },
    { contains: "run", context: -1 }, { contains: "run", context: 0.5 },
    { scope: "api", action: "members", method: undefined, contains: "x" },
    { action: "search_source", method: undefined, contains: "x" },
  ]) {
    await assert.rejects(
      inspectGame(
        { launcherRoot: tmpdir(), minecraftVersion: "1.21.1", loaderVersion: "21.1.268" },
        { ...query, ...extra },
      ),
      /INVALID_QUERY.*contains/,
    );
  }
});
test("each inspector advertises only its own operations and parameters", async () => {
  const { importTestExtension } = await import("./extension-test-stubs.mjs");
  for (const [scope, actions] of Object.entries({
    code: ["bytecode", "read", "search", "search_source"],
    api: ["members", "search"],
    data: ["block_states", "read", "search", "translate"],
  })) {
    const ext = await importTestExtension(
      "../.pi/extensions/inspect-game-" + scope + ".ts",
    );
    const tools = [];
    ext.default({ registerTool: (tool) => tools.push(tool) });
    assert.deepEqual(
      tools.map((tool) => tool.name),
      ["inspect_game_" + scope],
    );
    const params = tools[0].parameters;
    assert.deepEqual(params.action.members.map((a) => a.value).sort(), actions);
    assert.equal("member" in params, scope === "api");
    assert.equal("method" in params, scope === "code");
    assert.equal("parameterTypes" in params, scope === "code");
    assert.equal("contains" in params, scope === "code");
    assert.equal("context" in params, scope === "code");
    const limit = params.limit.inner;
    assert.equal(limit.minimum, 1);
    assert.equal(limit.maximum, undefined, "accept oversized pages before capping the result");
    assert.match(limit.description, /100/);
    if (scope !== "data") {
      const help = tools[0].promptGuidelines.join(" ");
      assert.match(help, /\bstore\b/);
      assert.match(help, /\bload\b/);
    }
    assert.equal("locale" in params, scope === "data");
    assert.equal("queries" in params, scope === "data");
  }
});
test("mapped and cached game files stay version-specific", async (t) => {
  const root = fs.mkdtempSync(join(tmpdir(), "mapped-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const original = process.env[home];
  process.env[home] = root;
  t.after(() => {
    if (original === undefined) delete process.env[home];
    else process.env[home] = original;
  });
  const { layout } = await import("../.pi/lib/runtime-java.ts");
  const { gradleHome } = layout();
  assert.ok(gradleHome.startsWith(root));
  const paths = {
    launcherRoot: root,
    minecraftVersion: "1.21.1",
    loaderVersion: "21.1.268",
    gradleHome,
    buildRoot: root,
  };
  const put = (file, parts) => {
    const dest = join(gradleHome, file);
    fs.mkdirSync(join(dest, ".."), { recursive: true });
    fs.writeFileSync(dest, zip(parts));
  };
  const ask = (action, query, extra = {}) =>
    inspectGame(paths, { scope: "api", action, query, ...extra });
  const dir = "mod/build/moddev/artifacts/neoforge-21.1.";
  put(dir + "267.jar", { "net/Wrong.class": "bad" });
  put(dir + "268.jar", { "net/Wrong.class": "stale" });
  const hash = "a".repeat(40);
  const prefix =
    "caches/neoformruntime/intermediate_results/binaryWithNeoForge_" + hash;
  put(prefix + "_output.jar", {
    "net/Match.class": "mapped",
    "net/Outer$Click.class": "nested",
    "org/Outer$Click.class": "second",
    "net/Other$Use.class": "another",
    "net/Match.java": "Hit::handle()",
    "data/neoforge/tags/Match.json": "{}",
    "net/neoforged/Event.class": "neo",
    "net/neoforged/neoforge/event/entity/living/LivingDamageEvent.class": "outer",
    "net/neoforged/neoforge/event/entity/living/LivingDamageEvent$Pre.class": "inner",
    "net/minecraft/world/Other.class": "vanilla",
  });
  fs.writeFileSync(
    join(gradleHome, prefix + ".txt"),
    JSON.stringify({
      type: "binaryWithNeoForge",
      hashValue: hash,
      components: {
        "injectSource[0].cache-key": {
          annotation:
            " from /mc-1.21.1-neo-21.1.268-mdg-2.0.150/gradle-home/caches/modules-2/files-2.1/net.neoforged/neoforge/21.1.268/abc/neoforge-21.1.268-universal.jar",
        },
      },
    }),
  );
  put(
    "caches/modules-2/files-2.1/net.neoforged/neoforge/21.1.268/abc/neoforge-21.1.268-sources.jar",
    {
      "net/Match.java": "class Match {}",
      "net/neoforged/neoforge/event/entity/living/LivingDamageEvent.java":
        Array.from({ length: 141 }, (_, i) => "damageStage" + i).join("\n"),
    },
  );
  put("caches/neoformruntime/artifacts/minecraft_1.21.1_client.jar", {
    "data/minecraft/recipe/oak_planks.json": "{}",
  });
  await t.test(
    "Code Mode reads the same message and next offset as direct calls",
    async (t) => {
      const { setGameDir } = await import("../.pi/lib/game-paths.ts");
      const { importTestExtension } =
        await import("./extension-test-stubs.mjs");
      const launcher = join(root, "launcher");
      const version = join(launcher, "versions/1.21.1");
      fs.mkdirSync(version, { recursive: true });
      fs.writeFileSync(join(version, "1.21.1.jar"), "jar");
      fs.writeFileSync(
        join(version, "1.21.1.json"),
        JSON.stringify({
          id: "1.21.1",
          assetIndex: { id: "17" },
          downloads: {
            client: {
              size: 3,
              sha1: createHash("sha1").update("jar").digest("hex"),
            },
          },
        }),
      );
      fs.writeFileSync(
        join(launcher, "launcher_profiles.json"),
        '{"profiles":{}}',
      );
      setGameDir(root, { path: launcher });
      fs.mkdirSync(join(root, "tools/inspect-game"), { recursive: true });
      const reader = new URL(
        "../tools/inspect-game/query.mjs",
        import.meta.url,
      );
      fs.writeFileSync(
        join(root, "tools/inspect-game/query.mjs"),
        'import "' + reader.href + '";',
      );
      const doc = "docs/api/neoforge/event/entity/living/LivingDamageEvent.md";
      const topic = "docs/api/topics/events.md";
      for (const name of [doc, topic]) {
        fs.mkdirSync(join(root, name, ".."), { recursive: true });
        fs.copyFileSync(name, join(root, name));
      }
      for (const scope of ["api", "code"]) {
        const ext = await importTestExtension(
          "../.pi/extensions/inspect-game-" + scope + ".ts",
        );
        let tool;
        ext.default({ registerTool: (value) => (tool = value) });
        const execute = (q) => tool.execute("id", q, undefined, undefined, { cwd: root });
        await t.test(scope + " links actual NeoForge hits to local Javadoc and task comparisons", async () => {
          const source = "net/neoforged/neoforge/event/entity/living/LivingDamageEvent.java";
          const queries = scope === "api"
            ? [{ action: "search", query: "LivingDamageEvent" }, { action: "search", query: "LivingDamageEvent$Pre" }]
            : [{ action: "search", query: "LivingDamageEvent" }, { action: "read", query: source },
               { action: "search_source", query: "damageStage" }];
          for (const q of queries) {
            const result = await execute(q);
            const value = result.structuredContent;
            assert.equal(value.message, result.content[0].text);
            assert.deepEqual(value.wiki, [doc, topic], q.action);
            assert.ok(value.message.includes(doc) && value.message.includes(topic));
          }
          for (const query of ["Match", "DoesNotExist", "net/minecraft/"]) {
            const value = (await execute({ action: "search", query })).structuredContent;
            assert.deepEqual(value.wiki, []);
            assert.doesNotMatch(value.message, /API Wiki/);
          }
        });
        if (scope === "code") {
          await t.test("a large requested page returns 100 rows with the next exact offset", async () => {
            const q = { action: "search_source", query: "damageStage", limit: 240 };
            const first = await execute(q);
            assert.equal(first.details.page.length, 100);
            assert.equal(first.structuredContent.total, 141);
            assert.equal(first.structuredContent.next, 100);
            assert.match(first.structuredContent.message, /Page limited to 100/);
            const last = await execute({ ...q, offset: first.structuredContent.next });
            assert.equal(last.structuredContent.next, null);
            assert.equal(last.details.page.length, 41);
            assert.match(last.details.page[0], /damageStage100$/);
          });
        }
        const run = async (offset) => {
          const result = await tool.execute(
            "id",
            {
              action: "search",
              query: "net/",
              limit: 1,
              offset,
            },
            undefined,
            undefined,
            { cwd: root },
          );
          const value = tool.outputSchema && result.structuredContent;
          assert.equal(value?.message, result.content[0].text, scope);
          assert.equal(value.next, result.details.next);
          assert.equal(value.total, result.details.total);
          return value;
        };
        const first = await run(0);
        assert.match(first.message, /Match\./);
        assert.equal(first.next, 1);
        assert.notEqual((await run(first.next)).message, first.message);
      }
    },
  );
  await t.test("only bytecode accepts a list of Java type names", async () => {
    for (const parameterTypes of ["int", [""], ["Map<A,B>"], [1], ["int, int"]])
      await assert.rejects(
        ask("bytecode", "Match", {
          scope: "code",
          method: "get",
          parameterTypes,
        }),
        /INVALID_QUERY.*parameterTypes/,
      );
    await assert.rejects(
      ask("members", "Match", { parameterTypes: [] }),
      /INVALID_QUERY/,
    );
  });
  assert.equal((await ask("search", "Wrong")).total, 0);
  assert.equal(
    (await ask("search_source", "Hit::handle", { scope: "code" })).total,
    0,
  );
  assert.match(
    (await ask("read", "net/Match.java", { scope: "code" })).page.join(""),
    /Match/,
  );
  assert.deepEqual((await ask("search", "Match")).page, [
    "[1] net/Match.class",
  ]);
  assert.deepEqual((await ask("search", "net.Match")).page, [
    "[1] net/Match.class",
  ]);
  assert.deepEqual((await ask("search", "Match", { scope: "code" })).page, [
    "[1] net/Match.java",
  ]);
  const data = await ask("search", "Match", { scope: "data" });
  assert.equal(data.total, 1);
  assert.match(data.page[0], /data\/neoforge\/tags\/Match.json/);
  await assert.rejects(
    ask("read", "net/Match.class", { scope: "data" }),
    /INVALID_QUERY/,
  );
  assert.deepEqual((await ask("members", "net.Match")).missing, ["JDK javap"]);
  const bytecode = (name, method) =>
    ask("bytecode", name, { scope: "code", method });
  const missingJdk = await bytecode("Match", "get");
  await t.test("nested and inherited methods link to the actual owner and tolerate a missing wiki", async () => {
    const { wikiLinks } = await import("../.pi/lib/inspect-wiki.ts");
    const owner = "net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Pre";
    const expected = {
      pages: ["docs/api/neoforge/event/entity/living/LivingDamageEvent.md"],
      topics: ["docs/api/topics/events.md"],
    };
    const member = { scope: "api", action: "members", query: "Pre" };
    assert.deepEqual(await wikiLinks(root, member, { className: owner }), expected);
    const method = { scope: "code", action: "bytecode", query: "Child" };
    assert.deepEqual(await wikiLinks(root, method, { className: "test.Child", declaredIn: owner }), expected);
    assert.deepEqual(await wikiLinks(gradleHome, method, { declaredIn: owner }), { pages: [], topics: [] });
    assert.deepEqual(await wikiLinks(root, member, { className: "test.Pre" }), { pages: [], topics: [] });
  });
  await t.test("bytecode ignores context alone, including zero on an unfiltered constructor", async () => {
    const ctor = { scope: "code", method: "<init>", parameterTypes: [] };
    const full = await ask("bytecode", "Match", ctor);
    for (const context of [0, 2])
      assert.deepEqual(await ask("bytecode", "Match", { ...ctor, context }), full);
  });
  assert.deepEqual(missingJdk.missing, ["JDK javap"]);
  assert.equal(missingJdk.className, "net.Match");
  assert.deepEqual((await bytecode("Click", "get")).page, [
    "net.Outer$Click",
    "org.Outer$Click",
  ]);
  assert.equal((await bytecode("Other$Use", "get")).className, "net.Other$Use");
  assert.equal((await bytecode("Absent", "get")).notFound, true);
  for (const name of [undefined, "", "get()", "a.b", "get\n", "-v"])
    await assert.rejects(bytecode("Match", name), /INVALID_QUERY/);
  await assert.rejects(bytecode("-p", "get"), /INVALID_QUERY/);
  await assert.rejects(
    ask("members", "Match", { method: "get" }),
    /INVALID_QUERY/,
  );
  assert.match(
    (await ask("members", "net.neoforged.Event")).classFile,
    /binaryWithNeoForge/,
  );
  await t.test(
    "resolves simple names and disambiguates nested types",
    async () => {
      assert.equal((await ask("members", "Match")).className, "net.Match");
      assert.deepEqual(
        await ask("members", "Match", { member: "" }),
        await ask("members", "Match"),
      );
      assert.equal((await ask("members", "Use")).className, "net.Other$Use");
      assert.equal(
        (await ask("members", "Other$Use")).className,
        "net.Other$Use",
      );
      const choice = await ask("members", "Click", { limit: 1 });
      assert.equal(choice.ambiguous, true);
      assert.equal(choice.next, 1);
      assert.deepEqual(choice.page, ["net.Outer$Click"]);
      assert.equal(choice.classFile, undefined);
      assert.equal(
        (await ask("members", "net.Outer$Click")).className,
        "net.Outer$Click",
      );
      assert.equal((await ask("members", "Absent")).notFound, true);
      await assert.rejects(
        ask("members", "Match", { member: "a()" }),
        /INVALID_QUERY/,
      );
      await assert.rejects(
        ask("search", "Match", { member: "a" }),
        /INVALID_QUERY/,
      );
    },
  );
  paths.neoFormHome = join(
    gradleHome,
    "caches/neoformruntime-launcher-matched",
  );
  fs.cpSync(join(gradleHome, "caches/neoformruntime"), paths.neoFormHome, {
    recursive: true,
  });
  fs.cpSync(
    paths.neoFormHome,
    join(gradleHome, "caches/neoformruntime-launcher-other"),
    { recursive: true },
  );
  const active = await ask("members", "net.Match");
  assert.ok(
    active.classFile?.startsWith(paths.neoFormHome),
    "use the current launcher cache",
  );
  paths.minecraftVersion = "1.21.2";
  assert.match(
    (await bytecode("Match", "get")).missing.join(),
    /development JAR/,
  );
  assert.equal((await ask("members", "net.Match")).classFile, undefined);
  paths.minecraftVersion = "1.21.1";
  assert.equal(
    (
      await ask("read", "data/minecraft/recipe/oak_planks.json", {
        scope: "data",
      })
    ).total,
    1,
  );
});
