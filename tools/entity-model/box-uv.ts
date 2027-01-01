// Native box UV edges in local pixel coordinates. The bottom runs upward.
export function boxUV(w: number, h: number, d: number) {
  return {
    top: [d, 0, d + w, d],
    bottom: [d + w, d, d + 2 * w, 0],
    left: [0, d, d, d + h],
    front: [d, d, d + w, d + h],
    right: [d + w, d, 2 * d + w, d + h],
    back: [2 * d + w, d, 2 * (d + w), d + h],
  } as const;
}
