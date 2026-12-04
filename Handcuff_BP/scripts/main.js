import { world, system, ItemStack, EquipmentSlot, MolangVariableMap } from "@minecraft/server";
import { ActionFormData, ModalFormData, FormCancelationReason, uiManager } from "@minecraft/server-ui";
import * as Pick from "./pickLogic.js";
import { ICONS } from "./icons.js";

const VERSION = "v85";
const WATERMARK = "Paul99oK"; // ลายน้ำผู้สร้าง

// ===================== ตั้งค่า (แก้ตรงนี้ได้) =====================
const CFG = {
  CUFF_TICKS: 100,       // เวลาจับ 5 วินาที (20 tick = 1 วิ)
  REACH: 4,              // ระยะเล็งผู้เล่น (บล็อก)
  ACTION_RANGE: 2.5,     // ใส่กุญแจ/พัง/ซ่อม: ห่างเกินนี้ = ยกเลิกทันที
  MOVE_TOLERANCE: 0.15,  // เป้าหมายขยับเกินนี้ = หลุด
  ALERT_CAPTOR: true,    // แจ้งเตือนผู้จับเมื่อมีคนกำลังงัดกุญแจ
  ALERT_RANGE: 12,       // ระยะที่ผู้จับได้ยิน/ได้รับแจ้ง
  // เลือดกุญแจมือ 100% — คนอื่นพัง 10 ครั้ง / ตัวเองพัง 20 ครั้ง / ซ่อม 10 ครั้ง
  HIT_OTHER: 10,         // คนอื่นพัง: ลด % ต่อครั้งที่ผ่าน
  HIT_SELF: 5,           // พังเอง: ลด % ต่อครั้งที่ผ่าน (ครึ่งหนึ่งของคนอื่น)
  REPAIR_STEP: 10,       // ซ่อม: เพิ่ม % ต่อครั้งที่ผ่าน
  COST_HIT: 1,           // ความทนของเหล็กงัด/ประแจที่เสียต่อการผ่าน
  MISS_HEAL: 5,          // พลาดตอน "พัง" (คนอื่น/ตัวเอง): เลือดกุญแจเด้งกลับ +5% (ตอนซ่อมพลาดไม่ลด)
  RING_FALLBACK_SLOT: "head", // กุญแจติดข้อมือต้องใช้ช่องเกราะ 1 ช่อง: ใช้ช่องที่ว่างก่อน ถ้าเกราะเต็มทั้ง 4 ช่อง จะย้ายของช่องนี้เข้ากระเป๋าชั่วคราว (head|chest|legs|feet)
  FRISK_COOLDOWN: 5,     // ถุงมือค้นตัว: คูลดาวน์หลังใช้เสร็จ (วินาที)
  FRISK_TICKS: 60,       // ค้นตัวใช้เวลา 3 วินาที
  FRISK_MODE: "chest",   // "chest" = หน้าต่างกล่องเปิดอัตโนมัติ | "box" = กล่องจริงของเกม (คลิกขวาเปิด) | "form" = หน้าต่างรายการ
  BOX_SECONDS: 90,       // กล่องค้นตัวอยู่ได้นานสุด (วินาที) เกินแล้วหายเอง
  STEAL_WAIT: 5,         // ถุงมือขโมย: ต้องย่อรอก่อนเริ่มขโมย (วินาที)
  STEAL_RANGE: 1.5,      // ถุงมือขโมย: เหยื่อเดินห่างเกินนี้ = ปิดหน้าต่าง + เสียงเตือนทันที
  PURSUIT_RADIUS: 15,    // หลังขโมยเสร็จ: วงรัศมีรอบเหยื่อ (บล็อก) โจรออกนอกวง = เริ่มนับถอยหลัง
  RING_MODE: "player",   // "player" = เส้นวงให้เห็นเฉพาะโจรกับเหยื่อ (อนุภาคเส้นยาว) | "entity" = เส้นเอนทิตีจริง ทุกคนเห็น
  PURSUIT_HEIGHT: 4,     // ความสูงของวง (บล็อกเหนือ/ใต้ตัวเหยื่อ) กันโจรปีนบันได/หอสูงแล้วยังอยู่ในวง
  PURSUIT_OUT_SECONDS: 20, // โจรอยู่นอกวงครบเท่านี้ = เหยื่อเสียของถาวร
  PURSUIT_MAX_SECONDS: 180, // เวลาไล่ล่าสูงสุด (กันค้าง) หมด = เหยื่อเสียของถาวร
  PURSUIT_FREEZE_VICTIM: 0.5, // เหยื่อขยับไม่ได้ทันทีหลังถูกขโมยเสร็จ (วินาที)
  PURSUIT_FREEZE_THIEF: 3,    // โจรขยับไม่ได้เมื่อถูกเหยื่อตี (วินาที) — อนิเมชันคุกเข่ายาว 3 วิ (animation.cuff.kneel)
  PURSUIT_HIT_COOLDOWN: 15,   // เหยื่อตีสวนให้โจรขยับไม่ได้ได้อีกครั้งหลังกี่วินาที
  RECOVER_SECONDS: 2,    // เหยื่อคลิกขวาที่ตัวโจรค้างไว้ครบเท่านี้ = ได้ของคืนครบ
  RECOVER_RANGE: 1.5,
  STEAL_SECONDS: 10,      // ถุงมือขโมย: เวลาขโมยต่อครั้ง (วินาที)
  STEAL_COOLDOWN: 30,    // คูลดาวน์หลังใช้ (วินาที)
  STEAL_STUN: 7,         // เหยื่อจับได้ (ย่อ+เงยหน้า+กระโดด) → ขโมยโดนช็อต (วินาที)
  FRISK_CONFIRM: true,   // ถามยืนยันก่อนยึด (หน้าต่าง "คุณต้องการยึด ... หรือไม่" พร้อมรูปไอเท็ม)
  FRISK_CONFISCATE: true, // ในหน้าต่างค้นตัว แตะรายการเพื่อยึดของ (ปิดได้ = ดูอย่างเดียว)
  DECOY_SECONDS: 30,     // กระป๋องหลอก 1 อัน = หลอก 30 วิ (กินเพิ่ม = บวกเวลาต่อ)
  COST_MISS: 1,          // ... และต่อการพลาด (ของทนสูงสุด 30)
  TASER_RANGE: 15,       // ระยะยิงปืนช็อต (บล็อก)
  TASER_SPEED: 1.4,      // ความเร็วหัวช็อต (บล็อก/tick)
  WIRE_MAX: 20,          // สายช็อตยาวสุด เกินนี้สายขาด
  CHAIN_LENGTHS: [3, 2, 1], // ความยาวโซ่ (บล็อก) — ผู้ล่ามกดย่อเพื่อสลับ 3 → 2 → 1 → 3 …
  CHAIN_BREAK: 20,       // ห่างเกินนี้โซ่ขาด
  CANISTER_FUSE: 30,     // ตกพื้นแล้วรอ 1.5 วินาทีก่อนปล่อยไฟ
  CANISTER_RADIUS: 4,    // รัศมีช็อตของกระป๋อง (บล็อก)
  BROKEN_LIFETIME: 600,  // กุญแจมือที่พังตกอยู่บนพื้น 30 วินาที (tick)
};
const CUFF_ID = "cuff:handcuffs";
const KEY_ID = "cuff:handcuff_key";
const PICK_ID = "cuff:lockpick";
const WRENCH_ID = "cuff:tension_wrench"; // ประแจซ่อมกุญแจมือ (คง id เดิมไว้เพื่อให้ของเก่าในโลกไม่หาย)
const CHAIN_ID = "cuff:chain";
const SHACKLE_ID = "cuff:shackle";           // กุญแจมือล่ามโซ่ (ข้างเดียว)
const SHACKLE_WORN = "cuff:shackle_worn";   // ไอเท็มล็อกช่องมือซ้ายของคนที่ถูกล่ามโซ่
const SH_PROP = "cuff:shackled";
const SKEY_ID = "cuff:shackle_key";         // กุญแจไขกุญแจมือล่ามโซ่ (สีส้ม)
const CANISTER_ID = "cuff:stun_canister"; // ระเบิดไฟฟ้า (คง id เดิม)
const BATON_ID = "cuff:stun_baton";
const DECOY_ID = "cuff:decoy_can";
const GLOVE_ID = "cuff:search_gloves"; // ถุงมือค้นตัว
const STEAL_ID = "cuff:steal_gloves";   // ถุงมือขโมย
const BROKEN_ID = "cuff:broken_handcuffs";
const TAG_MARK = "§8[§aกุญแจ§8]";
const KEY_LORE = "§8id:";
const PROP = "cuff:captives";

// อนิเมชันอยู่ใน Resource Pack (animations/cuff.animation.json)
const ANIM = {
  in: "animation.cuff.hands_behind_in",     // มือค่อยๆ ไขว้ไปข้างหลัง
  hold: "animation.cuff.hands_behind_hold", // ค้างท่ามือไขว้หลัง
  out: "animation.cuff.hands_behind_out",   // มือค่อยๆ กลับมาเอง
  police: "animation.cuff.police_cuff",     // ท่าตำรวจใส่/ปลดกุญแจมือ
  pick: "animation.cuff.picking",           // มือสั่นขณะงัดกุญแจ
  taser: "animation.cuff.taser_fire",       // ท่ายกปืนช็อตเล็งและยิง
  kneel: "animation.cuff.kneel",            // ท่าคุกเข่าตอนถูกตรึงหลังขโมย
  stun: "animation.cuff.stunned",           // ท่าชักกระตุกตอนโดนช็อต
  chain: "animation.cuff.chain_hold",       // ท่าถือโซ่ล่ามผู้ถูกจับ
};

let DEBUG = false;

/** captorId -> { targetId, targetName, ticks, x, y, z, broken } */
const arrests = new Map();
/** targetId -> เซสชันพัง/ซ่อม { mode: break|repair|self, workerId, targetId, ...สถานะมินิเกม } */
const works = new Map();
/** workerId -> targetId (คนที่กำลังพัง/ซ่อมอยู่) */
const workerOf = new Map();
const lastClick = new Map();
/** targetId -> เลือดล่าสุดของผู้ถูกพัง/ซ่อม (ไว้คืนเลือดถ้าผู้ตีเผลอตีโดน) */
const lastHp = new Map();
/** targetId -> { captorId, captorName, name, animReady } */
const captives = new Map();

// ===================== ตัวช่วย =====================
// subscribe แบบปลอดภัย: ถ้าเวอร์ชันเกมไม่มีอีเวนต์นี้ สคริปต์จะไม่พังทั้งก้อน
function safeSub(group, name, fn) {
  try {
    const ev = group && group[name];
    if (!ev || typeof ev.subscribe !== "function") {
      console.warn(`[cuff] event not available: ${name}`);
      return false;
    }
    ev.subscribe((e) => {
      try { fn(e); } catch (err) { console.warn(`[cuff] error in ${name}: ${err}`); }
    });
    return true;
  } catch (err) {
    console.warn(`[cuff] subscribe failed for ${name}: ${err}`);
    return false;
  }
}

const getPlayer = (id) => world.getAllPlayers().find((p) => p.id === id);
const dbg = (p, text) => { if (DEBUG) { try { p.sendMessage("§8[debug] " + text); } catch {} } };

function mainHand(p) {
  try {
    return p.getComponent("minecraft:inventory").container.getItem(p.selectedSlotIndex);
  } catch {
    return undefined;
  }
}
function actionbar(p, text) {
  try { p.onScreenDisplay.setActionBar(text); } catch {}
}
function say(p, text) {
  try {
    p.onScreenDisplay.setTitle(text, { fadeInDuration: 5, stayDuration: 50, fadeOutDuration: 15 });
  } catch {}
  try { p.sendMessage(text); } catch {}
}
function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
function run(entity, cmd) {
  try { entity.runCommand(cmd); } catch {}
}
function aimedPlayer(p) {
  try {
    const hit = p
      .getEntitiesFromViewDirection({ maxDistance: CFG.REACH, type: "minecraft:player" })
      .find((r) => r.entity.id !== p.id);
    return hit ? hit.entity : undefined;
  } catch {
    return undefined;
  }
}

function* slotsOf(p) {
  const inv = p.getComponent("minecraft:inventory")?.container;
  if (inv) {
    for (let i = 0; i < inv.size; i++) {
      const item = inv.getItem(i);
      if (item) yield { item, set: (v) => inv.setItem(i, v) };
    }
  }
  try {
    const eq = p.getComponent("minecraft:equippable");
    const off = eq?.getEquipment(EquipmentSlot.Offhand);
    if (off) yield { item: off, set: (v) => eq.setEquipment(EquipmentSlot.Offhand, v) };
  } catch {}
}

// ===================== อนิเมชัน (ผู้เล่นจริง) =====================
function playAnim(p, anim, stop, controller, blendOut) {
  run(p, `playanimation @s ${anim} none ${blendOut} "${stop}" ${controller}`);
}
const animIn = (p) => playAnim(p, ANIM.in, "!query.is_alive", "cuff_hands", 0.2);
const animHold = (p) => playAnim(p, ANIM.hold, "!query.is_alive", "cuff_hands", 0.2);
const animOut = (p) => playAnim(p, ANIM.out, "query.all_animations_finished", "cuff_hands", 0);
const animPick = (p) => playAnim(p, ANIM.pick, "query.all_animations_finished", "cuff_hands", 0.1);
const animPolice = (p) => playAnim(p, ANIM.police, "query.all_animations_finished", "cuff_police", 0);

// ===================== ระบบกุญแจ =====================
function makeKey(name, id, kind) {
  const key = new ItemStack(kind === "shackle" ? SKEY_ID : KEY_ID, 1);
  key.nameTag = kind === "shackle" ? `§6กุญแจล่ามโซ่: §f${name}` : `§eกุญแจมือ: §f${name}`;
  key.setLore([`§7ไขได้เฉพาะ ${name}`, KEY_LORE + id]);
  return key;
}
function keyTarget(item) {
  if (!item || (item.typeId !== KEY_ID && item.typeId !== SKEY_ID)) return undefined;
  const line = item.getLore().find((l) => l.startsWith(KEY_LORE));
  return line ? line.slice(KEY_LORE.length) : undefined;
}
function giveKey(p, key) {
  const left = p.getComponent("minecraft:inventory").container.addItem(key);
  if (left) p.dimension.spawnItem(left, p.location);
}
function hasKey(p, targetId) {
  for (const s of slotsOf(p)) if (keyTarget(s.item) === targetId) return true;
  return false;
}
// กุญแจธรรมดา: ไม่ผูกกับใคร (ไม่มี id ใน lore) ไขอะไรไม่ได้
function plainKey() {
  const k = new ItemStack(KEY_ID, 1);
  k.nameTag = "§7กุญแจธรรมดา";
  k.setLore(["§8กุญแจมือที่ผูกไว้ถูกพังไปแล้ว", "§8ไขอะไรไม่ได้อีก"]);
  return k;
}
// convert = true: กุญแจในกระเป๋าของใครก็ตามไม่หาย แต่กลายเป็นกุญแจธรรมดา (ใช้ตอนกุญแจมือถูกพัง/แหก)
function removeAllKeys(targetId, convert = false) {
  for (const p of world.getAllPlayers()) {
    for (const s of [...slotsOf(p)]) if (keyTarget(s.item) === targetId) s.set(convert ? plainKey() : undefined);
  }
  for (const dimId of ["overworld", "nether", "the_end"]) {
    try {
      for (const e of world.getDimension(dimId).getEntities({ type: "minecraft:item" })) {
        const it = e.getComponent("minecraft:item")?.itemStack;
        if (keyTarget(it) === targetId) e.remove();
      }
    } catch {}
  }
}

// ===================== บันทึกสถานะ =====================
function save() {
  try { world.setDynamicProperty(PROP, JSON.stringify([...captives])); } catch {}
  saveShackled();
}
function load() {
  try {
    const raw = world.getDynamicProperty(PROP);
    if (typeof raw === "string") for (const [k, v] of JSON.parse(raw)) { if (typeof v.hp !== "number") v.hp = 100; captives.set(k, v); }
  } catch {}
}
system.run(load);
system.run(() => loadShackled());
// ลบข้อโซ่ที่ค้างอยู่ในโลก (เช่นตอนเซิร์ฟเวอร์ปิดกลางคัน)
system.runTimeout(() => {
  for (const d of ["overworld", "nether", "the_end"]) {
    for (const t of ["cuff:chain_link_a", "cuff:chain_link_b", "cuff:search_box", "cuff:ring_red", "cuff:ring_green"]) {
      try { for (const e of world.getDimension(d).getEntities({ type: t })) { try { e.remove(); } catch {} } } catch {}
    }
  }
}, 40);
system.runTimeout(() => { for (const id of captives.keys()) updateTag(id); for (const id of shackled.keys()) updateTag(id); }, 60);

// ===================== เริ่ม / ยกเลิก / จบการจับ =====================
// ระหว่างไล่ล่า (ทั้งเหยื่อและโจร) ห้ามใช้ถุงมือค้นตัว / ถุงมือขโมย / กุญแจมือ
const inPursuit = (id) => { if (pursuits.has(id)) return true; for (const pu of pursuits.values()) if (pu.victimId === id) return true; return false; };
const PURSUIT_BAN = "§cใช้ไม่ได้ระหว่างถูกขโมย/หนี (ถุงมือค้นตัว ถุงมือขโมย กุญแจมือ)";
const banMsg = (p) => { actionbar(p, PURSUIT_BAN); try { p.sendMessage(PURSUIT_BAN); } catch {} };
function startArrest(captor, target, kind = "cuff") {
  if (inPursuit(captor.id)) return banMsg(captor);
  if (captor.id === target.id || arrests.has(captor.id)) return;
  if (captives.has(captor.id)) return actionbar(captor, "§cคุณถูกจับอยู่ ใช้กุญแจมือไม่ได้");
  if (captives.has(target.id)) return actionbar(captor, "§cผู้เล่นคนนี้ถูกจับอยู่แล้ว");
  if (shackled.has(target.id)) return actionbar(captor, "§cผู้เล่นคนนี้ถูกล่ามโซ่อยู่แล้ว (ปลดด้วยกุญแจก่อน)");
  if (captor.dimension.id !== target.dimension.id || dist(captor.location, target.location) > CFG.ACTION_RANGE) {
    return actionbar(captor, `§cเข้าใกล้ ${target.name} อีกหน่อย (ภายใน ${CFG.ACTION_RANGE} บล็อก)`);
  }
  for (const a of arrests.values()) {
    if (a.targetId === target.id) return actionbar(captor, "§cมีคนกำลังจับผู้เล่นคนนี้อยู่");
  }
  const l = target.location;
  arrests.set(captor.id, {
    targetId: target.id, targetName: target.name,
    ticks: 0, x: l.x, y: l.y, z: l.z, broken: false, kind,
  });
  run(captor, "playsound random.click @a ~ ~ ~ 1 0.8");
  try { captor.sendMessage(kind === "shackle" ? `§6เริ่มล่ามโซ่ ${target.name} — อย่าขยับ 5 วินาที` : `§aเริ่มจับกุม ${target.name} — อย่าขยับ 5 วินาที`); } catch {}
  try { target.sendMessage(kind === "shackle" ? "§6⚠ มีคนกำลังจะล่ามโซ่คุณ! อย่าขยับ" : "§c⚠ มีคนกำลังจะจับคุณ! อย่าขยับ"); } catch {}
}

function cancelArrest(captorId, reason) {
  const a = arrests.get(captorId);
  if (!a) return;
  arrests.delete(captorId);
  const c = getPlayer(captorId), t = getPlayer(a.targetId);
  if (c) actionbar(c, `§cยกเลิก${a.kind === "shackle" ? "การล่ามโซ่" : "การจับกุม"}: ${reason}`);
  if (t) actionbar(t, "§aคุณหลุดแล้ว!");
}

// ใช้กุญแจมือแล้วหายไปจากมือ (ได้คืนเมื่อปลดด้วยกุญแจไข)
function consumeHeld(p, typeId) {
  try {
    const inv = p.getComponent("minecraft:inventory").container;
    const slot = p.selectedSlotIndex;
    const it = inv.getItem(slot);
    if (it && it.typeId === typeId) { inv.setItem(slot, undefined); return true; }
  } catch {}
  return false;
}

// กุญแจมือที่ถูกพัง: ไม่ได้คืน — ชิ้นส่วนกระเด็นตกพื้นอยู่ 30 วินาที
function dropBroken(t) {
  const l = t.location;
  const dim = t.dimension;
  for (let i = 0; i < 8; i++) spark(dim, { x: l.x + (Math.random() - 0.5) * 0.8, y: l.y + 0.8 + Math.random() * 0.6, z: l.z + (Math.random() - 0.5) * 0.8 }, "minecraft:crit_particle");
  spark(dim, { x: l.x, y: l.y + 1, z: l.z }, "minecraft:basic_smoke_particle");
  try {
    const it = new ItemStack(BROKEN_ID, 1);
    it.nameTag = "§7กุญแจมือที่พังแล้ว";
    const e = dim.spawnItem(it, { x: l.x, y: l.y + 1.2, z: l.z });
    try { e.applyImpulse({ x: (Math.random() - 0.5) * 0.2, y: 0.3, z: (Math.random() - 0.5) * 0.2 }); } catch {}
    system.runTimeout(() => { // ตกกระทบพื้น
      try { dim.playSound("random.anvil_land", e.location, { volume: 0.4, pitch: 1.9 }); } catch {}
      try { spark(dim, e.location, "minecraft:crit_particle"); } catch {}
    }, 12);
    system.runTimeout(() => {
      try {
        const v = typeof e.isValid === "function" ? e.isValid() : e.isValid;
        if (v) { spark(dim, e.location, "minecraft:basic_smoke_particle"); e.remove(); }
      } catch {}
    }, CFG.BROKEN_LIFETIME);
  } catch {}
}

function capture(captor, target) {
  arrests.delete(captor.id);
  const now = system.currentTick;
  captives.set(target.id, { captorId: captor.id, captorName: captor.name, name: target.name, animReady: now + 30, hp: 100, tag: baseTag(target), cuff: consumeHeld(captor, CUFF_ID) });
  save();
  updateTag(target.id);

  // ตำรวจทำท่าใส่กุญแจมือ -> คนถูกจับเอามือไขว้ไปข้างหลัง -> ค้างท่า
  animPolice(captor);
  system.runTimeout(() => {
    const t = getPlayer(target.id);
    if (!t || !captives.has(target.id)) return;
    animIn(t);
    run(t, "playsound random.anvil_land @a ~ ~ ~ 1 1.8");
    run(t, "camerashake add @s 0.2 0.3 positional");
    try {
      t.dimension.spawnParticle("minecraft:villager_angry", { x: t.location.x, y: t.location.y + 1.6, z: t.location.z });
    } catch {}
  }, 8);
  system.runTimeout(() => {
    const t = getPlayer(target.id);
    if (t && captives.has(target.id)) animHold(t);
  }, 24);

  giveKey(captor, makeKey(target.name, target.id));
  say(target, "§cคุณถูกจับ");
  say(captor, `§aคุณจับกุม ${target.name} แล้ว (กุญแจมือจะได้คืนเมื่อปลดด้วยกุญแจไข)`);
}

