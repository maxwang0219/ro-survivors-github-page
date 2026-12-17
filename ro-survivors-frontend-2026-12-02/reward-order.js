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
export function autoSalePrice(item, priceOf) {
  if (item.unid || item.safe || item.owner || item.refine || item.cards?.some(Boolean)
      || !Array.isArray(item.affixes)) return 0;
  const skills = item.affixes.filter(a => a?.stat === "skill");
  if (!skills.length || !skills.every(a => a.skill && Number.isFinite(a.value)
      && a.value > 0 && a.value < 0.17 - Number.EPSILON)) return 0;
  const points = priceOf(item);
  return Number.isSafeInteger(points) && points > 0 ? points : 0;
}
