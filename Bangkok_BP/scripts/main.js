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
  slots: 4, // จำนวน "ชั้งโหลด" (tickingarea) ที่ใช้พร้อมกัน (เกมจำกัดรวม 10 อัน)
  jobs: 2, // จำนวนส่วนที่สร้างพร้อมกัน
  spacing: 6, // ระยะห่างขั้นต่ำระหว่างผู้ช่วยแต่ละคน (หน่วย: ส่วน = 64 บล็อก) ไม่ให้พื้นที่โหลดทับกัน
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

// สร้าง 1 ส่วน (ใช้ทั้งโหมดเดินเองและโหมดอัตโนมัติ) — st = ตัวเก็บความคืบหน้าของงานนี้
function* cellJob(it, st = status) {
  const t0 = Date.now();
  const dim = overworld();
  const hr = dim.heightRange;
  const g = genCell(it.cx, it.cz, hr.min + 1 - O.y, hr.max - 1 - O.y);
  let r;
  Object.assign(st, { phase: "gen", k: it.k, n: 0, total: 0, since: Date.now() });
  while (!(r = g.next()).done) yield;
  const ops = r.value.ops;
  let n = 0;
  Object.assign(st, { phase: "fill", total: ops.length });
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
    st.n = ++n;
    if (n % cfg.opsPerYield === 0) yield;
  }
  markDone(it.cx, it.cz, true);
  st.phase = "done";
  built++;
  lastCellMs = Date.now() - t0;
  cellTimes.push(lastCellMs);
  if (cellTimes.length > 40) cellTimes.shift();
  doneTimes.push(Date.now());
}
const doneTimes = []; // เวลาที่แต่ละส่วนเสร็จ (ไว้คำนวณความเร็วรวมของทุกคน)

