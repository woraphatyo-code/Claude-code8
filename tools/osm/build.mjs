// แปลงข้อมูล OpenStreetMap (JSON จาก pbf2json.py หรือ Overpass) → โมดูลข้อมูลแบบบีบอัดสำหรับแอดออน
//   - ประมาณจำนวนชั้นของตึก, หาตำแหน่งบันได/ลิฟต์ (จุดที่ลึกที่สุดของตึก), ทางเข้า (ด้านที่ใกล้ถนน)
//   - ผูกชื่อร้าน/สถานที่ (POI) เข้ากับตึก, คำนวณความสูงทางยกระดับ/รถไฟฟ้า (ไล่ระดับขึ้นลงจากพื้น)
//   - สร้างป้ายชื่อถนนที่ทางแยก และป้ายบอกทาง "ไปทาง ..." ที่แยกใหญ่
// ใช้: node tools/osm/build.mjs <โฟลเดอร์ JSON> <โฟลเดอร์ปลายทาง เช่น Bangkok_BP/scripts/osm>
import { readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from "fs";
import { join } from "path";
import { ll, isOldTown, density, PLACE_M, LM_R, MAP_BB } from "../../Bangkok_BP/scripts/map.js";
import { ENUMS, TILE, K, CORE } from "../../Bangkok_BP/scripts/osm_format.js";
import { hash } from "../../Bangkok_BP/scripts/builder.js";

const [RAW, OUT] = process.argv.slice(2);
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);
const seen = new Set();
const els = [];
for (const f of readdirSync(RAW).filter((f) => f.endsWith(".json")).sort()) {
  const d = JSON.parse(readFileSync(join(RAW, f), "utf8"));
  for (const e of d.elements) {
    const id = e.type[0] + e.id;
    if (seen.has(id)) continue;
    seen.add(id);
    els.push(e);
  }
}
log("elements", els.length);

// ---------- ตารางชื่อ ----------
const names = [""], nameIdx = new Map([["", 0]]);
const nm = (s) => {
  if (!s) return 0;
  s = String(s).replace(/\s+/g, " ").trim().slice(0, 70);
  if (!s) return 0;
  if (!nameIdx.has(s)) { nameIdx.set(s, names.length); names.push(s); }
  return nameIdx.get(s);
};
// ชื่อไทย|อังกฤษ
const thName = (t) => t["name:th"] || t.name || "";
const fullName = (t) => {
  const th = thName(t), en = t["name:en"] || "";
  return th && en && en !== th ? th + "|" + en : th || en;
};
const en = (list, v) => { const i = ENUMS[list].indexOf(v); return i < 0 ? ENUMS[list].length - 1 : i; };
const num = (s) => { const v = parseFloat(String(s || "").replace(",", ".")); return isFinite(v) ? v : 0; };
const P = (g) => ll(g.lat, g.lon);
const ring = (geom) => {
  const pts = [];
  for (const g of geom) {
    if (!g) continue;
    const p = P(g);
    const l = pts[pts.length - 1];
    if (!l || l[0] !== p[0] || l[1] !== p[1]) pts.push(p);
  }
  return pts;
};
const closed = (g) => g && g.length > 3 && g[0] && g[g.length - 1] && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon;
const relRings = (e) => (e.members || []).filter((m) => m.type === "way" && m.geometry && (m.role === "outer" || m.role === "inner" || m.role === "")).map((m) => ring(m.geometry));
const isBridge = (t) => !!t.bridge && t.bridge !== "no";
const isTunnel = (t) => !!t.tunnel && t.tunnel !== "no" && t.tunnel !== "building_passage";

// ---------- จัดหมวดหมู่ ----------
const feats = [];
const buildings = [];
const roads = []; // {f, ids}
const rails = [];
const pois = [];
const AREA_KEYS = ["leisure", "landuse", "amenity", "natural"];
const SKIP_HW = new Set(["proposed", "elevator", "services", "platform", "corridor", "raceway", "bus_guideway", "abandoned", "rest_area", "bridleway"]);
const RAIL_OK = new Set(["rail", "light_rail", "subway", "monorail", "tram", "narrow_gauge", "construction"]);

function roadWidth(t, hw, lanes, oneway) {
  if (lanes > 0) return Math.max(3, Math.min(30, lanes * 3.25 + (!oneway && lanes >= 4 ? 1 : 0)));
  const D = { motorway: [20, 10.5], trunk: [16, 10], primary: [14, 9], secondary: [10, 7], tertiary: [8, 6.5], unclassified: [6, 5], residential: [6, 4.5], living_street: [5, 4], service: [4, 3.5], pedestrian: [5, 5], footway: [2, 2], path: [2, 2], cycleway: [2, 2], steps: [2, 2], track: [3, 3], busway: [4, 4], construction: [8, 8] };
  const base = hw.replace("_link", "");
  if (hw.endsWith("_link")) return oneway ? 6.5 : 8;
  const d = D[base] || [5, 4];
  return oneway ? d[1] : d[0];
}
function sidewalkW(hw, bridge) {
  if (bridge) return 0;
  if (["trunk", "primary", "secondary"].includes(hw)) return 3;
  if (hw === "tertiary") return 2.5;
  if (["residential", "unclassified", "living_street"].includes(hw)) return 1.5;
  return 0;
}

