// กรุงเทพมหานคร 1:1 — สร้างเมืองอัตโนมัติ (เดินเอง หรือวาร์ปอัตโนมัติทีละส่วน)
import { world, system, BlockPermutation, BlockVolume } from "@minecraft/server";
import { genCell, CELL } from "./gen.js";
import { FALLBACK, blockKey } from "./blocks.js";
import { PREBUILT } from "./prebuilt.js";
import { findPlace, nearestPlace, PLACE_M, ROAD_P, nearestOnPoly, toLL, MAP_BB } from "./map.js";

const P = "bkk:";
const cfg = {
  radius: 2, // จำนวนส่วน (64 บล็อก) รอบตัวผู้เล่นที่จะสร้างในโหมดเดินเอง
  opsPerYield: 4,
  hud: true,
  G: 1, // โหมดอัตโนมัติ: วาร์ปไปทีละส่วน (64x64) ให้พื้นที่อยู่ใกล้ตัวผู้เล่นเสมอ
};

// ---------------- สถานะที่บันทึกในโลก ----------------
const getJSON = (k) => {
  const s = world.getDynamicProperty(P + k);
  return typeof s === "string" ? JSON.parse(s) : undefined;
};
const setJSON = (k, v) => world.setDynamicProperty(P + k, v === undefined ? undefined : JSON.stringify(v));
let O; // โหลดหลังโลกพร้อม (API 2.x ห้ามอ่านข้อมูลโลกตอนสคริปต์เริ่ม)
let ready = false;
const isOn = () => world.getDynamicProperty(P + "on") === true;
const setOn = (v) => world.setDynamicProperty(P + "on", v);
const cellKey = (cx, cz) => `${P}c:${cx},${cz}`;
// เซลล์ที่สร้างมาแล้วในไฟล์โลก (.mcworld แบบสร้างเสร็จ) นับว่าเสร็จ ยกเว้นสั่ง regen ใหม่
const inPrebuilt = (cx, cz) =>
  !!PREBUILT && O && O.x === PREBUILT.origin.x && O.y === PREBUILT.origin.y && O.z === PREBUILT.origin.z &&
  cx >= PREBUILT.cx1 && cx <= PREBUILT.cx2 && cz >= PREBUILT.cz1 && cz <= PREBUILT.cz2;
const isDone = (cx, cz) => {
  const v = world.getDynamicProperty(cellKey(cx, cz));
  return v === true || (v === undefined && inPrebuilt(cx, cz));
};
const markDone = (cx, cz, v) => world.setDynamicProperty(cellKey(cx, cz), v ? true : inPrebuilt(cx, cz) ? false : undefined);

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
  const bs = typeof b === "string" ? {} : b.s || {};
  if (!p) {
    const name = typeof b === "string" ? b : b.n;
    for (const alt of FALLBACK[name] || []) {
      const an = typeof alt === "string" ? alt : alt.n;
      const as = typeof alt === "string" ? {} : alt.s || {};
      p = tryResolve({ n: an, s: { ...bs, ...as } }) || tryResolve({ n: an, s: as });
      if (p) break;
    }
  }
  if (!p && typeof b !== "string") p = tryResolve(b.n);
  if (!p) console.warn(`[bkk] ไม่รู้จักบล็อก ${k}`);
  permCache.set(k, p || null);
  return p || null;
}

// ---------------- คิวการสร้าง ----------------
const queue = new Map(); // key -> {cx,cz}
let busy = null;
let built = 0;
let lastCellMs = 0;
const cellTimes = []; // เวลาที่ใช้ต่อส่วน (ไว้ประมาณเวลาที่เหลือ)

const overworld = () => world.getDimension("overworld");
const playersHere = () => world.getPlayers().filter((p) => p.dimension.id === overworld().id);

function enqueue(cx, cz) {
  const k = cx + "," + cz;
  if (!queue.has(k) && !isDone(cx, cz) && (!busy || busy.k !== k)) queue.set(k, { cx, cz, k, tries: 0 });
}

