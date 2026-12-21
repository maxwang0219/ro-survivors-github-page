import test from "node:test";
import assert from "node:assert/strict";
import {
  createStandaloneCollectionStore, showStandaloneCollection,
  STANDALONE_GEAR_IDS, STANDALONE_CARD_IDS,
} from "../ro-survivors-frontend-2026-12-02/standalone-content.js";

const bonus = { apply(stats, multiplier) { stats.armor += multiplier; }, text() { return "+1 armor"; } };

function fixture(overrides = {}, initial = {}) {
  let account = {
    kafra: 10_000, inventory: [{ uid: "existing", itemId: 2301, cards: [], jewels: ["g.str.4"] }],
    cards: { 4003: 2, 4001: 1 }, materials: { 1010: 3 }, jewels: { "g.str.4": 1 }, dust: 50,
    ...initial,
  };
  const hero = { id: "hero", job: "swordsman", look: { gender: "m", cloth: 0 }, equipped: { armor: "existing" } };
  let current = hero, standalone = true, commits = 0, serial = 0;
  const pets = { poring: { intimacy: 999 } }, dyes = new Set(["Blood Savage"]);
  const gearDefinitions = Object.fromEntries(STANDALONE_GEAR_IDS.map((id) => [id,
    { id, slot: "armor", bonuses: [bonus] }]));
  gearDefinitions[1913] = { id: 1913, slot: "weapon", wtype: "악기", gender: "m", bonuses: [bonus] };
  const cardDefinitions = Object.fromEntries(STANDALONE_CARD_IDS.map((id) => [id, { id, bonuses: [bonus] }]));
  const adapters = {
    isStandalone: () => standalone,
    canExchangeCards: () => true,
    getCharacter: (id) => id === "hero" ? current : null,
    getStash: () => account,
    saveStash: (next) => { account = next; commits++; },
    gearDefinitions, cardDefinitions,
    canEquip: () => true,
    cardSlots: (_id, quality) => { assert.equal(quality, 0); return 2; },
    makeItem: (id, slots) => ({ uid: `new-${++serial}`, itemId: id, cards: Array(slots).fill(null) }),
    gearSellPrice: () => 20,
    cardSellPrice: () => 150,
    ...overrides,
  };
  return {
    store: createStandaloneCollectionStore(adapters), adapters, hero, pets, dyes,
    read: () => account, replace: (next) => { account = next; }, commits: () => commits,
    setCharacter: (next) => { current = next; }, setStandalone: (next) => { standalone = next; },
  };
}
const fails = (fn, code) => assert.throws(fn, (error) => error.code === code);

for (const [name, cardId, price] of [
  ["Eddga", 4123, 5_000_000],
  ["Golden Thiefbug", 4128, 5_000_000],
  ["Moonlight Flower", 4131, 5_000_000],
  ["Drake", 4137, 5_000_000],
  ["Abysmal Knight", 4140, 2_500_000],
  ["Baphomet", 4147, 5_000_000],
  ["Doppelganger", 4142, 5_000_000],
  ["Orc Hero", 4143, 5_000_000],
  ["Osiris", 4144, 5_000_000],
  ["Goblin Leader", 4155, 2_500_000],
  ["Dark Lord", 4168, 5_000_000],
  ["Skeleton General", 4221, 2_500_000],
  ["Dark Snake Lord", 4330, 5_000_000],
  ["Goblin King", 300297, 5_000_000],
  ["Strouf", 4111, 2_500_000],
  ["Deviace", 4125, 2_500_000],
  ["Penomena", 4314, 2_500_000],
  ["Mini Demon", 4204, 2_500_000],
  ["Vocal", 4211, 2_500_000],
  ["White Lady", 4372, 5_000_000],
  ["Ghostring", 4047, 2_500_000],
  ["Angelring", 4054, 2_500_000],
  ["Nightmare Terror", 4166, 2_500_000],
  ["Devilring", 4174, 2_500_000],
  ["Eclipse", 4266, 2_500_000],
  ["Toad", 4306, 2_500_000],
  ["Kraken", 4525, 5_000_000],
  ["Wandering Wolf", 4183, 2_500_000],
  ["Cat O' Nine Tails", 4290, 2_500_000],
  ["Mastering", 4197, 5_000_000],
  ["King Dramoh", 4524, 2_500_000],
  ["Wanderer", 4210, 2_500_000],
  ["Orc Warrior", 4066, 180_000],
  ["Angry Clock", 4626, 2_500_000],
  ["Clock Tower Manager", 4229, 2_500_000],
  ["Timeholder", 4625, 5_000_000],
  ["Maya", 4146, 5_000_000],
]) {
  test(name + " card costs " + price + " per copy from the merchant card tab", () => {
    const f = fixture({}, { kafra: 2 * price });
    const dialog = dialogFixture(f);
    dialog.category("card").onclick();
    assert.equal(f.store.catalog("hero").cards.find(card => card.id === cardId).price, price);
    for (const count of [1, 2]) {
      dialog.purchase(cardId).onclick();
      assert.equal(f.read().cards[cardId], count);
      assert.equal(f.read().kafra, 2 * price - count * price);
    }
    f.replace({ ...f.read(), kafra: price - 1 });
    fails(() => f.store.buyCard("hero", cardId), "funds");
    assert.equal(f.read().kafra, price - 1);
    assert.equal(f.read().cards[cardId], 2);
  });
}

