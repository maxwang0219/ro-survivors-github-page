"""Regenerate standalone-loadout-data.js from builds.html for the 更換裝備員 NPC."""

# Verify card names, IDs, effects and equipment slots against the user's card guide:
# https://maxwang0219.github.io/ro-survivors-github-page/guide.html?v=2.11.5#cards

import json
import hashlib
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1] / "ro-survivors-frontend-2026-12-02"
BUILDS_HTML = ROOT / "builds.html"
TIPS_HTML = ROOT / "tips.html"
OUT_JS = ROOT / "standalone-loadout-data.js"

JOB_META = {
    "lord_knight": {"base": "knight", "clearSkill": "bowling_bash", "bossSkill": "advanced_spiral", "bossGearSkill": "pierce", "w": [1138, 13420], "wBoss": [1466, 1477, 1416], "s": [2115, 2114], "2h": False},
    "paladin": {"base": "crusader", "clearSkill": "grand_cross", "bossSkill": "holy_cross", "w": [1138, 13420], "s": [2115, 2114], "2h": False},
    "high_wizard": {"base": "wizard", "clearSkill": "storm_gust", "bossSkill": "advanced_napalm_vulcan", "bossGearSkill": "meteor_storm", "w": [1613, 1648], "s": [2115, 2114], "2h": False},
    "professor": {"base": "sage", "clearSkill": "heavens_drive", "bossSkill": "earth_spike", "w": [1558, 1557], "s": [2115, 2114], "2h": False},
    "sniper": {"base": "hunter", "clearSkill": "phantasmic_arrow", "bossSkill": "beast_strafing", "w": [1722], "s": [], "2h": True},
    "clown": {"base": "bard", "gender": "m", "clearSkill": "arrow_vulcan", "bossSkill": "arrow_vulcan", "w": [1913], "s": [2115, 2114], "2h": False},
    "gypsy": {"base": "bard", "gender": "f", "clearSkill": "arrow_vulcan", "bossSkill": "arrow_vulcan", "w": [1964], "s": [2115, 2114], "2h": False},
    "high_priest": {"base": "priest", "clearSkill": "magnus_exorcismus", "bossSkill": "magnus_exorcismus", "w": [1557, 1528], "s": [2115, 2114], "2h": False},
    "champion": {"base": "monk", "clearSkill": "finger_offensive", "bossSkill": "asura_strike", "w": [1813, 1812], "wBoss": [1812, 1813], "s": [2115, 2114], "2h": False},
    "assassin_cross": {"base": "assassin", "clearSkill": "venom_knife", "bossSkill": "sonic_blow", "w": [1262], "s": [], "2h": True},
    "stalker": {"base": "rogue", "clearSkill": "raid", "bossSkill": "back_stab", "w": [1219, 1228, 13046, 1234, 1216], "s": [2115, 2114], "2h": False},
    "whitesmith": {"base": "blacksmith", "clearSkill": "axe_tornado", "bossSkill": "mammonite", "w": [1304], "wBoss": [1528, 1304, 1370], "s": [2115, 2114], "2h": False},
    "creator": {"base": "alchemist", "clearSkill": "advanced_sphere_mine", "clearGearSkill": "acid_terror", "bossSkill": "advanced_acid_bomb", "bossGearSkill": "acid_terror", "w": [1528], "s": [2115, 2114], "2h": False},
    "star_gladiator": {"base": "star_gladiator", "clearSkill": "solar_burst", "bossSkill": "falling_star", "w": [1813], "s": [2115, 2114], "2h": False},
    "soul_linker": {"base": "soul_linker", "clearSkill": "estin", "bossSkill": "esma", "w": [1613, 1648], "s": [2115, 2114], "2h": False},
    "ninja": {"base": "ninja", "clearSkill": "huuma", "bossSkill": "kunai", "w": [13301, 13303], "wBoss": [13001, 13301, 13303], "s": [], "sBoss": [2115, 2114], "2h": True, "2hBoss": False},
    "gunslinger": {"base": "gunslinger", "clearSkill": "desperado", "bossSkill": "tracking", "w": [13160, 13152], "s": [], "2h": True},
}

MAGIC_JOBS = {"high_wizard", "professor", "high_priest", "soul_linker"}


def compact_tree(tree, budget, label):
    if not tree or tree.get("cap") != budget or tree.get("total") != budget:
        raise ValueError(f"{label}: expected a full {budget}-point talent tree")
    for branch in tree["branches"]:
        if sum(node["pts"] for node in branch["nodes"]) != branch["spent"]:
            raise ValueError(f"{label}: branch total mismatch")
        if any(not 0 <= node["pts"] <= node["max"] for node in branch["nodes"]):
            raise ValueError(f"{label}: invalid talent rank")
    specs = [b["branch"] for b in tree.get("branches", []) if b.get("spent", 0) > 0]
    nodes = [
        [b["branch"], n["r"], n["c"], n["pts"]]
        for b in tree.get("branches", [])
        for n in b.get("nodes", [])
        if n.get("pts", 0) > 0
    ]
    if len({tuple(row[:3]) for row in nodes}) != len(nodes) or sum(row[3] for row in nodes) != tree["total"]:
        raise ValueError("Duplicate talent position or inconsistent talent points")
    return {"specs": specs, "nodes": nodes}


