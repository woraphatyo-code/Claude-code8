// อาคารและสิ่งก่อสร้างทั้งหมด (พิกัดแผนที่, y สัมพัทธ์ระดับพื้น)
import { BL } from "./blocks.js";
import { Frame, hash } from "./builder.js";
import { floorLight, ledRim, stairShaft, autoLamp, floodlights } from "./night.js";
import { watVariant, lobby2, residentialFloor, officeFloor2, mall, houseBlock } from "./detail.js";
import { landmark2 } from "./landmarks2.js";

const S2 = (n) => "minecraft:" + n;
const PASTEL = ["white", "light_gray", "yellow", "light_blue", "pink", "lime", "orange", "cyan"];
const SIGN = ["red", "blue", "green", "yellow", "orange", "purple", "white", "black"];

// ทิศของเตียง (Bedrock bed direction: 0=ใต้ 1=ตะวันตก 2=เหนือ 3=ตะวันออก) สำหรับ "ลึกเข้าไป" (+v)
const BED_BACK = { N: 0, S: 2, W: 3, E: 1 };

function bed(F, u, y, v) {
  // ปลายเท้าที่ v หัวเตียงที่ v+1
  const d = BED_BACK[F.face];
  F.set(u, y, v, BL.bed(d, false));
  F.set(u, y, v + 1, BL.bed(d, true));
}
function table(F, u, y, v) {
  F.set(u, y, v, BL.fence);
  F.set(u, y + 1, v, BL.carpet("white"));
}

// ====================== ตึกแถว (shophouse) ======================
// แถวตึกแถวยาว L ตามแนว u ลึก D ตามแนว v หันหน้าไปทาง face
export function shophouseRow(B, X, Z, face, L, rnd, opts = {}) {
  const F = new Frame(B, X, Z, face);
  const D = opts.depth || 12;
  const n = Math.floor((L - 1) / 5);
  if (n < 1) return;
  const W = n * 5; // u 0..W
  const floors = opts.floors || rnd.int(3, 5);
  const top = 4 * floors;
  const wallMat = rnd.pick([BL.concrete, BL.white, BL.whiteT]);

  // พื้น ผนังกั้น ผนังหลัง พื้นแต่ละชั้น
  F.fill(0, -1, 0, W, -1, D - 1, BL.tile);
  F.fill(0, 0, 0, W, top + 1, D - 1, BL.air);
  for (let k = 0; k <= n; k++) F.fill(5 * k, 0, 0, 5 * k, top, D - 1, wallMat);
  F.fill(0, 0, D - 1, W, top, D - 1, wallMat);
  for (let f = 1; f <= floors; f++) F.fill(0, 4 * f, 0, W, 4 * f, D - 1, BL.concrete);
  // กันตกบนดาดฟ้า
  F.fill(0, top + 1, 0, W, top + 1, 0, wallMat);
  F.fill(0, top + 1, D - 1, W, top + 1, D - 1, wallMat);
  F.fill(0, top + 1, 0, 0, top + 1, D - 1, wallMat);
  F.fill(W, top + 1, 0, W, top + 1, D - 1, wallMat);

  for (let k = 0; k < n; k++) {
    const u0 = 5 * k;
    const r = rnd;
    const facade = BL.conc(r.pick(PASTEL));
    const sign = BL.conc(r.pick(SIGN));
    const shopType = r.pick(["noodle", "gold", "mart", "pharmacy", "cafe", "repair", "noodle", "mart", "massage", "phone"]);
    // หน้าร้านชั้นล่าง: เปิดโล่ง + ประตูเหล็กม้วนเก็บข้าง + ป้ายร้าน
    F.fill(u0 + 1, 0, 0, u0 + 1, 2, 0, BL.ironBars);
    if (shopType === "mart") {
      // ร้านสะดวกซื้อ: ป้ายขาวแถบส้ม-เขียว-แดง ไฟสว่างทั้งคืน
      F.set(u0 + 1, 3, 0, BL.conc("orange")); F.set(u0 + 2, 3, 0, BL.conc("green"));
      F.set(u0 + 3, 3, 0, BL.conc("red")); F.set(u0 + 4, 3, 0, BL.conc("white"));
    } else if (shopType === "gold") F.fill(u0 + 1, 3, 0, u0 + 4, 3, 0, BL.conc("red"));
    else if (shopType === "pharmacy") { F.fill(u0 + 1, 3, 0, u0 + 4, 3, 0, BL.white); F.set(u0 + 2, 3, 0, BL.verdant); }
    else if (shopType === "massage") { F.fill(u0 + 1, 3, 0, u0 + 4, 3, 0, BL.conc("purple")); F.set(u0 + 3, 3, 0, BL.pearl); }
    else F.fill(u0 + 1, 3, 0, u0 + 4, 3, 0, sign);
    F.fill(u0 + 1, 3, -1, u0 + 4, 3, -1, BL.wool(r.pick(SIGN))); // กันสาดยื่นออกมา
    F.set(u0 + 2, 2, -1, BL.hangLantern); // ไฟใต้กันสาด (หน้าร้านสว่างตอนกลางคืน)
    // ชั้นบน: ผนังหน้า + หน้าต่าง + แอร์
    for (let f = 1; f < floors; f++) {
      const y = 4 * f;
      F.fill(u0 + 1, y + 1, 0, u0 + 4, y + 3, 0, facade);
      F.fill(u0 + 2, y + 2, 0, u0 + 3, y + 3, 0, BL.pane);
      if (r() < 0.6) F.set(u0 + (r() < 0.5 ? 1 : 4), y + 1, -1, BL.sQuartz); // คอมแอร์
      if (r() < 0.3) F.fill(u0 + 1, y + 1, -1, u0 + 4, y + 1, -1, BL.ironBars); // ระเบียงเหล็กดัด
      // ห้องนอน
      bed(F, u0 + 1, y + 1, D - 4);
      F.set(u0 + 2, y + 1, D - 2, BL.chest);
      table(F, u0 + 3, y + 1, 4);
      if (r() < 0.5) F.set(u0 + 1, y + 1, 1, BL.pot);
      if (r() < 0.5) F.set(u0 + 4, y + 1, 2, BL.conc("black")); // ทีวี
      F.set(u0 + 2, y + 3, 5, BL.lantern);
    }
    // บันได (ทะลุถึงดาดฟ้า)
    F.fill(u0 + 4, 0, D - 2, u0 + 4, top, D - 2, BL.ladder(F.dirFront()));
    F.set(u0 + 2, 3, 6, BL.lantern);
    shopInterior(F, u0, D, shopType, r);
    // ดาดฟ้า: ถังน้ำ + เสาอากาศ
    if (r() < 0.5) {
      F.fill(u0 + 2, top + 1, D - 4, u0 + 3, top + 2, D - 3, BL.iron);
    }
    if (r() < 0.4) F.fill(u0 + 1, top + 1, 2, u0 + 1, top + 4, 2, BL.ironBars);
  }
}

