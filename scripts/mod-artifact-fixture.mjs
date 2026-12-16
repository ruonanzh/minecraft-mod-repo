import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";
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
const main = Buffer.from(
  "yv66vgAAAEEADgoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWBwAIAQAETWFpbgEABENvZGUBABlSdW50aW1lVmlzaWJsZUFubm90YXRpb25zAQAeTG5ldC9uZW9mb3JnZWQvZm1sL2NvbW1vbi9Nb2Q7AQAFdmFsdWUBAAdwaV9sYW1wACEABwACAAAAAAABAAEABQAGAAEACQAAABEAAQABAAAABSq3AAGxAAAAAAABAAoAAAALAAEACwABAAxzAA0=",
  "base64",
);
import { createHash } from "node:crypto";
import {
  inputSha256,
  toolchain,
  toolchainSha256,
} from "../.pi/lib/mod-build.ts";
import { validateMod } from "../.pi/lib/mod-artifacts.ts";
const manifest = "META-INF/neoforge.mods.toml";
const source = fs.readFileSync(
  new URL(
    "../reference/pi-lamp/src/main/resources/" + manifest,
    import.meta.url,
  ),
  "utf8",
);
function project(t) {
  const cwd = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "mc-lint-")));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const mod = join(cwd, "your_mods/example");
  function put(name, data) {
    fs.mkdirSync(join(mod, name, ".."), { recursive: true });
    fs.writeFileSync(join(mod, name), data);
  }
  function build(toml = source, entry = main, version = "1.0.0") {
    const jar = "build/libs/pi_lamp-" + version + ".jar";
    put(
      "build.gradle",
      "version = '" +
        version +
        "'\nbase { archivesName = 'pi_lamp' }\nneoForge { enable { version = '21.1.268' } }",
    );
    put("settings.gradle", "rootProject.name = 'pi_lamp'");
    put("src/main/resources/" + manifest, toml);
    put("src/main/java/Main.java", '@Mod("pi_lamp") public class Main {}');
    const buf = zip({ [manifest]: toml, "Main.class": entry });
    put(jar, buf);
    put(
      "build/record.json",
      JSON.stringify({
        modId: "pi_lamp",
        version,
        toolchain,
        toolchainSha256,
        inputSha256: inputSha256(mod),
        jar,
        jarSha256: createHash("sha256").update(buf).digest("hex"),
      }),
    );
  }
  return { cwd, mod, put, build, check: () => validateMod(cwd, mod) };
}
export { project, source, main, zip };
