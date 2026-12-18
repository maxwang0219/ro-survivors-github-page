// Durations are active wall time in ms. Never persist a running clock.
export function duration(ms) {
  const sec=Math.floor(ms/1000);
  return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60]
    .map(v=>String(v).padStart(2,'0')).join(':');
}
function cleanTiming(value) {
  const {total=0,current=0,count=0}=value||{};
  if(!Number.isFinite(total)||!Number.isFinite(current)||total<0||current<0||
     !Number.isInteger(count)||count<0||count>200) return {total:0,current:0,count:0};
  return {total,current,count};
}
export function timeText(timing) {
  const {total,current,count}=timing;
  return '平均每場 '+(count?duration(total/count):'--:--:--')+' · 總掛機 '+duration(total+current);
}
function clock(game,initial,button) {
  const timing=cleanTiming(initial);
  const display=document.createElement('div');
  display.id='leiji-time';
  document.body.append(display);
  let last=performance.now(),running=false;
  function sample(){
    const now=performance.now();
    if(running) timing.current+=Math.max(0,now-last);
    last=now;
    running=!document.hidden && game.state!=='paused' && game.state!=='over';
    const text=timeText(timing).replace(' · ','\n');
    if(display.textContent!==text)display.textContent=text;
  }
  function draw(){
    sample();
    if(button.getBoundingClientRect) display.style.top=(button.getBoundingClientRect().bottom+3)+'px';
  }
  draw();
  const timer=setInterval(draw,250);
  document.addEventListener('visibilitychange',sample);
  return {sample,timing,dispose(){
    clearInterval(timer);
    document.removeEventListener('visibilitychange',sample);
    display.remove();
  }};
}
function resultKey(id){return 'leiji.lastTime.v1.'+id}
const gearLabels={weapon:'武器',head:'頭部',armor:'護甲',shield:'盾牌／副手',garment:'披肩',shoes:'鞋子',acc:'飾品'};
function cleanGear(data){
  return Object.fromEntries(Object.keys(gearLabels).map(key=>{
    const n=data?.[key];
    return [key,Number.isSafeInteger(n)&&n>0?n:0];
  }));
}
export function countKept(session,loot,received,slotFor){
  const counts=cleanGear(session.kept);
  // Only the settlement receipt contains items actually added to the bag.
  for(const index of received?.keys()??[]){
    const item=loot?.[index];
    if(!item)continue;
    const slot=slotFor(item.id);
    const key=['head_top','head_mid','head_low'].includes(slot)?'head':slot;
    if(Object.hasOwn(counts,key))counts[key]++;
  }
  session.kept=counts;
  session.keptFrom??=session.round;
}
function keptText(session){
  const sum=Object.values(session.kept).reduce((n,v)=>n+v,0);
  const start=session.keptFrom>1?'（第 '+session.keptFrom+' 場起）':'';
  const parts=Object.entries(gearLabels).map(([k,v])=>v+'\u00a0'+session.kept[k]);
  return ['保留裝備共 '+sum+' 件'+start,parts.slice(0,3).join(' · '),parts.slice(3).join(' · ')].join('\n');
}
function recordRound(session) {
  const tracker=session.clock;
  if(!tracker)return;
  tracker.sample();
  tracker.dispose();
  delete session.clock;
  const t=session.timing;
  t.total+=t.current;
  t.current=0;
  t.count++;
  const final=session.round>=session.plan.rounds;
  const text=(final?'練功完成':'練功進度')+' '+session.round+'／'+session.plan.rounds+' 場'+
    (t.count<session.round?'（從接續後計時）':'')+'\n'+timeText(t)+(final?'\n'+keptText(session):'');
  const stats=document.getElementById('go-stats');
  if(stats){
    const banner=document.createElement('div');
    banner.className='pt-banner lj-total';
    banner.textContent=text;
    stats.prepend(banner);
  }
  if(final)try{localStorage.setItem(resultKey(session.id),text)}catch{}
}
// Only save serializable run data, never UI elements, wake locks or timers.
export function checkpoint(session) {
  if (!session) return undefined;
  const {id,round,plan,difficulty}=session;
  session.clock?.sample();
  return {version:1,id,round,plan,difficulty,...(session.kept?{kept:cleanGear(session.kept),keptFrom:Number.isInteger(session.keptFrom)&&session.keptFrom>=1&&session.keptFrom<=round?session.keptFrom:1}:{}),...(session.timing?{timing:cleanTiming(session.timing)}:{})};
}

