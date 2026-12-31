// The character panel owns the inventory, native sorting, and item interactions.
// This view projects those same item instances into skill groups without writing to the stash.
const ANY = "*";
const BASIC = "basic";
const NONE = "-";
const PAGE_SIZE = 48;
const GROUP_LIMIT = 5;

// Basic attack and named skill bonuses already belong to the skill picker.
const attributes = new Map([
  ["str","STR"], ["agi","AGI"], ["vit","VIT"], ["int","INT"], ["dex","DEX"], ["luk","LUK"],
  ["cd","冷卻縮減"], ["flee","迴避"], ["crit","爆擊"], ["pierce","貫穿機率"],
  ["area","範圍"], ["hp","最大 HP"], ["armor","護甲"], ["spd","移動速度"], ["discovery","尋寶率"],
  ["dmg","傷害"], ["cast","詠唱速度"], ["regen","HP 回復／秒"], ["pickup","拾取範圍"],
  ["exp","經驗值"], ["zeny","金幣"]
]);

export function matchesAttribute(item, attribute) {
  if (!attribute) return true;
  return attributes.has(attribute) && !!item.affixes?.some(affix =>
    affix?.stat === attribute || (attribute === "flee" && affix?.stat === "dodge"));
}

const percentages = new Map(Array.from({length:11}, (_,i)=>[i+10,(i+10)+"%"]));

// Filter the original roll, before refinement or socket bonuses.
export function matchesRoll(item, skill, selected) {
  if (!selected.size) return true;
  if (item.unid || skill === NONE) return false;
  return !!item.affixes?.some(a => {
    const id = a.stat === "basic" ? BASIC : a.stat === "skill" ? a.skill : null;
    return id && includesSkill(skill,id) &&
      selected.has(Math.round(a.value * 1000) / 10);
  });
}
export function matchesAnyAttribute(item, selected) {
  return !selected.size || (!item.unid && [...selected].some(id => matchesAttribute(item,id)));
}

export function skillCatalogue(jobs, lineage, skillsFor, skillInfo, basicName) {
  const catalogue = new Map();
  const mine = new Set(lineage);
  // A shared skill belongs to the player's branch if any of their jobs supplies it.
  const ordered = [...jobs].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));
  for (const job of ordered) {
    for (const id of skillsFor(job.id)) {
      if (id === BASIC || catalogue.has(id)) continue;
      const info = skillInfo(id);
      if (info) catalogue.set(id, { id, ...info, jobId: job.id, job: job.name, own: mine.has(job.id) });
    }
  }
  catalogue.set(BASIC, { id: BASIC, name: basicName, own: false });
  return catalogue;
}

export function itemBonuses(item, rules) {
  const values = new Map();
  function add(id, damage) {
    if (!id || !Number.isFinite(damage)) return;
    values.set(id, (values.get(id) ?? 0) + damage);
  }
  for (const { skill, dmg } of rules.affixes(item)) add(skill, dmg);
  if (item.jewels?.length) {
    const slots = rules.socketCount(item.tier, item.quality);
    for (const key of item.jewels.slice(0, slots)) {
      const gem = key && rules.parseJewel(key);
      if (!gem || (gem.color !== "r" && gem.color !== "y")) continue;
      const skill = gem.what.startsWith("basic-") ? BASIC : gem.what;
      // Yellow jewels modify utility (e.g. area). Include the skill but never
      // add a range or pierce value to its damage badge.
      add(skill, gem.color === "r" ? rules.jewelValue(gem, item) : 0);
    }
  }
  return values;
}