def recommended_focus_skill(build, skill_ids):
    """Resolve the first supported focus skill named by builds.html."""
    text = build.get("skills", "")
    match = re.search(r"專注鎖定[^：:]*：\s*【([^】]+)】", text)
    if not match:
        raise ValueError(f"Missing focus recommendation in build: {build.get('spec', '')[:80]}")

    candidates = [part.strip() for part in re.split(r"或", match.group(1))]
    slots = build.get("slots5", [])
    for candidate in candidates:
        # Some labels include an alternate name in parentheses, such as
        # 神槍瞄準（百步穿楊） or 苦無投擲（投擲飛刀）.
        names = [candidate]
        names.extend(re.findall(r"[（(]([^）)]+)[）)]", candidate))
        names.append(re.sub(r"[（(].*?[）)]", "", candidate).strip())
        names = [re.sub(r"^v[0-9.]+\s*", "", name).strip() for name in names]
        for slot in slots:
            label = re.split(r"[（(]", slot)[0].strip()
            if any(name and (label == name or label.startswith(name) or name.startswith(label)) for name in names):
                skill_id = skill_ids.get(label)
                if skill_id:
                    return skill_id
    raise ValueError(f"Focus recommendation does not match a slot: {match.group(1)}")


def read_affix_pools(txt):
    # Only read the structured labels rendered by slotAffixTag, never the prose notes.
    block = txt.split("const AFFIX_POOLS = {", 1)[1].split("\n};", 1)[0]
    pools = {}
    for line in block.splitlines():
        job = re.fullmatch(r"  (\w+): \{", line)
        if job:
            jid = job[1]
            pools[jid] = {}
        mode = re.match(r'    (\w+):\s*\{ w: ("[^"]+"), d: ("[^"]+")', line)
        if mode:
            pools[jid][mode[1]] = [json.loads(v) for v in mode.groups()[1:]]
    return pools


def recommended_gear_skills(labels, skill_ids):
    names = {**skill_ids, "旋風斧": "axe_tornado", "普通攻擊": "basic", "聖錘 十字星": "grand_cross",
             "流星墜落": "falling_star", "艾斯提": "estin", "生命體召喚": "call_homunculus",
             "投擲風魔飛鏢": "huuma", "投擲飛刀": "kunai", "百步穿楊": "tracking", "五連擊": "rapid_shower"}

    def parse(label):
        main, _, note = label.partition("（")
        # Conditional Heal requires a healer build. None of the current five-slot
        # recommendations include it. Never infer an affix from an explanatory note.
        parts = [main]
        if note.startswith("副選：") and "若" not in note:
            parts.append(note[3:].split("）")[0])
        ids = []
        for part in parts:
            for item in part.split("／"):
                name, suffix = item.strip().rsplit("+", 1)
                if suffix != "20%" or name.strip() not in names:
                    raise ValueError(f"Unknown T4 affix {item}")
                ids.append(names[name.strip()])
        return ids

    weapon, defense = map(parse, labels)
    return {"gearSkill": defense[0], "gearSkills": defense, "weaponSkills": weapon}


CRIT_CLEAR_JOBS = {"lord_knight", "sniper", "champion", "assassin_cross", "stalker"}


RANGED_JOBS = {"sniper", "clown", "gypsy", "ninja", "gunslinger"}
RAID_BOSS_WEAPON_JOBS = {"lord_knight", "sniper", "clown", "gypsy", "assassin_cross", "ninja"}


def parse_card_map(txt):
    m = re.search(r"const CARD_LINK_MAP = (\{.*?\});", txt, re.S)
    if not m:
        return {}
    raw = re.sub(r"//.*", "", m.group(1))
    pairs = re.findall(r'"([^"]+)"\s*:\s*(\d+)', raw)
    return {k: int(v) for k, v in pairs}


def extract_cards(seg, card_names, card_map):
    primary = re.split(r"(?:^|\s)或\s+", seg)[0]
    pat = "|".join(re.escape(n) for n in card_names)
    out = []
    pos = 0
    for m in re.finditer(rf"({pat})(?:\s*\(#\d+\))?(?:\s*[×x]\s*(\d+))?", primary):
        if m.start() < pos:
            continue
        cid = card_map[m.group(1)]
        cnt = int(m.group(2)) if m.group(2) else 1
        out.extend([cid] * cnt)
        pos = m.end()
    return out


def fit_cards(cards, n, fallback):
    if len(cards) != n:
        raise ValueError(f"Expected {n} cards, parsed {cards}. Check CARD_LINK_MAP and card quantities.")
    return cards


