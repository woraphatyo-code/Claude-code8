// รายละเอียดเพิ่มเติม: วัดหลายแบบ, การตกแต่งภายในตึก, ห้างสรรพสินค้า
import { BL, S } from "./blocks.js";
import { thaiRoof, chedi, prang, buddha, tree, palm, sala } from "./structures.js";
import { rng } from "./builder.js";
import { autoDoor, ambient, floodlights } from "./night.js";

const stairs = (d) => S("oak_stairs", { weirdo_direction: d, upside_down_bit: false });
const qStairs = (d) => S("quartz_stairs", { weirdo_direction: d, upside_down_bit: false });
const COLORS = ["red", "blue", "green", "yellow", "orange", "purple", "pink", "cyan", "lime", "magenta", "white", "black", "light_blue", "brown"];

// ================================================================
//                         วัด 7 แบบ
// ================================================================
const ROOFS = [
  { main: BL.orangeT, edge: BL.greenT },
  { main: BL.redT, edge: BL.greenT },
  { main: BL.conc("orange"), edge: BL.conc("blue") },
  { main: BL.terra("blue"), edge: BL.yellowT },
  { main: BL.conc("red"), edge: BL.conc("yellow") },
  { main: BL.conc("green"), edge: BL.conc("orange") },
  { main: BL.terra("light_blue"), edge: BL.gold },
];
const WALLS = [BL.white, BL.sQuartz, BL.sandstone, BL.whiteT, BL.conc("yellow"), BL.quartz];

// โบสถ์/วิหารพร้อมตกแต่งภายในเต็ม
// axis: แนวยาว, door: ปลายด้านที่เป็นประตู (+1 หรือ -1)
export function hall(B, cx, cz, w, l, axis, o = {}) {
  const hw = w >> 1, hl = l >> 1;
  const AX = axis === "x";
  const X = (a, b) => (AX ? cx + a : cx + b); // a = ตามแนวยาว, b = ตามแนวขวาง
  const Z = (a, b) => (AX ? cz + b : cz + a);
  const box = (a1, y1, b1, a2, y2, b2, k) => B.fill(X(a1, b1), y1, Z(a1, b1), X(a2, b2), y2, Z(a2, b2), k);
  // ไฟส่องโบสถ์/วิหารตอนกลางคืน
  if (!o.y0) floodlights(B, Math.min(X(-hl, -hw), X(hl, hw)), Math.min(Z(-hl, -hw), Z(hl, hw)), Math.max(X(-hl, -hw), X(hl, hw)), Math.max(Z(-hl, -hw), Z(hl, hw)), 4);
  const door = o.door || 1;
  const h = o.h || 7;
  const wall = o.wall || BL.white;
  const roof = o.roof || ROOFS[0];
  const base = o.base ?? 1; // ความสูงฐาน
  // ฐานไพที + บันไดหน้า
  box(-hl - 2, -1, -hw - 2, hl + 2, base - 1, hw + 2, BL.sQuartz);
  box(door * (hl + 3), -1, -2, door * (hl + 2 + base), base - 2, 2, BL.sQuartz);
  // บันไดนาค
  box(door * (hl + 3), base - 1, -3, door * (hl + 2 + base), base, -3, o.naga || BL.conc("green"));
  box(door * (hl + 3), base - 1, 3, door * (hl + 2 + base), base, 3, o.naga || BL.conc("green"));
  box(door * (hl + 2 + base), base + 1, -3, door * (hl + 2 + base), base + 2, -3, BL.gold);
  box(door * (hl + 2 + base), base + 1, 3, door * (hl + 2 + base), base + 2, 3, BL.gold);
  // ผนัง
  box(-hl, base, -hw, hl, base + h, hw, wall);
  box(-hl + 1, base, -hw + 1, hl - 1, base + h, hw - 1, BL.air);
  // พื้น: ทางเดินแดงกลาง + เสื่อกราบ
  box(-hl + 1, base - 1, -hw + 1, hl - 1, base - 1, hw - 1, o.floor || BL.sQuartz);
  box(-hl + 4, base, -1, hl - 1, base, 1, BL.carpet("red"));
  for (let a = -hl + 6; a < hl - 1; a += 2) {
    box(a, base, -hw + 2, a, base, -3, BL.carpet(o.mat || "yellow"));
    box(a, base, 3, a, base, hw - 2, BL.carpet(o.mat || "yellow"));
  }
  // เสาภายใน 2 แถว (หัวเสาบัว)
  for (let a = -hl + 3; a <= hl - 2; a += 3) {
    for (const b of [-hw + 2, hw - 2]) {
      box(a, base, b, a, base + h - 2, b, o.col || BL.conc("red"));
      box(a, base + h - 1, b, a, base + h - 1, b, BL.gold);
    }
  }
  // จิตรกรรมฝาผนัง (แถบสี)
  const mural = [BL.terra("red"), BL.terra("blue"), BL.terra("yellow"), BL.terra("green"), BL.terra("orange")];
  for (let a = -hl + 1; a <= hl - 1; a += 2) {
    const k = mural[(a + 100) % mural.length];
    box(a, base + h - 3, -hw, a + 1, base + h - 1, -hw, k);
    box(a, base + h - 3, hw, a + 1, base + h - 1, hw, mural[(a + 102) % mural.length]);
  }
  // หน้าต่างบานทอง + ประตูไม้
  for (let a = -hl + 2; a <= hl - 2; a += 3) {
    box(a, base + 1, -hw, a, base + 3, -hw, BL.gold);
    box(a, base + 1, hw, a, base + 3, hw, BL.gold);
    box(a, base + 2, -hw, a, base + 2, -hw, BL.darkPlanks);
    box(a, base + 2, hw, a, base + 2, hw, BL.darkPlanks);
  }
  box(door * hl, base, -1, door * hl, base + 3, 1, BL.air);
  box(door * hl, base + 4, -2, door * hl, base + 5, 2, BL.gold); // ซุ้มประตู
  // ฐานชุกชี + พระประธาน + พระอัครสาวก
  const back = -door * (hl - 3);
  box(back - 1, base, -hw + 2, back + 1, base, hw - 2, BL.gold);
  const s = o.scale || (w >= 13 ? 2 : 1);
  const [bx, bz] = [X(back, 0), Z(back, 0)];
  shiftBuddha(B, bx, bz, base, o.buddha || BL.gold, s);
  for (const b of [-hw + 2, hw - 2]) B.fill(X(back + door, b), base + 1, Z(back + door, b), X(back + door, b), base + 2, Z(back + door, b), BL.gold);
  // โต๊ะหมู่บูชา เทียน แจกัน ตู้บริจาค
  const t = back + door * (2 + s);
  box(t, base, -2, t, base, 2, BL.darkPlanks);
  box(t, base + 1, -2, t, base + 1, -2, BL.candle);
  box(t, base + 1, 2, t, base + 1, 2, BL.candle);
  box(t, base + 1, 0, t, base + 1, 0, BL.pot);
  box(t + door * 2, base, hw - 2, t + door * 2, base, hw - 2, BL.barrel);
  // อาสนะสงฆ์
  box(back + door * 2, base, -hw + 2, back + door * 6, base, -hw + 2, BL.carpet("white"));
  // โคมไฟระย้า
  for (let a = -hl + 4; a < hl - 2; a += 6) box(a, base + h - 1, 0, a, base + h - 1, 0, BL.lantern);
  // หลังคาซ้อนชั้น
  const tiers = o.tiers || 2;
  let ry = base + h - 1;
  for (let i = 0; i < tiers; i++) {
    const sa = i * 3, sb = i;
    const nb = hw + 2 - sb;
    if (nb < 2) break;
    const top = thaiRoof(B, axis, X(-hl - 2 + sa, -nb), Z(-hl - 2 + sa, -nb), X(hl + 2 - sa, nb), Z(hl + 2 - sa, nb), ry + i * 3, roof);
    if (i === tiers - 1) ry = top;
  }
  // หน้าบันทอง
  for (const e of [-1, 1]) box(e * (hl + 2), base + h, -2, e * (hl + 2), base + h + 3, 2, BL.gold);
  // ใบเสมา 8 ทิศ (เฉพาะโบสถ์)
  if (o.sema !== false) {
    for (const [a, b] of [[-hl - 4, -hw - 4], [hl + 4, -hw - 4], [-hl - 4, hw + 4], [hl + 4, hw + 4], [0, -hw - 4], [0, hw + 4], [-hl - 4, 0], [hl + 4, 0]]) {
      box(a, 0, b, a, 0, b, BL.sQuartz);
      box(a, 1, b, a, 1, b, BL.gold);
    }
  }
}

