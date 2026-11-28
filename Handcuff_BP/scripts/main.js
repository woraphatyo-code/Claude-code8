import { world, system, ItemStack, EquipmentSlot } from "@minecraft/server";
import * as Pick from "./pickLogic.js";

const VERSION = "v6";

// ===================== ตั้งค่า (แก้ตรงนี้ได้) =====================
const CFG = {
  CUFF_TICKS: 100,       // เวลาจับ 5 วินาที (20 tick = 1 วิ)
  REACH: 4,              // ระยะที่จับได้ (บล็อก)
  MOVE_TOLERANCE: 0.15,  // เป้าหมายขยับเกินนี้ = หลุด
  ALERT_CAPTOR: true,    // แจ้งเตือนผู้จับเมื่อมีคนกำลังงัดกุญแจ
  ALERT_RANGE: 12,       // ระยะที่ผู้จับได้ยิน/ได้รับแจ้ง
};
const CUFF_ID = "cuff:handcuffs";
const KEY_ID = "cuff:handcuff_key";
const PICK_ID = "cuff:lockpick";
const WRENCH_ID = "cuff:tension_wrench";
const KEY_LORE = "§8id:";
const PROP = "cuff:captives";

// อนิเมชันอยู่ใน Resource Pack (animations/cuff.animation.json)
const ANIM = {
  in: "animation.cuff.hands_behind_in",     // มือค่อยๆ ไขว้ไปข้างหลัง
  hold: "animation.cuff.hands_behind_hold", // ค้างท่ามือไขว้หลัง
  out: "animation.cuff.hands_behind_out",   // มือค่อยๆ กลับมาเอง
  police: "animation.cuff.police_cuff",     // ท่าตำรวจใส่/ปลดกุญแจมือ
  pick: "animation.cuff.picking",           // มือสั่นขณะงัดกุญแจ
};

let DEBUG = false;

