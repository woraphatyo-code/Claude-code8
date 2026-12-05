// เขียน NBT แบบ little-endian (รูปแบบไฟล์ของ Bedrock)
export const T = { BYTE: 1, SHORT: 2, INT: 3, LONG: 4, FLOAT: 5, STRING: 8, LIST: 9, COMPOUND: 10 };

function str(s) {
  const b = Buffer.from(s, "utf8");
  const h = Buffer.alloc(2);
  h.writeUInt16LE(b.length);
  return Buffer.concat([h, b]);
}

export function payload(t, v) {
  switch (t) {
    case 1: { const b = Buffer.alloc(1); b.writeInt8(v); return b; }
    case 2: { const b = Buffer.alloc(2); b.writeInt16LE(v); return b; }
    case 3: { const b = Buffer.alloc(4); b.writeInt32LE(v); return b; }
    case 4: { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(v)); return b; }
    case 5: { const b = Buffer.alloc(4); b.writeFloatLE(v); return b; }
    case 8: return str(v);
    case 9: {
      const [et, items] = v;
      const h = Buffer.alloc(5);
      h.writeInt8(et, 0);
      h.writeInt32LE(items.length, 1);
      return Buffer.concat([h, ...items.map((i) => payload(et, i))]);
    }
    case 10: {
      const parts = [];
      for (const [k, { t: tt, v: vv }] of Object.entries(v)) parts.push(Buffer.from([tt]), str(k), payload(tt, vv));
      parts.push(Buffer.from([0]));
      return Buffer.concat(parts);
    }
  }
  throw new Error("nbt type " + t);
}

// คอมพาวด์ระดับบนสุด (ชื่อว่าง)
export function root(obj) {
  return Buffer.concat([Buffer.from([10]), str(""), payload(10, obj)]);
}
