// ตึกและสถานที่สำคัญเพิ่มเติม (จำลองแบบย่อ แต่มีตกแต่งภายใน)
import { BL } from "./blocks.js";
import { tower, chedi, tree, palm, thaiRoof, buddha } from "./structures.js";
import { mall, hall } from "./detail.js";
import { hash, rng } from "./builder.js";
import { ll } from "./map.js";

const top = (B, want) => Math.max(20, Math.min(want, B.yMax - 8));

function plaza(B, lm) {
  const [x1, z1, x2, z2] = lm.bb;
  B.fill(x1, -1, z1, x2, -1, z2, BL.tile);
  B.fill(x1, 0, z1, x2, 0, z2, BL.air);
  for (let x = x1 + 2; x <= x2 - 2; x += 8) {
    for (const z of [z1 + 2, z2 - 2]) {
      B.set(x, 0, z, BL.pot);
      if ((x >> 3) % 2) palm(B, x, z, 6);
    }
  }
}

function line3(B, a, b, k) {
  const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]));
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0;
    B.set(Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t), k);
  }
}

// ---------------- คิง เพาเวอร์ มหานคร: ตึกกระจกมี "พิกเซล" ไล่เป็นเกลียวรอบตึก ----------------
function mahanakhon(B, lm) {
  plaza(B, lm);
  const { x, z } = lm;
  const s = 15;
  const H = top(B, 314);
  const floors = Math.floor(H / 4);
  const x1 = x - s, z1 = z - s, x2 = x + s, z2 = z + s;
  tower(B, x1, z1, x2, z2, floors, "glass", "S", rng(0.71));
  const P = 8 * s;
  for (let k = 2; k < floors - 1; k++) {
    const y = 4 * k;
    const p = (k / floors) * P * 1.25 + P * 0.1;
    for (let q = Math.floor(p - 18); q <= p + 18; q += 3) {
      const qq = ((q % P) + P) % P;
      const side = Math.floor(qq / (2 * s)), t = qq % (2 * s);
      if (t < 2 || t > 2 * s - 4) continue; // ไม่ตัดมุมตึก
      const fall = 1 - Math.abs(q - p) / 18;
      const d = 1 + Math.floor(hash(k, q, 5) * 6 * fall + fall * 2);
      if (d < 1) continue;
      for (let dd = 0; dd <= d; dd++) {
        let ax, az, bx, bz;
        if (side === 0) { ax = x1 + t; bx = ax + 2; az = bz = z1 + dd; }
        else if (side === 1) { az = z1 + t; bz = az + 2; ax = bx = x2 - dd; }
        else if (side === 2) { bx = x2 - t; ax = bx - 2; az = bz = z2 - dd; }
        else { bz = z2 - t; az = bz - 2; ax = bx = x1 + dd; }
        if (dd < d) B.fill(ax, y, az, bx, y + 2, bz, BL.air);
        else B.fill(ax, y, az, bx, y + 2, bz, BL.glass);
        if (dd === 0) B.fill(ax, y, az, bx, y, bz, BL.pane);
        if (dd === 1 && hash(k, q, 9) < 0.4) B.set(ax, y, az, BL.pot); // ต้นไม้ระเบียง
      }
    }
  }
  // Skywalk กระจกบนยอด + บาร์ชั้นดาดฟ้า
  const yt = 4 * floors;
  B.fill(x1 - 3, yt - 1, z - 3, x1, yt - 1, z + 3, BL.glass);
  B.fill(x1 - 3, yt, z - 3, x1 - 3, yt, z + 3, BL.pane);
  for (let i = -8; i <= 8; i += 4) {
    B.set(x + i, yt, z + 8, BL.fence); B.set(x + i, yt + 1, z + 8, BL.carpet("white"));
  }
  B.fill(x - 6, yt, z - 10, x + 6, yt, z - 10, BL.sQuartz);
  B.fill(x - 6, yt + 1, z - 10, x + 6, yt + 1, z - 10, BL.seaLantern);
}