// ---------------- โหมดเดินเอง (bkk:start) ----------------
function startNext() {
  if (busy || !O || !isOn() || tour?.on) return;
  const it = pickNext();
  if (!it) return;
  const dim = overworld();
  const forceTry = status.waitK === it.k && Date.now() - status.waitSince > 20000 && it.tries % 100 === 0;
  if (!forceTry && !cellLoaded(dim, it.cx, it.cz)) {
    if (status.waitK !== it.k) { status.waitK = it.k; status.waitSince = Date.now(); }
    status.phase = "wait";
    if (++it.tries > 600) queue.delete(it.k);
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
//   โหมดอัตโนมัติแบบหลายตัวโหลด
//   - "ชั้งโหลด" (tickingarea): เพิ่มชั้ง → รอโหลด → สร้าง → ลบชั้ง → ไปส่วนถัดไป วนไปเรื่อยๆ
//   - ผู้เล่นทุกคนในเซิร์ฟช่วยโหลด: แต่ละคนได้พื้นที่ของตัวเอง ห่างกันพอที่พื้นที่โหลดจะไม่ทับกัน
// ================================================================
let tour; // {c1x,c1z,c2x,c2z, scx,scz, total, done, ptr, on, label, modes, out}
let tourList = null; // Int32Array [cx0,cz0,cx1,cz1,...] เรียงเป็นเกลียวจากจุดเริ่ม
const loaders = new Map(); // id -> {id, kind:"player"|"tick", name, cell, st, since, building}
const claimed = new Map(); // "cx,cz" -> loader id
const skipped = new Set(); // ส่วนที่โหลดไม่ขึ้นหลายครั้ง (ข้ามไปก่อน)
const failCount = new Map();
let runningJobs = 0;
let countingDone = false;

const saveTour = () => setJSON("tour", tour);
const inTour = (cx, cz) => tour && cx >= tour.c1x && cx <= tour.c2x && cz >= tour.c1z && cz <= tour.c2z;

function buildTourList() {
  const { c1x, c1z, c2x, c2z } = tour;
  const sx = Math.min(c2x, Math.max(c1x, tour.scx)), sz = Math.min(c2z, Math.max(c1z, tour.scz));
  const out = new Int32Array(tour.total * 2);
  let n = 0;
  const push = (x, z) => { if (x >= c1x && x <= c2x && z >= c1z && z <= c2z) { out[n++] = x; out[n++] = z; } };
  push(sx, sz);
  const maxR = Math.max(sx - c1x, c2x - sx, sz - c1z, c2z - sz);
  for (let r = 1; r <= maxR; r++) {
    for (let x = sx - r; x < sx + r; x++) push(x, sz - r);
    for (let z = sz - r; z < sz + r; z++) push(sx + r, z);
    for (let x = sx + r; x > sx - r; x--) push(x, sz + r);
    for (let z = sz + r; z > sz - r; z--) push(sx - r, z);
  }
  tourList = out;
}
const listLen = () => (tourList ? tourList.length >> 1 : 0);

function cmd(src, c) {
  try {
    return src.runCommand(c);
  } catch {
    return undefined;
  }
}

function safeMode(pl) {
  try {
    return String(pl.getGameMode()).toLowerCase();
  } catch {
    return "creative";
  }
}

const tickName = (i) => `bkk_t${i}`;
const loaderR = (L) => (L.kind === "player" ? Math.max(1, cfg.spacing / 2) : 1); // รัศมีพื้นที่โหลด (หน่วย: ส่วน)

function startTour(c1x, c1z, c2x, c2z, scx, scz, label) {
  stopLoaders(false);
  tour = { c1x, c1z, c2x, c2z, scx, scz, total: (c2x - c1x + 1) * (c2z - c1z + 1), done: 0, ptr: 0, on: true, label, modes: {}, out: {} };
  buildTourList();
  skipped.clear();
  failCount.clear();
  saveTour();
  countDone();
}

// นับส่วนที่เสร็จแล้วทั้งหมดในพื้นที่ (ทำเป็นงานเบื้องหลัง ไม่ให้เกมค้าง)
function countDone() {
  countingDone = true;
  system.runJob(
    (function* () {
      let d = 0;
      const n = listLen();
      for (let i = 0; i < n; i++) {
        if (isDone(tourList[2 * i], tourList[2 * i + 1])) d++;
        if (i % 500 === 499) yield;
      }
      tour.done = d;
      countingDone = false;
      saveTour();
    })()
  );
}

// ผู้เล่นคนนี้เป็นผู้ช่วยหรือไม่
const helping = (pl) => tour?.on && !tour.out?.[pl.id];

function addPlayerLoader(pl) {
  if (!tour.modes[pl.id]) tour.modes[pl.id] = safeMode(pl);
  cmd(pl, "gamemode spectator @s");
  loaders.set(pl.id, { id: pl.id, kind: "player", name: pl.name, cell: null, st: { phase: "idle", n: 0, total: 0 }, since: 0, building: false });
  saveTour();
}

function releasePlayer(pl, id) {
  const L = loaders.get(id);
  if (L) releaseCell(L);
  loaders.delete(id);
  if (pl) {
    cmd(pl, `gamemode ${tour?.modes?.[id] || "creative"} @s`);
    pl.teleport({ x: O.x + 24.5, y: O.y + 0.1, z: O.z + 0.5 });
  }
}

function releaseCell(L) {
  if (L.cell) {
    if (claimed.get(L.cell.k) === L.id) claimed.delete(L.cell.k);
    if (L.kind === "tick") cmd(overworld(), `tickingarea remove ${L.name}`);
  }
  L.cell = null;
  L.building = false;
}

function stopLoaders(restore = true) {
  for (const L of [...loaders.values()]) {
    if (L.kind === "tick") releaseCell(L);
  }
  for (let i = 0; i < 10; i++) cmd(overworld(), `tickingarea remove ${tickName(i)}`);
  if (restore) {
    for (const pl of playersHere()) if (loaders.has(pl.id)) releasePlayer(pl, pl.id);
  }
  loaders.clear();
  claimed.clear();
  runningJobs = 0;
}

// หาส่วนถัดไปให้ตัวโหลด L: ส่วนที่ยังไม่เสร็จ ไม่มีใครจอง และห่างจากพื้นที่โหลดของคนอื่นพอ
function pickCell(L) {
  const n = listLen();
  while (tour.ptr < n && isDone(tourList[2 * tour.ptr], tourList[2 * tour.ptr + 1])) tour.ptr++;
  const others = [];
  for (const o of loaders.values()) if (o !== L && o.cell) others.push([o.cell.cx, o.cell.cz, loaderR(o)]);
  // ผู้เล่นที่ไม่ได้ช่วย ก็ทำให้พื้นที่รอบตัวโหลดอยู่แล้ว
  for (const pl of playersHere()) {
    if (loaders.has(pl.id)) continue;
    others.push([Math.floor((pl.location.x - O.x) / CELL), Math.floor((pl.location.z - O.z) / CELL), Math.max(1, cfg.spacing / 2)]);
  }
  const myR = loaderR(L);
  let best = null, bestSlack = -Infinity, scanned = 0;
  for (let i = tour.ptr; i < n && scanned < 4000; i++) {
    const cx = tourList[2 * i], cz = tourList[2 * i + 1];
    const k = cx + "," + cz;
    if (claimed.has(k) || skipped.has(k) || isDone(cx, cz)) continue;
    scanned++;
    let slack = Infinity;
    for (const [ox, oz, r] of others) slack = Math.min(slack, Math.max(Math.abs(ox - cx), Math.abs(oz - cz)) - (myR + r));
    if (slack >= 0) return { cx, cz, k };
    if (slack > bestSlack) { bestSlack = slack; best = { cx, cz, k }; }
  }
  return best; // ถ้าแยกพื้นที่ไม่ได้ (พื้นที่เล็ก/คนเยอะ) เอาที่ห่างที่สุด
}

function hoverPos(cell, low) {
  return { x: O.x + cell.cx * CELL + 32.5, y: O.y + (low ? 6 : 30), z: O.z + cell.cz * CELL + 32.5 };
}

function assign(L) {
  const c = pickCell(L);
  if (!c) return false;
  L.cell = c;
  L.since = Date.now();
  L.low = false;
  L.st = { phase: "load", n: 0, total: 0 };
  claimed.set(c.k, L.id);
  if (L.kind === "tick") {
    const x1 = O.x + c.cx * CELL, z1 = O.z + c.cz * CELL;
    const r = cmd(overworld(), `tickingarea add ${x1} ${O.y} ${z1} ${x1 + CELL - 1} ${O.y} ${z1 + CELL - 1} ${L.name} true`);
    if (r === undefined || r.successCount === 0) {
      // เพิ่มชั้งไม่ได้ (เช่นชั้งเต็ม 10 อันแล้ว) → ปิดชั้งนี้
      claimed.delete(c.k);
      L.cell = null;
      L.disabled = true;
      lastError = `เพิ่มชั้ง ${L.name} ไม่ได้ (tickingarea เต็ม?)`;
      return false;
    }
  } else {
    const pl = playersHere().find((p) => p.id === L.id);
    if (pl) pl.teleport(hoverPos(c, false));
  }
  return true;
}

function buildLoaderCell(L) {
  const it = { ...L.cell, tries: 0 };
  L.building = true;
  runningJobs++;
  L.st.phase = "gen";
  system.runJob(
    (function* () {
      let ok = false;
      try {
        yield* cellJob(it, L.st);
        ok = true;
      } catch (e) {
        if (String(e.message) !== "unloaded") {
          lastError = String(e).slice(0, 160);
          console.warn(`[bkk] cell ${it.k}: ${e}`);
        }
      } finally {
        runningJobs--;
        L.building = false;
        if (ok) {
          if (inTour(it.cx, it.cz)) tour.done++;
        } else {
          const f = (failCount.get(it.k) || 0) + 1;
          failCount.set(it.k, f);
          if (f >= 3) skipped.add(it.k);
        }
        // ลบชั้ง แล้วรอบถัดไปจะเพิ่มชั้งที่ส่วนใหม่
        if (L.cell && L.cell.k === it.k) releaseCell(L);
      }
    })()
  );
}

let saveTick = 0;
function tourTick() {
  if (!tour?.on || !O) return;
  if (!tourList) buildTourList();
  const dim = overworld();
  const pls = playersHere();

  // ผู้เล่น: เข้าร่วมอัตโนมัติ / ออกจากเกม
  for (const pl of pls) if (helping(pl) && !loaders.has(pl.id)) addPlayerLoader(pl);
  for (const L of [...loaders.values()]) {
    if (L.kind !== "player") continue;
    const pl = pls.find((p) => p.id === L.id);
    if (!pl || !helping(pl)) {
      if (!pl) { releaseCell(L); loaders.delete(L.id); } else releasePlayer(pl, L.id);
    }
  }
  // ชั้งโหลด
  for (let i = 0; i < 10; i++) {
    const id = "t" + i;
    if (i < cfg.slots && !loaders.has(id)) loaders.set(id, { id, kind: "tick", name: tickName(i), cell: null, st: { phase: "idle", n: 0, total: 0 } });
    if (i >= cfg.slots && loaders.has(id)) { releaseCell(loaders.get(id)); loaders.delete(id); }
  }

  for (const L of loaders.values()) {
    if (L.disabled) continue;
    if (L.cell && !L.building && isDone(L.cell.cx, L.cell.cz)) releaseCell(L);
    if (!L.cell) { assign(L); continue; }
    if (L.building) continue;
    const pl = L.kind === "player" ? pls.find((p) => p.id === L.id) : null;
    if (pl) {
      // ให้ลอยอยู่เหนือพื้นที่ของตัวเอง
      const h = hoverPos(L.cell, L.low), l = pl.location;
      if (Math.hypot(l.x - h.x, l.z - h.z) > 12 || Math.abs(l.y - h.y) > 20) pl.teleport(h);
    }
    if (cellLoaded(dim, L.cell.cx, L.cell.cz)) {
      L.st.phase = "ready";
      if (runningJobs < cfg.jobs) buildLoaderCell(L);
      continue;
    }
    L.st.phase = "load";
    const wait = Date.now() - L.since;
    if (pl && wait > 15000 && !L.low) { L.low = true; pl.teleport(hoverPos(L.cell, true)); }
    if (wait > 60000) {
      // โหลดไม่ขึ้นเกิน 1 นาที: ปล่อยส่วนนี้ ลองใหม่ทีหลัง (3 ครั้งแล้วข้าม)
      const k = L.cell.k;
      const f = (failCount.get(k) || 0) + 1;
      failCount.set(k, f);
      if (f >= 3) { skipped.add(k); world.sendMessage(`§c[กรุงเทพฯ] ส่วน ${k} โหลดไม่ขึ้น ข้ามไปก่อน (สร้างทีหลังได้ด้วย bkk:regen)`); }
      releaseCell(L);
    }
  }

  // จบ: ไม่มีส่วนเหลือให้จอง และไม่มีงานค้าง
  const busyAny = [...loaders.values()].some((L) => L.cell);
  if (!busyAny && !countingDone && !pickCell({ id: "_", kind: "tick" })) {
    if (skipped.size) {
      world.sendMessage(`§e[กรุงเทพฯ] เหลือ ${skipped.size} ส่วนที่โหลดไม่ขึ้น จะลองใหม่อีกรอบ`);
      skipped.clear();
      failCount.clear();
      tour.ptr = 0;
    } else finishTour();
  }
  if (++saveTick % 20 === 0) saveTour();
}

function finishTour() {
  stopLoaders(true);
  for (const pl of playersHere()) {
    try { pl.onScreenDisplay.setTitle("§aสร้างเสร็จแล้ว!", { subtitle: `§f${tour.total} ส่วน 100%`, fadeInDuration: 10, stayDuration: 100, fadeOutDuration: 20 }); } catch {}
  }
  world.sendMessage(`§a[กรุงเทพฯ] สร้างครบ ${tour.total} ส่วนแล้ว (เหลือ 0) — สำเร็จ!`);
  tour.done = tour.total;
  tour.on = false;
  tour.finished = true;
  saveTour();
}

function pauseTour() {
  if (!tour || !tour.on) return;
  stopLoaders(true);
  tour.on = false;
  saveTour();
}

function fmtTime(sec) {
  if (!isFinite(sec) || sec <= 0) return "";
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h} ชม. ${m} นาที` : m ? `${m} นาที` : `${Math.round(sec)} วินาที`;
}
const avgCellSec = () => (cellTimes.length ? cellTimes.reduce((a, b) => a + b, 0) / cellTimes.length / 1000 : 0);
// ความเร็วรวมจริง (ส่วน/วินาที) จากส่วนที่เสร็จใน 3 นาทีล่าสุด
function rate() {
  const now = Date.now();
  while (doneTimes.length && now - doneTimes[0] > 180000) doneTimes.shift();
  if (doneTimes.length < 2) return avgCellSec() ? 1 / avgCellSec() : 0;
  return doneTimes.length / Math.max(10, (now - doneTimes[0]) / 1000);
}

function placeOfCell(c) {
  const { place, d } = nearestPlace(c.cx * CELL + 32, c.cz * CELL + 32);
  return d < 600 ? place.name : `ใกล้${place.name}`;
}
function loaderLine(L) {
  const s = L.st || {};
  let what;
  if (!L.cell) what = L.disabled ? "§cใช้ไม่ได้" : "§7ว่าง";
  else if (L.building && s.phase === "fill") what = `§aสร้าง ${Math.floor((s.n / Math.max(1, s.total)) * 100)}%`;
  else if (L.building) what = "§aคำนวณ";
  else if (s.phase === "ready") what = "§eรอคิวสร้าง";
  else what = `§7โหลด ${Math.round((Date.now() - L.since) / 1000)} วิ`;
  return `${L.cell ? placeOfCell(L.cell) + " §8(" + L.cell.k + ")" : ""} ${what}`;
}

// ---------------- HUD (ข้อความเหนือหลอดเลเวล) ----------------
let lastRemain = -1;
function hud() {
  if (!O || !cfg.hud) return;
  let teamLines = "";
  if (tour?.on) {
    const ps = [...loaders.values()].filter((L) => L.kind === "player");
    const ts = [...loaders.values()].filter((L) => L.kind === "tick" && !L.disabled);
    teamLines = `§bผู้ช่วย ${ps.length} คน §7· §bชั้งโหลด ${ts.filter((L) => L.cell).length}/${ts.length}`;
    for (const L of ps.slice(0, 6)) teamLines += `\n§f${L.name}§7: ${loaderLine(L)}`;
    if (ps.length > 6) teamLines += `\n§7และอีก ${ps.length - 6} คน`;
    for (const L of ts) if (L.cell) teamLines += `\n§3ชั้ง ${L.name.slice(5)}§7: ${loaderLine(L)}`;
  }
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
    let st, s2 = "";
    if (tour?.on) {
      const remain = Math.max(0, tour.total - tour.done);
      const pct = ((tour.done / tour.total) * 100).toFixed(1);
      const rt = rate();
      st = countingDone ? "§e⏩ อัตโนมัติ: กำลังนับส่วนที่สร้างแล้ว..." : `§e⏩ อัตโนมัติ: เหลือ §f${remain} §eส่วน (${pct}%)` + (rt ? ` §7≈ ${fmtTime(remain / rt)}` : "");
      s2 = teamLines;
      if (tour.out?.[pl.id]) s2 += "\n§7(คุณไม่ได้ช่วยอยู่ พิมพ์ bkk:join เพื่อช่วย)";
    } else if (isOn()) {
      const remain = queue.size + (busy ? 1 : 0);
      st = remain ? `§eเหลือ §f${remain} §eส่วน` : "§a✔ รอบตัวสร้างเสร็จแล้ว (เหลือ 0)";
      if (remain === 0 && lastRemain > 0) pl.sendMessage("§a[กรุงเทพฯ] บริเวณรอบตัวสร้างเสร็จแล้ว!");
      if (status.phase === "wait" && status.waitK) s2 = `§7กำลังรอเกมโหลดพื้นที่... ${Math.round((Date.now() - status.waitSince) / 1000)} วิ`;
      else if (busy && status.phase === "fill") s2 = `§7กำลังวางบล็อก ${Math.floor((status.n / Math.max(1, status.total)) * 100)}%`;
    } else st = "§cหยุดสร้าง";
    if (lastError && (tour?.on || busy)) s2 += `\n§c${lastError}`;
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
    if (tour && !tour.modes) tour = undefined; // ข้อมูลจากเวอร์ชันเก่า
    ready = true;
    // ล้างชั้งที่ค้างจากรอบก่อน
    const d = overworld();
    for (let i = 0; i < 10; i++) cmd(d, `tickingarea remove ${tickName(i)}`);
    cmd(d, "tickingarea remove bkk_auto");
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
world.afterEvents.playerLeave?.subscribe((ev) => {
  const L = loaders.get(ev.playerId);
  if (L) { releaseCell(L); loaders.delete(ev.playerId); }
});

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
  "§ebkk:autostop §f= หยุด (เก็บความคืบหน้าไว้)  §ebkk:leave / bkk:join §f= เลิกช่วย / กลับมาช่วยโหลด",
  "§ebkk:slots <0-8> §f= จำนวนชั้งโหลด  §ebkk:jobs <1-4> §f= สร้างพร้อมกันกี่ส่วน  §ebkk:spacing <ส่วน> §f= ระยะห่างผู้ช่วย",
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
        if (tour.out) delete tour.out[pl.id];
        if (!tourList) buildTourList();
        saveTour();
        countDone();
        say(pl, `§aทำต่อ: เหลือ ${tour.total - tour.done} จาก ${tour.total} ส่วน`);
        break;
      }
      let cxm, czm, km, label;
      const num = (s) => (s !== undefined && !isNaN(parseFloat(s)) ? parseFloat(s) : undefined);
      if (!parts.length || parts[0] === "ทั้งหมด" || parts[0] === "all") {
        const [a, b, cc, d] = MAP_BB;
        const scx = Math.floor((pl.location.x - O.x) / CELL), scz = Math.floor((pl.location.z - O.z) / CELL);
        startTour(Math.floor(a / CELL), Math.floor(b / CELL), Math.floor(cc / CELL), Math.floor(d / CELL), scx, scz, "ทั้งแผนที่");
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
        startTour(Math.floor((cxm - r) / CELL), Math.floor((czm - r) / CELL), Math.floor((cxm + r) / CELL), Math.floor((czm + r) / CELL), Math.floor(cxm / CELL), Math.floor(czm / CELL), label);
      }
      world.sendMessage(`§a[กรุงเทพฯ] เริ่มสร้างอัตโนมัติ: ${tour.label} รวม ${tour.total} ส่วน — ใช้ชั้งโหลด ${cfg.slots} อัน และผู้เล่นทุกคนช่วยโหลดคนละพื้นที่ (ไม่อยากช่วยพิมพ์ bkk:leave)`);
      break;
    }
    case "autostop":
      pauseTour();
      say(pl, tour ? `§eหยุดแล้ว เหลือ ${tour.total - tour.done} ส่วน (พิมพ์ bkk:auto เพื่อทำต่อ)` : "§eไม่ได้อยู่ในโหมดอัตโนมัติ");
      break;
    case "leave":
      if (!pl || !tour) return;
      tour.out = tour.out || {};
      tour.out[pl.id] = true;
      if (loaders.has(pl.id)) releasePlayer(pl, pl.id);
      saveTour();
      say(pl, "§eคุณออกจากการช่วยโหลดแล้ว (พิมพ์ bkk:join เพื่อกลับมาช่วย)");
      break;
    case "join":
      if (!pl || !tour) return;
      if (tour.out) delete tour.out[pl.id];
      saveTour();
      say(pl, tour.on ? "§aคุณเข้าร่วมช่วยโหลดแล้ว จะถูกวาร์ปไปพื้นที่ของตัวเอง" : "§eยังไม่ได้เริ่มโหมดอัตโนมัติ (bkk:auto)");
      break;
    case "slots":
      cfg.slots = Math.max(0, Math.min(8, parseInt(arg) || 0));
      for (const L of loaders.values()) if (L.kind === "tick") L.disabled = false;
      say(pl, `§aใช้ชั้งโหลดพร้อมกัน ${cfg.slots} อัน`);
      break;
    case "jobs":
      cfg.jobs = Math.max(1, Math.min(4, parseInt(arg) || 2));
      say(pl, `§aสร้างพร้อมกัน ${cfg.jobs} ส่วน`);
      break;
    case "spacing":
      cfg.spacing = Math.max(2, Math.min(16, parseInt(arg) || 6));
      say(pl, `§aผู้ช่วยแต่ละคนห่างกันอย่างน้อย ${cfg.spacing} ส่วน (${cfg.spacing * CELL} บล็อก)`);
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
      say(pl, `§b[debug] origin=${JSON.stringify(O)} on=${isOn()} tour=${tour ? `${tour.on ? "on" : "off"} done=${tour.done}/${tour.total} ptr=${tour.ptr}` : "none"} งานสร้าง=${runningJobs}/${cfg.jobs}`);
      for (const L of loaders.values()) say(pl, `§b[debug] ${L.kind === "tick" ? "ชั้ง" : "ผู้เล่น"} ${L.name}: ${L.cell ? L.cell.k : "-"} ${L.st?.phase || ""} ${L.disabled ? "(ปิด)" : ""}`);
      say(pl, `§b[debug] โหมดเดินเอง: คิว=${queue.size} busy=${busy?.k || "-"} สร้างแล้วรอบนี้=${built} fillErrors=${fillErrors} ข้าม=${skipped.size}`);
      if (O) say(pl, `§b[debug] ตัวคุณอยู่ส่วน ${pcx},${pcz} โหลดแล้ว=${cellLoaded(dim, pcx, pcz)} สร้างแล้ว=${isDone(pcx, pcz)} โหมด=${pl ? safeMode(pl) : "-"}`);
      say(pl, `§b[debug] error ล่าสุด: ${lastError || "-"}`);
      break;
    }
    case "hud":
      cfg.hud = !cfg.hud;
      break;
    case "reset": {
      if (!pl) return;
      pauseTour();
      for (const id of world.getDynamicPropertyIds()) if (id.startsWith(P)) world.setDynamicProperty(id, undefined);
      O = undefined; tour = undefined; tourList = null; skipped.clear();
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
    else if (tour && tour.on) say(ev.player, `§b[กรุงเทพฯ] §fกำลังสร้างอัตโนมัติ เหลือ ${tour.total - tour.done} ส่วน — คุณจะช่วยโหลดพื้นที่ของตัวเอง (ไม่อยากช่วยพิมพ์ bkk:leave)`);
  }, 60);
});
