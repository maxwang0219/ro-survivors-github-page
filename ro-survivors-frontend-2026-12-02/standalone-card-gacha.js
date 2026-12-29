const COST = 10;
// Both forms of the arena prize share Baphomet's artwork. Only the regular
// card (4147) is a permanent card. Never use the art ID to check eligibility.
const arenaPrizes = [94147, 94148];
const positive = n => Number.isSafeInteger(n) && n > 0;
const eligible = (id, definitions) => positive(id) && definitions[id]?.id === id && !arenaPrizes.includes(id);

export function cardGachaPool(definitions) {
  // One slot per card ID, regardless of the number or type of drop sources.
  return Object.keys(definitions).map(Number).filter(id => eligible(id, definitions));
}

export function looseCards(cards, definitions) {
  return Object.entries(cards ?? {})
    .filter(([key, count]) => String(Number(key)) === key && eligible(Number(key), definitions) && positive(count))
    .map(([key, count]) => [Number(key), count])
    .sort((a, b) => b[1] - a[1]);
}

// Called once on confirmation. Only loose cards are stored in stash.cards.
// Prepare both sides of the exchange before making a single save.
export function drawCard(selection, { definitions, pool, readStash, saveStash, random = Math.random }) {
  const stash = readStash();
  if (!stash?.cards || !pool.length || !(selection instanceof Map)) return null;
  const cards = { ...stash.cards };
  let total = 0;
  for (const [id, count] of selection) {
    if (!eligible(id, definitions) || !positive(count) ||
        !positive(cards[id]) || count > cards[id]) return null;
    total += count;
    cards[id] -= count;
    if (cards[id] === 0) delete cards[id];
  }
  if (total !== COST) return null;

  const reward = pool[Math.floor(random() * pool.length)];
  if (!eligible(reward, definitions)) return null;
  const count = (cards[reward] ?? 0) + 1;
  if (!positive(count)) return null;
  cards[reward] = count;
  return saveStash({ ...stash, cards }) ? reward : null;
}

export const cardGachaName = tr => tr("Máquina de cartas", "Card Gacha", "卡片轉蛋機", "Máquina de cartas", "カードガチャ");
export const cardGachaRules = tr => tr(
  "Cambia 10 cartas por 1 al azar. Todas tienen la misma probabilidad, incluso las MVP. Sin garantía.",
  "Trade 10 cards for 1 random card. Equal odds for every card, including MVPs. No pity system.",
  "投入 10 張卡片，隨機抽 1 張。每張機率相同，包含 MVP 卡，不設保底。",
  "Troque 10 cartas por 1 aleatória. Todas têm a mesma chance, inclusive as MVP. Sem garantia.",
  "カード10枚で1枚抽選。MVPカードを含め、すべて同じ確率です。天井はありません。"
);

let styles;
export function cardGachaService(tr, getOptions) {
  if (!styles) {
    styles = document.createElement("link");
    styles.rel = "stylesheet";
    styles.href = new URL("./standalone-card-gacha.css", import.meta.url).href;
    document.head.append(styles);
  }
  const id = "card-gacha", sheet = "npc_vending";
  const name = cardGachaName(tr);
  const action = tr("Usar la máquina de cartas", "Use Card Gacha", "使用卡片轉蛋機", "Usar máquina de cartas", "カードガチャを使う");
  function open() {
    const options = getOptions();
    showCardGacha({ ...options, tr, pool: cardGachaPool(options.definitions) });
  }
  // The south gate mounts services itself. Only the fountain plaza needs this label.
  function mount(lobby) {
    lobby.addNpc(id, sheet, name, action, -322, 550, 0, open);
    const npc = lobby.npcs.find(n => n.id === id);
    if (!npc) return;
    npc.label.classList.add("card-gacha-label");
    npc.label.setAttribute("role", "button");
    npc.label.setAttribute("aria-label", action);
    npc.label.tabIndex = 0;
    npc.label.onclick = () => lobby.moveTo(npc.x, npc.y);
    npc.label.onkeydown = event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      npc.label.click();
    };
  }
  return { id, sheet, name, action, open, mount };
}