// ---------------- ใบหยก 2 ----------------
function baiyoke(B, lm) {
  plaza(B, lm);
  const { x, z } = lm;
  const s = 14, H = top(B, 300);
  const floors = Math.floor((H - 30) / 4);
  tower(B, x - s, z - s, x + s, z + s, floors, "hotel", "S", rng(0.33));
  const yt = 4 * floors;
  // แถบสีทองทุก 10 ชั้น + เส้นแนวตั้งมุมตึก
  for (let k = 10; k < floors; k += 10) B.walls(x - s - 1, 4 * k - 1, z - s - 1, x + s + 1, 4 * k, z + s + 1, BL.gold);
  for (const [a, b] of [[-s, -s], [s, -s], [-s, s], [s, s]]) B.fill(x + a, 0, z + b, x + a, yt, z + b, BL.yellowT);
  // ยอด: ขั้นบันได + จุดชมวิวหมุนรอบ (วงแหวนกระจก) + เสาอากาศ
  let y = yt;
  for (let i = 0; i < 3; i++) {
    const r = s - 2 - i * 3;
    B.fill(x - r, y, z - r, x + r, y + 5, z + r, BL.brownGlass);
    B.fill(x - r + 1, y, z - r + 1, x + r - 1, y + 4, z + r - 1, BL.air);
    B.fill(x - r, y + 5, z - r, x + r, y + 5, z + r, BL.yellowT);
    y += 6;
  }
  B.disc(x, z, s + 2, yt - 1, yt - 1, BL.sQuartz); // ดาดฟ้าชมวิว
  B.ring(x, z, s + 2, yt, yt, BL.pane);
  for (let a = 0; a < 16; a++) B.set(Math.round(x + Math.cos(a / 8 * Math.PI) * (s + 1)), yt, Math.round(z + Math.sin(a / 8 * Math.PI) * (s + 1)), BL.lantern);
  B.fill(x, y, z, x, Math.min(B.yMax - 1, y + 25), z, BL.ironBars);
  B.set(x, Math.min(B.yMax, y + 26), z, BL.conc("red"));
}

// ---------------- สเตท ทาวเวอร์: ตึกระเบียงรอบตัว + โดมทอง + สกายบาร์ ----------------
function statetower(B, lm) {
  plaza(B, lm);
  const { x, z } = lm;
  const s = 15, H = top(B, 230);
  const floors = Math.floor((H - 30) / 4);
  tower(B, x - s, z - s, x + s, z + s, floors, "hotel2", "N", rng(0.44));
  const yt = 4 * floors;
  // ระเบียงทุกชั้นรอบตึก (ลักษณะเด่นของสเตททาวเวอร์)
  for (let k = 2; k < floors; k++) {
    const y = 4 * k - 1;
    B.walls(x - s - 2, y, z - s - 2, x + s + 2, y, z + s + 2, BL.sQuartz);
    B.walls(x - s - 1, y, z - s - 1, x + s + 1, y, z + s + 1, BL.sQuartz);
    B.walls(x - s - 2, y + 1, z - s - 2, x + s + 2, y + 1, z + s + 2, BL.pane);
  }
  for (const [a, b] of [[-s, -s], [s, -s], [-s, s], [s, s]]) B.fill(x + a, 0, z + b, x + a, yt + 4, z + b, BL.quartz);
  // สกายบาร์: ลานวงกลมยื่นออกจากมุมตึก
  const bx = x + s, bz = z + s;
  B.disc(bx, bz, 12, yt - 1, yt - 1, BL.sQuartz);
  B.ring(bx, bz, 12, yt, yt, BL.pane);
  B.disc(bx, bz, 3, yt, yt, BL.sQuartz);
  B.disc(bx, bz, 3, yt + 1, yt + 1, BL.seaLantern);
  for (let a = 0; a < 10; a++) {
    const px = Math.round(bx + Math.cos(a / 5 * Math.PI) * 8), pz = Math.round(bz + Math.sin(a / 5 * Math.PI) * 8);
    B.set(px, yt, pz, BL.fence); B.set(px, yt + 1, pz, BL.carpet("black"));
  }
  B.disc(bx, bz, 12, yt + 6, yt + 6, BL.seaLantern);
  B.disc(bx, bz, 11, yt + 6, yt + 6, BL.air);
  // โดมทอง
  const dy = yt + 1;
  B.disc(x, z, 11, dy, dy + 5, BL.white);
  B.disc(x, z, 10, dy, dy + 5, BL.air);
  for (let a = 0; a < 12; a++) B.fill(Math.round(x + Math.cos(a / 6 * Math.PI) * 11), dy, Math.round(z + Math.sin(a / 6 * Math.PI) * 11), Math.round(x + Math.cos(a / 6 * Math.PI) * 11), dy + 5, Math.round(z + Math.sin(a / 6 * Math.PI) * 11), BL.quartz);
  for (let i = 0; i <= 11; i++) {
    const r = Math.sqrt(121 - i * i);
    B.ring(x, z, Math.max(1, r), dy + 6 + i, dy + 6 + i, BL.gold);
  }
  B.fill(x, dy + 18, z, x, dy + 26, z, BL.gold);
  B.set(x, dy + 6, z, BL.seaLantern);
}

