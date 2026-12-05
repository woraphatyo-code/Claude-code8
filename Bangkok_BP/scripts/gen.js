// สร้างเมืองทีละ cell ขนาด 64x64 บล็อก (พิกัดแผนที่, 1 บล็อก = 1 เมตร)
import * as StreetLife from "./street.js";
import { cellContext, classify, density, isOldTown, SIDEWALK } from "./map.js";
import { BL } from "./blocks.js";
import { Builder, hash, rng } from "./builder.js";
import * as St from "./structures.js";
import { houseBlock, modernHouse } from "./detail.js";

export const CELL = 64;
const SOI = 6; // ซอย: lx/lz 0..5 (ทางเท้า 0 และ 5, ผิวถนน 1..4)
const CLEAR = 40;
const ROUND = { democracy: 13, victory: 16, giantswing: 12 };

function colSpec(c, lx, lz) {
  const L = [];
  let lot = false;
  const f = {}; // ข้อมูลสำหรับวางของประดับ
  const lm = c.lm && c.lm.lm;
  const rect = lm && !lm.r;

  if (lm && lm.r) {
    // วงเวียน
    const island = ROUND[lm.type];
    if (c.lm.d <= island) L.push([-1, -1, BL.grass]);
    else if (c.lm.d <= island + 1) L.push([-1, -1, Math.floor(Math.atan2(c.z - lm.z, c.x - lm.x) * island) % 2 ? BL.curbB : BL.curbW]);
    else {
      const ang = Math.atan2(c.z - lm.z, c.x - lm.x) * c.lm.d;
      const ring = (c.lm.d - island) % 7;
      L.push([-1, -1, ring > 6 && ((ang % 8) + 8) % 8 < 4 ? BL.lineW : BL.road]);
    }
  } else if (rect) {
    L.push([-1, -1, BL.tile]);
  } else if (c.water && c.water.d < c.water.p.hw) {
    const dep = c.water.p.depth;
    L.push([-2 - dep, -2 - dep, BL.dirt], [-1 - dep, -2, BL.water]);
    if (c.road) roadLayers(c, L, f, true);
    else L.push([-1, -1, BL.air]);
  } else if (c.water && !c.road) {
    // เขื่อนริมน้ำ + ราวกันตก
    const dep = c.water.p.depth;
    L.push([-2 - dep, -1, BL.stoneBrick]);
    if (c.water.d < c.water.p.hw + 1) L.push([0, 0, BL.ironBars]);
  } else if (c.road) {
    roadLayers(c, L, f, false);
  } else if (c.park) {
    parkLayers(c, L, f);
  } else if (lx < SOI || lz < SOI) {
    soiLayers(c, lx, lz, L, f);
  } else {
    lot = true;
  }

  if (c.bts && !rect) {
    lot = false;
    btsLayers(c, L);
  }
  return { L, lot, f };
}

function roadLayers(c, L, f, bridge) {
  const r = c.road;
  const off = r.off, a = Math.abs(off), hw = r.p.hw;
  const along = r.along;
  if (r.e < 0) {
    let b = BL.road;
    if (hw >= 12 && a < 1.2) {
      // เกาะกลางถนน
      L.push([-1, -1, BL.grass], [0, 0, a < 0.7 ? BL.stoneBrick : BL.curbW]);
      if (a < 0.7 && Math.floor(along) % 20 === 0) f.median = true;
      return;
    }
    if (hw < 12 && a < 0.5) b = BL.lineY;
    if (a > hw - 1.4 && a < hw - 0.6) b = BL.lineW;
    for (let k = 1; k * 3.5 < hw - 1.5; k++) {
      if (Math.abs(a - k * 3.5) < 0.45 && ((along % 9) + 9) % 9 < 4) b = BL.lineW;
    }
    // ทางม้าลายใกล้สถานี BTS
    if (c.bts && c.bts.st && Math.abs(c.bts.along - c.bts.st.along) < 3 && Math.floor(a) % 2 === 0) b = BL.lineW;
    L.push([-1, -1, b]);
    return;
  }
  // ทางเท้า
  const e = r.e;
  const seg = Math.floor(along / 30);
  if (e < 1) {
    const red = hash(r.p.id, seg) < 0.3;
    L.push([-1, -1, Math.floor(along) % 2 ? (red ? BL.curbR : BL.curbB) : BL.curbW]);
  } else {
    L.push([-1, -1, (Math.floor(along / 2) + Math.floor(e)) % 2 ? BL.sidewalk : BL.tile]);
  }
  if (bridge && e >= SIDEWALK - 1) L.push([0, 0, BL.ironBars]);
  const n = { ux: r.ux, uz: r.uz, side: Math.sign(off) || 1 };
  if (!bridge) {
    if (e >= 1 && e < 2 && Math.floor(along) % 30 === 0) f.lamp = { key: `${r.p.id}:${seg}:${n.side}`, ...n };
    if (e >= 2 && e < 3 && Math.floor(along) % 30 === 15 && hash(r.p.id, seg, 7) < 0.8) f.tree = { key: `${r.p.id}:${seg}:${n.side}:t` };
    // เสาไฟฟ้า + สายไฟระโยงระยาง
    if (e >= 3) {
      if (Math.floor(along) % 40 === 5) L.push([0, 9, BL.concrete], [6, 6, BL.iron]);
      else L.push([8, 8, Math.abs(r.ux) > Math.abs(r.uz) ? BL.chainX : BL.chainZ]);
    }
  }
}