/** captorId -> { targetId, targetName, ticks, x, y, z, broken } */
const arrests = new Map();
/** captiveId -> เซสชันงัดกุญแจ (ดู pickLogic.js) */
const picks = new Map();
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
function makeKey(name, id) {
  const key = new ItemStack(KEY_ID, 1);
  key.nameTag = `§eกุญแจมือ: §f${name}`;
  key.setLore([`§7ไขได้เฉพาะ ${name}`, KEY_LORE + id]);
  return key;
}
function keyTarget(item) {
  if (!item || item.typeId !== KEY_ID) return undefined;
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
function removeAllKeys(targetId) {
  for (const p of world.getAllPlayers()) {
    for (const s of [...slotsOf(p)]) if (keyTarget(s.item) === targetId) s.set(undefined);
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
}
function load() {
  try {
    const raw = world.getDynamicProperty(PROP);
    if (typeof raw === "string") for (const [k, v] of JSON.parse(raw)) captives.set(k, v);
  } catch {}
}
system.run(load);

// ===================== เริ่ม / ยกเลิก / จบการจับ =====================
function startArrest(captor, target) {
  if (captor.id === target.id || arrests.has(captor.id)) return;
  if (captives.has(captor.id)) return actionbar(captor, "§cคุณถูกจับอยู่ ใช้กุญแจมือไม่ได้");
  if (captives.has(target.id)) return actionbar(captor, "§cผู้เล่นคนนี้ถูกจับอยู่แล้ว");
  for (const a of arrests.values()) {
    if (a.targetId === target.id) return actionbar(captor, "§cมีคนกำลังจับผู้เล่นคนนี้อยู่");
  }
  const l = target.location;
  arrests.set(captor.id, {
    targetId: target.id, targetName: target.name,
    ticks: 0, x: l.x, y: l.y, z: l.z, broken: false,
  });
  run(captor, "playsound random.click @a ~ ~ ~ 1 0.8");
  try { captor.sendMessage(`§aเริ่มจับกุม ${target.name} — อย่าขยับ 5 วินาที`); } catch {}
  try { target.sendMessage("§c⚠ มีคนกำลังจะจับคุณ! อย่าขยับ"); } catch {}
}

function cancelArrest(captorId, reason) {
  const a = arrests.get(captorId);
  if (!a) return;
  arrests.delete(captorId);
  const c = getPlayer(captorId), t = getPlayer(a.targetId);
  if (c) actionbar(c, `§cยกเลิกการจับกุม: ${reason}`);
  if (t) actionbar(t, "§aคุณหลุดแล้ว!");
}

function capture(captor, target) {
  arrests.delete(captor.id);
  const now = system.currentTick;
  captives.set(target.id, { captorId: captor.id, captorName: captor.name, name: target.name, animReady: now + 30 });
  save();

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
  say(captor, `§aคุณจับกุม ${target.name} แล้ว`);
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
  picks.delete(targetId);
  save();
  const sndTarget = getPlayer(targetId);
  if (sndTarget) releaseSounds(sndTarget, releaser, escaped);

  const holders = world.getAllPlayers().filter((p) => hasKey(p, targetId));
  removeAllKeys(targetId);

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
    say(h, `§e${c.name} ถูกปล่อยแล้ว`);
  }
  if (releaser) say(releaser, `§aคุณได้ปล่อยผู้เล่น ${c.name} แล้ว`);
}

// ===================== ระบบแหกกุญแจ (เหล็กงัด + เหล็กแงะ) =====================
function findItem(p, typeId) {
  for (const sl of slotsOf(p)) if (sl.item.typeId === typeId) return sl;
  return undefined;
}

// ลด durability ของเหล็กงัดที่ถืออยู่ ถ้าหมดก็หัก
function damagePick(p, amount) {
  if (amount <= 0) return;
  try {
    const slot = p.selectedSlotIndex;
    const inv = p.getComponent("minecraft:inventory").container;
    const item = inv.getItem(slot);
    if (!item || item.typeId !== PICK_ID) return;
    const d = item.getComponent("minecraft:durability");
    if (d.damage + amount >= d.maxDurability) {
      inv.setItem(slot, undefined);
      run(p, "playsound random.break @a ~ ~ ~ 1 1");
      say(p, "§cเหล็กงัดหักแล้ว!");
      picks.delete(p.id);
    } else {
      d.damage += amount;
      inv.setItem(slot, item);
    }
  } catch {}
}

function cancelPick(id, text) {
  if (!picks.delete(id)) return;
  const p = getPlayer(id);
  if (p && text) actionbar(p, text);
}

// คลิกขณะถูกจับ: ถ้าถือเหล็กงัด = เริ่ม/ตั้งพิน, ถ้าไม่ใช่ = แจ้งว่าทำอะไรไม่ได้
function captiveClick(p, item) {
  if (!item || item.typeId !== PICK_ID) {
    if (!picks.has(p.id)) actionbar(p, "§cคุณถูกกุญแจมือล็อกอยู่ — ลองงัดด้วยเหล็กงัดกุญแจ + เหล็กแงะ");
    return;
  }
  if (!findItem(p, WRENCH_ID)) return actionbar(p, "§cต้องมีเหล็กแงะกุญแจ (Tension Wrench) ในกระเป๋าด้วย");
  const now = system.currentTick;
  let s = picks.get(p.id);
  if (!s) {
    s = Pick.newSession();
    s.lastClick = now;
    picks.set(p.id, s);
    run(p, "playsound random.click @a ~ ~ ~ 0.8 0.6");
    animPick(p);
    system.runTimeout(() => { const t = getPlayer(p.id); if (t && captives.has(t.id)) animHold(t); }, 12);
    return;
  }
  const r = Pick.click(s, now);
  if (r.result === "cooldown") return;
  animPick(p);
  system.runTimeout(() => { const t = getPlayer(p.id); if (t && captives.has(t.id)) animHold(t); }, 12);
  const l = p.location;
  if (r.result === "hit") {
    run(p, `playsound random.click @a ~ ~ ~ 1 ${(0.9 + r.pins * 0.25).toFixed(2)}`);
    run(p, "camerashake add @s 0.1 0.15 positional");
    try { p.dimension.spawnParticle("minecraft:crit_particle", { x: l.x, y: l.y + 1.0, z: l.z }); } catch {}
  } else if (r.result === "miss") {
    run(p, "playsound random.anvil_land @a ~ ~ ~ 0.4 1.9");
    run(p, "playsound step.chain @a ~ ~ ~ 1 0.6");
    try { p.dimension.spawnParticle("minecraft:basic_smoke_particle", { x: l.x, y: l.y + 1.0, z: l.z }); } catch {}
    damagePick(p, r.damage);
  } else if (r.result === "done") {
    picks.delete(p.id);
    damagePick(p, Pick.PICK.DONE_DAMAGE);
    say(p, "§aแหกกุญแจมือสำเร็จ!");
    release(p.id, undefined, true);
  }
}

function tickPicks() {
  const now = system.currentTick;
  for (const [id, s] of [...picks]) {
    const p = getPlayer(id);
    if (!p || !captives.has(id)) { picks.delete(id); continue; }
    const held = mainHand(p);
    if (!held || held.typeId !== PICK_ID) { cancelPick(id, "§cหยุดงัดกุญแจ"); continue; }
    Pick.step(s);
    if (now % 2 === 0) actionbar(p, Pick.render(s));
    // เสียงเหล็กขูดเบาๆ ระหว่างงัด + แจ้งเตือนผู้จับ
    if (now % 15 === 0) run(p, "playsound random.click @a ~ ~ ~ 0.25 0.5");
    if (CFG.ALERT_CAPTOR && now - s.lastAlert >= 40) {
      s.lastAlert = now;
      const c = captives.get(id);
      const captor = c && getPlayer(c.captorId);
      if (captor && captor.dimension.id === p.dimension.id && dist(captor.location, p.location) <= CFG.ALERT_RANGE) {
        actionbar(captor, `§c⚠ ${p.name} กำลังงัดกุญแจมือ!`);
        run(captor, "playsound note.hat @s ~ ~ ~ 1 0.8");
      }
    }
  }
}

// ถูกตีระหว่างงัด = เสียสมาธิ งัดใหม่
safeSub(world.afterEvents, "entityHurt", ({ hurtEntity }) => {
  if (hurtEntity && hurtEntity.typeId === "minecraft:player" && picks.has(hurtEntity.id)) {
    cancelPick(hurtEntity.id, "§cเสียสมาธิ! ต้องเริ่มงัดใหม่");
  }
});

// ===================== ตัวกลางจัดการ "ใช้ไอเท็มกับผู้เล่น" =====================
function useOnPlayer(p, target, item) {
  if (!item || !target || target.typeId !== "minecraft:player") return;
  if (item.typeId === CUFF_ID) {
    startArrest(p, target);
  } else if (item.typeId === KEY_ID) {
    if (keyTarget(item) !== target.id) return actionbar(p, "§cกุญแจนี้ไขผู้เล่นคนนี้ไม่ได้");
    if (captives.has(target.id)) release(target.id, p);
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
  useOnPlayer(e.player, e.target, e.itemStack);
});

safeSub(world.afterEvents, "itemUse", (e) => {
  const p = e.source;
  if (!p || p.typeId !== "minecraft:player") return;
  interrupt(p);
  const item = e.itemStack;
  if (captives.has(p.id)) return captiveClick(p, item);
  if (!item || (item.typeId !== CUFF_ID && item.typeId !== KEY_ID)) return;
  dbg(p, "itemUse");
  const t = aimedPlayer(p);
  if (t) useOnPlayer(p, t, item);
  else if (item.typeId === CUFF_ID) actionbar(p, "§cเล็งไปที่ผู้เล่นก่อนแล้วคลิกขวา");
});

safeSub(world.afterEvents, "entityHitEntity", (e) => {
  const a = e.damagingEntity, t = e.hitEntity;
  if (!a || a.typeId !== "minecraft:player") return;
  interrupt(a);
  if (captives.has(a.id)) return actionbar(a, "§cคุณถูกจับอยู่ ตีไม่ได้");
  if (!t || t.typeId !== "minecraft:player") return;
  const held = mainHand(a);
  if (held && (held.typeId === CUFF_ID || held.typeId === KEY_ID)) {
    dbg(a, "entityHitEntity");
    useOnPlayer(a, t, held);
  }
});

// คนถูกจับ: ทุบ/วาง/ใช้งานบล็อกไม่ได้ (หลายชั้น เพราะ beforeEvents.playerPlaceBlock ไม่มีใน API stable)
safeSub(world.beforeEvents, "playerBreakBlock", (e) => {
  if (captives.has(e.player.id)) e.cancel = true;
});
safeSub(world.beforeEvents, "playerPlaceBlock", (e) => {
  if (captives.has(e.player.id)) e.cancel = true;
});
// คลิกขวาที่บล็อกด้วยไอเท็ม (วางบล็อก/ใช้ของ) — ยกเลิก แล้วถ้าถือเหล็กงัดอยู่ให้นับเป็นการคลิกงัด
safeSub(world.beforeEvents, "itemUseOn", (e) => {
  const p = e.source;
  if (!p || p.typeId !== "minecraft:player" || !captives.has(p.id)) return;
  e.cancel = true;
  const item = e.itemStack;
  system.run(() => captiveClick(p, item));
});
safeSub(world.beforeEvents, "playerInteractWithBlock", (e) => {
  const p = e.player;
  if (!captives.has(p.id)) return;
  e.cancel = true;
  const item = e.itemStack;
  system.run(() => captiveClick(p, item));
});
// ชั้นสุดท้าย: ถ้าบล็อกหลุดมาวางได้ ให้ลบทิ้งและคืนของ
safeSub(world.afterEvents, "playerPlaceBlock", (e) => {
  interrupt(e.player);
  const p = e.player;
  if (!captives.has(p.id)) return;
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
  if (captives.has(deadEntity.id)) release(deadEntity.id, undefined);
});
safeSub(world.afterEvents, "playerLeave", ({ playerId }) => {
  picks.delete(playerId);
  arrests.delete(playerId);
  for (const [cid, a] of [...arrests]) if (a.targetId === playerId) arrests.delete(cid);
});

// เข้าโลก: แสดงข้อความยืนยันว่ามอดเวอร์ชันล่าสุดโหลดแล้ว + คนถูกจับกลับมาก็ทำท่าต่อ
safeSub(world.afterEvents, "playerSpawn", ({ player, initialSpawn }) => {
  if (!initialSpawn) return;
  system.runTimeout(() => {
    try { player.sendMessage(`§a[มอดจับตัว] ${VERSION} โหลดแล้ว ✔`); } catch {}
    if (captives.has(player.id)) animHold(player);
  }, 40);
});

// คำสั่งแอดมิน
//   /scriptevent cuff:release <ชื่อ|all>   ปล่อยฉุกเฉิน
//   /scriptevent cuff:debug                เปิด/ปิดข้อความดีบัก
safeSub(system.afterEvents, "scriptEventReceive", (ev) => {
  if (ev.id === "cuff:release") {
    const q = ev.message.trim();
    for (const [id, c] of [...captives]) if (q === "all" || c.name === q) release(id, undefined);
  } else if (ev.id === "cuff:debug") {
    DEBUG = !DEBUG;
    const p = ev.sourceEntity;
    if (p && p.typeId === "minecraft:player") p.sendMessage(`§e[มอดจับตัว] debug: ${DEBUG ? "เปิด" : "ปิด"}`);
  }
});

// ===================== ลูปหลัก =====================
function tickArrests() {
  for (const [captorId, a] of [...arrests]) {
    const captor = getPlayer(captorId), target = getPlayer(a.targetId);
    if (!captor || !target) { arrests.delete(captorId); continue; }
    if (a.broken) { cancelArrest(captorId, "เป้าหมายทำบางอย่าง"); continue; }
    const held = mainHand(captor);
    if (!held || held.typeId !== CUFF_ID) { cancelArrest(captorId, "เก็บกุญแจมือ"); continue; }
    if (captor.dimension.id !== target.dimension.id || dist(captor.location, target.location) > CFG.REACH + 2) {
      cancelArrest(captorId, "อยู่ไกลเกินไป"); continue;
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
    actionbar(captor, `§eกำลังจับกุม ${a.targetName}  ${barText} §f${left}s`);
    actionbar(target, `§cคุณกำลังถูกจับกุม! อย่าขยับ §f${left}s`);
    if (a.ticks >= CFG.CUFF_TICKS) capture(captor, target);
  }
}

function tickCaptives() {
  const now = system.currentTick;
  const effects = now % 20 === 0;
  const refreshAnim = now % 40 === 0;
  for (const [id, c] of captives) {
    const t = getPlayer(id);
    if (!t) continue;
    if (effects) {
      try {
        t.addEffect("slowness", 60, { amplifier: 1, showParticles: false });
        t.addEffect("weakness", 60, { amplifier: 255, showParticles: false });
        t.addEffect("mining_fatigue", 60, { amplifier: 4, showParticles: false });
      } catch {}
    }
    if (t.isSprinting) {
      try { t.addEffect("slowness", 15, { amplifier: 4, showParticles: false }); } catch {}
    }
    // ส่งท่ามือไขว้หลังซ้ำเป็นระยะ เพื่อให้คนที่เพิ่งเข้ามาใกล้/เพิ่งเข้าโลกเห็นด้วย
    if (refreshAnim && (c.animReady || 0) <= now) animHold(t);
  }
}

function tickPrompts() {
  for (const p of world.getAllPlayers()) {
    if (arrests.has(p.id)) continue;
    const held = mainHand(p);
    if (!held) continue;
    const isCuff = held.typeId === CUFF_ID;
    const keyFor = keyTarget(held);
    if (!isCuff && !keyFor) continue;
    const t = aimedPlayer(p);
    if (!t) continue;
    if (isCuff) {
      if (captives.has(t.id)) actionbar(p, `§7${t.name} ถูกจับอยู่แล้ว`);
      else actionbar(p, `§e[คลิกขวา / แตะ] จับกุม §f${t.name}`);
    } else if (keyFor === t.id && captives.has(t.id)) {
      actionbar(p, `§a[คลิกขวา / แตะ] ปล่อย §f${t.name}`);
    }
  }
}

system.runInterval(() => {
  try {
    tickArrests();
    tickCaptives();
    tickPicks();
    if (system.currentTick % 4 === 0) tickPrompts();
  } catch (err) {
    console.warn(`[cuff] tick error: ${err}`);
  }
});