// เสียงตอนปล่อยตัว: ปกติ = ไขกุญแจ, escaped = แหกเอง (เสียงเหล็กหัก/สะบัด)
function releaseSounds(target, releaser, escaped) {
  const snd = (who, name, vol, pitch) => run(who, `playsound ${name} @a ~ ~ ~ ${vol} ${pitch}`);
  if (escaped) {
    snd(target, "random.break", 0.7, 1.4);
    system.runTimeout(() => { const t = getPlayer(target.id); if (t) snd(t, "random.door_open", 0.8, 1.7); }, 4);
    system.runTimeout(() => { const t = getPlayer(target.id); if (t) snd(t, "random.levelup", 0.6, 1.6); }, 9);
  } else {
    snd(releaser || target, "random.click", 1, 1.5);
    system.runTimeout(() => { const t = getPlayer(target.id); if (t) snd(t, "armor.equip_iron", 1, 0.7); }, 4);
    system.runTimeout(() => { const t = getPlayer(target.id); if (t) snd(t, "random.door_open", 0.7, 1.8); }, 7);
    system.runTimeout(() => { const t = getPlayer(target.id); if (t) snd(t, "random.orb", 0.8, 1.1); }, 12);
  }
}

function release(targetId, releaser, escaped = false) {
  const c = captives.get(targetId);
  if (!c) return;
  captives.delete(targetId);
  endWork(targetId);
  frisks.delete(targetId);
  killChain(targetId);
  save();
  const sndTarget = getPlayer(targetId);
  if (sndTarget) { releaseSounds(sndTarget, releaser, escaped); restoreTag(sndTarget, c); }

  if (c.cuff) {
    if (escaped) {
      if (sndTarget) dropBroken(sndTarget);
    } else {
      const r = releaser || getPlayer(c.captorId);
      if (r) {
        giveKey(r, new ItemStack(CUFF_ID, 1));
        try { r.sendMessage("§aได้รับกุญแจมือคืนแล้ว"); } catch {}
      }
    }
  }
  const holders = world.getAllPlayers().filter((p) => hasKey(p, targetId));
  removeAllKeys(targetId, escaped);

  // ตำรวจทำท่าปลดกุญแจ -> มือคนถูกปล่อยค่อยๆ กลับมาเอง (ไม่วาร์ป)
  if (releaser) animPolice(releaser);
  const target = getPlayer(targetId);
  if (target) {
    for (const e of ["slowness", "weakness", "mining_fatigue"]) { try { target.removeEffect(e); } catch {} }
    system.runTimeout(() => {
      const t = getPlayer(targetId);
      if (t) animOut(t);
    }, 6);
    say(target, "§aคุณถูกปล่อยแล้ว");
  }
  for (const h of holders) {
    if (releaser && h.id === releaser.id) continue;
    if (h.id === targetId) continue;
    say(h, escaped ? `§e${c.name} แหกกุญแจมือหลุดแล้ว — กุญแจของคุณกลายเป็นกุญแจธรรมดา` : `§e${c.name} ถูกปล่อยแล้ว`);
  }
  if (releaser) say(releaser, `§aคุณได้ปล่อยผู้เล่น ${c.name} แล้ว`);
}

// ===================== ระบบพัง / ซ่อมกุญแจมือ =====================
// เลือดกุญแจมือ (hp 0-100) แสดงเป็นหลอดเขียวเหนือหัวคนที่ถูกจับ (nameTag) และบน actionbar ของเจ้าตัว
//   เหล็กงัด: คนอื่นพัง (ลด HIT_OTHER ต่อครั้ง) / พังเอง (ลด HIT_SELF ต่อครั้ง)
//   ประแจ:    ซ่อม (เพิ่ม REPAIR_STEP ต่อครั้ง)
// แต่ละ "ครั้ง" = ผ่านมินิเกมเข็ม 1 รอบ (คลิกขวาตอนเข็มอยู่ในช่องเขียว)
const isTool = (item) => !!item && (item.typeId === PICK_ID || item.typeId === WRENCH_ID);
const MODE_TOOL = { break: PICK_ID, self: PICK_ID, repair: WRENCH_ID };
const MODE_LABEL = { break: "พังกุญแจ", self: "งัดกุญแจ", repair: "ซ่อมกุญแจ" };

function cuffBar(hp, len = 10) {
  const n = Math.ceil((Math.max(0, Math.min(100, hp)) / 100) * len);
  return "§a" + "█".repeat(n) + "§8" + "█".repeat(len - n);
}
function baseTag(p) {
  const raw = p.nameTag || p.name;
  return raw.includes(TAG_MARK) ? p.name : raw.split("\n")[0];
}
const decoyOn = (c) => (c.decoyUntil || 0) > system.currentTick;
const cuffRec = (id) => captives.get(id) || shackled.get(id);
function updateTag(id) {
  const t = getPlayer(id), c = cuffRec(id);
  if (!t || !c) return;
  const shown = decoyOn(c) ? 100 : c.hp; // กระป๋องหลอก: คนอื่นเห็น 100%
  const mark = captives.has(id) ? TAG_MARK : "§8[§6ล่ามโซ่§8]";
  try { t.nameTag = `${c.tag || c.name}\n${mark} ${cuffBar(shown)} §f${Math.ceil(shown)}%`; } catch {}
}
function restoreTag(t, c) {
  try { t.nameTag = (c && c.tag) || t.name; } catch {}
}

// ลดความทนของเครื่องมือที่ถืออยู่ ถ้าหมดก็หัก (คืน true ถ้าหัก)
function damageTool(p, typeId, amount) {
  if (amount <= 0) return false;
  try {
    const slot = p.selectedSlotIndex;
    const inv = p.getComponent("minecraft:inventory").container;
    const item = inv.getItem(slot);
    if (!item || item.typeId !== typeId) return false;
    const d = item.getComponent("minecraft:durability");
    if (d.damage + amount >= d.maxDurability) {
      inv.setItem(slot, undefined);
      run(p, "playsound random.break @a ~ ~ ~ 1 1");
      say(p, "§cเครื่องมือหักแล้ว!");
      return true;
    }
    d.damage += amount;
    inv.setItem(slot, item);
  } catch {}
  return false;
}

function endWork(targetId) {
  const s = works.get(targetId);
  if (!s) return undefined;
  works.delete(targetId);
  workerOf.delete(s.workerId);
  return s;
}

// ยกเลิกเซสชัน พร้อมแจ้งทั้งสองฝ่าย
function cancelWork(targetId, reason) {
  const s = endWork(targetId);
  if (!s) return;
  const w = getPlayer(s.workerId), t = getPlayer(targetId);
  if (w) actionbar(w, `§cยกเลิก${MODE_LABEL[s.mode]}: ${reason}`);
  if (t && s.mode !== "self") actionbar(t, `§aหยุด${MODE_LABEL[s.mode]}กุญแจมือคุณแล้ว`);
}
function dropWorksOf(playerId) {
  for (const [tid, s] of [...works]) if (tid === playerId || s.workerId === playerId) endWork(tid);
}

function startWork(worker, target, mode) {
  const c = cuffRec(target.id);
  if (!c) return;
  if (works.has(target.id)) return actionbar(worker, "§cมีคนกำลังทำอะไรกับกุญแจมือคนนี้อยู่");
  if (mode !== "self" && (worker.dimension.id !== target.dimension.id || dist(worker.location, target.location) > CFG.ACTION_RANGE)) {
    return actionbar(worker, `§cเข้าใกล้ ${target.name} อีกหน่อย (ภายใน ${CFG.ACTION_RANGE} บล็อก)`);
  }
  if (mode === "repair" && c.hp >= 100) return actionbar(worker, "§aกุญแจมือสภาพสมบูรณ์อยู่แล้ว");
  const s = Pick.newSession(Math.random, mode === "self");
  Object.assign(s, { mode, workerId: worker.id, targetId: target.id, started: system.currentTick, lastAlert: -999 });
  works.set(target.id, s);
  workerOf.set(worker.id, target.id);
  run(worker, "playsound random.click @a ~ ~ ~ 0.8 0.6");
  if (mode === "self") {
    animPick(worker);
    system.runTimeout(() => { const t = getPlayer(worker.id); if (t && captives.has(t.id)) animHold(t); }, 12);
    try { worker.sendMessage("§eเริ่มงัดกุญแจมือ — กด คลิกซ้าย/ขวา เมื่อเข็มอยู่ในช่องเขียว (ย่อตัว/Shift = ยกเลิก)"); } catch {}
  } else {
    const verb = mode === "repair" ? "ซ่อม" : "พัง";
    try { worker.sendMessage(`§eเริ่ม${verb}กุญแจมือของ ${target.name} — กด คลิกซ้าย/ขวา เมื่อเข็มอยู่ในช่องเขียว (ย่อตัว/Shift = ยกเลิก)`); } catch {}
    try { target.sendMessage(`§e${worker.name} กำลัง${verb}กุญแจมือของคุณ! (คลิกซ้าย/ขวา หรือย่อตัวเพื่อยกเลิก)`); } catch {}
  }
}

// ผ่าน/พลาด 1 ครั้ง
function attempt(s, actor) {
  const r = Pick.click(s, system.currentTick);
  if (r.result === "locked") return;
  const c = cuffRec(s.targetId), target = getPlayer(s.targetId);
  if (!c || !target) return endWork(s.targetId);
  const l = target.location;
  if (s.mode === "self") {
    animPick(actor);
    system.runTimeout(() => { const t = getPlayer(actor.id); if (t && captives.has(t.id)) animHold(t); }, 12);
  } else {
    animPolice(actor);
  }
  if (r.result === "hit") {
    const delta = s.mode === "repair" ? CFG.REPAIR_STEP : s.mode === "self" ? -CFG.HIT_SELF : -CFG.HIT_OTHER;
    c.hp = Math.max(0, Math.min(100, c.hp + delta));
    save();
    updateTag(target.id);
    if (s.mode === "repair") {
      run(actor, `playsound random.anvil_use @a ~ ~ ~ 0.4 ${(1.4 + c.hp / 200).toFixed(2)}`);
      run(actor, "playsound random.click @a ~ ~ ~ 1 1.8");
    } else {
      run(target, `playsound random.click @a ~ ~ ~ 1 ${(0.8 + (100 - c.hp) / 150).toFixed(2)}`);
      run(target, "playsound random.anvil_land @a ~ ~ ~ 0.3 1.6");
      run(target, "camerashake add @s 0.12 0.15 positional");
    }
    try { target.dimension.spawnParticle(s.mode === "repair" ? "minecraft:villager_happy" : "minecraft:crit_particle", { x: l.x, y: l.y + 1.0, z: l.z }); } catch {}
  } else {
    run(actor, "playsound step.chain @a ~ ~ ~ 1 0.6");
    run(actor, "playsound random.anvil_land @a ~ ~ ~ 0.3 1.9");
    if (s.mode !== "repair" && c.hp < 100) { // พลาดตอนพัง = กุญแจฟื้น +5% (ซ่อมพลาดไม่ลด)
      c.hp = Math.min(100, c.hp + CFG.MISS_HEAL);
      save();
      updateTag(target.id);
    }
    try { actor.dimension.spawnParticle("minecraft:basic_smoke_particle", { x: actor.location.x, y: actor.location.y + 1.0, z: actor.location.z }); } catch {}
  }
  const broke = damageTool(actor, MODE_TOOL[s.mode], r.result === "hit" ? CFG.COST_HIT : CFG.COST_MISS);

  if (c.hp <= 0) {
    endWork(target.id);
    if (s.mode !== "self") say(actor, `§aพังกุญแจมือของ ${target.name} แล้ว!`);
    say(target, "§aกุญแจมือพังแล้ว!");
    if (shackled.has(target.id)) return unshackle(target.id, undefined, false, true);
    return release(target.id, undefined, true);
  }
  if (s.mode === "repair" && c.hp >= 100) {
    endWork(target.id);
    say(actor, `§aซ่อมกุญแจมือของ ${target.name} จนเต็มแล้ว`);
    try { target.sendMessage("§aกุญแจมือของคุณถูกซ่อมจนเต็ม"); } catch {}
    run(actor, "playsound random.orb @a ~ ~ ~ 1 1.2");
    return;
  }
  if (broke) cancelWork(target.id, "เครื่องมือหัก");
}

// ตัวกลางจัดการ "คลิกขวา" ทุกทาง (คืน true = จัดการแล้ว ไม่ต้องทำต่อ)
function handleClick(p, item, hint) {
  const tool = isTool(item) ? item.typeId : undefined;
  const isCap = captives.has(p.id);
  const isShk = shackled.has(p.id) && !isCap;
  const gun = isTaser(item), chainItem = isChain(item), can = isCanister(item), dec = isDecoy(item), glove = isGlove(item), sglove = isStealGlove(item);
  if (!isCap && !(isShk && tool) && !(isShk && (isGlove(item) || isStealGlove(item))) && !tool && !gun && !chainItem && !can && !dec && !glove && !sglove && !workerOf.has(p.id)) return false;
  const now = system.currentTick;
  if (now - (lastClick.get(p.id) ?? -99) < 3) return true; // อีเวนต์เดียวกันที่เด้งมาหลายทาง
  lastClick.set(p.id, now);
  if (dec) { startEat(p, item); return true; }
  if (sglove) {
    if (isCap || isShk) { actionbar(p, isCap ? "§cคุณถูกจับอยู่ ขโมยไม่ได้" : "§cมือคุณถูกล่ามโซ่ ใช้ถุงมือขโมยไม่ได้"); return true; }
    const tg = hint && hint.typeId === "minecraft:player" ? hint : aimedPlayer(p);
    if (!tg) actionbar(p, "§cเล็งไปที่ผู้เล่นที่จะขโมยแล้วคลิกขวาด้วยถุงมือขโมย");
    else startSteal(p, tg);
    return true;
  }
  if (glove) {
    if (isCap || isShk) { actionbar(p, isCap ? "§cคุณถูกจับอยู่ ค้นตัวคนอื่นไม่ได้" : "§cมือคุณถูกล่ามโซ่ ใช้ถุงมือค้นตัวไม่ได้"); return true; }
    const tg = hint && hint.typeId === "minecraft:player" ? hint : aimedPlayer(p);
    if (!tg) actionbar(p, "§cเล็งไปที่ผู้เล่นที่จะค้นตัวแล้วคลิกขวาด้วยถุงมือค้นตัว");
    else startFrisk(p, tg);
    return true;
  }
  if (gun) { fireTaser(p, item); return true; }
  if (can) { throwCanister(p, item); return true; }
  if (chainItem) { chainClick(p, item, hint); return true; }

  if (isCap || isShk) {
    const s = works.get(p.id);
    if (s && s.workerId !== p.id) { cancelWork(p.id, "ผู้ถูกจับยกเลิก"); return true; }
    if (s) { if (tool === PICK_ID) attempt(s, p); return true; }
    if (tool === PICK_ID) startWork(p, p, "self");
    else if (tool === WRENCH_ID) actionbar(p, "§cประแจใช้ซ่อมกุญแจมือของคนอื่นเท่านั้น");
    else if (isCap) actionbar(p, "§cคุณถูกกุญแจมือล็อกอยู่ — ถือเหล็กงัดกุญแจแล้วกด คลิกซ้าย/ขวา เพื่อแหก");
    return true;
  }

  const mine = workerOf.has(p.id) ? works.get(workerOf.get(p.id)) : undefined;
  if (mine) {
    if (tool === MODE_TOOL[mine.mode]) attempt(mine, p);
    return true;
  }
  if (!tool) return false;
  const target = hint && hint.typeId === "minecraft:player" ? hint : aimedPlayer(p);
  if (!target) actionbar(p, "§cเล็งไปที่ผู้เล่นที่ถูกจับก่อนแล้วกด คลิกซ้าย/ขวา");
  else if (!cuffRec(target.id)) actionbar(p, `§c${target.name} ไม่ได้ถูกจับ/ล่ามโซ่อยู่`);
  else startWork(p, target, tool === PICK_ID ? "break" : "repair");
  return true;
}

function tickWorks() {
  const now = system.currentTick;
  for (const [tid, s] of [...works]) {
    const t = getPlayer(tid), w = getPlayer(s.workerId), c = cuffRec(tid);
    if (!t || !w || !c) { endWork(tid); continue; }
    const held = mainHand(w);
    if (!held || held.typeId !== MODE_TOOL[s.mode]) { cancelWork(tid, "เก็บอุปกรณ์"); continue; }
    if (w.isSneaking && now - s.started > 6) { cancelWork(tid, "ยกเลิกเอง"); continue; }
    if (s.mode !== "self" && t.isSneaking && now - s.started > 6) { cancelWork(tid, "ผู้ถูกจับยกเลิก (ย่อตัว)"); continue; }
    if (stuns.has(s.workerId)) { cancelWork(tid, "ถูกช็อต"); continue; }
    if (s.mode !== "self" && (w.dimension.id !== t.dimension.id || dist(w.location, t.location) > CFG.ACTION_RANGE)) {
      cancelWork(tid, "ห่างเกิน 2.5 บล็อก"); continue;
    }
    Pick.step(s);
    try { if (s.mode !== "self") lastHp.set(tid, t.getComponent("minecraft:health").currentValue); } catch {}
    // คนถูกทำ: เดินช้ามาก (ตีไม่ได้อยู่แล้วจาก weakness)
    if (s.mode !== "self" && now % 5 === 0) {
      try { t.addEffect("slowness", 12, { amplifier: 5, showParticles: false }); } catch {}
    }
    if (now % 2 === 0) {
      actionbar(w, `§7${MODE_LABEL[s.mode]} §8[${Pick.render(s)}§8] §e×${s.streak} §7| กุญแจ §f${Math.ceil(c.hp)}% §8(กด คลิกซ้าย/ขวา | Shift=ยกเลิก)`);
    }
    if (s.mode === "self" && now % 15 === 0) run(w, "playsound random.click @a ~ ~ ~ 0.25 0.5");
    // แจ้งผู้จับ เมื่อมีคนพัง/งัดกุญแจ (ไม่แจ้งตอนซ่อม)
    if (CFG.ALERT_CAPTOR && s.mode !== "repair" && now - s.lastAlert >= 40) {
      s.lastAlert = now;
      const captor = getPlayer(c.captorId);
      if (captor && captor.id !== w.id && captor.dimension.id === t.dimension.id && dist(captor.location, t.location) <= CFG.ALERT_RANGE) {
        actionbar(captor, `§c⚠ ${w.name} กำลังพังกุญแจมือของ ${t.name}!`);
        run(captor, "playsound note.hat @s ~ ~ ~ 1 0.8");
      }
    }
  }
}

// ผู้พัง/ซ่อมถูกตี = เสียสมาธิ
safeSub(world.afterEvents, "entityHurt", ({ hurtEntity }) => {
  if (hurtEntity && hurtEntity.typeId === "minecraft:player" && workerOf.has(hurtEntity.id)) {
    cancelWork(workerOf.get(hurtEntity.id), "เสียสมาธิ");
  }
});

// ===================== ปืนช็อตไฟฟ้า (3 ระดับ) =====================
// คลิกขวา = ยิงหัวช็อตออกไปจริง (วิ่งทีละ tick พร้อมสายไฟลากกลับมาที่มือ) ชนผู้เล่น = ช็อตค้าง
// คูลดาวน์แยกกันตามรุ่น (ยิงรุ่นหนึ่ง รุ่นอื่นยังยิงได้ทันที) และใช้ตัวแสดงคูลดาวน์ของเกมบนไอเท็มด้วย
const TASERS = {
  "cuff:taser_1": { tier: 1, label: "Mk.1", color: "§e", stun: 5, cd: 10 },
  "cuff:taser_2": { tier: 2, label: "Mk.2", color: "§b", stun: 10, cd: 15 },
  "cuff:taser_3": { tier: 3, label: "Mk.3", color: "§c", stun: 15, cd: 20 },
};
const isTaser = (item) => !!item && !!TASERS[item.typeId];
/** targetId -> { until, shooterId, def, nextAnim } */
const stuns = new Map();
/** หัวช็อตที่กำลังบิน */
const shots = [];
const taserCd = new Map(); // `${playerId}:${typeId}` -> tick ที่ยิงได้อีกครั้ง
const isLocked = (id) => captives.has(id) || stuns.has(id);

const cooldownLeft = (p, typeId) => Math.max(0, (taserCd.get(`${p.id}:${typeId}`) ?? 0) - system.currentTick);
const animTaser = (p) => playAnim(p, ANIM.taser, "query.all_animations_finished", "cuff_taser", 0.1);
const animKneel = (p) => playAnim(p, ANIM.kneel, "query.all_animations_finished", "cuff_hands", 0.2);
const animStun = (p) => playAnim(p, ANIM.stun, "query.all_animations_finished", "cuff_hands", 0.1);

function spark(dim, pos, name = "minecraft:electric_spark_particle") {
  try { dim.spawnParticle(name, pos); } catch {}
}
// ตำแหน่งปลายปืน (มือขวา ยื่นไปข้างหน้า)
function handPos(p) {
  const h = p.getHeadLocation(), d = p.getViewDirection();
  return { x: h.x - d.z * 0.3 + d.x * 0.6, y: h.y - 0.25 + d.y * 0.6, z: h.z + d.x * 0.3 + d.z * 0.6 };
}
// สายไฟ: จุดอนุภาคเรียงจาก a ไป b (ห้อยลงเล็กน้อยให้ดูเป็นสาย)
function drawWire(dim, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  const n = Math.min(40, Math.max(2, Math.ceil(len / 0.55)));
  const sag = Math.min(0.5, len * 0.035);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    spark(dim, { x: a.x + dx * t, y: a.y + dy * t - Math.sin(Math.PI * t) * sag, z: a.z + dz * t }, "minecraft:crit_particle");
  }
}

function fireTaser(p, item) {
  const def = TASERS[item.typeId];
  if (isLocked(p.id)) return actionbar(p, "§cคุณใช้ปืนช็อตไม่ได้ในตอนนี้");
  if (arrests.has(p.id) || workerOf.has(p.id)) return;
  const left = cooldownLeft(p, item.typeId);
  if (left > 0) {
    run(p, "playsound random.click @s ~ ~ ~ 0.6 0.5");
    return actionbar(p, `§cปืน ${def.label} กำลังชาร์จ... อีก ${Math.ceil(left / 20)} วิ`);
  }
  taserCd.set(`${p.id}:${item.typeId}`, system.currentTick + def.cd * 20);
  try { item.getComponent("minecraft:cooldown")?.startCooldown(p); } catch {}

  const origin = handPos(p), dir = p.getViewDirection();
  shots.push({ shooterId: p.id, dim: p.dimension, pos: { ...origin }, dir: { x: dir.x, y: dir.y, z: dir.z }, travelled: 0, def });
  animTaser(p);
  run(p, "playsound random.bow @a ~ ~ ~ 0.8 1.9");
  run(p, "playsound random.fizz @a ~ ~ ~ 0.7 2.0");
  run(p, "camerashake add @s 0.06 0.12 positional");
  for (let i = 0; i < 4; i++) spark(p.dimension, { x: origin.x + (Math.random() - 0.5) * 0.3, y: origin.y + (Math.random() - 0.5) * 0.3, z: origin.z + (Math.random() - 0.5) * 0.3 });
  damageTool(p, item.typeId, 1); // ทน 50 นัด
}

function playerAt(s, pos) {
  for (const o of world.getAllPlayers()) {
    if (o.id === s.shooterId || o.dimension.id !== s.dim.id) continue;
    const l = o.location;
    if (Math.abs(pos.x - l.x) < 0.5 && Math.abs(pos.z - l.z) < 0.5 && pos.y > l.y - 0.1 && pos.y < l.y + 1.9) return o;
  }
  return undefined;
}