function shopInterior(F, u0, D, type, r) {
  switch (type) {
    case "noodle": // ร้านก๋วยเตี๋ยว
      F.set(u0 + 1, 0, 1, BL.cauldron);
      F.set(u0 + 2, 0, 1, BL.smoker);
      table(F, u0 + 2, 0, 4); table(F, u0 + 3, 0, 6); table(F, u0 + 2, 0, 8);
      F.fill(u0 + 1, 0, D - 3, u0 + 3, 0, D - 3, BL.planks);
      break;
    case "gold": // ร้านทอง (เยาวราช)
      F.fill(u0 + 1, 0, D - 3, u0 + 3, 2, D - 3, BL.wool("red"));
      F.fill(u0 + 1, 0, 3, u0 + 4, 0, 3, BL.wool("red"));
      F.fill(u0 + 1, 1, 3, u0 + 4, 1, 3, BL.glass);
      F.set(u0 + 2, 0, 5, BL.gold);
      F.set(u0 + 3, 0, 5, BL.gold);
      F.set(u0 + 1, 3, 5, BL.glow);
      break;
    case "mart": // ร้านสะดวกซื้อ/โชห่วย
      F.fill(u0 + 1, 0, 3, u0 + 1, 1, D - 3, BL.barrel);
      F.fill(u0 + 4, 0, 4, u0 + 4, 1, D - 3, BL.bookshelf);
      F.set(u0 + 3, 0, 1, BL.craft);
      F.set(u0 + 2, 3, 3, BL.seaLantern);
      break;
    case "pharmacy": // ร้านขายยา
      F.fill(u0 + 1, 0, 3, u0 + 1, 2, D - 3, BL.bookshelf);
      F.fill(u0 + 2, 0, 2, u0 + 4, 0, 2, BL.conc("white"));
      F.set(u0 + 3, 3, 0, BL.conc("green"));
      break;
    case "cafe":
      F.fill(u0 + 1, 0, D - 4, u0 + 4, 0, D - 4, BL.planks);
      F.set(u0 + 2, 1, D - 4, BL.cake);
      table(F, u0 + 2, 0, 3); table(F, u0 + 3, 0, 5);
      F.set(u0 + 4, 0, 1, BL.pot); F.set(u0 + 1, 0, 1, BL.pot);
      break;
    case "massage": // ร้านนวดแผนไทย: เบาะนวด เก้าอี้นวดเท้า เทียนหอม
      for (let v = 3; v <= D - 4; v += 3) F.fill(u0 + 2, 0, v, u0 + 4, 0, v, BL.carpet("white"));
      F.set(u0 + 1, 0, 1, BL.stairs("dark_oak", 3)); F.set(u0 + 4, 0, 1, BL.stairs("dark_oak", 3));
      F.set(u0 + 1, 0, 3, BL.candleLit("orange"));
      F.set(u0 + 1, 0, D - 3, BL.pot);
      F.set(u0 + 2, 3, 4, BL.shroom);
      break;
    case "phone": // ร้านมือถือ: ตู้กระจก + มือถือวางโชว์
      F.fill(u0 + 1, 0, 2, u0 + 1, 0, D - 4, BL.glass);
      F.fill(u0 + 4, 0, 2, u0 + 4, 0, D - 4, BL.glass);
      F.fill(u0 + 1, 1, 2, u0 + 1, 1, D - 4, BL.carpet("black"));
      F.fill(u0 + 4, 1, 2, u0 + 4, 1, D - 4, BL.carpet("gray"));
      F.fill(u0 + 2, 3, 2, u0 + 3, 3, 2, BL.seaLantern);
      break;
    default: // ร้านซ่อมมอเตอร์ไซค์
      F.set(u0 + 2, 0, 3, BL.iron);
      F.set(u0 + 3, 0, 5, BL.cauldron);
      F.fill(u0 + 1, 0, D - 3, u0 + 1, 1, D - 3, BL.chest);
      break;
  }
}

// ====================== อาคารสูง (คอนโด/ออฟฟิศ) ======================
const STYLES = {
  glass: { glass: BL.blueGlass, frame: BL.white, band: BL.white },
  office: { glass: BL.grayGlass, frame: BL.iron, band: BL.concrete },
  dark: { glass: BL.darkGlass, frame: BL.conc("black"), band: BL.conc("gray") },
  cyan: { glass: BL.cyanGlass, frame: BL.sQuartz, band: BL.sQuartz },
  condo: { glass: BL.glass, frame: BL.white, band: BL.white, condo: true },
  condo2: { glass: BL.blueGlass, frame: BL.conc("light_gray"), band: BL.whiteT, condo: true },
  hotel: { glass: BL.brownGlass, frame: BL.sandstone, band: BL.sandstone, hotel: true },
  hotel2: { glass: BL.cyanGlass, frame: BL.white, band: BL.terra("white"), hotel: true },
  green: { glass: S2("lime_stained_glass"), frame: BL.white, band: BL.white, condo: true },
  gold: { glass: BL.yellowGlass, frame: BL.sandstone, band: BL.gold, hotel: true },
  black: { glass: BL.darkGlass, frame: BL.conc("black"), band: BL.conc("black") },
  brick: { glass: BL.grayGlass, frame: BL.bricks, band: BL.bricks, condo: true },
  quartz: { glass: BL.blueGlass, frame: BL.quartzBricks, band: BL.sQuartz },
  mn: { glass: BL.glass, frame: BL.iron, band: BL.white, hotel: true }, // มหานคร
};

