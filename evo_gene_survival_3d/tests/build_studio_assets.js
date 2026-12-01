/**
 * Trình tạo Sprite PNG chất lượng cao & Xuất Gói JSON Chuẩn Bone Animator Studio Web (v23)
 * Chạy bằng: node tests/build_studio_assets.js
 * - Tuyệt đối chỉ ghi file bên trong thư mục dự án `evo_gene_survival_3d`.
 * - Đảm bảo 100% chuẩn BoneAnimatorStudioWeb version 2:
 *   + ZWorld nền 126..176 đúng chuẩn zindex_calibrate của Studio.
 *   + Mọi keyframe có đầy đủ 5 trường { x, y, a, l, ease } (không bao giờ thiếu `l`).
 *   + GroupBlock dùng ID số nguyên ổn định xuyên suốt 4 hướng, membership độc quyền (exclusive).
 *   + Đầy đủ 11 Animation Sets: Idle, Walk, Attack, Breath, Poison, Sweep, Dash, Throw, Stomp, Fly, Hurt, Die.
 */
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const ROOT = path.resolve(__dirname, "..");
const SPRITE_DIR = path.join(ROOT, "assets", "sprites");
const ASSETS_DIR = path.join(ROOT, "assets");
const JS_DIR = path.join(ROOT, "js");

fs.mkdirSync(SPRITE_DIR, { recursive: true });

// ============================================================================
// 1. PURE NODE PNG ENCODER + SOFT SHADED RASTER PAINTER
// ============================================================================
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

