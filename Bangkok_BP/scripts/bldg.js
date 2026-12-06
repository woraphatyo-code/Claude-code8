// สร้างตึกจากรอยตึกจริง (OpenStreetMap): ผนัง/หน้าต่างตามประเภท, พื้นทุกชั้น, ห้อง+ประตู+เฟอร์นิเจอร์,
// สวิตช์ไฟ (คันโยก → หลอดเรดสโตน), บันไดหนีไฟ, ลิฟต์ (ยืนบนพื้นลิฟต์ กระโดด=ขึ้น ย่อ=ลง), หลังคา, ป้ายจริง
import { BL, S } from "./blocks.js";
import { hash, rng } from "./builder.js";
import { raster, edgeDist, rects, DX, DZ, STAIR_UP, CARD } from "./geom.js";
import { ENUMS, CORE } from "./osm_format.js";
import { nameOf, thaiOf, engOf } from "./osm.js";
import { furnish, roomType, seat } from "./interior.js";
import { wallSign, addSign } from "./signs.js";
import { floorLight } from "./night.js";

const m = (n, s = {}) => S(n, s);
const FH = 4;
export const LIFT_BLOCK = "minecraft:lodestone"; // พื้นลิฟต์ (สคริปต์ตรวจบล็อกนี้ใต้เท้าผู้เล่น)

// ---------- ประเภทตึก ----------
export function category(f) {
  const bt = ENUMS.building[f.t];
  const sub = nameOf(f.sub);
  const poi = f.pois.map((p) => nameOf(p.sub)).join(" ");
  const h = hash(f.id, 3);
  if (f.flags & 2) return "station";
  if (["temple", "shrine", "pagoda", "monastery"].includes(bt) || (/buddhist/.test(sub) && f.F <= 2)) return "temple";
  if (["church", "mosque"].includes(bt) || /christian|muslim/.test(sub)) return "church";
  if (bt === "hospital" || /hospital|clinic/.test(sub)) return "hospital";
  if (["school", "college", "kindergarten", "university"].includes(bt) || /school|college|university|kindergarten/.test(sub)) return "school";
  if (["warehouse", "industrial"].includes(bt)) return "warehouse";
  if (["roof", "carport"].includes(bt)) return "roof";
  if (bt === "parking" || /parking/.test(sub)) return "parking";
  if (bt === "construction") return "construction";
  const area = (f.bb[2] - f.bb[0] + 1) * (f.bb[3] - f.bb[1] + 1);
  if (["mall", "supermarket", "retail", "commercial"].includes(bt) && area > 4000 && f.F >= 2) return "mall";
  if (bt === "hotel" || /hotel|hostel|guest_house/.test(sub + poi)) return f.F >= 4 ? "hotel" : "shophouse";
  if (bt === "office" || /office/.test(sub)) return f.F >= 3 ? "office" : "shophouse";
  if (["mall", "supermarket"].includes(bt) || /mall|department_store/.test(sub + poi)) return "mall";
  if (["apartments", "residential", "dormitory"].includes(bt)) return f.F >= 5 ? "condo" : "apart";
  if (["house", "detached", "semidetached_house", "bungalow"].includes(bt)) return "house";
  if (bt === "terrace") return "shophouse";
  if (["commercial", "retail"].includes(bt)) return f.F >= 7 ? (h < 0.5 ? "office" : "mall") : "shophouse";
  if (["government", "public", "civic"].includes(bt)) return "gov";
  if (["hut", "shed", "kiosk", "garage", "garages", "service"].includes(bt)) return "shed";
  if (bt === "train_station" || bt === "transportation") return "gov";
  // yes / อื่นๆ: เดาจากขนาด + ร้านในตึก
  if (f.F >= 8) return h < 0.55 ? "condo" : h < 0.85 ? "office" : "hotel";
  if (f.F === 1) return poi ? "shophouse" : "shed";
  if (f.pois.length) return "shophouse";
  return f.F <= 3 && h < 0.45 ? "house" : f.F <= 5 ? "shophouse" : "apart";
}

// ---------- ชุดสี/วัสดุ ----------
const C = (c) => BL.conc(c), TT = (c) => BL.terra(c);
const STYLES = {
  house: [
    { wall: C("white"), win: BL.pane, band: TT("white"), roof: TT("orange"), floor: BL.planks },
    { wall: TT("white"), win: BL.pane, band: C("white"), roof: TT("red"), floor: m("birch_planks") },
    { wall: C("light_blue"), win: BL.pane, band: C("white"), roof: m("deepslate_tiles"), floor: BL.tile },
    { wall: TT("yellow"), win: BL.pane, band: C("white"), roof: TT("brown"), floor: BL.planks },
    { wall: C("pink"), win: BL.pane, band: C("white"), roof: TT("red"), floor: m("birch_planks") },
    { wall: BL.bricks, win: BL.pane, band: C("white"), roof: TT("gray"), floor: BL.teak },
  ],
  shophouse: [
    { wall: TT("white"), win: BL.ironBars, band: C("light_gray"), floor: BL.tile, sill: true },
    { wall: C("white"), win: BL.pane, band: TT("light_gray"), floor: BL.tile, sill: true },
    { wall: TT("yellow"), win: BL.ironBars, band: C("white"), floor: m("polished_andesite"), sill: true },
    { wall: C("light_gray"), win: m("light_blue_stained_glass_pane"), band: C("gray"), floor: BL.tile, sill: true },
    { wall: TT("orange"), win: BL.pane, band: C("white"), floor: BL.planks, sill: true },
    { wall: TT("light_blue"), win: BL.ironBars, band: C("white"), floor: BL.tile, sill: true },
    { wall: TT("pink"), win: BL.pane, band: C("white"), floor: BL.tile, sill: true },
  ],
  apart: [
    { wall: C("white"), win: m("light_blue_stained_glass_pane"), band: C("light_gray"), floor: BL.tile, sill: true },
    { wall: TT("white"), win: BL.pane, band: TT("brown"), floor: BL.planks, sill: true },
    { wall: C("yellow"), win: BL.pane, band: C("white"), floor: BL.tile, sill: true },
  ],
  condo: [
    { wall: C("white"), win: m("light_blue_stained_glass"), band: C("light_gray"), pillar: C("white"), floor: m("birch_planks"), P: 4 },
    { wall: C("light_gray"), win: m("gray_stained_glass"), band: C("white"), pillar: C("gray"), floor: BL.planks, P: 3 },
    { wall: BL.sQuartz, win: m("cyan_stained_glass"), band: BL.sQuartz, pillar: BL.sQuartz, floor: m("polished_diorite"), P: 5 },
    { wall: TT("white"), win: m("brown_stained_glass"), band: TT("brown"), pillar: TT("white"), floor: BL.teak, P: 4 },
    { wall: C("white"), win: BL.glass, band: C("black"), pillar: C("white"), floor: BL.tile, P: 3 },
  ],
  hotel: [
    { wall: BL.sQuartz, win: m("brown_stained_glass"), band: BL.gold, pillar: BL.sQuartz, floor: BL.teak, P: 4 },
    { wall: TT("white"), win: m("light_blue_stained_glass"), band: TT("orange"), pillar: TT("white"), floor: m("dark_oak_planks"), P: 3 },
    { wall: C("black"), win: m("gray_stained_glass"), band: BL.gold, pillar: C("black"), floor: BL.teak, P: 4 },
  ],
  office: [
    { wall: BL.iron, win: m("light_blue_stained_glass"), band: C("light_gray"), pillar: BL.iron, floor: BL.tile, P: 3 },
    { wall: C("gray"), win: m("cyan_stained_glass"), band: C("gray"), pillar: C("gray"), floor: m("polished_andesite"), P: 3 },
    { wall: C("black"), win: m("black_stained_glass"), band: C("black"), pillar: C("black"), floor: BL.tile, P: 4 },
    { wall: BL.sQuartz, win: m("blue_stained_glass"), band: BL.sQuartz, pillar: BL.sQuartz, floor: m("polished_diorite"), P: 3 },
    { wall: C("white"), win: m("gray_stained_glass"), band: C("light_gray"), pillar: C("white"), floor: BL.tile, P: 2 },
  ],
  mall: [
    { wall: C("white"), win: BL.glass, band: C("red"), pillar: C("white"), floor: m("polished_diorite"), P: 6 },
    { wall: C("light_gray"), win: m("light_blue_stained_glass"), band: C("orange"), pillar: C("light_gray"), floor: BL.sQuartz, P: 5 },
    { wall: TT("white"), win: BL.glass, band: C("blue"), pillar: TT("white"), floor: m("polished_diorite"), P: 6 },
  ],
  school: [
    { wall: TT("yellow"), win: BL.pane, band: C("white"), roof: TT("red"), floor: BL.tile, sill: true },
    { wall: TT("white"), win: BL.pane, band: TT("orange"), roof: TT("orange"), floor: BL.tile, sill: true },
  ],
  hospital: [
    { wall: C("white"), win: m("light_blue_stained_glass"), band: C("light_blue"), pillar: C("white"), floor: BL.white, P: 3 },
    { wall: C("white"), win: BL.glass, band: C("green"), pillar: C("white"), floor: BL.sQuartz, P: 4 },
  ],
  gov: [
    { wall: TT("white"), win: BL.pane, band: C("white"), roof: TT("orange"), floor: BL.tile, sill: true, thai: true },
    { wall: C("white"), win: m("brown_stained_glass_pane"), band: TT("yellow"), roof: TT("red"), floor: m("polished_andesite"), sill: true },
  ],
  warehouse: [{ wall: BL.iron, win: BL.ironBars, band: C("light_gray"), floor: BL.concrete }, { wall: C("light_gray"), win: BL.pane, band: C("blue"), floor: BL.concrete }],
  shed: [{ wall: BL.planks, win: BL.pane, band: BL.teak, roof: TT("brown"), floor: BL.planks }, { wall: C("light_gray"), win: BL.ironBars, band: BL.iron, roof: BL.iron, floor: BL.concrete }],
  temple: [{ wall: C("white"), win: TT("red"), band: BL.gold, floor: BL.teak }],
  church: [{ wall: C("white"), win: m("yellow_stained_glass"), band: TT("white"), floor: BL.tile }],
  parking: [{ wall: C("light_gray"), win: BL.air, band: C("light_gray"), floor: BL.road }],
  construction: [{ wall: BL.concrete, win: BL.air, band: BL.concrete, floor: BL.concrete }],
  roof: [{ wall: BL.iron, win: BL.air, band: BL.iron, floor: BL.tile }],
};
// ระยะห่างผนังกั้นห้อง [แนวยาว, แนวขวาง, ทางเดินกลาง?, วัสดุผนังกั้น]
const GRID = {
  house: [5, 5, false, C("white")], apart: [5, 6, true, C("white")], condo: [6, 6, true, C("white")], hotel: [5, 6, true, TT("white")],
  shophouse: [6, 6, false, C("white")], school: [9, 8, true, TT("white")], hospital: [7, 7, true, C("white")], gov: [7, 7, true, TT("white")],
  office: [12, 10, true, BL.pane], mall: [9, 9, true, BL.glass],
};

