#!/usr/bin/env python3
"""สร้างแพ็ก "VC beta" จากซอร์สปกติ: ใช้ @minecraft/server เวอร์ชันทดลอง (มี VirtualContainer) และตัดการพึ่ง @minecraft/server-ui
(โหมดหน้าต่างฟอร์มจะใช้ไม่ได้ในแพ็กนี้ — ใช้ VirtualContainer / กล่องจริงแทน)
ใช้: python3 tools/build_vc_beta.py <ชื่อไฟล์.mcaddon> [เวอร์ชันโมดูล เช่น 2.13.0-beta]"""
import json, os, re, shutil, sys, tempfile, zipfile
out = sys.argv[1]
ver = sys.argv[2] if len(sys.argv) > 2 else "2.13.0-beta"
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tmp = tempfile.mkdtemp()
for d in ("Handcuff_BP", "Handcuff_RP"):
    shutil.copytree(os.path.join(root, d), os.path.join(tmp, d))
mp = os.path.join(tmp, "Handcuff_BP", "manifest.json")
m = json.load(open(mp))
m["dependencies"] = [d for d in m["dependencies"] if d.get("module_name") != "@minecraft/server-ui"]
for d in m["dependencies"]:
    if d.get("module_name") == "@minecraft/server":
        d["version"] = ver
m["header"]["name"] += f" [beta {ver}]"
open(mp, "w").write(json.dumps(m, indent=2, ensure_ascii=False) + "\n")
jp = os.path.join(tmp, "Handcuff_BP", "scripts", "main.js")
js = open(jp).read()
imp = 'import { ActionFormData, ModalFormData, FormCancelationReason } from "@minecraft/server-ui";'
assert imp in js
shim = '''// [VC beta] ไม่ใช้ @minecraft/server-ui: ฟอร์มทั้งหมดถูกแทนด้วยตัวว่าง (โหมด chest/form ใช้ไม่ได้ในแพ็กนี้)
class _NoUI { title() { return this; } body() { return this; } button() { return this; } slider() { return this; } textField() { return this; } show() { return Promise.resolve({ canceled: true, cancelationReason: "UserClosed" }); } }
const ActionFormData = _NoUI, ModalFormData = _NoUI;
const FormCancelationReason = { UserBusy: "UserBusy", UserClosed: "UserClosed" };'''
js = js.replace(imp, shim)
open(jp, "w").write(js)
if os.path.exists(out): os.remove(out)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for d in ("Handcuff_BP", "Handcuff_RP"):
        for base, _, files in os.walk(os.path.join(tmp, d)):
            for f in files:
                full = os.path.join(base, f)
                z.write(full, os.path.relpath(full, tmp))
shutil.rmtree(tmp)
print("wrote", out)
