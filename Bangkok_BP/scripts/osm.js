// เข้าถึงข้อมูลแผนที่จริง (OpenStreetMap) ในเกม: ถอดรหัสทีละช่อง + แคช
import { TILES, names } from "./osm/index.js";
import { decodeTile, TILE, K } from "./osm_format.js";

const cache = new Map();
const MAX = 48;
export function tileFeatures(tx, tz) {
  const k = tx + "," + tz;
  let v = cache.get(k);
  if (v) {
    cache.delete(k);
    cache.set(k, v);
    return v;
  }
  const s = TILES[k];
  v = s ? decodeTile(s, tx * TILE, tz * TILE) : [];
  for (const f of v) f.bb = bbox(f);
  cache.set(k, v);
  if (cache.size > MAX) cache.delete(cache.keys().next().value);
  return v;
}
function bbox(f) {
  let x1 = Infinity, z1 = Infinity, x2 = -Infinity, z2 = -Infinity;
  for (const r of f.rings) for (let i = 0; i < r.length; i += 2) {
    const x = r[i], z = r[i + 1];
    if (x < x1) x1 = x; if (x > x2) x2 = x; if (z < z1) z1 = z; if (z > z2) z2 = z;
  }
  return [x1, z1, x2, z2];
}
// feature ทั้งหมดที่อาจมีผลกับพื้นที่ (x1..x2, z1..z2)
export function featuresIn(x1, z1, x2, z2, pad = 0) {
  const out = [];
  const seen = new Set();
  for (let tx = Math.floor(x1 / TILE); tx <= Math.floor(x2 / TILE); tx++)
    for (let tz = Math.floor(z1 / TILE); tz <= Math.floor(z2 / TILE); tz++)
      for (const f of tileFeatures(tx, tz)) {
        if (seen.has(f)) continue;
        // ตึก/จุด/ป้ายที่คร่อมหลายช่องข้อมูล: ใช้ชิ้นเดียว
        const key = f.k === K.BUILDING ? "b" + f.id : f.k === K.NODE || f.k === K.SIGN ? f.k + ":" + f.t + ":" + f.rings[0][0] + "," + f.rings[0][1] : null;
        if (key) { if (seen.has(key)) continue; seen.add(key); }
        const b = f.bb;
        const p = pad + (f.k === K.ROAD ? f.w / 2 + f.sw + 3 : f.k === K.WATERWAY ? f.w / 2 + 2 : f.k === K.RAIL ? 4 : 0);
        if (b[2] + p < x1 || b[0] - p > x2 || b[3] + p < z1 || b[1] - p > z2) continue;
        seen.add(f);
        out.push(f);
      }
  return out;
}
export const nameOf = (i) => names[i] || "";
export const thaiOf = (i) => (names[i] || "").split("|")[0];
export const engOf = (i) => (names[i] || "").split("|")[1] || "";
export const hasMap = (x, z) => !!TILES[Math.floor(x / TILE) + "," + Math.floor(z / TILE)];

// ถนนที่ใกล้ที่สุด (แสดงบนจอ)
export function roadNameAt(x, z, R = 30) {
  let best = "", bd = R;
  for (const f of tileFeatures(Math.floor(x / TILE), Math.floor(z / TILE))) {
    if (f.k !== K.ROAD || !f.name) continue;
    if (x < f.bb[0] - R || x > f.bb[2] + R || z < f.bb[1] - R || z > f.bb[3] + R) continue;
    for (const r of f.rings) for (let i = 0; i + 3 < r.length; i += 2) {
      const d = segDist(x, z, r[i], r[i + 1], r[i + 2], r[i + 3]);
      if (d < bd) { bd = d; best = thaiOf(f.name); }
    }
  }
  return best;
}
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