function tickShots() {
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    const shooter = getPlayer(s.shooterId);
    const SUB = 4, stepLen = CFG.TASER_SPEED / SUB;
    let done = false;
    for (let k = 0; k < SUB && !done; k++) {
      s.pos.x += s.dir.x * stepLen; s.pos.y += s.dir.y * stepLen; s.pos.z += s.dir.z * stepLen;
      s.travelled += stepLen;
      const target = playerAt(s, s.pos);
      if (target) { zapHit(shooter, target, s.def); done = true; break; }
      let b;
      try { b = s.dim.getBlock(s.pos); } catch {}
      if (b && !b.isAir && !b.isLiquid) {
        for (let j = 0; j < 5; j++) spark(s.dim, { x: s.pos.x, y: s.pos.y, z: s.pos.z });
        try { s.dim.playSound("random.fizz", s.pos, { volume: 0.6, pitch: 1.6 }); } catch {}
        done = true;
      }
      if (s.travelled >= CFG.TASER_RANGE) done = true;
    }
    // หัวช็อต + สายไฟที่ลากกลับมาที่มือผู้ยิง
    spark(s.dim, s.pos);
    spark(s.dim, s.pos, "minecraft:basic_smoke_particle");
    if (shooter && shooter.dimension.id === s.dim.id && !done) drawWire(s.dim, handPos(shooter), s.pos);
    if (done) shots.splice(i, 1);
  }
}

function zapHit(shooter, target, def, noWire) {
  if (stuns.has(target.id)) { if (shooter) actionbar(shooter, `§e${target.name} ถูกช็อตอยู่แล้ว`); return; }
  const now = system.currentTick;
  stuns.set(target.id, { until: now + def.stun * 20, shooterId: shooter && !noWire ? shooter.id : undefined, def, nextAnim: now });
  cancelArrest(target.id, "ถูกช็อต");
  if (workerOf.has(target.id)) cancelWork(workerOf.get(target.id), "ถูกช็อต");
  run(target, "playsound item.trident.thunder @a ~ ~ ~ 0.6 2.0");
  run(target, "playsound random.fizz @a ~ ~ ~ 1 1.5");
  run(target, "camerashake add @s 0.5 0.4 positional");
  const l = target.location;
  for (let i = 0; i < 10; i++) spark(target.dimension, { x: l.x + (Math.random() - 0.5), y: l.y + Math.random() * 1.8, z: l.z + (Math.random() - 0.5) });
  say(target, `§e⚡ คุณถูกช็อตไฟฟ้า ${def.stun} วินาที!`);
  if (shooter) say(shooter, `${def.color}⚡ ช็อต ${target.name} สำเร็จ (${def.stun} วิ)`);
}

// ตรึงผู้เล่นเงียบๆ (ไม่มีเสียง/ประกายไฟช็อต) ใช้ในระบบไล่ล่าหลังขโมย
function freezeQuiet(target, seconds, text, kneel) {
  if (stuns.has(target.id)) return;
  const now = system.currentTick, ticks = Math.max(1, Math.round(seconds * 20));
  stuns.set(target.id, { until: now + ticks, def: { quiet: true, text, stun: seconds }, nextAnim: now });
  cancelArrest(target.id, "ถูกขัดขวาง");
  if (workerOf.has(target.id)) cancelWork(workerOf.get(target.id), "ถูกขัดขวาง");
  if (kneel) animKneel(target);
  const d = ticks + 5;
  try {
    target.addEffect("slowness", d, { amplifier: 255, showParticles: false });
    target.addEffect("weakness", d, { amplifier: 255, showParticles: false });
    target.addEffect("mining_fatigue", d, { amplifier: 4, showParticles: false });
    target.addEffect("jump_boost", d, { amplifier: 200, showParticles: false });
  } catch {}
}

function endStun(id, silent) {
  const st = stuns.get(id);
  if (!st) return;
  stuns.delete(id);
  const t = getPlayer(id);
  if (!t) return;
  for (const e of ["slowness", "weakness", "mining_fatigue", "jump_boost"]) { try { t.removeEffect(e); } catch {} }
  if (captives.has(id)) {
    try {
      t.addEffect("slowness", 60, { amplifier: 1, showParticles: false });
      t.addEffect("weakness", 60, { amplifier: 255, showParticles: false });
      t.addEffect("mining_fatigue", 60, { amplifier: 4, showParticles: false });
    } catch {}
    animHold(t);
  }
  if (!silent) actionbar(t, "§aคุณหายช็อตแล้ว");
}

function tickStuns() {
  const now = system.currentTick;
  for (const [id, st] of [...stuns]) {
    const t = getPlayer(id);
    if (!t) { stuns.delete(id); continue; }
    if (now >= st.until) { endStun(id, !!(st.def && st.def.quiet)); continue; }
    if (st.def && st.def.quiet) { if (now % 2 === 0 && !inPursuit(id)) actionbar(t, `${st.def.text} §f${((st.until - now) / 20).toFixed(1)}s`); continue; }
    const shooter = st.shooterId ? getPlayer(st.shooterId) : undefined;
    const chest = { x: t.location.x, y: t.location.y + 1.0, z: t.location.z };
    if (shooter && shooter.dimension.id === t.dimension.id) {
      const hand = handPos(shooter);
      if (dist(hand, chest) > CFG.WIRE_MAX) {
        run(t, "playsound random.break @a ~ ~ ~ 0.6 1.8");
        if (shooter) actionbar(shooter, "§cสายไฟช็อตขาด!");
        endStun(id); continue;
      }
      if (now % 2 === 0) drawWire(t.dimension, hand, chest);
    }
    if (now % 10 === 0) {
      try {
        t.addEffect("slowness", 15, { amplifier: 255, showParticles: false });
        t.addEffect("weakness", 15, { amplifier: 255, showParticles: false });
        t.addEffect("mining_fatigue", 15, { amplifier: 4, showParticles: false });
        t.addEffect("jump_boost", 15, { amplifier: 200, showParticles: false });
      } catch {}
    }
    if (now % 3 === 0) {
      for (let i = 0; i < 3; i++) spark(t.dimension, { x: chest.x + (Math.random() - 0.5) * 0.9, y: chest.y + (Math.random() - 0.7) * 1.6, z: chest.z + (Math.random() - 0.5) * 0.9 });
    }
    if (now % 8 === 0) run(t, `playsound random.fizz @a ~ ~ ~ 0.5 ${(1.4 + Math.random() * 0.8).toFixed(2)}`);
    if (now % 6 === 0) run(t, "camerashake add @s 0.15 0.15 positional");
    if (now >= st.nextAnim) { animStun(t); st.nextAnim = now + 16; }
    if (now % 2 === 0 && !inPursuit(id)) actionbar(t, `§e⚡ ช็อตไฟฟ้า... ขยับไม่ได้ §f${Math.ceil((st.until - now) / 20)}s`);
  }
}
// ข้อความสถานะช็อตที่เติมหน้าหลอด/ข้อความไล่ล่า (ระหว่างไล่ล่าข้อความไล่ล่าต้องแสดงต่อแม้ถูกช็อต)
function stunPrefix(id) {
  const st = stuns.get(id);
  if (!st) return "";
  const sec = Math.max(0, Math.ceil((st.until - system.currentTick) / 20));
  const label = st.def && st.def.quiet ? st.def.text : "§e⚡ ช็อตไฟฟ้า";
  return `${label} §f${sec}s §8| `;
}

// ===== เก็บกวาดของเก่า: ระบบกุญแจมือที่ข้อมือถูกลบออกแล้ว (v35) — ลบไอเท็มซ่อนที่อาจค้างจาก v34 เท่านั้น =====
const isWornCuff = (it) => !!it && it.typeId.startsWith("cuff:worn_cuffs_");
function stripWornCuffs(t) {
  try {
    const eq = t.getComponent("minecraft:equippable");
    for (const slot of [EquipmentSlot.Legs, EquipmentSlot.Feet, EquipmentSlot.Head, EquipmentSlot.Chest]) if (isWornCuff(eq.getEquipment(slot))) eq.setEquipment(slot, undefined);
  } catch {}
  try {
    const inv = t.getComponent("minecraft:inventory").container;
    for (let i = 0; i < inv.size; i++) if (isWornCuff(inv.getItem(i))) inv.setItem(i, undefined);
  } catch {}
}

// ===================== โซ่ล่ามกุญแจมือ =====================
// คลิกขวาที่ผู้ถูกจับ = ผู้ถือโซ่ล่ามกุญแจมือข้างหนึ่งไว้กับเขา (คลิกอีกครั้งเพื่อปลด)
// เมื่อโซ่ตึง (ห่างเกิน CHAIN_SLACK) ผู้ถูกจับจะถูกดึงให้เดินตามอย่างช้าๆ ด้วยแรงผลัก ไม่ใช่วาร์ป
/** captiveId -> { leaderId, fb, lastX, lastZ, pulling } */
const chains = new Map();
const isChain = (item) => !!item && item.typeId === CHAIN_ID;
const animChain = (p) => playAnim(p, ANIM.chain, "query.all_animations_finished", "cuff_chain", 0.1);

function hasItemType(p, typeId) {
  for (const sl of slotsOf(p)) if (sl.item.typeId === typeId) return true;
  return false;
}
// ลบเอนทิตีข้อโซ่ทั้งหมดของโซ่เส้นนี้ แล้วลบโซ่
function killChain(captiveId) {
  const ch = chains.get(captiveId);
  if (ch && ch.links) {
    for (const e of ch.links) { try { e.remove(); } catch {} }
    ch.links = [];
  }
  chains.delete(captiveId);
}
function detachChain(captiveId, reason) {
  const ch = chains.get(captiveId);
  if (!ch) return;
  killChain(captiveId);
  const c = getPlayer(captiveId), l = getPlayer(ch.leaderId);
  if (c) { actionbar(c, "§aโซ่หลุดจากกุญแจมือคุณแล้ว"); run(c, "playsound random.click @a ~ ~ ~ 0.8 0.7"); }
  if (l && reason) actionbar(l, `§e${reason}`);
}

function chainClick(p, item, hint) {
  if (isLocked(p.id)) return actionbar(p, "§cคุณใช้โซ่ไม่ได้ในตอนนี้");
  const target = hint && hint.typeId === "minecraft:player" ? hint : aimedPlayer(p);
  if (!target) return actionbar(p, "§cเล็งไปที่ผู้ที่ถูกจับแล้วคลิกขวา");
  if (!captives.has(target.id) && !shackled.has(target.id)) return actionbar(p, `§c${target.name} ไม่ได้ถูกจับ/ล่ามโซ่อยู่`);
  const cur = chains.get(target.id);
  if (cur) {
    if (cur.leaderId === p.id) return detachChain(target.id, `ปลดโซ่จาก ${target.name} แล้ว`);
    return actionbar(p, "§cมีคนล่ามโซ่คนนี้อยู่แล้ว");
  }
  for (const ch of chains.values()) if (ch.leaderId === p.id) return actionbar(p, "§cคุณล่ามโซ่คนอื่นอยู่แล้ว (คลิกขวาที่เขาอีกครั้งเพื่อปลด)");
  if (dist(p.location, target.location) > CFG.ACTION_RANGE || p.dimension.id !== target.dimension.id) {
    return actionbar(p, `§cเข้าใกล้ ${target.name} อีกหน่อย (ภายใน ${CFG.ACTION_RANGE} บล็อก)`);
  }
  chains.set(target.id, { leaderId: p.id, fb: false, lastX: target.location.x, lastZ: target.location.z, still: 0, len: 0, sag: 0, sagV: 0, sn: !!p.isSneaking, links: [] });
  run(p, "playsound armor.equip_chain @a ~ ~ ~ 1 0.9");
  run(p, "playsound random.anvil_land @a ~ ~ ~ 0.3 1.8");
  animChain(p);
  say(p, `§aล่ามโซ่กับ ${target.name} แล้ว (ความยาว ${CFG.CHAIN_LENGTHS[0]} บล็อก — กดย่อเพื่อปรับ)`);
  try { target.sendMessage(`§e${p.name} ล่ามโซ่กับกุญแจมือคุณ — ถ้าเขาเดินห่าง คุณจะถูกดึงตาม`); } catch {}
}

// โซ่ลอยที่เห็นได้: จุดอนุภาคต่อกันเป็นสาย หย่อนเป็นเส้นโค้งตามความหย่อน และแกว่งตามสปริง
const LINK_SPACING = 0.3; // ระยะห่างระหว่างข้อโซ่ (บล็อก)
function drawChain(dim, a, b, ch, L, now) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  const slack = L - len;
  const target = slack <= 0 ? 0 : Math.min(1.3, Math.sqrt(0.375 * len * slack + 0.02) + slack * 0.12);
  ch.sagV += (target - ch.sag) * 0.25;
  ch.sagV *= 0.72;
  ch.sag += ch.sagV;
  const sag = Math.max(0, ch.sag);
  const sway = slack > 0 ? Math.sin(now * 0.35) * 0.04 * Math.min(1, slack) : 0;
  const arc = len + (len > 0.1 ? (8 / 3) * (sag * sag) / len : 0);
  const n = Math.min(40, Math.max(3, Math.ceil(arc / LINK_SPACING)));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push({ x: a.x + dx * t + sway * Math.sin(Math.PI * t), y: a.y + dy * t - 4 * t * (1 - t) * sag, z: a.z + dz * t });
  }
  if (!ch.noEntity) {
    // โซ่จริง: เอนทิตีข้อโซ่สลับแนว (a/b) วางเรียงตามเส้นโค้งทุก tick
    try {
      while (ch.links.length < n) {
        const i = ch.links.length;
        ch.links.push(dim.spawnEntity(i % 2 === 0 ? "cuff:chain_link_a" : "cuff:chain_link_b", pts[i]));
      }
      while (ch.links.length > n) { const e = ch.links.pop(); try { e.remove(); } catch {} }
      for (let i = 0; i < n; i++) {
        let e = ch.links[i];
        const valid = typeof e.isValid === "function" ? e.isValid() : e.isValid;
        if (!valid) { e = dim.spawnEntity(i % 2 === 0 ? "cuff:chain_link_a" : "cuff:chain_link_b", pts[i]); ch.links[i] = e; }
        const m = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2, z: (pts[i].z + pts[i + 1].z) / 2 };
        e.teleport(m, { facingLocation: pts[i + 1] });
      }
      return;
    } catch {
      ch.noEntity = true; // เกมไม่รู้จักเอนทิตีข้อโซ่ → สำรองเป็นอนุภาค
      for (const e of ch.links) { try { e.remove(); } catch {} }
      ch.links = [];
    }
  }
  for (let i = 0; i <= n; i++) spark(dim, pts[i], i % 2 === 0 ? "minecraft:crit_particle" : "minecraft:basic_smoke_particle");
}

function pullToward(c, ch, dx, dz, strength) {
  try { c.applyKnockback(dx, dz, strength, 0); return true; } catch {}
  try { c.applyKnockback({ x: dx * strength, z: dz * strength }, 0); return true; } catch {}
  return false;
}

function tickChains() {
  const now = system.currentTick;
  for (const [cid, ch] of [...chains]) {
    const c = getPlayer(cid), l = getPlayer(ch.leaderId);
    if (!c || !l || (!captives.has(cid) && !shackled.has(cid))) { killChain(cid); continue; }
    if (c.dimension.id !== l.dimension.id) { detachChain(cid, "โซ่ขาด (คนละมิติ)"); continue; }
    if (now % 20 === 0 && !hasItemType(l, CHAIN_ID)) { detachChain(cid, "โซ่หายจากตัวคุณ"); continue; }
    const lp = l.location, cp = c.location;
    const dx = lp.x - cp.x, dz = lp.z - cp.z;
    const d = Math.hypot(dx, dz);
    if (d > CFG.CHAIN_BREAK) { run(c, "playsound random.break @a ~ ~ ~ 0.8 1.4"); detachChain(cid, "โซ่ขาด! ห่างเกินไป"); continue; }
    // ผู้ล่ามกดย่อ = สลับความยาวโซ่ 3 → 2 → 1 → 3
    const sn = !!l.isSneaking;
    if (sn && !ch.sn) {
      ch.len = (ch.len + 1) % CFG.CHAIN_LENGTHS.length;
      actionbar(l, `§eความยาวโซ่ ${CFG.CHAIN_LENGTHS[ch.len]} บล็อก`);
      run(l, "playsound armor.equip_chain @a ~ ~ ~ 0.6 1.2");
    }
    ch.sn = sn;
    const L = CFG.CHAIN_LENGTHS[ch.len];
    const sh = shackled.has(cid) && !captives.has(cid);
    const pulling = d > L;
    const endB = sh ? cuffTop(c) : { x: cp.x, y: cp.y + 0.9, z: cp.z };
    drawChain(c.dimension, { x: lp.x, y: lp.y + 0.9, z: lp.z }, endB, ch, L, now);
    if (now % 15 === 0) animChain(l);
    if (sh && pulling) {
      // คนที่ถูกล่ามโซ่เดินได้ตามปกติ แต่เมื่อโซ่ตึงจะถูกดึงจริงๆ (แรงผลัก + หน่วงความเร็ว ไม่วาร์ป)
      const ex = d - L;
      try { c.addEffect("slowness", 4, { amplifier: ex < 0.5 ? 1 : ex < 1.5 ? 3 : 6, showParticles: false }); } catch {}
    }
    if (d > L) {
      // แรงดึงแบบควบคุมป้อนกลับ: อยากให้ผู้ถูกล่ามเดินด้วยความเร็วเท่าผู้ล่าม + เร่งเพิ่มตามที่โซ่ยืดเกิน
      // แล้วปรับแรงตามความเร็วจริงของเขาจนตามทัน (เดินเร็ว/วิ่ง เขาก็ตามเร็ว) — ไม่มีการวาร์ปเลย
      const ux = dx / d, uz = dz / d;
      let sp = 0, cv = 0;
      try { const v = l.getVelocity(); sp = Math.hypot(v.x, v.z); } catch {}
      try { const v = c.getVelocity(); cv = v.x * ux + v.z * uz; } catch {}
      const want = sp + (d - L) * 0.4;
      ch.pull = Math.max(0, Math.min(0.6, (ch.pull || 0) + (want - cv) * 0.6));
      if (!pullToward(c, ch, ux, uz, ch.pull) && !ch.warned) {
        ch.warned = true;
        actionbar(l, "§cเวอร์ชันเกมนี้ดึงผู้เล่นด้วยแรงผลักไม่ได้");
      }
      if (now % 20 === 0) run(c, "playsound armor.equip_chain @a ~ ~ ~ 0.4 0.8");
    } else { ch.pull = 0; }
  }
}