// ---------- แผนผังห้อง (ฟังก์ชันของพิกัดโลก → ทุก cell ได้ผลเหมือนกัน) ----------
function makePlan(f, cat, bb, cores) {
  const g = GRID[cat];
  if (!g) return null;
  const sx = bb[2] - bb[0] + 1, sz = bb[3] - bb[1] + 1;
  if (sx * sz < 30 || Math.min(sx, sz) < 4) return null;
  const longX = sx >= sz;
  const p = g[0] + Math.floor(hash(f.id, 11) * 2), q = g[1] + Math.floor(hash(f.id, 12) * 2);
  const a0 = (longX ? bb[0] : bb[1]) + 1 + Math.floor(hash(f.id, 13) * p);
  const corr = g[2] && Math.min(sx, sz) >= 13;
  let c = Math.floor(((longX ? bb[1] + bb[3] : bb[0] + bb[2]) + 1) / 2);
  const lc = cores.find((k) => k.type === CORE.LIFT || k.type === CORE.SHAFT);
  if (corr && lc) c = longX ? (lc.o ? lc.z + 4 : lc.z + 8) : lc.o ? lc.x + 8 : lc.x + 4; // ทางเดินผ่านหน้าแกนบันได
  const b0 = (longX ? bb[1] : bb[0]) + 1 + Math.floor(hash(f.id, 14) * q);
  const mod = (v, n) => ((v % n) + n) % n;
  return {
    longX, p, q, a0, b0, c, corr, wall: g[3],
    // 0 = ในห้อง, 1 = ผนังกั้น, 2 = ประตู, 3 = ทางเดิน
    cls(x, z) {
      const a = longX ? x : z, b = longX ? z : x;
      const ra = mod(a - a0, p);
      if (corr) {
        const db = Math.abs(b - c);
        if (db <= 1) return 3;
        if (db === 2) return ra === (p >> 1) ? 2 : 1;
        const e = mod(db - 2, q);
        if (e === 0) return ra === (p >> 1) ? 2 : 1;
        if (ra === 0) return e === (q >> 1) ? 2 : 1;
        return 0;
      }
      const rb = mod(b - b0, q);
      if (ra === 0 && rb === 0) return 1;
      if (ra === 0) return rb === (q >> 1) ? 2 : 1;
      if (rb === 0) return ra === (p >> 1) ? 2 : 1;
      return 0;
    },
    // สี่เหลี่ยมห้องที่มีพิกัด (x,z) — คืนค่า [x1,z1,x2,z2,id]
    room(x, z) {
      const a = longX ? x : z, b = longX ? z : x;
      const ia = Math.floor((a - a0) / p);
      const A1 = a0 + ia * p + 1, A2 = a0 + (ia + 1) * p - 1;
      let B1, B2, ib;
      if (corr) {
        const s = b > c ? 1 : -1;
        const db = Math.abs(b - c);
        const k = Math.floor((db - 3) / q);
        const d1 = 3 + k * q, d2 = 2 + (k + 1) * q - 1;
        B1 = s > 0 ? c + d1 : c - d2; B2 = s > 0 ? c + d2 : c - d1;
        ib = s * (k + 1);
      } else {
        ib = Math.floor((b - b0) / q);
        B1 = b0 + ib * q + 1; B2 = b0 + (ib + 1) * q - 1;
      }
      return longX ? [A1, B1, A2, B2, ia * 1000 + ib] : [B1, A1, B2, A2, ia * 1000 + ib];
    },
  };
}

// ---------- แกนบันได / ลิฟต์ ----------
function coreMap(c) {
  // (u,v) → (x,z)
  return c.o ? (u, v) => [c.x + v, c.z + u] : (u, v) => [c.x + u, c.z + v];
}
function coreRect(c) {
  const W = c.type === CORE.LIFT ? [8, 8] : c.type === CORE.SHAFT ? [8, 4] : c.type === CORE.OPEN ? [6, 2] : [2, 1];
  const [u, v] = W;
  return c.o ? [c.x, c.z, c.x + v - 1, c.z + u - 1] : [c.x, c.z, c.x + u - 1, c.z + v - 1];
}
// ทิศของแกน u ในโลก (0N 1E 2S 3W)
const uDir = (c) => (c.o ? 2 : 1);

