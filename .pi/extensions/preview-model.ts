import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { artDirectory } from "../lib/art.ts";
import { previewModel, views } from "../lib/model-preview.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "preview_model",
    label: "Preview model",
    description:
      "Preview a static Java model from the bound mod. Show four views or a single view, including the bottom. Use focus to center and enlarge matching parts.",
    promptSnippet:
      "Render a model JSON and local textures without changing files. Return the image and editable model links.",
    promptGuidelines: [
      "`preview_model` defaults to four views. In Code Mode, use image(result.image) for the preview and text(result.message) for status and links.",
    ],
    parameters: Type.Object({
      input: Type.String({
        description:
          "Model JSON path relative to the bound mod or workspace root.",
      }),
      view: Type.Optional(Type.Union(views.map((v) => Type.Literal(v)))),
      focus: Type.Optional(
        Type.String({
          description:
            "Case-insensitive part name fragment. Frame all matches together and keep surrounding geometry visible.",
        }),
      ),
      name: Type.Optional(
        Type.String({
          description:
            "Localized model label for chat and Final Mod Page links.",
        }),
      ),
    }),
    outputSchema: Type.Object({
      message: Type.String(),
      image: Type.Object({
        type: Type.Literal("image"),
        data: Type.String(),
        mimeType: Type.Literal("image/png"),
      }),
    }),
    async execute(_id, p, _s, _u, ctx) {
      const { workspace, mod } = await artDirectory(
        ctx,
        "Model previews require a mod session.",
      );
      const { png, details, message } = previewModel(workspace, mod, p);
      const image = {
        type: "image" as const,
        data: png.toString("base64"),
        mimeType: "image/png" as const,
      };
      return {
        content: [{ type: "text", text: message }, image],
        structuredContent: { message, image },
        details,
      };
    },
  });
}