export function readTraining(id,save) {
  const data=save?.leiji;
  const plan=data?.plan;
  if(data?.version!==1 || data.id!==id || !plan || !plan.stage || plan.stage!==save.stage ||
    !Number.isInteger(data.round) || !Number.isInteger(plan.rounds) || data.round<1 ||
    data.round>plan.rounds || plan.rounds>200 || !Array.isArray(plan.skills) ||
    !Array.isArray(plan.targets) || !data.difficulty) return null;
  return checkpoint(data);
}

export function resumeMenu(session,stage,time,resume,settle) {
  if(document.querySelector('#leiji-resume')) return;
  const dialog=document.createElement('dialog');
  dialog.className='pt-modal';
  dialog.id='leiji-resume';
  const {round,plan}=session;
  const between=time==null;
  dialog.innerHTML=`
    <header><strong>◆ 雷基 · 練功進度</strong><button class="inv-chip" data-close>返回城內</button></header>
    <section><strong></strong><small data-time></small><p></p>
      <button class="inv-chip active" data-continue>繼續自動練功（${round}／${plan.rounds}）</button>
      <button class="inv-chip" data-reset>重新設定練功</button>
      <button class="inv-chip" data-end>結束本次練功</button>
    </section>`;
  const get=selector=>dialog.querySelector(selector);
  get('[data-time]').textContent=session.timing?timeText(session.timing):'接續後開始計時';
  get('section strong').textContent=stage+' · 已完成 '+(round-1)+' 場';
  get('p').textContent=between?'上一場已結算，接著開始第 '+round+' 場。':
    '第 '+round+' 場已進行 '+Math.floor(time/60)+' 分 '+Math.floor(time%60)+' 秒。';
  const close=()=>{dialog.close();dialog.remove()};
  get('[data-close]').onclick=close;
  get('[data-continue]').onclick=()=>{close();resume()};
  function confirm(reset){
    get('p').textContent=(between?'已完成的場次不會重複結算。':'將結算目前關卡，領取已取得的經驗及戰利品。')+
      (reset?'重新設定後會從第 1 場開始。':'剩餘連打場數將取消。');
    get('[data-end]').hidden=true;
    get('[data-end]').style.display='none';
    const yes=get('[data-continue]'),no=get('[data-reset]');
    yes.textContent=reset?'確認重新設定':'確認結束練功';
    yes.onclick=()=>{close();settle(reset)};
    no.textContent='取消';
    no.onclick=()=>{close();resumeMenu(session,stage,time,resume,settle)};
    no.focus();
  }
  get('[data-reset]').onclick=()=>confirm(true);
  get('[data-end]').onclick=()=>confirm(false);
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}


