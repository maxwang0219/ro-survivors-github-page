// Read-only LeiJi candidate catalogue. Adapter methods must be pure/read-only,
// except materialize() which may modify only the isolated draft supplied to it.
// No persistence, equip/craft/sell action, or learning writes occur here.
const cmp=(a,b)=>String(a).localeCompare(String(b),'en',{numeric:true});
const idOf=x=>String(x?.id??'');
const copy=x=>structuredClone(x);
const asArray=x=>Array.from(x??[]);
function normalizeVerdict(v){
  if(v===true||v===false)return {legal:v};
  return {...(v&&typeof v==='object'?v:{}),legal:v?.legal===true?true:v?.legal===false?false:null};
}
function safeVerdict(fn,...args){try{return normalizeVerdict(fn?.(...args))}catch{return {legal:null,reason:'native-legality-unavailable'}}}
function defs(rows){
  const out=new Map();
  for(const d of rows??[]){const id=idOf(d);if(!id)continue;
    if(!out.has(id)){out.set(id,{...copy(d),id,sources:[...asArray(d.sources).map(copy)]});continue}
    const prev=out.get(id), seen=new Set(prev.sources.map(s=>JSON.stringify(s)));
    for(const s of d.sources??[])if(!seen.has(JSON.stringify(s))){prev.sources.push(copy(s));seen.add(JSON.stringify(s))}
  }
  return [...out.values()].sort((a,b)=>cmp(a.id,b.id));
}
function stockQty(stock,id){const v=stock instanceof Map?stock.get(id)??stock.get(Number(id)):stock?.[id];return v===undefined&&stock!=null?0:Number.isFinite(v)&&v>=0?v:null}
function gearIndex(list){const map=new Map();for(const own of list??[]){const id=idOf(own);if(!id)continue;const group=map.get(id)??[];group.push(own);map.set(id,group)}for(const g of map.values())g.sort((a,b)=>cmp(a.uid,b.uid));return map}
const blocked=x=>Boolean(x?.locked||x?.reserved||x?.equippedOther||x?.transferProtected||x?.unavailable);
const availability=(legal,owned,locked)=>legal===false?'illegal':legal===null?'unresolved':locked?'protected':owned===true?'owned':owned===false?'not-owned':'unknown';
function status(row){return {...row,sourceKnown:row.sources.length>0,state:availability(row.legal,row.owned,row.locked)}}
function replaceRow(kind,slot,def,details,verdict){return status({kind,slot:slot.slot,id:def.id,name:def.name??def.id,sources:copy(def.sources),definition:copy(def),...details,legal:verdict.legal,legality:verdict,reason:verdict.reason??null})}
function key(c){return `${c.kind}:${c.slot}:${c.hole??''}:${c.id}:${c.uid??''}`}
function onlySafe(c){return c.legal===true&&c.owned===true&&!c.locked&&!c.unchanged}
export function createLeijiCatalog(adapter){
  if(!adapter||typeof adapter!=='object')throw new TypeError('native catalogue adapter required');
  let cache=null,version=null;const scanSnapshots=new WeakMap();
  function staticDefs(){const next=String(adapter.version?.()??'');if(!cache||!next||version!==next){cache={gear:defs(adapter.gearDefinitions?.()),card:defs(adapter.cardDefinitions?.())};version=next}return cache}
  function snapshot(hero,token){
    if(token&&scanSnapshots.has(token))return scanSnapshots.get(token);
    // Clone once. All adapter reads, including inventory lookups, use clone.
    const draft=copy(hero),inv=adapter.inventory?.(draft)??{},slots=asArray(adapter.slots?.(draft)).sort((a,b)=>cmp(a.slot,b.slot));
    const base=staticDefs(), gems=defs(adapter.gemDefinitions?.(draft));
    const s={hero:draft,slots,gear:base.gear,cards:base.card,gems,index:gearIndex(inv.gear),gearKnown:Array.isArray(inv.gear),cardStock:inv.cards,gemStock:inv.gems};if(token)scanSnapshots.set(token,s);return s;
  }
  function* singlesFrom(s,{kinds=['gear','card','gem'],slots,offset=0}={}){
    for(const slot of s.slots){
      if(slots&&!slots.includes(slot.slot))continue;
      if(kinds.includes('gear'))for(const d of s.gear){
        const own=s.index.get(d.id)??[];
        // A definition-only row exposes sourced-but-not-owned candidates; actual
        // copies (different affix/refine/socket/UID) are never collapsed.
        const candidates=own.length?own:[null];
        for(const item of candidates){if(offset>0){offset--;continue}const v=safeVerdict(adapter.gearLegal,s.hero,slot,d,item);
          yield replaceRow('gear',slot,d,{uid:item?.uid??null,owned:item?true:s.gearKnown?false:null,locked:blocked(slot)||blocked(item),unchanged:item!=null&&String(slot.uid)===String(item.uid),item:copy(item)},v)}
      }
      for(const [kind,list,stock,holes,legal] of [['card',s.cards,s.cardStock,slot.cards,adapter.cardLegal],['gem',s.gems,s.gemStock,slot.gems,adapter.gemLegal]]){
        if(!kinds.includes(kind))continue;
        for(const hole of holes??[])for(const d of list){if(offset>0){offset--;continue}const v=safeVerdict(legal,s.hero,slot,d,hole),qty=stockQty(stock,d.id),unchanged=String(hole.id??'')===d.id;
          yield replaceRow(kind,slot,d,{hole:hole.index,prior:hole.id??null,owned:qty===null?null:qty>0||unchanged,quantity:qty,locked:blocked(slot)||blocked(hole),unchanged},v)}
      }
    }
  }
  function* singles(hero,opts){yield* singlesFrom(snapshot(hero),opts)}
  function pairOptions({slots:pairSlots,kinds=['gear'],includeUnavailable=false,distinctModel=false}={}){
    if(!Array.isArray(pairSlots)||pairSlots.length!==2||pairSlots[0]===pairSlots[1])throw new TypeError('two explicit distinct pair slots required');
    return {pairSlots,kinds,includeUnavailable,distinctModel};
  }
  function addPairRow(rows,row,opts){const n=opts.pairSlots.indexOf(row.slot);if(n>=0&&(opts.includeUnavailable||row.owned===true&&!row.locked)&&(!adapter.pairCandidate||adapter.pairCandidate(row)))rows[n].push(row)}
  function extras(s,opts,rows){for(const slot of s.slots.filter(x=>opts.pairSlots.includes(x.slot)))for(const row of adapter.pairExtras?.(s.hero,slot,opts.kinds)??[])addPairRow(rows,row,opts)}
  function reducePairs(rows,distinctModel){
    const physical=rows.map(x=>x.length);
    if(distinctModel)for(let i=0;i<2;i++){
      const groups=new Map();
      for(const r of rows[i]){
        const raw=r.item?.item??r.item;const shape=raw?copy(raw):null;if(shape)delete shape.uid;
        const key=JSON.stringify([r.kind,r.id,r.slot,r.hole,shape??null,r.unchanged]);
        const g=groups.get(key)??[];
        // Exact interchangeable copies share a model; two distinct UIDs
        // suffice to retain any same-model dual-hand/accessory configuration.
        if(g.length<2)g.push(r);groups.set(key,g);
      }
      rows[i]=[...groups.values()].flat();
    }
    return {physical,models:rows.map(x=>x.length)};
  }
  function* pairRows(s,rows,offset=0){for(let index=offset;index<rows[0].length*rows[1].length;index++){const a=rows[0][Math.floor(index/rows[1].length)],b=rows[1][index%rows[1].length];
      const sameUid=a.kind==='gear'&&b.kind==='gear'&&a.uid!=null&&String(a.uid)===String(b.uid);
      const scarce=a.kind===b.kind&&a.kind!=='gear'&&a.id===b.id&&(!Number.isFinite(a.quantity)||a.quantity<Number(!a.unchanged)+Number(!b.unchanged));
      const verdict=sameUid?{legal:false,reason:'same-uid'}:scarce?{legal:false,reason:'insufficient-paired-stock'}:safeVerdict(adapter.pairLegal,s.hero,[a,b]);
      yield {kind:'pair',changes:[a,b],legal:verdict.legal,legality:verdict,reason:verdict.reason??null,owned:a.owned===true&&b.owned===true,locked:a.locked||b.locked,unchanged:a.unchanged&&b.unchanged,state:availability(verdict.legal,a.owned&&b.owned,a.locked||b.locked)};
  }}
  function* pairs(hero,options){const opts=pairOptions(options),s=snapshot(hero),rows=[[],[]];
    for(const row of singlesFrom(s,{kinds:opts.kinds,slots:opts.pairSlots}))addPairRow(rows,row,opts);
    extras(s,opts,rows);reducePairs(rows,opts.distinctModel);yield* pairRows(s,rows);
  }
  async function scanPairs(hero,{batchSize=64,maxBatchSize=batchSize,sliceMs=0,signal,onBatch,yieldTask=()=>new Promise(r=>setTimeout(r,0)),evaluateRows=false,offset=0,scanToken,...options}={}){
    if(!Number.isInteger(batchSize)||batchSize<1||batchSize>512)throw new RangeError('batchSize 1..512');
    const opts=pairOptions(options),s=snapshot(hero,scanToken),rows=[[],[]];let prepared=0,count=0,legal=0,unknown=0,batch=[],work=0,chunk=0,start=performance.now();
    if(!Number.isInteger(maxBatchSize)||maxBatchSize<batchSize||maxBatchSize>512)throw new RangeError("maxBatchSize");
    const due=()=>sliceMs>0&&performance.now()-start>=sliceMs;
    const reset=()=>{work=0;chunk=0;start=performance.now()};
    for(const row of singlesFrom(s,{kinds:opts.kinds,slots:opts.pairSlots})){
      if(signal?.aborted)return {prepared,count,legal,unknown,aborted:true};
      addPairRow(rows,row,opts);prepared++;if(++chunk>=maxBatchSize||due()){await yieldTask();reset()}
    }
    if(signal?.aborted)return {prepared,count,legal,unknown,aborted:true};
    extras(s,opts,rows);const coverage=reducePairs(rows,opts.distinctModel);reset();
    let baselineStats;try{if(evaluateRows&&adapter.stats){if(!Object.hasOwn(s,"baselineStats"))s.baselineStats=copy(adapter.stats(copy(s.hero)));baselineStats=s.baselineStats}}catch{baselineStats=null}
    for(const row of pairRows(s,rows,offset)){
      if(signal?.aborted)return {prepared,count,legal,unknown,...coverage,aborted:true};
      count++;if(row.legal===true)legal++;if(row.legal===null)unknown++;
      const result=evaluateRows?evaluate(s.hero,row,{baselineStats}):row;batch.push(result);if(!evaluateRows||result.status!=="blocked")work++;
      if(batch.length>=maxBatchSize||work>=batchSize||due()){await onBatch?.(batch);batch=[];await yieldTask();reset()}
    }
    if(batch.length)await onBatch?.(batch);
    return {prepared,count,legal,unknown,...coverage,aborted:!!signal?.aborted};
  }
  function evaluate(hero,row,{hypothetical=false,baselineStats}={}){
    if(row?.legal!==true||row.locked||row.unchanged||(!hypothetical&&row.owned!==true))return {status:'blocked',reason:'illegal-protected-unavailable-or-unchanged',row};
    const changes=row.kind==='pair'?row.changes:[row];
    if(!adapter.materialize||!adapter.stats)return {status:'unknown',reason:'native-model-unavailable',row};
    try{
      const draft=adapter.cloneForModel?adapter.cloneForModel(hero,copy(changes)):copy(hero);
      const before=baselineStats===undefined?copy(adapter.stats(copy(hero))):copy(baselineStats);
      const result=adapter.materialize(draft,copy(changes),{hypothetical});
      if(result?.ok!==true)return {status:'unknown',reason:result?.reason??'native-materialization-unavailable',row};
      const after=copy(adapter.stats(draft)),unknown=[...asArray(before?.unknown),...asArray(after?.unknown),...asArray(result.unknown)];
      if(before==null||after==null)return {status:'unknown',reason:'native-model-unavailable',row};
      return {status:unknown.length?'partial':'modelled',row,before,after,unknown:[...new Set(unknown)],model:'native-static-not-combat',...(adapter.fingerprint?{afterBuild:adapter.fingerprint(draft)}:{})};
    }catch{return {status:'unknown',reason:'native-model-failed',row}}
  }
  async function scan(hero,{kinds=['gear','card','gem'],slots,offset=0,scanToken,batchSize=64,maxBatchSize=batchSize,sliceMs=0,signal,onBatch,yieldTask=()=>new Promise(r=>setTimeout(r,0)),evaluateRows=false,hypothetical=false}={}){
    if(!Number.isInteger(batchSize)||batchSize<1||batchSize>512)throw new RangeError('batchSize 1..512');
    let batch=[],count=0,legal=0,unknown=0,work=0,start=performance.now();
    if(!Number.isInteger(maxBatchSize)||maxBatchSize<batchSize||maxBatchSize>512)throw new RangeError("maxBatchSize");
    const s=snapshot(hero,scanToken);
    let baselineStats;try{if(evaluateRows&&adapter.stats){if(!Object.hasOwn(s,"baselineStats"))s.baselineStats=copy(adapter.stats(copy(s.hero)));baselineStats=s.baselineStats}}catch{baselineStats=null}
    for(const row of singlesFrom(s,{kinds,slots,offset})){
      if(signal?.aborted)return {count,legal,unknown,aborted:true};
      count++;if(row.legal===true)legal++;if(row.legal===null)unknown++;
      const result=evaluateRows?evaluate(s.hero,row,{hypothetical,baselineStats}):row;batch.push(result);if(!evaluateRows||result.status!=="blocked")work++;
      if(batch.length>=maxBatchSize||work>=batchSize||sliceMs>0&&performance.now()-start>=sliceMs){await onBatch?.(batch);batch=[];await yieldTask();work=0;start=performance.now()}
    }
    if(batch.length)await onBatch?.(batch);
    return {count,legal,unknown,aborted:false};
  }
  return Object.freeze({definitions(hero){const s=snapshot(hero);return {gear:copy(s.gear),cards:copy(s.cards),gems:copy(s.gems),version}},singles,pairs,scanPairs,evaluate,scan,clearCache(){cache=null;version=null}});
}
