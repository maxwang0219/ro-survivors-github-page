"""Render the native weapon-family audit results into the build guide.
Run tests/weapon-family-audit-browser.mjs with RO_WEAPON_AUDIT_OUTPUT first.
This audit is a numerical, isolated comparison, not a live NPC preset authoring tool.
"""
import argparse,json,re
from pathlib import Path
root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument("audit",type=Path)
args=parser.parse_args()
rows=json.loads(args.audit.read_text())
assert len(rows)==68
names={v:k for k,v in json.loads((root/"scripts/loadout-skills.json").read_text()).items()}
names.update({"basic":"普通攻擊","venom_knife":"毒刃","advanced_create_poison":"毒液製作","advanced_acid_bomb":"強酸火煙瓶","huuma":"風魔手裡劍投擲","kunai":"苦無投擲","tracking":"百步穿楊","rapid_shower":"五連擊","axe_tornado":"戰斧颶風"})
zh=lambda id:names.get(id,id)
result={}
for r in rows:
    key=r["job"]+"/"+r["mode"]+("/"+r["stage"] if r["mode"]=="raid" else "")
    groups=[]
    for f in r["families"]:
        kit=f.get("bestSafe") or f.get("best")
        g={"type":f["wtype"],"two":bool(f["twoHand"]),"shield":f["shield"],"legal":f["legal"],"focusLegal":f["focusLegal"],"complete":f["compatible"],"weapons":[[x["id"],x["name"]] for x in f["weapons"]],"other":[zh(k) for k in f["alternativeFocuses"]]}
        if kit:
            gear={slot:[x["id"],x["name"],zh(x["affix"]),x["inactive"],list(zip(x["cards"],x["cardNames"])),x["jewels"]] for slot,x in kit["gear"].items()}
            g["kit"]={"name":kit["name"],"focus":zh(kit["focus"]),"deity":zh(kit["deity"]),"skills":[zh(k) for k in kit["skills"]],"primary":kit["primary"],"secondary":kit["secondary"],"gain":round(kit["gain"],2),"hp":round(kit["hpRatio"]*100,2),"life":round(kit["lifeRatio"]*100,2),"gear":gear}
        groups.append(g)
    result[key]={"all":r["allTypes"],"base":[r["baseWeapon"]["id"],r["baseWeapon"]["name"],r["baseWeapon"]["wtype"],zh(r["baseFocus"])],"families":groups}
p=root/"ro-survivors-frontend-2026-12-02/builds.html"
s=p.read_text()
data="const WEAPON_FAMILY_AUDIT = "+json.dumps(result,ensure_ascii=False,separators=(",",":"))+";\n"
match=re.search(r"^const WEAPON_FAMILY_AUDIT = .*?;\n",s,re.M)
if match:s=s[:match.start()]+data+s[match.end():]
else:s=s.replace("const AUDIT_SLOT_NAMES=",data+"const AUDIT_SLOT_NAMES=",1)
p.write_text(s)
print("Weapon family guide:",len(rows),"profiles",sum(len(x["families"]) for x in rows),"family scenarios")
