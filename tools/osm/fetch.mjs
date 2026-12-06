// ดาวน์โหลดข้อมูล OpenStreetMap ของกรุงเทพฯ ทีละช่อง 0.01° ใช้หลายเซิร์ฟเวอร์ Overpass พร้อมกัน
// ใช้: node tools/osm/fetch.mjs <โฟลเดอร์>   (ข้ามช่องที่มีไฟล์แล้ว รวมถึงไฟล์ช่องใหญ่ 0.02° เดิม)
import { existsSync, writeFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
const OUT = process.argv[2] || "raw";
const APIS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const S = 13.692, N = 13.812, W = 100.48, E = 100.61, ST = 0.01;
const have = new Set(readdirSync(OUT).filter((f) => f.endsWith(".json") && statSync(join(OUT, f)).size > 0));
const tasks = [];
for (let i = 0; S + i * ST < N - 1e-9; i++) for (let j = 0; W + j * ST < E - 1e-9; j++) {
  const s = +(S + i * ST).toFixed(3), w = +(W + j * ST).toFixed(3);
  const big = `t_${+(S + Math.floor(i / 2) * 0.02).toFixed(3)}_${(W + Math.floor(j / 2) * 0.02).toFixed(3)}.json`;
  const name = `s_${s.toFixed(3)}_${w.toFixed(3)}.json`;
  if (have.has(big) || have.has(name)) continue;
  tasks.push({ s, w, n: +(s + ST).toFixed(3), e: +(w + ST).toFixed(3), name, tries: 0 });
}
console.log("tiles to fetch", tasks.length);
const q = (t) => {
  const BB = `(${t.s},${t.w},${t.n},${t.e})`;
  return `[out:json][timeout:300];(way[building]${BB};relation[building]${BB};way[highway]${BB};way[railway]${BB};way[public_transport=platform]${BB};way[natural]${BB};relation[natural=water]${BB};way[waterway]${BB};relation[waterway]${BB};way[landuse]${BB};way[leisure]${BB};way[amenity]${BB};way[man_made]${BB};way[barrier]${BB};node[highway]${BB};node[railway]${BB};node[shop]${BB};node[amenity]${BB};node[tourism]${BB};node[office][name]${BB};node[leisure][name]${BB};node[historic]${BB};);out geom qt;`;
};
let done = 0;
async function worker(api) {
  while (tasks.length) {
    const t = tasks.shift();
    try {
      const r = await fetch(api, { method: "POST", headers: { "User-Agent": "bkk-minecraft-map-builder/2.0 (OSM tile fetch)", "Accept": "application/json" }, body: new URLSearchParams({ data: q(t) }), signal: AbortSignal.timeout(400000) });
      const txt = await r.text();
      if (!txt.startsWith("{") || /"remark"\s*:\s*"runtime/.test(txt.slice(-500))) throw new Error("bad " + r.status + " " + txt.slice(0, 80).replace(/\s+/g, " "));
      JSON.parse(txt);
      writeFileSync(join(OUT, t.name), txt);
      done++;
      console.log(`ok ${t.name} ${txt.length} (${done}) via ${api.split("/")[2]}`);
    } catch (e) {
      t.tries++;
      console.log(`fail ${t.name} via ${api.split("/")[2]}: ${String(e.message).slice(0, 100)}`);
      if (t.tries < 12) tasks.push(t);
      await new Promise((r) => setTimeout(r, 15000));
    }
  }
}
await Promise.all(APIS.map(worker));
console.log("ALLDONE");
