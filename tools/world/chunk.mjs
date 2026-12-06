// สร้างข้อมูล chunk ของ Bedrock (LevelDB key/value) จากเซลล์ 64x64 ของ generator
import { genCell, CELL } from "../../Bangkok_BP/scripts/gen2.js";
import { resolve, VERSION } from "./blocks.mjs";
import { root, T } from "./nbt.mjs";

export const MINY = -64, MAXY = 320, H = MAXY - MINY; // 384
export const ORIGIN = { x: 0, y: -60, z: 0 }; // อนุสาวรีย์ประชาธิปไตย (ยืนบนพื้นโลกแบน)

// palette กลาง: id → NBT ของบล็อก
const ids = new Map();
const nbtOf = [];
const nameOf = [];
function idOf(b) {
  const r = resolve(b);
  let id = ids.get(r.key);
  if (id === undefined) {
    id = nbtOf.length;
    ids.set(r.key, id);
    nameOf.push(r.name);
    nbtOf.push(root({ name: { t: T.STRING, v: r.name }, states: { t: T.COMPOUND, v: r.states }, version: { t: T.INT, v: VERSION } }));
  }
  return id;
}
export const AIR = idOf("minecraft:air");
const BEDROCK = idOf("minecraft:bedrock"), DIRT = idOf("minecraft:dirt"), GRASS = idOf("minecraft:grass_block");

const grid = new Uint16Array(CELL * CELL * H);
let cellSigns = [];
const at = (x, z, y) => (x * CELL + z) * H + (y - MINY);

// สร้างบล็อกทั้งหมดของเซลล์ลง grid
export function rasterCell(cx, cz) {
  grid.fill(AIR);
  for (let x = 0; x < CELL; x++) for (let z = 0; z < CELL; z++) {
    const b = at(x, z, MINY);
    grid[b] = BEDROCK; grid[b + 1] = DIRT; grid[b + 2] = DIRT; grid[b + 3] = GRASS;
  }
  const g = genCell(cx, cz, MINY + 1 - ORIGIN.y, MAXY - 1 - ORIGIN.y);
  let r;
  while (!(r = g.next()).done);
  const x0 = cx * CELL, z0 = cz * CELL;
  cellSigns = r.value.signs || [];
  for (const [ax, ay, az, bx, by, bz, blk] of r.value.ops) {
    const id = idOf(blk);
    const xa = Math.max(Math.min(ax, bx) - x0, 0), xb = Math.min(Math.max(ax, bx) - x0, CELL - 1);
    const za = Math.max(Math.min(az, bz) - z0, 0), zb = Math.min(Math.max(az, bz) - z0, CELL - 1);
    const ya = Math.max(Math.min(ay, by) + ORIGIN.y, MINY), yb = Math.min(Math.max(ay, by) + ORIGIN.y, MAXY - 1);
    if (xa > xb || za > zb || ya > yb) continue;
    for (let x = xa; x <= xb; x++) for (let z = za; z <= zb; z++) {
      const base = at(x, z, 0);
      grid.fill(id, base + ya - MINY, base + yb - MINY + 1);
    }
  }
}

// ข้อความป้าย (block entity) — ให้ป้ายในโลกสร้างเสร็จมีข้อความจริงเหมือนตอนสร้างด้วยสคริปต์
const ARGB = { black: 0xff000000, white: 0xfff0f0f0, blue: 0xff3c44aa, green: 0xff5e7c16, yellow: 0xfffed83d, red: 0xffb02e26 };
const side = (text, color) => ({ t: T.COMPOUND, v: {
  Text: { t: T.STRING, v: text || "" }, TextOwner: { t: T.STRING, v: "" },
  SignTextColor: { t: T.INT, v: (ARGB[color] ?? ARGB.black) | 0 }, IgnoreLighting: { t: T.BYTE, v: 0 },
  HideGlowOutline: { t: T.BYTE, v: 0 }, PersistFormatting: { t: T.BYTE, v: 1 } } });
function signNbt(s, name) {
  return root({
    id: { t: T.STRING, v: /hanging/.test(name) ? "HangingSign" : "Sign" },
    x: { t: T.INT, v: s.x + ORIGIN.x }, y: { t: T.INT, v: s.y + ORIGIN.y }, z: { t: T.INT, v: s.z + ORIGIN.z },
    isMovable: { t: T.BYTE, v: 1 }, IsWaxed: { t: T.BYTE, v: 1 },
    FrontText: side(s.text, s.color), BackText: side(s.back, s.color),
  });
}

