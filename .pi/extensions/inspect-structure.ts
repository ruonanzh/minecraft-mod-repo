import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { inspectData } from "../lib/structure.ts";

const xyz = (description: string) =>
  Type.Optional(
    Type.Array(Type.Integer(), { minItems: 3, maxItems: 3, description }),
  );

export default function register(pi: ExtensionAPI) {
  pi.registerTool({
    name: "inspect_structure",
    label: "Inspect structure",
    description:
      "Inspect a structure NBT without changing it. Count materials, query blocks or read a horizontal or vertical slice.",
    promptSnippet:
      "Read material counts, block positions, states and slices from a structure NBT.",
    promptGuidelines: [
      "For inspect_structure, use summary for materials, query for coordinates or block IDs, and slice for a plane. Coordinates are zero-based [x, y, z].",
      "inspect_structure counts stored blocks, including explicit air. Empty positions have no record. In Code Mode use text(result.message).",
    ],
    parameters: Type.Object({
      input: Type.String({
        description: "NBT path relative to the bound mod or workspace root.",
      }),
      action: Type.Optional(
        Type.Union(
          [
            Type.Literal("summary"),
            Type.Literal("query"),
            Type.Literal("slice"),
          ],
          {
            description:
              "Default summary. Query groups identical adjacent blocks. Slice takes axis and at.",
          },
        ),
      ),
      block: Type.Optional(
        Type.String({
          description:
            "Filter by block ID, with or without the minecraft: prefix.",
        }),
      ),
      pos: xyz("Query one position [x, y, z] instead of a region."),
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
            "Maximum coordinate groups. Default 80. Counts include all matches.",
        }),
      ),
    }),
    outputSchema: Type.Object(
      {
        message: Type.String(),
        count: Type.Integer(),
        size: Type.Array(Type.Integer()),
        materials: Type.Optional(Type.Record(Type.String(), Type.Integer())),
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
      const { size, count, materials, missing, grid, runs, shown, issue } =
        data;
      if (issue === "SLICE")
        throw Error(
          "STRUCTURE_SLICE: Supply axis x, y or z and an integer coordinate in at.",
        );
      if (issue === "RANGE")
        throw Error(
          "STRUCTURE_RANGE: Use ordered coordinates from [0,0,0] through [" +
            size.map((n) => n - 1).join(",") +
            "].",
        );
      const plane = p.action === "slice" ? " | " + p.axis + "=" + p.at : "";
      const lines = [
        "PASS | " +
          count +
          " records | " +
          data.input +
          " | " +
          size.join("x") +
          plane,
      ];
      if (materials) {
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
      }
      const text = lines.join("\n");
      const message =
        text.length > 49000
          ? text.slice(0, 48800) + "\nTruncated. Request a smaller region."
          : text;
      const structuredContent = {
        input: data.input,
        count,
        size,
        message,
        ...(materials && {
          materials,
          blockEntities: data.blockEntities ?? 0,
          missing: missing ?? [],
        }),
        ...(runs && { runs, shown: shown ?? 0 }),
        ...(grid && { grid }),
      };
      return {
        content: [{ type: "text" as const, text: message }],
        details: { input: data.input, count, size },
        structuredContent,
      };
    },
  });
}
