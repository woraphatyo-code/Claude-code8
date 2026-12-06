// สร้างเมืองจากแผนที่จริง (OpenStreetMap) ทีละส่วน 64x64 บล็อก — 1 บล็อก = 1 เมตร
// ลำดับ: เคลียร์ → พื้น/น้ำ/ถนน/ทางเท้า (ราสเตอร์ทีละพิกเซล) → ทางยกระดับ/รางลอยฟ้า → ตึก (มีภายใน) → ของริมทาง/ป้าย/ไฟจราจร → สถานที่สำคัญ
import { Builder, hash, rng } from "./builder.js";
import { BL, S, blockKey } from "./blocks.js";
import { featuresIn, tileFeatures, thaiOf, engOf, nameOf } from "./osm.js";
import { K, ENUMS } from "./osm_format.js";
import { raster, FACING, DX, DZ } from "./geom.js";
import { cellContext } from "./map.js";
import * as St from "./structures.js";
import { building } from "./bldg.js";
import { foodStall } from "./street.js";

export const CELL = 64;
export const GEN_VERSION = 3; // เปลี่ยนเลขนี้เมื่อรูปแบบการสร้างเปลี่ยน → ส่วนที่สร้างด้วยเวอร์ชันเก่าจะถูกสร้างใหม่อัตโนมัติ
const M = 4; // ขอบเผื่อรอบ cell (ต้นไม้/โคมไฟที่ยื่นข้าม cell)
const WN = CELL + 2 * M;
const HW = ENUMS.highway, AR = ENUMS.area, RW = ENUMS.railway, ND = ENUMS.node, BA = ENUMS.barrier;

// ---------- ชนิดพื้นที่ ----------
const AREA = {
  residential: [1, "yard"], commercial: [1, "paved"], retail: [1, "paved"], industrial: [1, "concrete"], railway: [1, "gravel"], military: [1, "yard"], farmland: [1, "grass"],
  construction: [2, "dirt"], school: [2, "campus"], university: [2, "campus"], college: [2, "campus"], kindergarten: [2, "campus"], hospital: [2, "paved"], place_of_worship: [2, "temple"],
  park: [3, "park"], garden: [3, "park"], recreation_ground: [3, "park"], meadow: [3, "grass"], wood: [3, "wood"], scrub: [3, "wood"], wetland: [3, "grass"], golf_course: [3, "grass"], cemetery: [3, "cemetery"], grave_yard: [3, "cemetery"],
  grass: [4, "grass"], sports_centre: [4, "paved"], stadium: [4, "paved"],
  pitch: [5, "pitch"], playground: [5, "playground"], parking: [5, "parking"], parking_space: [6, "parking"], marketplace: [5, "market"], fuel: [5, "fuel"], bus_station: [5, "paved"], plaza: [5, "plaza"], pier: [7, "pier"],
};
const SURF = ["", "yard", "paved", "concrete", "gravel", "grass", "dirt", "campus", "temple", "park", "wood", "cemetery", "pitch", "playground", "parking", "market", "fuel", "plaza", "pier"];
const SI = Object.fromEntries(SURF.map((s, i) => [s, i]));

const RANK = (hw) => ({ motorway: 9, trunk: 8, primary: 7, secondary: 6, tertiary: 5, unclassified: 4, residential: 4, living_street: 3, busway: 3, service: 2, pedestrian: 2, track: 1 })[hw.replace("_link", "")] || 0;
const FOOT = new Set(["footway", "path", "cycleway", "steps", "pedestrian", "track"]);
const NOMARK = new Set(["service", "track", "living_street", "construction", "busway"]);

// ---------- ช่วยวาดคอลัมน์ (รวมแถวเป็นคำสั่งเติมใหญ่) ----------
class Cols {
  constructor() { this.L = new Array(CELL * CELL); for (let i = 0; i < this.L.length; i++) this.L[i] = []; }
  add(lx, lz, y1, y2, b) { if (lx < 0 || lz < 0 || lx >= CELL || lz >= CELL || b == null) return; this.L[lz * CELL + lx].push([y1, y2, b]); }
  emit(B, x1, z1) {
    for (let lz = 0; lz < CELL; lz++) {
      let start = 0, sig = null, L = null;
      const flush = (end) => { if (sig) for (const [a, b, k] of L) B.fill(x1 + start, a, z1 + lz, x1 + end, b, z1 + lz, k); };
      for (let lx = 0; lx < CELL; lx++) {
        const cur = this.L[lz * CELL + lx];
        let s = "";
        for (const [a, b, k] of cur) s += a + "," + b + "," + blockKey(k) + ";";
        if (s !== sig) { flush(lx - 1); start = lx; sig = s; L = cur; }
      }
      flush(CELL - 1);
    }
  }
}

function segInfo(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const L = Math.hypot(dx, dz) || 1e-9;
  const ux = dx / L, uz = dz / L;
  let t = (px - ax) * ux + (pz - az) * uz;
  const tc = t < 0 ? 0 : t > L ? L : t;
  const off = (px - ax) * -uz + (pz - az) * ux; // + = ด้านขวาของทิศเส้น (แกน z ชี้ใต้)
  const d = Math.hypot(px - ax - ux * tc, pz - az - uz * tc);
  return { d, off, t: tc, L, ux, uz, along: px * ux + pz * uz };
}

// ต้นไม้หลายแบบ (ก้ามปู / ปาล์ม / ลีลาวดี / ต้นเล็ก / พุ่ม)
export function cityTree(B, x, z, r, kind) {
  const k = kind ?? Math.floor(r() * 5);
  switch (k) {
    case 0: { // ก้ามปู (จามจุรี) ทรงร่มกว้าง
      B.fill(x, 0, z, x, 4, z, BL.log);
      B.fill(x - 3, 5, z - 2, x + 3, 5, z + 2, BL.oakLeaves);
      B.fill(x - 2, 5, z - 3, x + 2, 5, z + 3, BL.oakLeaves);
      B.fill(x - 2, 6, z - 2, x + 2, 6, z + 2, BL.oakLeaves);
      B.set(x, 5, z, BL.log);
      break;
    }
    case 1: St.palm(B, x, z, 6 + Math.floor(r() * 3)); break;
    case 2: { // ลีลาวดี (ดอกขาว)
      B.fill(x, 0, z, x, 2, z, BL.log);
      B.fill(x - 1, 3, z - 1, x + 1, 3, z + 1, S("azalea_leaves_flowered", { persistent_bit: true }));
      B.set(x, 4, z, S("azalea_leaves_flowered", { persistent_bit: true }));
      break;
    }
    case 3: St.tree(B, x, z, 4 + Math.floor(r() * 2), r() < 0.5 ? BL.leaves : BL.oakLeaves); break;
    default: B.set(x, 0, z, r() < 0.5 ? BL.azalea : S("azalea_leaves_flowered", { persistent_bit: true }));
  }
}

// โคมไฟถนน (ติดเองตอนค่ำ): เสาเหล็ก + แขน + หลอดเรดสโตน/เซนเซอร์แสงกลับด้าน
function streetLamp(B, x, z, ax, az, tall = 8) {
  B.fill(x, 0, z, x, tall - 1, z, BL.ironBars);
  B.set(x, tall, z, BL.iron);
  B.set(x + ax, tall, z + az, BL.ironBars);
  B.set(x + 2 * ax, tall, z + 2 * az, BL.nightSensor);
  B.set(x + 2 * ax, tall - 1, z + 2 * az, BL.lamp);
  B.set(x, 1, z, BL.light(6));
}

