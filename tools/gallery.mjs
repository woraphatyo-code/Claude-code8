// แสดงวัดทั้ง 7 แบบ + ตึกตัวอย่าง (ทดสอบ)
import { Builder, rng } from "../Bangkok_BP/scripts/builder.js";
import { watVariant, mall } from "../Bangkok_BP/scripts/detail.js";
import { tower } from "../Bangkok_BP/scripts/structures.js";
import { writeFileSync } from "fs";
const what = process.argv[2];
const W = what === "wat" ? 127 : 255;
const B = new Builder({ x1: 0, z1: 0, x2: W, z2: 63 }, -3, 330);
B.fill(0, -1, 0, W, -1, 63, "minecraft:grass_block");
if (what === "wat") for (let t = 0; t < 7; t++) watVariant(B, 2 + (t % 4) * 32, 2 + Math.floor(t / 4) * 32, 30 + (t % 4) * 32, 30 + Math.floor(t / 4) * 32, rng(0.1 + t * 0.07), t);
else if (what === "tower") {
  tower(B, 2, 2, 30, 30, 6, "office", "S", rng(0.2));
  tower(B, 34, 2, 62, 30, 6, "condo", "S", rng(0.3));
  tower(B, 66, 2, 94, 30, 6, "hotel", "S", rng(0.4));
  mall(B, 100, 2, 200, 60, 4, { rnd: rng(0.5) });
}
writeFileSync(process.argv[3], JSON.stringify({ x0: 0, z0: 0, w: W + 1, d: 64, ops: B.ops.map(o => [...o.slice(0, 6), typeof o[6] === "string" ? o[6] : o[6].n]) }));
