"""Regenerate standalone-loadout-data.js from builds.html for the 更換裝備員 NPC."""

import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1] / "ro-survivors-frontend-2026-12-02"
BUILDS_HTML = ROOT / "builds.html"
OUT_JS = ROOT / "standalone-loadout-data.js"

JOB_META = {
    "lord_knight": {"base": "knight", "clearSkill": "bowling_bash", "hybridSkill": "bowling_bash", "bossSkill": "advanced_spiral", "bossGearSkill": "pierce", "w": [1138, 13420], "wBoss": [1466, 1477, 1416], "s": [2115, 2114], "2h": False},
    "paladin": {"base": "crusader", "clearSkill": "grand_cross", "hybridSkill": "advanced_martyr", "hybridGearSkill": "grand_cross", "bossSkill": "holy_cross", "w": [1138, 13420], "s": [2115, 2114], "2h": False},
    "high_wizard": {"base": "wizard", "clearSkill": "storm_gust", "hybridSkill": "advanced_napalm_vulcan", "hybridGearSkill": "meteor_storm", "bossSkill": "advanced_napalm_vulcan", "bossGearSkill": "meteor_storm", "w": [1613, 1648], "s": [2115, 2114], "2h": False},
    "professor": {"base": "sage", "clearSkill": "heavens_drive", "hybridSkill": "advanced_soul_burn", "hybridGearSkill": "earth_spike", "bossSkill": "earth_spike", "w": [1558, 1557], "s": [2115, 2114], "2h": False},
    "sniper": {"base": "hunter", "clearSkill": "phantasmic_arrow", "hybridSkill": "beast_strafe", "bossSkill": "beast_strafe", "w": [1722], "s": [], "2h": True},
    "clown": {"base": "bard", "gender": "m", "clearSkill": "arrow_vulcan", "hybridSkill": "arrow_vulcan", "bossSkill": "arrow_vulcan", "w": [1913], "s": [2115, 2114], "2h": False},
    "gypsy": {"base": "bard", "gender": "f", "clearSkill": "arrow_vulcan", "hybridSkill": "arrow_vulcan", "bossSkill": "arrow_vulcan", "w": [1964], "s": [2115, 2114], "2h": False},
    "high_priest": {"base": "priest", "clearSkill": "magnus_exorcismus", "hybridSkill": "magnus_exorcismus", "bossSkill": "magnus_exorcismus", "w": [1558, 1557], "s": [2115, 2114], "2h": False},
    "champion": {"base": "monk", "clearSkill": "finger_offensive", "hybridSkill": "advanced_investigate", "hybridGearSkill": "asura_strike", "bossSkill": "asura_strike", "w": [1813, 1812], "wBoss": [1812, 1813], "s": [2115, 2114], "2h": False},
    "assassin_cross": {"base": "assassin", "clearSkill": "grimtooth", "hybridSkill": "advanced_soul_rend", "hybridGearSkill": "sonic_blow", "bossSkill": "sonic_blow", "w": [1262], "s": [], "2h": True},
    "stalker": {"base": "rogue", "clearSkill": "raid", "hybridSkill": "back_stab", "bossSkill": "back_stab", "w": [1265, 1216, 13046, 1234, 1228], "s": [2115, 2114], "2h": False},
    "whitesmith": {"base": "blacksmith", "clearSkill": "axe_tornado", "hybridSkill": "advanced_cart_termination", "hybridGearSkill": "mammonite", "bossSkill": "mammonite", "w": [1304], "wBoss": [1528, 1304, 1370], "s": [2115, 2114], "2h": False},
    "creator": {"base": "alchemist", "clearSkill": "advanced_sphere_mine", "clearGearSkill": "acid_terror", "hybridSkill": "advanced_acid_bomb", "hybridGearSkill": "acid_terror", "bossSkill": "advanced_acid_bomb", "bossGearSkill": "acid_terror", "w": [1528], "s": [2115, 2114], "2h": False},
    "star_gladiator": {"base": "star_gladiator", "clearSkill": "solar_burst", "hybridSkill": "solar_burst", "bossSkill": "falling_star", "w": [1813], "s": [2115, 2114], "2h": False},
    "soul_linker": {"base": "soul_linker", "clearSkill": "estin", "hybridSkill": "esma", "bossSkill": "esma", "w": [1613, 1648], "s": [2115, 2114], "2h": False},
    "ninja": {"base": "ninja", "clearSkill": "huuma", "hybridSkill": "kunai", "bossSkill": "kunai", "w": [13301, 13303], "wBoss": [13001, 13301, 13303], "s": [], "sBoss": [2115, 2114], "2h": True, "2hBoss": False},
    "gunslinger": {"base": "gunslinger", "clearSkill": "desperado", "hybridSkill": "tracking", "bossSkill": "tracking", "w": [13160, 13152], "s": [], "2h": True},
}

MAGIC_JOBS = {"high_wizard", "professor", "high_priest", "soul_linker"}