test("only the reviewed gear and 59 cards are offered, without pet or dye claim APIs", () => {
  assert.equal(STANDALONE_GEAR_IDS.length, 63);
  assert.equal(new Set(STANDALONE_GEAR_IDS).size, 63);
  assert.deepEqual(STANDALONE_CARD_IDS, [4003, 4007, 4047, 4054, 4066, 4085, 4091, 4109, 4111, 4114, 4123, 4125, 4128, 4131, 4137, 4140, 4142, 4143, 4144, 4146, 4147, 4155, 4166, 4168, 4174, 4179, 4183, 4197, 4204, 4210, 4211, 4217, 4221, 4227, 4229, 4243, 4259, 4266, 4290, 4291, 4306, 4314, 4318, 4322, 4324, 4328, 4330, 4372, 4415, 4417, 4524, 4525, 4625, 4626, 95092, 95093, 95101, 95102, 300297]);
  const f = fixture();
  for (const id of [1801, 1413, 1530, 2357, 2410, 2629, 2630, 7619, 7620, 1101, "5038", NaN]) {
    fails(() => f.store.buyGear("hero", id), "invalid");
  }
  for (const id of [94147, 4251, 4001, "4003", -1]) fails(() => f.store.buyCard("hero", id), "invalid");
  assert.equal(typeof f.store.claimPet, "undefined");
  assert.equal(typeof f.store.claimDye, "undefined");
  assert.equal("pet" in f.store.catalog("hero"), false);
  assert.equal("dyes" in f.store.catalog("hero"), false);
  assert.deepEqual(Object.keys(f.store).sort(), ["buyCard", "buyGear", "catalog"]);
  assert.equal(f.commits(), 0);
});

test("gear purchase makes one immutable fresh commit at 5x sale price, with no equip change", () => {
  const f = fixture();
  const original = f.read(), before = structuredClone(original), look = structuredClone(f.hero);
  const result = f.store.buyGear("hero", 5038);
  assert.equal(result.price, 100);
  assert.equal(f.read().kafra, 9900);
  assert.deepEqual(result.item, {
    itemId: 5038, quality: 0, tier: 1, affixes: [], cards: [null, null], uid: "new-1", isNew: true,
  });
  assert.deepEqual(f.read().inventory, [...before.inventory, result.item]);
  for (const key of ["cards", "materials", "jewels", "dust"]) assert.deepEqual(f.read()[key], before[key]);
  assert.deepEqual(original, before);
  assert.deepEqual(f.hero, look);
  assert.equal(f.commits(), 1);
});

test("card purchase charges 12x its sale price and preserves gear, sockets and unrelated keys", () => {
  const f = fixture(), original = f.read(), before = structuredClone(original);
  assert.equal(f.store.buyCard("hero", 4003).price, 1800);
  assert.equal(f.read().kafra, 8200);
  assert.deepEqual(f.read().cards, { 4003: 3, 4001: 1 });
  assert.deepEqual(f.read().inventory, before.inventory);
  assert.deepEqual(f.read().jewels, before.jewels);
  assert.deepEqual(f.read().materials, before.materials);
  assert.deepEqual(original, before);
  assert.equal(f.commits(), 1);
});

test("gear has a 60 point floor and dynamically priced cards have a 360 point floor", () => {
  const f = fixture({ gearSellPrice: () => 0, cardSellPrice: () => 1 });
  assert.equal(f.store.buyGear("hero", 5038).price, 60);
  assert.equal(f.store.buyCard("hero", 4003).price, 360);
  assert.equal(f.read().kafra, 9580);
});