def cards_from_builds(jid, mode, two_hand, src, card_names, card_map, fb):
    def after_colon(s):
        return s.split("：", 1)[1] if "：" in s else s

    def inside_last_parens(s):
        m = re.findall(r"（([^（）]+)）", s or "")
        return m[-1] if m else (s or "")

    w = extract_cards(after_colon(src.get("weapon", "")), card_names, card_map)
    w = fit_cards(w, 4, fb["weapon"])

    if two_hand:
        s = []
    else:
        s = extract_cards(after_colon(src.get("shield", "")), card_names, card_map)
        shield_slots = 4 if "雙持副手" in src.get("shield", "") or "[4]" in src.get("shield", "") else 2
        s = fit_cards(s, shield_slots, fb["weapon"] if shield_slots == 4 else fb["shield"])

    head_raw = src.get("head", "")
    h_cards_txt = head_raw.split("｜", 1)[1] if "｜" in head_raw else head_raw
    h_cards_txt = after_colon(h_cards_txt)
    h = extract_cards(h_cards_txt, card_names, card_map)
    h = fit_cards(h, 6, fb["head_top"] + fb["head_mid"] + fb["head_low"])

    arm_txt = src.get("armor", "")
    a_seg = re.search(r"護甲：([^｜]+)", arm_txt)
    g_seg = re.search(r"披肩：([^｜]+)", arm_txt)
    sh_seg = re.search(r"鞋：([^｜]+)", arm_txt)
    a = fit_cards(extract_cards(inside_last_parens(a_seg.group(1) if a_seg else ""), card_names, card_map), 2, fb["armor"])
    g = fit_cards(extract_cards(inside_last_parens(g_seg.group(1) if g_seg else ""), card_names, card_map), 2, fb["garment"])
    sh = fit_cards(extract_cards(inside_last_parens(sh_seg.group(1) if sh_seg else ""), card_names, card_map), 2, fb["shoes"])

    acc = extract_cards(after_colon(src.get("acc", "")), card_names, card_map)
    acc = fit_cards(acc, 4, fb["acc1"] + fb["acc2"])
    # Pair the replacements by build needs: Fire Turtle adds crit when the flow
    # has no Fire Turtle yet and is crit-focused; otherwise Stone Shooter adds damage.
    replacement = 4225
    if 4324 in acc and 4331 not in acc and (mode == "boss" or jid in CRIT_CLEAR_JOBS):
        replacement = 4331
    acc = [replacement if card_id == 4324 else card_id for card_id in acc]
    # 歐西里斯 (#4144) is mandatory and non-replaceable in accessory slots for all 17 jobs x 3 modes
    if 4144 not in acc:
        dup_idx = next((idx for idx in range(len(acc) - 1, -1, -1) if acc.count(acc[idx]) > 1), len(acc) - 1)
        acc[dup_idx] = 4144

    return {
        "weapon": w,
        "shield": s,
        "head_top": h[0:2],
        "head_mid": h[2:4],
        "head_low": h[4:6],
        "armor": a,
        "garment": g,
        "shoes": sh,
        "acc1": acc[0:2],
        "acc2": acc[2:4],
    }


SQUAD_BADGE_MAP = {
    "聖": {"job": "paladin", "role": "tank", "stance": True},
    "補": {"job": "high_priest", "role": "heal", "stance": False},
    "援": {"job": "high_priest", "role": "reserve", "stance": False},
    "獵": {"job": "sniper", "role": "strike", "stance": False},
    "舞": {"job": "gypsy", "role": "aid", "stance": False},
    "巫": {"job": "high_wizard", "role": "strike", "stance": False},
    "刺": {"job": "assassin_cross", "role": "strike", "stance": False},
}


def parse_squad_from_builds():
    if not BUILDS_HTML.exists():
        return {}
    raw = subprocess.check_output(
        [
            "node",
            "-e",
            "const fs=require('fs');const h=fs.readFileSync(process.argv[1],'utf8');"
            "const pm=h.match(/const PARTY_PRESETS = (\\{[\\s\\S]*?\\n\\});/);"
            "const jm=h.match(/const JOB_PARTY_KEY = (\\{[\\s\\S]*?\\n\\});/);"
            "if(!pm||!jm)process.exit(2);"
            "const P=eval('('+pm[1]+')');const J=eval('('+jm[1]+')');"
            "console.log(JSON.stringify({P,J}));",
            str(BUILDS_HTML),
        ],
        text=True,
        encoding="utf-8",
    )
    parsed = json.loads(raw)
    presets = parsed["P"]
    job_key = parsed["J"]
    out = {}
    for jid, pkey in job_key.items():
        preset = presets.get(pkey, {})
        self_tank = bool(preset.get("selfTank", False))
        out[jid] = {}
        for mode in ("clear", "boss", "raid"):
            m_obj = preset.get(mode, {})
            code = m_obj.get("p5", "")
            p1 = m_obj.get("p1", "")
            # clear mode for lk_tank/pala_tank explicitly says 關坦克姿態/關姿態
            mode_self = self_tank and ("單刷關坦克姿態" not in p1 and "單刷關姿態" not in p1)
            members = [dict(SQUAD_BADGE_MAP[ch]) for ch in code if ch in SQUAD_BADGE_MAP]
            out[jid][mode] = {
                "selfStance": mode_self,
                "members": members,
            }
    return out


