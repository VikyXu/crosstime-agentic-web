import { Engine } from "./runtime/engine.js";
import { TraceBus } from "./runtime/trace.js";
import { CITIES, findCity } from "./cities.js";
import { createActions, local, prettyDate, utcToday, validDate, nextDstDemoDate } from "./core.js";
import { state, bus, getContext } from "./state.js";
import { LocalPlanner, interpret, listNames, shiftText } from "./local-planner.js";

const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const MIN=60000,DAY=86400000;
const STORAGE="crosstime.byok.v1";
const colors=["#b5a2ff","#76e2c8","#ffcf85","#f5a0c8","#8fc5ff","#c5e48c","#ffab91","#a8afff"];
const agentNames={coordinator:"Coordinator",timezone_expert:"Time expert",fairness_advisor:"Fairness advisor"};
const toolNames={website_resolve_cities:"resolve_cities",website_find_overlap:"find_overlap",website_check_dst:"check_dst",website_convert_time:"convert_time"};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const view=createActions({getContext});
let overlap=null,dst=null,current=null;
let localEngine=null,byok=null,busy=false,ready=null;
let traceRows=new Map(),liveData={},protocolDocs=null,protocolTab="manifest",toastTimer;

function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function toast(message){const t=$("#toast");t.textContent=message;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,2800);}
function weekdayStart(){let d=utcToday();while([0,6].includes(new Date(d+"T00:00:00Z").getUTCDay()))d=new Date(Date.parse(d+"T00:00:00Z")+DAY).toISOString().slice(0,10);return d;}
const presets={
 launch:{cities:["San Francisco","London","Dubai","Tokyo"],date:weekdayStart,duration:60},
 standup:{cities:["New York","Berlin","Singapore"],date:weekdayStart,duration:30},
 atlantic:{cities:["New York","London","Lisbon"],date:weekdayStart,duration:60},
 dst:{cities:["Toronto","London","Sydney"],date:nextDstDemoDate,duration:45}
};
function categoryLabel(c){return c==="work"?"Working hours":c==="sleep"?"Night":"Early / late";}
function dayMark(p){return p.day_offset? `<sup>${esc(p.day_change)}</sup>`:"";}

function invalidateTrace(){
 if(busy)return;
 if($("#agent-answer").dataset.completed){
   $("#agent-answer").dataset.stale="true";
   let note=$("#stale-note");
   if(!note){note=el("p","stale-note","Your meeting details changed. Run the planner again to refresh this answer.");note.id="stale-note";$("#agent-answer").append(note);}
 }
}
function markCustom(){state.preset=null;}

function render(reset=false){
 overlap=view.find_overlap({});
 if(!overlap.ok){toast(overlap.reason);return;}
 if(reset||!state.selected_utc)state.selected_utc=overlap.candidates[0].utc;
 current=view.inspectInstant(Date.parse(state.selected_utc));
 dst=view.check_dst({time:state.selected_utc.slice(11,16),source_city:"UTC"});
 renderControls();renderTimeline();renderDST();renderResults();
}
function syncSelection(){
 current=view.inspectInstant(Date.parse(state.selected_utc));
 dst=view.check_dst({time:state.selected_utc.slice(11,16),source_city:"UTC"});
 updateTimelineSelection();renderDST();renderResults();
}
function renderControls(){
 $$("[data-preset]").forEach(b=>{const on=b.dataset.preset===state.preset;b.classList.toggle("active",on);b.setAttribute("aria-pressed",String(on));});
 $("#city-count").textContent=`${state.cities.length} ${state.cities.length===1?"city":"cities"}`;
 $("#city-list").innerHTML=state.cities.map((name,i)=>{
   const c=findCity(name),l=local(Date.now(),c.timezone);
   return `<div class="city-item"><span class="city-avatar" style="--city:${colors[i%colors.length]}">${esc(c.code)}</span><div class="city-name"><strong>${esc(c.name)}</strong><small>Now ${esc(l.time)} <span>·</span> ${esc(l.offset_label)}</small></div><button class="remove-city" data-remove="${esc(name)}" aria-label="Remove ${esc(name)}" ${state.cities.length===1?"disabled":""}>×</button></div>`;
 }).join("");
 $("#date").value=state.date;
 $$("[data-duration]").forEach(b=>{const on=Number(b.dataset.duration)===state.duration;b.classList.toggle("active",on);b.setAttribute("aria-pressed",String(on));});
 $("#work-start").value=String(state.work_start);$("#work-end").value=String(state.work_end);
 $("#add-city").disabled=state.cities.length>=8;
}