export function tower(B, x1, z1, x2, z2, floors, style, face, rnd, yb = 0, joinBelow = false) {
  const S = STYLES[style] || STYLES.glass;
  const H = 4 * floors; // ชั้น k: พื้นที่ y = yb+4k-1 ยืนที่ yb+4k
  const yTop = yb + H - 1;
  B.fill(x1, yb, z1, x2, yTop + 6, z2, BL.air);
  // ผนังกระจกทั้งหลัง
  B.walls(x1, yb, z1, x2, yTop, z2, S.glass);
  // พื้นแต่ละชั้น
  for (let k = 0; k <= floors; k++) B.fill(x1, yb + 4 * k - 1, z1, x2, yb + 4 * k - 1, z2, k === 0 ? BL.sQuartz : S.band);
  // เสา/ครีบ
  for (let x = x1; x <= x2; x += 4) {
    B.fill(x, yb, z1, x, yTop, z1, S.frame);
    B.fill(x, yb, z2, x, yTop, z2, S.frame);
  }
  for (let z = z1; z <= z2; z += 4) {
    B.fill(x1, yb, z, x1, yTop, z, S.frame);
    B.fill(x2, yb, z, x2, yTop, z, S.frame);
  }
  B.fill(x1, yb, z1, x1, yTop, z1, S.frame); B.fill(x2, yb, z1, x2, yTop, z1, S.frame);
  B.fill(x1, yb, z2, x1, yTop, z2, S.frame); B.fill(x2, yb, z2, x2, yTop, z2, S.frame);

  const cx = (x1 + x2) >> 1, cz = (z1 + z2) >> 1;
  // แกนลิฟต์/บันได 5x5
  B.walls(cx - 2, yb, cz - 2, cx + 2, yTop, cz + 2, BL.concrete);
  B.fill(cx - 1, yb, cz - 1, cx + 1, yTop + 1, cz + 1, BL.air);
  B.fill(cx - 1, yb, cz + 1, cx - 1, yTop + 1, cz + 1, BL.ladder(2));
  B.fill(cx + 1, yb, cz - 1, cx + 1, yTop, cz - 1, BL.iron); // ลิฟต์ (ตกแต่ง)

  const wide = x2 - x1 >= 12 && z2 - z1 >= 12;
  for (let k = 0; k < floors; k++) {
    const y = yb + 4 * k;
    // ประตูแกนกลาง
    B.fill(cx, y, cz - 2, cx, y + 1, cz - 2, BL.air);
    // ไฟเพดาน: บางชั้นเปิด บางชั้นปิด (กลางคืนมองจากข้างนอกจะเห็นหน้าต่างสว่างไม่เท่ากันเหมือนจริง)
    if (k < floors) {
      const lt = k === 0 ? BL.seaLantern : floorLight(S.hotel ? "hotel" : S.condo ? "home" : "office", hash(x1, z1, yb + k));
      B.fill(x1 + 2, y + 3, z1 + 2, x2 - 2, y + 3, z1 + 2, lt);
      B.fill(x1 + 2, y + 3, z2 - 2, x2 - 2, y + 3, z2 - 2, lt);
    }
    if (k === 0 && yb === 0) {
      if (wide) lobby2(B, x1, z1, x2, z2, y, face, cx, cz, rnd);
      else lobby(B, x1, z1, x2, z2, y, face, cx, cz);
      continue;
    }
    if (!wide) {
      condoFloor(B, x1, z1, x2, z2, y, cx, cz, rnd);
      continue;
    }
    if (S.condo || S.hotel) residentialFloor(B, x1, z1, x2, z2, y, cx, cz, rnd, !!S.hotel);
    else officeFloor2(B, x1, z1, x2, z2, y, cx, cz, rnd, k);
    // วางแกนบันได/ลิฟต์ซ้ำ เผื่อของตกแต่งทับ
    B.walls(cx - 2, y, cz - 2, cx + 2, y + 2, cz + 2, BL.concrete);
    B.fill(cx - 1, y, cz - 1, cx + 1, y + 2, cz + 1, BL.air);
    B.fill(cx - 1, y - 1, cz + 1, cx - 1, y + 2, cz + 1, BL.ladder(2));
    B.fill(cx + 1, y, cz - 1, cx + 1, y + 2, cz - 1, BL.iron);
    B.fill(cx, y, cz - 2, cx, y + 1, cz - 2, BL.air);
    // ระเบียง (คอนโด)
    if (S.condo && k % 1 === 0) {
      B.fill(x1 + 1, y - 1, z1 - 1, x2 - 1, y - 1, z1 - 1, S.band);
      B.fill(x1 + 1, y, z1 - 1, x2 - 1, y, z1 - 1, BL.pane);
      B.fill(x1 + 1, y - 1, z2 + 1, x2 - 1, y - 1, z2 + 1, S.band);
      B.fill(x1 + 1, y, z2 + 1, x2 - 1, y, z2 + 1, BL.pane);
    }
  }
  // ดาดฟ้า
  const ry = yTop + 1;
  B.walls(x1, ry, z1, x2, ry, z2, S.frame);
  // มงกุฎไฟ LED: แถบไฟรอบขอบดาดฟ้าติดเองตอนกลางคืน + แถบไฟตามมุมตึก 3 ชั้นบนสุด
  const crown = hash(x1, z1, 31);
  if (crown < 0.65) {
    ledRim(B, x1, z1, x2, z2, ry + 1);
    if (floors > 10) {
      const led = crown < 0.25 ? BL.pearl : crown < 0.45 ? BL.verdant : BL.seaLantern;
      for (const [a, b] of [[x1, z1], [x2, z1], [x1, z2], [x2, z2]]) B.fill(a, yTop - 11, b, a, yTop, b, led);
    }
  }
  // ของบนดาดฟ้า: คอมแอร์ ถังน้ำ แผงโซลาร์ (เซนเซอร์แสง) จานดาวเทียม
  if (wide) {
    for (let x = x1 + 2; x <= x2 - 3; x += 4) B.fill(x, ry, z2 - 2, x + 1, ry, z2 - 2, BL.sQuartz);
    B.fill(x2 - 4, ry, z1 + 2, x2 - 2, ry + 2, z1 + 4, BL.iron);
    for (let x = x1 + 2; x <= cx - 4; x++) B.set(x, ry, z1 + 2, BL.daySensor);
    B.set(x1 + 2, ry, z2 - 4, BL.endRod(1));
  }
  const roof = rnd();
  if (roof < 0.35 && wide) {
    // ลานจอดเฮลิคอปเตอร์
    B.disc(cx, cz + 5, 4, yTop, yTop, BL.conc("yellow"));
    B.fill(cx - 1, yTop, cz + 3, cx - 1, yTop, cz + 7, BL.white);
    B.fill(cx + 1, yTop, cz + 3, cx + 1, yTop, cz + 7, BL.white);
    B.fill(cx - 1, yTop, cz + 5, cx + 1, yTop, cz + 5, BL.white);
  } else if (roof < 0.7 && wide) {
    // สระว่ายน้ำ (rooftop pool)
    B.fill(x1 + 2, yTop, z1 + 2, x2 - 2, yTop, cz - 4, BL.water);
    B.walls(x1 + 1, yTop, z1 + 1, x2 - 1, yTop, cz - 3, BL.sQuartz);
    B.fill(x1 + 2, ry, cz + 2, x1 + 2, ry, cz + 2, BL.pot);
  }
  // ไฟกระพริบ/เสาอากาศ
  B.fill(cx, ry, cz, cx, ry + 5, cz, BL.ironBars);
  B.set(cx, ry + 6, cz, BL.conc("red"));
  B.set(x1, ry + 1, z1, BL.seaLantern); B.set(x2, ry + 1, z2, BL.seaLantern);
  B.set(x1, ry + 1, z2, BL.seaLantern); B.set(x2, ry + 1, z1, BL.seaLantern);
  // บันไดหนีไฟ (เดินขึ้นได้ทุกชั้นจนถึงดาดฟ้า) — วางท้ายสุดไม่ให้ของอื่นทับ
  if (wide && z2 - cz >= 6 && floors >= 2) {
    stairShaft(B, cx - 2, cz + 4, yb, floors, BL.concrete);
    if (joinBelow) {
      // ต่อบันไดจากตึกส่วนล่าง (ตึกหดตัวเป็นขั้น)
      B.fill(cx - 2, yb - 1, cz + 4, cx, yb - 1, cz + 4, BL.air);
      B.set(cx + 1, yb - 1, cz + 4, BL.stairs("stone_brick", 0));
    }
    B.fill(cx - 2, ry, cz + 4, cx + 2, ry + 2, cz + 4, BL.air);
  }
}

// ตึกทรงกลม (กระจกรอบ ออฟฟิศเปิดโล่ง แกนลิฟต์กลาง) — ให้เส้นขอบฟ้าไม่ซ้ำกัน
export function roundTower(B, cx, cz, R, floors, style, rnd, yb = 0) {
  const S = STYLES[style] || STYLES.glass;
  const yTop = yb + 4 * floors - 1;
  B.disc(cx, cz, R, yb, yTop + 6, BL.air);
  B.ring(cx, cz, R, yb, yTop, S.glass);
  for (let k = 0; k <= floors; k++) B.disc(cx, cz, R, yb + 4 * k - 1, yb + 4 * k - 1, k === 0 ? BL.sQuartz : S.band);
  // ครีบแนวตั้ง 8 ทิศ
  for (let a = 0; a < 8; a++) {
    const t = (a / 8) * Math.PI * 2;
    const x = cx + Math.round(Math.cos(t) * R), z = cz + Math.round(Math.sin(t) * R);
    B.fill(x, yb, z, x, yTop, z, S.frame);
  }
  for (let k = 0; k < floors; k++) {
    const y = yb + 4 * k;
    B.ring(cx, cz, R - 2, y + 3, y + 3, k === 0 ? BL.seaLantern : floorLight(S.hotel ? "hotel" : S.condo ? "home" : "office", hash(cx, cz, yb + k)));
    // โต๊ะทำงานเรียงเป็นวง + คอมพิวเตอร์ + ต้นไม้
    for (let a = 0; a < 16; a++) {
      const t = (a / 16) * Math.PI * 2;
      const x = cx + Math.round(Math.cos(t) * (R - 3)), z = cz + Math.round(Math.sin(t) * (R - 3));
      if (k === 0) { if (a % 4 === 0) B.set(x, y, z, BL.pot); continue; }
      B.set(x, y, z, a % 5 === 0 ? BL.pot : BL.planks);
      if (a % 5) B.set(x, y + 1, z, BL.carpet(a % 2 ? "black" : "gray"));
    }
  }
  // ประตูทางเข้า 4 ทิศ
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) B.fill(cx + dx * R - (dz ? 1 : 0), yb, cz + dz * R - (dx ? 1 : 0), cx + dx * R + (dz ? 1 : 0), yb + 2, cz + dz * R + (dx ? 1 : 0), BL.air);
  // แกนลิฟต์/บันได
  B.walls(cx - 2, yb, cz - 2, cx + 2, yTop, cz + 2, BL.concrete);
  B.fill(cx - 1, yb, cz - 1, cx + 1, yTop + 1, cz + 1, BL.air);
  B.fill(cx - 1, yb, cz + 1, cx - 1, yTop + 1, cz + 1, BL.ladder(2));
  for (let k = 0; k < floors; k++) B.fill(cx, yb + 4 * k, cz - 2, cx, yb + 4 * k + 1, cz - 2, BL.air);
  // ยอด: วงแหวนไฟ LED (ติดเองตอนกลางคืน) + เสาอากาศ
  const ry = yTop + 1;
  B.ring(cx, cz, R, ry, ry, S.frame);
  let i = 0;
  for (let a = 0; a < 48; a++) {
    const t = (a / 48) * Math.PI * 2;
    B.set(cx + Math.round(Math.cos(t) * R), ry + 1, cz + Math.round(Math.sin(t) * R), i++ % 2 ? BL.nightSensor : BL.lamp);
  }
  B.fill(cx, ry, cz, cx, ry + 8, cz, BL.ironBars);
  B.set(cx, ry + 9, cz, BL.lamp);
  B.set(cx, ry + 10, cz, BL.nightSensor);
}

