// ตกแต่งภายในห้อง (เฟอร์นิเจอร์ตามประเภทห้อง) — วางเฉพาะพื้นที่ว่างในตึก ไม่ขวางประตู
import { BL, S } from "./blocks.js";
import { STAIR_UP, DX, DZ } from "./geom.js";

const m = (n, s = {}) => S(n, s);
export const seat = (dir, wood = "oak") => BL.stairs(wood, STAIR_UP[(dir + 2) % 4]); // เก้าอี้หันหน้าไป dir
export const topSlab = (n) => S(n + "_slab", { "minecraft:vertical_half": "top" });
const BED_DIR = [2, 3, 0, 1]; // ทิศหัวเตียง N E S W → ค่า direction ของ Bedrock
const COLORS = ["white", "light_gray", "gray", "blue", "light_blue", "cyan", "red", "orange", "yellow", "lime", "green", "pink", "purple", "brown", "black", "magenta"];
const PLANT = () => [BL.azalea, m("flowering_azalea"), m("fern"), m("large_fern", { upper_block_bit: false })];

// ตัวช่วยวางของแบบสัมพัทธ์กับห้อง (กลับซ้าย/ขวา หน้า/หลังได้ตามสุ่ม)
function placer(B, room, y, ctx) {
  const { x1, z1, x2, z2 } = room;
  const w = x2 - x1 + 1, l = z2 - z1 + 1;
  const r = ctx.r;
  const mx = r() < 0.5, mz = r() < 0.5;
  const X = (dx) => (mx ? x2 - dx : x1 + dx);
  const Z = (dz) => (mz ? z2 - dz : z1 + dz);
  const ok = (x, z) => x >= x1 && x <= x2 && z >= z1 && z <= z2 && ctx.free(x, z) && !ctx.blocked(x, z);
  const put = (dx, dz, dy, b) => {
    if (dx < 0 || dz < 0 || dx >= w || dz >= l) return false;
    const x = X(dx), z = Z(dz);
    if (!ok(x, z)) return false;
    B.set(x, y + dy, z, b);
    return true;
  };
  // ทิศจริงหลังกลับด้าน (dir ในพิกัดห้อง → พิกัดโลก)
  const dirW = (d) => {
    if (d === 1 || d === 3) return mx ? 4 - d : d;
    return mz ? 2 - d : d;
  };
  const col = (dx, dz, b, h) => { const x = X(dx), z = Z(dz); if (!ok(x, z)) return false; B.fill(x, y, z, x, y + h - 1, z, b); return true; };
  return { w, l, r, X, Z, ok, put, dirW, col, mx, mz };
}

function bed(P, dx, dz, headDir) {
  const d = P.dirW(headDir);
  const hx = P.X(dx), hz = P.Z(dz);
  const fx = hx - DX[d], fz = hz - DZ[d];
  if (!P.ok(hx, hz) || !P.ok(fx, fz)) return false;
  return [hx, hz, fx, fz, d];
}
function placeBed(B, P, y, dx, dz, headDir) {
  const b = bed(P, dx, dz, headDir);
  if (!b) return false;
  const [hx, hz, fx, fz, d] = b;
  B.set(hx, y, hz, BL.bed(BED_DIR[d], true));
  B.set(fx, y, fz, BL.bed(BED_DIR[d], false));
  return true;
}

