// Group the filtered backpack view only. Preserve the original save order.
export function skillOrder(items, skillName, byScore) {
  const groups = new Map();
  const names = new Map();
  for (const item of items) {
    const affixes = item.affixes ?? [];
    const affix = affixes.find(a => a?.stat === "skill" && a.skill)
      ?? affixes.find(a => a?.stat === "basic");
    const id = affix?.stat === "basic" ? "basic" : affix?.skill;
    if (id && !names.has(id)) names.set(id, skillName(id) || id);
    groups.set(item.uid, {
      id, name: names.get(id), rank: !id ? 2 : id === "basic" ? 1 : 0,
      value: Number(affix?.value) || 0,
    });
  }
  const collator = new Intl.Collator(undefined, { numeric: true });
  items.sort((a,b) => {
    const left = groups.get(a.uid), right = groups.get(b.uid);
    return left.rank - right.rank || (left.id !== right.id &&
      (collator.compare(left.name, right.name) || collator.compare(left.id, right.id)))
      || right.value - left.value || byScore(a,b);
  });
  return groups;
}

// Repeat the heading on a new page even if a group spans several pages.
export function showSkillGroups(grid, groups, noSkill) {
  let last;
  for (const cell of grid.querySelectorAll(".item-cell[data-uid]")) {
    const group = groups.get(cell.dataset.uid);
    if (!group || (last && last.id === group.id)) continue;
    const heading = document.createElement("div");
    heading.className = "inv-sort-label";
    heading.style.cssText = "grid-column:1/-1;flex-basis:100%;padding:4px 2px;text-align:left";
    heading.textContent = group.name || noSkill;
    cell.before(heading);
    last = group;
  }
}