for (const e of els) {
  const t = e.tags || {};
  if (e.type === "node") {
    let kind = null, sub = "";
    if (t.highway === "traffic_signals") kind = "traffic_signals";
    else if (t.highway === "crossing" || (t.crossing && t.highway !== "traffic_signals")) kind = "crossing";
    else if (t.highway === "bus_stop") kind = "bus_stop";
    else if (t.highway === "street_lamp") kind = "street_lamp";
    else if (t.natural === "tree") kind = "tree";
    else if (t.railway === "subway_entrance" || t.railway === "train_station_entrance") kind = "subway_entrance";
    else if (t.railway === "station" || t.railway === "halt" || t.public_transport === "station") kind = "station";
    if (t.shop || t.amenity || t.tourism || t.office || t.leisure || t.historic) {
      sub = t.shop ? "shop:" + t.shop : t.amenity ? "amenity:" + t.amenity : t.tourism ? "tourism:" + t.tourism : t.office ? "office:" + t.office : t.leisure ? "leisure:" + t.leisure : "historic:" + t.historic;
      const [x, z] = P(e);
      const name = thName(t) || t.brand || "";
      if (!["amenity:bench", "amenity:waste_basket", "amenity:post_box", "amenity:parking_entrance", "amenity:drinking_water", "amenity:bicycle_parking", "amenity:motorcycle_parking", "amenity:vending_machine", "amenity:telephone", "amenity:parking"].includes(sub))
        pois.push({ x, z, name: nm(name), sub: nm(sub), named: !!name });
      if (!kind) kind = null;
    }
    if (!kind) continue;
    const [x, z] = P(e);
    feats.push({ k: K.NODE, t: en("node", kind), name: nm(kind === "subway_entrance" ? [t.name, t.ref && "ทางออก " + t.ref].filter(Boolean).join(" ") : fullName(t)), sub: nm(t.route_ref || t.ref || ""), dir: 0, pts: [[x, z]], id: e.id });
    continue;
  }
  const geomRings = e.type === "relation" ? relRings(e) : e.geometry ? [ring(e.geometry)] : [];
  if (!geomRings.length || !geomRings[0].length) continue;
  if (t.building && t.building !== "no" && !(t["building:part"])) {
    const rings = geomRings.filter((r) => r.length >= 3);
    if (!rings.length) continue;
    const b = {
      k: K.BUILDING, t: en("building", t.building), tname: t.building, lv: Math.round(num(t["building:levels"])), h: num(t.height),
      minLv: Math.round(num(t["building:min_level"] || t.min_level)), layer: Math.round(num(t.layer)),
      name: nm(fullName(t)), sub: nm(t.amenity ? "amenity:" + t.amenity : t.shop ? "shop:" + t.shop : t.religion ? "religion:" + t.religion : t.tourism ? "tourism:" + t.tourism : t.office ? "office:" + t.office : t.leisure ? "leisure:" + t.leisure : ""),
      roof: en("roof", t["roof:shape"] || "flat"), rings, id: e.id, pois: [],
    };
    feats.push(b);
    buildings.push(b);
    continue;
  }
  if (t.highway && e.type === "way" && t.area !== "yes" && !SKIP_HW.has(t.highway)) {
    const pts = [], ids = [];
    e.geometry.forEach((g, i) => {
      if (!g) return;
      const p = P(g);
      const l = pts[pts.length - 1];
      if (l && l[0] === p[0] && l[1] === p[1]) return;
      pts.push(p); ids.push(e.nodes ? e.nodes[i] : -1);
    });
    if (pts.length < 2) continue;
    const lanes = Math.round(num(t.lanes));
    const oneway = t.oneway === "yes" || t.oneway === "1" || t.junction === "roundabout" || t.highway === "motorway";
    const br = isBridge(t), tn = isTunnel(t);
    const f = {
      k: K.ROAD, t: en("highway", t.highway), hw: t.highway, lanes, oneway: oneway ? 1 : 0, bridge: br ? 1 : 0, tunnel: tn ? 1 : 0,
      layer: Math.max(-3, Math.min(6, Math.round(num(t.layer)))), name: nm(fullName(t)), thn: thName(t), pts, ids,
    };
    f.w = roadWidth(t, t.highway, lanes, oneway);
    f.sw = sidewalkW(t.highway, br || f.layer > 0);
    feats.push(f); roads.push(f);
    continue;
  }
  if (t.railway && e.type === "way" && RAIL_OK.has(t.railway)) {
    const tn = isTunnel(t) && !isBridge(t);
    if (tn && !["subway", "light_rail", "rail"].includes(t.railway)) continue; // อุโมงค์ที่ยังก่อสร้าง: ข้าม
    const pts = [], ids = [];
    e.geometry.forEach((g, i) => {
      if (!g) return;
      const p = P(g);
      const l = pts[pts.length - 1];
      if (l && l[0] === p[0] && l[1] === p[1]) return;
      pts.push(p); ids.push(e.nodes ? e.nodes[i] : -1);
    });
    if (pts.length < 2) continue;
    const f = { k: K.RAIL, t: en("railway", t.railway), bridge: isBridge(t) ? 1 : 0, tunnel: tn ? 1 : 0, layer: tn ? Math.min(-1, Math.round(num(t.layer)) || -1) : Math.max(-3, Math.min(6, Math.round(num(t.layer)))), name: nm(fullName(t)), pts, ids };
    feats.push(f); rails.push(f);
    continue;
  }
  if ((t.railway === "platform" || t.public_transport === "platform") && (closed(e.geometry) || e.type === "relation")) {
    feats.push({ k: K.AREA, t: en("area", "platform"), name: nm(fullName(t)), sub: 0, rings: geomRings, layer: Math.round(num(t.layer)) });
    continue;
  }
  if (t.waterway && e.type === "way" && !closed(e.geometry) && t.waterway !== "riverbank") {
    const def = { river: 40, canal: 10, stream: 4, drain: 3, ditch: 2 }[t.waterway] || 3;
    feats.push({ k: K.WATERWAY, t: en("waterway", t.waterway), w: Math.max(1, Math.min(60, Math.round(num(t.width)) || def)), name: nm(fullName(t)), pts: geomRings[0] });
    continue;
  }
  if (t.natural === "water" || t.waterway === "riverbank" || t.landuse === "reservoir" || t.landuse === "basin" || (t.waterway && e.type === "relation")) {
    feats.push({ k: K.WATER, t: t.water === "river" || t.waterway === "riverbank" ? 2 : 0, name: nm(fullName(t)), rings: geomRings });
    continue;
  }
  if (t.leisure === "swimming_pool" && closed(e.geometry)) {
    feats.push({ k: K.WATER, t: 1, name: 0, rings: geomRings });
    continue;
  }
  if (t.barrier && e.type === "way") {
    feats.push({ k: K.BARRIER, t: en("barrier", t.barrier), name: 0, pts: geomRings[0] });
    continue;
  }
  if (t.man_made === "pier" || (t.man_made === "bridge" && closed(e.geometry))) {
    feats.push({ k: K.AREA, t: en("area", "pier"), name: nm(fullName(t)), sub: 0, rings: geomRings, line: !closed(e.geometry) && e.type === "way" ? 1 : 0 });
    continue;
  }
  let area = null;
  for (const key of AREA_KEYS) if (t[key]) { area = t[key]; break; }
  if (t.landuse === "religious") area = "place_of_worship";
  if (t.amenity === "parking" && t.parking === "multi-storey") area = "parking";
  if (area && (e.type === "relation" || closed(e.geometry))) {
    feats.push({ k: K.AREA, t: en("area", area), name: nm(fullName(t)), sub: nm(t.religion || t.sport || ""), rings: geomRings });
  }
}
log("features", feats.length, "buildings", buildings.length, "roads", roads.length, "rails", rails.length, "pois", pois.length);