const BITS = [1, 2, 3, 4, 5, 6, 8, 16];
const local = new Int32Array(65536);
const buf16 = new Uint16Array(4096);

function key(chx, chz, tag, sub) {
  const k = Buffer.alloc(sub === undefined ? 9 : 10);
  k.writeInt32LE(chx, 0);
  k.writeInt32LE(chz, 4);
  k[8] = tag;
  if (sub !== undefined) k.writeInt8(sub, 9);
  return k;
}

// คืนรายการ [key, value] ของ chunk ทั้ง 16 อันในเซลล์ (หลัง rasterCell)
export function cellEntries(cx, cz) {
  const out = [];
  for (let qx = 0; qx < 4; qx++) for (let qz = 0; qz < 4; qz++) {
    const chx = cx * 4 + qx, chz = cz * 4 + qz;
    out.push([key(chx, chz, 0x2c), Buffer.from([40])]); // Version
    for (let sy = MINY >> 4; sy < MAXY >> 4; sy++) {
      // เก็บบล็อกในลำดับ xzy
      let i = 0, allAir = true;
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
        const base = at(qx * 16 + x, qz * 16 + z, sy * 16);
        for (let y = 0; y < 16; y++) {
          const v = grid[base + y];
          if (v !== AIR) allAir = false;
          buf16[i++] = v;
        }
      }
      if (allAir) continue;
      const pal = [];
      local.fill(-1, 0, nbtOf.length);
      for (let j = 0; j < 4096; j++) {
        const v = buf16[j];
        if (local[v] < 0) { local[v] = pal.length; pal.push(v); }
      }
      const bits = pal.length <= 256 ? (pal.length <= 16 ? 4 : 8) : 16; // จัดให้ตรงไบต์ บีบอัดได้ดีกว่ามาก
      const per = Math.floor(32 / bits), words = Math.ceil(4096 / per);
      const head = Buffer.from([9, 1, sy & 0xff, bits << 1]);
      const w = Buffer.alloc(words * 4);
      for (let wi = 0, j = 0; wi < words; wi++) {
        let word = 0;
        for (let s = 0; s < per && j < 4096; s++, j++) word |= local[buf16[j]] << (s * bits);
        w.writeUInt32LE(word >>> 0, wi * 4);
      }
      const ps = Buffer.alloc(4);
      ps.writeInt32LE(pal.length);
      out.push([key(chx, chz, 0x2f, sy), Buffer.concat([head, w, ps, ...pal.map((p) => nbtOf[p])])]);
    }
    // ป้ายใน chunk นี้
    const be = [];
    for (const sg of cellSigns) {
      const lx = sg.x - cx * CELL, lz = sg.z - cz * CELL, wy = sg.y + ORIGIN.y;
      if (lx >> 4 !== qx || lz >> 4 !== qz || wy < MINY || wy >= MAXY) continue;
      const name = nameOf[grid[at(lx, lz, wy)]];
      if (!/sign/.test(name)) continue;
      be.push(signNbt(sg, name));
    }
    if (be.length) out.push([key(chx, chz, 0x31), Buffer.concat(be)]);
    // Data3D: heightmap (ให้เกมคำนวณเอง) + biome (plains) ส่วนแรก แล้วที่เหลือ "เหมือนก่อนหน้า"
    const d3 = Buffer.alloc(512 + 1 + 128 * 4 + 4 + 4 + 23, 0);
    let o = 512;
    d3[o++] = 1 << 1; // 1 bit ต่อค่า
    o += 128 * 4; // ทุกตำแหน่ง = palette[0]
    d3.writeInt32LE(1, o); o += 4; // palette size
    d3.writeInt32LE(1, o); o += 4; // plains
    d3.fill(0xff, o);
    out.push([key(chx, chz, 0x2b), d3]);
    const fin = Buffer.alloc(4);
    fin.writeInt32LE(2);
    out.push([key(chx, chz, 0x36), fin]); // FinalizedState = done
  }
  return out;
}
