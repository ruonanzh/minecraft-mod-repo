import * as THREE from 'three';
import type { FaceDir, ModelElement, Vec3, ModelFace } from './modelResolver';
/** Corners in order top-left, top-right, bottom-right, bottom-left, as seen from outside the face. */
function faceCorners(dir: FaceDir, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): Vec3[] {
  switch (dir) {
    case 'north':
      return [[x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0]];
    case 'south':
      return [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]];
    case 'east':
      return [[x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1]];
    case 'west':
      return [[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]];
    case 'up':
      return [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    case 'down':
      return [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]];
  }
}

/** UVs Minecraft derives from the element bounds when a face omits `uv`. */
export function defaultUV(dir: FaceDir, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3): [number, number, number, number] {
  switch (dir) {
    case 'north':
      return [16 - x1, 16 - y1, 16 - x0, 16 - y0];
    case 'south':
      return [x0, 16 - y1, x1, 16 - y0];
    case 'east':
      return [16 - z1, 16 - y1, 16 - z0, 16 - y0];
    case 'west':
      return [z0, 16 - y1, z1, 16 - y0];
    case 'up':
      return [x0, z0, x1, z1];
    case 'down':
      return [x0, 16 - z1, x1, 16 - z0];
  }
}

function elementTransform(el: ModelElement): (v: Vec3) => Vec3 {
  const r = el.rotation;
  if (!r) return (v) => v;
  const origin = new THREE.Vector3(...r.origin);
  const q = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const deg = THREE.MathUtils.degToRad;
  if (r.axis && r.angle) {
    const axis = new THREE.Vector3(r.axis === 'x' ? 1 : 0, r.axis === 'y' ? 1 : 0, r.axis === 'z' ? 1 : 0);
    q.setFromAxisAngle(axis, deg(r.angle));
    if (r.rescale) {
      const s = 1 / Math.cos(deg(Math.abs(r.angle)));
      scale.set(r.axis === 'x' ? 1 : s, r.axis === 'y' ? 1 : s, r.axis === 'z' ? 1 : s);
    }
  } else {
    q.setFromEuler(new THREE.Euler(deg(r.x ?? 0), deg(r.y ?? 0), deg(r.z ?? 0), 'XYZ'));
  }
  return (v) => {
    const p = new THREE.Vector3(...v).sub(origin).applyQuaternion(q).multiply(scale).add(origin);
    return [p.x, p.y, p.z];
  };
}

export function quad(el: ModelElement,dir: FaceDir,face:ModelFace){
      const xf = elementTransform(el);
      const [u1, v1, u2, v2] = face.uv ?? defaultUV(dir, el.from, el.to);
      const uvs: [number, number][] = [[u1, v1], [u2, v1], [u2, v2], [u1, v2]].map(
        ([u, v]) => [u / 16, 1 - v / 16] as [number, number],
      );
      const k = (((face.rotation ?? 0) / 90) % 4 + 4) % 4;
      const rotated = uvs.map((_, i) => uvs[(i - k + 4) % 4]);
      return { corners: faceCorners(dir,el.from,el.to).map(xf), uv:rotated };
}