def compact_tree(tree):
    if not tree:
        return None
    specs = [b["branch"] for b in tree.get("branches", []) if b.get("spent", 0) > 0]
    nodes = [
        [b["branch"], n["r"], n["c"], n["pts"]]
        for b in tree.get("branches", [])
        for n in b.get("nodes", [])
        if n.get("pts", 0) > 0
    ]
    return {"specs": specs, "nodes": nodes}


CRIT_CLEAR_JOBS = {"lord_knight", "sniper", "champion", "assassin_cross", "stalker"}


def cards_for(jid, mode, two_hand):
    is_magic = jid in MAGIC_JOBS
    if is_magic:
        w = [4625, 4147, 4147, 4318] if mode == "clear" else ([4251, 4251, 4625, 4147] if mode == "hybrid" else [4251, 4251, 4251, 4625])
    elif jid == "creator" and mode == "boss":
        w = [4137, 4137, 4140, 4140]
    elif jid == "creator" and mode == "hybrid":
        w = [4137, 4137, 4147, 4115]
    elif jid == "creator" and mode == "raid":
        w = [4137, 4137, 4137, 4115]
    elif jid == "clown" and mode == "clear":
        w = [4305, 4147, 4318, 4323]
    elif mode == "clear":
        w = [4305, 4246, 4147, 4115] if jid in CRIT_CLEAR_JOBS else [4305, 4147, 4318, 4115]
    elif mode in ("hybrid", "raid"):
        w = [4140, 4305, 4147, 4115]
    else:
        w = [4140, 4140, 4140, 4126]

    if two_hand:
        s = []
    elif mode == "clear":
        s = [4277, 4277] if jid in ("clown", "gypsy") else [4243, 4138]
    elif mode in ("hybrid", "raid"):
        s = [4253, 4277] if jid in ("clown", "gypsy") else [4253, 4138]
    else:
        s = [4253, 4277] if jid in ("clown", "gypsy") else ([4253, 95102] if jid == "star_gladiator" else [4253, 4138])

    if mode == "raid":
        if is_magic or jid in ("sniper", "gunslinger", "clown", "gypsy", "ninja", "creator"):
            head = {"head_top": [4148, 4148], "head_mid": [4148, 4372], "head_low": [4112, 4372]}
        else:
            head = {"head_top": [4148, 4148], "head_mid": [4372, 4112], "head_low": [4372, 4112]}
        return {
            "weapon": w,
            "shield": s,
            **head,
            "armor": [4386, 4099],
            "garment": [4133, 4174],
            "shoes": [4131, 4168],
            "acc1": [4384, 4144],
            "acc2": [4225, 4187] if jid in ("sniper", "gunslinger") else [4324, 4187],
        }

    if mode == "clear":
        if is_magic or jid in ("creator", "sniper", "clown", "gypsy", "gunslinger"):
            head = {"head_top": [4148, 4148], "head_mid": [4372, 4148], "head_low": [4372, 4148]}
        else:
            head = {"head_top": [4109, 4148], "head_mid": [4372, 4148], "head_low": [4109, 4148]}
    elif jid in ("lord_knight", "paladin"):
        head = {"head_top": [4148, 4148], "head_mid": [4372, 4112], "head_low": [4372, 4112]}
    else:
        head = {"head_top": [4148, 4148], "head_mid": [4148, 4372], "head_low": [4148, 4372]}
    armor = [4299, 4417] if mode == "clear" else [4299, 4386]
    garment = [4303, 4174] if mode == "clear" else [4133, 4174]
    shoes = [300297, 4123] if mode == "clear" else [4131, 4168]
    acc1 = [4225, 4324] if mode == "clear" else [4324, 4144]
    acc2 = ([4144, 4225] if is_magic else [4144, 4331]) if mode == "clear" else ([4384, 4385] if is_magic else [4187, 4283])
    return {"weapon": w, "shield": s, **head, "armor": armor, "garment": garment, "shoes": shoes, "acc1": acc1, "acc2": acc2}


