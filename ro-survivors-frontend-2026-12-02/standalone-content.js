import {addGear} from "./bag-changes.js";

// Audited, fully registered items that had no local acquisition route when the
// shop opened. The knuckles and katars now also drop (standalone-weapon-drops.js).
// Starter gear (including Waghnak), retired ores and the in-run Artifact identities stay excluded.
export const STANDALONE_GEAR_IDS = Object.freeze([
  5038, 2299, 2256, 5013, 2234, 2311, 2353, 2367, 2515, 2507, 2418,
  2419, 2115, 2614, 2678, 2679, 1124, 1131, 1138, 1466, 1722, 1734,
  1504, 1519, 1528, 1222, 1250, 1253, 1261, 1265, 1304, 1370, 13301,
  13303, 13001, 13156, 13160, 1252, 1254, 1256, 1262, 1803, 1805, 1809,
  1812, 1813, 1550, 1553, 1555, 1557, 1558, 1901, 1905, 1909, 1913,
  1950, 1954, 1958, 1964, 1217, 13006, 2322, 2527,
]);
function cardExchangeEnabled(adapters) {
  try { return adapters.canExchangeCards?.() === true; }
  catch { return false; }
}
const fixedCardPrices = new Map([
  [4147, 5_000_000], // Baphomet
  [4123, 5_000_000], // Eddga
  [4128, 5_000_000], // Golden Thiefbug
  [4131, 5_000_000], // Moonlight Flower
  [4137, 5_000_000], // Drake
  [4140, 2_500_000], // Abysmal Knight
  [4142, 5_000_000], // Doppelganger
  [4143, 5_000_000], // Orc Hero
  [4144, 5_000_000], // Osiris
  [4155, 2_500_000], // Goblin Leader
  [4168, 5_000_000], // Dark Lord
  [4221, 2_500_000], // Skeleton General
  [4330, 5_000_000], // Dark Snake Lord
  [300297, 5_000_000], // Goblin King
  [4111, 2_500_000], // Strouf
  [4125, 2_500_000], // Deviace
  [4314, 2_500_000], // Penomena
  [4204, 2_500_000], // Mini Demon
  [4211, 2_500_000], // Vocal
  [4372, 5_000_000], // White Lady
  [4047, 2_500_000], // Ghostring
  [4054, 2_500_000], // Angelring
  [4166, 2_500_000], // Nightmare Terror
  [4174, 2_500_000], // Devilring
  [4266, 2_500_000], // Eclipse
  [4306, 2_500_000], // Toad
  [4525, 5_000_000], // Kraken
  [4183, 2_500_000], // Wandering Wolf
  [4290, 2_500_000], // Cat O' Nine Tails
  [4197, 5_000_000], // Mastering
  [4524, 2_500_000], // King Dramoh
  [4210, 2_500_000], // Wanderer
  [4066, 180_000], // Orc Warrior
  [4626, 2_500_000], // Angry Clock
  [4229, 2_500_000], // Clock Tower Manager
  [4625, 5_000_000], // Timeholder
  [4146, 5_000_000], // Maya
  [4091, 2_500_000], // 犬妖卡片
  [4109, 2_500_000], // 聖誕南瓜先生卡片
  [4114, 2_500_000], // 巨蜈蚣卡片
  [4179, 2_500_000], // 龍蠅卡片
  [4217, 2_500_000], // 猴桃木卡片
  [4227, 2_500_000], // 彈簧兔卡片
  [4243, 2_500_000], // 安東尼奧卡片
  [4259, 2_500_000], // 機木人卡片
  [4291, 5_000_000], // 犬妖首領卡片
  [4318, 5_000_000], // 冰暴騎士卡片
  [4322, 2_500_000], // 獸人戰士長卡片
  [4324, 5_000_000], // 卡崙卡片
  [4328, 2_500_000], // 妖君卡片
  [4415, 2_500_000], // 雪獸卡片
  [4417, 2_500_000], // 冰巨人卡片
  [95092, 2_500_000], // 犬妖卡片 II
  [95093, 2_500_000], // 犬妖卡片 III
  [95101, 2_500_000], // 聖誕哥布靈卡片
  [95102, 2_500_000], // 聖誕獸人卡片
]);
export const STANDALONE_CARD_IDS = Object.freeze([4003, 4007, 4085, ...fixedCardPrices.keys()].sort((a, b) => a - b));