function renderTimeline(){
 const start=Date.parse(state.date+"T00:00:00Z");
 $("#date-kicker").textContent=`${prettyDate(state.date,{weekday:"long",month:"long",day:"numeric",year:"numeric"}).toUpperCase()} · UTC`;
 const shared=overlap.has_shared_work;
 const status=$("#overlap-status");
 status.className="overlap-status "+(shared?"shared":"compromise");
 status.textContent=shared?`${overlap.shared_windows.reduce((s,w)=>s+w.duration_minutes,0)/60}h shared`.replace(/(\d+\.\d{2,})h/,(_,n)=>Number(n).toFixed(1)+"h"):"Best compromise";
 $("#legend-overlap").textContent=shared?"Shared hours":"Fair alternatives";
 const windows=shared?overlap.shared_windows:overlap.candidates.map(c=>({start_utc:c.utc,end_utc:c.end_utc}));
 const highlights=windows.map(w=>{
   const left=(Date.parse(w.start_utc)-start)/DAY*100;
   const width=Math.min(100-left,(Date.parse(w.end_utc)-Date.parse(w.start_utc))/DAY*100);
   return `<span class="overlap-zone ${shared?"":"alternative"}" style="left:${left}%;width:${width}%"></span>`;
 }).join("");
 const ticks=[0,3,6,9,12,15,18,21,24].map(h=>`<span style="left:${h/24*100}%" class="${h%6?"minor":""}">${String(h).padStart(2,"0")}</span>`).join("");
 let html=`<div class="timeline-row axis"><div class="timeline-city muted">UTC</div><div class="axis-track">${ticks}</div></div>`;
 state.cities.forEach((name,i)=>{
   const city=findCity(name),p=current.participants[i];
   let segments=[],previous=null;
   for(let m=0;m<1440;m+=15){
     const l=local(start+m*MIN,city.timezone);
     const cat=l.minutes>=state.work_start*60&&l.minutes<state.work_end*60?"work":(l.hour>=22||l.hour<6)?"sleep":"edge";
     if(previous&&previous.cat===cat)previous.end=m+15;
     else{previous={start:m,end:m+15,cat};segments.push(previous);}
   }
   const bands=segments.map(s=>`<span class="band ${s.cat}" style="left:${s.start/14.4}%;width:${(s.end-s.start)/14.4}%"></span>`).join("");
   let labels="";
   for(let m=0;m<1440;m+=30){
     const l=local(start+m*MIN,city.timezone);
     if(l.minute===0&&[0,6,12,18].includes(l.hour)&&m>=30&&m<=1380)
       labels+=`<span class="band-label ${l.hour===0?"midnight":""}" style="left:${m/14.4}%">${l.time}</span>`;
   }
   html+=`<div class="timeline-row"><div class="timeline-city"><strong><i style="background:${colors[i%colors.length]}"></i><span>${esc(name)}</span></strong><small class="row-local" data-row="${i}">${esc(p.time)} ${p.day_offset?`<em>${esc(p.day_change)}</em>`:""}</small></div>
   <div class="band-track" role="slider" tabindex="0" aria-label="${esc(name)} meeting time" aria-valuemin="0" aria-valuemax="1425" aria-valuenow="${Math.round((Date.parse(state.selected_utc)-start)/MIN)}" aria-valuetext="${esc(p.time)} in ${esc(name)}" data-city="${esc(name)}">${bands}${labels}${highlights}<span class="selection-zone"></span></div></div>`;
 });
 $("#timeline").innerHTML=html;
 updateTimelineSelection();
 $("#hover-readout").replaceChildren();
 defaultReadout();
}
function defaultReadout(){
 const shared=overlap.has_shared_work;
 $("#hover-readout").textContent=shared?
  "Everyone is working "+overlap.shared_windows.map(w=>w.start_utc.slice(11,16)+"–"+w.end_utc.slice(11,16)).join(", ")+" UTC.":
  "No fully shared working hours today. Highlighted moments are the fairest compromises.";
}
function updateTimelineSelection(){
 const start=Date.parse(state.date+"T00:00:00Z"),m=(Date.parse(state.selected_utc)-start)/MIN;
 $$(".band-track").forEach((b,i)=>{
   const s=b.querySelector(".selection-zone");
   s.style.left=(m/14.4)+"%";s.style.width=Math.min(100-m/14.4,state.duration/14.4)+"%";
   for(const label of b.querySelectorAll(".band-label")){
     const pos=parseFloat(label.style.left)*14.4;
     const margin=innerWidth<760?100:48;
     label.style.visibility=(pos>m-margin&&pos<m+state.duration+margin)?"hidden":"visible";
   }
   b.setAttribute("aria-valuenow",String(m));
   b.setAttribute("aria-valuetext",`${current.participants[i].time} in ${current.participants[i].city}, ${current.utc_time} UTC`);
 });
 $$(".row-local").forEach((r,i)=>{const p=current.participants[i];r.innerHTML=`${esc(p.time)} ${p.day_offset?`<em>${esc(p.day_change)}</em>`:""}`;});
}
function selectInstant(t,manual=true){
 const start=Date.parse(state.date+"T00:00:00Z");
 const m=Math.max(0,Math.min(1425,Math.floor((t-start)/(15*MIN))*15));
 state.selected_utc=new Date(start+m*MIN).toISOString();
 syncSelection();
 if(manual)invalidateTrace();
}
function pointerTime(e,track){
 const r=track.getBoundingClientRect();
 const f=Math.max(0,Math.min(.9999,(e.clientX-r.left)/r.width));
 return Date.parse(state.date+"T00:00:00Z")+Math.floor(f*96)*15*MIN;
}