// The exchange is already saved. Only the live dialog may reveal its result.
function revealCard(reward, options, showResult) {
  const { tr, showDialog, escape, machineImage, cardImage, cardName, isMvp, playSound } = options;
  playSound("ef_coin");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return showResult();

  const mvp = isMvp(reward);
  const skip = tr("Toca para omitir", "Tap to skip", "點擊跳過", "Toque para pular", "タップでスキップ");
  const sparks = Array.from({ length: 16 }, (_, i) =>
    `<i style="--angle:${i * 22.5}deg"></i>`).join("");
  showDialog(cardGachaName(tr), `<button type="button" class="card-gacha cg-stage${mvp ? " cg-mvp" : ""}" aria-label="${skip}">
    <span class="cg-sky"></span>
    <span class="cg-floor"></span>
    <span class="cg-machine"><img src="${escape(machineImage)}" alt=""></span>
    <span class="cg-capsule">
      <span class="cg-lid"></span><span class="cg-base"></span><span class="cg-lock">✦</span>
    </span>
    <span class="cg-flash"></span>
    <span class="cg-rays"></span>
    <span class="cg-sparks">${sparks}</span>
    <span class="cg-prize">
      <span class="cg-back">✧</span>
      <img src="${escape(cardImage(reward))}" alt="">
    </span>
    ${mvp ? '<span class="cg-emblem">MVP</span>' : ""}
    <span class="cg-caption">${escape(cardName(reward))}</span>
    <span class="cg-skip">${skip} »</span>
  </button>`, []);

  const stage = document.querySelector("#npc-text .cg-stage");
  const active = () => stage.isConnected && stage.closest("#npc-dialog:not(.hidden)");
  const finish = () => { if (active()) showResult(); };
  stage.onclick = finish;
  stage.onanimationstart = event => {
    if (!active()) return;
    if (event.animationName === "cg-lid") playSound("peco_egg_crash");
    if (event.animationName === "cg-caption" && mvp) playSound("ef_blessing");
  };
  stage.focus({ preventScroll: true });
  // No timer can reopen a dismissed panel. Missing CSS also falls through to the result.
  const timeline = stage.getAnimations?.().find(a => a.animationName === "cg-sequence");
  if (timeline) timeline.finished.then(finish, finish);
  else finish();
}