export function indexInventory(items, catalogue, rules, excluded = new Set(), rolls = new Set()) {
  const bonuses = new Map(), buckets = new Map(), boosted = [], plain = [];
  const included = [];
  for (const item of items) {
    const values = itemBonuses(item, rules);
    if (rolls.size) {
      for (const id of values.keys()) if (!matchesRoll(item,id,rolls)) values.delete(id);
      if (!values.size) continue;
    }
    bonuses.set(item, values);
    if (excluded.size && [...values.keys()].some(id => excluded.has(id))) continue;
    included.push(item);
    if (!values.size) { plain.push(item); continue; }
    boosted.push(item);
    for (const id of values.keys()) {
      if (!buckets.has(id)) buckets.set(id, []);
      buckets.get(id).push(item);
    }
  }
  const groups = [];
  for (const [id, info] of catalogue) {
    if (buckets.has(id)) groups.push({ ...info, items: buckets.get(id) });
  }
  // Legacy saves can have skills no longer present in the current job tables.
  for (const [id, list] of buckets) {
    if (!catalogue.has(id)) groups.push({ id, name: String(id), items: list, own: false });
  }
  return { items: included, bonuses, buckets, boosted, plain, groups };
}

function includesSkill(filter,id) {
  return !filter || filter === ANY || (Array.isArray(filter) ? filter.includes(id) : filter === id);
}
function bestBonus(values,filter) {
  if (!Array.isArray(filter)) return values.get(filter);
  return Math.max(0,...filter.map(id=>values.get(id) ?? 0));
}
function filtered(index, filter) {
  if (Array.isArray(filter)) return index.items.filter(item=>filter.some(id=>index.bonuses.get(item).has(id)));
  if (filter === NONE) return index.plain;
  if (filter === ANY) return index.boosted;
  return filter ? index.buckets.get(filter) ?? [] : index.items;
}

// Rank the displayed tenths of a percent before paging. Keep native order for ties.
const badgeUnits = value => Math.round(value * 1000);

export function inventoryPages(index, filter, grouped, plainName) {
  const bySkill = (items, id) => [...items].sort((a, b) =>
    badgeUnits(bestBonus(index.bonuses.get(b),id)) - badgeUnits(bestBonus(index.bonuses.get(a),id)));
  const matchingItems = filtered(index, filter);
  const selectedSkill = filter && filter !== ANY && filter !== NONE;
  const matches = selectedSkill ? bySkill(matchingItems, filter) : matchingItems;
  if (!grouped) {
    const pages = [];
    for (let i = 0; i < matches.length; i += PAGE_SIZE) {
      pages.push([{ items: matches.slice(i, i + PAGE_SIZE) }]);
    }
    return { matches, pages };
  }
  const groups = index.groups
    .filter(group => includesSkill(filter,group.id))
    .map(group => ({ ...group, items: selectedSkill && !Array.isArray(filter) ? matches : bySkill(group.items, group.id) }));
  if ((!filter || filter === NONE) && index.plain.length) groups.push({ id: "", name: plainName, items: index.plain });
  const pages = [];
  let page = [], cells = 0;
  for (const group of groups) {
    for (let offset = 0; offset < group.items.length; offset += PAGE_SIZE) {
      const items = group.items.slice(offset, offset + PAGE_SIZE);
      // Keep a group together unless it exceeds an entire page by itself.
      if (page.length === GROUP_LIMIT || cells + items.length > PAGE_SIZE) {
        pages.push(page);
        page = [];
        cells = 0;
      }
      page.push({ group, items, offset });
      cells += items.length;
    }
  }
  if (page.length) pages.push(page);
  return { matches, pages };
}