// ===================== กุญแจมือล่ามโซ่ (ใส่ข้างเดียว) =====================
// ใช้เหมือนกุญแจมือ (ยืนนิ่ง 5 วิ) แต่ผู้ถูกล่ามยังเดิน/วิ่งได้ — มือซ้ายถูกล็อกด้วยไอเท็ม cuff:shackle_worn
// ของที่ถืออยู่มือซ้ายจะย้ายเข้ากระเป๋า (เต็ม = ระบบจำไว้) แล้วคืนมือซ้ายเมื่อไขกุญแจ
// ต้องใส่โซ่เอง (ไอเท็มโซ่คลิกขวาที่เขา) — ปรับความยาว/ปลดโซ่ได้เหมือนเดิม และโซ่ดึงจริงไม่วาร์ป
/** targetId -> { captorId, captorName, name, cuff, off: ของมือซ้ายเดิม, slot: ช่องที่ย้ายไปไว้ (-1 = จำไว้), extra: ของที่ถูกยัดมือซ้ายระหว่างล่าม } */
const shackled = new Map();
const isWorn = (it) => !!it && it.typeId === SHACKLE_WORN;
function saveShackled() { try { world.setDynamicProperty(SH_PROP, shackled.size ? JSON.stringify([...shackled]) : undefined); } catch {} }
function loadShackled() {
  try { const r = world.getDynamicProperty(SH_PROP); if (typeof r === "string") for (const [k, v] of JSON.parse(r)) { if (!v.extra) v.extra = []; if (typeof v.hp !== "number") v.hp = 100; shackled.set(k, v); } } catch {}
}
// ตำแหน่งกุญแจที่มือซ้ายของคนถูกล่าม (ไอเท็มในช่องมือซ้ายที่เห็นอยู่ในมือ) — โซ่ผูกที่จุดนี้
// ทิศลำตัวโดยประมาณ (เกมไม่บอกทิศลำตัว มีแต่ทิศหัน): เดินอยู่ = ลำตัวหันตามหัวเร็วๆ, ยืนนิ่ง = ลำตัวค้างไว้จนหัวหันเกิน 75°
const bodyYaw = new Map();
const wrapDeg = (d) => { while (d > 180) d -= 360; while (d < -180) d += 360; return d; };
function updateBodyYaw(p) {
  let head = 0; try { head = p.getRotation().y; } catch {}
  let b = bodyYaw.get(p.id);
  if (b === undefined) b = head;
  let speed = 0;
  try { const v = p.getVelocity(); speed = Math.hypot(v.x, v.z); } catch {}
  const d = wrapDeg(head - b);
  if (speed > 0.03) b += d * 0.3;
  else if (Math.abs(d) > 75) b += d - Math.sign(d) * 75;
  b = wrapDeg(b);
  bodyYaw.set(p.id, b);
  return b;
}
function cuffTop(c) {
  const l = c.location;
  const r = updateBodyYaw(c) * Math.PI / 180; // ใช้ทิศลำตัว (แขนติดลำตัว ไม่ใช่ทิศหัน)
  const fx = -Math.sin(r), fz = Math.cos(r);
  const sn = !!c.isSneaking;
  // แขนซ้ายห้อยข้างลำตัว: กึ่งกลางแขนห่างตัว 0.375 บล็อก, วงกุญแจอยู่ที่ข้อมือ สูงจากเท้า ~0.86
  return { x: l.x + fz * 0.4, y: l.y + (sn ? 0.72 : 0.88), z: l.z - fx * 0.4 };
}
function wornMarker() {
  const m = new ItemStack(SHACKLE_WORN, 1);
  m.nameTag = "§6กุญแจมือล่ามโซ่";
  m.setLore(["§7ล็อกมือซ้ายไว้ — ถอดไม่ได้", "§7จนกว่าจะไขด้วยกุญแจ"]);
  return m;
}
const isMarker = (it) => isWorn(it) || isWornCuff(it);
function stripMarkers(t) {
  stripWornCuffs(t);
  try {
    const eq = t.getComponent("minecraft:equippable");
    if (isWorn(eq.getEquipment(EquipmentSlot.Offhand))) eq.setEquipment(EquipmentSlot.Offhand, undefined);
  } catch {}
}
// กุญแจที่ติดข้อมือซ้ายของสกิน: ไอเท็มซ่อน cuff:worn_cuffs_<ช่อง> ใส่ช่องเกราะ โมเดลผูกกับกระดูกแขนซ้าย (เหมือนใส่เกราะ)
const WORN_ORDER = [["legs", EquipmentSlot.Legs], ["feet", EquipmentSlot.Feet], ["head", EquipmentSlot.Head], ["chest", EquipmentSlot.Chest]];
const ringSlot = (k) => (WORN_ORDER.find((x) => x[0] === k) || WORN_ORDER[2])[1];
function enforceRing(t, e, eq, inv) {
  let dirty = false;
  if (!e.rk) {
    let k = null;
    for (const [kk, sl] of WORN_ORDER) if (!eq.getEquipment(sl)) { k = kk; break; }
    if (!k) k = CFG.RING_FALLBACK_SLOT;
    e.rk = k; e.rslot = -1; dirty = true;
    const cur = eq.getEquipment(ringSlot(k));
    if (cur && !isWornCuff(cur)) {
      e.ring = serItem(cur);
      const i = firstEmpty(inv);
      if (i >= 0) { inv.setItem(i, cur); e.rslot = i; }
      eq.setEquipment(ringSlot(k), undefined);
    }
  }
  const sl = ringSlot(e.rk), cur = eq.getEquipment(sl);
  if (cur && cur.typeId === `cuff:worn_cuffs_${e.rk}`) return dirty;
  if (cur) { const left = inv.addItem(cur); if (left) { e.extra.push(serItem(left)); dirty = true; } }
  eq.setEquipment(sl, new ItemStack(`cuff:worn_cuffs_${e.rk}`, 1));
  return dirty;
}
function firstEmpty(inv) { for (let i = 0; i < inv.size; i++) if (!inv.getItem(i)) return i; return -1; }
// ช่องที่ถูกล็อก: มือซ้าย/ช่องโล่ (ไอเท็มกุญแจล่ามโซ่ เห็นเป็นกุญแจในมือซ้าย)
const SH_SLOTS = [
  { sl: () => EquipmentSlot.Offhand, ok: isWorn, make: wornMarker, off: "off", slot: "slot" },
];
// ย้ายของที่ไม่ใช่ไอเท็มล็อกออกจากช่องเข้ากระเป๋า แล้วใส่ไอเท็มล็อก; ทำซ้ำทุก tick กันการสลับ/ลากของ
function enforceSlots(t, e) {
  const inv = t.getComponent("minecraft:inventory").container;
  const eq = t.getComponent("minecraft:equippable");
  for (let i = 0; i < inv.size; i++) if (isMarker(inv.getItem(i))) inv.setItem(i, undefined);
  let dirty = false;
  for (const sp of SH_SLOTS) {
    try {
      const cur = eq.getEquipment(sp.sl());
      if (sp.ok(cur)) continue;
      if (cur) {
        const left = inv.addItem(cur);
        if (left) { e.extra.push(serItem(left)); dirty = true; }
      }
      eq.setEquipment(sp.sl(), sp.make());
    } catch (err) {
      if (!sp.warned) { sp.warned = true; console.warn(`[cuff] lock slot failed (${sp.off}): ${err}`); }
    }
  }
  try { if (enforceRing(t, e, eq, inv)) dirty = true; } catch (err) { if (!e.warnedRing) { e.warnedRing = true; console.warn(`[cuff] ring slot failed: ${err}`); } }
  return dirty;
}
function shackleCapture(captor, target) {
  arrests.delete(captor.id);
  const e = { captorId: captor.id, captorName: captor.name, name: target.name, tag: baseTag(target), hp: 100, cuff: consumeHeld(captor, SHACKLE_ID), off: null, slot: -1, ring: null, rslot: -1, rk: null, extra: [] };
  try {
    const inv = target.getComponent("minecraft:inventory").container;
    const eq = target.getComponent("minecraft:equippable");
    for (const sp of SH_SLOTS) {
      const it = eq.getEquipment(sp.sl());
      if (!it || sp.ok(it)) continue;
      e[sp.off] = serItem(it);
      const slot = firstEmpty(inv);
      if (slot >= 0) { inv.setItem(slot, it); e[sp.slot] = slot; }
      eq.setEquipment(sp.sl(), undefined);
    }
  } catch {}
  shackled.set(target.id, e);
  try { enforceSlots(target, e); } catch {}
  saveShackled();
  updateTag(target.id);
  animPolice(captor);
  run(target, "playsound random.anvil_land @a ~ ~ ~ 1 1.6");
  run(target, "playsound armor.equip_chain @a ~ ~ ~ 1 0.8");
  giveKey(captor, makeKey(target.name, target.id, "shackle"));
  say(target, "§6คุณถูกล่ามโซ่ (มือซ้ายล็อก)");
  say(captor, `§aล่ามโซ่ ${target.name} แล้ว §7— ใช้ไอเท็มโซ่คลิกขวาที่เขาเพื่อจูง (กุญแจมือจะได้คืนเมื่อไขด้วยกุญแจ)`);
}
// broken = กุญแจมือถูกพัง/แหก (ไม่ได้ตัวกุญแจคืน กุญแจไขกลายเป็นกุญแจธรรมดา)
function unshackle(id, releaser, dead, broken) {
  const e = shackled.get(id);
  if (!e) return;
  shackled.delete(id);
  endWork(id);
  saveShackled();
  killChain(id);
  const t = getPlayer(id);
  if (t) {
    stripMarkers(t);
    try { restoreTag(t, e); } catch {}
    if (dead) {
      const spill = [...e.extra];
      for (const sp of SH_SLOTS) if (e[sp.slot] < 0 && e[sp.off]) spill.push(e[sp.off]);
      if (e.ring && e.rslot < 0) spill.push(e.ring);
      for (const o of spill) { const it = deserItem(o); if (it) { try { t.dimension.spawnItem(it, t.location); } catch {} } }
    } else {
      try {
        const inv = t.getComponent("minecraft:inventory").container;
        const eq = t.getComponent("minecraft:equippable");
        const give = (it) => { const left = inv.addItem(it); if (left) { try { t.dimension.spawnItem(left, t.location); } catch {} } };
        for (const sp of SH_SLOTS) {
          const o = e[sp.off];
          if (!o) continue;
          if (e[sp.slot] >= 0) {
            const cur = inv.getItem(e[sp.slot]);
            if (cur && cur.typeId === o.t) { eq.setEquipment(sp.sl(), cur); inv.setItem(e[sp.slot], undefined); }
          } else { const it = deserItem(o); if (it) eq.setEquipment(sp.sl(), it); }
        }
        if (e.ring) { // เกราะที่ถูกย้ายออกเพื่อใส่กุญแจที่ข้อมือ
          const rs = ringSlot(e.rk), cur = e.rslot >= 0 ? inv.getItem(e.rslot) : undefined;
          if (cur && cur.typeId === e.ring.t && !eq.getEquipment(rs)) { eq.setEquipment(rs, cur); inv.setItem(e.rslot, undefined); }
          else if (e.rslot < 0) { const it = deserItem(e.ring); if (it) { if (!eq.getEquipment(rs)) eq.setEquipment(rs, it); else give(it); } }
        }
        if (e.feet) { // ของค้างจาก v75-v77 (เคยล็อกช่องรองเท้า): คืนรองเท้า
          const cur = e.fslot >= 0 ? inv.getItem(e.fslot) : undefined;
          if (cur && cur.typeId === e.feet.t && !eq.getEquipment(EquipmentSlot.Feet)) { eq.setEquipment(EquipmentSlot.Feet, cur); inv.setItem(e.fslot, undefined); }
          else if (e.fslot < 0) { const it = deserItem(e.feet); if (it) give(it); }
        }
        for (const o of e.extra) { const it = deserItem(o); if (it) give(it); }
      } catch {}
      releaseSounds(t, releaser, !!broken);
      if (broken) dropBroken(t);
      say(t, broken ? "§aกุญแจมือล่ามโซ่พังแล้ว!" : "§aคุณถูกปลดกุญแจมือล่ามโซ่แล้ว");
    }
  }
  if (e.cuff && !dead && !broken) {
    const r = releaser || getPlayer(e.captorId);
    if (r) { giveKey(r, new ItemStack(SHACKLE_ID, 1)); try { r.sendMessage("§aได้รับกุญแจมือล่ามโซ่คืนแล้ว"); } catch {} }
  }
  removeAllKeys(id, !!broken);
  if (releaser && !broken) { animPolice(releaser); say(releaser, `§aคุณปลดกุญแจมือล่ามโซ่ของ ${e.name} แล้ว`); }
}
function tickShackled() {
  const now = system.currentTick;
  let dirty = false;
  for (const [id, e] of shackled) {
    const t = getPlayer(id);
    if (!t) continue;
    try { if (enforceSlots(t, e)) dirty = true; } catch {}
    if (now % 4 === 0) {
      try { lastHp.set(id, t.getComponent("minecraft:health").currentValue); } catch {}
      const ws = works.get(id);
      if (!ws && !inPursuit(id) && !stuns.has(id)) {
        const h = mainHand(t);
        const extra = h && h.typeId === PICK_ID ? " §7[คลิกซ้าย/ขวา] งัดกุญแจ" : h && (isGlove(h) || isStealGlove(h)) ? " §c| ใช้ถุงมือไม่ได้" : "";
        actionbar(t, `§6กุญแจล่ามโซ่ ${cuffBar(e.hp)} §f${Math.ceil(e.hp)}%` + extra);
      } else if (ws && ws.mode !== "self") {
        const w = getPlayer(ws.workerId);
        actionbar(t, `§e${w ? w.name : "ใครบางคน"} กำลัง${ws.mode === "repair" ? "ซ่อม" : "พัง"}กุญแจคุณ §7(ย่อตัวเพื่อยกเลิก) §6${cuffBar(e.hp)} §f${Math.ceil(e.hp)}%`);
      }
    }
  }
  if (dirty) saveShackled();
}
// ไอเท็มล็อกมือหลุดลงพื้น (กด Q ฯลฯ) = ลบทิ้ง
safeSub(world.afterEvents, "entitySpawn", (ev) => {
  const en = ev.entity;
  if (!en || en.typeId !== "minecraft:item") return;
  const it = en.getComponent("minecraft:item")?.itemStack;
  if (it && isMarker(it)) { try { en.remove(); } catch {} }
});

// ===================== กระป๋องช็อตไฟฟ้า (ปา → ตกพื้น → ปล่อยไฟ ช็อตทุกคนรอบๆ 7 วิ) =====================
const CANISTER_DEF = { stun: 7, color: "§d", label: "ระเบิดไฟฟ้า", cd: 7 };
const BATON_DEF = { stun: 7, color: "§6", label: "กระบองไฟฟ้า", cd: 12 };
const cans = [];
const isCanister = (item) => !!item && item.typeId === CANISTER_ID;

function consumeOne(p, typeId) {
  try {
    const inv = p.getComponent("minecraft:inventory").container;
    const slot = p.selectedSlotIndex;
    const it = inv.getItem(slot);
    if (!it || it.typeId !== typeId) return false;
    if (it.amount > 1) { it.amount -= 1; inv.setItem(slot, it); } else inv.setItem(slot, undefined);
    return true;
  } catch { return false; }
}

function throwCanister(p, item) {
  if (isLocked(p.id)) return actionbar(p, "§cคุณปาระเบิดไฟฟ้าไม่ได้ในตอนนี้");
  if (arrests.has(p.id) || workerOf.has(p.id)) return;
  const left = cooldownLeft(p, CANISTER_ID);
  if (left > 0) return actionbar(p, `§cระเบิดไฟฟ้ากำลังชาร์จ... อีก ${Math.ceil(left / 20)} วิ`);
  if (!consumeOne(p, CANISTER_ID)) return;
  taserCd.set(`${p.id}:${CANISTER_ID}`, system.currentTick + CANISTER_DEF.cd * 20);
  try { item.getComponent("minecraft:cooldown")?.startCooldown(p); } catch {}
  const o = handPos(p), d = p.getViewDirection();
  cans.push({
    dim: p.dimension, throwerId: p.id, state: "fly", fuse: CFG.CANISTER_FUSE,
    pos: { x: o.x, y: o.y, z: o.z }, vel: { x: d.x * 0.9, y: d.y * 0.9 + 0.15, z: d.z * 0.9 },
  });
  animPolice(p);
  run(p, "playsound random.bow @a ~ ~ ~ 0.7 0.8");
  run(p, "playsound note.pling @a ~ ~ ~ 0.6 1.6");
}

function tickCans() {
  for (let i = cans.length - 1; i >= 0; i--) {
    const c = cans[i];
    if (c.state === "fly") {
      const SUB = 4;
      c.vel.y -= 0.06;
      for (let k = 0; k < SUB; k++) {
        const nx = c.pos.x + c.vel.x / SUB, ny = c.pos.y + c.vel.y / SUB, nz = c.pos.z + c.vel.z / SUB;
        let b;
        try { b = c.dim.getBlock({ x: nx, y: ny, z: nz }); } catch {}
        if ((b && !b.isAir && !b.isLiquid) || ny < -64) {
          c.state = "fuse";
          try { c.dim.playSound("random.anvil_land", c.pos, { volume: 0.5, pitch: 1.6 }); } catch {}
          break;
        }
        c.pos.x = nx; c.pos.y = ny; c.pos.z = nz;
      }
      spark(c.dim, c.pos);
      spark(c.dim, c.pos, "minecraft:crit_particle");
    } else {
      c.fuse--;
      const left = c.fuse;
      if (left % 6 === 0) {
        try { c.dim.playSound("note.pling", c.pos, { volume: 0.8, pitch: 0.8 + (CFG.CANISTER_FUSE - left) / CFG.CANISTER_FUSE * 1.2 }); } catch {}
      }
      if (left % 3 === 0) spark(c.dim, { x: c.pos.x, y: c.pos.y + 0.2, z: c.pos.z });
      if (left <= 0) {
        discharge(c);
        cans.splice(i, 1);
      }
    }
  }
}

function discharge(c) {
  const R = CFG.CANISTER_RADIUS;
  try { c.dim.playSound("item.trident.thunder", c.pos, { volume: 1, pitch: 1.3 }); } catch {}
  try { c.dim.playSound("random.explode", c.pos, { volume: 0.4, pitch: 1.9 }); } catch {}
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * R;
    spark(c.dim, { x: c.pos.x + Math.cos(a) * r, y: c.pos.y + Math.random() * 1.8, z: c.pos.z + Math.sin(a) * r });
  }
  const thrower = getPlayer(c.throwerId);
  let hit = 0;
  for (const o of world.getAllPlayers()) {
    if (o.dimension.id !== c.dim.id) continue;
    if (dist(o.location, c.pos) <= R) {
      if (!stuns.has(o.id)) hit++;
      zapHit(undefined, o, CANISTER_DEF);
    }
  }
  if (thrower) actionbar(thrower, `§d⚡ ระเบิดไฟฟ้าทำงาน — ช็อต ${hit} คน (7 วิ)`);
}

// ===================== กระป๋องหลอก =====================
// กิน (กดค้างเหมือนอาหาร) แล้วคนอื่นเห็นเลือดกุญแจเรา 100% แต่ความจริงเห็นแค่ตัวเรากับคนที่กำลังพัง/ซ่อม
// ไม่มีคูลดาวน์ กินซ้ำ = บวกเวลาเพิ่มทีละ 30 วิ  ยกเลิก: ย่อ + มองลง + กระโดด (ของที่สะสมไว้หายหมดทันที)
function addDecoy(p) {
  const c = captives.get(p.id);
  if (!c) return;
  const now = system.currentTick;
  c.decoyUntil = Math.max(now, c.decoyUntil || 0) + CFG.DECOY_SECONDS * 20;
  updateTag(p.id);
  run(p, "playsound random.burp @a ~ ~ ~ 0.8 1.4");
  say(p, `§aกระป๋องหลอกทำงาน: คนอื่นเห็นกุญแจคุณ 100% อีก ${Math.ceil((c.decoyUntil - now) / 20)} วิ`);
  try { p.sendMessage("§7ยกเลิก: ย่อตัว + มองลง + กระโดด"); } catch {}
}
function cancelDecoy(id, msg) {
  const c = captives.get(id);
  if (!c || !c.decoyUntil) return;
  c.decoyUntil = 0;
  updateTag(id);
  const p = getPlayer(id);
  if (p && msg) { actionbar(p, msg); run(p, "playsound random.fizz @a ~ ~ ~ 0.5 1.2"); }
}
// "กิน" ด้วยสคริปต์ (ไม่พึ่งคอมโพเนนต์อาหารของเกม): คลิกขวาแล้วถือค้างไว้ ~1.6 วิ จะกินจนเสร็จ ถ้าเปลี่ยนช่องถือ = ยกเลิก
const eats = new Map(); // playerId -> { start, slot }
const EAT_TICKS = 32;
const isDecoy = (item) => !!item && item.typeId === DECOY_ID;
function startEat(p, item) {
  if (!captives.has(p.id)) return actionbar(p, "§cกระป๋องหลอกใช้ได้เฉพาะตอนถูกจับ");
  if (eats.has(p.id) || isLocked(p.id) && stuns.has(p.id)) return;
  eats.set(p.id, { start: system.currentTick, slot: p.selectedSlotIndex });
  run(p, "playsound random.eat @a ~ ~ ~ 0.8 1.0");
}
function tickEats() {
  const now = system.currentTick;
  for (const [id, e] of [...eats]) {
    const p = getPlayer(id);
    if (!p || !captives.has(id) || stuns.has(id)) { eats.delete(id); continue; }
    const held = mainHand(p);
    if (p.selectedSlotIndex !== e.slot || !held || held.typeId !== DECOY_ID) {
      eats.delete(id); actionbar(p, "§cหยุดกินกระป๋องหลอก"); continue;
    }
    const t = now - e.start;
    if (t % 4 === 0) run(p, `playsound random.eat @a ~ ~ ~ 0.6 ${(0.9 + Math.random() * 0.3).toFixed(2)}`);
    if (t % 2 === 0) {
      const n = Math.min(10, Math.floor(t / EAT_TICKS * 10));
      actionbar(p, `§aกำลังกินกระป๋องหลอก §8[§a${"█".repeat(n)}§8${"█".repeat(10 - n)}§8]`);
    }
    if (t >= EAT_TICKS) {
      eats.delete(id);
      if (consumeOne(p, DECOY_ID)) addDecoy(p);
    }
  }
}

// ===================== ค้นตัวผู้ถูกจับ =====================
// มือเปล่า + คลิกขวาที่ผู้ถูกจับ (ภายใน 2.5 บล็อก) ค้างไว้ ~3 วิ → เปิดหน้าต่างรายการของทั้งหมดของเขา
// (ช่องถือของ กระเป๋า เกราะ มือรอง) แตะรายการเพื่อยึดมาเก็บ ปิดแล้วจบการค้น
// ผู้ถูกค้นย่อตัวเพื่อยกเลิกได้ ผู้ค้นกด Shift/ขยับห่าง/ถือของ = ยกเลิก
/** targetId -> { searcherId, start, slot } */
const frisks = new Map();
const ITEM_TH = {
  "cuff:handcuffs": "กุญแจมือ", "cuff:handcuff_key": "กุญแจ", "cuff:lockpick": "เหล็กงัดกุญแจ", "cuff:tension_wrench": "ประแจซ่อมกุญแจ",
  "cuff:chain": "โซ่ล่ามกุญแจมือ", "cuff:shackle": "กุญแจมือล่ามโซ่", "cuff:shackle_key": "กุญแจล่ามโซ่", "cuff:stun_baton": "กระบองไฟฟ้า", "cuff:stun_canister": "ระเบิดไฟฟ้า", "cuff:decoy_can": "กระป๋องหลอก",
  "cuff:taser_1": "ปืนช็อต Mk.1", "cuff:taser_2": "ปืนช็อต Mk.2", "cuff:taser_3": "ปืนช็อต Mk.3",
};
function itemLabel(it) {
  if (it.nameTag) return it.nameTag.replace(/\n.*/s, "");
  if (ITEM_TH[it.typeId]) return ITEM_TH[it.typeId];
  const m = it.typeId.match(/^([^:]+):(.+)$/);
  if (m && m[1] !== "minecraft") return `${m[2].replace(/_/g, " ")} §8[${m[1]}]§r`; // ไอเท็มจากมอดอื่น: ใส่ชื่อมอดต่อท้าย
  return it.typeId.replace(/^[^:]+:/, "").replace(/_/g, " ");
}
// ===== เอนชาร์จ: บอกว่าไอเท็มเอนชาร์จ และเอนชาร์จอะไรระดับไหน =====
const ENCH_TH = {
  protection: "ป้องกัน", fire_protection: "ป้องกันไฟ", feather_falling: "ตกอย่างนุ่มนวล", blast_protection: "ป้องกันการระเบิด", projectile_protection: "ป้องกันกระสุน",
  thorns: "หนาม", respiration: "หายใจใต้น้ำ", depth_strider: "เดินใต้น้ำเร็ว", aqua_affinity: "ขุดใต้น้ำเร็ว", sharpness: "คมกริบ", smite: "สังหารอันเดด",
  bane_of_arthropods: "ล้างบางแมลง", knockback: "ผลักกระเด็น", fire_aspect: "ไฟลุก", looting: "ปล้นสะดม", efficiency: "ประสิทธิภาพ", silk_touch: "สัมผัสนุ่มนวล",
  unbreaking: "คงทน", fortune: "โชคลาภ", power: "พลัง", punch: "กระแทก", flame: "เปลวไฟ", infinity: "ไม่สิ้นสุด", luck_of_the_sea: "โชคจากท้องทะเล", lure: "ล่อ",
  mending: "ซ่อมแซม", frost_walker: "เดินบนน้ำแข็ง", binding: "สาปผูกมัด", curse_of_binding: "สาปผูกมัด", vanishing: "สาปสูญหาย", curse_of_vanishing: "สาปสูญหาย",
  impaling: "เสียบแทง", riptide: "กระแสน้ำ", loyalty: "ภักดี", channeling: "เรียกสายฟ้า", multishot: "ยิงหลายลูก", piercing: "ทะลุทะลวง", quick_charge: "ชาร์จเร็ว",
  soul_speed: "ความเร็ววิญญาณ", swift_sneak: "ย่องเบา", wind_burst: "ลมกระโชก", density: "ความหนาแน่น", breach: "ทะลวงเกราะ", lunge: "พุ่งแทง",
};
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
// รายการเอนชาร์จ เช่น ["คมกริบ (Sharpness) V", "คงทน (Unbreaking) III"] — ว่างถ้าไม่ได้เอนชาร์จ
function enchantLines(it) {
  const out = [];
  try {
    const comp = it && it.getComponent("minecraft:enchantable");
    const list = comp ? comp.getEnchantments() : [];
    for (const e of list) {
      const id = String(e.type && e.type.id || e.type).replace(/^minecraft:/, "");
      const en = id.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
      const th = ENCH_TH[id];
      out.push(`${th ? th + " (" + en + ")" : en} ${ROMAN[e.level] ?? e.level}`);
    }
  } catch {}
  return out;
}
const isEnchanted = (it) => enchantLines(it).length > 0;

// ไอคอนไอเท็มในหน้าต่างค้นตัว: ไอเท็มของมอดนี้ใช้ไฟล์ของเราเอง, ไอเท็มของเกมใช้ตาราง ICONS (icons.js) ที่สร้างจากข้อมูลมาตรฐานของเกม
function iconPath(typeId) {
  const [ns, name] = typeId.includes(":") ? typeId.split(":") : ["minecraft", typeId];
  const G = "textures/items/cuff_icon_";
  if (ns === "cuff") return `textures/items/${name}`;
  // ไอเท็มจากมอดอื่น: ไม่รู้ว่ารูปอยู่ไหน (เดาแล้วอาจขึ้นเป็นช่องสีม่วง-ดำ) → ใช้ไอคอนเครื่องหมาย ? แทน ชื่อยังอ่านได้จากข้อความ
  if (ns !== "minecraft") return G + "unknown";
  if (name === "shield") return G + "shield";
  if (ICONS[name]) return ICONS[name];
  // ชื่อไอเท็มที่ไม่อยู่ในตาราง (เช่นสีเตียง/ป้ายผ้า/กล่องชูลเกอร์แบบอื่น) ใช้ไอคอนกลางของมอด
  if (/_bed$|^bed$/.test(name)) return G + "bed";
  if (/_banner$|^banner$/.test(name) && !/pattern/.test(name)) return G + "banner";
  if (/_skull$|_head$|skull$/.test(name) && !/helmet|armor/.test(name)) return G + "skull";
  if (/shulker_box$/.test(name)) return G + "shulker";
  if (/_door$|^door$/.test(name)) return "textures/items/door_wood";
  if (name === "map") return "textures/items/map_filled";
  return G + "unknown"; // ไม่อยู่ในตารางและเดาไม่ได้ → ไอคอน ? (ดีกว่าช่องสีม่วง-ดำ)
}
const ARMOR_SLOTS = [
  [EquipmentSlot.Head, "หัว"], [EquipmentSlot.Chest, "ตัว"], [EquipmentSlot.Legs, "ขา"], [EquipmentSlot.Feet, "เท้า"], [EquipmentSlot.Offhand, "มือรอง"],
];
// รายการของทั้งหมดของผู้ถูกค้น: { label, take() }
function friskEntries(target) {
  const out = [];
  try {
    const inv = target.getComponent("minecraft:inventory").container;
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (!it || isWornCuff(it)) continue;
      out.push({
        icon: iconPath(it.typeId),
        name: itemLabel(it),
        ench: enchantLines(it),
        label: `${isEnchanted(it) ? "§d✦ " : "§f"}${itemLabel(it)} §7x${it.amount}\n§8${i < 9 ? "แถบถือของ ช่อง " + (i + 1) : "กระเป๋า"}`,
        amount: it.amount,
        take: (n) => {
          const cur = inv.getItem(i);
          if (!cur || cur.typeId !== it.typeId) return undefined;
          const k = Math.max(1, Math.min(n ?? cur.amount, cur.amount));
          if (k >= cur.amount) { inv.setItem(i, undefined); return cur; }
          const out = cur.clone(); out.amount = k;
          cur.amount -= k; inv.setItem(i, cur);
          return out;
        },
      });
    }
  } catch {}
  try {
    const eq = target.getComponent("minecraft:equippable");
    for (const [slot, name] of ARMOR_SLOTS) {
      const it = eq.getEquipment(slot);
      if (!it || isWornCuff(it)) continue;
      out.push({
        icon: iconPath(it.typeId),
        name: itemLabel(it),
        ench: enchantLines(it),
        label: `${isEnchanted(it) ? "§d✦ " : "§f"}${itemLabel(it)} §7x${it.amount}\n§8สวมอยู่: ${name}`,
        amount: 1,
        take: () => { const cur = eq.getEquipment(slot); if (!cur || cur.typeId !== it.typeId) return undefined; eq.setEquipment(slot, undefined); return cur; },
      });
    }
  } catch {}
  return out;
}

