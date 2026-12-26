// Read-only card catalog with monster-rank (一般/小王/MVP) and compound-slot filtering.
import { formatDropRate, registerCardPreviewCatalog } from "./stage-guide.js";

const RANK_ORDER = Object.freeze({ normal: 0, mini: 1, mvp: 2 });
const RANK_LABEL = Object.freeze({ normal: "一般", mini: "小王", mvp: "MVP" });
const PHREEONI_CARD_ID = 4121;

export function buildCardCatalog({
  cards, cardName, cardBonuses, cardIcon, slotOrder, slotLabel,
  stages, cardByMob, enemies,
  mayaCardId, arenaPrizeCardId,
}) {
  const mobIdsByCard = new Map();
  for (const [mobId, cid] of Object.entries(cardByMob ?? {})) {
    const id = Number(cid);
    if (!mobIdsByCard.has(id)) mobIdsByCard.set(id, []);
    mobIdsByCard.get(id).push(mobId);
  }

  const sourcesByCard = new Map();
  const addSource = (cardId, source) => {
    if (!sourcesByCard.has(cardId)) sourcesByCard.set(cardId, []);
    const list = sourcesByCard.get(cardId);
    const key = [source.stageId, source.mobId, source.ballId, source.rateText].join("|");
    if (!list.some(item => [item.stageId, item.mobId, item.ballId, item.rateText].join("|") === key)) {
      list.push(source);
    }
  };

  for (const stage of stages) {
    for (const mob of [...stage.mvps, ...stage.minis, ...stage.normals]) {
      if (mob.card && cards[mob.card.id]) {
        addSource(mob.card.id, {
          stageId: stage.id,
          stageName: stage.name,
          stageTier: stage.tier,
          stageCategory: stage.category,
          stageCategoryLabel: stage.categoryLabel,
          mobId: mob.id,
          mobName: mob.name,
          mobKind: mob.kind,
          mobKindLabel: RANK_LABEL[mob.kind] ?? "一般",
          ballId: null,
          viaBall: mob.card.viaBall ?? "",
          rate: mob.card.rate,
          rateText: mob.card.rateText,
        });
      }
    }
    for (const ball of stage.balls ?? []) {
      for (const c of ball.cards) {
        if (!cards[c.id]) continue;
        const alreadyFromMob = (sourcesByCard.get(c.id) ?? []).some(s => s.stageId === stage.id && s.viaBall === ball.name);
        if (alreadyFromMob) continue;
        const linkedMobs = (mobIdsByCard.get(c.id) ?? []).map(id => enemies[id]).filter(Boolean);
        const mobKind = linkedMobs.some(m => m.boss === "mvp") ? "mvp" : linkedMobs.some(m => m.boss === "mini") ? "mini" : "normal";
        addSource(c.id, {
          stageId: stage.id,
          stageName: stage.name,
          stageTier: stage.tier,
          stageCategory: stage.category,
          stageCategoryLabel: stage.categoryLabel,
          mobId: "",
          mobName: ball.droppers.length ? `${ball.name}（${ball.droppers.join("／")}）` : ball.name,
          mobKind,
          mobKindLabel: RANK_LABEL[mobKind],
          ballId: ball.id,
          viaBall: ball.name,
          rate: null,
          rateText: `開卡 ${c.rateText}`,
        });
      }
    }
    for (const reward of stage.rewards ?? []) {
      if (reward.kind === "card" && cards[reward.id]) {
        addSource(reward.id, {
          stageId: stage.id,
          stageName: stage.name,
          stageTier: stage.tier,
          stageCategory: stage.category,
          stageCategoryLabel: stage.categoryLabel,
          mobId: reward.mobId ?? "",
          mobName: reward.mobName ?? stage.name,
          mobKind: reward.mobKind ?? "mvp",
          mobKindLabel: RANK_LABEL[reward.mobKind ?? "mvp"],
          ballId: null,
          viaBall: "",
          rate: null,
          rateText: reward.note,
        });
      }
    }
  }

  const slotIndex = new Map(slotOrder.map((s, idx) => [s, idx]));
  const result = [];
  for (const [rawId, def] of Object.entries(cards)) {
    if (!def) continue;
    const id = Number(rawId);
    const sources = sourcesByCard.get(id) ?? [];
    const linkedMobs = (mobIdsByCard.get(id) ?? []).map(m => enemies[m]).filter(Boolean);
    let rank = "normal";
    if (
      id === PHREEONI_CARD_ID ||
      id === mayaCardId ||
      id === arenaPrizeCardId ||
      linkedMobs.some(m => m.boss === "mvp") ||
      sources.some(s => s.mobKind === "mvp")
    ) {
      rank = "mvp";
    } else if (
      linkedMobs.some(m => m.boss === "mini") ||
      sources.some(s => s.mobKind === "mini")
    ) {
      rank = "mini";
    }
    const compound = def.compound ?? "other";
    const bonuses = cardBonuses ? cardBonuses(def) : [];
    result.push({
      id,
      name: cardName(id),
      icon: cardIcon ? cardIcon(id) : "",
      compound,
      slotName: slotLabel ? slotLabel(compound) : compound,
      rank,
      rankLabel: RANK_LABEL[rank],
      unique: !!def.uniquePerCharacter,
      bonuses,
      sources,
    });
  }

  if (!result.some(c => c.id === PHREEONI_CARD_ID)) {
    result.push({
      id: PHREEONI_CARD_ID,
      name: "皮里恩卡片",
      icon: cardIcon ? cardIcon(PHREEONI_CARD_ID) : "",
      compound: "weapon",
      slotName: slotLabel ? slotLabel("weapon") : "武器",
      rank: "mvp",
      rankLabel: RANK_LABEL.mvp,
      unique: false,
      bonuses: ["全傷害 +10%", "DEX +5"],
      sources: [{
        stageId: "sograt_desert",
        stageName: "蘇克拉特沙漠（副本王・皮里恩）",
        stageTier: 4,
        stageCategory: "special",
        stageCategoryLabel: "特殊副本",
        mobId: "phreeoni",
        mobName: "皮里恩",
        mobKind: "mvp",
        mobKindLabel: "MVP",
        ballId: null,
        viaBall: "",
        rate: 0.1,
        rateText: "尾刀限定 10%",
      }],
    });
  }

  result.sort((a, b) =>
    (RANK_ORDER[b.rank] - RANK_ORDER[a.rank]) ||
    ((slotIndex.get(a.compound) ?? 99) - (slotIndex.get(b.compound) ?? 99)) ||
    (a.id - b.id)
  );
  registerCardPreviewCatalog(result);
  return result;
}