const sunIcon='<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="6"/><path d="M16 3v4m0 18v4M3 16h4m18 0h4M7 7l3 3m12 12 3 3M7 25l3-3m12-12 3-3"/></svg>';
function renderDST(){
 const b=$("#dst-banner");
 if(dst.has_transitions){
   const first=dst.transitions[0];
   const drift=first.fixed_utc_impact.find(x=>x.city===first.city);
   b.className="dst-banner";
   b.innerHTML=`<span class="dst-icon">${sunIcon}</span><div class="dst-copy"><strong>Daylight saving ahead <span>${dst.transitions.length} clock ${dst.transitions.length===1?"change":"changes"}</span></strong><p>${esc(first.city)} · ${esc(prettyDate(first.effective_date))} — your recurring meeting moves from <b>${esc(drift.before)}</b> to <b>${esc(drift.after)}</b> at fixed UTC.</p></div><button class="dst-button" id="dst-open">View changes <span>↗</span></button>`;
 }else{
   b.className="dst-banner stable";
   b.innerHTML=`<span class="dst-icon">${sunIcon}</span><div class="dst-copy"><strong>Steady clocks for the next 30 days</strong><p>No daylight saving changes for your selected cities.</p></div>`;
 }
}
function showDST(){
 if(!dst?.has_transitions)return;
 const rows=a=>a.map(x=>`<div class="dst-row"><span>${esc(x.city)}</span><span class="dst-change">${esc(x.before)} <i>→</i> ${esc(x.after)}</span><span class="shift ${x.shift_minutes?"changed":""}">${esc(shiftText(x.shift_minutes))}</span></div>`).join("");
 $("#dst-content").innerHTML=`<p class="drawer-intro">A recurring meeting fixed at <b>${esc(current.utc_time)} UTC</b> changes local time when clocks change. Calendar events anchored to a local city may behave differently; both views appear below.</p>`+
 dst.transitions.map(t=>`<section class="dst-event"><h3>${esc(t.city)} <span>${esc(prettyDate(t.effective_date,{weekday:"short",month:"short",day:"numeric"}))}</span></h3><p class="muted">Clocks move ${esc(t.direction)} from ${esc(t.local_before)} to ${esc(t.local_after)} (${esc(t.before_offset)} → ${esc(t.after_offset)}).</p>
 <div class="dst-columns"><div><h4>Keep ${esc(current.utc_time)} UTC</h4>${rows(t.fixed_utc_impact)}</div><div><h4>Keep local time in ${esc(dst.anchor_city)}</h4>${rows(t.anchored_impact)}</div></div></section>`).join("");
 $("#dst-dialog").showModal();
}

function renderResults(){
 const a=current.assessment,score=current.fairness_score;
 $("#score").textContent=score;
 $("#score-ring").style.setProperty("--score",score);
 $("#score-ring").style.setProperty("--score-color",score>=80?"#79e6cb":score>=55?"#ffcf85":"#f5a0b8");
 $("#score-ring").setAttribute("aria-label",`Fairness score ${score} out of 100`);
 $("#fairness-badge").textContent=a.badge;
 $("#fairness-badge").className="badge "+a.level;
 $("#selected-time").innerHTML=`${esc(current.utc_time)} <small>UTC</small>`;
 $("#fairness-text").textContent=a.explanation;
 $("#time-pills").innerHTML=current.participants.map((p,i)=>`<div class="time-pill ${esc(p.category)}" title="${esc(p.date)} · ${esc(categoryLabel(p.category))}"><span><i style="background:${colors[i%colors.length]}"></i>${esc(p.city)}</span><strong>${esc(p.time)}${p.day_offset?`<sup>${esc(p.day_change)}</sup>`:""}</strong><small>${p.working?"In hours":p.sleeping?"Night":"Off hours"}</small></div>`).join("");
 if(a.off_hours.length){
   const alt=overlap.candidates.find(c=>c.utc!==current.utc);
   $("#rotation-note").textContent=alt?`Share the load: try ${alt.utc_time} UTC next week (${alt.participants.filter(p=>!p.working).map(p=>p.city).length? listNames(alt.participants.filter(p=>!p.working).map(p=>p.city))+" off hours":"everyone in hours"}).`:a.rotation_suggestion;
 }else $("#rotation-note").textContent=a.weekend.length?"Everyone is within the selected hours, but this date is a weekend.":"A comfortable fit. Recheck this time when daylight saving changes.";
 $("#candidates").innerHTML=overlap.candidates.map((c,i)=>`<button class="candidate ${c.utc===state.selected_utc?"selected":""}" data-candidate="${esc(c.utc)}" aria-pressed="${c.utc===state.selected_utc}">
 <span class="candidate-rank">0${i+1}</span><span class="candidate-main"><strong>${esc(c.utc_time)} <small>UTC</small></strong><small>${c.shared_work?"Everyone in working hours":esc(c.participants.filter(p=>p.working).length+" of "+c.participants.length+" in working hours")}</small></span>
 <span class="candidate-score"><strong>${c.fairness_score}</strong><small>fairness</small></span></button>`).join("");
}

