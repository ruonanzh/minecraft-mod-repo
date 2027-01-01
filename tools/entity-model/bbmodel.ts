import { decodePng } from "../../.pi/lib/png.ts";
import { readModel, type Model as SourceModel } from "./model-source.ts";

export type { Vec, Cube, Bone, Track, Clip } from "./model-source.ts";
export type Model = Omit<SourceModel, "texture"> & { texture: Buffer };

export function parseModel(raw: unknown): Model {
  const model = readModel(raw);
  const texture = Buffer.from(
    model.texture.slice("data:image/png;base64,".length),
    "base64",
  );
  const image = decodePng(texture);
  if (model.width * image.height !== model.height * image.width)
    model.warnings.unshift("The PNG and the UV map have different proportions.");
  return { ...model, texture };
}