class RasterCanvas {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 4);
  }

  static hex(col, aOverride = null) {
    if (Array.isArray(col)) {
      return [col[0], col[1], col[2], aOverride !== null ? aOverride : (col[3] ?? 255)];
    }
    const s = String(col).replace("#", "");
    const r = parseInt(s.slice(0, 2), 16);
    const g = parseInt(s.slice(2, 4), 16);
    const b = parseInt(s.slice(4, 6), 16);
    const a = aOverride !== null ? aOverride : (s.length >= 8 ? parseInt(s.slice(6, 8), 16) : 255);
    return [r, g, b, a];
  }

  blendPixel(x, y, rgba) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const idx = (iy * this.w + ix) * 4;
    const sa = (rgba[3] ?? 255) / 255;
    if (sa <= 0) return;
    const da = this.data[idx + 3] / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 1e-5) return;
    this.data[idx] = Math.round((rgba[0] * sa + this.data[idx] * da * (1 - sa)) / outA);
    this.data[idx + 1] = Math.round((rgba[1] * sa + this.data[idx + 1] * da * (1 - sa)) / outA);
    this.data[idx + 2] = Math.round((rgba[2] * sa + this.data[idx + 2] * da * (1 - sa)) / outA);
    this.data[idx + 3] = Math.round(outA * 255);
  }

  fillShadedEllipse(cx, cy, rx, ry, baseHex, darkHex, lightHex, outlineHex = "#0f172a", rotRad = 0, alpha = 255) {
    const base = RasterCanvas.hex(baseHex, alpha);
    const dark = RasterCanvas.hex(darkHex, alpha);
    const light = RasterCanvas.hex(lightHex, alpha);
    const out = outlineHex ? RasterCanvas.hex(outlineHex, alpha) : null;
    const cos = Math.cos(-rotRad);
    const sin = Math.sin(-rotRad);
    const pad = Math.ceil(Math.max(rx, ry)) + 3;
    for (let y = Math.floor(cy - pad); y <= Math.ceil(cy + pad); y++) {
      for (let x = Math.floor(cx - pad); x <= Math.ceil(cx + pad); x++) {
        const dx = x - cx;
        const dy = y - cy;
        const lx = (dx * cos - dy * sin) / rx;
        const ly = (dx * sin + dy * cos) / ry;
        const r2 = lx * lx + ly * ly;
        if (r2 > 1.0) continue;
        const dist = Math.sqrt(r2);
        if (out && dist >= 0.87) {
          this.blendPixel(x, y, out);
          continue;
        }
        // 3D sphere normal shading (top-left light source)
        const nz = Math.sqrt(Math.max(0, 1 - r2));
        const lightDot = -lx * 0.42 - ly * 0.48 + nz * 0.77;
        let col;
        if (lightDot > 0.74) {
          const t = Math.min(1, (lightDot - 0.74) / 0.24);
          col = [
            Math.round(base[0] + (light[0] - base[0]) * t),
            Math.round(base[1] + (light[1] - base[1]) * t),
            Math.round(base[2] + (light[2] - base[2]) * t),
            alpha,
          ];
        } else if (lightDot < 0.35) {
          const t = Math.min(1, (0.35 - lightDot) / 0.45);
          col = [
            Math.round(base[0] + (dark[0] - base[0]) * t),
            Math.round(base[1] + (dark[1] - base[1]) * t),
            Math.round(base[2] + (dark[2] - base[2]) * t),
            alpha,
          ];
        } else {
          col = base;
        }
        // Subtle rim glow near bottom-right edge
        if (dist > 0.76 && dist < 0.87 && lx > 0.1) {
          col = [
            Math.min(255, col[0] + 22),
            Math.min(255, col[1] + 22),
            Math.min(255, col[2] + 22),
            alpha,
          ];
        }
        this.blendPixel(x, y, col);
      }
    }
  }

  fillPolygon(pts, fillHex, outlineHex = null, alpha = 255) {
    const fill = RasterCanvas.hex(fillHex, alpha);
    let minX = this.w, minY = this.h, maxX = 0, maxY = 0;
    for (const [px, py] of pts) {
      minX = Math.min(minX, Math.floor(px));
      minY = Math.min(minY, Math.floor(py));
      maxX = Math.max(maxX, Math.ceil(px));
      maxY = Math.max(maxY, Math.ceil(py));
    }
    for (let y = Math.max(0, minY); y <= Math.min(this.h - 1, maxY); y++) {
      for (let x = Math.max(0, minX); x <= Math.min(this.w - 1, maxX); x++) {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const xi = pts[i][0], yi = pts[i][1];
          const xj = pts[j][0], yj = pts[j][1];
          const intersect = ((yi > y + 0.5) !== (yj > y + 0.5)) &&
            (x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi + 1e-7) + xi);
          if (intersect) inside = !inside;
        }
        if (inside) this.blendPixel(x, y, fill);
      }
    }
    if (outlineHex) {
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        this.drawThickLine(a[0], a[1], b[0], b[1], 1.6, outlineHex, alpha);
      }
    }
  }

  drawThickLine(x0, y0, x1, y1, radius, colHex, alpha = 255) {
    const col = RasterCanvas.hex(colHex, alpha);
    const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    const r = Math.max(0.6, radius);
    const ir = Math.ceil(r);
    for (let s = 0; s <= steps; s++) {
      const cx = x0 + ((x1 - x0) * s) / steps;
      const cy = y0 + ((y1 - y0) * s) / steps;
      for (let dy = -ir; dy <= ir; dy++) {
        for (let dx = -ir; dx <= ir; dx++) {
          if (dx * dx + dy * dy <= r * r) {
            this.blendPixel(cx + dx, cy + dy, col);
          }
        }
      }
    }
  }

  drawGlowDot(cx, cy, r, coreHex, haloHex) {
    this.fillShadedEllipse(cx, cy, r * 1.65, r * 1.65, haloHex, haloHex, coreHex, null, 0, 110);
    this.fillShadedEllipse(cx, cy, r, r, coreHex, haloHex, "#ffffff", null, 0, 245);
  }

  mirrorHorizontal() {
    const copy = new RasterCanvas(this.w, this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const src = (y * this.w + x) * 4;
        const dst = (y * this.w + (this.w - 1 - x)) * 4;
        copy.data[dst] = this.data[src];
        copy.data[dst + 1] = this.data[src + 1];
        copy.data[dst + 2] = this.data[src + 2];
        copy.data[dst + 3] = this.data[src + 3];
      }
    }
    return copy;
  }

  toPngBuffer() {
    const raw = Buffer.alloc((this.w * 4 + 1) * this.h);
    for (let y = 0; y < this.h; y++) {
      const rowOff = y * (this.w * 4 + 1);
      raw[rowOff] = 0; // Filter None
      Buffer.from(this.data.buffer, y * this.w * 4, this.w * 4).copy(raw, rowOff + 1);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0);
    ihdr.writeUInt32BE(this.h, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    const idat = zlib.deflateSync(raw, { level: 9 });
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk("IHDR", ihdr),
      pngChunk("IDAT", idat),
      pngChunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

const savedAssetsBase64 = {};
function saveSprite(filename, canvas) {
  const buf = canvas.toPngBuffer();
  fs.writeFileSync(path.join(SPRITE_DIR, filename), buf);
  savedAssetsBase64[filename] = `data:image/png;base64,${buf.toString("base64")}`;
}

// ============================================================================
// 2. GENERATE ALL DIRECTIONAL SPRITES (BIO + ELEMENTAL NON-BIOLOGICAL)
// ============================================================================

function drawEyes(c, dir, y, spread, scleraHex, irisHex, glowHex) {
  if (dir === "up") return;
  if (dir === "down") {
    for (const s of [-1, 1]) {
      const ex = 48 + s * spread;
      c.fillShadedEllipse(ex, y, 7.5, 8.5, scleraHex, "#020617", scleraHex, "#020617");
      c.fillShadedEllipse(ex + s * 1, y + 0.5, 4.8, 5.5, irisHex, irisHex, glowHex, null);
      c.drawGlowDot(ex - 1.5, y - 2, 1.8, "#ffffff", glowHex);
    }
  } else {
    const ex = dir === "left" ? 48 - spread * 0.85 : 48 + spread * 0.85;
    c.fillShadedEllipse(ex, y, 7.2, 8.5, scleraHex, "#020617", scleraHex, "#020617");
    c.fillShadedEllipse(ex + (dir === "left" ? -1.5 : 1.5), y + 0.5, 4.6, 5.5, irisHex, irisHex, glowHex, null);
    c.drawGlowDot(ex - 1, y - 2, 1.8, "#ffffff", glowHex);
  }
}

// --- BODIES (96x116) ---
function buildBodies() {
  const dirs = ["down", "up", "left", "right"];
  for (const dir of dirs) {
    const isSide = dir === "left" || dir === "right";
    const rx = isSide ? 28 : 34;

    // 1. Proto Body (Thân Mầm Sinh)
    {
      const c = new RasterCanvas(96, 116);
      c.fillShadedEllipse(48, 60, rx, 44, "#14b8a6", "#0f766e", "#5eead4", "#042f2e");
      // Segmented organic belly plates
      for (let i = -1; i <= 2; i++) {
        c.fillShadedEllipse(48, 52 + i * 12, rx * 0.65, 6.5, "#2dd4bf", "#0d9488", "#99f6e4", "#064e3b");
      }
      if (dir !== "up") {
        c.drawGlowDot(48 + (dir === "left" ? -6 : dir === "right" ? 6 : 0), 46, 7.5, "#ccfbf1", "#2dd4bf");
      } else {
        // Dorsal leaf ridge on back
        c.fillPolygon([[48, 22], [41, 56], [48, 92], [55, 56]], "#34d399", "#064e3b");
      }
      saveSprite(`body_proto_${dir}.png`, c);
    }

    // 2. Grazer Biolum Body (Thân Mầm Quang Hợp)
    {
      const c = new RasterCanvas(96, 116);
      c.fillShadedEllipse(48, 60, rx + 2, 45, "#16a34a", "#14532d", "#86efac", "#052e16");
      // Leaf petals on shoulders
      c.fillPolygon([[48 - rx, 40], [48 - rx - 10, 26], [48 - rx + 6, 32]], "#4ade80", "#052e16");
      c.fillPolygon([[48 + rx, 40], [48 + rx + 10, 26], [48 + rx - 6, 32]], "#4ade80", "#052e16");
      for (let i = -1; i <= 1; i++) {
        c.drawGlowDot(48 + (isSide ? 0 : i * 11), 58 + Math.abs(i) * 8, 5.5, "#fef08a", "#4ade80");
      }
      saveSprite(`body_grazer_${dir}.png`, c);
    }

    // 3. Armor Body (Thân Giáp Gai)
    {
      const c = new RasterCanvas(96, 116);
      // Side spikes
      for (const sy of [38, 58, 78]) {
        c.fillPolygon([[48 - rx + 3, sy - 6], [48 - rx - 12, sy], [48 - rx + 3, sy + 6]], "#f59e0b", "#292524");
        c.fillPolygon([[48 + rx - 3, sy - 6], [48 + rx + 12, sy], [48 + rx - 3, sy + 6]], "#f59e0b", "#292524");
      }
      c.fillShadedEllipse(48, 60, rx + 3, 46, "#78716c", "#44403c", "#d6d3d1", "#1c1917");
      for (let i = 0; i < 4; i++) {
        c.fillShadedEllipse(48, 36 + i * 16, rx * 0.78, 8, "#a8a29e", "#57534e", "#e7e5e4", "#292524");
      }
      c.fillPolygon([[48, 28], [40, 48], [48, 68], [56, 48]], "#f59e0b", "#451a03");
      saveSprite(`body_armor_${dir}.png`, c);
    }

    // 4. Venom Body (Thân Độc Quang)
    {
      const c = new RasterCanvas(96, 116);
      for (const sy of [40, 60, 80]) {
        c.fillPolygon([[48 - rx + 2, sy - 5], [48 - rx - 11, sy - 2], [48 - rx + 2, sy + 5]], "#84cc16", "#1e1b4b");
        c.fillPolygon([[48 + rx - 2, sy - 5], [48 + rx + 11, sy - 2], [48 + rx - 2, sy + 5]], "#84cc16", "#1e1b4b");
      }
      c.fillShadedEllipse(48, 60, rx + 1, 45, "#581c87", "#2e1065", "#a855f7", "#0f0720");
      for (let i = 0; i < 4; i++) {
        const y = 36 + i * 16;
        c.fillShadedEllipse(48, y, rx * 0.72, 6.5, "#6b21a8", "#3b0764", "#c084fc", "#1e1b4b");
        c.drawGlowDot(48 - 10, y, 3.2, "#d9f99d", "#84cc16");
        c.drawGlowDot(48 + 10, y, 3.2, "#d9f99d", "#84cc16");
      }
      c.drawGlowDot(48, 56, 6.5, "#ecfccb", "#a3e635");
      saveSprite(`body_venom_${dir}.png`, c);
    }

    // 5. Magma Core Body (Thân Lõi Dung Nham — Phi Sinh Vật Lửa)
    {
      const c = new RasterCanvas(96, 116);
      for (const sy of [36, 58, 80]) {
        c.fillPolygon([[48 - rx + 2, sy - 6], [48 - rx - 11, sy - 4], [48 - rx + 2, sy + 6]], "#f97316", "#431407");
        c.fillPolygon([[48 + rx - 2, sy - 6], [48 + rx + 11, sy - 4], [48 + rx - 2, sy + 6]], "#f97316", "#431407");
      }
      c.fillShadedEllipse(48, 60, rx + 3, 46, "#292524", "#0c0a09", "#57534e", "#09090b");
      // Glowing lava cracks across basalt shell
      c.drawThickLine(32, 34, 48, 56, 2.6, "#f97316");
      c.drawThickLine(64, 36, 48, 56, 2.6, "#f97316");
      c.drawThickLine(48, 56, 36, 86, 2.5, "#fb923c");
      c.drawThickLine(48, 56, 62, 84, 2.5, "#fb923c");
      c.drawGlowDot(48, 56, 9.5, "#fef08a", "#ea580c");
      saveSprite(`body_magma_${dir}.png`, c);
    }

    // 6. Frost Golem Body (Thân Golem Băng Tinh — Phi Sinh Vật Băng)
    {
      const c = new RasterCanvas(96, 116);
      // Angular ice crystal shoulder shards
      c.fillPolygon([[48 - rx - 12, 30], [48 - rx + 6, 24], [48 - rx + 8, 52], [48 - rx - 8, 48]], "#38bdf8", "#082f49");
      c.fillPolygon([[48 + rx + 12, 30], [48 + rx - 6, 24], [48 + rx - 8, 52], [48 + rx + 8, 48]], "#38bdf8", "#082f49");
      c.fillShadedEllipse(48, 60, rx + 3, 45, "#0284c7", "#0c4a6e", "#bae6fd", "#082f49");
      // Faceted diamond core
      c.fillPolygon([[48, 26], [30, 58], [48, 92], [66, 58]], "#7dd3fc", "#0369a1", 215);
      c.drawGlowDot(48, 56, 8.0, "#f0f9ff", "#38bdf8");
      saveSprite(`body_frost_${dir}.png`, c);
    }
  }
}

// --- HEADS (96x96) ---
function buildHeads() {
  const dirs = ["down", "up", "left", "right"];
  for (const dir of dirs) {
    const isSide = dir === "left" || dir === "right";
    const sgn = dir === "left" ? -1 : 1;

    // 1. Proto Head (Đầu Mầm Sinh)
    {
      const c = new RasterCanvas(96, 96);
      // Bioluminescent sprout antennae
      c.drawThickLine(36, 28, 24, 12, 2.5, "#0d9488");
      c.drawThickLine(60, 28, 72, 12, 2.5, "#0d9488");
      c.drawGlowDot(24, 12, 4.5, "#a7f3d0", "#10b981");
      c.drawGlowDot(72, 12, 4.5, "#a7f3d0", "#10b981");

      c.fillShadedEllipse(48, 54, isSide ? 26 : 29, 27, "#14b8a6", "#0f766e", "#5eead4", "#042f2e");
      drawEyes(c, dir, 52, 12, "#ecfeff", "#0f766e", "#5eead4");
      if (dir === "down") {
        c.fillPolygon([[41, 69], [48, 74], [55, 69]], "#042f2e", null);
      }
      saveSprite(`head_proto_${dir}.png`, c);
    }

    // 2. Horned / Armor Head (Đầu Sừng Thiết Giáp — Không còn mặt cười tròn cũ!)
    {
      const c = new RasterCanvas(96, 96);
      // Side swept amber horns
      c.fillPolygon([[28, 38], [8, 12], [22, 10], [38, 32]], "#d97706", "#292524");
      c.fillPolygon([[68, 38], [88, 12], [74, 10], [58, 32]], "#d97706", "#292524");
      // Heavy armored skull
      c.fillShadedEllipse(48, 56, isSide ? 28 : 31, 27, "#78716c", "#44403c", "#d6d3d1", "#1c1917");
      // Brow ridge plate
      c.fillPolygon([[22, 44], [48, 34], [74, 44], [66, 52], [48, 46], [30, 52]], "#57534e", "#1c1917");
      // Central rhino crystal horn
      const hornX = isSide ? 48 + sgn * 16 : 48;
      c.fillPolygon([[hornX - 8, 36], [hornX + (isSide ? sgn * 8 : 0), 4], [hornX + 8, 36]], "#fef08a", "#451a03");
      drawEyes(c, dir, 56, 13, "#fef3c7", "#b45309", "#fde047");
      saveSprite(`head_horned_${dir}.png`, c);
      saveSprite(`head_armor_${dir}.png`, c);
    }

    // 3. Venom Head (Đầu Nanh Độc)
    {
      const c = new RasterCanvas(96, 96);
      // Side venom mandibles / fangs
      if (dir !== "up") {
        const off = isSide ? sgn * 10 : 0;
        c.fillPolygon([[32 + off, 64], [24 + off, 88], [38 + off, 74]], "#a3e635", "#1e1b4b");
        c.fillPolygon([[64 + off, 64], [72 + off, 88], [58 + off, 74]], "#a3e635", "#1e1b4b");
        c.drawGlowDot(24 + off, 88, 3.2, "#ecfccb", "#84cc16");
        c.drawGlowDot(72 + off, 88, 3.2, "#ecfccb", "#84cc16");
      }
      c.fillShadedEllipse(48, 50, isSide ? 26 : 30, 26, "#581c87", "#2e1065", "#a855f7", "#0f0720");
      drawEyes(c, dir, 49, 13, "#ecfccb", "#dc2626", "#a3e635");
      // Secondary arachnid eyes
      if (dir === "down") {
        c.drawGlowDot(30, 41, 2.5, "#fda4af", "#e11d48");
        c.drawGlowDot(66, 41, 2.5, "#fda4af", "#e11d48");
      }
      saveSprite(`head_venom_${dir}.png`, c);
    }

    // 4. Magma Frog Head (Đầu Ếch Dung Nham — Phi Sinh Vật Lửa Phun Lửa!)
    {
      const c = new RasterCanvas(96, 96);
      // Wide volcanic amphibian head + glowing throat sac
      if (dir !== "up") {
        const sacX = isSide ? 48 + sgn * 8 : 48;
        c.fillShadedEllipse(sacX, 68, isSide ? 22 : 27, 17, "#f97316", "#9a3412", "#fef08a", "#431407");
      }
      c.fillShadedEllipse(48, 50, isSide ? 30 : 35, 24, "#292524", "#0c0a09", "#57534e", "#09090b");
      // Raised frog eye ridges with blazing magma eyes
      c.fillShadedEllipse(33, 32, 10, 10, "#44403c", "#1c1917", "#78716c", "#09090b");
      c.fillShadedEllipse(63, 32, 10, 10, "#44403c", "#1c1917", "#78716c", "#09090b");
      if (dir !== "up") {
        drawEyes(c, dir, 33, 15, "#fef08a", "#ea580c", "#fde047");
        // Glowing lava mouth fissure
        if (dir === "down") {
          c.drawThickLine(24, 58, 48, 62, 2.4, "#fde047");
          c.drawThickLine(48, 62, 72, 58, 2.4, "#fde047");
        } else {
          c.drawThickLine(48, 58, 48 + sgn * 24, 56, 2.5, "#fde047");
        }
      } else {
        c.drawGlowDot(48, 48, 6.5, "#fef08a", "#f97316");
      }
      saveSprite(`head_magma_${dir}.png`, c);
    }

    // 5. Frost Golem Head (Đầu Golem Băng Tinh — Phi Sinh Vật Băng)
    {
      const c = new RasterCanvas(96, 96);
      // Ice crown spires
      c.fillPolygon([[24, 40], [14, 14], [34, 28]], "#7dd3fc", "#082f49");
      c.fillPolygon([[72, 40], [82, 14], [62, 28]], "#7dd3fc", "#082f49");
      c.fillPolygon([[40, 32], [48, 6], [56, 32]], "#e0f2fe", "#082f49");
      c.fillShadedEllipse(48, 54, isSide ? 27 : 30, 26, "#0284c7", "#0c4a6e", "#bae6fd", "#082f49");
      if (dir !== "up") {
        // Visor slit eyes glowing cyan-white
        drawEyes(c, dir, 52, 12, "#f0f9ff", "#0284c7", "#7dd3fc");
      }
      saveSprite(`head_frost_${dir}.png`, c);
    }
  }
}

// --- WINGS (96x112) ---
function buildWings() {
  // 1. Dragonfly Optical Wings
  {
    const l = new RasterCanvas(96, 112);
    l.fillPolygon([[88, 52], [14, 14], [6, 34], [28, 58], [84, 62]], "#38bdf8", "#0c4a6e", 195);
    l.fillPolygon([[88, 60], [18, 66], [12, 88], [44, 94], [86, 70]], "#2dd4bf", "#115e59", 185);
    l.drawThickLine(86, 55, 14, 24, 1.6, "#bae6fd", 230);
    l.drawThickLine(86, 64, 20, 78, 1.6, "#99f6e4", 230);
    saveSprite("wing_dragonfly_l.png", l);
    saveSprite("wing_dragonfly_r.png", l.mirrorHorizontal());
  }

  // 2. Mutant Bat Membrane Wings
  {
    const l = new RasterCanvas(96, 112);
    l.fillPolygon([[88, 54], [20, 12], [8, 48], [26, 86], [58, 78], [86, 68]], "#6b21a8", "#1e1b4b", 230);
    l.drawThickLine(88, 54, 20, 12, 3.0, "#a855f7");
    l.drawThickLine(48, 30, 10, 48, 2.2, "#c084fc");
    l.drawThickLine(54, 36, 26, 84, 2.2, "#c084fc");
    l.drawGlowDot(20, 12, 3.8, "#fef08a", "#f59e0b");
    saveSprite("wing_membrane_l.png", l);
    saveSprite("wing_membrane_r.png", l.mirrorHorizontal());
  }

  // 3. Storm Construct Plasma Wings (Cánh Lôi Quang — Phi Sinh Vật Điện)
  {
    const l = new RasterCanvas(96, 112);
    l.fillPolygon([[88, 50], [10, 10], [22, 36], [6, 52], [28, 68], [16, 90], [86, 68]], "#0284c7", "#1e1b4b", 220);
    l.fillPolygon([[86, 54], [22, 20], [34, 44], [18, 56], [42, 72], [84, 62]], "#fde047", "#ca8a04", 235);
    l.drawGlowDot(76, 58, 6.0, "#ffffff", "#38bdf8");
    saveSprite("wing_storm_l.png", l);
    saveSprite("wing_storm_r.png", l.mirrorHorizontal());
  }
}

// --- TAILS / ELEMENTAL CORES (88x96) ---
function buildTails() {
  // 1. Scorpion Stinger Tail
  {
    const c = new RasterCanvas(88, 96);
    c.fillShadedEllipse(44, 72, 12, 10, "#581c87", "#2e1065", "#a855f7", "#1e1b4b");
    c.fillShadedEllipse(44, 54, 11, 10, "#6b21a8", "#3b0764", "#c084fc", "#1e1b4b");
    c.fillShadedEllipse(46, 36, 10, 10, "#581c87", "#2e1065", "#a855f7", "#1e1b4b");
    c.fillPolygon([[40, 30], [58, 8], [54, 34]], "#a3e635", "#1e1b4b");
    c.drawGlowDot(57, 10, 4.2, "#ecfccb", "#84cc16");
    saveSprite("tail_scorpion.png", c);
  }

  // 2. Magma Sac Tail
  {
    const c = new RasterCanvas(88, 96);
    c.fillPolygon([[44, 6], [20, 52], [32, 84], [56, 84], [68, 52]], "#ea580c", "#431407");
    c.fillPolygon([[44, 16], [28, 54], [44, 78], [60, 54]], "#fde047", "#f97316");
    c.drawGlowDot(44, 52, 8.5, "#ffffff", "#f97316");
    saveSprite("tail_flame.png", c);
  }

  // 3. Tesla Coil Tail
  {
    const c = new RasterCanvas(88, 96);
    c.fillShadedEllipse(44, 68, 14, 14, "#334155", "#0f172a", "#94a3b8", "#020617");
    c.drawThickLine(24, 48, 64, 48, 3.5, "#38bdf8");
    c.drawThickLine(28, 32, 60, 32, 3.5, "#fde047");
    c.drawThickLine(44, 72, 44, 14, 3.2, "#64748b");
    c.drawGlowDot(44, 16, 8.0, "#fef9c3", "#38bdf8");
    saveSprite("tail_tesla.png", c);
  }
}

// --- LIMBS & STUDIO WEAPONS (64x64) ---
function buildLimbsAndWeapons() {
  const makeLimb = (base, dark, light, clawHex, w = 13, h = 24) => {
    const l = new RasterCanvas(64, 64);
    l.fillShadedEllipse(32, 30, w, h, base, dark, light, "#0f172a");
    l.fillPolygon([[24, 48], [20, 60], [29, 53]], clawHex, "#0f172a");
    l.fillPolygon([[40, 48], [44, 60], [35, 53]], clawHex, "#0f172a");
    return l;
  };

  const pArm = makeLimb("#14b8a6", "#0f766e", "#5eead4", "#ccfbf1", 11, 22);
  saveSprite("limb_arm_l.png", pArm);
  saveSprite("limb_arm_r.png", pArm.mirrorHorizontal());

  const pLeg = makeLimb("#0d9488", "#115e59", "#2dd4bf", "#99f6e4", 13, 24);
  saveSprite("limb_leg_l.png", pLeg);
  saveSprite("limb_leg_r.png", pLeg.mirrorHorizontal());

  const aArm = makeLimb("#78716c", "#44403c", "#d6d3d1", "#f59e0b", 14, 24);
  saveSprite("limb_arm_armor_l.png", aArm);
  saveSprite("limb_arm_armor_r.png", aArm.mirrorHorizontal());

  const aLeg = makeLimb("#57534e", "#292524", "#a8a29e", "#fbbf24", 15, 25);
  saveSprite("limb_leg_armor_l.png", aLeg);
  saveSprite("limb_leg_armor_r.png", aLeg.mirrorHorizontal());

  const vArm = makeLimb("#6b21a8", "#3b0764", "#c084fc", "#a3e635", 12, 24);
  saveSprite("limb_arm_venom_l.png", vArm);
  saveSprite("limb_arm_venom_r.png", vArm.mirrorHorizontal());

  const vLeg = makeLimb("#581c87", "#2e1065", "#a855f7", "#84cc16", 12, 23);
  saveSprite("limb_leg_venom_l.png", vLeg);
  saveSprite("limb_leg_venom_r.png", vLeg.mirrorHorizontal());

  // Studio-compatible biological weapon blocks (hidden in gameplay via "Không Vũ Khí")
  {
    const claw = new RasterCanvas(64, 64);
    claw.fillPolygon([[20, 48], [46, 10], [38, 52]], "#5eead4", "#042f2e");
    saveSprite("weapon_claw.png", claw);

    const stinger = new RasterCanvas(64, 64);
    stinger.fillPolygon([[18, 50], [50, 8], [40, 54]], "#a3e635", "#1e1b4b");
    saveSprite("weapon_stinger.png", stinger);
    saveSprite("weapon_venom.png", stinger);

    const horn = new RasterCanvas(64, 64);
    horn.fillPolygon([[16, 52], [52, 8], [44, 54]], "#f59e0b", "#292524");
    saveSprite("weapon_hornblade.png", horn);
    saveSprite("weapon_armor.png", horn);
  }
}

buildBodies();
buildHeads();
buildWings();
buildTails();
buildLimbsAndWeapons();

// ============================================================================
// 3. BUILD BONE ANIMATOR STUDIO WEB v23 COMPLIANT PACKAGES
// ============================================================================
const DIRS = ["down", "up", "left", "right"];

function baseBonesForDir(dir, opts = {}) {
  const bodyL = opts.bodyL || 48;
  const headL = opts.headL || 38;
  const armL = opts.armL || 34;
  const legL = opts.legL || 34;
  const wepL = opts.wepL || 36;
  const wingL = opts.wingL || 46;
  const tailL = opts.tailL || 36;

  if (dir === "down") {
    return [
      { id: 1, name: "than", p: 0, x: 0, y: 20, a: -90, l: bodyL },
      { id: 2, name: "dau", p: 1, x: -6, y: 0, a: 0, l: headL },
      { id: 3, name: "tay_trai", p: 1, x: -10, y: -18, a: 152, l: armL },
      { id: 4, name: "tay_phai", p: 1, x: -10, y: 18, a: -152, l: armL },
      { id: 5, name: "chan_trai", p: 1, x: -42, y: -12, a: 175, l: legL },
      { id: 6, name: "chan_phai", p: 1, x: -42, y: 12, a: -175, l: legL },
      { id: 7, name: "vu_khi_sinh_hoc", p: 4, x: -4, y: 0, a: -25, l: wepL },
      { id: 8, name: "canh_trai", p: 1, x: -12, y: -14, a: -125, l: wingL },
      { id: 9, name: "canh_phai", p: 1, x: -12, y: 14, a: 125, l: wingL },
      { id: 10, name: "duoi_loi", p: 1, x: -38, y: 0, a: 180, l: tailL },
    ];
  }
  if (dir === "up") {
    return [
      { id: 1, name: "than", p: 0, x: 0, y: 20, a: -90, l: bodyL },
      { id: 2, name: "dau", p: 1, x: -6, y: 0, a: 0, l: headL },
      { id: 3, name: "tay_trai", p: 1, x: -10, y: 18, a: -152, l: armL },
      { id: 4, name: "tay_phai", p: 1, x: -10, y: -18, a: 152, l: armL },
      { id: 5, name: "chan_trai", p: 1, x: -42, y: 12, a: -175, l: legL },
      { id: 6, name: "chan_phai", p: 1, x: -42, y: -12, a: 175, l: legL },
      { id: 7, name: "vu_khi_sinh_hoc", p: 4, x: -4, y: 0, a: 25, l: wepL },
      { id: 8, name: "canh_trai", p: 1, x: -12, y: 14, a: 125, l: wingL },
      { id: 9, name: "canh_phai", p: 1, x: -12, y: -14, a: -125, l: wingL },
      { id: 10, name: "duoi_loi", p: 1, x: -34, y: 0, a: 180, l: tailL },
    ];
  }
  if (dir === "left") {
    return [
      { id: 1, name: "than", p: 0, x: 0, y: 20, a: -93, l: bodyL },
      { id: 2, name: "dau", p: 1, x: -6, y: -2, a: -6, l: headL },
      { id: 3, name: "tay_trai", p: 1, x: -10, y: -8, a: 148, l: armL },
      { id: 4, name: "tay_phai", p: 1, x: -10, y: 6, a: 168, l: armL },
      { id: 5, name: "chan_trai", p: 1, x: -42, y: -6, a: 168, l: legL },
      { id: 6, name: "chan_phai", p: 1, x: -42, y: 6, a: -172, l: legL },
      { id: 7, name: "vu_khi_sinh_hoc", p: 4, x: -4, y: 0, a: -32, l: wepL },
      { id: 8, name: "canh_trai", p: 1, x: -12, y: 8, a: 122, l: wingL },
      { id: 9, name: "canh_phai", p: 1, x: -12, y: 12, a: 135, l: wingL },
      { id: 10, name: "duoi_loi", p: 1, x: -34, y: 14, a: 135, l: tailL },
    ];
  }
  // right
  return [
    { id: 1, name: "than", p: 0, x: 0, y: 20, a: -87, l: bodyL },
    { id: 2, name: "dau", p: 1, x: -6, y: 2, a: 6, l: headL },
    { id: 3, name: "tay_trai", p: 1, x: -10, y: -6, a: -168, l: armL },
    { id: 4, name: "tay_phai", p: 1, x: -10, y: 8, a: -148, l: armL },
    { id: 5, name: "chan_trai", p: 1, x: -42, y: -6, a: 172, l: legL },
    { id: 6, name: "chan_phai", p: 1, x: -42, y: 6, a: -168, l: legL },
    { id: 7, name: "vu_khi_sinh_hoc", p: 4, x: -4, y: 0, a: 32, l: wepL },
    { id: 8, name: "canh_trai", p: 1, x: -12, y: -12, a: -135, l: wingL },
    { id: 9, name: "canh_phai", p: 1, x: -12, y: -8, a: -122, l: wingL },
    { id: 10, name: "duoi_loi", p: 1, x: -34, y: -14, a: -135, l: tailL },
  ];
}

function makeBlock(id, name, boneId, img, z, opts = {}) {
  return {
    id,
    name,
    b: boneId,
    x: 0,
    y: 0,
    a: 0,
    freeW: 64,
    s: 0,
    e: 1,
    h: opts.h || 54,
    ox: opts.ox || 0,
    oy: opts.oy || 0,
    rank: 1,
    z,
    vis: "all",
    col: "#2dd4bf",
    img,
    demo: true,
    visible: true,
    ir: opts.ir ?? 90,
    is: opts.is ?? 0.65,
    ix: opts.ix || 0,
    iy: opts.iy || 0,
    fx: opts.fx || 0,
    sx: 1,
    sy: 1,
    skewX: 0,
    skewY: 0,
    mesh: [
      { dx: 0, dy: 0 },
      { dx: 0, dy: 0 },
      { dx: 0, dy: 0 },
      { dx: 0, dy: 0 },
    ],
  };
}

// ZWorld layer calibration matching Bone_Animator_Studio.html v23 (126..176)
function layerZ(dir) {
  if (dir === "up") {
    return {
      wingL: 164,
      wingR: 165,
      tail: 168,
      legL: 144,
      legR: 145,
      body: 152,
      armL: 142,
      armR: 143,
      wep: 138,
      head: 158,
    };
  }
  if (dir === "left") {
    return {
      wingL: 158,
      wingR: 130,
      tail: 146,
      legL: 162,
      legR: 140,
      body: 152,
      armL: 168,
      armR: 138,
      wep: 172,
      head: 166,
    };
  }
  if (dir === "right") {
    return {
      wingL: 130,
      wingR: 158,
      tail: 146,
      legL: 140,
      legR: 162,
      body: 152,
      armL: 138,
      armR: 168,
      wep: 172,
      head: 166,
    };
  }
  // down
  return {
    wingL: 126,
    wingR: 127,
    tail: 132,
    legL: 144,
    legR: 145,
    body: 152,
    armL: 160,
    armR: 162,
    wep: 168,
    head: 174,
  };
}

function buildHybridBlocksForDir(dir, limbTheme = "proto") {
  const z = layerZ(dir);
  const armLImg = limbTheme === "armor" ? "limb_arm_armor_l.png" : limbTheme === "venom" ? "limb_arm_venom_l.png" : "limb_arm_l.png";
  const armRImg = limbTheme === "armor" ? "limb_arm_armor_r.png" : limbTheme === "venom" ? "limb_arm_venom_r.png" : "limb_arm_r.png";
  const legLImg = limbTheme === "armor" ? "limb_leg_armor_l.png" : limbTheme === "venom" ? "limb_leg_venom_l.png" : "limb_leg_l.png";
  const legRImg = limbTheme === "armor" ? "limb_leg_armor_r.png" : limbTheme === "venom" ? "limb_leg_venom_r.png" : "limb_leg_r.png";
  const flipRight = dir === "right" ? 1 : 0;

  return [
    // Bodies (Group: Body)
    makeBlock(101, "Thân Mầm Sinh", 1, `body_proto_${dir}.png`, z.body, { h: 58, is: 0.65 }),
    makeBlock(111, "Thân Mầm Quang Hợp", 1, `body_grazer_${dir}.png`, z.body, { h: 60, is: 0.66 }),
    makeBlock(121, "Thân Giáp Gai", 1, `body_armor_${dir}.png`, z.body, { h: 62, is: 0.68 }),
    makeBlock(131, "Thân Độc Quang", 1, `body_venom_${dir}.png`, z.body, { h: 58, is: 0.66 }),
    makeBlock(141, "Thân Lõi Dung Nham", 1, `body_magma_${dir}.png`, z.body, { h: 62, is: 0.68 }),
    makeBlock(151, "Thân Golem Băng Tinh", 1, `body_frost_${dir}.png`, z.body, { h: 64, is: 0.69 }),

    // Heads (Group: Head)
    makeBlock(102, "Đầu Mầm Sinh", 2, `head_proto_${dir}.png`, z.head, { h: 52, is: 0.66 }),
    makeBlock(122, "Đầu Sừng Thiết Giáp", 2, `head_horned_${dir}.png`, z.head, { h: 56, is: 0.70 }),
    makeBlock(132, "Đầu Nanh Độc", 2, `head_venom_${dir}.png`, z.head, { h: 54, is: 0.67 }),
    makeBlock(142, "Đầu Ếch Dung Nham", 2, `head_magma_${dir}.png`, z.head, { h: 56, is: 0.70 }),
    makeBlock(152, "Đầu Golem Băng Tinh", 2, `head_frost_${dir}.png`, z.head, { h: 56, is: 0.70 }),

    // Shared Limbs (Outside GroupBlocks per Studio exclusive rule)
    makeBlock(103, "Chi Trước Trái", 3, armLImg, z.armL, { h: 32, ir: -90, is: 0.60 }),
    makeBlock(104, "Chi Trước Phải", 4, armRImg, z.armR, { h: 32, ir: -90, is: 0.60 }),
    makeBlock(105, "Chi Sau Trái", 5, legLImg, z.legL, { h: 34, ir: -90, is: 0.62 }),
    makeBlock(106, "Chi Sau Phải", 6, legRImg, z.legR, { h: 34, ir: -90, is: 0.62 }),

    // Biological Weapons (Group: Weapon — Default "Không Vũ Khí")
    makeBlock(107, "Vuốt Sơ Sinh", 7, "weapon_claw.png", z.wep, { h: 36, ir: 90, is: 0.60, fx: flipRight }),
    makeBlock(127, "Đuôi Bọ Cạp Độc", 7, "weapon_stinger.png", z.wep, { h: 38, ir: 90, is: 0.62, fx: flipRight }),
    makeBlock(137, "Kiếm Sừng Tinh Thể", 7, "weapon_hornblade.png", z.wep, { h: 40, ir: 90, is: 0.64, fx: flipRight }),

    // Wings (Group: Wings)
    makeBlock(108, "Cánh Chuồn Trái", 8, "wing_dragonfly_l.png", z.wingL, { h: 44, ir: 0, is: 0.64 }),
    makeBlock(109, "Cánh Chuồn Phải", 9, "wing_dragonfly_r.png", z.wingR, { h: 44, ir: 0, is: 0.64 }),
    makeBlock(128, "Cánh Dơi Trái", 8, "wing_membrane_l.png", z.wingL, { h: 46, ir: 0, is: 0.65 }),
    makeBlock(129, "Cánh Dơi Phải", 9, "wing_membrane_r.png", z.wingR, { h: 46, ir: 0, is: 0.65 }),
    makeBlock(148, "Cánh Lôi Quang Trái", 8, "wing_storm_l.png", z.wingL, { h: 48, ir: 0, is: 0.66 }),
    makeBlock(149, "Cánh Lôi Quang Phải", 9, "wing_storm_r.png", z.wingR, { h: 48, ir: 0, is: 0.66 }),

    // Tails / Elemental Cores (Group: Tail)
    makeBlock(161, "Đuôi Nọc Bọ Cạp", 10, "tail_scorpion.png", z.tail, { h: 44, ir: -90, is: 0.62, fx: flipRight }),
    makeBlock(162, "Đuôi Lõi Nhiệt Nham", 10, "tail_flame.png", z.tail, { h: 44, ir: -90, is: 0.62 }),
    makeBlock(163, "Đuôi Tụ Điện Lôi Quang", 10, "tail_tesla.png", z.tail, { h: 44, ir: -90, is: 0.62 }),
  ];
}

function makePose(baseBone, dx = 0, dy = 0, da = 0, dl = 0, ease = "easeInOut") {
  return {
    x: Number((baseBone.x + dx).toFixed(2)),
    y: Number((baseBone.y + dy).toFixed(2)),
    a: Number((baseBone.a + da).toFixed(2)),
    l: Math.max(4, Number((baseBone.l + dl).toFixed(2))),
    ease,
  };
}

function buildAnimationSets(rigsByDir) {
  const mkSet = (id, name, fps, frames, loop, isCombat, castStart, castEnd, weaponClass, keyBuilder) => {
    const dirs = {};
    for (const dir of DIRS) {
      const bones = rigsByDir[dir].bones;
      const bMap = Object.fromEntries(bones.map((b) => [b.id, b]));
      const keys = keyBuilder(dir, bMap, frames - 1);
      dirs[dir] = {
        fps,
        frames,
        keys,
        blockKeys: {},
        effectTracks: {},
      };
    }
    return {
      id,
      name,
      dirs,
      unity: {
        weaponClass,
        loop,
        isCombat,
        castStartFrame: castStart,
        castEndFrame: castEnd,
      },
    };
  };

  const sgn = (dir) => (dir === "up" ? -1 : 1);

  return [
    mkSet("anim_idle", "Idle", 12, 16, true, false, 4, 8, "", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "8": makePose(b[1], 0, -3.5, 2), [last]: makePose(b[1]) },
      "2": { "0": makePose(b[2]), "8": makePose(b[2], 0, 0, -4), [last]: makePose(b[2]) },
      "3": { "0": makePose(b[3]), "8": makePose(b[3], 0, 0, 7 * sgn(dir)), [last]: makePose(b[3]) },
      "4": { "0": makePose(b[4]), "8": makePose(b[4], 0, 0, -7 * sgn(dir)), [last]: makePose(b[4]) },
      "5": { "0": makePose(b[5]), [last]: makePose(b[5]) },
      "6": { "0": makePose(b[6]), [last]: makePose(b[6]) },
      "8": { "0": makePose(b[8]), "8": makePose(b[8], 0, 0, -9 * sgn(dir)), [last]: makePose(b[8]) },
      "9": { "0": makePose(b[9]), "8": makePose(b[9], 0, 0, 9 * sgn(dir)), [last]: makePose(b[9]) },
      "10": { "0": makePose(b[10]), "8": makePose(b[10], 0, 0, 10), [last]: makePose(b[10]) },
    })),

    mkSet("anim_walk", "Walk", 15, 16, true, false, 4, 8, "", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "4": makePose(b[1], 0, -4, 0), "8": makePose(b[1]), "12": makePose(b[1], 0, -4, 0), [last]: makePose(b[1]) },
      "2": { "0": makePose(b[2]), "4": makePose(b[2], 0, 0, 4), "8": makePose(b[2]), "12": makePose(b[2], 0, 0, -4), [last]: makePose(b[2]) },
      "3": { "0": makePose(b[3]), "4": makePose(b[3], 0, 0, 24 * sgn(dir)), "8": makePose(b[3]), "12": makePose(b[3], 0, 0, -24 * sgn(dir)), [last]: makePose(b[3]) },
      "4": { "0": makePose(b[4]), "4": makePose(b[4], 0, 0, -24 * sgn(dir)), "8": makePose(b[4]), "12": makePose(b[4], 0, 0, 24 * sgn(dir)), [last]: makePose(b[4]) },
      "5": { "0": makePose(b[5]), "4": makePose(b[5], 0, 0, -30 * sgn(dir)), "8": makePose(b[5]), "12": makePose(b[5], 0, 0, 30 * sgn(dir)), [last]: makePose(b[5]) },
      "6": { "0": makePose(b[6]), "4": makePose(b[6], 0, 0, 30 * sgn(dir)), "8": makePose(b[6]), "12": makePose(b[6], 0, 0, -30 * sgn(dir)), [last]: makePose(b[6]) },
      "10": { "0": makePose(b[10]), "4": makePose(b[10], 0, 0, -14), "12": makePose(b[10], 0, 0, 14), [last]: makePose(b[10]) },
    })),

    mkSet("anim_attack", "Attack", 18, 12, false, true, 3, 8, "melee", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "3": makePose(b[1], 0, 2, -8), "6": makePose(b[1], 0, 5, 14, 0, "easeOut"), [last]: makePose(b[1]) },
      "2": { "0": makePose(b[2]), "3": makePose(b[2], 0, 0, -14), "6": makePose(b[2], 0, 0, 22, 0, "easeOut"), [last]: makePose(b[2]) },
      "3": { "0": makePose(b[3]), "3": makePose(b[3], 0, 0, -28 * sgn(dir)), "6": makePose(b[3], 0, 0, 46 * sgn(dir), 0, "easeOut"), [last]: makePose(b[3]) },
      "4": { "0": makePose(b[4]), "3": makePose(b[4], 0, 0, 36 * sgn(dir)), "6": makePose(b[4], 0, 0, -64 * sgn(dir), 0, "easeOut"), [last]: makePose(b[4]) },
      "10": { "0": makePose(b[10]), "6": makePose(b[10], 0, 0, -28, 0, "easeOut"), [last]: makePose(b[10]) },
    })),

    mkSet("anim_breath", "Breath", 16, 14, false, true, 4, 10, "breath", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "3": makePose(b[1], 0, -4, -12), "6": makePose(b[1], 0, 4, 16, 2, "easeOut"), "10": makePose(b[1], 0, 3, 14, 2), [last]: makePose(b[1]) },
      "2": { "0": makePose(b[2]), "3": makePose(b[2], -2, 0, -20, 3), "6": makePose(b[2], 2, 0, 26, 4, "easeOut"), "10": makePose(b[2], 2, 0, 22, 3), [last]: makePose(b[2]) },
      "3": { "0": makePose(b[3]), "4": makePose(b[3], 0, 0, -30 * sgn(dir)), "8": makePose(b[3], 0, 0, 22 * sgn(dir)), [last]: makePose(b[3]) },
      "4": { "0": makePose(b[4]), "4": makePose(b[4], 0, 0, 30 * sgn(dir)), "8": makePose(b[4], 0, 0, -22 * sgn(dir)), [last]: makePose(b[4]) },
      "10": { "0": makePose(b[10]), "6": makePose(b[10], 0, 0, 35, 4, "easeOut"), [last]: makePose(b[10]) },
    })),

    mkSet("anim_poison", "Poison", 16, 12, false, true, 3, 8, "ranged", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "3": makePose(b[1], 0, -3, -10), "6": makePose(b[1], 0, 4, 12, 0, "easeOut"), [last]: makePose(b[1]) },
      "2": { "0": makePose(b[2]), "3": makePose(b[2], 0, 0, -18), "6": makePose(b[2], 0, 0, 24, 2, "easeOut"), [last]: makePose(b[2]) },
      "10": { "0": makePose(b[10]), "3": makePose(b[10], 0, 0, -30), "6": makePose(b[10], 0, 0, 48, 3, "easeOut"), [last]: makePose(b[10]) },
    })),

    mkSet("anim_sweep", "Sweep", 18, 12, false, true, 3, 8, "melee", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "3": makePose(b[1], 0, 0, -22), "7": makePose(b[1], 0, 2, 28, 0, "easeOut"), [last]: makePose(b[1]) },
      "3": { "0": makePose(b[3]), "3": makePose(b[3], 0, 0, -40), "7": makePose(b[3], 0, 0, 55, 0, "easeOut"), [last]: makePose(b[3]) },
      "4": { "0": makePose(b[4]), "3": makePose(b[4], 0, 0, -40), "7": makePose(b[4], 0, 0, 55, 0, "easeOut"), [last]: makePose(b[4]) },
      "10": { "0": makePose(b[10]), "3": makePose(b[10], 0, 0, -55), "7": makePose(b[10], 0, 0, 75, 4, "easeOut"), [last]: makePose(b[10]) },
    })),

    mkSet("anim_dash", "Dash", 20, 12, false, true, 2, 9, "dash", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "3": makePose(b[1], 0, 6, 22, 0, "easeOut"), "8": makePose(b[1], 0, 6, 20), [last]: makePose(b[1]) },
      "2": { "0": makePose(b[2]), "3": makePose(b[2], 2, 0, 18, 0, "easeOut"), "8": makePose(b[2], 2, 0, 16), [last]: makePose(b[2]) },
      "8": { "0": makePose(b[8]), "4": makePose(b[8], 0, 0, 28 * sgn(dir)), [last]: makePose(b[8]) },
      "9": { "0": makePose(b[9]), "4": makePose(b[9], 0, 0, -28 * sgn(dir)), [last]: makePose(b[9]) },
    })),

    mkSet("anim_throw", "Throw", 16, 12, false, true, 4, 8, "ranged", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "4": makePose(b[1], 0, -4, -14), "7": makePose(b[1], 0, 4, 16, 0, "easeOut"), [last]: makePose(b[1]) },
      "3": { "0": makePose(b[3]), "4": makePose(b[3], 0, 0, -65 * sgn(dir)), "7": makePose(b[3], 0, 0, 48 * sgn(dir), 0, "easeOut"), [last]: makePose(b[3]) },
      "4": { "0": makePose(b[4]), "4": makePose(b[4], 0, 0, 65 * sgn(dir)), "7": makePose(b[4], 0, 0, -48 * sgn(dir), 0, "easeOut"), [last]: makePose(b[4]) },
    })),

    mkSet("anim_stomp", "Stomp", 16, 14, false, true, 5, 10, "aoe", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "4": makePose(b[1], 0, -12, -16), "7": makePose(b[1], 0, 8, 12, 0, "easeOut"), [last]: makePose(b[1]) },
      "2": { "0": makePose(b[2]), "4": makePose(b[2], 0, 0, -18), "7": makePose(b[2], 0, 0, 20, 0, "easeOut"), [last]: makePose(b[2]) },
      "5": { "0": makePose(b[5]), "4": makePose(b[5], 0, -6, -20), "7": makePose(b[5], 0, 4, 10, 0, "easeOut"), [last]: makePose(b[5]) },
      "6": { "0": makePose(b[6]), "4": makePose(b[6], 0, -6, 20), "7": makePose(b[6], 0, 4, -10, 0, "easeOut"), [last]: makePose(b[6]) },
    })),

    mkSet("anim_fly", "Fly", 18, 12, true, false, 3, 8, "", (dir, b, last) => ({
      "1": { "0": makePose(b[1], 0, -4, 0), "6": makePose(b[1], 0, -9, 3), [last]: makePose(b[1], 0, -4, 0) },
      "8": { "0": makePose(b[8], 0, 0, -28 * sgn(dir)), "6": makePose(b[8], 0, 0, 34 * sgn(dir)), [last]: makePose(b[8], 0, 0, -28 * sgn(dir)) },
      "9": { "0": makePose(b[9], 0, 0, 28 * sgn(dir)), "6": makePose(b[9], 0, 0, -34 * sgn(dir)), [last]: makePose(b[9], 0, 0, 28 * sgn(dir)) },
      "10": { "0": makePose(b[10]), "6": makePose(b[10], 0, 0, 14), [last]: makePose(b[10]) },
    })),

    mkSet("anim_hurt", "Hurt", 14, 8, false, false, 1, 4, "", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "2": makePose(b[1], -4, 4, -16), "5": makePose(b[1], 2, 2, 8), [last]: makePose(b[1]) },
      "2": { "0": makePose(b[2]), "2": makePose(b[2], 0, 0, -22), [last]: makePose(b[2]) },
    })),

    mkSet("anim_die", "Die", 12, 16, false, false, 1, 8, "", (dir, b, last) => ({
      "1": { "0": makePose(b[1]), "5": makePose(b[1], 0, -4, -18), "11": makePose(b[1], 0, 16, 74), [last]: makePose(b[1], 0, 20, 82) },
      "2": { "0": makePose(b[2]), "11": makePose(b[2], 0, 0, 28), [last]: makePose(b[2], 0, 0, 34) },
      "3": { "0": makePose(b[3]), [last]: makePose(b[3], 0, 0, 42) },
      "4": { "0": makePose(b[4]), [last]: makePose(b[4], 0, 0, -42) },
    })),
  ];
}