def squad_for(jid, mode, builds_squad=None):
    """Return optimized 1-5 player squad config parsed from builds.html (with safe fallback)."""
    if builds_squad and jid in builds_squad and mode in builds_squad[jid]:
        return builds_squad[jid][mode]
    def m(job, role, stance=False):
        return {"job": job, "role": role, "stance": stance}

    tank = m("paladin", "tank", True)
    heal = m("high_priest", "heal")
    wiz = m("high_wizard", "strike")
    hun = m("sniper", "strike")
    aid = m("gypsy", "aid")
    sin = m("assassin_cross", "strike")

    if jid == "paladin":
        if mode == "clear":
            return {"selfStance": False, "members": [heal, wiz, aid, hun]}
        if mode == "raid":
            return {"selfStance": True, "members": [heal, hun, hun, aid]}
        return {"selfStance": True, "members": [heal, hun, aid, sin]}

    if jid == "lord_knight":
        if mode == "clear":
            return {"selfStance": False, "members": [tank, heal, wiz, aid]}
        if mode == "raid":
            return {"selfStance": True, "members": [heal, hun, hun, aid]}
        return {"selfStance": True, "members": [heal, hun, aid, wiz]}

    if jid == "high_priest":
        if mode == "clear":
            return {"selfStance": False, "members": [tank, wiz, hun, aid]}
        if mode == "raid":
            return {"selfStance": False, "members": [tank, hun, hun, aid]}
        return {"selfStance": False, "members": [tank, hun, wiz, aid]}

    if mode == "raid":
        return {"selfStance": False, "members": [tank, heal, hun, hun]}

    if jid in ("sniper", "gunslinger", "ninja"):
        return {"selfStance": False, "members": [tank, heal, wiz, aid]}

    if jid == "clown":
        if mode == "clear":
            return {"selfStance": False, "members": [tank, heal, wiz, hun]}
        return {"selfStance": False, "members": [tank, heal, hun, wiz]}

    if jid in ("gypsy", "professor", "soul_linker"):
        if mode == "clear":
            return {"selfStance": False, "members": [tank, heal, wiz, hun]}
        return {"selfStance": False, "members": [tank, heal, hun, sin]}

    if jid == "high_wizard":
        return {"selfStance": False, "members": [tank, heal, hun, aid]}

    # assassin_cross, champion, whitesmith, creator, star_gladiator, stalker
    if mode == "clear":
        return {"selfStance": False, "members": [tank, heal, wiz, aid]}
    return {"selfStance": False, "members": [tank, heal, hun, aid]}


def parse_stats_pair(stats_obj, fallback_obj=None):
    src = stats_obj or fallback_obj or {}
    pri = list(dict.fromkeys(s.lower() for s in re.findall(r"\b(STR|AGI|VIT|INT|DEX|LUK)\b", src.get("primary", ""))))
    sec = [s for s in dict.fromkeys(s.lower() for s in re.findall(r"\b(STR|AGI|VIT|INT|DEX|LUK)\b", src.get("secondary", ""))) if s not in pri]
    return pri, sec


def gear_from_builds(src, fallback, two_hand):
    def first_id(pattern, text):
        m = re.search(pattern, text or "")
        if not m:
            raise ValueError(f"Missing gear ID for {pattern} in {text}")
        return [int(m.group(1))]

    w_ids = first_id(r"#(\d+)", src["weapon"].split("：")[0])
    s_ids = [] if two_hand else first_id(r"#(\d+)", src["shield"].split("：")[0])

    head_txt = src.get("head", "").split("｜")[0]
    ht = first_id(r"頭上：[^＋#]*#(\d+)", head_txt)
    hm = first_id(r"頭中：[^＋#]*#(\d+)", head_txt)
    hl = first_id(r"頭下：[^＋#]*#(\d+)", head_txt)

    arm_txt = src.get("armor", "")
    ar = first_id(r"護甲：[^｜#]*#(\d+)", arm_txt)
    ga = first_id(r"披肩：[^｜#]*#(\d+)", arm_txt)
    sh = first_id(r"鞋：[^｜#]*#(\d+)", arm_txt)

    acc_head = src.get("acc", "").split("：")[0]
    acc_ids = [int(x) for x in re.findall(r"#(\d+)", acc_head)]
    if len(acc_ids) == 1 and re.search(r"[×x]\s*2", acc_head):
        acc_ids *= 2
    if len(acc_ids) != 2:
        raise ValueError(f"Expected two accessory IDs: {acc_head}")
    acc1, acc2 = [acc_ids[0]], [acc_ids[1]]

    return {
        "weapon": w_ids,
        "shield": s_ids,
        "head_top": ht,
        "head_mid": hm,
        "head_low": hl,
        "armor": ar,
        "garment": ga,
        "shoes": sh,
        "acc1": acc1,
        "acc2": acc2,
    }