// ---------------- ห้างดัง ----------------
function centralworld(B, lm) {
  plaza(B, lm);
  const [x1, z1, x2, z2] = lm.bb;
  mall(B, x1 + 2, z1 + 2, x2 - 2, z2 - 14, 7, { rnd: rng(0.12), doors: ["S", "W", "E"], glass: BL.blueGlass, band: BL.white, sign: BL.conc("green") });
  // ลานหน้าห้าง
  B.fill(lm.x - 8, -1, z2 - 10, lm.x + 8, -1, z2 - 4, BL.water);
  for (let i = -30; i <= 30; i += 10) B.fill(lm.x + i, 0, z2 - 12, lm.x + i, 3, z2 - 12, BL.darkFence), B.set(lm.x + i, 4, z2 - 12, BL.lantern);
  // โรงแรมเซ็นทารา แกรนด์ บนหลังคาด้านตะวันออก
  tower(B, x2 - 40, z1 + 6, x2 - 12, z1 + 34, Math.floor((top(B, 235) - 42) / 4), "hotel2", "S", rng(0.13), 42);
}
function paragon(B, lm) {
  plaza(B, lm);
  const [x1, z1, x2, z2] = lm.bb;
  mall(B, x1 + 2, z1 + 2, x2 - 2, z2 - 10, 6, { rnd: rng(0.21), doors: ["S", "N"], glass: BL.glass, band: BL.sQuartz, sign: BL.gold });
  // ซีไลฟ์/สยามโอเชียนเวิลด์: ตู้ปลาขนาดใหญ่ชั้นล่าง
  const ax = x1 + 6, az = z1 + 6;
  B.walls(ax, 0, az, ax + 20, 4, az + 12, BL.glass);
  B.fill(ax + 1, 0, az + 1, ax + 19, 4, az + 11, BL.water);
  B.fill(ax + 1, -1, az + 1, ax + 19, -1, az + 11, BL.sand);
  for (let i = 2; i < 19; i += 4) { B.set(ax + i, 0, az + 3, BL.prismarine); B.set(ax + i + 1, 0, az + 8, BL.seaLantern); }
  // หน้าห้างกระจกโค้ง
  for (let i = 0; i < 8; i++) B.fill(lm.x - 30 + i * 2, 0, z2 - 10 + Math.floor(i / 3), lm.x + 30 - i * 2, 0, z2 - 10 + Math.floor(i / 3), BL.air);
}
function mbk(B, lm) {
  plaza(B, lm);
  const [x1, z1, x2, z2] = lm.bb;
  mall(B, x1 + 2, z1 + 2, x2 - 2, z2 - 2, 7, { rnd: rng(0.55), doors: ["N", "E"], glass: BL.grayGlass, band: BL.sandstone, sign: BL.conc("blue") });
}
function iconsiam(B, lm) {
  plaza(B, lm);
  const [x1, z1, x2, z2] = lm.bb;
  const mx1 = x1 + 40;
  mall(B, mx1, z1 + 4, x2 - 8, z2 - 4, 6, { rnd: rng(0.66), doors: ["E", "N", "S"], glass: BL.glass, band: BL.white, sign: BL.gold });
  // ผนังกระจกพับ (ฟันปลา) ฝั่งแม่น้ำ
  for (let zz = z1 + 4; zz <= z2 - 4; zz++) {
    const d = Math.abs(((zz - z1) % 12) - 6);
    B.fill(x2 - 8 + 1, 0, zz, x2 - 8 + d, 30, zz, BL.glass);
  }
  // สวนริมน้ำ
  for (let zz = z1 + 6; zz < z2 - 4; zz += 9) palm(B, x2 - 1, zz, 7);
  // 2 ตึกสูงริมน้ำ (แมกโนเลียส์ วอเตอร์ฟรอนท์ / แมนดาริน โอเรียนเต็ล เรสซิเดนซ์)
  tower(B, x1 + 4, z1 + 6, x1 + 30, z1 + 32, Math.floor(top(B, 315) / 4), "condo", "E", rng(0.67));
  tower(B, x1 + 6, z2 - 32, x1 + 30, z2 - 8, Math.floor(top(B, 270) / 4), "condo2", "E", rng(0.68));
}

