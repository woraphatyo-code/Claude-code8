# แปลงไฟล์ .osm.pbf (เช่น Bangkok.osm.pbf จาก download.bbbike.org) → JSON รูปแบบเดียวกับ Overpass "out geom"
# ใช้: python3 tools/osm/pbf2json.py Bangkok.osm.pbf raw/bangkok.json
import sys, json, osmium

S, N, W, E = 13.684, 13.818, 100.472, 100.618  # ครอบพื้นที่แผนที่ + เผื่อขอบ
WAY_KEYS = ("building", "highway", "railway", "natural", "waterway", "landuse", "leisure", "amenity", "man_made", "barrier")
NODE_KEYS = ("highway", "railway", "shop", "amenity", "tourism", "historic")


def inside(lat, lon):
    return S <= lat <= N and W <= lon <= E


def way_wanted(tags):
    return any(k in tags for k in WAY_KEYS) or tags.get("public_transport") == "platform"


class Rels(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.rels = []
        self.need = set()

    def relation(self, r):
        t = dict(r.tags)
        if t.get("type") not in ("multipolygon", "waterway", None):
            return
        if not ("building" in t or t.get("natural") == "water" or "waterway" in t or "landuse" in t or "leisure" in t or "amenity" in t or "natural" in t):
            return
        mem = [(m.ref, m.role) for m in r.members if m.type == "w"]
        if not mem:
            return
        self.rels.append({"id": r.id, "tags": t, "mem": mem})
        for ref, _ in mem:
            self.need.add(ref)


class Main(osmium.SimpleHandler):
    def __init__(self, need):
        super().__init__()
        self.need = need
        self.out = []
        self.geo = {}

    def node(self, n):
        if not n.tags or not n.location.valid():
            return
        t = dict(n.tags)
        if not (any(k in t for k in NODE_KEYS) or ("office" in t and "name" in t) or ("leisure" in t and "name" in t) or t.get("natural") == "tree"):
            return
        lat, lon = n.location.lat, n.location.lon
        if inside(lat, lon):
            self.out.append({"type": "node", "id": n.id, "lat": round(lat, 7), "lon": round(lon, 7), "tags": t})

    def way(self, w):
        want = way_wanted(w.tags)
        if not want and w.id not in self.need:
            return
        g = []
        hit = False
        for nd in w.nodes:
            if not nd.location.valid():
                g.append(None)
                continue
            lat, lon = nd.location.lat, nd.location.lon
            if inside(lat, lon):
                hit = True
            g.append({"lat": round(lat, 7), "lon": round(lon, 7)})
        if w.id in self.need:
            self.geo[w.id] = g
        if want and hit:
            e = {"type": "way", "id": w.id, "tags": dict(w.tags), "geometry": g}
            if "highway" in w.tags or "railway" in w.tags:
                e["nodes"] = [nd.ref for nd in w.nodes]
            self.out.append(e)


src, dst = sys.argv[1], sys.argv[2]
R = Rels()
R.apply_file(src)
M = Main(R.need)
M.apply_file(src, locations=True)
nrel = 0
for r in R.rels:
    members = []
    hit = False
    for ref, role in r["mem"]:
        g = M.geo.get(ref)
        if not g:
            continue
        if any(p and inside(p["lat"], p["lon"]) for p in g):
            hit = True
        members.append({"type": "way", "ref": ref, "role": role, "geometry": g})
    if hit and members:
        M.out.append({"type": "relation", "id": r["id"], "tags": r["tags"], "members": members})
        nrel += 1
with open(dst, "w") as f:
    json.dump({"version": 0.6, "elements": M.out}, f, ensure_ascii=False, separators=(",", ":"))
print("elements", len(M.out), "relations", nrel)
