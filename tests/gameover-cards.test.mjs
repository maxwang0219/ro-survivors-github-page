import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { groupRunCards } from "../ro-survivors-frontend-2026-12-02/reward-order.js";

test("groupRunCards stacks identical card IDs without merging different cards of the same rank", () => {
  const ranks = new Map([
    [4305, 2], // MVP: Turtle General
    [4147, 2], // MVP: Baphomet
    [4169, 1], // Mini: Dark Illusion
    [4145, 1], // Mini: Berzebub / Mini example
    [4001, 0], // Normal: Poring
    [4002, 0], // Normal: Fabre
  ]);
  const runCards = [4001, 4169, 4305, 4001, 4002, 4305, 4305, 4147, 4169, 4001];
  const snapshot = [...runCards];

  const groups = groupRunCards(runCards, id => ranks.get(id) ?? 0);

  // Never mutate original runCards array
  assert.deepEqual(runCards, snapshot);

  // Order is strictly MVP (2) -> 小王 (1) -> 一般怪 (0)
  assert.deepEqual(groups.map(g => g.key), ["mvp", "mini", "normal"]);
  assert.deepEqual(groups.map(g => g.rank), [2, 1, 0]);
  assert.deepEqual(groups.map(g => g.total), [4, 2, 4]);

  // MVP: #4305 x3 (first index 2), #4147 x1 (first index 7) — NOT merged into one tile
  assert.deepEqual(groups[0].items, [
    { id: 4305, count: 3, index: 2 },
    { id: 4147, count: 1, index: 7 },
  ]);

  // Mini: #4169 x2 (first index 1)
  assert.deepEqual(groups[1].items, [
    { id: 4169, count: 2, index: 1 },
  ]);

  // Normal: #4001 x3 (first index 0), #4002 x1 (first index 4)
  assert.deepEqual(groups[2].items, [
    { id: 4001, count: 3, index: 0 },
    { id: 4002, count: 1, index: 4 },
  ]);
});

test("groupRunCards omits empty categories and handles empty input", () => {
  assert.deepEqual(groupRunCards([], () => 0), []);
  const onlyMiniAndNormal = groupRunCards([4001, 4169], id => (id === 4169 ? 1 : 0));
  assert.deepEqual(onlyMiniAndNormal.map(g => g.key), ["mini", "normal"]);
});

test("main bundle wires renderCardGroups and 4-column card grid CSS", () => {
  const mainJs = readFileSync(
    new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url),
    "utf8",
  );
  const css = readFileSync(
    new URL("../ro-survivors-frontend-2026-12-02/standalone-content.css", import.meta.url),
    "utf8",
  );
  assert.match(mainJs, /function renderCardGroups\(cards, image\)/);
  assert.match(mainJs, /renderCardGroups\(a\.runCards,/);
  assert.match(mainJs, /class="go-cards go-card-groups"/);
  assert.match(css, /#go-stats \.go-cards\.go-card-groups\s*\{/);
  assert.match(css, /\.go-card-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /\.go-card-qty\s*\{/);
  assert.match(mainJs, /class="go-box go-box-run"/);
  assert.match(mainJs, /class="go-exp go-exp-grid"/);
  assert.match(mainJs, /class="go-box go-box-inline"/);
  assert.match(css, /#go-stats \.go-exp\.go-exp-grid\s*\{/);
  assert.match(css, /#go-stats \.go-box-inline\s*\{/);
});