function drawCore(B, c, base, F, fh, wallB, roofFlat, flags) {
  const P = coreMap(c);
  const fill = (u1, y1, v1, u2, y2, v2, b) => {
    const [ax, az] = P(u1, v1), [bx, bz] = P(u2, v2);
    B.fill(ax, y1, az, bx, y2, bz, b);
  };
  const set = (u, y, v, b) => fill(u, y, v, u, y, v, b);
  const up = STAIR_UP[uDir(c)];
  const ud = uDir(c);
  const top = base + F * fh;
  if (c.type === CORE.LADDER) {
    fill(0, base, 0, 0, top - 1, 0, wallB);
    const [lx, lz] = P(1, 0);
    B.fill(lx, base, lz, lx, top - 1 + (roofFlat ? 1 : 0), lz, BL.ladder([2, 5, 3, 4][ud]));
    return;
  }
  const enclosed = c.type !== CORE.OPEN;
  // ระบบพิกัดของบันไดหนีไฟ: ผนัง u0..7 v0..3 / ภายใน u1..6 v1..2 (แบบเปิด: เลื่อนให้ภายในเริ่มที่ 0,0)
  const su = enclosed ? 0 : -1, sv = enclosed ? 0 : -1;
  const F2 = (u1, y1, v1, u2, y2, v2, b) => fill(u1 + su, y1, v1 + sv, u2 + su, y2, v2 + sv, b);
  const S2 = (u, y, v, b) => F2(u, y, v, u, y, v, b);
  const floors = roofFlat ? F : F - 1; // หลังคาทรงจั่ว: ไม่ขึ้นดาดฟ้า
  if (enclosed) F2(0, base, 0, 7, top - 1, 3, wallB);
  for (let k = 0; k < F; k++) {
    const y = base + k * fh;
    F2(1, y, 1, 6, y + fh - 2, 2, BL.air);
    if (enclosed) { F2(7, y, 2, 7, y + 1, 2, BL.air); F2(0, y, 2, 0, y + 1, 2, BL.air); } // ประตูหนีไฟ 2 ด้าน
    if (k < floors) {
      F2(2, y, 1, 5, y + fh - 1, 1, BL.air);
      for (let j = 0; j < fh; j++) S2(2 + Math.min(3, j), y + j, 1, BL.stairs("stone_brick", up));
      if (fh > 4) F2(2, y, 1, 5, y, 1, BL.stairs("stone_brick", up));
    }
    S2(6, y + 2, 2, BL.light(12));
    if (enclosed) {
      // ป้ายบันไดหนีไฟทุกชั้น
      const [sx, sz] = P(8, 1);
      wallSign(B, sx, y + 2, sz, ud, ["บันไดหนีไฟ", "FIRE EXIT", `ชั้น ${k + 1}`], "birch_wall_sign", { color: "green" });
    }
  }
  if (enclosed && roofFlat) {
    // ห้องบันไดบนดาดฟ้า
    F2(0, top, 0, 7, top + 2, 3, wallB);
    F2(1, top, 1, 6, top + 2, 2, BL.air);
    F2(7, top, 2, 7, top + 1, 2, BL.air);
    F2(0, top + 3, 0, 7, top + 3, 3, BL.concrete);
    S2(6, top + 2, 1, BL.light(10));
    const [sx, sz] = P(8, 1);
    wallSign(B, sx, top + 2, sz, ud, ["ดาดฟ้า ROOF", "ทางลง ↓", "บันไดหนีไฟ"], "birch_wall_sign");
  } else if (!enclosed && roofFlat) {
    // ฝาครอบช่องบันได
    F2(1, top, 1, 6, top + 2, 2, BL.pane);
    F2(1, top + 3, 1, 6, top + 3, 2, BL.slab("smooth_stone"));
    F2(1, top, 2, 2, top + 1, 2, BL.air);
  }
  if (c.type === CORE.LIFT) {
    // ลิฟต์: ห้องโดยสาร u1..2 v5..6, ผนัง u0..3 v4..7, ประตูด้าน u=3
    const dirOut = ud; // ประตูลิฟต์หันไป +u
    for (let k = 0; k < F; k++) {
      const y = base + k * fh;
      fill(0, y, 4, 3, y + fh - 2, 7, BL.iron);
      fill(1, y, 5, 2, y + fh - 2, 6, BL.air);
      fill(1, y - 1, 5, 2, y - 1, 6, LIFT_BLOCK);
      fill(4, y, 4, 7, y + fh - 2, 7, BL.air); // โถงหน้าลิฟต์
      fill(4, y - 1, 4, 7, y - 1, 7, BL.carpet ? m("polished_diorite") : BL.tile);
      // ประตูลิฟต์อัตโนมัติ (ประตูเหล็ก + แผ่นกด)
      for (const [v, hinge] of [[5, false], [6, true]]) {
        set(3, y, v, BL.ironDoor(CARD[(dirOut + 1) % 4] === "south" || CARD[(dirOut + 1) % 4] === "north" ? (c.o ? "south" : "east") : c.o ? "south" : "east", false, hinge));
        set(3, y + 1, v, BL.ironDoor(c.o ? "south" : "east", true, hinge));
        set(2, y, v, BL.plate);
        set(4, y, v, BL.plate);
      }
      set(2, y + 2, 6, BL.light(12));
      set(0, y + 1, 6, m("stone_button", { facing_direction: [3, 4, 2, 5][dirOut] === 3 ? 3 : c.o ? 3 : 5, button_pressed_bit: false }));
      const [ix, iz] = P(1, 5);
      wallSign(B, ix, y + 2, iz, dirOut, [`ลิฟต์ ชั้น ${k + 1}`, "▲ กระโดด = ขึ้น", "▼ ย่อตัว = ลง", `${F} ชั้น`], "birch_wall_sign");
      const [ox, oz] = P(4, 7);
      wallSign(B, ox, y + 2, oz, dirOut, ["ลิฟต์ LIFT", `ชั้น ${k + 1} / ${F}`], "birch_wall_sign");
      const [gx, gz] = P(4, 4);
      if (k === 0) wallSign(B, gx, y + 1, gz, dirOut, ["ชั้น 1 ล็อบบี้", "LOBBY"], "birch_wall_sign");
    }
    fill(0, top, 4, 3, top + 2, 7, BL.concrete); // ห้องเครื่องลิฟต์บนดาดฟ้า
  }
}

// ---------- หลังคา ----------
function roofLevel(rings, x, z, slope, cap) {
  return Math.min(cap, Math.floor(edgeDist(rings, x + 0.5, z + 0.5) * slope));
}