function shiftBuddha(B, x, z, base, mat, s) {
  // buddha() วางที่ y=1 เสมอ → เลื่อนตามฐาน
  if (base === 1) return buddha(B, x, z, mat, s);
  const fake = { fill: (a, y1, c, d, y2, e, k) => B.fill(a, y1 + base - 1, c, d, y2 + base - 1, e, k), set: (a, y, c, k) => B.set(a, y + base - 1, c, k) };
  buddha(fake, x, z, mat, s);
}

function compoundWall(B, x1, z1, x2, z2, r, gateSides) {
  const style = r.int(0, 2);
  if (style === 0) {
    B.walls(x1, 0, z1, x2, 2, z2, BL.white);
    B.walls(x1, 3, z1, x2, 3, z2, r.pick([BL.orangeT, BL.redT, BL.terra("blue")]));
    for (let x = x1; x <= x2; x += 4) { B.set(x, 4, z1, BL.white); B.set(x, 4, z2, BL.white); }
    for (let z = z1; z <= z2; z += 4) { B.set(x1, 4, z, BL.white); B.set(x2, 4, z, BL.white); }
  } else if (style === 1) {
    B.walls(x1, 0, z1, x2, 1, z2, BL.sQuartz);
    B.walls(x1, 2, z1, x2, 2, z2, BL.ironBars);
  } else {
    B.walls(x1, 0, z1, x2, 3, z2, BL.conc("yellow"));
    for (let x = x1 + 2; x < x2; x += 5) { B.set(x, 2, z1, BL.lantern); B.set(x, 2, z2, BL.lantern); }
  }
  const cx = (x1 + x2) >> 1, cz = (z1 + z2) >> 1;
  for (const s of gateSides) {
    // ซุ้มประตูทรงไทย
    if (s === "N" || s === "S") {
      const z = s === "N" ? z1 : z2;
      B.fill(cx - 2, 0, z, cx + 2, 5, z, BL.air);
      B.fill(cx - 3, 0, z, cx - 3, 6, z, BL.white); B.fill(cx + 3, 0, z, cx + 3, 6, z, BL.white);
      B.fill(cx - 3, 7, z, cx + 3, 7, z, BL.gold);
      B.fill(cx - 2, 8, z, cx + 2, 8, z, BL.orangeT);
      B.fill(cx - 1, 9, z, cx + 1, 9, z, BL.orangeT);
      B.set(cx, 10, z, BL.gold);
    } else {
      const x = s === "W" ? x1 : x2;
      B.fill(x, 0, cz - 2, x, 5, cz + 2, BL.air);
      B.fill(x, 0, cz - 3, x, 6, cz - 3, BL.white); B.fill(x, 0, cz + 3, x, 6, cz + 3, BL.white);
      B.fill(x, 7, cz - 3, x, 7, cz + 3, BL.gold);
      B.fill(x, 8, cz - 2, x, 8, cz + 2, BL.orangeT);
      B.set(x, 9, cz, BL.gold);
    }
  }
}

function belfry(B, x, z, roof) {
  // หอระฆัง
  B.fill(x - 2, -1, z - 2, x + 2, 3, z + 2, BL.white);
  B.fill(x - 1, 0, z - 1, x + 1, 3, z + 1, BL.air);
  B.fill(x - 1, 0, z + 2, x + 1, 1, z + 2, BL.air);
  B.set(x, 0, z - 1, BL.ladder(3));
  B.fill(x, 1, z - 1, x, 3, z - 1, BL.ladder(3));
  for (const [a, b] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) B.fill(x + a, 4, z + b, x + a, 7, z + b, BL.white);
  B.fill(x - 1, 4, z - 1, x + 1, 4, z + 1, BL.planks);
  B.set(x, 6, z, BL.bell);
  thaiRoof(B, "x", x - 3, z - 3, x + 3, z + 3, 8, roof);
}

function kuti(B, x, z, axisX) {
  // กุฏิสงฆ์ ไม้ใต้ถุนสูง มีตกแต่งภายใน
  const [w, d] = axisX ? [7, 5] : [5, 7];
  const x2 = x + w - 1, z2 = z + d - 1;
  for (const [a, b] of [[x, z], [x2, z], [x, z2], [x2, z2]]) B.fill(a, 0, b, a, 1, b, BL.log);
  B.fill(x, 2, z, x2, 2, z2, BL.teak);
  B.walls(x, 3, z, x2, 5, z2, BL.teak);
  B.fill(x + 1, 3, z, x + 1, 4, z, BL.air);
  B.set(x + 1, 0, z - 1, BL.planks); B.set(x + 1, 1, z - 1, BL.planks);
  B.fill(x + 2, 4, z2, x + 3, 4, z2, BL.pane);
  B.set(x2 - 1, 3, z2 - 1, BL.carpet("orange")); // ที่นอนพระ
  B.set(x2 - 1, 3, z + 1, BL.chest);
  B.set(x + 1, 3, z2 - 1, BL.lectern);
  B.set(x2 - 1, 5, (z + z2) >> 1, BL.lantern);
  thaiRoof(B, axisX ? "x" : "z", x - 1, z - 1, x2 + 1, z2 + 1, 6, { main: BL.darkPlanks, edge: BL.brownT });
}

function meru(B, x, z) {
  // เมรุ + ปล่องควัน
  B.fill(x - 4, -1, z - 4, x + 4, 0, z + 4, BL.sQuartz);
  B.fill(x - 3, 1, z - 3, x + 3, 5, z + 3, BL.white);
  B.fill(x - 2, 1, z - 3, x + 2, 4, z - 3, BL.air);
  B.fill(x - 2, 1, z - 2, x + 2, 4, z + 2, BL.air);
  B.fill(x - 1, 1, z, x + 1, 2, z + 2, BL.gold);
  B.fill(x - 3, 6, z - 3, x + 3, 6, z + 3, BL.gold);
  for (let i = 0; i < 4; i++) B.fill(x - 2 + Math.floor(i / 2), 7 + i * 2, z - 2 + Math.floor(i / 2), x + 2 - Math.floor(i / 2), 8 + i * 2, z + 2 - Math.floor(i / 2), i % 2 ? BL.gold : BL.white);
  B.fill(x, 15, z, x, 20, z, BL.gold);
  B.fill(x + 3, 0, z + 3, x + 3, 16, z + 3, BL.white); // ปล่องควัน
}

