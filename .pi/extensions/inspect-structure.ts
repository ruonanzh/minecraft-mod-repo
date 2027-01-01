import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { inspectData } from "../lib/structure.ts";
import { paletteParameter, siteParameters } from "../lib/structure-options.ts";

const xyz = (description: string) =>
  Type.Optional(
    Type.Array(Type.Integer(), { minItems: 3, maxItems: 3, description }),
  );

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_structure",
    label: "Inspect structure",
    description:
      "Inspect a structure NBT without changing it. Count materials, query blocks or read a horizontal or vertical slice. Read stored block entity data from a template. List template entities and their local positions. Read surface heights and block IDs. Estimate walking routes between foot positions. Inspect the combined scene with site.",
    promptSnippet:
      "Read material counts, block positions, states and slices from a structure NBT. List template entities and their local positions. Read surface heights and block IDs. Estimate walking routes between foot positions. Inspect the combined scene with site.",
    promptGuidelines: [
      "For inspect_structure, use summary for materials, query for coordinates or block IDs, and slice for a plane. Coordinates are local by default. With site, inspect_structure reads the building on its terrain snapshot. Site queries use world coordinates, including heights and route endpoints.",
      "For inspect_structure, use entities without site to read template entities. Set includeNbt to read their stored data.",
      "For adjacent blocks, call inspect_structure once with query and inclusive from and to corners. Use pos for one block.",
      "For inspect_structure, use query with includeNbt to read result.blockEntityData by position, including LootTable when present.",
      "For inspect_structure, heightmap returns heights and block IDs by row. Read result.grid.rows and result.grid.legend for a top-down material map when available. Use ignore to skip blocks such as water.",
      "For inspect_structure, reachability checks routes from start to targets at foot height, including stairs and ladders. This is a static estimate.",
      "inspect_structure counts stored blocks, including explicit air. Empty positions have no record. In Code Mode, use text(result.message) for a summary. For analysis, use the structured results from inspect_structure.",
      "For inspect_structure, reuse result.heightmap.heights and result.heightmap.blocks across columns. Add result.heightmap.origin for world coordinates on standalone terrain snapshots.",
      "For inspect_structure, use store and load to reuse small heightmaps or selected rows across Code Mode calls. Refresh them when the snapshot or filters change.",
      "For inspect_structure, use result.runs for block ranges and states, result.grid for slices and surface maps and result.materials for counts. See docs/structure/terrain.md for Code Mode examples.",
    ],
    parameters: Type.Object({
      palette: paletteParameter,
      input: Type.String({
        description: "NBT path relative to the bound mod or workspace root.",
      }),
      site: Type.Optional(
        Type.Object({
          terrain: Type.String({
            description: "Terrain snapshot from inspect_world extract or a simulation recipe.",
          }),
          at: Type.Array(Type.Integer(), {
            minItems: 3,
            maxItems: 3,
            description:
              "Minimum world corner [x, y, z] of the rotated building.",
          }),
          rotation: siteParameters.rotation,
        }),
      ),
      action: Type.Optional(
        Type.Union(
          [
            Type.Literal("summary"),
            Type.Literal("query"),
            Type.Literal("entities"),
            Type.Literal("slice"),
            Type.Literal("heightmap"),
            Type.Literal("reachability"),
          ],
          {
            description:
              "Optional. Defaults to summary. Query groups identical adjacent blocks. Entities lists template entities without site. Slice takes axis and at. Heightmap reads the highest remaining block in each column. Reachability takes start and targets.",
          },
        ),
      ),
      ignore: Type.Optional(
        Type.Array(Type.String(), {
          description:
            "Optional. Block IDs to skip for heightmap, with or without the minecraft: prefix. Defaults to skipping only air.",
        }),
      ),
      start: xyz(
        "Required for reachability. Starting foot position [x, y, z] above the floor.",
      ),
      targets: Type.Optional(
        Type.Array(Type.Array(Type.Integer(), { minItems: 3, maxItems: 3 }), {
          minItems: 1,
          description:
            "Required for reachability. Destination foot positions [x, y, z].",
        }),
      ),
      openDoors: Type.Optional(
        Type.Boolean({
          description:
            "Optional. Allow opening wooden doors and fence gates for reachability. Defaults to false.",
        }),
      ),
      block: Type.Optional(
        Type.String({
          description:
            "Filter by block ID, with or without the minecraft: prefix.",
        }),
      ),
      pos: xyz("Query one position [x, y, z] instead of a region."),
      includeNbt: Type.Optional(
        Type.Boolean({
          description:
            "Optional. Include stored block entity data for query or stored entity data for entities. Defaults to false.",
        }),
      ),
      from: xyz("Inclusive lower corner [x, y, z]. Defaults to the origin."),
      to: xyz(
        "Inclusive upper corner [x, y, z]. Defaults to the last position.",
      ),
      axis: Type.Optional(
        Type.Union([Type.Literal("x"), Type.Literal("y"), Type.Literal("z")], {
          description: "Fixed slice axis. Use y for a horizontal slice.",
        }),
      ),
      at: Type.Optional(
        Type.Integer({ description: "Coordinate along the fixed slice axis." }),
      ),
      limit: Type.Optional(
        Type.Integer({
          minimum: 1,
          maximum: 200,
          description:
            "Optional. Maximum coordinate groups or template entities. Defaults to 80. Counts include all matches.",
        }),
      ),
    }),
    outputSchema: Type.Object(
      {
        message: Type.String(),
        count: Type.Integer(),
        size: Type.Array(Type.Integer()),
        origin: Type.Optional(Type.Array(Type.Integer())),
        outside: Type.Optional(Type.Integer()),
        heightmap: Type.Optional(
          Type.Object({
            from: Type.Array(Type.Integer()),
            to: Type.Array(Type.Integer()),
            origin: Type.Optional(Type.Array(Type.Integer())),
            heights: Type.Array(
              Type.Array(Type.Union([Type.Integer(), Type.Null()])),
            ),
            blocks: Type.Array(
              Type.Array(Type.Union([Type.String(), Type.Null()])),
            ),
          }),
        ),
        reachableCount: Type.Optional(Type.Integer()),
        targets: Type.Optional(
          Type.Array(
            Type.Object({
              position: Type.Array(Type.Integer()),
              reachable: Type.Boolean(),
              nearestReachable: Type.Optional(Type.Array(Type.Integer())),
              reason: Type.Optional(Type.String()),
            }),
          ),
        ),
        limitations: Type.Optional(Type.Array(Type.String())),
        materials: Type.Optional(Type.Record(Type.String(), Type.Integer())),
        entities: Type.Optional(
          Type.Array(Type.Object({
            id: Type.String(),
            pos: Type.Array(Type.Number()),
            blockPos: Type.Array(Type.Integer()),
            rotation: Type.Optional(Type.Array(Type.Number())),
            nbt: Type.Optional(Type.Object({}, { additionalProperties: true })),
          })),
        ),
        blockEntityData: Type.Optional(
          Type.Array(
            Type.Object({
              pos: Type.Array(Type.Integer()),
              nbt: Type.Object({}, { additionalProperties: true }),
            }),
          ),
        ),
        nbtTruncated: Type.Optional(Type.Boolean()),
        missing: Type.Optional(Type.Array(Type.String())),
        runs: Type.Optional(
          Type.Array(
            Type.Object({
              from: Type.Array(Type.Integer()),
              to: Type.Array(Type.Integer()),
              state: Type.String(),
            }),
          ),
        ),
        grid: Type.Optional(Type.Object({}, { additionalProperties: true })),
      },
      { additionalProperties: true },
    ),
    async execute(_id, p, signal, _u, ctx) {
      signal?.throwIfAborted();
      const data = await inspectData(ctx, p);
      const {
        size,
        count,
        materials,
        missing,
        grid,
        runs,
        shown,
        issue,
        heightmap,
      } = data;
      const { origin, outside } = data;
      const siteInfo = origin && { origin, outside: outside ?? 0 };
      const coordinates = origin ? "World" : "Local";
      const siteNote = origin
        ? " | World coordinates | " + outside + " outside the snapshot."
        : "";
      const first = origin ?? [0, 0, 0];
      const last = size.map((n, i) => first[i] + n - 1);
      const bounds = "[" + first + "] through [" + last + "].";
      if (issue === "REACHABILITY")
        throw Error(
          "STRUCTURE_REACHABILITY: " +
            data.reason +
            (origin ? ". World bounds " + bounds : ""),
        );
      if (data.access) {
        const { targets, reachableCount, limitations } = data.access;
        const reached = targets.filter((t) => t.reachable).length;
        const status =
          reached === count ? "PASS" : limitations.length ? "PARTIAL" : "WARN";
        const report = [
          status + " | Static route estimate | " + data.input + siteNote,
          "Start [" +
            p.start +
            "] | " +
            reached +
            "/" +
            count +
            " targets | " +
            reachableCount +
            " reachable foot positions",
          ...targets.map(
            ({ position, reachable, reason, nearestReachable }) =>
              "[" +
              position +
              "] " +
              (reachable ? "reachable" : "unreached: " + reason) +
              (nearestReachable ? " | nearest [" + nearestReachable + "]" : ""),
          ),
        ];
        if (limitations.length)
          report.push(
            "Treated as obstacles during search: " +
              limitations.slice(0, 12).join(", "),
          );
        if (status === "PARTIAL")
          report.push(
            "NEXT: Inspect the route near unreached targets. Unsupported blocks can affect this estimate.",
          );
        const text = report.join("\n");
        const message =
          text.length > 49000
            ? text.slice(0, 48600) +
              "\nTruncated.\nNEXT: Request fewer targets."
            : text;
        return {
          content: [{ type: "text" as const, text: message }],
          details: { input: data.input, count, size },
          structuredContent: {
            input: data.input,
            count,
            size,
            message,
            ...siteInfo,
            ...data.access,
          },
        };
      }
      if (issue === "SLICE")
        throw Error(
          "STRUCTURE_SLICE: Supply axis x, y or z and an integer coordinate in at.",
        );
      if (issue === "RANGE")
        throw Error("STRUCTURE_RANGE: Use ordered coordinates from " + bounds);
      const plane = p.action === "slice" ? " | " + p.axis + "=" + p.at : "";
      const lines = [
        "PASS | " +
          count +
          (heightmap ? " nonempty columns | " : " records | ") +
          data.input +
          " | " +
          size.join("x") +
          plane +
          siteNote,
      ];
      if (data.entities) {
        lines[0] = "PASS | Template entities | " + data.input + " | " + shown + "/" + count;
        for (const { id, pos, rotation, nbt } of data.entities)
          lines.push(id + " | Local [" + pos + "]" +
            (rotation ? " | Rotation [" + rotation + "]" : "") +
            (nbt ? " | " + JSON.stringify(nbt) : ""));
        if (data.nbtTruncated) lines.push("Truncated entity NBT.");
      } else if (heightmap) {
        const { from, to, origin, heights, blocks } = heightmap;
        const codes = new Map<string, string>();
        const rows = heights.map((row, z) => {
          const cells = row.map((y, x) => {
            const id = blocks[z][x];
            if (id === null) return ".";
            if (grid) return String(y);
            if (!codes.has(id)) {
              const i = codes.size;
              codes.set(
                id,
                String.fromCharCode(65 + (i % 26)) +
                  (i < 26 ? "" : Math.floor(i / 26)),
              );
            }
            return String(y) + codes.get(id);
          });
          return "z=" + (from[2] + z) + " " + cells.join(" ");
        });
        lines.push(
          coordinates +
            " [" +
            from +
            "] to [" +
            to +
            (grid
              ? "] | Surface materials. X increases across each row. Z increases down the map. . = empty"
              : "] | X increases across each row. Cells show Y and block code. . = empty"),
        );
        if (origin)
          lines.push(
            "World origin [" +
              origin +
              "] | Add the origin to local coordinates.",
          );
        if (grid) {
          lines.push(
            ...Object.entries(grid.legend).map(
              ([code, id]) => code + " = " + id,
            ),
            ...grid.rows,
            coordinates + " heights by row.",
          );
        } else {
          for (const [id, code] of codes) lines.push(code + " = " + id);
        }
        for (const row of rows) lines.push(row);
      } else if (materials) {
        lines.push(
          Object.keys(materials).length +
            " materials | " +
            data.blockEntities +
            " blocks with NBT",
          "Missing Lodestone definitions: " + (missing?.join(", ") || "none"),
          ...Object.entries(materials).map(([id, n]) => id + " " + n),
        );
      } else if (grid) {
        lines.push(
          "Columns start at " +
            grid.columns +
            "=" +
            grid.firstColumn +
            " and increase. Rows start at " +
            grid.vertical +
            "=" +
            grid.firstRow +
            (grid.vertical === "y" ? " and decrease." : " and increase."),
          ". = no matching record",
          ...grid.rows,
          ...Object.entries(grid.legend).map(([code, id]) => code + " = " + id),
        );
      } else {
        if (shown !== count)
          lines.push(
            "Showing " +
              shown +
              " records. Narrow the region or filter by block ID.",
          );
        for (const { from, to, state } of runs ?? []) {
          lines.push(
            from
              .map(
                (n, i) =>
                  "xyz"[i] + "=" + n + (n === to[i] ? "" : ".." + to[i]),
              )
              .join(" ") +
              " " +
              state,
          );
        }
        if (!count && p.pos && !p.block)
          lines.push(
            "No stored block at this position. Explicit air has its own record.",
          );
        if (data.blockEntityData) {
          lines.push("Block entities: " + data.blockEntityData.length);
          for (const { pos, nbt } of data.blockEntityData)
            lines.push("[" + pos + "] " + JSON.stringify(nbt));
          if (data.nbtTruncated)
            lines.push("Truncated. Request a smaller region.");
        }
      }
      const text = lines.join("\n");
      const message =
        Buffer.byteLength(text) > 49000
          ? Buffer.from(text).subarray(0, 48800).toString() +
            "\nTruncated. Request a smaller region."
          : text;
      const structuredContent = {
        input: data.input,
        count,
        size,
        message,
        ...siteInfo,
        ...(materials && {
          materials,
          blockEntities: data.blockEntities ?? 0,
          missing: missing ?? [],
        }),
        ...(runs && { runs, shown: shown ?? 0 }),
        ...(data.entities && {
          entities: data.entities,
          shown,
          nbtTruncated: data.nbtTruncated,
        }),
        ...(data.blockEntityData && {
          blockEntityData: data.blockEntityData,
          nbtTruncated: data.nbtTruncated,
        }),
        ...(grid && { grid }),
        ...(heightmap && { heightmap }),
      };
      return {
        content: [{ type: "text" as const, text: message }],
        details: { input: data.input, count, size },
        structuredContent,
      };
    },
  });
}
