// ป้ายที่มีข้อความจริง: วางบล็อกป้าย + จดข้อความไว้ (สคริปต์หลักจะเขียนข้อความลงป้ายหลังวางบล็อกเสร็จ)
import { S } from "./blocks.js";
import { FACING } from "./geom.js";

export function addSign(B, x, y, z, lines, opt = {}) {
  if (!B.signs) B.signs = [];
  if (x < B.clip.x1 || x > B.clip.x2 || z < B.clip.z1 || z > B.clip.z2 || y < B.yMin || y > B.yMax) return;
  const text = lines.filter((l) => l != null && l !== "").join("\n");
  if (!text) return;
  B.signs.push({ x, y, z, text, back: opt.back ? opt.back.filter((l) => l != null && l !== "").join("\n") : undefined, color: opt.color });
}
// ป้ายติดผนัง: หน้าป้ายหันไปทิศ dir (0N 1E 2S 3W) ติดกับบล็อกด้านหลัง
export function wallSign(B, x, y, z, dir, lines, wood = "wall_sign", opt = {}) {
  B.set(x, y, z, S(wood, { facing_direction: FACING[dir] }));
  addSign(B, x, y, z, lines, opt);
}
// ป้ายตั้ง (อ่านได้ 2 หน้า) — หน้าป้ายหันตามเวกเตอร์ (nx,nz)
export function standSign(B, x, y, z, nx, nz, lines, wood = "standing_sign", opt = {}) {
  const r = ((Math.round(Math.atan2(-nx, nz) / (Math.PI / 8)) % 16) + 16) % 16;
  B.set(x, y, z, S(wood, { ground_sign_direction: r }));
  addSign(B, x, y, z, lines, { ...opt, back: opt.back ?? lines });
}
