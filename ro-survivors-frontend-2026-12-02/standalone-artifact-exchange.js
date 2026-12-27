import { guildArtifacts, isGuildArtifact } from "./standalone-guild-artifacts.js";

export const ARTIFACT_EXCHANGE_KEY = "ro-survivors.artifact-exchange.v1";
export const CHEST_COST = 25;
export const PITY_LIMIT = 10;

// v2.13.0 official Guild Artifact Chest material pool & probabilities
export const MATERIALS = [
  { id: "sacred_rock", name: "神聖岩石碎片", rate: 0.53, pityRate: 0 },
  { id: "hugin_soul", name: "福金之魂", rate: 0.20, pityRate: 0 },
  { id: "munin_soul", name: "霧尼之魂", rate: 0.20, pityRate: 0 },
  { id: "magic_chain", name: "魔法鐵鏈", rate: 0.05, pityRate: 1.0, rare: true },
  { id: "sun_symbol", name: "太陽神的象徵", rate: 0.02, pityRate: 0, ultra: true },
];

const MATERIAL_BY_ID = Object.fromEntries(MATERIALS.map(m => [m.id, m]));
const BASE_RECIPE = { sacred_rock: 20, hugin_soul: 7, munin_soul: 7, magic_chain: 5 };

// v2.13.0 official recipes: all 5 require 20/7/7/5; Solar God Helm (#5022) additionally requires 1 sun_symbol
export const ARTIFACT_RECIPES = Object.fromEntries(
  guildArtifacts.map(([id]) => [id, id === 5022 ? { ...BASE_RECIPE, sun_symbol: 1 } : { ...BASE_RECIPE }])
);

const MERIT_RULES = {
  expedition: { label: "遠征", winBase: 20, consBase: 5 },
  event: { label: "活動", winBase: 35, consBase: 10 },
  raid: { label: "大型遠征", winBase: 60, consBase: 15 },
};

function emptyState() {
  return {
    merit: 0,
    totalMerit: 0,
    opened: 0,
    misses: 0,
    stock: { sacred_rock: 0, hugin_soul: 0, munin_soul: 0, magic_chain: 0, sun_symbol: 0 },
    forged: {},
    equipped: null,
    history: [],
  };
}

function sanitizeState(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const nonNeg = v => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
  base.merit = nonNeg(raw.merit);
  base.totalMerit = Math.max(base.merit, nonNeg(raw.totalMerit));
  base.opened = nonNeg(raw.opened);
  base.misses = Math.min(PITY_LIMIT - 1, nonNeg(raw.misses));
  if (raw.stock && typeof raw.stock === "object") {
    for (const m of MATERIALS) base.stock[m.id] = nonNeg(raw.stock[m.id]);
  }
  if (raw.forged && typeof raw.forged === "object") {
    for (const [id] of guildArtifacts) {
      const cnt = nonNeg(raw.forged[id] ?? raw.forged[String(id)]);
      if (cnt > 0) base.forged[id] = cnt;
    }
  }
  const eq = Number(raw.equipped);
  if (isGuildArtifact(eq) && (base.forged[eq] ?? 0) > 0) base.equipped = eq;
  if (Array.isArray(raw.history)) {
    base.history = raw.history.slice(0, 20).filter(h =>
      h && typeof h === "object" && Number.isSafeInteger(h.opened) && Array.isArray(h.drops)
    );
  }
  return base;
}

function storageKey(keyFor) {
  return typeof keyFor === "function" ? keyFor(ARTIFACT_EXCHANGE_KEY) : ARTIFACT_EXCHANGE_KEY;
}

export function readArtifactState(storage, keyFor) {
  try {
    const raw = storage?.getItem?.(storageKey(keyFor));
    return raw ? sanitizeState(JSON.parse(raw)) : emptyState();
  } catch {
    return emptyState();
  }
}

export function writeArtifactState(storage, keyFor, state, notifyCloudCheckpoint) {
  const clean = sanitizeState(state);
  try {
    storage?.setItem?.(storageKey(keyFor), JSON.stringify(clean));
    notifyCloudCheckpoint?.();
  } catch {}
  return clean;
}

export function activeStandaloneArtifact(storage, keyFor) {
  const eq = readArtifactState(storage, keyFor).equipped;
  return isGuildArtifact(eq) ? eq : undefined;
}