function chineseShrine(B, x1, z1, x2, z2, r) {
  // ศาลเจ้าจีน
  B.fill(x1, -1, z1, x2, -1, z2, BL.stoneBrick);
  B.fill(x1, 0, z1, x2, 0, z2, BL.air);
  B.walls(x1, 0, z1, x2, 3, z2, BL.conc("red"));
  B.walls(x1, 4, z1, x2, 4, z2, BL.conc("green"));
  const cx = (x1 + x2) >> 1;
  // ซุ้มประตูเผยโหลว
  B.fill(cx - 3, 0, z1, cx + 3, 6, z1, BL.air);
  B.fill(cx - 3, 0, z1, cx - 3, 7, z1, BL.conc("red")); B.fill(cx + 3, 0, z1, cx + 3, 7, z1, BL.conc("red"));
  B.fill(cx - 4, 8, z1 - 1, cx + 4, 8, z1 + 1, BL.conc("green"));
  B.fill(cx - 3, 9, z1, cx + 3, 9, z1, BL.terra("yellow"));
  B.set(cx - 4, 9, z1, BL.conc("red")); B.set(cx + 4, 9, z1, BL.conc("red"));
  // กระถางธูป + เตาเผากระดาษ
  B.set(cx, 0, z1 + 6, BL.cauldron);
  B.set(cx, 1, z1 + 6, BL.campfire);
  B.fill(x2 - 4, 0, z1 + 4, x2 - 2, 3, z1 + 6, BL.bricks);
  B.set(x2 - 3, 4, z1 + 5, BL.bricks);
  // อาคารหลัก
  const hz1 = z1 + 11, hz2 = z2 - 3;
  B.fill(x1 + 3, -1, hz1, x2 - 3, 0, hz2, BL.stoneBrick);
  B.fill(x1 + 4, 1, hz1 + 1, x2 - 4, 6, hz2 - 1, BL.white);
  B.fill(x1 + 5, 1, hz1 + 2, x2 - 5, 6, hz2 - 2, BL.air);
  for (let x = x1 + 4; x <= x2 - 4; x += 3) B.fill(x, 1, hz1, x, 6, hz1, BL.conc("red")); // เสาแดง
  B.fill(x1 + 5, 1, hz1 + 1, x2 - 5, 4, hz1 + 1, BL.air);
  B.fill(cx - 3, 1, hz1 + 1, cx + 3, 4, hz1 + 1, BL.air);
  // แท่นบูชา
  B.fill(cx - 4, 1, hz2 - 3, cx + 4, 2, hz2 - 2, BL.conc("red"));
  B.fill(cx - 1, 3, hz2 - 2, cx + 1, 5, hz2 - 2, BL.gold);
  B.set(cx, 6, hz2 - 2, BL.gold);
  B.set(cx - 3, 3, hz2 - 3, BL.candle); B.set(cx + 3, 3, hz2 - 3, BL.candle);
  B.fill(cx - 2, 1, hz2 - 6, cx + 2, 1, hz2 - 6, BL.darkPlanks);
  B.set(cx, 2, hz2 - 6, BL.cake);
  B.fill(x1 + 5, 1, hz1 + 3, x1 + 5, 1, hz2 - 3, BL.carpet("red"));
  // หลังคากระเบื้องเขียว ชายคางอน สันแดง
  for (let i = 0; i < 4; i++) B.fill(x1 + 2 + i, 7 + i, hz1 - 1 + i, x2 - 2 - i, 7 + i, hz2 + 1 - i, i === 3 ? BL.conc("red") : BL.terra("green"));
  B.set(x1 + 2, 8, hz1 - 1, BL.conc("red")); B.set(x2 - 2, 8, hz1 - 1, BL.conc("red"));
  B.set(x1 + 2, 8, hz2 + 1, BL.conc("red")); B.set(x2 - 2, 8, hz2 + 1, BL.conc("red"));
  B.fill(cx - 1, 11, (hz1 + hz2) >> 1, cx + 1, 11, (hz1 + hz2) >> 1, BL.gold); // ไข่มุกมังกร
  // โคมแดงห้อยเป็นแถว
  for (let x = x1 + 2; x <= x2 - 2; x += 3) {
    B.set(x, 5, z1 + 3, BL.wool("red"));
    B.set(x, 4, z1 + 3, BL.shroom);
  }
  B.fill(x1 + 1, 6, z1 + 3, x2 - 1, 6, z1 + 3, BL.chainX);
}

export function watVariant(B, x1, z1, x2, z2, r, force) {
  const roof = r.pick(ROOFS), wall = r.pick(WALLS);
  const cx = (x1 + x2) >> 1, cz = (z1 + z2) >> 1;
  const type = force ?? r.int(0, 6);
  if (type === 6) return chineseShrine(B, x1, z1, x2, z2, r);
  B.fill(x1, -1, z1, x2, -1, z2, r.pick([BL.tile, BL.sidewalk, BL.stoneBrick]));
  B.fill(x1, 0, z1, x2, 0, z2, BL.air);
  compoundWall(B, x1, z1, x2, z2, r, [r.pick(["N", "S"]), r.pick(["W", "E"])]);
  const mat = r.pick(["yellow", "red", "orange", "light_blue"]);
  const o = { roof, wall, mat, col: r.pick([BL.conc("red"), BL.white, BL.gold, BL.conc("brown")]) };
  switch (type) {
    case 0: // แบบมาตรฐาน: โบสถ์ + เจดีย์ระฆัง + หอระฆัง + ศาลา + กุฏิ
      hall(B, cx - 5, cz + 1, 9, 15, "z", { ...o, h: 6, door: 1 });
      chedi(B, x2 - 6, z1 + 6, 3, r.pick([BL.white, BL.gold]), BL.gold);
      belfry(B, x2 - 5, cz + 2, roof);
      kuti(B, x2 - 8, z2 - 7, true);
      tree(B, x1 + 3, z1 + 3, 7, BL.oakLeaves);
      break;
    case 1: // ปรางค์ขอม + วิหาร
      prang(B, cx, z1 + 9, 26, 6);
      hall(B, cx, z2 - 7, 9, 17, "x", { ...o, h: 6, door: r() < 0.5 ? 1 : -1, sema: false });
      for (const dx of [-10, 10]) chedi(B, cx + dx, z1 + 5, 1, BL.white, BL.gold);
      break;
    case 2: { // วิหารใหญ่ + เจดีย์ราย 4 มุม + ระเบียงพระพุทธรูป
      hall(B, cx, cz, 11, 19, "z", { ...o, h: 7, tiers: 3, sema: false, door: 1 });
      for (const [a, b] of [[x1 + 3, z1 + 3], [x2 - 3, z1 + 3], [x1 + 3, z2 - 3], [x2 - 3, z2 - 3]]) chedi(B, a, b, 1, r.pick([BL.white, BL.gold]), BL.gold);
      for (let z = z1 + 7; z <= z2 - 7; z += 3) {
        B.fill(x1 + 1, 0, z, x1 + 1, 0, z, BL.gold);
        B.fill(x1 + 1, 1, z, x1 + 1, 2, z, BL.gold);
        B.fill(x2 - 1, 0, z, x2 - 1, 2, z, BL.gold);
      }
      break;
    }
    case 3: { // พระพุทธรูปองค์ใหญ่กลางแจ้ง
      const s = 3;
      B.fill(cx - 8, -1, z1 + 3, cx + 8, 1, z1 + 13, BL.sQuartz);
      const lift = { fill: (a, y1, c, d, y2, e, k) => B.fill(a, y1 + 1, c, d, y2 + 1, e, k), set: (a, y, c, k) => B.set(a, y + 1, c, k) };
      buddha(lift, cx, z1 + 8, r.pick([BL.gold, BL.white, BL.terra("white")]), s);
      for (const dx of [-7, 7]) { B.set(cx + dx, 2, z1 + 13, BL.candle); B.set(cx + dx, 2, z1 + 4, BL.pot); }
      hall(B, cx, z2 - 6, 9, 15, "x", { ...o, h: 5, sema: true, door: 1 });
      meru(B, x1 + 5, z1 + 20);
      break;
    }
    case 4: { // แบบล้านนา: วิหารไม้ หลังคาซ้อน 3 ชั้น เจดีย์ทองทรงปราสาท
      hall(B, cx - 3, cz, 11, 17, "z", { ...o, wall: BL.darkPlanks, roof: { main: BL.darkPlanks, edge: BL.gold }, col: BL.conc("red"), h: 5, tiers: 3, sema: false, floor: BL.teak });
      const gx = x2 - 6, gz = z1 + 7;
      for (let i = 0; i < 6; i++) B.fill(gx - 4 + i % 3, i * 2, gz - 4 + i % 3, gx + 4 - i % 3, i * 2 + 1, gz + 4 - i % 3, BL.gold);
      for (let i = 0; i < 4; i++) B.fill(gx - 2 + Math.floor(i / 2), 12 + i * 2, gz - 2 + Math.floor(i / 2), gx + 2 - Math.floor(i / 2), 13 + i * 2, gz + 2 - Math.floor(i / 2), BL.gold);
      B.fill(gx, 20, gz, gx, 26, gz, BL.gold);
      for (const [a, b] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) { B.fill(gx + a, 0, gz + b, gx + a, 1, gz + b, BL.white); B.set(gx + a, 2, gz + b, BL.lantern); }
      kuti(B, x2 - 8, z2 - 7, true);
      break;
    }
    default: { // วัดป่า: ศาลาปฏิบัติธรรม กุฏิกลางสวน สระบัว
      B.fill(x1 + 1, -1, z1 + 1, x2 - 1, -1, z2 - 1, BL.grass);
      B.fill(cx - 5, -2, cz - 3, cx + 5, -1, cz + 3, BL.water);
      for (let i = 0; i < 6; i++) B.set(cx - 4 + i * 2, 0, cz - 2 + (i % 3), BL.lily);
      sala(B, cx, z1 + 6);
      B.fill(cx - 3, 0, z1 + 5, cx + 3, 0, z1 + 7, BL.carpet("orange"));
      kuti(B, x1 + 2, z2 - 8, false);
      kuti(B, x2 - 8, z2 - 8, false);
      for (const [a, b] of [[x1 + 4, cz], [x2 - 4, cz], [cx, z2 - 3], [x1 + 4, z1 + 4]]) tree(B, a, b, 7, r() < 0.5 ? BL.oakLeaves : BL.leaves);
      chedi(B, x2 - 5, z1 + 5, 2, BL.white, BL.gold);
    }
  }
}

