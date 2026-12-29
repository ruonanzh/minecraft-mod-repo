// Keep Lodestone and its module cache outside the long-lived Agent Host.
import { readFile } from "node:fs/promises";
import { NbtFile, Structure } from "../../vendor/structure/lodestone.mjs";
try {
  const bytes = await readFile(process.argv[2]);
  const size = Structure.fromNbt(NbtFile.read(bytes).root).getSize();
  console.log(JSON.stringify({ size, base64: bytes.toString("base64") }));
} catch (e) {
  console.log(
    JSON.stringify({
      error:
        e.code && !e.code.startsWith("Z_") ? "STRUCTURE_FILE" : "STRUCTURE_NBT",
    }),
  );
}
