// ส่งออก ops ของ cell ช่วงหนึ่งเป็น JSON (ใช้กับ iso.py)
import { genCell, CELL } from "../Bangkok_BP/scripts/gen.js";
import { writeFileSync } from "fs";
const [cx1, cz1, cx2, cz2] = process.argv.slice(2, 6).map(Number);
const all = [];
for (let cz = cz1; cz <= cz2; cz++) for (let cx = cx1; cx <= cx2; cx++) {
  const g = genCell(cx, cz, -60, 250); let r; while (!(r = g.next()).done);
  for (const o of r.value.ops) all.push([...o.slice(0, 6), typeof o[6] === "string" ? o[6] : o[6].n]);
}
writeFileSync(process.argv[6], JSON.stringify({ x0: cx1 * CELL, z0: cz1 * CELL, w: (cx2 - cx1 + 1) * CELL, d: (cz2 - cz1 + 1) * CELL, ops: all }));