def cards_for(jid, mode, two_hand):
    is_magic = jid in MAGIC_JOBS
    is_ranged = jid in RANGED_JOBS
    if is_magic:
        w = [4625, 4147, 4147, 4318] if mode == "clear" else [4251, 4251, 4251, 4625]
    elif jid == "creator" and mode == "boss":
        w = [4137, 4137, 4140, 4140]
    elif jid == "creator" and mode == "raid":
        w = [4137, 4137, 4137, 4115]
    elif jid == "clown" and mode == "clear":
        w = [4305, 4147, 4318, 4323]
    elif mode == "clear":
        w = [4305, 4246, 4147, 4115] if jid in CRIT_CLEAR_JOBS else [4305, 4147, 4318, 4115]
    elif mode == "raid":
        w = [4140, 4140, 4305, 4126] if jid in RAID_BOSS_WEAPON_JOBS else [4140, 4305, 4147, 4115]
    else:
        w = [4140, 4140, 4140, 4126]

    if two_hand:
        s = []
    elif mode == "clear":
        s = [4277, 4277] if jid in ("clown", "gypsy") else [4243, 4138]
    elif mode == "raid":
        s = [4253, 4277] if jid in ("clown", "gypsy") else [4253, 4138]
    else:
        s = [4253, 4277] if jid in ("clown", "gypsy") else ([4253, 95102] if jid == "star_gladiator" else [4253, 4138])

    if mode == "raid":
        if is_magic or is_ranged or jid == "creator":
            head = {"head_top": [4148, 4148], "head_mid": [4148, 4372], "head_low": [4148, 4372]}
        else:
            head = {"head_top": [4148, 4148], "head_mid": [4372, 4112], "head_low": [4372, 4112]}
        shoes = [4168, 4123] if is_magic else [300297, 4123]
        acc1 = [4384, 4324]
        acc2 = [4297, 4144] if is_ranged else [4225, 4144]
        return {
            "weapon": w,
            "shield": s,
            **head,
            "armor": [4386, 4099],
            "garment": [4303, 4174],
            "shoes": shoes,
            "acc1": acc1,
            "acc2": acc2,
        }

    if mode == "clear":
        if is_magic or is_ranged or jid == "creator":
            head = {"head_top": [4148, 4148], "head_mid": [4372, 4148], "head_low": [4372, 4148]}
        else:
            head = {"head_top": [4109, 4148], "head_mid": [4372, 4148], "head_low": [4109, 4148]}
    elif jid in ("lord_knight", "paladin"):
        head = {"head_top": [4148, 4148], "head_mid": [4372, 4112], "head_low": [4372, 4112]}
    else:
        head = {"head_top": [4148, 4148], "head_mid": [4148, 4372], "head_low": [4148, 4372]}
    armor = [4299, 4417] if mode == "clear" else [4299, 4386]
    garment = [4303, 4174]
    shoes = [4168, 4123] if is_magic else ([300297, 300297] if mode == "boss" else [300297, 4123])
    if mode == "clear":
        acc1 = [4297, 4324] if is_ranged else [4225, 4324]
        acc2 = [4144, 4225] if is_magic else [4144, 4331]
    else:
        acc1 = [4297, 4187] if is_ranged else [4225, 4187]
        acc2 = [4384, 4385] if is_magic else [4144, 4297 if is_ranged else 4187]
    return {"weapon": w, "shield": s, **head, "armor": armor, "garment": garment, "shoes": shoes, "acc1": acc1, "acc2": acc2}