const isGlove = (item) => !!item && item.typeId === GLOVE_ID;
const friskCd = new Map(); // searcherId -> tick ที่ค้นตัวได้อีกครั้ง
const friskCdLeft = (p) => Math.max(0, (friskCd.get(p.id) ?? 0) - system.currentTick);
const isSearching = (id) => { for (const f of frisks.values()) if (f.searcherId === id) return true; return false; };
function startFrisk(p, target) {
  if (inPursuit(p.id)) return banMsg(p);
  if (shackled.has(p.id)) return actionbar(p, "§cมือคุณถูกล่ามโซ่ ใช้ถุงมือค้นตัวไม่ได้");
  if (gloveBlocked(target.id)) return actionbar(p, `§c${target.name} กำลังถูกขโมย/ไล่ล่า — ใช้ถุงมือค้นตัวกับเขาไม่ได้`);
  if (isLocked(p.id)) return actionbar(p, "§cคุณค้นตัวไม่ได้ในตอนนี้");
  if (arrests.has(p.id) || workerOf.has(p.id) || isSearching(p.id)) return actionbar(p, "§cคุณกำลังทำอย่างอื่นอยู่");
  if (target.id === p.id) return;
  const fl = friskCdLeft(p);
  if (fl > 0) { run(p, "playsound random.click @s ~ ~ ~ 0.6 0.5"); return actionbar(p, `§cถุงมือค้นตัวยังใช้ไม่ได้ อีก ${Math.ceil(fl / 20)} วิ`); }
  if (frisks.has(target.id)) return actionbar(p, "§cมีคนกำลังค้นตัวคนนี้อยู่");
  if (p.dimension.id !== target.dimension.id || dist(p.location, target.location) > CFG.ACTION_RANGE) {
    return actionbar(p, `§cเข้าใกล้ ${target.name} อีกหน่อย (ภายใน ${CFG.ACTION_RANGE} บล็อก)`);
  }
  frisks.set(target.id, { searcherId: p.id, start: system.currentTick, slot: p.selectedSlotIndex });
  run(p, "playsound armor.equip_leather @a ~ ~ ~ 0.8 0.9");
  actionbar(p, `§eเริ่มค้นตัว ${target.name} — ยืนใกล้ๆ รอ ${Math.round(CFG.FRISK_TICKS / 20)} วินาที (Shift = ยกเลิก)`);
  try { p.sendMessage(`§eเริ่มค้นตัว ${target.name} — ยืนใกล้ๆ ถือถุงมือค้นตัวไว้ รอ ${Math.round(CFG.FRISK_TICKS / 20)} วินาที (Shift = ยกเลิก)`); } catch {}
  try { target.sendMessage(`§e${p.name} กำลังค้นตัวคุณ! (ย่อตัวเพื่อยกเลิก)`); } catch {}
}
function cancelFrisk(targetId, reason) {
  const f = frisks.get(targetId);
  if (!f) return;
  frisks.delete(targetId);
  friskCd.set(f.searcherId, system.currentTick + CFG.FRISK_COOLDOWN * 20);
  const s = getPlayer(f.searcherId), t = getPlayer(targetId);
  if (s) actionbar(s, `§cยกเลิกการค้นตัว: ${reason}`);
  if (t) actionbar(t, "§aไม่มีใครค้นตัวคุณแล้ว");
}
function tickFrisks() {
  const now = system.currentTick;
  for (const [tid, f] of [...frisks]) {
    const t = getPlayer(tid), s = getPlayer(f.searcherId);
    if (!t || !s) { frisks.delete(tid); continue; }
    if (stuns.has(f.searcherId)) { cancelFrisk(tid, "ถูกช็อต"); continue; }
    if (s.dimension.id !== t.dimension.id || dist(s.location, t.location) > CFG.ACTION_RANGE) { cancelFrisk(tid, "ห่างเกิน 2.5 บล็อก"); continue; }
    if (now - f.start > 5 && (s.isSneaking || t.isSneaking)) { cancelFrisk(tid, s.isSneaking ? "ยกเลิกเอง" : "ผู้ถูกจับยกเลิก (ย่อตัว)"); continue; }
    const gh = mainHand(s);
    if (s.selectedSlotIndex !== f.slot || !gh || gh.typeId !== GLOVE_ID) { cancelFrisk(tid, "ต้องถือถุงมือค้นตัวไว้"); continue; }
    const t0 = now - f.start;
    if (t0 % 8 === 0) run(s, "playsound armor.equip_leather @a ~ ~ ~ 0.4 1.2");
    if (t0 % 2 === 0) {
      const n = Math.min(10, Math.floor((t0 / CFG.FRISK_TICKS) * 10));
      actionbar(s, `§eกำลังค้นตัว ${t.name} §8[§a${"█".repeat(n)}§8${"█".repeat(10 - n)}§8] §7(Shift=ยกเลิก)`);
      actionbar(t, `§e${s.name} กำลังค้นตัวคุณ §7(ย่อตัวเพื่อยกเลิก)`);
    }
    if (t0 >= CFG.FRISK_TICKS) {
      frisks.delete(tid);
      run(s, "playsound random.pop @a ~ ~ ~ 0.8 1.3");
      openFriskAuto(s, t);
    }
  }
}

function openFrisk(p, target, tries) {
  if (!getPlayer(target.id)) return;
  const entries = friskEntries(target);
  const c = captives.get(target.id);
  const cuffInfo = c ? ` (กุญแจมือ ${Math.ceil(c.hp)}%)` : "";
  const form = new ActionFormData().title(`ค้นตัว ${target.name}`);
  form.body(entries.length
    ? `§7พบของ ${entries.length} รายการ${cuffInfo}${CFG.FRISK_CONFISCATE ? "\n§7แตะรายการเพื่อยึด (เลือกจำนวนได้)" : ""}`
    : `§7ไม่พบของใดๆ${cuffInfo}`);
  for (const e of entries) form.button(e.label, e.icon);
  form.button("§cปิด");
  form.show(p).then((res) => {
    if (res.canceled) {
      if (res.cancelationReason === FormCancelationReason.UserBusy && tries < 30) system.runTimeout(() => openFrisk(p, target, tries + 1), 10);
      return;
    }
    const i = res.selection;
    if (i === undefined || i >= entries.length) return;
    if (!CFG.FRISK_CONFISCATE || !getPlayer(target.id) || p.dimension.id !== target.dimension.id || dist(p.location, target.location) > CFG.ACTION_RANGE + 2) return;
    const e = entries[i];
    const doTake = (n) => {
      const taken = e.take(n);
      if (taken) {
        giveKey(p, taken);
        run(p, "playsound random.pop @a ~ ~ ~ 0.6 1.1");
        actionbar(p, `§aยึด ${itemLabel(taken)} x${taken.amount} แล้ว`);
        try { target.sendMessage(`§c${p.name} ยึด ${itemLabel(taken)} x${taken.amount} ของคุณ`); } catch {}
      }
      openFrisk(p, target, 0);
    };
    const proceed = (n) => confirmSeize(p, target, e.name, e.icon, n, () => doTake(n), () => openFrisk(p, target, 0), 0, "seize", e.ench || []);
    if (e.amount > 1) askQuantity(p, target, e, proceed, 0);
    else proceed(1);
  }).catch(() => {});
}

// หน้าต่างยืนยัน: "คุณต้องการยึด <ชื่อ> x<จำนวน> จาก <เป้าหมาย> หรือไม่" ปุ่มยึดมีรูปไอเท็มที่จะยึด
function confirmSeize(p, target, name, icon, n, yes, no, tries, kind = "seize", ench = []) {
  if (!CFG.FRISK_CONFIRM) return yes();
  const back = kind === "return";
  const form = new ActionFormData().title(back ? "ยืนยันการวางคืน" : "ยืนยันการยึด");
  form.body(back
    ? `§fคุณต้องการวางคืน §e${name} §fจำนวน §a${n} §fชิ้น\n§fให้ §b${target.name} §fหรือไม่?`
    : `§fคุณต้องการยึด §e${name} §fจำนวน §a${n} §fชิ้น\n§fจาก §b${target.name} §fหรือไม่?`
      + (ench.length ? `\n\n§d✦ ไอเท็มนี้เอนชาร์จ (${ench.length} อย่าง):\n` + ench.map((x) => `§d  - ${x}`).join("\n") : ""));
  form.button(back ? `§2วางคืน ${name} x${n}` : `§2ยึด ${name} x${n}`, icon);
  form.button(back ? "§cไม่วางคืน" : "§cไม่ยึด");
  form.show(p).then((res) => {
    if (res.canceled) {
      if (res.cancelationReason === FormCancelationReason.UserBusy && tries < 30) system.runTimeout(() => confirmSeize(p, target, name, icon, n, yes, no, tries + 1, kind, ench), 10);
      else no();
      return;
    }
    if (res.selection === 0) yes(); else no();
  }).catch(() => {});
}

// เลือกจำนวนที่จะยึด (สไลเดอร์ 1..จำนวนที่มี, ค่าเริ่มต้น = ทั้งหมด) ปิด/ยกเลิก = กลับไปหน้ารายการ
function askQuantity(p, target, e, done, tries) {
  const max = e.amount;
  const form = new ModalFormData().title(`ยึด ${e.name}`);
  form.slider(`จำนวนที่จะยึด (มีอยู่ ${max})`, 1, max, 1, max);
  form.show(p).then((res) => {
    if (res.canceled) {
      if (res.cancelationReason === FormCancelationReason.UserBusy && tries < 30) system.runTimeout(() => askQuantity(p, target, e, done, tries + 1), 10);
      else reopenFrisk(p, target);
      return;
    }
    const n = Math.max(1, Math.min(max, Math.round(Number(res.formValues && res.formValues[0]) || max)));
    done(n);
  }).catch(() => {});
}

// ชั้นสำรอง: ถ้ามีกระสุนหลุดออกมาจากตัวผู้ถูกจับ (และไม่มีผู้เล่นอิสระอยู่ใกล้กว่า) ให้ลบทิ้งทันที
safeSub(world.afterEvents, "entitySpawn", ({ entity }) => {
  try {
    if (!entity || !PROJECTILE_ENTITIES.has(entity.typeId)) return;
    const l = entity.location;
    let nearestCap = 9, nearestFree = 9;
    for (const o of world.getAllPlayers()) {
      if (o.dimension.id !== entity.dimension.id) continue;
      const d = Math.hypot(o.location.x - l.x, o.location.y + 1.2 - l.y, o.location.z - l.z);
      if (captives.has(o.id)) nearestCap = Math.min(nearestCap, d); else nearestFree = Math.min(nearestFree, d);
    }
    if (nearestCap < 2.2 && nearestCap <= nearestFree) entity.remove();
  } catch {}
});

// ===================== ค้นตัวแบบ "กล่องจริง" =====================
// สร้างกล่องชั่วคราว (เอนทิตีที่มีช่องเก็บของ 54 ช่อง) ตรงหน้าผู้ค้น คัดลอกของของเป้าหมายลงกล่อง
//   แถวบนสุด: เกราะ หัว/ตัว/ขา/เท้า (ช่อง 1-4) และมือรอง (ช่องสุดท้าย) | กลาง: กระเป๋า | ล่างสุด: แถบถือของ
// ผู้ค้นคลิกขวาที่กล่องเพื่อเปิดหน้าต่างกล่องของเกม หยิบของออกจากกล่อง = ของถูกหักออกจากเป้าหมายจริง
// (ของที่ใส่เข้ากล่องจะถูกคืนให้ผู้ค้น) ถ้ากล่องเปิดไม่ได้ ให้ย่อตัวแล้วคลิกกล่อง เพื่อใช้หน้าต่างรายการแทน
/** searcherId -> { entity, targetId, snap[], map[], born } */
const boxes = new Map();
const BOX_TYPE = "cuff:search_box";
function boxMap() {
  const m = Array(54).fill(null);
  [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet].forEach((s, i) => { m[i] = { kind: "eq", slot: s }; });
  m[8] = { kind: "eq", slot: EquipmentSlot.Offhand };
  for (let i = 9; i < 36; i++) m[i] = { kind: "inv", idx: i };       // กระเป๋า
  for (let i = 0; i < 9; i++) m[36 + i] = { kind: "inv", idx: i };   // แถบถือของ (แถวล่างสุดของของเป้าหมาย)
  return m;
}
function refGet(t, r) {
  try {
    if (r.kind === "inv") return t.getComponent("minecraft:inventory").container.getItem(r.idx);
    return t.getComponent("minecraft:equippable").getEquipment(r.slot);
  } catch { return undefined; }
}
function refSet(t, r, it) {
  try {
    if (r.kind === "inv") t.getComponent("minecraft:inventory").container.setItem(r.idx, it);
    else t.getComponent("minecraft:equippable").setEquipment(r.slot, it);
  } catch {}
}
const sigOf = (it) => (it ? `${it.typeId}|${it.amount}` : "");
function endBox(searcherId) {
  const b = boxes.get(searcherId);
  if (!b) return;
  boxes.delete(searcherId);
  if (!b.steal) friskCd.set(searcherId, system.currentTick + CFG.FRISK_COOLDOWN * 20);
  const s = getPlayer(searcherId);
  try { // ของที่ถูกใส่ค้างในกล่อง คืนให้ผู้ค้น
    const c = b.entity.getComponent("minecraft:inventory").container;
    for (let i = 0; i < c.size; i++) {
      const it = c.getItem(i);
      if (it && s && !b.map[i]) giveKey(s, it);
    }
  } catch {}
  try { b.entity.remove(); } catch {}
}
function openFriskBox(s, t, steal = false) {
  if (!steal && (CFG.FRISK_MODE !== "box" || !CFG.FRISK_CONFISCATE)) return openFrisk(s, t, 0); // ดูอย่างเดียว = ใช้หน้าต่างรายการ (กล่องจริงกันการหยิบไม่ได้)
  endBox(s.id);
  try {
    const d = s.getViewDirection(), h = s.getHeadLocation();
    const pos = { x: h.x + d.x * 1.3, y: Math.max(s.location.y, h.y - 0.9 + d.y * 0.5), z: h.z + d.z * 1.3 };
    const e = s.dimension.spawnEntity(BOX_TYPE, pos);
    try { e.nameTag = steal ? `§c§lขโมย §r§f${t.name}` : `ค้นตัว ${t.name}`; } catch {}
    const map = boxMap();
    const c = e.getComponent("minecraft:inventory").container;
    const snap = [];
    for (let i = 0; i < 54; i++) {
      const it = map[i] ? refGet(t, map[i]) : undefined;
      snap.push(sigOf(it));
      if (it) c.setItem(i, it);
    }
    boxes.set(s.id, { entity: e, targetId: t.id, snap, map, born: system.currentTick, opened: false, steal });
    run(s, "playsound random.chestopen @a ~ ~ ~ 0.8 1.1");
    if (steal) { actionbar(s, "§c[คลิกขวาที่กล่องตรงหน้า] เพื่อขโมย — มีเวลาจำกัด!"); }
    else {
      try { s.sendMessage(`§eค้นตัว ${t.name} เสร็จแล้ว — §a[คลิกขวาที่กล่องตรงหน้า] §eเพื่อเปิดดูของ (ถ้าเปิดไม่ได้ ให้ย่อตัวแล้วคลิกกล่อง)`); } catch {}
      actionbar(s, "§a[คลิกขวาที่กล่องตรงหน้า] เพื่อเปิดดูของ");
    }
  } catch {
    if (steal) { startView(s, t, true); const th = thefts.get(s.id); if (th) th.ui = "chest"; openFriskChest(s, t, 0, true); }
    else openFrisk(s, t, 0); // เกมไม่รู้จักเอนทิตีกล่อง → ใช้หน้าต่างรายการเดิม
  }
}
function tickBoxes() {
  const now = system.currentTick;
  for (const [sid, b] of [...boxes]) {
    const s = getPlayer(sid), t = getPlayer(b.targetId);
    let alive = false;
    try { alive = typeof b.entity.isValid === "function" ? b.entity.isValid() : b.entity.isValid; } catch {}
    if (!s || !t || !alive || s.dimension.id !== t.dimension.id || dist(s.location, t.location) > CFG.ACTION_RANGE + 4 || now - b.born > CFG.BOX_SECONDS * 20) { endBox(sid); continue; }
    let c;
    try { c = b.entity.getComponent("minecraft:inventory").container; } catch { endBox(sid); continue; }
    for (let i = 0; i < 54; i++) {
      const ref = b.map[i];
      const boxIt = c.getItem(i), boxSig = sigOf(boxIt);
      if (!ref) { // ช่องที่ไม่ได้ใช้: ใส่อะไรเข้ามา = คืนให้ผู้ค้น
        if (boxIt) { c.setItem(i, undefined); giveKey(s, boxIt); }
        continue;
      }
      const snapSig = b.snap[i];
      const cur = refGet(t, ref), curSig = sigOf(cur);
      if (boxSig === snapSig && curSig === snapSig) continue;
      if (boxSig !== snapSig) {
        // ผู้ค้นเปลี่ยนช่องในกล่อง → หักของเป้าหมายตามที่ถูกหยิบออก
        const typeId = snapSig ? snapSig.split("|")[0] : undefined, amt = snapSig ? Number(snapSig.split("|")[1]) : 0;
        let removed = 0;
        if (snapSig) {
          if (boxIt && boxIt.typeId === typeId) {
            if (boxIt.amount < amt) removed = amt - boxIt.amount;
            else if (boxIt.amount > amt) { // ใส่เพิ่มในช่องเดิม → ส่วนเกินคืนผู้ค้น
              const extra = boxIt.clone(); extra.amount = boxIt.amount - amt; giveKey(s, extra);
              const keep = boxIt.clone(); keep.amount = amt; c.setItem(i, keep);
            }
          } else removed = amt; // หยิบออกหมด หรือสลับเป็นของอื่น
        }
        if (boxIt && (!snapSig || boxIt.typeId !== typeId)) { c.setItem(i, undefined); giveKey(s, boxIt); } // ของที่ผู้ค้นวางลงกล่อง = คืนให้
        if (removed > 0 && cur && cur.typeId === typeId) {
          if (cur.amount > removed) { cur.amount -= removed; refSet(t, ref, cur); } else refSet(t, ref, undefined);
          if (b.steal) { const th = thefts.get(sid); if (th) th.stolen += removed; } // ขโมยเงียบๆ ไม่แจ้งเหยื่อจนกว่าจะจบ
          else { try { t.sendMessage(`§c${s.name} ยึด ${itemLabel({ typeId })} x${removed} ของคุณ`); } catch {} }
        }
        b.snap[i] = sigOf(c.getItem(i));
      } else {
        // เป้าหมายขยับของเอง → อัปเดตกล่องให้ตรง
        c.setItem(i, cur);
        b.snap[i] = curSig;
      }
    }
  }
}