function lobby(B, x1, z1, x2, z2, y, face, cx, cz) {
  // ทางเข้า 3x3 ด้านที่หันหาซอย
  if (face === "N") B.fill(cx - 1, y, z1, cx + 1, y + 2, z1, BL.air);
  if (face === "S") B.fill(cx - 1, y, z2, cx + 1, y + 2, z2, BL.air);
  if (face === "W") B.fill(x1, y, cz - 1, x1, y + 2, cz + 1, BL.air);
  if (face === "E") B.fill(x2, y, cz - 1, x2, y + 2, cz + 1, BL.air);
  // เคาน์เตอร์ต้อนรับ + กระถางต้นไม้ + โซฟา
  B.fill(cx - 2, y, cz + 4, cx + 2, y, cz + 4, BL.sQuartz);
  B.set(x1 + 1, y, z1 + 1, BL.pot); B.set(x2 - 1, y, z1 + 1, BL.pot);
  B.set(x1 + 1, y, z2 - 1, BL.pot); B.set(x2 - 1, y, z2 - 1, BL.pot);
  B.fill(x1 + 2, y, cz - 1, x1 + 2, y, cz + 1, BL.wool("gray"));
}

function condoFloor(B, x1, z1, x2, z2, y, cx, cz, rnd) {
  // ผนังแบ่ง 4 ห้อง
  B.fill(cx, y, z1 + 1, cx, y + 2, cz - 3, BL.white);
  B.fill(cx, y, cz + 3, cx, y + 2, z2 - 1, BL.white);
  B.fill(x1 + 1, y, cz, cx - 3, y + 2, cz, BL.white);
  B.fill(cx + 3, y, cz, x2 - 1, y + 2, cz, BL.white);
  // ทางเดินรอบแกน
  B.fill(cx - 3, y, cz - 3, cx + 3, y + 2, cz - 3, BL.air);
  // ประตูห้อง
  B.fill(cx - 3, y, cz - 1, cx - 3, y + 1, cz - 1, BL.air);
  // ห้องละ: เตียง ตู้ โต๊ะ ครัว โซฟา ทีวี
  const rooms = [
    [x1 + 2, z1 + 2, 1, 1], [x2 - 2, z1 + 2, -1, 1],
    [x1 + 2, z2 - 2, 1, -1], [x2 - 2, z2 - 2, -1, -1],
  ];
  for (const [rx, rz, sx, sz] of rooms) {
    const d = sz > 0 ? 2 : 0; // หัวเตียงชี้ไปทางผนัง
    B.set(rx, y, rz + sz, BL.bed(d, false));
    B.set(rx, y, rz, BL.bed(d, true));
    B.set(rx + sx, y, rz, BL.chest);
    B.set(rx + 3 * sx, y, rz, BL.smoker);
    B.set(rx + 4 * sx, y, rz, BL.cauldron);
    B.fill(rx + 2 * sx, y, rz + 3 * sz, rx + 3 * sx, y, rz + 3 * sz, BL.wool(rnd.pick(["gray", "brown", "blue", "white"])));
    B.set(rx + 2 * sx, y, rz + 5 * sz, BL.conc("black"));
    B.set(rx + 4 * sx, y, rz + 3 * sz, BL.pot);
  }
}

function officeFloor(B, x1, z1, x2, z2, y, cx, cz, rnd) {
  for (let z = z1 + 3; z <= z2 - 3; z += 4) {
    if (Math.abs(z - cz) <= 3) continue;
    B.fill(x1 + 3, y, z, cx - 4, y, z, BL.planks);
    B.fill(cx + 4, y, z, x2 - 3, y, z, BL.planks);
    B.fill(x1 + 3, y + 1, z, cx - 4, y + 1, z, BL.carpet("black")); // คอมพิวเตอร์
  }
  B.set(x1 + 1, y, z1 + 1, BL.pot);
  B.set(x2 - 1, y, z2 - 1, BL.pot);
  B.fill(x2 - 3, y, cz - 1, x2 - 3, y + 1, cz + 1, BL.bookshelf);
}

// อาคารแบบมีโพเดียม (ห้าง + ตึกสูง)
export function podiumTower(B, x1, z1, x2, z2, floors, style, face, rnd) {
  // โพเดียมเป็นห้าง 3 ชั้น (ชั้นละ 6) แล้วตั้งตึกสูงบนหลังคา
  const pf = 3;
  mall(B, x1, z1, x2, z2, pf, { rnd, doors: [face], cinema: x2 - x1 > 40, glass: rnd.pick([BL.cyanGlass, BL.blueGlass, BL.glass]) });
  const ins = Math.max(4, Math.floor((x2 - x1) / 5));
  tower(B, x1 + ins, z1 + ins, x2 - ins, z2 - ins, Math.max(4, floors - 4), style, face, rnd, 6 * pf);
}

// ====================== วัด ======================
export function thaiRoof(B, axis, x1, z1, x2, z2, y, opt = {}) {
  // หลังคาจั่วทรงไทย ชัน (สูง 2 ต่อ 1)
  const along = axis === "x";
  let lo = along ? z1 : x1, hi = along ? z2 : x2;
  let i = 0;
  const main = opt.main || BL.orangeT, edge = opt.edge || BL.greenT;
  while (lo <= hi) {
    for (let k = 0; k < 2; k++) {
      const yy = y + i * 2 + k;
      if (along) B.fill(x1, yy, lo, x2, yy, hi, i === 0 ? edge : main);
      else B.fill(lo, yy, z1, hi, yy, z2, i === 0 ? edge : main);
    }
    lo++; hi--; i++;
  }
  const ry = y + i * 2;
  // สันหลังคา + ช่อฟ้า
  const mid = along ? (z1 + z2) >> 1 : (x1 + x2) >> 1;
  if (along) {
    B.fill(x1, ry - 1, mid, x2, ry - 1, mid, BL.gold);
    B.fill(x1, ry, mid, x1, ry + 2, mid, BL.gold);
    B.fill(x2, ry, mid, x2, ry + 2, mid, BL.gold);
  } else {
    B.fill(mid, ry - 1, z1, mid, ry - 1, z2, BL.gold);
    B.fill(mid, ry, z1, mid, ry + 2, z1, BL.gold);
    B.fill(mid, ry, z2, mid, ry + 2, z2, BL.gold);
  }
  return ry;
}

// โบสถ์/วิหาร: กว้าง w (สั้น) ยาว l ตามแกน axis ศูนย์กลาง cx,cz
export function ubosot(B, cx, cz, w, l, axis, opt = {}) {
  const hw = w >> 1, hl = l >> 1;
  const [x1, z1, x2, z2] = axis === "x" ? [cx - hl, cz - hw, cx + hl, cz + hw] : [cx - hw, cz - hl, cx + hw, cz + hl];
  const wall = opt.wall || BL.white;
  const h = opt.h || 7;
  B.fill(x1 - 2, -1, z1 - 2, x2 + 2, 0, z2 + 2, BL.sQuartz); // ฐานยกสูง
  B.fill(x1, 1, z1, x2, h, z2, wall);
  B.fill(x1 + 1, 1, z1 + 1, x2 - 1, h, z2 - 1, BL.air);
  B.fill(x1 + 1, 0, z1 + 1, x2 - 1, 0, z2 - 1, BL.carpet("red"));
  // หน้าต่างทองเป็นระยะ
  if (axis === "x") {
    for (let x = x1 + 2; x <= x2 - 2; x += 3) {
      B.fill(x, 2, z1, x, 4, z1, BL.gold); B.fill(x, 2, z2, x, 4, z2, BL.gold);
    }
    B.fill(x2, 1, cz - 1, x2, 4, cz + 1, BL.air); // ประตู
  } else {
    for (let z = z1 + 2; z <= z2 - 2; z += 3) {
      B.fill(x1, 2, z, x1, 4, z, BL.gold); B.fill(x2, 2, z, x2, 4, z, BL.gold);
    }
    B.fill(cx - 1, 1, z2, cx + 1, 4, z2, BL.air);
  }
  // พระประธาน
  const bx = axis === "x" ? x1 + 3 : cx, bz = axis === "x" ? cz : z1 + 3;
  buddha(B, bx, bz, opt.buddha || BL.gold, opt.scale || 1);
  B.set(axis === "x" ? x1 + 6 : cx - 2, 1, axis === "x" ? cz - 2 : z1 + 6, BL.candle);
  B.set(axis === "x" ? x1 + 1 : x1 + 1, h - 1, axis === "x" ? z1 + 1 : z1 + 1, BL.lantern);
  B.fill(cx, h - 1, cz, cx, h - 1, cz, BL.lantern);
  // หลังคา 2 ชั้น
  thaiRoof(B, axis, x1 - 2, z1 - 2, x2 + 2, z2 + 2, h - 1, opt);
  const sx = axis === "x" ? 4 : 0, sz = axis === "x" ? 0 : 4;
  thaiRoof(B, axis, x1 + sx - 1, z1 + sz - 1, x2 - sx + 1, z2 - sz + 1, h + 2, opt);
}

