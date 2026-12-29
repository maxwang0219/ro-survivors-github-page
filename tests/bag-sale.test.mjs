import test from "node:test";
import assert from "node:assert/strict";
import { createBagSale, createStatSkillMatcher } from "../ro-survivors-frontend-2026-12-02/bag-sale.js";
import { LOADOUT_JOBS } from "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js";

function makeDom() {
  const mk = (tag = "div") => {
    const el = {
      tag,
      children: [],
      dataset: {},
      classList: { _s: new Set(), toggle(c, v) { v ? this._s.add(c) : this._s.delete(c); }, contains(c) { return this._s.has(c); } },
      attrs: {},
      hidden: false,
      disabled: false,
      checked: false,
      indeterminate: false,
      textContent: "",
      _html: "",
      set innerHTML(v) { this._html = v; },
      get innerHTML() { return this._html; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      contains(node) { return node === this || this.children.some(c => c.contains?.(node)); },
      querySelector(sel) {
        if (sel === "input") return this.children.find(c => c.tag === "input") || null;
        if (sel === "[data-keep-filter]") return this.children.find(c => c.attrs["data-keep-filter"]) || null;
        if (sel === "#bag-force-unprotect") return this.children.find(c => c.id === "bag-force-unprotect") || null;
        if (sel === ".bag-inspect button") return mk("button");
        return null;
      },
      querySelectorAll() { return []; },
    };
    return el;
  };
  const mode = mk("button");
  const allInput = mk("input");
  const allLabel = mk("label"); allLabel.children = [allInput];
  const status = mk("span");
  const submit = mk("button");
  const keepInput = mk("input"); keepInput.attrs["data-keep-filter"] = "1"; keepInput.checked = true;
  const forceInput = mk("input"); forceInput.id = "bag-force-unprotect"; forceInput.checked = false;
  const quickBar = mk("div"); quickBar.children = [keepInput, forceInput];
  const bar = mk("div");
  bar.children = [mode, allLabel, status, submit, quickBar];
  const detail = mk("div");
  globalThis.document = {
    getElementById(id) {
      if (id === "bag-sale") return bar;
      if (id === "cp-inv-detail") return detail;
      return null;
    },
  };
  return { bar, detail, mode, allInput, status, submit, quickBar, forceInput, mk };
}

test("bag-sale supports force-unprotect for protected/non-class gear while always blocking worn items", async () => {
  const dom = makeDom();
  const inv = [
    { uid: "u-worn", itemId: 1219, tier: 4, quality: 5, refine: 10, safe: true, cards: [], jewels: [] },
    { uid: "u-other-crown", itemId: 1477, tier: 4, quality: 5, refine: 5, safe: true, cards: [4140], jewels: ["r.pierce.4"] },
    { uid: "u-other-normal", itemId: 1648, tier: 4, quality: 4, refine: 0, cards: [], jewels: [] },
    { uid: "u-own-normal", itemId: 1219, tier: 4, quality: 4, refine: 0, cards: [], jewels: [] },
  ];
  let soldArgs = null;
  let lastConfirm = null;
  const bag = createBagSale({
    protect: item => !!item.safe || item.refine > 0 || (item.tier === 4 && item.quality === 5),
    forceProtect: () => false,
    canEquip: item => item.itemId === 1219,
    price: () => 500,
    stash: () => ({ inventory: inv }),
    equipped: () => new Map([["u-worn", "hero1"]]),
    character: "hero1",
    confirmSale: (title, body, okLabel, onConfirm) => { lastConfirm = { title, body, okLabel, onConfirm }; },
    label: item => `#${item.itemId}`,
    describe: item => `#${item.itemId}`,
    online: () => false,
    sell: async (ids, opts) => { soldArgs = { ids: [...ids], force: !!opts?.force }; return ids.size * 500; },
    refresh: () => {},
    coin: () => {},
  });

  // Single-item checks: protected non-class crown cannot sell normally, CAN force-sell; worn CANNOT force-sell
  assert.equal(bag.canSellOne(inv[1]), false);
  assert.equal(bag.canForceSellOne(inv[1]), true);
  assert.equal(bag.canForceSellOne(inv[0]), false);

  // Single-item forceSellOne triggers confirmation with force warning and passes force:true
  bag.forceSellOne(inv[1]);
  assert.ok(lastConfirm);
  assert.match(lastConfirm.title, /強制/);
  await lastConfirm.onConfirm();
  assert.deepEqual(soldArgs, { ids: ["u-other-crown"], force: true });

  // Batch sale mode: bind cells, enable force-unprotect, pick non-class gear
  const cells = inv.map(item => {
    const c = dom.mk("div");
    c.dataset.uid = item.uid;
    return c;
  });
  bag.bind(cells, inv, inv);
  dom.mode.onclick(); // enter sale mode
  assert.equal(dom.forceInput.checked, false);
  // Before force-unprotect, u-other-crown is blocked
  bag.toggle(cells[1]);
  assert.match(dom.status.textContent, /受保護/);

  // Enable force-unprotect: now u-other-crown is selectable, u-worn is STILL blocked
  dom.forceInput.checked = true;
  dom.forceInput.onchange();
  bag.toggle(cells[0]);
  assert.match(dom.status.textContent, /穿戴中/);
  dom.quickBar.onclick({ target: { closest: () => ({ dataset: { pick: "otherjob" } }) } });
  dom.submit.onclick();
  assert.ok(lastConfirm);
  soldArgs = null;
  await lastConfirm.onConfirm();
  assert.deepEqual(soldArgs, { ids: ["u-other-crown", "u-other-normal"], force: true });
  // Exiting sale mode automatically resets forceUnprotect back to false
  assert.equal(dom.forceInput.checked, false);
});

test("createStatSkillMatcher flags mismatched stat+skill gear (e.g. INT+DEX with venom_knife) with 0 false positives on all 68 BiS builds", async () => {
  const matcher = createStatSkillMatcher(LOADOUT_JOBS);
  const mkGear = (s1, s2, skill) => ({
    uid: `${s1}-${s2}-${skill}`,
    itemId: 1219,
    tier: 4,
    quality: 5,
    affixes: [
      { stat: s1, value: 4 },
      { stat: s2, value: 4 },
      { stat: "cd", value: 0.04 },
      { stat: "armor", value: 1.6 },
      { stat: "skill", skill, value: 0.2 },
    ],
  });
  // Exact user example: +INT +DEX with +20% venom_knife -> mismatched!
  const badVenom = matcher(mkGear("int", "dex", "venom_knife"));
  assert.ok(badVenom);
  assert.deepEqual(badVenom.primary, ["str"]);
  // Missing primary STR (AGI+VIT with venom_knife) -> mismatched!
  assert.ok(matcher(mkGear("agi", "vit", "venom_knife")));
  // Valid STR+LUK with venom_knife -> NOT mismatched!
  assert.equal(matcher(mkGear("str", "luk", "venom_knife")), null);
  // Valid DEX+INT with acid_terror / arrow_vulcan -> NOT mismatched!
  assert.equal(matcher(mkGear("dex", "int", "acid_terror")), null);
  assert.equal(matcher(mkGear("dex", "int", "arrow_vulcan")), null);
  // Mismatched STR+AGI with magnus_exorcismus -> mismatched!
  assert.ok(matcher(mkGear("str", "agi", "magnus_exorcismus")));
  // Unidentified or basic-only items -> NOT flagged
  assert.equal(matcher({ uid: "unid", unid: true, affixes: [{ stat: "int", value: 4 }, { stat: "skill", skill: "venom_knife", value: 0.2 }] }), null);
  assert.equal(matcher({ uid: "basic", affixes: [{ stat: "int", value: 4 }, { stat: "dex", value: 4 }, { stat: "basic", value: 0.2 }] }), null);

  // Zero false positives across all 17 jobs x 4 modes (68 builds)
  for (const job of LOADOUT_JOBS) {
    for (const mode of ["clear", "hybrid", "boss", "raid"]) {
      const spec = job.modes[mode];
      const p0 = spec.primaryStats[0];
      const s0 = spec.secondaryStats[0] || spec.primaryStats[1];
      for (const sk of [...(spec.gearSkills || []), ...(spec.weaponSkills || [])]) {
        if (!sk || sk === "basic") continue;
        assert.equal(matcher(mkGear(p0, s0, sk)), null, `False positive on ${job.id}/${mode} (${p0}+${s0} + ${sk})`);
      }
    }
  }

  // Batch sale quick-pick "mismatch" selects ONLY mismatched items
  const dom = makeDom();
  const goodItem = mkGear("str", "luk", "venom_knife");
  const badItem = mkGear("int", "dex", "venom_knife");
  const inv = [goodItem, badItem];
  let soldIds = null;
  let lastConfirm = null;
  const bag = createBagSale({
    protect: () => false,
    isMismatch: item => !!matcher(item),
    price: () => 500,
    stash: () => ({ inventory: inv }),
    equipped: () => new Map(),
    character: "hero1",
    confirmSale: (_t, _b, _o, onConfirm) => { lastConfirm = onConfirm; },
    label: i => i.uid,
    describe: i => i.uid,
    online: () => false,
    sell: async ids => { soldIds = [...ids]; return 500; },
    refresh: () => {},
    coin: () => {},
  });
  const cells = inv.map(item => { const c = dom.mk("div"); c.dataset.uid = item.uid; return c; });
  bag.bind(cells, inv, inv);
  dom.mode.onclick();
  dom.quickBar.onclick({ target: { closest: () => ({ dataset: { pick: "mismatch" } }) } });
  dom.submit.onclick();
  assert.ok(lastConfirm);
  await lastConfirm();
  assert.deepEqual(soldIds, [badItem.uid]);
});
