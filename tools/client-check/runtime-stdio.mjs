import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readRuntimeTargets } from "../../.pi/lib/runtime-pins.ts";

// Private stdio endpoint. Load only the ModLens MCP runtime tool.
const { runtimeAction, runtimeHub } = await import(
  pathToFileURL(resolve("runtime/dist/tools/runtime.js")).href
);
const { modLens } = readRuntimeTargets();
const lines = createInterface({ input: process.stdin });
lines.on("close", async () => {
  await runtimeHub.close();
  process.exit(0);
});
for await (const line of lines) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  const response = { jsonrpc: "2.0", id };
  try {
    if (method === "initialize") {
      response.result = {
        protocolVersion: "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "modlens-runtime", version: modLens },
      };
    } else if (method === "tools/list") {
      response.result = { tools: [{ name: "runtime", inputSchema: {
        type: "object", required: ["action"],
        properties: { action: { enum: ["setup", "sessions", "status", "command"] } },
      } }] };
    } else if (method === "tools/call" && params.name === "runtime" &&
        ["setup", "sessions", "status", "command"].includes(params.arguments.action)) {
      const result = await runtimeAction(params.arguments);
      response.result = { content: [{ type: "text", text: JSON.stringify(result) }] };
    } else response.error = { code: -32601, message: "Unsupported method" };
  } catch {
    response.error = { code: -32603, message: "ModLens runtime failed" };
  }
  console.log(JSON.stringify(response));
}