export function buddha(B, x, z, mat, s = 1) {
  const y0 = 1;
  B.fill(x - 2 * s, y0, z - 1 * s, x + 2 * s, y0 + s - 1, z + 1 * s, BL.gold); // ฐาน
  B.fill(x - 2 * s, y0 + s, z - s, x + 2 * s, y0 + 2 * s - 1, z + s, mat); // ตัก
  B.fill(x - s, y0 + 2 * s, z - s, x + s, y0 + 4 * s - 1, z + s, mat); // ลำตัว
  B.fill(x - Math.max(0, s - 1), y0 + 4 * s, z - Math.max(0, s - 1), x + Math.max(0, s - 1), y0 + 5 * s, z + Math.max(0, s - 1), mat); // เศียร
  B.fill(x, y0 + 5 * s + 1, z, x, y0 + 5 * s + 1 + s, z, BL.gold); // พระรัศมี
}

// เจดีย์ทรงระฆัง
export function chedi(B, cx, cz, R, mat = BL.white, top = BL.gold, y0 = 0) {
  if (!y0) floodlights(B, cx - R - 4, cz - R - 4, cx + R + 4, cz + R + 4, 3); // ไฟส่องเจดีย์ตอนกลางคืน
  let y = y0;
  for (let s = R + 3; s > R; s--) {
    B.fill(cx - s, y, cz - s, cx + s, y, cz + s, mat);
    y++;
  }
  // องค์ระฆัง
  const bh = Math.round(R * 1.3);
  for (let i = 0; i < bh; i++) {
    const t = i / bh;
    const r = R * Math.sqrt(Math.max(0, 1 - t * t * 0.95));
    B.disc(cx, cz, Math.max(1, r), y + i, y + i, mat);
  }
  y += bh;
  const hr = Math.max(1, Math.round(R / 3));
  B.fill(cx - hr, y, cz - hr, cx + hr, y + 1, cz + hr, mat); // บัลลังก์
  y += 2;
  // ปล้องไฉน
  for (let r = hr; r >= 1; r--) {
    B.disc(cx, cz, r, y, y + 1, top);
    y += 2;
  }
  B.fill(cx, y, cz, cx, y + Math.round(R * 1.2), cz, top);
  return y;
}

// ปรางค์ (แบบวัดอรุณ)
export function prang(B, cx, cz, H, S, y0 = 0) {
  if (!y0) floodlights(B, cx - S - 1, cz - S - 1, cx + S + 1, cz + S + 1, 3);
  const bands = [BL.porcelain, BL.porcelain2, BL.white, BL.conc("pink"), BL.white];
  let y = y0;
  // ฐานขั้นบันได 3 ชั้น
  const t1 = Math.round(H * 0.085);
  for (let tier = 0; tier < 3; tier++) {
    const s = Math.round(S * (1 - tier * 0.22));
    B.fill(cx - s, y, cz - s, cx + s, y + t1 - 1, cz + s, tier % 2 ? BL.porcelain2 : BL.white);
    // บันไดชันกลางด้าน
    B.fill(cx - 1, y, cz - s - 1, cx + 1, y + t1 - 1, cz - s - 1, BL.porcelain);
    B.fill(cx - 1, y, cz + s + 1, cx + 1, y + t1 - 1, cz + s + 1, BL.porcelain);
    y += t1;
  }
  // องค์ปรางค์ทรงฝักข้าวโพด (ย่อมุม)
  const body = H - (y - y0) - 8;
  let s0 = Math.round(S * 0.4);
  for (let i = 0; i < body; i++) {
    const t = i / body;
    const s = Math.max(1, Math.round(s0 * (1 - Math.pow(t, 2.2))));
    const mat = bands[Math.floor(i / 4) % bands.length];
    B.fill(cx - s, y + i, cz - s + 1, cx + s, y + i, cz + s - 1, mat);
    B.fill(cx - s + 1, y + i, cz - s, cx + s - 1, y + i, cz + s, mat);
  }
  y += body;
  B.fill(cx, y, cz, cx, y + 7, cz, BL.gold); // นภศูล
  return y + 7;
}

// วัดในซอย (ขนาดประมาณ 29x29) — มีหลายแบบ ดู detail.js
export function wat(B, x1, z1, x2, z2, rnd) {
  watVariant(B, x1, z1, x2, z2, rnd);
}

// ====================== ตลาด / ร้านค้า / บ้าน ======================
export function market(B, x1, z1, x2, z2, rnd) {
  B.fill(x1, -1, z1, x2, -1, z2, BL.tile);
  B.fill(x1, 0, z1, x2, 6, z2, BL.air);
  for (let x = x1 + 1; x + 3 <= x2; x += 5) {
    for (let z = z1 + 1; z + 3 <= z2; z += 6) {
      const col = rnd.pick(SIGN);
      B.fill(x, 0, z, x + 3, 0, z, BL.planks); // แผงขายของ
      B.set(x, 1, z, BL.fence); B.set(x + 3, 1, z, BL.fence);
      B.fill(x, 2, z - 1, x + 3, 2, z + 2, BL.wool(col)); // ร่มผ้าใบ
      B.fill(x + 1, 2, z - 1, x + 1, 2, z + 2, BL.wool("white"));
      B.set(x + 1, 1, z, rnd.pick([BL.melon, BL.pumpkin, BL.cake, BL.hay, BL.cauldron, BL.smoker, BL.barrel]));
      B.set(x + 2, 1, z + 1, BL.lantern);
      if (rnd() < 0.5) table(new Frame(B, x + 1, z + 3, "N"), 0, 0, 0);
    }
  }
}

export function store(B, x1, z1, x2, z2, face, rnd) {
  // ร้านสะดวกซื้อ 24 ชม. + ลานจอด
  const F = new Frame(B, face === "S" ? x1 : face === "E" ? x2 : x1, face === "S" ? z2 : z1, face);
  F.fill(0, -1, 0, 28, -1, 28, BL.tile);
  F.fill(0, 0, 0, 28, 6, 28, BL.air);
  // ลานจอดรถหน้าร้าน
  for (let u = 2; u < 26; u += 3) F.fill(u, -1, 1, u, -1, 7, BL.white);
  const v0 = 9;
  F.fill(1, -1, v0, 15, -1, v0 + 12, BL.sQuartz);
  F.walls(1, 0, v0, 15, 4, v0 + 12, BL.white);
  F.fill(2, 0, v0, 14, 3, v0, BL.glass); // หน้าร้านกระจก
  F.fill(7, 0, v0, 8, 2, v0, BL.air); // ประตู
  F.fill(1, 4, v0, 15, 4, v0, BL.conc("blue"));
  F.fill(1, 3, v0 - 1, 15, 3, v0 - 1, BL.conc("orange")); // กันสาดคาดสี
  F.fill(1, 5, v0, 15, 5, v0 + 12, BL.concrete);
  F.fill(3, 4, v0 + 3, 13, 4, v0 + 3, BL.seaLantern);
  F.fill(3, 4, v0 + 8, 13, 4, v0 + 8, BL.seaLantern);
  for (let u = 3; u <= 13; u += 3) F.fill(u, 0, v0 + 3, u, 1, v0 + 9, BL.barrel); // ชั้นวาง
  F.fill(2, 0, v0 + 2, 4, 0, v0 + 2, BL.sQuartz); // เคาน์เตอร์
  F.set(2, 1, v0 + 2, BL.craft);
  F.fill(14, 0, v0 + 9, 14, 2, v0 + 11, BL.glass); // ตู้แช่
  // ร้านอาหารตามสั่งข้างๆ
  market(B, ...rectOf(F, 18, v0, 27, v0 + 12), rnd);
  tree(B, ...F.map(26, 3), 5);
}
function rectOf(F, u1, v1, u2, v2) {
  const [ax, az] = F.map(u1, v1);
  const [bx, bz] = F.map(u2, v2);
  return [Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)];
}

