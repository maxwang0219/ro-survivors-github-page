// Bounded, cancellable, device-memory-only battlefield decision report.
// Full legal catalogue coverage and top model summaries are separate from
// permission to mutate the hero. No save or NPC action is performed here.
import {diagnoseLeijiBattlefield} from "./standalone-leiji-brain.js";
const total=()=>({count:0,legal:0,owned:0,protected:0,unknown:0,modelled:0,partial:0,blocked:0});
function observe(summary,row){
  const c=row?.row??row;
  summary.count++;summary.legal+=Number(c.legal===true);summary.owned+=Number(c.owned===true);
  summary.protected+=Number(!!c.locked);summary.unknown+=Number(c.legal===null||row.status==="unknown");
  summary.modelled+=Number(row.status==="modelled");summary.partial+=Number(row.status==="partial");summary.blocked+=Number(row.status==="blocked");
}
const better=(a,b)=>b.gain-a.gain||String(a.label).localeCompare(String(b.label));
export function createLeijiAnalysisRuntime(){
  let current=null,last=null,privateBest=[],resume=null,rotation=0;
  function cancel(reason="player-takeover"){if(reason!=="settlement"){privateBest=[];last=null;resume=null;rotation=0}if(current){if(reason==="settlement"&&current.report){last=structuredClone({...current.report,status:"partial",completed:false,reason:"settlement-interrupted-scan"});privateBest=(current.best??[]).map(r=>({...r,context:structuredClone(current.context)}))}if(reason==="settlement"&&current.progress)resume=current.progress;current.controller.abort();current.reason=reason;current=null}}
  function snapshot(){const value=current?.report??last;return value?structuredClone(value):null}
  function refreshDiagnosis(context,baseline){if(last){last.diagnosis=diagnoseLeijiBattlefield({context,baseline});for(const row of privateBest){row.context=structuredClone(context);row.diagnosis=structuredClone(last.diagnosis)}}return snapshot()}
  async function analyze({hero,catalog,flowCandidates,context,baseline,valid=()=>false,modelGain=()=>null,pairSlots=[["weapon","shield"],["acc1","acc2"]],scanSignature=null,scanScope=null,allowedCandidate=()=>true,maxTop=12,batchSize=24,maxBatchSize=batchSize,sliceMs=0,yieldTask=()=>new Promise(r=>setTimeout(r,0))}={}){
    let prior=resume;const priorRotation=rotation;if(current){cancel("superseded");prior=null}else if(!scanSignature)cancel("superseded");
    const controller=new AbortController(),task={controller,reason:null},scanToken={};current=task;
    const live=()=>current===task&&!controller.signal.aborted&&valid()===true;
    if(!live())return {status:"cancelled",reason:"authority"};
    const same=scanSignature&&prior?.signature===scanSignature,phases=scanSignature?["weapon","shield","head_top","head_mid","head_low","armor","garment","shoes","acc1","acc2"].flatMap(slot=>["gear","card","gem"].map(kind=>({slot,kind}))):null;
    if(scanSignature&&!same){rotation=prior?.scope===scanScope?(priorRotation+1)%phases.length:0;privateBest=[];last=null;resume=null;}
    if(phases)phases.push(...phases.splice(0,rotation));
    const best=same?prior.best:[],familyBest=same?prior.familyBest:new Map();const report=same?prior.report:{status:"scanning",diagnosis:diagnoseLeijiBattlefield({context,baseline}),counts:{gear:total(),card:total(),gem:total(),pair:total()},pairCoverage:[],top:[],topByMetric:{},flows:[],context:{mode:context?.mode,stage:context?.stage,manualOverride:context?.manualOverride===true,locked:context?.locked===true,flowLocked:context?.flowLocked===true},completed:false};task.report=report;task.context=context;report.status="scanning";report.completed=false;
    const progress=scanSignature?{signature:scanSignature,scope:scanScope,phase:same?prior.phase:0,offset:same?prior.offset:0,pairOrder:same?prior.pairOrder:pairSlots.map((_,i)=>i),pairStats:same?prior.pairStats:{},best,familyBest,report}:null;task.progress=progress;task.best=[...new Set([...best,...[...familyBest.values()].flat()])];
    const summaries=(r,kind)=>{
      observe(report.counts[kind],r);
      if(r.status!=="modelled"&&r.status!=="partial")return;
      const projected=modelGain(r.before,r.after,r.row,report.diagnosis),gain=typeof projected==="number"?projected:projected?.gain;
      const c=r.row;
      const candidate={kind,label:kind==="pair"?c.changes.map(x=>x.name).join(" + "):c.name,slot:c.slot??c.changes?.map(x=>x.slot).join("+"),gain,metric:projected?.metric??null,metrics:projected?.metrics??null,model:r.status,unknown:r.unknown??[]};
      for(const [metric,value] of Object.entries(projected?.metrics??{}))if(Number.isFinite(value)&&value>0){const top=report.topByMetric[metric]??=[];top.push({...candidate,metric,gain:value});top.sort(better);if(top.length>maxTop)top.length=maxTop}
      if(!Number.isFinite(gain))return;report.top.push(candidate);
      if(allowedCandidate(r)&&projected?.trialEligible===true&&(c.kind!=="pair"||c.changes?.length===2&&c.changes.every(x=>x.kind==="gear"&&!x.unchanged&&["weapon","shield"].includes(x.slot))&&new Set(c.changes.map(x=>x.slot)).size===2)&&gain>0){const entry={row:structuredClone(c),before:structuredClone(r.before),after:structuredClone(r.after),gain,primaryFitVerified:projected.primaryFitVerified===true,metric:candidate.metric,model:r.status,unknown:candidate.unknown,diagnosis:structuredClone(report.diagnosis)};best.push(entry);best.sort((a,b)=>Number(b.primaryFitVerified)-Number(a.primaryFitVerified)||b.gain-a.gain);if(best.length>24)best.length=24;const family=familyBest.get(kind)??[];family.push(entry);family.sort((a,b)=>Number(b.primaryFitVerified)-Number(a.primaryFitVerified)||b.gain-a.gain);if(family.length>4)family.length=4;familyBest.set(kind,family)}task.best=[...new Set([...best,...[...familyBest.values()].flat()])].sort((a,b)=>Number(b.primaryFitVerified)-Number(a.primaryFitVerified)||b.gain-a.gain);
      report.top.sort(better);if(report.top.length>maxTop)report.top.length=maxTop;
    };
    try{
      const scanPhase=async phase=>catalog.scan(hero,{...(phase?{kinds:[phase.kind],slots:[phase.slot],offset:progress.offset}:{}),batchSize,maxBatchSize,sliceMs,signal:controller.signal,evaluateRows:true,scanToken,yieldTask,onBatch:batch=>{
        if(!live()){controller.abort();return}
        for(const r of batch){const k=(r.row??r).kind;if(report.counts[k])summaries(r,k)}if(progress)progress.offset+=batch.length;
      }});
      if(progress){while(progress.phase<phases.length){const scanned=await scanPhase(phases[progress.phase]);if(!live()||scanned.aborted)return {status:"cancelled",reason:task.reason??"authority"};progress.phase++;progress.offset=0;} }
      else {const scanned=await scanPhase(null);if(!live()||scanned.aborted)return {status:"cancelled",reason:task.reason??"authority"};}
      const pairBaseline=catalog.baseline?.(hero);
      for(const [pairIndex,index] of (progress?.pairOrder??pairSlots.map((_,i)=>i)).entries()){const slots=pairSlots[index];
        if(progress&&progress.phase>phases.length+pairIndex)continue;
        if(catalog.scanPairs){
          const pairStats=progress?(progress.pairStats[index]??={count:0,legal:0,unknown:0}):null;
          const coverage=await catalog.scanPairs(hero,{slots,kinds:["gear"],includeUnavailable:false,distinctModel:true,evaluateRows:true,batchSize,maxBatchSize,sliceMs,signal:controller.signal,
            yieldTask:async()=>{await yieldTask();if(!live())controller.abort()},scanToken,offset:progress?.offset??0,onBatch:batch=>{if(!live()){controller.abort();return}for(const r of batch){summaries(r,"pair");if(pairStats){const c=r.row??r;pairStats.count++;pairStats.legal+=Number(c.legal===true);pairStats.unknown+=Number(c.legal===null)}}if(progress)progress.offset+=batch.length}});
          if(!live()||coverage.aborted){if(progress&&progress.offset===0){progress.pairOrder.push(...progress.pairOrder.splice(pairIndex,1));}return {status:"cancelled",reason:task.reason??"authority"};}
          report.pairCoverage.push({slots,...coverage,...(pairStats??{})});if(progress){progress.phase++;progress.offset=0;}
        }else{
          let n=0;
          for(const pair of catalog.pairs(hero,{slots,kinds:["gear"],includeUnavailable:false,distinctModel:true})){
            if(!live())return {status:"cancelled",reason:task.reason??"authority"};
            if(pair.legal===true&&pair.owned===true&&!pair.locked&&!pair.unchanged)summaries(catalog.evaluate(hero,pair,{baselineStats:pairBaseline}), "pair");
            else summaries(pair,"pair");
            if(++n%batchSize===0)await yieldTask();
          }
        }
      }
      report.flows=[];
      for(const row of flowCandidates?.()??[]){
        if(!live())return {status:"cancelled",reason:task.reason??"authority"};
        report.flows.push({focus:row.focus,skills:row.skills,primary:row.primary,secondary:row.secondary,ready:row.ready,reason:row.reason,model:row.model??null,requiresAtomicFlowReceipt:row.requiresAtomicFlowReceipt===true});
        await yieldTask();
      }
      if(!live())return {status:"cancelled",reason:task.reason??"authority"};
      resume=null;report.status="ready";report.completed=true;last=structuredClone(report);privateBest=(task.best??best).map(r=>({...r,context:structuredClone(context)}));return report;
    }catch(error){if(live()){last={...report,status:"incomplete",completed:false,reason:"native-analysis-failed"};return structuredClone(last)}return {status:"cancelled",reason:task.reason??"authority"}}
    finally{if(current===task)current=null}
  }
  return Object.freeze({analyze,cancel,snapshot,refreshDiagnosis,candidate:()=>privateBest[0]?structuredClone(privateBest[0]):null,candidates:()=>structuredClone(privateBest)});
}