test("browsing grants nothing, and purchases reread the wallet rather than trusting a displayed offer", () => {
  const f = fixture();
  assert.equal(f.store.catalog("hero").gear.length, 63);
  assert.equal(f.commits(), 0);
  f.replace({ ...f.read(), kafra: 99, cards: { 4003: 20 } });
  fails(() => f.store.buyGear("hero", 5038), "funds");
  assert.equal(f.commits(), 0);
  f.replace({ ...f.read(), kafra: 1900 });
  f.store.buyCard("hero", 4003);
  assert.equal(f.read().cards[4003], 21);
  assert.equal(f.read().kafra, 100);
});

test("mode, character and equip restrictions are checked again when buying", () => {
  const f = fixture();
  f.store.catalog("hero");
  f.setStandalone(false);
  for (const action of [() => f.store.buyGear("hero", 5038), () => f.store.buyCard("hero", 4003)]) {
    fails(action, "standalone");
  }
  f.setStandalone(true);
  fails(() => f.store.buyGear("missing", 5038), "character");
  f.setCharacter({ ...f.hero, id: "other" });
  fails(() => f.store.buyCard("hero", 4003), "character");
  f.setCharacter({ ...f.hero, look: { gender: "f" } });
  assert(!f.store.catalog("hero").gear.some((offer) => offer.id === 1913));
  fails(() => f.store.buyGear("hero", 1913), "unavailable");
  const noEquip = fixture({ canEquip: () => false });
  assert.deepEqual(noEquip.store.catalog("hero").gear, []);
  fails(() => noEquip.store.buyGear("hero", 5038), "unavailable");
  assert.equal(f.commits(), 0);
});

test("incomplete registry entries cannot be purchased or offered", () => {
  const f = fixture();
  delete f.adapters.gearDefinitions[5038];
  f.adapters.gearDefinitions[1913] = { slot: "weapon", bonuses: [bonus] };
  f.adapters.cardDefinitions[4144] = { bonuses: [{ text: () => "missing apply" }] };
  fails(() => f.store.buyGear("hero", 5038), "unavailable");
  fails(() => f.store.buyGear("hero", 1913), "unavailable");
  fails(() => f.store.buyCard("hero", 4144), "unavailable");
  const catalog = f.store.catalog("hero");
  assert(!catalog.gear.some((offer) => [5038, 1913].includes(offer.id)));
  assert(!catalog.cards.some((offer) => offer.id === 4144));
});

test("unsafe balances, prices, quantities and malformed item factories never save", () => {
  for (const kafra of [NaN, Infinity, -1, 1.2, Number.MAX_SAFE_INTEGER + 1]) {
    const f = fixture({}, { kafra });
    fails(() => f.store.buyGear("hero", 5038), "invalid");
    assert.equal(f.commits(), 0);
  }
  for (const sell of [-1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER]) {
    const f = fixture({ gearSellPrice: () => sell, cardSellPrice: () => sell });
    fails(() => f.store.buyGear("hero", 5038), "overflow");
    fails(() => f.store.buyCard("hero", 4003), "overflow");
    assert.equal(f.commits(), 0);
  }
  for (const count of [-1, 1.5, Number.MAX_SAFE_INTEGER]) {
    const f = fixture({}, { cards: { 4003: count } });
    fails(() => f.store.buyCard("hero", 4003), "overflow");
    assert.equal(f.commits(), 0);
  }
  for (const generated of [null, { uid: "" }, { uid: "existing" }]) {
    const f = fixture({ makeItem: () => generated });
    fails(() => f.store.buyGear("hero", 5038), "invalid");
    assert.equal(f.commits(), 0);
  }
  const badSlots = fixture({ cardSlots: () => 100 });
  fails(() => badSlots.store.buyGear("hero", 5038), "invalid");
});

test("item factory cannot sneak high quality, affixes, ownership or fitted cards into a purchase", () => {
  const f = fixture({ makeItem: () => ({ uid: "forged", quality: 5, tier: 3, cards: [4144],
    owner: "other", jewels: ["g.str.4"], affixes: [{ stat: "str", value: 999 }] }) });
  const { item } = f.store.buyGear("hero", 5038);
  assert.deepEqual(item, { uid: "forged", itemId: 5038, quality: 0, tier: 1,
    affixes: [], cards: [null, null], isNew: true });
});

