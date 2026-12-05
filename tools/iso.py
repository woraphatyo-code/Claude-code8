# เรนเดอร์ภาพมุมเฉียงแบบ isometric จาก ops (ทดสอบเท่านั้น)
import json, sys, numpy as np, hashlib
from PIL import Image
d = json.load(open(sys.argv[1])); out = sys.argv[2]
CUT = sys.argv[3] if len(sys.argv) > 3 else None
YMIN, YMAX = -8, 340
x0, z0, W, D = d['x0'], d['z0'], d['w'], d['d']
names = ['air']; idx = {'air': 0}
G = np.zeros((W, YMAX - YMIN + 1, D), np.uint8)
for ax, ay, az, bx, by, bz, n in d['ops']:
    n = n.replace('minecraft:', '')
    if n not in idx: idx[n] = len(names); names.append(n)
    ay, by = max(ay, YMIN), min(by, YMAX)
    if ay > by: continue
    G[ax-x0:bx-x0+1, ay-YMIN:by-YMIN+1, az-z0:bz-z0+1] = idx[n]
tab = {'water':(50,100,210),'grass_block':(95,160,70),'gray_concrete':(75,75,80),'polished_andesite':(150,150,150),'smooth_stone':(175,175,175),
 'white_concrete':(235,235,235),'yellow_concrete':(230,200,40),'jungle_leaves':(45,125,35),'oak_leaves':(60,140,45),'gold_block':(245,205,60),
 'orange_terracotta':(200,110,50),'green_terracotta':(80,105,40),'light_gray_concrete':(165,165,165),'iron_block':(215,215,215),'dirt':(120,85,60),
 'stone_bricks':(125,125,125),'chain':(40,40,40),'quartz_block':(240,240,230),'smooth_quartz':(240,240,230),'glass':(200,230,240),'glass_pane':(200,230,240),
 'light_blue_stained_glass':(110,170,220),'gray_stained_glass':(90,95,100),'black_stained_glass':(30,30,35),'cyan_stained_glass':(60,150,160),
 'black_concrete':(20,20,22),'red_concrete':(150,30,30),'pink_concrete':(220,110,150),'lime_concrete':(100,190,30),'iron_bars':(120,120,120),
 'sea_lantern':(220,240,240),'ochre_froglight':(250,220,140),'white_terracotta':(210,180,160),'oak_log':(110,85,50),'jungle_log':(90,70,40)}
def col(n):
    if n in tab: return tab[n]
    h = hashlib.md5(n.encode()).digest(); return (70+h[0]%150, 70+h[1]%150, 70+h[2]%150)
import os
NIGHT = os.environ.get('NIGHT')
EMIT = {'sea_lantern':(230,245,255),'ochre_froglight':(255,210,120),'verdant_froglight':(170,255,170),'pearlescent_froglight':(255,200,255),
 'shroomlight':(255,170,90),'glowstone':(255,220,140),'lantern':(255,200,110),'redstone_lamp':(255,190,110),'end_rod':(255,255,240)}
def ncol(n):
    if n in EMIT: return EMIT[n]
    if n.startswith('light_block') or n.startswith('daylight_detector'): return (40,40,50)
    c = col(n); return tuple(int(v*0.22) for v in c)
pal = np.array([(ncol(n) if NIGHT else col(n)) for n in names], np.float32)
skip = {i for i, n in enumerate(names) if n.startswith('light_block')}
# isometric: sx = x - z, sy = (x + z)/2 - y ; depth = x + z + y (larger = closer to viewer)
if CUT: G[:, :, int(CUT):] = 0  # ตัดครึ่งเพื่อดูข้างใน
xs, ys, zs = np.nonzero(G)
ids = G[xs, ys, zs]
# เฉพาะบล็อกที่มีด้านโผล่ (มีอากาศข้างๆ)
Gp = np.pad(G, 1)
exposed = (Gp[xs+2, ys+1, zs+1]==0)|(Gp[xs+1, ys+2, zs+1]==0)|(Gp[xs+1, ys+1, zs+2]==0)
xs, ys, zs, ids = xs[exposed], ys[exposed], zs[exposed], ids[exposed]
S = 3
sx = ((xs - zs) * S).astype(int); sy = (((xs + zs) * S) // 2 - ys * S).astype(int)
sx -= sx.min(); sy -= sy.min()
Wi, Hi = sx.max() + 2*S, sy.max() + 2*S
img = np.full((Hi, Wi, 3), 20 if NIGHT else 235, np.float32); zb = np.full((Hi, Wi), -1e9)
order = np.argsort(xs + zs + ys)
top = Gp[xs+1, ys+2, zs+1] == 0
for i in order:
    if ids[i] in skip: continue
    c = pal[ids[i]]
    x, y = sx[i], sy[i]
    img[y:y+S, x:x+2*S] = c * (1.0 if top[i] else 0.8)
    img[y+S:y+2*S, x:x+S] = c * 0.7
    img[y+S:y+2*S, x+S:x+2*S] = c * 0.55
Image.fromarray(img.clip(0,255).astype(np.uint8)).save(out)
print(Wi, Hi, len(order))
