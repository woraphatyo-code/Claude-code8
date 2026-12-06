// กรุงเทพมหานคร 1:1 จากแผนที่จริง (OpenStreetMap) — สร้างเมืองอัตโนมัติรอบตัว / วาร์ปสร้างทั้งเมือง
// v2: ไม่ใช้ tickingarea แล้ว — ใช้ผู้เล่นทุกคนเป็นตัวโหลดพื้นที่ (คนละพื้นที่), ส่วนที่สร้างด้วยเวอร์ชันเก่าจะถูกแก้ใหม่อัตโนมัติ,
//     ป้ายมีข้อความจริง, ไฟจราจรเปลี่ยนสีตามรอบ, ลิฟต์ (ยืนบนพื้นลิฟต์ กระโดด=ขึ้น ย่อตัว=ลง)
import * as mc from "@minecraft/server";
// enum ที่อาจไม่มีในบางเวอร์ชันของเกม: เข้าผ่าน namespace (ถ้าไม่มีจะไม่ทำให้สคริปต์ทั้งตัวโหลดไม่ขึ้น)
const { world, system, BlockPermutation, BlockVolume } = mc;
const SignSide = mc.SignSide || { Front: "Front", Back: "Back" };
const DyeColor = mc.DyeColor || {};
const GameMode = mc.GameMode || {};
import { genCell, CELL, GEN_VERSION, signalLayout, SIG_Y, SIG_ON, SIG_OFF, PED } from "./gen2.js";
import { FALLBACK, blockKey } from "./blocks.js";
import { PREBUILT } from "./prebuilt.js";
import { findPlace, nearestPlace, PLACE_M, toLL, MAP_BB } from "./map.js";
import { tileFeatures, featuresIn, roadNameAt } from "./osm.js";
import { K, ENUMS, TILE } from "./osm_format.js";
import { LIFT_BLOCK } from "./bldg.js";
import { hash } from "./builder.js";

const P = "bkk:";
const VERSION = "2.0.0";
const cfg = {
  radius: 2, // จำนวนส่วน (64 บล็อก) รอบตัวผู้เล่นที่จะสร้างในโหมดเดินเอง
  opsPerYield: 8,
  hud: true,
  jobs: 2, // จำนวนส่วนที่สร้างพร้อมกันในโหมดอัตโนมัติ
  spacing: 6, // ระยะห่างขั้นต่ำระหว่างผู้ช่วยแต่ละคน (หน่วย: ส่วน) ไม่ให้พื้นที่โหลดทับกัน
  signals: true,
  lifts: true,
};

// ---------------- สถานะที่บันทึกในโลก ----------------
const getJSON = (k) => {
  const s = world.getDynamicProperty(P + k);
  return typeof s === "string" ? JSON.parse(s) : undefined;
};
const setJSON = (k, v) => world.setDynamicProperty(P + k, v === undefined ? undefined : JSON.stringify(v));
let O; // จุดศูนย์กลาง (อนุสาวรีย์ประชาธิปไตย) — โหลดหลังโลกพร้อม
let ready = false;
const isOn = () => world.getDynamicProperty(P + "on") === true;
const setOn = (v) => world.setDynamicProperty(P + "on", v);
const cellKey = (cx, cz) => `${P}c:${cx},${cz}`;

// เวอร์ชันของตัวสร้างที่ใช้สร้างแต่ละส่วน: 0 = ยังไม่สร้าง, 1 = เวอร์ชันเก่า (1.x), GEN_VERSION = ปัจจุบัน
const inPrebuilt = (cx, cz) =>
  !!PREBUILT && O && O.x === PREBUILT.origin.x && O.y === PREBUILT.origin.y && O.z === PREBUILT.origin.z &&
  cx >= PREBUILT.cx1 && cx <= PREBUILT.cx2 && cz >= PREBUILT.cz1 && cz <= PREBUILT.cz2;
function cellVer(cx, cz) {
  const v = world.getDynamicProperty(cellKey(cx, cz));
  if (typeof v === "number") return v;
  if (v === true) return 1;
  if (v === false) return 0;
  return inPrebuilt(cx, cz) ? PREBUILT.ver || 1 : 0;
}
const isDone = (cx, cz) => cellVer(cx, cz) === GEN_VERSION;
const isOld = (cx, cz) => {
  const v = cellVer(cx, cz);
  return v > 0 && v !== GEN_VERSION;
};
const markDone = (cx, cz) => world.setDynamicProperty(cellKey(cx, cz), GEN_VERSION);
const markRegen = (cx, cz) => world.setDynamicProperty(cellKey(cx, cz), 0);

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

// ---------------- ทั่วไป ----------------
const overworld = () => world.getDimension("overworld");
const T = () => system.currentTick;
const spawnedAt = new Map(); // id -> tick ที่เข้าเกม (รอให้โหลดตัวเสร็จก่อนค่อยใช้)
function playersHere() {
  const out = [];
  let ow;
  try { ow = overworld().id; } catch { return out; }
  for (const p of world.getAllPlayers()) {
    try {
      if (!p || p.isValid === false) continue;
      if (p.dimension.id !== ow) continue;
      const s = spawnedAt.get(p.id);
      if (s !== undefined && T() - s < 100) continue; // เพิ่งเข้า: รอ 5 วินาที
      void p.location.x;
      out.push(p);
    } catch {}
  }
  return out;
}
let lastError = "";
const note = (e, where) => {
  lastError = `${where}: ${String(e && (e.message || e)).slice(0, 140)}`;
};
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
function setMode(pl, mode) {
  try {
    const gm = Object.values(GameMode).find((v) => String(v).toLowerCase() === mode);
    if (gm !== undefined) { pl.setGameMode(gm); return; }
  } catch {}
  cmd(pl, `gamemode ${mode} @s`);
}
function tp(pl, pos) {
  try {
    pl.teleport(pos, { dimension: overworld() });
    return true;
  } catch (e) {
    note(e, "teleport");
    return false;
  }
}
const cellOf = (pl) => [Math.floor((pl.location.x - O.x) / CELL), Math.floor((pl.location.z - O.z) / CELL)];

// โหลดพื้นที่แล้วหรือยัง (ลองอ่านบล็อกที่มุม + กลาง)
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
const isUnloadedErr = (e) => /nload|not loaded|LocationInUnloadedChunk/i.test(String(e && (e.name || "") + " " + (e.message || e)));

// ---------------- สร้าง 1 ส่วน ----------------
let built = 0;
let fillErrors = 0;
const cellTimes = [];
const doneTimes = [];
const signDye = (c) => {
  try {
    return Object.values(DyeColor).find((v) => String(v).toLowerCase() === c) ?? c;
  } catch {
    return c;
  }
};

