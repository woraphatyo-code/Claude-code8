// ตัวสร้าง: รวบรวมคำสั่งเติมบล็อก โดยตัดให้อยู่ในขอบเขต cell ที่กำลังสร้าง
// พิกัดทั้งหมดในนี้ = พิกัดแผนที่ (เมตร) และ y สัมพัทธ์กับระดับพื้น (0 = ระดับเท้า, -1 = ผิวดิน)

export const MAX_VOL = 32768;

export class Builder {
  constructor(clip, yMin, yMax) {
    this.clip = clip; // {x1,z1,x2,z2}
    this.yMin = yMin;
    this.yMax = yMax;
    this.ops = [];
    this.tag = undefined; // "p" = ใช้ตอนซ่อมส่วนที่สร้างด้วยเวอร์ชันก่อน (patch)
  }
  fill(x1, y1, z1, x2, y2, z2, b) {
    if (b == null) return;
    let ax = Math.min(x1, x2), bx = Math.max(x1, x2);
    let ay = Math.min(y1, y2), by = Math.max(y1, y2);
    let az = Math.min(z1, z2), bz = Math.max(z1, z2);
    ax = Math.max(ax, this.clip.x1); bx = Math.min(bx, this.clip.x2);
    az = Math.max(az, this.clip.z1); bz = Math.min(bz, this.clip.z2);
    ay = Math.max(ay, this.yMin); by = Math.min(by, this.yMax);
    if (ax > bx || ay > by || az > bz) return;
    const vol = (bx - ax + 1) * (by - ay + 1) * (bz - az + 1);
    if (vol <= MAX_VOL) {
      this.ops.push([ax, ay, az, bx, by, bz, b, this.tag]);
      return;
    }
    // แบ่งตามแกน y ก่อน
    const layer = (bx - ax + 1) * (bz - az + 1);
    if (layer <= MAX_VOL) {
      const step = Math.max(1, Math.floor(MAX_VOL / layer));
      for (let y = ay; y <= by; y += step) this.ops.push([ax, y, az, bx, Math.min(by, y + step - 1), bz, b, this.tag]);
      return;
    }
    const mid = (ax + bx) >> 1;
    this.fill(ax, ay, az, mid, by, bz, b);
    this.fill(mid + 1, ay, az, bx, by, bz, b);
  }
  set(x, y, z, b) {
    this.fill(x, y, z, x, y, z, b);
  }
  // กล่องกลวง (เฉพาะผนัง)
  walls(x1, y1, z1, x2, y2, z2, b) {
    this.fill(x1, y1, z1, x2, y2, z1, b);
    this.fill(x1, y1, z2, x2, y2, z2, b);
    this.fill(x1, y1, z1, x1, y2, z2, b);
    this.fill(x2, y1, z1, x2, y2, z2, b);
  }
  // แผ่นวงกลม (ทรงกระบอกถ้า y1<y2)
  disc(cx, cz, r, y1, y2, b) {
    for (let dz = -Math.floor(r); dz <= Math.floor(r); dz++) {
      const dx = Math.floor(Math.sqrt(Math.max(0, r * r - dz * dz)));
      this.fill(cx - dx, y1, cz + dz, cx + dx, y2, cz + dz, b);
    }
  }
  ring(cx, cz, r, y1, y2, b) {
    for (let dz = -Math.floor(r); dz <= Math.floor(r); dz++) {
      const outer = Math.floor(Math.sqrt(Math.max(0, r * r - dz * dz)));
      const ri = r - 1;
      const inner = Math.abs(dz) <= ri ? Math.floor(Math.sqrt(Math.max(0, ri * ri - dz * dz))) : -1;
      if (inner < 0) this.fill(cx - outer, y1, cz + dz, cx + outer, y2, cz + dz, b);
      else {
        this.fill(cx - outer, y1, cz + dz, cx - inner - 1, y2, cz + dz, b);
        this.fill(cx + inner + 1, y1, cz + dz, cx + outer, y2, cz + dz, b);
        if (outer === inner) {
          this.set(cx - outer, y1, cz + dz, b);
          this.set(cx + outer, y1, cz + dz, b);
        }
      }
    }
  }
}

// กรอบอ้างอิงแบบหมุน: u = ตามแนวหน้าอาคาร, v = ลึกเข้าไป (v=0 คือหน้าติดถนน)
// face: ทิศที่หน้าอาคารหันไป N/S/W/E
const FACE_DIR = { N: 2, S: 3, W: 4, E: 5 };
const OPP = { 2: 3, 3: 2, 4: 5, 5: 4 };
export class Frame {
  constructor(B, X, Z, face) {
    this.B = B; this.X = X; this.Z = Z; this.face = face;
  }
  map(u, v) {
    const { X, Z } = this;
    switch (this.face) {
      case "N": return [X + u, Z + v];
      case "S": return [X + u, Z - v];
      case "W": return [X + v, Z + u];
      default: return [X - v, Z + u];
    }
  }
  fill(u1, y1, v1, u2, y2, v2, b) {
    const [ax, az] = this.map(u1, v1);
    const [bx, bz] = this.map(u2, v2);
    this.B.fill(ax, y1, az, bx, y2, bz, b);
  }
  set(u, y, v, b) {
    this.fill(u, y, v, u, y, v, b);
  }
  walls(u1, y1, v1, u2, y2, v2, b) {
    this.fill(u1, y1, v1, u2, y2, v1, b);
    this.fill(u1, y1, v2, u2, y2, v2, b);
    this.fill(u1, y1, v1, u1, y2, v2, b);
    this.fill(u2, y1, v1, u2, y2, v2, b);
  }
  // facing_direction ของทิศ "ไปทางหน้าอาคาร" (front) หรือ "เข้าด้านใน" (back)
  dirFront() { return FACE_DIR[this.face]; }
  dirBack() { return OPP[FACE_DIR[this.face]]; }
  // แกนของแนว u (x หรือ z)
  uAxis() { return this.face === "N" || this.face === "S" ? "x" : "z"; }
  vAxis() { return this.uAxis() === "x" ? "z" : "x"; }
}

// สุ่มแบบกำหนดได้
export function hash(...n) {
  let h = 2166136261 >>> 0;
  for (const v of n) {
    h ^= (v | 0) + 0x9e3779b9;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}
export function rng(seed) {
  let s = Math.floor(seed * 4294967296) >>> 0 || 1;
  const f = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  f.int = (a, b) => a + Math.floor(f() * (b - a + 1));
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}