// ==========================================================
export function* building(B, f, ctx) {
  const cat = category(f);
  if (cat === "station") { yield* station(B, f, ctx); return; }
  const { x1, z1, x2, z2 } = ctx;
  const bb = f.bb;
  const id = f.id;
  const styles = STYLES[cat] || STYLES.shophouse;
  const st = styles[Math.floor(hash(id, 21) * styles.length)];
  const fh = f.fh || FH;
  const base = f.base || 0;
  const F = Math.max(1, Math.min(f.F, Math.floor((ctx.yMax - 10 - base) / fh)));
  const top = base + F * fh;
  // หน้าต่างคำนวณ = cell ±1 ∩ ตึก
  const ox = Math.max(x1 - 1, bb[0] - 1), oz = Math.max(z1 - 1, bb[1] - 1);
  const ex2 = Math.min(x2 + 1, bb[2] + 1), ez2 = Math.min(z2 + 1, bb[3] + 1);
  const W = ex2 - ox + 1, H = ez2 - oz + 1;
  if (W <= 0 || H <= 0) return;
  const msk = raster(f.rings, ox, oz, W, H);
  // ทดสอบในตึกด้วยพิกัดโลก (ใช้ได้ทุกที่ ไม่ขึ้นกับ cell → ทุก cell ตัดสินใจเหมือนกัน)
  const cache = new Map();
  const inB = (x, z) => {
    const i = x - ox, j = z - oz;
    if (i >= 0 && j >= 0 && i < W && j < H) return msk[j * W + i] === 1;
    const k = x * 100003 + z;
    let v = cache.get(k);
    if (v === undefined) { v = pip(f.rings, x + 0.5, z + 0.5); cache.set(k, v); }
    return v;
  };
  const isWall = (x, z) => inB(x, z) && (!inB(x + 1, z) || !inB(x - 1, z) || !inB(x, z + 1) || !inB(x, z - 1));
  let cores = f.cores || [];
  // ตึกหลายชั้นที่หาที่วางบันไดไม่ได้: ใส่บันไดลิงไว้ที่จุดในตึก (เลือกจากรูปตึกทั้งหลัง ทุก cell ได้จุดเดียวกัน)
  if (!cores.length && F >= 2 && !["construction", "roof", "temple", "church", "warehouse"].includes(cat)) {
    const lad = ladderSpot(f, inB, isWall);
    if (lad) cores = [lad];
  }
  const crs = cores.map(coreRect);
  const inCore = (x, z, pad = 0) => crs.some((r) => x >= r[0] - pad && x <= r[2] + pad && z >= r[1] - pad && z <= r[3] + pad);
  const plan = F >= 1 && fh === FH ? makePlan(f, cat, bb, cores) : null;

  // พิกเซลใน cell
  const cw = Math.min(x2, bb[2]) - Math.max(x1, bb[0]) + 1, ch = Math.min(z2, bb[3]) - Math.max(z1, bb[1]) + 1;
  if (cw <= 0 || ch <= 0) return;
  const cx0 = Math.max(x1, bb[0]), cz0 = Math.max(z1, bb[1]);
  const n = cw * ch;
  const foot = new Uint8Array(n), wallM = new Uint8Array(n), pil = new Uint8Array(n), winM = new Uint8Array(n), inner = new Uint8Array(n), part = new Uint8Array(n);
  const P = st.P || 4;
  let any = false;
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const x = cx0 + i, z = cz0 + j, k = j * cw + i;
    if (!inB(x, z)) continue;
    any = true;
    foot[k] = 1;
    const oN = !inB(x, z - 1), oS = !inB(x, z + 1), oW = !inB(x - 1, z), oE = !inB(x + 1, z);
    if (oN || oS || oW || oE) {
      wallM[k] = 1;
      const corner = (oN || oS) && (oW || oE);
      const along = oN || oS ? x : z;
      if (corner || ((along % P) + P) % P === 0) pil[k] = 1; else winM[k] = 1;
    } else {
      inner[k] = 1;
      if (plan && !inCore(x, z, 1)) { // เว้นทางเดินรอบบันได/ลิฟต์ 1 ช่อง ให้เข้าถึงได้เสมอ
        const c = plan.cls(x, z);
        if (c === 1) part[k] = 1;
        else if (c === 2) part[k] = 2;
      }
    }
  }
  if (!any) return;
  const R = (mask, val = 1) => rects(mask, cw, ch, val).map(([a, b, c, d]) => [cx0 + a, cz0 + b, cx0 + c, cz0 + d]);
  const pillarB = st.pillar || st.wall;

  // ใต้ถุน (ตึกลอย เช่น ทางเชื่อม)
  if (base > 0) for (const [a, b, c, d] of R(pil)) B.fill(a, 0, b, c, base - 1, d, BL.concrete);

  // 1) ผนังรอบนอก: เสา + หน้าต่างเต็มความสูง
  const wallTop = cat === "roof" ? base + 3 : top - 1;
  if (cat === "roof") {
    for (const [a, b, c, d] of R(pil)) B.fill(a, base, b, c, base + 2, d, BL.iron);
  } else if (cat === "construction") {
    for (const [a, b, c, d] of R(pil)) B.fill(a, base, b, c, wallTop, d, BL.concrete);
    for (const [a, b, c, d] of R(winM)) B.fill(a, base, b, c, wallTop, d, BL.scaffold);
  } else if (cat === "parking") {
    for (const [a, b, c, d] of R(pil)) B.fill(a, base, b, c, wallTop, d, st.wall);
  } else {
    for (const [a, b, c, d] of R(pil)) B.fill(a, base, b, c, wallTop, d, pillarB);
    for (const [a, b, c, d] of R(winM)) B.fill(a, base, b, c, wallTop, d, st.win);
  }
  yield;
  // 2) ผนังกั้นห้อง (ทุกชั้นในคราวเดียว — พื้นแต่ละชั้นจะทับเป็นช่วงๆ)
  if (plan && cat !== "construction") {
    const pBase = cat === "shophouse" || cat === "mall" || cat === "office" ? base + fh : base;
    if (pBase < top) for (const [a, b, c, d] of R(part, 1)) B.fill(a, pBase, b, c, top - 1, d, plan.wall);
  }
  // 3) พื้นทุกชั้น (ขอบนอก = แถบคาด, ด้านใน = วัสดุพื้น) + ขอบหน้าต่าง
  const fr = R(foot), ir = R(inner);
  for (let k = 0; k <= F; k++) {
    const y = base + k * fh - 1;
    if (cat === "roof" && k > 0) { for (const [a, b, c, d] of fr) B.fill(a, base + 3, b, c, base + 3, d, BL.slab("smooth_stone")); break; }
    for (const [a, b, c, d] of fr) B.fill(a, y, b, c, y, d, k === F ? st.band : st.band);
    const fm = k === F ? BL.tile : st.floor;
    if (fm !== st.band) for (const [a, b, c, d] of ir) B.fill(a, y, b, c, y, d, fm);
    if (st.sill && k < F && cat !== "construction") for (const [a, b, c, d] of R(winM)) B.fill(a, y + 1, b, c, y + 1, d, st.wall);
    if (k % 4 === 3) yield;
  }
  // ผนังทึบชั้นสูงสุดของโกดัง/วัด (หน้าต่างสูง)
  if (fh > FH && cat !== "roof") for (const [a, b, c, d] of R(winM)) { B.fill(a, base, b, c, base + 1, d, st.wall); B.fill(a, top - 2, b, c, top - 1, d, st.wall); }
  yield;

  // 4) ภายใน: ประตูในผนังกั้น, ห้อง, ไฟ+สวิตช์, เฟอร์นิเจอร์
  const r0 = rng(hash(id, 31));
  const poiSub = f.pois.length ? nameOf(f.pois[0].sub) : "";
  const blockedSet = (x, z) => {
    // ห้ามวางของขวางประตู/ทางออก
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], nz = z + DZ[d];
      if (plan && inB(nx, nz) && !isWall(nx, nz) && !inCore(nx, nz) && plan.cls(nx, nz) === 2) return true;
    }
    if (f.edir < 4 && Math.abs(x - f.ex) + Math.abs(z - f.ez) <= 2) return true;
    if (inCore(x, z, 1)) return true;
    return false;
  };
  const freeAt = (x, z) => inB(x, z) && !isWall(x, z) && !inCore(x, z) && (!plan || plan.cls(x, z) === 0);
  if (cat !== "construction" && cat !== "roof" && cat !== "parking") {
    // ประตูในผนังกั้น: บางบานใส่ประตูไม้
    if (plan) for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const k = j * cw + i;
      if (part[k] !== 2) continue;
      const x = cx0 + i, z = cz0 + j;
      const pBase = cat === "shophouse" || cat === "mall" || cat === "office" ? base + fh : base;
      for (let fl = 0; fl < F; fl++) {
        const y = base + fl * fh;
        if (y < pBase) continue;
        const hd = hash(x, z, fl, 7);
        if (hd < 0.35 && plan.wall !== BL.pane && plan.wall !== BL.glass) {
          // ประตูกั้นแนวไหน: ถ้าผนังด้านซ้าย/ขวาเป็นผนัง → ประตูขวางแนว x
          const alongX = inB(x - 1, z) && plan.cls(x - 1, z) === 1;
          const dir = alongX ? "south" : "east";
          B.set(x, y, z, S("wooden_door", { "minecraft:cardinal_direction": dir, upper_block_bit: false, door_hinge_bit: false, open_bit: false }));
          B.set(x, y + 1, z, S("wooden_door", { "minecraft:cardinal_direction": dir, upper_block_bit: true, door_hinge_bit: false, open_bit: false }));
        } else B.fill(x, y, z, x, y + 1, z, BL.air);
      }
    }
    yield;
    // ห้อง: เดินผ่านทุกห้องที่ตัดกับ cell
    const kind = cat === "condo" || cat === "apart" || cat === "house" || cat === "shophouse" ? "home" : cat === "hotel" ? "hotel" : "office";
    if (plan) {
      const seen = new Set();
      const ax1 = Math.max(x1, bb[0]), az1 = Math.max(z1, bb[1]), ax2 = Math.min(x2, bb[2]), az2 = Math.min(z2, bb[3]);
      const rooms = [];
      for (let z = az1 - 1; z <= az2 + 1; z++) for (let x = ax1 - 1; x <= ax2 + 1; x++) {
        if (!freeAt(x, z)) continue;
        const rm = plan.room(x, z);
        if (seen.has(rm[4])) continue;
        seen.add(rm[4]);
        rooms.push(rm);
      }
      for (let fl = 0; fl < F; fl++) {
        const y = base + fl * fh;
        const openGround = fl === 0 && (cat === "shophouse" || cat === "mall" || cat === "office");
        for (const rm of rooms) {
          const [rx1, rz1, rx2, rz2, rid] = rm;
          const rr = rng(hash(id, rid, fl, 41));
          const area = (rx2 - rx1 + 1) * (rz2 - rz1 + 1);
          // ไฟห้อง: คันโยกบนผนังกั้น → หลอดเรดสโตนเหนือผนัง (เปิด/ปิดได้จริง)
          const on = rr() < (kind === "office" ? 0.6 : 0.5);
          let lit = false;
          if (!openGround) {
            for (const [wxp, wzp, lxp, lzp, dir] of [[rx1 - 1, rz1 + 1, rx1, rz1 + 1, 1], [rx2 + 1, rz1 + 1, rx2, rz1 + 1, 3], [rx1 + 1, rz1 - 1, rx1 + 1, rz1, 2], [rx1 + 1, rz2 + 1, rx1 + 1, rz2, 0]]) {
              if (!inB(wxp, wzp) || inCore(wxp, wzp, 1) || !freeAt(lxp, lzp)) continue;
              const solid = isWall(wxp, wzp) ? isPillar(wxp, wzp) : plan.cls(wxp, wzp) === 1 && plan.wall !== BL.pane && plan.wall !== BL.glass;
              if (!solid) continue;
              B.set(wxp, y + 2, wzp, BL.lamp);
              B.set(lxp, y + 1, lzp, S("lever", { lever_direction: CARD[dir], open_bit: on }));
              lit = true;
              break;
            }
          }
          if (!lit || !on) {
            const mx = (rx1 + rx2) >> 1, mz = (rz1 + rz2) >> 1;
            if (freeAt(mx, mz)) B.set(mx, y + 2, mz, BL.light(lit ? 7 : on ? 13 : 8));
          }
          // เฟอร์นิเจอร์
          const type = roomType(cat, fl, fl === 0 ? poiSub : "", rr, area);
          furnish(B, type, { x1: rx1, z1: rz1, x2: rx2, z2: rz2 }, y, { r: rr, free: freeAt, blocked: blockedSet }, poiSub);
        }
        if (fl % 2 === 1) yield;
      }
      // ทางเดินกลาง: ไฟเพดาน + พรม
      if (plan.corr) {
        for (let fl = 0; fl < F; fl++) {
          const y = base + fl * fh;
          for (let z = az1; z <= az2; z++) for (let x = ax1; x <= ax2; x++) {
            if (!inB(x, z) || isWall(x, z) || inCore(x, z) || plan.cls(x, z) !== 3) continue;
            const a = plan.longX ? x : z, b = plan.longX ? z : x;
            if (b === plan.c && ((a % 6) + 6) % 6 === 0) B.set(x, y + fh - 1, z, floorLight(kind, hash(id, fl, 5)));
            else if (b === plan.c && ((a % 6) + 6) % 6 === 3 && fl > 0) B.set(x, y, z, BL.carpet(cat === "hotel" ? "red" : "gray"));
          }
        }
      }
    } else if (cat !== "temple" && cat !== "church") {
      // ไม่มีห้องกั้น (โกดัง/เพิง/ตึกเล็ก): ไฟเพดาน + ของวางตามแนว
      for (let fl = 0; fl < F; fl++) {
        const y = base + fl * fh;
        for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
          if (!inner[j * cw + i]) continue;
          const x = cx0 + i, z = cz0 + j;
          if (inCore(x, z)) continue;
          if (((x % 5) + 5) % 5 === 2 && ((z % 5) + 5) % 5 === 2) B.set(x, y + fh - 1, z, cat === "warehouse" ? BL.seaLantern : floorLight(kind, hash(id, fl)));
          else if (cat === "warehouse" && ((x % 4) + 4) % 4 === 0 && ((z % 6) + 6) % 6 > 1 && !blockedSet(x, z)) {
            B.fill(x, y, z, x, y + 2, z, BL.scaffold);
            B.set(x, y + 1, z, hash(x, z) < 0.5 ? BL.barrel : BL.chest);
          } else if (cat === "shed" && hash(x, z, fl) < 0.08 && !blockedSet(x, z)) B.set(x, y, z, hash(x, z, 2) < 0.5 ? BL.barrel : BL.craft);
        }
      }
    }
  }
  if (cat === "temple" || cat === "church") templeInterior(B, f, cat, base, fh, inB, isWall, ctx);
  if (cat === "parking") parkingInterior(B, f, base, F, fh, cw, ch, cx0, cz0, inner, wallM);
  yield;

  // 5) ทางเข้า: ประตู + ป้ายชื่อ + หน้าร้าน
  const front = f.edir < 4 ? f.edir : 2;
  frontage(B, f, cat, st, base, F, fh, inB, isWall, front, cw, ch, cx0, cz0, wallM);
  // 6) บันได/ลิฟต์
  const flatRoof = !roofHip(cat, F, f);
  // ทางเดินรอบแกนบันได (ซ่อมตึกจากเวอร์ชันก่อนที่ผนังห้องปิดทางเข้าบันได)
  B.tag = "p";
  if (cat !== "construction" && cat !== "parking") {
    const ring = new Uint8Array(n);
    let anyR = false;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const x = cx0 + i, z = cz0 + j;
      if (inner[j * cw + i] && inCore(x, z, 1) && !inCore(x, z)) { ring[j * cw + i] = 1; anyR = true; }
    }
    if (anyR) for (const [a, b, c, d] of R(ring)) for (let fl = 0; fl < F; fl++) B.fill(a, base + fl * fh, b, c, base + fl * fh + fh - 2, d, BL.air);
  }
  for (const c of cores) drawCore(B, c, base, F, fh, cat === "office" || cat === "condo" || cat === "hotel" || cat === "hospital" ? BL.concrete : st.wall, flatRoof, f.flags);
  B.tag = undefined;
  yield;
  // 7) หลังคา
  roof(B, f, cat, st, base, top, F, inB, isWall, inCore, cw, ch, cx0, cz0, foot, wallM);
  yield;

  function isPillar(x, z) {
    if (!isWall(x, z)) return false;
    const oN = !inB(x, z - 1), oS = !inB(x, z + 1), oW = !inB(x - 1, z), oE = !inB(x + 1, z);
    const corner = (oN || oS) && (oW || oE);
    const along = oN || oS ? x : z;
    return corner || ((along % P) + P) % P === 0;
  }
}

