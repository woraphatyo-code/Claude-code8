// รูปแบบข้อมูลแผนที่จริง (OpenStreetMap) ที่ใช้ร่วมกันระหว่างตัวแปลงข้อมูล (tools/osm/build.mjs) และตัวสร้างเมือง
// ข้อมูลแผนที่ © ผู้ร่วมพัฒนา OpenStreetMap (ODbL)
export const TILE = 256; // ขนาดช่องข้อมูล (เมตร) — 1 ช่อง = 4x4 ส่วน (ส่วนละ 64)
export const K = { BUILDING: 1, ROAD: 2, RAIL: 3, WATER: 4, WATERWAY: 5, AREA: 6, BARRIER: 7, NODE: 8, SIGN: 9 };
export const ENUMS = {
  building: ["yes", "house", "residential", "apartments", "commercial", "retail", "office", "industrial", "warehouse", "school", "university", "hospital", "temple", "church", "mosque", "hotel", "roof", "garage", "garages", "government", "public", "dormitory", "detached", "terrace", "shed", "train_station", "transportation", "civic", "kindergarten", "college", "construction", "service", "parking", "stadium", "shrine", "pagoda", "monastery", "semidetached_house", "bungalow", "hut", "kiosk", "supermarket", "mall", "carport", "other"],
  highway: ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service", "living_street", "pedestrian", "footway", "path", "cycleway", "steps", "track", "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link", "busway", "construction", "other"],
  railway: ["rail", "light_rail", "subway", "monorail", "tram", "narrow_gauge", "construction", "other"],
  waterway: ["river", "canal", "stream", "drain", "ditch", "other"],
  barrier: ["wall", "fence", "retaining_wall", "gate", "hedge", "guard_rail", "kerb", "other"],
  roof: ["flat", "gabled", "hipped", "pyramidal", "dome", "skillion", "round", "other"],
  area: ["park", "garden", "grass", "pitch", "parking", "school", "hospital", "university", "place_of_worship", "wood", "scrub", "playground", "sports_centre", "cemetery", "construction", "commercial", "residential", "industrial", "retail", "military", "marketplace", "golf_course", "stadium", "farmland", "meadow", "railway", "college", "kindergarten", "fuel", "bus_station", "platform", "pier", "wetland", "grave_yard", "recreation_ground", "plaza", "parking_space", "swimming_pool", "other"],
  node: ["traffic_signals", "crossing", "bus_stop", "street_lamp", "tree", "subway_entrance", "station", "poi", "other"],
  sign: ["street", "direction", "busstop"],
};
// ชนิดแกนบันได/ลิฟต์ (core): 0 บันไดเปิด 6x2, 1 บันไดหนีไฟมีผนัง 8x4, 2 บันได+ลิฟต์ 8x8, 3 บันไดลิง (ladder)
export const CORE = { OPEN: 0, SHAFT: 1, LIFT: 2, LADDER: 3 };

// ---- เข้ารหัส/ถอดรหัส ----
const ALPH = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64 = new Int16Array(128).fill(-1);
ALPH.split("").forEach((c, i) => (B64[c.charCodeAt(0)] = i));
function b64(s) {
  let n = s.length;
  while (n && s[n - 1] === "=") n--;
  const out = new Uint8Array(Math.floor((n * 3) / 4));
  let o = 0, buf = 0, bits = 0;
  for (let i = 0; i < n; i++) {
    buf = ((buf << 6) | B64[s.charCodeAt(i)]) & 0xffffff;
    bits += 6;
    if (bits >= 8) { bits -= 8; out[o++] = (buf >> bits) & 255; }
  }
  return out;
}

// ถอดรหัสข้อมูล 1 ช่อง (ox,oz = มุมช่อง) → รายการ feature
export function decodeTile(str, ox, oz) {
  const b = b64(str);
  let p = 0;
  const u = () => { let r = 0, m = 1, x; do { x = b[p++]; r += (x & 127) * m; m *= 128; } while (x & 128); return r; };
  const s = () => { const v = u(); return v & 1 ? -(v + 1) / 2 : v / 2; };
  const n = u();
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = { k: u(), t: u(), name: u() };
    let heights = false;
    switch (f.k) {
      case K.BUILDING: {
        f.F = u(); f.fh = u(); f.base = u(); f.sub = u(); f.roof = u(); f.flags = u(); f.id = u();
        const nc = u();
        f.cores = [];
        for (let c = 0; c < nc; c++) f.cores.push({ x: ox + s(), z: oz + s(), o: u(), type: u() });
        const ed = u();
        f.edir = ed;
        if (ed < 4) { f.ex = ox + s(); f.ez = oz + s(); }
        const np = u();
        f.pois = [];
        for (let c = 0; c < np; c++) f.pois.push({ name: u(), sub: u() });
        break;
      }
      case K.ROAD: { f.w = u() / 2; f.sw = u() / 2; const fl = u(); f.oneway = fl & 1; f.bridge = (fl >> 1) & 1; f.tunnel = (fl >> 2) & 1; heights = !!((fl >> 3) & 1); f.layer = s(); break; }
      case K.RAIL: { const fl = u(); f.bridge = fl & 1; f.tunnel = (fl >> 1) & 1; heights = !!((fl >> 2) & 1); f.layer = s(); break; }
      case K.WATERWAY: f.w = u(); break;
      case K.AREA: f.sub = u(); f.line = u(); break;
      case K.NODE: f.sub = u(); f.dir = u(); break;
      case K.SIGN: { f.face = u(); const nl = u(); f.lines = []; for (let c = 0; c < nl; c++) f.lines.push(u()); break; }
    }
    const nr = u();
    f.rings = [];
    if (heights) f.hs = [];
    for (let r = 0; r < nr; r++) {
      const np = u();
      const a = new Int32Array(np * 2);
      let px = ox, pz = oz;
      for (let j = 0; j < np; j++) { px += s(); pz += s(); a[2 * j] = px; a[2 * j + 1] = pz; }
      f.rings.push(a);
      if (heights) { const h = new Float32Array(np); for (let j = 0; j < np; j++) h[j] = u() / 2; f.hs.push(h); }
    }
    out[i] = f;
  }
  return out;
}
