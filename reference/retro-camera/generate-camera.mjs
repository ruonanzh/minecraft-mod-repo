import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(ROOT, 'src/main/resources/assets/retro_camera');
const TEXDIR = path.join(ASSETS, 'textures/block');
const MODELDIR = path.join(ASSETS, 'models/block');
fs.mkdirSync(TEXDIR, { recursive: true });
fs.mkdirSync(MODELDIR, { recursive: true });

/* ------------------------------------------------------------------ */
/* Small PNG writer and deterministic drawing helpers                  */
/* ------------------------------------------------------------------ */

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = crcTable[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([len, name, data, crc]);
}

function writePng(file, image) {
  const { w, h, data } = image;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    Buffer.from(data.buffer, data.byteOffset + y * w * 4, w * 4).copy(raw, y * stride + 1);
  }
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(file, png);
}

function newImg(w, h) {
  return { w, h, data: new Uint8ClampedArray(w * h * 4) };
}

function setPx(img, x, y, [r, g, b], a = 1) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = (y * img.w + x) * 4;
  img.data[i] = Math.round(r);
  img.data[i + 1] = Math.round(g);
  img.data[i + 2] = Math.round(b);
  img.data[i + 3] = Math.round(a * 255);
}

function blendPx(img, x, y, [r, g, b], alpha = 1) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = (y * img.w + x) * 4;
  const a0 = img.data[i + 3] / 255;
  const a = Math.min(1, Math.max(0, alpha));
  const outA = a + a0 * (1 - a);
  if (outA <= 0) return;
  img.data[i] = Math.round((r * a + img.data[i] * a0 * (1 - a)) / outA);
  img.data[i + 1] = Math.round((g * a + img.data[i + 1] * a0 * (1 - a)) / outA);
  img.data[i + 2] = Math.round((b * a + img.data[i + 2] * a0 * (1 - a)) / outA);
  img.data[i + 3] = Math.round(outA * 255);
}

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function rnd(x, y, seed = 0) {
  let n = Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263) ^ Math.imul(seed + 7, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

function voronoiEdge(x, y, cell, seed) {
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  let f1 = 1e9;
  let f2 = 1e9;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = gx + ox;
      const cy = gy + oy;
      const px = (cx + 0.15 + 0.7 * rnd(cx, cy, seed)) * cell;
      const py = (cy + 0.15 + 0.7 * rnd(cx, cy, seed + 19)) * cell;
      const d = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return f2 - f1;
}

function angleDiff(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function roundedSdf(px, py, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const hx = (x1 - x0) / 2 - r;
  const hy = (y1 - y0) / 2 - r;
  const dx = Math.abs(px - cx) - hx;
  const dy = Math.abs(py - cy) - hy;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

/* ------------------------------------------------------------------ */
/* Textures                                                            */
/* ------------------------------------------------------------------ */

function drawCream() {
  const img = newImg(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = (rnd(x, y, 3) - 0.5) * 3.2;
      let r = 242 + n;
      let g = 228 + n * 0.92;
      let b = 198 + n * 0.82;
      // faint enamel / cream plastic brushing
      if ((y + Math.floor(x / 7)) % 8 === 2 && (x * 3 + y) % 9 < 6) {
        r += 1.6;
        g += 1.6;
        b += 1.3;
      }
      // very faint warm flecks, kept subtle so large flat faces stay clean
      const speck = rnd(x, y, 29);
      if (speck > 0.982) {
        r -= 5;
        g -= 6;
        b -= 7;
      } else if (speck < 0.03) {
        r += 2;
        g += 2;
        b += 1.5;
      }
      setPx(img, x, y, [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)]);
    }
  }
  return img;
}

function leatherBase(x, y, seed) {
  const edge = voronoiEdge(x, y, 5, seed);
  let v = (rnd(x, y, seed + 11) - 0.5) * 11;
  if (edge < 1.05) v -= 15;
  else if (edge < 1.7) v += 4;
  const speck = rnd(x, y, seed + 23);
  if (speck > 0.962) v -= 9;
  else if (speck < 0.03) v += 7;
  return [clamp(157 + v, 0, 255), clamp(93 + v * 0.82, 0, 255), clamp(49 + v * 0.62, 0, 255)];
}

function leatherFill(img, x, y, seed, edgePad = 2, bounds = null) {
  const c = leatherBase(x, y, seed);
  let shade = 1;
  if (bounds) {
    const dEdge = Math.min(x - bounds.x0, bounds.x1 - x, y - bounds.y0, bounds.y1 - y);
    if (dEdge < edgePad) shade = 0.83 + 0.08 * Math.max(0, dEdge) / edgePad;
  }
  setPx(img, x, y, [c[0] * shade, c[1] * shade, c[2] * shade]);
}

function stitchH(img, x1, x2, y, on = 4, off = 3) {
  for (let x = x1; x <= x2; x++) {
    if ((x - x1) % (on + off) < on) {
      blendPx(img, x, y, [243, 210, 158], 0.95);
      blendPx(img, x, y + 1, [98, 54, 28], 0.55);
    }
  }
}

function stitchV(img, y1, y2, x, on = 3, off = 3) {
  for (let y = y1; y <= y2; y++) {
    if ((y - y1) % (on + off) < on) {
      blendPx(img, x, y, [243, 210, 158], 0.95);
      blendPx(img, x + 1, y, [98, 54, 28], 0.55);
    }
  }
}

function drawLeatherFront() {
  const img = newImg(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) leatherFill(img, x, y, 41);
  // active front panel rows 9..52
  const bounds = { x0: 0, x1: 63, y0: 9, y1: 52 };
  for (let y = 9; y <= 52; y++) for (let x = 0; x < 64; x++) leatherFill(img, x, y, 43, 2, bounds);
  // stitched border
  stitchH(img, 8, 55, 14, 4, 3);
  stitchH(img, 8, 55, 47, 4, 3);
  stitchV(img, 17, 44, 5, 3, 3);
  stitchV(img, 17, 44, 58, 3, 3);
  for (const [x, y] of [[5, 14], [58, 14], [5, 47], [58, 47]]) {
    blendPx(img, x, y, [246, 216, 168], 0.95);
    blendPx(img, x + 1, y + 1, [98, 54, 28], 0.5);
  }
  return img;
}

function drawLeatherSide() {
  const img = newImg(64, 64);
  const bounds = { x0: 0, x1: 63, y0: 0, y1: 63 };
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) leatherFill(img, x, y, 53, 2, bounds);
  stitchH(img, 8, 55, 5, 4, 3);
  stitchH(img, 8, 55, 58, 4, 3);
  stitchV(img, 8, 55, 5, 3, 3);
  stitchV(img, 8, 55, 58, 3, 3);
  for (const [x, y] of [[5, 5], [58, 5], [5, 58], [58, 58]]) {
    blendPx(img, x, y, [246, 216, 168], 0.95);
    blendPx(img, x + 1, y + 1, [98, 54, 28], 0.5);
  }
  return img;
}