def main():
    txt = BUILDS_HTML.read_text(encoding="utf-8")
    jobs = json.loads(re.search(r"const JOBS = (\[.*?\]);", txt).group(1))
    raid_m = re.search(r"const RAID_BUILDS = (\{.*?\});\s*let currentRaid", txt, re.S)
    raid_abyss = {}
    if raid_m:
        for jid_m in re.finditer(r"(\w+)\s*:\s*\{\s*base:\s*\"(\w+)\",\s*role:\s*\"([^\"]+)\"", raid_m.group(1)):
            raid_abyss[jid_m.group(1)] = {"base": jid_m.group(2), "role": jid_m.group(3)}
    all_trees = json.loads(re.search(r"const ALL_TREES = (\{.*?\});", txt).group(1))
    hybrid_trees = json.loads(re.search(r"const HYBRID_TREES = (\{.*?\});", txt).group(1))
    boss_trees = json.loads(re.search(r"const BOSS_TREES = (\{.*?\});", txt).group(1))
    first_trees = json.loads(re.search(r"const FIRST_TREES = (\{.*?\});", txt).group(1))
    raid_first_m = re.search(r"const RAID_FIRST_TREES = (\{.*?\});", txt)
    raid_first_trees = json.loads(raid_first_m.group(1)).get("abyss_03", {}) if raid_first_m else {}
    raid_trees_m = re.search(r"const RAID_TREES = (\{.*?\});", txt)
    raid_trees = json.loads(raid_trees_m.group(1)).get("abyss_03", {}) if raid_trees_m else {}

    out_jobs = []
    for j in jobs:
        jid = j["id"]
        meta = JOB_META[jid]
        entry = {
            "id": jid,
            "name": j["name"],
            "baseJob": meta["base"],
            "gender": meta.get("gender"),
            "trees": {
                "first": compact_tree(first_trees.get(jid)),
                "raid_first": compact_tree(raid_first_trees.get(jid)),
                "clear": compact_tree(all_trees.get(jid)),
                "hybrid": compact_tree(hybrid_trees.get(jid)),
                "boss": compact_tree(boss_trees.get(jid)),
                "raid": compact_tree(raid_trees.get(jid)),
            },
            "modes": {},
        }
        for mode, label in [("clear", "通關推圖流"), ("hybrid", "推圖打王兼顧流"), ("boss", "極限打王MVP流"), ("raid", "大型副本推圖流（深淵湖 3F）")]:
            if mode == "raid":
                rj = raid_abyss.get(jid, {"base": "hybrid", "role": "大型遠征"})
                base_mode = rj["base"]
                b = j.get(base_mode) or j["hybrid"]
                is_boss = base_mode == "boss"
                two_hand = meta.get("2hBoss", meta["2h"]) if is_boss else meta["2h"]
                w_ids = meta.get("wBoss", meta["w"]) if is_boss else meta["w"]
                s_ids = [] if two_hand else (meta.get("sBoss", meta["s"]) if is_boss else meta["s"])
                entry["modes"][mode] = {
                    "label": label,
                    "spec": f"深淵湖 3F 專用（{rj['role']}）｜{b.get('spec', '').replace('⚡ 全能雙棲：', '')}",
                    "slots5": [x[0] if isinstance(x, list) else x for x in b.get("slots5", [])],
                    "skill": meta[f"{base_mode}Skill"],
                    "deity": meta.get(f"{base_mode}Deity", meta[f"{base_mode}Skill"]),
                    **({"gearSkill": meta[f"{base_mode}GearSkill"]} if f"{base_mode}GearSkill" in meta else {}),
                    "twoHand": two_hand,
                    "gear": {
                        "weapon": w_ids,
                        "shield": s_ids,
                        "head_top": [5038, 2234],
                        "head_mid": [5090],
                        "head_low": [2292, 2268],
                        "armor": [2353, 2367] if jid in MAGIC_JOBS else [2367, 2353],
                        "garment": [2527, 2507, 2515],
                        "shoes": [2418, 2419],
                        "acc1": [2678],
                        "acc2": [2679],
                    },
                    "cards": cards_for(jid, "raid", two_hand),
                }
                continue
            b = j[mode]
            is_boss = mode == "boss"
            two_hand = meta.get("2hBoss", meta["2h"]) if is_boss else meta["2h"]
            w_ids = meta.get("wBoss", meta["w"]) if is_boss else meta["w"]
            s_ids = [] if two_hand else (meta.get("sBoss", meta["s"]) if is_boss else meta["s"])
            entry["modes"][mode] = {
                "label": label,
                "spec": b.get("spec", ""),
                "slots5": [x[0] if isinstance(x, list) else x for x in b.get("slots5", [])],
                "skill": meta[f"{mode}Skill"],
                "deity": meta.get(f"{mode}Deity", meta[f"{mode}Skill"]),
                **({"gearSkill": meta[f"{mode}GearSkill"]} if f"{mode}GearSkill" in meta else {}),
                "twoHand": two_hand,
                "gear": {
                    "weapon": w_ids,
                    "shield": s_ids,
                    "head_top": [5038, 2234],
                    "head_mid": [5090],
                    "head_low": [2292, 2268],
                    "armor": [2353, 2367] if jid in MAGIC_JOBS else [2367, 2353],
                    "garment": [2507, 2515, 2527],
                    "shoes": [2418, 2419] if is_boss else [2419, 2418],
                    "acc1": [2678],
                    "acc2": [2679],
                },
                "cards": cards_for(jid, mode, two_hand),
            }
        out_jobs.append(entry)

    generated = (
        "// Auto-generated from builds.html for 更換裝備員 NPC\nexport const LOADOUT_JOBS = "
        + json.dumps(out_jobs, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    if "--check" in sys.argv:
        current = OUT_JS.read_text(encoding="utf-8")
        if current != generated:
            print(f"ERROR: {OUT_JS} is out of sync with {BUILDS_HTML}. Run scripts/sync-loadout-data.py.", file=sys.stderr)
            sys.exit(1)
        print(f"Loadout data in sync ({len(out_jobs)} jobs)")
        return
    OUT_JS.write_text(generated, encoding="utf-8")
    print(f"Synced {OUT_JS} ({len(out_jobs)} jobs)")


if __name__ == "__main__":
    main()
