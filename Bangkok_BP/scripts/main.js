// กรุงเทพมหานคร 1:1 — สร้างเมืองอัตโนมัติรอบตัวผู้เล่นขณะเดิน
import { world, system, BlockPermutation, BlockVolume } from "@minecraft/server";
import { genCell, CELL } from "./gen.js";
import { FALLBACK, blockKey } from "./blocks.js";
import { findPlace, nearestPlace, PLACE_M, ROAD_P, nearestOnPoly, toLL } from "./map.js";

const P = "bkk:";
const cfg = {
  radius: 2, // จำนวน cell (64 บล็อก) รอบตัวผู้เล่นที่จะสร้าง
  opsPerYield: 3,
  hud: true,
};

// ---------------- สถานะที่บันทึกในโลก ----------------
function getOrigin() {
  const s = world.getDynamicProperty(P + "origin");
  return typeof s === "string" ? JSON.parse(s) : undefined;
}
function setOrigin(o) {
  world.setDynamicProperty(P + "origin", JSON.stringify(o));
}
const isOn = () => world.getDynamicProperty(P + "on") === true;
const setOn = (v) => world.setDynamicProperty(P + "on", v);
const cellKey = (cx, cz) => `${P}c:${cx},${cz}`;
const isDone = (cx, cz) => world.getDynamicProperty(cellKey(cx, cz)) === true;
const markDone = (cx, cz, v) => world.setDynamicProperty(cellKey(cx, cz), v ? true : undefined);

// ---------------- แปลงบล็อก ----------------
const permCache = new Map();
function tryResolve(b) {
  try {
    return typeof b === "string" ? BlockPermutation.resolve(b) : BlockPermutation.resolve(b.n, b.s);
  } catch {
    return undefined;
  }
}
function perm(b) {
  const k = blockKey(b);
  if (permCache.has(k)) return permCache.get(k);
  let p = tryResolve(b);
  if (!p) {
    const name = typeof b === "string" ? b : b.n;
    for (const alt of FALLBACK[name] || []) {
      // ลองชื่อสำรองโดยคง state เดิม (เช่น ทิศของโซ่) ก่อน แล้วค่อยลองแบบไม่มี state เดิม
      const an = typeof alt === "string" ? alt : alt.n;
      const as = typeof alt === "string" ? {} : alt.s || {};
      const bs = typeof b === "string" ? {} : b.s || {};
      p = tryResolve({ n: an, s: { ...bs, ...as } }) || tryResolve({ n: an, s: as });
      if (p) break;
    }
  }
  if (!p) p = typeof b === "string" ? null : tryResolve(b.n);
  if (!p) console.warn(`[bkk] ไม่รู้จักบล็อก ${k}`);
  permCache.set(k, p || null);
  return p || null;
}

// ---------------- คิวการสร้าง ----------------
const queue = new Map(); // key -> {cx,cz}
let busy = null;
let built = 0;

function playersNear() {
  const dim = world.getDimension("overworld");
  return world.getPlayers().filter((p) => p.dimension.id === dim.id);
}

function enqueueAround() {
  const O = getOrigin();
  if (!O || !isOn()) return;
  for (const pl of playersNear()) {
    const l = pl.location;
    const pcx = Math.floor((l.x - O.x) / CELL), pcz = Math.floor((l.z - O.z) / CELL);
    for (let dz = -cfg.radius; dz <= cfg.radius; dz++)
      for (let dx = -cfg.radius; dx <= cfg.radius; dx++) {
        const cx = pcx + dx, cz = pcz + dz;
        const k = cx + "," + cz;
        if (!queue.has(k) && !isDone(cx, cz) && (!busy || busy.k !== k)) queue.set(k, { cx, cz, k, tries: 0 });
      }
  }
}