function drawLeatherBack() {
  const img = newImg(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) leatherFill(img, x, y, 61);
  const bounds = { x0: 0, x1: 63, y0: 9, y1: 52 };
  for (let y = 9; y <= 52; y++) for (let x = 0; x < 64; x++) leatherFill(img, x, y, 63, 2, bounds);
  // embossed film door
  for (let y = 12; y <= 49; y++) {
    for (let x = 8; x <= 56; x++) {
      const sd = roundedSdf(x + 0.5, y + 0.5, 14, 17, 50, 43, 4);
      if (Math.abs(sd) < 0.9) blendPx(img, x, y, [66, 33, 15], 0.9);
      else if (sd < -1.2 && sd > -2.8) blendPx(img, x, y, [224, 160, 106], 0.5);
      else if (sd > 1.2 && sd < 2.6) blendPx(img, x, y, [204, 142, 92], 0.34);
    }
  }
  // stitched border
  stitchH(img, 8, 55, 14, 4, 3);
  stitchH(img, 8, 55, 47, 4, 3);
  stitchV(img, 17, 44, 5, 3, 3);
  stitchV(img, 17, 44, 58, 3, 3);
  for (const [x, y] of [[5, 14], [58, 14], [5, 47], [58, 47]]) {
    blendPx(img, x, y, [246, 216, 168], 0.95);
    blendPx(img, x + 1, y + 1, [98, 54, 28], 0.5);
  }
  return img;
}

function drawLeatherEdge() {
  const img = newImg(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const [r, g, b] = leatherBase(x * 2, y * 2, 71);
      setPx(img, x, y, [r * 0.94, g * 0.94, b * 0.94]);
    }
  }
  return img;
}

function drawMetalDark() {
  const img = newImg(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      let v = 57 + (rnd(x, y, 83) - 0.5) * 9;
      if ((x * 5 + y * 3) % 17 < 2) v += 5;
      if (rnd(x, y, 89) > 0.975) v -= 12;
      setPx(img, x, y, [v, v - 0.6, v - 1.8]);
    }
  }
  return img;
}

function drawMetalSilver() {
  const img = newImg(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      let v = 184 + (rnd(x, y, 97) - 0.5) * 10;
      v += x % 4 === 0 ? 6 : x % 4 === 2 ? -6 : 0;
      if (rnd(x, y, 101) > 0.972) v -= 18;
      if ((x + y * 3) % 23 === 0) v += 7;
      setPx(img, x, y, [v, v - 3, v - 9]);
    }
  }
  return img;
}