// ---------- เรขาคณิต ----------
function bboxOf(rings) {
  let x1 = Infinity, z1 = Infinity, x2 = -Infinity, z2 = -Infinity;
  for (const r of rings) for (const [x, z] of r) { if (x < x1) x1 = x; if (z < z1) z1 = z; if (x > x2) x2 = x; if (z > z2) z2 = z; }
  return [x1, z1, x2, z2];
}
function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
  return Math.abs(a / 2);
}
function inPoly(rings, x, z) {
  let c = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, zi] = r[i], [xj, zj] = r[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
  }
  return c;
}
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + dx * t, qz = az + dz * t;
  return [Math.hypot(px - qx, pz - qz), qx, qz, t];
}
// ราสเตอร์รูปหลายเหลี่ยม (กึ่งกลางพิกเซล) — ต้องตรงกับฝั่งเกม (gen2.js)
function raster(rings, x1, z1, W, H) {
  const m = new Uint8Array(W * H);
  const xs = [];
  for (let j = 0; j < H; j++) {
    const z = z1 + j + 0.5;
    xs.length = 0;
    for (const r of rings) {
      for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
        const [xi, zi] = r[i], [xk, zk] = r[k];
        if ((zi > z) !== (zk > z)) xs.push(xi + ((z - zi) * (xk - xi)) / (zk - zi));
      }
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const a = Math.max(0, Math.ceil(xs[q] - 0.5 - x1)), b = Math.min(W - 1, Math.ceil(xs[q + 1] - 0.5 - x1) - 1);
      for (let i = a; i <= b; i++) m[j * W + i] ^= 1;
    }
  }
  return m;
}

// ---------- กริดเชิงพื้นที่ของถนน (หาทางเข้าตึก / ป้าย) ----------
const G = 32;
const roadGrid = new Map();
const gk = (x, z) => Math.floor(x / G) + "," + Math.floor(z / G);
roads.forEach((f, fi) => {
  if (f.tunnel) return;
  for (let i = 0; i + 1 < f.pts.length; i++) {
    const [ax, az] = f.pts[i], [bx, bz] = f.pts[i + 1];
    const seen2 = new Set();
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (G / 2)));
    for (let s = 0; s <= n; s++) {
      const k = gk(ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n);
      if (seen2.has(k)) continue;
      seen2.add(k);
      if (!roadGrid.has(k)) roadGrid.set(k, []);
      roadGrid.get(k).push([fi, i]);
    }
  }
});
function nearRoad(x, z, R, pred) {
  let best = null;
  const r = Math.ceil(R / G);
  const cx = Math.floor(x / G), cz = Math.floor(z / G);
  const done = new Set();
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const list = roadGrid.get(cx + dx + "," + (cz + dz));
    if (!list) continue;
    for (const [fi, i] of list) {
      const key = fi * 100000 + i;
      if (done.has(key)) continue;
      done.add(key);
      const f = roads[fi];
      if (pred && !pred(f)) continue;
      const [ax, az] = f.pts[i], [bx, bz] = f.pts[i + 1];
      const [d, qx, qz] = segDist(x, z, ax, az, bx, bz);
      if (d < R && (!best || d < best.d)) best = { d, qx, qz, f, i };
    }
  }
  return best;
}
const groundRoad = (f) => !f.bridge && !f.tunnel && f.layer <= 0;

// ---------- จำนวนชั้น ----------
function estFloors(b, area, cx, cz) {
  if (b.lv > 0) return Math.min(90, b.lv);
  if (b.h > 0) return Math.max(1, Math.min(90, Math.round(b.h / 3.6)));
  const r = hash(b.id % 1000000007, 5);
  const r2 = hash(b.id % 1000000007, 6);
  const dens = density(cx, cz);
  const old = isOldTown(cx, cz);
  let F;
  switch (b.tname) {
    case "house": case "detached": case "semidetached_house": case "bungalow": F = r < 0.25 ? 1 : r < 0.92 ? 2 : 3; break;
    case "hut": case "shed": case "kiosk": case "garage": case "garages": case "carport": case "roof": case "service": F = 1; break;
    case "terrace": F = 3 + (r < 0.5 ? 1 : 0); break;
    case "apartments": case "residential": case "dormitory": case "hotel":
      F = area < 250 ? 3 + Math.floor(r * 3) : area < 1200 ? 5 + Math.floor(r * (4 + dens * 14)) : area < 3500 ? 8 + Math.floor(r * (6 + dens * 36)) : 5 + Math.floor(r * (4 + dens * 8)); break;
    case "commercial": case "retail": case "office": case "supermarket": case "mall":
      F = area < 220 ? 3 + Math.floor(r * 2) : area < 1200 ? 4 + Math.floor(r * (2 + dens * 16)) : area > 6000 ? 4 + Math.floor(r * 4) : 5 + Math.floor(r * (4 + dens * 40)); break;
    case "school": case "college": case "kindergarten": F = area < 300 ? 2 : 3 + Math.floor(r * 2); break;
    case "university": F = 3 + Math.floor(r * 6); break;
    case "hospital": F = area < 500 ? 3 : 5 + Math.floor(r * 10); break;
    case "government": case "public": case "civic": F = 2 + Math.floor(r * 5); break;
    case "temple": case "shrine": case "pagoda": case "monastery": case "church": case "mosque": F = 1; break;
    case "warehouse": case "industrial": F = 1; break;
    case "parking": F = 4 + Math.floor(r * 5); break;
    case "train_station": case "transportation": F = 2; break;
    case "construction": F = 6 + Math.floor(r * 20); break;
    default:
      F = area < 35 ? 1 : area < 160 ? 2 + Math.floor(r * 3) : area < 600 ? 3 + Math.floor(r * (2 + dens * 6)) : area < 2500 ? 4 + Math.floor(r * (2 + dens * 22)) : 3 + Math.floor(r2 * (3 + dens * 10));
  }
  if (old) F = Math.min(F, 4);
  return Math.max(1, Math.min(90, F));
}
const TALL1 = new Set(["temple", "shrine", "pagoda", "monastery", "church", "mosque", "warehouse", "industrial", "stadium"]);