// ---------- ไฟจราจร: ตำแหน่งเสา/หัวไฟ (ใช้ทั้งตอนสร้าง และตอนสลับสีไฟในเกม) ----------
// กลุ่ม 0 = ถนนแนวตะวันออก-ตะวันตก, 1 = แนวเหนือ-ใต้ (สองกลุ่มสลับกันเขียว/แดง)
export function signalLayout(node, roads) {
  const x = node.rings[0][0] + 0.5, z = node.rings[0][1] + 0.5;
  const ang = (node.dir * Math.PI) / 180;
  const ux = Math.cos(ang), uz = Math.sin(ang);
  // ความกว้างถนนหลัก (แกน 0) และถนนตัด (แกน 1) ที่จุดนี้
  const w = [8, 0], best = [3, 3];
  for (const f of roads) {
    if (f.k !== K.ROAD || f.hs) continue;
    for (const r of f.rings) for (let i = 0; i + 3 < r.length; i += 2) {
      const s = segInfo(x, z, r[i], r[i + 1], r[i + 2], r[i + 3]);
      if (s.d >= 3) continue;
      const dx = r[i + 2] - r[i], dz = r[i + 3] - r[i + 1], L = Math.hypot(dx, dz) || 1;
      const ax = Math.abs((dx * ux + dz * uz) / L) >= 0.7 ? 0 : 1;
      if (s.d < best[ax] || (s.d === best[ax] && f.w > w[ax])) { best[ax] = s.d; w[ax] = f.w; }
    }
  }
  const heads = [];
  for (let ax = 0; ax < 2; ax++) {
    if (ax === 1 && !w[1]) break; // ไม่มีถนนตัด (ไฟคนข้ามกลางถนน)
    const vx = ax ? -uz : ux, vz = ax ? ux : uz; // แนวถนนที่ไฟชุดนี้ควบคุม
    const hwA = w[ax] / 2, hwB = w[1 - ax] / 2;
    for (const s of [1, -1]) {
      // รถวิ่งไปทาง s·v ชิดซ้าย → เสาอยู่มุมก่อนถึงแยก ฝั่งซ้ายของรถ
      const mx = s * vx, mz = s * vz; // ทิศรถวิ่ง
      const lx = mz, lz = -mx; // ซ้ายของรถ
      const px = Math.floor(x - mx * (hwB + 2) + lx * (hwA + 1)), pz = Math.floor(z - mz * (hwB + 2) + lz * (hwA + 1));
      // แขนยื่นเข้าหาถนน (แกนหลักที่ใกล้ทิศ -ซ้าย)
      const aX = Math.abs(lx) >= Math.abs(lz) ? -Math.sign(lx) : 0;
      const aZ = aX ? 0 : -Math.sign(lz) || 1;
      const L = Math.max(2, Math.min(4, Math.round(hwA / 2)));
      heads.push({ px, pz, ax: aX, az: aZ, hx: px + aX * L, hz: pz + aZ * L, L, group: ax });
    }
  }
  return heads;
}
export const SIG_Y = { red: 7, yellow: 6, green: 5 };
// บล็อกของไฟแต่ละสี (สว่างจริงตอนกลางคืน) — สคริปต์ main.js สลับตามรอบเวลา
export const SIG_ON = { red: "minecraft:magma", yellow: "minecraft:ochre_froglight", green: "minecraft:verdant_froglight" };
export const SIG_OFF = "minecraft:black_concrete";
export const PED = { y: 3, stop: "minecraft:red_concrete", walk: "minecraft:lime_concrete" };
function trafficSignal(B, node, roads) {
  for (const h of signalLayout(node, roads)) {
    B.fill(h.px, 0, h.pz, h.px, 8, h.pz, BL.conc("yellow")); // เสา (ทาสีเหลืองดำ)
    B.set(h.px, 2, h.pz, BL.conc("black"));
    B.set(h.px, 4, h.pz, BL.conc("black"));
    for (let i = 1; i <= h.L; i++) B.set(h.px + h.ax * i, 8, h.pz + h.az * i, BL.iron);
    // หัวไฟ: เริ่มที่แดง (สคริปต์จะสลับสีให้)
    B.set(h.hx, SIG_Y.red, h.hz, S(SIG_ON.red.slice(10), {}));
    B.set(h.hx, SIG_Y.yellow, h.hz, BL.conc("black"));
    B.set(h.hx, SIG_Y.green, h.hz, BL.conc("black"));
    // ไฟคนข้าม (บนเสา) + ปุ่มกดข้าม
    B.set(h.px, PED.y, h.pz, BL.conc("red"));
    B.set(h.px, 1, h.pz, S("stone_button", { facing_direction: 1, button_pressed_bit: false }));
  }
}

// ---------- ป้าย ----------
import { addSign, wallSign, standSign } from "./signs.js";
export { addSign, wallSign, standSign };
const nm2 = (i) => {
  const th = thaiOf(i), en = engOf(i);
  return en ? [th, en] : [th];
};

