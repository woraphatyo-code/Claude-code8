// ไฟกลางคืน + วงจรเรดสโตน (ติดเองตอนกลางคืน ดับตอนกลางวัน)
import { BL } from "./blocks.js";
import { hash } from "./builder.js";

// โคมอัตโนมัติ: หลอดเรดสโตน + เซนเซอร์แสงแบบกลับด้านวางทับด้านบน
export function autoLamp(B, x, y, z) {
  B.set(x, y, z, BL.lamp);
  B.set(x, y + 1, z, BL.nightSensor);
}

// แถบไฟ LED รอบขอบดาดฟ้า: หลอด-เซนเซอร์-หลอด-เซนเซอร์ ... (หลอดทุกดวงติดกับเซนเซอร์)
export function ledRim(B, x1, z1, x2, z2, y) {
  let i = 0;
  const put = (x, z) => B.set(x, y, z, i++ % 2 ? BL.nightSensor : BL.lamp);
  for (let x = x1; x < x2; x++) put(x, z1);
  for (let z = z1; z < z2; z++) put(x2, z);
  for (let x = x2; x > x1; x--) put(x, z2);
  for (let z = z2; z > z1; z--) put(x1, z);
}

// ไฟส่องอาคารฝังพื้น (ทำให้กำแพง/เจดีย์สว่างตอนกลางคืน)
export function floodlights(B, x1, z1, x2, z2, step = 6) {
  for (let x = x1; x <= x2; x += step) {
    B.set(x, -1, z1 - 1, BL.seaLantern);
    B.set(x, -1, z2 + 1, BL.seaLantern);
  }
  for (let z = z1; z <= z2; z += step) {
    B.set(x1 - 1, -1, z, BL.seaLantern);
    B.set(x2 + 1, -1, z, BL.seaLantern);
  }
}

// แสงล่องหนกระจายในพื้นที่ (ลานกว้าง/ใต้หลังคา) ไม่ให้มืดสนิท
export function ambient(B, x1, z1, x2, z2, y, step = 8, lvl = 10) {
  for (let x = x1; x <= x2; x += step) for (let z = z1; z <= z2; z += step) B.set(x, y, z, BL.light(lvl));
}

// ไฟเพดานประจำชั้น: บางชั้นเปิด บางชั้นปิด สีต่างกันตามประเภท (มองจากข้างนอกตอนกลางคืนเหมือนจริง)
export function floorLight(kind, seed) {
  const t = hash(Math.floor(seed * 1e9), 77);
  if (kind === "home") return t < 0.55 ? BL.sodium : t < 0.75 ? BL.seaLantern : t < 0.85 ? BL.shroom : BL.lamp;
  if (kind === "hotel") return t < 0.6 ? BL.sodium : t < 0.85 ? BL.shroom : BL.lamp;
  return t < 0.7 ? BL.seaLantern : t < 0.8 ? BL.pearl : BL.lamp; // สำนักงาน
}

// ประตูอัตโนมัติ (ประตูเหล็ก + แผ่นกดสองฝั่ง) axis "x" = ประตูอยู่ในผนังแนวแกน x
export function autoDoor(B, x, y, z, axis) {
  const dir = axis === "x" ? "south" : "east";
  for (const [i, hinge] of [[0, false], [1, true]]) {
    const dx = axis === "x" ? i : 0, dz = axis === "x" ? 0 : i;
    B.set(x + dx, y, z + dz, BL.ironDoor(dir, false, hinge));
    B.set(x + dx, y + 1, z + dz, BL.ironDoor(dir, true, hinge));
    if (axis === "x") { B.set(x + dx, y, z - 1, BL.plate); B.set(x + dx, y, z + 1, BL.plate); }
    else { B.set(x - 1, y, z + dz, BL.plate); B.set(x + 1, y, z + dz, BL.plate); }
  }
}

// บันไดหนีไฟแบบพับไปมา (ตึกสูงเดินขึ้นได้จริงทุกชั้น)
// ขั้นบันไดอยู่แนว z0 ขึ้นไปทาง +x, ทางเดินกลับอยู่แนว z0+1, ประตูเข้าที่ปลาย x0+5
export function stairShaft(B, x0, z0, yb, floors, wall) {
  const yTop = yb + 4 * floors - 1;
  B.walls(x0 - 2, yb, z0 - 1, x0 + 5, yTop, z0 + 2, wall);
  for (let k = 0; k < floors; k++) {
    const y = yb + 4 * k;
    B.fill(x0 - 1, y, z0, x0 + 4, y + 2, z0 + 1, BL.air);
    B.fill(x0 + 5, y, z0 + 1, x0 + 5, y + 1, z0 + 1, BL.air); // ประตู
    // ขั้นบันไดขึ้นชั้นถัดไป (ชั้นบนสุดขึ้นไปดาดฟ้า)
    B.fill(x0, y, z0, x0 + 3, y + 3, z0, BL.air);
    for (let j = 0; j < 4; j++) B.set(x0 + j, y + j, z0, BL.stairs("stone_brick", 0));
    B.set(x0 + 4, y + 2, z0 + 1, BL.light(12));
  }
}