// ===================== ค้นตัวแบบหน้าต่างกล่อง (หน้าจอกล่องของมอด เปิดอัตโนมัติ) =====================
// ฟอร์มพิเศษที่ชื่อขึ้นต้นด้วย CHEST_MARK จะถูกหน้าจอ (ui/server_form.json ใน RP) วาดเป็นตารางไอเท็มคล้ายกล่อง
//   แถวบน: เกราะ หัว/ตัว/ขา/เท้า + มือรอง | แถวกลาง: กระเป๋า | แถวล่าง: แถบถือของ
// แตะช่องไอเท็ม = ยึด (ถ้ามีหลายชิ้นเลือกจำนวนได้) ของหายจากกล่อง = หายจากตัวเป้าหมายจริง ปิดหน้าต่าง = จบ
const CHEST_MARK = "§r§c§f§u§f§r";
function slotTake(t, ref, n) {
  const cur = refGet(t, ref);
  if (!cur) return undefined;
  const k = Math.max(1, Math.min(n ?? cur.amount, cur.amount));
  if (k >= cur.amount) { refSet(t, ref, undefined); return cur; }
  const out = cur.clone(); out.amount = k;
  cur.amount -= k; refSet(t, ref, cur);
  return out;
}
// ===== สถานะ "กำลังเปิดหน้าต่างค้นตัว" (ผู้ถูกค้นย่อตัวระหว่างที่หน้าต่างเปิดอยู่ = ยกเลิก) =====
/** searcherId -> { targetId, born, cancelled } */
const views = new Map();
function startView(s, t, steal = false) { views.set(s.id, { targetId: t.id, born: system.currentTick, cancelled: false, steal }); }
function endView(sid) {
  const v = views.get(sid);
  if (v && !v.steal) friskCd.set(sid, system.currentTick + CFG.FRISK_COOLDOWN * 20); // ปิดหน้าต่างค้นตัว = เริ่มคูลดาวน์
  views.delete(sid);
}
function viewCancelled(p) { const v = views.get(p.id); return !v || v.cancelled; }
function tickViews() {
  const now = system.currentTick;
  for (const [sid, v] of [...views]) {
    if (v.cancelled) continue;
    const s = getPlayer(sid), t = getPlayer(v.targetId);
    if (!s || !t) { views.delete(sid); continue; }
    let why;
    if (v.steal) continue; // การขโมยจัดการโดย tickThefts
    if (now - v.born > 5 && t.isSneaking) why = "ผู้ถูกค้นยกเลิก (ย่อตัว)";
    else if (s.dimension.id !== t.dimension.id || dist(s.location, t.location) > CFG.ACTION_RANGE + 3) why = "ห่างกันเกินไป";
    if (why) {
      v.cancelled = true;
      run(s, "playsound note.bass @s ~ ~ ~ 1 0.6");
      try { s.sendMessage(`§cการค้นตัว ${t.name} ถูกยกเลิก: ${why} — ปิดหน้าต่างได้เลย`); } catch {}
      actionbar(s, `§cการค้นตัวถูกยกเลิก: ${why}`);
      actionbar(t, "§aคุณยกเลิกการค้นตัวแล้ว");
    }
  }
}
function reopenFrisk(p, t) {
  if (CFG.FRISK_MODE === "chest") openFriskChest(p, t, 0);
  else openFrisk(p, t, 0);
}
function openFriskChest(p, t, tries, steal = false) {
  if (!getPlayer(t.id)) return endView(p.id);
  if (viewCancelled(p)) return;
  const map = boxMap().slice(0, 45);
  const items = map.map((r) => (r ? refGet(t, r) : undefined));
  const form = new ActionFormData().title(`${CHEST_MARK}${steal ? "§c§lขโมย §r" : "ค้นตัว "}${t.name}`).body(" ");
  const addBtn = (it) => {
    if (!it) { form.button("  "); return; }
    const cnt = it.amount > 1 ? String(Math.min(it.amount, 99)).padStart(2, " ") : "  ";
    const en = isEnchanted(it);
    form.button(`${cnt}${en ? "§d" : ""}${itemLabel(it)}${en ? " §d✦เอนชาร์จ" : ""}§r §8x${it.amount}`, iconPath(it.typeId));
  };
  items.forEach(addBtn);   // ปุ่ม 0-44 = ของเป้าหมาย (กดเพื่อยึด)
  // ปุ่ม 45 = ข้อความจำนวนของ, ปุ่ม 46 = รูปนาฬิกานับถอยหลัง (หน้าจอ ui/cuff_chest.json วาดเป็นแถบข้อมูลด้านบน)
  const total = items.reduce((n, it) => n + (it ? it.amount : 0), 0), used = items.filter(Boolean).length;
  form.button(`§fของในตัว §e${total} §fชิ้น §7(${used} ช่อง)`);
  const th0 = steal ? thefts.get(p.id) : undefined;
  if (th0) {
    const left = Math.max(0, Math.min(CFG.STEAL_SECONDS, Math.ceil((CFG.STEAL_SECONDS * 20 - (system.currentTick - th0.born)) / 20)));
    form.button(`clock#${left}`, `textures/ui/cuff_clock/${left}`);
  } else form.button("");
  form.show(p).then((res) => {
    if (steal && !thefts.has(p.id)) { endView(p.id); return; } // ขโมยจบแล้ว (หมดเวลา/ถูกปิดอัตโนมัติ)
    if (res.canceled) {
      if (res.cancelationReason === FormCancelationReason.UserBusy && tries < 30) system.runTimeout(() => openFriskChest(p, t, tries + 1, steal), 10);
      else if (steal) { endView(p.id); finishSteal(p.id, "closed"); } // ปิดหน้าต่างเอง = ขโมยเรียบร้อย
      else endView(p.id);
      return;
    }
    if (viewCancelled(p)) { endView(p.id); return; } // ถูกยกเลิกระหว่างเปิดหน้าต่าง: ไม่ทำอะไร ไม่เปิดซ้ำ
    if (steal && !thefts.has(p.id)) { endView(p.id); return; } // หมดเวลา/จบแล้ว
    const i = res.selection;
    const again = () => system.run(() => openFriskChest(p, t, 0, steal));
    if (i === undefined || (!steal && !CFG.FRISK_CONFISCATE) || !getPlayer(t.id) || p.dimension.id !== t.dimension.id || dist(p.location, t.location) > CFG.ACTION_RANGE + 2) return again();
    const it = i < 45 ? items[i] : undefined;
    if (!it) return again(); // กดช่องว่าง = เปิดหน้าต่างเดิมกลับมาทันที
    if (steal) { // ขโมยทันที ไม่ถามยืนยัน ไม่ถามจำนวน (เอาทั้งกอง) ไม่แจ้งเหยื่อจนกว่าจะจบ
      const taken = slotTake(t, map[i], undefined);
      const th = thefts.get(p.id);
      if (taken) { giveKey(p, taken); if (th) { th.stolen += taken.amount; (th.items = th.items || []).push(taken.clone()); } run(p, "playsound random.pop @s ~ ~ ~ 0.5 1.3"); }
      return again();
    }
    const doTake = (n) => {
      if (viewCancelled(p)) return endView(p.id);
      const taken = slotTake(t, map[i], n);
      if (taken) {
        giveKey(p, taken);
        run(p, "playsound random.pop @a ~ ~ ~ 0.6 1.1");
        const en = isEnchanted(taken) ? " §d(เอนชาร์จ)" : "";
        actionbar(p, `§aยึด ${itemLabel(taken)}${en} §ax${taken.amount} แล้ว`);
        try { t.sendMessage(`§c${p.name} ยึด ${itemLabel(taken)}${en} §cx${taken.amount} ของคุณ`); } catch {}
      }
      again();
    };
    const nm = itemLabel(it), ic = iconPath(it.typeId);
    const proceed = (n) => confirmSeize(p, t, nm, ic, n, () => doTake(n), again, 0, "seize", enchantLines(it));
    if (it.amount > 1) askQuantity(p, t, { name: nm, amount: it.amount }, proceed, 0);
    else proceed(1);
  }).catch(() => {});
}
// เปิดหน้าต่างค้นตัวตามโหมดที่เลือก
function openFriskAuto(s, t) {
  if (CFG.FRISK_MODE === "chest" && CFG.FRISK_CONFISCATE) {
    startView(s, t);
    return openFriskChest(s, t, 0);
  }
  return openFriskBox(s, t);
}

// ===================== ถุงมือขโมย (ขโมยของจากผู้เล่นภายใน 5 วินาที) =====================
// คลิกขวาที่ผู้เล่นด้วยถุงมือขโมย → เปิดหน้าต่างกล่องของเขาทันที (ไม่มีรอ) มีเวลา 5 วิ หยิบของได้ทันทีไม่มีหน้าต่างถามยืนยัน
// หมดเวลา/ปิดหน้าต่างเอง = ขโมยเสร็จ: ปิดหน้าต่าง, จอเราขึ้นว่าขโมยได้กี่ชิ้น, อีกฝ่ายถูกแจ้งว่าถูกขโมย, เสียงไซเรนตำรวจ, คูลดาวน์ 30 วิ
// ถ้าเหยื่อรู้ตัว: ย่อ + เงยหน้า + กระโดด พร้อมกัน → ปิดหน้าต่างขโมยทันที ขโมยไม่ได้ และคนขโมยโดนช็อต 7 วิ
/** thiefId -> { targetId, born, stolen, done, ui } */
const thefts = new Map();
const stealCd = new Map(); // thiefId -> tick ที่ใช้ได้อีกครั้ง
const isStealGlove = (item) => !!item && item.typeId === STEAL_ID;
const stealCdLeft = (p) => Math.max(0, (stealCd.get(p.id) ?? 0) - system.currentTick);

function startSteal(p, t) {
  if (inPursuit(p.id)) return banMsg(p);
  if (shackled.has(p.id)) return actionbar(p, "§cมือคุณถูกล่ามโซ่ ใช้ถุงมือขโมยไม่ได้");
  if (t && gloveBlocked(t.id)) return actionbar(p, `§c${t.name} กำลังถูกขโมย/ไล่ล่า — ใช้ถุงมือขโมยกับเขาไม่ได้`);
  if (isLocked(p.id)) return actionbar(p, "§cคุณขโมยไม่ได้ในตอนนี้");
  if (!t || t.id === p.id) return;
  if (thefts.has(p.id) || boxes.has(p.id) || views.has(p.id) || isSearching(p.id)) return;
  if (captives.has(t.id)) return actionbar(p, `§c${t.name} ถูกล็อกกุญแจมืออยู่ — ขโมยไม่ได้`);
  const left = stealCdLeft(p);
  if (left > 0) { run(p, "playsound random.click @s ~ ~ ~ 0.6 0.5"); return actionbar(p, `§cถุงมือขโมยยังใช้ไม่ได้ อีก ${Math.ceil(left / 20)} วิ`); }
  if (!p.isSneaking) return actionbar(p, "§cต้องย่อตัว (Shift) ค้างไว้ตอนขโมย");
  if (p.dimension.id !== t.dimension.id || dist(p.location, t.location) > CFG.STEAL_RANGE) {
    return actionbar(p, `§cเข้าใกล้ ${t.name} อีกหน่อย (ภายใน ${CFG.STEAL_RANGE} บล็อก)`);
  }
  // ช่วงรอ (ย่อค้างไว้ก่อนจะขโมยได้) แล้วค่อยเปิดหน้าต่าง
  thefts.set(p.id, { targetId: t.id, born: system.currentTick, stolen: 0, done: false, ui: "box", phase: "wait", items: [] });
  run(p, "playsound random.pop @s ~ ~ ~ 0.5 0.6"); // เงียบ ไม่ให้เหยื่อได้ยิน
  // คำแนะนำสำหรับคนขโมยเท่านั้น (ห้ามบอกเหยื่อระหว่างขโมย)
  try { p.sendMessage(`§7[คำแนะนำ] ย่อตัวค้างไว้ ${CFG.STEAL_WAIT} วิ ก่อนหน้าต่างจะเปิด · ถ้าเหยื่อรู้ตัว (ย่อ+เงยหน้า+กระโดด) คุณจะถูกช็อต ${CFG.STEAL_STUN} วิ และของที่ได้จะคืนเจ้าของ · ถ้าเหยื่อเดินห่างเกิน ${CFG.STEAL_RANGE} บล็อก หน้าต่างจะปิดและมีเสียงเตือน`); } catch {}
}
function openStealWindow(p, t) {
  const th = thefts.get(p.id);
  if (!th) return;
  th.phase = "open"; th.born = system.currentTick;
  if (CFG.FRISK_MODE === "chest" || CFG.FRISK_MODE === "form") { th.ui = "chest"; startView(p, t, true); openFriskChest(p, t, 0, true); }
  else { th.ui = "box"; openFriskBox(p, t, true); }
  // เปิดหน้าต่างไม่สำเร็จเลย = ยกเลิก ไม่เสียคูลดาวน์
  if (th.ui !== "chest" && !boxes.has(p.id)) thefts.delete(p.id);
}
// ยกเลิกช่วงรอ (ยังไม่ได้ขโมย ไม่เสียคูลดาวน์)
function cancelStealWait(sid, why) {
  thefts.delete(sid);
  const s = getPlayer(sid);
  if (s) { actionbar(s, `§cยกเลิกการขโมย: ${why}`); run(s, "playsound note.bass @s ~ ~ ~ 0.8 0.6"); }
}

// เสียงไซเรนตำรวจ (สลับสูง-ต่ำ) ดังรอบตัวคนขโมย
function playSiren(p) {
  for (let i = 0; i < 10; i++) {
    system.runTimeout(() => {
      const q = getPlayer(p.id);
      if (q) run(q, `playsound note.pling @a ~ ~ ~ 4 ${i % 2 === 0 ? "1.5" : "0.9"}`);
    }, i * 7);
  }
}

// เอาของที่ขโมยออกจากกระเป๋าคนขโมยแล้วคืนให้เหยื่อ คืนจำนวนชิ้นที่คืนได้
function removeFromInv(p, typeId, nameTag, amount) {
  let need = amount, got = 0;
  try {
    const c = p.getComponent("minecraft:inventory").container;
    for (let i = 0; i < c.size && need > 0; i++) {
      const cur = c.getItem(i);
      if (!cur || cur.typeId !== typeId || cur.nameTag !== nameTag) continue;
      const k = Math.min(need, cur.amount);
      if (k >= cur.amount) c.setItem(i, undefined); else { cur.amount -= k; c.setItem(i, cur); }
      need -= k; got += k;
    }
  } catch {}
  return got;
}
function returnStolen(s, t, it) {
  const got = removeFromInv(s, it.typeId, it.nameTag, it.amount);
  if (got > 0) { try { const out = it.clone(); out.amount = got; giveKey(t, out); } catch {} }
  return got;
}

function finishSteal(thiefId, reason) {
  const th = thefts.get(thiefId);
  if (!th || th.done) return;
  th.done = true;
  thefts.delete(thiefId);
  stealCd.set(thiefId, system.currentTick + CFG.STEAL_COOLDOWN * 20);
  // ปิดหน้าต่างของคนขโมยอัตโนมัติ
  if (boxes.has(thiefId)) endBox(thiefId);
  const v = views.get(thiefId);
  if (v) { v.cancelled = true; views.delete(thiefId); }
  const s = getPlayer(thiefId), t = getPlayer(th.targetId);
  if (s) { try { uiManager.closeAllForms(s); } catch {} }
  if (reason === "caught") {
    // คืนของที่ขโมยไปให้เจ้าของทั้งหมด (เอาออกจากกระเป๋าคนขโมย)
    let back = 0;
    if (s && t) for (const it of th.items || []) back += returnStolen(s, t, it);
    if (s) {
      zapHit(t, s, { stun: CFG.STEAL_STUN, color: "§c", label: "ถูกจับได้" }, true);
      say(s, `§c✋ ถูกจับได้! ขโมยไม่สำเร็จ${back ? ` — ของ ${back} ชิ้นถูกคืนเจ้าของ` : ""}`);
    }
    if (t) say(t, `§a✔ คุณจับได้ว่า ${s ? s.name : "ใครบางคน"} กำลังขโมย — ช็อตแล้ว ${CFG.STEAL_STUN} วิ${back ? ` และได้ของคืน ${back} ชิ้น` : ""}`);
    return;
  }
  if (s) {
    try { s.onScreenDisplay.setTitle(`§aขโมยได้ ${th.stolen} ชิ้น`, { subtitle: th.stolen > 0 ? "§7ระวังโดนจับ" : "§7ไม่ได้อะไรเลย", fadeInDuration: 3, stayDuration: 50, fadeOutDuration: 10 }); } catch {}
    try { s.sendMessage(`§a[ขโมย] ขโมยจาก ${t ? t.name : "เป้าหมาย"} ได้ ${th.stolen} ชิ้น`); } catch {}
    if (th.stolen > 0 || reason === "far") playSiren(s);
  }
  if (t) {
    try { t.onScreenDisplay.setTitle("§c§lคุณถูกขโมย!", { subtitle: `§f${s ? s.name : "ใครบางคน"} §7ขโมยของคุณ ${th.stolen} ชิ้น`, fadeInDuration: 3, stayDuration: 60, fadeOutDuration: 10 }); } catch {}
    try { t.sendMessage(`§c[ถูกขโมย] ${s ? s.name : "ใครบางคน"} ขโมยของคุณ ${th.stolen} ชิ้น${reason === "timeout" ? " (หมดเวลา)" : ""}`); } catch {}
    run(t, "playsound note.bass @s ~ ~ ~ 1 0.5");
  }
  if (s && t && th.stolen > 0 && (th.items || []).length > 0 && reason !== "left") startPursuit(s, t, th);
}

function tickThefts() {
  const now = system.currentTick;
  for (const [sid, th] of [...thefts]) {
    const s = getPlayer(sid), t = getPlayer(th.targetId);
    if (!s || !t) { if (th.phase === "wait") thefts.delete(sid); else finishSteal(sid, "left"); continue; }
    // เหยื่อรู้ตัว: ย่อ + เงยหน้า + กระโดด พร้อมกัน → คนขโมยโดนช็อต ของคืนเจ้าของ
    let pitch = 0;
    try { pitch = t.getRotation().x; } catch {}
    if (t.isSneaking && t.isJumping && pitch < -45) { finishSteal(sid, "caught"); continue; }
    const far = s.dimension.id !== t.dimension.id || dist(s.location, t.location) > CFG.STEAL_RANGE + 0.2;
    if (th.phase === "wait") { // ช่วงรอ 5 วิ ก่อนเริ่มขโมย
      if (captives.has(t.id)) { cancelStealWait(sid, `${t.name} ถูกล็อกกุญแจมือ`); continue; }
      if (stuns.has(sid)) { cancelStealWait(sid, "ถูกช็อต"); continue; }
      if (!s.isSneaking) { cancelStealWait(sid, "ต้องย่อตัวค้างไว้"); continue; }
      const gh = mainHand(s);
      if (!isStealGlove(gh)) { cancelStealWait(sid, "ต้องถือถุงมือขโมยไว้"); continue; }
      if (far) { cancelStealWait(sid, `ห่างเกิน ${CFG.STEAL_RANGE} บล็อก`); continue; }
      const age = now - th.born, total = CFG.STEAL_WAIT * 20;
      if (age >= total) { openStealWindow(s, t); continue; }
      if (age % 2 === 0) { const n = Math.min(10, Math.floor((age / total) * 10)); actionbar(s, `§cกำลังล้วงกระเป๋า ${t.name} §8[§c${"█".repeat(n)}§8${"█".repeat(10 - n)}§8] §7(ย่อค้างไว้)`); }
      if (age % 10 === 0) run(s, "playsound armor.equip_leather @s ~ ~ ~ 0.3 1.2");
      continue;
    }
    const age = now - th.born;
    if (age >= CFG.STEAL_SECONDS * 20) { finishSteal(sid, "timeout"); continue; }
    if (age > 12) { // คนขโมยปิดหน้าต่างเอง = ขโมยเรียบร้อย
      const open = th.ui === "chest" ? views.has(sid) && !views.get(sid).cancelled : boxes.has(sid);
      if (!open) { finishSteal(sid, "closed"); continue; }
    }
    if (far) { finishSteal(sid, "far"); continue; } // เหยื่อเดินออกเกิน 2 บล็อก: ปิดหน้าต่าง + เสียงทันที
    if (now % 2 === 0) actionbar(s, `§c⏱ ${Math.ceil((CFG.STEAL_SECONDS * 20 - age) / 20)} วิ §7| §fขโมยแล้ว §a${th.stolen} §fชิ้น`);
    if (age % 20 === 0 && age > 0) run(s, "playsound note.hat @s ~ ~ ~ 0.6 1.6");
  }
}

// ===================== ไล่ล่าหลังขโมยเสร็จ =====================
// เหยื่อขยับไม่ได้ 0.5 วิ → ตีโจร = โจรขยับไม่ได้ 2 วิ → คลิกขวาที่ตัวโจรรอ 2 วิ = ได้ของคืนครบ
// โจรออกนอกวงรัศมี 15 บล็อกรอบเหยื่อ → นับถอยหลัง 15 วิ (โจรเห็นหลอดแดง เหยื่อเห็นหลอดส้ม) หมดเวลา = เหยื่อเสียของถาวร
// โจรเห็นวงสีแดง เหยื่อเห็นวงสีเขียว (วงกลมรัศมี 15 บล็อกรอบตัวเหยื่อ)
/** thiefId -> { thiefId, victimId, items, born, outStart, rec } */
const pursuits = new Map();
const bar = (n, total, col) => { const k = Math.max(0, Math.min(10, Math.round((n / total) * 10))); return `§8[${col}${"█".repeat(k)}§8${"█".repeat(10 - k)}§8]`; };