test("reentrant callbacks cannot start a second transaction", () => {
  let store, writes = 0;
  const f = fixture({ saveStash: () => {
    writes++;
    fails(() => store.buyCard("hero", 4003), "busy");
    fails(() => store.buyGear("hero", 5038), "busy");
  } });
  store = f.store;
  store.buyGear("hero", 5038);
  assert.equal(writes, 1);
});

test("a failed save leaves its input unchanged and releases the reentrancy lock", () => {
  let failSave = true;
  const f = fixture({ saveStash: () => { if (failSave) throw new Error("disk full"); } });
  const before = structuredClone(f.read());
  assert.throws(() => f.store.buyCard("hero", 4003), /disk full/);
  assert.deepEqual(f.read(), before);
  failSave = false;
  assert.doesNotThrow(() => f.store.buyCard("hero", 4003));
});

test("shop browsing and purchases preserve previously owned dyes, pets and the character look", () => {
  const f = fixture({}, { dyes: ["Bronze Sentry", "Black Guard", "Shadow"] });
  const before = structuredClone(f.read()), hero = structuredClone(f.hero);
  f.pets.dark_snake_lord = { intimacy: 910, at: 1, name: "Existing snake pet" };
  const petsBefore = structuredClone(f.pets);
  const dyesBefore = [...f.dyes];
  f.store.catalog("hero");
  assert.equal(f.commits(), 0);
  f.store.buyGear("hero", 5038);
  f.store.buyCard("hero", 4003);
  assert.deepEqual([...f.dyes], dyesBefore);
  assert.deepEqual(f.read().dyes, before.dyes);
  assert.deepEqual(f.pets, petsBefore);
  assert.deepEqual(f.hero, hero);
  assert.equal(f.read().kafra, before.kafra - 1900);
  assert.equal(f.commits(), 2);
});

test("synchronous adapter contract rejects async item factories", () => {
  const f = fixture({ makeItem: async () => ({ uid: "async" }) });
  fails(() => f.store.buyGear("hero", 5038), "invalid");
  assert.equal(f.commits(), 0);
});

test("an unauthorized shop displays prices but rejects every card exchange without changing the stash", () => {
  const f = fixture({ canExchangeCards: () => false }, { kafra: 10_000_000 });
  const before = structuredClone(f.read());
  const dialog = dialogFixture(f, { formatAmount: String });
  dialog.category("card").onclick();
  assert.match(dialog.latest().html, /僅限已驗證的指定帳號兌換卡片/);
  assert.match(dialog.latest().html, /data-sc-buy="4147" disabled>5000000</);
  assert.match(dialog.latest().html, /data-sc-buy="4140" disabled>2500000</);
  for (const id of STANDALONE_CARD_IDS) {
    assert.equal(dialog.purchase(id).onclick, undefined);
    fails(() => f.store.buyCard("hero", id), "paused");
    fails(() => f.store.buyCard("hero", id, 10), "paused");
    assert.doesNotMatch(dialog.latest().html, /data-sc-quantity/);
  }
  assert.equal(f.commits(), 0);
  assert.deepEqual(f.read(), before);
  dialog.category("gear").onclick();
  dialog.purchase(5038).onclick();
  assert.equal(f.commits(), 1);
  assert.deepEqual(f.read().cards, before.cards);
});

function dialogFixture(f, presentation = {}) {
  let latest, categories = [], purchases = [], input, removed = 0;
  const wrapper = { remove() { removed++; } };
  const root = {
    querySelectorAll: (selector) => selector === "[data-sc-category]" ? categories
      : selector === "[data-sc-buy]" ? purchases : [],
    querySelector: (selector) => selector === ".standalone-collection" ? wrapper : input,
  };
  let backs = 0;
  const view = showStandaloneCollection({
    characterId: "hero", onBack: () => { backs++; }, ...f.adapters,
    translate: (...args) => { assert.equal(args.length, 5); return args[2]; },
    itemName: (id) => id === 5038 ? '<img src=x onerror="bad()">' : `Item ${id}`,
    cardName: (id) => `Card <${id}>`, itemIcon: () => 'x" onerror="bad()',
    cardIcon: () => "card.png", getDialogRoot: () => root,
    showDialog: (title, html, options) => {
      latest = { title, html, options };
      categories = [...html.matchAll(/data-sc-category="([^"]+)"/g)]
        .map((match) => ({ dataset: { scCategory: match[1] } }));
      purchases = [...html.matchAll(/data-sc-buy="([^"]+)"/g)]
        .map((match) => ({ dataset: { scBuy: match[1] } }));
      input = html.includes("data-sc-search") ? { value: "", selectionStart: 0, focus() {}, setSelectionRange() {} } : null;
    },
    ...presentation,
  });
  return { view, latest: () => latest, category: (id) => categories.find((entry) => entry.dataset.scCategory === id),
    purchase: (id) => purchases.find((entry) => entry.dataset.scBuy === String(id)), input: () => input,
    backs: () => backs, removed: () => removed };
}