// ==========================================================
export function* genCell(cx, cz, yMin, yMax) {
  const x1 = cx * CELL, z1 = cz * CELL, x2 = x1 + CELL - 1, z2 = z1 + CELL - 1;
  const wx = x1 - M, wz = z1 - M; // มุมหน้าต่างคำนวณ
  const B = new Builder({ x1, z1, x2, z2 }, yMin, yMax);
  B.signs = [];
  const fs = featuresIn(wx - 2, wz - 2, wx + WN + 2, wz + WN + 2);
  const deep = Math.max(1, Math.min(6, -yMin - 2)); // ความลึกน้ำสูงสุดที่ขุดได้
  const top = yMax;

  // 1) เคลียร์ทั้งคอลัมน์ (รวมตึกเก่าจากเวอร์ชันก่อน) + ดินใต้พื้น
  B.fill(x1, 0, z1, x2, top, z2, BL.air);
  B.fill(x1, -2 - deep, z1, x2, -2, z2, BL.dirt);
  yield;

  const N = WN * WN;
  const idx = (x, z) => (z - wz) * WN + (x - wx);
  const inW = (x, z) => x >= wx && z >= wz && x < wx + WN && z < wz + WN;

  // 2) พื้นที่ (สวน/ที่จอดรถ/โรงเรียน ฯลฯ)
  const areaS = new Uint8Array(N), areaP = new Uint8Array(N);
  const areaF = new Array(N);
  const tmp = new Uint8Array(N);
  for (const f of fs) {
    if (f.k !== K.AREA) continue;
    const type = AR[f.t];
    const a = AREA[type];
    if (!a || f.line) continue;
    tmp.fill(0);
    raster(f.rings, wx, wz, WN, WN, tmp);
    const s = SI[a[1]];
    for (let i = 0; i < N; i++) if (tmp[i] && a[0] >= areaP[i]) { areaP[i] = a[0]; areaS[i] = s; areaF[i] = f; }
  }
  // 3) น้ำ
  const water = new Uint8Array(N); // ความลึก
  const pool = new Uint8Array(N);
  for (const f of fs) {
    if (f.k === K.WATER) {
      tmp.fill(0);
      raster(f.rings, wx, wz, WN, WN, tmp);
      for (let i = 0; i < N; i++) if (tmp[i]) { if (f.t === 1) pool[i] = 1; else water[i] = Math.max(water[i], f.t === 2 ? deep : Math.min(deep, 3)); }
    } else if (f.k === K.WATERWAY) {
      const hw = f.w / 2;
      for (const r of f.rings) for (let i = 0; i + 3 < r.length; i += 2) {
        const ax = r[i], az = r[i + 1], bx = r[i + 2], bz = r[i + 3];
        for (let z = Math.max(wz, Math.floor(Math.min(az, bz) - hw - 1)); z <= Math.min(wz + WN - 1, Math.ceil(Math.max(az, bz) + hw + 1)); z++)
          for (let x = Math.max(wx, Math.floor(Math.min(ax, bx) - hw - 1)); x <= Math.min(wx + WN - 1, Math.ceil(Math.max(ax, bx) + hw + 1)); x++) {
            const s = segInfo(x + 0.5, z + 0.5, ax, az, bx, bz);
            if (s.d < hw) water[idx(x, z)] = Math.max(water[idx(x, z)], Math.min(deep, f.w >= 8 ? 3 : 2));
          }
      }
    }
  }
  yield;

  // 4) ถนน/ทางเท้า บนพื้น (เลือกถนนที่ "ลึกเข้าไปในผิวถนน" มากที่สุดต่อพิกเซล)
  const rE = new Float32Array(N).fill(1e9), rOff = new Float32Array(N), rAl = new Float32Array(N), rU = new Float32Array(N * 2);
  const rF = new Array(N);
  const roads = fs.filter((f) => f.k === K.ROAD && !f.tunnel);
  const decks = []; // [i, H, kind, info]
  const deckAt = new Array(N);
  for (const f of roads) {
    const reach = f.w / 2 + Math.max(f.sw, 1.2);
    f.rings.forEach((r, ri) => {
      const hs = f.hs ? f.hs[ri] : null;
      for (let i = 0; i + 3 < r.length; i += 2) {
        const ax = r[i], az = r[i + 1], bx = r[i + 2], bz = r[i + 3];
        const za = Math.max(wz, Math.floor(Math.min(az, bz) - reach - 1)), zb = Math.min(wz + WN - 1, Math.ceil(Math.max(az, bz) + reach + 1));
        const xa = Math.max(wx, Math.floor(Math.min(ax, bx) - reach - 1)), xb = Math.min(wx + WN - 1, Math.ceil(Math.max(ax, bx) + reach + 1));
        for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) {
          const s = segInfo(x + 0.5, z + 0.5, ax, az, bx, bz);
          const e = s.d - f.w / 2;
          if (e >= reach - f.w / 2) continue;
          const k = idx(x, z);
          if (hs) {
            const h = hs[i / 2] + ((hs[i / 2 + 1] - hs[i / 2]) * s.t) / s.L;
            if (h >= 1.5) {
              if (e < 1) { (deckAt[k] || (deckAt[k] = [])).push({ H: Math.round(h), rail: false, e, off: s.off, along: s.along, ux: s.ux, uz: s.uz, f }); }
              continue;
            }
          }
          if (FOOT.has(HW[f.t]) && rE[k] < 1e8 && !FOOT.has(HW[rF[k].t]) && rE[k] < 0) continue; // ทางเดินไม่ทับถนน
          if (e < rE[k] - 0.01 || (Math.abs(e - rE[k]) < 0.01 && RANK(HW[f.t]) > RANK(HW[rF[k].t]))) {
            rE[k] = e; rOff[k] = s.off; rAl[k] = s.along; rU[2 * k] = s.ux; rU[2 * k + 1] = s.uz; rF[k] = f;
          }
        }
      }
    });
  }
  // รางรถไฟ
  const railG = new Uint8Array(N);
  const rails = fs.filter((f) => f.k === K.RAIL);
  const isTunnel = (f) => !f.hs && (f.tunnel || (RW[f.t] === "subway" && f.layer < 0));
  const tunRails = rails.filter(isTunnel);
  for (const f of rails) {
    if (isTunnel(f)) continue; // รถไฟใต้ดิน: สร้างใต้ดินในขั้น 6b
    f.rings.forEach((r, ri) => {
      const hs = f.hs ? f.hs[ri] : null;
      for (let i = 0; i + 3 < r.length; i += 2) {
        const ax = r[i], az = r[i + 1], bx = r[i + 2], bz = r[i + 3];
        for (let z = Math.max(wz, Math.floor(Math.min(az, bz) - 4)); z <= Math.min(wz + WN - 1, Math.ceil(Math.max(az, bz) + 4)); z++)
          for (let x = Math.max(wx, Math.floor(Math.min(ax, bx) - 4)); x <= Math.min(wx + WN - 1, Math.ceil(Math.max(ax, bx) + 4)); x++) {
            const s = segInfo(x + 0.5, z + 0.5, ax, az, bx, bz);
            if (s.d >= 3.2) continue;
            const k = idx(x, z);
            const h = hs ? hs[i / 2] + ((hs[i / 2 + 1] - hs[i / 2]) * s.t) / s.L : 0;
            if (h >= 1.5) (deckAt[k] || (deckAt[k] = [])).push({ H: Math.round(h), rail: true, e: s.d - 2.0, off: s.off, along: s.along, ux: s.ux, uz: s.uz, f });
            else if (s.d < 1.6) railG[k] = s.d < 0.55 ? (Math.abs(s.ux) >= Math.abs(s.uz) ? 2 : 3) : 1;
          }
      }
    });
  }
  yield;

  // 5) รอยตึก (ใช้ตัดสินพื้นรอบตึก)
  const bmask = new Uint8Array(N);
  const blds = fs.filter((f) => f.k === K.BUILDING);
  for (const f of blds) { if (f.flags & 2) continue; raster(f.rings, wx, wz, WN, WN, bmask); }
  // ระยะจากตึก (แมนฮัตตัน สูงสุด 6)
  const bd = new Uint8Array(N).fill(99);
  for (let i = 0; i < N; i++) if (bmask[i]) bd[i] = 0;
  for (let pass = 0; pass < 2; pass++)
    for (let z = 0; z < WN; z++) for (let x = 0; x < WN; x++) {
      const i = pass ? (WN - 1 - z) * WN + (WN - 1 - x) : z * WN + x;
      const xx = pass ? WN - 1 - x : x, zz = pass ? WN - 1 - z : z;
      const d1 = pass ? (xx < WN - 1 ? bd[i + 1] : 99) : xx ? bd[i - 1] : 99;
      const d2 = pass ? (zz < WN - 1 ? bd[i + WN] : 99) : zz ? bd[i - WN] : 99;
      bd[i] = Math.min(bd[i], d1 + 1, d2 + 1);
    }

  // ทางม้าลาย (จุด crossing / ไฟจราจร)
  const zebra = new Uint8Array(N);
  for (const f of fs) {
    if (f.k !== K.NODE) continue;
    const t = ND[f.t];
    if (t !== "crossing" && t !== "traffic_signals") continue;
    const nx0 = f.rings[0][0] + 0.5, nz0 = f.rings[0][1] + 0.5;
    const ang = (f.dir * Math.PI) / 180, ux = Math.cos(ang), uz = Math.sin(ang);
    const off = t === "traffic_signals" ? 7 : 0; // ไฟจราจร: ทางม้าลายก่อนถึงแยก
    for (const sgn of off ? [1, -1] : [0]) {
      const cx0 = nx0 + ux * off * sgn, cz0 = nz0 + uz * off * sgn;
      for (let z = Math.floor(cz0 - 16); z <= cz0 + 16; z++) for (let x = Math.floor(cx0 - 16); x <= cx0 + 16; x++) {
        if (!inW(x, z)) continue;
        const k = idx(x, z);
        if (rE[k] >= 0 || !rF[k] || FOOT.has(HW[rF[k].t])) continue;
        const a = (x + 0.5 - cx0) * rU[2 * k] + (z + 0.5 - cz0) * rU[2 * k + 1];
        if (Math.abs(a) > 1.6) continue;
        if (Math.hypot(x + 0.5 - cx0, z + 0.5 - cz0) > rF[k].w / 2 + 2) continue;
        zebra[k] = (Math.floor(rOff[k] + 100) & 1) ? 1 : 2;
      }
    }
  }

  // 6) ประกอบคอลัมน์พื้น
  const C = new Cols();
  const roadKind = new Uint8Array(N); // 1 ถนน 2 ทางเท้า 3 ทางเดิน
  for (let i = 0; i < N; i++) {
    const f = rF[i];
    if (!f || rE[i] >= Math.max(f.sw, FOOT.has(HW[f.t]) ? 0 : 0.01)) continue;
    roadKind[i] = FOOT.has(HW[f.t]) ? 3 : rE[i] < 0 ? 1 : 2;
  }
  for (let lz = 0; lz < CELL; lz++) for (let lx = 0; lx < CELL; lx++) {
    const x = x1 + lx, z = z1 + lz, i = idx(x, z);
    const f = rF[i];
    const h = hash(x, z, 1);
    let surf = BL.grass;
    let wat = water[i];
    if (roadKind[i]) wat = 0; // ถนน/สะพานทับคลอง
    if (pool[i] && !roadKind[i]) {
      C.add(lx, lz, -2 - Math.min(deep, 2), -2 - Math.min(deep, 2), BL.quartz);
      C.add(lx, lz, -1 - Math.min(deep, 2), -1, BL.water);
      continue;
    }
    if (wat && !bmask[i]) {
      C.add(lx, lz, -1 - wat, -2, BL.water);
      C.add(lx, lz, -1, -1, wat >= 2 && h < 0.04 ? BL.lily : BL.air); // ไม่ให้มีดิน/หญ้าปิดผิวน้ำ
      continue;
    }
    // ติดน้ำ → เขื่อนหิน + ราวกันตก
    let nearWater = false;
    for (let d = 0; d < 4; d++) { const j = idx(x + DX[d], z + DZ[d]); if (inW(x + DX[d], z + DZ[d]) && water[j] && !roadKind[j] && !bmask[j]) nearWater = true; }
    if (roadKind[i] === 1) {
      const hw = HW[f.t];
      let b = NOMARK.has(hw) ? BL.road : BL.conc("gray");
      if (hw === "track") b = S("coarse_dirt", {});
      const a = Math.abs(rOff[i]), al = rAl[i];
      const w = f.w;
      if (!NOMARK.has(hw) && w >= 4.5) {
        if (!f.oneway && w >= 5 && a < (w >= 14 ? 0.95 : 0.5) && (RANK(hw) >= 5 || ((al % 8) + 8) % 8 < 4)) b = BL.lineY;
        else if (w >= 7 && a > w / 2 - 1.0 && a < w / 2 - 0.35) b = BL.lineW;
        else {
          const L = Math.max(1, Math.round(w / 3.25));
          if (L >= 2) {
            const lw = w / L;
            const pos = f.oneway ? rOff[i] + w / 2 : a;
            for (let q = 1; q < L; q++) {
              const line = f.oneway ? q * lw : (q - (L % 2 ? 0 : 0)) * lw;
              if (!f.oneway && line >= w / 2 - 0.5) break;
              if (Math.abs(pos - line) < 0.42 && ((al % 9) + 9) % 9 < 4) b = BL.lineW;
            }
          }
        }
      }
      if (zebra[i] === 2) b = BL.lineW;
      else if (zebra[i] === 1) b = BL.conc("gray");
      if (wat || water[i]) C.add(lx, lz, -2, -2, BL.concrete); // พื้นสะพาน
      C.add(lx, lz, -1, -1, b);
      if (f.bridge && rE[i] > -0.9 && (wat || water[i] || nearWater)) C.add(lx, lz, 0, 0, BL.ironBars);
      continue;
    }
    if (roadKind[i] === 2) {
      // ทางเท้า: ขอบฟุตบาททาสีขาว-ดำ/ขาว-แดง
      const e = rE[i];
      if (e < 0.9) {
        const seg = Math.floor(rAl[i]);
        surf = seg & 1 ? (hash(Math.floor(rAl[i] / 25), 3) < 0.35 ? BL.curbR : BL.curbB) : BL.curbW;
        if (water[i]) C.add(lx, lz, -2 - deep, -2, BL.stoneBrick);
        C.add(lx, lz, -1, -1, surf);
        if (f.bridge && (water[i] || nearWater)) C.add(lx, lz, 0, 0, BL.ironBars);
        continue;
      }
      const pat = hash(Math.floor(rAl[i] / 40), 5) < 0.5;
      surf = pat ? ((Math.floor(rAl[i]) + Math.floor(e)) & 1 ? BL.sidewalk : BL.tile) : (Math.floor(rAl[i] / 2) + Math.floor(e)) & 1 ? BL.terra("pink") : BL.terra("white");
      if (water[i]) C.add(lx, lz, -2 - deep, -2, BL.stoneBrick);
      C.add(lx, lz, -1, -1, surf);
      if (f.bridge && (water[i] || nearWater) && e > f.sw - 1) C.add(lx, lz, 0, 0, BL.ironBars);
      continue;
    }
    if (roadKind[i] === 3) {
      const hw = HW[f.t];
      surf = hw === "steps" ? BL.stoneBrick : hw === "cycleway" ? BL.terra("green") : hw === "track" ? S("coarse_dirt", {}) : hw === "pedestrian" ? ((x + z) & 1 ? BL.tile : BL.sidewalk) : BL.sidewalk;
      if (water[i]) C.add(lx, lz, -2, -2, BL.concrete);
      C.add(lx, lz, -1, -1, surf);
      if (water[i] || nearWater) C.add(lx, lz, 0, 0, BL.ironBars);
      continue;
    }
    if (railG[i]) {
      C.add(lx, lz, -1, -1, S("gravel", {}));
      if (railG[i] >= 2) C.add(lx, lz, 0, 0, S("rail", { rail_direction: railG[i] === 2 ? 1 : 0 }));
      continue;
    }
    // พื้นที่ทั่วไป
    const s = SURF[areaS[i]] || "yard";
    const near = bd[i];
    switch (s) {
      case "paved": case "campus": case "temple": case "plaza": case "market": case "fuel":
        surf = s === "temple" ? ((x ^ z) & 2 ? BL.tile : BL.sQuartz) : s === "campus" ? (near <= 3 ? BL.sidewalk : BL.grass) : s === "market" ? BL.tile : (x + z) % 3 ? BL.tile : BL.sidewalk;
        break;
      case "concrete": surf = BL.concrete; break;
      case "gravel": surf = S("gravel", {}); break;
      case "dirt": surf = h < 0.5 ? BL.dirt : S("coarse_dirt", {}); break;
      case "pitch": {
        surf = BL.conc("lime");
        let edge = false;
        for (let d = 0; d < 4; d++) { const j = idx(x + DX[d], z + DZ[d]); if (inW(x + DX[d], z + DZ[d]) && SURF[areaS[j]] !== "pitch") edge = true; }
        if (edge) surf = BL.white;
        break;
      }
      case "parking": surf = (x % 3 === 0 && ((z % 7) + 7) % 7 < 5) ? BL.lineW : BL.road; break;
      case "pier": surf = BL.teak; if (water[i]) C.add(lx, lz, -1 - deep, -2, BL.fence); break;
      case "grass": case "park": case "wood": case "cemetery": case "playground":
        surf = BL.grass; break;
      default: // ลานบ้าน: ชิดตึกปูกระเบื้อง ไกลออกไปเป็นหญ้า
        surf = near <= 2 ? ((x + z) & 1 ? BL.tile : BL.sidewalk) : BL.grass;
    }
    if (bmask[i]) surf = BL.tile;
    if (nearWater && !bmask[i]) {
      C.add(lx, lz, -2 - deep, -1, BL.stoneBrick);
      if (!bmask[i]) C.add(lx, lz, 0, 0, s === "park" || s === "pier" ? BL.fence : BL.ironBars);
      continue;
    }
    C.add(lx, lz, -1, -1, surf);
    // ของบนพื้นหญ้า: ดอกไม้/หญ้าสูง
    if (surf === BL.grass && !bmask[i]) {
      const g = hash(x, z, 9);
      if (g < 0.06) C.add(lx, lz, 0, 0, g < 0.02 ? S("poppy", {}) : g < 0.035 ? S("dandelion", {}) : S("short_grass", {}));
    }
  }
  C.emit(B, x1, z1);
  yield;

  // 6b) ใต้ดิน: อุโมงค์รถไฟฟ้าใต้ดิน (MRT) + สถานี + ทางลงจากทางเข้า — ขุดดินออกให้เดินได้
  yield* underground(B, { x1, z1, x2, z2, yMin, fs, tunRails, water, bmask, inW, idx });

  // 7) ทางยกระดับ / รางลอยฟ้า
  const D = new Cols();
  for (let lz = 0; lz < CELL; lz++) for (let lx = 0; lx < CELL; lx++) {
    const i = idx(x1 + lx, z1 + lz);
    const hits = deckAt[i];
    if (!hits) continue;
    hits.sort((a, b) => a.H - b.H);
    const groups = [];
    for (const hgt of hits) {
      const g = groups.find((q) => Math.abs(q.H - hgt.H) <= 1);
      if (g) g.list.push(hgt); else groups.push({ H: hgt.H, list: [hgt] });
    }
    for (const g of groups) {
      const H = g.H;
      const core = g.list.filter((q) => q.e < 0).sort((a, b) => a.e - b.e)[0];
      const ground = roadKind[i] === 1;
      if (core) {
        const al = core.along;
        const pil = ((al % 32) + 32) % 32 < 2;
        if (core.rail) {
          const a = Math.abs(core.off);
          D.add(lx, lz, H - 1, H - 1, a < 1.3 ? BL.conc("black") : BL.concrete);
          if (a < 1.6) D.add(lx, lz, H - 2, H - 2, BL.concrete);
          if (a < 0.5) D.add(lx, lz, H, H, S("rail", { rail_direction: Math.abs(core.ux) >= Math.abs(core.uz) ? 1 : 0 }));
          if (pil && a < 1.1 && !ground) D.add(lx, lz, 0, H - 3, BL.concrete);
          if (pil) D.add(lx, lz, H - 3, H - 3, BL.concrete);
          if (((al % 6) + 6) % 6 < 1 && a > 1.6 && a < 2) D.add(lx, lz, H, H, BL.light(9));
        } else {
          const f = core.f, a = Math.abs(core.off);
          let b = BL.conc("gray");
          if (!f.oneway && a < 0.5) b = BL.lineY;
          else if (a > f.w / 2 - 1 && a < f.w / 2 - 0.4) b = BL.lineW;
          else {
            const L = Math.max(1, Math.round(f.w / 3.25));
            const pos = f.oneway ? core.off + f.w / 2 : a;
            for (let q = 1; q < L; q++) if (Math.abs(pos - q * (f.w / L)) < 0.42 && ((al % 9) + 9) % 9 < 4) b = BL.lineW;
          }
          D.add(lx, lz, H - 1, H - 1, b);
          if (a < f.w / 2 - 1.5) D.add(lx, lz, H - 2, H - 2, BL.concrete);
          if (pil && a < 1.6 && !ground) D.add(lx, lz, 0, H - 3, BL.concrete);
          if (pil && a < f.w / 2 - 0.5) D.add(lx, lz, H - 3, H - 3, BL.concrete);
        }
      } else {
        // ขอบกันตก
        const q = g.list.sort((a, b) => a.e - b.e)[0];
        if (q.e < 0.9) {
          D.add(lx, lz, H - 2, H, BL.concrete);
          if (!q.rail && ((q.along % 40) + 40) % 40 < 1) { D.add(lx, lz, H + 1, H + 3, BL.ironBars); D.add(lx, lz, H + 4, H + 4, BL.lamp); D.add(lx, lz, H + 5, H + 5, BL.nightSensor); }
        }
      }
    }
  }
  D.emit(B, x1, z1);
  yield;

  // 8) ของริมถนน: โคมไฟ / ต้นไม้ / เสาไฟฟ้า (คำนวณตามแนวเส้น ให้ต่อเนื่องข้าม cell)
  const freeGround = (x, z) => inW(x, z) && !bmask[idx(x, z)] && !water[idx(x, z)] && roadKind[idx(x, z)] !== 1 && !railG[idx(x, z)];
  for (const f of roads) {
    if (f.hs || f.w < 4.5 || FOOT.has(HW[f.t])) continue;
    const hw = HW[f.t];
    const big = RANK(hw) >= 5;
    for (const r of f.rings) for (let i = 0; i + 3 < r.length; i += 2) {
      const ax = r[i], az = r[i + 1], bx = r[i + 2], bz = r[i + 3];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 1) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L;
      const nx = -uz, nz = ux;
      const a0 = ax * ux + az * uz;
      const place = (sp, phase, fn) => {
        for (let m = Math.ceil((a0 - phase) / sp); m * sp + phase <= a0 + L; m++) {
          const t = m * sp + phase - a0;
          fn(ax + ux * t, az + uz * t, m);
        }
      };
      for (const side of [1, -1]) {
        if (big || f.sw >= 1.5) {
          // โคมไฟริมขอบทางเท้า (ห่าง 30 ม. สลับฝั่ง)
          place(30, side > 0 ? 0 : 15, (px, pz) => {
            const off = f.w / 2 + 0.7;
            const x = Math.floor(px + nx * off * side), z = Math.floor(pz + nz * off * side);
            if (!freeGround(x, z) || roadKind[idx(x, z)] === 0 && f.sw < 1) return;
            const arx = Math.abs(nx) >= Math.abs(nz) ? -Math.sign(nx * side) : 0, arz = arx ? 0 : -Math.sign(nz * side);
            streetLamp(B, x, z, arx, arz, big ? 9 : 7);
          });
        }
        if (f.sw >= 2.5) {
          // ต้นไม้ริมทาง
          place(14, side > 0 ? 7 : 0, (px, pz, m) => {
            const off = f.w / 2 + 1.7;
            const x = Math.floor(px + nx * off * side), z = Math.floor(pz + nz * off * side);
            if (!freeGround(x, z) || bd[idx(x, z)] < 3) return;
            const rr = rng(hash(x, z, 31));
            if (m % 5 === 2) { if (rr() < 0.5) foodStall(B, x, z, rr); return; }
            cityTree(B, x, z, rr, rr() < 0.5 ? 1 : 3);
          });
        } else if (!big && f.sw < 2.5 && (hw === "residential" || hw === "unclassified" || hw === "service" || hw === "tertiary")) {
          // เสาไฟฟ้า + สายไฟระโยงระยาง (เฉพาะแนวตรงแกน)
          if (side < 0) continue;
          const axial = Math.abs(ux) > 0.97 || Math.abs(uz) > 0.97;
          let prev = null;
          place(32, 5, (px, pz) => {
            const off = f.w / 2 + 0.6;
            const x = Math.floor(px + nx * off), z = Math.floor(pz + nz * off);
            if (!inW(x, z) || bmask[idx(x, z)] || roadKind[idx(x, z)] === 1) { prev = null; return; }
            B.fill(x, 0, z, x, 8, z, BL.concrete);
            B.set(x, 7, z, BL.iron);
            if (hash(x, z, 4) < 0.25) B.set(x + (Math.abs(ux) > 0.5 ? 0 : 1), 6, z + (Math.abs(ux) > 0.5 ? 1 : 0), S("lightning_rod", { facing_direction: 1 }));
            B.set(x - Math.round(nx), 6, z - Math.round(nz), BL.lamp);
            B.set(x - Math.round(nx), 7, z - Math.round(nz), BL.nightSensor);
            if (axial && prev) {
              if (Math.abs(ux) > 0.97) { if (prev[1] === z) B.fill(Math.min(prev[0], x) + 1, 7, z, Math.max(prev[0], x) - 1, 7, z, BL.chainX); }
              else if (prev[0] === x) B.fill(x, 7, Math.min(prev[1], z) + 1, x, 7, Math.max(prev[1], z) - 1, BL.chainZ);
            }
            prev = [x, z];
          });
        }
      }
    }
  }
  yield;

  // 9) ต้นไม้/ของในพื้นที่ว่าง (สวน, ลานวัด, โรงเรียน, ลานบ้าน) — ไม่ปล่อยโล่ง
  for (let gz = Math.floor(wz / 6); gz <= Math.floor((wz + WN) / 6); gz++)
    for (let gx = Math.floor(wx / 6); gx <= Math.floor((wx + WN) / 6); gx++) {
      const jx = Math.floor(hash(gx, gz, 41) * 4), jz = Math.floor(hash(gx, gz, 42) * 4);
      const x = gx * 6 + jx + 1, z = gz * 6 + jz + 1;
      if (!inW(x, z)) continue;
      const i = idx(x, z);
      if (bmask[i] || water[i] || pool[i] || roadKind[i] || railG[i] || deckAt[i]) continue;
      const s = SURF[areaS[i]] || "yard";
      const p = { park: 0.75, wood: 0.95, campus: 0.35, temple: 0.4, cemetery: 0.3, grass: 0.45, yard: bd[i] >= 3 ? 0.6 : 0.15, playground: 0.2 }[s] ?? 0;
      const rr = rng(hash(x, z, 43));
      if (rr() >= p) continue;
      if (bd[i] < 2) { B.set(x, 0, z, rr() < 0.5 ? BL.pot : BL.azalea); continue; }
      if (s === "cemetery") { B.set(x, 0, z, BL.stoneBrick); B.set(x, 1, z, S("stone_brick_slab", { "minecraft:vertical_half": "bottom" })); continue; }
      if (s === "playground") { B.fill(x, 0, z, x, 2, z, BL.fence); B.set(x, 3, z, BL.conc(rr.pick(["red", "yellow", "blue"]))); continue; }
      cityTree(B, x, z, rr, s === "temple" ? (rr() < 0.5 ? 2 : 0) : s === "wood" ? 0 : undefined);
      if (s === "park" && rr() < 0.25) { const bx = x + 2, bz = z; if (inW(bx, bz) && !bmask[idx(bx, bz)]) B.set(bx, 0, bz, BL.stairs("oak", 0)); }
    }
  // ม้านั่ง + โคมในสวน (ตามทางเดิน)
  for (let lz = 0; lz < CELL; lz += 1) for (let lx = 0; lx < CELL; lx++) {
    const x = x1 + lx, z = z1 + lz, i = idx(x, z);
    if (roadKind[i] !== 3 || !rF[i]) continue;
    const s = SURF[areaS[i]];
    if (s !== "park" && s !== "campus" && s !== "temple") continue;
    if (((Math.floor(rAl[i]) % 20) + 20) % 20 === 0 && rE[i] > rF[i].w / 2 - 1.2) {
      B.fill(x, 0, z, x, 2, z, BL.darkFence);
      B.set(x, 3, z, BL.lantern);
    }
  }
  yield;

  // 10) ปั๊มน้ำมัน / ที่จอดรถ / ตลาด (จุดเด่นของพื้นที่)
  for (const f of fs) {
    if (f.k !== K.AREA) continue;
    const t = AR[f.t];
    const [ax1, az1, ax2, az2] = f.bb;
    if (ax2 < x1 - 8 || ax1 > x2 + 8 || az2 < z1 - 8 || az1 > z2 + 8) continue;
    const cxA = Math.floor((ax1 + ax2) / 2), czA = Math.floor((az1 + az2) / 2);
    if (t === "fuel") {
      // หลังคาปั๊ม + ตู้จ่ายน้ำมัน + ป้ายชื่อ
      const hx = Math.min(6, Math.floor((ax2 - ax1) / 2) - 1), hz = Math.min(5, Math.floor((az2 - az1) / 2) - 1);
      if (hx < 2 || hz < 2) continue;
      B.fill(cxA - hx, 5, czA - hz, cxA + hx, 5, czA + hz, BL.white);
      B.fill(cxA - hx, 5, czA - hz, cxA + hx, 5, czA - hz, BL.conc("blue"));
      B.fill(cxA - hx, 5, czA + hz, cxA + hx, 5, czA + hz, BL.conc("blue"));
      for (let x = cxA - hx + 1; x <= cxA + hx - 1; x += 3) for (let z = czA - hz + 1; z <= czA + hz - 1; z += 3) B.set(x, 4, z, BL.seaLantern);
      for (const dx of [-2, 2]) {
        B.fill(cxA + dx, 0, czA - 1, cxA + dx, 4, czA - 1, BL.concrete);
        B.fill(cxA + dx, 0, czA, cxA + dx, 1, czA + 1, BL.iron);
        B.set(cxA + dx, 2, czA + 1, BL.conc("blue"));
      }
      B.fill(ax1 + 1, 0, az1 + 1, ax1 + 1, 6, az1 + 1, BL.iron);
      B.fill(ax1 + 1, 7, az1, ax1 + 1, 9, az1 + 2, BL.conc("blue"));
      wallSign(B, ax1 + 2, 8, az1 + 1, 1, [thaiOf(f.name) || "ปั๊มน้ำมัน", "เปิด 24 ชม.", "ห้องน้ำ / มินิมาร์ท"], "warped_wall_sign", { glow: true });
      B.set(ax1 + 2, 9, az1 + 1, BL.light(12));
    } else if (t === "parking" && (ax2 - ax1) > 12 && (az2 - az1) > 12) {
      B.fill(cxA, 0, czA, cxA, 3, czA, BL.ironBars);
      B.fill(cxA, 4, czA, cxA, 5, czA, BL.conc("blue"));
      wallSign(B, cxA + 1, 4, czA, 1, ["P", "ที่จอดรถ", "PARKING"], "birch_wall_sign");
      wallSign(B, cxA - 1, 4, czA, 3, ["P", "ที่จอดรถ", "PARKING"], "birch_wall_sign");
      for (let x = ax1 + 3; x <= ax2 - 3; x += 12) for (let z = az1 + 3; z <= az2 - 3; z += 12) if (inW(x, z) && !bmask[idx(x, z)] && SURF[areaS[idx(x, z)]] === "parking") streetLamp(B, x, z, 1, 0, 6);
    } else if (t === "pitch" && (ax2 - ax1) > 10) {
      for (const [gx, gz] of [[cxA, az1 + 1], [cxA, az2 - 1]]) {
        if (!inW(gx, gz)) continue;
        B.fill(gx - 2, 0, gz, gx - 2, 2, gz, BL.white); B.fill(gx + 2, 0, gz, gx + 2, 2, gz, BL.white); B.fill(gx - 2, 2, gz, gx + 2, 2, gz, BL.white);
      }
      for (const [lxp, lzp] of [[ax1, az1], [ax2, az1], [ax1, az2], [ax2, az2]]) { B.fill(lxp, 0, lzp, lxp, 9, lzp, BL.iron); B.set(lxp, 10, lzp, BL.seaLantern); }
    } else if (t === "marketplace") {
      for (let x = ax1 + 2; x <= ax2 - 3; x += 4) for (let z = az1 + 2; z <= az2 - 3; z += 4) {
        if (!inW(x, z) || bmask[idx(x, z)] || roadKind[idx(x, z)]) continue;
        const rr = rng(hash(x, z, 51));
        foodStall(B, x, z, rr);
      }
    } else if (t === "place_of_worship" && thaiOf(f.name)) {
      // ป้ายชื่อวัดที่ทางเข้า (มุมใกล้ถนน)
      const sx = cxA, sz = az1 + 1;
      if (inW(sx, sz) && !bmask[idx(sx, sz)]) {
        B.fill(sx - 1, 0, sz, sx + 1, 2, sz, BL.white);
        B.fill(sx - 1, 3, sz, sx + 1, 3, sz, BL.gold);
        wallSign(B, sx, 2, sz - 1, 0, [thaiOf(f.name), engOf(f.name)], "darkoak_wall_sign", { color: "yellow" });
      }
    }
  }
  yield;

  // 11) รั้ว/กำแพง
  for (const f of fs) {
    if (f.k !== K.BARRIER) continue;
    const t = BA[f.t];
    if (t === "kerb" || t === "gate") continue;
    const blk = t === "wall" ? (f.bb[0] & 1 ? BL.white : BL.stoneBrick) : t === "fence" ? BL.ironBars : t === "hedge" ? BL.leaves : t === "retaining_wall" ? BL.stoneBrick : t === "guard_rail" ? BL.ironBars : BL.fence;
    const hgt = t === "wall" ? 2 : t === "fence" ? 2 : t === "hedge" ? 1 : 0;
    for (const r of f.rings) for (let i = 0; i + 3 < r.length; i += 2) {
      let ax = r[i], az = r[i + 1];
      const bx = r[i + 2], bz = r[i + 3];
      const n = Math.max(Math.abs(bx - ax), Math.abs(bz - az));
      for (let s = 0; s <= n; s++) {
        const x = Math.round(ax + ((bx - ax) * s) / Math.max(1, n)), z = Math.round(az + ((bz - az) * s) / Math.max(1, n));
        if (!inW(x, z) || roadKind[idx(x, z)] === 1 || bmask[idx(x, z)] || water[idx(x, z)]) continue;
        if (roadKind[idx(x, z)]) continue; // ทางเดินผ่านรั้ว = ประตู
        B.fill(x, 0, z, x, hgt, z, blk);
        if (t === "wall" && hgt >= 2 && (x + z) % 9 === 0) B.set(x, hgt + 1, z, BL.lantern);
      }
    }
  }
  yield;

  // 12) ตึก
  const ctx = { x1, z1, x2, z2, yMax, fs, rails, bmaskW: bmask, wx, wz, WN, roadKind, idx, inW };
  for (const f of blds) {
    if (f.bb[2] < x1 - 1 || f.bb[0] > x2 + 1 || f.bb[3] < z1 - 1 || f.bb[1] > z2 + 1) continue;
    yield* building(B, f, ctx);
  }

  // 13) จุดต่างๆ: ไฟจราจร / ป้ายรถเมล์ / ทางเข้ารถไฟฟ้าใต้ดิน / ต้นไม้ / ป้ายถนน
  for (const f of fs) {
    if (f.k === K.NODE) {
      const t = ND[f.t];
      const x = f.rings[0][0], z = f.rings[0][1];
      if (x < x1 - 20 || x > x2 + 20 || z < z1 - 20 || z > z2 + 20) continue;
      if (t === "traffic_signals") trafficSignal(B, f, roads);
      else if (t === "tree") { if (freeGround(x, z) && !roadKind[idx(x, z)]) cityTree(B, x, z, rng(hash(x, z, 61)), hash(x, z, 62) < 0.6 ? 0 : 3); }
      else if (t === "street_lamp") { if (freeGround(x, z)) streetLamp(B, x, z, 1, 0, 7); }
      else if (t === "bus_stop") busStopAt(B, f, roads, freeGround);
      else if (t === "subway_entrance") { /* สร้างในขั้น 6b (ใต้ดิน) */ }
    } else if (f.k === K.SIGN) {
      const x = f.rings[0][0], z = f.rings[0][1];
      if (x < x1 - 4 || x > x2 + 4 || z < z1 - 4 || z > z2 + 4) continue;
      if (inW(x, z) && (bmask[idx(x, z)] || roadKind[idx(x, z)] === 1 || water[idx(x, z)])) continue;
      if (f.t === 0) streetNamePost(B, f, x, z);
      else directionSign(B, f, x, z);
    }
  }
  yield;

  // 14) สถานที่สำคัญ (สร้างแบบพิเศษ ทับบนแผนที่จริง)
  const lctx = cellContext(x1 - 1, z1 - 1, x2 + 1, z2 + 1);
  for (const lm of lctx.lms) {
    St.landmark(B, lm);
    yield;
  }
  return B;
}