export function computeRunMerit({ kind = "expedition", win = false, time = 0, difficultyMult = 1 } = {}) {
  const rule = MERIT_RULES[kind] ?? MERIT_RULES.expedition;
  const mult = Number.isFinite(difficultyMult) && difficultyMult > 0 ? difficultyMult : 1;
  if (win) {
    return { merit: Math.max(rule.winBase, Math.round(rule.winBase * mult)), label: rule.label, win: true };
  }
  if (Number(time) >= 180) {
    return { merit: rule.consBase, label: rule.label, win: false };
  }
  return { merit: 0, label: rule.label, win: false };
}

export function awardRunMerit(ctx, runInfo) {
  const calc = computeRunMerit(runInfo);
  if (calc.merit <= 0) return { awarded: 0, label: calc.label, state: readArtifactState(ctx.storage, ctx.keyFor) };
  const state = readArtifactState(ctx.storage, ctx.keyFor);
  state.merit += calc.merit;
  state.totalMerit += calc.merit;
  const saved = writeArtifactState(ctx.storage, ctx.keyFor, state, ctx.notifyCloudCheckpoint);
  return { awarded: calc.merit, label: calc.label, state: saved };
}

function rollSingleBox(misses, rng) {
  if (misses >= PITY_LIMIT - 1) return "magic_chain";
  const r = rng();
  let acc = 0;
  for (const m of MATERIALS) {
    acc += m.rate;
    if (r < acc) return m.id;
  }
  return MATERIALS[0].id;
}

export function openArtifactChest(ctx, count = 1, rng = Math.random) {
  if (count !== 1 && count !== 10) throw new Error("請選擇開啟 1 箱或 10 箱。");
  const cost = CHEST_COST * count;
  const state = readArtifactState(ctx.storage, ctx.keyFor);
  if (state.merit < cost) throw new Error(`戰功不足：需要 ${cost} 戰功，目前可用 ${state.merit} 戰功。`);
  state.merit -= cost;
  const drops = [];
  for (let i = 0; i < count; i++) {
    const mat = rollSingleBox(state.misses, rng);
    drops.push(mat);
    state.stock[mat] = (state.stock[mat] ?? 0) + 1;
    state.opened += 1;
    state.misses = mat === "magic_chain" ? 0 : state.misses + 1;
  }
  state.history.unshift({ at: Date.now(), opened: state.opened, count, drops });
  if (state.history.length > 20) state.history.length = 20;
  const saved = writeArtifactState(ctx.storage, ctx.keyFor, state, ctx.notifyCloudCheckpoint);
  return { drops, spent: cost, state: saved };
}

export function canForgeArtifact(state, itemId) {
  const recipe = ARTIFACT_RECIPES[itemId];
  if (!recipe) return false;
  return Object.entries(recipe).every(([mat, need]) => (state.stock?.[mat] ?? 0) >= need);
}

export function forgeArtifact(ctx, itemId) {
  const id = Number(itemId);
  const recipe = ARTIFACT_RECIPES[id];
  if (!recipe) throw new Error("找不到這件神器。");
  const state = readArtifactState(ctx.storage, ctx.keyFor);
  if (!canForgeArtifact(state, id)) throw new Error("神器材料不足，請先以戰功開啟神器材料寶箱。");
  for (const [mat, need] of Object.entries(recipe)) {
    state.stock[mat] -= need;
  }
  state.forged[id] = (state.forged[id] ?? 0) + 1;
  if (!state.equipped) state.equipped = id;
  const saved = writeArtifactState(ctx.storage, ctx.keyFor, state, ctx.notifyCloudCheckpoint);
  ctx.onEquipChange?.(saved.equipped);
  return saved;
}

export function equipArtifact(ctx, itemId) {
  const state = readArtifactState(ctx.storage, ctx.keyFor);
  if (itemId == null) {
    state.equipped = null;
  } else {
    const id = Number(itemId);
    if (!isGuildArtifact(id) || !(state.forged[id] > 0)) throw new Error("尚未鍛造這件神器。");
    state.equipped = id;
  }
  const saved = writeArtifactState(ctx.storage, ctx.keyFor, state, ctx.notifyCloudCheckpoint);
  ctx.onEquipChange?.(saved.equipped);
  return saved;
}

