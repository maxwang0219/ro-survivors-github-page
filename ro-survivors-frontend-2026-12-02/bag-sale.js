import {canonicalStockSkill,exactVerifiedStock,verifiedStockRows} from "./verified-stock.js";
const STAT_KEYS = new Set(["str", "agi", "vit", "int", "dex", "luk"]);
const JOB_LINEAGE_MAP = {
  swordsman: ["lord_knight", "paladin"],
  knight: ["lord_knight"],
  crusader: ["paladin"],
  mage: ["high_wizard", "professor"],
  wizard: ["high_wizard"],
  sage: ["professor"],
  archer: ["sniper", "clown", "gypsy"],
  hunter: ["sniper"],
  bard: ["clown", "gypsy"],
  dancer: ["gypsy"],
  acolyte: ["high_priest", "champion"],
  priest: ["high_priest"],
  monk: ["champion"],
  thief: ["assassin_cross", "stalker"],
  assassin: ["assassin_cross"],
  rogue: ["stalker"],
  merchant: ["whitesmith", "creator"],
  blacksmith: ["whitesmith"],
  alchemist: ["creator"],
  taekwon: ["star_gladiator", "soul_linker"],
};
const canonSkillId = canonicalStockSkill;

export function createStatSkillMatcher(loadoutJobs = [], catalogue = null) {
  const jobProfiles = new Map();
  const skillProfiles = new Map();
  const pushProfile = (map, key, prof) => {
    if (!key) return;
    let list = map.get(key);
    if (!list) { list = []; map.set(key, list); }
    list.push(prof);
  };
  for (const job of loadoutJobs || []) {
    for (const mode of Object.values(job.modes || {})) {
      const pStats = (mode.primaryStats || []).map(s => String(s).toLowerCase()).filter(s => STAT_KEYS.has(s));
      const sStats = (mode.secondaryStats || []).map(s => String(s).toLowerCase()).filter(s => STAT_KEYS.has(s));
      if (!pStats.length) continue;
      const prof = { primary: new Set(pStats), allowed: new Set([...pStats, ...sStats]) };
      pushProfile(jobProfiles, job.id, prof);
      const skills = new Set([
        mode.skill, mode.gearSkill,
        ...(mode.gearSkills || []),
        ...(mode.weaponSkills || []),
        ...(mode.skillIds || []),
      ].filter(id => id && id !== "basic").map(canonSkillId));
      for (const sk of skills) pushProfile(skillProfiles, sk, prof);
    }
  }
  for (const [key, row] of verifiedStockRows()) {
    const pStats = (row.primary || []).map(s => String(s).toLowerCase()).filter(s => STAT_KEYS.has(s));
    const sStats = (row.secondary || []).map(s => String(s).toLowerCase()).filter(s => STAT_KEYS.has(s));
    if (!pStats.length) continue;
    const prof = { primary: new Set(pStats), allowed: new Set([...pStats, ...sStats]) };
    pushProfile(jobProfiles, key.split("/")[0], prof);
    const skills = new Set([row.focus, ...(row.skills || []), ...Object.values(row.gear || {}).map(g => g?.affix)]
      .filter(id => id && id !== "basic").map(canonSkillId));
    for (const sk of skills) pushProfile(skillProfiles, sk, prof);
  }
  const profilesForJob = jobId => {
    if (!jobId) return [];
    if (jobProfiles.has(jobId)) return jobProfiles.get(jobId);
    const mapped = JOB_LINEAGE_MAP[jobId];
    return mapped ? mapped.flatMap(id => jobProfiles.get(id) || []) : [];
  };
  if (catalogue) {
    for (const [rawId, info] of catalogue.entries()) {
      const id = canonSkillId(rawId);
      if (!id || id === "basic" || skillProfiles.has(id)) continue;
      const profs = profilesForJob(info?.jobId);
      for (const prof of profs) pushProfile(skillProfiles, id, prof);
    }
  }
  return function checkStatSkillMismatch(item) {
    if (!item || item.unid || !Array.isArray(item.affixes) || exactVerifiedStock(item)) return null;
    const itemStats = [...new Set(item.affixes
      .filter(a => a && STAT_KEYS.has(a.stat) && a.value > 0)
      .map(a => a.stat))];
    if (!itemStats.length) return null;
    const itemSkills = [...new Set(item.affixes
      .filter(a => a?.stat === "skill" && a.skill)
      .map(a => canonSkillId(a.skill)))];
    if (!itemSkills.length) return null;
    let firstMismatch = null;
    for (const sk of itemSkills) {
      const profs = skillProfiles.get(sk);
      if (!profs?.length) return null;
      const ok = profs.some(p =>
        itemStats.every(s => p.allowed.has(s)) &&
        (itemStats.length < 2 || itemStats.some(s => p.primary.has(s)))
      );
      if (ok) return null;
      if (!firstMismatch) {
        const primary = [...new Set(profs.flatMap(p => [...p.primary]))];
        const secondary = [...new Set(profs.flatMap(p => [...p.allowed].filter(s => !primary.includes(s))))];
        firstMismatch = { skill: sk, itemStats, primary, secondary };
      }
    }
    return firstMismatch;
  };
}