test("collection contents own their scrolling wrapper and image/text row layouts, and Back cleans up", () => {
  const f = fixture(), dialog = dialogFixture(f);
  assert(dialog.latest().html.startsWith('<div class="standalone-collection">'));
  assert(dialog.latest().html.includes('class="ore-row sc-item-row"'));
  const textOnly = dialogFixture(f, { itemIcon: () => "" });
  assert(textOnly.latest().html.includes('class="ore-row sc-item-row sc-item-row--text"'));
  assert(!textOnly.latest().html.includes("<img"));
  dialog.latest().options[0].run();
  assert.equal(dialog.removed(), 1);
  assert.equal(dialog.backs(), 1);
});

test("existing-dialog UI escapes names, attributes and searches; its purchase and back controls work", () => {
  const f = fixture(), dialog = dialogFixture(f);
  assert.equal(dialog.latest().title, "收藏商店");
  assert.equal(dialog.category("pet"), undefined);
  assert.equal(dialog.category("dye"), undefined);
  assert(!dialog.latest().html.includes("免費領取"));
  assert(!dialog.latest().html.includes("dark_snake_lord"));
  assert(dialog.latest().html.includes("&lt;img src=x onerror=&quot;bad()&quot;&gt;"));
  assert(dialog.latest().html.includes('src="x&quot; onerror=&quot;bad()"'));
  assert(!dialog.latest().html.includes('<img src=x onerror="bad()">'));
  dialog.input().value = "5038";
  dialog.input().selectionStart = 4;
  dialog.input().oninput();
  assert(dialog.purchase(5038));
  assert.equal(dialog.purchase(5038).onclick instanceof Function, true);
  dialog.purchase(5038).onclick();
  assert.equal(f.read().inventory.length, 2);
  assert(dialog.latest().html.includes("已加入收藏。"));
  dialog.category("card").onclick();
  assert(dialog.latest().html.includes("Card &lt;4003&gt;"));
  dialog.purchase(4003).onclick();
  assert.equal(f.read().cards[4003], 3);
  const staleButton = dialog.purchase(4003);
  dialog.latest().options[0].run();
  assert.equal(dialog.backs(), 1);
  const count = f.commits();
  dialog.view.close();
  staleButton.onclick();
  assert.equal(f.commits(), count);
});

test("the dialog reports a stale unaffordable offer without modifying the account", () => {
  const f = fixture(), dialog = dialogFixture(f);
  f.replace({ ...f.read(), kafra: 0 });
  dialog.purchase(5038).onclick();
  assert(dialog.latest().html.includes("卡普拉點數不足。"));
  assert.equal(f.commits(), 0);
});

test("wiki section lists collection-only gear, skipping stage drops, with equippable jobs", async () => {
  const { createStandaloneWikiSection } = await import("../ro-survivors-frontend-2026-12-02/standalone-content.js");
  const gearDefinitions = {
    13301: { id: 13301, slot: "weapon", wtype: "수리검", jobs: ["ninja"] },
    1950: { id: 1950, slot: "weapon", wtype: "채찍", jobs: ["bard"], gender: "f" },
    1901: { id: 1901, slot: "weapon", wtype: "악기", jobs: ["bard"], gender: "m" },
    1124: { id: 1124, slot: "head_top" },
    2299: { id: 2299, slot: "armor" },
  };
  const section = createStandaloneWikiSection({
    translate: (_es, en) => en,
    gearDefinitions,
    itemName: (id) => `Item <${id}>`,
    itemIcon: (id) => `icon-${id}.png`,
    canEquip: (character, definition) => (!definition.jobs || definition.jobs.includes(character.job))
      && (!definition.gender || definition.gender === character.look.gender),
    droppedIds: () => new Set([2299]),
    jobs: () => [{ key: "ninja", name: "Ninja" }, { key: "thief", name: "Thief" },
      { key: "bard", job: { id: "bard" }, name: "Bard" }, { key: "dancer", job: { id: "bard" }, name: "Dancer" }],
    weaponTypeName: (wtype) => (wtype === "수리검" ? "Huuma" : null),
    slotName: (slot) => slot,
    image: (src) => `<img src="${src}">`,
    banner: (title) => `<banner>${title}</banner>`,
    paragraph: (text) => `<p>${text}</p>`,
    box: (title, body) => `<box>${title}${body}</box>`,
  });
  const html = section.render();
  assert.match(html, /Huuma/);
  assert.match(html, /Item &lt;13301&gt;/);
  assert.match(html, /<small>Ninja<\/small>/);
  assert.match(html, /Item &lt;1950&gt;<\/b><small>Dancer<\/small>/);
  assert.match(html, /Item &lt;1901&gt;<\/b><small>Bard<\/small>/);
  assert.match(html, /All jobs/);
  assert.doesNotMatch(html, /Item &lt;2299&gt;/);
});

