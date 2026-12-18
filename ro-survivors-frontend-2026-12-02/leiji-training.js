// Solo sessions live only for the lifetime of the current page.
export function configure({id, stages, skills, fixed, max, basic, osirisEquipped, reviveCost, revives, balance, start}) {
  if (document.querySelector('#leiji-plan')) return;
  const key = 'leiji.plan.v1.' + id;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  const dialog = document.createElement('dialog');
  dialog.className = 'pt-modal';
  dialog.id = 'leiji-plan';
  dialog.innerHTML = `
    <header><strong>◆ 雷基 · 自動練功</strong><button class="inv-chip" data-close>取消</button></header>
    <section>
      <div class="lj-row"><label>單人關卡<select></select></label>
      <label>連打場數<input type="number" inputmode="numeric" min="1" max="99" required></label></div>
      <small data-osiris></small>
      <label class="lj-awake lj-revive"><input type="checkbox">免費復活用完後，自動使用卡普拉點數</label><small data-revive></small>
      <h4>技能模組 <span></span></h4>
      <div class="pt-wrap" data-skills></div>
      <small>★ 為開場技能。指定技能未出現時會消耗本局「全部重抽」，用完後依現有選項挑選。</small>
      <h4>技能格滿後優先強化</h4><div class="pt-wrap" data-focus></div>
      <h4>Lv.20 神祇</h4><div class="pt-wrap" data-deity></div>
      <small>依本局實際選項挑選。指定神祇技能尚未習得時，優先選已強化最多的可用技能。</small>
      <h4>自動拾取寶箱</h4><div class="pt-wrap" data-chest></div>
      <small>本局金幣足夠時自動開箱，保留已裝備的不同道具。</small>
      <label class="lj-awake"><input type="checkbox">練功時保持螢幕亮起</label><small data-power>僅限前景使用，會增加耗電。若系統拒絕，停止鍵下方會提示。</small>
      <p>每場立即升級，請保持遊戲在前景。勝敗都算一場。按「停止」可接手本局並取消連打。</p>
    </section>
    <footer><button class="inv-chip active">下一步 · 設定難度</button></footer>`;
  const get = selector => dialog.querySelector(selector);
  const stage = get('select'), rounds = get('input[type=number]');
  const revive=get('.lj-revive input');
  get('[data-osiris]').textContent=osirisEquipped
    ? '已裝備俄塞里斯卡片 · 優先使用卡片及其他免費復活。'
    : '未裝備俄塞里斯卡片 · 其他免費復活仍優先使用。';
  revive.checked=saved.autoRevive!==false;
  const fmt=n=>n.toLocaleString("zh-TW");
  get('[data-revive]').textContent=(revives
    ? '每場可付費復活 '+revives+' 次，目前每次 '+fmt(reviveCost)+' 點，餘額 '+fmt(balance)+' 點。費用隨等級調整。'
    : '復活特權尚未啟用，目前無法付費復活。')+'次數用完或點數不足時，死亡後結算並依場數續打。';
  const awake=get('.lj-awake:not(.lj-revive) input');
  awake.disabled=!navigator.wakeLock?.request;
  awake.checked=!awake.disabled && saved.awake===true;
  if (awake.disabled) get('[data-power]').textContent='此瀏覽器不支援保持亮屏，請留意自動鎖定。';
  for (const item of stages) stage.add(new Option(item.name,item.id));
  if (stages.some(x=>x.id===saved.stage)) stage.value=saved.stage;
  rounds.value = saved.rounds || 1;
  const chosen = new Set(fixed);
  for (const item of skills) if (chosen.size < max && Array.isArray(saved.skills) && saved.skills.includes(item.id)) chosen.add(item.id);
  const order = Array.isArray(saved.skills) ? saved.skills : [];
  const plan = {skills:[...chosen].sort((a,b)=>order.indexOf(a)-order.indexOf(b)),
    focus:saved.focus, deity:saved.deity, chest:saved.chest};
  function chip(group, text, active, disabled, click) {
    const button = document.createElement('button');
    button.textContent=text;
    button.className='inv-chip'+(active?' active':'');
    button.setAttribute('aria-pressed',String(active));
    button.disabled=disabled;
    button.onclick=click;
    group.append(button);
  }
  function options(field, list) {
    const group=get('[data-'+field+']');
    group.replaceChildren();
    if (!list.some(x=>x.id===plan[field])) plan[field]=list[0].id;
    for (const x of list) chip(group,x.name,x.id===plan[field],false,()=>{
      plan[field]=x.id;
      options(field,list);
    });
  }
  function render() {
    const group=get('[data-skills]');
    group.replaceChildren();
    get('h4 span').textContent=plan.skills.length+' / '+max;
    for (const x of skills) {
      const i=plan.skills.indexOf(x.id), lock=fixed.includes(x.id);
      chip(group,(lock?'★ ':i<0?'':(i+1)+' ')+x.name,i>=0,lock || (i<0 && plan.skills.length>=max),()=>{
        if (i<0) plan.skills.push(x.id);
        else plan.skills.splice(i,1);
        render();
      });
    }
    const auto={id:'',name:'自動'};
    const selected=skills.filter(x=>plan.skills.includes(x.id));
    options('focus',[auto,...selected]);
    options('deity',[auto,...(basic?[basic]:[]),...skills.filter(x=>x.deity && (plan.skills.length<max || selected.includes(x)))]);
  }
  render();
  options('chest',[{id:'quality',name:'品質優先'},{id:'refine',name:'精煉優先'},{id:'slot',name:'補空位優先'}]);
  get('[data-close]').onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  get('footer button').onclick=()=>{
    if (!rounds.reportValidity()) return;
    Object.assign(plan,{autoRevive:revive.checked,awake:awake.checked,rounds:rounds.valueAsNumber,stage:stage.value});
    try { localStorage.setItem(key,JSON.stringify(plan)); } catch {}
    dialog.close();
    start(plan);
  };
  document.body.append(dialog);
  dialog.showModal();
}