// st = ตัวเก็บความคืบหน้า (แสดงบนจอ) / canWait = รอให้พื้นที่โหลดเมื่อเจอส่วนที่ยังไม่โหลดได้นานแค่ไหน (วินาที)
function* cellJob(it, st, canWait = 30) {
  const t0 = Date.now();
  const dim = overworld();
  const hr = dim.heightRange;
  const g = genCell(it.cx, it.cz, hr.min + 1 - O.y, hr.max - 1 - O.y);
  let r;
  Object.assign(st, { phase: "gen", n: 0, total: 0, stall: 0 });
  while (!(r = g.next()).done) yield;
  const B = r.value;
  const ops = B.ops;
  Object.assign(st, { phase: "fill", total: ops.length + (B.signs ? B.signs.length : 0) });
  let n = 0;
  for (const [ax, ay, az, bx, by, bz, b] of ops) {
    const p = perm(b);
    if (p) {
      let since = 0;
      for (;;) {
        try {
          dim.fillBlocks(new BlockVolume({ x: O.x + ax, y: O.y + ay, z: O.z + az }, { x: O.x + bx, y: O.y + by, z: O.z + bz }), p);
          break;
        } catch (e) {
          if (!isUnloadedErr(e)) {
            fillErrors++;
            note(e, "fill");
            break;
          }
          // พื้นที่ยังไม่โหลด (หรือหลุดโหลด): รอแล้วลองช่องเดิมซ้ำ ไม่ทิ้งงานทั้งส่วน
          if (!since) since = Date.now();
          st.stall = Date.now() - since;
          if (st.stall > canWait * 1000) throw new Error("unloaded");
          yield;
        }
      }
      st.stall = 0;
    }
    st.n = ++n;
    if (n % cfg.opsPerYield === 0) yield;
  }
  // เขียนข้อความลงป้าย
  for (const s of B.signs || []) {
    try {
      const blk = dim.getBlock({ x: O.x + s.x, y: O.y + s.y, z: O.z + s.z });
      const c = blk && blk.getComponent("minecraft:sign");
      if (c) {
        c.setText(s.text, SignSide.Front);
        if (s.back) c.setText(s.back, SignSide.Back);
        if (s.color) {
          c.setTextDyeColor(signDye(s.color), SignSide.Front);
          if (s.back) c.setTextDyeColor(signDye(s.color), SignSide.Back);
        }
        c.setWaxed(true);
      }
    } catch (e) {
      note(e, "sign");
    }
    st.n = ++n;
    if (n % 8 === 0) yield;
  }
  markDone(it.cx, it.cz);
  fix.cells.delete(it.cx + "," + it.cz);
  st.phase = "done";
  built++;
  cellTimes.push(Date.now() - t0);
  if (cellTimes.length > 40) cellTimes.shift();
  doneTimes.push(Date.now());
}

// ================================================================
//   โหมดเดินเอง (bkk:start): สร้างรอบตัวทุกคนที่อยู่ในโลก
// ================================================================
const queue = new Map(); // key -> {cx,cz,k,tries}
let busy = null;
const status = { phase: "idle", k: "", n: 0, total: 0, stall: 0, waitK: "", waitSince: 0 };

function enqueue(cx, cz) {
  const k = cx + "," + cz;
  if (!queue.has(k) && !isDone(cx, cz) && (!busy || busy.k !== k) && !claimed.has(k)) queue.set(k, { cx, cz, k, tries: 0 });
}
function enqueueAround() {
  if (!O || !isOn() || autoActive()) return;
  for (const pl of playersHere()) {
    const [pcx, pcz] = cellOf(pl);
    for (let dz = -cfg.radius; dz <= cfg.radius; dz++) for (let dx = -cfg.radius; dx <= cfg.radius; dx++) enqueue(pcx + dx, pcz + dz);
  }
}
function candidates() {
  const pls = playersHere();
  const out = [];
  for (const it of queue.values()) {
    const wx = O.x + it.cx * CELL + 32, wz = O.z + it.cz * CELL + 32;
    let d = Infinity;
    for (const p of pls) d = Math.min(d, Math.hypot(p.location.x - wx, p.location.z - wz));
    if (d > (cfg.radius + 1.5) * CELL) {
      queue.delete(it.k); // ผู้เล่นเดินไปไกลแล้ว
      continue;
    }
    // ส่วนเก่า (เวอร์ชันก่อน) ใกล้ตัว ทำก่อน
    if (isOld(it.cx, it.cz)) d -= CELL;
    out.push([d, it]);
  }
  return out.sort((a, b) => a[0] - b[0]).map((e) => e[1]);
}
function startNext() {
  if (busy || !O || !isOn() || autoActive()) return;
  const list = candidates();
  if (!list.length) return;
  const dim = overworld();
  // เลือกส่วนที่ใกล้ที่สุดที่เกมโหลดแล้ว (ส่วนไกลที่ยังไม่โหลดรอไว้ก่อน)
  let it = null;
  for (let i = 0; i < Math.min(8, list.length) && !it; i++) if (cellLoaded(dim, list[i].cx, list[i].cz)) it = list[i];
  if (!it) {
    if (status.waitK !== list[0].k) { status.waitK = list[0].k; status.waitSince = Date.now(); }
    status.phase = "wait";
    return;
  }
  status.waitK = "";
  queue.delete(it.k);
  busy = it;
  status.k = it.k;
  system.runJob(
    (function* () {
      try {
        yield* cellJob(it, status, 8);
      } catch (e) {
        if (String(e && e.message) !== "unloaded") {
          note(e, "cell " + it.k);
          console.warn(`[bkk] cell ${it.k}: ${e}`);
        }
        status.phase = "idle";
        it.tries++;
        if (it.tries < 20) queue.set(it.k, it);
      } finally {
        busy = null;
      }
    })()
  );
}

// ================================================================
//   โหมดอัตโนมัติ: ผู้เล่นทุกคนเป็น "ตัวโหลด" — วาร์ปไปส่วนของตัวเอง สร้างเสร็จแล้วไปส่วนถัดไป
//   (ไม่ใช้ tickingarea แล้ว) + แก้ส่วนที่สร้างด้วยเวอร์ชันเก่าก่อนเสมอ
// ================================================================
let tour; // {c1x,c1z,c2x,c2z, scx,scz, total, done, ptr, on, label, modes, out, homes}
let tourList = null;
const fix = { cells: new Map(), total: 0, on: false, scanning: false, announced: false };
const loaders = new Map(); // playerId -> {id,name,cell,st,since,building,nudges}
const claimed = new Map(); // "cx,cz" -> playerId
const later = new Set(); // ส่วนที่โหลดไม่ขึ้นหลายครั้ง (ทำทีหลัง)
const failCount = new Map();
let runningJobs = 0;
let countingDone = false;

