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
const VERSION = "2.1.0";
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

// สถานะของแต่ละส่วน: 0 = ยังไม่สร้าง, -1 = เริ่มสร้างแล้วแต่ไม่เสร็จ (ต้องเก็บตก), 1 = เวอร์ชัน 1.x (สร้างใหม่),
// 2 = สร้างด้วย 2.0 (ต้องตรวจว่าครบไหม + อัปเกรด), GEN_VERSION (3) = เสร็จสมบูรณ์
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
const needFull = (v) => v === -1 || (v > 0 && v < 2); // เก็บตก: สร้างใหม่ทั้งส่วน
const needCheck = (v) => v >= 2 && v < GEN_VERSION; // ตรวจ: สร้างครบไหม (ครบ = อัปเกรดเฉพาะส่วนใหม่ / ไม่ครบ = สร้างใหม่)
const isDone = (cx, cz) => cellVer(cx, cz) === GEN_VERSION;
const isTodo = (cx, cz) => cellVer(cx, cz) === 0;
const isOld = (cx, cz) => {
  const v = cellVer(cx, cz);
  return needFull(v) || needCheck(v);
};
const setVer = (cx, cz, v) => world.setDynamicProperty(cellKey(cx, cz), v);
const markDone = (cx, cz) => setVer(cx, cz, GEN_VERSION);
const isPaused = () => world.getDynamicProperty(P + "paused") === true;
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

// ---- ตรวจว่าส่วนที่สร้างด้วย 2.0 ครบไหม: สุ่มจุดจากแบบที่ต้องได้ เทียบกับบล็อกในโลกจริง ----
const isPatch = (o) => o[4] <= -1 || o[7] === "p"; // ส่วนใหม่ของ 2.1: ผิวน้ำ / ใต้ดิน / ทางขึ้นตึก
const pid = (p) => (p ? (p.type && p.type.id) || p.n || "" : "");
const SKIP_ID = /sign|banner|fire|torch|short_grass|tallgrass|poppy|dandelion|snow|carpet|ladder|lever|button|door|rail/;
function normId(id) {
  id = String(id).replace("minecraft:", "").replace(/^(lit_|unlit_|powered_|unpowered_|waxed_|exposed_|weathered_|oxidized_)+/, "");
  if (/^(grass_block|grass|dirt|grass_path|dirt_path|farmland|coarse_dirt|podzol|mycelium)$/.test(id)) return "dirt";
  if (id === "flowing_water") return "water";
  if (/leaves/.test(id)) return "leaves";
  return id;
}
let checkOk = 0, checkBad = 0;
function* verifyCell(dim, ops, st, canWait) {
  const base = [];
  for (const o of ops) if (!isPatch(o)) base.push(o);
  const nb = base.length;
  const want = Math.min(480, nb);
  const res = { n: 0, bad: 0, buckets: new Array(12).fill(0).map(() => [0, 0]) };
  if (!want) return res;
  st.total = want;
  for (let s = 0; s < want; s++) {
    if (st.abort) throw new Error("aborted");
    const i = Math.floor((s * nb) / want);
    const o = base[i];
    // จุดสุ่มในกล่อง (ชั้นบนสุดของคำสั่ง)
    const h = hash(o[0] * 7 + s, o[2] * 13 + o[4], 77);
    const x = o[0] + Math.floor(h * (o[3] - o[0] + 1)), y = o[4], z = o[2] + Math.floor(((h * 997) % 1) * (o[5] - o[2] + 1));
    // บล็อกที่ควรเป็น = คำสั่งสุดท้ายที่ครอบจุดนี้
    let b = o[6];
    for (let j = nb - 1; j > i; j--) {
      const c = base[j];
      if (x >= c[0] && x <= c[3] && y >= c[1] && y <= c[4] && z >= c[2] && z <= c[5]) { b = c[6]; break; }
    }
    st.n = s + 1;
    const want_ = pid(perm(b));
    if (!want_ || want_ === "minecraft:air" || SKIP_ID.test(want_) || SIG_IDS.has(want_) || PED_IDS.has(want_)) { if (s % 16 === 15) yield; continue; }
    let blk, since = 0;
    for (;;) {
      if (st.abort) throw new Error("aborted");
      try { blk = dim.getBlock({ x: O.x + x, y: O.y + y, z: O.z + z }); } catch { blk = undefined; }
      if (blk) break;
      if (!since) since = Date.now();
      st.stall = Date.now() - since;
      if (st.stall > canWait * 1000) throw new Error("unloaded");
      yield;
    }
    st.stall = 0;
    const miss = normId(blk.typeId) !== normId(want_);
    res.n++;
    if (miss) res.bad++;
    const q = res.buckets[Math.min(11, Math.floor((s * 12) / want))];
    q[0]++;
    if (miss) q[1]++;
    if (s % 6 === 5) yield;
  }
  // ไม่ครบ = พลาดเยอะโดยรวม หรือช่วงท้ายของงานหายไปทั้งช่วง (ตอนคนออกเกมกลางคัน)
  res.ratio = res.n ? res.bad / res.n : 0;
  res.isBad = res.ratio > 0.3 || res.buckets.some(([n, m]) => n >= 8 && m / n > 0.6);
  return res;
}

