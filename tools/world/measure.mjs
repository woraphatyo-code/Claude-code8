import { rasterCell, cellEntries } from "./chunk.mjs";
import { missing } from "./blocks.mjs";
import { findPlace } from "../../Bangkok_BP/scripts/map.js";
import { deflateRawSync } from "zlib";
const p = findPlace(process.argv[2] || "สยาม");
const cx0 = Math.floor(p.x / 64), cz0 = Math.floor(p.z / 64);
let raw = 0, comp = 0, n = 0; const t0 = Date.now();
for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
  rasterCell(cx0 + dx, cz0 + dz);
  const e = cellEntries(cx0 + dx, cz0 + dz);
  const all = Buffer.concat(e.map(([k, v]) => Buffer.concat([k, v])));
  raw += all.length; comp += deflateRawSync(all).length; n++;
}
console.log(p.name || "", n, "cells", (Date.now() - t0) / n | 0, "ms/cell", (raw / n / 1024) | 0, "KB raw/cell", (comp / n / 1024) | 0, "KB compressed/cell");
console.log("missing:", [...missing]);