// บ้านไทยใต้ถุนสูง
export function thaiHouse(B, x1, z1, x2, z2, rnd) {
  B.fill(x1, 0, z1, x2, 0, z2, BL.air);
  B.walls(x1, 0, z1, x2, 1, z2, BL.fence);
  B.fill(((x1 + x2) >> 1) - 1, 0, z1, ((x1 + x2) >> 1) + 1, 1, z1, BL.air);
  const hx1 = x1 + 3, hz1 = z1 + 3, hx2 = x2 - 3, hz2 = Math.min(z2 - 3, z1 + 11);
  for (let x = hx1; x <= hx2; x += Math.max(1, hx2 - hx1)) for (let z = hz1; z <= hz2; z += Math.max(1, hz2 - hz1)) B.fill(x, 0, z, x, 2, z, BL.log);
  const wood = rnd.pick([BL.teak, BL.darkPlanks, BL.planks, S2("jungle_planks"), S2("acacia_planks")]);
  B.fill(hx1, 3, hz1, hx2, 3, hz2, wood);
  B.walls(hx1, 4, hz1, hx2, 6, hz2, wood);
  B.fill(hx1 + 2, 5, hz1, hx1 + 3, 5, hz1, BL.pane);
  B.fill(hx2 - 3, 5, hz1, hx2 - 2, 5, hz1, BL.pane);
  B.fill(hx1, 4, hz1 + 3, hx1, 5, hz1 + 3, BL.air);
  B.fill(hx1 - 1, 0, hz1 + 3, hx1 - 1, 3, hz1 + 3, BL.ladder(4));
  B.set(hx1 + 1, 4, hz2 - 2, BL.bed(0, false));
  B.set(hx1 + 1, 4, hz2 - 1, BL.bed(0, true));
  B.set(hx2 - 1, 4, hz2 - 1, BL.chest);
  B.set(hx2 - 1, 6, hz1 + 2, BL.lantern);
  const rf = rnd.pick([[BL.darkPlanks, BL.brownT], [BL.redT, BL.brownT], [BL.terra("gray"), BL.darkPlanks], [BL.orangeT, BL.redT], [BL.terra("brown"), BL.darkPlanks]]);
  thaiRoof(B, rnd() < 0.5 ? "x" : "z", hx1 - 1, hz1 - 1, hx2 + 1, hz2 + 1, 7, { main: rf[0], edge: rf[1] });
  // สวน: มะม่วง กล้วย บ่อน้ำ ศาลพระภูมิ
  tree(B, x2 - 2, z2 - 2, 5);
  if (z2 - z1 > 18) {
    B.fill(x1 + 2, -1, z2 - 6, x1 + 5, -1, z2 - 3, BL.water);
  }
  B.fill(x1 + 1, 0, z1 + 1, x1 + 1, 1, z1 + 1, BL.white); // ศาลพระภูมิ
  B.set(x1 + 1, 2, z1 + 1, BL.gold);
}

export function tree(B, x, z, h = 5, leaves = BL.leaves) {
  B.fill(x, 0, z, x, h - 1, z, BL.log);
  B.fill(x - 2, h - 1, z - 2, x + 2, h, z + 2, leaves);
  B.fill(x - 1, h + 1, z - 1, x + 1, h + 1, z + 1, leaves);
  B.set(x, h - 1, z, BL.log);
}
export function palm(B, x, z, h = 7) {
  B.fill(x, 0, z, x, h - 1, z, BL.palmLog);
  B.fill(x - 2, h, z, x + 2, h, z, BL.leaves);
  B.fill(x, h, z - 2, x, h, z + 2, BL.leaves);
  B.set(x, h + 1, z, BL.leaves);
  B.set(x - 3, h - 1, z, BL.leaves); B.set(x + 3, h - 1, z, BL.leaves);
  B.set(x, h - 1, z - 3, BL.leaves); B.set(x, h - 1, z + 3, BL.leaves);
}