test("card quantities 1–10 each use one transaction for the exact total", () => {
  for (let n = 1; n <= 10; n++) {
    const f = fixture({}, { kafra: 1800 * n });
    assert.equal(f.store.buyCard("hero", 4003, n).price, 1800 * n);
    assert.equal(f.read().cards[4003], 2 + n);
    assert.equal(f.read().kafra, 0);
    assert.equal(f.commits(), 1);
  }
});

test("bulk purchases reject invalid amounts, overflow and insufficient funds without partial saves", () => {
  const f = fixture({}, { kafra: 17999 });
  for (const n of [0, -1, 11, 1.5, NaN, Infinity, "2", null])
    fails(() => f.store.buyCard("hero", 4003, n), "invalid");
  fails(() => f.store.buyCard("hero", 4003, 10), "funds");
  assert.equal(f.read().cards[4003], 2);
  assert.equal(f.read().kafra, 17999);
  f.replace({ ...f.read(), cards: {4003: Number.MAX_SAFE_INTEGER - 1} });
  fails(() => f.store.buyCard("hero", 4003, 2), "overflow");
  assert.equal(f.commits(), 0);
});

test("merchant offers every new boss card at its rank price for 1–10 copies", () => {
  const mini = [4091, 4109, 4114, 4179, 4217, 4227, 4243, 4259, 4322, 4328, 4415, 4417, 95092, 95093, 95101, 95102];
  const mvp = [4291, 4318, 4324];
  const dialog = dialogFixture(fixture({}, { kafra: 50_000_000 }));
  dialog.category("card").onclick();
  for (const id of [...mini, ...mvp]) {
    const unit = mvp.includes(id) ? 5_000_000 : 2_500_000;
    assert.ok(dialog.latest().html.includes('data-sc-quantity="' + id + '"'));
    for (let n = 1; n <= 10; n++) {
      const f = fixture({}, { kafra: unit * n });
      assert.equal(f.store.buyCard("hero", id, n).price, unit * n);
      assert.equal(f.read().cards[id], n);
      assert.equal(f.read().kafra, 0);
      assert.equal(f.commits(), 1);
    }
    const short = fixture({}, { kafra: unit * 10 - 1 });
    fails(() => short.store.buyCard("hero", id, 10), "funds");
    assert.equal(short.commits(), 0);
  }
});

test("card access fails closed when verification is missing or incomplete", () => {
  for (const canExchangeCards of [undefined, true, () => undefined, () => "true", () => Promise.resolve(true), () => { throw Error("offline"); }]) {
    const f = fixture({ canExchangeCards }, { kafra: 50_000_000 });
    fails(() => f.store.buyCard("hero", 4324, 10), "paused");
    assert.equal(f.commits(), 0);
  }
});

test("an old card button cannot buy after account access is lost", () => {
  let owner = true;
  const f = fixture({ canExchangeCards: () => owner }, { kafra: 50_000_000 });
  const dialog = dialogFixture(f);
  dialog.category("card").onclick();
  const click = dialog.purchase(4324).onclick;
  owner = false;
  click();
  assert.equal(f.commits(), 0);
  assert.equal(f.read().kafra, 50_000_000);
  assert.doesNotMatch(dialog.latest().html, /data-sc-quantity/);
  owner = true;
  f.store.buyCard("hero", 4324, 10);
  assert.equal(f.read().cards[4324], 10);
  assert.equal(f.read().kafra, 0);
});
