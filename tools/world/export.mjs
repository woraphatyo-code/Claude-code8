// สร้างฐานข้อมูลโลก (db/) ที่มีกรุงเทพฯ สร้างเสร็จแล้ว
// ใช้: node export.mjs <outDir> [cx1 cz1 cx2 cz2]   (ไม่ใส่ = ทั้งแผนที่)
// ขั้น 1: แยกงานเป็นหลาย process สร้างเซลล์ แล้วเขียนลง bucket ตาม byte แรกของ key (x & 255)
// ขั้น 2: อ่าน bucket ทีละอัน เรียง key แล้วเขียนเป็นไฟล์ .ldb (key เรียงต่อเนื่องทั้งฐานข้อมูล)
import { fork } from "child_process";
import { mkdirSync, rmSync, openSync, writeSync, closeSync, readFileSync, existsSync, writeFileSync } from "fs";
import { deflateRawSync, inflateRawSync } from "zlib";
import { cpus } from "os";
import { join } from "path";

const [mode] = process.argv.slice(2);

if (mode === "--worker") {
  const [, tmp, wi, nw, cx1, cz1, cx2, cz2] = process.argv.slice(2);
  const { rasterCell, cellEntries } = await import("./chunk.mjs");
  const { missing } = await import("./blocks.mjs");
  const fds = new Map();
  const fd = (b) => {
    if (!fds.has(b)) fds.set(b, openSync(join(tmp, `b${b}_${wi}`), "w"));
    return fds.get(b);
  };
  let i = 0, done = 0;
  for (let cz = +cz1; cz <= +cz2; cz++) for (let cx = +cx1; cx <= +cx2; cx++) {
    if (i++ % +nw !== +wi) continue;
    rasterCell(cx, cz);
    const groups = new Map();
    for (const [k, v] of cellEntries(cx, cz)) {
      const b = k[0];
      if (!groups.has(b)) groups.set(b, []);
      const h = Buffer.alloc(6);
      h.writeUInt16LE(k.length, 0);
      h.writeUInt32LE(v.length, 2);
      groups.get(b).push(h, k, v);
    }
    for (const [b, parts] of groups) {
      const c = deflateRawSync(Buffer.concat(parts), { level: 1 });
      const h = Buffer.alloc(4);
      h.writeUInt32LE(c.length);
      writeSync(fd(b), h);
      writeSync(fd(b), c);
    }
    if (++done % 50 === 0) process.send({ done: 50 });
  }
  for (const f of fds.values()) closeSync(f);
  process.send({ done: done % 50, missing: [...missing] });
  process.exit(0);
}

const out = process.argv[2];
const { MAP_BB } = await import("../../Bangkok_BP/scripts/map.js");
const { CELL } = await import("../../Bangkok_BP/scripts/gen2.js");
let [cx1, cz1, cx2, cz2] = process.argv.slice(3, 7).map(Number);
if (process.argv.length < 7) {
  [cx1, cz1, cx2, cz2] = [Math.floor(MAP_BB[0] / CELL), Math.floor(MAP_BB[1] / CELL), Math.floor(MAP_BB[2] / CELL), Math.floor(MAP_BB[3] / CELL)];
}
const total = (cx2 - cx1 + 1) * (cz2 - cz1 + 1);
const db = join(out, "db"), tmp = join(out, "tmp");
rmSync(db, { recursive: true, force: true });
rmSync(tmp, { recursive: true, force: true });
mkdirSync(db, { recursive: true });
mkdirSync(tmp, { recursive: true });
console.log(`cells ${cx1},${cz1} → ${cx2},${cz2} = ${total}`);

const NW = Math.max(1, cpus().length);
const t0 = Date.now();
let done = 0;
const missing = new Set();
await Promise.all(Array.from({ length: NW }, (_, wi) => new Promise((res, rej) => {
  const p = fork(new URL(import.meta.url).pathname, ["--worker", tmp, wi, NW, cx1, cz1, cx2, cz2], { execArgv: ["--max-old-space-size=3000"] });
  p.on("message", (m) => {
    done += m.done;
    (m.missing || []).forEach((x) => missing.add(x));
    if (m.done) process.stdout.write(`\r${done}/${total} cells  ${((Date.now() - t0) / 1000) | 0}s   `);
  });
  p.on("exit", (c) => (c ? rej(new Error("worker " + wi + " exit " + c)) : res()));
})));
console.log("\nmissing blocks:", [...missing]);

// ขั้น 2
const { TableWriter, writeManifest, ikey } = await import("./leveldb.mjs");
const files = [];
let seq = 0, num = 5, tw = null;
const newTable = () => {
  if (tw) files.push({ num: tw.num, size: tw.close(), smallest: tw.first, largest: tw.lastKey });
  tw = new TableWriter(join(db, String(num).padStart(6, "0") + ".ldb"));
  tw.num = num++;
};
for (let b = 0; b < 256; b++) {
  const entries = [];
  for (let wi = 0; wi < NW; wi++) {
    const f = join(tmp, `b${b}_${wi}`);
    if (!existsSync(f)) continue;
    const d = readFileSync(f);
    for (let p = 0; p < d.length;) {
      const n = d.readUInt32LE(p);
      const r = inflateRawSync(d.subarray(p + 4, p + 4 + n));
      p += 4 + n;
      for (let q = 0; q < r.length;) {
        const kl = r.readUInt16LE(q), vl = r.readUInt32LE(q + 2);
        entries.push([r.subarray(q + 6, q + 6 + kl), r.subarray(q + 6 + kl, q + 6 + kl + vl)]);
        q += 6 + kl + vl;
      }
    }
    rmSync(f);
  }
  entries.sort((a, c) => Buffer.compare(a[0], c[0]));
  for (const [k, v] of entries) {
    if (!tw || tw.off > 24 * 1024 * 1024) newTable();
    tw.add(ikey(k, ++seq), v);
  }
  if (b % 32 === 31) console.log(`writing tables: ${b + 1}/256  files ${num - 5}`);
}
files.push({ num: tw.num, size: tw.close(), smallest: tw.first, largest: tw.lastKey });
writeManifest(db, files, 6, seq);
rmSync(tmp, { recursive: true, force: true });
writeFileSync(join(out, "region.json"), JSON.stringify({ cx1, cz1, cx2, cz2 }));
console.log(`\ndone: ${files.length} tables, ${seq} keys, ${((Date.now() - t0) / 1000) | 0}s`);
