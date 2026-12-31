type Model = { elements: { name?: string }[]; textures: Record<string, string>; chain: string[] };
type Attribute = { constructor: new (values: number[], size: number) => Attribute };
type Geometry = {
  missing: Set<string>;
  obj: { geometry: { attributes: { position: Attribute; uv: Attribute } } };
  quads: { tex: PixelImage; elementIndex: number; face: string; shade: number }[];
};
type PixelImage = { w: number; h: number; p: Uint8Array | Uint8ClampedArray };
export type ModelView = "four" | "perspective" | "front" | "back" | "left" | "right" | "top" | "bottom";
export declare function resolve(json: unknown, lookup?: (path: string) => unknown): Model;
export declare function scene(m: Model, textures: Record<string, PixelImage>): Geometry;
export declare function modelTextures(m: Model): string[];
export declare function contact(geometry: Geometry, side: number, focus?: Set<number>): Uint8ClampedArray;
export declare function renderView(geometry: Geometry, view?: ModelView, focus?: Set<number>): Uint8ClampedArray;
