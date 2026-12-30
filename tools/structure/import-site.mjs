import { NbtFile, Structure } from "../../vendor/structure/lodestone.mjs";
import { readArea } from "./anvil.mjs";
import { createOverlay } from "./overlay.mjs";

function control(controls, key, fallback) {
  const raw = Object.hasOwn(controls, key) ? controls[key] : fallback;
  const value = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
  if (!Number.isSafeInteger(value)) throw Error("Invalid " + key + ".");
  return value;
}

// Read the same embedded assets and saved controls the site editor displays.
export function readSiteCard(html) {
  try {
    const section = html.match(
      /<section\b[^>]*\bdata-mc-structure="([^"]+)"[^>]*\bdata-site="([^"]+)"[^>]*>/i,
    );
    if (!section) throw Error("Missing structure or terrain snapshot.");
    const site = JSON.parse(
      section[2]
        .replaceAll("&quot;", '"')
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&amp;", "&"),
    );
    const { world, dimension, origin } = site;
    const { root } = NbtFile.read(Buffer.from(site.terrain, "base64"));
    const info = JSON.parse(root.getString("pi_site"));
    if (
      typeof world !== "string" ||
      !/^(instance|launcher)\/[^/\\]+$/.test(world) ||
      /\/\.{1,2}$/.test(world) ||
      !["overworld", "the_nether", "the_end"].includes(dimension) ||
      info.world !== world ||
      info.dimension !== dimension ||
      !Array.isArray(origin) ||
      origin.length !== 3 ||
      !origin.every(Number.isSafeInteger) ||
      JSON.stringify(origin) !== JSON.stringify(info.origin)
    ) {
      throw Error(
        "The world, dimension or origin does not match the terrain snapshot.",
      );
    }
    const script = html.match(
      /<script\b[^>]*\bid="pi-page-feedback"[^>]*>([\s\S]*?)<\/script>/i,
    );
    if (!script && html.includes('id="pi-page-feedback"'))
      throw Error("Incomplete saved site.");
    const controls = script ? (JSON.parse(script[1]).controls ?? {}) : {};
    if (typeof controls !== "object" || Array.isArray(controls))
      throw Error("Invalid saved controls.");
    const at = ["siteX", "siteY", "siteZ"].map((key, i) =>
      control(controls, key, site.at[i]),
    );
    const rotation = control(controls, "siteRotation", site.rotation);
    if (![0, 90, 180, 270].includes(rotation))
      throw Error("Invalid site rotation.");

    const nbt = Buffer.from(section[1], "base64");
    const template = NbtFile.read(nbt).root;
    if (template.has("palettes"))
      throw Error("Multiple palettes are unsupported.");
    if (template.getList("entities").getItems().length)
      throw Error("Template entities are unsupported.");
    if (
      template
        .getList("palette")
        .getItems()
        .some((entry) => !entry.getString("Name").startsWith("minecraft:"))
    )
      throw Error("Only vanilla blocks are supported.");
    const building = Structure.fromNbt(template);
    const ground = Structure.fromNbt(root);
    const positions = root.getIntArray("pi_block_entities").toSimplifiedJson();
    const entities = [];
    for (let i = 0; i < positions.length; i += 3)
      entities.push(positions.slice(i, i + 3));
    return {
      world,
      dimension,
      at,
      rotation,
      nbt,
      origin,
      building,
      ground,
      entities,
    };
  } catch (error) {
    throw Error("SITE_CARD: " + error.message);
  }
}

// Overlay onto an empty snapshot to get exactly the rotated writes, including
// explicit air. Empty margins, holes and structure_void leave the world alone.
async function checkTargets(site, regionDir, code, check) {
  const { origin, ground, building, at, rotation } = site;
  const blank = new Structure(ground.getSize());
  const { scene, stats } = createOverlay(blank, building, origin)(at, rotation);
  if (stats.outside)
    throw Error(code + ": Placement extends beyond the terrain snapshot.");
  if (!stats.placed) throw Error(code + ": Empty placement.");
  const targets = scene.getBlocks();
  const from = [...ground.getSize()],
    to = [0, 0, 0];
  for (const { pos } of targets)
    for (let i = 0; i < 3; i++) {
      from[i] = Math.min(from[i], pos[i]);
      to[i] = Math.max(to[i], pos[i]);
    }
  const world = (pos) => pos.map((n, i) => n + origin[i]);
  const area = await readArea(regionDir, world(from), world(to));
  const missing = new Set(area.missing.map(({ x, z }) => [x, z].join(",")));
  const entities = new Set(area.entities.map(String));
  for (const { pos, state } of targets) {
    const coord = world(pos);
    if (
      missing.has(
        [Math.floor(coord[0] / 16), Math.floor(coord[2] / 16)].join(","),
      )
    )
      throw Error(code + ": Missing chunk at " + coord + ".");
    const local = pos.map((n, i) => n - from[i]);
    check({
      pos,
      coord,
      state,
      actual: area.scene.getBlock(local)?.state,
      entity: entities.has(String(local)),
    });
  }
  return { area, origin: world(from) };
}

export async function inspectSite(site, regionDir) {
  const { ground, building, entities, at, rotation } = site;
  const markers = new Set(entities.map(String));
  const { area, origin } = await checkTargets(
    site,
    regionDir,
    "SITE_CHANGED",
    ({ pos, coord, actual, entity }) => {
      const before = ground.getBlock(pos)?.state;
      const same = before ? actual && before.equals(actual) : !actual;
      if (!same || markers.has(String(pos)) !== entity)
        throw Error(
          "SITE_CHANGED: Block or block entity changed at " + coord + ".",
        );
    },
  );
  const { stats } = createOverlay(
    area.scene,
    building,
    origin,
    area.entities,
  )(at, rotation);
  return { stats };
}

export async function verifySite(site, regionDir) {
  let total = 0,
    stateDifferences = 0,
    firstDifference;
  await checkTargets(
    site,
    regionDir,
    "PLACEMENT_MISMATCH",
    ({ state, coord, actual }) => {
      total++;
      // Anvil omits all three air variants from its cropped structure.
      const id = state.getName().toString();
      if (
        actual
          ? !state.is(actual.getName())
          : ![
              "minecraft:air",
              "minecraft:cave_air",
              "minecraft:void_air",
            ].includes(id)
      )
        throw Error(
          "PLACEMENT_MISMATCH: Expected " + id + " at " + coord + ".",
        );
      if (actual && !state.equals(actual)) {
        stateDifferences++;
        firstDifference ??= coord;
      }
    },
  );
  return { total, stateDifferences, firstDifference };
}