function closePicker(){$("#city-picker").hidden=true;$("#add-city").setAttribute("aria-expanded","false");}
function renderCityOptions(){
 const q=$("#city-search").value.trim().toLowerCase();
 const folded=s=>s.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const items=CITIES.filter(c=>!state.cities.includes(c.name)&&(!q||folded([c.name,c.country,c.timezone,...c.aliases].join(" ")).includes(folded(q))));
 $("#city-options").innerHTML=items.length?items.map(c=>`<button type="button" data-add="${esc(c.name)}"><span><strong>${esc(c.name)}</strong><small>${esc(c.country)}</small></span><span class="option-time">${esc(local(Date.now(),c.timezone).time)}</span></button>`).join(""):'<p class="muted">No matching cities.</p>';
}

/* Runtime */
async function makeEngine(config=null){
 const trace=new TraceBus();
 const engine=new Engine({originUrl:new URL("./",location.href).href.replace(/\/$/,""),trace,sandboxWorkerUrl:new URL("./runtime/sandbox-worker.js",location.href).href,
   ...(config?{byokKey:config.key,routerOverride:config.endpoint,modelOverride:config.model}:{})});
 await engine.loadTop();
 return engine;
}
function readBYOK(){
 try{
   const v=JSON.parse(sessionStorage.getItem(STORAGE)||"null");
   if(v&&v.key&&v.endpoint&&v.model)return v;
 }catch{}
 return null;
}
function updateMode(){
 $("#mode-text").textContent=byok?"Live AI · "+byok.model:"Ready · no key needed";
 $("#byok-label").textContent=byok?"AI connected":"AI settings";
}
function redact(value){
 let s=typeof value==="string"?value:JSON.stringify(value,null,2);
 if(s===undefined)return "";
 if(byok?.key)s=s.split(byok.key).join("[hidden]");
 return s;
}
function actionSummary(name,r){
 if(!r)return "";
 if(r.ok===false)return r.reason;
 switch(name){
 case "resolve_cities":return r.cities.map(c=>c.city).join(", ");
 case "find_overlap":return `3 options · best ${r.candidates[0].utc_time} UTC · ${r.candidates[0].fairness_score}/100`;
 case "check_dst":return r.has_transitions?`${r.transitions.length} clock change${r.transitions.length===1?"":"s"} in the next 30 days`:"No clock changes in the next 30 days";
 case "convert_time":return r.conversions.map(c=>`${c.city} ${c.time}`).join(" · ");
 default:return "";
 }
}
function clearTrace(){
 traceRows=new Map();$("#trace-list").replaceChildren();$("#trace-count").textContent="Running";
 $("#trace-details").open=true;
}
function traceEvent(e){
 if(e.kind!=="agent"&&e.kind!=="tool")return;
 let row=traceRows.get(e.id);
 if(!row&&e.phase==="start"){
   if(e.kind==="agent"){
     row=el("div","trace-agent");row.dataset.agent=e.agent;
     const parent= [...traceRows.entries()].reverse().find(([,r])=>r.classList.contains("trace-agent"));
     row.innerHTML=`<span class="trace-dot"></span><strong>${esc(e.agent)}</strong><small>${esc(e.agent==="coordinator"?"Starts planning":"Receives handoff")}</small>`;
     $$( ".agent-node" ).forEach(n=>n.classList.remove("working"));
     const n=$( `.agent-node[data-agent="${e.agent}"]` );if(n){n.classList.add("working","visited");}
     void parent;
   }else{
     const isAgent=Object.hasOwn(agentNames,e.tool);
     if(isAgent){
       row=el("div","trace-handoff");
       row.textContent=`coordinator → ${e.tool}`;
     }else{
       row=el("details","trace-tool");
       const summary=el("summary");
       summary.innerHTML=`<span class="tool-status">·</span><span><strong>${esc(toolNames[e.tool]||e.tool)}</strong><small>Calculating…</small></span><span class="chevron">⌄</span>`;
       row.append(summary,el("pre"));
     }
   }
   traceRows.set(e.id,row);$("#trace-list").append(row);
   $("#trace-count").textContent=`${[...traceRows.values()].filter(r=>r.classList.contains("trace-tool")).length} actions`;
   $("#trace-list").scrollTop=$("#trace-list").scrollHeight;
 }
 if(row&&e.phase==="end"){
   if(e.kind==="agent"){
     const n=$( `.agent-node[data-agent="${e.agent}"]` );n?.classList.remove("working");
     if(e.agent!=="coordinator")$(".agent-node[data-agent=coordinator]")?.classList.add("working");
   }else if(row.classList.contains("trace-tool")){
     row.classList.add(e.status==="error"?"error":"done");
     row.querySelector(".tool-status").textContent=e.status==="error"?"!":"✓";
     if(e.status==="error")row.querySelector("small").textContent=redact(e.error||"Action failed");
   }
 }
}
function attachTrace(engine){
 engine.trace.addEventListener("event",e=>{if(engine.activeView)traceEvent(e.detail);});
 const owner={engine};
 activeTrace=owner;
}
let activeTrace=null;
bus.addEventListener("action",e=>{
 const {name,args,result}=e.detail;
 liveData[name]={args,result};
 const engine=activeTrace?.engine;
 if(!engine?.activeView)return;
 const span=[...engine.trace.spans.values()].reverse().find(s=>s.kind==="tool"&&s.tool==="website_"+name&&s.status==="running");
 const row=span&&traceRows.get(span.id);
 if(row){
   row.querySelector("summary small").textContent=redact(actionSummary(name,result));
   row.querySelector("pre").textContent=redact({input:args,output:result});
 }
});