// ---------------- วัดเบญจมบพิตร (วัดหินอ่อน) ----------------
function watbencha(B, lm) {
  const [x1, z1, x2, z2] = lm.bb;
  const { x, z } = lm;
  B.fill(x1, -1, z1, x2, -1, z2, BL.grass);
  B.fill(x1, 0, z1, x2, 0, z2, BL.air);
  B.fill(x - 4, -1, z1, x + 4, -1, z2, BL.tile);
  B.walls(x1, 0, z1, x2, 2, z2, BL.white);
  B.walls(x1, 3, z1, x2, 3, z2, BL.yellowT);
  B.fill(x - 4, 0, z2, x + 4, 3, z2, BL.air);
  const roof = { main: BL.orangeT, edge: BL.yellowT };
  // พระอุโบสถหินอ่อน ทรงจัตุรมุข
  hall(B, x, z - 5, 15, 31, "z", { wall: BL.quartz, roof, tiers: 3, h: 9, door: 1, col: BL.white, mat: "red", naga: BL.white });
  hall(B, x, z - 5, 11, 25, "x", { wall: BL.quartz, roof, tiers: 2, h: 8, door: 1, col: BL.white, sema: false, naga: BL.white });
  // สิงห์หินอ่อนหน้าโบสถ์
  for (const dx of [-5, 5]) { B.fill(x + dx, 0, z + 16, x + dx, 2, z + 16, BL.quartz); B.set(x + dx, 3, z + 16, BL.sQuartz); }
  // ระเบียงคดด้านหลังพร้อมพระพุทธรูป 52 องค์
  const gz = z - 40;
  B.fill(x - 40, -1, gz - 4, x + 40, 0, gz + 4, BL.sQuartz);
  B.fill(x - 40, 1, gz - 4, x + 40, 5, gz - 4, BL.quartz);
  for (let i = -38; i <= 38; i += 3) {
    B.fill(x + i, 1, gz + 4, x + i, 5, gz + 4, BL.white);
    buddhaSmall(B, x + i + 1, gz - 2);
  }
  thaiRoof(B, "x", x - 41, gz - 5, x + 41, gz + 5, 6, roof);
  // คลองเปรมประชากรหน้าวัด (สระน้ำ) + ต้นไม้
  B.fill(x1 + 4, -2, z2 - 14, x - 8, -1, z2 - 6, BL.water);
  B.fill(x + 8, -2, z2 - 14, x2 - 4, -1, z2 - 6, BL.water);
  for (let i = 0; i < 6; i++) tree(B, x1 + 6 + i * 18, z1 + 6, 6, BL.oakLeaves);
}
function buddhaSmall(B, x, z) {
  B.set(x, 1, z, BL.gold); B.set(x, 2, z, BL.gold); B.set(x, 3, z, BL.gold);
}