def main():
    txt = BUILDS_HTML.read_text(encoding="utf-8")
    builds_squad = parse_squad_from_builds()
    card_map = parse_card_map(txt)
    card_names = sorted(card_map.keys(), key=len, reverse=True)
    jobs = json.loads(re.search(r"const JOBS = (\[.*?\]);", txt).group(1))
    pools = read_affix_pools(txt)
    pet_match = re.search(r"const PET_GUIDES = (\{.*?\});", txt, re.S)
    if not pet_match:
        raise ValueError("Missing PET_GUIDES in builds.html")
    pet_guides = json.loads(pet_match.group(1))
    raid_m = re.search(r"const RAID_BUILDS = (\{.*?\});\s*let currentRaid", txt, re.S)
    raid_abyss = {}
    if raid_m:
        parsed_raid = json.loads(subprocess.check_output(
            ["node", "-e", "const fs=require('fs');const h=fs.readFileSync(process.argv[1],'utf8');const m=h.match(/const RAID_BUILDS = (\\{[\\s\\S]*?\\});\\s*let currentRaid/);const R=eval('('+m[1]+')');for(const raid of Object.values(R))for(const [id,j] of Object.entries(raid.jobs))if(!j.armor?.split('｜')[0].includes('#4386'))throw Error(raid.id+':'+id+' missing #4386');console.log(JSON.stringify({abyss:R.abyss_03.jobs,abbey:R.abbey_03.jobs}));", str(BUILDS_HTML)],
            text=True,
            encoding="utf-8",
        ))
        raid_abyss = parsed_raid["abyss"]
        raid_abbey = parsed_raid["abbey"]
        if len(raid_abbey) != 17 or set(raid_abbey) != set(raid_abyss):
            raise ValueError("Incomplete Abbey builds")
    all_trees = json.loads(re.search(r"const ALL_TREES = (\{.*?\});", txt).group(1))
    boss_trees = json.loads(re.search(r"const BOSS_TREES = (\{.*?\});", txt).group(1))
    first_trees = json.loads(re.search(r"const FIRST_TREES = (\{.*?\});", txt).group(1))
    clear_first_trees = json.loads(re.search(r"const CLEAR_FIRST_TREES = (\{.*?\});", txt).group(1))
    boss_first_trees = json.loads(re.search(r"const BOSS_FIRST_TREES = (\{.*?\});", txt).group(1))
    raid_first_m = re.search(r"const RAID_FIRST_TREES = (\{.*?\});", txt)
    raid_first_trees = json.loads(raid_first_m.group(1)).get("abyss_03", {}) if raid_first_m else {}
    raid_trees_m = re.search(r"const RAID_TREES = (\{.*?\});", txt)
    raid_trees = json.loads(raid_trees_m.group(1)).get("abyss_03", {}) if raid_trees_m else {}

    skill_ids = json.loads(Path(__file__).with_name("loadout-skills.json").read_text(encoding="utf-8"))
    if {j["id"] for j in jobs} != set(JOB_META) or len(jobs) != 17 or set(raid_abyss) != set(JOB_META):
        raise ValueError("Incomplete build or raid guide")
    if set(pet_guides) != set(JOB_META) or any(not all(pet_guides[jid].get(k) for k in ("clear", "boss", "budget", "note")) for jid in JOB_META):
        raise ValueError("Incomplete per-job pet recommendations")
    out_jobs = []
    for j in jobs:
        jid = j["id"]
        meta = JOB_META[jid]
        has_first = jid not in ("ninja", "gunslinger")
        stats6 = j.get("stats6") or {}
        pri_stats, sec_stats = parse_stats_pair(stats6)
        entry = {
            "id": jid,
            "name": j["name"],
            "baseJob": meta["base"],
            "gender": meta.get("gender"),
            "primaryStats": pri_stats,
            "secondaryStats": sec_stats,
            "trees": {
                "first": compact_tree(first_trees.get(jid), 50, f"{jid}/first") if has_first else None,
                "raid_first": compact_tree(raid_first_trees.get(jid), 50, f"{jid}/raid_first") if has_first else None,
                "clear": compact_tree(all_trees.get(jid), 100, f"{jid}/clear"),
                "boss": compact_tree(boss_trees.get(jid), 100, f"{jid}/boss"),
                "raid": compact_tree(raid_trees.get(jid), 100, f"{jid}/raid"),
                **({"boss_first": compact_tree(boss_first_trees[jid], 50, f"{jid}/boss_first")} if jid in boss_first_trees else {}),
                **({"clear_first": compact_tree(clear_first_trees[jid], 50, f"{jid}/clear_first")} if jid in clear_first_trees else {}),
            },
            "modes": {},
            "petGuide": pet_guides[jid],
        }
        for mode, label in [("clear", "通關推圖流"), ("boss", "極限打王MVP流"), ("raid", "特殊副本推圖流（深淵湖地下洞穴）")]:
            if mode == "raid":
                rj = raid_abyss.get(jid, {"base": "raidCore", "role": "大型遠征"})
                base_mode = rj["base"]
                b = j["raidCore"]
                if rj.get("skills"):
                    b = {**b, "skills": rj["skills"]}
                is_boss = base_mode == "boss"
                two_hand = "雙手武器不可持盾" in rj.get("shield", "") or "雙手武器不可持盾" in b.get("shield", "")
                w_ids = meta.get("wBoss", meta["w"]) if is_boss else meta["w"]
                s_ids = [] if two_hand else (meta.get("sBoss", meta["s"]) if is_boss else meta["s"])
                fb_gear = {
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
                }
                m_pri, m_sec = parse_stats_pair(rj.get("stats"), stats6)
                gear_skills = recommended_gear_skills(pools[jid]["raid"], skill_ids)
                entry["modes"][mode] = {
                    "label": label,
                    "spec": f"深淵湖地下洞穴專用（{rj['role']}）｜{b.get('spec', '').replace('⚡ 全能雙棲：', '')}",
                    "slots5": [x[0] if isinstance(x, list) else x for x in b.get("slots5", [])],
                    "skill": recommended_focus_skill(b, skill_ids),
                    "deity": recommended_focus_skill(b, skill_ids),
                    **gear_skills,
                    "requiredAffixes": [{"stat": "cd", "min": 0.04}],
                    "twoHand": two_hand,
                    "primaryStats": m_pri,
                    "secondaryStats": m_sec,
                    "gear": gear_from_builds(rj, fb_gear, two_hand),
                    "cards": cards_from_builds(jid, "raid", two_hand, rj, card_names, card_map, cards_for(jid, "raid", two_hand)),
                    "squad": squad_for(jid, "raid", builds_squad),
                }
                abbey = raid_abbey[jid]
                if any(abbey.get(k) != rj.get(k) for k in ("base", "weapon", "shield", "head", "acc", "redJewelSkill", "yellowJewels", "skillGemPreset", "orangePreset")):
                    raise ValueError(f"Review new Abbey gear/skill differences: {jid}")
                if abbey.get("blueDrCount") != rj.get("blueDrCount") and abbey.get("blueDrCount") != 0:
                    raise ValueError(f"Review new Abbey jewels: {jid}")
                abbey_cards = cards_from_builds(jid, "raid", two_hand, abbey, card_names, card_map, cards_for(jid, "raid", two_hand))
                if abbey_cards != entry["modes"][mode]["cards"] or gear_from_builds(abbey, fb_gear, two_hand) != entry["modes"][mode]["gear"]:
                    raise ValueError(f"Invalid Abbey cards or gear: {jid}")
                entry["raidStages"] = {"abbey_03": {"label": "特殊副本推圖流（無名島修道院）",
                    "spec": f"無名島修道院專用（{abbey['role']}）｜{abbey['tip']}", "armor": abbey_cards["armor"]}}
                continue
            b = j[mode]
            is_boss = mode == "boss"
            two_hand = "雙手武器不可持盾" in b.get("shield", "")
            gear_skills = recommended_gear_skills(pools[jid][mode], skill_ids)
            w_ids = meta.get("wBoss", meta["w"]) if is_boss else meta["w"]
            s_ids = [] if two_hand else (meta.get("sBoss", meta["s"]) if is_boss else meta["s"])
            fb_gear = {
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
            }
            m_pri, m_sec = parse_stats_pair(b.get("stats"), stats6)
            entry["modes"][mode] = {
                "label": label,
                "spec": b.get("spec", ""),
                "slots5": [x[0] if isinstance(x, list) else x for x in b.get("slots5", [])],
                "skill": recommended_focus_skill(b, skill_ids),
                "deity": recommended_focus_skill(b, skill_ids),
                **gear_skills,
                "requiredAffixes": [{"stat": "cd", "min": 0.04}],
                "twoHand": two_hand,
                "primaryStats": m_pri,
                "secondaryStats": m_sec,
                "gear": gear_from_builds(b, fb_gear, two_hand),
                "cards": cards_from_builds(jid, mode, two_hand, b, card_names, card_map, cards_for(jid, mode, two_hand)),
                "squad": squad_for(jid, mode, builds_squad),
            }
        for mode, spec in entry["modes"].items():
            labels = [re.split(r"[（(]", value)[0].strip() for value in spec["slots5"]]
            ids = [skill_ids.get(label) for label in labels]
            if None in ids or not (1 <= len(ids) <= 5 if mode in ("clear", "raid") else len(ids) == 5) or len(set(ids)) != len(ids) or spec["skill"] not in ids:
                raise ValueError(f"Invalid skills for {jid}/{mode}: {labels} -> {ids}")
            source_build = raid_abyss.get(jid, {}) if mode == "raid" else j[mode]
            for key in ("gearSkills", "weaponSkills"):
                if any(skill != "basic" and skill not in ids for skill in spec[key]):
                    if mode == "boss" or not source_build.get("allowInactiveAffix"):
                        raise ValueError(f"Inactive recommendation for {jid}/{mode}: {spec[key]}")
                    # An upstream legal affix may have no matching active
                    # skill. Prefer any active affix; never add a wrong skill.
                    spec[key] = [k for k in spec[key] if k == "basic" or k in ids] or spec[key][:1]
                    spec["allowInactiveAffix"] = True
            spec["gearSkill"] = spec["gearSkills"][0]
            spec["skillIds"] = ids

            # A trial applies to the exact catalog loadout that produced it.
            # If upstream changes cards or skills, retain the normal dynamic recipe.
            source_build = raid_abyss.get(jid, {}) if mode == "raid" else j[mode]
            trial = source_build.get("testedJewels")
            if mode in ("clear", "raid") and (source_build.get("stats") or {}).get("green"):
                green = source_build["stats"]["green"]
                if green != spec["primaryStats"]:
                    raise ValueError(f"Invalid green gems for {jid}/{mode}")
                spec["waveGreen"] = green
            previous_book = (jid == "high_priest" and mode == "boss" and spec["gear"]["weapon"] == [1528] and trial and trial.get("gear") == {**spec["gear"], "weapon": [1558]})
            if (trial and (trial.get("gear") == spec["gear"] or previous_book or source_build.get("reuseJewelGear") == {"from": trial.get("gear"), "to": spec["gear"]}) and (trial.get("skills") == ids or source_build.get("reuseJewelSkills") == {"from": trial.get("skills"), "to": ids}) and (trial.get("cards") == spec["cards"] or source_build.get("reuseJewelCards") == {"from": trial.get("cards"), "to": spec["cards"]})
                    and trial.get("gearSkills") == spec["gearSkills"]):
                patterns = {
                    **dict.fromkeys(("weapon", "shield", "acc1", "acc2"), r"g\.(?:str|agi|vit|int|dex|luk)\.4"),
                    **dict.fromkeys(("head_top", "head_mid", "head_low"), r"o\.(?:cd|area|critDmg|crit)\.4"),
                    **dict.fromkeys(("armor", "garment", "shoes"), r"b\.(?:dr|hp|regen)\.4"),
                }
                for slot, pair in trial["slots"].items():
                    if slot not in patterns or not spec["cards"][slot] or len(pair) != 2:
                        raise ValueError(f"Invalid jewel slot for {jid}/{mode}/{slot}")
                    for key in pair:
                        if re.fullmatch(r"g\.(?:str|agi|vit|int|dex|luk)\.4", key):
                            continue
                        matched = re.fullmatch(patterns[slot], key)
                        if not matched:
                            raise ValueError(f"Invalid jewel for {jid}/{mode}/{slot}: {key}")
                if previous_book:
                    spec["recommendedJewels"] = {k:v for k,v in trial["slots"].items() if k.startswith("head_")}
                else:
                    spec["testedJewels"] = trial["slots"]
            # Keep red damage gems independent of affixes and yellow utility gems.
            red = source_build.get("redJewelSkill")
            if red:
                if red not in ids or (red != spec["skill"] and (mode != "clear" or red != source_build.get("yellowJewels", {}).get("skill"))):
                    raise ValueError(f"Invalid red jewel focus for {jid}/{mode}: {red}")
                for slot in ("weapon", "shield"):
                    if spec["gear"].get(slot) and not (slot == "shield" and spec["twoHand"]):
                        spec.setdefault("testedJewels", {})[slot] = [f"r.{red}.4"] * 2
            # Match accessory utility to the damage skill, including raid builds with a separate focus.
            yellow = source_build.get("yellowJewels")
            if yellow:
                target = yellow["skill"]
                damage_skill = red or (spec["skill"] if spec["gearSkill"] == "basic" else spec["gearSkill"])
                # Wave menus may select an active skill independently of the historical red gem.
                if target not in ids or (mode == "boss" and target != damage_skill):
                    raise ValueError(f"Invalid yellow jewel skill for {jid}/{mode}: {target}")
                key = "recommendedJewels" if "recommendedJewels" in spec else "testedJewels"
                for slot in ("acc1", "acc2"):
                    effect = "area" if slot == "acc2" and yellow["area"] else "haste"
                    spec.setdefault(key, {})[slot] = [f"y.{target}.{effect}.4"] * 2
            for slot, pair in source_build.get("splitGems", {}).items():
                if slot not in ("shield", "acc2") or not spec["gear"].get(slot) or len(pair) != 2:
                    raise ValueError(f"Invalid split slot for {jid}/{mode}")
                for gem in pair:
                    parts = gem.split(".")
                    if len(parts) < 3 or parts[1] not in ids or parts[1] != spec["skill"] or (
                        gem != f"r.{parts[1]}.4" if slot == "shield" else
                        gem not in (f"y.{parts[1]}.area.4", f"y.{parts[1]}.haste.4")
                    ):
                        raise ValueError(f"Invalid split gem for {jid}/{mode}: {gem}")
                spec.setdefault("testedJewels", {})[slot] = pair
            # Current focus-gem audit is authoritative for the four skill sockets.
            # Historical red/yellow and test rows remain documentation, not live selection.
            focus_pairs = source_build.get("skillGemPreset")
            if focus_pairs is not None:
                official = json.loads((ROOT.parent / "scripts/upstream-gem-recipes.json").read_text())["jobs"][jid]
                recipe = official.get(spec["skill"], {})
                expected_slots = {slot for slot in ("weapon", "shield", "acc1", "acc2") if spec["gear"].get(slot) and not (slot == "shield" and spec["twoHand"])}
                if set(focus_pairs) != expected_slots:
                    raise ValueError(f"Missing audited gem slot {jid}/{mode}")
                for slot, pair in focus_pairs.items():
                    if len(pair) != 2:
                        raise ValueError(f"Invalid audited gem pair {jid}/{mode}/{slot}")
                    red = slot in ("weapon", "shield")
                    for gem in pair:
                        parts = gem.split(".")
                        if gem.startswith("g."):
                            if len(parts) != 3 or parts[2] != "4" or parts[1] not in spec["primaryStats"] or (red and recipe.get("dmg")) or (not red and recipe.get("utils")):
                                raise ValueError(f"Invalid primary-stat fallback {jid}/{mode}/{slot}: {gem}")
                        elif red:
                            if gem != f"r.{spec['skill']}.4" or not recipe.get("dmg"):
                                raise ValueError(f"Invalid native red gem {jid}/{mode}/{slot}: {gem}")
                        elif len(parts) != 4 or parts[0] != "y" or parts[1] != spec["skill"] or parts[2] not in recipe.get("utils", []) or parts[3] != "4":
                            raise ValueError(f"Invalid native yellow gem {jid}/{mode}/{slot}: {gem}")
                    spec.setdefault("testedJewels", {})[slot] = pair
            count = source_build.get("blueDrCount")
            if count is not None:
                if count not in (0, 1, 2, 3, 4):
                    raise ValueError(f"Invalid blue jewel count for {jid}/{mode}")
                key = "recommendedJewels" if "recommendedJewels" in spec else "testedJewels"
                blue = spec.setdefault(key, {})
                blue["armor"] = ["b.dr.4" if count else "b.hp.4", "b.dr.4" if count == 4 else "b.hp.4"]
                blue["garment"] = ["b.hp.4" if count <= 1 else "b.dr.4", "b.hp.4"]
                blue["shoes"] = ["b.hp.4" if count <= 2 else "b.dr.4", "b.hp.4"]
            if mode == "raid" and raid_abbey[jid].get("blueDrCount") == 0:
                entry["raidStages"]["abbey_03"]["hpOnly"] = True
            orange = source_build.get("orangePreset")
            if orange is not None:
                allowed = {"o.crit.4", "o.critDmg.4", "o.cd.4", "o.area.4"}
                if set(orange) != {"head_top", "head_mid", "head_low"} or any(
                    len(pair) != 2 or not set(pair) <= allowed for pair in orange.values()
                ):
                    raise ValueError(f"Invalid orange preset for {jid}/{mode}")
                key = "recommendedJewels" if "recommendedJewels" in spec else "testedJewels"
                spec.setdefault(key, {}).update(orange)
        if jid == "assassin_cross":
            entry["raidDual"] = j["raidDual"]
        out_jobs.append(entry)

    source = {
        "page": "builds.html",
        "sha256": hashlib.sha256(BUILDS_HTML.read_bytes().replace(b"\r\n", b"\n")).hexdigest()[:16],
        "jobs": len(out_jobs),
        "modesPerJob": 3,
    }
    generated = (
        "// Auto-generated from builds.html for 配裝 NPC\nexport const LOADOUT_SOURCE = "
        + json.dumps(source, ensure_ascii=False, separators=(",", ":"))
        + ";\nexport const LOADOUT_JOBS = "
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
    output = Path(sys.argv[2]) / OUT_JS.name if sys.argv[1:2] == ["--stage"] else OUT_JS
    output.write_text(generated, encoding="utf-8", newline="\n")
    print(f"Synced {output} ({len(out_jobs)} jobs)")


if __name__ == "__main__":
    main()
