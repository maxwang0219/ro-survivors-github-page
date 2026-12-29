import test from "node:test";
import assert from "node:assert/strict";
import { createBagSale } from "../ro-survivors-frontend-2026-12-02/bag-sale.js";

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