export function configure({id, stages, chestGroups, skills, fixed, max, basic, osirisEquipped, reviveCost, revives, balance, start}) {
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
      <div class="lj-total" data-last hidden></div><label>單人關卡<select></select></label>
      <h4>連續練功</h4><div data-rounds role="group" aria-label="連打場數"></div>
      <small data-osiris></small>
      <label class="lj-awake lj-revive"><input type="checkbox">免費復活用完後，自動使用卡普拉點數</label><small data-revive></small>
      <h4>技能模組 <span></span></h4>
      <div class="pt-wrap" data-skills></div>
      <small>★ 為開場技能。指定技能未出現時會消耗本局「全部重抽」，用完後依現有選項挑選。</small>
      <h4>技能格滿後優先強化</h4><div class="pt-wrap" data-focus></div>
      <h4>Lv.20 神祇</h4><div class="pt-wrap" data-deity></div>
      <small>依本局實際選項挑選。指定神祇技能尚未習得時，優先選已強化最多的可用技能。</small>
      <h4>寶箱優先道具</h4><small>點開分類，每欄可指定一件，依選取順序優先拿取或精煉。再次點選可取消。</small><div data-targets></div><small>未命中時先單次重抽相同欄位，再全部重抽。重抽次數與技能共用。</small><div class="pt-wrap" data-selected></div><div class="pt-wrap" data-chest></div>
      <small>本局金幣足夠時自動開箱，保留已裝備的不同道具。</small>
      <label class="lj-awake"><input type="checkbox">練功時保持螢幕亮起</label><small data-power>僅限前景使用，會增加耗電。若系統拒絕，停止鍵下方會提示。</small>
      <p>每場立即升級，請保持遊戲在前景。勝敗都算一場。按「停止」可接手本局並取消連打。</p>
    </section>
    <footer><button class="inv-chip active">下一步 · 設定難度</button></footer>`;
  const get = selector => dialog.querySelector(selector);
  try {
    const last=localStorage.getItem(resultKey(id));
    if(last){
      const previous=get('[data-last]');
      previous.hidden=false;
      previous.textContent='上次'+last;
    }
  } catch {}
  const stage = get('select');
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
  const chosen = new Set(fixed);
  for (const item of skills) if (chosen.size < max && Array.isArray(saved.skills) && saved.skills.includes(item.id)) chosen.add(item.id);
  const order = Array.isArray(saved.skills) ? saved.skills : [];
  const plan = {rounds:saved.rounds,skills:[...chosen].sort((a,b)=>order.indexOf(a)-order.indexOf(b)),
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
  options('rounds',[10,50,75,100,150,200].map(id=>({id,name:id+' 場'})));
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
  const targets=get('[data-targets]');
  const catalog=chestGroups.flatMap(g=>g.items);
  // The Chinese translation uses the same label for area and reach.
  for (const x of catalog) {
    if (x.id==='p_reach') x.name='範圍藥水（射程）';
    if (x.id==='p_area') x.name='範圍藥水（作用範圍）';
    if (x.id==='b_reach') x.name='範圍祝福（射程）';
    if (x.id==='b_area') x.name='範圍祝福（作用範圍）';
  }
  plan.targets=[];
  for (const id of Array.isArray(saved.targets)?saved.targets:[]) {
    const item=catalog.find(x=>x.id===id);
    if (item && !plan.targets.some(t=>t.slot===item.slot)) plan.targets.push(item);
  }
  const entries=chestGroups.filter(g=>g.items.length).map(group=>{
    const details=document.createElement('details');
    const title=document.createElement('summary');
    const row=document.createElement('div');
    row.className='pt-wrap';
    details.append(title,row);
    targets.append(details);
    return {group,title,row};
  });
  function drawTargets() {
    const summary=get('[data-selected]');
    summary.replaceChildren();
    if (!plan.targets.length) summary.textContent='未指定道具，沿用下方選取方式。';
    else {
      summary.textContent='未抽到指定道具時隨機選取。';
      chip(summary,'清除全部',false,false,()=>{plan.targets=[];drawTargets()});
    }
    get('[data-chest]').hidden=!!plan.targets.length;
    get('[data-chest]').style.display=plan.targets.length?'none':'';
    for(const {group,title,row} of entries){
      const index=plan.targets.findIndex(x=>x.slot===group.id);
      const active=plan.targets[index];
      title.textContent=group.name+' · '+(active?(index+1)+' '+active.name:'未指定');
      row.replaceChildren();
      for(const item of group.items){
        chip(row,item.name,item===active,false,()=>{
          if (item===active) plan.targets.splice(index,1);
          else if (index>=0) plan.targets[index]=item;
          else plan.targets.push(item);
          drawTargets();
        });
      }
    }
  }
  drawTargets();
  options('chest',[{id:'quality',name:'品質優先'},{id:'refine',name:'精煉優先'},{id:'slot',name:'補空位優先'}]);
  get('[data-close]').onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  get('footer button').onclick=()=>{
    Object.assign(plan,{autoRevive:revive.checked,awake:awake.checked,stage:stage.value});
    try { localStorage.setItem(key,JSON.stringify({...plan,targets:plan.targets.map(x=>x.id)})); } catch {}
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
  const targets=game.training.plan.targets;
  if (targets?.length) {
    const opts=game.chestOpts();
    const learned=game.deityLearned();
    // An occupied slot can only refine its own item. Never chase a blocked roll.
    const possible=targets.filter(t=>game.runItems.slotItems(t.slot,learned,opts).includes(t.id));
    const safe=x=>!game.runItems.slots.has(x.slot) || game.runItems.slots.get(x.slot).item===x.item;
    let hand=choices.slice();
    const perks=game.perksLeft;
    while(hand.length){
      for (const t of possible) {
        const hit=hand.find(x=>x.item===t.id && safe(x));
        if(hit) return hit;
      }
      if(!possible.length) break;
      let changed=false;
      if(perks.reroll_card>0){
        for(const t of possible){
          const index=hand.findIndex(x=>x.slot===t.slot && game.canRerollChestCard(x));
          if(index<0) continue;
          const next=game.rerollChestCard(hand[index]);
          if(next){hand[index]=next;changed=true;break}
        }
      }
      if(changed) continue;
      if(!(perks.reroll>0)) break;
      const next=game.rerollChest(hand);
      if(!next?.length) break;
      hand=next;
    }
    const pool=hand.filter(safe);
    return pool[Math.floor(Math.random()*pool.length)] || null;
  }
  const mode=game.training.plan.chest;
  const score=x=> (mode==='refine' && x.refine>0 || mode==='slot' && !game.runItems.slots.has(x.slot) ? 10000 : 0)
      + (x.quality||0)*100+(x.refine||0);
  return choices.filter(x=>{
    const current=game.runItems.slots.get(x.slot);
    return !current || current.item===x.item;
  }).sort((a,b)=>score(b)-score(a))[0] || null;
}

// Use simulation time so steering and recovery behave alike at all playback speeds.
const navigation=new WeakMap();
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function reachable(game,x,y) {
  const b=game.bounds,p=game.player;
  return (!b || (x>=b.x0 && x<=b.x1 && y>=b.y0 && y<=b.y1)) &&
    (!game.walk || game.walk.lineClear(p.x,p.y,x,y));
}
function scout(game,nav,now) {
  const p=game.player;
  let best=Infinity,goal=null;
  for (const item of game.pickups) {
    if (item.dead || item.magnet || nav.skip.get(item)>now) continue;
    const heal=item.kind==='meat' && game.hp<game.stats.maxHp*.7;
    if (!heal && !item.kind.startsWith('gem') && item.kind!=='zeny') continue;
    const d=distance(p,item);
    if (d<6 || d>650) continue;
    const score=d*(heal ? .28:item.kind==='zeny' ? .92:.8)*(item===nav.goal ? .6:1);
    if (score<best) {best=score;goal=item}
  }
  nav.near=[];
  for (const e of game.enemies) {
    if (e.dead || e.removed) continue;
    const d=distance(p,e);
    if (d<220) nav.near.push(e);
    if (d>880 || nav.skip.get(e)>now) continue;
    const score=(Math.max(125,d)*1.15+55)*(e===nav.goal ? .65:1);
    if (score<best) {best=score;goal=e}
  }
  if (nav.near.length>12) {
    nav.near.sort((a,b)=>distance(p,a)-distance(p,b));
    nav.near.length=12;
  }
  if (nav.goal!==goal) nav.path=null;
  nav.goal=goal;
  nav.scan=now+.15;
}
function avoidGoal(nav,now) {
  if(nav.goal) nav.skip.set(nav.goal,now+2.5);
  nav.goal=null;
  nav.path=null;
  nav.escape=now+.55;
  nav.steer=now;
  nav.scan=nav.escape;
}
// Look to either side of the desired direction, preferring smooth turns and clear space.
const turns=[0,.38,-.38,.78,-.78,1.18,-1.18,1.57,-1.57,2,-2,2.55,-2.55,Math.PI];
export function move(game) {
  const p=game.player,now=game.time??0;
  let nav=navigation.get(game);
  if (!nav || now<nav.last || now-nav.last>.45 || distance(p,nav)>420) {
    nav={x:p.x,y:p.y,last:now,check:now+.7,scan:now,skip:new WeakMap(),near:[],escape:-1};
    navigation.set(game,nav);
  }
  const dt=Math.max(0,now-(nav.decision??now));
  nav.last=now;
  if(now>=nav.check){
    if(distance(p,nav)<22) avoidGoal(nav,now);
    nav.x=p.x;nav.y=p.y;nav.check=now+.7;
  }
  // Reuse steering for a few simulation ticks, unless we are about to hit a wall.
  if(now<nav.steer && nav.heading!=null && reachable(game,p.x+Math.cos(nav.heading)*9,p.y+Math.sin(nav.heading)*9))
    return [Math.cos(nav.heading),Math.sin(nav.heading)];
  nav.decision=now;
  nav.steer=now+.055;
  if(now>=nav.scan || nav.goal?.dead || nav.goal?.magnet) scout(game,nav,now);
  const goal=nav.goal;
  let angle=nav.heading??0;
  if(goal && !reachable(game,goal.x,goal.y)){
    if(!nav.path || now>=nav.replan){
      const walk=game.walk;
      const end=walk?.nearestWalkable(goal.x,goal.y);
      nav.path=end && walk.pathTo(p.x,p.y,...end);
      nav.replan=now+1;
    }
    const path=nav.path;
    while(path?.length>1 && (distance(p,path[0])<9 || reachable(game,path[1].x,path[1].y))) path.shift();
    if (!path?.length || distance(p,path[0])<6) avoidGoal(nav,now);
    else angle=Math.atan2(path[0].y-p.y,path[0].x-p.x);
  }else if(goal){
    nav.path=null;
    angle=Math.atan2(goal.y-p.y,goal.x-p.x);
    // Approach isolated enemies on an arc, then circle at attack distance.
    if(nav.near.includes(goal)){
      angle+=Math.max(0,Math.min(2.65,(238-distance(p,goal))*.014));
    }
  }else angle+=dt*.52;
  if(now<nav.escape) angle=nav.away??(nav.away=angle+1.65);
  else nav.away=null;
  let best=-Infinity,heading=angle;
  for(const turn of turns){
    const a=angle+turn,x=Math.cos(a),y=Math.sin(a);
    if(!reachable(game,p.x+x*10,p.y+y*10)) continue;
    let score=2*Math.cos(turn)+.85*Math.cos(a-(nav.heading??angle));
    if(!reachable(game,p.x+x*44,p.y+y*44)) score-=nav.path?.length ? .5:2.5;
    for(const enemy of nav.near){
      if(enemy.dead || enemy.removed) continue;
      const ex=enemy.x-p.x,ey=enemy.y-p.y;
      const ahead=Math.max(0,Math.min(105,ex*x+ey*y));
      const clearance=Math.hypot(ex-x*ahead,ey-y*ahead);
      if(clearance<90) score-=3*(1-clearance/90);
    }
    if(score>best){best=score;heading=a}
  }
  if(nav.heading!=null){
    const delta=Math.atan2(Math.sin(heading-nav.heading),Math.cos(heading-nav.heading));
    const smooth=nav.heading+Math.max(-.58,Math.min(.58,delta));
    if(reachable(game,p.x+Math.cos(smooth)*16,p.y+Math.sin(smooth)*16)) heading=smooth;
  }
  nav.heading=heading;
  return [Math.cos(heading),Math.sin(heading)];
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
  button.onclick=()=>{const save=game.training?.saveManual;stop(game);save?.()};
  document.body.append(button);
  const tracker=clock(game,session.timing,button);
  game.training={...session,clock:tracker,timing:tracker.timing,button,releaseScreen:session.plan.awake?keepScreenOn(button):null};
}

export function stop(game,advancing=false) {
  const session=game?.training;
  if (!session) return;
  if(!advancing)session.cancelQueue?.();
  session.clock?.dispose();
  clearInterval(session.timer);
  session.releaseScreen?.();
  session.button.remove();
  delete game.training;
}

export function finish(game,next,received,slotFor) {
  const session=game.training;
  if (!session || session.timer) return;
  countKept(session,game.runLoot,received,slotFor);
  recordRound(session);
  if (session.round>=session.plan.rounds) return stop(game);
  session.queueNext?.();
  let remaining=5;
  function show() {
    session.button.textContent=remaining+' 秒後開始第 '+(session.round+1)+' 場 · 停止';
  }
  show();
  session.timer=setInterval(()=>{
    if (document.hidden) return;
    if (--remaining>0) return show();
    stop(game,true);
    next({...checkpoint(session),round:session.round+1});
  },1000);
}
