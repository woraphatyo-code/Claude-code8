// แปลงบล็อกของ generator → รายการ NBT palette ของ Bedrock (ชื่อ + states ครบ + version)
import { readFileSync } from "fs";
import { FALLBACK, blockKey } from "../../Bangkok_BP/scripts/blocks.js";

const { ver: VERSION, names } = JSON.parse(readFileSync(new URL("./data/blockstates.json", import.meta.url)));
export { VERSION };

function tryResolve(b) {
  const name = typeof b === "string" ? b : b.n;
  const want = typeof b === "string" ? {} : b.s || {};
  const list = names[name];
  if (!list) return null;
  // ใช้ state ชุดแรกเป็นค่าเริ่มต้น แล้วทับด้วยค่าที่ต้องการ (ต้องเป็น state ที่มีอยู่จริง)
  const base = list[0];
  const states = {};
  for (const [k, { t, v }] of Object.entries(base)) {
    let val = v;
    if (k in want) {
      const w = want[k];
      val = t === 1 ? (w === true ? 1 : w === false ? 0 : Number(w)) : t === 3 ? Number(w) : String(w);
    }
    states[k] = { t, v: val };
  }
  for (const k of Object.keys(want)) if (!(k in base)) return null;
  // ตรวจว่าชุดค่านี้มีอยู่จริง
  const ok = list.some((s) => Object.entries(states).every(([k, { v }]) => s[k] && s[k].v === v));
  if (!ok) return null;
  return { name, states };
}

const cache = new Map();
export const missing = new Set();
export function resolve(b) {
  const key = blockKey(b);
  let r = cache.get(key);
  if (r) return r;
  r = tryResolve(b);
  if (!r) {
    const name = typeof b === "string" ? b : b.n;
    for (const alt of FALLBACK[name] || []) if ((r = tryResolve(alt))) break;
    if (!r && typeof b !== "string") r = tryResolve(b.n); // ไม่ใช้ state
    if (!r) { missing.add(key); r = tryResolve("minecraft:stone"); }
  }
  r.key = key;
  cache.set(key, r);
  return r;
}