const MAX_CARD_QUANTITY = 10;
const gearIds = new Set(STANDALONE_GEAR_IDS);
const cardIds = new Set(STANDALONE_CARD_IDS);
const gearSlots = new Set([
  "head_top", "head_mid", "head_low", "weapon", "shield", "armor", "garment", "shoes", "acc",
]);
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isAmount = (value) => Number.isSafeInteger(value) && value >= 0;

export class StandaloneCollectionError extends Error {
  constructor(code) {
    super(`Standalone collection: ${code}`);
    this.name = "StandaloneCollectionError";
    this.code = code;
  }
}

/** Synchronous adapters keep each paid operation in one fresh account commit.
 * No inventory is changed by browsing. Unlock rewards stay outside this shop. */
export function createStandaloneCollectionStore(adapters) {
  const {
    isStandalone, getCharacter, getStash, saveStash, canEquip, makeItem,
    cardSlots, gearSellPrice, cardSellPrice,
  } = adapters;
  const getGear = adapters.getGear ?? ((id) => adapters.gearDefinitions?.[id]);
  const getCard = adapters.getCard ?? ((id) => adapters.cardDefinitions?.[id]);
  for (const fn of [
    isStandalone, getCharacter, getStash, saveStash, canEquip, makeItem,
    cardSlots, gearSellPrice, cardSellPrice,
  ]) {
    if (typeof fn !== "function") throw new TypeError("Synchronous collection adapters are required.");
  }
  const fail = (code) => { throw new StandaloneCollectionError(code); };
  const sync = (fn, ...args) => {
    const result = fn(...args);
    if (result && typeof result.then === "function") fail("invalid");
    return result;
  };
  const character = (id) => {
    if (sync(isStandalone) !== true) fail("standalone");
    if (typeof id !== "string" || !id) fail("character");
    const current = sync(getCharacter, id);
    if (!isRecord(current) || current.id !== id || !["m", "f"].includes(current.look?.gender)) {
      fail("character");
    }
    return current;
  };
  const stash = () => {
    const current = sync(getStash);
    if (!isRecord(current) || !isAmount(current.kafra) || !Array.isArray(current.inventory)
        || !isRecord(current.cards)) fail("invalid");
    return current;
  };
  const validBonuses = (definition) => Array.isArray(definition?.bonuses)
    && definition.bonuses.every((bonus) => typeof bonus?.apply === "function" && typeof bonus?.text === "function");
  const price = (sellValue, factor, minimum = 60) => {
    if (!isAmount(sellValue) || sellValue > Math.floor(Number.MAX_SAFE_INTEGER / factor)) fail("overflow");
    return Math.max(minimum, sellValue * factor);
  };
  const gearOffer = (current, id) => {
    if (!gearIds.has(id)) fail("invalid");
    const definition = sync(getGear, id);
    if (!isRecord(definition) || !gearSlots.has(definition.slot) || definition.starter
        || !validBonuses(definition) || (definition.slot === "weapon" && !definition.wtype)) fail("unavailable");
    if ((definition.gender && definition.gender !== current.look.gender)
        || sync(canEquip, current, definition) !== true) fail("unavailable");
    const slots = sync(cardSlots, id, 0);
    if (!isAmount(slots) || slots > 8) fail("invalid");
    const prototype = {
      itemId: id, quality: 0, tier: 1, affixes: [],
      cards: Array.from({ length: slots }, () => null),
    };
    return { id, prototype, price: price(sync(gearSellPrice, prototype), 5) };
  };
  const cardOffer = (id) => {
    if (!cardIds.has(id)) fail("invalid");
    const definition = sync(getCard, id);
    if (!isRecord(definition) || !validBonuses(definition)) fail("unavailable");
    const purchasePrice = fixedCardPrices.get(id) ?? price(sync(cardSellPrice, id), 12, 360);
    return { id, price: purchasePrice };
  };
  let busy = false;
  const transaction = (run) => {
    if (busy) fail("busy");
    busy = true;
    try { return run(); } finally { busy = false; }
  };
  const offers = (ids, quote) => ids.flatMap((id) => {
    try { return [quote(id)]; } catch (error) {
      if (error instanceof StandaloneCollectionError && error.code === "unavailable") return [];
      throw error;
    }
  });
  return Object.freeze({
    catalog(characterId) {
      const current = character(characterId);
      return {
        balance: stash().kafra,
        gear: offers(STANDALONE_GEAR_IDS, (id) => gearOffer(current, id)),
        cards: offers(STANDALONE_CARD_IDS, cardOffer),
      };
    },
    buyGear(characterId, id) {
      return transaction(() => {
        const offer = gearOffer(character(characterId), id);
        const current = stash();
        if (current.kafra < offer.price) fail("funds");
        const generated = sync(makeItem, id, offer.prototype.cards.length);
        if (!isRecord(generated) || typeof generated.uid !== "string" || !generated.uid
            || current.inventory.some((entry) => entry.uid === generated.uid)) fail("invalid");
        const item = {
          ...offer.prototype, uid: generated.uid, affixes: [],
          cards: [...offer.prototype.cards], isNew: true,
        };
        const inventory = current.inventory.slice();
        addGear(inventory, item);
        sync(saveStash, {...current, kafra: current.kafra - offer.price, inventory});
        return { kind: "gear", id, price: offer.price, item };
      });
    },
    buyCard(characterId, id, quantity = 1) {
      return transaction(() => {
        character(characterId);
        if (!cardExchangeEnabled(adapters)) fail("paused");
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CARD_QUANTITY) fail("invalid");
        const offer = cardOffer(id);
        const total = offer.price * quantity;
        const current = stash();
        const count = current.cards[id] ?? 0;
        if (!isAmount(count) || !isAmount(count + quantity) || !isAmount(total)) fail("overflow");
        if (current.kafra < total) fail("funds");
        sync(saveStash, {
          ...current, kafra: current.kafra - total,
          cards: { ...current.cards, [id]: count + quantity },
        });
        return { kind: "card", id, price: total };
      });
    },
  });
}