// ---------- วิเคราะห์ตึก: ชั้น / แกนบันได-ลิฟต์ / ทางเข้า ----------
const IN_LM = (x, z) => LM_R.some((l) => !l.overlay && x >= l.bb[0] && x <= l.bb[2] && z >= l.bb[1] && z <= l.bb[3]);
let nCores = 0, nLift = 0, nLadder = 0, skippedLm = 0;
const bGrid = new Map();
for (const b of buildings) {
  const [x1, z1, x2, z2] = bboxOf(b.rings);
  b.bb = [x1, z1, x2, z2];
  let area = 0;
  for (const r of b.rings) area += ringArea(r);
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  b.area = area;
  b.inLm = IN_LM(cx, cz);
  if (b.inLm) skippedLm++;
  b.F = estFloors(b, area, cx, cz);
  b.fh = TALL1.has(b.tname) && b.lv <= 1 ? (b.tname === "temple" || b.tname === "church" || b.tname === "mosque" ? 7 : 6) : 4;
  if (b.tname === "roof" || b.tname === "carport") b.fh = 4;
  b.base = Math.max(0, b.minLv) * 4;
  if ((b.tname === "train_station" || b.tname === "transportation") && b.layer >= 1) b.flags = 2; // สถานีลอยฟ้า
  else b.flags = 0;
  b.cores = [];
  // ทางเข้า: ด้านที่ใกล้ถนนที่สุด
  let bestE = null;
  for (const r of b.rings.slice(0, 1)) {
    for (let i = 0; i < r.length; i++) {
      const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length];
      const L = Math.hypot(bx - ax, bz - az);
      for (let s = 0.5; s < L; s += 2) {
        const px = ax + ((bx - ax) * s) / L, pz = az + ((bz - az) * s) / L;
        const nr = nearRoad(px, pz, 40, (f) => !f.tunnel && f.layer <= 0 && !f.bridge);
        if (nr && (!bestE || nr.d < bestE.d)) bestE = { d: nr.d, px, pz, qx: nr.qx, qz: nr.qz };
      }
    }
  }
  if (bestE) {
    const dx = bestE.qx - bestE.px, dz = bestE.qz - bestE.pz;
    b.edir = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0; // 0=N 1=E 2=S 3=W
    b.ex = Math.floor(bestE.px - (b.edir === 1 ? 0.5 : b.edir === 3 ? -0.5 : 0));
    b.ez = Math.floor(bestE.pz - (b.edir === 2 ? 0.5 : b.edir === 0 ? -0.5 : 0));
  } else b.edir = 4;
  // กริดตึก (หา POI)
  for (let gx = Math.floor(x1 / G); gx <= Math.floor(x2 / G); gx++) for (let gz = Math.floor(z1 / G); gz <= Math.floor(z2 / G); gz++) {
    const k = gx + "," + gz;
    if (!bGrid.has(k)) bGrid.set(k, []);
    bGrid.get(k).push(b);
  }
  if (b.F < 2 || b.inLm || b.flags & 2 || b.tname === "construction") continue;
  // แกนบันได: ราสเตอร์ + ระยะห่างจากขอบ
  const W = x2 - x1 + 2, H = z2 - z1 + 2;
  if (W * H > 600000) continue;
  const m = raster(b.rings, x1, z1, W, H);
  const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? 0 : m[j * W + i]);
  // free = อยู่ในตึกและไม่ใช่ผนัง (ไม่มีเพื่อนบ้าน 8 ทิศอยู่นอกตึก)
  const free = new Uint8Array(W * H);
  const dt = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    dt[k] = m[k] ? 1e9 : 0;
    if (!m[k]) continue;
    let ok = 1;
    for (let dj = -1; dj <= 1 && ok; dj++) for (let di = -1; di <= 1; di++) if (!at(i + di, j + dj)) { ok = 0; break; }
    free[k] = ok;
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    if (!dt[k]) continue;
    let v = dt[k];
    v = Math.min(v, (i ? dt[k - 1] : 0) + 1, (j ? dt[k - W] : 0) + 1, (i && j ? dt[k - W - 1] : 0) + 1.414, (j && i < W - 1 ? dt[k - W + 1] : 0) + 1.414);
    dt[k] = v;
  }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) {
    const k = j * W + i;
    if (!dt[k]) continue;
    let v = dt[k];
    v = Math.min(v, (i < W - 1 ? dt[k + 1] : 0) + 1, (j < H - 1 ? dt[k + W] : 0) + 1, (i < W - 1 && j < H - 1 ? dt[k + W + 1] : 0) + 1.414, (j < H - 1 && i ? dt[k + W - 1] : 0) + 1.414);
    dt[k] = v;
  }
  const used = new Uint8Array(W * H);
  const freeAt = (i, j) => i >= 0 && j >= 0 && i < W && j < H && free[j * W + i] && !used[j * W + i];
  // ช่องว่างตามแบบ (u,v) → (i,j) ตามทิศ o
  const fits = (oi, oj, o, u1, v1, u2, v2) => {
    for (let v = v1; v <= v2; v++) for (let u = u1; u <= u2; u++) {
      const i = o ? oi + v : oi + u, j = o ? oj + u : oj + v;
      if (!freeAt(i, j)) return false;
    }
    return true;
  };
  const mark = (oi, oj, o, u1, v1, u2, v2) => {
    for (let v = v1 - 1; v <= v2 + 1; v++) for (let u = u1 - 1; u <= u2 + 2; u++) {
      const i = o ? oi + v : oi + u, j = o ? oj + u : oj + v;
      if (i >= 0 && j >= 0 && i < W && j < H) used[j * W + i] = 1;
    }
  };
  const cand = [];
  for (let k = 0; k < W * H; k++) if (free[k]) cand.push(k);
  cand.sort((a, b2) => dt[b2] - dt[a]);
  const wantLift = b.F >= 5;
  const tryAt = (k, types) => {
    const pi = k % W, pj = (k / W) | 0;
    for (const type of types) {
      for (const o of [0, 1]) {
        let oi, oj, ok;
        if (type === CORE.LIFT) { oi = o ? pi - 4 : pi - 4; oj = o ? pj - 4 : pj - 4; ok = fits(oi, oj, o, 0, 0, 7, 7) && fits(oi, oj, o, 8, 1, 8, 7); if (ok) mark(oi, oj, o, 0, 0, 7, 7); }
        else if (type === CORE.SHAFT) { oi = o ? pi - 2 : pi - 4; oj = o ? pj - 4 : pj - 2; ok = fits(oi, oj, o, 0, 0, 7, 3) && fits(oi, oj, o, 8, 2, 8, 2); if (ok) mark(oi, oj, o, 0, 0, 7, 3); }
        else if (type === CORE.OPEN) { oi = o ? pi - 1 : pi - 3; oj = o ? pj - 3 : pj - 1; ok = fits(oi, oj, o, 0, 0, 5, 1); if (ok) mark(oi, oj, o, 0, 0, 5, 1); }
        else { oi = pi; oj = pj; ok = o === 0 && freeAt(pi, pj) && freeAt(pi + 1, pj); if (ok) mark(oi, oj, 0, 0, 0, 1, 0); }
        if (ok) return { x: x1 + oi, z: z1 + oj, o, type };
        if (type === CORE.LADDER) break;
      }
    }
    return null;
  };
  const types1 = wantLift ? [CORE.LIFT, CORE.SHAFT, CORE.OPEN, CORE.LADDER] : b.F >= 4 && area > 300 ? [CORE.SHAFT, CORE.OPEN, CORE.LADDER] : [CORE.OPEN, CORE.LADDER];
  for (let q = 0; q < Math.min(cand.length, 300); q++) {
    const c = tryAt(cand[q], types1);
    if (c) { b.cores.push(c); break; }
  }
  // ตึกใหญ่: บันไดหนีไฟเพิ่ม (ห่างกันอย่างน้อย 35 ม.)
  if (b.cores.length && area > 1800) {
    for (let q = 0; q < cand.length && b.cores.length < 4; q += 3) {
      const k = cand[q];
      const px = x1 + (k % W), pz = z1 + ((k / W) | 0);
      if (b.cores.some((c) => Math.hypot(c.x - px, c.z - pz) < 35)) continue;
      const c = tryAt(k, [CORE.SHAFT, CORE.OPEN]);
      if (c) b.cores.push(c);
    }
  }
  nCores += b.cores.length;
  if (b.cores.some((c) => c.type === CORE.LIFT)) nLift++;
  if (b.cores.some((c) => c.type === CORE.LADDER)) nLadder++;
}
log("cores", nCores, "with lift", nLift, "ladder", nLadder, "inLandmark", skippedLm);

