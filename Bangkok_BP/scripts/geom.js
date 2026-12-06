// เรขาคณิตพื้นฐาน (ใช้ร่วมกันระหว่างตัวสร้างพื้น/ถนน/ตึก)

// ราสเตอร์รูปหลายเหลี่ยม (rings = Int32Array [x,z,x,z,...]) บนหน้าต่าง W x H ที่มุม (wx,wz)
// พิกเซลอยู่ในรูป ถ้าจุดกึ่งกลาง (x+0.5, z+0.5) อยู่ภายใน (กฎคู่-คี่) — ต้องตรงกับ tools/osm/build.mjs
export function raster(rings, wx, wz, W, H, out) {
  const m = out || new Uint8Array(W * H);
  const xs = [];
  for (let j = 0; j < H; j++) {
    const z = wz + j + 0.5;
    xs.length = 0;
    for (const r of rings) {
      const n = r.length >> 1;
      for (let i = 0, k = n - 1; i < n; k = i++) {
        const xi = r[2 * i], zi = r[2 * i + 1], xk = r[2 * k], zk = r[2 * k + 1];
        if ((zi > z) !== (zk > z)) xs.push(xi + ((z - zi) * (xk - xi)) / (zk - zi));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const a = Math.max(0, Math.ceil(xs[q] - 0.5 - wx)), b = Math.min(W - 1, Math.ceil(xs[q + 1] - 0.5 - wx) - 1);
      for (let i = a; i <= b; i++) m[j * W + i] ^= 1;
    }
  }
  return m;
}

// ระยะจากจุดถึงขอบรูปหลายเหลี่ยม
export function edgeDist(rings, px, pz) {
  let best = Infinity;
  for (const r of rings) {
    const n = r.length >> 1;
    for (let i = 0, k = n - 1; i < n; k = i++) {
      const ax = r[2 * k], az = r[2 * k + 1], bx = r[2 * i], bz = r[2 * i + 1];
      const dx = bx - ax, dz = bz - az;
      const L2 = dx * dx + dz * dz;
      let t = L2 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(px - ax - dx * t, pz - az - dz * t);
      if (d < best) best = d;
    }
  }
  return best;
}

// แปลงพิกเซล (อาร์เรย์ 0/1 ขนาด W x H) → สี่เหลี่ยมผืนผ้าน้อยที่สุดโดยประมาณ (รวมแถวที่เหมือนกัน)
export function rects(mask, W, H, val = 1) {
  const out = [];
  const open = new Map(); // "a,b" -> rect
  for (let j = 0; j <= H; j++) {
    const runs = new Set();
    if (j < H) {
      let i = 0;
      while (i < W) {
        if (mask[j * W + i] !== val) { i++; continue; }
        const a = i;
        while (i < W && mask[j * W + i] === val) i++;
        runs.add(a + "," + (i - 1));
      }
    }
    for (const [k, r] of open) if (!runs.has(k)) { out.push(r); open.delete(k); }
    for (const k of runs) {
      if (open.has(k)) open.get(k)[3] = j;
      else { const [a, b] = k.split(",").map(Number); open.set(k, [a, j, b, j]); }
    }
  }
  return out; // [i1, j1, i2, j2]
}

// ทิศ 0=N(-z) 1=E(+x) 2=S(+z) 3=W(-x)
export const DX = [0, 1, 0, -1], DZ = [-1, 0, 1, 0];
// facing_direction ของป้ายติดผนัง/บันไดลิง: 2=N 3=S 4=W 5=E
export const FACING = [2, 5, 3, 4];
// weirdo_direction ของบันได (ขึ้นไปทาง): 0=E 1=W 2=S 3=N
export const STAIR_UP = [3, 0, 2, 1];
export const CARD = ["north", "east", "south", "west"];
