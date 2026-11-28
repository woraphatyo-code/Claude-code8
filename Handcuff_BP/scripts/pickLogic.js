// ตรรกะล้วนของมินิเกมงัดกุญแจ (ไม่พึ่ง @minecraft/server เพื่อให้ทดสอบด้วย Node ได้)

export const PICK = {
  BAR: 21,                       // ความยาวแถบ (จำนวนช่อง)
  PINS: 4,                       // จำนวนพินที่ต้องตั้ง
  ZONE_W: [6, 5, 4, 3],          // ความกว้างโซนเขียวของแต่ละพิน (พินหลังๆ แคบลง)
  SPEED: [0.35, 0.47, 0.6, 0.75],// ความเร็วเข็ม (ช่อง/tick) ของแต่ละพิน
  BREAK_CHANCE: 0.4,             // โอกาสที่เหล็กงัดเสียหายเมื่อพลาด
  BREAK_DAMAGE: 2,               // ความเสียหายต่อ durability เมื่อโดนโอกาสนั้น
  DONE_DAMAGE: 1,                // durability ที่เสียเมื่องัดสำเร็จ
  CLICK_COOLDOWN: 4,             // กันคลิกซ้ำ (tick)
};

/** สร้างโซนเขียวสำหรับพินลำดับที่ pins (rnd = ฟังก์ชันสุ่ม 0..1) */
export function newZone(pins, rnd = Math.random) {
  const zw = PICK.ZONE_W[Math.min(pins, PICK.PINS - 1)];
  const margin = 2;
  const range = PICK.BAR - zw - margin * 2;
  return { zs: margin + Math.floor(rnd() * (range + 1)), zw };
}

export function newSession(rnd = Math.random) {
  return { pins: 0, pos: 0, dir: 1, lastClick: -999, lastAlert: -999, ...newZone(0, rnd) };
}

/** ขยับเข็ม 1 tick (เด้งชนขอบ) */
export function step(s) {
  const sp = PICK.SPEED[Math.min(s.pins, PICK.PINS - 1)];
  s.pos += s.dir * sp;
  if (s.pos >= PICK.BAR - 1) { s.pos = PICK.BAR - 1; s.dir = -1; }
  else if (s.pos <= 0) { s.pos = 0; s.dir = 1; }
}

export const inZone = (s) => {
  const i = Math.round(s.pos);
  return i >= s.zs && i < s.zs + s.zw;
};

/** คลิก: คืนผลลัพธ์ "hit" | "miss" | "done" | "cooldown" */
export function click(s, now, rnd = Math.random) {
  if (now - s.lastClick < PICK.CLICK_COOLDOWN) return { result: "cooldown" };
  s.lastClick = now;
  if (inZone(s)) {
    s.pins++;
    if (s.pins >= PICK.PINS) return { result: "done" };
    Object.assign(s, newZone(s.pins, rnd));
    return { result: "hit", pins: s.pins };
  }
  s.pins = Math.max(0, s.pins - 1);
  Object.assign(s, newZone(s.pins, rnd));
  const damage = rnd() < PICK.BREAK_CHANCE ? PICK.BREAK_DAMAGE : 0;
  return { result: "miss", pins: s.pins, damage };
}

/** ข้อความ UI บน actionbar */
export function render(s) {
  let bar = "";
  const n = Math.round(s.pos);
  for (let i = 0; i < PICK.BAR; i++) {
    const z = i >= s.zs && i < s.zs + s.zw;
    if (i === n) bar += z ? "§e█" : "§f█";
    else bar += z ? "§a█" : "§8|";
  }
  const pins = "§a" + "●".repeat(s.pins) + "§8" + "○".repeat(PICK.PINS - s.pins);
  return `§7🔒 งัดกุญแจ §8[${bar}§8] ${pins} §7(คลิกขวาเมื่อเข็มอยู่ในช่องเขียว)`;
}