function summarizeDrops(drops) {
  const counts = new Map();
  for (const id of drops) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts.entries()].map(([id, n]) => `${MATERIAL_BY_ID[id]?.name ?? id} ×${n}`).join("、");
}

function ensureStyle() {
  if (document.getElementById("ro-artifact-exchange-style")) return;
  const style = document.createElement("style");
  style.id = "ro-artifact-exchange-style";
  style.textContent = `
    #ro-artifact-dialog {
      max-width: 780px; width: min(94vw, 780px); max-height: 88vh; padding: 0; border: 2px solid #eab308;
      border-radius: 14px; background: #0f172a; color: #f8fafc; box-shadow: 0 20px 50px rgba(0,0,0,.75);
      overflow: hidden; font-family: "Noto Sans TC", "PingFang TC", system-ui, sans-serif;
    }
    #ro-artifact-dialog::backdrop { background: rgba(2,6,23,.72); backdrop-filter: blur(3px); }
    .ae-head { display:flex; align-items:center; justify-content:space-between; padding:14px 18px;
      background: linear-gradient(90deg, rgba(234,179,8,.2), rgba(15,23,42,.95)); border-bottom:1px solid rgba(234,179,8,.35); }
    .ae-head h2 { margin:0; font-size:19px; color:#facc15; letter-spacing:.5px; }
    .ae-sub { font-size:12px; color:#cbd5e1; margin-top:3px; }
    .ae-close { background:#1e293b; color:#e2e8f0; border:1px solid #475569; border-radius:8px; padding:6px 12px; cursor:pointer; font-weight:700; }
    .ae-close:hover { background:#334155; }
    .ae-body { padding:16px 18px 20px; overflow-y:auto; max-height:calc(88vh - 70px); }
    .ae-bar { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; margin-bottom:14px; }
    .ae-stat { background:#1e293b; border:1px solid #334155; border-radius:10px; padding:10px 12px; }
    .ae-stat small { display:block; color:#94a3b8; font-size:11px; }
    .ae-stat strong { font-size:18px; color:#fde047; }
    .ae-tabs { display:flex; gap:8px; margin-bottom:14px; }
    .ae-tab { flex:1; padding:10px 12px; border-radius:10px; border:1px solid #475569; background:#1e293b; color:#cbd5e1; font-weight:800; cursor:pointer; font-size:14px; }
    .ae-tab.active { background:#ca8a04; color:#0f172a; border-color:#facc15; }
    .ae-msg { padding:10px 12px; border-radius:8px; margin-bottom:12px; font-size:13px; background:rgba(34,197,94,.16); border:1px solid rgba(74,222,128,.45); color:#bbf7d0; }
    .ae-msg.err { background:rgba(239,68,68,.16); border-color:rgba(248,113,113,.45); color:#fecaca; }
    .ae-note { font-size:12px; color:#94a3b8; background:#172033; border:1px solid #293548; border-radius:8px; padding:9px 12px; margin-bottom:12px; line-height:1.6; }
    .ae-actions { display:flex; gap:10px; flex-wrap:wrap; margin-bottom:14px; }
    .ae-btn { padding:10px 16px; border-radius:10px; border:1px solid #facc15; background:#eab308; color:#0f172a; font-weight:900; cursor:pointer; font-size:14px; }
    .ae-btn:disabled { opacity:.45; cursor:not-allowed; }
    .ae-btn.sec { background:#1e293b; color:#e2e8f0; border-color:#64748b; }
    .ae-btn.eq { background:#16a34a; color:#f8fafc; border-color:#4ade80; }
    .ae-pity { margin-bottom:14px; }
    .ae-pity-bar { height:10px; border-radius:999px; background:#1e293b; border:1px solid #334155; overflow:hidden; margin-top:5px; }
    .ae-pity-fill { height:100%; background:linear-gradient(90deg,#f59e0b,#fde047); }
    .ae-table { width:100%; border-collapse:collapse; margin-bottom:14px; font-size:13px; }
    .ae-table th, .ae-table td { padding:8px 10px; border-bottom:1px solid #293548; text-align:left; }
    .ae-table th { color:#94a3b8; font-weight:700; }
    .ae-cards { display:grid; gap:10px; }
    .ae-card { background:#1e293b; border:1px solid #334155; border-radius:12px; padding:12px 14px; }
    .ae-card.active { border-color:#4ade80; box-shadow:0 0 0 1px rgba(74,222,128,.45); }
    .ae-card-top { display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap; }
    .ae-card h3 { margin:0; font-size:16px; color:#f8fafc; }
    .ae-card p { margin:4px 0 8px; font-size:13px; color:#cbd5e1; }
    .ae-chips { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px; }
    .ae-chip { font-size:12px; padding:3px 8px; border-radius:999px; background:#0f172a; border:1px solid #334155; color:#cbd5e1; }
    .ae-chip.ok { border-color:#4ade80; color:#86efac; }
    .ae-chip.low { border-color:#f87171; color:#fca5a5; }
    .ae-hist { font-size:12px; color:#cbd5e1; background:#172033; border-radius:8px; padding:8px 10px; max-height:140px; overflow-y:auto; }
    .ae-hist div { padding:3px 0; border-bottom:1px dashed #293548; }
    .ae-hist div:last-child { border-bottom:none; }
  `;
  document.head.appendChild(style);
}

