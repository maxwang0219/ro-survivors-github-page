// Read-only stage, monster, drop, and drop-rate directory rebuilt from live game data.
const KIND_LABEL = Object.freeze({ normal: "一般怪", mini: "小王", mvp: "MVP" });
const CATEGORY_LABEL = Object.freeze({ expedition: "遠征關卡", festival: "活動關卡", special: "特殊副本" });

const cardPreviewCatalog = new Map();
export function registerCardPreviewCatalog(cardList) {
  cardPreviewCatalog.clear();
  for (const c of cardList ?? []) {
    if (c && c.id != null) cardPreviewCatalog.set(Number(c.id), c);
  }
}

let gearPreviewCtx = null;
const gearPreviewCatalog = new Map();
export function registerGearPreviewCatalog(ctx) {
  gearPreviewCtx = ctx || null;
  gearPreviewCatalog.clear();
  for (const item of ctx?.items ?? []) {
    if (item && item.id != null) gearPreviewCatalog.set(Number(item.id), item);
  }
}

export function formatDropRate(rate) {
  if (!Number.isFinite(rate) || rate <= 0) return "—";
  const pct = Math.min(100, rate * 100);
  if (pct >= 10) return Number(pct.toFixed(1)) + "%";
  if (pct >= 1) return Number(pct.toFixed(2)) + "%";
  if (pct >= 0.1) return Number(pct.toFixed(3)) + "%";
  return Number(pct.toFixed(4)) + "%";
}