function parkLayers(c, L, f) {
  const p = c.park;
  const dx = (c.x - p.x) / p.hx, dz = (c.z - p.z) / p.hz;
  const rr = Math.hypot(dx, dz);
  const edge = Math.abs(dx) > 0.985 || Math.abs(dz) > 0.98;
  if (p.lake && rr < 0.33) {
    L.push([-3, -3, BL.dirt], [-2, -1, BL.water]);
    return;
  }
  if (p.lake && rr < 0.35) {
    L.push([-1, -1, BL.stoneBrick], [0, 0, BL.fence]);
    return;
  }
  if (Math.abs(rr - 0.55) < 0.012 || Math.abs(dx) < 0.012 || Math.abs(dz) < 0.012) {
    L.push([-1, -1, BL.tile]); // ทางวิ่ง/ทางเดิน
    if (((c.x % 25) + 25) % 25 === 0) L.push([0, 3, BL.darkFence], [4, 4, BL.lantern]);
    return;
  }
  L.push([-1, -1, BL.grass]);
  if (edge && !p.lawn && ((c.x + c.z) % 30 + 30) % 30 > 4) L.push([0, 1, BL.ironBars]);
  const step = p.lawn ? 14 : 9;
  const tx = ((c.x % step) + step) % step, tz = ((c.z % step) + step) % step;
  if (tx === 4 && tz === 4 && hash(c.x, c.z, 3) < (p.lawn ? (rr > 0.8 ? 0.9 : 0) : 0.7) && !edge) f.ptree = true;
}

function soiLayers(c, lx, lz, L, f) {
  const sideX = lx === 0 || lx === SOI - 1; // ทางเท้าแนวเหนือ-ใต้
  const sideZ = lz === 0 || lz === SOI - 1;
  const inX = lx < SOI, inZ = lz < SOI;
  if (inX && inZ) {
    L.push([-1, -1, BL.road]);
    return;
  }
  if ((inX && sideX) || (inZ && sideZ)) {
    L.push([-1, -1, BL.sidewalk]);
    // เสาไฟฟ้า + สายไฟ (ซอย)
    if (inX && lx === 0) {
      if (lz % 16 === 8) L.push([0, 8, BL.concrete]);
      else L.push([7, 7, BL.chainZ]);
    }
    if (inZ && lz === 0) {
      if (lx % 16 === 8) L.push([0, 8, BL.concrete]);
      else L.push([7, 7, BL.chainX]);
    }
    return;
  }
  L.push([-1, -1, BL.road]);
  // โคมไฟติดเสา (ยื่นออกมาเหนือถนน)
  if (inX && lx === 1 && lz % 16 === 8) L.push([6, 6, BL.lamp], [7, 7, BL.nightSensor]);
  if (inZ && lz === 1 && lx % 16 === 8) L.push([6, 6, BL.lamp], [7, 7, BL.nightSensor]);
}