function ladderSpot(f, inB, isWall) {
  const [x1, z1, x2, z2] = f.bb;
  const cx = (x1 + x2) >> 1, cz = (z1 + z2) >> 1;
  for (let r = 0; r <= 14; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const x = cx + dx, z = cz + dz;
    let ok = true;
    for (let a = -1; a <= 2 && ok; a++) for (let b = -1; b <= 1 && ok; b++) if (!inB(x + a, z + b) || isWall(x + a, z + b)) ok = false;
    if (ok) return { x, z, o: 0, type: CORE.LADDER };
  }
  return null;
}
function pip(rings, x, z) {
  let c = false;
  for (const r of rings) {
    const n = r.length >> 1;
    for (let i = 0, k = n - 1; i < n; k = i++) {
      const xi = r[2 * i], zi = r[2 * i + 1], xk = r[2 * k], zk = r[2 * k + 1];
      if ((zi > z) !== (zk > z) && x < ((xk - xi) * (z - zi)) / (zk - zi) + xi) c = !c;
    }
  }
  return c;
}
const roofHip = (cat, F, f) => (cat === "house" && F <= 3) || (cat === "school" && F <= 4) || (cat === "gov" && F <= 4) || cat === "temple" || cat === "church" || cat === "warehouse" || (cat === "shed" && hash(f.id, 9) < 0.6);

// ---------- หน้าตึก/ทางเข้า ----------
const SHOP_NAMES = ["ร้านข้าวมันไก่", "ร้านกาแฟโบราณ", "ก๋วยเตี๋ยวเรือ", "ร้านขายยา", "มินิมาร์ท", "ร้านทอง", "ร้านตัดผม", "ร้านซ่อมมือถือ", "ร้านเครื่องเขียน", "ร้านข้าวแกง", "ร้านนวดแผนไทย", "ร้านซักรีด", "ร้านโชห่วย", "ร้านอาหารตามสั่ง", "ร้านผ้า", "ร้านวัสดุก่อสร้าง", "ร้านขนม", "ร้านดอกไม้", "ร้านแว่นตา", "ร้านถ่ายเอกสาร"];
const SHOP_EN = ["Chicken Rice", "Thai Coffee", "Boat Noodles", "Pharmacy", "Mini Mart", "Gold Shop", "Barber", "Phone Repair", "Stationery", "Rice & Curry", "Thai Massage", "Laundry", "Grocery", "Made-to-order", "Textiles", "Hardware", "Desserts", "Florist", "Optician", "Copy Shop"];
const CAT_SIGN = { condo: ["คอนโดมิเนียม", "CONDOMINIUM"], apart: ["อพาร์ตเมนต์", "APARTMENT"], hotel: ["โรงแรม", "HOTEL"], office: ["อาคารสำนักงาน", "OFFICE"], mall: ["ห้างสรรพสินค้า", "SHOPPING MALL"], school: ["โรงเรียน", "SCHOOL"], hospital: ["โรงพยาบาล", "HOSPITAL"], gov: ["สำนักงาน", "GOVERNMENT"], warehouse: ["โกดังสินค้า", "WAREHOUSE"], temple: ["อุโบสถ", "TEMPLE"], church: ["ศาสนสถาน", ""], parking: ["อาคารจอดรถ", "PARKING"] };