const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g,
  (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

/** Render inside the existing NPC dialog. Names, icons and translation come
 * from the game; this module does not create sprites or a second modal. */
export function showStandaloneCollection({ characterId, onBack, ...adapters }) {
  const store = createStandaloneCollectionStore(adapters);
  const tr = typeof adapters.translate === "function" ? adapters.translate : (_es, en) => en;
  const root = () => adapters.getDialogRoot?.() ?? globalThis.document?.getElementById("npc-text");
  const amount = (value) => adapters.formatAmount?.(value) ?? value.toLocaleString();
  const names = {
    gear: () => tr("Equipo", "Gear", "裝備", "Equipamento", "装備"),
    card: () => tr("Cartas", "Cards", "卡片", "Cartas", "カード"),
  };
  const title = () => tr("Colección", "Collection", "收藏商店", "Coleção", "コレクション");
  const errors = {
    paused: () => tr("Solo la cuenta autorizada puede canjear cartas.", "Only the authorized account can exchange cards.", "僅限已驗證的指定帳號兌換卡片。", "Somente a conta autorizada pode trocar cartas.", "カード交換は認証済みの指定アカウント限定です。"),
    standalone: () => tr("Solo disponible en modo individual.", "Available in standalone mode only.", "僅限單機模式使用。", "Disponível apenas no modo individual.", "ソロモード専用です。"),
    character: () => tr("El personaje ya no está disponible.", "This character is no longer available.", "此角色已無法使用。", "Este personagem não está mais disponível.", "このキャラクターは利用できません。"),
    unavailable: () => tr("Este personaje no puede usarlo.", "This character cannot use this item.", "此角色無法使用這件物品。", "Este personagem não pode usar este item.", "このキャラクターは装備できません。"),
    funds: () => tr("No tienes suficientes Puntos Kafra.", "Not enough Kafra Points.", "卡普拉點數不足。", "Pontos Kafra insuficientes.", "カプラポイントが足りません。"),
    busy: () => tr("Otra compra está en curso.", "Another purchase is in progress.", "另一筆交易正在處理。", "Outra compra está em andamento.", "別の購入を処理中です。"),
    failed: () => tr("No se pudo completar la operación.", "The transaction could not be completed.", "無法完成這筆交易。", "Não foi possível concluir a operação.", "処理を完了できませんでした。"),
  };
  const errorText = (error) => (errors[error?.code] ?? errors.failed)();
  let category = "gear", query = "", active = true;
  const label = (kind, id) => kind === "gear" ? (adapters.itemName?.(id) ?? String(id))
    : kind === "card" ? (adapters.cardName?.(id) ?? String(id))
      : id;
  const icon = (kind, id) => kind === "gear" ? adapters.itemIcon?.(id)
    : kind === "card" ? adapters.cardIcon?.(id) : null;
  const quantities = new Map();
  const purchaseText = (total) => tr("Comprar", "Buy", "購買", "Comprar", "購入") + " · " + amount(total);
  const quantityControl = (id, quantity) => {
    const name = label("card", id) + " · " + tr("Cantidad", "Quantity", "張數", "Quantidade", "枚数");
    const options = Array.from({ length: MAX_CARD_QUANTITY }, (_, index) => {
      const n = index + 1;
      return '<option value="' + n + '"' + (quantity === n ? " selected" : "") + ">" +
        n + tr("", "", " 張", "", "枚") + "</option>";
    });
    return '<select data-sc-quantity="' + id + '" aria-label="' + escapeHTML(name) + '">' + options.join("") + "</select>";
  };
  const buy = (kind, id) => {
    const scroll = root()?.querySelector(".ore-list")?.scrollTop;
    if (!active) return;
    try {
      if (kind === "gear") store.buyGear(characterId, id);
      else if (kind === "card") store.buyCard(characterId, id, quantities.get(id) ?? 1);
      else return;
      render(tr("Añadido a tu colección.", "Added to your collection.", "已加入收藏。", "Adicionado à sua coleção.", "コレクションに追加しました。"));
    } catch (error) { render(errorText(error), true); }
    const list = root()?.querySelector(".ore-list");
    if (list && scroll != null) list.scrollTop = scroll;
  };
  const render = (message = "", error = false) => {
    if (!active) return;
    let catalog;
    try { catalog = store.catalog(characterId); } catch (failure) {
      adapters.showDialog(title(), `<div class="standalone-collection"><p class="error">${escapeHTML(errorText(failure))}</p></div>`, backOptions());
      return;
    }
    const entries = category === "gear" ? catalog.gear.filter((entry) =>
      `${label("gear", entry.id)} ${entry.id}`.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()))
      : catalog.cards;
    const tabs = Object.entries(names).map(([id, name]) =>
      `<button class="inv-chip${category === id ? " active" : ""}" data-sc-category="${id}">${escapeHTML(name())}</button>`).join("");
    const search = category === "gear" ? `<p><input type="search" data-sc-search value="${escapeHTML(query)}" placeholder="${escapeHTML(tr("Buscar equipo", "Search gear", "搜尋裝備", "Buscar equipamento", "装備を検索"))}" aria-label="${escapeHTML(tr("Buscar equipo", "Search gear", "搜尋裝備", "Buscar equipamento", "装備を検索"))}"></p>` : "";
    const paused = category === "card" && !cardExchangeEnabled(adapters);
    const note = paused ? errors.paused() : category === "gear" ? tr("Equipo común de tier 1 para este personaje.", "Common tier 1 gear this character can use.", "此角色可使用的普通品質、第 1 階裝備。", "Equipamento comum do tier 1 para este personagem.", "このキャラクターが使えるTier 1のコモン装備です。") : "";
    const rows = entries.map((entry) => {
      const picture = icon(category, entry.id);
      const multi = category === "card" && !paused;
      const quantity = multi ? quantities.get(entry.id) ?? 1 : 1;
      const total = entry.price * quantity;
      const disabled = paused || catalog.balance < total;
      const text = paused ? amount(total) : purchaseText(total);
      const selector = multi ? quantityControl(entry.id, quantity) : "";
      return `<div class="ore-row sc-item-row${picture ? "" : " sc-item-row--text"}">${picture ? `<img src="${escapeHTML(picture)}" alt="">` : ""}<div class="cand-info"><b>${escapeHTML(label(category, entry.id))}</b><small>${escapeHTML(category === "gear" ? "Tier 1" : names.card())}</small></div><div class="ore-buy">${selector}<button class="ro-btn small" data-sc-buy="${escapeHTML(entry.id)}"${disabled ? " disabled" : ""}>${escapeHTML(text)}</button></div></div>`;
    }).join("");
    const empty = tr("Nada para este filtro.", "No matching items.", "沒有符合條件的物品。", "Nenhum item correspondente.", "該当するアイテムがありません。");
    adapters.showDialog(title(), `<div class="standalone-collection"><div class="inv-filters">${tabs}</div>${search}${note ? `<p class="muted">${escapeHTML(note)}</p>` : ""}<div class="ore-list">${rows || `<p>${escapeHTML(empty)}</p>`}</div><p>${escapeHTML(tr("Puntos Kafra", "Kafra Points", "卡普拉點數", "Pontos Kafra", "カプラポイント"))}: <b>${escapeHTML(amount(catalog.balance))}</b></p>${message ? `<p${error ? ' class="error"' : ""}>${escapeHTML(message)}</p>` : ""}</div>`, backOptions());
    const dialog = root();
    if (category === "card") {
      dialog?.querySelector(".standalone-collection")?.addEventListener?.("collection-access", () => {
        quantities.clear();
        render();
      }, { once: true });
    }
    dialog?.querySelectorAll("[data-sc-category]").forEach((button) => {
      button.onclick = () => {
        if (!Object.hasOwn(names, button.dataset.scCategory)) return;
        category = button.dataset.scCategory;
        render();
      };
    });
    dialog?.querySelectorAll("[data-sc-quantity]").forEach((select) => {
      const id = Number(select.dataset.scQuantity);
      const offer = catalog.cards.find(card => card.id === id);
      const button = select.nextElementSibling;
      select.onchange = () => {
        const quantity = Number(select.value);
        const total = offer.price * quantity;
        quantities.set(id, quantity);
        button.textContent = purchaseText(total);
        button.disabled = catalog.balance < total;
      };
    });
    dialog?.querySelectorAll("[data-sc-buy]").forEach((button) => {
      if (paused) return;
      const kind = category;
      button.onclick = () => buy(kind, Number(button.dataset.scBuy));
    });
    const input = dialog?.querySelector("[data-sc-search]");
    if (input) input.oninput = () => {
      query = input.value;
      const selection = input.selectionStart;
      render();
      const replacement = root()?.querySelector("[data-sc-search]");
      replacement?.focus();
      // Search inputs do not support setSelectionRange in every browser.
      try { replacement?.setSelectionRange(selection, selection); } catch {}
    };
  };
  const cleanup = () => {
    active = false;
    root()?.querySelector(".standalone-collection")?.remove();
  };
  const backOptions = () => [{
    label: tr("Volver", "Back", "返回", "Voltar", "戻る"), primary: true,
    run: () => { cleanup(); onBack?.(); },
  }];
  render();
  return { close: cleanup, store };
}