const T = {
  // ห้องนอน
  bedroom(B, P, y) {
    placeBed(B, P, y, 0, 0, 2) || placeBed(B, P, y, 0, 0, 1);
    P.put(1, 0, 0, BL.barrel) && P.put(1, 0, 1, BL.lantern);
    P.put(P.w - 1, 0, 0, BL.darkPlanks) && P.put(P.w - 1, 0, 1, BL.darkPlanks); // ตู้เสื้อผ้า
    P.put(P.w - 1, P.l - 1, 0, topSlab("birch")); P.put(P.w - 2, P.l - 1, 0, seat(0)); // โต๊ะเครื่องแป้ง
    P.put(P.w - 1, P.l - 1, 1, BL.pane);
    for (let dx = 1; dx < P.w - 1; dx++) P.put(dx, 2, 0, BL.carpet(P.r.pick(["white", "light_gray", "pink", "light_blue"])));
    P.put(0, P.l - 1, 0, P.r.pick(PLANT()));
  },
  // ห้องนั่งเล่น
  living(B, P, y) {
    const c = P.r.pick(["gray", "brown", "blue", "red", "green", "white"]);
    for (let dx = 1; dx <= Math.min(3, P.w - 2); dx++) P.put(dx, 0, 0, seat(P.dirW(2), "dark_oak"));
    P.put(0, 0, 0, BL.wool(c));
    P.put(Math.min(2, P.w - 1), 2, 0, topSlab("dark_oak")); // โต๊ะกลาง
    P.put(Math.min(2, P.w - 1), P.l - 1, 0, BL.barrel);
    P.put(Math.min(2, P.w - 1), P.l - 1, 1, BL.conc("black")); // ทีวี
    P.put(Math.min(1, P.w - 1), P.l - 1, 0, BL.bookshelf);
    P.put(P.w - 1, 0, 0, P.r.pick(PLANT()));
    P.put(P.w - 1, P.l - 1, 0, BL.jukebox);
    for (let dx = 1; dx < P.w - 1; dx++) P.put(dx, 1, 0, BL.carpet(c));
  },
  // ครัว + โต๊ะกินข้าว
  kitchen(B, P, y) {
    const top = P.r.pick([BL.sQuartz, m("polished_diorite"), m("smooth_stone")]);
    for (let dx = 0; dx < P.w; dx++) P.put(dx, 0, 0, dx === 1 ? BL.smoker : dx === 3 ? BL.cauldron : top);
    if (P.put(P.w - 1, 0, 0, BL.iron)) P.put(P.w - 1, 0, 1, BL.iron); // ตู้เย็น
    P.put(2, 0, 1, m("brewing_stand"));
    const tx = Math.max(1, Math.floor(P.w / 2)), tz = Math.min(P.l - 2, 2);
    if (P.put(tx, tz, 0, BL.fence)) { P.put(tx, tz, 1, BL.carpet("white")); P.put(tx - 1, tz, 0, seat(P.dirW(1))); P.put(tx + 1, tz, 0, seat(P.dirW(3))); }
  },
  // ห้องน้ำ
  bath(B, P, y) {
    P.put(0, 0, 0, BL.stairs("smooth_quartz", 0)); // ชักโครก
    P.put(1, 0, 0, BL.cauldron); P.put(1, 0, 1, BL.pane); // อ่าง + กระจก
    for (let dx = Math.max(0, P.w - 2); dx < P.w; dx++) for (let dz = Math.max(0, P.l - 2); dz < P.l; dz++) P.put(dx, dz, 0, m("prismarine_bricks"));
    P.put(P.w - 1, P.l - 1, 1, BL.ironBars);
  },
  // ห้องทำงาน (สำนักงาน: แถวโต๊ะ คอมพิวเตอร์ เก้าอี้)
  office(B, P, y) {
    const desk = topSlab(P.r.pick(["birch", "oak", "smooth_stone"]));
    for (let dz = 1; dz < P.l - 1; dz += 3) {
      for (let dx = 1; dx < P.w - 1; dx++) {
        if (dx % 4 === 0) continue; // ทางเดิน
        if (P.put(dx, dz, 0, desk)) {
          P.put(dx, dz, 1, m("black_stained_glass_pane"));
          P.put(dx, dz + 1, 0, seat(P.dirW(0), "spruce"));
        }
      }
    }
    P.put(0, 0, 0, P.r.pick(PLANT())); P.put(P.w - 1, 0, 0, BL.dropper); P.put(P.w - 1, P.l - 1, 0, BL.barrel); P.put(0, P.l - 1, 0, BL.bookshelf);
  },
  meeting(B, P, y) {
    const tx1 = 1, tx2 = P.w - 2, tz = Math.floor(P.l / 2);
    for (let dx = tx1; dx <= tx2; dx++) {
      if (P.put(dx, tz, 0, topSlab("dark_oak"))) { P.put(dx, tz - 1, 0, seat(P.dirW(2), "spruce")); P.put(dx, tz + 1, 0, seat(P.dirW(0), "spruce")); }
    }
    P.put(0, tz, 1, BL.conc("white")); // จอโปรเจกเตอร์
    P.put(P.w - 1, 0, 0, P.r.pick(PLANT()));
  },
  // ร้านค้าทั่วไป (ชั้นวางของ + เคาน์เตอร์)
  shop(B, P, y, sub) {
    const shelf = [BL.bookshelf, BL.barrel, BL.chest, m("bamboo_shelf", { "minecraft:cardinal_direction": "south" })];
    for (let dx = 0; dx < P.w; dx++) { if (P.put(dx, P.l - 1, 0, P.r.pick(shelf))) P.put(dx, P.l - 1, 1, P.r.pick(shelf)); }
    for (let dz = 1; dz < P.l - 2; dz += 2) { if (P.put(0, dz, 0, BL.barrel)) P.put(0, dz, 1, P.r.pick([BL.melon, BL.pumpkin, BL.hay, BL.cake, BL.chest])); }
    if (P.put(P.w - 1, 0, 0, BL.sQuartz)) P.put(P.w - 1, 0, 1, m("lectern")); // เคาน์เตอร์ + แคชเชียร์
    P.put(P.w - 1, 1, 0, BL.sQuartz);
    for (let dz = 2; dz < P.l - 2; dz += 3) for (let dx = 2; dx < P.w - 2; dx += 3) if (P.put(dx, dz, 0, BL.bookshelf)) P.put(dx, dz, 1, BL.barrel);
  },
  // ร้านสะดวกซื้อ: ตู้แช่ (กระจก+ไฟ) ชั้นวางเป็นแถว เคาน์เตอร์
  convenience(B, P, y) {
    for (let dx = 0; dx < P.w; dx++) { if (P.put(dx, P.l - 1, 0, m("light_blue_stained_glass"))) { P.put(dx, P.l - 1, 1, m("light_blue_stained_glass")); P.put(dx, P.l - 1, 2, BL.seaLantern); } }
    for (let dz = 1; dz < P.l - 2; dz += 2) for (let dx = 1; dx < P.w - 2; dx++) if (P.put(dx, dz, 0, BL.barrel)) P.put(dx, dz, 1, BL.chest);
    if (P.put(P.w - 1, 0, 0, BL.white)) P.put(P.w - 1, 0, 1, m("lectern"));
    P.put(0, 0, 0, BL.iron); P.put(0, 0, 1, m("black_stained_glass")); // ตู้ ATM
  },
  // ร้านอาหาร/คาเฟ่: โต๊ะ+เก้าอี้ ครัวหลังร้าน
  restaurant(B, P, y, sub) {
    const cloth = P.r.pick(["white", "red", "green", "yellow"]);
    for (let dz = 1; dz < P.l - 2; dz += 3) for (let dx = 1; dx < P.w - 1; dx += 3) {
      if (P.put(dx, dz, 0, BL.fence)) { P.put(dx, dz, 1, BL.carpet(cloth)); P.put(dx - 1, dz, 0, seat(P.dirW(1))); P.put(dx + 1, dz, 0, seat(P.dirW(3))); }
    }
    for (let dx = 0; dx < P.w; dx++) P.put(dx, P.l - 1, 0, dx % 3 === 0 ? BL.smoker : dx % 3 === 1 ? BL.cauldron : BL.sQuartz);
    P.put(0, P.l - 2, 0, m("campfire", { extinguished: true }));
    P.put(P.w - 1, 0, 0, BL.barrel);
  },
  cafe(B, P, y) {
    for (let dx = 0; dx < Math.min(P.w, 4); dx++) P.put(dx, P.l - 1, 0, dx === 1 ? m("brewing_stand") : BL.darkPlanks);
    for (let dz = 1; dz < P.l - 2; dz += 2) for (let dx = 1; dx < P.w; dx += 3) {
      if (P.put(dx, dz, 0, topSlab("oak"))) { P.put(dx, dz, 1, BL.candleLit("white")); P.put(dx + 1, dz, 0, seat(P.dirW(3), "spruce")); }
    }
    P.put(0, 0, 0, P.r.pick(PLANT())); P.put(P.w - 1, 0, 0, BL.bookshelf);
  },
  // ธนาคาร: เคาน์เตอร์กระจก + เก้าอี้รอคิว + ตู้ ATM
  bank(B, P, y) {
    for (let dx = 0; dx < P.w; dx++) { if (P.put(dx, P.l - 2, 0, BL.sQuartz)) P.put(dx, P.l - 2, 1, BL.pane); }
    for (let dx = 1; dx < P.w - 1; dx += 2) P.put(dx, P.l - 1, 0, seat(P.dirW(0), "spruce"));
    for (let dx = 1; dx < P.w - 1; dx++) P.put(dx, 1, 0, seat(P.dirW(2), "dark_oak"));
    if (P.put(0, 0, 0, BL.iron)) P.put(0, 0, 1, m("black_stained_glass"));
    P.put(P.w - 1, 0, 0, P.r.pick(PLANT()));
  },
  pharmacy(B, P, y) {
    for (let dx = 0; dx < P.w; dx++) { if (P.put(dx, P.l - 1, 0, BL.white)) P.put(dx, P.l - 1, 1, m("brewing_stand")); }
    for (let dz = 1; dz < P.l - 2; dz += 2) { P.put(0, dz, 0, BL.white); P.put(0, dz, 1, BL.white); }
    if (P.put(P.w - 1, 0, 0, BL.sQuartz)) P.put(P.w - 1, 0, 1, m("lectern"));
    P.put(P.w - 1, 2, 0, BL.conc("green"));
  },
  // ร้านนวด: เตียงนวดเรียงแถว
  massage(B, P, y) {
    for (let dx = 0; dx < P.w; dx += 2) { if (P.put(dx, 0, 0, BL.wool("white"))) P.put(dx, 1, 0, BL.wool("white")); }
    for (let dx = 1; dx < P.w; dx += 2) P.put(dx, 0, 0, m("white_stained_glass_pane"));
    P.put(P.w - 1, P.l - 1, 0, BL.candleLit("purple")); P.put(0, P.l - 1, 0, P.r.pick(PLANT()));
  },
  clothes(B, P, y) {
    for (let dz = 1; dz < P.l - 1; dz += 2) for (let dx = 1; dx < P.w - 1; dx += 3) { if (P.put(dx, dz, 0, BL.fence)) P.put(dx, dz, 1, BL.wool(P.r.pick(COLORS))); }
    P.put(P.w - 1, 0, 0, BL.pane); P.put(P.w - 1, 0, 1, BL.pane); // กระจก
    if (P.put(0, 0, 0, BL.sQuartz)) P.put(0, 0, 1, m("lectern"));
  },
  salon(B, P, y) {
    for (let dx = 0; dx < P.w; dx += 2) { if (P.put(dx, 1, 0, seat(P.dirW(0), "dark_oak"))) { P.put(dx, 0, 0, BL.sQuartz); P.put(dx, 0, 1, BL.pane); } }
    P.put(P.w - 1, P.l - 1, 0, BL.cauldron);
  },
  gold(B, P, y) {
    for (let dx = 0; dx < P.w; dx++) { if (P.put(dx, 1, 0, BL.conc("red"))) P.put(dx, 1, 1, P.r() < 0.5 ? BL.gold : m("yellow_stained_glass")); }
    for (let dx = 0; dx < P.w; dx += 2) P.put(dx, 2, 0, seat(P.dirW(0), "dark_oak"));
    P.put(0, P.l - 1, 0, BL.chest);
  },
  laundry(B, P, y) {
    for (let dx = 0; dx < P.w; dx++) { if (P.put(dx, P.l - 1, 0, BL.iron)) P.put(dx, P.l - 1, 1, BL.white); }
    for (let dx = 0; dx < P.w; dx += 2) P.put(dx, 0, 0, BL.barrel);
  },
  // ห้องเรียน: โต๊ะนักเรียนเป็นแถว หันเข้ากระดาน
  classroom(B, P, y) {
    for (let dx = 1; dx < P.w - 1; dx++) P.put(dx, 0, 1, BL.conc("green")); // กระดาน
    P.put(Math.floor(P.w / 2), 1, 0, topSlab("dark_oak"));
    for (let dz = 3; dz < P.l - 1; dz += 2) for (let dx = 1; dx < P.w - 1; dx += 2) {
      if (P.put(dx, dz, 0, topSlab("birch"))) P.put(dx, dz + 1, 0, seat(P.dirW(0)));
    }
    P.put(0, P.l - 1, 0, BL.bookshelf); P.put(P.w - 1, P.l - 1, 0, BL.bookshelf);
  },
  // หอผู้ป่วย: เตียงเรียงตามผนัง + ม่านกั้น
  ward(B, P, y) {
    for (let dx = 0; dx < P.w; dx += 2) {
      if (placeBed(B, P, y, dx, 0, 0)) { P.put(dx, 2, 0, BL.ironBars); P.put(dx + 1, 0, 0, m("white_stained_glass_pane")); }
    }
    P.put(P.w - 1, P.l - 1, 0, BL.white); P.put(P.w - 1, P.l - 1, 1, m("brewing_stand"));
  },
  // ห้องพักโรงแรม
  hotel(B, P, y) {
    placeBed(B, P, y, 0, 0, 2); placeBed(B, P, y, 1, 0, 2);
    P.put(2, 0, 0, BL.barrel); P.put(2, 0, 1, BL.lantern);
    P.put(P.w - 1, Math.floor(P.l / 2), 0, BL.barrel); P.put(P.w - 1, Math.floor(P.l / 2), 1, BL.conc("black"));
    P.put(P.w - 1, P.l - 1, 0, m("prismarine_bricks")); P.put(P.w - 2, P.l - 1, 0, BL.cauldron);
    for (let dx = 0; dx < P.w - 1; dx++) P.put(dx, 2, 0, BL.carpet("red"));
  },
  // สำนักงานราชการ: โต๊ะ ตู้เอกสาร ธงชาติ
  gov(B, P, y) {
    T.office(B, P, y);
    if (P.put(0, 1, 0, BL.fence)) { P.put(0, 1, 1, BL.wool("red")); P.put(0, 1, 2, BL.wool("blue")); }
  },
  // คลังสินค้า: ชั้นวางสูง
  storage(B, P, y) {
    for (let dz = 1; dz < P.l - 1; dz += 3) for (let dx = 1; dx < P.w - 1; dx++) {
      if (P.put(dx, dz, 0, BL.scaffold)) { P.put(dx, dz, 1, P.r.pick([BL.barrel, BL.chest, BL.hay])); P.put(dx, dz, 2, BL.scaffold); }
    }
  },
  gym(B, P, y) {
    for (let dx = 0; dx < P.w; dx += 2) P.put(dx, 0, 0, m("anvil", { "minecraft:cardinal_direction": "north", damage: "undamaged" }));
    for (let dx = 0; dx < P.w; dx++) { P.put(dx, P.l - 1, 0, BL.pane); P.put(dx, P.l - 1, 1, BL.pane); }
  },
  lobby(B, P, y, sub) {
    if (P.put(1, 1, 0, BL.sQuartz)) { P.put(2, 1, 0, BL.sQuartz); P.put(3, 1, 0, BL.sQuartz); P.put(2, 1, 1, m("lectern")); }
    for (let dx = 1; dx < Math.min(4, P.w - 1); dx++) P.put(dx, P.l - 2, 0, seat(P.dirW(0), "dark_oak"));
    P.put(0, 0, 0, P.r.pick(PLANT())); P.put(P.w - 1, 0, 0, P.r.pick(PLANT())); P.put(0, P.l - 1, 0, P.r.pick(PLANT()));
    for (let dx = 1; dx < P.w - 1; dx++) for (let dz = 2; dz < P.l - 2; dz++) P.put(dx, dz, 0, BL.carpet("red"));
  },
  empty(B, P, y) {
    P.put(0, 0, 0, P.r.pick(PLANT()));
    P.put(P.w - 1, P.l - 1, 0, BL.barrel);
  },
};