const saveTour = () => { try { setJSON("tour", tour); } catch (e) { note(e, "save"); } };
const inTour = (cx, cz) => tour && cx >= tour.c1x && cx <= tour.c2x && cz >= tour.c1z && cz <= tour.c2z;
const autoActive = () => !!O && ((fix.on && fix.cells.size > 0) || !!tour?.on);
const optedOut = (pl) => !!(tour?.out?.[pl.id]) || !!(fix.out && fix.out[pl.id]);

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

function startTour(c1x, c1z, c2x, c2z, scx, scz, label) {
  tour = { c1x, c1z, c2x, c2z, scx, scz, total: (c2x - c1x + 1) * (c2z - c1z + 1), done: 0, ptr: 0, on: true, label, modes: tour?.modes || {}, out: {}, homes: tour?.homes || {} };
  buildTourList();
  later.clear();
  failCount.clear();
  saveTour();
  countDone();
}
function countDone() {
  countingDone = true;
  system.runJob(
    (function* () {
      let d = 0;
      const n = listLen();
      for (let i = 0; i < n; i++) {
        if (isDone(tourList[2 * i], tourList[2 * i + 1])) d++;
        if (i % 400 === 399) yield;
      }
      if (tour) tour.done = d;
      countingDone = false;
      saveTour();
    })()
  );
}

// หาส่วนที่สร้างด้วยเวอร์ชันเก่า (ทำตอนโหลดโลก) → แก้ให้ทันที
function scanOld(auto) {
  if (fix.scanning || !O) return;
  fix.scanning = true;
  system.runJob(
    (function* () {
      const cells = new Map();
      try {
        const ids = world.getDynamicPropertyIds();
        for (let i = 0; i < ids.length; i++) {
          const id = ids[i];
          if (id.startsWith(P + "c:")) {
            const [cx, cz] = id.slice(P.length + 2).split(",").map(Number);
            if (isOld(cx, cz)) cells.set(cx + "," + cz, { cx, cz, k: cx + "," + cz });
          }
          if (i % 300 === 299) yield;
        }
        if (inPrebuilt(PREBUILT?.cx1, PREBUILT?.cz1)) {
          let i = 0;
          for (let cz = PREBUILT.cz1; cz <= PREBUILT.cz2; cz++) for (let cx = PREBUILT.cx1; cx <= PREBUILT.cx2; cx++) {
            if (isOld(cx, cz)) cells.set(cx + "," + cz, { cx, cz, k: cx + "," + cz });
            if (++i % 300 === 0) yield;
          }
        }
      } catch (e) {
        note(e, "scan");
      }
      fix.cells = cells;
      fix.total = cells.size;
      fix.scanning = false;
      if (cells.size && auto && world.getDynamicProperty(P + "fixoff") !== true) {
        fix.on = true;
        fix.out = {};
        world.sendMessage(`§e[กรุงเทพฯ ${VERSION}] พบ §f${cells.size} §eส่วนที่สร้างด้วยเวอร์ชันเก่า — §aกำลังกลับไปแก้เป็นแบบใหม่ทันที§e (ผู้เล่นทุกคนช่วยโหลด · พักด้วย bkk:fixstop)`);
      }
    })()
  );
}

function addLoader(pl) {
  const st = tour || (tour = { on: false, modes: {}, homes: {}, out: {}, total: 0, done: 0, ptr: 0 });
  if (!st.modes) st.modes = {};
  if (!st.homes) st.homes = {};
  if (!st.modes[pl.id]) st.modes[pl.id] = safeMode(pl);
  if (!st.homes[pl.id]) { const l = pl.location; st.homes[pl.id] = { x: l.x, y: l.y, z: l.z }; }
  setMode(pl, "spectator");
  loaders.set(pl.id, { id: pl.id, name: pl.name, cell: null, st: { phase: "idle", n: 0, total: 0 }, since: 0, building: false, nudges: 0 });
  saveTour();
}
function releaseCell(L) {
  if (L.cell && claimed.get(L.cell.k) === L.id) claimed.delete(L.cell.k);
  L.cell = null;
}
// คืนผู้เล่นกลับโหมดเดิม + ที่เดิม
function releasePlayer(pl, id) {
  const L = loaders.get(id);
  if (L && !L.building) releaseCell(L);
  loaders.delete(id);
  if (!pl) return;
  setMode(pl, tour?.modes?.[id] || "creative");
  const h = tour?.homes?.[id];
  tp(pl, h ? { x: h.x, y: h.y + 0.1, z: h.z } : { x: O.x + 24.5, y: O.y + 0.1, z: O.z + 0.5 });
  if (tour?.modes) delete tour.modes[id];
  if (tour?.homes) delete tour.homes[id];
}
function stopAuto() {
  const pls = world.getAllPlayers();
  for (const id of [...loaders.keys()]) releasePlayer(pls.find((p) => p.id === id), id);
  loaders.clear();
  claimed.clear();
  saveTour();
}