function labels(tr) {
  return {
    skill: tr("Habilidad", "Skill", "技能", "Habilidade", "スキル"),
    filter: tr("Filtrar", "Filter", "篩選", "Filtrar", "絞り込み"),
    all: tr("Todas las habilidades", "All skills", "全部技能", "Todas as habilidades", "全スキル"),
    boosted: tr("Con bonificación", "With skill bonuses", "有技能加成", "Com bônus", "スキル強化あり"),
    plain: tr("Sin bonificación de habilidad", "No skill bonuses", "無技能加成", "Sem bônus de habilidade", "スキル強化なし"),
    first: tr("Primera clase", "First jobs", "一轉職業", "Primeira classe", "一次職"),
    second: tr("Segunda clase", "Second jobs", "二轉職業", "Segunda classe", "二次職"),
    mine: tr("Mis habilidades", "My skill set", "我的技能組", "Minhas habilidades", "自分のスキル"),
    other: tr("Otras", "Other", "其他", "Outras", "その他"),
    search: tr("Buscar habilidad", "Search skills", "搜尋技能名稱", "Buscar habilidade", "スキル名を検索"),
    clear: tr("Quitar filtro de habilidad", "Clear skill filter", "清除技能篩選", "Limpar filtro de habilidade", "スキル絞り込みを解除"),
    close: tr("Cerrar", "Close", "收合", "Fechar", "閉じる"),
    empty: tr("Sin resultados", "No matches", "找不到相符的技能", "Sem resultados", "一致するスキルなし"),
    exclude: tr("Excluir habilidad", "Exclude skill", "排除技能", "Excluir habilidade", "除外するスキル"),
    excluded: tr("Excluidas", "Excluded", "已排除", "Excluídas", "除外中"),
    restore: tr("Incluir", "Include", "取消排除", "Incluir", "除外を解除"),
    count: n => n === 1 ? tr("1 objeto", "1 item", "1 件", "1 item", "1個") :
      tr(`${n} objetos`, `${n} items`, `${n} 件`, `${n} itens`, `${n}個`),
    skills: n => n === 1 ? tr("1 habilidad", "1 skill", "1 種技能", "1 habilidade", "1スキル") :
      tr(`${n} habilidades`, `${n} skills`, `${n} 種技能`, `${n} habilidades`, `${n}スキル`),
  };
}