function drawLensBlack() {
  const img = newImg(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = x + 0.5 - 16;
      const dy = y + 0.5 - 16;
      const r = Math.hypot(dx, dy);
      let v = 34 + (rnd(x, y, 107) - 0.5) * 6 + Math.max(0, 15.5 - r) * 0.42;
      for (const [rp, amp] of [[15.35, 6], [14.7, 5], [13.45, 6], [12.2, 5], [11.0, 5], [10.2, 4]]) {
        if (Math.abs(r - rp) < 0.5) v += amp;
        if (Math.abs(r - (rp - 0.72)) < 0.32) v -= amp * 0.65;
      }
      if (r > 15.6) v -= 4;
      setPx(img, x, y, [v + 1.2, v + 0.2, v - 0.8]);
    }
  }
  return img;
}

function drawLensTrim() {
  const img = newImg(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = x + 0.5 - 16;
      const dy = y + 0.5 - 16;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      let v = 118 + (rnd(x, y, 113) - 0.5) * 10;
      v += 13 * Math.cos(2 * a + 0.6) + 6 * Math.sin(6 * a + 1.1);
      for (const [rp, amp] of [[15.25, 22], [14.55, -18], [13.85, 22], [13.15, -17], [12.4, 11]]) {
        if (Math.abs(r - rp) < 0.5) v += amp;
      }
      if (r > 15.7) v -= 18;
      if (r < 11.5) v -= 18;
      setPx(img, x, y, [clamp(v, 0, 255), clamp(v - 1.5, 0, 255), clamp(v - 6, 0, 255)]);
    }
  }
  return img;
}

function drawRibbed(colors, seed, w = 32, h = 16) {
  const img = newImg(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = colors[x % 4];
      const n = (rnd(x, y, seed) - 0.5) * 6;
      setPx(img, x, y, [c[0] + n, c[1] + n, c[2] + n]);
    }
  }
  return img;
}

function drawLensGlass() {
  const img = newImg(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = x + 0.5 - 16;
      const dy = y + 0.5 - 16;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const grain = (rnd(x, y, 127) - 0.5) * 5;
      let c;
      if (r > 15.3) {
        const t = smoothstep(15.3, 16.3, r);
        c = mix3([20, 29, 36], [12, 15, 18], t);
      } else if (r > 14.1) {
        // dark barrel edge around the glass
        c = mix3([25, 35, 43], [17, 24, 30], smoothstep(14.1, 15.3, r));
      } else {
        // deep blue-green glass body
        const grad = clamp(0.52 + (dx + dy) / 30);
        c = mix3([19, 43, 59], [62, 114, 135], grad);
        // blue-green coating bloom at the top right
        const teal = Math.exp(-((dx - 6.8) ** 2 + (dy + 5.8) ** 2) / 62);
        c = mix3(c, [74, 152, 173], teal * 0.48);
        // warm amber reflection at lower right
        const warm = Math.exp(-((dx - 5.2) ** 2 + (dy - 5.6) ** 2) / 58);
        c = mix3(c, [136, 96, 54], warm * 0.56);
        // aperture ring and iris blades
        const ring = smoothstep(7.6, 6.6, r) * smoothstep(5.4, 6.2, r);
        c = mix3(c, [7, 15, 21], ring * 0.88);
        if (r < 6.3) {
          const inner = mix3([25, 62, 81], [8, 17, 25], smoothstep(0.5, 6.3, r) * 0.7);
          c = mix3(c, inner, smoothstep(6.3, 5.7, r));
          // six iris blades
          const blade = Math.abs(Math.sin(a * 3 + r * 0.22 + 0.5));
          if (r > 4.1 && r < 6.1) c = mix3(c, [7, 17, 24], smoothstep(0.32, 0.0, blade) * 0.55);
        }
        if (r < 4.15) c = mix3(c, [4, 10, 16], smoothstep(4.15, 3.5, r) * 0.92);
        // crescent reflection across the upper-left of the glass
        const arc1 = Math.exp(-((r - 9.4) ** 2) / 2.8) * smoothstep(0.26, 0.82, Math.cos(a + 2.22));
        c = mix3(c, [194, 234, 244], Math.min(0.95, arc1 * 1.02));
        // second, fainter reflection lower right
        const arc2 = Math.exp(-((r - 11.4) ** 2) / 1.8) * smoothstep(0.42, 0.9, Math.cos(a - 0.7));
        c = mix3(c, [125, 188, 210], Math.min(0.62, arc2 * 0.68));
        // tiny bright glint
        const glint = Math.exp(-(((dx + 4.7) ** 2 + (dy + 5.7) ** 2)) / 2.0);
        c = mix3(c, [236, 249, 252], Math.min(0.96, glint * 0.98));
        // darken toward the rim a touch
        c = mix3(c, [10, 20, 28], smoothstep(12.3, 14.1, r) * 0.45);
      }
      setPx(img, x, y, [clamp(c[0] + grain, 0, 255), clamp(c[1] + grain, 0, 255), clamp(c[2] + grain, 0, 255)]);
    }
  }
  return img;
}