const loaderR = () => Math.max(1, cfg.spacing / 2);
function slackOf(cx, cz, others, myR) {
  let slack = Infinity;
  for (const [ox, oz, r] of others) slack = Math.min(slack, Math.max(Math.abs(ox - cx), Math.abs(oz - cz)) - (myR + r));
  return slack;
}
// หาส่วนถัดไปให้ผู้ช่วย L: ส่วนเก่า (ต้องแก้) ก่อน → แล้วค่อยส่วนในพื้นที่ทัวร์ / ห่างจากคนอื่นพอ
function pickCell(L, pls) {
  const others = [];
  for (const o of loaders.values()) if (o !== L && o.cell) others.push([o.cell.cx, o.cell.cz, loaderR()]);
  for (const pl of pls) {
    if (loaders.has(pl.id)) continue;
    const [x, z] = cellOf(pl);
    others.push([x, z, loaderR()]);
  }
  const myR = loaderR();
  const me = pls.find((p) => p.id === L.id);
  const [mx, mz] = L.last || (me ? cellOf(me) : [0, 0]);
  let best = null, bestScore = -Infinity;
  const consider = (c, order) => {
    if (claimed.has(c.k) || later.has(c.k)) return false;
    const slack = slackOf(c.cx, c.cz, others, myR);
    if (slack >= 0 && order !== undefined) { best = c; bestScore = Infinity; return true; }
    const score = Math.min(slack, 0) * 1000 - (order ?? Math.hypot(c.cx - mx, c.cz - mz));
    if (score > bestScore) { bestScore = score; best = c; }
    return false;
  };
  if (fix.on && fix.cells.size) {
    // ส่วนเก่า: ใกล้ตัวที่สุดที่ไม่ชนพื้นที่ของคนอื่น
    let n = 0;
    for (const c of fix.cells.values()) {
      if (claimed.has(c.k) || later.has(c.k)) continue;
      const slack = slackOf(c.cx, c.cz, others, myR);
      const score = Math.min(slack, 0) * 1000 - Math.hypot(c.cx - mx, c.cz - mz);
      if (score > bestScore) { bestScore = score; best = c; }
      if (++n > 3000) break;
    }
    if (best) return best;
  }
  if (tour?.on) {
    const n = listLen();
    while (tour.ptr < n && isDone(tourList[2 * tour.ptr], tourList[2 * tour.ptr + 1])) tour.ptr++;
    let scanned = 0;
    for (let i = tour.ptr; i < n && scanned < 3000; i++) {
      const cx = tourList[2 * i], cz = tourList[2 * i + 1];
      const k = cx + "," + cz;
      if (claimed.has(k) || later.has(k) || isDone(cx, cz)) continue;
      scanned++;
      if (consider({ cx, cz, k }, i)) return best;
    }
  }
  return best;
}
const hoverPos = (cell, k) => {
  // ลอยเหนือกลางส่วน (สลับตำแหน่งเล็กน้อยเพื่อกระตุ้นให้เกมโหลด)
  const o = [[32, 32], [20, 20], [44, 44], [20, 44], [44, 20]][k % 5];
  return { x: O.x + cell.cx * CELL + o[0] + 0.5, y: O.y + (k % 2 ? 8 : 40), z: O.z + cell.cz * CELL + o[1] + 0.5 };
};

function assign(L, pl, pls) {
  const c = pickCell(L, pls);
  if (!c) return false;
  L.cell = c;
  L.since = Date.now();
  L.nudges = 0;
  L.st = { phase: "load", n: 0, total: 0, stall: 0 };
  claimed.set(c.k, L.id);
  tp(pl, hoverPos(c, 0));
  return true;
}

function buildLoaderCell(L) {
  const it = { ...L.cell, tries: 0 };
  L.building = true;
  runningJobs++;
  system.runJob(
    (function* () {
      let ok = false;
      try {
        yield* cellJob(it, L.st, 30);
        ok = true;
      } catch (e) {
        if (String(e && e.message) !== "unloaded") {
          note(e, "cell " + it.k);
          console.warn(`[bkk] cell ${it.k}: ${e}`);
        }
      } finally {
        runningJobs--;
        L.building = false;
        L.last = [it.cx, it.cz];
        if (ok) {
          if (inTour(it.cx, it.cz) && tour.on) tour.done++;
          failCount.delete(it.k);
        } else {
          const f = (failCount.get(it.k) || 0) + 1;
          failCount.set(it.k, f);
          if (f >= 3) later.add(it.k);
        }
        if (L.cell && L.cell.k === it.k) releaseCell(L);
      }
    })()
  );
}

let saveTick = 0;
function autoTick() {
  if (!O) return;
  const pls = playersHere();
  const active = autoActive();
  // ผู้เล่น: เข้าร่วมอัตโนมัติ / ออก / เลิกช่วย — แยก try ทีละคน (คนหนึ่งพังไม่ทำให้ทั้งระบบหยุด)
  for (const pl of pls) {
    try {
      if (active && !optedOut(pl) && !loaders.has(pl.id)) addLoader(pl);
    } catch (e) { note(e, "join " + pl.name); }
  }
  for (const L of [...loaders.values()]) {
    try {
      const pl = pls.find((p) => p.id === L.id);
      if (!pl) {
        if (!world.getAllPlayers().some((p) => p.id === L.id)) { if (!L.building) releaseCell(L); loaders.delete(L.id); }
        continue;
      }
      if (!active || optedOut(pl)) releasePlayer(pl, L.id);
    } catch (e) { note(e, "loader " + L.name); }
  }
  if (fix.on && fix.cells.size === 0 && !fix.scanning) {
    fix.on = false;
    world.sendMessage(`§a[กรุงเทพฯ] แก้ส่วนเก่าครบ ${fix.total} ส่วนแล้ว — ตอนนี้ทุกส่วนเป็นเวอร์ชัน ${VERSION}` + (tour?.on ? " · กำลังสร้างต่อ..." : ""));
  }
  if (!active) return;

  for (const L of loaders.values()) {
    try {
      const pl = pls.find((p) => p.id === L.id);
      if (!pl) continue;
      if (L.cell && !L.building && isDone(L.cell.cx, L.cell.cz)) releaseCell(L);
      if (!L.cell) { if (!L.building) assign(L, pl, pls); continue; }
      if (L.building) continue;
      // อยู่เหนือพื้นที่ของตัวเอง
      const h = hoverPos(L.cell, L.nudges), l = pl.location;
      if (Math.abs(l.x - h.x) > 24 || Math.abs(l.z - h.z) > 24 || Math.abs(l.y - h.y) > 40) tp(pl, h);
      const dim = overworld();
      const wait = Date.now() - L.since;
      if (cellLoaded(dim, L.cell.cx, L.cell.cz) || wait > 25000) {
        // โหลดแล้ว (หรือรอนาน: ลองสร้างเลย — ช่องไหนยังไม่โหลดจะรอซ้ำทีละช่อง)
        L.st.phase = "ready";
        if (runningJobs < Math.max(cfg.jobs, loaders.size)) buildLoaderCell(L);
        continue;
      }
      L.st.phase = "load";
      // ไม่โหลดสักที: ขยับตัวผู้เล่นเล็กน้อยทุก 6 วินาที ให้เกมส่งพื้นที่มา
      if (wait > 6000 * (L.nudges + 1)) { L.nudges++; tp(pl, hoverPos(L.cell, L.nudges)); }
      if (wait > 45000) {
        const k = L.cell.k;
        const f = (failCount.get(k) || 0) + 1;
        failCount.set(k, f);
        if (f >= 3) later.add(k);
        releaseCell(L);
      }
    } catch (e) {
      note(e, "auto " + L.name);
    }
  }

  // จบแต่ละโหมด
  const busyAny = [...loaders.values()].some((L) => L.cell || L.building);
  if (fix.on && !busyAny && fix.cells.size && [...fix.cells.keys()].every((k) => later.has(k))) {
    world.sendMessage(`§e[กรุงเทพฯ] เหลือ ${fix.cells.size} ส่วนเก่าที่โหลดไม่ขึ้น จะลองใหม่อีกรอบ`);
    later.clear();
    failCount.clear();
  }
  if (tour?.on && !(fix.on && fix.cells.size) && !busyAny && !countingDone && !pickCell({ id: "_" }, [])) {
    if (later.size) {
      world.sendMessage(`§e[กรุงเทพฯ] เหลือ ${later.size} ส่วนที่โหลดไม่ขึ้น จะลองใหม่อีกรอบ`);
      later.clear();
      failCount.clear();
      tour.ptr = 0;
    } else finishTour();
  }
  if (++saveTick % 20 === 0) saveTour();
}

