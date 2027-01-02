import {exactVerifiedStock} from "./verified-stock.js";
// Sort presentation records, never the run arrays used to award loot.
const compare = new Intl.Collator(undefined, { numeric: true }).compare;
const bySkill = (a, b) => a.rank - b.rank || compare(a.name, b.name) || compare(a.id, b.id);

export function rewardGear(items, nameOf) {
  return items.map((item, index) => {
    const affixes = item.unid ? [] : item.affixes ?? [];
    const bonus = affixes.find(a => a?.stat === "skill" && a.skill)
      ?? affixes.find(a => a?.stat === "basic");
    const id = bonus?.stat === "basic" ? "basic" : bonus?.skill || "";
    return {
      item, index, id, rank: !id ? 2 : id === "basic" ? 1 : 0,
      name: id && id !== "basic" ? nameOf(id) || id : "",
      value: Number(bonus?.value) || 0,
    };
  }).sort((a, b) =>
    (b.item.tier ?? 1) - (a.item.tier ?? 1) ||
    (b.item.quality ?? 0) - (a.item.quality ?? 0) ||
    bySkill(a, b) || b.value - a.value ||
    (b.item.ilvl ?? 0) - (a.item.ilvl ?? 0));
}

export function rewardJewels(jewels, skillName, statName) {
  return jewels.map(item => {
    const id = item.what;
    const skill = item.color === "r" || item.color === "y";
    return { item, id, rank: !skill ? 2 : id.startsWith("basic-") ? 1 : 0,
      name: (skill ? skillName(id) : statName(id)) || id };
  }).sort((a, b) => b.item.quality - a.item.quality || bySkill(a, b) ||
    compare(a.item.color, b.item.color) || compare(a.item.util || "", b.item.util || ""))
    .map(entry => entry.item);
}

// Only evaluate a newly rolled gear instance, never a character's existing bag.
export function autoSalePrice(item, priceOf, threshold = 19) {
  if (!Number.isInteger(threshold) || threshold < 15 || threshold > 20) return 0;
  if (item.unid || item.safe || item.owner || item.refine || item.cards?.some(Boolean)
      || !Array.isArray(item.affixes)) return 0;
  const skills = item.affixes.filter(a => a?.stat === "skill");
  if (!skills.length || !skills.every(a => a.skill && Number.isFinite(a.value)
      && a.value > 0 && a.value < threshold / 100 - Number.EPSILON)) return 0;
  const points = priceOf(item);
  return Number.isSafeInteger(points) && points > 0 ? points : 0;
}

// Only equipment and cards still on the ground at a solo settlement.
// Use the normal quiet pickup so tier, affixes and origin match a manual pickup.
export function collectGroundLoot(game) {
  if (!game.localStageLoot || game.standaloneParty || game.coop || game.serverDrops ||
      game.serverLoot || game.endless || game.pvp || game.guildWar || game.wbRun ||
      game.script?.worldRun) return {gear:0, cards:0};
  const before = game.runLoot.length, cardsBefore = game.runCards.length;
  let changed = false;
  for (const drop of game.pickups) {
    if (drop.dead || (drop.kind !== "loot" && drop.kind !== "card")) continue;
    drop.dead = true;
    changed = true;
    game.collect(drop, undefined, true);
  }
  if (changed) game.sweepPickups();
  return {gear:game.runLoot.length-before, cards:game.runCards.length-cardsBefore};
}

export function hasHighSkillRoll(item, threshold = 19) {
  return !item.unid && Array.isArray(item.affixes) && item.affixes.some(a =>
    a?.stat === "skill" && a.skill && Number.isFinite(a.value)
    && a.value >= threshold / 100 - Number.EPSILON && a.value <= 0.20 + Number.EPSILON);
}

// Shared by manual/automatic settlement and LeiJi's live preview. Keep the
// old preference key for save compatibility; only the strict cutoff changes.
export const STRICT_SKILL_ROLL = 20;
export function keepStrictGear(item) {
  return item?.tier === 4 && item.quality === 5 && (hasHighSkillRoll(item, STRICT_SKILL_ROLL) || exactVerifiedStock(item));
}

// Group post-run cards by monster rank (MVP -> Mini -> Normal) and stack identical card IDs.
export function groupRunCards(cards, rankOf) {
  const buckets = new Map([
    [2, new Map()],
    [1, new Map()],
    [0, new Map()],
  ]);
  for (let index = 0; index < (cards?.length ?? 0); index++) {
    const id = cards[index];
    const rawRank = typeof rankOf === "function" ? rankOf(id) : 0;
    const rank = rawRank === 2 ? 2 : rawRank === 1 ? 1 : 0;
    const key = String(id);
    const map = buckets.get(rank);
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, { id, count: 1, index });
    }
  }
  const result = [];
  for (const rank of [2, 1, 0]) {
    const items = Array.from(buckets.get(rank).values());
    if (!items.length) continue;
    const total = items.reduce((sum, entry) => sum + entry.count, 0);
    result.push({
      rank,
      key: rank === 2 ? "mvp" : rank === 1 ? "mini" : "normal",
      total,
      items,
    });
  }
  return result;
}
