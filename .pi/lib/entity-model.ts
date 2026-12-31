import { entityLayers } from "./entity-layers.ts";
import { entityParts, renderEntityModel } from "./entity-geometry.ts";
import { assetKey, type vanillaAssets } from "./asset-index.ts";
import { PathIssue, pathResult } from "./game-paths.ts";

function unavailable(reason: string, next: string) {
  return {
    status: "PARTIAL" as const,
    message: "PARTIAL: " + reason + "\nNEXT: " + next,
  };
}

export async function entityModel(
  workspace: string,
  entity: string,
  signal?: AbortSignal,
) {
  const id = entity.trim().toLowerCase();
  if (!id) throw Error("ENTITY_MODEL: Supply a vanilla model ID or layer.");
  const layer =
    (id.includes(":") ? "" : "minecraft:") +
    id +
    (id.includes("#") ? "" : "#main");
  try {
    const layers = await entityLayers(workspace, signal);
    const cubes = layers[layer];
    if (cubes) return { status: "PASS" as const, layer, cubes };
    const prefix = layer.split("#")[0];
    const similar = Object.keys(layers)
      .filter((k) => k.startsWith(prefix))
      .slice(0, 8);
    return unavailable(
      "Unknown vanilla model layer " + layer + ".",
      similar.length
        ? "Choose a layer from " + similar.join(", ") + "."
        : "Check the layer in find_game_asset texture search results.",
    );
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof PathIssue) {
      const issue = pathResult(() => {
        throw error;
      });
      return { status: "FAIL" as const, message: issue.content[0].text };
    }
    const reason = (error as Error).message;
    if (
      /^(ENTITY_MAPPINGS_MISSING|JAVA_21_MISSING|INVALID_VERSION_LIBRARIES|INVALID_PLAY_LIBRARY|INVALID_CLASSPATH)/.test(
        reason,
      )
    )
      return unavailable(
        reason,
        "Run check_runtime to identify missing local files. Retry after setup.",
      );
    throw error;
  }
}

export async function inspectEntityModel(
  workspace: string,
  catalog: ReturnType<typeof vanillaAssets>,
  key: string,
  texture: string | undefined,
  preview: boolean,
  signal?: AbortSignal,
) {
  const model = await entityModel(workspace, key, signal);
  if (model.status !== "PASS")
    return { details: { status: model.status, message: model.message } };
  const { layer, cubes } = model;
  const selected = texture ? assetKey(texture) : catalog.layerTexture(layer);
  if (!selected)
    return {
      details: unavailable(
        "No default texture for " + layer + ".",
        "Supply texture with a vanilla texture key to set the UV dimensions.",
      ),
    };
  const { width, height } = catalog.info(selected);
  const parts = entityParts(cubes, width, height);
  const lines = [
    `PASS | ${layer} | ${selected} ${width}x${height} | default pose | ${parts.length} cubes`,
    "UV pixel bounds [left,top,right,bottom] from the top left. See parts[].faces[].uv for all four corners.",
  ];
  for (const { path, cube, sharedWith, faces } of parts) {
    const boxes = faces.map(({ face, uv }) => {
      const [x, y, , , u, v] = uv;
      const bounds = [
        Math.min(x, u),
        Math.min(y, v),
        Math.max(x, u),
        Math.max(y, v),
      ];
      return face + "[" + bounds.map((x) => +x.toFixed(3)).join(",") + "]";
    });
    lines.push(
      path +
        "#" +
        cube +
        " " +
        boxes.join(" ") +
        (sharedWith.length ? " shared with " + sharedWith.join(", ") : ""),
    );
    if (lines.length >= 180 || lines.join("\n").length >= 45000) {
      lines.push("Summary truncated. Read result.parts for all face UVs.");
      break;
    }
  }
  const image = preview
    ? {
        type: "image" as const,
        mimeType: "image/png" as const,
        data: renderEntityModel(cubes, catalog.bytes(selected)).toString(
          "base64",
        ),
      }
    : undefined;
  const details = {
    status: model.status,
    layer,
    texture: selected,
    width,
    height,
    parts,
    message: lines.join("\n"),
  };
  return { details, image };
}