// ช่องนี้โหลดอยู่ไหม (อ่านบล็อกที่มุมทั้งสองของคำสั่ง)
function opLoaded(dim, o) {
  try {
    return !!dim.getBlock({ x: O.x + o[0], y: O.y + o[1], z: O.z + o[2] }) && !!dim.getBlock({ x: O.x + o[3], y: O.y + o[4], z: O.z + o[5] });
  } catch {
    return false;
  }
}

// st = ตัวเก็บความคืบหน้า (แสดงบนจอ) / canWait = รอให้พื้นที่โหลดเมื่อเจอส่วนที่ยังไม่โหลดได้นานแค่ไหน (วินาที)
// - ระหว่างสร้างจะตั้งสถานะ -1 ไว้: ถ้าคนที่โหลดพื้นที่ออกเกม/หยุด/พื้นที่หลุด งานจะหยุด และส่วนนี้จะถูก "เก็บตก" ทีหลังเสมอ
// - ส่วนที่สร้างด้วย 2.0 (สถานะ 2): ตรวจก่อน ถ้าครบ → เติมเฉพาะของใหม่ (ผิวน้ำ ใต้ดิน ทางขึ้นตึก) / ถ้าไม่ครบ → สร้างใหม่ทั้งส่วน
function* cellJob(it, st, canWait = 30) {
  const t0 = Date.now();
  const dim = overworld();
  const hr = dim.heightRange;
  const v0 = cellVer(it.cx, it.cz);
  let mode = needCheck(v0) ? "check" : "full";
  Object.assign(st, { phase: "gen", n: 0, total: 0, stall: 0, mode, check: undefined });
  const g = genCell(it.cx, it.cz, hr.min + 1 - O.y, hr.max - 1 - O.y);
  let r;
  while (!(r = g.next()).done) {
    if (st.abort) throw new Error("aborted");
    yield;
  }
  const B = r.value;
  let ops = B.ops;
  if (mode === "check") {
    Object.assign(st, { phase: "check", n: 0, total: 0 });
    const res = yield* verifyCell(dim, ops, st, canWait);
    st.check = res;
    if (res.isBad) {
      mode = "full";
      checkBad++;
    } else {
      checkOk++;
      ops = ops.filter(isPatch);
    }
    st.mode = mode;
  }
  if (mode === "full") setVer(it.cx, it.cz, -1); // เริ่มสร้าง: ถ้าไม่ถึงตอนจบ = ต้องเก็บตก
  Object.assign(st, { phase: "fill", n: 0, total: ops.length + (B.signs ? B.signs.length : 0) });
  let n = 0, failed = 0;
  for (const o of ops) {
    const p = perm(o[6]);
    if (p) {
      let since = 0, tries = 0;
      for (;;) {
        if (st.abort) throw new Error("aborted");
        try {
          dim.fillBlocks(new BlockVolume({ x: O.x + o[0], y: O.y + o[1], z: O.z + o[2] }, { x: O.x + o[3], y: O.y + o[4], z: O.z + o[5] }), p);
          break;
        } catch (e) {
          if (isUnloadedErr(e) || !opLoaded(dim, o)) {
            // พื้นที่ยังไม่โหลด/หลุดโหลด (เช่นคนที่ยืนโหลดออกเกม): รอแล้วลองช่องเดิมซ้ำ — ไม่ข้ามเด็ดขาด
            if (!since) since = Date.now();
            st.stall = Date.now() - since;
            if (st.stall > canWait * 1000) throw new Error("unloaded");
            yield;
            continue;
          }
          // โหลดอยู่แต่ยังพัง: ลองซ้ำ 3 ครั้ง
          if (++tries < 3) { yield; continue; }
          failed++;
          fillErrors++;
          note(e, "fill");
          break;
        }
      }
      st.stall = 0;
    }
    st.n = ++n;
    if (n % cfg.opsPerYield === 0) yield;
  }
  if (failed > Math.max(16, ops.length * 0.01)) throw new Error("incomplete"); // พังเยอะ = ยังไม่นับว่าเสร็จ (เก็บตกรอบหน้า)
  // เขียนข้อความลงป้าย
  for (const s of B.signs || []) {
    if (st.abort) throw new Error("aborted");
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
  untrack(it.k || it.cx + "," + it.cz);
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
  if (!O || !isOn() || isPaused() || autoActive()) return;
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
  if (busy || !O || !isOn() || isPaused() || autoActive()) return;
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
  status.abort = false;
  system.runJob(
    (function* () {
      try {
        yield* cellJob(it, status, 8);
      } catch (e) {
        if (!/^(unloaded|aborted|incomplete)$/.test(String(e && e.message))) {
          note(e, "cell " + it.k);
          console.warn(`[bkk] cell ${it.k}: ${e}`);
        }
        status.phase = "idle";
        track(it.cx, it.cz);
        it.tries++;
        if (it.tries < 20 && !status.abort) queue.set(it.k, it);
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
// ลำดับงาน: 1 เก็บตก (ส่วนที่สร้างค้าง/คนออกกลางคัน/เวอร์ชัน 1) → 2 ตรวจ (ส่วนของ 2.0 ว่าครบไหม) → 3 สร้างต่อ (ทัวร์)
const pipe = { salvage: new Map(), check: new Map(), scanning: false, totS: 0, totC: 0, stage: 0, retryAt: 0 };
function untrack(k) {
  pipe.salvage.delete(k);
  pipe.check.delete(k);
}
function track(cx, cz) {
  const k = cx + "," + cz;
  untrack(k);
  const v = cellVer(cx, cz);
  if (needFull(v)) pipe.salvage.set(k, { cx, cz, k });
  else if (needCheck(v)) pipe.check.set(k, { cx, cz, k });
}
const stageOf = () => (pipe.salvage.size ? 1 : pipe.check.size ? 2 : tour?.on ? 3 : 0);
const loaders = new Map(); // playerId -> {id,name,cell,st,since,building,nudges}
const claimed = new Map(); // "cx,cz" -> playerId
const later = new Set(); // ส่วนที่โหลดไม่ขึ้นหลายครั้ง (ทำทีหลัง)
const failCount = new Map();
let runningJobs = 0;
let countingDone = false;

const saveTour = () => { try { setJSON("tour", tour); } catch (e) { note(e, "save"); } };
const inTour = (cx, cz) => tour && cx >= tour.c1x && cx <= tour.c2x && cz >= tour.c1z && cz <= tour.c2z;
const autoActive = () => !!O && !isPaused() && (pipe.salvage.size > 0 || pipe.check.size > 0 || !!tour?.on);
const optedOut = (pl) => !!(tour?.out?.[pl.id]);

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
        if (cellVer(tourList[2 * i], tourList[2 * i + 1]) >= 2) d++;
        if (i % 400 === 399) yield;
      }
      if (tour) tour.done = d;
      countingDone = false;
      saveTour();
    })()
  );
}

// ตอนโหลดโลก: ไล่ดูทุกส่วนที่เคยสร้าง → แยกเป็น "เก็บตก" (ค้าง -1 / เวอร์ชัน 1) และ "ตรวจ" (สร้างด้วย 2.0)
function scanCells(announce) {
  if (pipe.scanning || !O) return;
  pipe.scanning = true;
  system.runJob(
    (function* () {
      const sal = new Map(), chk = new Map();
      const put = (cx, cz) => {
        const v = cellVer(cx, cz), k = cx + "," + cz;
        if (needFull(v)) sal.set(k, { cx, cz, k });
        else if (needCheck(v)) chk.set(k, { cx, cz, k });
      };
      try {
        const ids = world.getDynamicPropertyIds();
        for (let i = 0; i < ids.length; i++) {
          const id = ids[i];
          if (id.startsWith(P + "c:")) {
            const [cx, cz] = id.slice(P.length + 2).split(",").map(Number);
            put(cx, cz);
          }
          if (i % 300 === 299) yield;
        }
        if (inPrebuilt(PREBUILT?.cx1, PREBUILT?.cz1)) {
          let i = 0;
          for (let cz = PREBUILT.cz1; cz <= PREBUILT.cz2; cz++) for (let cx = PREBUILT.cx1; cx <= PREBUILT.cx2; cx++) {
            put(cx, cz);
            if (++i % 300 === 0) yield;
          }
        }
      } catch (e) {
        note(e, "scan");
      }
      pipe.salvage = sal;
      pipe.check = chk;
      pipe.totS = sal.size;
      pipe.totC = chk.size;
      pipe.scanning = false;
      pipe.stage = 0;
      if (announce && (sal.size || chk.size)) {
        world.sendMessage(
          `§e[กรุงเทพฯ ${VERSION}] พบ §f1) เก็บตก ${sal.size} §eส่วน (สร้างค้าง/คนออกกลางคัน) · §f2) ตรวจ ${chk.size} §eส่วน (สร้างด้วย 2.0 → ตรวจว่าครบ + เติมใต้ดิน/ผิวน้ำ/ทางขึ้นตึก)` +
            (isPaused() ? " §7— ตอนนี้หยุดชั่วคราวอยู่ พิมพ์ bkk:start เพื่อทำต่อ" : " §a— เริ่มทำตามลำดับทันที แล้วจะ 3) สร้างต่อ")
        );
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
// หาส่วนถัดไปให้ผู้ช่วย L ตามลำดับ: 1 เก็บตก → 2 ตรวจ → 3 สร้างต่อ (ใกล้ตัว / ห่างจากคนอื่นพอ)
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
  const nearestOf = (map, stage) => {
    let n = 0;
    best = null;
    bestScore = -Infinity;
    for (const c of map.values()) {
      if (claimed.has(c.k) || later.has(c.k)) continue;
      const slack = slackOf(c.cx, c.cz, others, myR);
      const score = Math.min(slack, 0) * 1000 - Math.hypot(c.cx - mx, c.cz - mz);
      if (score > bestScore) { bestScore = score; best = c; }
      if (++n > 4000) break;
    }
    if (best) best.stage = stage;
    return best;
  };
  if (nearestOf(pipe.salvage, 1)) return best;
  if (nearestOf(pipe.check, 2)) return best;
  best = null;
  bestScore = -Infinity;
  if (tour?.on && tourList) {
    const n = listLen();
    while (tour.ptr < n && !isTodo(tourList[2 * tour.ptr], tourList[2 * tour.ptr + 1])) tour.ptr++;
    let scanned = 0;
    for (let i = tour.ptr; i < n && scanned < 3000; i++) {
      const cx = tourList[2 * i], cz = tourList[2 * i + 1];
      const k = cx + "," + cz;
      if (claimed.has(k) || later.has(k) || !isTodo(cx, cz)) continue;
      scanned++;
      const slack = slackOf(cx, cz, others, myR);
      if (slack >= 0) return { cx, cz, k, stage: 3 };
      const score = slack * 1000 - i;
      if (score > bestScore) { bestScore = score; best = { cx, cz, k, stage: 3 }; }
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
  const st = L.st;
  L.building = true;
  runningJobs++;
  system.runJob(
    (function* () {
      let ok = false, why = "";
      try {
        yield* cellJob(it, st, 30);
        ok = true;
        // ขั้น 1-2: ส่วนข้างๆ ที่เกมโหลดอยู่แล้ว (รอบตัวผู้ช่วย) ทำต่อเลยโดยไม่ต้องวาร์ป — เร็วขึ้นหลายเท่า
        if (it.stage === 1 || it.stage === 2) yield* neighbours(L, it, st);
      } catch (e) {
        why = String(e && e.message);
        if (why !== "unloaded" && why !== "aborted" && why !== "incomplete") {
          note(e, "cell " + it.k);
          console.warn(`[bkk] cell ${it.k}: ${e}`);
        }
      } finally {
        runningJobs--;
        L.building = false;
        L.last = [it.cx, it.cz];
        if (ok) {
          if (it.stage === 3 && inTour(it.cx, it.cz)) tour.done++;
          failCount.delete(it.k);
        } else {
          // ไม่เสร็จ (คนออก/หยุด/พื้นที่หลุด) → กลับเข้าคิวเก็บตก/ตรวจ ไม่ข้ามไปเฉยๆ
          track(it.cx, it.cz);
          if (why !== "aborted") {
            const f = (failCount.get(it.k) || 0) + 1;
            failCount.set(it.k, f);
            if (f >= 3) later.add(it.k);
          }
        }
        if (claimed.get(it.k) === L.id) claimed.delete(it.k);
        if (L.cell && L.cell.k === it.k) L.cell = null;
      }
    })()
  );
}
const NB = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1], [2, 0], [0, 2], [-2, 0], [0, -2]];
function* neighbours(L, it, st) {
  const dim = overworld();
  for (const [dx, dz] of NB) {
    if (st.abort || isPaused() || !loaders.has(L.id)) return;
    const k = it.cx + dx + "," + (it.cz + dz);
    const stage = pipe.salvage.has(k) ? 1 : pipe.check.has(k) ? 2 : 0;
    if (!stage || claimed.has(k) || !cellLoaded(dim, it.cx + dx, it.cz + dz)) continue;
    const c = { cx: it.cx + dx, cz: it.cz + dz, k, stage };
    claimed.set(k, L.id);
    L.extra = c;
    try {
      yield* cellJob(c, st, 12);
    } catch (e) {
      track(c.cx, c.cz);
      if (String(e && e.message) === "aborted") throw e;
    } finally {
      if (claimed.get(k) === L.id) claimed.delete(k);
      L.extra = null;
    }
  }
}
// ผู้ช่วยหายไป (ออกเกม/หยุด): หยุดงานของเขาทันที ส่วนนั้นจะถูกเก็บตกเป็นอันดับแรก
function abortLoader(L) {
  if (L.building && L.st) L.st.abort = true;
  else releaseCell(L);
}

let saveTick = 0;
const STAGE_TXT = ["", "1) เก็บตกส่วนที่สร้างค้าง", "2) ตรวจส่วนที่สร้างไปแล้ว", "3) สร้างต่อ"];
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
        if (!world.getAllPlayers().some((p) => p.id === L.id)) { abortLoader(L); loaders.delete(L.id); }
        continue;
      }
      if (!active || optedOut(pl)) { abortLoader(L); releasePlayer(pl, L.id); }
    } catch (e) { note(e, "loader " + L.name); }
  }
  if (!active) { pipe.stage = 0; return; }
  // ประกาศเมื่อเปลี่ยนขั้น
  const stg = stageOf();
  if (stg !== pipe.stage) {
    if (pipe.stage === 1) world.sendMessage(`§a[กรุงเทพฯ] ✔ 1) เก็บตกครบแล้ว`);
    if (pipe.stage === 2) world.sendMessage(`§a[กรุงเทพฯ] ✔ 2) ตรวจครบแล้ว (ครบอยู่แล้ว ${checkOk} · สร้างใหม่ ${checkBad} ส่วน)`);
    world.sendMessage(`§e[กรุงเทพฯ] ขั้นตอนตอนนี้: ${STAGE_TXT[stg]}` + (stg === 1 ? ` ${pipe.salvage.size} ส่วน` : stg === 2 ? ` ${pipe.check.size} ส่วน` : ""));
    pipe.stage = stg;
  }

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

  // ทุกส่วนที่เหลือ "โหลดไม่ขึ้น" → ล้างแล้วลองใหม่ (ไม่ทิ้งไว้)
  const busyAny = [...loaders.values()].some((L) => L.cell || L.building);
  if (!busyAny && loaders.size && later.size && !pickCell({ id: "_" }, [])) {
    if (Date.now() - pipe.retryAt > 60000) world.sendMessage(`§e[กรุงเทพฯ] เหลือ ${later.size} ส่วนที่โหลดไม่ขึ้น จะลองใหม่อีกรอบ`);
    pipe.retryAt = Date.now();
    later.clear();
    failCount.clear();
    if (tour) tour.ptr = 0;
  } else if (tour?.on && stg === 3 && !busyAny && !countingDone && !later.size && !pickCell({ id: "_" }, [])) finishTour();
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
// bkk:stop — ทุกคนหยุดชั่วคราว (งานที่ค้างถูกจำไว้เป็น "เก็บตก" แล้วทำต่อตอน bkk:start)
function pauseAll() {
  world.setDynamicProperty(P + "paused", true);
  for (const L of loaders.values()) abortLoader(L);
  if (busy) status.abort = true;
  queue.clear();
  stopAuto();
  pipe.stage = 0;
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
  else if (L.building && s.phase === "check") what = `§bตรวจ ${Math.floor((s.n / Math.max(1, s.total)) * 100)}%` + (s.stall > 1500 ? ` §e(รอโหลด ${Math.round(s.stall / 1000)} วิ)` : "");
  else if (L.building && s.phase === "fill") what = (s.mode === "check" ? "§bครบแล้ว · เติมของใหม่ " : s.check ? "§cไม่ครบ · สร้างใหม่ " : "§aสร้าง ") + `${Math.floor((s.n / Math.max(1, s.total)) * 100)}%` + (s.stall > 1500 ? ` §e(รอโหลด ${Math.round(s.stall / 1000)} วิ)` : "");
  else if (L.building) what = "§aคำนวณ";
  else if (s.phase === "ready") what = "§eรอคิวสร้าง";
  else what = `§7รอเกมโหลดพื้นที่ ${Math.round((Date.now() - L.since) / 1000)} วิ`;
  const c = L.extra || L.cell;
  return `${c ? placeOfCell(c) + " §8(" + c.k + (c.stage === 1 ? " เก็บตก" : c.stage === 2 ? " ตรวจ" : "") + ")" : ""} ${what}`;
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
        const stg = stageOf();
        const lab = ["", `1 เก็บตก ${pipe.salvage.size}`, `2 ตรวจ ${pipe.check.size}`, "3 สร้างต่อ"];
        const mk = (n) => (stg === n ? "§e▶ " : stg > n ? "§a✔ " : "§7") + lab[n];
        parts.push(`${mk(1)} §7· ${mk(2)} §7· ${mk(3)}`);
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
      } else if (isPaused()) st = `§6⏸ หยุดชั่วคราว §7(เก็บตก ${pipe.salvage.size} · ตรวจ ${pipe.check.size}${tour?.on ? ` · ทัวร์เหลือ ${Math.max(0, tour.total - tour.done)}` : ""}) §fbkk:start = ทำต่อ`;
      else if (pipe.scanning) st = "§7กำลังไล่ดูส่วนที่สร้างไปแล้ว...";
      else st = "§7หยุดสร้าง (bkk:start = สร้างต่อ/เริ่ม · bkk:walk = สร้างรอบตัวขณะเดิน)";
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
    if (O) scanCells(true);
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
  if (L) { abortLoader(L); loaders.delete(ev.playerId); }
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
  "§ebkk:stop §f= ทุกคนหยุดชั่วคราว (จำงานที่ค้างไว้) · §ebkk:start §f= ทำต่อจากเดิม: §f1) เก็บตกส่วนที่ค้าง → 2) ตรวจส่วนที่สร้างแล้ว → 3) สร้างต่อ",
  "§ebkk:auto §f= เริ่มทัวร์ใหม่ทั้งแผนที่ · §ebkk:auto 2 §f= 2 กม. รอบตัว · §ebkk:auto สยาม 1 · §ebkk:leave / bkk:join §f= เลิกช่วย / กลับมาช่วยโหลด",
  "§ebkk:walk §f= เปิด/ปิดสร้างรอบตัวขณะเดินเอง · §ebkk:radius <1-5> · §ebkk:jobs <1-6> · §ebkk:spacing <ส่วน> · §ebkk:recheck §f= ไล่ดูทุกส่วนใหม่",
  "§ebkk:tp <ย่าน> §f= วาร์ป · §ebkk:regen [r] §f= สร้างใหม่รอบตัว · §ebkk:signals / bkk:lifts §f= เปิด/ปิดไฟจราจร/ลิฟต์ · §ebkk:where · bkk:hud · bkk:debug · bkk:reset",
  "§7ลิฟต์: ยืนบนพื้นลิฟต์ (บล็อกหินแม่เหล็ก) กระโดด = ขึ้น · ย่อตัว = ลง · ตึกทุกหลังมีบันไดหนีไฟ/บันไดลิง · สวิตช์ไฟ = คันโยกข้างประตูห้อง",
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
    case "resume": {
      if (!ensureOrigin(pl)) return say(pl, "§cต้องพิมพ์คำสั่งนี้โดยผู้เล่น");
      world.setDynamicProperty(P + "paused", undefined);
      if (pl && tour?.out) delete tour.out[pl.id];
      let what;
      if (tour && tour.total && !tour.finished) {
        tour.on = true;
        if (!tourList) buildTourList();
        saveTour();
        countDone();
        what = `${tour.label} เหลือ ${Math.max(0, tour.total - tour.done)} ส่วน`;
      } else if (!isOn() && !(tour && tour.finished)) {
        const [a, b, cc, d] = MAP_BB;
        const [scx, scz] = cellOf(pl);
        startTour(Math.floor(a / CELL), Math.floor(b / CELL), Math.floor(cc / CELL), Math.floor(d / CELL), scx, scz, "ทั้งแผนที่");
        what = `เริ่มสร้างทั้งแผนที่ ${tour.total} ส่วน`;
      } else what = isOn() ? "สร้างรอบตัวขณะเดิน" : "แผนที่สร้างครบแล้ว";
      if (!pipe.scanning) scanCells(false);
      world.sendMessage(`§a[กรุงเทพฯ] ▶ ทำต่อจากเดิม — ลำดับ: §f1) เก็บตกส่วนที่ค้าง → 2) ตรวจส่วนที่สร้างแล้ว → 3) สร้างต่อ §7(${what})`);
      break;
    }
    case "stop":
    case "pause":
    case "autostop":
    case "fixstop":
      pauseAll();
      saveTour();
      world.sendMessage(`§6[กรุงเทพฯ] ⏸ ทุกคนหยุดชั่วคราว — ความคืบหน้าถูกเก็บไว้แล้ว (ส่วนที่สร้างค้างจะถูกเก็บตกก่อน) · พิมพ์ §ebkk:start §6เพื่อทำต่อ`);
      break;
    case "walk":
      if (!ensureOrigin(pl)) return say(pl, "§cต้องพิมพ์คำสั่งนี้โดยผู้เล่น");
      setOn(!isOn());
      if (!isOn()) queue.clear();
      say(pl, isOn() ? "§aสร้างรอบตัวขณะเดิน: เปิด (ส่วนที่ค้าง/ยังไม่ตรวจใกล้ตัวจะทำก่อน)" + (isPaused() ? " §7— ตอนนี้หยุดชั่วคราวอยู่ พิมพ์ bkk:start" : "") : "§eสร้างรอบตัวขณะเดิน: ปิด");
      break;
    case "recheck":
      if (!O) return;
      pipe.scanning = false;
      scanCells(true);
      say(pl, "§aกำลังไล่ดูทุกส่วนที่เคยสร้าง...");
      break;
    case "auto": {
      if (!pl) return say(pl, "§cต้องพิมพ์คำสั่งนี้โดยผู้เล่น");
      ensureOrigin(pl);
      world.setDynamicProperty(P + "paused", undefined);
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
      world.sendMessage(`§a[กรุงเทพฯ] เริ่มสร้างอัตโนมัติ: ${tour.label} รวม ${tour.total} ส่วน — ผู้เล่นทุกคนช่วยโหลดคนละพื้นที่ (ไม่อยากช่วยพิมพ์ bkk:leave)` + (pipe.salvage.size + pipe.check.size ? ` · เก็บตก ${pipe.salvage.size} + ตรวจ ${pipe.check.size} ส่วนก่อน` : ""));
      break;
    }
    case "fix":
      world.setDynamicProperty(P + "paused", undefined);
      if (!O) return say(pl, "§cยังไม่ได้เริ่ม");
      pipe.scanning = false;
      scanCells(true);
      say(pl, "§aกำลังไล่ดูส่วนที่ต้องเก็บตก/ตรวจ...");
      break;
    case "leave":
      if (!pl) return;
      if (!tour) tour = { on: false, modes: {}, homes: {}, out: {}, total: 0, done: 0, ptr: 0 };
      tour.out = tour.out || {};
      tour.out[pl.id] = true;
      if (loaders.has(pl.id)) releasePlayer(pl, pl.id);
      saveTour();
      say(pl, "§eคุณออกจากการช่วยโหลดแล้ว (พิมพ์ bkk:join เพื่อกลับมาช่วย)");
      break;
    case "join":
      if (!pl) return;
      if (tour?.out) delete tour.out[pl.id];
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
      say(pl, `§b[debug] v${VERSION} gen=${GEN_VERSION} origin=${JSON.stringify(O)} on=${isOn()} tour=${tour?.total ? `${tour.on ? "on" : "off"} ${tour.done}/${tour.total} ptr=${tour.ptr}` : "none"} paused=${isPaused()} เก็บตก=${pipe.salvage.size}/${pipe.totS} ตรวจ=${pipe.check.size}/${pipe.totC}${pipe.scanning ? " (กำลังค้น)" : ""} ตรวจแล้ว ครบ=${checkOk} ไม่ครบ=${checkBad} งาน=${runningJobs}`);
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
      O = undefined; tour = undefined; tourList = null; later.clear(); pipe.salvage.clear(); pipe.check.clear();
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
      else if (isPaused()) say(ev.player, `§6[กรุงเทพฯ] ⏸ หยุดชั่วคราวอยู่ — พิมพ์ §e/scriptevent bkk:start §6เพื่อทำต่อจากเดิม`);
      else if (autoActive()) say(ev.player, `§b[กรุงเทพฯ] §fกำลังสร้างเมืองอัตโนมัติ — คุณจะช่วยโหลดพื้นที่ของตัวเอง (งานที่ค้างจากคนที่ออกไปจะทำก่อน · ไม่อยากช่วยพิมพ์ bkk:leave)`);
    } catch {}
  }, 60);
});
