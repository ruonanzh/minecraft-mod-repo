import { Type } from "typebox";
export const paletteParameter = Type.Optional(
  Type.Integer({
    minimum: 0,
    description: "Zero-based palette index for a structure template. Defaults to 0.",
  }),
);
export const siteParameters = {
  terrain: Type.Optional(
    Type.String({
      description:
        "Optional. Terrain snapshot from inspect_world extract or a simulation recipe. Use a path relative to the bound mod or workspace root.",
    }),
  ),
  at: Type.Optional(
    Type.Array(Type.Integer(), {
      minItems: 3,
      maxItems: 3,
      description:
        "Optional. Required with terrain. Minimum corner of the rotated building in world coordinates [x, y, z].",
    }),
  ),
  rotation: Type.Optional(
    Type.Union(
      [Type.Literal(0), Type.Literal(90), Type.Literal(180), Type.Literal(270)],
      {
        description: "Optional. Clockwise degrees with terrain. Defaults to 0.",
      },
    ),
  ),
};
