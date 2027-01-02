import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createServer} from "node:http";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";
const root=resolve("ro-survivors-frontend-2026-12-02");
const ui=await readFile(resolve(root,"ui-session.js"),"utf8");
const main=await readFile(resolve(root,"build/main-B5fPZH1M.js"),"utf8");
const start=main.indexOf("function trainingAnalysisPanel(host,id,kind");
const end=main.indexOf("\nfunction revokeTrainingAuthority",start);
assert.ok(start>=0&&end>start);
const native= `let trainingAnalysisHero="hero",nativeLeijiAnalysis={snapshot:()=>window.report};let trainingTrialStatus=null,trainingStatReport=null,trainingPetReport=null,trainingFlowReport=null,we={},d=x=>x,verifiedTrainingUser="test",Ir="hero",Cw="acct",Fo=[];const localLeijiHash=()=>"",saveKey=()=>"",localLeijiTrial=()=>window.trial??null,localLeijiHistory=()=>[],mg=()=>false,Aa=x=>String(x);function analysisPanel(host,id){host.replaceChildren();for(const label of ["本機 AI 自我學習 · 原始戰報不上傳雲端","AI 動態分析紀錄"]){const d=document.createElement("details"),s=document.createElement("summary");s.textContent=label;d.append(s);host.append(d)}}\n`+main.slice(start,end)+"\nexport {trainingAnalysisPanel};";
const fixture=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/play-tools.css"><style>[hidden]{display:none!important}body{margin:0;background:#000}</style><button id="dummy" hidden></button><script type="module">import {z10,roundElapsed} from "/ui-session.js";import {trainingAnalysisPanel} from "/native-monitor.js";window.report={completed:false,counts:{gear:{count:234,legal:123},card:{count:55,legal:30},gem:{count:65,legal:25},pair:{count:10,legal:4}},diagnosis:{metrics:{n:4,failures:0,deaths:2,revives:2,shield:1}},context:{}};const e={id:"hero",button:document.getElementById("dummy"),round:9,plan:{viewMode:4,rounds:200,guard:false,stage:"abbey_03",skills:["acid","bottle","pet","smoke","poison"],focus:"acid"},timing:{current:123000,total:3700000,count:8},report:{rounds:8,decided:8,victories:8,deaths:2,time:3700000}};const game={_m7Q:e,state:"playing",stageId:"abbey_03",level:52,stats:{maxHp:3311},hp:3047,difficulty:{pace:5},player:{},basicAttack:"atk_mace",weaponBasic:"atk_mace",slots:["atk_mace","acid","bottle","pet"],skillLevel:id=>({acid:24,bottle:5,pet:9,smoke:6})[id]??0,kills:55,bossKills:2,runLoot:[],runCards:[],keys:new Set()};window.e=e;window.game=game;window.roundElapsed=roundElapsed;z10(game,e,{analysisPanel:trainingAnalysisPanel,stage:"無名島修道院",name:"元氣布丁",difficultyLabel:"噩夢",skillName:id=>({acid:"強酸攻擊",bottle:"強酸瓶投擲",pet:"人造生命體",smoke:"強酸火煙瓶",poison:"塗毒"})[id]??id,get:()=>5,set:()=>{},values:[1,2,3,4,5],characterProgress:()=>({base:[96,100,120],job:[100,0,null]})});</script>`;
const server=createServer(async(req,res)=>{try{
  const path=new URL(req.url,"http://127.0.0.1").pathname;
  if(path==="/"){res.setHeader("Content-Type","text/html;charset=utf-8");return res.end(fixture)}
  if(path==="/native-monitor.js"){res.setHeader("Content-Type","text/javascript;charset=utf-8");return res.end(native)}
  const file=resolve(root,"."+path);if(!file.startsWith(root+"/")){res.statusCode=403;return res.end()}
  res.setHeader("Content-Type",extname(file)===".css"?"text/css;charset=utf-8":"text/javascript;charset=utf-8");res.end(await readFile(file));
 }catch{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
try{
  for(const [width,height] of [[834,1194],[390,844],[1280,800],[844,390],[568,320],[320,568]]){
    const page=await browser.newPage({viewport:{width,height}}),errors=[];
    page.on("pageerror",e=>errors.push(String(e)));
    await page.goto("http://127.0.0.1:"+server.address().port);
    const monitor=page.locator(".ec-leiji-monitor"),details=monitor.locator("details"),toolbar=page.locator(".ec-toolbar");
    await details.waitFor({state:"visible",timeout:10000});
    assert.equal(await details.evaluate(e=>e.open),width>=700);
    assert.match(await page.locator(".term-data").innerText(),/本場 02:03.*總計 01:03:43/);
    if(width<700)await details.locator("summary").click();
    await page.evaluate(()=>{window.report.diagnosis.metrics.n=5;window.report.completed=true;window.trial={type:"gear",status:"accepted",confirmations:[1,2]};window.report.context.stage="abbey_03"});
    await page.waitForFunction(()=>document.querySelector(".ec-leiji-monitor").textContent.includes("持續確認 2/5"));
    assert.match(await monitor.innerText(),/同機體實戰證據 5\/5/);
    assert.equal(await toolbar.isVisible(),true);
    const strip=page.locator(".ec-current-skills"),cells=strip.locator(".ec-current-skill");
    assert.equal(await cells.count(),5);
    assert.deepEqual(await cells.evaluateAll(nodes=>nodes.map(el=>el.dataset.skillId)),["acid","bottle","pet","smoke","poison"]);
    assert.match(await cells.nth(0).innerText(),/強酸攻擊.*專注.*Lv\. 24/s);
    assert.match(await cells.nth(3).innerText(),/待習得/);
    assert.equal(await cells.nth(0).evaluate(el=>getComputedStyle(el).borderTopWidth),"2px");
    assert.equal(await cells.nth(1).evaluate(el=>getComputedStyle(el).borderTopWidth),"1px");
    const stripBox=await strip.boundingBox(),speedBox=await page.locator(".ec-speeds").boundingBox(),controlsBox=await toolbar.boundingBox();
    assert.ok(stripBox.y+stripBox.height<=speedBox.y+1,"skill strip above speed controls");
    assert.ok(speedBox.y+speedBox.height<=controlsBox.y+1,"speed controls above toolbar");
    assert.ok(stripBox.x>=0&&stripBox.x+stripBox.width<=width+1,"five skill grid fits viewport");
    await page.evaluate(()=>{game.slots=["atk_mace","smoke","acid","bottle","pet"];e.plan.focus="smoke"});
    await page.waitForFunction(()=>document.querySelector('.ec-current-skill[data-focus="true"]')?.dataset.skillId==="smoke");
    assert.match(await strip.locator('[data-focus="true"]').innerText(),/強酸火煙瓶.*專注.*Lv\. 6/s);
    const mb=await monitor.boundingBox(),tb=await toolbar.boundingBox(),left=await page.locator(".term-trace").boundingBox();
    assert.ok(mb.y+mb.height<=(await strip.boundingBox()).y+2,"monitor never overlaps current skill strip after focus reflow");
    if(width>=700)assert.ok(mb.x>=left.x+left.width-1,"monitor on the right");
    else assert.ok(mb.x>=0&&mb.x+mb.width<=width+1,"mobile fits without overflow");
    await details.locator("summary").click();
    assert.equal(await details.evaluate(e=>e.open),false);
    await page.locator(".ro-live>summary").click();
    await page.locator(".ro-live").getByText("本機 AI 自我學習",{exact:false}).waitFor({state:"visible"});
    assert.equal(await page.locator(".ro-live").getByText("本機 AI 自我學習",{exact:false}).count(),1);
    assert.equal(await page.locator(".ro-live").getByText("AI 動態分析紀錄",{exact:true}).count(),1);
    assert.equal(await page.locator(".ro-live [data-leiji-autonomy]").count(),0);
    await page.locator(".ro-live button").click();
    await page.locator(".ec-mode-select").selectOption("2");
    assert.equal(await monitor.isVisible(),false);
    assert.equal(await strip.isVisible(),false);
    assert.deepEqual(await toolbar.locator("select").evaluateAll(nodes=>nodes.map(node=>node.className)),["ec-priority","ec-mode-select"]);
    const priorityBox=await page.locator(".ec-priority").boundingBox(),modeBox=await page.locator(".ec-mode-select").boundingBox(),pauseBox=await page.locator(".term-pause").boundingBox();
    assert.ok(priorityBox.x+priorityBox.width<=modeBox.x+1,"priority precedes mode in the minimal toolbar");
    assert.ok(modeBox.width>priorityBox.width&&priorityBox.width>pauseBox.width,"mode is wider than priority, priority wider than pause");
    assert.ok(modeBox.height>=44&&priorityBox.height>=44,"both pickers have accessible touch height");
    for(const picker of [".ec-priority",".ec-mode-select"]){
      assert.equal(await page.locator(picker).evaluate(el=>getComputedStyle(el).textAlign),"center");
      assert.equal(await page.locator(picker).evaluate(el=>getComputedStyle(el).textAlignLast),"center");
    }
    const picker=page.locator(".ec-mode-picker"),label=picker.locator(".ec-mode-label");
    assert.equal(await label.innerText(),"極簡");
    const pbox=await picker.boundingBox(),lbox=await label.boundingBox();
    assert.ok(Math.abs(pbox.x+pbox.width/2-lbox.x-lbox.width/2)<0.2,"visible mode text centered to the whole button, independent of the arrow");
    assert.ok(Math.abs(pbox.y+pbox.height/2-lbox.y-lbox.height/2)<0.2,"visible mode text vertically centered");
    assert.equal(await page.locator(".ec-mode-select").evaluate(el=>getComputedStyle(el).opacity),"0");
    const minimalBox=await toolbar.boundingBox();
    assert.ok(minimalBox.x>=0&&minimalBox.x+minimalBox.width<=width+1,"minimal toolbar fits viewport");
    if(height<=510){
      const reportBox=await page.locator(".ro-live").boundingBox();
      assert.ok(reportBox.y+reportBox.height<=minimalBox.y-2,"landscape report fits above minimal toolbar");
      assert.ok(await page.locator(".ro-live>summary").evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),"landscape actual report hit target");
    }
    if(width===844&&process.env.RETRO_QA_SCREEN_DIR)await page.screenshot({path:resolve(process.env.RETRO_QA_SCREEN_DIR,"audit-v218-retro-landscape-fixed-collapsed.png")});
    await page.locator(".ro-live>summary").click();
    await page.locator(".ro-live [data-leiji-autonomy]").waitFor({state:"visible"});
    assert.equal(await page.locator(".ro-live [data-leiji-autonomy]").count(),1);
    if(height<=510){
      const expanded=await page.locator(".ro-live").boundingBox();
      assert.ok(expanded.y>=0&&expanded.y+expanded.height<=minimalBox.y-2,"expanded landscape report bounded above toolbar");
      for(const ctrl of [".ec-priority",".ec-mode-select",".term-pause"]){
        assert.ok(await page.locator(ctrl).evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),"expanded report leaves "+ctrl+" clickable");
      }
      if(width===844&&process.env.RETRO_QA_SCREEN_DIR)await page.screenshot({path:resolve(process.env.RETRO_QA_SCREEN_DIR,"audit-v218-retro-landscape-fixed-expanded.png")});
    }
    await page.locator(".ro-live button").click();
    await page.locator(".ec-mode-select").selectOption("4");
    assert.equal(await monitor.isVisible(),true);
    assert.equal(await strip.isVisible(),true);
    assert.equal(await strip.evaluate(el=>el.nextElementSibling?.className),"ec-speeds");
    assert.equal(await details.evaluate(e=>e.open),false);
    assert.deepEqual(errors,[]);
    console.log("Retro monitor:",width+"x"+height,"pass");
    await page.close();
  }
}finally{await browser.close();await new Promise(r=>server.close(r))}
