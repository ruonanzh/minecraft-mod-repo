import { NbtFile } from "../../vendor/structure/lodestone.mjs";

// Only the in-memory view changes. Keep entity data, block NBT and state indices.
export function selectPalette(bytes, index = 0) {
  const file = NbtFile.read(bytes);
  const { root } = file;
  const variants = root.getList("palettes");
  const count = variants.length || 1;
  if (!Number.isInteger(index) || index < 0 || index >= count)
    throw Object.assign(new RangeError("STRUCTURE_PALETTE"), { count });
  if (variants.length) {
    root.set("palette", variants.get(index));
    root.delete("palettes");
    bytes = Buffer.from(file.write());
  }
  return { root, bytes };
}