function finishTour() {
  for (const pl of playersHere()) {
    try { pl.onScreenDisplay.setTitle("§aสร้างเสร็จแล้ว!", { subtitle: `§f${tour.total} ส่วน 100%`, fadeInDuration: 10, stayDuration: 100, fadeOutDuration: 20 }); } catch {}
  }
  world.sendMessage(`§a[กรุงเทพฯ] สร้างครบ ${tour.total} ส่วนแล้ว (เหลือ 0) — สำเร็จ!`);
  tour.done = tour.total;
  tour.on = false;
  tour.finished = true;
  stopAuto();
}
function pauseAll() {
  if (tour) tour.on = false;
  fix.on = false;
  stopAuto();
}

// ================================================================
//   ระบบเมือง: ไฟจราจรเปลี่ยนสี / ลิฟต์
// ================================================================
// ---- ไฟจราจร: รอบละ 44 วินาที (แกนหลักเขียว 18 เหลือง 3 แดง 23 / แกนรอง สลับกัน) ----
const CYC = 44;
function lightOf(group, t) {
  const p = ((t % CYC) + CYC) % CYC;
  if (group === 0) return p < 18 ? "green" : p < 21 ? "yellow" : "red";
  return p < 22 ? "red" : p < 40 ? "green" : p < 43 ? "yellow" : "red";
}
const sigTiles = new Map(); // "tx,tz" -> [{node x,z, off, heads}]
function signalsOfTile(tx, tz) {
  const k = tx + "," + tz;
  let v = sigTiles.get(k);
  if (v) return v;
  v = [];
  const x0 = tx * TILE, z0 = tz * TILE;
  for (const f of tileFeatures(tx, tz)) {
    if (f.k !== K.NODE || ENUMS.node[f.t] !== "traffic_signals") continue;
    const x = f.rings[0][0], z = f.rings[0][1];
    if (x < x0 || x >= x0 + TILE || z < z0 || z >= z0 + TILE) continue; // จุดที่อยู่ในช่องนี้เท่านั้น
    const roads = featuresIn(x - 8, z - 8, x + 8, z + 8).filter((r) => r.k === K.ROAD);
    v.push({ x, z, off: Math.floor(hash(x, z, 77) * CYC), heads: signalLayout(f, roads), st: {} });
  }
  sigTiles.set(k, v);
  if (sigTiles.size > 24) sigTiles.delete(sigTiles.keys().next().value);
  return v;
}
const sigPerm = {};
const sp = (id) => sigPerm[id] || (sigPerm[id] = BlockPermutation.resolve(id));
const SIG_IDS = new Set([SIG_OFF, SIG_ON.red, SIG_ON.yellow, SIG_ON.green]);
const PED_IDS = new Set([PED.stop, PED.walk]);
function setIf(dim, x, y, z, id, ok) {
  const b = dim.getBlock({ x: O.x + x, y: O.y + y, z: O.z + z });
  if (!b || !ok.has(b.typeId) || b.typeId === id) return;
  b.setPermutation(sp(id));
}
function signalsTick() {
  if (!O || !cfg.signals) return;
  const dim = overworld();
  const t = Math.floor(T() / 20);
  const doneCache = new Map();
  const seen = new Set();
  for (const pl of playersHere()) {
    const mx = pl.location.x - O.x, mz = pl.location.z - O.z;
    const R = 96;
    for (let tx = Math.floor((mx - R) / TILE); tx <= Math.floor((mx + R) / TILE); tx++)
      for (let tz = Math.floor((mz - R) / TILE); tz <= Math.floor((mz + R) / TILE); tz++) {
        for (const s of signalsOfTile(tx, tz)) {
          if (Math.abs(s.x - mx) > R || Math.abs(s.z - mz) > R) continue;
          const sk = s.x + "," + s.z;
          if (seen.has(sk)) continue;
          seen.add(sk);
          const ck = Math.floor(s.x / CELL) + "," + Math.floor(s.z / CELL);
          if (!doneCache.has(ck)) doneCache.set(ck, isDone(Math.floor(s.x / CELL), Math.floor(s.z / CELL)));
          if (!doneCache.get(ck)) continue;
          for (let hi = 0; hi < s.heads.length; hi++) {
            const h = s.heads[hi];
            const c = lightOf(h.group, t + s.off);
            if (s.st[hi] === c) continue;
            try {
              for (const col of ["red", "yellow", "green"]) setIf(dim, h.hx, SIG_Y[col], h.hz, col === c ? SIG_ON[col] : SIG_OFF, SIG_IDS);
              setIf(dim, h.px, PED.y, h.pz, c === "red" ? PED.walk : PED.stop, PED_IDS);
              s.st[hi] = c;
            } catch {
              // ยังไม่โหลด: ลองใหม่รอบหน้า
            }
          }
        }
      }
  }
}

// ---- ลิฟต์: ยืนบนพื้นลิฟต์ (lodestone) แล้ว กระโดด = ขึ้นชั้นถัดไป / ย่อตัว = ลงชั้นล่าง ----
const liftCD = new Map();
const onLift = new Map(); // playerId -> tick ล่าสุดที่ยืนบนลิฟต์
function jumping(pl) {
  try { if (pl.isJumping) return true; } catch {}
  try { if (pl.inputInfo && String(pl.inputInfo.getButtonState("Jump")).toLowerCase() === "pressed") return true; } catch {}
  try { return pl.getVelocity().y > 0.3; } catch { return false; }
}
function liftTick() {
  if (!O || !cfg.lifts) return;
  for (const pl of playersHere()) {
    try {
      const dim = pl.dimension;
      const l = pl.location;
      const bx = Math.floor(l.x), bz = Math.floor(l.z), by = Math.floor(l.y - 0.05); // บล็อกใต้เท้า
      const below = dim.getBlock({ x: bx, y: by, z: bz });
      if (!below || below.typeId !== LIFT_BLOCK) continue;
      onLift.set(pl.id, T());
      if (T() < (liftCD.get(pl.id) || 0)) continue;
      const up = jumping(pl), down = !up && pl.isSneaking;
      if (!up && !down) continue;
      for (let k = 2; k <= 200; k++) {
        const y = up ? by + k : by - k;
        let b;
        try { b = dim.getBlock({ x: bx, y, z: bz }); } catch { break; }
        if (!b) break;
        if (b.typeId !== LIFT_BLOCK) continue;
        const a1 = dim.getBlock({ x: bx, y: y + 1, z: bz }), a2 = dim.getBlock({ x: bx, y: y + 2, z: bz });
        if (!a1 || !a2 || !a1.isAir || !a2.isAir) continue;
        pl.teleport({ x: l.x, y: y + 1, z: l.z }, { dimension: dim, rotation: pl.getRotation() });
        liftCD.set(pl.id, T() + 12);
        try { pl.playSound("random.orb", { pitch: up ? 1.4 : 0.8 }); } catch {}
        try { pl.onScreenDisplay.setActionBar(`§d${up ? "▲ ขึ้น" : "▼ ลง"} ${Math.round(Math.abs(y - by) / 4) || 1} ชั้น §7(${y + 1 - O.y >= 0 ? "สูง " + (y + 1 - O.y) + " ม." : ""})`); } catch {}
        break;
      }
      liftCD.set(pl.id, Math.max(liftCD.get(pl.id) || 0, T() + 4));
    } catch {}
  }
}