// ---------- POI → ตึก ----------
let poiIn = 0, poiNear = 0;
for (const p of pois) {
  const list = bGrid.get(Math.floor(p.x / G) + "," + Math.floor(p.z / G)) || [];
  let hit = list.find((b) => p.x >= b.bb[0] && p.x <= b.bb[2] && p.z >= b.bb[1] && p.z <= b.bb[3] && inPoly(b.rings, p.x + 0.5, p.z + 0.5));
  if (hit) poiIn++;
  else {
    let bd = 15;
    for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) {
      for (const b of bGrid.get(Math.floor(p.x / G) + gx + "," + (Math.floor(p.z / G) + gz)) || []) {
        if (p.x < b.bb[0] - bd || p.x > b.bb[2] + bd || p.z < b.bb[1] - bd || p.z > b.bb[3] + bd) continue;
        const r = b.rings[0];
        for (let i = 0; i < r.length; i++) {
          const [d] = segDist(p.x, p.z, r[i][0], r[i][1], r[(i + 1) % r.length][0], r[(i + 1) % r.length][1]);
          if (d < bd) { bd = d; hit = b; }
        }
      }
    }
    if (hit) poiNear++;
  }
  if (hit && hit.pois.length < 4) hit.pois.push(p);
}
for (const b of buildings) b.pois.sort((a, c) => (c.named ? 1 : 0) - (a.named ? 1 : 0));
log("poi in building", poiIn, "near", poiNear);

// ---------- ความสูงทางยกระดับ / รางลอยฟ้า (Dijkstra แบบจำกัดความชัน) ----------
function elevate(list, target, slope) {
  const adj = new Map();
  const H = new Map(); // ความสูงเริ่มต้น: พื้น = 0, ทางยกระดับ = ความสูงเป้าหมาย (มากสุดของเส้นที่ผ่าน)
  const ground = new Set();
  for (const f of list) {
    const elev = f.bridge || f.layer >= 2;
    const cap = elev ? target(f) : 0;
    for (let i = 0; i < f.ids.length; i++) {
      const id = f.ids[i];
      if (id < 0) continue;
      if (!adj.has(id)) { adj.set(id, []); H.set(id, 0); }
      if (!elev) ground.add(id);
      else H.set(id, Math.max(H.get(id), cap));
      if (i) {
        const a = f.ids[i - 1];
        if (a < 0) continue;
        const L = Math.hypot(f.pts[i][0] - f.pts[i - 1][0], f.pts[i][1] - f.pts[i - 1][1]);
        adj.get(id).push([a, L]); adj.get(a).push([id, L]);
      }
    }
  }
  for (const id of ground) H.set(id, 0);
  // Dijkstra แบบง่าย (heap)
  const heap = [];
  const push = (h, id) => { heap.push([h, id]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0]; const last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  for (const [id, h] of H) if (isFinite(h)) push(h, id);
  const done = new Set();
  while (heap.length) {
    const [h, id] = pop();
    if (done.has(id) || h > H.get(id)) continue;
    done.add(id);
    for (const [n, L] of adj.get(id)) {
      const nh = h + slope * L;
      if (nh < H.get(n)) { H.set(n, nh); push(nh, n); }
    }
  }
  let ne = 0;
  for (const f of list) {
    if (!(f.bridge || f.layer >= 2)) continue;
    const cap = target(f);
    f.hs = f.ids.map((id, i) => {
      if (id < 0) return cap;
      const h = H.get(id);
      return Math.max(0, Math.min(isFinite(h) ? h : cap, 120));
    });
    if (f.hs.some((h) => h > 0.5)) { f.hasH = 1; ne++; }
    else { f.hasH = 1; }
  }
  return ne;
}
const EXPRESS = new Set(["motorway", "motorway_link", "trunk", "trunk_link"]);
log("elevated roads", elevate(roads.filter((f) => !f.tunnel), (f) => {
  const L = Math.max(1, f.layer);
  const ex = EXPRESS.has(f.hw);
  return L === 1 ? (ex ? 12 : 7) : L === 2 ? (ex ? 18 : 13) : (ex ? 18 : 13) + 6 * (L - 2);
}, 0.065));
log("elevated rails", elevate(rails.filter((f) => !f.tunnel), (f) => {
  const L = Math.max(1, f.layer);
  const tt = ENUMS.railway[f.t];
  if (tt === "rail") return L >= 4 ? 22 : 16;
  return L <= 3 ? 12 : 12 + 5 * (L - 3);
}, 0.04));

// ---------- ทิศของไฟจราจร (ตามถนนที่ผ่านจุดนั้น) ----------
const nodeRoads = new Map();
roads.forEach((f) => f.ids.forEach((id, i) => { if (id >= 0) { if (!nodeRoads.has(id)) nodeRoads.set(id, []); nodeRoads.get(id).push([f, i]); } }));
for (const f of feats) {
  if (f.k !== K.NODE) continue;
  const list = nodeRoads.get(f.id);
  if (!list || !list.length) continue;
  // ถนนใหญ่สุดที่ผ่าน
  const rank = (hw) => ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential"].indexOf(hw.replace("_link", "")) + 1 || 9;
  list.sort((a, b) => rank(a[0].hw) - rank(b[0].hw));
  const [r, i] = list[0];
  const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(r.pts.length - 1, i + 1)];
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  f.dir = Math.round((((ang % Math.PI) + Math.PI) % Math.PI) / Math.PI * 180) % 180; // 0..179 องศา
}