function formatClock(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

function uniqueBy(list, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function buildStageCatalog({
  stages, scripts, enemies, gearDrops, gearDefs, cardByMob, cards,
  dropRate, cardRates, easyCardFactor,
  festivalBalls, ballByMob, ballCards, ballInfo,
  partyStages, quickPartyStages,
  stageLevelsLabel, stagePrevious, stageEnemyDef,
  mobName, mobTraits, mobWeak, itemName, itemIcon, cardName, cardIcon,
  specialGear, petEggInfo, jobWeapons, jobName,
  specialStages = [], isRaidStage = () => false,
}) {
  const partySet = new Set(partyStages ?? []);
  const quickSet = new Set(quickPartyStages ?? []);

  function buildMobEntry(mobId, kind, stage, extra = {}) {
    const script = scripts[stage.id] ?? {};
    const def = stageEnemyDef ? stageEnemyDef(script, mobId) : enemies[mobId];
    const isBoss = kind !== "normal";
    const level = script.mobLevels?.[mobId] ?? def?.level ?? null;
    const rawGear = gearDrops[mobId] ?? [];
    const gear = rawGear
      .filter(row => {
        const g = gearDefs[row.id];
        return g && !g.starter && !(specialGear && specialGear(row.id));
      })
      .map(row => ({
        id: row.id,
        name: itemName(row.id),
        icon: itemIcon ? itemIcon(row.id) : "",
        rate: dropRate(row.id, row.rate, isBoss),
        rateText: formatDropRate(dropRate(row.id, row.rate, isBoss)),
      }));

    const cardId = cardByMob[mobId];
    let card = null;
    const ballId = stage.season ? ballByMob?.[mobId] : undefined;
    if (stage.season && isBoss) {
      if (ballId !== undefined) {
        const info = ballInfo(ballId);
        const list = (ballCards?.[ballId] ?? []).filter(id => cards[id]);
        if (cardId && cards[cardId] && list.includes(cardId)) {
          const perCard = info.rate / Math.max(1, list.length);
          card = {
            id: cardId,
            name: cardName(cardId),
            icon: cardIcon ? cardIcon(cardId) : "",
            rate: perCard,
            rateText: `${info.name}開卡 ${formatDropRate(info.rate)}` + (list.length > 1 ? `（單張 ${formatDropRate(perCard)}）` : ""),
            viaBall: info.name,
          };
        }
      }
    } else if (cardId && cards[cardId]) {
      const base = isBoss ? cardRates.boss : cardRates.mob;
      const easy = isBoss ? 0 : base * easyCardFactor;
      card = {
        id: cardId,
        name: cardName(cardId),
        icon: cardIcon ? cardIcon(cardId) : "",
        rate: base,
        rateText: isBoss
          ? `${formatDropRate(base)}（簡單不掉）`
          : `${formatDropRate(base)}（簡單 ${formatDropRate(easy)}）`,
      };
    }

    const ball = ballId !== undefined ? {
      id: ballId,
      name: ballInfo(ballId).name,
      icon: ballInfo(ballId).icon,
      rateText: def?.group ? "雙王全滅 100%" : "擊敗必掉 100%",
    } : null;

    const pet = petEggInfo ? petEggInfo(mobId, stage) : null;
    return {
      id: mobId,
      name: mobName(mobId),
      kind,
      kindLabel: KIND_LABEL[kind],
      level,
      spawnText: extra.spawnText ?? "",
      note: extra.note ?? "",
      traits: mobTraits ? mobTraits(mobId) : [],
      weak: mobWeak ? mobWeak(mobId) : "",
      gear,
      card,
      ball,
      pet,
    };
  }

  const catalog = [];
  for (const stage of stages) {
    if (!stage.map && !stage.storyOnly) continue;
    const script = scripts[stage.id] ?? {};
    const raid = isRaidStage(stage.id);
    const category = stage.season ? "festival" : raid ? "special" : "expedition";
    const prev = stagePrevious ? stagePrevious(stage) : null;
    const modes = raid
      ? ["單人", "1～5 人大型遠征"]
      : ["單人", partySet.has(stage.id) && "組隊", quickSet.has(stage.id) && "快速組隊"].filter(Boolean);
    const requirements = raid
      ? ["南門「特殊副本」進入（無門檻）"]
      : [
          prev ? "通關 " + prev.name + (prev.mvp ? "（" + mobName(prev.mvp.id) + "）" : "") : null,
          stage.gsMin ? "GS " + stage.gsMin : null,
          stage.jobLvMin ? "Job Lv " + stage.jobLvMin : null,
        ].filter(Boolean);

    const mvps = [];
    const minis = [];
    const normals = [];

    if (!stage.storyOnly) {
      if (stage.mvp?.id) {
        mvps.push(buildMobEntry(stage.mvp.id, "mvp", stage, {
          spawnText: stage.mvp.t != null ? formatClock(stage.mvp.t) : "",
        }));
      }
      if (script.rare?.id) {
        const chanceText = script.rare.chance ? `基礎出現率 ${formatDropRate(script.rare.chance)}` : "稀有登場";
        const kind = enemies[script.rare.id]?.boss === "mini" ? "mini" : "mvp";
        const target = kind === "mvp" ? mvps : minis;
        target.push(buildMobEntry(script.rare.id, kind, stage, {
          spawnText: "稀有頭目",
          note: `${chanceText}（組隊或使用活動道具 100% 出現）`,
        }));
      }
      for (const m of stage.minis ?? []) {
        const def = enemies[m.id];
        const kind = def?.boss === "mvp" ? "mvp" : "mini";
        (kind === "mvp" ? mvps : minis).push(buildMobEntry(m.id, kind, stage, {
          spawnText: m.t != null ? formatClock(m.t) : "",
        }));
      }
      for (const id of stage.monsters ?? []) {
        normals.push(buildMobEntry(id, "normal", stage));
      }
      if (script.rareMob?.id && !(stage.monsters ?? []).includes(script.rareMob.id)) {
        const rm = script.rareMob;
        const kind = enemies[rm.id]?.boss === "mvp" ? "mvp" : enemies[rm.id]?.boss === "mini" ? "mini" : "normal";
        const target = kind === "mvp" ? mvps : kind === "mini" ? minis : normals;
        target.push(buildMobEntry(rm.id, kind, stage, {
          spawnText: rm.t != null ? formatClock(rm.t) : "稀有",
          note: rm.chance ? `稀有出現率 ${formatDropRate(rm.chance)}` : "稀有出現",
        }));
      }
    }

    const rewards = [];
    if (script.reward && gearDefs[script.reward]) {
      rewards.push({
        kind: "gear",
        id: script.reward,
        name: itemName(script.reward),
        icon: itemIcon ? itemIcon(script.reward) : "",
        note: "首通固定獎勵（100%）",
      });
    }
    if ((script.jobWeapon || (stage.story && scripts[stage.story]?.jobWeapon)) && jobWeapons) {
      const jobsText = Object.keys(jobWeapons).map(j => jobName ? jobName(j) : j).filter(Boolean).join("、");
      rewards.push({
        kind: "notice",
        name: "劇情職業武器獎勵",
        note: jobsText ? `依職業發放（${jobsText}）` : "依角色職業發放",
      });
    }

    const stageBossIds = new Set([
      ...(stage.minis ?? []).map(m => m.id),
      stage.mvp?.id,
      script.rare?.id,
    ].filter(Boolean));
    const balls = stage.season ? (festivalBalls(stage.id) ?? []).map(ballId => {
      const info = ballInfo(ballId);
      const list = (ballCards?.[ballId] ?? []).filter(id => cards[id]);
      const perCard = list.length ? info.rate / list.length : 0;
      const droppers = Object.entries(ballByMob ?? {})
        .filter(([mobId, ball]) => ball === ballId && stageBossIds.has(mobId))
        .map(([mobId]) => mobName(mobId));
      return {
        id: ballId,
        name: info.name,
        icon: info.icon,
        rateText: `開卡率 ${formatDropRate(info.rate)}` + (list.length > 1 ? `（池內 ${list.length} 張，單張 ${formatDropRate(perCard)}）` : ""),
        costText: info.cost ? `${info.cost} 碎片可合成 1 個活動召喚道具` : "",
        cards: list.map(id => ({ id, name: cardName(id), icon: cardIcon ? cardIcon(id) : "", rateText: formatDropRate(perCard) })),
        droppers,
      };
    }) : [];

    const normList = uniqueBy(normals, m => m.id);
    const miniList = uniqueBy(minis, m => m.id);
    const mvpList = uniqueBy(mvps, m => m.id);
    const mobLvs = normList.map(m => m.level).filter(Number.isFinite);
    const bossLvs = [...miniList, ...mvpList].map(m => m.level).filter(Number.isFinite);
    const minMobLv = mobLvs.length ? Math.min(...mobLvs) : null;
    const maxMobLv = mobLvs.length ? Math.max(...mobLvs) : null;
    const maxBossLv = bossLvs.length ? Math.max(...bossLvs) : maxMobLv;
    const jobCap = Number.isFinite(script.jobCap) ? script.jobCap : null;
    const stageJobRank = (stage.tier ?? 1) >= 3 ? 2 : 1;
    const charExp = Number.isFinite(script.charExp) ? script.charExp : 1;
    let expSummary = "";
    let expNote = "";
    if (!stage.storyOnly) {
      if (charExp < 1) {
        expSummary = `角色經驗 ${Math.round(charExp * 100)}%`;
        expNote = `⚠️ 活動關卡角色經驗僅 ${Math.round(charExp * 100)}%（專門刷活動卡／扭蛋，不建議拿來練等）。`;
      } else if (minMobLv != null && maxMobLv != null) {
        const jobLabel = stageJobRank >= 2 ? "二轉/進階 Job上限" : "一轉 Job上限";
        const penaltyPart = minMobLv === maxMobLv
          ? `Base Lv ≥ ${maxMobLv + 1} 全小怪經驗折半（×0.5/級）`
          : `Base Lv ≥ ${minMobLv + 1} 低等怪折半、≥ ${maxMobLv + 1} 全小怪折半`;
        const bossPart = maxBossLv && maxBossLv > maxMobLv ? `（頭目最高 Lv.${maxBossLv}）` : "";
        const jobPart = jobCap != null
          ? ` ｜ ${jobLabel} ${jobCap}${jobCap >= 100 ? "（滿級不懲罰）" : `（達 Job Lv.${jobCap} 起折半）`}`
          : "";
        expSummary = `練等 ≤Lv.${maxMobLv}` + (jobCap != null ? ` · JobCap ${jobCap}` : "");
        expNote = `📈 最佳練等：Base Lv ≤ ${maxMobLv}${bossPart}（越級打怪 100% 無懲罰；${penaltyPart}）${jobPart}`;
      }
    }

    catalog.push({
      id: stage.id,
      name: stage.name,
      category,
      categoryLabel: CATEGORY_LABEL[category],
      tier: stage.tier ?? 1,
      storyOnly: !!stage.storyOnly,
      levelsLabel: stageLevelsLabel ? stageLevelsLabel(stage) : "",
      durationText: !stage.storyOnly && script.runLength ? formatClock(script.runLength) : "",
      expSummary,
      expNote,
      modes,
      requirements,
      mvps: mvpList,
      minis: miniList,
      normals: normList,
      balls,
      rewards,
    });
  }

  for (const extra of specialStages) catalog.push(extra);
  if (!catalog.some(s => s.id === "sograt_desert")) {
    const pGearWeights = [[2288, "4/15"], [2248, "3/15"], [2615, "3/15"], [2604, "3/15"], [1219, "2/15"]];
    const pGear = pGearWeights.map(([id, w]) => ({
      id,
      name: itemName ? itemName(id) : `#${id}`,
      icon: itemIcon ? itemIcon(id) : "",
      rate: 0.1,
      rateText: `T4 聖物（鑽地 10% · 權重 ${w}）`,
    }));
    catalog.push({
      id: "sograt_desert",
      name: "蘇克拉特沙漠（副本王・皮里恩）",
      category: "special",
      categoryLabel: CATEGORY_LABEL.special,
      tier: 4,
      storyOnly: false,
      levelsLabel: "Lv 44–50（2 倍血條）",
      durationText: "15:00",
      expSummary: "每小時整點全服討伐",
      expNote: "🏜️ v2.11.0 新副本王！每小時整點（:00）開放，血條加厚為 2 倍（1× 攻擊）；每小時 30 分百人世界王仍為蟻后（3× 攻擊）。",
      summaryNote: "⚠️ 必躲機制：扇形 4 秒大口吞噬（站王身上躲不掉，必往外側拉開）、4 秒預警範圍石化 6 秒、鑽地三連噴（第 3 爆 2.2×）、長舌甩擊（吞沙妖最多 +30% 傷）與地震兩連爆。",
      modes: ["每小時整點討伐", "全服共享血條"],
      requirements: ["每小時整點（:00）於南門進入（無裝分門檻）"],
      mvps: [{
        id: "phreeoni",
        name: "皮里恩",
        kind: "mvp",
        kindLabel: KIND_LABEL.mvp,
        level: 50,
        spawnText: "開場登場",
        note: "貢獻前 5 名與尾刀必得 T4 聖物裝備；鑽地時 10% 機率掉落裝備；尾刀 10% 機率額外獲得皮里恩卡片！",
        traits: ["動物", "無", "大型"],
        weak: "",
        gear: pGear,
        card: {
          id: 4121,
          name: "皮里恩卡片",
          icon: cardIcon ? cardIcon(4121) : "",
          rate: 0.1,
          rateText: "尾刀限定 10%",
        },
        ball: null,
        pet: {
          name: "皮里恩寵物蛋 (#9151 · +3% 傷害 · +2% 爆擊)",
          rateText: "討伐參與獎",
        },
      }],
      minis: [],
      normals: [
        { id: "hode", name: "沙妖", kind: "normal", kindLabel: KIND_LABEL.normal, level: 46, spawnText: "", note: "被皮里恩吞噬會使其長舌傷害 +10%（最多疊 3 層）", traits: ["動物", "地", "中型"], weak: "火", gear: [], card: null, ball: null, pet: null },
        { id: "scorpion", name: "蠍子", kind: "normal", kindLabel: KIND_LABEL.normal, level: 44, spawnText: "", note: "", traits: ["昆蟲", "火", "小型"], weak: "水", gear: [], card: null, ball: null, pet: null },
        { id: "frilldora", name: "傘蜥", kind: "normal", kindLabel: KIND_LABEL.normal, level: 47, spawnText: "", note: "", traits: ["動物", "火", "中型"], weak: "水", gear: [], card: null, ball: null, pet: null },
        { id: "magnolia", name: "麥斯特", kind: "normal", kindLabel: KIND_LABEL.normal, level: 45, spawnText: "", note: "", traits: ["惡魔", "水", "小型"], weak: "風", gear: [], card: null, ball: null, pet: null },
      ],
      balls: [],
      rewards: [
        { kind: "card", id: 4121, name: "皮里恩卡片", icon: cardIcon ? cardIcon(4121) : "", note: "尾刀限定 10%（武器 · 全傷害 +10% · DEX +5）", mobId: "phreeoni", mobName: "皮里恩", mobKind: "mvp" },
        ...pGear.map(g => ({ kind: "gear", id: g.id, name: g.name, icon: g.icon, note: "貢獻前 5 / 尾刀必掉 T4 聖物" })),
      ],
    });
  }
  return catalog;
}

export function filterStages(catalog, { category = "all", tier = 0, query = "" } = {}) {
  const term = query.trim().toLowerCase();
  return catalog.filter(stage => {
    if (category === "expedition" && stage.category !== "expedition") return false;
    if (category === "event" && stage.category === "expedition") return false;
    if (tier && stage.tier !== tier) return false;
    if (!term) return true;
    const hay = [
      stage.name, stage.id, stage.categoryLabel, stage.levelsLabel,
      ...stage.requirements,
      ...[...stage.mvps, ...stage.minis, ...stage.normals].flatMap(m => [
        m.name, m.id, m.card?.name, m.card?.id, m.ball?.name, m.pet?.name,
        ...m.gear.flatMap(g => [g.name, g.id]),
      ]),
      ...stage.balls.flatMap(b => [b.name, ...b.cards.flatMap(c => [c.name, c.id])]),
      ...stage.rewards.flatMap(r => [r.name, r.note]),
    ].filter(Boolean).join(" ").toLowerCase();
    return hay.includes(term);
  });
}

export function openStageGuide({ mount, stages, onOpenCard, onOpenGear }) {
  const root = document.createElement("div");
  root.id = "stage-guide";
  root.className = "dir-panel";
  root.setAttribute("open", "");
  root.setAttribute("aria-label", "關卡與掉落查詢");
  root.innerHTML = `<header><strong>◆ 關卡與掉落查詢（遠征／活動）</strong></header>
    <section class="dir-controls">
      <nav data-cat aria-label="關卡分類"></nav>
      <nav data-tier aria-label="關卡階級"></nav>
      <div class="dir-search-row">
        <label>搜尋<input type="search" placeholder="關卡、怪物、小王、MVP、裝備、卡片" data-search></label>
        <button type="button" data-reset>重設</button>
      </div>
      <div class="dir-bar"><b data-count aria-live="polite"></b><small>標準難度 1× 基礎單件機率</small></div>
    </section>
    <main tabindex="0"><p data-hint></p><div data-list></div></main>`;

  const find = k => root.querySelector(`[data-${k}]`);
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };

  let category = "all";
  let tier = 0;
  let focusStageId = "";

  // In-place card preview modal (shows card slot + bonuses without leaving stage drops)
  const previewBackdrop = document.createElement("div");
  previewBackdrop.className = "dir-card-popover-bg";
  previewBackdrop.hidden = true;
  previewBackdrop.innerHTML = `<div class="dir-card-popover" role="dialog" aria-modal="true" aria-label="卡片效果預覽">
    <div class="dir-cp-head">
      <img class="dir-cp-img" width="48" height="62" alt="" hidden>
      <div class="dir-cp-title">
        <div class="dir-cp-badges"></div>
        <strong class="dir-cp-name"></strong>
        <small class="dir-cp-rate"></small>
      </div>
      <button type="button" class="dir-cp-x" aria-label="關閉">✕</button>
    </div>
    <div class="dir-cp-bonuses"></div>
    <div class="dir-cp-actions">
      <button type="button" class="dir-cp-jump">🔍 在卡片搜尋庫查看全部掉落 ↗</button>
      <button type="button" class="dir-cp-close">關閉</button>
    </div>
  </div>`;
  let previewCardId = null;
  let previewGearId = null;
  const closePreview = () => { previewBackdrop.hidden = true; previewCardId = null; previewGearId = null; };
  previewBackdrop.addEventListener("click", e => { if (e.target === previewBackdrop) closePreview(); });
  previewBackdrop.querySelector(".dir-cp-x").onclick = closePreview;
  previewBackdrop.querySelector(".dir-cp-close").onclick = closePreview;
  previewBackdrop.querySelector(".dir-cp-jump").onclick = () => {
    const cid = previewCardId;
    const gid = previewGearId;
    closePreview();
    if (cid != null && onOpenCard) onOpenCard(cid);
    else if (gid != null) { if (onOpenGear) onOpenGear(gid); else location.hash = "#equipment:" + gid; }
  };
  root.append(previewBackdrop);

  function bindCardChipPreview(chip, cardId, fallbackName, rateText, fallbackIcon) {
    const numId = Number(cardId);
    const applyHover = () => {
      const info = cardPreviewCatalog.get(numId);
      if (!info) return;
      const eff = info.bonuses?.length ? info.bonuses.join(" · ") : "無額外屬性說明";
      chip.title = `鑲嵌部位：${info.slotName} ｜ 效果：${eff}`;
    };
    chip.addEventListener("pointerenter", applyHover, { once: true });
    chip.onclick = () => {
      const info = cardPreviewCatalog.get(numId);
      if (!info) {
        if (onOpenCard) onOpenCard(numId);
        return;
      }
      previewCardId = numId;
      previewGearId = null;
      previewBackdrop.querySelector(".dir-cp-jump").textContent = "🔍 在卡片搜尋庫查看全部掉落 ↗";
      const img = previewBackdrop.querySelector(".dir-cp-img");
      const src = info.icon || fallbackIcon || "";
      if (src) { img.src = src; img.hidden = false; } else { img.hidden = true; }
      const badges = previewBackdrop.querySelector(".dir-cp-badges");
      badges.replaceChildren(
        el("span", info.rankLabel, `dir-badge dir-badge-${info.rank}`),
        el("span", `鑲嵌部位：${info.slotName}`, "dir-badge dir-badge-slot"),
        el("small", `#${numId}`, "dir-card-id"),
      );
      previewBackdrop.querySelector(".dir-cp-name").textContent = info.name || fallbackName || `#${numId}`;
      previewBackdrop.querySelector(".dir-cp-rate").textContent = rateText ? `本關掉率：${rateText}` : "";
      const bonusesEl = previewBackdrop.querySelector(".dir-cp-bonuses");
      bonusesEl.replaceChildren();
      const lines = info.bonuses?.length ? info.bonuses : ["無額外屬性說明"];
      for (const line of lines) bonusesEl.append(el("div", `• ${line}`, "dir-cp-line"));
      if (info.unique) bonusesEl.append(el("div", "※ 同名卡片效果只計一次", "dir-cp-unique"));
      previewBackdrop.hidden = false;
    };
  }

  function bindGearChipPreview(chip, itemId, fallbackName, rateText, fallbackIcon, stageTier) {
    const numId = Number(itemId);
    const getGearDetails = () => {
      const item = gearPreviewCatalog.get(numId);
      const ctx = gearPreviewCtx;
      if (!item || !ctx) return null;
      const slotText = [ctx.slots?.get(item.slot), item.type].filter(Boolean).join(" · ");
      const matching = item.sources?.filter(s => s.tier === stageTier) ?? [];
      const useTier = matching.length ? stageTier : (item.sources?.[0]?.tier || stageTier || 4);
      const tierSources = item.sources?.filter(s => s.tier === useTier) ?? [];
      const maxQ = tierSources.length ? Math.max(...tierSources.map(s => s.max)) : Math.max(0, (ctx.qualities?.length || 1) - 1);
      const maxQName = ctx.qualities?.[maxQ] || "最高品質";
      const statLinesMax = ctx.stats ? ctx.stats(numId, useTier, maxQ) : [];
      const statLinesBase = maxQ > 0 && ctx.stats ? ctx.stats(numId, useTier, 0) : [];
      const canRoll = tierSources.length ? tierSources.some(s => s.roll) : true;
      const rawPool = canRoll && ctx.rules?.pool ? [...new Set(ctx.rules.pool(numId, undefined, useTier))] : [];
      const skillNames = rawPool.map(id => ctx.skillName ? ctx.skillName(id) : id).filter(Boolean);
      const fitJobs = (ctx.jobs ?? []).filter(j => j.rank === 3 && item.fits(j)).map(j => j.name);
      const fitJobsFallback = fitJobs.length ? fitJobs : (ctx.jobs ?? []).filter(j => item.fits(j)).map(j => j.name);
      return { item, slotText, useTier, maxQ, maxQName, statLinesMax, statLinesBase, canRoll, skillNames, fitJobs: fitJobsFallback, rules: ctx.rules };
    };
    const applyHover = () => {
      const d = getGearDetails();
      if (!d) return;
      const eff = d.statLinesMax.length ? d.statLinesMax.join(" · ") : "無固定加成";
      chip.title = `${d.slotText}（T${d.useTier} ${d.maxQName}）｜ ${eff}`;
    };
    chip.addEventListener("pointerenter", applyHover, { once: true });
    chip.onclick = () => {
      const d = getGearDetails();
      if (!d) { location.hash = "#equipment:" + numId; return; }
      previewCardId = null;
      previewGearId = numId;
      const img = previewBackdrop.querySelector(".dir-cp-img");
      const src = d.item.icon || fallbackIcon || "";
      if (src) { img.src = src; img.hidden = false; } else { img.hidden = true; }
      const badges = previewBackdrop.querySelector(".dir-cp-badges");
      badges.replaceChildren(
        el("span", `T${d.useTier} 裝備`, "dir-badge dir-badge-expedition"),
        el("span", d.slotText || "裝備", "dir-badge dir-badge-slot"),
        el("small", `#${numId}`, "dir-card-id"),
      );
      previewBackdrop.querySelector(".dir-cp-name").textContent = d.item.name || fallbackName || `#${numId}`;
      previewBackdrop.querySelector(".dir-cp-rate").textContent = rateText ? `本關掉率：${rateText}` : "";
      const bonusesEl = previewBackdrop.querySelector(".dir-cp-bonuses");
      bonusesEl.replaceChildren();
      const maxText = d.statLinesMax.length ? d.statLinesMax.join(" · ") : "無固定加成";
      bonusesEl.append(el("div", `• T${d.useTier} ${d.maxQName}數值：${maxText}`, "dir-cp-line"));
      if (d.statLinesBase.length && d.statLinesBase.join(" · ") !== maxText) {
        bonusesEl.append(el("div", `• 一般品質數值：${d.statLinesBase.join(" · ")}`, "dir-cp-line"));
      }
      if (d.canRoll && d.rules) {
        const basicPct = Number((d.rules.basic(d.useTier) * 100).toFixed(2));
        const rangeTxt = d.rules.range ? d.rules.range.map(v => Math.round(v * 100) + "%").join("～") : "10%～20%";
        bonusesEl.append(el("div", `• 可抽詞綴：普攻 +${basicPct}%${d.skillNames.length ? ` ／ 技能 ${rangeTxt}` : ""}`, "dir-cp-line"));
        if (d.skillNames.length) {
          const shown = d.skillNames.length > 14 ? d.skillNames.slice(0, 14).join("、") + `…等 ${d.skillNames.length} 招` : d.skillNames.join("、");
          bonusesEl.append(el("div", `• 可抽技能池：${shown}`, "dir-cp-line"));
        }
      } else {
        bonusesEl.append(el("div", "• 此來源不會抽取技能詞綴", "dir-cp-unique"));
      }
      if (d.fitJobs.length) {
        const jobText = d.fitJobs.length >= 14 ? "全職業通用" : d.fitJobs.join("、");
        bonusesEl.append(el("div", `• 適用職業：${jobText}`, "dir-cp-line"));
      }
      previewBackdrop.querySelector(".dir-cp-jump").textContent = "🔍 在裝備查詢員查看完整詳情 ↗";
      previewBackdrop.hidden = false;
    };
  }

  const catOptions = [
    ["all", "全部關卡"],
    ["expedition", "遠征隊長"],
    ["event", "活動／特殊"],
  ];
  const tierOptions = [
    [0, "全部"],
    [1, "T1"],
    [2, "T2"],
    [3, "T3"],
    [4, "T4"],
  ];

  for (const [value, label] of catOptions) {
    const btn = el("button", label);
    btn.type = "button";
    btn.dataset.value = value;
    btn.onclick = () => { category = value; focusStageId = ""; refresh(); };
    find("cat").append(btn);
  }
  for (const [value, label] of tierOptions) {
    const btn = el("button", label);
    btn.type = "button";
    btn.dataset.value = String(value);
    btn.onclick = () => { tier = value; focusStageId = ""; refresh(); };
    find("tier").append(btn);
  }

  function renderMobCard(mob, stageTier) {
    const box = el("div", null, `dir-mob dir-mob-${mob.kind}`);
    const head = el("div", null, "dir-mob-head");
    const badge = el("span", mob.kindLabel, `dir-badge dir-badge-${mob.kind}`);
    const nameEl = el("strong", mob.name);
    const metaParts = [
      mob.level ? `Lv.${mob.level}` : "",
      mob.spawnText,
      mob.traits?.length ? mob.traits.join(" / ") : "",
      mob.weak ? `弱點：${mob.weak}` : "",
    ].filter(Boolean);
    head.append(badge, nameEl);
    if (metaParts.length) head.append(el("small", metaParts.join(" · "), "dir-meta"));
    box.append(head);
    if (mob.note) box.append(el("p", mob.note, "dir-note"));

    const drops = el("div", null, "dir-drops");
    if (mob.card) {
      const chip = el("button", null, "dir-chip dir-chip-card");
      chip.type = "button";
      if (mob.card.icon) {
        const img = new Image(20, 26);
        img.alt = "";
        img.loading = "lazy";
        img.src = mob.card.icon;
        chip.append(img);
      }
      chip.append(el("span", mob.card.name), el("em", mob.card.rateText));
      bindCardChipPreview(chip, mob.card.id, mob.card.name, mob.card.rateText, mob.card.icon);
      drops.append(chip);
    }
    if (mob.ball) {
      const chip = el("span", null, "dir-chip dir-chip-ball");
      if (mob.ball.icon) {
        const img = new Image(22, 22);
        img.alt = "";
        img.loading = "lazy";
        img.src = mob.ball.icon;
        chip.append(img);
      }
      chip.append(el("span", mob.ball.name), el("em", mob.ball.rateText));
      drops.append(chip);
    }
    if (mob.pet) {
      const chip = el("span", null, "dir-chip dir-chip-pet");
      chip.append(el("span", mob.pet.name), el("em", mob.pet.rateText));
      drops.append(chip);
    }
    for (const g of mob.gear) {
      const chip = el("button", null, "dir-chip dir-chip-gear");
      chip.type = "button";
      if (g.icon) {
        const img = new Image(22, 22);
        img.alt = "";
        img.loading = "lazy";
        img.src = g.icon;
        chip.append(img);
      }
      chip.append(el("span", g.name), el("em", g.rateText));
      bindGearChipPreview(chip, g.id, g.name, g.rateText, g.icon, stageTier);
      drops.append(chip);
    }
    if (!drops.children.length) drops.append(el("small", "無一般裝備／卡片掉落", "dir-empty"));
    box.append(drops);
    return box;
  }

  function renderStage(stage, autoOpen) {
    const details = document.createElement("details");
    details.className = "dir-stage";
    details.dataset.stageId = stage.id;
    const summary = document.createElement("summary");
    const catBadge = el("span", stage.categoryLabel, `dir-badge dir-badge-${stage.category}`);
    const titleWrap = el("span", null, "dir-title");
    titleWrap.append(el("b", stage.name));
    const subParts = [
      `T${stage.tier}`,
      stage.levelsLabel,
      stage.expSummary,
      stage.durationText ? `時長 ${stage.durationText}` : "",
      stage.modes.join(" / "),
    ].filter(Boolean);
    titleWrap.append(el("small", subParts.join(" · ")));
    const counts = el("span", `MVP ${stage.mvps.length} · 小王 ${stage.minis.length} · 怪 ${stage.normals.length}`, "dir-summary-counts");
    summary.append(catBadge, titleWrap, counts);
    details.append(summary);

    const buildBody = () => {
      if (details.children.length > 1) return;
      const body = el("div", null, "dir-stage-body");
      const reqText = stage.requirements.length ? `進場門檻：${stage.requirements.join(" ＋ ")}` : "進場門檻：無限制";
      body.append(el("p", reqText + (stage.storyOnly ? "（純劇情關卡）" : ""), "dir-req"));
      if (stage.expNote) body.append(el("p", stage.expNote, "dir-note"));
      if (stage.summaryNote) body.append(el("p", stage.summaryNote, "dir-note"));

      const groups = [
        ["MVP 頭目", stage.mvps],
        ["小王（Mini-Boss）", stage.minis],
        ["一般怪物", stage.normals],
      ];
      for (const [heading, list] of groups) {
        if (!list.length) continue;
        const sec = el("div", null, "dir-group");
        sec.append(el("h4", `${heading}（${list.length}）`));
        for (const m of list) sec.append(renderMobCard(m, stage.tier));
        body.append(sec);
      }

      if (stage.balls.length) {
        const sec = el("div", null, "dir-group");
        sec.append(el("h4", `活動扭蛋／禮物與開卡率（${stage.balls.length}）`));
        for (const ball of stage.balls) {
          const box = el("div", null, "dir-mob dir-mob-ball");
          const head = el("div", null, "dir-mob-head");
          if (ball.icon) {
            const img = new Image(24, 24);
            img.alt = "";
            img.loading = "lazy";
            img.src = ball.icon;
            head.append(img);
          }
          head.append(el("strong", ball.name), el("small", ball.rateText, "dir-meta"));
          box.append(head);
          const extraLines = [
            ball.droppers.length ? `掉落頭目（100%）：${ball.droppers.join("、")}` : "",
            ball.costText,
          ].filter(Boolean);
          if (extraLines.length) box.append(el("p", extraLines.join(" · "), "dir-note"));
          const drops = el("div", null, "dir-drops");
          for (const c of ball.cards) {
            const chip = el("button", null, "dir-chip dir-chip-card");
            chip.type = "button";
            if (c.icon) {
              const img = new Image(20, 26);
              img.alt = "";
              img.loading = "lazy";
              img.src = c.icon;
              chip.append(img);
            }
            chip.append(el("span", c.name), el("em", c.rateText));
            bindCardChipPreview(chip, c.id, c.name, c.rateText, c.icon);
            drops.append(chip);
          }
          box.append(drops);
          sec.append(box);
        }
        body.append(sec);
      }

      if (stage.rewards.length) {
        const sec = el("div", null, "dir-group");
        sec.append(el("h4", "關卡固定／特殊獎勵"));
        const drops = el("div", null, "dir-drops");
        for (const r of stage.rewards) {
          const chip = el("button", null, r.kind === "card" ? "dir-chip dir-chip-card" : "dir-chip dir-chip-gear");
          chip.type = "button";
          if (r.icon) {
            const img = new Image(r.kind === "card" ? 20 : 22, r.kind === "card" ? 26 : 22);
            img.alt = "";
            img.loading = "lazy";
            img.src = r.icon;
            chip.append(img);
          }
          chip.append(el("span", r.name), el("em", r.note));
          if (r.kind === "card") bindCardChipPreview(chip, r.id, r.name, r.note, r.icon);
          if (r.kind === "gear") bindGearChipPreview(chip, r.id, r.name, r.note, r.icon, stage.tier);
          drops.append(chip);
        }
        sec.append(drops);
        body.append(sec);
      }

      details.append(body);
    };

    details.ontoggle = () => { if (details.open) buildBody(); };
    if (autoOpen) {
      details.open = true;
      buildBody();
    }
    return details;
  }

  function refresh() {
    for (const btn of find("cat").children) btn.setAttribute("aria-pressed", String(btn.dataset.value === category));
    for (const btn of find("tier").children) btn.setAttribute("aria-pressed", String(Number(btn.dataset.value) === tier));
    const query = find("search").value;
    const results = filterStages(stages, { category, tier, query });
    const expCount = results.filter(s => s.category === "expedition").length;
    const evtCount = results.length - expCount;
    find("count").textContent = `${results.length} 個關卡 · 遠征 ${expCount} ／ 活動與特殊 ${evtCount}`;
    find("hint").textContent = results.length
      ? "點開關卡查看一般怪、小王、MVP、裝備與卡片的基礎掉落率；點擊「裝備」或「卡片」皆可直接預覽效果、數值與詞綴池（再按按鈕可跳轉圖鑑詳情）。"
      : "找不到符合條件的關卡或掉落物，請嘗試其他分類或關鍵字。";

    const list = find("list");
    list.replaceChildren();
    const autoOpen = Boolean(query.trim() && results.length <= 4);
    for (const stage of results) {
      list.append(renderStage(stage, autoOpen || stage.id === focusStageId));
    }
    if (focusStageId) {
      const target = list.querySelector(`[data-stage-id="${CSS.escape(focusStageId)}"]`);
      target?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }

  find("search").oninput = () => { focusStageId = ""; refresh(); };
  find("reset").onclick = () => { category = "all"; tier = 0; focusStageId = ""; find("search").value = ""; refresh(); };
  root.addEventListener("keydown", e => e.stopPropagation());
  refresh();
  mount.append(root);

  return {
    focusStage(stageId) {
      category = "all";
      tier = 0;
      find("search").value = "";
      focusStageId = stageId;
      refresh();
    },
  };
}
