// เขียนฐานข้อมูล LevelDB แบบที่ Minecraft Bedrock ใช้ (ไฟล์ .ldb + MANIFEST + CURRENT)
// บีบอัดแต่ละ block ด้วย zlib raw (compression id 4 ของ Mojang)
import { deflateRawSync } from "zlib";
import { writeFileSync, openSync, writeSync, closeSync } from "fs";
import { join } from "path";

// ---- CRC32C ----
const CT = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0x82f63b78 : c >>> 1;
  CT[i] = c >>> 0;
}
export function crc32c(...bufs) {
  let c = 0xffffffff;
  for (const b of bufs) for (let i = 0; i < b.length; i++) c = CT[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const mask = (c) => (((c >>> 15) | (c << 17)) + 0xa282ead8) >>> 0;

function varint(n) {
  const out = [];
  n = BigInt(n);
  while (n >= 0x80n) { out.push(Number(n & 0x7fn) | 0x80); n >>= 7n; }
  out.push(Number(n));
  return Buffer.from(out);
}
const lp = (b) => Buffer.concat([varint(b.length), b]);

// internal key = user key + (sequence<<8 | type=1)
export function ikey(k, seq) {
  const t = Buffer.alloc(8);
  t.writeBigUInt64LE((BigInt(seq) << 8n) | 1n);
  return Buffer.concat([k, t]);
}

class BlockBuilder {
  constructor(interval) { this.interval = interval; this.reset(); }
  reset() { this.parts = []; this.size = 0; this.restarts = [0]; this.count = 0; this.last = Buffer.alloc(0); }
  add(k, v) {
    let shared = 0;
    if (this.count < this.interval) {
      const m = Math.min(k.length, this.last.length);
      while (shared < m && k[shared] === this.last[shared]) shared++;
    } else {
      this.restarts.push(this.size);
      this.count = 0;
    }
    const p = Buffer.concat([varint(shared), varint(k.length - shared), varint(v.length), k.subarray(shared), v]);
    this.parts.push(p);
    this.size += p.length;
    this.last = k;
    this.count++;
  }
  finish() {
    const r = Buffer.alloc(4 * this.restarts.length + 4);
    this.restarts.forEach((x, i) => r.writeUInt32LE(x, i * 4));
    r.writeUInt32LE(this.restarts.length, 4 * this.restarts.length);
    return Buffer.concat([...this.parts, r]);
  }
}

export class TableWriter {
  constructor(path, compress = true) {
    this.compress = compress;
    this.fd = openSync(path, "w");
    this.off = 0;
    this.data = new BlockBuilder(16);
    this.index = new BlockBuilder(1);
    this.first = null; this.lastKey = null; this.entries = 0;
  }
  write(b) { writeSync(this.fd, b); this.off += b.length; }
  writeBlock(raw, compress) {
    let body = raw, type = 0;
    if (compress) { const c = deflateRawSync(raw, { level: 9, memLevel: 9 }); if (c.length < raw.length - raw.length / 8) { body = c; type = 4; } }
    const handle = Buffer.concat([varint(this.off), varint(body.length)]);
    const trailer = Buffer.alloc(5);
    trailer[0] = type;
    trailer.writeUInt32LE(mask(crc32c(body, trailer.subarray(0, 1))), 1);
    this.write(body);
    this.write(trailer);
    return handle;
  }
  add(k, v) { // k = internal key, ต้องเรียงจากน้อยไปมาก
    if (!this.first) this.first = k;
    this.lastKey = k;
    this.data.add(k, v);
    this.entries++;
    if (this.data.size >= 2 * 1024 * 1024) this.flush();
  }
  flush() {
    if (!this.data.parts.length) return;
    const h = this.writeBlock(this.data.finish(), this.compress);
    this.index.add(this.lastKey, h);
    this.data.reset();
  }
  close() {
    this.flush();
    const meta = this.writeBlock(new BlockBuilder(16).finish(), false);
    const idx = this.writeBlock(this.index.finish(), false);
    const footer = Buffer.alloc(48);
    Buffer.concat([meta, idx]).copy(footer);
    footer.writeUInt32LE(0x8b80fb57, 40);
    footer.writeUInt32LE(0xdb477524, 44);
    this.write(footer);
    closeSync(this.fd);
    return this.off;
  }
}

// ไฟล์ log (ใช้กับ MANIFEST)
function logRecords(payloads) {
  const BS = 32768, out = [];
  let left = BS;
  for (const data of payloads) {
    let p = 0, first = true;
    do {
      if (left < 7) { if (left > 0) out.push(Buffer.alloc(left)); left = BS; }
      const n = Math.min(data.length - p, left - 7);
      const end = p + n === data.length;
      const type = first && end ? 1 : first ? 2 : end ? 4 : 3;
      const h = Buffer.alloc(7);
      h.writeUInt16LE(n, 4);
      h[6] = type;
      const frag = data.subarray(p, p + n);
      h.writeUInt32LE(mask(crc32c(h.subarray(6, 7), frag)), 0);
      out.push(h, frag);
      left -= 7 + n;
      p += n;
      first = false;
    } while (p < data.length);
  }
  return Buffer.concat(out);
}

// files: [{num, size, smallest, largest}] (internal keys) ทั้งหมดอยู่ใน level เดียว ไม่ทับซ้อนกัน
export function writeManifest(dir, files, level, lastSeq) {
  const nextFile = Math.max(...files.map((f) => f.num)) + 1;
  const edit1 = Buffer.concat([
    varint(1), lp(Buffer.from("leveldb.BytewiseComparator")),
    varint(2), varint(0), // log number
    varint(9), varint(0), // prev log number
    varint(3), varint(nextFile),
    varint(4), varint(lastSeq),
  ]);
  const edits = [edit1];
  // แบ่ง new-file เป็นหลาย edit เพื่อไม่ให้ record ใหญ่เกิน
  for (let i = 0; i < files.length; i += 200) {
    edits.push(Buffer.concat(files.slice(i, i + 200).map((f) =>
      Buffer.concat([varint(7), varint(level), varint(f.num), varint(f.size), lp(f.smallest), lp(f.largest)]))));
  }
  writeFileSync(join(dir, "MANIFEST-000001"), logRecords(edits));
  writeFileSync(join(dir, "CURRENT"), "MANIFEST-000001\n");
}