// ================================================================
//                    ตกแต่งภายในตึกสูง
// ================================================================
export function lobby2(B, x1, z1, x2, z2, y, face, cx, cz, r) {
  const doorW = 2;
  if (face === "N") B.fill(cx - doorW, y, z1, cx + doorW, y + 2, z1, BL.air);
  if (face === "S") B.fill(cx - doorW, y, z2, cx + doorW, y + 2, z2, BL.air);
  if (face === "W") B.fill(x1, y, cz - doorW, x1, y + 2, cz + doorW, BL.air);
  if (face === "E") B.fill(x2, y, cz - doorW, x2, y + 2, cz + doorW, BL.air);
  // ประตูกระจก + ประตูอัตโนมัติ (แผ่นกด) ตรงกลาง
  if (face === "N" || face === "S") {
    const zz = face === "N" ? z1 : z2;
    B.fill(cx - doorW, y, zz, cx + doorW, y + 2, zz, BL.glass);
    autoDoor(B, cx - 1, y, zz, "x");
    B.fill(cx - 1, y + 2, zz, cx, y + 2, zz, BL.glass);
  } else {
    const xx = face === "W" ? x1 : x2;
    B.fill(xx, y, cz - doorW, xx, y + 2, cz + doorW, BL.glass);
    autoDoor(B, xx, y, cz - 1, "z");
  }
  B.fill(x1 + 1, y - 1, z1 + 1, x2 - 1, y - 1, z2 - 1, BL.sQuartz);
  B.fill(cx - 4, y - 1, cz - 6, cx + 4, y - 1, cz + 6, BL.terra("black")); // พรมหินแกรนิต
  // เคาน์เตอร์ รปภ./ต้อนรับ
  B.fill(cx - 3, y, cz + 4, cx + 3, y, cz + 4, BL.sQuartz);
  B.set(cx - 2, y + 1, cz + 4, BL.conc("black"));
  B.set(cx + 2, y + 1, cz + 4, BL.pot);
  B.set(cx, y, cz + 5, stairs(3));
  // โซฟารับแขก + โต๊ะกลาง
  B.fill(x1 + 2, y, cz - 2, x1 + 2, y, cz + 2, BL.wool("gray"));
  B.fill(x1 + 4, y, cz - 1, x1 + 4, y, cz + 1, BL.fence);
  B.fill(x1 + 4, y + 1, cz - 1, x1 + 4, y + 1, cz + 1, BL.carpet("white"));
  // ตู้จดหมาย + ตู้ ATM
  B.fill(x2 - 1, y, cz - 3, x2 - 1, y + 1, cz + 3, BL.barrel);
  B.fill(x2 - 1, y, z1 + 2, x2 - 1, y + 1, z1 + 2, BL.iron);
  // ประตูลิฟต์ทอง + โคมระย้า
  B.fill(cx - 1, y, cz - 3, cx + 1, y + 2, cz - 3, BL.gold);
  B.fill(cx - 1, y, cz - 3, cx - 1, y + 1, cz - 3, BL.air);
  B.fill(cx - 1, y + 3, cz + 1, cx + 1, y + 3, cz + 3, BL.seaLantern);
  for (const [a, b] of [[x1 + 1, z1 + 1], [x2 - 1, z1 + 1], [x1 + 1, z2 - 1], [x2 - 1, z2 - 1]]) {
    B.set(a, y, b, BL.pot);
    B.set(a, y + 1, b, BL.azalea);
  }
}

function sofa(B, x1, y, z1, x2, z2, d, col) {
  B.fill(x1, y, z1, x2, y, z2, stairs(d));
  B.fill(x1, y + 1, z1, x2, y + 1, z2, BL.carpet(col));
}