function showCardGacha(options) {
  const { tr, showDialog, cardName, cardImage, cardDetails, escape, definitions, pool, readStash, isMvp } = options;
  const title = cardGachaName(tr);
  const close = { label: tr("Cerrar", "Close", "關閉", "Fechar", "閉じる") };
  const selection = new Map();
  const count = () => [...selection.values()].reduce((a, b) => a + b, 0);
  const info = id => `<img src="${escape(cardImage(id))}" alt=""><div class="cg-info">
    <b>${escape(cardName(id))}</b><small>T${definitions[id].tier}${isMvp(id) ? ' <strong>MVP</strong>' : ""}</small></div>`;
  const fail = () => showDialog(title, tr(
    "No se pudo completar el sorteo. Vuelve a abrir la máquina.",
    "Draw failed. Reopen the machine and check your cards.",
    "抽卡失敗，請重新開啟轉蛋機並確認持有的卡片。",
    "Falha no sorteio. Reabra a máquina e confira suas cartas.",
    "抽選できませんでした。ガチャを開き直し、所持カードを確認してください。"
  ), [close]);

  function choose() {
    const stash = readStash();
    if (!stash || !pool.length) return fail();
    const rows = looseCards(stash.cards, definitions);
    const owned = new Map(rows);
    for (const [id, n] of selection) if ((owned.get(id) ?? 0) < n) selection.delete(id);
    const total = rows.reduce((sum, [, n]) => sum + n, 0);
    const search = tr("Buscar carta", "Search cards", "搜尋卡片", "Buscar carta", "カード検索");
    const max = tr("Máx.", "Max", "最大", "Máx.", "最大");
    const available = tr("Disponibles", "Available", "可投入", "Disponíveis", "投入可能");
    const missing = COST - total;
    const note = tr(
      `${pool.length} cartas, incluidas las de eventos y jefes mundiales.`,
      `${pool.length} cards, including festival and world boss cards.`,
      `卡池共 ${pool.length} 種，包含節慶卡和世界王卡。`,
      `${pool.length} cartas, incluindo as de eventos e chefes mundiais.`,
      `イベント・ワールドボスのカードを含む全${pool.length}種。`
    );
    const prizeNote = arenaPrizes.some(id => stash.cards?.[id] > 0) ? tr(
      "No se puede usar la carta de Baphomet de premio.",
      "Baphomet prize cards cannot be spent.",
      "巴風特獎品卡無法投入。",
      "Cartas de Bafomé de prêmio não podem ser usadas.",
      "賞品のバフォメットカードは投入できません。"
    ) : "";
    showDialog(title, `<section class="card-gacha cg-pick">
      <div>${cardGachaRules(tr)}</div>
      <div class="cg-hint">${note} ${prizeNote}</div>
      <div class="cg-selection"><div class="cg-slots"></div><b aria-live="polite"></b>
        <button class="ro-btn cg-clear">${tr("Limpiar","Clear","清空","Limpar","クリア")}</button></div>
      <div class="cg-tools"><input type="search" aria-label="${search}" placeholder="${search}">
        <span>${available} <b>${total}</b></span></div>
      ${missing > 0 ? `<div class="cg-low">${tr(`Faltan ${missing}`, `Need ${missing} more`, `還差 ${missing} 張卡片`, `Faltam ${missing}`, `あと${missing}枚必要です`)}</div>` : ""}
      <div class="cg-list">${rows.map(([id, n]) => `<div class="cg-row" data-card="${id}">
        ${info(id)}<span class="cg-have">×${n}</span>
        <button class="ro-btn" data-op="minus">−</button><b class="cg-qty"></b>
        <button class="ro-btn" data-op="plus">+</button><button class="ro-btn" data-op="max">${max}</button>
      </div>`).join("")}
      <div class="cg-empty" hidden>${tr("Sin cartas","No matching cards","沒有符合的卡片","Nenhuma carta","該当するカードがありません")}</div></div>
    </section>`, [close, { label: tr("Revisar", "Review", "確認投入", "Revisar", "確認する"), primary: true, run: review }]);

    const panel = document.querySelector("#npc-text .cg-pick");
    const submit = document.querySelector("#npc-options .primary");
    const clear = panel.querySelector(".cg-clear");
    const list = panel.querySelector(".cg-list");
    const input = panel.querySelector("input");
    const elements = [...list.querySelectorAll(".cg-row")];
    const update = () => {
      const used = count();
      clear.disabled = !used;
      submit.disabled = used !== COST;
      panel.querySelector(".cg-selection b").textContent = `${used} / ${COST}`;
      panel.querySelector(".cg-slots").innerHTML = [...selection].map(([id, n]) =>
        `<img src="${escape(cardImage(id))}" title="${escape(cardName(id))}" alt="">`.repeat(n)
      ).join("") + "<i></i>".repeat(COST - used);
      for (const row of elements) {
        const id = Number(row.dataset.card), n = selection.get(id) ?? 0;
        row.classList.toggle("selected", n > 0);
        row.querySelector(".cg-qty").textContent = n;
        row.querySelector("[data-op=minus]").disabled = !n;
        row.querySelector("[data-op=plus]").disabled = row.querySelector("[data-op=max]").disabled =
          used === COST || n >= owned.get(id);
      }
    };
    input.oninput = () => {
      const query = input.value.trim().toLowerCase();
      for (const row of elements) row.hidden = !row.querySelector("b").textContent.toLowerCase().includes(query);
      list.querySelector(".cg-empty").hidden = !query || elements.some(row => !row.hidden);
      list.scrollTop = 0;
    };
    for (const row of elements) {
      const name = cardName(Number(row.dataset.card));
      for (const btn of row.querySelectorAll("button")) btn.setAttribute("aria-label", `${name} ${btn.textContent}`);
    }
    list.onclick = event => {
      const button = event.target.closest("[data-op]");
      if (!button || button.disabled) return;
      const id = Number(button.closest(".cg-row").dataset.card);
      const n = selection.get(id) ?? 0;
      const op = button.dataset.op;
      const next = op === "minus" ? n - 1 : Math.min(owned.get(id), n + (op === "max" ? COST - count() : 1));
      if (next) selection.set(id, next);
      else selection.delete(id);
      update();
    };
    clear.onclick = () => { selection.clear(); update(); };
    update();
  }

  function review() {
    if (count() !== COST) return choose();
    const payment = new Map(selection);
    showDialog(title, `<section class="card-gacha cg-review">
      <b>${tr("Se consumirán estas 10 cartas.", "These 10 cards will be consumed.", "確認抽卡後將消耗以下 10 張卡片。", "Estas 10 cartas serão consumidas.", "以下の10枚を消費します。")}</b>
      ${[...payment].map(([id, n]) => `<div class="cg-row">${info(id)}<b>×${n}</b></div>`).join("")}
    </section>`, [
      // Focus Back, keeping a repeated Enter or double tap off the spend action.
      { label: tr("Sortear", "Draw", "確認抽卡", "Sortear", "抽選する"), primary: true },
      { label: tr("Volver", "Back", "返回選卡", "Voltar", "戻る"), run: choose },
    ]);
    const confirm = document.querySelector("#npc-options .primary");
    // Keep this action on the live dialog. A stale button must neither spend
    // cards nor dismiss a newer result if invoked twice.
    confirm.onclick = () => {
      if (confirm.disabled || !confirm.closest("#npc-dialog:not(.hidden)")?.isConnected) return;
      confirm.disabled = true;
      const reward = drawCard(payment, options);
      if (!reward) return fail();
      revealCard(reward, options, () => {
        showDialog(title, `<section class="card-gacha cg-result${isMvp(reward) ? " cg-mvp" : ""}" data-reward="${reward}">
          <div>${tr("¡Carta obtenida!", "Card received!", "獲得卡片！", "Carta recebida!", "カード獲得！")}
          ${isMvp(reward) ? "<strong>MVP</strong>" : ""}</div>${cardDetails(reward)}</section>`,
          [close, { label: tr("Elegir cartas", "Choose again", "繼續選卡", "Escolher cartas", "もう一度選ぶ"), primary: true, run: () => showCardGacha(options) }]);
      });
    };
  }
  choose();
}