// ---------- ไฟจราจรที่แยกใหญ่ที่แผนที่ไม่ได้ระบุ (OSM ในกรุงเทพฯ ใส่ไฟจราจรไว้น้อย) ----------
{
  const SIG_T = ENUMS.node.indexOf("traffic_signals");
  const grid = new Map();
  const gk = (x, z) => Math.floor(x / 64) + "," + Math.floor(z / 64);
  const addG = (x, z) => { const k = gk(x, z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([x, z]); };
  const near = (x, z, R) => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const [a, b] of grid.get(Math.floor(x / 64) + dx + "," + (Math.floor(z / 64) + dz)) || []) if (Math.hypot(a - x, b - z) < R) return true;
    return false;
  };
  for (const f of feats) if (f.k === K.NODE && f.t === SIG_T) addG(f.pts[0][0], f.pts[0][1]);
  const BIG = { trunk: 3, primary: 3, secondary: 2, tertiary: 1 };
  const cand = [];
  for (const [id, list] of nodeRoads) {
    const g = list.filter(([f]) => BIG[f.hw] && !f.bridge && !f.tunnel && f.layer <= 0);
    if (g.length < 2) continue;
    let arms = 0, score = 0;
    const ways = new Set();
    for (const [f, i] of g) {
      ways.add(f.thn || f);
      if (i > 0) arms++;
      if (i < f.pts.length - 1) arms++;
      score = Math.max(score, BIG[f.hw]);
    }
    if (arms < 3 || ways.size < 2) continue;
    const [r, i] = g.sort((a, b) => BIG[b[0].hw] - BIG[a[0].hw])[0];
    const a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(r.pts.length - 1, i + 1)];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const dir = Math.round((((ang % Math.PI) + Math.PI) % Math.PI) / Math.PI * 180) % 180;
    const total = g.reduce((s, [f]) => s + BIG[f.hw], 0);
    cand.push({ x: r.pts[i][0], z: r.pts[i][1], dir, total, score });
  }
  cand.sort((a, b) => b.total - a.total);
  let added = 0;
  for (const c of cand) {
    if (c.total < 3 || near(c.x, c.z, 60)) continue;
    feats.push({ k: K.NODE, t: SIG_T, name: 0, sub: 0, dir: c.dir, pts: [[c.x, c.z]], id: -1 });
    addG(c.x, c.z);
    added++;
  }
  log(`inferred traffic signals ${added}`);
}