// ห้องชุด (คอนโด/โรงแรม) ในกรอบ ax1..ax2, az1..az2 ประตูที่ด้าน doorSide
function apartment(B, ax1, az1, ax2, az2, y, r, hotel) {
  const w = ax2 - ax1, d = az2 - az1;
  if (w < 6 || d < 6) return;
  const col = r.pick(COLORS);
  // พรม
  B.fill(ax1 + 2, y - 1, az1 + 2, ax2 - 2, y - 1, az2 - 2, r.pick([BL.planks, BL.teak, BL.sQuartz, BL.terra("white")]));
  B.fill(ax1 + 3, y, az1 + 3, ax1 + 4, y, az1 + 4, BL.carpet(col));
  // เตียงคู่
  B.set(ax2 - 1, y, az1 + 2, BL.bed(0, false)); B.set(ax2 - 1, y, az1 + 1, BL.bed(0, true));
  B.set(ax2 - 2, y, az1 + 2, BL.bed(0, false)); B.set(ax2 - 2, y, az1 + 1, BL.bed(0, true));
  B.set(ax2 - 3, y, az1 + 1, BL.oakLeavesPot || BL.pot);
  B.set(ax2 - 3, y + 1, az1 + 1, BL.lantern);
  // ตู้เสื้อผ้า
  B.fill(ax1 + 1, y, az1 + 1, ax1 + 1, y + 2, az1 + 2, BL.barrel);
  // ทีวีติดผนัง + ตู้วางทีวี
  B.fill(ax2 - 2, y + 1, az1 + 5, ax2 - 1, y + 1, az1 + 5, BL.conc("black"));
  B.set(ax2 - 1, y, az1 + 5, BL.darkPlanks);
  if (!hotel) {
    // ครัว: เตา ซิงก์ ตู้เย็น
    B.set(ax1 + 1, y, az2 - 1, BL.smoker);
    B.set(ax1 + 2, y, az2 - 1, BL.cauldron);
    B.fill(ax1 + 3, y, az2 - 1, ax1 + 3, y + 1, az2 - 1, BL.iron);
    B.set(ax1 + 4, y, az2 - 1, BL.craft);
    // โต๊ะกินข้าว + เก้าอี้
    B.set(ax1 + 3, y, az2 - 3, BL.fence); B.set(ax1 + 3, y + 1, az2 - 3, BL.carpet("white"));
    B.set(ax1 + 2, y, az2 - 3, stairs(0)); B.set(ax1 + 4, y, az2 - 3, stairs(1));
    // โซฟา
    sofa(B, ax2 - 3, y, az2 - 2, ax2 - 1, az2 - 2, 2, col);
    // เครื่องซักผ้า
    B.set(ax2 - 1, y, az2 - 4, BL.iron);
  } else {
    // โต๊ะทำงาน + มินิบาร์
    B.set(ax1 + 1, y, az2 - 2, BL.planks); B.set(ax1 + 2, y, az2 - 2, stairs(0));
    B.set(ax1 + 1, y, az2 - 1, BL.iron);
    sofa(B, ax2 - 1, y, az2 - 3, ax2 - 1, az2 - 2, 1, col);
  }
  // ห้องน้ำ (ผนังกระจกฝ้า)
  const bx = ax1 + 1, bz = az1 + 4;
  B.fill(bx, y, bz, bx + 2, y + 2, bz, BL.white);
  B.fill(bx + 2, y, bz - 1, bx + 2, y + 2, bz - 1, BL.white);
  B.set(bx + 2, y, bz - 1, BL.air);
  B.set(bx, y, bz - 1, BL.cauldron);
  B.set(bx + 1, y + 2, bz - 1, BL.seaLantern);
  // ไฟเพดาน
  B.set((ax1 + ax2) >> 1, y + 3, (az1 + az2) >> 1, BL.seaLantern);
}

export function residentialFloor(B, x1, z1, x2, z2, y, cx, cz, r, hotel) {
  // ทางเดินรอบแกนกลาง + ห้องชุด 4 มุม (หรือ 8 ห้องสำหรับตึกใหญ่)
  const big = x2 - x1 >= 30;
  B.fill(cx, y, z1 + 1, cx, y + 2, cz - 4, BL.white);
  B.fill(cx, y, cz + 4, cx, y + 2, z2 - 1, BL.white);
  B.fill(x1 + 1, y, cz, cx - 4, y + 2, cz, BL.white);
  B.fill(cx + 4, y, cz, x2 - 1, y + 2, cz, BL.white);
  B.walls(cx - 4, y, cz - 4, cx + 4, y + 2, cz + 4, BL.white);
  B.fill(cx - 3, y, cz - 3, cx + 3, y + 2, cz + 3, BL.air);
  B.fill(cx - 3, y - 1, cz - 3, cx + 3, y - 1, cz + 3, BL.carpet(hotel ? "red" : "gray"));
  B.fill(cx - 2, y, cz - 2, cx + 2, y + 2, cz + 2, BL.concrete);
  B.fill(cx - 1, y, cz - 1, cx + 1, y + 2, cz + 1, BL.air);
  B.fill(cx, y, cz - 2, cx, y + 1, cz - 2, BL.air);
  // ประตูห้อง 4 ด้าน
  for (const [a, b] of [[cx - 4, cz - 2], [cx + 4, cz - 2], [cx - 4, cz + 2], [cx + 4, cz + 2]]) B.fill(a, y, b, a, y + 1, b, BL.air);
  B.fill(cx - 4, y, cz, cx - 4, y + 1, cz, BL.air);
  const quads = [[x1 + 1, z1 + 1, cx - 1, cz - 1], [cx + 1, z1 + 1, x2 - 1, cz - 1], [x1 + 1, cz + 1, cx - 1, z2 - 1], [cx + 1, cz + 1, x2 - 1, z2 - 1]];
  for (const [a1, b1, a2, b2] of quads) {
    if (big) {
      const m = (b1 + b2) >> 1;
      B.fill(a1, y, m, a2, y + 2, m, BL.white);
      B.fill((a1 + a2) >> 1, y, m, (a1 + a2) >> 1, y + 1, m, BL.air);
      apartment(B, a1, b1, a2, m - 1, y, r, hotel);
      apartment(B, a1, m + 1, a2, b2, y, r, hotel);
    } else apartment(B, a1, b1, a2, b2, y, r, hotel);
  }
}

export function officeFloor2(B, x1, z1, x2, z2, y, cx, cz, r, k) {
  const carpet = r.pick(["gray", "blue", "light_gray", "cyan"]);
  B.fill(x1 + 1, y - 1, z1 + 1, x2 - 1, y - 1, z2 - 1, BL.terra("white"));
  B.fill(x1 + 1, y, z1 + 1, x2 - 1, y, z2 - 1, BL.carpet(carpet));
  // โต๊ะทำงาน + จอคอม + เก้าอี้
  for (let z = z1 + 3; z <= z2 - 3; z += 4) {
    if (Math.abs(z - cz) <= 4) continue;
    for (const [a, b] of [[x1 + 3, cx - 5], [cx + 5, x2 - 3]]) {
      if (b - a < 2) continue;
      B.fill(a, y, z, b, y, z, BL.planks);
      for (let x = a; x <= b; x += 2) {
        B.set(x, y + 1, z, BL.conc("black"));
        B.set(x, y, z + 1, stairs(2));
      }
    }
  }
  // ห้องประชุมกระจก
  const mx1 = x1 + 1, mz1 = cz - 3, mx2 = x1 + 8, mz2 = cz + 3;
  B.walls(mx1, y, mz1, mx2, y + 2, mz2, BL.glass);
  B.fill(mx2, y, cz, mx2, y + 1, cz, BL.air);
  B.fill(mx1 + 2, y, cz - 1, mx2 - 2, y, cz + 1, BL.darkPlanks);
  for (let x = mx1 + 2; x <= mx2 - 2; x++) { B.set(x, y, cz - 2, stairs(2)); B.set(x, y, cz + 2, stairs(3)); }
  B.fill(mx1 + 1, y + 1, mz1 + 1, mx1 + 1, y + 2, mz2 - 1, BL.white); // ไวท์บอร์ด
  // แพนทรี + ห้องน้ำ
  const px = x2 - 7;
  B.fill(px, y, cz - 3, px, y + 2, cz + 3, BL.white);
  B.fill(px, y, cz, px, y + 1, cz, BL.air);
  B.fill(x2 - 1, y, cz - 3, x2 - 1, y, cz - 1, BL.sQuartz);
  B.set(x2 - 1, y + 1, cz - 2, BL.cauldron);
  B.fill(x2 - 1, y, cz + 1, x2 - 1, y + 1, cz + 1, BL.iron);
  B.set(x2 - 3, y, cz + 2, BL.fence); B.set(x2 - 3, y + 1, cz + 2, BL.cake);
  // ต้นไม้ ตู้เอกสาร เครื่องพิมพ์
  for (const [a, b] of [[x1 + 1, z1 + 1], [x2 - 1, z1 + 1], [x1 + 1, z2 - 1], [x2 - 1, z2 - 1]]) { B.set(a, y, b, BL.pot); B.set(a, y + 1, b, BL.azalea); }
  B.fill(cx + 3, y, z1 + 1, cx + 5, y + 1, z1 + 1, BL.bookshelf);
  B.set(cx - 3, y, z2 - 1, BL.dropper);
  if (k % 10 === 5) {
    // ชั้นห้องเซิร์ฟเวอร์
    for (let z = z1 + 2; z < z2 - 1; z += 3) B.fill(cx + 5, y, z, x2 - 8, y + 2, z, BL.conc("black"));
  }
}