function drawViewfinderGlass() {
  const img = newImg(32, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 32; x++) {
      let c = [22, 43, 54];
      const diag = (x + y * 1.7) % 25;
      if (diag > 4 && diag < 8) c = mix3(c, [93, 139, 155], 0.72);
      else if (diag > 15 && diag < 18) c = mix3(c, [47, 82, 97], 0.6);
      const grain = (rnd(x, y, 131) - 0.5) * 4;
      c = [c[0] + grain, c[1] + grain, c[2] + grain];
      // dark frame at top and bottom rows, pale glint in the upper-left
      if (y === 0 || y === 15) c = [13, 24, 31];
      if (x >= 8 && x <= 11 && y >= 4 && y <= 5) c = mix3(c, [203, 231, 238], 0.8);
      setPx(img, x, y, c);
    }
  }
  return img;
}

function drawShutterTop() {
  const img = newImg(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = x + 0.5 - 16;
      const dy = y + 0.5 - 16;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const grain = (rnd(x, y, 137) - 0.5) * 5;
      let c;
      if (r > 14.6) {
        c = mix3([72, 17, 15], [118, 27, 22], smoothstep(14.6, 15.8, r) * -0.4 + 0.9);
      } else if (r > 12.3) {
        // rolled edge of the red cap
        c = mix3([204, 55, 44], [130, 30, 24], smoothstep(12.3, 14.6, r));
        c = mix3(c, [244, 96, 80], 0.35 * clamp(Math.cos(a + 2.25), 0, 1) * (1 - smoothstep(12.3, 13.4, r)));
      } else {
        c = mix3([188, 46, 37], [213, 65, 51], clamp(0.5 - (dx + dy) / 44));
        // recessed ring around the polished crown
        const groove = Math.exp(-((r - 9.4) ** 2) / 0.6);
        c = mix3(c, [133, 31, 25], groove * 0.55);
        // warm crescent highlight
        const arc = Math.exp(-((r - 8.0) ** 2) / 2.2) * smoothstep(0.35, 0.86, Math.cos(a + 2.22));
        c = mix3(c, [255, 139, 121], Math.min(0.9, arc * 0.92));
        // small bright glint
        const glint = Math.exp(-(((dx + 4.2) ** 2 + (dy + 4.9) ** 2)) / 1.5);
        c = mix3(c, [255, 224, 215], Math.min(0.92, glint * 0.92));
      }
      setPx(img, x, y, [clamp(c[0] + grain, 0, 255), clamp(c[1] + grain * 0.6, 0, 255), clamp(c[2] + grain * 0.5, 0, 255)]);
    }
  }
  return img;
}

function drawShutterSide() {
  const img = newImg(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const t = y / 15;
      let c = mix3([210, 59, 48], [124, 28, 22], t);
      c = mix3(c, [236, 86, 72], 0.22 * Math.max(0, 1 - Math.abs(x - 5) / 5));
      const n = (rnd(x, y, 139) - 0.5) * 6;
      setPx(img, x, y, [c[0] + n, c[1] + n * 0.5, c[2] + n * 0.4]);
    }
  }
  return img;
}

function drawDialTop() {
  const img = newImg(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = x + 0.5 - 16;
      const dy = y + 0.5 - 16;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const grain = (rnd(x, y, 149) - 0.5) * 5;
      let c;
      if (r > 15.5) {
        c = [82, 79, 72];
      } else if (r > 14.3) {
        c = [86, 82, 75];
      } else if (r > 12.5) {
        const sheen = 188 + 26 * Math.cos(a + 2.2);
        c = [sheen, sheen - 4, sheen - 12];
        if (Math.abs(r - 13.4) < 0.45) c = mix3(c, [124, 120, 111], 0.6);
      } else if (r > 11.9) {
        c = [112, 108, 100];
      } else if (r > 4.75) {
        // brushed face with two-tone sheen
        let v = 210 + 12 * Math.cos(a + 2.3) + (rnd(x, y, 151) - 0.5) * 7;
        c = [v, v - 4, v - 12];
        // tick marks every 15 degrees; longer at quarter turns
        const ang = ((a + Math.PI * 2 + Math.PI / 24) % (Math.PI / 12)) - Math.PI / 24;
        const isMajor = Math.abs(angleDiff(a, Math.round(a / (Math.PI / 2)) * (Math.PI / 2))) < 0.145;
        const tickInner = isMajor ? 8.4 : 9.5;
        if (Math.abs(ang) < 0.07 && r >= tickInner && r <= 11.25) {
          c = mix3(c, [86, 82, 75], 0.86);
        }
        if (Math.abs(ang) < 0.085 && r > 11.25 && r < 11.9) c = [92, 88, 80];
        // red index mark at the front (north) side
        const dRed = angleDiff(a, -Math.PI / 2);
        if (Math.abs(dRed) < 0.13 && r > 9.9 && r < 11.75) c = mix3(c, [196, 48, 38], 0.92);
        // dark groove around the center hub
        if (r < 5.3 && r > 4.75) c = [116, 112, 104];
      } else {
        // central screw
        let v = 176 + 18 * Math.cos(a + 2.2);
        c = [v, v - 5, v - 13];
        const slot = Math.abs(dx * Math.sin(0.55) - dy * Math.cos(0.55));
        if (slot < 0.75 && r < 2.9) c = [67, 63, 58];
      }
      setPx(img, x, y, [clamp(c[0] + grain * 0.5, 0, 255), clamp(c[1] + grain * 0.45, 0, 255), clamp(c[2] + grain * 0.4, 0, 255)]);
    }
  }
  return img;
}