function frontage(B, f, cat, st, base, F, fh, inB, isWall, front, cw, ch, cx0, cz0, wallM) {
  if (cat === "roof" || cat === "construction") return;
  const y0 = base;
  const ox = DX[front], oz = DZ[front];
  const ins = (front + 2) % 4;
  const shop = cat === "shophouse" || cat === "mall";
  // หน้าร้านชั้นล่าง: ผนังด้านหน้าเปิดโล่ง/กระจก + กันสาด
  if (shop || cat === "office" || cat === "hotel" || cat === "condo") {
    const awn = BL.wool(["red", "blue", "green", "orange", "yellow", "white"][Math.floor(hash(f.id, 51) * 6)]);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      if (!wallM[j * cw + i]) continue;
      const x = cx0 + i, z = cz0 + j;
      if (inB(x + ox, z + oz)) continue; // ไม่ได้หันหน้าออกด้านหน้า
      if (!inB(x - oz, z + ox) && !inB(x + oz, z - ox)) continue;
      const corner = !inB(x - oz, z + ox) || !inB(x + oz, z - ox);
      if (corner) continue;
      if (cat === "shophouse") {
        const open = hash(x, z, 52) < 0.75;
        B.fill(x, y0, z, x, y0 + 1, z, open ? BL.air : BL.glass);
        B.set(x, y0 + 2, z, S("iron_trapdoor", { direction: [3, 0, 2, 1][front], open_bit: false, upside_down_bit: true }));
      } else B.fill(x, y0, z, x, y0 + 2, z, BL.glass);
      if (shop && !inB(x + ox, z + oz)) B.set(x + ox, y0 + 3, z + oz, cat === "mall" ? BL.slab("smooth_stone") : awn);
    }
  }
  if (f.edir >= 4) return;
  const ex = f.ex, ez = f.ez;
  if (!inB(ex, ez)) return;
  // ประตูทางเข้า (2 บาน) — ตึกใหญ่ใช้ประตูอัตโนมัติ (แผ่นกด) ตึกเล็กใช้ประตูไม้
  const sx = Math.abs(ox) ? 0 : 1, sz = Math.abs(ox) ? 1 : 0;
  const dirDoor = Math.abs(ox) ? "east" : "south";
  const auto = !(cat === "house" || cat === "shed" || cat === "apart" || cat === "shophouse");
  for (const [k, hinge] of [[0, false], [1, true]]) {
    const x = ex + sx * k, z = ez + sz * k;
    if (!isWall(x, z)) continue;
    if (cat === "shophouse" && k === 0) { B.fill(x, y0, z, x, y0 + 1, z, BL.air); continue; }
    if (auto) {
      B.set(x, y0, z, BL.ironDoor(dirDoor, false, hinge));
      B.set(x, y0 + 1, z, BL.ironDoor(dirDoor, true, hinge));
      B.set(x + ox, y0, z + oz, BL.plate);
      B.set(x - ox, y0, z - oz, BL.plate);
    } else {
      const wood = cat === "house" ? "dark_oak_door" : "wooden_door";
      B.set(x, y0, z, S(wood, { "minecraft:cardinal_direction": dirDoor, upper_block_bit: false, door_hinge_bit: hinge, open_bit: false }));
      B.set(x, y0 + 1, z, S(wood, { "minecraft:cardinal_direction": dirDoor, upper_block_bit: true, door_hinge_bit: hinge, open_bit: false }));
      if (k === 0) break;
    }
    B.set(x - ox, y0 - 1, z - oz, BL.carpet("red"));
  }
  // ป้ายชื่อเหนือประตู (ชื่อจริงจากแผนที่ / ชื่อร้าน)
  const nm = thaiOf(f.name), en = engOf(f.name);
  const poi = f.pois.find((p) => p.name);
  let lines;
  if (poi && (shop || cat === "house" || cat === "apart" || !nm)) {
    const pn = nameOf(poi.name).split("|");
    lines = [pn[0], pn[1] || "", poiLabel(nameOf(poi.sub))];
  } else if (nm) lines = [nm, en, CAT_SIGN[cat] ? CAT_SIGN[cat][1] : ""];
  else if (cat === "shophouse") {
    const q = Math.floor(hash(f.id, 53) * SHOP_NAMES.length);
    lines = [SHOP_NAMES[q], SHOP_EN[q], `โทร 02-${100 + Math.floor(hash(f.id, 54) * 899)}-${1000 + Math.floor(hash(f.id, 55) * 8999)}`];
  } else if (CAT_SIGN[cat]) lines = CAT_SIGN[cat];
  else lines = null;
  const outX = ex + ox, outZ = ez + oz;
  if (lines && !inB(outX, outZ)) {
    const wood = shop ? "crimson_wall_sign" : cat === "hospital" ? "warped_wall_sign" : "darkoak_wall_sign";
    wallSign(B, outX, y0 + 2, outZ, front, lines, wood, { color: "white" });
    B.set(outX, y0 + 3, outZ, BL.light(11));
  }
  // ป้ายทางออกด้านใน
  const inX = ex - ox, inZ = ez - oz;
  if (inB(inX, inZ) && !isWall(inX, inZ) && (fh >= 4)) wallSign(B, inX, y0 + 2, inZ, ins, ["ทางออก", "EXIT"], "warped_wall_sign", { color: "white" });
  // หลังคาคลุมทางเข้า (ตึกใหญ่)
  if (auto && cat !== "temple" && cat !== "church") {
    for (let a = -1; a <= 2; a++) for (let b = 1; b <= 2; b++) {
      const x = ex + sx * a + ox * b, z = ez + sz * a + oz * b;
      if (!inB(x, z)) { B.set(x, y0 + 3, z, BL.white); if (b === 2 && (a === -1 || a === 2)) B.fill(x, y0, z, x, y0 + 2, z, BL.ironBars); }
    }
    B.set(ex + ox, y0 + 2, ez + oz, BL.light(13));
  }
  // ศาลพระภูมิหน้าตึก
  const spirit = { house: 0.35, shophouse: 0.15, condo: 0.9, office: 0.9, hotel: 0.95, mall: 0.8, gov: 0.6, hospital: 0.7, apart: 0.6, school: 0.5 }[cat] || 0;
  if (hash(f.id, 56) < spirit) {
    const px = ex + ox * 3 + sx * 3, pz = ez + oz * 3 + sz * 3;
    if (!inB(px, pz) && !inB(px - ox, pz - oz)) {
      B.set(px, 0, pz, BL.sQuartz);
      B.set(px, 1, pz, m("quartz_pillar", { pillar_axis: "y" }));
      B.set(px, 2, pz, hash(f.id, 57) < 0.5 ? BL.gold : TT("red"));
      B.set(px, 3, pz, BL.slab("smooth_quartz"));
      B.set(px + sx, 0, pz + sz, BL.candleLit("red"));
      B.set(px - sx, 0, pz - sz, m("poppy"));
      B.set(px, 4, pz, BL.light(8));
    }
  }
}
function poiLabel(sub) {
  const t = sub.split(":")[1] || "";
  const L = { restaurant: "ร้านอาหาร", cafe: "คาเฟ่", fast_food: "ฟาสต์ฟู้ด", bank: "ธนาคาร", pharmacy: "ร้านขายยา", convenience: "ร้านสะดวกซื้อ", massage: "นวดแผนไทย", hotel: "โรงแรม", bar: "บาร์", clothes: "เสื้อผ้า", hairdresser: "ร้านทำผม", laundry: "ซักรีด", supermarket: "ซูเปอร์มาร์เก็ต", hostel: "โฮสเทล", guest_house: "เกสต์เฮาส์", atm: "ATM", clinic: "คลินิก", dentist: "ทันตกรรม", school: "โรงเรียน", hospital: "โรงพยาบาล", police: "สถานีตำรวจ", post_office: "ไปรษณีย์", place_of_worship: "ศาสนสถาน", marketplace: "ตลาด", jewelry: "ร้านทอง", mobile_phone: "มือถือ", bakery: "เบเกอรี่", beauty: "ร้านเสริมสวย", optician: "แว่นตา", books: "ร้านหนังสือ", fuel: "ปั๊มน้ำมัน" };
  return L[t] || "";
}

// ---------- วัด / โบสถ์ ----------
function templeInterior(B, f, cat, base, fh, inB, isWall, ctx) {
  const [bx1, bz1, bx2, bz2] = f.bb;
  const longX = bx2 - bx1 >= bz2 - bz1;
  const cx = (bx1 + bx2) >> 1, cz = (bz1 + bz2) >> 1;
  const back = f.edir < 4 ? (f.edir + 2) % 4 : longX ? 3 : 0;
  // พรมแดงตามแนวกลาง + เสาแดงทอง
  for (let z = Math.max(bz1, ctx.z1); z <= Math.min(bz2, ctx.z2); z++) for (let x = Math.max(bx1, ctx.x1); x <= Math.min(bx2, ctx.x2); x++) {
    if (!inB(x, z) || isWall(x, z)) continue;
    const a = longX ? z - cz : x - cz + cz - cx + (x - x);
    const off = longX ? Math.abs(z - cz) : Math.abs(x - cx);
    if (off <= 1) B.set(x, base, z, BL.carpet("red"));
    if (off === 3 && (((longX ? x : z) % 4) + 4) % 4 === 0) { B.fill(x, base, z, x, base + fh - 2, z, TT("red")); B.set(x, base + fh - 2, z, BL.gold); B.set(x, base + fh - 1, z, BL.lantern); }
  }
  // พระประธานชิดผนังด้านหลัง
  let px = cx, pz = cz;
  for (let s = 0; s < 60; s++) {
    const nx = px + DX[back], nz = pz + DZ[back];
    if (!inB(nx, nz) || isWall(nx, nz)) break;
    px = nx; pz = nz;
  }
  px -= DX[back] * 3; pz -= DZ[back] * 3;
  if (cat === "temple") {
    const y = base;
    B.fill(px - 2, y, pz - 2, px + 2, y, pz + 2, BL.gold);
    B.fill(px - 2, y + 1, pz - 1, px + 2, y + 1, pz + 1, BL.gold);
    B.fill(px - 1, y + 2, pz - 1, px + 1, y + 3, pz + 1, BL.gold);
    B.set(px, y + 4, pz, BL.gold);
    B.set(px, y + 5, pz, m("end_rod", { facing_direction: 1 }));
    for (const d of [-2, 2]) { const qx = px + (longX ? 0 : d), qz = pz + (longX ? d : 0); B.set(qx - DX[back] * 3, y, qz - DZ[back] * 3, BL.candleLit("yellow")); }
    B.set(px - DX[back] * 4, y, pz - DZ[back] * 4, BL.gold);
    B.set(px - DX[back] * 4, y + 1, pz - DZ[back] * 4, BL.candleLit("white"));
    B.set(px - DX[back] * 2, y + 4, pz - DZ[back] * 2, BL.light(13));
  } else {
    B.fill(px - 1, base, pz - 1, px + 1, base, pz + 1, BL.sQuartz);
    B.set(px, base + 1, pz, m("lectern"));
  }
  for (let s = -4; s <= 4; s += 4) B.set(cx + (longX ? s : 0), base + fh - 1, cz + (longX ? 0 : s), BL.lantern);
}