// ================================================================
//                     ห้างสรรพสินค้า
// ================================================================
const SHOPS = ["fashion", "tech", "food", "book", "gold", "beauty", "toy", "sport", "phone", "cafe"];
function shopGoods(B, x1, z1, x2, z2, y, t) {
  switch (t) {
    case "fashion":
      for (let x = x1 + 1; x < x2; x += 2) { B.set(x, y, z2, BL.fence); B.set(x, y + 1, z2, BL.wool(COLORS[(x * 7) % COLORS.length])); }
      B.fill(x1 + 1, y, z1 + 2, x1 + 1, y + 1, z1 + 2, BL.wool("white"));
      break;
    case "tech":
      B.fill(x1 + 1, y, (z1 + z2) >> 1, x2 - 1, y, (z1 + z2) >> 1, BL.sQuartz);
      for (let x = x1 + 1; x < x2; x += 2) B.set(x, y + 1, (z1 + z2) >> 1, BL.conc("black"));
      B.fill(x1 + 1, y, z2, x2 - 1, y + 2, z2, BL.darkGlass);
      break;
    case "food":
      B.fill(x1 + 1, y, z2 - 1, x2 - 1, y, z2 - 1, BL.sQuartz);
      B.set(x1 + 1, y + 1, z2 - 1, BL.cake); B.set(x2 - 1, y, z2, BL.smoker);
      B.set(x1 + 2, y, z1 + 2, BL.fence); B.set(x1 + 2, y + 1, z1 + 2, BL.carpet("white"));
      break;
    case "book":
      B.fill(x1 + 1, y, z2, x2 - 1, y + 2, z2, BL.bookshelf);
      B.fill(x1 + 2, y, (z1 + z2) >> 1, x2 - 2, y, (z1 + z2) >> 1, BL.bookshelf);
      break;
    case "gold":
      B.fill(x1 + 1, y, z1 + 2, x2 - 1, y, z1 + 2, BL.wool("red"));
      B.fill(x1 + 1, y + 1, z1 + 2, x2 - 1, y + 1, z1 + 2, BL.glass);
      B.set(x1 + 2, y + 1, z2, BL.gold);
      break;
    case "beauty":
      B.fill(x1 + 1, y, z2, x2 - 1, y + 1, z2, BL.conc("pink"));
      B.fill(x1 + 2, y, (z1 + z2) >> 1, x2 - 2, y, (z1 + z2) >> 1, BL.sQuartz);
      break;
    case "toy":
      for (let x = x1 + 1; x < x2; x += 2) B.set(x, y, z2, BL.wool(COLORS[(x * 3) % COLORS.length]));
      B.set(x1 + 2, y, z1 + 2, BL.jukebox);
      break;
    case "sport":
      B.fill(x1 + 1, y, z2, x2 - 1, y, z2, BL.target);
      B.set(x1 + 2, y, z1 + 2, BL.hay);
      break;
    case "phone":
      B.fill(x1 + 1, y, (z1 + z2) >> 1, x2 - 1, y, (z1 + z2) >> 1, BL.white);
      for (let x = x1 + 1; x < x2; x += 2) B.set(x, y + 1, (z1 + z2) >> 1, BL.carpet("black"));
      break;
    default:
      B.fill(x1 + 1, y, z2, x2 - 1, y, z2, BL.planks);
      B.set(x1 + 1, y + 1, z2, BL.brewing);
      for (let x = x1 + 2; x < x2; x += 3) { B.set(x, y, z1 + 2, BL.fence); B.set(x, y + 1, z1 + 2, BL.carpet("brown")); }
  }
}

// ห้าง: กรอบ x1..x2, z1..z2, ชั้นละ 6 บล็อก, ตรงกลางเป็นโถงสูงทะลุทุกชั้น
export function mall(B, x1, z1, x2, z2, floors, o = {}) {
  const r = o.rnd || rng(0.37);
  const FH = 6, yTop = FH * floors;
  const glass = o.glass || BL.blueGlass, band = o.band || BL.white;
  B.fill(x1, 0, z1, x2, yTop + 2, z2, BL.air);
  B.walls(x1, 0, z1, x2, yTop - 1, z2, glass);
  for (let k = 0; k <= floors; k++) B.fill(x1, FH * k - 1, z1, x2, FH * k - 1, z2, k === 0 ? BL.sQuartz : k === floors ? BL.concrete : BL.sQuartz);
  for (let k = 1; k < floors; k++) B.walls(x1, FH * k - 1, z1, x2, FH * k, z2, band);
  for (let x = x1; x <= x2; x += 8) { B.fill(x, 0, z1, x, yTop - 1, z1, band); B.fill(x, 0, z2, x, yTop - 1, z2, band); }
  for (let z = z1; z <= z2; z += 8) { B.fill(x1, 0, z, x1, yTop - 1, z, band); B.fill(x2, 0, z, x2, yTop - 1, z, band); }
  // ทางเข้า
  const cx = (x1 + x2) >> 1, cz = (z1 + z2) >> 1;
  for (const s of o.doors || ["N", "S"]) {
    if (s === "N") B.fill(cx - 4, 0, z1, cx + 4, 3, z1, BL.air);
    if (s === "S") B.fill(cx - 4, 0, z2, cx + 4, 3, z2, BL.air);
    if (s === "W") B.fill(x1, 0, cz - 4, x1, 3, cz + 4, BL.air);
    if (s === "E") B.fill(x2, 0, cz - 4, x2, 3, cz + 4, BL.air);
  }
  // โถงกลาง (atrium)
  const ax1 = x1 + Math.max(12, Math.floor((x2 - x1) * 0.3)), ax2 = x2 - Math.max(12, Math.floor((x2 - x1) * 0.3));
  const az1 = z1 + Math.max(11, Math.floor((z2 - z1) * 0.33)), az2 = z2 - Math.max(11, Math.floor((z2 - z1) * 0.33));
  const atrium = ax2 - ax1 >= 6 && az2 - az1 >= 4;
  for (let k = 1; k <= floors; k++) {
    const y = FH * k - 1;
    if (!atrium) break;
    if (k < floors) {
      B.fill(ax1, y, az1, ax2, y, az2, BL.air);
      B.walls(ax1 - 1, y + 1, az1 - 1, ax2 + 1, y + 1, az2 + 1, BL.pane);
    } else {
      B.fill(ax1, y, az1, ax2, y, az2, BL.glass); // หลังคากระจก
    }
  }
  if (atrium) {
    // น้ำพุ + ต้นไม้ใหญ่กลางโถง
    B.fill(ax1 + 2, -1, az1 + 1, ax2 - 2, -1, az2 - 1, BL.water);
    B.walls(ax1 + 1, 0, az1, ax2 - 1, 0, az2, BL.sQuartz);
    B.fill(cx, 0, (az1 + az2) >> 1, cx, 8, (az1 + az2) >> 1, BL.log);
    B.fill(cx - 3, 9, ((az1 + az2) >> 1) - 2, cx + 3, 10, ((az1 + az2) >> 1) + 2, BL.leaves);
    // บันไดเลื่อน
    for (let k = 0; k < floors - 1; k++) {
      const y0 = FH * k, ez = (k % 2 ? az1 : az2) + (k % 2 ? -3 : 3);
      for (let i = 0; i < FH; i++) {
        const x = (k % 2 ? ax2 - FH : ax1) + i;
        B.fill(x, y0 + i, ez - 1, x, y0 + i, ez, qStairs(0));
        B.fill(x, y0 + i + 1, ez - 2, x, y0 + i + 1, ez - 2, BL.pane);
        B.fill(x, y0 + i + 1, ez + 1, x, y0 + i + 1, ez + 1, BL.pane);
        B.fill(x, y0 + i + 1, ez - 1, x, y0 + i + 3, ez, BL.air);
      }
    }
    // ห้อยป้ายโฆษณา
    for (let k = 1; k < floors; k++) B.fill(ax1, FH * k + 3, az1 - 1, ax1 + 3, FH * k + 4, az1 - 1, BL.conc(r.pick(COLORS)));
  }
  // ร้านค้ารอบโถง: แถวเหนือและใต้ (ร้านกว้าง 8 ลึกจนถึงทางเดิน)
  const corrN = (atrium ? az1 : cz) - 5, corrS = (atrium ? az2 : cz) + 5;
  for (let k = 0; k < floors; k++) {
    const y = FH * k;
    const last = k === floors - 1 && floors >= 3;
    if (last && o.cinema !== false) {
      cinema(B, x1 + 2, z1 + 2, Math.min(x2 - 2, x1 + 40), corrN, y);
      foodCourt(B, x1 + 2, corrS, x2 - 2, z2 - 2, y, r);
      continue;
    }
    for (const [sz1, sz2, front] of [[z1 + 1, corrN, corrN], [corrS, z2 - 1, corrS]]) {
      if (sz2 - sz1 < 4) continue;
      for (let x = x1 + 1; x + 7 <= x2 - 1; x += 8) {
        const t = r.pick(SHOPS);
        B.fill(x, y, sz1, x, y + 4, sz2, BL.white);
        B.fill(x + 1, y, front, x + 7, y + 3, front, BL.glass);
        B.fill(x + 3, y, front, x + 5, y + 2, front, BL.air);
        B.fill(x + 1, y + 4, front, x + 7, y + 4, front, BL.conc(r.pick(COLORS)));
        B.fill(x + 2, y + 4, front + (front === corrN ? -2 : 2), x + 6, y + 4, front + (front === corrN ? -2 : 2), BL.seaLantern);
        const [g1, g2] = front === corrN ? [sz1, front - 1] : [front + 1, sz2];
        shopGoods(B, x + 1, Math.min(g1, g2), x + 7, Math.max(g1, g2), y, t);
      }
    }
    // ไฟทางเดิน + ม้านั่ง
    for (let x = x1 + 4; x < x2 - 2; x += 10) {
      B.set(x, y + 4, corrN + 2, BL.seaLantern);
      B.set(x, y + 4, corrS - 2, BL.seaLantern);
      B.set(x, y, corrN + 1, stairs(3));
    }
  }
  // บันไดหนีไฟ + ป้ายชื่อบนหลังคา
  B.fill(x2 - 2, 0, z1 + 1, x2 - 2, yTop, z1 + 1, BL.ladder(4));
  for (let k = 1; k <= floors; k++) B.set(x2 - 2, FH * k - 1, z1 + 1, BL.ladder(4));
  if (o.sign) B.fill(cx - 10, yTop, z1, cx + 10, yTop + 3, z1, o.sign);
}

