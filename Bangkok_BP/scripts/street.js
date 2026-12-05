// ชีวิตริมถนน: รถเข็นขายอาหาร ป้ายรถเมล์ ตลาดนัดกลางคืน สวนหย่อม — เติมพื้นที่ว่างให้มีรายละเอียด
import { BL } from "./blocks.js";
import { tree, palm } from "./structures.js";
import { autoLamp, ambient } from "./night.js";

const UMB = ["red", "orange", "blue", "green", "yellow", "white"];

// รถเข็นขายอาหาร + ร่มกันแดด + เก้าอี้พลาสติก + ไฟห้อย
export function foodStall(B, x, z, r) {
  const k = r.int(0, 3);
  const cook = [BL.smoker, BL.cauldron, BL.campfire, BL.barrel][k];
  B.set(x, 0, z, BL.iron);
  B.set(x + 1, 0, z, cook);
  B.set(x, 1, z, BL.pane);
  B.fill(x, 0, z + 1, x, 2, z + 1, BL.fence); // เสาร่ม
  B.fill(x - 1, 3, z, x + 1, 3, z + 2, BL.wool(r.pick(UMB))); // ร่ม
  B.set(x + 1, 2, z + 1, BL.hangLantern);
  B.set(x - 1, 0, z + 2, BL.stairs("smooth_quartz", r.int(0, 3))); // เก้าอี้
  B.set(x + 1, 0, z + 2, BL.fence); B.set(x + 1, 1, z + 2, BL.carpet(r.pick(["red", "blue", "white"]))); // โต๊ะ
}

// ป้ายรถเมล์: หลังคา + ม้านั่ง + ป้ายเรืองแสงตอนกลางคืน
export function busStop(B, x, z, alongX) {
  const dx = alongX ? 1 : 0, dz = alongX ? 0 : 1;
  for (let i = -2; i <= 2; i++) {
    B.set(x + dx * i, 3, z + dz * i, BL.slab("smooth_stone"));
    B.set(x + dx * i, 0, z + dz * i, i === -2 || i === 2 ? BL.ironBars : BL.stairs("smooth_quartz", alongX ? 2 : 1));
  }
  B.fill(x - dx * 2, 1, z - dz * 2, x - dx * 2, 2, z - dz * 2, BL.ironBars);
  B.fill(x + dx * 2, 1, z + dz * 2, x + dx * 2, 2, z + dz * 2, BL.ironBars);
  B.set(x + dx * 3, 0, z + dz * 3, BL.ironBars);
  B.set(x + dx * 3, 1, z + dz * 3, BL.conc("blue"));
  autoLamp(B, x + dx * 3, 2, z + dz * 3); // ไฟป้าย ติดเองตอนค่ำ
}

// ตลาดนัดกลางคืน: แผงเต็มลาน ทางเดิน ไฟห้อยเป็นแนว
export function nightMarket(B, x1, z1, x2, z2, r) {
  B.fill(x1, -1, z1, x2, -1, z2, BL.tile);
  for (let z = z1 + 1; z <= z2 - 2; z += 4) {
    for (let x = x1 + 1; x <= x2 - 2; x += 3) {
      const col = r.pick(UMB);
      B.fill(x, 3, z, x + 1, 3, z + 1, BL.wool(col));
      B.set(x, 0, z, r.pick([BL.barrel, BL.chest, BL.melon, BL.pumpkin, BL.hay, BL.cauldron, BL.smoker, BL.craft]));
      B.set(x + 1, 0, z, BL.planks);
      B.fill(x, 0, z + 1, x, 2, z + 1, BL.fence);
      B.set(x + 1, 2, z + 1, BL.hangLantern);
    }
  }
  ambient(B, x1 + 2, z1 + 2, x2 - 2, z2 - 2, 2, 6, 9);
}

// สวนหย่อม: ทางเดิน ม้านั่ง น้ำพุ เครื่องเล่นเด็ก ต้นไม้
export function pocketPark(B, x1, z1, x2, z2, r) {
  const cx = (x1 + x2) >> 1, cz = (z1 + z2) >> 1;
  B.fill(cx - 1, -1, z1, cx + 1, -1, z2, BL.sidewalk);
  B.fill(x1, -1, cz - 1, x2, -1, cz + 1, BL.sidewalk);
  B.fill(cx - 2, -1, cz - 2, cx + 2, -1, cz + 2, BL.sidewalk);
  B.set(cx, 0, cz, BL.stoneBrick);
  B.set(cx, 1, cz, BL.water);
  for (const [dx, dz] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) B.set(cx + dx, 0, cz + dz, BL.stairs("oak", dx > 0 ? 1 : dx < 0 ? 0 : dz > 0 ? 3 : 2));
  // เครื่องเล่น: สไลเดอร์ + ชิงช้า
  B.fill(x1 + 2, 0, z1 + 2, x1 + 2, 2, z1 + 2, BL.ladder(2));
  B.fill(x1 + 2, 3, z1 + 2, x1 + 2, 3, z1 + 3, BL.conc("yellow"));
  B.set(x1 + 2, 2, z1 + 4, BL.slab("smooth_stone"));
  B.set(x1 + 2, 1, z1 + 5, BL.slab("smooth_stone"));
  B.fill(x2 - 4, 0, z1 + 2, x2 - 4, 3, z1 + 2, BL.fence); B.fill(x2 - 2, 0, z1 + 2, x2 - 2, 3, z1 + 2, BL.fence);
  B.fill(x2 - 4, 4, z1 + 2, x2 - 2, 4, z1 + 2, BL.fence); B.set(x2 - 3, 2, z1 + 2, BL.ironChain || BL.chainY); B.set(x2 - 3, 1, z1 + 2, BL.carpet("red"));
  for (const [tx, tz] of [[x1 + 2, z2 - 2], [x2 - 2, z2 - 2], [cx - 5, cz + 5], [cx + 5, cz - 5]]) (r() < 0.5 ? palm : tree)(B, tx, tz, r.int(5, 7));
  autoLamp(B, cx + 3, 3, cz + 3); B.fill(cx + 3, 0, cz + 3, cx + 3, 2, cz + 3, BL.fence);
  autoLamp(B, cx - 3, 3, cz - 3); B.fill(cx - 3, 0, cz - 3, cx - 3, 2, cz - 3, BL.fence);
}