function parkingInterior(B, f, base, F, fh, cw, ch, cx0, cz0, inner, wallM) {
  for (let fl = 0; fl < F; fl++) {
    const y = base + fl * fh;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const x = cx0 + i, z = cz0 + j, k = j * cw + i;
      if (wallM[k]) { B.set(x, y, z, BL.concrete); continue; }
      if (!inner[k]) continue;
      if (((x % 8) + 8) % 8 === 0 && ((z % 8) + 8) % 8 === 0) B.fill(x, y, z, x, y + fh - 2, z, BL.concrete);
      else if (((x % 3) + 3) % 3 === 0 && ((z % 8) + 8) % 8 < 5) B.set(x, y - 1, z, BL.lineW);
      if (((x % 6) + 6) % 6 === 3 && ((z % 6) + 6) % 6 === 3) B.set(x, y + fh - 2, z, BL.light(12));
    }
  }
}

// ---------- หลังคา ----------
function roof(B, f, cat, st, base, top, F, inB, isWall, inCore, cw, ch, cx0, cz0, foot, wallM) {
  const rings = f.rings;
  if (cat === "roof") return;
  if (roofHip(cat, F, f)) {
    const temple = cat === "temple";
    const slope = temple ? 0.9 : cat === "warehouse" ? 0.25 : cat === "church" ? 1.2 : 0.6;
    const cap = temple ? 14 : cat === "warehouse" ? 3 : 6;
    const mat = st.roof || TT("orange");
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      if (!foot[j * cw + i]) continue;
      const x = cx0 + i, z = cz0 + j;
      const L = roofLevel(rings, x, z, slope, cap);
      let b = mat;
      if (temple) b = L === 0 ? TT("green") : L % 3 === 2 ? TT("green") : TT("orange");
      B.fill(x, top, z, x, top + L, z, b);
      if (temple) {
        // สันหลังคาทอง + ช่อฟ้าที่มุม
        const Ln = Math.max(roofLevel(rings, x + 1, z, slope, cap), roofLevel(rings, x - 1, z, slope, cap), roofLevel(rings, x, z + 1, slope, cap), roofLevel(rings, x, z - 1, slope, cap));
        if (L >= Ln && L > 1) B.set(x, top + L + 1, z, BL.gold);
        const oN = !inB(x, z - 1), oS = !inB(x, z + 1), oW = !inB(x - 1, z), oE = !inB(x + 1, z);
        if ((oN || oS) && (oW || oE)) { B.set(x, top + 1, z, BL.gold); B.set(x, top + 2, z, BL.gold); }
      }
    }
    if (temple) floodRing(B, cw, ch, cx0, cz0, wallM, inB);
    return;
  }
  // หลังคาแบน: ขอบกันตก + ของบนดาดฟ้า
  for (const [a, b, c, d] of rects(wallM, cw, ch, 1).map(([a, b, c, d]) => [cx0 + a, cz0 + b, cx0 + c, cz0 + d])) B.fill(a, top, b, c, top, d, st.band);
  const tall = F >= 20;
  if (tall) {
    // แถบไฟ LED รอบขอบ (ติดเองตอนค่ำ) + ไฟเตือนอากาศยาน
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      if (!wallM[j * cw + i]) continue;
      const x = cx0 + i, z = cz0 + j;
      B.set(x, top + 1, z, (x + z) & 1 ? BL.nightSensor : BL.lamp);
      const oN = !inB(x, z - 1), oS = !inB(x, z + 1), oW = !inB(x - 1, z), oE = !inB(x + 1, z);
      if ((oN || oS) && (oW || oE)) { B.fill(x, top + 1, z, x, top + 3, z, BL.ironBars); B.set(x, top + 4, z, m("magma")); }
    }
  }
  // ของบนดาดฟ้า (ตำแหน่งตามกริดโลก)
  const [bx1, bz1, bx2, bz2] = f.bb;
  const big = (bx2 - bx1) * (bz2 - bz1);
  const helipad = F >= 30 && Math.min(bx2 - bx1, bz2 - bz1) >= 24;
  const hcx = (bx1 + bx2) >> 1, hcz = (bz1 + bz2) >> 1;
  if (helipad) {
    let ok = true;
    for (let dz = -7; dz <= 7 && ok; dz += 2) for (let dx = -7; dx <= 7; dx += 2) if (!inB(hcx + dx, hcz + dz) || isWall(hcx + dx, hcz + dz) || inCore(hcx + dx, hcz + dz, 1)) { ok = false; break; }
    if (ok) {
      B.disc(hcx, hcz, 7, top, top, BL.white);
      B.disc(hcx, hcz, 6, top, top, C("gray"));
      B.fill(hcx - 2, top, hcz - 3, hcx - 2, top, hcz + 3, C("yellow"));
      B.fill(hcx + 2, top, hcz - 3, hcx + 2, top, hcz + 3, C("yellow"));
      B.fill(hcx - 2, top, hcz, hcx + 2, top, hcz, C("yellow"));
      for (let a = 0; a < 8; a++) B.set(Math.round(hcx + Math.cos(a * 0.785) * 7), top + 1, Math.round(hcz + Math.sin(a * 0.785) * 7), BL.verdant);
      return;
    }
  }
  const step = cat === "house" || cat === "shophouse" || cat === "apart" ? 4 : 7;
  for (let gz = Math.floor(bz1 / step); gz <= Math.floor(bz2 / step); gz++) for (let gx = Math.floor(bx1 / step); gx <= Math.floor(bx2 / step); gx++) {
    const x = gx * step + 1 + Math.floor(hash(gx, gz, 61) * (step - 2)), z = gz * step + 1 + Math.floor(hash(gx, gz, 62) * (step - 2));
    if (!inB(x, z) || isWall(x, z) || inCore(x, z, 1)) continue;
    if (!inB(x + 1, z) || !inB(x, z + 1) || isWall(x + 1, z) || isWall(x, z + 1)) continue;
    const h0 = hash(x, z, 63);
    if (h0 < 0.45) continue; // เว้นที่ว่างบนดาดฟ้า
    const h = (h0 - 0.45) / 0.55;
    if (cat === "shophouse" || cat === "apart" || cat === "house") {
      if (h < 0.3) { B.fill(x, top, z, x, top + 1, z, BL.iron); B.set(x, top + 2, z, BL.cauldron); } // ถังเก็บน้ำสแตนเลส
      else if (h < 0.5) { B.set(x, top, z, BL.iron); B.set(x + 1, top, z, S("iron_trapdoor", { direction: 0, open_bit: true, upside_down_bit: false })); } // แอร์
      else if (h < 0.6) { B.fill(x, top, z, x, top + 2, z, BL.ironBars); B.set(x, top + 3, z, S("lightning_rod", { facing_direction: 1 })); } // เสาอากาศทีวี
      else if (h < 0.7) { B.set(x, top, z, BL.fence); B.set(x + 1, top, z, BL.fence); B.set(x, top + 1, z, BL.wool(["white", "blue", "red", "yellow"][Math.floor(h * 40) % 4])); } // ราวตากผ้า
      else if (h < 0.8) B.set(x, top, z, BL.pot);
    } else {
      if (h < 0.25) { B.fill(x, top, z, x + 1, top + 2, z + 1, BL.iron); B.set(x, top + 3, z, BL.cauldron); }
      else if (h < 0.5) { B.fill(x, top, z, x + 1, top, z, BL.iron); B.set(x, top + 1, z, S("iron_trapdoor", { direction: 0, open_bit: false, upside_down_bit: false })); }
      else if (h < 0.7) B.fill(x, top, z, x + 1, top, z + 1, BL.daySensor); // แผงโซลาร์
      else if (h < 0.8 && (cat === "condo" || cat === "hotel")) { B.fill(x, top - 1, z, x + 1, top - 1, z + 1, BL.grass); B.set(x, top, z, BL.azalea); }
      else if (h < 0.85) { B.fill(x, top, z, x, top + 3, z, BL.ironBars); B.set(x, top + 4, z, S("lightning_rod", { facing_direction: 1 })); }
    }
  }
  if ((cat === "hotel" || cat === "condo") && big > 500 && hash(f.id, 64) < 0.5) {
    // สระว่ายน้ำบนดาดฟ้า
    let ok = true;
    for (let dz = -3; dz <= 3 && ok; dz++) for (let dx = -5; dx <= 5; dx++) if (!inB(hcx + dx, hcz + dz) || isWall(hcx + dx, hcz + dz) || inCore(hcx + dx, hcz + dz, 1)) { ok = false; break; }
    if (ok) {
      B.fill(hcx - 5, top, hcz - 3, hcx + 5, top, hcz + 3, BL.tile);
      B.fill(hcx - 4, top - 1, hcz - 2, hcx + 4, top - 1, hcz + 2, m("prismarine_bricks"));
      B.fill(hcx - 4, top - 1, hcz - 2, hcx + 4, top - 1, hcz + 2, BL.water);
      B.fill(hcx - 4, top - 2, hcz - 2, hcx + 4, top - 2, hcz + 2, m("prismarine_bricks"));
      for (let dx = -4; dx <= 4; dx += 2) B.set(hcx + dx, top, hcz - 3, seat(2, "birch"));
    }
  }
}
function floodRing(B, cw, ch, cx0, cz0, wallM, inB) {
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    if (!wallM[j * cw + i]) continue;
    const x = cx0 + i, z = cz0 + j;
    if ((x + z) % 5) continue;
    for (let d = 0; d < 4; d++) if (!inB(x + DX[d], z + DZ[d])) { B.set(x + DX[d], -1, z + DZ[d], BL.seaLantern); break; }
  }
}