// ---------------- วัดไตรมิตร: พระมหามณฑป 4 ชั้น + พระพุทธรูปทองคำ ----------------
function wattraimit(B, lm) {
  const { x, z } = lm;
  plaza(B, lm);
  const tiers = [[17, 7], [14, 7], [11, 7], [8, 9]];
  let y = 0;
  tiers.forEach(([s, h], i) => {
    B.fill(x - s, y, z - s, x + s, y + h - 1, z + s, BL.white);
    B.fill(x - s + 1, y, z - s + 1, x + s - 1, y + h - 2, z + s - 1, BL.air);
    B.fill(x - s, y - 1, z - s, x + s, y - 1, z + s, i ? BL.sQuartz : BL.sQuartz);
    // หน้าต่างโค้งทอง
    for (let a = -s + 3; a <= s - 3; a += 4) {
      B.fill(x + a, y + 1, z - s, x + a + 1, y + h - 3, z - s, BL.yellowGlass);
      B.fill(x + a, y + 1, z + s, x + a + 1, y + h - 3, z + s, BL.yellowGlass);
      B.fill(x - s, y + 1, z + a, x - s, y + h - 3, z + a + 1, BL.yellowGlass);
      B.fill(x + s, y + 1, z + a, x + s, y + h - 3, z + a + 1, BL.yellowGlass);
    }
    B.walls(x - s - 1, y + h - 1, z - s - 1, x + s + 1, y + h - 1, z + s + 1, BL.gold);
    // บันไดขึ้นชั้นถัดไป
    B.fill(x + s - 2, y, z, x + s - 2, y + h - 1, z, BL.ladder(4));
    if (i < 3) {
      // นิทรรศการเยาวราช/ประวัติพระพุทธรูป: ตู้กระจกจัดแสดง
      for (let a = -s + 3; a <= s - 3; a += 5) {
        B.set(x + a, y, z - s + 2, BL.sQuartz);
        B.set(x + a, y + 1, z - s + 2, BL.glass);
        B.set(x + a, y, z + s - 2, BL.bookshelf);
      }
      B.set(x, y + h - 2, z, BL.lantern);
    }
    y += h;
  });
  // ชั้นบนสุด: พระพุทธรูปทองคำ
  const lift = { fill: (a, y1, c, d, y2, e, k) => B.fill(a, y1 + 21, c, d, y2 + 21, e, k), set: (a, yy, c, k) => B.set(a, yy + 21, c, k) };
  buddha(lift, x, z - 3, BL.gold, 2);
  B.fill(x - 5, 21, z + 2, x + 5, 21, z + 5, BL.carpet("red"));
  B.set(x - 3, 22, z + 1, BL.candle); B.set(x + 3, 22, z + 1, BL.candle);
  // ยอดมณฑปทอง
  for (let i = 0; i < 5; i++) B.fill(x - 6 + i, y + i * 2, z - 6 + i, x + 6 - i, y + i * 2 + 1, z + 6 - i, BL.gold);
  B.fill(x, y + 10, z, x, y + 22, z, BL.gold);
  // ซุ้มประตูจีน-ไทย ทางเข้า
  B.fill(x - 4, 0, lm.bb[3] - 2, x - 4, 6, lm.bb[3] - 2, BL.conc("red"));
  B.fill(x + 4, 0, lm.bb[3] - 2, x + 4, 6, lm.bb[3] - 2, BL.conc("red"));
  B.fill(x - 5, 7, lm.bb[3] - 2, x + 5, 7, lm.bb[3] - 2, BL.gold);
}