function cinema(B, x1, z1, x2, z2, y) {
  if (x2 - x1 < 10 || z2 - z1 < 8) return;
  B.walls(x1, y, z1, x2, y + 4, z2, BL.conc("black"));
  B.fill(x1 + 1, y, z1 + 1, x2 - 1, y + 4, z2 - 1, BL.air);
  B.fill(x1 + 1, y - 1, z1 + 1, x2 - 1, y - 1, z2 - 1, BL.carpet("red"));
  B.fill(x1 + 2, y + 1, z1 + 1, x2 - 2, y + 4, z1 + 1, BL.white); // จอ
  for (let z = z1 + 4; z < z2 - 1; z += 2) B.fill(x1 + 2, y, z, x2 - 2, y, z, BL.wool("red"));
  B.fill(((x1 + x2) >> 1) - 1, y, z2, ((x1 + x2) >> 1) + 1, y + 2, z2, BL.air);
  B.set((x1 + x2) >> 1, y + 4, z2 - 1, BL.seaLantern); // เครื่องฉาย
}

function foodCourt(B, x1, z1, x2, z2, y, r) {
  for (let x = x1 + 2; x < x2 - 2; x += 5) {
    for (let z = z1 + 3; z < z2 - 2; z += 4) {
      B.set(x, y, z, BL.fence); B.set(x, y + 1, z, BL.carpet("white"));
      B.set(x - 1, y, z, stairs(0)); B.set(x + 1, y, z, stairs(1));
    }
  }
  for (let x = x1 + 1; x < x2 - 6; x += 7) {
    B.fill(x, y, z2 - 1, x + 5, y, z2 - 1, BL.sQuartz);
    B.set(x + 1, y + 1, z2 - 1, BL.smoker);
    B.set(x + 3, y + 1, z2 - 1, BL.cauldron);
    B.fill(x, y + 3, z2, x + 5, y + 3, z2, BL.conc(r.pick(COLORS)));
  }
}

// ================================================================
//              บ้านหลายแบบ (หมู่บ้าน/บ้านเดี่ยว)
// ================================================================
const HOUSE_WALL = [BL.white, BL.conc("light_gray"), BL.terra("white"), BL.sandstone, BL.conc("yellow"), BL.terra("light_gray"), BL.bricks, BL.conc("light_blue")];
const HOUSE_ROOF = [BL.redT, BL.orangeT, BL.terra("gray"), BL.terra("blue"), BL.darkPlanks, BL.terra("brown"), BL.conc("gray"), BL.terra("green")];

function hipRoof(B, x1, z1, x2, z2, y, k) {
  let i = 0;
  while (x1 + i <= x2 - i && z1 + i <= z2 - i) {
    B.fill(x1 + i, y + i, z1 + i, x2 - i, y + i, z2 - i, k);
    i++;
  }
}