const textureDrawers = {
  body_cream: drawCream,
  leather_front: drawLeatherFront,
  leather_side: drawLeatherSide,
  leather_back: drawLeatherBack,
  leather_edge: drawLeatherEdge,
  metal_dark: drawMetalDark,
  metal_silver: drawMetalSilver,
  lens_black: drawLensBlack,
  lens_trim: drawLensTrim,
  lens_ribbed: () => drawRibbed([[30, 29, 29], [50, 49, 47], [74, 72, 69], [40, 39, 38]], 117),
  metal_ribbed: () => drawRibbed([[100, 96, 88], [146, 141, 129], [202, 196, 181], [128, 124, 114]], 121),
  lens_glass: drawLensGlass,
  viewfinder_glass: drawViewfinderGlass,
  shutter_red: drawShutterTop,
  shutter_red_side: drawShutterSide,
  dial_top: drawDialTop,
};

for (const [name, draw] of Object.entries(textureDrawers)) {
  const img = draw();
  writePng(path.join(TEXDIR, `${name}.png`), img);
}

/* ------------------------------------------------------------------ */
/* Model JSON                                                          */
/* ------------------------------------------------------------------ */

const NS = 'retro_camera:block/';
const TEX_INFO = {
  body_cream: { w: 32, h: 32, d: 2.2 },
  leather_front: { w: 64, h: 64, d: 5.714 },
  leather_side: { w: 64, h: 64, d: 5.714 },
  leather_back: { w: 64, h: 64, d: 5.714 },
  leather_edge: { w: 16, h: 16, d: 2.0 },
  metal_dark: { w: 32, h: 32, d: 2.4 },
  metal_silver: { w: 32, h: 32, d: 2.4 },
  lens_black: { w: 32, h: 32, d: 3.0 },
  lens_trim: { w: 32, h: 32, d: 3.0 },
  lens_ribbed: { w: 32, h: 16, d: 0 },
  metal_ribbed: { w: 32, h: 16, d: 0 },
  lens_glass: { w: 32, h: 32, d: 3.0 },
  viewfinder_glass: { w: 32, h: 16, d: 0 },
  shutter_red: { w: 32, h: 32, d: 3.0 },
  shutter_red_side: { w: 16, h: 16, d: 2.0 },
  dial_top: { w: 32, h: 32, d: 3.0 },
};

const textureAliases = {
  body_cream: 'cream',
  leather_front: 'leather_front',
  leather_side: 'leather_side',
  leather_back: 'leather_back',
  leather_edge: 'leather_edge',
  metal_dark: 'metal_dark',
  metal_silver: 'metal_silver',
  lens_black: 'lens_black',
  lens_trim: 'lens_trim',
  lens_ribbed: 'lens_ribbed',
  metal_ribbed: 'metal_ribbed',
  lens_glass: 'lens_glass',
  viewfinder_glass: 'viewfinder_glass',
  shutter_red: 'shutter_red',
  shutter_red_side: 'shutter_red_side',
  dial_top: 'dial_top',
};

const round = (v) => Math.round(v * 1000) / 1000;

function faceDims(face, b) {
  const [x1, y1, z1] = b.from;
  const [x2, y2, z2] = b.to;
  if (face === 'north' || face === 'south') return { w: x2 - x1, h: y2 - y1 };
  if (face === 'west' || face === 'east') return { w: z2 - z1, h: y2 - y1 };
  return { w: x2 - x1, h: z2 - z1 };
}

function normalUV(texName, face, b) {
  const info = TEX_INFO[texName];
  const { w, h } = faceDims(face, b);
  let d = info.d;
  let uw = w * d;
  let vh = h * d;
  if (uw > info.w + 0.01 || vh > info.h + 0.01) {
    const fit = Math.min(info.w / w, info.h / h);
    if (fit < d * 0.55) return [0, 0, 16, 16];
    d = fit;
    uw = w * d;
    vh = h * d;
  }
  const u0 = clamp((info.w - uw) / 2, 0, info.w - uw);
  const v0 = clamp((info.h - vh) / 2, 0, info.h - vh);
  // Minecraft block-model UVs fill the whole PNG within 0..16 on both axes,
  // regardless of the PNG pixel dimensions.
  const kU = 16 / info.w;
  const kV = 16 / info.h;
  return [round(u0 * kU), round(v0 * kV), round((u0 + uw) * kU), round((v0 + vh) * kV)];
}

