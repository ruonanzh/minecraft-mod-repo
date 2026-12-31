import assert from "node:assert/strict";
import test from "node:test";
import { importTestExtension } from "./extension-test-stubs.mjs";

const topics = {
  "import-structure": [/site card/i, /copy/i, /unchanged/i, /rotation/i, /approving a design or saving a position does not authorize import/i],
  "inspect-world": [/world/i, /snapshot/i, /terrain/i, /unchanged/i],
  "preview-structure": [/NBT/, /lighting/, /image/],
  "inspect-structure": [/NBT/, /materials/, /query/, /slice/],
  "render-structure-card": [/3D/, /links/, /NBT/],
  "find-game-asset": [/search/i, /extract/i, /model/i, /preview/i],
  "process-2d-asset": [/map/, /hue/, /gradient/, /mask/, /outline/],
  "preview-art": [/PNG/, /grid/, /cube/, /out/],
  "preview-model": [/JSON/i, /four/i, /bottom/i, /links/i],
  "render-art-card": [/feedback/, /PNG/, /id/, /consumeFeedback/],
  "check-game-paths": [/planned/, /actual/, /read.only|without writing/i],
  "try-set-game-dir": [/default/, /workspace state/],
  "set-game-dir": [/profileKey/, /workspace state/],
  "runtime-check": [/play/, /development/, /read.only/i, /client/, /ModLens/],
  "runtime-install": [/play/, /development/, /launcher profile/, /Gradle/, /client/, /ModLens/],
  "mod-lint": [/main JAR/, /Gradle/, /read.only|without changing/i],
  "mod-install": [/mods\//, /uninstall/, /record/],
  "inspect-game-code": [/search_source/, /read.*exact/, /NeoForge/],
  "inspect-game-api": [/search/, /members/, /signatures/],
  "inspect-game-data": [/search/, /read.*exact/, /translate/, /block_states/],
};

const tools = new Map();
for (const file of Object.keys(topics)) {
  const extension = await importTestExtension("../.pi/extensions/" + file + ".ts");
  extension.default({ registerTool: (tool) => tools.set(file, tool) });
}
const names = new Set([...tools.values()].map((tool) => tool.name));

for (const [file, concepts] of Object.entries(topics)) {
  test(file + " describes its own scope without workflow instructions", async () => {
    const { name, description, promptSnippet, promptGuidelines, parameters } = tools.get(file);
    if(file.startsWith("runtime-")){
      assert.deepEqual(Object.keys(parameters.properties ?? parameters).filter(k=>k!=="kind"), []);
      assert.doesNotMatch(JSON.stringify(promptGuidelines),/gametest|target=|mode=/i);
    }
    assert.ok(promptGuidelines.length);
    for (const line of promptGuidelines)
      assert.ok(line.split(/\W+/).includes(name), line);
    const metadata = [description, promptSnippet, ...promptGuidelines].join("\n");
    assert.doesNotMatch(
      metadata,
      /\b(?:run|call|use)\s+(?:`?\w+_\w+`?|this tool)\s+[^.\n]*\b(?:before|after|first|next|then)\b/i,
    );
    assert.doesNotMatch(
      metadata,
      /\b(?:first|next|then|finally|must|always|before [^,.\n]+|after [^,.\n]+),?\s+(?:run|call|use)\s+`?\w+_\w+\b/i,
    );
    for (const [, target] of metadata.matchAll(/\b(?:run|call|use)\s+`?(\w+_\w+)\b/gi))
      if (names.has(target))
        assert.equal(target, name, "Tool metadata must not direct another tool call");
    for (const concept of concepts) assert.match(metadata, concept);
  });
}