export function openArtifactExchangeDialog(ctx) {
  if (typeof document === "undefined") return null;
  ensureStyle();
  let dialog = document.getElementById("ro-artifact-dialog");
  if (dialog) dialog.remove();
  dialog = document.createElement("dialog");
  dialog.id = "ro-artifact-dialog";
  document.body.appendChild(dialog);

  let tab = "chest";
  let notice = null;

  function render() {
    const state = readArtifactState(ctx.storage, ctx.keyFor);
    const equippedInfo = guildArtifacts.find(([id]) => id === state.equipped);
    const pityLeft = PITY_LIMIT - state.misses;
    const pityPct = Math.round((state.misses / PITY_LIMIT) * 100);

    dialog.innerHTML = `
      <div class="ae-head">
        <div>
          <h2>⚔️ 神器 · 公會神器兌換（v2.13.0）</h2>
          <div class="ae-sub">純消耗戰功開啟神器材料寶箱（不使用卡普拉點數），鍛造並配戴全 5 件 v2.13.0 公會神器</div>
        </div>
        <button type="button" class="ae-close" data-act="close">關閉</button>
      </div>
      <div class="ae-body">
        <div class="ae-bar">
          <div class="ae-stat"><small>可用戰功</small><strong>${state.merit.toLocaleString("zh-TW")}</strong></div>
          <div class="ae-stat"><small>累積總戰功</small><strong>${state.totalMerit.toLocaleString("zh-TW")}</strong></div>
          <div class="ae-stat"><small>目前配戴神器</small><strong style="color:${equippedInfo ? "#4ade80" : "#94a3b8"}">${equippedInfo ? equippedInfo[1] : "未配戴"}</strong></div>
        </div>
        <div class="ae-note">
          <b>戰功取得方式（手動與雷基自動練功皆可累積）：</b>
          一般遠征通關 <b>20 × 難度倍率</b>（未通關撐滿 3 分鐘得 5）｜
          活動關卡通關 <b>35 × 難度倍率</b>（撐滿 3 分鐘得 10）｜
          大型遠征通關 <b>60 × 難度倍率</b>（撐滿 3 分鐘得 15）
        </div>
        <div class="ae-tabs">
          <button type="button" class="ae-tab ${tab === "chest" ? "active" : ""}" data-tab="chest">🎁 神器材料寶箱（已開 ${state.opened} 箱）</button>
          <button type="button" class="ae-tab ${tab === "forge" ? "active" : ""}" data-tab="forge">🔨 神器鍛造與配戴（5 件）</button>
        </div>
        ${notice ? `<div class="ae-msg ${notice.err ? "err" : ""}">${notice.text}</div>` : ""}
        <div id="ae-pane"></div>
      </div>
    `;

    const pane = dialog.querySelector("#ae-pane");
    if (tab === "chest") {
      pane.innerHTML = `
        <div class="ae-actions">
          <button type="button" class="ae-btn" data-draw="1" ${state.merit < CHEST_COST ? "disabled" : ""}>開啟 1 箱（${CHEST_COST} 戰功）</button>
          <button type="button" class="ae-btn" data-draw="10" ${state.merit < CHEST_COST * 10 ? "disabled" : ""}>開啟 10 箱（${CHEST_COST * 10} 戰功）</button>
        </div>
        <div class="ae-pity">
          <div style="display:flex;justify-content:space-between;font-size:13px;">
            <span>⛓️ 魔法鐵鏈保底進度（連 9 箱未中，第 10 箱必得）</span>
            <b>還差 ${pityLeft} 箱（${state.misses}/${PITY_LIMIT}）</b>
          </div>
          <div class="ae-pity-bar"><div class="ae-pity-fill" style="width:${pityPct}%"></div></div>
        </div>
        <table class="ae-table">
          <thead><tr><th>神器材料</th><th>基本機率</th><th>保底箱</th><th>目前庫存</th></tr></thead>
          <tbody>
            ${MATERIALS.map(m => `<tr><td>${m.name}</td><td>${Math.round(m.rate * 100)}%</td><td>${Math.round(m.pityRate * 100)}%</td><td><b>${state.stock[m.id] ?? 0}</b></td></tr>`).join("")}
          </tbody>
        </table>
        <div style="font-size:13px;font-weight:700;margin-bottom:6px;color:#cbd5e1;">最近開箱紀錄</div>
        <div class="ae-hist">
          ${state.history.length ? state.history.map(h => `<div>第 ${h.opened} 箱（×${h.count}）：${summarizeDrops(h.drops)}</div>`).join("") : "<div>尚無開箱紀錄</div>"}
        </div>
      `;
    } else {
      pane.innerHTML = `
        <div class="ae-cards">
          ${guildArtifacts.map(([id, name, effect]) => {
            const recipe = ARTIFACT_RECIPES[id];
            const owned = state.forged[id] ?? 0;
            const isEq = state.equipped === id;
            const forgeable = canForgeArtifact(state, id);
            return `
              <div class="ae-card ${isEq ? "active" : ""}">
                <div class="ae-card-top">
                  <div>
                    <h3>${name} <span style="font-size:12px;color:#94a3b8;">(#${id}${owned ? ` · 已鍛造 ${owned} 件` : ""})</span></h3>
                    <p>${effect}</p>
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="ae-btn" data-forge="${id}" ${forgeable ? "" : "disabled"}>${owned ? "再鍛造" : "鍛造"}</button>
                    ${owned > 0 ? (isEq
                      ? `<button type="button" class="ae-btn sec" data-unequip="1">卸下</button>`
                      : `<button type="button" class="ae-btn eq" data-equip="${id}">配戴啟用</button>`) : ""}
                  </div>
                </div>
                <div class="ae-chips">
                  ${Object.entries(recipe).map(([mat, need]) => {
                    const have = state.stock[mat] ?? 0;
                    return `<span class="ae-chip ${have >= need ? "ok" : "low"}">${MATERIAL_BY_ID[mat].name} ${have}/${need}</span>`;
                  }).join("")}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `;
    }
  }

  dialog.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.act === "close") return dialog.close();
    if (btn.dataset.tab) {
      tab = btn.dataset.tab;
      notice = null;
      return render();
    }
    if (btn.dataset.draw) {
      try {
        const res = openArtifactChest(ctx, Number(btn.dataset.draw));
        notice = { err: false, text: `消耗 ${res.spent} 戰功，獲得：${summarizeDrops(res.drops)}` };
      } catch (e) {
        notice = { err: true, text: e.message };
      }
      return render();
    }
    if (btn.dataset.forge) {
      try {
        const id = Number(btn.dataset.forge);
        forgeArtifact(ctx, id);
        const info = guildArtifacts.find(([x]) => x === id);
        notice = { err: false, text: `已成功鍛造「${info?.[1] ?? id}」！` };
      } catch (e) {
        notice = { err: true, text: e.message };
      }
      return render();
    }
    if (btn.dataset.equip) {
      try {
        const id = Number(btn.dataset.equip);
        equipArtifact(ctx, id);
        const info = guildArtifacts.find(([x]) => x === id);
        notice = { err: false, text: `已配戴「${info?.[1] ?? id}」，城鎮外觀與戰鬥加成已立即生效！` };
      } catch (e) {
        notice = { err: true, text: e.message };
      }
      return render();
    }
    if (btn.dataset.unequip) {
      equipArtifact(ctx, null);
      notice = { err: false, text: "已卸下公會神器。" };
      return render();
    }
  });

  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  render();
  dialog.showModal();
  return dialog;
}
