// Isolated native renderer tests; never load or write the player's save.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const root=fileURLToPath(new URL('../ro-survivors-frontend-2026-12-02/',import.meta.url));
const native='build/soul_linker-JI7_ZzFw.js';
const main=fs.readFileSync(path.join(root,native),'utf8')+'\nexport {Ma as paperdollAssets,nJ as paperdollLoad,Pd as paperdollPose,iJ as paperdollDraw};';
const contentTypes={'.js':'text/javascript','.json':'application/json','.png':'image/png','.webp':'image/webp','.wasm':'application/wasm'};
const server=http.createServer((req,res)=>{
 try{
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname.slice(1));
  if(!name){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><html><body></body></html>')}
  const file=path.resolve(root,name);if(!file.startsWith(root)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Content-Type':contentTypes[path.extname(file)]||'application/octet-stream'});
  return res.end(name===native?main:fs.readFileSync(file));
 }catch{res.writeHead(404);res.end()}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:['--enable-unsafe-swiftshader','--no-sandbox']});
 const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1100,height:900}});
 const base='http://127.0.0.1:'+server.address().port;
 const failures=[];page.on('pageerror',e=>failures.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 await page.goto(base);
 const result=await page.evaluate(async native=>{
  const m=await import('/'+native);
  const manifest=await (await fetch('/assets/manifest.json')).json();
  m.paperdollAssets.manifest=manifest;
  const {paperdollLoad:load,paperdollPose:pose,paperdollDraw:draw}=m;
  const output={items:[],hair:[],errors:[],previews:[]};
  const look=(gender,hair=1,hairColor=0)=>({gender,hair,hairColor,cloth:0,advancedOutfit:true});
  const hasLayer=(p,role)=>p.layers.some(x=>x.role===role && x.sheet.frames[x.frame]);
  const actions=['idle','walk','ready','attack','attack2','attack3','hit','dead','sit','cast','pickup','throw','skill'];
  const allItems=new Map;
  for(const kind of ['weapons','shields'])for(const [job,genders] of Object.entries(manifest.equipment[kind]))for(const [gender,items] of Object.entries(genders))for(const id of Object.keys(items)){
    // A representative native legal body for each item/gender; complete pose matrices below.
    if(!manifest.characters.bodies[job]?.[gender])continue;
    const k=kind+':'+id+':'+gender;
    if(!allItems.has(k))allItems.set(k,{id:Number(id),job,gender,kind});
  }
  const canv=document.createElement('canvas');canv.width=1040;canv.height=780;const c=canv.getContext('2d');c.fillStyle='#152333';c.fillRect(0,0,canv.width,canv.height);c.font='17px sans-serif';c.imageSmoothingEnabled=false;
  const examples=[['lord_knight',{weapon:1138,shield:2110}],['lord_knight',{weapon:1477}],['assassin_cross',{weapon:1219,offhand:1222}],['creator',{weapon:1528}],['sniper',{weapon:1718}],['high_wizard',{weapon:1613}]];
  for(let i=0;i<examples.length;i++){
    const [job,equip]=examples[i],p=await load(job,look('m'),equip);
    const x=(i%3)*345,y=Math.floor(i/3)*390;
    c.fillStyle='#c5d7e9';c.fillText(job+' '+Object.values(equip).join('/'),x+10,y+22);
    for(let d=0;d<8;d++)draw(c,p,'idle',d,0,x+40+(d%4)*80,y+175+Math.floor(d/4)*165,1.55);
  }
  output.preview=canv.toDataURL('image/png');
  for(const item of allItems.values()){
   try{
    const eq=item.kind==='weapons'?{weapon:item.id}:{shield:item.id};
    const parts=await load(item.job,look(item.gender),eq);
    const sheet=item.kind==='weapons'?parts.weapon:parts.shield;
    if(!sheet)throw Error('no native item sheet');
    let layers=0;
    for(const action of Object.keys(parts.body.actions))for(let dir=0;dir<8;dir++){
      const first=pose(parts,action,dir,0,0);
      for(let frame=0;frame<first.count;frame++){
        const p=pose(parts,action,dir,frame,0);
        for(const layer of p.layers){const rect=layer.sheet.frames[layer.frame];if(!rect||!Number.isFinite(rect.ox+rect.oy+layer.x+layer.y))throw Error('bad layer/anchor');if(layer.role==='weapon'||layer.role.startsWith('shield'))layers++;}
      }
    }
    if(!layers&&!parts.hideShield)throw Error('all poses invisible');
    output.items.push({...item,layers});
   }catch(e){output.errors.push({...item,error:String(e)})}
  }
  for(const [gender,heads] of Object.entries(manifest.characters.heads)){
   for(const id of [1,43,gender==='m'?64:83])for(let color=0;color<9;color++){
    try{const p=await load('lord_knight',look(gender,id,color),{weapon:1138,shield:2110});if(!hasLayer(pose(p,'idle',0,0,0),'head'))throw Error('missing head');output.hair.push([gender,id,color]);}catch(e){output.errors.push({gender,id,color,error:String(e)})}
   }
  }
  return output;
 },native);
 fs.writeFileSync(process.env.PAPERDOLL_PREVIEW||path.resolve(root,'../../paperdoll-native-preview.png'),Buffer.from(result.preview.split(',')[1],'base64'));
 console.log(JSON.stringify({itemGenderCases:result.items.length,hairCases:result.hair.length,errors:result.errors,failures},null,2));
 assert.deepEqual(result.errors,[]);assert.deepEqual(failures,[]);assert.ok(result.items.length>=250);assert.equal(result.hair.length,54);
}finally{await browser?.close();server.close()}