function buildMasterHybridPackage(defaultVariants = null, limbTheme = "proto", boneScaleOpts = {}) {
  const rigsByDir = {};
  for (const dir of DIRS) {
    rigsByDir[dir] = {
      bones: baseBonesForDir(dir, boneScaleOpts),
      blocks: buildHybridBlocksForDir(dir, limbTheme),
    };
  }

  const defV = {
    Head: "Đầu Mầm Sinh",
    Body: "Thân Mầm Sinh",
    Wings: "Không Cánh",
    Tail: "Không Đuôi",
    Weapon: "Không Vũ Khí",
    ...(defaultVariants || {}),
  };

  const groupBlocks = [
    {
      name: "Head",
      defaultVariant: defV.Head,
      variants: [
        { name: "Đầu Mầm Sinh", blockIds: [102] },
        { name: "Đầu Sừng Thiết Giáp", blockIds: [122] },
        { name: "Đầu Nanh Độc", blockIds: [132] },
        { name: "Đầu Ếch Dung Nham", blockIds: [142] },
        { name: "Đầu Golem Băng Tinh", blockIds: [152] },
      ],
    },
    {
      name: "Body",
      defaultVariant: defV.Body,
      variants: [
        { name: "Thân Mầm Sinh", blockIds: [101] },
        { name: "Thân Mầm Quang Hợp", blockIds: [111] },
        { name: "Thân Giáp Gai", blockIds: [121] },
        { name: "Thân Độc Quang", blockIds: [131] },
        { name: "Thân Lõi Dung Nham", blockIds: [141] },
        { name: "Thân Golem Băng Tinh", blockIds: [151] },
      ],
    },
    {
      name: "Wings",
      defaultVariant: defV.Wings,
      variants: [
        { name: "Không Cánh", blockIds: [] },
        { name: "Cánh Chuồn Quang Học", blockIds: [108, 109] },
        { name: "Cánh Dơi Đột Biến", blockIds: [128, 129] },
        { name: "Cánh Lôi Quang", blockIds: [148, 149] },
      ],
    },
    {
      name: "Tail",
      defaultVariant: defV.Tail,
      variants: [
        { name: "Không Đuôi", blockIds: [] },
        { name: "Đuôi Nọc Bọ Cạp", blockIds: [161] },
        { name: "Đuôi Lõi Nhiệt Nham", blockIds: [162] },
        { name: "Đuôi Tụ Điện Lôi Quang", blockIds: [163] },
      ],
    },
    {
      name: "Weapon",
      defaultVariant: defV.Weapon,
      variants: [
        { name: "Không Vũ Khí", blockIds: [] },
        { name: "Vuốt Sơ Sinh", blockIds: [107] },
        { name: "Đuôi Bọ Cạp Độc", blockIds: [127] },
        { name: "Kiếm Sừng Tinh Thể", blockIds: [137] },
      ],
    },
  ];

  const animationSets = buildAnimationSets(rigsByDir);

  // Collect used assets across all 4 directions
  const usedAssets = {};
  for (const dir of DIRS) {
    for (const blk of rigsByDir[dir].blocks) {
      if (blk.img && savedAssetsBase64[blk.img]) {
        usedAssets[blk.img] = savedAssetsBase64[blk.img];
      }
    }
  }

  return {
    format: "BoneAnimatorStudioWeb",
    version: 2,
    model: {
      nid: 300,
      dir: "down",
      dirMode: 4,
      initialDirMode: 4,
      activeDirs: ["down", "up", "left", "right"],
      bones: JSON.parse(JSON.stringify(rigsByDir.down.bones)),
      blocks: JSON.parse(JSON.stringify(rigsByDir.down.blocks)),
      groupBlocks,
      rigsByDir,
      animationSets,
      activeAnimation: "Idle",
      effects: [],
    },
    assets: usedAssets,
  };
}