// ---------------- ศาลพระพรหมเอราวัณ ----------------
function erawan(B, lm) {
  const { x, z } = lm;
  B.fill(x - 8, -1, z - 8, x + 8, -1, z + 8, BL.sQuartz);
  B.fill(x - 8, 0, z - 8, x + 8, 6, z + 8, BL.air);
  B.walls(x - 8, 0, z - 8, x + 8, 0, z + 8, BL.ironBars);
  B.fill(x - 1, 0, z + 8, x + 1, 0, z + 8, BL.air);
  B.fill(x - 3, 0, z - 3, x + 3, 0, z + 3, BL.sQuartz);
  for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) B.fill(x + a, 1, z + b, x + a, 4, z + b, BL.gold);
  B.fill(x - 3, 5, z - 3, x + 3, 5, z + 3, BL.gold);
  B.fill(x - 2, 6, z - 2, x + 2, 6, z + 2, BL.gold);
  B.fill(x, 7, z, x, 10, z, BL.gold);
  // ท้าวมหาพรหม 4 พักตร์
  B.fill(x - 1, 1, z - 1, x + 1, 1, z + 1, BL.gold);
  B.fill(x, 2, z, x, 4, z, BL.gold);
  for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) B.set(x + a, 3, z + b, BL.gold);
  // ช้างไม้ พวงมาลัย ธูปเทียน
  for (const [a, b] of [[-6, -6], [6, -6], [-6, 6], [6, 6], [0, -6]]) {
    B.fill(x + a, 0, z + b, x + a + 1, 1, z + b, BL.conc("gray"));
  }
  for (let a = -5; a <= 5; a += 2) { B.set(x + a, 0, z + 5, BL.wool("yellow")); B.set(x + a, 0, z - 5, BL.wool("orange")); }
  B.set(x + 4, 0, z + 2, BL.cauldron); B.set(x + 4, 1, z + 2, BL.candle);
  B.set(x - 4, 0, z + 2, BL.candle);
}

// ---------------- เสาสะพานพระราม 8 (ทรง Y คว่ำ + สายเคเบิล) ----------------
function rama8(B, lm) {
  const [ex, ez] = ll(13.7718, 100.4975);
  const [wx, wz] = ll(13.773, 100.4915);
  const len = Math.hypot(wx - ex, wz - ez);
  const ux = (wx - ex) / len, uz = (wz - ez) / len; // ทิศไปตะวันตก
  const nx = -uz, nz = ux; // ตั้งฉาก
  const px = lm.x, pz = lm.z;
  const H = top(B, 160);
  const leg = 12;
  // ขาเสาสองข้าง บรรจบกันด้านบน
  const meet = Math.round(H * 0.45);
  for (let y = -6; y <= meet; y++) {
    const off = leg * (1 - Math.max(0, y) / meet);
    for (const sg of [-1, 1]) {
      const cx = Math.round(px + nx * off * sg), cz = Math.round(pz + nz * off * sg);
      B.fill(cx - 1, y, cz - 1, cx + 1, y, cz + 1, BL.white);
    }
  }
  B.fill(Math.round(px) - 1, meet, Math.round(pz) - 1, Math.round(px) + 1, H, Math.round(pz) + 1, BL.white);
  B.fill(Math.round(px), H + 1, Math.round(pz), Math.round(px), H + 4, Math.round(pz), BL.conc("red"));
  // คานใต้พื้นสะพาน
  for (let o = -leg; o <= leg; o++) B.set(Math.round(px + nx * o), -2, Math.round(pz + nz * o), BL.white);
  // สายเคเบิล: ช่วงหลัก (ข้ามแม่น้ำ, ทิศตะวันออก) 2 ระนาบ และช่วงหลัง (ตะวันตก) 1 ระนาบ
  for (let i = 0; i < 9; i++) {
    const hy = meet + 8 + Math.round((H - meet - 10) * (i / 8));
    const dist = 30 + i * 26;
    for (const sg of [-1, 1]) {
      const dx = Math.round(px - ux * dist + nx * 8 * sg), dz = Math.round(pz - uz * dist + nz * 8 * sg);
      line3(B, [Math.round(px), hy, Math.round(pz)], [dx, 0, dz], BL.chainY);
    }
    const bd = 20 + i * 12;
    line3(B, [Math.round(px), hy, Math.round(pz)], [Math.round(px + ux * bd), 0, Math.round(pz + uz * bd)], BL.chainY);
  }
}

export function landmark2(B, lm) {
  switch (lm.type) {
    case "mahanakhon": return mahanakhon(B, lm);
    case "baiyoke": return baiyoke(B, lm);
    case "statetower": return statetower(B, lm);
    case "centralworld": return centralworld(B, lm);
    case "paragon": return paragon(B, lm);
    case "mbk": return mbk(B, lm);
    case "iconsiam": return iconsiam(B, lm);
    case "watbencha": return watbencha(B, lm);
    case "wattraimit": return wattraimit(B, lm);
    case "erawan": return erawan(B, lm);
    case "rama8": return rama8(B, lm);
  }
}
