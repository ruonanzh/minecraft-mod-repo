import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  inputSha256,
  firstDiagnostic,
  initMod,
  buildMod,
  readBuildRecord,
} from "../.pi/lib/mod-build.ts";

function workspace(t) {
  const cwd = fs.mkdtempSync(join(tmpdir(), "mc-build-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.mkdirSync(join(cwd, "your_mods", "example"), { recursive: true });
  return cwd;
}
test("Fingerprint covers sources and Gradle inputs but excludes proposals and generated files", (t) => {
  const root = workspace(t);
  fs.mkdirSync(join(root, "src"));
  fs.mkdirSync(join(root, "gradle"));
  let previous = inputSha256(root);
  for (const file of [
    "src/Test.java",
    "src/mod.json",
    "gradle/x",
    "build.gradle",
    "settings.gradle",
    "gradle.properties",
  ]) {
    fs.writeFileSync(join(root, file), "abc");
    assert.notEqual(inputSha256(root), previous);
    previous = inputSha256(root);
  }
  fs.writeFileSync(join(root, "index.html"), "page");
  fs.mkdirSync(join(root, "build"));
  assert.equal(inputSha256(root), previous);
});
test("First compiler error takes priority over Gradle summaries", () => {
  const msg = firstDiagnostic(
    "noise\nMain.java:4: error: bad type\n  xyz\n  ^\nFoo.java:5: error: next",
  );
  assert.match(msg, /Main.java:4: error: bad type/);
  assert.doesNotMatch(msg, /noise|Foo.java/);
});
test("Reject traversal and existing sources before resolving dependencies", async (t) => {
  const cwd = workspace(t);
  await assert.rejects(initMod(cwd, "../outside"), /INVALID_MOD_DIR/);
  fs.mkdirSync(join(cwd, "your_mods/example/src"));
  await assert.rejects(initMod(cwd, "example"), /PROJECT_EXISTS/);
});
test(
  "Build, break and rebuild in a temporary workspace",
  { skip: !process.env.MC_BUILD_BINDING },
  async (t) => {
    const cwd = workspace(t);
    fs.copyFileSync(
      process.env.MC_BUILD_BINDING,
      join(cwd, ".gamer-agent.local.json"),
    );
    const root = join(cwd, "your_mods/example");
    fs.writeFileSync(join(root, "index.html"), "proposal");
    await initMod(cwd, "example", "hello-pi");
    assert.equal(fs.readFileSync(join(root, "index.html"), "utf8"), "proposal");
    await buildMod(cwd, "example", true);
    const record = readBuildRecord(root);
    console.log(record);
    const file = join(
      root,
      "src/main/java/dev/gameragent/hellopi/HelloPi.java",
    );
    const src = fs.readFileSync(file);
    fs.appendFileSync(file, "\ninvalid type");
    await assert.rejects(buildMod(cwd, "example", true), (e) => {
      console.log(e.message);
      return /HelloPi.java:\d+: error/.test(e.message);
    });
    assert.notEqual(record.inputSha256, inputSha256(root));
    assert.ok(fs.existsSync(join(root, record.jar)));
    fs.writeFileSync(file, src);
    await buildMod(cwd, "example", true);
    assert.deepEqual(readBuildRecord(root), record);
  },
);
for (const [sample, id] of [
  ["pi-lamp", "pi_lamp"],
  ["blank", "waypost_one"],
]) {
  test(
    sample + " builds offline and rejects Wrapper changes",
    { skip: !process.env.MC_BUILD_BINDING },
    async (t) => {
      const cwd = workspace(t);
      fs.copyFileSync(
        process.env.MC_BUILD_BINDING,
        join(cwd, ".gamer-agent.local.json"),
      );
      const root = await initMod(cwd, "example", sample, id);
      const file = join(root, "gradle/wrapper/gradle-wrapper.properties");
      const contents = fs.readFileSync(file);
      assert.doesNotMatch(contents.toString(), /file:/);
      fs.appendFileSync(file, "distributionUrl=file:///other");
      await assert.rejects(buildMod(cwd, "example", true), /WRAPPER_MISMATCH/);
      fs.writeFileSync(file, contents);
      const record = await buildMod(cwd, "example", true);
      console.log(record.jar, record.jarSha256);
      assert.equal(record.modId, id);
      assert.equal(record.inputSha256, inputSha256(root));
    },
  );
}