const prompts={
 plan:"Find the fairest time for my current team.",
 dst:"How will daylight saving changes affect our recurring meeting?",
 fairness:"Who takes on the late-night hours, and how should we rotate?",
 convert:"Convert selected time"
};
async function runAgent(text){
 text=String(text||"").trim();
 if(!text||busy)return;
 busy=true;setBusy(true);liveData={};clearTrace();
 $$(".agent-node").forEach(n=>n.classList.remove("working","visited"));
 const answer=$("#agent-answer");delete answer.dataset.completed;delete answer.dataset.stale;
 answer.innerHTML=`<div class="question">${esc(text)}</div><div class="thinking"><span></span><span></span><span></span> Finding the best moment…</div>`;
 let engine=null;
 try{
   await ready;
   if(!localEngine)throw new Error("The planner could not load. Refresh the page and try again.");
   engine=byok?await makeEngine(byok):localEngine;
   engine.resetHistory();
   attachTrace(engine);engine.activeView=true;
   const context=getContext();
   const plan=interpret(text,context);
   if(text===prompts.convert){
     plan.intent="convert";plan.time=state.selected_utc.slice(11,16);plan.source="UTC";
   }
   if(plan.intent==="dst"){
     plan.selected_utc=state.selected_utc;
     plan.changed=JSON.stringify(plan.args)!==JSON.stringify({cities:context.cities,date:context.date,duration:context.duration,work_start:context.work_start,work_end:context.work_end});
   }
   let result;
   if(byok){
     result=await engine.runTurn(text+"\n\nCurrent page selection (use unless the visitor specifies otherwise): "+JSON.stringify({...context,dates_note:"Times on the timeline are UTC.",utc_today:utcToday()}));
   }else{
     const original=engine.top.llm;
     engine.top.llm=new LocalPlanner(plan,engine.trace,{delay:matchMedia("(prefers-reduced-motion: reduce)").matches?0:100});
     try{result=await engine.runTurn(text);}finally{engine.top.llm=original;}
   }
   applyAgentResult(plan);
   answer.innerHTML=`<div class="question">${esc(text)}</div><div class="answer-label"><span>✦</span> Coordinator <small>${byok?"Live AI":"Local planning"}</small></div><p class="answer-text"></p>`;
   answer.querySelector(".answer-text").textContent=redact(result.text||"Planning complete.");
   answer.dataset.completed="true";
 }catch(error){
   answer.innerHTML=`<div class="question">${esc(text)}</div><p class="answer-text error-text"></p>`;
   answer.querySelector(".error-text").textContent=redact(error.message||"Something went wrong. Please try again.")+(byok?" Your settings are unchanged; retry or switch back to local mode.":"");
   $("#trace-count").textContent="Interrupted";
 }finally{
   if(engine)engine.activeView=false;
   busy=false;setBusy(false);
   $$(".agent-node").forEach(n=>n.classList.remove("working"));
   $("#trace-list").scrollTop=0;
 }
}
function applyAgentResult(plan){
 if(plan.intent==="unsupported"&&!byok)return;
 const resolved=liveData.resolve_cities?.result;
 const f=liveData.find_overlap,c=liveData.convert_time;
 const chosen=c?.result?.ok?c:null;
 if(!chosen&&!f?.result?.ok)return;
 const source=f?.result?.ok?f:chosen;
 const names=resolved?.ok?resolved.cities.map(x=>x.city):
   f?.result?.ok?f.result.cities:chosen?.result.conversions.map(x=>x.city);
 if(names?.length&&names.length<=8){
   const previous=state.cities.join("|");
   state.cities=[...names];
   if(previous!==names.join("|"))markCustom();
 }
 if(f?.result?.ok){
   if(state.date!==f.result.date)markCustom();
   state.date=f.result.date;
   state.duration=f.result.duration;
   state.work_start=f.result.work_start;
   state.work_end=f.result.work_end;
 }
 ensureDurationOption();
 const t=chosen?.result.utc||source.result.candidates?.[0]?.utc;
 if(t){
   const utcDate=t.slice(0,10);
   state.date=utcDate;
   state.selected_utc=t;
 }
 render(false);
}
function ensureDurationOption(){
 if(![30,45,60].includes(state.duration)){
   let b=$('[data-duration="'+state.duration+'"]');
   if(!b){b=el("button","",state.duration+" min");b.dataset.duration=String(state.duration);$("#duration").append(b);}
 }
 $$("#duration button").forEach(b=>{if(![30,45,60].includes(Number(b.dataset.duration))&&Number(b.dataset.duration)!==state.duration)b.remove();});
}
function setBusy(on){
 $("#chat-send").disabled=on;
 $$("[data-prompt]").forEach(b=>b.disabled=on);
 $(".workspace").inert=on;
 $(".presets").inert=on;
 $("#open-byok").disabled=on;$("#mode-pill").disabled=on;
 $("#agents").setAttribute("aria-busy",String(on));
}