function element(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function icon(src) {
  const img = element("img", "inv-skill-icon");
  img.src = src;
  img.alt = "";
  return img;
}

function action(cls, text, click, label) {
  const button = element("button", cls, text);
  button.type = "button";
  button.onclick = click;
  if (label) button.setAttribute("aria-label", label);
  return button;
}

export function createInventorySkills({ root, translate, catalogue, rules, redraw, weapons, saved={}, allowExclude = false }) {
  const l = labels(translate);
  const multiSkill = root.id === "cp-inv-skills";
  const skillDraft = new Set();
  const applySkills = action("inv-chip active inv-apply-skills","套用",()=>{
    const ids = [...skillDraft];
    choose(ids.length > 1 ? ids : ids[0] || "");
  });
  let filter = saved.skill||"", index, excluding = false,visible=[];
  const excluded = new Set();
  const row = element("div", "inv-sort inv-skill-row");
  const picker = action("inv-chip inv-skill-picker", "", () => menu.hidden || excluding || multiMode ? open() : close(true));
  const clear = action("inv-chip inv-skill-clear", "×", () => choose(""), l.clear);
  const count = element("span", "inv-skill-count");
  count.setAttribute("role", "status");
  const menu = element("div", "inv-skill-menu");
  menu.id = root.id + "-menu";
  menu.hidden = true;
  picker.setAttribute("aria-controls", menu.id);
  picker.setAttribute("aria-expanded", "false");
  const search = element("input", "inv-skill-search");
  search.type = "search";
  search.placeholder = l.search;
  search.autocomplete = "off";
  search.setAttribute("aria-label", l.search);
  const header = element("div", "inv-skill-searchbar");
  header.append(search, action("inv-chip", l.close, () => close(true)));
  if (multiSkill) header.append(applySkills);
  const choices = element("div", "inv-skill-choices");
  const list = element("div", "inv-skill-list");
  menu.append(header, choices, list);
  row.append(element("span", "inv-sort-label", l.filter), picker, clear);
  const exclude = action("inv-chip inv-skill-picker inv-skill-exclude", l.exclude,
    () => excluding && !menu.hidden ? close(true) : open(true));
  const excludedList = element("div", "inv-skill-excluded");
  if (allowExclude) {
    exclude.setAttribute("aria-controls", menu.id);
    exclude.setAttribute("aria-expanded", "false");
    row.append(exclude);
  }
  const selectedAttrs = new Set((saved.attributes ?? [saved.attribute]).filter(k=>attributes.has(k)));
  const selectedRolls = new Set((saved.rolls ?? []).filter(k=>percentages.has(k)));
  let multiMode = false, bagItems = [], draft;
  const attributePicker = action("inv-chip inv-attribute-picker", "全部屬性", () => toggleMenu("attr"));
  const rollPicker = action("inv-chip inv-roll-picker", "技能％", () => toggleMenu("roll"));
  const weaponPicker=action("inv-chip inv-weapon-picker","武器種類",()=>toggleMenu("weapon"));
  const clearWeapon=action("inv-chip inv-weapon-clear","×",()=>applyWeapon("",new Set(),false),"清除武器篩選");
  const jobs=new Map(weapons?.jobs()??[]);
  let weaponJob=jobs.has(saved.weaponJob)?saved.weaponJob:"";
  let weaponTypes=new Set(Array.isArray(saved.weaponTypes)?saved.weaponTypes:[]);
  let weaponActive=!!saved.weaponActive, draftJob="", weaponPool=[];
  function applyWeapon(job,types,active=true){
    weaponActive=active;
    weaponJob=job;
    weaponTypes=new Set(types);
    close(true);
    redraw();
  }
  function listWeapons(){
    const group=element("div","inv-attribute-options inv-weapon-options");
    const apply=action("inv-chip active inv-multi-apply","套用",()=>applyWeapon(draftJob,draft));
    const jobButton=action("inv-chip",(jobs.get(draftJob)||"全部職業")+" ▾",showJobs);
    jobButton.setAttribute("aria-label","切換職業");
    const cancel=action("inv-chip",l.close,()=>close(true));
    function showJobs(){
      choices.replaceChildren(cancel,element("span","","選擇職業"));
      function jobChip(id){
        const b=action("inv-chip",jobs.get(id)||"全部職業",()=>{
          if(id!==draftJob)draft.clear();
          draftJob=id;
          listWeapons();
        });
        b.dataset.weaponJob=id;
        b.classList.toggle("active",id===draftJob);
        b.setAttribute("aria-pressed",String(id===draftJob));
        return b;
      }
      const all=jobChip("");
      all.classList.add("inv-all-jobs");
      list.replaceChildren(all);
      const current=draftJob||weapons.current();
      for(const first of [true,false]){
        const ids=[...jobs.keys()].filter(id=>weapons.firstJobs.has(id)===first);
        if(!ids.length)continue;
        const section=element("details","inv-job-group");
        section.open=ids.includes(current);
        const heading=element("summary","",first?"一轉職業":"二轉職業");
        heading.append(element("small","",ids.length+" 種"));
        const grid=element("div","inv-attribute-options inv-weapon-options");
        for(const id of ids)grid.append(jobChip(id));
        section.append(heading,grid);
        list.append(section);
      }
      list.scrollTop=0;
    }
    function update(){
      for(const b of group.children){
        const type=b.dataset.weaponType;
        const on=type?draft.has(type):!draft.size;
        b.classList.toggle("active",on);
        b.setAttribute("aria-pressed",String(on));
      }
      apply.textContent=draft.size?"套用 ("+draft.size+")":"套用";
    }
    const types=new Set(weapons.catalogue().filter(def=>weapons.fits(draftJob,def)).map(def=>def.wtype||"other"));
    const counts=new Map();
    const pool=weaponPool.filter(item=>matchesAnyAttribute(item,selectedAttrs)&&matchesRoll(item,filter,selectedRolls));
    const candidates=filter?filtered(indexInventory(pool,catalogue,rules),filter):pool;
    for(const item of candidates){
      const type=weapons.type(item);
      if(!type||!weapons.fits(draftJob,weapons.definition(item)))continue;
      counts.set(type,(counts.get(type)||0)+1);
    }
    const total=[...counts.values()].reduce((a,b)=>a+b,0);
    const ordered=[...types].sort((a,b)=>(counts.get(b)||0)-(counts.get(a)||0));
    for(const type of ["",...ordered]){
      const b=action("inv-chip",type?weapons.label(type):"全部武器",()=>{
        if(!type)draft.clear();
        else if(draft.has(type))draft.delete(type);
        else draft.add(type);
        update();
      });
      b.dataset.weaponType=type;
      b.append(element("small","",type?counts.get(type)||0:total));
      group.append(b);
    }
    choices.hidden=false;
    choices.replaceChildren(cancel,jobButton,apply);
    list.replaceChildren(group);
    list.scrollTop=0;
    update();
  }
  const clearAttribute = action("inv-chip inv-attribute-clear", "×", () => reset(selectedAttrs), "清除屬性篩選");
  const clearRoll = action("inv-chip inv-roll-clear", "×", () => reset(selectedRolls), "清除技能百分比");
  if (root.id === "cp-inv-skills") {
    for (const p of [attributePicker,rollPicker,weaponPicker]) {
      p.setAttribute("aria-controls", menu.id);
      p.setAttribute("aria-expanded", "false");
    }
    row.append(attributePicker, clearAttribute, rollPicker, clearRoll);
    if(weapons)row.append(weaponPicker,clearWeapon);
  }
  row.append(count, menu);
  if (allowExclude) row.append(excludedList);

  root.replaceChildren(row);

  function choose(value) {
    if (excluding && !menu.hidden && value) {
      excluded.add(value);
      if (filter === value) filter = "";
    } else {
      filter = value;
    }
    close(true);
    redraw();
  }

  function markSkill(button) {
    const id = button.dataset.skill;
    const selected = id ? skillDraft.has(id) : !skillDraft.size;
    button.classList.toggle("active",selected);
    button.setAttribute("aria-pressed",String(selected));
  }
  function updateSkills() {
    menu.querySelectorAll("button[data-skill]").forEach(markSkill);
    applySkills.textContent = skillDraft.size ? "套用 ("+skillDraft.size+")" : "套用";
  }
  function toggleSkill(id) {
    if (!id || id === ANY || id === NONE) {
      skillDraft.clear();
      if (id) skillDraft.add(id);
    } else {
      skillDraft.delete(ANY);
      skillDraft.delete(NONE);
      if (skillDraft.has(id)) skillDraft.delete(id);
      else skillDraft.add(id);
    }
    updateSkills();
  }
  function option(id, name, n, src) {
    const selected = !excluding && filter === id;
    const btn = action(id === ANY || id === NONE || !id ? "inv-chip" : "inv-skill-option", name, () => multiSkill ? toggleSkill(id) : choose(id));
    btn.dataset.skill = id;
    btn.classList.toggle("active", selected);
    btn.setAttribute("aria-pressed", String(selected));
    if (multiSkill) markSkill(btn);
    if (src) btn.prepend(icon(src));
    btn.append(element("small", "", n));
    return btn;
  }

  const collapsed = new Set();
  const optionCounts = new Map();
  function toggleMenu(mode) {
    if (!menu.hidden && multiMode === mode) close(true);
    else open(false,mode);
  }
  function reset(selection) {
    selection.clear();
    close(true);
    redraw();
  }
  function listAttributes(query) {
    const rolls = multiMode === "roll";
    const options = element("div", "inv-attribute-options");
    const update = () => {
      for (const button of options.children) {
        const active = button.filterId === "" ? !draft.size : draft.has(button.filterId);
        button.classList.toggle("active",active);
        button.setAttribute("aria-pressed",String(active));
      }
      apply.textContent = draft.size ? "套用 ("+draft.size+")" : "套用";
    };
    const apply = action("inv-chip active inv-multi-apply", "套用", () => {
      const selection = rolls ? selectedRolls : selectedAttrs;
      selection.clear();
      for (const id of draft) selection.add(id);
      close(true);
      redraw();
    });
    for (const [id,name] of [["",rolls?"不限％":"全部屬性"], ...(rolls?percentages:attributes)]) {
      if (query && !(name+" "+id).toLowerCase().includes(query.replace("回避","迴避"))) continue;
      const button = action("inv-chip",name,()=>{
        if (!id) draft.clear();
        else if (draft.has(id)) draft.delete(id);
        else draft.add(id);
        update();
      });
      button.filterId = id;
      button.dataset[rolls?"roll":"attribute"] = id;
      button.append(element("small","",optionCounts.get(id)));
      options.append(button);
    }
    choices.hidden = false;
    choices.replaceChildren(element("span","",rolls?"技能原始詞綴 · 任一符合":"屬性複選 · 任一符合"),apply);
    if (rolls) choices.prepend(action("inv-chip",l.close,()=>close(true)));
    update();
    list.replaceChildren(options.childElementCount ? options : element("div","empty-note","找不到相符的屬性"));
    list.scrollTop = 0;
  }
  function listSkills() {
    const query = search.value.trim().toLocaleLowerCase();
    if (multiMode==="weapon") return listWeapons();
    if (multiMode) return listAttributes(query);
    choices.hidden = excluding || !!query;
    const byTier = multiSkill && weapons?.firstJobs;
    const sections = byTier ? new Map([[l.first, []], [l.second, []]]) : new Map();
    const groupsToShow = [...index.groups];
    if (multiSkill) for (const id of skillDraft) {
      if (id !== ANY && id !== NONE && !index.buckets.has(id))
        groupsToShow.push({id,name:id,...catalogue.get(id),items:[]});
    }
    for (const group of groupsToShow) {
      const key = byTier
        ? (!group.jobId ? l.other : byTier.has(group.jobId) ? l.first : l.second)
        : group.own ? l.mine : group.job || l.other;
      if (query && ![group.name, key, group.job, group.own && l.mine || ""].some(s => s?.toLocaleLowerCase().includes(query))) continue;
      if (!sections.has(key)) sections.set(key, []);
      sections.get(key).push(group);
    }
    for (const [key, groups] of sections) if (!groups.length) sections.delete(key);
    list.replaceChildren();
    if (!sections.size) list.append(element("div", "empty-note", l.empty));
    for (const [key, groups] of sections) {
      const section = element("details");
      if (byTier) section.className = "inv-job-group";
      const preferred = byTier && (byTier.has(weapons.current()) ? l.first : l.second);
      section.open = !!query || groups.some(g => multiSkill ? skillDraft.has(g.id) : g.id === filter) ||
        (!collapsed.has(key) && (byTier && sections.has(preferred) ? key === preferred : key === l.mine || !list.childElementCount));
      const summary = element("summary", "", key);
      const unique = new Set(groups.flatMap(g => g.items));
      summary.append(element("small", "", l.count(unique.size)));
      section.append(summary);
      const grids = new Map();
      for (const g of groups) {
        const job = byTier && g.jobId;
        if (!grids.has(job)) {
          if (job) {
            const title = element("div", "inv-skill-heading", g.job);
            if (g.own) title.append(element("span", "inv-skill-own", l.mine));
            section.append(title);
          }
          const options = element("div", "inv-skill-options");
          grids.set(job, options);
          section.append(options);
        }
        grids.get(job).append(option(g.id, g.name, g.items.length, g.icon));
      }
      section.ontoggle = () => {
        if (query || !section.isConnected) return;
        if (section.open) collapsed.delete(key);
        else collapsed.add(key);
      };
      list.append(section);
    }
    list.scrollTop = 0;
  }

  function outside(event) {
    if (!row.contains(event.target)) close();
  }

  function close(focus = false) {
    menu.hidden = true;
    picker.setAttribute("aria-expanded", "false");
    attributePicker.setAttribute("aria-expanded", "false");
    weaponPicker.setAttribute("aria-expanded","false");
    rollPicker.setAttribute("aria-expanded", "false");
    exclude.setAttribute("aria-expanded", "false");
    exclude.classList.remove("active");
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("focusin", outside, true);
    if (focus) (multiMode==="weapon"?weaponPicker:multiMode === "roll" ? rollPicker : multiMode ? attributePicker : excluding ? exclude : picker).focus({ preventScroll: true });
  }

  function open(excludeMode = false, mode = false) {
    multiMode = mode;
    if(mode==="weapon"){
      draftJob=weaponActive?weaponJob:(jobs.has(weapons.current())?weapons.current():"");
      draft=new Set(weaponTypes);
    }else if (mode) {
      const rolls = mode === "roll";
      draft = new Set(rolls ? selectedRolls : selectedAttrs);
      const pool = bagItems.filter(item => rolls ? matchesAnyAttribute(item,selectedAttrs) : matchesRoll(item,filter,selectedRolls));
      const candidates = filter ? filtered(indexInventory(pool,catalogue,rules),filter) : pool;
      optionCounts.set("",candidates.length);
      for (const id of (rolls ? percentages : attributes).keys()) {
        const single = new Set([id]);
        optionCounts.set(id,candidates.filter(item => rolls ? matchesRoll(item,filter,single) : matchesAnyAttribute(item,single)).length);
      }
    }
    header.hidden = mode === "roll" || mode==="weapon";
    weaponPicker.setAttribute("aria-expanded",String(mode==="weapon"));
    applySkills.hidden = !!mode;
    if (multiSkill && !mode) {
      skillDraft.clear();
      for (const id of Array.isArray(filter) ? filter : [filter]) if (id) skillDraft.add(id);
      updateSkills();
    }
    excluding = excludeMode;
    search.value = "";
    menu.hidden = false;
    picker.setAttribute("aria-expanded", String(!excluding && !multiMode));
    attributePicker.setAttribute("aria-expanded", String(mode === "attr"));
    rollPicker.setAttribute("aria-expanded",String(mode === "roll"));
    exclude.setAttribute("aria-expanded", String(excluding));
    exclude.classList.toggle("active", excluding);
    search.placeholder = multiMode ? "搜尋屬性" : excluding ? l.exclude : l.search;
    search.setAttribute("aria-label", search.placeholder);
    choices.replaceChildren(option("", l.all, index.items.length), option(ANY, l.boosted, index.boosted.length),
      option(NONE, l.plain, index.plain.length));
    listSkills();
    const selected = list.querySelector(".inv-skill-option.active, [data-attribute].active, [data-roll].active");
    if (selected) {
      const bottom = selected.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom;
      if (bottom > 0) list.scrollTop = bottom + 4;
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    if (!header.hidden && matchMedia("(pointer:fine)").matches) search.focus({ preventScroll: true });
    menu.scrollIntoView({ block: "nearest" });
  }

  search.oninput = listSkills;
  row.onkeydown = event => {
    if (menu.hidden || event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.target === search && ["Enter", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      const first = list.querySelector("details[open] button, [data-attribute]:enabled");
      if (event.key === "Enter") first?.click();
      else first?.focus();
    }
  };

  function refresh(items, hidden = false) {
    close();
    root.hidden = hidden;
    index = indexInventory(items, catalogue, rules, excluded, selectedRolls);
    const matches = filtered(index, filter);
    const info = catalogue.get(filter);
    picker.textContent = Array.isArray(filter) ? "技能 ×"+filter.length : filter === NONE ? l.plain : filter === ANY ? l.boosted : info?.name || filter || l.all;
    if (info?.icon) picker.prepend(icon(info.icon));
    picker.classList.toggle("active", !!filter);
    clear.hidden = !filter;
    count.textContent = filter ? l.count(matches.length + " / " + index.items.length) :
      l.skills(index.groups.length) + " · " + l.count(index.items.length);
    if (allowExclude) {
      excludedList.replaceChildren();
      if (excluded.size) excludedList.append(l.excluded);
      for (const id of excluded) {
        const name = catalogue.get(id)?.name ?? id;
        excludedList.append(action("inv-chip", name + " ×", () => {
          excluded.delete(id);
          redraw();
          exclude.focus({ preventScroll: true });
        }, l.restore + " " + name));
      }
    }
    return matches;
  }

  function renderBag({ items, weaponMode=false, grouped, grid, pager, scope, cell, afterRender }) {
    weaponPicker.hidden=!weaponMode;
    clearWeapon.hidden=!weaponMode||!weaponActive;
    weaponPicker.classList.toggle("active",weaponActive);
    weaponPicker.textContent=weaponActive?[(jobs.get(weaponJob)||""),weaponTypes.size===1?weapons.label([...weaponTypes][0]):weaponTypes.size?"武器 ×"+weaponTypes.size:"全部武器"].filter(Boolean).join(" · "):"武器種類";
    if(weaponMode)weaponPool=items;
    if(weapons&&weaponMode&&weaponActive)items=items.filter(item=>{
      const type=weapons.type(item);
      return type&&(!weaponTypes.size||weaponTypes.has(type))&&weapons.fits(weaponJob,weapons.definition(item));
    });
    bagItems = items;
    attributePicker.textContent = selectedAttrs.size>1 ? "屬性 ×"+selectedAttrs.size : attributes.get([...selectedAttrs][0]) || "全部屬性";
    rollPicker.textContent = selectedRolls.size>2 ? "技能％ ×"+selectedRolls.size : [...selectedRolls].sort((a,b)=>a-b).map(n=>n+"%").join("、") || "技能％";
    attributePicker.classList.toggle("active", !!selectedAttrs.size);
    rollPicker.classList.toggle("active", !!selectedRolls.size);
    clearAttribute.hidden = !selectedAttrs.size;
    clearRoll.hidden = !selectedRolls.size;
    refresh(items.filter(item=>matchesAnyAttribute(item,selectedAttrs)));
    const { pages, matches } = inventoryPages(index, filter, grouped, l.plain);
    visible=matches;
    grid.classList.toggle("inv-grouped", grouped);
    pager.showPages(pages.length, scope, page => {
      grid.replaceChildren();
      for (const { group, items: entries, offset } of pages[page] ?? []) {
        let target = grid;
        if (group) {
          const section = element("section", "inv-skill-section");
          section.dataset.skill = group.id;
          const title = element("div", "inv-skill-heading", group.name);
          if (group.icon) title.prepend(icon(group.icon));
          const quantity = group.items.length > entries.length
            ? (offset + 1) + "–" + (offset + entries.length) + " / " + group.items.length
            : group.items.length;
          title.append(element("small", "", l.count(quantity)));
          if (group.own || group.job) {
            title.append(element("span", group.own ? "inv-skill-own" : "inv-skill-job", group.own ? l.mine : group.job));
          }
          target = element("div", "item-grid");
          section.append(title, target);
          grid.append(section);
        }
        target.innerHTML = entries.map(item => {
          const value = bestBonus(index.bonuses.get(item),group?.id || filter);
          const badge = value > 0 ? "+" + badgeUnits(value) / 10 + "%" : "";
          return cell(item, badge);
        }).join("");
      }
      afterRender();
    });
  }

  return {
    refresh, renderBag, close, sortLabel: l.skill,
    resetFilter() { filter = ""; },
    hide() { close(); root.hidden = true; },
    isExcluded(item) {
      if (!excluded.size) return false;
      const bonuses = index.bonuses.get(item) ?? itemBonuses(item, rules);
      return [...bonuses.keys()].some(id => excluded.has(id));
    },
    matches(item) {
      if (!filter) return true;
      const bonuses = index.bonuses.get(item) ?? itemBonuses(item, rules);
      return filter === NONE ? !bonuses.size : filter === ANY ? !!bonuses.size : Array.isArray(filter) ? filter.some(id=>bonuses.has(id)) : bonuses.has(filter);
    },
    get visible(){return visible},
    get preferences(){return {weaponActive,weaponJob,weaponTypes:[...weaponTypes],skill:filter,attributes:[...selectedAttrs],rolls:[...selectedRolls]}},
    get active() { return !!filter; },
    get scope() { return [weaponActive,weaponJob,[...weaponTypes],filter, [...selectedAttrs], [...selectedRolls], ...excluded].join("/"); },
  };
}