// ป้ายชื่อถนนที่มุมแยก: เสา 2 ต้น ป้ายสีเขียวหันตามแนวถนน (อ่านได้ 2 หน้า)
function streetNamePost(B, f, x, z) {
  const [na, nb, da, db] = f.lines;
  const names = [[na, da - 1], [nb, db - 1]];
  names.forEach(([n, deg], k) => {
    const px = x + (k ? 1 : 0), pz = z;
    B.fill(px, 0, pz, px, 1, pz, S("andesite_wall", {}));
    const a = (deg * Math.PI) / 180;
    // แผ่นป้ายขนานกับถนน → หน้าป้ายตั้งฉากกับถนน
    standSign(B, px, 2, pz, -Math.sin(a), Math.cos(a), nm2(n), "warped_standing_sign", { color: "white" });
  });
}
// ป้ายบอกทางสีน้ำเงิน "ไปทาง ..." หันเข้าหารถที่วิ่งมา
function directionSign(B, f, x, z) {
  const d = f.face; // ทิศที่หน้าป้ายหันไป
  const sx = DZ[d] !== 0 ? 1 : 0, sz = DZ[d] !== 0 ? 0 : 1; // แนวกว้างของป้าย
  B.fill(x, 0, z, x, 3, z, BL.iron);
  B.fill(x - sx, 4, z - sz, x + sx, 6, z + sz, BL.conc("blue"));
  const fx = x + DX[d], fz = z + DZ[d];
  const lines = f.lines.map((l) => thaiOf(l));
  wallSign(B, fx, 6, fz, d, [lines[0]], "warped_wall_sign", { color: "white" });
  wallSign(B, fx, 5, fz, d, lines.slice(1, 3), "birch_wall_sign", { color: "blue" });
  if (lines[3]) wallSign(B, fx - sx, 5, fz - sz, d, [lines[3]], "birch_wall_sign", { color: "blue" });
  wallSign(B, fx + sx, 5, fz + sz, d, ["กรุงเทพมหานคร", "BANGKOK"], "birch_wall_sign", { color: "blue" });
  B.set(fx, 7, fz, BL.light(10));
}
// ป้ายรถเมล์ตามตำแหน่งจริง
function busStopAt(B, f, roads, freeGround) {
  const x0 = f.rings[0][0] + 0.5, z0 = f.rings[0][1] + 0.5;
  let best = null;
  for (const r0 of roads) {
    if (r0.hs || FOOT.has(HW[r0.t])) continue;
    for (const r of r0.rings) for (let i = 0; i + 3 < r.length; i += 2) {
      const s = segInfo(x0, z0, r[i], r[i + 1], r[i + 2], r[i + 3]);
      if (s.d < 30 && (!best || s.d < best.s.d)) best = { s, f: r0 };
    }
  }
  if (!best) return;
  const { s, f: road } = best;
  const side = s.off >= 0 ? 1 : -1;
  const nx = -s.uz * side, nz = s.ux * side;
  const off = road.w / 2 + 1.5 - Math.abs(s.off);
  const x = Math.floor(x0 + nx * off), z = Math.floor(z0 + nz * off);
  if (!freeGround(x, z)) return;
  const alongX = Math.abs(s.ux) >= Math.abs(s.uz);
  const dx = alongX ? 1 : 0, dz = alongX ? 0 : 1;
  // หลังคา + ม้านั่ง + ป้าย
  const bx = Math.round(nx), bz = Math.round(nz); // ด้านหลังศาลา (ห่างถนน)
  for (let i = -2; i <= 2; i++) {
    B.set(x + dx * i, 3, z + dz * i, BL.slab("smooth_stone"));
    B.set(x + dx * i + bx, 3, z + dz * i + bz, BL.slab("smooth_stone"));
    B.fill(x + dx * i + bx, 0, z + dz * i + bz, x + dx * i + bx, 2, z + dz * i + bz, i === 0 ? BL.conc("light_blue") : BL.pane);
    if (Math.abs(i) <= 1) B.set(x + dx * i, 0, z + dz * i, BL.stairs("smooth_quartz", alongX ? (bz > 0 ? 3 : 2) : bx > 0 ? 1 : 0));
  }
  B.fill(x - dx * 2, 0, z - dz * 2, x - dx * 2, 2, z - dz * 2, BL.ironBars);
  B.fill(x + dx * 2, 0, z + dz * 2, x + dx * 2, 2, z + dz * 2, BL.ironBars);
  B.set(x, 2, z, BL.light(10));
  const dir = Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 3 : 1) : nz > 0 ? 0 : 2; // หันเข้าหาถนน
  const name = thaiOf(f.name) || "ป้ายรถประจำทาง";
  const route = thaiOf(f.sub);
  wallSign(B, x - bx, 2, z - bz, dir, ["ป้ายรถเมล์ BUS", name, route ? "สาย " + route.replace(/;/g, " ") : "ขสมก."], "warped_wall_sign", { color: "white" });
  // เสาป้ายรถเมล์
  const px = x + dx * 3, pz = z + dz * 3;
  B.fill(px, 0, pz, px, 2, pz, BL.ironBars);
  B.set(px, 3, pz, BL.conc("blue"));
  B.set(px, 4, pz, BL.lamp); B.set(px, 5, pz, BL.nightSensor);
}
// ทางขึ้นลงรถไฟฟ้าใต้ดิน (MRT): ซุ้มกระจก + บันไดลงชั้นใต้ดิน + ป้าย