/** Wiki section for gear that only the collection shop sells. The wiki's
 * "Gear by slot" page lists stage drops, so these items (such as the Ninja's
 * Huuma Shuriken) would otherwise be missing from the Librarian entirely. */
export function createStandaloneWikiSection(adapters) {
  const tr = adapters.translate;
  const getGear = adapters.getGear ?? ((id) => adapters.gearDefinitions?.[id]);
  const entries = () => {
    const dropped = adapters.droppedIds();
    return STANDALONE_GEAR_IDS.flatMap((id) => {
      const definition = getGear(id);
      if (!isRecord(definition) || definition.starter || dropped.has(id)
          || !gearSlots.has(definition.slot)) return [];
      return [{ id, definition }];
    });
  };
  const jobNames = (definition) => {
    const jobs = adapters.jobs();
    // Bard and Dancer are separate wiki entries for the same game job.
    const names = jobs.filter(({ key, job }) => adapters.canEquip(
      { job: job?.id ?? key, look: { gender: key === "dancer" ? "f" : "m" } }, definition,
    )).map((job) => job.name);
    return names.length === jobs.length
      ? tr("Todos los jobs", "All jobs", "所有職業", "Todas as classes", "全職業")
      : [...new Set(names)].join(" / ");
  };
  const card = ({ id, definition }) => {
    const picture = adapters.itemIcon(id);
    return `<div class="wk-gear">${picture ? adapters.image(picture) : ""}<div><b>${escapeHTML(adapters.itemName(id))}</b>`
      + `<small>${escapeHTML(jobNames(definition))}</small></div></div>`;
  };
  const groups = (list) => {
    const map = new Map();
    for (const entry of list) {
      const { slot, wtype } = entry.definition;
      const key = slot === "weapon" ? `weapon:${wtype ?? ""}` : slot;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(entry);
    }
    return [...map.entries()].map(([key, items]) => ({
      title: key.startsWith("weapon:")
        ? (adapters.weaponTypeName(key.slice(7)) ?? tr("Otras", "Other", "其他", "Outras", "その他"))
        : adapters.slotName(key),
      items,
    }));
  };
  return {
    id: "collection",
    name: () => tr("Colección", "Collection", "收藏商店專屬", "Coleção", "コレクション"),
    sub: () => tr("Equipo que no cae en los stages", "Gear that doesn't drop in stages", "不會從關卡掉落的裝備", "Equipamento que não cai nas fases", "ステージでドロップしない装備"),
    face: () => { const first = entries()[0]; return first ? adapters.image(adapters.itemIcon(first.id)) : ""; },
    render: () => {
      const list = entries();
      const note = tr(
        "Se compra con Puntos Kafra en el Colección del comerciante de armas de la plaza: equipo común de tier 1. Cada pieza muestra los jobs que pueden llevarla.",
        "Bought with Kafra Points in the weapon dealer's Collection shop in the plaza: common tier 1 gear. Each piece lists the jobs that can wear it.",
        "在廣場的武器商人處用卡普拉點數於「收藏商店」購買：第 1 階普通品質裝備。每件裝備下方列出可使用的職業。",
        "Compra-se com Pontos Kafra na Coleção do comerciante de armas da praça: equipamento comum do tier 1. Cada peça mostra as classes que podem usá-la.",
        "広場の武器商人のコレクションでカプラポイントで購入します。Tier 1のコモン装備です。各装備を使える職業を表示します。",
      );
      return `${adapters.banner(
        tr("Colección", "Collection", "收藏商店專屬", "Coleção", "コレクション"),
        tr("Equipo que no cae en los stages", "Gear that doesn't drop in stages", "不會從關卡掉落的裝備", "Equipamento que não cai nas fases", "ステージでドロップしない装備"),
        tr("Botín", "Loot", "戰利品", "Saque", "戦利品"),
      )}${adapters.paragraph(note)}${groups(list).map((group) => adapters.box(
        `${escapeHTML(group.title)} <span class="wk-count">${group.items.length}</span>`,
        `<div class="wk-gears">${group.items.map(card).join("")}</div>`,
      )).join("")}`;
    },
  };
}