function ribUV(face, b, dx = 8, dy = 5, texW = 32, texH = 16) {
  const [x1, y1, z1] = b.from;
  const [x2, y2, z2] = b.to;
  let horizStart;
  let w;
  let vertStart;
  let h;
  if (face === 'north' || face === 'south') {
    horizStart = x1;
    w = x2 - x1;
    vertStart = y1;
    h = y2 - y1;
  } else if (face === 'west' || face === 'east') {
    horizStart = z1;
    w = z2 - z1;
    vertStart = y1;
    h = y2 - y1;
  } else {
    horizStart = x1;
    w = x2 - x1;
    vertStart = z1;
    h = z2 - z1;
  }
  const uw = Math.min(texW, Math.max(1, w * dx));
  const vh = Math.min(texH, Math.max(1, h * dy));
  let u0 = 0;
  if (uw < texW - 0.01) {
    const span = texW - uw;
    const raw = horizStart * dx;
    u0 = ((raw % span) + span) % span;
    if (u0 > texW - uw) u0 = 0;
  }
  const v0 = (texH - vh) / 2;
  const kU = 16 / texW;
  const kV = 16 / texH;
  return [round(u0 * kU), round(v0 * kV), round((u0 + uw) * kU), round((v0 + vh) * kV)];
}

// Centers used by the round lens parts and top discs.
const LENS_CX = 8;
const LENS_CY = 5.83;
const LENS_UV_REF_R = 3.6; // texture radius 16 px

function discGlobalUV(x, y, ownW = null) {
  if (ownW != null) {
    return [((x - (LENS_CX - ownW / 2)) / ownW) * 16, ((LENS_CY + ownW / 2 - y) / ownW) * 16];
  }
  return [8 + ((x - LENS_CX) / LENS_UV_REF_R) * 8, 8 - ((y - LENS_CY) / LENS_UV_REF_R) * 8];
}

function globalFaceUV(b, face, ownW = null, mirrorU = false) {
  const [x1, y1] = b.from;
  const [x2, y2] = b.to;
  if (ownW != null) {
    const [uA, vA] = discGlobalUV(x1, y2, ownW);
    const [uB, vB] = discGlobalUV(x2, y1, ownW);
    return [round(uA), round(vA), round(uB), round(vB)];
  }
  let [u1] = discGlobalUV(mirrorU ? x2 : x1, y2);
  let [u2] = discGlobalUV(mirrorU ? x1 : x2, y2);
  const [, v1] = discGlobalUV(x1, y2);
  const [, v2] = discGlobalUV(x1, y1);
  return [round(Math.min(u1, u2)), round(v1), round(Math.max(u1, u2)), round(v2)];
}

function makeFace(texture, uv, extra = {}) {
  return { texture: `#${textureAliases[texture]}`, uv: uv.map(round), ...extra };
}

const elements = [];

function addBox(from, to, faceSpecs) {
  const b = { from, to };
  const faces = {};
  for (const face of ['north', 'south', 'east', 'west', 'up', 'down']) {
    const spec = faceSpecs[face] ?? faceSpecs.all;
    if (!spec) continue;
    let entry;
    if (spec.special) {
      entry = makeFace(spec.tex, spec.uv, spec.extra);
    } else if (TEX_INFO[spec.tex].d === 0) {
      // ribbed or glass textures
      entry = makeFace(spec.tex, spec.uv ?? normalRibOrCrop(spec.tex, face, b), spec.extra);
    } else {
      entry = makeFace(spec.tex, spec.uv ?? normalUV(spec.tex, face, b), spec.extra);
    }
    faces[face] = entry;
  }
  elements.push({
    from: from.map(round),
    to: to.map(round),
    faces,
    shade: true,
  });
}

function normalRibOrCrop(tex, face, b) {
  if (tex === 'lens_ribbed' || tex === 'metal_ribbed') return ribUV(face, b, 8, 5);
  return normalUV(tex, face, b);
}

function simple(from, to, tex, overrides = {}) {
  const specs = { all: { tex } };
  for (const [face, value] of Object.entries(overrides)) {
    specs[face] = typeof value === 'string' ? { tex: value } : value;
  }
  addBox(from, to, specs);
}