// ================================================================
//   HUD (ข้อความเหนือหลอดเลเวล)
// ================================================================
function fmtTime(sec) {
  if (!isFinite(sec) || sec <= 0) return "";
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h} ชม. ${m} นาที` : m ? `${m} นาที` : `${Math.round(sec)} วินาที`;
}
const avgCellSec = () => (cellTimes.length ? cellTimes.reduce((a, b) => a + b, 0) / cellTimes.length / 1000 : 0);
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
  if (!L.cell) what = L.building ? "§aกำลังเก็บงาน" : "§7ว่าง";
  else if (L.building && s.phase === "fill") what = `§aสร้าง ${Math.floor((s.n / Math.max(1, s.total)) * 100)}%` + (s.stall > 1500 ? ` §e(รอโหลด ${Math.round(s.stall / 1000)} วิ)` : "");
  else if (L.building) what = "§aคำนวณ";
  else if (s.phase === "ready") what = "§eรอคิวสร้าง";
  else what = `§7รอเกมโหลดพื้นที่ ${Math.round((Date.now() - L.since) / 1000)} วิ`;
  return `${L.cell ? placeOfCell(L.cell) + " §8(" + L.cell.k + (fix.cells.has(L.cell.k) ? " แก้ของเก่า" : "") + ")" : ""} ${what}`;
}
let lastRemain = -1;
function hud() {
  if (!O || !cfg.hud) return;
  let team = "";
  if (autoActive()) {
    const ps = [...loaders.values()];
    team = `§bผู้ช่วยโหลด ${ps.length} คน §7· งานพร้อมกัน ${runningJobs}`;
    for (const L of ps.slice(0, 6)) team += `\n§f${L.name}§7: ${loaderLine(L)}`;
    if (ps.length > 6) team += `\n§7และอีก ${ps.length - 6} คน`;
  }
  for (const pl of playersHere()) {
    try {
      const mx = pl.location.x - O.x, mz = pl.location.z - O.z;
      const { place, d } = nearestPlace(mx, mz);
      const road = roadNameAt(mx, mz);
      const near = d < 400 ? place.name : `ใกล้${place.name} ${Math.round(d)} ม.`;
      let st, s2 = "";
      if (autoActive()) {
        const parts = [];
        if (fix.on && fix.cells.size) parts.push(`§6🔧 แก้ส่วนเก่า เหลือ §f${fix.cells.size}§6/${fix.total}`);
        if (tour?.on) {
          const remain = Math.max(0, tour.total - tour.done);
          const rt = rate();
          parts.push(countingDone ? "§e⏩ กำลังนับส่วนที่สร้างแล้ว..." : `§e⏩ ${tour.label}: เหลือ §f${remain} §eส่วน (${((tour.done / Math.max(1, tour.total)) * 100).toFixed(1)}%)` + (rt ? ` §7≈ ${fmtTime(remain / rt)}` : ""));
        }
        st = parts.join("\n");
        s2 = team;
        if (optedOut(pl)) s2 += "\n§7(คุณไม่ได้ช่วยโหลด · bkk:join เพื่อช่วย)";
      } else if (isOn()) {
        const remain = queue.size + (busy ? 1 : 0);
        st = remain ? `§eรอบตัวเหลือ §f${remain} §eส่วน` : "§a✔ รอบตัวสร้างเสร็จแล้ว";
        if (remain === 0 && lastRemain > 0) pl.sendMessage("§a[กรุงเทพฯ] บริเวณรอบตัวสร้างเสร็จแล้ว!");
        if (status.phase === "wait" && status.waitK) s2 = `§7รอเกมโหลดพื้นที่... ${Math.round((Date.now() - status.waitSince) / 1000)} วิ`;
        else if (busy && status.phase === "fill") s2 = `§7กำลังวางบล็อก ${Math.floor((status.n / Math.max(1, status.total)) * 100)}%` + (status.stall > 1500 ? " §e(รอโหลด)" : "");
      } else st = "§7หยุดสร้าง (bkk:start = สร้างรอบตัว · bkk:auto = อัตโนมัติ)";
      if (T() - (onLift.get(pl.id) || -99) < 25) s2 = "§d🛗 ลิฟต์: §fกระโดด = ขึ้น · ย่อตัว = ลง" + (s2 ? "\n" + s2 : "");
      if (lastError && (autoActive() || busy)) s2 += `\n§c${lastError}`;
      pl.onScreenDisplay.setActionBar(`§b${near}${road ? " §f· " + road : ""}\n${st}${s2 ? "\n" + s2 : ""}`);
    } catch {}
  }
  lastRemain = autoActive() ? -1 : queue.size + (busy ? 1 : 0);
}

// ================================================================
//   เริ่มต้น
// ================================================================
function init() {
  if (ready) return;
  try {
    O = getJSON("origin");
    if (!O && PREBUILT) {
      O = { ...PREBUILT.origin };
      setJSON("origin", O);
    }
    tour = getJSON("tour");
    if (tour && !tour.modes) tour = undefined; // ข้อมูลจากเวอร์ชันเก่ามาก
    ready = true;
    // เวอร์ชันก่อนใช้ tickingarea: ลบที่ค้างอยู่ในโลกให้หมด (เวอร์ชันนี้ไม่ใช้แล้ว)
    const d = overworld();
    for (let i = 0; i < 10; i++) cmd(d, `tickingarea remove bkk_t${i}`);
    cmd(d, "tickingarea remove bkk_auto");
    if (tour?.on) buildTourList();
    if (O) scanOld(true);
  } catch (e) {
    // โลกยังไม่พร้อม ลองใหม่รอบถัดไป
  }
}
world.afterEvents.worldLoad?.subscribe(() => init());
const safe = (f) => () => {
  try { f(); } catch (e) { note(e, "tick"); }
};
system.runInterval(safe(() => { init(); if (!ready) return; enqueueAround(); hud(); }), 20);
system.runInterval(safe(() => ready && autoTick()), 10);
system.runInterval(safe(() => ready && startNext()), 2);
system.runInterval(safe(() => ready && signalsTick()), 10);
system.runInterval(safe(() => ready && liftTick()), 2);
world.afterEvents.playerLeave?.subscribe((ev) => {
  const L = loaders.get(ev.playerId);
  if (L) { if (!L.building) releaseCell(L); loaders.delete(ev.playerId); }
  spawnedAt.delete(ev.playerId);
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
  tp(pl, { x: O.x + 24.5, y: O.y + 0.1, z: O.z + 0.5 });
  say(pl, "§aตั้งจุดศูนย์กลาง = อนุสาวรีย์ประชาธิปไตย ที่ตำแหน่งนี้แล้ว");
  return true;
}

const HELP = [
  `§b[กรุงเทพฯ 1:1 v${VERSION} · แผนที่จริง OpenStreetMap] คำสั่ง (/scriptevent ...)`,
  "§ebkk:auto §f= วาร์ปสร้างทั้งแผนที่อัตโนมัติ (ผู้เล่นทุกคนช่วยโหลดคนละพื้นที่) · §ebkk:auto 2 §f= 2 กม. รอบตัว · §ebkk:auto สยาม 1",
  "§ebkk:autostop §f= พัก (เก็บความคืบหน้า) · §ebkk:leave / bkk:join §f= เลิกช่วย / กลับมาช่วยโหลด",
  "§ebkk:fix §f= แก้ส่วนที่สร้างด้วยเวอร์ชันเก่าทั้งหมด · §ebkk:fixstop §f= พักการแก้",
  "§ebkk:start / bkk:stop §f= สร้างรอบตัวขณะเดินเอง / หยุด · §ebkk:radius <1-5> · §ebkk:jobs <1-6> · §ebkk:spacing <ส่วน>",
  "§ebkk:tp <ย่าน> §f= วาร์ป · §ebkk:regen [r] §f= สร้างใหม่รอบตัว · §ebkk:signals / bkk:lifts §f= เปิด/ปิดไฟจราจร/ลิฟต์ · §ebkk:where · bkk:hud · bkk:debug · bkk:reset",
  "§7ลิฟต์: ยืนบนพื้นลิฟต์ (บล็อกหินแม่เหล็ก) กระโดด = ขึ้น · ย่อตัว = ลง · สวิตช์ไฟ = คันโยกข้างประตูห้อง",
];

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (!ev.id.startsWith(P)) return;
  init();
  const c = ev.id.slice(P.length);
  const arg = (ev.message || "").trim();
  const pl = ev.sourceEntity && ev.sourceEntity.typeId === "minecraft:player" ? ev.sourceEntity : undefined;
  try {
    command(c, arg, pl);
  } catch (e) {
    note(e, "cmd " + c);
    say(pl, `§cคำสั่งผิดพลาด: ${lastError}`);
  }
});

function command(c, arg, pl) {
  switch (c) {
    case "start":
      if (!ensureOrigin(pl)) return say(pl, "§cต้องพิมพ์คำสั่งนี้โดยผู้เล่น");
      setOn(true);
      say(pl, "§aเริ่มสร้างรอบตัว เดินไปไหนเมืองจะสร้างตามไป (ส่วนเก่าใกล้ตัวจะถูกแก้ก่อน)");
      break;
    case "stop":
      setOn(false);
      queue.clear();
      say(pl, "§eหยุดสร้างรอบตัวแล้ว");
      break;
    case "auto": {
      if (!pl) return say(pl, "§cต้องพิมพ์คำสั่งนี้โดยผู้เล่น");
      ensureOrigin(pl);
      const parts = arg.split(/\s+/).filter(Boolean);
      if (!parts.length && tour && tour.total && !tour.finished) {
        tour.on = true;
        if (tour.out) delete tour.out[pl.id];
        if (!tourList) buildTourList();
        saveTour();
        countDone();
        say(pl, `§aทำต่อ: ${tour.label} เหลือ ${tour.total - tour.done} จาก ${tour.total} ส่วน`);
        break;
      }
      let cxm, czm, km, label;
      const num = (s) => (s !== undefined && !isNaN(parseFloat(s)) ? parseFloat(s) : undefined);
      if (!parts.length || parts[0] === "ทั้งหมด" || parts[0] === "all") {
        const [a, b, cc, d] = MAP_BB;
        const [scx, scz] = cellOf(pl);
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
      world.sendMessage(`§a[กรุงเทพฯ] เริ่มสร้างอัตโนมัติ: ${tour.label} รวม ${tour.total} ส่วน — ผู้เล่นทุกคนช่วยโหลดคนละพื้นที่ (ไม่อยากช่วยพิมพ์ bkk:leave)` + (fix.cells.size ? ` · แก้ส่วนเก่า ${fix.cells.size} ส่วนก่อน` : ""));
      break;
    }
    case "autostop":
    case "fixstop":
      if (c === "fixstop") world.setDynamicProperty(P + "fixoff", true);
      pauseAll();
      say(pl, `§eพักแล้ว` + (tour?.total ? ` · ทัวร์เหลือ ${tour.total - tour.done} ส่วน (bkk:auto ทำต่อ)` : "") + (fix.cells.size ? ` · ส่วนเก่ารอแก้ ${fix.cells.size} (bkk:fix)` : ""));
      break;
    case "fix":
      world.setDynamicProperty(P + "fixoff", undefined);
      if (!O) return say(pl, "§cยังไม่ได้เริ่ม");
      fix.on = true;
      fix.out = {};
      if (!fix.cells.size) { fix.scanning = false; scanOld(true); say(pl, "§aกำลังค้นหาส่วนที่สร้างด้วยเวอร์ชันเก่า..."); }
      else say(pl, `§aกำลังแก้ส่วนเก่า ${fix.cells.size} ส่วน`);
      break;
    case "leave":
      if (!pl) return;
      if (!tour) tour = { on: false, modes: {}, homes: {}, out: {}, total: 0, done: 0, ptr: 0 };
      tour.out = tour.out || {};
      tour.out[pl.id] = true;
      fix.out = fix.out || {};
      fix.out[pl.id] = true;
      if (loaders.has(pl.id)) releasePlayer(pl, pl.id);
      saveTour();
      say(pl, "§eคุณออกจากการช่วยโหลดแล้ว (พิมพ์ bkk:join เพื่อกลับมาช่วย)");
      break;
    case "join":
      if (!pl) return;
      if (tour?.out) delete tour.out[pl.id];
      if (fix.out) delete fix.out[pl.id];
      saveTour();
      say(pl, autoActive() ? "§aคุณเข้าร่วมช่วยโหลดแล้ว จะถูกวาร์ปไปพื้นที่ของตัวเอง" : "§eยังไม่ได้เริ่มโหมดอัตโนมัติ (bkk:auto)");
      break;
    case "jobs":
      cfg.jobs = Math.max(1, Math.min(6, parseInt(arg) || 2));
      say(pl, `§aสร้างพร้อมกันอย่างน้อย ${cfg.jobs} ส่วน (หรือเท่าจำนวนผู้ช่วย)`);
      break;
    case "spacing":
      cfg.spacing = Math.max(2, Math.min(16, parseInt(arg) || 6));
      say(pl, `§aผู้ช่วยแต่ละคนห่างกันอย่างน้อย ${cfg.spacing} ส่วน (${cfg.spacing * CELL} บล็อก)`);
      break;
    case "tp": {
      if (!O || !pl) return say(pl, "§cยังไม่ได้เริ่ม (/scriptevent bkk:start)");
      const p = findPlace(arg);
      if (!p) return say(pl, "§eสถานที่: §f" + PLACE_M.map((q) => q.name).join(", "));
      tp(pl, { x: O.x + p.x + 0.5, y: O.y + 1, z: O.z + p.z + 0.5 });
      say(pl, `§aวาร์ปไป ${p.name}`);
      break;
    }
    case "radius":
      cfg.radius = Math.max(1, Math.min(5, parseInt(arg) || 2));
      say(pl, `§aรัศมีการสร้าง = ${cfg.radius} ส่วน (${cfg.radius * CELL} บล็อก)`);
      break;
    case "regen": {
      if (!O || !pl) return;
      const n = Math.max(0, Math.min(3, parseInt(arg) || 0));
      const [pcx, pcz] = cellOf(pl);
      for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
        markRegen(pcx + dx, pcz + dz);
        enqueue(pcx + dx, pcz + dz);
      }
      setOn(true);
      say(pl, `§aจะสร้างใหม่ ${(2 * n + 1) ** 2} ส่วน`);
      break;
    }
    case "signals":
      cfg.signals = !cfg.signals;
      say(pl, `§aไฟจราจรเปลี่ยนสี: ${cfg.signals ? "เปิด" : "ปิด"}`);
      break;
    case "lifts":
      cfg.lifts = !cfg.lifts;
      say(pl, `§aลิฟต์: ${cfg.lifts ? "เปิด" : "ปิด"}`);
      break;
    case "where": {
      if (!O || !pl) return;
      const mx = pl.location.x - O.x, mz = pl.location.z - O.z;
      const [la, lo] = toLL(mx, mz);
      const [cx, cz] = cellOf(pl);
      say(pl, `§bพิกัดจริง ${la.toFixed(5)}, ${lo.toFixed(5)} · ${roadNameAt(mx, mz) || "-"} · ห่างอนุสาวรีย์ฯ ${Math.round(Math.hypot(mx, mz))} ม. · ส่วน ${cx},${cz} (เวอร์ชัน ${cellVer(cx, cz) || "ยังไม่สร้าง"}) · ส่วนละ ~${(avgCellSec() || 0).toFixed(1)} วิ`);
      break;
    }
    case "debug": {
      const dim = overworld();
      say(pl, `§b[debug] v${VERSION} gen=${GEN_VERSION} origin=${JSON.stringify(O)} on=${isOn()} tour=${tour?.total ? `${tour.on ? "on" : "off"} ${tour.done}/${tour.total} ptr=${tour.ptr}` : "none"} fix=${fix.on ? "on" : "off"} ${fix.cells.size}/${fix.total}${fix.scanning ? " (กำลังค้น)" : ""} งาน=${runningJobs}`);
      for (const L of loaders.values()) say(pl, `§b[debug] ${L.name}: ${L.cell ? L.cell.k : "-"} ${L.st?.phase || ""} n=${L.st?.n || 0}/${L.st?.total || 0} stall=${L.st?.stall || 0} nudge=${L.nudges}`);
      say(pl, `§b[debug] เดินเอง: คิว=${queue.size} busy=${busy?.k || "-"} สร้างแล้ว=${built} fillErrors=${fillErrors} ทีหลัง=${later.size} ผู้เล่น=${playersHere().length}/${world.getAllPlayers().length}`);
      if (O && pl) {
        const [pcx, pcz] = cellOf(pl);
        say(pl, `§b[debug] ตัวคุณ: ส่วน ${pcx},${pcz} โหลดแล้ว=${cellLoaded(dim, pcx, pcz)} เวอร์ชัน=${cellVer(pcx, pcz)} โหมด=${safeMode(pl)}`);
      }
      say(pl, `§b[debug] error ล่าสุด: ${lastError || "-"}`);
      break;
    }
    case "hud":
      cfg.hud = !cfg.hud;
      break;
    case "reset": {
      if (!pl) return;
      pauseAll();
      for (const id of world.getDynamicPropertyIds()) if (id.startsWith(P)) world.setDynamicProperty(id, undefined);
      O = undefined; tour = undefined; tourList = null; later.clear(); fix.cells.clear(); fix.total = 0;
      queue.clear();
      say(pl, "§eล้างข้อมูลแล้ว พิมพ์ bkk:start หรือ bkk:auto ที่จุดใหม่เพื่อเริ่มใหม่ (บล็อกที่สร้างไปแล้วยังอยู่)");
      break;
    }
    default:
      for (const l of HELP) say(pl, l);
  }
}

world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!ev.initialSpawn) return;
  spawnedAt.set(ev.player.id, T());
  init();
  system.runTimeout(() => {
    try {
      if (!O) say(ev.player, `§b[กรุงเทพฯ 1:1 v${VERSION}] §fยืนในโลกแบบราบ แล้วพิมพ์ §e/scriptevent bkk:auto §fเพื่อวาร์ปสร้างอัตโนมัติ หรือ §e/scriptevent bkk:help`);
      else if (autoActive()) say(ev.player, `§b[กรุงเทพฯ] §fกำลังสร้าง/แก้เมืองอัตโนมัติ — คุณจะช่วยโหลดพื้นที่ของตัวเอง (ไม่อยากช่วยพิมพ์ bkk:leave)`);
    } catch {}
  }, 60);
});
