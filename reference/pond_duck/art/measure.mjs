import { readFileSync } from "node:fs";
import {
  poseBounds,
  readModel,
  samplePose,
} from "../../../tools/entity-model/pose.ts";

// Run from the workspace root. The last argument is an optional earlier draft.
const [file, animation, part, earlier] = process.argv.slice(2);
function sample(file) {
  const model = readModel(JSON.parse(readFileSync(file, "utf8")));
  const clip = model.clips.find((c) => c.name === animation);
  if (!clip) throw Error("Unknown clip in " + file + ": " + animation);
  function lowest(time) {
    const bounds = poseBounds(samplePose(model, clip, time), part);
    if (!bounds) throw Error("No geometry for " + part + " in " + file);
    return bounds.groundHeight;
  }
  return { length: clip.length, lowest };
}
const current = sample(file);
const before = earlier && sample(earlier);
const rows = Array.from({ length: 9 }, (_, i) => {
  const time = (i * current.length) / 8;
  return {
    time,
    groundHeight: current.lowest(time),
    previous: before?.lowest(time),
  };
});
console.log(JSON.stringify(rows, null, 2));