// บ้านเดี่ยว 2 ชั้นสมัยใหม่ (แปลงประมาณ 14x14) หน้าบ้านหันทิศเหนือ (z1)
export function modernHouse(B, x1, z1, x2, z2, r) {
  const wall = r.pick(HOUSE_WALL), roof = r.pick(HOUSE_ROOF);
  B.fill(x1, -1, z1, x2, -1, z2, BL.grass);
  B.fill(x1, 0, z1, x2, 8, z2, BL.air);
  // รั้ว + ประตูรั้ว + ลานจอดรถ
  B.walls(x1, 0, z1, x2, 1, z2, r.pick([BL.ironBars, BL.white, BL.fence]));
  B.fill(x1 + 1, 0, z1, x1 + 4, 1, z1, BL.air);
  B.fill(x1 + 1, -1, z1 + 1, x1 + 4, -1, z1 + 5, BL.tile);
  B.fill(x1 + 1, 3, z1 + 1, x1 + 4, 3, z1 + 5, BL.conc("gray")); // หลังคาโรงรถ
  B.fill(x1 + 1, 0, z1 + 5, x1 + 1, 2, z1 + 5, BL.ironBars);
  const hx1 = x1 + 5, hz1 = z1 + 3, hx2 = x2 - 1, hz2 = z2 - 2;
  if (hx2 - hx1 < 6) return;
  B.fill(hx1, -1, hz1, hx2, -1, hz2, BL.planks);
  B.walls(hx1, 0, hz1, hx2, 7, hz2, wall);
  B.fill(hx1, 4, hz1, hx2, 4, hz2, BL.white);
  // หน้าต่างบานใหญ่ + ประตู + ระเบียงชั้น 2
  B.fill(hx1 + 1, 1, hz1, hx2 - 3, 2, hz1, BL.glass);
  B.fill(hx2 - 2, 0, hz1, hx2 - 2, 1, hz1, BL.air);
  B.fill(hx1 + 1, 5, hz1, hx2 - 1, 6, hz1, BL.glass);
  B.fill(hx1 + 1, 4, hz1 - 1, hx2 - 1, 4, hz1 - 1, BL.white);
  B.fill(hx1 + 1, 5, hz1 - 1, hx2 - 1, 5, hz1 - 1, BL.pane);
  B.fill(hx1, 1, hz1 + 3, hx1, 2, hz1 + 4, BL.glass);
  B.fill(hx2, 5, hz1 + 2, hx2, 6, hz1 + 3, BL.glass);
  // ชั้นล่าง: รับแขก ทีวี ครัว โต๊ะกินข้าว
  sofa(B, hx1 + 1, 0, hz1 + 3, hx1 + 1, hz1 + 4, 0, r.pick(COLORS));
  B.fill(hx1 + 3, 1, hz1 + 3, hx1 + 3, 1, hz1 + 4, BL.conc("black"));
  B.set(hx2 - 1, 0, hz2 - 1, BL.smoker); B.set(hx2 - 2, 0, hz2 - 1, BL.cauldron);
  B.fill(hx2 - 3, 0, hz2 - 1, hx2 - 3, 1, hz2 - 1, BL.iron);
  B.set(hx1 + 2, 0, hz2 - 2, BL.fence); B.set(hx1 + 2, 1, hz2 - 2, BL.carpet("white"));
  B.set(hx1 + 1, 0, hz2 - 2, stairs(0)); B.set(hx1 + 3, 0, hz2 - 2, stairs(1));
  B.set((hx1 + hx2) >> 1, 3, (hz1 + hz2) >> 1, BL.seaLantern);
  // บันไดขึ้นชั้น 2
  B.fill(hx2 - 1, 0, hz1 + 1, hx2 - 1, 4, hz1 + 1, BL.ladder(2));
  // ชั้นบน: ห้องนอน ห้องน้ำ โต๊ะเขียนหนังสือ
  B.set(hx1 + 1, 5, hz2 - 2, BL.bed(0, false)); B.set(hx1 + 1, 5, hz2 - 1, BL.bed(0, true));
  B.set(hx1 + 2, 5, hz2 - 2, BL.bed(0, false)); B.set(hx1 + 2, 5, hz2 - 1, BL.bed(0, true));
  B.fill(hx1 + 4, 5, hz2 - 1, hx1 + 4, 6, hz2 - 1, BL.barrel);
  B.set(hx2 - 1, 5, hz2 - 1, BL.cauldron); B.fill(hx2 - 3, 5, hz2 - 3, hx2 - 1, 7, hz2 - 3, BL.white);
  B.set(hx2 - 2, 5, hz2 - 3, BL.air); B.set(hx2 - 2, 6, hz2 - 3, BL.air);
  B.set(hx1 + 1, 5, hz1 + 1, BL.planks); B.set(hx1 + 1, 6, hz1 + 1, BL.lantern);
  B.set((hx1 + hx2) >> 1, 7, (hz1 + hz2) >> 1, BL.seaLantern);
  // หลังคา: ปั้นหยาหรือแบน
  if (r() < 0.65) hipRoof(B, hx1 - 1, hz1 - 1, hx2 + 1, hz2 + 1, 8, roof);
  else { B.fill(hx1, 8, hz1, hx2, 8, hz2, BL.concrete); B.walls(hx1, 9, hz1, hx2, 9, hz2, wall); B.set(hx2 - 1, 9, hz2 - 1, BL.iron); }
  // แอร์ ถังน้ำ สวน ศาลพระภูมิ
  B.set(hx2 + 1, 5, hz2 - 1, BL.sQuartz);
  B.fill(x2 - 1, 0, z1 + 1, x2 - 1, 2, z1 + 1, BL.white); B.set(x2 - 1, 3, z1 + 1, BL.gold);
  if (r() < 0.7) B.fill(x1 + 1, 0, z2 - 1, x1 + 3, 0, z2 - 1, BL.azalea);
  if (r() < 0.5) B.fill(x1 + 1, 0, z1 + 7, x1 + 1, 2, z1 + 7, BL.iron); // ถังเก็บน้ำ
}

// ทาวน์เฮาส์ 3 ชั้น เรียงกัน (แปลงประมาณ 14x29)
export function townhouses(B, x1, z1, x2, z2, r) {
  B.fill(x1, -1, z1, x2, -1, z2, BL.tile);
  B.fill(x1, 0, z1, x2, 12, z2, BL.air);
  const wall = r.pick(HOUSE_WALL), roof = r.pick(HOUSE_ROOF);
  const W = 5;
  for (let z = z1; z + W <= z2 + 1; z += W) {
    const ax1 = x1 + 3, ax2 = x2 - 1, az1 = z, az2 = z + W - 1;
    B.walls(ax1, 0, az1, ax2, 11, az2, wall);
    for (const y of [3, 7]) B.fill(ax1, y, az1, ax2, y, az2, BL.concrete);
    for (const y of [1, 5, 9]) B.fill(ax1, y, az1 + 1, ax1, y + 1, az2 - 1, BL.glass);
    B.fill(ax1, 0, az1 + 1, ax1, 1, az1 + 1, BL.air);
    B.fill(ax1 - 1, 4, az1 + 1, ax1 - 1, 4, az2 - 1, BL.ironBars); // ระเบียง
    B.fill(ax1 - 2, -1, az1 + 1, ax1 - 1, -1, az2 - 1, BL.sidewalk);
    B.fill(ax2 - 1, 0, az2 - 1, ax2 - 1, 11, az2 - 1, BL.ladder(4));
    // ห้องแต่ละชั้น
    sofa(B, ax1 + 2, 0, az2 - 1, ax1 + 3, az2 - 1, 2, r.pick(COLORS));
    B.set(ax1 + 5, 0, az1 + 1, BL.smoker); B.set(ax1 + 6, 0, az1 + 1, BL.cauldron);
    B.set(ax1 + 2, 4, az1 + 1, BL.bed(2, false)); B.set(ax1 + 2, 4, az1 + 2, BL.bed(2, true));
    B.set(ax1 + 4, 4, az2 - 1, BL.barrel);
    B.set(ax1 + 2, 8, az1 + 1, BL.bed(2, false)); B.set(ax1 + 2, 8, az1 + 2, BL.bed(2, true));
    B.set(ax1 + 4, 8, az2 - 1, BL.planks); B.set(ax1 + 4, 9, az2 - 1, BL.lantern);
    for (const y of [2, 6, 10]) B.set((ax1 + ax2) >> 1, y, (az1 + az2) >> 1, BL.lantern);
    hipRoof(B, ax1 - 1, az1, ax2 + 1, az2, 12, roof);
  }
}

// ชุมชนบ้าน: แบ่งแปลง 29x29 เป็นบ้านหลายแบบ
export function houseBlock(B, x1, z1, x2, z2, r, thaiHouse) {
  const k = r();
  if (k < 0.3) {
    townhouses(B, x1, z1, x1 + 13, z2, r);
    townhouses(B, x1 + 15, z1, x2, z2, rng(r()));
    return;
  }
  for (const [a, b] of [[0, 0], [15, 0], [0, 15], [15, 15]]) {
    const rr = rng(r());
    const t = rr();
    const px1 = x1 + a, pz1 = z1 + b, px2 = Math.min(x2, px1 + 13), pz2 = Math.min(z2, pz1 + 13);
    if (t < 0.55) modernHouse(B, px1, pz1, px2, pz2, rr);
    else if (t < 0.85) thaiHouse(B, px1, pz1, px2, pz2, rr);
    else {
      B.fill(px1, -1, pz1, px2, -1, pz2, BL.grass); // สวนผลไม้
      for (let i = 0; i < 4; i++) (rr() < 0.5 ? palm : tree)(B, px1 + 3 + (i % 2) * 7, pz1 + 3 + Math.floor(i / 2) * 7, rr.int(5, 7));
    }
  }
}
