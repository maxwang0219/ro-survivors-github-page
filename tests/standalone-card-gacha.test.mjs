import test from "node:test";
import assert from "node:assert/strict";
import { cardGachaPool, drawCard, looseCards } from "../ro-survivors-frontend-2026-12-02/standalone-card-gacha.js";

const ids = [4001, 4002, 4003, 4146, 4147, 4196, 94147, 94148];
const definitions = Object.fromEntries(ids.map(id => [id, {id}]));
const pool = cardGachaPool(definitions);

function fixture(cards) {
  const stash = {
    cards, inventory:[{cards:[4001,94147]}], kafra:100, prizeEnd:{94147:123456},
  };
  const writes = [];
  return {
    stash, writes,
    draw: (payment, roll = 0) => drawCard(new Map(payment), {
      definitions, pool, readStash: () => stash, random: () => roll,
      saveStash: next => { writes.push(next); return true; },
    }),
  };
}

test("equal odds for all non-prize cards, including festival, world boss and shop cards", () => {
  assert.deepEqual(pool, [4001, 4002, 4003, 4146, 4147, 4196]);
  for (const [i, id] of pool.entries()) {
    for (const fraction of [0, .999]) {
      const {draw, writes} = fixture({4001:10});
      assert.equal(draw([[4001,10]], (i + fraction) / pool.length), id);
      assert.deepEqual(writes[0].cards, {[id]:1});
    }
  }
});

test("never list or consume the arena prize or its expired form, even in a mixed selection", () => {
  const cards = {4147:10, 94147:10, 94148:10, 99999:10};
  assert.deepEqual(looseCards(cards, definitions), [[4147,10]]);
  const {draw, writes} = fixture(cards);
  for (const id of [94147,94148,99999]) {
    assert.equal(draw([[id,10]]), null);
    assert.equal(draw([[4147,9],[id,1]]), null);
  }
  assert.equal(writes.length, 0);
  assert.equal(draw([[4147,10]]), 4001);
  assert.deepEqual(writes[0].cards, {4001:1, 94147:10, 94148:10, 99999:10});
});

test("exactly ten loose cards in, one out, without changing gear, prize dates or currency", () => {
  const {draw, writes, stash} = fixture({4001:8,4002:2,4147:3,94147:1});
  const before = structuredClone(stash);
  assert.equal(draw([[4001,8],[4002,2]], .75), 4147);
  assert.deepEqual(stash, before);
  assert.deepEqual(writes, [{...before, cards:{4147:4,94147:1}}]);
});

test("reject wrong totals, malformed amounts and lost inventory without counting equipped cards", () => {
  const {draw, writes, stash} = fixture({4001:10,4002:12});
  for (const n of [0, 11, 1.5, -2, "9", NaN]) {
    assert.equal(draw([[4001,n],[4002,10-n]]), null);
  }
  assert.equal(draw([[4002,9]]), null);
  assert.equal(draw([[4002,11]]), null);
  stash.cards[4001] = 9;
  assert.equal(draw([[4001,10]]), null);
  assert.deepEqual(writes, []);
});

test("no pity or tier adjustment across successive draws, including a reward matching the payment", () => {
  let stash = {cards:{4001:100}};
  const options = { definitions, pool, random: () => 0, readStash: () => stash,
    saveStash: next => { stash = next; return true; } };
  for (let i=0; i<10; i++) assert.equal(drawCard(new Map([[4001,10]]), options), 4001);
  assert.deepEqual(stash.cards, {4001:10});
  assert.equal(drawCard(new Map([[4001,10]]), {...options, saveStash: () => false}), null);
  assert.deepEqual(stash.cards, {4001:10});
});
