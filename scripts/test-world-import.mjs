import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { NbtFile, NbtTag } from "../vendor/structure/lodestone.mjs";
import { importTestExtension } from "./extension-test-stubs.mjs";
import {
  copyWorld,
  worldSource,
  publish,
  checkPlayer,
  gameTemplate,
} from "../tools/structure/import-world.mjs";
import { gunzipSync } from "node:zlib";
test("every recipe compression option produces one gzip layer for the client", () => {
  const root = NbtTag.fromString("{DataVersion:3955,size:[1,2,3]}");
  for (const compression of ["gzip", "zlib", "none"]) {
    const raw = Buffer.from(new NbtFile("", root, compression).write());
    const unwrapped = gunzipSync(gameTemplate(raw));
    assert.deepEqual(
      unwrapped,
      Buffer.from(new NbtFile("", root, "none").write()),
    );
  }
});

const java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, "bin", "java")
  : "java";

async function fixture(t) {
  const root = await fs.mkdtemp(join(tmpdir(), "mc copy "));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 3 }));
  const play = join(root, "play");
  const launcher = join(root, "launcher");
  const source = join(launcher, "saves", "River Home");
  const staging = join(play, "stage");
  const copy = join(staging, "saves", "Copy");
  const binding = { gameDir: play, launcherRoot: launcher };
  for (const dir of [
    join(source, "region"),
    join(staging, "saves"),
    join(play, "saves"),
  ])
    await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(join(source, "region", "r.0.0.mca"), "terrain");
  const level = new NbtFile(
    "",
    NbtTag.fromString(
      '{Data:{DataVersion:3955,LevelName:"Home",GameRules:{keepInventory:"true"},Player:{Health:20f}}}',
    ),
    "gzip",
  );
  await fs.writeFile(join(source, "level.dat"), level.write());
  return { root, play, source, copy, staging, binding, level };
}

test("import requires a writable mod session and a card in the selected mod", async (t) => {
  const { root } = await fixture(t);
  const modPath = join(root, "your_mods", "test");
  await fs.mkdir(modPath, { recursive: true });
  let tool;
  (await importTestExtension("../.pi/extensions/import-structure.ts")).default({
    registerTool(o) {
      tool = o;
    },
  });
  const entries = [{ type: "custom", customType: "mod", data: { modPath } }];
  const run = (card) =>
    tool.execute("t", { card }, undefined, undefined, {
      cwd: root,
      sessionManager: { getEntries: () => entries },
    });
  await assert.rejects(run("../other/site.modpage.html"), /STRUCTURE_PATH/);
  await assert.rejects(run("site.nbt"), /STRUCTURE_PATH|SITE_CARD/);
  await assert.rejects(run("site.modpage.html"), /SITE_CARD/);
  await fs.writeFile(join(modPath, "site.modpage.html"), "invalid");
  const missing = await run("site.modpage.html");
  assert.match(missing.content[0].text, /^FAIL[\s\S]*NEXT:/);
  entries.push({ type: "custom", customType: "game-helper" });
  await assert.rejects(run("site.modpage.html"), /READ_ONLY/);
});

test("only an actual direct child save can be selected", async (t) => {
  const { source, binding, root } = await fixture(t);
  assert.equal(await worldSource(binding, "launcher/River Home"), source);
  for (const id of [
    "launcher/..",
    "other/River Home",
    "instance/../launcher",
    "launcher/C:",
    "launcher/..\\a",
    "launcher/River Home/region",
    "launcher/",
  ]) {
    await assert.rejects(worldSource(binding, id), /WORLD_/);
  }
  await fs.symlink(
    source,
    join(binding.gameDir, "saves", "other"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(
    worldSource(binding, "instance/other"),
    /WORLD_|REDIRECTED/,
  );
});

test("a copy has its own identity, and existing worlds survive repeated imports", async (t) => {
  const { copy, play, source, level } = await fixture(t);
  const saves = join(play, "saves");
  const occupied = join(saves, "New");
  await fs.mkdir(occupied);
  await fs.writeFile(join(occupied, "note"), "kept");
  await fs.cp(source, copy, { recursive: true });
  const old = await fs.readFile(join(copy, "level.dat"));
  level.root.getCompound("Data").set("LevelName", NbtTag.fromString('"New"'));
  await fs.writeFile(join(copy, "level.dat"), level.write());
  await checkPlayer(old, copy);
  await assert.rejects(publish(copy, occupied), /WORLD_|EEXIST|ENOTEMPTY/);
  assert.equal(await fs.readFile(join(occupied, "note"), "utf8"), "kept");
  const dest = join(saves, "New-2");
  await publish(copy, dest);
  assert.deepEqual(await fs.readFile(join(source, "level.dat")), old);
  assert.equal((await fs.stat(join(dest, "level.dat"))).isFile(), true);
  await assert.rejects(fs.stat(copy), /ENOENT/);
});

test("discard a result if a test login changed the player", async (t) => {
  const { copy, source, level } = await fixture(t);
  await fs.cp(source, copy, { recursive: true });
  level.root
    .getCompound("Data")
    .getCompound("Player")
    .set("Health", NbtTag.fromString("12f"));
  await fs.writeFile(join(copy, "level.dat"), level.write());
  await assert.rejects(
    checkPlayer(await fs.readFile(join(source, "level.dat")), copy),
    /PLAYER_CHANGED/,
  );
});

test("closed saves copy without modifying the source; live locks and links stop the copy", async (t) => {
  const { copy, source, staging } = await fixture(t);
  const child = spawn(java, ["-version"], { windowsHide: true });
  const result = await once(child, "exit").catch(() => null);
  if (!result || result[0]) {
    t.skip("Requires local JDK");
    return;
  }
  const lock = join(source, "session.lock");
  await fs.writeFile(lock, "lock");
  const hold = join(staging, "Hold.java");
  await fs.writeFile(
    hold,
    'import java.nio.channels.*; import java.nio.file.*; class Hold {public static void main(String[] a)throws Exception{try(var f=FileChannel.open(Path.of(a[0]),StandardOpenOption.WRITE);var l=f.lock()){System.out.println("locked");System.in.read();}}}',
  );
  const holder = spawn(java, [hold, lock], { windowsHide: true });
  const done = once(holder, "close");
  try {
    assert.equal(
      String(
        (await Promise.race([once(holder.stdout, "data"), done]))[0],
      ).trim(),
      "locked",
    );
    await assert.rejects(copyWorld(java, source, copy), /WORLD_BUSY/);
  } finally {
    holder.stdin.end();
    await done;
  }
  await copyWorld(java, source, copy);
  await fs.writeFile(join(copy, "region", "r.0.0.mca"), "modified");
  assert.equal(
    await fs.readFile(join(source, "region", "r.0.0.mca"), "utf8"),
    "terrain",
  );
  assert.equal(await fs.readFile(lock, "utf8"), "lock");
  await assert.rejects(fs.stat(join(copy, "session.lock")), /ENOENT/);
  await fs.symlink(
    staging,
    join(source, "unsafe"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(
    copyWorld(java, source, join(staging, "bad")),
    /WORLD_LINK/,
  );
});
