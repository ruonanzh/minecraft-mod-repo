import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { inspectWorld } from "../lib/world.ts";
import { registerPreviewCleanup } from "../lib/structure-preview.ts";

const xyz = (corner: string) =>
  Type.Optional(
    Type.Array(Type.Integer(), {
      minItems: 3,
      maxItems: 3,
      description:
        "Optional. Required for region, preview and extract. " +
        corner +
        " inclusive world corner [x, y, z].",
    }),
  );
export default function register(pi: ExtensionAPI) {
  registerPreviewCleanup(pi);
  pi.registerTool({
    name: "inspect_world",
    label: "Inspect world",
    description:
      "List local worlds, inspect a region, preview terrain or extract a terrain snapshot into the bound mod. World files stay unchanged.",
    promptSnippet:
      "Find worlds, read blocks and extract terrain snapshots from local Java Edition saves.",
    promptGuidelines: [
      "inspect_world lists instance and launcher worlds. Region, preview and extract use inclusive world coordinates. In Code Mode use text(result.message) and, when present, image(result.image).",
    ],
    parameters: Type.Object({
      action: Type.Optional(
        Type.Union(
          [
            Type.Literal("list"),
            Type.Literal("region"),
            Type.Literal("preview"),
            Type.Literal("extract"),
          ],
          {
            description:
              "Optional. Defaults to list. Region returns counts, preview adds an image and extract writes a terrain NBT.",
          },
        ),
      ),
      world: Type.Optional(
        Type.String({
          description:
            "Optional. Required for region, preview and extract. Exact world ID from list, including its source.",
        }),
      ),
      dimension: Type.Optional(
        Type.String({
          description:
            "Optional. Defaults to overworld. Also accepts the_nether or the_end.",
        }),
      ),
      from: xyz("First"),
      to: xyz("Second"),
      out: Type.Optional(
        Type.String({
          description:
            "Optional. Extract only. NBT path relative to the bound mod or workspace root. Defaults to a file under .preview/.",
        }),
      ),
    }),
    outputSchema: Type.Object(
      {
        message: Type.String(),
        worlds: Type.Optional(
          Type.Array(Type.Object({}, { additionalProperties: true })),
        ),
        path: Type.Optional(Type.String()),
        image: Type.Optional(
          Type.Object({
            type: Type.Literal("image"),
            mimeType: Type.Literal("image/png"),
            data: Type.String(),
          }),
        ),
      },
      { additionalProperties: true },
    ),
    async execute(_id, p, s, _u, ctx) {
      return inspectWorld(ctx, p, s);
    },
  });
}