// ====================== สถานที่สำคัญ ======================
export function landmark(B, lm) {
  const { x, z } = lm;
  switch (lm.type) {
    case "democracy": {
      B.disc(x, z, 13, -1, -1, BL.grass);
      B.disc(x, z, 7, -1, 0, BL.sQuartz);
      // ปีก 4 ปีก
      for (let a = 0; a < 4; a++) {
        const ang = Math.PI / 4 + (a * Math.PI) / 2;
        for (let d = 7; d <= 12; d++) {
          for (const w of [0, 1]) {
            const px = Math.round(x + Math.cos(ang) * d + Math.cos(ang + Math.PI / 2) * w * 0.9);
            const pz = Math.round(z + Math.sin(ang) * d + Math.sin(ang + Math.PI / 2) * w * 0.9);
            B.fill(px, 0, pz, px, 24 - (d - 7) * 2, pz, BL.sQuartz);
          }
        }
      }
      B.disc(x, z, 3, 1, 7, BL.white);
      B.disc(x, z, 2, 8, 8, BL.gold);
      B.fill(x - 1, 9, z, x + 1, 10, z, BL.gold); // พานรัฐธรรมนูญ
      B.set(x, 11, z, BL.gold);
      for (let a = 0; a < 8; a++) {
        const ang = (a * Math.PI) / 4;
        B.set(Math.round(x + Math.cos(ang) * 5), 1, Math.round(z + Math.sin(ang) * 5), BL.lantern);
      }
      break;
    }
    case "victory": {
      B.disc(x, z, 16, -1, -1, BL.grass);
      B.disc(x, z, 11, -1, 2, BL.stoneBrick);
      B.fill(x - 3, 3, z - 3, x + 3, 22, z + 3, BL.tile);
      B.fill(x - 2, 23, z - 2, x + 2, 40, z + 2, BL.tile);
      B.fill(x - 1, 41, z - 1, x + 1, 50, z + 1, BL.tile);
      B.fill(x, 51, z, x, 56, z, BL.tile);
      for (const [dx, dz] of [[-6, 0], [6, 0], [0, -6], [0, 6], [-4, -4], [4, 4]]) B.fill(x + dx, 3, z + dz, x + dx, 5, z + dz, BL.iron); // รูปปั้น
      break;
    }
    case "giantswing": {
      B.disc(x, z, 12, -1, 0, BL.stoneBrick);
      B.fill(x - 5, 1, z, x - 5, 21, z, BL.conc("red"));
      B.fill(x + 5, 1, z, x + 5, 21, z, BL.conc("red"));
      B.fill(x - 6, 21, z, x + 6, 22, z, BL.conc("red"));
      B.fill(x - 3, 1, z - 1, x - 3, 6, z - 1, BL.conc("red"));
      B.fill(x + 3, 1, z + 1, x + 3, 6, z + 1, BL.conc("red"));
      B.set(x, 20, z, BL.chainY);
      break;
    }
    case "palace":
      palace(B, lm);
      break;
    default:
      landmark2(B, lm);
      break;
    case "watarun": {
      B.fill(lm.bb[0], -1, lm.bb[1], lm.bb[2], -1, lm.bb[3], BL.tile);
      B.fill(lm.bb[0], 0, lm.bb[1], lm.bb[2], 0, lm.bb[3], BL.air);
      B.walls(lm.bb[0], 0, lm.bb[1], lm.bb[2], 2, lm.bb[3], BL.white);
      B.fill(lm.bb[2], 0, z - 4, lm.bb[2], 2, z + 4, BL.air); // ด้านแม่น้ำ
      prang(B, x, z, 79, 30);
      for (const [dx, dz] of [[-48, -48], [48, -48], [-48, 48], [48, 48]]) prang(B, x + dx, z + dz, 30, 9);
      ubosot(B, x, z + 58, 11, 23, "x", { h: 7 });
      break;
    }
    case "watpho": {
      B.fill(lm.bb[0], -1, lm.bb[1], lm.bb[2], -1, lm.bb[3], BL.tile);
      B.fill(lm.bb[0], 0, lm.bb[1], lm.bb[2], 0, lm.bb[3], BL.air);
      B.walls(lm.bb[0], 0, lm.bb[1], lm.bb[2], 4, lm.bb[3], BL.white);
      for (const [px, pz] of [[x, lm.bb[1]], [x, lm.bb[3]]]) B.fill(px - 3, 0, pz, px + 3, 4, pz, BL.air);
      // วิหารพระนอน (พระนอนยาว 46 เมตร)
      const vx1 = x - 40, vx2 = x + 20, vz1 = z - 52, vz2 = z - 30;
      B.fill(vx1, -1, vz1, vx2, 0, vz2, BL.sQuartz);
      B.fill(vx1, 1, vz1, vx2, 16, vz2, BL.white);
      B.fill(vx1 + 1, 1, vz1 + 1, vx2 - 1, 16, vz2 - 1, BL.air);
      for (let px = vx1 + 3; px < vx2; px += 4) B.fill(px, 1, vz1 + 1, px, 15, vz1 + 1, BL.redT);
      for (let px = vx1 + 2; px < vx2; px += 4) {
        B.fill(px, 3, vz1, px + 1, 10, vz1, BL.gold);
        B.fill(px, 3, vz2, px + 1, 10, vz2, BL.gold);
      }
      B.fill(vx2, 1, z - 43, vx2, 6, z - 39, BL.air);
      // องค์พระนอน
      for (let i = 0; i <= 46; i++) {
        const px = vx1 + 4 + i;
        const t = i / 46;
        const hgt = i < 6 ? 6 : Math.round(3 + 9 * Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.85));
        B.fill(px, 1, z - 45, px, Math.min(15, hgt), z - 37, BL.gold);
      }
      B.fill(vx1 + 2, 9, z - 44, vx1 + 6, 14, z - 39, BL.gold); // เศียร
      B.fill(vx1 + 2, 1, z - 44, vx1 + 6, 8, z - 39, BL.gold);
      thaiRoof(B, "x", vx1 - 2, vz1 - 2, vx2 + 2, vz2 + 2, 15);
      // พระมหาเจดีย์สี่รัชกาล
      const cols = [BL.emerald, BL.white, BL.yellowT, BL.lapis];
      for (let i = 0; i < 4; i++) chedi(B, x - 45 + i * 16, z + 10, 5, cols[i], BL.gold);
      ubosot(B, x + 50, z + 30, 13, 25, "z", { h: 8 });
      for (let i = 0; i < 8; i++) tree(B, x - 80 + i * 20, z + 70, 6);
      break;
    }
    case "goldenmount": {
      for (let i = 0; i < 26; i++) {
        const r = 46 - i * 1.5;
        B.disc(x, z, r, i, i, i % 5 === 4 ? BL.white : BL.grass);
      }
      for (let i = 0; i < 26; i += 2) {
        const a = i * 0.5;
        B.fill(Math.round(x + Math.cos(a) * (44 - i * 1.5)), i, Math.round(z + Math.sin(a) * (44 - i * 1.5)), Math.round(x + Math.cos(a) * (44 - i * 1.5)), i + 3, Math.round(z + Math.sin(a) * (44 - i * 1.5)), BL.log);
      }
      B.fill(x - 9, 26, z - 9, x + 9, 30, z + 9, BL.white);
      chedi(B, x, z, 6, BL.gold, BL.gold, 31);
      break;
    }
    case "hualamphong": {
      const [x1, z1, x2, z2] = lm.bb;
      B.fill(x1, -1, z1, x2, -1, z2, BL.tile);
      B.fill(x1, 0, z1, x2, 32, z2, BL.air);
      const R = Math.min(30, (x2 - x1) >> 1);
      // หลังคาโค้ง
      for (let y = 0; y <= R; y++) {
        const hw = Math.round(Math.sqrt(R * R - y * y));
        B.fill(x - hw, y, z1 + 20, x - hw, y, z2, y % 6 === 0 ? BL.glass : BL.sandstone);
        B.fill(x + hw, y, z1 + 20, x + hw, y, z2, y % 6 === 0 ? BL.glass : BL.sandstone);
      }
      // อาคารด้านหน้า + นาฬิกา
      B.fill(x - R, 0, z1 + 14, x + R, 20, z1 + 20, BL.sandstone);
      B.fill(x - R + 2, 0, z1 + 14, x + R - 2, 14, z1 + 14, BL.pane);
      B.fill(x - 4, 0, z1 + 14, x + 4, 8, z1 + 20, BL.air);
      B.disc(x, z1 + 13, 4, 21, 21, BL.sandstone);
      B.fill(x - 3, 12, z1 + 13, x + 3, 18, z1 + 13, BL.white);
      B.fill(x, 15, z1 + 12, x, 17, z1 + 12, BL.conc("black"));
      B.fill(x, 15, z1 + 12, x + 2, 15, z1 + 12, BL.conc("black"));
      // ชานชาลา + รางรถไฟ
      for (let px = x - R + 4; px < x + R - 3; px += 8) {
        B.fill(px, 0, z1 + 22, px + 2, 0, z2, BL.sQuartz);
        B.fill(px + 4, -1, z1 + 22, px + 5, -1, z2, BL.stone);
        B.fill(px + 4, 0, z1 + 22, px + 4, 0, z2, BL.plate);
        B.fill(px + 5, 0, z1 + 22, px + 5, 0, z2, BL.plate);
      }
      B.fill(x - R + 1, R - 2, z1 + 24, x + R - 1, R - 2, z1 + 24, BL.seaLantern);
      break;
    }
  }
}

