import { NbtIntArray, NbtString } from "../../vendor/structure/lodestone.mjs";

export function setSnapshotTags(root, site, blockEntities) {
  root.set("pi_site", new NbtString(JSON.stringify(site)));
  root.set("pi_block_entities", new NbtIntArray(blockEntities.flat()));
}