function btsLayers(c, L) {
  const b = c.bts;
  const d = b.d;
  const st = b.st;
  const pillar = ((Math.floor(b.along) % 30) + 30) % 30 < 2 && d < 1.6;
  if (pillar) L.push([0, 10, BL.concrete]);
  if (!st) {
    L.push([11, 11, d < 2 ? BL.concrete : BL.air], [12, 12, BL.concrete]);
    if (d >= 3.6) L.push([13, 13, BL.concrete]);
    else if (Math.round(d) === 1 || Math.round(d) === 3) L.push([13, 13, BL.plate]);
    return;
  }
  // สถานี
  const ds = Math.abs(b.along - st.along);
  L.push([11, 11, d < 2 ? BL.concrete : BL.air]);
  if (d < 3.6) {
    L.push([12, 12, BL.concrete]);
    if (Math.round(d) === 1 || Math.round(d) === 3) L.push([13, 13, BL.plate]);
  } else if (d < 4.6) L.push([12, 12, BL.lineY]);
  else if (d < 10.5) L.push([12, 12, BL.tile]);
  const stair = ds > 25 && ds < 27;
  if (d >= 9.5 && d < 10.5 && !stair) L.push([13, 15, ds > 31 ? BL.concrete : BL.glass]);
  if (d >= 10.5 && stair) L.push([0, 13, BL.scaffold]);
  L.push([17, 17, d < 8 ? BL.conc("light_blue") : BL.white]);
  if (d < 0.6) L.push([16, 16, BL.seaLantern]);
  if (d >= 9.5 && d < 10.5 && Math.abs(ds - 10) < 1) L.push([16, 16, BL.conc("green")]); // ป้ายชื่อสถานี
}

function sig(L) {
  let s = "";
  for (const [a, b, k] of L) s += a + "," + b + "," + (typeof k === "string" ? k : k.n + JSON.stringify(k.s)) + ";";
  return s;
}

