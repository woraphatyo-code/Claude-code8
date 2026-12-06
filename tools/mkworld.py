# สร้าง Bangkok_1to1.mcworld: โลกแบนราบ (superflat), เปิดสูตรโกง, โหมดสร้างสรรค์,
# ติดตั้งแอดออน Bangkok_BP ไว้ในโลกแล้ว — เปิดเกมแล้วใช้ได้เลย
# ใช้: python3 tools/mkworld.py [โฟลเดอร์ผลลัพธ์ของ tools/world/export.mjs]
#   ใส่โฟลเดอร์ = ได้โลกที่มีกรุงเทพฯ สร้างเสร็จแล้ว (db/ + region.json)
import io, json, os, struct, sys, zipfile
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BP = os.path.join(ROOT, "Bangkok_BP")
PRE = sys.argv[1] if len(sys.argv) > 1 else None
OUT = os.path.join(ROOT, "Bangkok_1to1_full.mcworld" if PRE else "Bangkok_1to1.mcworld")
ORIGIN = {"x": 0, "y": -60, "z": 0}  # ต้องตรงกับ tools/world/chunk.mjs

# ---- NBT แบบ little-endian (รูปแบบของ Bedrock) ----
BYTE, INT, LONG, STRING, LIST, COMPOUND = 1, 3, 4, 8, 9, 10

def s(v):
    b = v.encode("utf-8")
    return struct.pack("<H", len(b)) + b

def payload(t, v):
    if t == BYTE: return struct.pack("<b", v)
    if t == INT: return struct.pack("<i", v)
    if t == LONG: return struct.pack("<q", v)
    if t == STRING: return s(v)
    if t == LIST:
        et, items = v
        return struct.pack("<bi", et, len(items)) + b"".join(payload(et, i) for i in items)
    if t == COMPOUND:
        return b"".join(struct.pack("<b", tt) + s(k) + payload(tt, vv) for k, (tt, vv) in v.items()) + b"\0"
    raise ValueError(t)

VER = [1, 21, 120, 0, 0]
flat = {
    "biome_id": 1,
    "block_layers": [
        {"block_name": "minecraft:bedrock", "count": 1},
        {"block_name": "minecraft:dirt", "count": 2},
        {"block_name": "minecraft:grass_block", "count": 1},
    ],
    "encoding_version": 6,
    "structure_options": None,
    "world_version": "version.post_1_18",
}
level = {
    "LevelName": (STRING, "Bangkok 1:1 (สร้างเสร็จ)" if PRE else "Bangkok 1:1"),
    "StorageVersion": (INT, 10),
    "NetworkVersion": (INT, 860),
    "lastOpenedWithVersion": (LIST, (INT, VER)),
    "MinimumCompatibleClientVersion": (LIST, (INT, VER)),
    "GameType": (INT, 1),            # creative
    "Difficulty": (INT, 0),          # peaceful
    "Generator": (INT, 2),           # flat
    "FlatWorldLayers": (STRING, json.dumps(flat, separators=(",", ":"))),
    "RandomSeed": (LONG, 2475),
    "SpawnX": (INT, 24), "SpawnY": (INT, 32767), "SpawnZ": (INT, 0),
    "commandsEnabled": (BYTE, 1),
    "hasBeenLoadedInCreative": (BYTE, 1),
    "showcoordinates": (BYTE, 1),
    "dodaylightcycle": (BYTE, 1),  # มีกลางคืน: เห็นไฟเมือง
    "doweathercycle": (BYTE, 0),
    "domobspawning": (BYTE, 0),
    "spawnMobs": (BYTE, 0),
    "Time": (LONG, 6000),
    "rainLevel": (INT, 0),
    "lightningLevel": (INT, 0),
}
body = payload(COMPOUND, level)
nbt = struct.pack("<b", COMPOUND) + s("") + body
level_dat = struct.pack("<ii", 10, len(nbt)) + nbt

man = json.load(open(os.path.join(BP, "manifest.json")))
packs = [{"pack_id": man["header"]["uuid"], "version": man["header"]["version"]}]

img = Image.open(os.path.join(ROOT, "docs", "siam.png")).convert("RGB")
img.thumbnail((800, 450))
jpg = io.BytesIO(); img.save(jpg, "JPEG", quality=85)

if os.path.exists(OUT): os.remove(OUT)
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("level.dat", level_dat)
    z.writestr("levelname.txt", "Bangkok 1:1 (สร้างเสร็จ)" if PRE else "Bangkok 1:1")
    z.writestr("world_icon.jpeg", jpg.getvalue())
    z.writestr("world_behavior_packs.json", json.dumps(packs, indent=2))
    for d, _, fs in os.walk(BP):
        for f in fs:
            p = os.path.join(d, f)
            rel = os.path.relpath(p, BP).replace(os.sep, "/")
            if PRE and rel == "scripts/prebuilt.js":
                reg = json.load(open(os.path.join(PRE, "region.json")))
                z.writestr("behavior_packs/Bangkok_BP/" + rel,
                           "// สร้างโดย tools/mkworld.py: ส่วนเหล่านี้สร้างไว้แล้วในไฟล์โลก\n"
                           "export const PREBUILT = " + json.dumps({"origin": ORIGIN, "ver": reg.get("ver", 3), **reg}) + ";\n")
                continue
            z.write(p, "behavior_packs/Bangkok_BP/" + rel)
    if PRE:
        db = os.path.join(PRE, "db")
        for f in sorted(os.listdir(db)):
            z.write(os.path.join(db, f), "db/" + f, compress_type=zipfile.ZIP_STORED)
print("wrote", OUT, os.path.getsize(OUT), "bytes")