// ---------- ป้ายชื่อถนนที่ทางแยก + ป้ายบอกทาง ----------
const NAMED = new Set(["trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street"]);
const MAJOR = new Set(["trunk", "primary", "secondary"]);
const signs = [];
const signGrid = new Map();
const nearSign = (x, z, R, kind) => {
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const s of signGrid.get(Math.floor(x / 64) + dx + "," + (Math.floor(z / 64) + dz)) || []) if (s.kind === kind && Math.hypot(s.x - x, s.z - z) < R) return s;
  return null;
};
const addSign = (s) => { signs.push(s); const k = Math.floor(s.x / 64) + "," + Math.floor(s.z / 64); if (!signGrid.has(k)) signGrid.set(k, []); signGrid.get(k).push(s); };
const onRoad = (x, z) => !!nearRoad(x, z, 25, (f) => !f.tunnel && !f.bridge && f.layer <= 0 && f.w >= 3.5 && segDistToRoad(f, x, z) < f.w / 2 + 0.6);
function segDistToRoad(f, x, z) {
  let d = Infinity;
  for (let i = 0; i + 1 < f.pts.length; i++) d = Math.min(d, segDist(x, z, f.pts[i][0], f.pts[i][1], f.pts[i + 1][0], f.pts[i + 1][1])[0]);
  return d;
}
const faceOf = (dx, dz) => (Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0); // 0N 1E 2S 3W
// จุดบนแขนถนน ห่างจากแยก dist เมตร
function armPoint(f, i, step, dist) {
  let acc = 0, k = i;
  while (k + step >= 0 && k + step < f.pts.length) {
    const a = f.pts[k], b = f.pts[k + step];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (acc + L >= dist) { const t = (dist - acc) / L; return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, ux: (b[0] - a[0]) / L, uz: (b[1] - a[1]) / L }; }
    acc += L; k += step;
  }
  return null;
}
const shortName = (s) => {
  const th = String(typeof s === "number" ? names[s] : s).split("|")[0];
  return th.replace(/^ถนน\s*/, "ถ.").replace(/^ซอย\s*/, "ซ.");
};
let nStreet = 0, nDir = 0;
for (const [id, list] of nodeRoads) {
  const named = list.filter(([f]) => f.name && NAMED.has(f.hw) && !f.bridge && !f.tunnel && f.layer <= 0);
  const distinct = [...new Set(named.map(([f]) => f.thn))];
  if (distinct.length < 2) continue;
  const [jx, jz] = named[0][0].pts[named[0][1]];
  // แขนทั้งหมดของแยก
  const arms = [];
  for (const [f, i] of list) {
    if (f.bridge || f.tunnel || f.layer > 0 || !NAMED.has(f.hw.replace("_link", "")) && !f.hw.endsWith("_link")) continue;
    for (const step of [1, -1]) {
      const j = i + step;
      if (j < 0 || j >= f.pts.length) continue;
      const a = armPoint(f, i, step, 6);
      if (!a) continue;
      arms.push({ f, i, step, ux: a.ux, uz: a.uz });
    }
  }
  if (arms.length < 2) continue;
  // ป้ายชื่อถนน (เสามุมแยก): เลือกคู่แขนต่างชื่อที่ทำมุมใกล้ 90°
  if (!nearSign(jx, jz, 45, "street")) {
    let best = null;
    for (const a of arms) for (const b of arms) {
      if (a.f.thn === b.f.thn) continue;
      const cos = a.ux * b.ux + a.uz * b.uz;
      if (cos < -0.8) continue;
      const sc = Math.abs(cos);
      if (!best || sc < best.sc) best = { a, b, sc };
    }
    if (best) {
      const { a, b } = best;
      let bx = a.ux + b.ux, bz = a.uz + b.uz;
      const L = Math.hypot(bx, bz);
      bx /= L; bz /= L;
      const half = Math.acos(Math.max(-1, Math.min(1, a.ux * b.ux + a.uz * b.uz))) / 2;
      let d = (Math.max(a.f.w, b.f.w) / 2 + 1.6) / Math.max(0.3, Math.sin(half));
      d = Math.min(d, 22);
      let sx = jx + bx * d, sz = jz + bz * d;
      let tries = 0;
      while (onRoad(sx, sz) && tries++ < 4) { sx += bx * 1.5; sz += bz * 1.5; }
      if (tries <= 4) {
        addSign({ kind: "street", t: 0, x: Math.round(sx), z: Math.round(sz), face: 0, lines: [a.f.name, b.f.name], dirs: [Math.round(Math.atan2(a.uz, a.ux) * 180 / Math.PI + 360) % 360, Math.round(Math.atan2(b.uz, b.ux) * 180 / Math.PI + 360) % 360] });
        nStreet++;
      }
    }
  }
  // ป้ายบอกทาง (แยกใหญ่): หนึ่งป้ายต่อแขนที่มีรถวิ่งเข้าหาแยก
  if (!named.some(([f]) => MAJOR.has(f.hw)) || arms.length < 3) continue;
  for (const a of arms) {
    if (!MAJOR.has(a.f.hw) && a.f.hw !== "tertiary") continue;
    if (a.f.oneway && a.step === 1) continue; // ทางเดียวที่วิ่งออกจากแยก
    if (nearSign(jx + a.ux * 25, jz + a.uz * 25, 30, "dir")) continue;
    const p = armPoint(a.f, a.i, a.step, 28);
    if (!p) continue;
    // รถวิ่งเข้าแยก: ทิศ t = -arm; ฝั่งซ้ายของผู้ขับ (ไทยชิดซ้าย) = (tz, -tx)
    const tx = -p.ux, tz = -p.uz;
    const lx = tz, lz = -tx;
    let off = a.f.w / 2 + 1.5 + (a.f.oneway ? 0 : 0);
    let sx = p.x + lx * off, sz = p.z + lz * off;
    let tries = 0;
    while (onRoad(sx, sz) && tries++ < 5) { sx += lx * 1.5; sz += lz * 1.5; }
    if (tries > 5) continue;
    const lines = [];
    const used = new Set();
    for (const b of arms) {
      if (b === a || (b.f === a.f && Math.abs(b.ux * a.ux + b.uz * a.uz) > 0.9)) continue;
      if (b.f.oneway && b.step === -1) continue; // ห้ามเข้า
      const cross = b.ux * lx + b.uz * lz; // >0 = เลี้ยวซ้าย
      const dot = b.ux * tx + b.uz * tz;
      const arrow = dot > 0.75 ? "↑" : cross > 0 ? "←" : "→";
      if (dot < -0.7) continue; // กลับรถ
      // ปลายทาง: ย่าน/สถานที่ในทิศนั้น
      let best = null;
      for (const pl of PLACE_M) {
        const vx = pl.x - jx, vz = pl.z - jz;
        const D = Math.hypot(vx, vz);
        if (D < 350 || D > 7000) continue;
        const c = (vx * b.ux + vz * b.uz) / D;
        if (c < 0.8) continue;
        const sc = D * (1 + (1 - c) * 6);
        if (!best || sc < best.sc) best = { sc, name: pl.name, D };
      }
      const dest = best ? `${best.name} ${best.D >= 1000 ? (best.D / 1000).toFixed(1) + " กม." : Math.round(best.D / 100) * 100 + " ม."}` : shortName(b.f.name);
      if (used.has(arrow + dest)) continue;
      used.add(arrow + dest);
      lines.push({ arrow, text: `${arrow} ${dest}`, ord: arrow === "↑" ? 0 : arrow === "←" ? 1 : 2 });
    }
    if (!lines.length) continue;
    lines.sort((q, w) => q.ord - w.ord);
    addSign({ kind: "dir", t: 1, x: Math.round(sx), z: Math.round(sz), face: faceOf(p.ux, p.uz), lines: [nm("ไปทาง · " + shortName(a.f.name)), ...lines.slice(0, 3).map((l) => nm(l.text))] });
    nDir++;
  }
}
log("street signs", nStreet, "direction signs", nDir);
for (const s of signs) {
  const f = { k: K.SIGN, t: s.t, name: 0, face: s.face, lines: s.lines, pts: [[s.x, s.z]] };
  if (s.dirs) f.lines = [...s.lines, ...s.dirs.map((d) => d + 1)]; // ชื่อ 2 ชื่อ + มุม 2 ค่า (+1)
  feats.push(f);
}

