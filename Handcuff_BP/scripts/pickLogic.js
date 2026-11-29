// ตรรกะล้วนของมินิเกมงัด/ซ่อมกุญแจ (ไม่พึ่ง @minecraft/server เพื่อให้ทดสอบด้วย Node ได้)
// 1 รอบ = เข็มแกว่งไปมา คลิกขวาตอนเข็มอยู่ในช่องเขียว = ผ่าน 1 ครั้ง

export const PICK = {
  BAR: 21,                          // ความยาวแถบ (ช่อง)
  ZONE_W: [2, 2, 1, 1, 1, 1],       // ความกว้างช่องเขียวตามจำนวนครั้งที่ผ่านติดกัน (ยิ่งผ่านติดยิ่งยาก)
  SPEED_BASE: 0.8,                 // ความเร็วเข็ม (ช่อง/tick)
  SPEED_STEP: 0.07,
  SPEED_JITTER: 0.25,               // ความเร็วแต่ละรอบสุ่ม ±25% (เดาจังหวะยากขึ้น)
  SPEED_WAVE: 0.35,                 // เข็มเร็ว-ช้าเป็นคลื่น ±35% (จับจังหวะยาก)
  ZONE_DRIFT: 0.09,                 // ช่องเขียวเลื่อนไปมาเอง (ช่อง/tick)                 // เร็วขึ้นต่อครั้งที่ผ่านติดกัน
  MAX_STREAK: 5,
  HARD_ZONE: 0,                     // โหมดงัดเอง (hard): ช่องแคบลง
  HARD_SPEED: 1.15,                 //                    และเข็มเร็วขึ้น
  MISS_LOCK: 24,                    // พลาดแล้วคลิกไม่ได้ชั่วคราว (tick)
  HIT_LOCK: 4,                      // กันคลิกซ้ำหลังผ่าน (tick)
  FLIP_CHANCE: 0.08,                // โอกาสเข็มกลับทิศกลางทาง (ต่อ tick เมื่อ streak >= 1)
};

export function newRound(s, rnd = Math.random) {
  const k = Math.min(s.streak, PICK.ZONE_W.length - 1);
  let zw = PICK.ZONE_W[k];
  if (s.hard) zw = Math.max(1, zw + PICK.HARD_ZONE);
  s.zw = zw;
  const margin = 2;
  const range = PICK.BAR - zw - margin * 2;
  s.zs = margin + rnd() * range;
  s.zmin = margin; s.zmax = margin + range;
  s.zv = (rnd() < 0.5 ? -1 : 1) * PICK.ZONE_DRIFT * (0.5 + rnd());
  s.phase = rnd() * Math.PI * 2;
  s.speed = (PICK.SPEED_BASE + PICK.SPEED_STEP * Math.min(s.streak, PICK.MAX_STREAK)) * (s.hard ? PICK.HARD_SPEED : 1) * (1 + (rnd() * 2 - 1) * PICK.SPEED_JITTER);
  s.pos = rnd() < 0.5 ? 0 : PICK.BAR - 1;
  s.dir = s.pos === 0 ? 1 : -1;
}

export function newSession(rnd = Math.random, hard = false) {
  const s = { streak: 0, hard, lockUntil: 0, pos: 0, dir: 1, zs: 0, zv: 0, zmin: 0, zmax: 0, phase: 0, zw: 0, speed: 0 };
  newRound(s, rnd);
  return s;
}

/** ขยับเข็ม 1 tick (เด้งชนขอบ) */
export function step(s, rnd = Math.random) {
  if (s.streak >= 1 && rnd() < PICK.FLIP_CHANCE) s.dir = -s.dir;
  s.phase += 0.3;
  s.pos += s.dir * s.speed * (1 + PICK.SPEED_WAVE * Math.sin(s.phase));
  s.zs += s.zv;
  if (s.zs <= s.zmin) { s.zs = s.zmin; s.zv = Math.abs(s.zv); }
  else if (s.zs >= s.zmax) { s.zs = s.zmax; s.zv = -Math.abs(s.zv); }
  if (s.pos >= PICK.BAR - 1) { s.pos = PICK.BAR - 1; s.dir = -1; }
  else if (s.pos <= 0) { s.pos = 0; s.dir = 1; }
}

export const zoneStart = (s) => Math.round(s.zs);
export const inZone = (s) => {
  const i = Math.round(s.pos), z = zoneStart(s);
  return i >= z && i < z + s.zw;
};

/** คลิก: "locked" | "hit" | "miss" */
export function click(s, now, rnd = Math.random) {
  if (now < s.lockUntil) return { result: "locked" };
  if (inZone(s)) {
    s.streak++;
    s.lockUntil = now + PICK.HIT_LOCK;
    newRound(s, rnd);
    return { result: "hit", streak: s.streak };
  }
  s.streak = 0;
  s.lockUntil = now + PICK.MISS_LOCK;
  newRound(s, rnd);
  return { result: "miss" };
}

/** แถบเข็ม (สีตามรหัส § ของ Minecraft) */
export function render(s) {
  let bar = "";
  const n = Math.round(s.pos);
  for (let i = 0; i < PICK.BAR; i++) {
    const z0 = zoneStart(s);
    const z = i >= z0 && i < z0 + s.zw;
    if (i === n) bar += z ? "§e█" : "§f█";
    else bar += z ? "§a█" : "§8|";
  }
  return bar;
}
