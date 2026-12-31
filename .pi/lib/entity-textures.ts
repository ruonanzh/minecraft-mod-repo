type Texture = {
  entity: string;
  layer?: string;
  role:
    | "base"
    | "variant"
    | "wild"
    | "tame"
    | "angry"
    | "collar"
    | "armor"
    | "eyes"
    | "overlay";
};

// 1.21.1 stores several species together. A directory alone does not imply ownership.
const aliases = new Map([
  ["armorstand/wood", "armor_stand"],
  ["bear/polarbear", "polar_bear"],
  ["enderdragon/dragon", "ender_dragon"],
  ["guardian_elder", "elder_guardian"],
  ["horse/horse_skeleton", "skeleton_horse"],
  ["horse/horse_zombie", "zombie_horse"],
  ["slime/magmacube", "magma_cube"],
  ["turtle/big_sea_turtle", "turtle"],
]);

// Texture stems without a common prefix need an explicit association.
const variants = new Map([
  [
    "cat",
    "all_black black british_shorthair calico jellie persian ragdoll red siamese tabby white",
  ],
  ["fox", "fox_sleep snow_fox snow_fox_sleep"],
  ["rabbit", "brown caerbannog gold salt black toast white white_splotched"],
  ["llama", "brown creamy gray white"],
  [
    "horse",
    "horse_black horse_brown horse_chestnut horse_creamy horse_darkbrown horse_gray horse_white",
  ],
  ["bee", "bee_nectar bee_angry bee_angry_nectar"],
  ["strider", "strider_cold"],
  ["ghast", "ghast_shooting"],
  ["wither", "wither_invulnerable"],
]);

function texture(
  path: string,
  known: (id: string) => boolean,
): Texture | undefined {
  const [group, file] = path.split("/");
  function bind(id: string, role: Texture["role"]): Texture | undefined {
    if (known(id)) return { entity: "minecraft:" + id, role };
  }
  const alias = aliases.get(path);
  if (alias) return bind(alias, "base");
  if (path === "spider_eyes" || path === "phantom_eyes")
    return bind(group.split("_")[0], "eyes");
  if (!file) return bind(group, "base");
  if (
    group === file ||
    /^(cat|enderdragon|fish|hoglin|horse|illager|piglin|skeleton|spider|squid|zombie)$/.test(
      group,
    )
  ) {
    const body = bind(file, "base");
    if (body) return body;
  }
  if (path === "enderdragon/dragon_eyes") return bind("ender_dragon", "eyes");
  if (path === "enderdragon/dragon_exploding")
    return bind("ender_dragon", "overlay");
  if (path === "zombie/drowned_outer_layer") return bind("drowned", "overlay");
  if (path === "illager/vex_charging") return bind("vex", "variant");
  if (/^skeleton\/(bogged|stray)_overlay$/.test(path))
    return bind(file.split("_")[0], "overlay");
  if (/^cow\/(red|brown)_mooshroom$/.test(path))
    return bind("mooshroom", "variant");
  if (/^fish\/tropical_[ab]/.test(path))
    return bind(
      "tropical_fish",
      file.includes("pattern") ? "overlay" : "variant",
    );
  if (!known(group)) return;
  if (file === group + "_eyes") return bind(group, "eyes");
  if (file === group + "_collar") return bind(group, "collar");
  if (file === group + "_armor" || path.startsWith("horse/armor/"))
    return bind(group, "armor");
  if (
    /^(zombie_)?villager\/(type|profession|profession_level)\//.test(path) ||
    /^(wolf\/wolf_armor_|iron_golem\/iron_golem_crackiness_|horse\/horse_markings_|llama\/decor\/|sheep\/sheep_fur|pig\/pig_saddle|strider\/strider_saddle)/.test(
      path,
    )
  )
    return bind(group, "overlay");
  if (
    variants.get(group)?.split(" ").includes(file) ||
    (/^(frog|panda)$/.test(group) && file.endsWith("_" + group)) ||
    (/^(axolotl|parrot|shulker)$/.test(group) && file.startsWith(group + "_"))
  )
    return bind(group, "variant");
}

// Model layer names in 1.21.1. This lookup does not start Java during texture searches.
function modelLayer(key: string, { entity, role }: Texture) {
  const id = entity.slice(10);
  if (id === "tropical_fish") {
    const size = key.includes("tropical_a") ? "small" : "large";
    return entity + "_" + size + (role === "overlay" ? "#pattern" : "#main");
  }
  if (["dragon_fireball", "experience_orb", "pufferfish"].includes(id)) return;
  if (key.startsWith("entity/wolf/wolf_armor"))
    return "minecraft:wolf_armor#main";
  if (id === "cat" && role === "collar") return entity + "#collar";
  if (role === "armor") return id === "creeper" ? entity + "#armor" : undefined;
  if (role === "overlay") {
    if (id === "sheep") return entity + "#fur";
    if (["pig", "strider"].includes(id)) return entity + "#saddle";
    if (["bogged", "drowned", "stray"].includes(id)) return entity + "#outer";
    if (id === "llama") return entity + "#decor";
  }
  return entity + "#main";
}

export function entityTextures(
  keys: string[],
  en: Record<string, string>,
  paths: Set<string>,
  json: (key: string) => Record<string, string>,
) {
  const index = new Map<string, Texture>();
  const known = (id: string) => !!en["entity.minecraft." + id];
  for (const key of keys) {
    if (!key.startsWith("entity/")) continue;
    const value = texture(key.slice(7), known);
    if (value) index.set(key, value);
  }
  for (const path of paths) {
    if (
      !path.startsWith("data/minecraft/wolf_variant/") ||
      !path.endsWith(".json")
    )
      continue;
    try {
      const variant = json(path);
      for (const role of ["wild", "tame", "angry"] as const) {
        const key = variant[role + "_texture"]?.replace(/^minecraft:/, "");
        if (key?.startsWith("entity/"))
          index.set(key, { entity: "minecraft:wolf", role });
      }
    } catch {
      // Other textures remain searchable even if a variant cannot be read.
    }
  }
  for (const [key, info] of index) {
    const layer = modelLayer(key, info);
    if (layer) info.layer = layer;
  }
  return index;
}

export function entityScore(
  key: string,
  texture: Texture,
  query: string,
  names: string[],
) {
  const id = texture.entity.slice(10);
  if (query !== id && !names.some((s) => s.toLowerCase() === query)) return;
  if (texture.role === "base" || key === "entity/wolf/wolf") return 100;
  if (
    texture.role === "variant" ||
    /^entity\/wolf\/wolf_(tame|angry)$/.test(key)
  )
    return 99;
  if (["collar", "armor", "eyes"].includes(texture.role)) return 98;
  return texture.role === "overlay" ? 96 : 97;
}
