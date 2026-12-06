// ทดสอบตัวสร้างนอกเกม: รัน genCell กับพื้นที่หนึ่ง แล้ววาดแผนที่มุมสูง (PPM)
// ใช้: node tools/preview.mjs <x1> <z1> <x2> <z2> <out.ppm> [scale]
import { genCell, CELL } from "../Bangkok_BP/scripts/gen2.js";
import { writeFileSync } from "fs";

const [x1, z1, x2, z2] = process.argv.slice(2, 6).map(Number);
const out = process.argv[6] || "preview.ppm";
const SC = Number(process.argv[7] || 1);
const cx1 = Math.floor(x1 / CELL), cz1 = Math.floor(z1 / CELL), cx2 = Math.floor(x2 / CELL), cz2 = Math.floor(z2 / CELL);
const W = Math.ceil((cx2 - cx1 + 1) * CELL / SC), H = Math.ceil((cz2 - cz1 + 1) * CELL / SC);
const topY = new Int16Array(W * H).fill(-100);
const topB = new Array(W * H).fill("");
const wY = new Int16Array(W * H).fill(-100);
const names = new Map();
let totalOps = 0, maxOps = 0, cells = 0, maxVol = 0;
const t0 = Date.now();
for (let cz = cz1; cz <= cz2; cz++) for (let cx = cx1; cx <= cx2; cx++) {
  const g = genCell(cx, cz, -60, 250);
  let r; while (!(r = g.next()).done);
  const ops = r.value.ops;
  cells++; totalOps += ops.length; maxOps = Math.max(maxOps, ops.length);
  for (const [ax, ay, az, bx, by, bz, b] of ops) {
    const n = typeof b === "string" ? b : b.n;
    names.set(n, (names.get(n) || 0) + 1);
    maxVol = Math.max(maxVol, (bx - ax + 1) * (by - ay + 1) * (bz - az + 1));
    for (let z = Math.ceil(az / SC) * SC; z <= bz; z += SC) for (let x = Math.ceil(ax / SC) * SC; x <= bx; x += SC) {
      const i = ((z - cz1 * CELL) / SC) * W + (x - cx1 * CELL) / SC;
      if (n === "minecraft:air") { if (topY[i] >= ay && topY[i] <= by) { topY[i] = ay - 1; if (wY[i] >= ay - 1) topB[i] = "minecraft:water"; } }
      else if (n === "minecraft:water") { wY[i] = Math.max(wY[i], by); if (by >= topY[i]) { topY[i] = by; topB[i] = n; } }
      else if (by >= topY[i]) { topY[i] = by; topB[i] = n; }
    }
  }
}
const ms = Date.now() - t0;
const C = (n, y) => {
  n = n.replace("minecraft:", "");
  const tab = { water: [40, 90, 200], grass_block: [90, 160, 70], gray_concrete: [70, 70, 75], polished_andesite: [150, 150, 150], smooth_stone: [170, 170, 170],
    white_concrete: [235, 235, 235], yellow_concrete: [230, 200, 40], jungle_leaves: [40, 120, 30], oak_leaves: [50, 130, 40], gold_block: [240, 200, 50],
    orange_terracotta: [200, 110, 50], green_terracotta: [80, 100, 40], light_gray_concrete: [160, 160, 160], iron_block: [210, 210, 210], dirt: [120, 85, 60],
    stone_bricks: [120, 120, 120], chain: [40, 40, 40], quartz_block: [240, 240, 230], smooth_quartz: [240, 240, 230] };
  let c = tab[n];
  if (!c) { let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0; c = [80 + (h & 127), 80 + ((h >> 7) & 127), 80 + ((h >> 14) & 127)]; }
  const k = Math.min(1.6, 0.85 + Math.max(0, y) / 150);
  return c.map((v) => Math.min(255, Math.round(v * k)));
};
const buf = Buffer.alloc(W * H * 3);
for (let i = 0; i < W * H; i++) { const c = C(topB[i] || "dirt", topY[i]); buf[i * 3] = c[0]; buf[i * 3 + 1] = c[1]; buf[i * 3 + 2] = c[2]; }
writeFileSync(out, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), buf]));
console.log(JSON.stringify({ cells, ms, msPerCell: +(ms / cells).toFixed(1), avgOps: Math.round(totalOps / cells), maxOps, maxVol, W, H }));
console.log([...names.keys()].sort().join(" "));