// ---------- สถานีรถไฟฟ้ายกระดับ ----------
function railHeightNear(rails, x, z) {
  let best = null;
  for (const f of rails) {
    if (!f.hs) continue;
    f.rings.forEach((r, ri) => {
      const hs = f.hs[ri];
      for (let i = 0; i + 3 < r.length; i += 2) {
        const ax = r[i], az = r[i + 1], bx = r[i + 2], bz = r[i + 3];
        const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
        let t = ((x - ax) * dx + (z - az) * dz) / L2;
        t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
        if (!best || d < best.d) best = { d, h: hs[i / 2] + (hs[i / 2 + 1] - hs[i / 2]) * t };
      }
    });
  }
  return best && best.d < 40 ? Math.round(best.h) : 12;
}
export { railHeightNear };

function* station(B, f, ctx) {
  const { x1, z1, x2, z2 } = ctx;
  const [bx1, bz1, bx2, bz2] = f.bb;
  const H = Math.max(9, railHeightNear(ctx.rails, (bx1 + bx2) / 2, (bz1 + bz2) / 2));
  const yc = H - 7; // พื้นชั้นจำหน่ายตั๋ว
  const ox = Math.max(x1 - 1, bx1 - 1), oz = Math.max(z1 - 1, bz1 - 1);
  const W = Math.min(x2 + 1, bx2 + 1) - ox + 1, Hh = Math.min(z2 + 1, bz2 + 1) - oz + 1;
  if (W <= 0 || Hh <= 0) return;
  const msk = raster(f.rings, ox, oz, W, Hh);
  const inB = (x, z) => { const i = x - ox, j = z - oz; return i >= 0 && j >= 0 && i < W && j < Hh ? msk[j * W + i] === 1 : pip(f.rings, x + 0.5, z + 0.5); };
  const longX = bx2 - bx1 >= bz2 - bz1;
  const name = thaiOf(f.name) || "สถานีรถไฟฟ้า", en = engOf(f.name);
  for (let z = Math.max(z1, bz1); z <= Math.min(z2, bz2); z++) for (let x = Math.max(x1, bx1); x <= Math.min(x2, bx2); x++) {
    if (!inB(x, z)) continue;
    const wall = !inB(x + 1, z) || !inB(x - 1, z) || !inB(x, z + 1) || !inB(x, z - 1);
    const a = longX ? x : z;
    B.set(x, yc, z, wall ? BL.concrete : (x + z) & 1 ? BL.sQuartz : m("polished_diorite"));
    B.set(x, H - 2, z, BL.concrete);
    B.set(x, H + 5, z, wall ? BL.white : C("light_blue"));
    if (wall) {
      const pillar = ((a % 6) + 6) % 6 === 0;
      B.fill(x, yc + 1, z, x, yc + 4, z, pillar ? BL.concrete : BL.glass);
      if (pillar) B.fill(x, H, z, x, H + 4, z, BL.white);
      else B.set(x, H, z, BL.ironBars);
      if (pillar && ((a % 12) + 12) % 12 === 0) B.fill(x, 0, z, x, yc - 1, z, BL.concrete);
    } else {
      if (((x % 5) + 5) % 5 === 0 && ((z % 5) + 5) % 5 === 0) { B.set(x, yc + 4, z, BL.seaLantern); B.set(x, H + 4, z, BL.light(14)); }
    }
  }
  yield;
  // ประตูกั้นตั๋วกลางสถานี + ตู้ขายตั๋ว + ป้าย
  const cxm = (bx1 + bx2) >> 1, czm = (bz1 + bz2) >> 1;
  for (let s = -12; s <= 12; s++) {
    const x = longX ? cxm : cxm + s, z = longX ? czm + s : czm;
    if (!inB(x, z) || !inB(x + 1, z) || !inB(x - 1, z) || !inB(x, z + 1) || !inB(x, z - 1)) continue;
    B.set(x, yc + 1, z, s % 2 ? BL.ironBars : BL.iron);
  }
  for (const s of [-3, 3]) {
    const x = longX ? cxm + s * 2 : cxm - 4, z = longX ? czm - 4 : czm + s * 2;
    if (inB(x, z)) { B.set(x, yc + 1, z, C("blue")); B.set(x, yc + 2, z, m("black_stained_glass")); }
  }
  const sd = longX ? 2 : 1;
  wallSign(B, cxm + (longX ? -1 : 0), yc + 3, czm + (longX ? 0 : -1), longX ? 3 : 0, [name, en, "ชั้นจำหน่ายตั๋ว", "CONCOURSE"], "birch_wall_sign", { color: "blue" });
  // ลิฟต์ขึ้นสถานี 2 จุด (ปลายสถานี): พื้นดิน ↔ ชั้นตั๋ว ↔ ชานชาลา
  for (const end of [-1, 1]) {
    let lx = longX ? (end < 0 ? bx1 + 2 : bx2 - 2) : cxm, lz = longX ? czm : end < 0 ? bz1 + 2 : bz2 - 2;
    let tries = 0;
    while (!inB(lx, lz) && tries++ < 20) { if (longX) lx -= end; else lz -= end; }
    if (!inB(lx, lz)) continue;
    B.set(lx, -1, lz, LIFT_BLOCK);
    B.set(lx, yc, lz, LIFT_BLOCK);
    B.fill(lx, yc + 1, lz, lx, yc + 3, lz, BL.air);
    B.set(lx, 2, lz, BL.light(12));
    B.set(lx + (longX ? 0 : 1), 0, lz + (longX ? 1 : 0), C("blue"));
    wallSign(B, lx + (longX ? 0 : 1), 1, lz + (longX ? 1 : 0), longX ? 2 : 1, ["ลิฟต์ขึ้นสถานี", name, "▲ กระโดด = ขึ้น"], "birch_wall_sign");
    wallSign(B, lx + (longX ? 0 : 1), yc + 2, lz + (longX ? 1 : 0), longX ? 2 : 1, ["ลิฟต์", "▲ ชานชาลา", "▼ ทางออกถนน"], "birch_wall_sign");
  }
  // ลิฟต์จากชั้นตั๋วขึ้นชานชาลา (กลางสถานี ใต้ชานชาลา)
  for (const fp of ctx.fs) {
    if (fp.k !== 6 || ENUMS.area[fp.t] !== "platform") continue;
    const [px1, pz1, px2, pz2] = fp.bb;
    if (px2 < bx1 || px1 > bx2 || pz2 < bz1 || pz1 > bz2) continue;
    const px = (px1 + px2) >> 1, pz = (pz1 + pz2) >> 1;
    if (!pip(fp.rings, px + 0.5, pz + 0.5) || !inB(px, pz)) continue;
    B.set(px, yc, pz, LIFT_BLOCK);
    B.set(px, H - 1, pz, LIFT_BLOCK);
    B.fill(px, yc + 1, pz, px, yc + 3, pz, BL.air);
    B.set(px, yc + 3, pz, BL.light(12));
  }
}