// ชนิดห้องตามประเภทตึก/ร้าน
export function roomType(cat, k, poi, r, roomArea) {
  if (k === 0 && poi) {
    if (/convenience|supermarket/.test(poi)) return "convenience";
    if (/restaurant|fast_food|food_court|bar|pub|biergarten/.test(poi)) return "restaurant";
    if (/cafe|bakery|ice_cream/.test(poi)) return "cafe";
    if (/bank|atm|bureau_de_change/.test(poi)) return "bank";
    if (/pharmacy|chemist|clinic|dentist|doctors/.test(poi)) return "pharmacy";
    if (/massage|spa|beauty/.test(poi)) return "massage";
    if (/clothes|fashion|shoes|bag|boutique|tailor|fabric/.test(poi)) return "clothes";
    if (/hairdresser|barber/.test(poi)) return "salon";
    if (/jewelry|gold/.test(poi)) return "gold";
    if (/laundry|dry_cleaning/.test(poi)) return "laundry";
    if (/hotel|hostel|guest_house/.test(poi)) return "lobby";
    if (/fitness|gym|sports/.test(poi)) return "gym";
    return "shop";
  }
  const p = r();
  switch (cat) {
    case "house": return roomArea <= 9 ? "bath" : k === 0 ? (p < 0.4 ? "living" : p < 0.75 ? "kitchen" : "bath") : p < 0.65 ? "bedroom" : p < 0.8 ? "bath" : "living";
    case "shophouse": return k === 0 ? ["shop", "restaurant", "cafe", "salon", "pharmacy", "gold", "clothes", "laundry", "convenience", "massage"][Math.floor(p * 10)] : k === 1 ? (p < 0.5 ? "living" : "storage") : p < 0.7 ? "bedroom" : "bath";
    case "apart": case "condo": return k === 0 ? (p < 0.5 ? "lobby" : p < 0.75 ? "convenience" : "gym") : roomArea <= 9 ? "bath" : p < 0.45 ? "bedroom" : p < 0.75 ? "living" : p < 0.9 ? "kitchen" : "bath";
    case "hotel": return k === 0 ? (p < 0.6 ? "lobby" : "restaurant") : roomArea <= 9 ? "bath" : "hotel";
    case "office": return k === 0 ? (p < 0.5 ? "lobby" : p < 0.7 ? "cafe" : p < 0.85 ? "bank" : "convenience") : p < 0.75 ? "office" : "meeting";
    case "mall": return ["clothes", "shop", "restaurant", "cafe", "gold", "salon", "convenience", "pharmacy", "bank", "clothes"][Math.floor(p * 10)];
    case "school": return p < 0.8 ? "classroom" : "office";
    case "hospital": return k === 0 ? (p < 0.5 ? "lobby" : "pharmacy") : p < 0.7 ? "ward" : "office";
    case "gov": return k === 0 && p < 0.3 ? "lobby" : p < 0.8 ? "gov" : "meeting";
    case "warehouse": return "storage";
    default: return p < 0.5 ? "empty" : "storage";
  }
}

export function furnish(B, type, room, y, ctx, poi) {
  const P = placer(B, room, y, ctx);
  if (P.w < 2 || P.l < 2) return;
  (T[type] || T.empty)(B, P, y, poi);
}