export function filterCards(catalog, { rank = "all", slot = "", query = "" } = {}) {
  const term = query.trim().toLowerCase();
  return catalog.filter(card => {
    if (rank !== "all" && card.rank !== rank) return false;
    if (slot && card.compound !== slot) return false;
    if (!term) return true;
    const hay = [
      card.name, String(card.id), "#" + card.id, card.rankLabel, card.slotName,
      ...card.bonuses,
      ...card.sources.flatMap(s => [s.stageName, s.mobName, s.viaBall, s.rateText]),
    ].filter(Boolean).join(" ").toLowerCase();
    return hay.includes(term);
  });
}

export function openCardGuide({ mount, cards, slotOrder, slotLabel, onOpenStage }) {
  const root = document.createElement("div");
  root.id = "card-guide";
  root.className = "dir-panel";
  root.setAttribute("open", "");
  root.setAttribute("aria-label", "全卡片搜尋庫");
  root.innerHTML = `<header><strong>◆ 全卡片搜尋庫</strong></header>
    <section class="dir-controls">
      <nav data-rank aria-label="怪物階級分類"></nav>
      <nav data-slot aria-label="插卡部件分類" class="dir-slot-nav"></nav>
      <div class="dir-search-row">
        <label>搜尋<input type="search" placeholder="卡片名稱、效果、掉落怪物、關卡、ID" data-search></label>
        <button type="button" data-reset>重設</button>
      </div>
      <div class="dir-bar"><b data-count aria-live="polite"></b><small>點選關卡可查看完整掉落表</small></div>
    </section>
    <main tabindex="0"><p data-hint></p><div data-list></div><button type="button" data-more class="dir-more">顯示更多</button></main>`;

  const find = k => root.querySelector(`[data-${k}]`);
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };

  let rank = "all";
  let slot = "";
  let limit = 30;
  let focusCardId = null;

  const rankOptions = [
    ["all", "全部階級"],
    ["normal", "一般"],
    ["mini", "小王"],
    ["mvp", "MVP"],
  ];
  for (const [value, label] of rankOptions) {
    const btn = el("button", label);
    btn.type = "button";
    btn.dataset.value = value;
    btn.onclick = () => { rank = value; focusCardId = null; refresh(); };
    find("rank").append(btn);
  }

  const slotOptions = [["", "全部部位"], ...slotOrder.map(s => [s, slotLabel(s)])];
  for (const [value, label] of slotOptions) {
    const btn = el("button", label);
    btn.type = "button";
    btn.dataset.value = value;
    btn.onclick = () => { slot = value; focusCardId = null; refresh(); };
    find("slot").append(btn);
  }

  function renderCard(card) {
    const article = el("article", null, `dir-card-row dir-card-${card.rank}`);
    article.dataset.cardId = String(card.id);
    if (card.id === focusCardId) article.classList.add("is-focus");

    const top = el("div", null, "dir-card-top");
    if (card.icon) {
      const img = new Image(42, 54);
      img.alt = "";
      img.loading = "lazy";
      img.className = "dir-card-img";
      img.src = card.icon;
      top.append(img);
    }
    const info = el("div", null, "dir-card-info");
    const heading = el("div", null, "dir-card-heading");
    heading.append(
      el("span", card.rankLabel, `dir-badge dir-badge-${card.rank}`),
      el("span", card.slotName, "dir-badge dir-badge-slot"),
      el("strong", card.name),
      el("small", `#${card.id}`, "dir-card-id"),
    );
    info.append(heading);
    const bonusText = card.bonuses.length ? card.bonuses.join(" · ") : "無額外屬性說明";
    info.append(el("p", bonusText + (card.unique ? "（同名卡片效果只計一次）" : ""), "dir-card-bonuses"));
    top.append(info);
    article.append(top);

    const sourcesBox = el("div", null, "dir-card-sources");
    if (!card.sources.length) {
      sourcesBox.append(el("small", "暫無登錄關卡／活動掉落來源", "dir-empty"));
    } else {
      for (const src of card.sources) {
        const line = el("div", null, "dir-source-line");
        const stageBtn = el("button", null, "dir-stage-link");
        stageBtn.type = "button";
        stageBtn.append(
          el("span", `${src.stageName}`),
          el("em", `T${src.stageTier}`),
        );
        if (onOpenStage) stageBtn.onclick = () => onOpenStage(src.stageId);
        const detail = el("span", null, "dir-source-detail");
        detail.append(
          el("span", src.mobKindLabel, `dir-badge dir-badge-${src.mobKind}`),
          el("span", src.mobName),
          el("b", src.rateText, "dir-rate"),
        );
        line.append(stageBtn, detail);
        sourcesBox.append(line);
      }
    }
    article.append(sourcesBox);
    return article;
  }

  function refresh(more = false) {
    if (more !== true) {
      limit = 30;
      find("list").parentElement.scrollTop = 0;
    }
    for (const btn of find("rank").children) btn.setAttribute("aria-pressed", String(btn.dataset.value === rank));
    for (const btn of find("slot").children) btn.setAttribute("aria-pressed", String(btn.dataset.value === slot));

    const query = find("search").value;
    const results = filterCards(cards, { rank, slot, query });
    const nNormal = results.filter(c => c.rank === "normal").length;
    const nMini = results.filter(c => c.rank === "mini").length;
    const nMvp = results.filter(c => c.rank === "mvp").length;
    find("count").textContent = `${results.length} 張卡片 · 一般 ${nNormal} ／ 小王 ${nMini} ／ MVP ${nMvp}`;
    find("hint").textContent = results.length
      ? "可同時依「一般／小王／MVP」與「插卡部件」交叉篩選，並支援搜尋卡片名稱、效果、怪物與關卡。"
      : "找不到符合條件的卡片，請調整階級、部件或搜尋關鍵字。";

    const list = find("list");
    if (more !== true) list.replaceChildren();
    for (const card of results.slice(list.children.length, limit)) list.append(renderCard(card));
    find("more").hidden = limit >= results.length;
  }

  find("more").onclick = () => { limit += 30; refresh(true); };
  find("search").oninput = () => { focusCardId = null; refresh(); };
  find("reset").onclick = () => { rank = "all"; slot = ""; focusCardId = null; find("search").value = ""; refresh(); };
  root.addEventListener("keydown", e => e.stopPropagation());
  refresh();
  mount.append(root);

  return {
    focusCard(cardId) {
      rank = "all";
      slot = "";
      focusCardId = Number(cardId);
      find("search").value = String(cardId);
      refresh();
    },
  };
}