// ---------- ตัดตามช่อง + เข้ารหัส ----------
class W {
  constructor() { this.b = []; }
  u(n) { n = Math.max(0, Math.round(n)); while (n >= 128) { this.b.push((n & 127) | 128); n = Math.floor(n / 128); } this.b.push(n); }
  s(n) { n = Math.round(n); this.u(n < 0 ? -2 * n - 1 : 2 * n); }
}
// ตัดเส้น: เก็บเฉพาะช่วงที่ผ่านกรอบ (เผื่อขอบ)
function clipLine(pts, hs, R) {
  const out = [];
  let cur = null;
  const hit = (a, b) => !(Math.max(a[0], b[0]) < R[0] || Math.min(a[0], b[0]) > R[2] || Math.max(a[1], b[1]) < R[1] || Math.min(a[1], b[1]) > R[3]);
  for (let i = 0; i + 1 < pts.length; i++) {
    if (hit(pts[i], pts[i + 1])) {
      if (!cur) { cur = { pts: [pts[i]], hs: hs ? [hs[i]] : null }; out.push(cur); }
      cur.pts.push(pts[i + 1]);
      if (hs) cur.hs.push(hs[i + 1]);
    } else cur = null;
  }
  if (pts.length === 1 && pts[0][0] >= R[0] && pts[0][0] <= R[2] && pts[0][1] >= R[1] && pts[0][1] <= R[3]) out.push({ pts, hs });
  return out;
}
// ตัดรูปหลายเหลี่ยม (Sutherland–Hodgman ต่อวง)
function clipPoly(r, R) {
  let [x1, z1, x2, z2] = R;
  const bb = bboxOf([r]);
  if (bb[0] >= x1 && bb[2] <= x2 && bb[1] >= z1 && bb[3] <= z2) return r;
  if (bb[2] < x1 || bb[0] > x2 || bb[3] < z1 || bb[1] > z2) return null;
  let pts = r;
  const edges = [[(p) => p[0] >= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]], [(p) => p[0] <= x2, (a, b) => [x2, a[1] + ((b[1] - a[1]) * (x2 - a[0])) / (b[0] - a[0])]], [(p) => p[1] >= z1, (a, b) => [a[0] + ((b[0] - a[0]) * (z1 - a[1])) / (b[1] - a[1]), z1]], [(p) => p[1] <= z2, (a, b) => [a[0] + ((b[0] - a[0]) * (z2 - a[1])) / (b[1] - a[1]), z2]]];
  for (const [inside, cut] of edges) {
    const o = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ia = inside(a), ib = inside(b);
      if (ia) o.push(a);
      if (ia !== ib) o.push(cut(a, b).map(Math.round));
    }
    pts = o;
    if (pts.length < 3) return null;
  }
  return pts;
}
const tiles = new Map();
const TX1 = Math.floor(MAP_BB[0] / TILE) - 1, TZ1 = Math.floor(MAP_BB[1] / TILE) - 1, TX2 = Math.floor(MAP_BB[2] / TILE) + 1, TZ2 = Math.floor(MAP_BB[3] / TILE) + 1;
const addTo = (tx, tz, item) => { if (tx < TX1 || tx > TX2 || tz < TZ1 || tz > TZ2) return; const k = tx + "," + tz; if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(item); };
const MARGIN = { [K.BUILDING]: 1, [K.ROAD]: 26, [K.RAIL]: 14, [K.WATER]: 4, [K.WATERWAY]: 8, [K.AREA]: 4, [K.BARRIER]: 2, [K.NODE]: 26, [K.SIGN]: 4 };
for (const f of feats) {
  if (f.k === K.BUILDING && f.inLm) continue;
  const M = MARGIN[f.k];
  const geo = f.rings || [f.pts];
  const [x1, z1, x2, z2] = bboxOf(geo);
  for (let tx = Math.floor((x1 - M) / TILE); tx <= Math.floor((x2 + M) / TILE); tx++)
    for (let tz = Math.floor((z1 - M) / TILE); tz <= Math.floor((z2 + M) / TILE); tz++) {
      const R = [tx * TILE - M, tz * TILE - M, (tx + 1) * TILE - 1 + M, (tz + 1) * TILE - 1 + M];
      if (f.k === K.BUILDING || f.k === K.NODE || f.k === K.SIGN) { addTo(tx, tz, { f, rings: geo }); continue; }
      if (f.rings) {
        const rs = f.rings.map((r) => clipPoly(r, R)).filter(Boolean);
        if (rs.length) addTo(tx, tz, { f, rings: rs });
      } else {
        const parts = clipLine(f.pts, f.hs, R);
        if (parts.length) addTo(tx, tz, { f, rings: parts.map((p) => p.pts), hs: f.hs ? parts.map((p) => p.hs) : null });
      }
    }
}
function enc(list, ox, oz) {
  const w = new W();
  // เรียงตามชนิด: พื้นที่ → น้ำ → ถนน → ตึก → อื่นๆ (ลำดับการวาด)
  const ORDER = { [K.AREA]: 0, [K.WATER]: 1, [K.WATERWAY]: 2, [K.RAIL]: 3, [K.ROAD]: 4, [K.BARRIER]: 5, [K.BUILDING]: 6, [K.NODE]: 7, [K.SIGN]: 8 };
  list.sort((a, b) => ORDER[a.f.k] - ORDER[b.f.k]);
  w.u(list.length);
  for (const { f, rings, hs } of list) {
    w.u(f.k); w.u(f.t); w.u(f.name || 0);
    switch (f.k) {
      case K.BUILDING:
        w.u(f.F); w.u(f.fh); w.u(f.base); w.u(f.sub); w.u(f.roof); w.u(f.flags); w.u(f.id % 1000003);
        w.u(f.cores.length);
        for (const c of f.cores) { w.s(c.x - ox); w.s(c.z - oz); w.u(c.o); w.u(c.type); }
        w.u(f.edir);
        if (f.edir < 4) { w.s(f.ex - ox); w.s(f.ez - oz); }
        w.u(f.pois.length);
        for (const p of f.pois) { w.u(p.name); w.u(p.sub); }
        break;
      case K.ROAD: w.u(f.w * 2); w.u(f.sw * 2); w.u(f.oneway | (f.bridge << 1) | (f.tunnel << 2) | ((hs ? 1 : 0) << 3)); w.s(f.layer); break;
      case K.RAIL: w.u(f.bridge | (f.tunnel << 1) | ((hs ? 1 : 0) << 2)); w.s(f.layer); break;
      case K.WATERWAY: w.u(f.w); break;
      case K.AREA: w.u(f.sub || 0); w.u(f.line || 0); break;
      case K.NODE: w.u(f.sub || 0); w.u(f.dir || 0); break;
      case K.SIGN: w.u(f.face); w.u(f.lines.length); for (const l of f.lines) w.u(l); break;
    }
    w.u(rings.length);
    rings.forEach((r, ri) => {
      w.u(r.length);
      let px = ox, pz = oz;
      for (const [x, z] of r) { w.s(x - px); w.s(z - pz); px = x; pz = z; }
      if (hs) for (const h of hs[ri]) w.u(h * 2);
    });
  }
  return Buffer.from(w.b).toString("base64");
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const keys = [...tiles.keys()].sort();
let part = 0, cur = {}, curSize = 0, total = 0;
const parts = [];
const flush = () => {
  if (!curSize) return;
  const name = `t${part++}.js`;
  writeFileSync(join(OUT, name), "// ข้อมูลแผนที่จาก OpenStreetMap (© ผู้ร่วมพัฒนา OpenStreetMap, ODbL)\nexport default " + JSON.stringify(cur) + ";\n");
  parts.push(name);
  cur = {}; curSize = 0;
};
for (const k of keys) {
  const [tx, tz] = k.split(",").map(Number);
  const s = enc(tiles.get(k), tx * TILE, tz * TILE);
  cur[k] = s; curSize += s.length; total += s.length;
  if (curSize > 1500000) flush();
}
flush();
writeFileSync(join(OUT, "names.js"), "// ชื่อถนน/สถานที่จาก OpenStreetMap (ODbL)\nexport default " + JSON.stringify(names) + ";\n");
writeFileSync(join(OUT, "index.js"), "// ดัชนีข้อมูลแผนที่ (สร้างโดย tools/osm/build.mjs)\n" + parts.map((p, i) => `import p${i} from "./${p}";`).join("\n") + `\nimport names from "./names.js";\nexport const TILES = Object.assign({}, ${parts.map((_, i) => "p" + i).join(", ")});\nexport { names };\n`);
log("tiles", tiles.size, "parts", parts.length, "bytes", total, "names", names.length);