/* Dialogs and settings */
function openDialog(id){const d=$(id);if(!d.open)d.showModal();}
const providers={
 openrouter:{endpoint:"https://openrouter.ai/api/v1",model:"openrouter/auto"},
 openai:{endpoint:"https://api.openai.com/v1",model:"gpt-4.1-mini"},
 otari:{endpoint:"https://api.otari.ai/api/v1",model:"alibaba/qwen3.8-flash"}
};
function openBYOK(){
 if(busy)return;
 $("#byok-error").textContent="";
 if(byok){
   $("#provider").value=byok.provider||"custom";$("#byok-endpoint").value=byok.endpoint;
   $("#byok-model").value=byok.model;$("#byok-key").value=byok.key;
 }else $("#byok-key").value="";
 $("#byok-dialog").hidden=false;
  $("#byok-key").focus();
}
function clearSavedKeyField(){
 if(byok?.key&&$("#byok-key").value===byok.key)$("#byok-key").value="";
}
$("#provider").addEventListener("change",()=>{
 const p=providers[$("#provider").value];
 // Do not reuse an already saved key for a different provider.
 clearSavedKeyField();
 if(p){$("#byok-endpoint").value=p.endpoint;$("#byok-model").value=p.model;}
 else{$("#byok-endpoint").value="";$("#byok-model").value="";$("#byok-endpoint").focus();}
});
$("#byok-endpoint").addEventListener("change",clearSavedKeyField);
$("#byok-form").addEventListener("submit",e=>{
 e.preventDefault();
 try{
   let endpoint=$("#byok-endpoint").value.trim().replace(/\/+$/,"").replace(/\/chat\/completions$/,"");
   const u=new URL(endpoint);
   const loop=["localhost","127.0.0.1","[::1]"].includes(u.hostname);
   if(u.protocol!=="https:"&&!(u.protocol==="http:"&&loop))throw new Error("Use an HTTPS endpoint, or HTTP only for a model on your own computer.");
   if(u.username||u.password||u.search||u.hash)throw new Error("Enter a base endpoint without credentials, query parameters, or a fragment.");
   const key=$("#byok-key").value.trim(),model=$("#byok-model").value.trim();
   if(!key||!model)throw new Error("Enter both a model and an API key.");
   const config={provider:$("#provider").value,endpoint:u.href.replace(/\/+$/,""),model,key};
   sessionStorage.setItem(STORAGE,JSON.stringify(config));
   byok=config;updateMode();$("#byok-dialog").hidden=true;toast("Your AI is ready for the next question.");
 }catch(err){$("#byok-error").textContent=err instanceof TypeError?"Enter a valid API endpoint.":err.message;}
});
$("#byok-clear").addEventListener("click",()=>{
 try{sessionStorage.removeItem(STORAGE);}catch{}
 byok=null;$("#byok-key").value="";updateMode();$("#byok-dialog").hidden=true;toast("Local mode is on. Your key was cleared.");
});