const chat = (p, text) => { try { p.sendMessage(text); } catch {} };
// ===== เก็บสถานะข้ามการออกเกม: รายการ "ต้องคืน/ต้องยึด" ที่จะทำเมื่อผู้เล่นกลับเข้าเกม =====
const PUR_PROP = "cuff:pursuit", PEND_PROP = "cuff:pending";
function serItem(it) {
  const o = { t: it.typeId, a: it.amount };
  try { if (it.nameTag) o.n = it.nameTag; } catch {}
  try { const l = it.getLore(); if (l && l.length) o.l = l; } catch {}
  try { const e = it.getComponent("minecraft:enchantable"); if (e) { const list = e.getEnchantments().map((x) => [x.type.id, x.level]); if (list.length) o.e = list; } } catch {}
  try { const d = it.getComponent("minecraft:durability"); if (d && d.damage) o.d = d.damage; } catch {}
  return o;
}
function deserItem(o) {
  try {
    const it = new ItemStack(o.t, o.a);
    if (o.n) it.nameTag = o.n;
    if (o.l) it.setLore(o.l);
    if (o.d) { const d = it.getComponent("minecraft:durability"); if (d) d.damage = o.d; }
    if (o.e) { const e = it.getComponent("minecraft:enchantable"); if (e) for (const [id, lv] of o.e) { try { e.addEnchantment({ type: id, level: lv }); } catch {} } }
    return it;
  } catch { return undefined; }
}
function loadPending() { try { const r = world.getDynamicProperty(PEND_PROP); return typeof r === "string" ? JSON.parse(r) : []; } catch { return []; } }
function savePending(l) { try { world.setDynamicProperty(PEND_PROP, l.length ? JSON.stringify(l) : undefined); } catch {} }
function addPending(playerId, kind, ser) { if (!ser || !ser.length) return; const l = loadPending(); l.push({ id: playerId, kind, items: ser }); savePending(l); }
function applyPending(p) {
  const l = loadPending(), mine = l.filter((x) => x.id === p.id);
  if (!mine.length) return;
  savePending(l.filter((x) => x.id !== p.id));
  for (const x of mine) {
    let n = 0;
    if (x.kind === "give") { for (const o of x.items) { const it = deserItem(o); if (it) { giveKey(p, it); n += it.amount; } } if (n) chat(p, `§a[ของคืน] คุณได้ของที่ถูกขโมยคืน ${n} ชิ้น`); }
    else { for (const o of x.items) n += removeFromInv(p, o.t, o.n, o.a); if (n) chat(p, `§c[ยึดคืน] ของที่ขโมยมา ${n} ชิ้นถูกยึดคืนเจ้าของ เพราะคุณออกเกมตอนกำลังหนี`); }
  }
}
function savePursuits() {
  try { const l = [...pursuits.values()].map((pu) => ({ t: pu.thiefId, v: pu.victimId, i: pu.ser })); world.setDynamicProperty(PUR_PROP, l.length ? JSON.stringify(l) : undefined); } catch {}
}
// เซิร์ฟเวอร์/โฮสต์ปิดระหว่างไล่ล่า (ออกพร้อมกัน): เหยื่อได้ของคืน โจรถูกยึดเมื่อกลับมา
system.runTimeout(() => {
  try {
    const raw = world.getDynamicProperty(PUR_PROP);
    if (typeof raw === "string") {
      for (const x of JSON.parse(raw)) { addPending(x.v, "give", x.i); addPending(x.t, "take", x.i); }
      world.setDynamicProperty(PUR_PROP, undefined);
    }
  } catch {}
  for (const p of world.getAllPlayers()) applyPending(p);
}, 10);
/** ออกเกมใกล้กัน: ใช้ตัดสินกรณีออกพร้อมกัน */
const leaveLimbo = [];
/** playerId -> tick ที่ตายล่าสุด (กันอีเวนต์ออกเกมที่เด้งมาตอนตายถูกเข้าใจว่าออกเกมจริง) */
const recentDeath = new Map();
function pursuitLeave(id) {
  const now = system.currentTick;
  { const dt = recentDeath.get(id); if (dt !== undefined && now - dt < 100) return; }
  { const q0 = pursuits.get(id); if (q0 && q0.resolving) return; }
  for (const q1 of pursuits.values()) if (q1.victimId === id && q1.resolving) return;
  for (let i = leaveLimbo.length - 1; i >= 0; i--) {
    const lb = leaveLimbo[i];
    if (now - lb.tick > 20) { leaveLimbo.splice(i, 1); continue; }
    if (lb.leaver === "victim" && lb.thiefId === id) { // เหยื่อออกก่อนแล้วโจรออกตามทันที = ออกพร้อมกัน → เหยื่อได้ของคืน
      leaveLimbo.splice(i, 1);
      addPending(lb.victimId, "give", lb.ser); addPending(lb.thiefId, "take", lb.ser);
      return;
    }
    if (lb.leaver === "thief" && lb.victimId === id) { leaveLimbo.splice(i, 1); return; } // เหยื่อได้ของไปแล้ว
  }
  let pu = pursuits.get(id);
  if (pu) { // โจรออกตอนกำลังหนี → เหยื่อได้ของคืน
    dropPursuit(id);
    const v = getPlayer(pu.victimId);
    addPending(id, "take", pu.ser);
    if (v) { let n = 0; for (const o of pu.ser) { const it = deserItem(o); if (it) { giveKey(v, it); n += it.amount; } } chat(v, `§a✔ โจรออกเกมตอนหนี คุณได้ของคืน ${n} ชิ้น`); say(v, "§a✔ ได้ของคืน (โจรออกเกม)"); }
    else addPending(pu.victimId, "give", pu.ser);
    leaveLimbo.push({ tick: now, leaver: "thief", thiefId: id, victimId: pu.victimId, ser: pu.ser });
    return;
  }
  for (const [tid, q] of [...pursuits]) if (q.victimId === id) { // เหยื่อออกตอนกำลังจับโจร → โจรได้ของไป
    dropPursuit(tid);
    const th = getPlayer(tid);
    if (th) { chat(th, "§a✔ เหยื่อออกเกม ของที่ขโมยเป็นของคุณถาวร"); say(th, "§a✔ ของเป็นของคุณถาวร (เหยื่อออกเกม)"); }
    leaveLimbo.push({ tick: now, leaver: "victim", thiefId: tid, victimId: id, ser: q.ser });
    return;
  }
}
/** ตายระหว่างไล่ล่า: โจรตาย → เหยื่อได้ของคืน / เหยื่อตาย → โจรได้ / ตายคู่ → ของตกพื้น ไม่คืน */
function pursuitDeath(dead) {
  recentDeath.set(dead.id, system.currentTick);
  for (const [tid, pu] of [...pursuits]) {
    const role = tid === dead.id ? "thief" : pu.victimId === dead.id ? "victim" : undefined;
    if (!role) continue;
    pu.dead = pu.dead || {}; pu.dead[role] = true;
    if (role === "thief") { pu.deathLoc = { ...dead.location }; pu.deathDim = dead.dimension; }
    if (!pu.resolving) { pu.resolving = true; system.runTimeout(() => resolvePursuitDeath(tid), 8); }
  }
}
function resolvePursuitDeath(tid) {
  const pu = pursuits.get(tid);
  if (!pu) return;
  dropPursuit(tid);
  const both = pu.dead && pu.dead.thief && pu.dead.victim;
  if (both) return; // ตายคู่: ของตกที่พื้นตามปกติ
  const v = getPlayer(pu.victimId), th = getPlayer(tid);
  if (pu.dead && pu.dead.victim) { if (th) { chat(th, "§a✔ เหยื่อตาย ของที่ขโมยเป็นของคุณ"); say(th, "§a✔ ของเป็นของคุณ (เหยื่อตาย)"); } return; }
  if (pu.dead && pu.dead.thief && v) { // โจรตาย → เหยื่อได้ของคืน (ดึงจากของที่ตก/กระเป๋าโจร กันของซ้ำ)
    let back = 0;
    for (const o of pu.ser) {
      let need = o.a;
      if (th) need -= removeFromInv(th, o.t, o.n, need);
      let got = o.a - need;
      try {
        if (need > 0 && pu.deathDim && pu.deathLoc) {
          for (const e of pu.deathDim.getEntities({ type: "minecraft:item", location: pu.deathLoc, maxDistance: 6 })) {
            if (need <= 0) break;
            const st = e.getComponent("minecraft:item")?.itemStack;
            if (!st || st.typeId !== o.t || st.nameTag !== o.n) continue;
            const k = Math.min(need, st.amount);
            if (k >= st.amount) e.remove(); else { st.amount -= k; try { e.remove(); pu.deathDim.spawnItem(st, pu.deathLoc); } catch {} }
            need -= k; got += k;
          }
        }
      } catch {}
      if (got > 0) { const it = deserItem(o); if (it) { it.amount = got; giveKey(v, it); back += got; } }
    }
    chat(v, `§a✔ โจรตาย คุณได้ของคืน ${back} ชิ้น`); say(v, "§a✔ ได้ของคืน (โจรตาย)");
  }
}
// กันการสั่งใช้ถุงมือกับผู้เล่นที่กำลังขโมย/ถูกขโมย/ไล่ล่าอยู่
const isStealing = (id) => { if (thefts.has(id)) return true; for (const th of thefts.values()) if (th.targetId === id) return true; return false; };
const gloveBlocked = (id) => inPursuit(id) || isStealing(id);
const GESTURE_TXT = "ย่อตัว + หงายหน้าขึ้น + กระโดดค้างไว้";
function startPursuit(s, t, th) {
  pursuits.set(s.id, { thiefId: s.id, victimId: t.id, items: th.items, ser: th.items.map(serItem), born: system.currentTick, outStart: undefined, rec: undefined, gs: 0, gv: 0 });
  savePursuits();
  freezeQuiet(t, CFG.PURSUIT_FREEZE_VICTIM, "§cคุณถูกขโมย! ขยับไม่ได้");
  // คำแนะนำ (บอกหลังขโมยเสร็จเท่านั้น ไม่บอกตอนกำลังขโมย)
  chat(t, `§e[คำแนะนำ] คุณถูกขโมยไป ${th.stolen} ชิ้น:\n§7• ตี ${s.name} = เขาขยับไม่ได้ ${CFG.PURSUIT_FREEZE_THIEF} วิ\n§7• คลิกขวาที่ตัวโจรแล้วอยู่ใกล้ ${CFG.RECOVER_SECONDS} วิ = ได้ของคืนครบ\n§7• ถ้าโจรอยู่นอกวงสีเขียว (${CFG.PURSUIT_RADIUS} บล็อก สูง ${CFG.PURSUIT_HEIGHT}) ครบ ${CFG.PURSUIT_OUT_SECONDS} วิ = ของหายถาวร\n§7• ${GESTURE_TXT} = ยอมแพ้ (ยอมเสียของ)`);
  chat(s, `§c[คำแนะนำ] ระวังโดนจับ:\n§7• ถ้า ${t.name} ตีคุณ = คุณขยับไม่ได้ ${CFG.PURSUIT_FREEZE_THIEF} วิ และถ้าเขาคลิกขวาที่ตัวคุณครบ ${CFG.RECOVER_SECONDS} วิ = ของถูกยึดคืน\n§7• หนีออกนอกวง (${CFG.PURSUIT_RADIUS} บล็อก สูง ${CFG.PURSUIT_HEIGHT} บล็อก) ให้ครบ ${CFG.PURSUIT_OUT_SECONDS} วิ = ของเป็นของคุณถาวร (กลับเข้าวง = นับใหม่)\n§7• ${GESTURE_TXT} = ยอมแพ้ (คืนของ)`);
  if (CFG.RING_MODE === "entity") { ringUpdate(s, "cuff:ring_red", true); ringUpdate(t, "cuff:ring_green", true); }
}
function endPursuit(id, kind) {
  const pu = pursuits.get(id);
  if (!pu) return;
  dropPursuit(id);
  const s = getPlayer(pu.thiefId), t = getPlayer(pu.victimId);
  const giveBack = () => { let back = 0; if (s && t) for (const it of pu.items) back += returnStolen(s, t, it); return back; };
  if (kind === "lost") { // เหยื่อเสียของถาวร
    if (s) { say(s, "§a✔ หนีสำเร็จ! ของที่ขโมยเป็นของคุณถาวร"); }
    if (t) { say(t, "§c✘ โจรหนีพ้นแล้ว ของที่ถูกขโมยหายถาวร"); run(t, "playsound note.bass @s ~ ~ ~ 1 0.4"); }
  } else if (kind === "victim_surrender") {
    if (s) say(s, `§a✔ ${t ? t.name : "เหยื่อ"} ยอมแพ้ ของเป็นของคุณถาวร`);
    if (t) say(t, "§c✘ คุณยอมแพ้ ของที่ถูกขโมยหายถาวร");
  } else if (kind === "thief_surrender") {
    const back = giveBack();
    if (s) say(s, `§c✘ คุณยอมแพ้ ของ${back ? ` ${back} ชิ้น` : ""}ถูกคืนเจ้าของ`);
    if (t) { say(t, `§a✔ โจรยอมแพ้ ได้ของคืนครบ${back ? ` ${back} ชิ้น` : ""}`); run(t, "playsound random.levelup @s ~ ~ ~ 0.8 1.2"); }
  } else if (kind === "recovered") {
    const back = giveBack();
    if (s) say(s, `§c✘ ${t ? t.name : "เหยื่อ"} เอาของคืนไปแล้ว${back ? ` (${back} ชิ้น)` : ""}`);
    if (t) { say(t, `§a✔ ได้ของคืนครบ${back ? ` ${back} ชิ้น` : ""}`); run(t, "playsound random.levelup @s ~ ~ ~ 0.8 1.2"); }
  }
}
// วงกลมเส้นจริง: เอนทิตีแถบสั้นๆ เรียงเป็นวงรัศมี PURSUIT_RADIUS รอบตัวผู้เล่นแต่ละคน (โจร = แดง, เหยื่อ = เขียว)
// ระยะห่างระหว่างสองคนเกินรัศมี = วงของแต่ละคนจะไม่ครอบอีกคนพอดี (จุดเดียวกับที่โจรออกจากวงของเหยื่อ)
const RING_SEGMENTS = 36;
const rings = new Map(); // playerId -> { type, links[], x, y, z }
const entValid = (e) => { try { return typeof e.isValid === "function" ? e.isValid() : !!e.isValid; } catch { return false; } };
function ringUpdate(p, type, force) {
  let r = rings.get(p.id);
  if (!r) { r = { type, links: [], x: 1e9, y: 0, z: 0 }; rings.set(p.id, r); force = true; }
  if (r.failed) return;
  const l = p.location;
  if (!force && Math.hypot(l.x - r.x, l.z - r.z) < 0.15 && Math.abs(l.y - r.y) < 0.15) return;
  r.x = l.x; r.y = l.y; r.z = l.z;
  const R = CFG.PURSUIT_RADIUS, N = RING_SEGMENTS, y = l.y + 0.05;
  const pt = (i) => ({ x: l.x + Math.cos((i / N) * Math.PI * 2) * R, y, z: l.z + Math.sin((i / N) * Math.PI * 2) * R });
  try {
    for (let i = 0; i < N; i++) {
      const a = pt(i), b = pt(i + 1), m = { x: (a.x + b.x) / 2, y, z: (a.z + b.z) / 2 };
      let e = r.links[i];
      if (!e || !entValid(e)) { e = p.dimension.spawnEntity(type, m); r.links[i] = e; }
      e.teleport(m, { facingLocation: b, dimension: p.dimension });
    }
  } catch { for (const e of r.links) { try { e.remove(); } catch {} } r.links = []; r.failed = true; }
}
function endRing(id) {
  const r = rings.get(id);
  if (!r) return;
  rings.delete(id);
  for (const e of r.links || []) { try { e.remove(); } catch {} }
}
function dropPursuit(sid) {
  const pu = pursuits.get(sid);
  pursuits.delete(sid);
  savePursuits();
  endRing(sid);
  if (pu) endRing(pu.victimId);
}
// เส้นวงแบบเห็นเฉพาะรายคน: อนุภาคแถบยาวต่อกันเป็นวง (particles/ring_line_*.json) ส่งให้ผู้เล่นคนนั้นคนเดียว
function drawLines(viewer, center, kind) {
  const R = CFG.PURSUIT_RADIUS, N = 48, y = center.y + 0.1;
  const name = kind === "red" ? "cuff:ring_line_red" : "cuff:ring_line_green";
  const vl = viewer.location;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    const ax = center.x + Math.cos(a0) * R, az = center.z + Math.sin(a0) * R, bx = center.x + Math.cos(a1) * R, bz = center.z + Math.sin(a1) * R;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (Math.abs(mx - vl.x) > 40 || Math.abs(mz - vl.z) > 40) continue;
    try {
      const vars = new MolangVariableMap();
      vars.setFloat("variable.len", Math.hypot(bx - ax, bz - az) + 0.05);
      vars.setFloat("variable.dx", bx - ax); vars.setFloat("variable.dy", 0); vars.setFloat("variable.dz", bz - az);
      viewer.spawnParticle(name, { x: mx, y, z: mz }, vars);
    } catch {}
  }
}
const gestureUp = (p) => { let pitch = 0; try { pitch = p.getRotation().x; } catch {} return p.isSneaking && p.isJumping && pitch < -45; };
function tickPursuits() {
  const now = system.currentTick;
  for (const [sid, pu] of [...pursuits]) {
    if (pu.resolving) continue;
    const s = getPlayer(sid), t = getPlayer(pu.victimId);
    if (!s || !t) { dropPursuit(sid); continue; }
    const age = now - pu.born;
    const same = s.dimension.id === t.dimension.id;
    const dd = same ? dist(s.location, t.location) : 999;
    const hitLeft = pu.hitCd !== undefined ? Math.ceil((pu.hitCd - now) / 20) : 0;
    const hitTxt = hitLeft > 0 ? ` §7| ตีสวนได้อีก §f${hitLeft} §7วิ` : "";
    const dTxt = same ? ` §7| ห่างกัน §f${dd.toFixed(1)} §7บล็อก` : "";
    // ยอมแพ้: ย่อ + เงยหน้า + กระโดด (ค้างครึ่งวินาที กันกดพลาด)
    if (age > 40) {
      pu.gs = gestureUp(s) ? pu.gs + 1 : 0;
      pu.gv = gestureUp(t) ? pu.gv + 1 : 0;
      if (pu.gs >= 6) { endPursuit(sid, "thief_surrender"); continue; }
      if (pu.gv >= 6) { endPursuit(sid, "victim_surrender"); continue; }
    }
    // วงเป็นทรงกระบอก: ออกเมื่อห่างแนวราบเกินรัศมี หรือสูง/ต่ำกว่าเหยื่อเกินความสูงที่กำหนด (ปีนบันไดก็หลุดวง)
    const horiz = same ? Math.hypot(s.location.x - t.location.x, s.location.z - t.location.z) : 999;
    const dy = same ? Math.abs(s.location.y - t.location.y) : 999;
    const out = horiz > CFG.PURSUIT_RADIUS || dy > CFG.PURSUIT_HEIGHT;
    // นับถอยหลังตอนโจรอยู่นอกวง (กลับเข้าวง = หยุดและรีเซ็ต)
    if (out && pu.outStart === undefined) {
      pu.outStart = now;
      chat(s, `§c[คำแนะนำ] คุณออกนอกวงแล้ว: อยู่นอกวงให้ครบ ${CFG.PURSUIT_OUT_SECONDS} วิ ของจะเป็นของคุณถาวร (ถ้ากลับเข้าวงจะนับใหม่)`);
      chat(t, `§6[คำแนะนำ] โจรออกนอกวง! รีบวิ่งตามให้โจรกลับเข้าวง ${CFG.PURSUIT_RADIUS} บล็อก ภายใน ${CFG.PURSUIT_OUT_SECONDS} วิ ไม่งั้นของหายถาวร`);
    }
    if (!out && pu.outStart !== undefined) {
      pu.outStart = undefined;
      chat(s, "§e[คำแนะนำ] คุณกลับเข้าวงแล้ว การนับถอยหลังหนีถูกรีเซ็ต");
      chat(t, "§a[คำแนะนำ] โจรกลับเข้าวงแล้ว การนับถอยหลังถูกรีเซ็ต");
    }
    const outLeft = pu.outStart === undefined ? undefined : CFG.PURSUIT_OUT_SECONDS * 20 - (now - pu.outStart);
    if ((outLeft !== undefined && outLeft <= 0) || age >= CFG.PURSUIT_MAX_SECONDS * 20) { endPursuit(sid, "lost"); continue; }
    // เหยื่อกำลังเอาของคืน (คลิกขวาที่ตัวโจรแล้วรอ)
    if (pu.rec !== undefined) {
      const total = CFG.RECOVER_SECONDS * 20, el = now - pu.rec;
      if (stuns.has(t.id) || dd > CFG.RECOVER_RANGE + 0.3) { pu.rec = undefined; actionbar(t, "§cเอาของคืนไม่สำเร็จ: ต้องอยู่ใกล้โจร (คลิกขวาที่ตัวโจรใหม่)"); }
      else if (el >= total + 6) { endPursuit(sid, "recovered"); continue; } // หลอดเต็มค้างไว้ครู่หนึ่งก่อนจบ ให้เห็นว่าเต็มจริง
      else {
        const e = Math.min(el, total);
        actionbar(t, `${stunPrefix(t.id)}§aกำลังเอาของคืน ${bar(e, total, "§a")} §f${Math.round((e / total) * 100)}%${dTxt}${whTxt(t)}`);
        actionbar(s, `${stunPrefix(s.id)}§cกำลังถูกยึดของคืน ${bar(e, total, "§c")} §f${Math.round((e / total) * 100)}%${dTxt}${whTxt(s)}`);
      }
    }
    // หลอด/ข้อความสถานะ
    if (now % 2 === 0 && pu.rec === undefined) {
      const ps = stunPrefix(s.id), pt = stunPrefix(t.id);
      if (outLeft !== undefined) {
        actionbar(s, `${ps}§cออกนอกวง! ${bar(outLeft, CFG.PURSUIT_OUT_SECONDS * 20, "§c")} §f${Math.ceil(outLeft / 20)} วิ${dTxt}${whTxt(s)}`);
        actionbar(t, `${pt}§6โจรออกนอกวง! ${bar(outLeft, CFG.PURSUIT_OUT_SECONDS * 20, "§6")} §f${Math.ceil(outLeft / 20)} วิ${dTxt}${hitTxt}${whTxt(t)}`);
      } else {
        const rem = Math.max(0, Math.min(CFG.PURSUIT_RADIUS - horiz, CFG.PURSUIT_HEIGHT - dy)).toFixed(1);
        actionbar(s, `${ps}§cระวังโดนจับ${dTxt} §7| อีก §f${rem} §7บล็อกออกวง${whTxt(s)}`);
        actionbar(t, `${pt}§aโจรอยู่ในวง${dTxt} §7| อีก §f${rem} §7บล็อกออกวง${hitTxt}${whTxt(t)}`);
      }
    }
    if (CFG.RING_MODE === "entity") { if (now % 2 === 0) { ringUpdate(s, "cuff:ring_red"); ringUpdate(t, "cuff:ring_green"); } }
    else if (now % 10 === 0) {
      // เหยื่อเห็น: วงสีเขียวรอบตัวเอง + วงสีแดงรอบโจร | โจรเห็น: วงสีแดงรอบเหยื่อ | คนอื่นไม่เห็นอะไร
      drawLines(t, t.location, "green"); drawLines(t, s.location, "red");
      drawLines(s, t.location, "red");
    }
  }
}
// เหยื่อตีโจร → โจรขยับไม่ได้ 2 วิ
function pursuitHit(victim, thief) {
  const pu = pursuits.get(thief.id);
  if (!pu || pu.victimId !== victim.id || stuns.has(victim.id)) return false;
  // โจรคุกเข่าอยู่แล้ว: ตีด้วยมือเปล่า/ของอะไรก็ได้ = เริ่มเอาของคืน (สำรองสำหรับตอนคลิกขวามือเปล่าไม่มีอีเวนต์)
  if (stuns.has(thief.id)) { const st = stuns.get(thief.id); return system.currentTick - (st.until - Math.round(CFG.PURSUIT_FREEZE_THIEF * 20)) >= 20 ? pursuitInteract(victim, thief) : true; }
  const now = system.currentTick;
  if (pu.hitCd !== undefined && now < pu.hitCd) { actionbar(victim, `§cตีสวนให้โจรขยับไม่ได้อีกครั้งได้ใน §f${Math.ceil((pu.hitCd - now) / 20)} §cวิ`); return false; }
  pu.hitCd = now + CFG.PURSUIT_HIT_COOLDOWN * 20;
  freezeQuiet(thief, CFG.PURSUIT_FREEZE_THIEF, "§cถูกตี! คุกเข่าขยับไม่ได้", true);
  run(thief, "playsound random.anvil_land @a ~ ~ ~ 0.5 1.6");
  actionbar(victim, `§aโจรขยับไม่ได้ ${CFG.PURSUIT_FREEZE_THIEF} วิ — คลิกขวาที่ตัวโจรแล้วอยู่ใกล้ ${CFG.RECOVER_SECONDS} วิ เพื่อเอาของคืน (ตีสวนได้อีกใน ${CFG.PURSUIT_HIT_COOLDOWN} วิ)`);
  chat(thief, `§c[คำแนะนำ] ถูกตี! คุกเข่าขยับไม่ได้ ${CFG.PURSUIT_FREEZE_THIEF} วิ ถ้า ${victim.name} คลิกขวาที่ตัวคุณครบ ${CFG.RECOVER_SECONDS} วิ ของจะถูกยึดคืน`);
  return true;
}
// เหยื่อคลิกขวาที่ตัวโจร → เริ่มหลอดเอาของคืน
function pursuitInteract(victim, thief) {
  const pu = pursuits.get(thief.id);
  if (!pu || pu.victimId !== victim.id) return false;
  if (stuns.has(victim.id)) return true;
  if (pu.rec === undefined) {
    if (dist(victim.location, thief.location) > CFG.RECOVER_RANGE) { actionbar(victim, `§cเข้าไปใกล้โจรอีกหน่อย (ภายใน ${CFG.RECOVER_RANGE} บล็อก)`); return true; }
    pu.rec = system.currentTick;
    run(victim, "playsound random.pop @s ~ ~ ~ 0.6 0.8");
    actionbar(victim, `§aเริ่มเอาของคืน... อยู่ใกล้โจรไว้ ${CFG.RECOVER_SECONDS} วิ`);
    actionbar(thief, "§cเหยื่อกำลังยึดของคืน!");
  }
  return true;
}

// ===================== กระบองไฟฟ้า (ตี = ช็อต 7 วิ, คูลดาวน์ 12 วิ) =====================
function batonHit(a, t, item) {
  if (stuns.has(a.id)) return;
  const left = cooldownLeft(a, BATON_ID);
  if (left > 0) {
    run(a, "playsound random.click @s ~ ~ ~ 0.6 0.5");
    return actionbar(a, `§cกระบองไฟฟ้ากำลังชาร์จ... อีก ${Math.ceil(left / 20)} วิ`);
  }
  taserCd.set(`${a.id}:${BATON_ID}`, system.currentTick + BATON_DEF.cd * 20);
  try { item.getComponent("minecraft:cooldown")?.startCooldown(a); } catch {}
  run(a, "playsound random.fizz @a ~ ~ ~ 1 1.2");
  zapHit(a, t, BATON_DEF, true);
  damageTool(a, BATON_ID, 1);
}

// ===================== ตัวกลางจัดการ "ใช้ไอเท็มกับผู้เล่น" =====================
function useOnPlayer(p, target, item) {
  if (!item || !target || target.typeId !== "minecraft:player") return;
  if (item.typeId === CUFF_ID) {
    startArrest(p, target);
  } else if (item.typeId === SHACKLE_ID) {
    startArrest(p, target, "shackle");
  } else if (item.typeId === KEY_ID || item.typeId === SKEY_ID) {
    if (keyTarget(item) !== target.id) return actionbar(p, "§cกุญแจนี้ไขผู้เล่นคนนี้ไม่ได้");
    if (captives.has(target.id) && item.typeId === KEY_ID) release(target.id, p);
    else if (shackled.has(target.id) && item.typeId === SKEY_ID) unshackle(target.id, p);
  }
}

// ทำอะไรระหว่างโดนจับ = หลุด
function interrupt(p) {
  if (!p) return;
  for (const a of arrests.values()) if (a.targetId === p.id) a.broken = true;
}