const protoPkg = buildMasterHybridPackage(null, "proto");
const armorPkg = buildMasterHybridPackage(
  { Head: "Đầu Sừng Thiết Giáp", Body: "Thân Giáp Gai", Wings: "Không Cánh", Tail: "Không Đuôi", Weapon: "Không Vũ Khí" },
  "armor",
  { bodyL: 52, headL: 40, armL: 36, legL: 36 }
);
const venomPkg = buildMasterHybridPackage(
  { Head: "Đầu Nanh Độc", Body: "Thân Độc Quang", Wings: "Không Cánh", Tail: "Đuôi Nọc Bọ Cạp", Weapon: "Không Vũ Khí" },
  "venom",
  { bodyL: 46, headL: 35, armL: 38, legL: 32 }
);

const protoMeta = {
  id: "proto",
  displayName: "Dòng Lai Tiến Hoá",
  muzzle: { down: [0, -52], up: [0, -74], left: [-34, -56], right: [34, -56] },
  footRadiusPx: 24,
};
const armorMeta = {
  id: "armor",
  displayName: "Giáp Thú Sừng Đá",
  muzzle: { down: [0, -62], up: [0, -84], left: [-42, -62], right: [42, -62] },
  footRadiusPx: 30,
};
const venomMeta = {
  id: "venom",
  displayName: "Bọ Cạp Độc Đầm Lầy",
  muzzle: { down: [16, -66], up: [-16, -76], left: [-38, -64], right: [38, -64] },
  footRadiusPx: 26,
};