// ==========================================================
export function* genCell(cx, cz, yMin, yMax) {
  const x1 = cx * CELL, z1 = cz * CELL, x2 = x1 + CELL - 1, z2 = z1 + CELL - 1;
  const B = new Builder({ x1, z1, x2, z2 }, yMin, yMax);
  const ctx = cellContext(x1 - 1, z1 - 1, x2 + 1, z2 + 1);

  B.fill(x1, 0, z1, x2, CLEAR, z2, BL.air);
  B.fill(x1, -5, z1, x2, -2, z2, BL.dirt);
  B.fill(x1, -1, z1, x2, -1, z2, BL.grass);

  const lot = new Uint8Array(CELL * CELL);
  const feats = new Map();
  for (let lz = 0; lz < CELL; lz++) {
    let runStart = 0, runSig = null, runL = null;
    const flush = (end) => {
      if (runSig) for (const [a, b, k] of runL) B.fill(x1 + runStart, a, z1 + lz, x1 + end, b, z1 + lz, k);
    };
    for (let lx = 0; lx < CELL; lx++) {
      const x = x1 + lx, z = z1 + lz;
      const c = classify(ctx, x, z);
      const { L, lot: isLot, f } = colSpec(c, lx, lz);
      if (isLot) lot[lz * CELL + lx] = 1;
      const s = L.length ? sig(L) : null;
      if (s !== runSig) {
        flush(lx - 1);
        runStart = lx; runSig = s; runL = L;
      }
      if (f.lamp && !feats.has(f.lamp.key)) feats.set(f.lamp.key, { t: "lamp", x, z, ...f.lamp });
      if (f.tree && !feats.has(f.tree.key)) feats.set(f.tree.key, { t: "tree", x, z });
      if (f.median) feats.set(`m${x},${z}`, { t: "median", x, z });
      if (f.ptree) feats.set(`p${x},${z}`, { t: "ptree", x, z });
    }
    flush(CELL - 1);
    if ((lz & 7) === 7) yield;
  }

  // ของประดับริมถนน
  for (const ft of feats.values()) {
    const r = rng(hash(ft.x, ft.z, 11));
    switch (ft.t) {
      case "lamp": {
        // ทิศเข้าหาถนน
        const nx = -ft.uz * -ft.side, nz = ft.ux * -ft.side;
        const ax = Math.abs(nx) > Math.abs(nz) ? Math.sign(nx) : 0;
        const az = ax ? 0 : Math.sign(nz);
        B.fill(ft.x, 0, ft.z, ft.x, 7, ft.z, BL.ironBars);
        B.set(ft.x, 8, ft.z, BL.iron);
        B.set(ft.x + ax, 8, ft.z + az, BL.ironBars);
        // หัวโคม = หลอดเรดสโตน + เซนเซอร์แสงกลับด้าน → ติดเองตอนค่ำ ดับตอนเช้า
        B.set(ft.x + 2 * ax, 8, ft.z + 2 * az, BL.nightSensor);
        B.set(ft.x + 2 * ax, 7, ft.z + 2 * az, BL.lamp);
        B.set(ft.x, 1, ft.z, BL.light(7)); // แสงอ่อนๆ ที่โคนเสา (ทางเท้าไม่มืดสนิท)
        // ริมทางเท้า: รถเข็นขายอาหาร / ป้ายรถเมล์
        const sx = ft.x + Math.round(ft.ux * 6) - 2 * ax, sz = ft.z + Math.round(ft.uz * 6) - 2 * az;
        const pick = r();
        if (pick < 0.3) StreetLife.foodStall(B, sx, sz, r);
        else if (pick < 0.42) StreetLife.busStop(B, sx, sz, Math.abs(ft.ux) > Math.abs(ft.uz));
        break;
      }
      case "tree":
        if (r() < 0.5) St.palm(B, ft.x, ft.z, 6);
        else St.tree(B, ft.x, ft.z, 5);
        break;
      case "ptree":
        if (r() < 0.25) St.palm(B, ft.x, ft.z, 8);
        else St.tree(B, ft.x, ft.z, r.int(5, 8), r() < 0.5 ? BL.leaves : BL.oakLeaves);
        break;
      case "median":
        if (r() < 0.6) St.palm(B, ft.x, ft.z, 7);
        else B.fill(ft.x, 1, ft.z, ft.x, 1, ft.z, BL.leaves);
        break;
    }
  }
  yield;

  // ======== อาคารในบล็อก ========
  const free = (ax, az, bx, bz) => {
    for (let z = az; z <= bz; z++) for (let x = ax; x <= bx; x++) if (!lot[(z - z1) * CELL + (x - x1)]) return false;
    return true;
  };
  const dens = density(x1 + 32, z1 + 32);
  const old = isOldTown(x1 + 32, z1 + 32);
  const maxFloors = Math.max(4, Math.floor((yMax - 12) / 4));

  // ห้าง/อาคารใหญ่เต็มบล็อก
  if (!old && dens > 0.75 && hash(cx, cz, 99) < 0.12 && free(x1 + SOI, z1 + SOI, x2, z2)) {
    const r = rng(hash(cx, cz, 98));
    St.podiumTower(B, x1 + SOI + 1, z1 + SOI + 1, x2 - 1, z2 - 1, Math.min(maxFloors, r.int(25, 60)), r.pick(["glass", "dark", "office"]), "N", r);
    return B;
  }

  for (let qj = 0; qj < 2; qj++) {
    for (let qi = 0; qi < 2; qi++) {
      const qx1 = x1 + SOI + qi * 29, qz1 = z1 + SOI + qj * 29, qx2 = qx1 + 28, qz2 = qz1 + 28;
      const r = rng(hash(cx, cz, qi, qj));
      const zFace = qj === 0 ? "N" : "S";
      const xFace = qi === 0 ? "W" : "E";
      if (free(qx1, qz1, qx2, qz2)) {
        const t = r();
        let type;
        if (old) type = t < 0.1 ? "wat" : t < 0.2 ? "market" : t < 0.3 ? "house" : t < 0.37 ? "store" : "shop";
        else {
          const pt = dens * 0.85;
          type = t < pt ? "tower" : t < pt + 0.06 ? "store" : t < pt + 0.1 ? "market" : t < pt + 0.13 ? "wat" : t < pt + 0.13 + (1 - dens) * 0.3 ? "house" : "shop";
        }
        switch (type) {
          case "tower": {
            let floors = Math.round(6 + dens * 40 * (0.4 + r() * 0.8) + (dens > 0.7 ? 12 : 0));
            floors = Math.min(maxFloors, floors);
            const style = r.pick(["glass", "office", "dark", "cyan", "condo", "condo2", "condo", "hotel", "hotel2", "green", "gold", "black", "brick", "quartz"]);
            const shape = r();
            if (floors > 24 && shape < 0.3) St.podiumTower(B, qx1 + 1, qz1 + 1, qx2 - 1, qz2 - 1, floors, style, zFace, r);
            else if (floors > 14 && shape < 0.45) {
              // ตึกทรงกลม
              St.roundTower(B, (qx1 + qx2) >> 1, (qz1 + qz2) >> 1, 11, floors, r.pick(["glass", "cyan", "office", "quartz"]), r);
              St.tree(B, qx1 + 2, qz1 + 2, 5); St.tree(B, qx2 - 2, qz2 - 2, 5);
            } else if (floors > 26 && shape < 0.65) {
              // ตึกหดตัวเป็นขั้น (ดาดฟ้าล่างเป็นสวน/สระ)
              const low = Math.floor(floors * (0.45 + r() * 0.25));
              St.tower(B, qx1 + 3, qz1 + 3, qx2 - 3, qz2 - 3, low, style, zFace, r);
              St.tower(B, qx1 + 6, qz1 + 6, qx2 - 6, qz2 - 6, floors - low, r() < 0.5 ? style : r.pick(["glass", "dark", "cyan"]), zFace, r, 4 * low, true);
            } else St.tower(B, qx1 + 3, qz1 + 3, qx2 - 3, qz2 - 3, floors, style, zFace, r);
            break;
          }
          case "wat": St.wat(B, qx1, qz1, qx2, qz2, r); break;
          case "market": St.market(B, qx1, qz1, qx2, qz2, r); break;
          case "store": St.store(B, qx1, qz1, qx2, qz2, zFace, r); break;
          case "house": houseBlock(B, qx1, qz1, qx2, qz2, r, St.thaiHouse); break;
          default: {
            if (r() < 0.07) { StreetLife.nightMarket(B, qx1 + 1, qz1 + 1, qx2 - 1, qz2 - 1, r); break; }
            St.shophouseRow(B, qx1, zFace === "N" ? qz1 : qz2, zFace, 29, r, { floors: old ? r.int(2, 4) : undefined });
            St.shophouseRow(B, xFace === "W" ? qx1 : qx2, qj === 0 ? qz1 + 13 : qz1, xFace, 16, r, { floors: old ? r.int(2, 4) : undefined });
            // หลังบ้าน: ต้นไม้ + รถ
            const yx = qi === 0 ? qx2 - 5 : qx1 + 5, yz = qj === 0 ? qz2 - 5 : qz1 + 5;
            St.tree(B, yx, yz, 5);
          }
        }
      } else {
        // บล็อกที่ถูกถนนใหญ่/แม่น้ำตัดผ่าน: ใส่อาคารเล็กเท่าที่ลง
        for (let sj = 0; sj < 2; sj++) {
          for (let si = 0; si < 2; si++) {
            const sx1 = qx1 + si * 15, sz1 = qz1 + sj * 15, sx2 = sx1 + 13, sz2 = sz1 + 13;
            if (!free(sx1, sz1, sx2, sz2)) continue;
            const rr = rng(hash(cx, cz, qi, qj, si, sj));
            const k = rr();
            if (k < 0.6) {
              const face = sj === 0 ? "N" : "S";
              St.shophouseRow(B, sx1, face === "N" ? sz1 : sz2, face, 14, rr, { floors: old ? 3 : rr.int(3, 6) });
            } else if (k < 0.7) St.thaiHouse(B, sx1, sz1, sx2, sz2, rr);
            else if (k < 0.85) modernHouse(B, sx1, sz1, sx2, sz2, rr);
            else if (k < 0.92) StreetLife.pocketPark(B, sx1, sz1, sx2, sz2, rr);
            else StreetLife.nightMarket(B, sx1, sz1, sx2, sz2, rr);
          }
        }
      }
      yield;
    }
  }

  // สถานที่สำคัญ (ตัดเฉพาะส่วนที่อยู่ใน cell นี้)
  for (const lm of ctx.lms) {
    St.landmark(B, lm);
    yield;
  }
  return B;
}