function pickNext() {
  const O = getOrigin();
  const pls = playersNear();
  let best = null, bd = Infinity;
  for (const it of queue.values()) {
    const wx = O.x + it.cx * CELL + 32, wz = O.z + it.cz * CELL + 32;
    let d = Infinity;
    for (const p of pls) d = Math.min(d, Math.hypot(p.location.x - wx, p.location.z - wz));
    if (d > (cfg.radius + 1.5) * CELL) {
      queue.delete(it.k); // ผู้เล่นเดินไปไกลแล้ว
      continue;
    }
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}

function cellLoaded(dim, O, cx, cz) {
  const x = O.x + cx * CELL, z = O.z + cz * CELL;
  for (const [a, b] of [[0, 0], [CELL - 1, 0], [0, CELL - 1], [CELL - 1, CELL - 1], [32, 32]]) {
    try {
      if (!dim.getBlock({ x: x + a, y: O.y, z: z + b })) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function* cellJob(it) {
  const O = getOrigin();
  const dim = world.getDimension("overworld");
  const hr = dim.heightRange;
  const g = genCell(it.cx, it.cz, hr.min + 1 - O.y, hr.max - 1 - O.y);
  let r;
  while (!(r = g.next()).done) yield;
  const ops = r.value.ops;
  let n = 0;
  for (const [ax, ay, az, bx, by, bz, b] of ops) {
    const p = perm(b);
    if (p) {
      try {
        dim.fillBlocks(new BlockVolume({ x: O.x + ax, y: O.y + ay, z: O.z + az }, { x: O.x + bx, y: O.y + by, z: O.z + bz }), p);
      } catch (e) {
        const msg = String(e && (e.name || e.message || e));
        if (/Unloaded|unloaded|not loaded/.test(msg)) throw new Error("unloaded");
      }
    }
    if (++n % cfg.opsPerYield === 0) yield;
  }
  markDone(it.cx, it.cz, true);
  built++;
}

function startNext() {
  if (busy || !isOn()) return;
  const O = getOrigin();
  if (!O) return;
  const it = pickNext();
  if (!it) return;
  const dim = world.getDimension("overworld");
  if (!cellLoaded(dim, O, it.cx, it.cz)) {
    if (++it.tries > 20) queue.delete(it.k);
    return;
  }
  queue.delete(it.k);
  busy = it;
  const job = cellJob(it);
  // ห่อ generator เพื่อจับข้อผิดพลาด
  const safe = (function* () {
    try {
      yield* job;
    } catch (e) {
      if (String(e.message) !== "unloaded") console.warn(`[bkk] cell ${it.k}: ${e}`);
      it.tries++;
      if (it.tries < 5) queue.set(it.k, it);
    } finally {
      busy = null;
    }
  })();
  system.runJob(safe);
}

// ---------------- HUD ----------------
function hud() {
  const O = getOrigin();
  if (!O || !cfg.hud) return;
  for (const pl of playersNear()) {
    const mx = pl.location.x - O.x, mz = pl.location.z - O.z;
    const { place, d } = nearestPlace(mx, mz);
    let road = "";
    let rd = 40;
    for (const p of ROAD_P) {
      if (mx < p.bb[0] - 40 || mx > p.bb[2] + 40 || mz < p.bb[1] - 40 || mz > p.bb[3] + 40) continue;
      const n = nearestOnPoly(p, mx, mz);
      if (n.d < rd) { rd = n.d; road = p.name; }
    }
    const near = d < 400 ? place.name : `ใกล้${place.name} ${Math.round(d)} ม.`;
    const st = isOn() ? (busy || queue.size ? ` §7| §eกำลังสร้าง ${queue.size + (busy ? 1 : 0)} ส่วน` : "") : " §7| §cหยุดสร้าง";
    pl.onScreenDisplay.setActionBar(`§b${near}${road ? " §f· " + road : ""}${st}`);
  }
}

system.runInterval(() => {
  enqueueAround();
  hud();
}, 20);
system.runInterval(startNext, 2);

// ---------------- คำสั่ง /scriptevent ----------------
function say(p, msg) {
  if (p && p.sendMessage) p.sendMessage(msg);
  else world.sendMessage(msg);
}

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (!ev.id.startsWith(P)) return;
  const cmd = ev.id.slice(P.length);
  const arg = (ev.message || "").trim();
  const pl = ev.sourceEntity && ev.sourceEntity.typeId === "minecraft:player" ? ev.sourceEntity : undefined;
  const O = getOrigin();
  switch (cmd) {
    case "start": {
      if (!O) {
        if (!pl) return say(pl, "§cต้องพิมพ์คำสั่งนี้โดยผู้เล่น");
        const l = pl.location;
        const o = { x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) };
        setOrigin(o);
        // ย้ายผู้เล่นออกจากกลางอนุสาวรีย์ ไปยืนบนถนนวงเวียน
        pl.teleport({ x: o.x + 24.5, y: o.y + 0.1, z: o.z + 0.5 });
        say(pl, "§aตั้งจุดศูนย์กลาง = อนุสาวรีย์ประชาธิปไตย ที่ตำแหน่งนี้แล้ว เริ่มสร้างกรุงเทพฯ รอบตัวคุณ!");
      } else say(pl, "§aเริ่มสร้างต่อ");
      setOn(true);
      break;
    }
    case "stop":
      setOn(false);
      queue.clear();
      say(pl, "§eหยุดสร้างแล้ว (/scriptevent bkk:start เพื่อสร้างต่อ)");
      break;
    case "reset": {
      if (!pl) return;
      for (const id of world.getDynamicPropertyIds()) if (id.startsWith(P)) world.setDynamicProperty(id, undefined);
      queue.clear();
      say(pl, "§eล้างข้อมูลแล้ว พิมพ์ /scriptevent bkk:start ที่จุดใหม่เพื่อเริ่มใหม่ (บล็อกที่สร้างไปแล้วยังอยู่)");
      break;
    }
    case "tp": {
      if (!O || !pl) return say(pl, "§cยังไม่ได้เริ่ม (/scriptevent bkk:start)");
      const p = findPlace(arg);
      if (!p) return say(pl, "§eสถานที่: §f" + PLACE_M.map((q) => q.name).join(", "));
      pl.teleport({ x: O.x + p.x + 0.5, y: O.y + 1, z: O.z + p.z + 0.5 });
      say(pl, `§aวาร์ปไป ${p.name} (${p.x}, ${p.z} จากอนุสาวรีย์ประชาธิปไตย)`);
      break;
    }
    case "radius": {
      const n = Math.max(1, Math.min(5, parseInt(arg) || 2));
      cfg.radius = n;
      say(pl, `§aรัศมีการสร้าง = ${n} ส่วน (${n * CELL} บล็อก)`);
      break;
    }
    case "regen": {
      if (!O || !pl) return;
      const n = Math.max(0, Math.min(3, parseInt(arg) || 0));
      const pcx = Math.floor((pl.location.x - O.x) / CELL), pcz = Math.floor((pl.location.z - O.z) / CELL);
      for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) markDone(pcx + dx, pcz + dz, false);
      say(pl, "§aจะสร้างส่วนนี้ใหม่");
      break;
    }
    case "where": {
      if (!O || !pl) return;
      const mx = pl.location.x - O.x, mz = pl.location.z - O.z;
      const [la, lo] = toLL(mx, mz);
      say(pl, `§bพิกัดจริงประมาณ ${la.toFixed(5)}, ${lo.toFixed(5)} · ห่างอนุสาวรีย์ประชาธิปไตย ${Math.round(Math.hypot(mx, mz))} ม. · สร้างไปแล้วรอบนี้ ${built} ส่วน`);
      break;
    }
    case "hud":
      cfg.hud = !cfg.hud;
      break;
    default:
      say(pl, "§eคำสั่ง: bkk:start, bkk:stop, bkk:tp <ย่าน>, bkk:radius <1-5>, bkk:regen [r], bkk:where, bkk:hud, bkk:reset");
  }
});

world.afterEvents.playerSpawn.subscribe((ev) => {
  if (ev.initialSpawn && !getOrigin()) {
    system.runTimeout(() => say(ev.player, "§b[กรุงเทพฯ 1:1] §fยืนในโลกแบบราบ (Flat) แล้วพิมพ์ §e/scriptevent bkk:start §fเพื่อเริ่มสร้างเมือง"), 60);
  }
});