export function pick(game, cards) {
  const plan=game.training.plan;
  const full=game.slots.length>=game.maxSkills;
  // Use the same finite reroll pool as the manual "reroll deck" action.
  const targets = full ? (game.slots.includes(plan.focus) ? [plan.focus] : [])
    : game.freshChoices().map(c=>c.id).filter(id=>plan.skills.includes(id) ||
        (id===plan.deity && game.level<=20 && plan.skills.length<game.maxSkills));
  while (targets.length && game.perksLeft.reroll>0 && !cards.some(c=>targets.includes(c.id))) {
    const next=game.rerollDeck(cards);
    if (!next?.length) break;
    cards=next;
  }
  if (full && plan.focus) {
    const focus=cards.find(c=>c.id===plan.focus);
    if (focus) {
      if (game.perksLeft.focus>0 && !game.focused.has(focus.id)) game.focusCard(focus);
      return focus;
    }
  }
  const wanted = plan.skills.slice();
  if (!full && targets.includes(plan.deity) && game.level<=20 &&
      (wanted.includes(plan.deity) || wanted.length<game.maxSkills)) wanted.unshift(plan.deity);
  if (!full) {
    for (const id of wanted) {
      const card=cards.find(c=>c.id===id && c.isNew);
      if (card) return card;
    }
  }
  const upgrade=cards.filter(c=>!c.isNew && c.id!=='potion');
  const missing=targets.length>0;
  if (!full && !missing) {
    const extra=cards.find(c=>c.isNew);
    if (extra) return extra;
  }
  for (const id of wanted) {
    const card=upgrade.find(c=>c.id===id);
    if (card) return card;
  }
  return upgrade[0] || cards.find(c=>c.id!=='potion') || cards[0];
}

export function chest(game, choices) {
  const mode=game.training.plan.chest;
  const score=x=> (mode==='refine' && x.refine>0 || mode==='slot' && !game.runItems.slots.has(x.slot) ? 10000 : 0)
      + (x.quality||0)*100+(x.refine||0);
  return choices.filter(x=>{
    const current=game.runItems.slots.get(x.slot);
    return !current || current.item===x.item;
  }).sort((a,b)=>score(b)-score(a))[0] || null;
}

export function move(game) {
  const p=game.player;
  let nearest=Infinity, dx=0, dy=0;
  for (const item of game.pickups) {
    if (item.dead || item.magnet || !(item.kind.startsWith('gem') || item.kind==='zeny' ||
        (item.kind==='meat' && game.hp<game.stats.maxHp*.7))) continue;
    const x=item.x-p.x,y=item.y-p.y,dist=x*x+y*y;
    if (dist<nearest) { nearest=dist; dx=x; dy=y; }
  }
  const length=Math.hypot(dx,dy);
  if (length) { dx/=length; dy/=length; }
  else { dx=Math.cos(game.time*.6); dy=Math.sin(game.time*.6); }
  for (const enemy of game.enemies) {
    if (enemy.dead) continue;
    const x=p.x-enemy.x,y=p.y-enemy.y,r=x*x+y*y;
    if (r>0 && r<10000) { dx+=x*86/r; dy+=y*86/r; }
  }
  const norm=Math.hypot(dx,dy)||1;
  return [dx/norm,dy/norm];
}

function keepScreenOn(button) {
  let active=true, lock, pending=false;
  const mark=on=>button.dataset.awake=on?'on':'off';
  const release=()=>{
    const old=lock;
    lock=null;
    mark(false);
    if (old) old.release().catch(()=>{});
  };
  async function refresh() {
    if (document.hidden || !active) return release();
    if (pending || lock) return;
    pending=true;
    try {
      const current=await navigator.wakeLock.request('screen');
      if (!active || document.hidden) { await current.release(); return; }
      lock=current;
      mark(!current.released);
      current.addEventListener('release',()=>{
        if (current===lock) { lock=null; mark(false); }
      },{once:true});
    } catch { mark(false); }
    finally { pending=false; }
  }
  document.addEventListener('visibilitychange',refresh);
  refresh();
  return ()=>{
    active=false;
    document.removeEventListener('visibilitychange',refresh);
    release();
  };
}

export function attach(game,session) {
  const button=document.createElement('button');
  button.id='leiji-stop';
  button.textContent='練功 '+session.round+'/'+session.plan.rounds+' · 停止';
  button.onpointerdown=e=>e.stopPropagation();
  button.onclick=()=>stop(game);
  document.body.append(button);
  game.training={...session,button,releaseScreen:session.plan.awake?keepScreenOn(button):null};
}

export function stop(game) {
  const session=game?.training;
  if (!session) return;
  clearInterval(session.timer);
  session.releaseScreen?.();
  session.button.remove();
  delete game.training;
}

export function finish(game,next) {
  const session=game.training;
  if (!session || session.timer) return;
  if (session.round>=session.plan.rounds) return stop(game);
  let remaining=5;
  function show() {
    session.button.textContent=remaining+' 秒後開始第 '+(session.round+1)+' 場 · 停止';
  }
  show();
  session.timer=setInterval(()=>{
    if (document.hidden) return;
    if (--remaining>0) return show();
    stop(game);
    next({id:session.id,plan:session.plan,difficulty:session.difficulty,round:session.round+1});
  },1000);
}