// ==========================================================
//   ใต้ดิน (ระดับเท้า uy, อากาศถึง ut) — โลกแบบราบลึกได้ 3 บล็อก: อุโมงค์สูง 2 บล็อก (พื้นเป็นชั้นหินแข็ง)
// ==========================================================
export function underLevels(yMin) {
  const uy = Math.max(yMin, -6);
  const ut = Math.min(uy + 3, -2);
  return ut >= uy + 1 ? { uy, ut } : null;
}
const TUN_HW = 4.5; // ครึ่งความกว้างอุโมงค์ (ราง 2 ทาง)
function nearestTunnel(rails, x, z, R) {
  let best = null;
  for (const f of rails) for (const r of f.rings) for (let i = 0; i + 3 < r.length; i += 2) {
    const s = segInfo(x, z, r[i], r[i + 1], r[i + 2], r[i + 3]);
    if (s.d < R && (!best || s.d < best.s.d)) best = { s, px: r[i] + s.ux * s.t, pz: r[i + 1] + s.uz * s.t, f };
  }
  return best;
}
// ทางเข้า MRT: ซุ้ม + บันไดลง + โถงใต้ดิน + ทางเดินไปอุโมงค์ (คำนวณจากข้อมูลทั้งเมือง → ทุก cell ได้ผลเท่ากัน)
function entranceGeom(f, L) {
  const x = f.rings[0][0], z = f.rings[0][1];
  const n = -L.uy; // จำนวนขั้นบันได
  const hallZ = z - 1 + n; // แถวแรกของโถง
  const tx = Math.floor(x / TILE_), tz = Math.floor(z / TILE_);
  const tun = tileFeatures(tx, tz).filter((r) => r.k === K.RAIL && !r.hs && (r.tunnel || (RW[r.t] === "subway" && r.layer < 0)));
  const nt = nearestTunnel(tun, x + 0.5, hallZ + 2.5, 70);
  return { x, z, n, hallZ, to: nt ? [Math.round(nt.px - 0.5), Math.round(nt.pz - 0.5)] : null };
}
const TILE_ = 256;
function* underground(B, c) {
  const L = underLevels(c.yMin);
  if (!L) return;
  const { uy, ut } = L;
  const { x1, z1, x2, z2, fs, tunRails, water, bmask, inW, idx } = c;
  B.tag = "p";
  const floorB = uy - 1 >= c.yMin ? S("polished_andesite", {}) : null;
  const dig = (ax, az, bx, bz, fl = floorB) => {
    B.fill(ax, uy, az, bx, ut, bz, BL.air);
    if (fl) B.fill(ax, uy - 1, az, bx, uy - 1, bz, fl);
  };
  // สถานีใต้ดิน (จุดสถานีใกล้อุโมงค์)
  const stations = [];
  for (const f of fs) {
    if (f.k !== K.NODE || ND[f.t] !== "station" || !tunRails.length) continue;
    const nt = nearestTunnel(tunRails, f.rings[0][0] + 0.5, f.rings[0][1] + 0.5, 25);
    if (nt) stations.push({ f, nt });
  }
  // อุโมงค์
  if (tunRails.length) {
    for (let z = z1; z <= z2; z++) for (let x = x1; x <= x2; x++) {
      const nt = nearestTunnel(tunRails, x + 0.5, z + 0.5, 12);
      let hw = TUN_HW, st = null;
      for (const S0 of stations) {
        const a = (x + 0.5) * S0.nt.s.ux + (z + 0.5) * S0.nt.s.uz, a0 = S0.nt.px * S0.nt.s.ux + S0.nt.pz * S0.nt.s.uz;
        if (Math.abs(a - a0) < 32 && Math.hypot(x + 0.5 - S0.nt.px, z + 0.5 - S0.nt.pz) < 34) { hw = 9; st = S0; }
      }
      if (!nt || nt.s.d >= hw + 1) continue;
      const d = nt.s.d;
      const wi = inW(x, z) ? water[idx(x, z)] : 0;
      // เวอร์ชันก่อนวางรางรถไฟใต้ดินไว้บนถนน: เอาออก
      if (d < 1.7 && inW(x, z) && !bmask[idx(x, z)]) B.set(x, 0, z, BL.air);
      if (d >= hw) { B.fill(x, uy, z, x, ut, z, BL.stoneBrick); continue; } // ผนังอุโมงค์
      if (wi && ut >= -1 - wi) {
        // ใต้แม่น้ำ/คลอง: เพดานกระจกกันน้ำไหลลง
        B.fill(x, -1 - wi, z, x, -1 - wi, z, BL.glass);
        if (-2 - wi >= uy) dig(x, z, x, z);
        continue;
      }
      dig(x, z, x, z, st && d > 3 ? BL.sQuartz : floorB);
      const off = nt.s.off;
      // ราง 2 ทาง
      if (Math.abs(Math.abs(off) - 1.8) < 0.5) B.set(x, uy, z, S("rail", { rail_direction: Math.abs(nt.s.ux) >= Math.abs(nt.s.uz) ? 1 : 0 }));
      // ชานชาลา: เส้นเหลืองกันตก + ประตูกั้นชานชาลา
      if (st && d >= 3.3 && d < 4.3) {
        B.set(x, uy, z, BL.carpet("yellow"));
        if (ut > uy && ((Math.floor(nt.s.along) % 4) + 4) % 4 !== 0) B.set(x, ut, z, BL.glass);
      }
      if (Math.abs(off) < 0.5 && ((Math.floor(nt.s.along) % 8) + 8) % 8 === 0) B.set(x, ut, z, BL.light(st ? 15 : 11));
      if (st && d > 4.3 && d < 5.3 && ((Math.floor(nt.s.along) % 6) + 6) % 6 === 0) B.set(x, ut, z, BL.light(15));
      // ป้ายชื่อสถานีบนผนัง
      if (st && d >= 8 && d < 9 && ((Math.floor(nt.s.along) % 10) + 10) % 10 === 0) {
        const nx = -(x + 0.5 - nt.px) / d, nz = -(z + 0.5 - nt.pz) / d;
        const dir = Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 1 : 3) : nz > 0 ? 2 : 0;
        wallSign(B, x, Math.min(ut, uy + 1), z, dir, ["สถานี " + (thaiOf(st.f.name) || "MRT"), engOf(st.f.name), "MRT"], "birch_wall_sign", { color: "blue" });
      }
    }
    yield;
  }
  // ทางเข้า MRT (รวมที่อยู่ไกลถึง 70 ม. เพราะทางเดินใต้ดินอาจผ่าน cell นี้)
  const ents = featuresIn(x1 - 72, z1 - 72, x2 + 72, z2 + 72).filter((f) => f.k === K.NODE && ND[f.t] === "subway_entrance");
  for (const f of ents) {
    const g = entranceGeom(f, L);
    const { x, z, n, hallZ } = g;
    if (x + 80 < x1 || x - 80 > x2 || z + 80 < z1 || z - 80 > z2) continue;
    // ซุ้มทางเข้าบนดิน (ยาวพอคลุมบันได)
    const zEnd = Math.max(z + 3, z - 1 + n);
    B.fill(x - 2, 0, z - 2, x + 2, 3, zEnd, BL.glass);
    B.fill(x - 1, 0, z - 2, x + 1, 3, zEnd - 1, BL.air);
    B.fill(x - 2, 4, z - 2, x + 2, 4, zEnd, BL.conc("blue"));
    B.set(x, 3, z, BL.seaLantern);
    // บันไดลง (ขั้นละแถว) + โล่งด้านบน 2 บล็อกขึ้นไป
    for (let j = 0; j < n; j++) {
      const y = -1 - j, zz = z - 1 + j;
      B.fill(x - 1, y + 1, zz, x + 1, Math.max(y + 3, 0), zz, BL.air);
      B.fill(x - 1, y, zz, x + 1, y, zz, BL.stairs("smooth_quartz", 3));
    }
    // โถงจำหน่ายตั๋ว
    dig(x - 2, hallZ, x + 2, hallZ + 4, BL.sQuartz);
    B.set(x - 2, uy, hallZ + 2, BL.conc("blue"));
    B.set(x + 2, uy, hallZ + 2, BL.conc("blue"));
    B.set(x, ut, hallZ + 2, BL.light(15));
    wallSign(B, x, Math.min(ut, uy + 1), hallZ + 5, 0, ["MRT " + (thaiOf(f.name) || ""), "ไปชานชาลา →", "TO PLATFORM"], "birch_wall_sign", { color: "blue" });
    B.set(x, Math.min(ut, uy + 1), hallZ + 6, BL.stoneBrick);
    // ทางเดินใต้ดินไปอุโมงค์ (ตัว L: แนว z ก่อน แล้วแนว x)
    if (g.to) {
      const [tx, tz] = g.to;
      const zs = hallZ + 2;
      const za = Math.min(zs, tz), zb = Math.max(zs, tz);
      dig(x - 1, za, x + 1, zb);
      dig(Math.min(x, tx) - 1, tz - 1, Math.max(x, tx) + 1, tz + 1);
      for (let k = za; k <= zb; k += 6) B.set(x, ut, k, BL.light(12));
      for (let k = Math.min(x, tx); k <= Math.max(x, tx); k += 6) B.set(k, ut, tz, BL.light(12));
    }
    wallSign(B, x, 3, z - 3, 0, ["MRT", thaiOf(f.name) || "สถานีรถไฟฟ้าใต้ดิน", "ทางเข้า ENTRANCE"], "birch_wall_sign", { color: "blue" });
  }
  B.tag = undefined;
}
