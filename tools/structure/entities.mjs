import {
  NbtCompound,
  NbtDouble,
  NbtFloat,
  NbtInt,
  NbtList,
  NbtString,
} from "../../vendor/structure/lodestone.mjs";

// Return the original typed tags. Lodestone's Structure only retains blocks.
export function readEntities(root) {
  return [...root.getList("entities").getItems()];
}

function vector(value, length) {
  return (
    Array.isArray(value) &&
    value.length === length &&
    value.every(Number.isFinite)
  );
}

export function templateEntities(entries, createBlockNbt) {
  if (!Array.isArray(entries)) {
    throw new Error("entities: expected a list of template entities");
  }
  return new NbtList(
    entries.map((entry, i) => {
      if (entry instanceof NbtCompound) return entry;
      const { id, pos, rotation, nbt = {} } = entry ?? {};
      if (typeof id !== "string" || !id.trim() || !vector(pos, 3)) {
        throw new Error(
          `entities[${i}]: expected an id and a finite [x, y, z] position`,
        );
      }
      if (rotation !== undefined && !vector(rotation, 2)) {
        throw new Error(
          `entities[${i}]: expected a finite [yaw, pitch] rotation`,
        );
      }

      const fields =
        nbt instanceof NbtCompound ? nbt.map((key, tag) => [key, tag]) : nbt;
      const data = createBlockNbt(fields).set("id", new NbtString(id));
      if (rotation) data.set("Rotation", NbtList.make(NbtFloat, rotation));
      return new NbtCompound()
        .set("pos", NbtList.make(NbtDouble, pos))
        .set("blockPos", NbtList.make(NbtInt, pos.map(Math.floor)))
        .set("nbt", data);
    }),
  );
}