function enqueueAround() {
  if (!O || !isOn() || tour?.on) return;
  for (const pl of playersHere()) {
    const l = pl.location;
    const pcx = Math.floor((l.x - O.x) / CELL), pcz = Math.floor((l.z - O.z) / CELL);
    for (let dz = -cfg.radius; dz <= cfg.radius; dz++) for (let dx = -cfg.radius; dx <= cfg.radius; dx++) enqueue(pcx + dx, pcz + dz);
  }
}

function pickNext() {
  const pls = playersHere();
  let best = null, bd = Infinity;
  for (const it of queue.values()) {
    const wx = O.x + it.cx * CELL + 32, wz = O.z + it.cz * CELL + 32;
    let d = Infinity;
    for (const p of pls) d = Math.min(d, Math.hypot(p.location.x - wx, p.location.z - wz));
    if (!tour?.on && d > (cfg.radius + 1.5) * CELL) {
      queue.delete(it.k); // ผู้เล่นเดินไปไกลแล้ว
      continue;
    }
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}

// สถานะการทำงานล่าสุด (แสดงบนจอ/คำสั่ง bkk:debug)
const status = { phase: "idle", k: "", n: 0, total: 0, since: Date.now(), waitK: "", waitSince: 0 };
let lastError = "";
let fillErrors = 0;

function cellLoaded(dim, cx, cz) {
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
  const t0 = Date.now();
  const dim = overworld();
  const hr = dim.heightRange;
  const g = genCell(it.cx, it.cz, hr.min + 1 - O.y, hr.max - 1 - O.y);
  let r;
  Object.assign(status, { phase: "gen", k: it.k, n: 0, total: 0, since: Date.now() });
  while (!(r = g.next()).done) yield;
  const ops = r.value.ops;
  let n = 0;
  Object.assign(status, { phase: "fill", total: ops.length });
  for (const [ax, ay, az, bx, by, bz, b] of ops) {
    const p = perm(b);
    if (p) {
      try {
        dim.fillBlocks(new BlockVolume({ x: O.x + ax, y: O.y + ay, z: O.z + az }, { x: O.x + bx, y: O.y + by, z: O.z + bz }), p);
      } catch (e) {
        const msg = String(e && (e.name || e.message || e));
        if (/nload|not loaded/i.test(msg)) throw new Error("unloaded");
        fillErrors++;
        lastError = msg.slice(0, 120);
      }
    }
    status.n = ++n;
    if (n % cfg.opsPerYield === 0) yield;
  }
  markDone(it.cx, it.cz, true);
  status.phase = "idle";
  built++;
  lastCellMs = Date.now() - t0;
  cellTimes.push(lastCellMs);
  if (cellTimes.length > 40) cellTimes.shift();
}

function startNext() {
  if (busy || !O || (!isOn() && !tour?.on)) return;
  const it = pickNext();
  if (!it) return;
  const dim = overworld();
  // ถ้ารอนานเกิน 20 วิ ลองวางบล็อกไปเลย (ถ้ายังไม่โหลดจริง fillBlocks จะ error แล้วรอต่อ)
  const forceTry = status.waitK === it.k && Date.now() - status.waitSince > 20000 && it.tries % 100 === 0;
  if (!forceTry && !cellLoaded(dim, it.cx, it.cz)) {
    if (status.waitK !== it.k) { status.waitK = it.k; status.waitSince = Date.now(); }
    status.phase = "wait";
    if (++it.tries > 600) queue.delete(it.k); // รอ chunk โหลดได้นานพอสมควร
    return;
  }
  status.waitK = "";
  queue.delete(it.k);
  busy = it;
  const job = cellJob(it);
  system.runJob(
    (function* () {
      try {
        yield* job;
      } catch (e) {
        if (String(e.message) !== "unloaded") {
          lastError = String(e).slice(0, 160);
          console.warn(`[bkk] cell ${it.k}: ${e}`);
        }
        status.phase = "idle";
        it.tries++;
        if (it.tries < 50) queue.set(it.k, it);
      } finally {
        busy = null;
      }
    })()
  );
}

// ================================================================
//   โหมดวาร์ปอัตโนมัติ: วาร์ปผู้เล่นไปทีละกลุ่ม G×G ส่วน เรียงเป็นเกลียวจากจุดเริ่ม
// ================================================================
let tour; // {c1x,c1z,c2x,c2z, scx,scz, G, idx, total, done, on, player, mode}
let tourList = null; // รายการกลุ่ม (คำนวณใหม่ได้เสมอจากพารามิเตอร์)
let tourTarget = null; // {x,y,z} ตำแหน่งลอยตัว
let tourWait = 0;

const saveTour = () => setJSON("tour", tour);
const inTour = (cx, cz) => tour && cx >= tour.c1x && cx <= tour.c2x && cz >= tour.c1z && cz <= tour.c2z;

function buildTourList() {
  const G = tour.G;
  const gx1 = Math.floor(tour.c1x / G), gz1 = Math.floor(tour.c1z / G), gx2 = Math.floor(tour.c2x / G), gz2 = Math.floor(tour.c2z / G);
  const sx = Math.min(gx2, Math.max(gx1, Math.floor(tour.scx / G))), sz = Math.min(gz2, Math.max(gz1, Math.floor(tour.scz / G)));
  const list = [[sx, sz]];
  const maxR = Math.max(sx - gx1, gx2 - sx, sz - gz1, gz2 - sz);
  for (let r = 1; r <= maxR; r++) {
    // วนรอบวงแหวน r (เริ่มมุมบนซ้าย ตามเข็มนาฬิกา) ให้แต่ละกลุ่มติดกันเสมอ
    const ring = [];
    for (let x = sx - r; x < sx + r; x++) ring.push([x, sz - r]);
    for (let z = sz - r; z < sz + r; z++) ring.push([sx + r, z]);
    for (let x = sx + r; x > sx - r; x--) ring.push([x, sz + r]);
    for (let z = sz + r; z > sz - r; z--) ring.push([sx - r, z]);
    for (const [x, z] of ring) if (x >= gx1 && x <= gx2 && z >= gz1 && z <= gz2) list.push([x, z]);
  }
  tourList = list;
}

function groupCells(i) {
  const [gx, gz] = tourList[i];
  const out = [];
  for (let dz = 0; dz < tour.G; dz++)
    for (let dx = 0; dx < tour.G; dx++) {
      const cx = gx * tour.G + dx, cz = gz * tour.G + dz;
      if (inTour(cx, cz)) out.push([cx, cz]);
    }
  return out;
}

function tourPlayer() {
  const pls = playersHere();
  return pls.find((p) => p.id === tour.player) || pls[0];
}

function cmd(src, c) {
  try {
    return src.runCommand(c);
  } catch {
    return undefined;
  }
}

function startTour(c1x, c1z, c2x, c2z, scx, scz, pl, label) {
  tour = {
    c1x, c1z, c2x, c2z, scx, scz, G: cfg.G, idx: 0, before: 0, on: true, player: pl.id, label,
    total: (c2x - c1x + 1) * (c2z - c1z + 1),
    mode: safeMode(pl),
  };
  buildTourList();
  saveTour();
  beginGroup(true);
}

function safeMode(pl) {
  try {
    return String(pl.getGameMode()).toLowerCase();
  } catch {
    return "creative";
  }
}

// เริ่มกลุ่มใหม่: นับส่วนที่สร้างไว้แล้ว, วาร์ป, ตั้ง tickingarea, เข้าคิว
function beginGroup(first) {
  if (!tourList) buildTourList();
  while (tour.idx < tourList.length) {
    const cells = groupCells(tour.idx);
    const pending = cells.filter(([cx, cz]) => !isDone(cx, cz));
    if (pending.length) {
      const [gx, gz] = tourList[tour.idx];
      const x = O.x + gx * tour.G * CELL + (tour.G * CELL) / 2;
      const z = O.z + gz * tour.G * CELL + (tour.G * CELL) / 2;
      tourTarget = { x: x + 0.5, y: O.y + 30, z: z + 0.5 };
      const pl = tourPlayer();
      if (pl) {
        if (first) cmd(pl, "gamemode spectator @s");
        pl.teleport(tourTarget);
      }
      const dim = overworld();
      const x1 = O.x + gx * tour.G * CELL, z1 = O.z + gz * tour.G * CELL;
      cmd(dim, "tickingarea remove bkk_auto");
      cmd(dim, `tickingarea add ${x1 - 16} ${O.y} ${z1 - 16} ${x1 + tour.G * CELL + 15} ${O.y} ${z1 + tour.G * CELL + 15} bkk_auto true`);
      queue.clear();
      for (const [cx, cz] of pending) enqueue(cx, cz);
      tourWait = 0;
      saveTour();
      return;
    }
    nextGroup();
  }
  finishTour();
}

function finishTour() {
  const pl = tourPlayer();
  cmd(overworld(), "tickingarea remove bkk_auto");
  if (pl) {
    cmd(pl, `gamemode ${tour.mode || "creative"} @s`);
    pl.teleport({ x: O.x + 24.5, y: O.y + 0.1, z: O.z + 0.5 });
    try { pl.onScreenDisplay.setTitle("§aสร้างเสร็จแล้ว!", { subtitle: `§f${tour.total} ส่วน 100%`, fadeInDuration: 10, stayDuration: 100, fadeOutDuration: 20 }); } catch {}
  }
  world.sendMessage(`§a[กรุงเทพฯ] สร้างครบ ${tour.total} ส่วนแล้ว (เหลือ 0) — สำเร็จ!`);
  tour.on = false;
  tour.finished = true;
  saveTour();
  tourTarget = null;
}

function pauseTour(pl) {
  if (!tour || !tour.on) return;
  tour.on = false;
  saveTour();
  queue.clear();
  cmd(overworld(), "tickingarea remove bkk_auto");
  if (pl) cmd(pl, `gamemode ${tour.mode || "creative"} @s`);
  tourTarget = null;
}

function tourTick() {
  if (!tour?.on || !O) return;
  if (!tourList) { buildTourList(); beginGroup(true); return; }
  const cells = groupCells(tour.idx);
  if (cells.every(([cx, cz]) => isDone(cx, cz))) {
    nextGroup();
    beginGroup(false);
    return;
  }
  // ให้ผู้เล่นลอยอยู่กับที่ และเติมคิวถ้าหลุด
  const pl = tourPlayer();
  if (pl && tourTarget) {
    const l = pl.location;
    if (Math.hypot(l.x - tourTarget.x, l.z - tourTarget.z) > 12) pl.teleport(tourTarget);
  }
  for (const [cx, cz] of cells) if (!isDone(cx, cz)) enqueue(cx, cz);
  if (pl && status.phase === "wait" && status.waitK && Date.now() - status.waitSince > 15000 && tourTarget && tourTarget.y > O.y + 6) {
    tourTarget = { ...tourTarget, y: O.y + 6 };
    pl.teleport(tourTarget);
  }
  if (++tourWait > 2400 && !busy) {
    // รอนานเกิน ~2 นาที (chunk ไม่โหลด) → ข้ามไปก่อน
    world.sendMessage("§c[กรุงเทพฯ] ส่วนนี้โหลดไม่ขึ้น ข้ามไปก่อน (สร้างทีหลังได้ด้วย bkk:regen)");
    nextGroup();
    beginGroup(false);
  }
}

// จำนวนส่วนที่เสร็จแล้ว = กลุ่มก่อนหน้าทั้งหมด + ส่วนที่เสร็จในกลุ่มปัจจุบัน
function nextGroup() {
  tour.before += groupCells(tour.idx).length;
  tour.idx++;
}
function tourDone() {
  if (!tourList) buildTourList();
  if (tour.idx >= tourList.length) return tour.total;
  return tour.before + groupCells(tour.idx).filter(([cx, cz]) => isDone(cx, cz)).length;
}

function fmtTime(sec) {
  if (!isFinite(sec) || sec <= 0) return "";
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h} ชม. ${m} นาที` : m ? `${m} นาที` : `${Math.round(sec)} วินาที`;
}
const avgCellSec = () => (cellTimes.length ? cellTimes.reduce((a, b) => a + b, 0) / cellTimes.length / 1000 : 0);

// ---------------- HUD ----------------
let lastRemain = -1;
function hud() {
  if (!O || !cfg.hud) return;
  for (const pl of playersHere()) {
    const mx = pl.location.x - O.x, mz = pl.location.z - O.z;
    const { place, d } = nearestPlace(mx, mz);
    let road = "", rd = 40;
    for (const p of ROAD_P) {
      if (mx < p.bb[0] - 40 || mx > p.bb[2] + 40 || mz < p.bb[1] - 40 || mz > p.bb[3] + 40) continue;
      const n = nearestOnPoly(p, mx, mz);
      if (n.d < rd) { rd = n.d; road = p.name; }
    }
    const near = d < 400 ? place.name : `ใกล้${place.name} ${Math.round(d)} ม.`;
    let st;
    if (tour?.on) {
      const dn = tourDone();
      const remain = Math.max(0, tour.total - dn);
      const pct = ((dn / tour.total) * 100).toFixed(1);
      st = `§e⏩ วาร์ปอัตโนมัติ: เหลือ §f${remain} §eส่วน (${pct}%)` + (avgCellSec() ? ` §7≈ ${fmtTime(remain * avgCellSec())}` : "");
    } else if (isOn()) {
      const remain = queue.size + (busy ? 1 : 0);
      st = remain ? `§eเหลือ §f${remain} §eส่วน` : "§a✔ รอบตัวสร้างเสร็จแล้ว (เหลือ 0)";
      if (remain === 0 && lastRemain > 0) pl.sendMessage("§a[กรุงเทพฯ] บริเวณรอบตัวสร้างเสร็จแล้ว!");
    } else st = "§cหยุดสร้าง";
    let s2 = "";
    if (tour?.on || queue.size || busy) {
      if (status.phase === "wait" && status.waitK) s2 = `§7กำลังรอเกมโหลดพื้นที่... ${Math.round((Date.now() - status.waitSince) / 1000)} วิ`;
      else if (status.phase === "gen") s2 = `§7กำลังคำนวณส่วน ${status.k}...`;
      else if (status.phase === "fill") s2 = `§7กำลังวางบล็อก ${Math.floor((status.n / Math.max(1, status.total)) * 100)}% (${status.n}/${status.total})`;
      if (lastError) s2 += `\n§c${lastError}`;
    }
    pl.onScreenDisplay.setActionBar(`§b${near}${road ? " §f· " + road : ""}\n${st}${s2 ? "\n" + s2 : ""}`);
  }
  lastRemain = tour?.on ? -1 : queue.size + (busy ? 1 : 0);
}

function init() {
  if (ready) return;
  try {
    O = getJSON("origin");
    if (!O && PREBUILT) {
      O = { ...PREBUILT.origin };
      setJSON("origin", O);
    }
    tour = getJSON("tour");
    ready = true;
  } catch (e) {
    // โลกยังไม่พร้อม ลองใหม่รอบถัดไป
  }
}
world.afterEvents.worldLoad?.subscribe(() => init());
system.runInterval(() => {
  init();
  if (!ready) return;
  enqueueAround();
  hud();
}, 20);
system.runInterval(() => ready && tourTick(), 10);
system.runInterval(() => ready && startNext(), 1);

// ---------------- คำสั่ง /scriptevent ----------------
function say(p, msg) {
  if (p && p.sendMessage) p.sendMessage(msg);
  else world.sendMessage(msg);
}

function ensureOrigin(pl) {
  if (O) return true;
  if (!pl) return false;
  const l = pl.location;
  O = { x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) };
  setJSON("origin", O);
  pl.teleport({ x: O.x + 24.5, y: O.y + 0.1, z: O.z + 0.5 });
  say(pl, "§aตั้งจุดศูนย์กลาง = อนุสาวรีย์ประชาธิปไตย ที่ตำแหน่งนี้แล้ว");
  return true;
}

const HELP = [
  "§b[กรุงเทพฯ 1:1] คำสั่ง (/scriptevent ...)",
  "§ebkk:auto §f= วาร์ปอัตโนมัติสร้างทั้งแผนที่ (ถ้าหยุดไว้จะทำต่อจากเดิม)",
  "§ebkk:auto 2 §f= สร้างพื้นที่ 2 กม. รอบตัว  §ebkk:auto สยาม 1 §f= รอบสยาม 1 กม.",
  "§ebkk:autostop §f= หยุดวาร์ป (เก็บความคืบหน้าไว้)",
  "§ebkk:start / bkk:stop §f= สร้างรอบตัวขณะเดินเอง / หยุด",
  "§ebkk:tp <ย่าน> §f= วาร์ป  §ebkk:radius <1-5>  §ebkk:regen [r]  §ebkk:where  §ebkk:hud  §ebkk:reset  §ebkk:debug",
];

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (!ev.id.startsWith(P)) return;
  init();
  const c = ev.id.slice(P.length);
  const arg = (ev.message || "").trim();
  const pl = ev.sourceEntity && ev.sourceEntity.typeId === "minecraft:player" ? ev.sourceEntity : undefined;
  switch (c) {
    case "start":
      if (!ensureOrigin(pl)) return say(pl, "§cต้องพิมพ์คำสั่งนี้โดยผู้เล่น");
      setOn(true);
      say(pl, "§aเริ่มสร้างรอบตัว เดินไปไหนเมืองจะสร้างตามไป");
      break;
    case "stop":
      setOn(false);
      if (!tour?.on) queue.clear();
      say(pl, "§eหยุดสร้างแล้ว");
      break;
    case "auto": {
      if (!pl) return say(pl, "§cต้องพิมพ์คำสั่งนี้โดยผู้เล่น");
      ensureOrigin(pl);
      const parts = arg.split(/\s+/).filter(Boolean);
      if (!parts.length && tour && !tour.finished) {
        tour.on = true;
        tour.player = pl.id;
        tour.mode = safeMode(pl);
        saveTour();
        buildTourList();
        beginGroup(true);
        say(pl, `§aทำต่อ: เหลือ ${tour.total - tourDone()} จาก ${tour.total} ส่วน`);
        break;
      }
      let cxm, czm, km, label;
      const num = (s) => (s !== undefined && !isNaN(parseFloat(s)) ? parseFloat(s) : undefined);
      if (!parts.length || parts[0] === "ทั้งหมด" || parts[0] === "all") {
        const [a, b, cc, d] = MAP_BB;
        const c1x = Math.floor(a / CELL), c1z = Math.floor(b / CELL), c2x = Math.floor(cc / CELL), c2z = Math.floor(d / CELL);
        const scx = Math.floor((pl.location.x - O.x) / CELL), scz = Math.floor((pl.location.z - O.z) / CELL);
        startTour(c1x, c1z, c2x, c2z, scx, scz, pl, "ทั้งแผนที่");
      } else {
        if (num(parts[0]) !== undefined) {
          km = num(parts[0]);
          cxm = pl.location.x - O.x; czm = pl.location.z - O.z;
          label = `รอบตัว ${km} กม.`;
        } else {
          const p = findPlace(parts[0]);
          if (!p) return say(pl, "§eไม่พบชื่อย่าน สถานที่ที่มี: §f" + PLACE_M.map((q) => q.name).join(", "));
          km = num(parts[1]) ?? 1;
          cxm = p.x; czm = p.z;
          label = `${p.name} ${km} กม.`;
        }
        const r = Math.max(0.05, Math.min(10, km)) * 1000;
        startTour(Math.floor((cxm - r) / CELL), Math.floor((czm - r) / CELL), Math.floor((cxm + r) / CELL), Math.floor((czm + r) / CELL), Math.floor(cxm / CELL), Math.floor(czm / CELL), pl, label);
      }
      say(pl, `§aเริ่มวาร์ปอัตโนมัติ: ${tour.label} รวม ${tour.total} ส่วน (สร้างจากจุดเริ่มวนออกไปเป็นเกลียว) — พิมพ์ bkk:autostop เพื่อหยุด`);
      break;
    }
    case "autostop":
      pauseTour(pl);
      say(pl, tour ? `§eหยุดวาร์ปแล้ว เหลือ ${tour.total - tourDone()} ส่วน (พิมพ์ bkk:auto เพื่อทำต่อ)` : "§eไม่ได้อยู่ในโหมดอัตโนมัติ");
      break;
    case "tp": {
      if (!O || !pl) return say(pl, "§cยังไม่ได้เริ่ม (/scriptevent bkk:start)");
      const p = findPlace(arg);
      if (!p) return say(pl, "§eสถานที่: §f" + PLACE_M.map((q) => q.name).join(", "));
      pl.teleport({ x: O.x + p.x + 0.5, y: O.y + 1, z: O.z + p.z + 0.5 });
      say(pl, `§aวาร์ปไป ${p.name}`);
      break;
    }
    case "radius": {
      cfg.radius = Math.max(1, Math.min(5, parseInt(arg) || 2));
      say(pl, `§aรัศมีการสร้าง = ${cfg.radius} ส่วน (${cfg.radius * CELL} บล็อก)`);
      break;
    }
    case "regen": {
      if (!O || !pl) return;
      const n = Math.max(0, Math.min(3, parseInt(arg) || 0));
      const pcx = Math.floor((pl.location.x - O.x) / CELL), pcz = Math.floor((pl.location.z - O.z) / CELL);
      for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
        markDone(pcx + dx, pcz + dz, false);
        enqueue(pcx + dx, pcz + dz);
      }
      setOn(true);
      say(pl, `§aจะสร้างใหม่ ${(2 * n + 1) ** 2} ส่วน`);
      break;
    }
    case "where": {
      if (!O || !pl) return;
      const mx = pl.location.x - O.x, mz = pl.location.z - O.z;
      const [la, lo] = toLL(mx, mz);
      say(pl, `§bพิกัดจริงประมาณ ${la.toFixed(5)}, ${lo.toFixed(5)} · ห่างอนุสาวรีย์ประชาธิปไตย ${Math.round(Math.hypot(mx, mz))} ม. · ส่วนละ ~${(avgCellSec() || 0).toFixed(1)} วินาที`);
      break;
    }
    case "debug": {
      const dim = overworld();
      const l = pl ? pl.location : { x: 0, y: 0, z: 0 };
      const pcx = O ? Math.floor((l.x - O.x) / CELL) : 0, pcz = O ? Math.floor((l.z - O.z) / CELL) : 0;
      say(pl, `§b[debug] origin=${JSON.stringify(O)} on=${isOn()} tour=${tour ? `${tour.on ? "on" : "off"} idx=${tour.idx}/${tourList?.length} G=${tour.G}` : "none"}`);
      say(pl, `§b[debug] คิว=${queue.size} busy=${busy?.k || "-"} phase=${status.phase} ${status.n}/${status.total} สร้างแล้วรอบนี้=${built} fillErrors=${fillErrors}`);
      if (O) say(pl, `§b[debug] ตัวคุณอยู่ส่วน ${pcx},${pcz} โหลดแล้ว=${cellLoaded(dim, pcx, pcz)} สร้างแล้ว=${isDone(pcx, pcz)} โหมด=${pl ? safeMode(pl) : "-"}`);
      say(pl, `§b[debug] error ล่าสุด: ${lastError || "-"}`);
      break;
    }
    case "hud":
      cfg.hud = !cfg.hud;
      break;
    case "reset": {
      if (!pl) return;
      pauseTour(pl);
      for (const id of world.getDynamicPropertyIds()) if (id.startsWith(P)) world.setDynamicProperty(id, undefined);
      O = undefined; tour = undefined; tourList = null;
      queue.clear();
      say(pl, "§eล้างข้อมูลแล้ว พิมพ์ bkk:start หรือ bkk:auto ที่จุดใหม่เพื่อเริ่มใหม่ (บล็อกที่สร้างไปแล้วยังอยู่)");
      break;
    }
    default:
      for (const l of HELP) say(pl, l);
  }
});

world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!ev.initialSpawn) return;
  init();
  system.runTimeout(() => {
    if (!O) say(ev.player, "§b[กรุงเทพฯ 1:1] §fยืนในโลกแบบราบ แล้วพิมพ์ §e/scriptevent bkk:auto §fเพื่อวาร์ปสร้างอัตโนมัติ หรือ §e/scriptevent bkk:help");
    else if (tour && tour.on) say(ev.player, `§b[กรุงเทพฯ] §fกำลังวาร์ปอัตโนมัติต่อ เหลือ ${tour.total - tourDone()} ส่วน`);
  }, 60);
});