async function openProtocol(){
 openDialog("#protocol-dialog");
 $("#protocol-status").textContent="Reading published files…";
 try{
   await ready;
   const paths={manifest:"./agent-manifest.json",network:"./crosstime_planner.network.json",links:"./links.json"};
   const entries=await Promise.all(Object.entries(paths).map(async([k,p])=>{
     const r=await fetch(p,{cache:"no-store"});if(!r.ok)throw new Error(`Could not load ${p} (${r.status}).`);
     return [k,{data:await r.json(),status:r.status,cors:r.headers.get("Access-Control-Allow-Origin"),type:r.headers.get("Content-Type")}];
   }));
   protocolDocs=Object.fromEntries(entries);
   const actions=localEngine?localEngine.actions.catalog({base:localEngine.top.base,network:localEngine.top.network.name}):[];
   $("#protocol-status").className="protocol-status ok";
   $("#protocol-status").textContent=`✓ Official browser runtime loaded · 3 agents · ${actions.length} read-only actions`;
   renderProtocol();
 }catch(err){$("#protocol-status").className="protocol-status";$("#protocol-status").textContent=err.message;}
}
function renderProtocol(){
 $("#byok-dialog .close-dialog").addEventListener("click",()=>{$("#byok-dialog").hidden=true;$("#open-byok").focus();});
document.addEventListener("keydown",e=>{
 if(e.key==="Escape"&&!$("#byok-dialog").hidden){$("#byok-dialog").hidden=true;$("#open-byok").focus();}
});
document.addEventListener("click",e=>{
 if(!$("#byok-dialog").hidden&&!e.composedPath().includes($("#byok-dialog"))&&!e.composedPath().includes($("#open-byok"))&&!e.composedPath().includes($("#mode-pill")))
   $("#byok-dialog").hidden=true;
});
$$("[data-doc]").forEach(b=>{const on=b.dataset.doc===protocolTab;b.classList.toggle("active",on);b.setAttribute("aria-selected",String(on));});
 const box=$("#protocol-content");box.replaceChildren();
 if(!protocolDocs)return;
 if(protocolTab==="actions"){
   const actions=localEngine.actions.catalog({base:localEngine.top.base,network:localEngine.top.network.name});
   for(const a of actions){
     const row=el("div","protocol-action");
     const info=el("div");info.append(el("strong","",a.name),el("p","",a.description));
     const b=el("button","secondary small","Run action");
     const out=el("pre");out.hidden=true;
     b.addEventListener("click",async()=>{
       b.disabled=true;
       try{
         const plan=localEngine.actions.prepare({kind:"action",action:a.ref,arguments:{}});
         const receipts=await localEngine.actions.execute(plan,async()=>a.effect==="read",crypto.randomUUID());
         out.textContent=JSON.stringify(receipts,null,2);out.hidden=false;
       }catch(e){out.textContent=e.message;out.hidden=false;}
       finally{b.disabled=false;}
     });
     row.append(info,b,out);box.append(row);
   }
 }else{
   const d=protocolDocs[protocolTab];
   box.append(el("p","protocol-meta",`HTTP ${d.status} · ${d.type||"unknown content type"} · CORS: ${d.cors||"not exposed"}`),el("pre","protocol-json",JSON.stringify(d.data,null,2)));
 }
}

/* Calendar export */
function planText(){
 return `CrossTime AI meeting · ${state.date} · ${state.duration} minutes\n`+current.participants.map(p=>`${p.city}: ${p.date} ${p.time} (${p.utc_offset})`).join("\n")+`\nFairness: ${current.fairness_score}/100`;
}
function downloadCalendar(){
 const stamp=s=>new Date(s).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
 const content=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//CrossTime AI//Agentic Web Demo//EN","CALSCALE:GREGORIAN","BEGIN:VEVENT",
 "UID:"+crypto.randomUUID()+"@crosstime.local","DTSTAMP:"+stamp(new Date()),"DTSTART:"+stamp(current.utc),"DTEND:"+stamp(current.end_utc),
 "SUMMARY:CrossTime meeting","DESCRIPTION:"+("Participants: "+state.cities.join(", ")).replace(/,/g,"\\,"),"END:VEVENT","END:VCALENDAR",""].join("\r\n");
 const url=URL.createObjectURL(new Blob([content],{type:"text/calendar;charset=utf-8"}));
 const a=el("a");a.href=url;a.download="crosstime-meeting.ics";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 toast("Calendar file downloaded.");
}

