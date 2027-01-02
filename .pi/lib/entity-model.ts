import {
  entityLayerData,
  entityLayers,
  type EntityBone,
} from "./entity-layers.ts";
import { uvGuides, withFaceAlpha } from "./entity-uv.ts";
import { decodePng } from "./png.ts";
import { entityParts, renderEntityModel, uvBounds } from "./entity-geometry.ts";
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
  withBones = false,
) {
  const id = entity.trim().toLowerCase();
  if (!id) throw Error("ENTITY_MODEL: Supply a vanilla model ID or layer.");
  const layer =
    (id.includes(":") ? "" : "minecraft:") +
    id +
    (id.includes("#") ? "" : "#main");
  try {
    const data = withBones
      ? await entityLayerData(workspace, signal)
      : undefined;
    const layers = data?.layers ?? (await entityLayers(workspace, signal));
    const cubes = layers[layer];
    if (cubes)
      return {
        status: "PASS" as const,
        layer,
        cubes,
        bones: data?.bones[layer],
      };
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

type Face = ReturnType<typeof withFaceAlpha>[number]["faces"][number];

// The four UV corners follow the screen clockwise, starting at the upper left.
function faceText(
  { region, face, uv, alpha }: Face,
  width: number,
  height: number,
) {
  const bounds = uvBounds(uv);
  const label = "#" + region + " " + face + " [" + bounds.join(",") + "]";
  if (bounds[0] === bounds[2] || bounds[1] === bounds[3])
    return label + " | no area";
  if (
    bounds[0] >= width ||
    bounds[1] >= height ||
    bounds[2] <= 0 ||
    bounds[3] <= 0
  )
    return label + " | outside texture";
  function direction(to: number) {
    const i = uv[0] === uv[to] ? 1 : 0;
    const axis = i ? "V" : "U";
    const a = +uv[i].toFixed(3),
      b = +uv[to + i].toFixed(3);
    const first = Math.max(0, Math.floor(bounds[i]));
    const last = Math.min(i ? height : width, Math.ceil(bounds[2 + i])) - 1;
    return {
      edges: axis + "=" + a + "/" + b,
      pixels: axis + (a < b ? first : last) + ".." + (a < b ? last : first),
    };
  }
  const right = direction(2),
    down = direction(6);
  return (
    label +
    " top/bottom " +
    down.edges +
    " left/right " +
    right.edges +
    " | pixels right " +
    right.pixels +
    " down " +
    down.pixels +
    " | transparent " +
    alpha.transparent +
    "/" +
    alpha.total +
    (alpha.partial ? " partial " + alpha.partial + "/" + alpha.total : "")
  );
}

function boneSummary(bones: EntityBone[]) {
  return [
    "Bones: " +
      bones.length +
      " | Local pivots XYZ | Initial rotations in degrees",
    ...bones.map(
      (b) =>
        `${b.path} pivot=[${b.pivot}] rotation=[${b.rotation}] cubes=${b.cubes}`,
    ),
  ].join("\n");
}

export function entitySkin(
  catalog: ReturnType<typeof vanillaAssets>,
  layer: string,
  bones: EntityBone[],
  texture?: string,
) {
  const selected = texture ? assetKey(texture) : catalog.layerTexture(layer);
  if (!selected)
    return {
      layer,
      bones,
      ...unavailable(
        "No default texture for " + layer + ".\n" + boneSummary(bones),
        "Supply texture with a vanilla texture key to set the UV dimensions.",
      ),
    };
  const { width, height } = catalog.info(selected);
  return {
    status: "PASS" as const,
    selected,
    width,
    height,
    bytes: catalog.bytes(selected),
  };
}

export async function inspectEntityModel(
  workspace: string,
  catalog: ReturnType<typeof vanillaAssets>,
  key: string,
  texture: string | undefined,
  preview: boolean,
  signal?: AbortSignal,
  uvGuide: "texture" | "geometry" = "texture",
) {
  const model = await entityModel(workspace, key, signal, true);
  if (model.status !== "PASS")
    return { details: { status: model.status, message: model.message } };
  const { layer, cubes, bones = [] } = model;
  const skin = entitySkin(catalog, layer, bones, texture);
  if (skin.status !== "PASS") {
    const details = {
      layer,
      bones,
      status: skin.status,
      message: skin.message,
    };
    return { details };
  }
  const { selected, width, height, bytes } = skin;
  const source = decodePng(bytes);
  const parts = withFaceAlpha(entityParts(cubes, width, height), source);
  const lines = [
    `PASS | ${layer} | ${selected} ${width}x${height} | default pose | ${parts.length} cubes`,
    boneSummary(bones),
    "UV bounds [left,top,right,bottom] exclude the right and bottom edges. U increases right, V down on the texture.",
    "Edges and inclusive pixel ranges follow the named view. A decreasing range runs backwards. Matching numbers share a UV region.",
    ...(preview
      ? [
          uvGuide === "geometry"
            ? "Images: vanilla preview, numbered texture, solid geometry model."
            : "Images: vanilla preview, numbered texture, model with texture transparency.",
        ]
      : []),
  ];
  for (const { path, cube, sharedWith, faces } of parts) {
    lines.push(
      path +
        "#" +
        cube +
        (sharedWith.length ? " shared with " + sharedWith.join(", ") : ""),
      ...faces.map((f) => faceText(f, width, height)),
    );
    if (lines.join("\n").length >= 44000) {
      lines.push("Summary truncated. Read result.parts for all face UVs.");
      break;
    }
  }
  const details = {
    status: model.status,
    layer,
    texture: selected,
    width,
    height,
    bones,
    parts,
    message: lines.join("\n"),
  };
  if (!preview) return { details };
  const { uvMap, uvModel } = uvGuides(cubes, parts, source, uvGuide);
  const png = (data: Buffer) => ({
    type: "image" as const,
    mimeType: "image/png" as const,
    data: data.toString("base64"),
  });
  return {
    details,
    image: png(renderEntityModel(cubes, bytes)),
    uvMap: png(uvMap),
    uvModel: png(uvModel),
  };
}