export function createBagSale({protect=item=>item.safe,forceProtect=()=>false,canEquip=null,isMismatch=null,price, stash, equipped, character, confirmSale, label, describe, online, sell, refresh, coin}) {
  const bar = document.getElementById("bag-sale");
  const detail = document.getElementById("cp-inv-detail");
  bar.innerHTML = `
    <button type="button" class="inv-chip" aria-pressed="false">出售模式</button>
    <label class="bag-all" hidden><input type="checkbox" id="bag-select-all">全選（跨頁）</label>
    <span aria-live="polite"></span>
    <button type="button" class="ro-btn small primary" hidden>確認出售</button>
    <div class="bag-quick" hidden>
      <button type="button" class="inv-chip" data-pick="low">勾選 T1–T3</button>
      <button type="button" class="inv-chip" data-pick="noskill">勾選無技能</button>
      ${isMismatch ? '<button type="button" class="inv-chip" data-pick="mismatch">勾選屬性錯配</button>' : ""}
      ${canEquip ? '<button type="button" class="inv-chip" data-pick="otherjob">勾選非本職</button>' : ""}
      <button type="button" class="inv-chip" data-pick="clear">清空勾選</button>
      <label class="bag-all"><input type="checkbox" data-keep-filter checked>跨篩選保留已選</label>
      <label class="bag-all bag-force-label"><input type="checkbox" id="bag-force-unprotect">強制取消保護</label>
    </div>`;
  const [mode, allLabel, status, submit, quickBar] = bar.children;
  const all = allLabel.querySelector("input");
  const keepCrossFilter = quickBar.querySelector("[data-keep-filter]");
  const forceUnprotect = quickBar.querySelector("#bag-force-unprotect");
  let matches = [];
  const eligible = new Map();
  function rebuildEligible() {
    eligible.clear();
    for (const item of matches) if (allowed(item)) eligible.set(item.uid,item);
  }
  forceUnprotect.onchange = () => {
    if (!active || busy) return;
    swipe = null;
    worn = equipped();
    rebuildEligible();
    for (const id of selected.keys()) {
      const cur = items.get(id);
      if (!cur || !allowed(cur)) selected.delete(id);
    }
    render(forceUnprotect.checked ? "已啟用強制取消保護（僅跳過穿戴中裝備）" : "已恢復保護規則");
  };
  all.onchange = () => {
    if (!active || busy) return;
    swipe = null;
    worn = equipped();
    rebuildEligible();
    selected.clear();
    if (all.checked) for (const [id,item] of eligible) selected.set(id,item);
    render();
  };
  const selected = new Map();
  let swipe = null;
  let active = false, busy = false, scope, cells = [], items = new Map(), worn = new Map();
  const total = rows => rows.reduce((sum, item) => sum + price(item), 0);
  const points = value => value.toLocaleString("zh-TW") + " 卡普拉點數";
  const allowedWith = (item, force) => item && !(force ? forceProtect(item) : protect(item)) && !worn.has(item.uid) && (!item.owner || item.owner === character);
  const allowed = item => allowedWith(item, forceUnprotect.checked);
  const row = item => `<div>${label(item)} · T${item.tier ?? 1} · +${item.refine || 0}　${points(price(item))}</div>`;

  // Lock to the starting row and test the entire path between pointer events.
  // Fast swipes can cross several items without a move event over each one.
  function startSwipe(event) {
    if (!active || busy || !event.isPrimary || event.button !== 0) return;
    const cell = event.currentTarget;
    cell.setPointerCapture(event.pointerId);
    swipe = { pointer: event.pointerId, cell, x: event.clientX, y: event.clientY };
  }

  function moveSwipe(event) {
    const drag = swipe;
    if (!active || busy || !drag || drag.pointer !== event.pointerId || drag.vertical) return;
    const x = event.clientX;
    if (!drag.row) {
      const dx = Math.abs(x - drag.x), dy = Math.abs(event.clientY - drag.y);
      if (Math.max(dx, dy) < 9) return;
      if (dy >= dx) {
        drag.vertical = true;
        return;
      }
      const start = drag.cell.getBoundingClientRect();
      const center = start.top + start.height / 2;
      drag.row = Array.from(cells, cell => ({id: cell.dataset.uid, rect: cell.getBoundingClientRect()}))
        .filter(({rect}) => rect.top <= center && rect.bottom >= center);
      drag.before = new Map(selected);
      drag.visited = new Set();
    }
    const left = Math.min(x, drag.x), right = Math.max(x, drag.x);
    const path = x < drag.x ? drag.row.slice().reverse() : drag.row;
    drag.x = x;
    let changed = false;
    for (const {id, rect} of path) {
      if (rect.right < left || rect.left > right || drag.visited.has(id)) continue;
      const item = items.get(id);
      if (!allowed(item)) continue;
      drag.visited.add(id);
      drag.remove ??= selected.has(id);
      if (drag.remove === selected.has(id)) {
        if (drag.remove) selected.delete(id);
        else selected.set(id, item);
        changed = true;
      }
    }
    if (changed) render();
  }

  function endSwipe(event) {
    if (swipe?.pointer !== event.pointerId) return;
    if (event.type === "pointerup") moveSwipe(event);
    else if (swipe.before) {
      selected.clear();
      for (const [id, item] of swipe.before) selected.set(id, item);
      render();
    }
    // Ignore the compatibility click following a drag, but keep ordinary taps.
    if (swipe.row || swipe.vertical) swipe.cell.dataset.swiped = "true";
    swipe = null;
  }

  function render(note = "") {
    const rows = [...selected.values()];
    mode.textContent = active ? "取消出售" : "出售模式";
    mode.setAttribute("aria-pressed", String(active));
    mode.disabled = busy;
    allLabel.hidden = !active;
    all.checked = rows.length > 0 && rows.length === eligible.size;
    all.indeterminate = rows.length > 0 && !all.checked;
    all.disabled = busy || !eligible.size;
    submit.hidden = !active;
    submit.disabled = busy || !rows.length;
    quickBar.hidden = !active;
    for (const b of quickBar.querySelectorAll("button")) b.disabled = busy;
    keepCrossFilter.disabled = busy;
    forceUnprotect.disabled = busy;
    status.textContent = note || (active ? rows.length ? `已選 ${rows.length} 件 · ${points(total(rows))}` : "點選或橫滑勾選" : "");
    if (active) {
      const item = rows[rows.length - 1];
      detail.innerHTML = `<div class="box-title">最新勾選的裝備</div>
        <div class="muted">全選包含目前篩選的所有頁面。橫滑可勾選或取消。${forceUnprotect.checked ? "<b>已啟用強制取消保護</b>：可勾選非本職、皇冠、精煉、流派與鎖定裝備（仍跳過穿戴中裝備）。" : "穿戴中或受保護的裝備會跳過。"}${keepCrossFilter.checked ? "已啟用跨篩選累加勾選。" : "切換篩選或排序會清空勾選。"}</div>
        <div class="bag-inspect">${item ? `<article>
          ${describe(item)}
          ${item.jewels?.some(Boolean) ? '<div class="warn-note">出售時寶石會退回寶石袋</div>' : ""}
          <footer><strong>${points(price(item))}</strong>
          <button type="button" class="inv-chip" ${busy ? "disabled" : ""}>取消勾選</button></footer>
        </article>` : ""}</div>`;
      if (item) detail.querySelector(".bag-inspect button").onclick = () => {
        if (busy) return;
        selected.delete(item.uid);
        render();
      };
      detail.scrollTop = 0;
    }
    for (const cell of cells) {
      const item = items.get(cell.dataset.uid);
      cell.classList.toggle("bag-picked", active && selected.has(cell.dataset.uid));
      cell.classList.toggle("bag-blocked", active && !allowed(item));
      if (active) {
        cell.setAttribute("role", "checkbox");
        cell.setAttribute("aria-checked", String(selected.has(cell.dataset.uid)));
        cell.setAttribute("aria-disabled", String(!allowed(item)));
      }
    }
  }
  function reset() {
    if (!active) return false;
    active = false;
    swipe = null;
    forceUnprotect.checked = false;
    selected.clear();
    render();
    return true;
  }
  mode.onclick = () => {
    if (busy) return;
    if (active) { reset(); refresh(); return; }
    active = true;
    worn = equipped();
    rebuildEligible();
    render();
  };
  submit.onclick = () => {
    if (!active || busy || !selected.size) return;
    review([...selected.values()]);
  };
  quickBar.onclick = e => {
    const btn = e.target.closest("button[data-pick]");
    if (!btn || !active || busy) return;
    const act = btn.dataset.pick;
    if (act === "clear") {
      selected.clear();
      render();
      return;
    }
    worn = equipped();
    rebuildEligible();
    for (const [id, item] of eligible) {
      if (act === "low" && (item.tier ?? 1) <= 3) selected.set(id, item);
      else if (act === "noskill" && !item.unid && !item.affixes?.some(a => a.stat === "skill" || a.stat === "basic")) selected.set(id, item);
      else if (act === "mismatch" && isMismatch && isMismatch(item)) selected.set(id, item);
      else if (act === "otherjob" && canEquip && !canEquip(item)) selected.set(id, item);
    }
    render();
  };
  function canSellOne(item) {
    if(active || busy || bar.hidden) return false;
    worn = equipped();
    return allowedWith(item, false);
  }
  function canForceSellOne(item) {
    if(active || busy || bar.hidden) return false;
    worn = equipped();
    return !allowedWith(item, false) && allowedWith(item, true);
  }
  function review(rows, single = false, force = forceUnprotect.checked) {
    const ids = new Set(rows.map(item => item.uid));
    const signature = list => JSON.stringify(list.map(item => [item.uid, item]));
    const snapshot = signature(rows), amount = total(rows), remote = online();
    const gems = rows.filter(item => item.jewels?.some(Boolean)).length;
    const count=k=>rows.reduce((n,i)=>n+(i[k]||[]).filter(Boolean).length,0);
    const cardsTotal = count("cards"), jewelsTotal = count("jewels");
    const rare = rows.filter(item => item.quality >= 3).length;
    const protectedCount = rows.filter(item => protect(item)).length;
    const qNames = ["普通", "精良", "稀有", "史詩", "傳說", "聖物"];
    const summaryMap = new Map();
    for (const item of rows) {
      const k = `T${item.tier ?? 1} ${qNames[item.quality ?? 0] ?? ""}`.trim();
      summaryMap.set(k, (summaryMap.get(k) ?? 0) + 1);
    }
    const summaryText = [...summaryMap.entries()].map(([k, n]) => `${k} ×${n}`).join(" · ");
    const forceWarn = force && protectedCount
      ? `<div class="warn-note"><b>⚠️ 已啟用強制取消保護：</b>本次包含 <b>${protectedCount} 件</b>原本受保護的裝備（鎖定／皇冠／精煉／流派／非本職等），確認後將強制解除保護並出售。</div>`
      : "";
    const socketWarn = (cardsTotal || jewelsTotal)
      ? `<div class="warn-note"><b>⚠️ 注意：</b>所選裝備鑲有 ${[cardsTotal ? `${cardsTotal} 張卡片` : "", jewelsTotal ? `${jewelsTotal} 顆寶石` : ""].filter(Boolean).join("、")}，出售後將自動拔除並完整退回相簿／寶石袋。</div>`
      : "";
    confirmSale(force && protectedCount ? "強制解除保護並出售" : "出售裝備", `確定出售 <b>${rows.length} 件</b>裝備，獲得 <b>${points(amount)}</b>？` +
      `<div class="muted">${summaryText}</div>` +
      forceWarn +
      socketWarn +
      `<div class="bag-review">${rows.map(row).join("")}</div>` +
      (rare ? `<div class="warn-note">包含 ${rare} 件史詩或更高品質裝備。</div>` : "") +
      "確認後立即出售。", force && protectedCount ? "確認強制出售" : "確認出售", async () => {
        if (busy || !bar.contains(mode)) return;
        if (single ? active : !active || snapshot !== signature([...selected.values()])) return;
        const stock = stash().inventory.filter(item => ids.has(item.uid));
        const current = new Map(stock.map(item => [item.uid, item]));
        worn = equipped();
        if (remote !== online() || stock.length !== ids.size || current.size !== ids.size ||
            !stock.every(item => allowedWith(item, force)) || snapshot !== signature([...ids].map(id => current.get(id))) || total(stock) !== amount) {
          reset();
          refresh();
          render("裝備已變動，請重新勾選。");
          return;
        }
        busy = true;
        render("出售中…");
        let message;
        try {
          const gain = await sell(ids, { force });
          message = `已出售 ${ids.size} 件 · +${points(gain)}`;
          coin();
        } catch (error) {
          message = "請核對背包與點數。" + error.message;
        } finally {
          busy = false;
          if (bar.contains(mode)) {
            reset();
            refresh();
            render(message);
          }
        }
      });
  }
  return {
    canSellOne,
    canForceSellOne,
    sellOne(item) { if (canSellOne(item)) review([item], true, false); },
    forceSellOne(item) { if (canForceSellOne(item)) review([item], true, true); },
    active: () => active, reset,
    pick(rows){
      if(busy||bar.hidden)return;
      active=true;worn=equipped();rebuildEligible();selected.clear();
      for(const item of rows)if(allowed(item))selected.set(item.uid,item);
      render();
    },
    prepare(next, materials) {
      if (materials) reset();
      if (scope !== next && !keepCrossFilter.checked) selected.clear();
      scope = next;
      bar.hidden = materials;
    },
    bind(nodes, inventory, filtered) {
      swipe = null;
      cells = nodes;
      for (const cell of cells) {
        cell.onpointerdown = event => {
          delete cell.dataset.swiped;
          startSwipe(event);
        };
        cell.onpointermove = moveSwipe;
        cell.onpointerup = cell.onpointercancel = cell.onlostpointercapture = endSwipe;
      }
      matches = filtered;
      items = new Map(inventory.map(item => [item.uid, item]));
      if (active) {
        worn = equipped();
        rebuildEligible();
        for (const id of selected.keys()) {
          const cur = items.get(id);
          if (!cur || !allowed(cur) || (!keepCrossFilter.checked && !eligible.has(id))) selected.delete(id);
        }
      }
      render();
    },
    toggle(cell) {
      if (!active) return false;
      if (cell.dataset.swiped) {
        delete cell.dataset.swiped;
        return true;
      }
      if (busy) return true;
      const id = cell.dataset.uid, item = items.get(id);
      if (!allowed(item)) render(forceUnprotect.checked ? "穿戴中或他角綁定的裝備無法出售" : "穿戴、鎖定、更換裝備員流派、T4 聖物皇冠、精煉或鑲傳說寶石的裝備受保護（可勾選「強制取消保護」）");
      else {
        if (selected.has(id)) selected.delete(id);
        else selected.set(id, item);
        render();
      }
      return true;
    },
  };
}