function lensDisc(centerX, centerY, z1, z2, width, opts) {
  const widthFracs = [0.28, 0.62, 0.86, 1.0, 0.86, 0.62, 0.28];
  const heightFracs = [0.11, 0.14, 0.14, 0.22, 0.14, 0.14, 0.11];
  let cursor = centerY - width / 2;
  for (let i = 0; i < 7; i++) {
    const w = width * widthFracs[i];
    const h = width * heightFracs[i];
    const from = [centerX - w / 2, cursor, z1];
    const to = [centerX + w / 2, cursor + h, z2];
    const b = { from, to };
    cursor += h;
    const specs = {};
    for (const face of ['north', 'south']) {
      const tex = face === 'north' ? opts.front : (opts.back ?? opts.front);
      if (tex === 'lens_black' || tex === 'lens_trim') {
        specs[face] = { special: true, tex, uv: globalFaceUV(b, face, opts.ownW ?? null, face === 'south') };
      } else if (tex === 'lens_glass' && face === 'north') {
        specs[face] = { special: true, tex, uv: globalFaceUV(b, face, width) };
      } else {
        specs[face] = { tex };
      }
    }
    for (const face of ['east', 'west', 'up', 'down']) {
      const tex = opts.rim;
      if (opts.ribbed) specs[face] = { special: true, tex, uv: ribUV(face, b, 8, 6) };
      else specs[face] = { tex };
    }
    addBox(from, to, specs);
  }
}

function topDisc(centerX, centerZ, y1, y2, width, opts) {
  const depthFracs = [0.11, 0.14, 0.14, 0.22, 0.14, 0.14, 0.11];
  const widthFracs = [0.28, 0.62, 0.86, 1.0, 0.86, 0.62, 0.28];
  let cursor = centerZ - width / 2;
  const x0 = centerX - width / 2;
  const z0 = centerZ - width / 2;
  const uvBox = opts.topUV ?? [0, 0, 16, 16];
  for (let i = 0; i < 7; i++) {
    const w = width * widthFracs[i];
    const d = width * depthFracs[i];
    const from = [centerX - w / 2, y1, cursor];
    const to = [centerX + w / 2, y2, cursor + d];
    const b = { from, to };
    cursor += d;
    const specs = {};
    for (const face of ['north', 'south', 'east', 'west']) {
      const tex = opts.rim;
      if (tex === 'lens_ribbed' || tex === 'metal_ribbed') {
        specs[face] = { special: true, tex, uv: ribUV(face, b, 8, 5) };
      } else if (tex === 'shutter_red_side') {
        specs[face] = { special: true, tex, uv: [0, 0, 16, 16] };
      } else {
        specs[face] = { tex };
      }
    }
    if (opts.topUV != null) {
      const u1 = uvBox[0] + ((from[0] - x0) / width) * (uvBox[2] - uvBox[0]);
      const u2 = uvBox[0] + ((to[0] - x0) / width) * (uvBox[2] - uvBox[0]);
      const v1 = uvBox[1] + ((from[2] - z0) / width) * (uvBox[3] - uvBox[1]);
      const v2 = uvBox[1] + ((to[2] - z0) / width) * (uvBox[3] - uvBox[1]);
      specs.up = { special: true, tex: opts.top, uv: [u1, v1, u2, v2] };
    } else {
      specs.up = { tex: opts.top };
    }
    specs.down = { tex: opts.under ?? opts.rim };
    addBox(from, to, specs);
  }
}

/* --- rubber feet and cream body plates --- */
for (const [x1, x2, z1, z2] of [
  [2.0, 3.4, 5.35, 6.55],
  [12.6, 14.0, 5.35, 6.55],
  [2.0, 3.4, 9.9, 11.1],
  [12.6, 14.0, 9.9, 11.1],
]) {
  simple([x1, 0, z1], [x2, 0.62, z2], 'metal_dark');
}
simple([1.25, 0.55, 4.55], [14.75, 1.34, 11.85], 'body_cream');
simple([1.42, 1.34, 4.72], [14.58, 1.48, 11.68], 'metal_dark');
simple([1.5, 1.48, 4.8], [14.5, 10.4, 11.6], 'body_cream');
simple([1.42, 10.18, 4.72], [14.58, 10.4, 11.68], 'metal_dark');
simple([1.22, 10.4, 4.48], [14.78, 11.22, 11.92], 'body_cream');

/* --- caramel leather wraps --- */
addBox([2.4, 2.0, 4.45], [13.6, 9.65, 4.86], {
  north: { special: true, tex: 'leather_front', uv: [0, 2.25, 16, 13.25] },
  all: { tex: 'leather_edge' },
});
addBox([1.26, 2.0, 5.0], [1.62, 9.65, 11.4], {
  west: { special: true, tex: 'leather_side', uv: [0, 0, 16, 16] },
  all: { tex: 'leather_edge' },
});
addBox([14.38, 2.0, 5.0], [14.74, 9.65, 11.4], {
  east: { special: true, tex: 'leather_side', uv: [0, 0, 16, 16] },
  all: { tex: 'leather_edge' },
});
addBox([2.2, 2.0, 11.54], [13.8, 9.65, 11.89], {
  south: { special: true, tex: 'leather_back', uv: [0, 2.25, 16, 13.25] },
  all: { tex: 'leather_edge' },
});