/* Events */
$(".preset-list").addEventListener("click",e=>{
 const b=e.target.closest("[data-preset]");if(!b||busy)return;
 const p=presets[b.dataset.preset];
 Object.assign(state,{cities:[...p.cities],date:p.date(),duration:p.duration,work_start:9,work_end:18,selected_utc:null,preset:b.dataset.preset});
 closePicker();ensureDurationOption();render(true);invalidateTrace();
});
$("#city-list").addEventListener("click",e=>{
 const b=e.target.closest("[data-remove]");if(!b||state.cities.length<=1)return;
 state.cities=state.cities.filter(c=>c!==b.dataset.remove);markCustom();render(true);invalidateTrace();renderCityOptions();
});
$("#add-city").addEventListener("click",()=>{
 const open=$("#city-picker").hidden;$("#city-picker").hidden=!open;$("#add-city").setAttribute("aria-expanded",String(open));
 if(open){$("#city-search").value="";renderCityOptions();$("#city-search").focus();}
});
$("#city-search").addEventListener("input",renderCityOptions);
$("#city-options").addEventListener("click",e=>{
 const b=e.target.closest("[data-add]");if(!b||state.cities.length>=8)return;
 state.cities.push(b.dataset.add);markCustom();closePicker();render(true);invalidateTrace();$("#add-city").focus();
});
document.addEventListener("click",e=>{
 if(!e.target.closest(".add-city"))closePicker();
 if(e.target.closest("#dst-open"))showDST();
});
$("#date").addEventListener("change",e=>{
 if(!validDate(e.target.value)){e.target.value=state.date;toast("Choose a valid date between 1900 and 2100.");return;}
 state.date=e.target.value;markCustom();render(true);invalidateTrace();
});
$("#duration").addEventListener("click",e=>{
 const b=e.target.closest("[data-duration]");if(!b)return;
 state.duration=Number(b.dataset.duration);ensureDurationOption();render(true);invalidateTrace();
});
for(const id of ["work-start","work-end"])$("#"+id).addEventListener("change",()=>{
 const s=Number($("#work-start").value),e=Number($("#work-end").value);
 if(s>=e){toast("Working hours must end after they start.");renderControls();return;}
 state.work_start=s;state.work_end=e;render(true);invalidateTrace();
});
$("#timeline").addEventListener("click",e=>{const t=e.target.closest(".band-track");if(t)selectInstant(pointerTime(e,t));});
$("#timeline").addEventListener("pointermove",e=>{
 const t=e.target.closest(".band-track");if(!t)return;
 const time=pointerTime(e,t),info=view.inspectInstant(time);
 $("#hover-readout").textContent=info.utc_time+" UTC   ·   "+info.participants.map(p=>p.city+" "+p.time+(p.day_offset?" "+p.day_change:"")).join("   ·   ")+"   ·   "+info.fairness_score+"/100";
});
$("#timeline").addEventListener("pointerleave",defaultReadout);
$("#timeline").addEventListener("keydown",e=>{
 const t=e.target.closest(".band-track");if(!t)return;
 const now=Date.parse(state.selected_utc),start=Date.parse(state.date+"T00:00:00Z");
 const map={ArrowRight:now+15*MIN,ArrowUp:now+15*MIN,ArrowLeft:now-15*MIN,ArrowDown:now-15*MIN,PageUp:now+60*MIN,PageDown:now-60*MIN,Home:start,End:start+1425*MIN};
 if(e.key in map){e.preventDefault();selectInstant(map[e.key]);}
});
$("#candidates").addEventListener("click",e=>{const b=e.target.closest("[data-candidate]");if(b)selectInstant(Date.parse(b.dataset.candidate));});
$$("[data-prompt]").forEach(b=>b.addEventListener("click",()=>runAgent(prompts[b.dataset.prompt])));
$("#chat-form").addEventListener("submit",e=>{e.preventDefault();const text=$("#chat-input").value.trim();if(text&&!busy){$("#chat-input").value="";runAgent(text);}});
$("#open-byok").addEventListener("click",openBYOK);$("#mode-pill").addEventListener("click",openBYOK);
$("#open-protocol").addEventListener("click",openProtocol);$("#about-protocol").addEventListener("click",openProtocol);
$$("[data-doc]").forEach(b=>b.addEventListener("click",()=>{protocolTab=b.dataset.doc;renderProtocol();}));
$$("dialog").forEach(d=>{
 d.querySelector(".close-dialog").addEventListener("click",()=>d.close());
 d.addEventListener("click",e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
});
$("#download-calendar").addEventListener("click",downloadCalendar);
$("#copy-plan").addEventListener("click",async()=>{
 try{await navigator.clipboard.writeText(planText());toast("Meeting details copied.");}
 catch{toast("Copying is unavailable in this browser. Download a calendar file instead.");}
});

for(let h=0;h<=23;h++)$("#work-start").add(new Option(String(h).padStart(2,"0")+":00",String(h)));
for(let h=1;h<=24;h++)$("#work-end").add(new Option(String(h).padStart(2,"0")+":00",String(h)));
state.date=weekdayStart();
byok=readBYOK();updateMode();render(true);
setInterval(()=>{
 // Refresh current clocks without disrupting keyboard focus.
 $$("#city-list .city-item").forEach((row,i)=>{const c=findCity(state.cities[i]);if(c){const l=local(Date.now(),c.timezone);row.querySelector("small").innerHTML=`Now ${esc(l.time)} <span>·</span> ${esc(l.offset_label)}`;}});
},30000);

ready=makeEngine().then(engine=>{localEngine=engine;document.body.dataset.runtime="ready";})
 .catch(error=>{$("#mode-text").textContent="Planner unavailable";$("#agent-answer").textContent="The planner could not load. Please refresh the page.";console.error(error);});

// Public page interface: external in-page clients use the same official runtime.
window.CrossTime=Object.freeze({
 ready,
 get state(){return getContext();},
 async run(text){return runAgent(text);},
 async invoke(name,args={}){
   await ready;
   const a=localEngine.actions.catalog({base:localEngine.top.base,network:localEngine.top.network.name}).find(x=>x.name===name);
   if(!a)throw new Error("Unknown action: "+name);
   const plan=localEngine.actions.prepare({kind:"action",action:a.ref,arguments:args});
   return (await localEngine.actions.execute(plan,async()=>a.effect==="read",crypto.randomUUID()))[0];
 }
});