// ===================== อีเวนต์ (3 ทางเริ่มจับ: คลิกขวาใส่ตัว / คลิกขวาในอากาศ / ตี) =====================
safeSub(world.afterEvents, "playerInteractWithEntity", (e) => {
  dbg(e.player, "interactWithEntity");
  if (e.target && e.target.typeId === BOX_TYPE) {
    const b = boxes.get(e.player.id);
    if (b && e.player.isSneaking) { // กล่องเปิดไม่ได้ → ใช้หน้าต่างรายการแทน
      const tt = getPlayer(b.targetId);
      endBox(e.player.id);
      if (tt) openFrisk(e.player, tt, 0);
    } else if (b) { b.opened = true; actionbar(e.player, "§7ถ้ากล่องไม่เปิด: ย่อตัว + คลิกกล่อง เพื่อใช้หน้าต่างรายการ"); }
    return;
  }
  if (e.target && e.target.typeId === "minecraft:player" && pursuitInteract(e.player, e.target)) return;
  if (handleClick(e.player, e.itemStack, e.target)) return;
  useOnPlayer(e.player, e.target, e.itemStack);
});

safeSub(world.beforeEvents, "playerInteractWithEntity", (e) => {
  const pl = e.player, tg = e.target;
  if (tg && tg.typeId === "minecraft:player") system.run(() => { try { pursuitInteract(pl, tg); } catch {} });
});

safeSub(world.afterEvents, "itemUse", (e) => {
  const p = e.source;
  if (!p || p.typeId !== "minecraft:player") return;
  interrupt(p);
  const item = e.itemStack;
  { const tp = aimedPlayer(p); if (tp && pursuitInteract(p, tp)) return; } // เหยื่อคลิกขวา (มีของในมือ) ที่ตัวโจร
  if (handleClick(p, item)) return;
  if (!item || (item.typeId !== CUFF_ID && item.typeId !== KEY_ID && item.typeId !== SKEY_ID && item.typeId !== SHACKLE_ID)) return;
  dbg(p, "itemUse");
  const t = aimedPlayer(p);
  if (t) useOnPlayer(p, t, item);
  else if (item.typeId === CUFF_ID || item.typeId === SHACKLE_ID) actionbar(p, "§cเล็งไปที่ผู้เล่นก่อนแล้วคลิกขวา");
});

safeSub(world.afterEvents, "entityHitEntity", (e) => {
  const a = e.damagingEntity, t = e.hitEntity;
  if (!a || a.typeId !== "minecraft:player") return;
  interrupt(a);
  if (t && t.typeId === "minecraft:player" && pursuitHit(a, t)) return;
  // คลิกซ้าย (ตี) ระหว่างพัง/ซ่อม/งัด = กดมินิเกมเหมือนคลิกขวา และไม่ให้ผู้ตีทำร้ายเป้าหมายจริง
  const inSession = workerOf.has(a.id);
  if (inSession) {
    if (t && t.typeId === "minecraft:player" && workerOf.get(a.id) === t.id) {
      try { const hc = t.getComponent("minecraft:health"), prev = lastHp.get(t.id); if (hc && prev !== undefined) hc.setCurrentValue(prev); } catch {}
    }
    handleClick(a, mainHand(a), t);
    return;
  }
  // ถือถุงมือค้นตัวแล้วตีผู้ถูกจับ = เริ่มค้นตัว (ไม่ทำร้ายเขา)
  if (!captives.has(a.id) && t && t.typeId === "minecraft:player" && captives.has(t.id) && isGlove(mainHand(a))) {
    try { const hc = t.getComponent("minecraft:health"), prev = lastHp.get(t.id); if (hc && prev !== undefined) hc.setCurrentValue(prev); } catch {}
    startFrisk(a, t);
    return;
  }
  // ถือเหล็กงัด/ประแจแล้วตีผู้ถูกจับ = เริ่มพัง/ซ่อม (ไม่ทำร้ายเขา)
  if (!captives.has(a.id) && t && t.typeId === "minecraft:player" && cuffRec(t.id) && isTool(mainHand(a))) {
    try { const hc = t.getComponent("minecraft:health"), prev = lastHp.get(t.id); if (hc && prev !== undefined) hc.setCurrentValue(prev); } catch {}
    handleClick(a, mainHand(a), t);
    return;
  }
  if (captives.has(a.id)) return actionbar(a, "§cคุณถูกจับอยู่ ตีไม่ได้");
  if (!t || t.typeId !== "minecraft:player") return;
  const held = mainHand(a);
  if (held && held.typeId === BATON_ID) return batonHit(a, t, held);
  if (held && (held.typeId === CUFF_ID || held.typeId === KEY_ID || held.typeId === SKEY_ID || held.typeId === SHACKLE_ID)) {
    dbg(a, "entityHitEntity");
    useOnPlayer(a, t, held);
  }
});

// คนถูกจับ: ทุบ/วาง/ใช้งานบล็อกไม่ได้ (หลายชั้น เพราะ beforeEvents.playerPlaceBlock ไม่มีใน API stable)
safeSub(world.beforeEvents, "playerBreakBlock", (e) => {
  const p = e.player;
  if (isLocked(p.id) || workerOf.has(p.id)) e.cancel = true;
  // คลิกซ้ายที่บล็อกขณะอยู่ในเซสชันพัง/ซ่อม/งัด = นับเป็นการกด
  if (workerOf.has(p.id) || (captives.has(p.id) && isTool(e.itemStack))) {
    const item = e.itemStack;
    system.run(() => handleClick(p, item));
  }
});
safeSub(world.beforeEvents, "playerPlaceBlock", (e) => {
  if (isLocked(e.player.id)) e.cancel = true;
});
// ถูกช็อตอยู่ = ใช้ไอเท็มไม่ได้เลย
// ผู้ถูกจับยิง/ปาอะไรไม่ได้ทั้งหมด (ธนู หน้าไม้ ตรีศูล ลูกหิมะ ไข่ มุก ยาปา ขวดเอ็กซ์พี ฯลฯ)
const CAPTIVE_BANNED = new Set([
  "bow", "crossbow", "trident", "snowball", "egg", "ender_pearl", "splash_potion", "lingering_potion", "experience_bottle",
  "wind_charge", "fire_charge", "fishing_rod", "firework_rocket", "ice_bomb", "blue_egg", "brown_egg", "lead", "spear",
]);
const PROJECTILE_ENTITIES = new Set([
  "minecraft:arrow", "minecraft:snowball", "minecraft:egg", "minecraft:ender_pearl", "minecraft:thrown_trident", "minecraft:splash_potion",
  "minecraft:lingering_potion", "minecraft:xp_bottle", "minecraft:wind_charge_projectile", "minecraft:small_fireball", "minecraft:fireworks_rocket",
  "minecraft:fishing_hook", "minecraft:ice_bomb",
]);
const bannedForCaptive = (item) => !!item && CAPTIVE_BANNED.has(item.typeId.replace(/^minecraft:/, ""));
safeSub(world.beforeEvents, "itemUse", (e) => {
  const p = e.source;
  if (p && captives.has(p.id) && bannedForCaptive(e.itemStack)) {
    e.cancel = true;
    system.run(() => actionbar(p, "§cมือคุณถูกใส่กุญแจไว้ข้างหลัง ยิง/ปาไม่ได้"));
  }
  if (p && stuns.has(p.id)) e.cancel = true;
});
// คลิกขวาที่บล็อกด้วยไอเท็ม (วางบล็อก/ใช้ของ) — ยกเลิก แล้วถ้าถือเหล็กงัดอยู่ให้นับเป็นการคลิกงัด
safeSub(world.beforeEvents, "itemUseOn", (e) => {
  const p = e.source;
  if (!p || p.typeId !== "minecraft:player") return;
  const cap = captives.has(p.id);
  if (isLocked(p.id)) e.cancel = true;
  const item = e.itemStack;
  if (cap || workerOf.has(p.id) || isTool(item) || isTaser(item) || isChain(item) || isCanister(item) || isDecoy(item) || isGlove(item) || isStealGlove(item)) system.run(() => handleClick(p, item));
});
safeSub(world.beforeEvents, "playerInteractWithBlock", (e) => {
  const p = e.player;
  const cap = captives.has(p.id);
  if (isLocked(p.id)) e.cancel = true;
  const item = e.itemStack;
  if (cap || workerOf.has(p.id) || isTool(item) || isTaser(item) || isChain(item) || isCanister(item) || isDecoy(item) || isGlove(item) || isStealGlove(item)) system.run(() => handleClick(p, item));
});
// ชั้นสุดท้าย: ถ้าบล็อกหลุดมาวางได้ ให้ลบทิ้งและคืนของ
safeSub(world.afterEvents, "playerPlaceBlock", (e) => {
  interrupt(e.player);
  const p = e.player;
  if (!isLocked(p.id)) return;
  let refund;
  try { refund = e.block.getItemStack(1, true); } catch {}
  try { e.block.setType("minecraft:air"); } catch {}
  let creative = false;
  try { creative = String(p.getGameMode()).toLowerCase() === "creative"; } catch {}
  if (refund && !creative) giveKey(p, refund);
  actionbar(p, "§cคุณถูกจับอยู่ วางบล็อกไม่ได้");
});
safeSub(world.afterEvents, "playerBreakBlock", (e) => interrupt(e.player));

// ตายแล้วหลุดทันที (กุญแจหายหมด)
safeSub(world.afterEvents, "entityDie", ({ deadEntity }) => {
  if (!deadEntity || deadEntity.typeId !== "minecraft:player") return;
  cancelArrest(deadEntity.id, "ผู้เล่นตาย");
  dropWorksOf(deadEntity.id);
  endStun(deadEntity.id, true);
  for (const [sid, th] of [...thefts]) { // ตายระหว่างขโมย: ยกเลิกการขโมย (ไม่เข้าสู่การไล่ล่า)
    if (sid !== deadEntity.id && th.targetId !== deadEntity.id) continue;
    if (th.phase === "wait") thefts.delete(sid); else finishSteal(sid, "left");
  }
  pursuitDeath(deadEntity);
  if (shackled.has(deadEntity.id)) unshackle(deadEntity.id, undefined, true);
  if (captives.has(deadEntity.id)) release(deadEntity.id, undefined);
});
safeSub(world.afterEvents, "playerLeave", ({ playerId }) => {
  dropWorksOf(playerId);
  stuns.delete(playerId);
  eats.delete(playerId);
  if (thefts.has(playerId)) finishSteal(playerId, "left");
  pursuitLeave(playerId);
  for (const [tid2, th2] of [...thefts]) if (th2.targetId === playerId) finishSteal(tid2, "left");
  endBox(playerId);
  endView(playerId);
  for (const [sid, v] of [...views]) if (v.targetId === playerId) views.delete(sid);
  for (const [sid, b] of [...boxes]) if (b.targetId === playerId) endBox(sid);
  frisks.delete(playerId);
  for (const [tid, f] of [...frisks]) if (f.searcherId === playerId) frisks.delete(tid);
  killChain(playerId);
  for (const [cid, ch] of [...chains]) if (ch.leaderId === playerId) killChain(cid);
  arrests.delete(playerId);
  for (const [cid, a] of [...arrests]) if (a.targetId === playerId) arrests.delete(cid);
});

// เข้าโลก: แสดงข้อความยืนยันว่ามอดเวอร์ชันล่าสุดโหลดแล้ว + คนถูกจับกลับมาก็ทำท่าต่อ
safeSub(world.afterEvents, "playerSpawn", ({ player, initialSpawn }) => {
  if (!shackled.has(player.id)) system.runTimeout(() => stripMarkers(player), 10);
  if (!initialSpawn) return;
  for (const [tid, pu] of [...pursuits]) if (tid === player.id || pu.victimId === player.id) dropPursuit(tid); // ล้างวง/สถานะค้างของคนที่เพิ่งกลับเข้าเกม
  endRing(player.id);
  system.runTimeout(() => applyPending(player), 30);
  system.runTimeout(() => {
    try { player.sendMessage(`§a[มอดจับตัว] ${VERSION} โหลดแล้ว ✔ §7| §6by ${WATERMARK}`); } catch {}
    if (captives.has(player.id)) { animHold(player); updateTag(player.id); }
    else if (shackled.has(player.id)) updateTag(player.id);
    else { try { if ((player.nameTag || "").includes(TAG_MARK)) player.nameTag = player.name; } catch {} }
    stripWornCuffs(player);
  }, 40);
});

// ===================== ลูปหลัก =====================
function tickArrests() {
  for (const [captorId, a] of [...arrests]) {
    const captor = getPlayer(captorId), target = getPlayer(a.targetId);
    if (!captor || !target) { arrests.delete(captorId); continue; }
    if (stuns.has(captorId)) { cancelArrest(captorId, "ถูกช็อต"); continue; }
    if (a.broken) { cancelArrest(captorId, "เป้าหมายทำบางอย่าง"); continue; }
    const held = mainHand(captor);
    if (!held || held.typeId !== (a.kind === "shackle" ? SHACKLE_ID : CUFF_ID)) { cancelArrest(captorId, "เก็บกุญแจมือ"); continue; }
    if (captor.dimension.id !== target.dimension.id || dist(captor.location, target.location) > CFG.ACTION_RANGE) {
      cancelArrest(captorId, "ห่างเกิน 2.5 บล็อก"); continue;
    }
    const t = target.location;
    const moved =
      Math.hypot(t.x - a.x, t.z - a.z) > CFG.MOVE_TOLERANCE ||
      Math.abs(t.y - a.y) > 0.3 ||
      target.isJumping || target.isSneaking || target.isSprinting;
    if (moved) { cancelArrest(captorId, `${a.targetName} ขยับ`); continue; }

    a.ticks++;
    const left = Math.ceil((CFG.CUFF_TICKS - a.ticks) / 20);
    const SEG = 20;
    const filled = Math.min(SEG, Math.floor((a.ticks / CFG.CUFF_TICKS) * SEG));
    const barText = "§a" + "█".repeat(filled) + "§8" + "█".repeat(SEG - filled);
    const sh = a.kind === "shackle";
    actionbar(captor, `§e${sh ? "กำลังล่ามโซ่" : "กำลังจับกุม"} ${a.targetName}  ${barText} §f${left}s`);
    actionbar(target, `§c${sh ? "คุณกำลังถูกล่ามโซ่" : "คุณกำลังถูกจับกุม"}! อย่าขยับ §f${left}s`);
    if (a.ticks >= CFG.CUFF_TICKS) { if (a.kind === "shackle") shackleCapture(captor, target); else capture(captor, target); }
  }
}

function tickCaptives() {
  const now = system.currentTick;
  const effects = now % 20 === 0;
  const refreshAnim = now % 40 === 0;
  for (const [id, c] of captives) {
    const t = getPlayer(id);
    if (!t) continue;
    if (now % 4 === 0) { try { lastHp.set(id, t.getComponent("minecraft:health").currentValue); } catch {} }
    const ws = works.get(id);
    if (c.decoyUntil) {
      if (!decoyOn(c)) cancelDecoy(id, "§7กระป๋องหลอกหมดเวลา");
      else {
        let pitch = 0;
        try { pitch = t.getRotation().x; } catch {}
        if (t.isSneaking && t.isJumping && pitch > 50) cancelDecoy(id, "§cยกเลิกกระป๋องหลอกแล้ว (หายทั้งหมด)");
      }
    }
    const beingWorked = (!!ws && ws.mode !== "self") || stuns.has(id);
    if (effects) {
      try {
        if (!beingWorked) t.addEffect("slowness", 60, { amplifier: 1, showParticles: false });
        t.addEffect("weakness", 60, { amplifier: 255, showParticles: false });
        t.addEffect("mining_fatigue", 60, { amplifier: 4, showParticles: false });
      } catch {}
    }
    if (t.isSprinting) {
      try { t.addEffect("slowness", 15, { amplifier: 4, showParticles: false }); } catch {}
    }
    // HUD เลือดกุญแจมือ (ข้างบนหลอดเวล) — ตอนงัดเอง tickWorks เป็นคนแสดงแทน
    if (now % 2 === 0 && !(ws && ws.mode === "self") && !stuns.has(id)) {
      const hp = `§aกุญแจมือ ${cuffBar(c.hp)} §f${Math.ceil(c.hp)}%` + (decoyOn(c) ? ` §d[หลอก ${Math.ceil((c.decoyUntil - now) / 20)}s]` : "");
      if (beingWorked) {
        const w = getPlayer(ws.workerId);
        const verb = ws.mode === "repair" ? "ซ่อม" : "พัง";
        actionbar(t, `§e${w ? w.name : "ใครบางคน"} กำลัง${verb}กุญแจมือคุณ §7(คลิกซ้าย/ขวา หรือย่อตัวเพื่อยกเลิก) ${hp}`);
      } else {
        const h = mainHand(t);
        actionbar(t, h && h.typeId === PICK_ID ? `${hp} §7[คลิกซ้าย/ขวา] งัดกุญแจ` : hp);
      }
    }
    // ส่งท่ามือไขว้หลังซ้ำเป็นระยะ เพื่อให้คนที่เพิ่งเข้ามาใกล้/เพิ่งเข้าโลกเห็นด้วย
    if (refreshAnim && (c.animReady || 0) <= now) animHold(t);
  }
}

// ข้อความอาวุธช็อตที่แสดงเหนือหลอดเวล (ปืนช็อต/กระบอง/ระเบิดไฟฟ้า): ชาร์จ/พร้อมยิง/ความทน
function weaponHud(p) {
  const held = mainHand(p);
  if (!held) return "";
  if (isTaser(held)) {
    const d = TASERS[held.typeId];
    const left = cooldownLeft(p, held.typeId);
    let dur = "";
    try { const c = held.getComponent("minecraft:durability"); dur = ` §8| §7ทนเหลือ ${c.maxDurability - c.damage}`; } catch {}
    return `${d.color}⚡ ${d.label} §7ช็อต ${d.stun}วิ §8| ${left > 0 ? `§cชาร์จ ${Math.ceil(left / 20)}วิ` : "§a[คลิกขวา] ยิง"}${dur}`;
  }
  if (held.typeId === BATON_ID || held.typeId === CANISTER_ID) {
    const isB = held.typeId === BATON_ID;
    const d = isB ? BATON_DEF : CANISTER_DEF;
    const left = cooldownLeft(p, held.typeId);
    return `${d.color}⚡ ${d.label} §7ช็อต ${d.stun}วิ §8| ${left > 0 ? `§cชาร์จ ${Math.ceil(left / 20)}วิ` : isB ? "§a[ตี] ช็อต" : "§a[คลิกขวา] ปา"}`;
  }
  return "";
}
const whTxt = (p) => { const w = weaponHud(p); return w ? ` §8| ${w}` : ""; };
function tickPrompts() {
  for (const p of world.getAllPlayers()) {
    if (arrests.has(p.id) || workerOf.has(p.id) || captives.has(p.id) || shackled.has(p.id) || stuns.has(p.id) || inPursuit(p.id)) continue;
    const held = mainHand(p);
    if (!held) continue;
    if (isStealGlove(held)) {
      if (!thefts.has(p.id) && stealCdLeft(p) > 0) { actionbar(p, `§7ถุงมือขโมยยังไม่พร้อม อีก §f${Math.ceil(stealCdLeft(p) / 20)} §7วิ`); continue; }
      const tt = aimedPlayer(p);
      if (tt && !thefts.has(p.id)) {
        const left = stealCdLeft(p);
        if (captives.has(tt.id)) actionbar(p, `§7${tt.name} ถูกล็อกกุญแจมืออยู่ ขโมยไม่ได้`);
        else if (gloveBlocked(tt.id)) actionbar(p, `§7${tt.name} กำลังถูกขโมย/ไล่ล่า ใช้ถุงมือขโมยกับเขาไม่ได้`);
        else if (left > 0) actionbar(p, `§7ถุงมือขโมยยังไม่พร้อม อีก ${Math.ceil(left / 20)} วิ`);
        else if (dist(p.location, tt.location) > CFG.STEAL_RANGE) actionbar(p, `§7เข้าใกล้ ${tt.name} อีกหน่อยเพื่อขโมย`);
        else actionbar(p, `§c[ย่อ + คลิกขวา] ขโมยของ §f${tt.name}`);
      }
      continue;
    }
    if (isGlove(held)) {
      if (isSearching(p.id)) continue;
      const tt = aimedPlayer(p);
      if (tt) {
        const fl = friskCdLeft(p);
        if (fl > 0) actionbar(p, `§7ถุงมือค้นตัวยังไม่พร้อม อีก ${Math.ceil(fl / 20)} วิ`);
        else if (gloveBlocked(tt.id)) actionbar(p, `§7${tt.name} กำลังถูกขโมย/ไล่ล่า ใช้ถุงมือค้นตัวกับเขาไม่ได้`);
        else if (frisks.has(tt.id)) actionbar(p, `§7มีคนกำลังค้นตัว ${tt.name} อยู่`);
        else if (dist(p.location, tt.location) > CFG.ACTION_RANGE) actionbar(p, `§7เข้าใกล้ ${tt.name} อีกหน่อยเพื่อค้นตัว (ภายใน ${CFG.ACTION_RANGE} บล็อก)`);
        else actionbar(p, `§e[คลิกขวา] ค้นตัว §f${tt.name}`);
      }
      continue;
    }
    if (isTaser(held) || held.typeId === BATON_ID || held.typeId === CANISTER_ID) { actionbar(p, weaponHud(p)); continue; }
    if (isTool(held)) {
      const tt = aimedPlayer(p);
      if (tt && cuffRec(tt.id) && !works.has(tt.id)) {
        actionbar(p, held.typeId === PICK_ID ? `§e[กด คลิกซ้าย/ขวา] พังกุญแจมือของ §f${tt.name}` : `§e[กด คลิกซ้าย/ขวา] ซ่อมกุญแจมือของ §f${tt.name}`);
      }
      continue;
    }
    const isCuff = held.typeId === CUFF_ID, isShackle = held.typeId === SHACKLE_ID, isChainHeld = held.typeId === CHAIN_ID;
    const keyFor = keyTarget(held);
    if (!isCuff && !isShackle && !isChainHeld && !keyFor) continue;
    const t = aimedPlayer(p);
    if (!t) continue;
    if (isChainHeld) {
      const ch = chains.get(t.id);
      if (!captives.has(t.id) && !shackled.has(t.id)) actionbar(p, `§7${t.name} ไม่ได้ถูกจับ/ล่ามโซ่อยู่`);
      else if (ch) actionbar(p, ch.leaderId === p.id ? `§e[คลิกขวา] ปลดโซ่จาก §f${t.name} §7| [ย่อ] ปรับความยาว` : "§7มีคนล่ามโซ่คนนี้อยู่แล้ว");
      else actionbar(p, `§6[คลิกขวา] ล่ามโซ่กับ §f${t.name}`);
    } else if (isShackle) {
      if (captives.has(t.id) || shackled.has(t.id)) actionbar(p, `§7${t.name} ถูกจับ/ล่ามโซ่อยู่แล้ว`);
      else actionbar(p, `§6[คลิกขวา / แตะ] ล่ามโซ่ §f${t.name}`);
    } else if (isCuff) {
      if (captives.has(t.id)) actionbar(p, `§7${t.name} ถูกจับอยู่แล้ว`);
      else if (shackled.has(t.id)) actionbar(p, `§7${t.name} ถูกล่ามโซ่อยู่ (ปลดก่อนถึงจะจับได้)`);
      else actionbar(p, `§e[คลิกขวา / แตะ] จับกุม §f${t.name}`);
    } else if (keyFor === t.id && (captives.has(t.id) || shackled.has(t.id))) {
      actionbar(p, `§a[คลิกขวา / แตะ] ปล่อย §f${t.name}`);
    }
  }
}

system.runInterval(() => {
  try {
    tickArrests();
    tickCaptives();
    tickWorks();
    tickShots();
    tickCans();
    tickChains();
    tickShackled();
    tickEats();
    tickFrisks();
    tickThefts();
    tickPursuits();
    tickBoxes();
    tickViews();
    tickStuns();
    if (system.currentTick % 4 === 0) tickPrompts();
  } catch (err) {
    console.warn(`[cuff] tick error: ${err}`);
  }
});