/* --- rangefinder style viewfinder housing on the top left --- */
simple([2.7, 11.22, 4.72], [6.1, 12.35, 6.55], 'body_cream');
simple([2.98, 11.36, 4.62], [5.82, 12.12, 4.8], 'metal_dark');
addBox([3.14, 11.5, 4.56], [5.66, 11.98, 4.66], {
  north: { special: true, tex: 'viewfinder_glass', uv: [0, 4, 16, 12] },
  all: { tex: 'metal_dark' },
});
// slim glass window set into the top of the viewfinder housing
simple([3.02, 12.35, 5.15], [5.78, 12.41, 6.2], 'metal_dark');
addBox([3.2, 12.41, 5.33], [5.6, 12.47, 6.02], {
  up: { special: true, tex: 'viewfinder_glass', uv: [0, 0, 16, 16] },
  all: { tex: 'metal_dark' },
});

/* --- silver film advance dial and its raised hub --- */
topDisc(8.15, 6.45, 11.22, 12.22, 2.35, {
  top: 'dial_top',
  topUV: [0, 0, 16, 16],
  rim: 'metal_ribbed',
  under: 'metal_dark',
});
topDisc(8.15, 6.45, 12.22, 12.38, 0.95, {
  top: 'dial_top',
  topUV: [5.2, 5.2, 10.8, 10.8],
  rim: 'metal_ribbed',
  under: 'metal_dark',
});

/* --- red shutter button: dark collar, red neck, glossy red cap ---
   Revision: the red neck and cap were raised by 0.5 model units (half a pixel),
   keeping the neck anchored on the collar at y=11.58. */
topDisc(11.65, 6.55, 11.22, 11.58, 3.15, {
  top: 'metal_dark',
  topUV: null,
  rim: 'metal_dark',
  under: 'metal_dark',
});
topDisc(11.65, 6.55, 11.58, 12.64, 2.35, {
  top: 'shutter_red_side',
  topUV: null,
  rim: 'shutter_red_side',
  under: 'shutter_red_side',
});
topDisc(11.65, 6.55, 12.64, 13.22, 3.0, {
  top: 'shutter_red',
  topUV: [0, 0, 16, 16],
  rim: 'shutter_red_side',
  under: 'shutter_red_side',
});

/* --- silver strap lugs on both sides --- */
simple([0.96, 9.15, 6.55], [1.3, 9.95, 7.65], 'metal_silver');
simple([14.7, 8.65, 6.55], [15.04, 9.45, 7.65], 'metal_silver');

/* --- rear eyepiece, hinge and film-door latch --- */
simple([4.25, 8.55, 11.78], [5.95, 9.95, 12.16], 'metal_dark');
addBox([4.5, 8.82, 12.16], [5.7, 9.68, 12.24], {
  south: { special: true, tex: 'viewfinder_glass', uv: [4, 4, 12, 12] },
  all: { tex: 'metal_dark' },
});
simple([13.18, 5.9, 11.84], [13.48, 7.05, 11.98], 'metal_silver');
simple([2.42, 3.15, 11.84], [2.68, 4.65, 11.95], 'metal_silver');

/* --- big black lens: mount, barrels, pewter trim, bezel, recess, glass --- */
lensDisc(LENS_CX, LENS_CY, 4.08, 4.68, 7.1, { front: 'lens_black', back: 'lens_black', rim: 'metal_dark', ribbed: false });
lensDisc(LENS_CX, LENS_CY, 2.98, 4.14, 6.3, { front: 'lens_black', back: 'lens_black', rim: 'lens_ribbed', ribbed: true });
lensDisc(LENS_CX, LENS_CY, 2.72, 3.06, 6.58, { front: 'lens_trim', back: 'lens_trim', rim: 'metal_ribbed', ribbed: true });
lensDisc(LENS_CX, LENS_CY, 1.66, 2.82, 5.86, { front: 'lens_black', back: 'lens_black', rim: 'lens_ribbed', ribbed: true });
lensDisc(LENS_CX, LENS_CY, 1.05, 1.78, 6.28, { front: 'lens_black', back: 'lens_black', rim: 'lens_ribbed', ribbed: true });
lensDisc(LENS_CX, LENS_CY, 0.99, 1.15, 4.74, { front: 'lens_black', back: 'lens_black', rim: 'lens_black', ribbed: false });
lensDisc(LENS_CX, LENS_CY, 0.93, 1.08, 4.38, { front: 'lens_glass', back: 'lens_black', rim: 'lens_black', ribbed: false, ownW: 4.38 });

const textures = { particle: `${NS}body_cream` };
for (const [name, alias] of Object.entries(textureAliases)) textures[alias] = NS + name;

const model = {
  ambientocclusion: false,
  textures,
  elements,
};

fs.writeFileSync(path.join(MODELDIR, 'retro_camera.json'), JSON.stringify(model, null, 2) + '\n');
console.log(`Wrote ${Object.keys(textureDrawers).length} textures and ${elements.length} model elements.`);