function palace(B, lm) {
  const [x1, z1, x2, z2] = lm.bb;
  const { x, z } = lm;
  B.fill(x1, -1, z1, x2, -1, z2, BL.tile);
  B.fill(x1, 0, z1, x2, 0, z2, BL.air);
  // สนามหญ้าเป็นแปลงๆ
  for (const [a, b2, c2, d2] of [[x1 + 8, z + 50, x - 8, z + 70], [x + 8, z + 50, x2 - 8, z + 70], [x1 + 8, z + 110, x2 - 8, z2 - 8], [x + 8, z - 200, x2 - 8, z - 130]])
    B.fill(a, -1, b2, c2, -1, d2, BL.grass);
  // กำแพงขาวมีใบเสมา
  B.walls(x1, 0, z1, x2, 6, z2, BL.white);
  B.walls(x1 + 1, 0, z1 + 1, x2 - 1, 6, z2 - 1, BL.white);
  for (let px = x1; px <= x2; px += 3) { B.set(px, 7, z1, BL.white); B.set(px, 7, z2, BL.white); }
  for (let pz = z1; pz <= z2; pz += 3) { B.set(x1, 7, pz, BL.white); B.set(x2, 7, pz, BL.white); }
  // ประตู
  for (const [gx, gz, ax] of [[x, z1, 1], [x, z2, 1], [x1, z, 0], [x2, z, 0], [x2, z - 120, 0]]) {
    if (ax) B.fill(gx - 3, 0, gz - 1, gx + 3, 5, gz + 1, BL.air);
    else B.fill(gx - 1, 0, gz - 3, gx + 1, 5, gz + 3, BL.air);
  }
  // ทางเดิน
  B.fill(x - 3, -1, z1, x + 3, -1, z2, BL.tile);
  B.fill(x1, -1, z + 40, x2, -1, z + 46, BL.tile);
  // พระที่นั่งจักรีมหาปราสาท (ทรงฝรั่งสวมชฎา)
  const hz = z + 90;
  B.fill(x - 40, -1, hz - 12, x + 40, 0, hz + 12, BL.sQuartz);
  B.fill(x - 38, 1, hz - 10, x + 38, 14, hz + 10, BL.white);
  B.fill(x - 37, 1, hz - 9, x + 37, 13, hz + 9, BL.air);
  B.fill(x - 37, 5, hz - 9, x + 37, 5, hz + 9, BL.planks);
  B.fill(x - 37, 9, hz - 9, x + 37, 9, hz + 9, BL.planks);
  for (let px = x - 36; px <= x + 36; px += 3) {
    for (const yy of [2, 6, 10]) {
      B.fill(px, yy, hz - 10, px, yy + 1, hz - 10, BL.pane);
      B.fill(px, yy, hz + 10, px, yy + 1, hz + 10, BL.pane);
    }
  }
  B.fill(x - 2, 1, hz - 10, x + 2, 4, hz - 10, BL.air);
  B.fill(x - 30, 1, hz - 6, x + 30, 1, hz + 6, BL.carpet("red"));
  B.fill(x - 3, 1, hz + 6, x + 3, 3, hz + 8, BL.gold); // พระที่นั่งบัลลังก์
  B.fill(x - 20, 12, hz - 3, x + 20, 12, hz + 3, BL.seaLantern);
  for (const dx of [-28, 0, 28]) {
    let ry = 15;
    for (let t = 0; t < 4; t++) {
      const s = 7 - t * 1.5;
      ry = thaiRoof(B, "z", Math.round(x + dx - s), hz - 9 + t * 2, Math.round(x + dx + s), hz + 9 - t * 2, ry - (t ? 2 : 0), { main: BL.greenT, edge: BL.orangeT });
    }
    B.fill(x + dx, ry, hz, x + dx, ry + 12, hz, BL.gold); // ยอดปราสาท
  }
  // วัดพระแก้ว: พระอุโบสถ + พระแก้วมรกต
  ubosot(B, x - 70, z - 60, 17, 41, "x", { wall: BL.yellowT, buddha: BL.emerald, h: 11, scale: 2 });
  // พระศรีรัตนเจดีย์ (เจดีย์ทอง)
  chedi(B, x - 140, z - 140, 9, BL.gold, BL.gold);
  // ปรางค์ / ปราสาทพระเทพบิดร
  prang(B, x - 105, z - 140, 34, 9);
  ubosot(B, x - 115, z - 105, 13, 25, "z", { h: 8 });
  // ระเบียงคดรอบวัดพระแก้ว
  const gx1 = x - 182, gz1 = z - 205, gx2 = x - 12, gz2 = z - 8;
  B.walls(gx1, 0, gz1, gx2, 5, gz2, BL.white);
  B.walls(gx1 + 4, 0, gz1 + 4, gx2 - 4, 0, gz2 - 4, BL.sQuartz);
  B.fill(gx1, 6, gz1, gx2, 6, gz1 + 4, BL.orangeT); B.fill(gx1, 6, gz2 - 4, gx2, 6, gz2, BL.orangeT);
  B.fill(gx1, 6, gz1, gx1 + 4, 6, gz2, BL.orangeT); B.fill(gx2 - 4, 6, gz1, gx2, 6, gz2, BL.orangeT);
  B.fill(gx1 + 1, 7, gz1 + 2, gx2 - 1, 7, gz1 + 2, BL.greenT); B.fill(gx1 + 1, 7, gz2 - 2, gx2 - 1, 7, gz2 - 2, BL.greenT);
  B.fill(gx1 + 2, 7, gz1 + 1, gx1 + 2, 7, gz2 - 1, BL.greenT); B.fill(gx2 - 2, 7, gz1 + 1, gx2 - 2, 7, gz2 - 1, BL.greenT);
  B.fill(gx2, 0, z - 62, gx2, 4, z - 58, BL.air); B.fill(x - 100, 0, gz2, x - 96, 4, gz2, BL.air);
  // ยักษ์ทวารบาล (ยักษ์วัดแจ้ง/วัดพระแก้ว) ที่ประตู
  for (const dz of [-65, -55]) {
    B.fill(gx2 + 2, 0, z + dz, gx2 + 3, 9, z + dz + 1, BL.conc("green"));
    B.fill(gx2 + 2, 10, z + dz, gx2 + 3, 11, z + dz + 1, BL.gold);
  }
  // หอระฆัง / ศาลา / เจดีย์รายรอบ
  for (let i = 0; i < 6; i++) chedi(B, x - 160 + i * 26, z - 185, 2, i % 2 ? BL.gold : BL.white);
  for (let i = 0; i < 4; i++) sala(B, x - 165 + i * 40, z - 25);
  // พระที่นั่งดุสิตมหาปราสาท (ทรงจัตุรมุข)
  prasat(B, x + 110, z + 20);
  // พระที่นั่งอมรินทรวินิจฉัย
  ubosot(B, x + 70, z - 80, 15, 37, "x", { wall: BL.white, h: 10, main: BL.orangeT, edge: BL.greenT });
  for (let i = 0; i < 3; i++) sala(B, x + 25 + i * 45, z - 160);
  // สวน ต้นไม้
  for (let i = 0; i < 10; i++) {
    tree(B, x1 + 20 + i * 36, z2 - 20, 6, BL.oakLeaves);
    tree(B, x1 + 20 + i * 36, z + 30, 6, BL.oakLeaves);
  }
  // เสาไฟพระราชวัง
  for (let pz = z1 + 10; pz < z2; pz += 15) {
    B.fill(x - 5, 0, pz, x - 5, 3, pz, BL.darkFence);
    B.set(x - 5, 4, pz, BL.lantern);
    B.fill(x + 5, 0, pz, x + 5, 3, pz, BL.darkFence);
    B.set(x + 5, 4, pz, BL.lantern);
  }
}

// ศาลาโถง
export function sala(B, x, z) {
  B.fill(x - 4, -1, z - 3, x + 4, 0, z + 3, BL.sQuartz);
  for (const [dx, dz] of [[-4, -3], [4, -3], [-4, 3], [4, 3], [0, -3], [0, 3]]) B.fill(x + dx, 1, z + dz, x + dx, 4, z + dz, BL.white);
  B.set(x, 4, z, BL.lantern);
  thaiRoof(B, "x", x - 5, z - 4, x + 5, z + 4, 5);
}

// ปราสาททรงจัตุรมุข + ยอดปราสาท
export function prasat(B, cx, cz) {
  const L = 18, W = 6;
  B.fill(cx - L - 2, -1, cz - L - 2, cx + L + 2, 1, cz + L + 2, BL.sQuartz);
  for (const ax of ["x", "z"]) {
    const [a1, b1, a2, b2] = ax === "x" ? [cx - L, cz - W, cx + L, cz + W] : [cx - W, cz - L, cx + W, cz + L];
    B.fill(a1, 2, b1, a2, 9, b2, BL.white);
    B.fill(a1 + 1, 2, b1 + 1, a2 - 1, 9, b2 - 1, BL.air);
    B.fill(a1 + 1, 1, b1 + 1, a2 - 1, 1, b2 - 1, BL.carpet("red"));
  }
  B.fill(cx - 2, 2, cz + L, cx + 2, 6, cz + L, BL.air);
  B.fill(cx - 2, 2, cz - 2, cx + 2, 3, cz + 2, BL.gold); // บุษบก
  B.set(cx, 8, cz, BL.lantern);
  let y = 9;
  thaiRoof(B, "x", cx - L - 1, cz - W - 1, cx + L + 1, cz + W + 1, y);
  thaiRoof(B, "z", cx - W - 1, cz - L - 1, cx + W + 1, cz + L + 1, y);
  y += 2 * (W + 1) + 2;
  for (let t = 0; t < 5; t++) {
    const s = 6 - t;
    B.fill(cx - s, y, cz - s, cx + s, y + 1, cz + s, t % 2 ? BL.gold : BL.greenT);
    y += 2;
  }
  for (let r = 3; r >= 1; r--) { B.disc(cx, cz, r, y, y + 2, BL.gold); y += 3; }
  B.fill(cx, y, cz, cx, y + 10, cz, BL.gold);
}