// Write Studio JSON project files
fs.writeFileSync(path.join(ASSETS_DIR, "evo_creature_studio_project.json"), JSON.stringify(protoPkg, null, 2));
fs.writeFileSync(path.join(ASSETS_DIR, "species_armor_project.json"), JSON.stringify(armorPkg, null, 2));
fs.writeFileSync(path.join(ASSETS_DIR, "species_venom_project.json"), JSON.stringify(venomPkg, null, 2));
fs.writeFileSync(path.join(ASSETS_DIR, "species_proto_meta.json"), JSON.stringify(protoMeta, null, 2));
fs.writeFileSync(path.join(ASSETS_DIR, "species_armor_meta.json"), JSON.stringify(armorMeta, null, 2));
fs.writeFileSync(path.join(ASSETS_DIR, "species_venom_meta.json"), JSON.stringify(venomMeta, null, 2));

// Write runtime JS bundles
fs.writeFileSync(
  path.join(JS_DIR, "creature_data.js"),
  `// Auto-generated BoneAnimatorStudioWeb v2 (v23 Studio standard) hybrid creature package\nwindow.DEFAULT_CREATURE_STUDIO_PACKAGE = ${JSON.stringify(protoPkg)};\n`
);
fs.writeFileSync(
  path.join(JS_DIR, "species_armor.js"),
  `// Auto-generated BoneAnimatorStudioWeb v2 package & muzzle metadata for species: armor\nwindow.SPECIES_PACKAGES = window.SPECIES_PACKAGES || {};\nwindow.SPECIES_META = window.SPECIES_META || {};\nwindow.SPECIES_META.armor = ${JSON.stringify(armorMeta)};\nwindow.SPECIES_PACKAGES.armor = ${JSON.stringify(armorPkg)};\n`
);
fs.writeFileSync(
  path.join(JS_DIR, "species_venom.js"),
  `// Auto-generated BoneAnimatorStudioWeb v2 package & muzzle metadata for species: venom\nwindow.SPECIES_PACKAGES = window.SPECIES_PACKAGES || {};\nwindow.SPECIES_META = window.SPECIES_META || {};\nwindow.SPECIES_META.proto = ${JSON.stringify(protoMeta)};\nwindow.SPECIES_META.venom = ${JSON.stringify(venomMeta)};\nwindow.SPECIES_PACKAGES.venom = ${JSON.stringify(venomPkg)};\n`
);

console.log(
  `Generated ${Object.keys(savedAssetsBase64).length} PNG sprites and Studio v23 JSON packages (${protoPkg.model.blocks.length} blocks, ${protoPkg.model.animationSets.length} animations, ${protoPkg.model.groupBlocks.length} GroupBlocks).`
);
