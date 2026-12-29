// Keep Lodestone and its module cache outside the long-lived Agent Host.
import { readFile } from "node:fs/promises";
import { NbtFile, Structure } from "../../vendor/structure/lodestone.mjs";
import { inspect } from "./inspect.mjs";
try {
  const bytes = await readFile(process.argv[2]);
  const structure = Structure.fromNbt(NbtFile.read(bytes).root);
  const result = process.argv[3]
    ? inspect(structure, JSON.parse(process.argv[3]))
    : { base64: bytes.toString("base64") };
  console.log(JSON.stringify({ size: structure.getSize(), ...result }));
} catch (e) {
  console.log(
    JSON.stringify({
      error:
        e.code && !e.code.startsWith("Z_") ? "STRUCTURE_FILE" : "STRUCTURE_NBT",
    }),
  );
}
