import { citiesInText } from "./cities.js";
import { addDays, local, prettyDate, validDate, utcToday } from "./core.js";

export function interpret(text,ctx){
 const q=String(text||"").trim();
 const out={cities:[...ctx.cities],date:ctx.date,duration:ctx.duration,work_start:ctx.work_start,work_end:ctx.work_end};
 const found=citiesInText(q);
 if(found.length)out.cities=found;
 const iso=q.match(/\b\d{4}-\d{2}-\d{2}\b/);
 if(iso)out.date=iso[0];
 else if(/\btomorrow\b|明天/i.test(q))out.date=addDays(utcToday(),1);
 else if(/\btoday\b|今天/i.test(q))out.date=utcToday();
 const dur=q.match(/\b(\d{1,3})\s*[- ]?\s*(?:minutes?|mins?|m)\b/i);
 if(dur)out.duration=Number(dur[1]);
 else if(/\b(?:one|1|an?)\s+hour\b/i.test(q))out.duration=60;
 else if(/\bhalf\s+(?:an\s+)?hour\b/i.test(q))out.duration=30;
 let intent="plan";
 if(/\b(book|invite|cancel|reschedule)\b|send (?:an? )?(?:invite|invitation)/i.test(q)&&!/^who\b/i.test(q))intent="unsupported";
 else if(/daylight|\bdst\b|clocks?\b|夏令时/i.test(q))intent="dst";
 else if(/late[- ]night|who (?:takes|bears)|rotat|fairness|公平|深夜/i.test(q))intent="fairness";
 else if(/\bconvert\b|what time|换算|几点/i.test(q))intent="convert";

 let time=null,source=null;
 const tm=q.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i)||q.match(/\b(\d{1,2}):(\d{2})\b/);
 if(tm){
   let h=Number(tm[1]),m=Number(tm[2]||0);
   const ap=(tm[3]||"").toLowerCase();
   if(ap==="pm"&&h<12)h+=12;
   if(ap==="am"&&h===12)h=0;
   time=`${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}`;
   const after=q.slice(tm.index+tm[0].length);
   const lead=after.match(/^\s*(?:in\s+)?(?:UTC\b)/i);
   if(lead)source="UTC";
   else{
     const tail=citiesInText(after.split(/[,;]/)[0].split(/\bfor\b|\bacross\b|\bto\b|\binto\b/i)[0]);
     if(tail.length)source=tail[0];
     else{
       const before=q.slice(0,tm.index);
       const prior=citiesInText(before);
       source=/\bUTC\b/i.test(before.slice(-8))?"UTC":(prior.length&&/\b(?:in|at)\b/i.test(before)?prior.at(-1):"UTC");
     }
   }
 }
 return {args:out,intent,time,source,query:q};
}

export function listNames(a){return a.length<=1?(a[0]||""):a.slice(0,-1).join(", ")+" and "+a.at(-1);}
export function shiftText(m){
 if(!m)return "No change";
 const a=Math.abs(m),h=Math.floor(a/60),r=a%60;
 return `${m>0?"+":"−"}${h?h+"h":""}${h&&r?" ":""}${r?r+"m":""}`;
}

export function composeAnswer(data,plan){
 const {find_overlap:f,check_dst:d,convert_time:c}=data;
 if(!c)return "I couldn't calculate this meeting. Try another date or city.";
 const chosen=plan.intent==="convert"?c:null;
 const best=f?.candidates?.[0];
 const score=c.fairness.score;
 const times=c.conversions.map(p=>`${p.city} ${p.time}${p.day_change!=="0d"?" ("+p.day_change+")":""}`).join(" · ");
 const utc=c.utc.slice(11,16);
 if(plan.intent==="dst"){
   if(!d?.has_transitions)return `No daylight saving changes are coming up in the next 30 days for these cities. Your ${utc} UTC meeting stays consistent across the group.`;
   const first=d.transitions[0];
   const changed=first.fixed_utc_impact.filter(x=>x.shift_minutes).map(x=>`${x.city} moves from ${x.before} to ${x.after}`).join(", ");
   return `${d.summary} On ${prettyDate(first.effective_date)}, ${changed} if you keep the same ${utc} UTC meeting time. Recheck recurring meetings after each clock change.`;
 }
 if(plan.intent==="fairness"){
   return `${utc} UTC is the fairest option, scoring ${score}/100. ${c.fairness.explanation} ${c.fairness.rotation_suggestion}`;
 }
 if(chosen){
   return [`${utc} UTC on ${prettyDate(c.utc.slice(0,10))}: ${times}.`,...c.notes].join(" ");
 }
 const prefix=f?.has_shared_work?"Your best shared time":"The fairest compromise";
 const dst=d?.has_transitions?` Heads-up: ${listNames([...new Set(d.transitions.map(t=>t.city))])} ${new Set(d.transitions.map(t=>t.city)).size===1?"changes":"change"} clocks within 30 days.`:"";
 return `${prefix} is ${utc} UTC on ${prettyDate(best?.utc.slice(0,10)||c.utc.slice(0,10))}, with a fairness score of ${score}/100. ${times}.${dst}`;
}

// A deterministic, in-browser decision adapter. The official Engine still loads
// the published network and dispatches every handoff and grounded action.
export class LocalPlanner {
 constructor(plan,trace,{delay=90}={}){
   this.plan=plan;this.trace=trace;this.delay=delay;this.data={};this.seq=0;
   this.baseUrl="local";this.mock=true;this.apiKey="";this.publisherFunded=false;
 }
 call(name,args,parentSpan){
   const id=`local_${++this.seq}_`;
   return {id:id+name,type:"function",function:{name,arguments:JSON.stringify(args)}};
 }
 async chat({messages,tools,parentSpan,signal}){
   signal?.throwIfAborted();
   if(this.delay)await new Promise(r=>setTimeout(r,this.delay));
   signal?.throwIfAborted();
   const sys=String(messages[0]?.content||"");
   const agent=sys.match(/^Agent: (coordinator|timezone_expert|fairness_advisor)/)?.[1];
   const done=new Map();
   for(const m of messages){
     if(m.role!=="tool")continue;
     let v;try{v=JSON.parse(m.content);}catch{v={text:String(m.content)};}
     done.set(m.name,v);
     if(m.name?.startsWith("website_")&&v?.result)this.data[m.name.slice(8)]=v.result;
   }
   const reply=content=>({content,toolCalls:[],finishReason:"stop",usage:null,model:"local-deterministic"});
   const use=(name,args)=>{
     if(!tools?.some(t=>t.function?.name===name))throw new Error(`The published network does not allow this agent to call ${name}.`);
     return {content:"",toolCalls:[this.call(name,args)],finishReason:"tool_calls",usage:null,model:"local-deterministic"};
   };
   const p=this.plan,a=p.args;
   for(const [name,v] of done){
     if(name.startsWith("website_")){
       if(v.status!=="succeeded"||!v.result||v.result.ok===false)
         return reply(JSON.stringify({error:v.result?.reason||v.error||v.message||"The timezone action could not complete."}));
     }
   }
   if(agent==="coordinator"){
     if(p.intent==="unsupported")return reply("I can find and compare meeting times, but I can't book meetings or send invitations. You can download the selected time as a calendar file from the timeline.");
     if(!done.has("timezone_expert"))return use("timezone_expert",{request:JSON.stringify({query:p.query,...a})});
     let tz;try{tz=JSON.parse(done.get("timezone_expert").text);}catch{tz={};}
     if(tz.error)return reply(tz.error);
     if(!done.has("fairness_advisor"))return use("fairness_advisor",{request:JSON.stringify({query:p.query,...a,recommended_utc:this.data.convert_time?.utc})});
     return reply(composeAnswer(this.data,p));
   }
   if(agent==="timezone_expert"){
     if(!done.has("website_resolve_cities"))return use("website_resolve_cities",{cities:a.cities});
     const resolved=this.data.resolve_cities.cities.map(c=>c.city);
     const common={...a,cities:resolved};
     if(!done.has("website_find_overlap"))return use("website_find_overlap",common);
     let utc;
     if(p.intent==="dst"&&p.selected_utc&&!p.changed)utc=p.selected_utc;
     else utc=this.data.find_overlap.candidates[0].utc;
     let conversion={...common,time:utc.slice(11,16),source_city:"UTC"};
     if(p.time)conversion={...common,time:p.time,source_city:p.source||"UTC"};
     if(!done.has("website_check_dst")){
       // DST scans start at the beginning of the UTC day. Local conversion may
       // cross that boundary; keep the requested source time consistent.
       return use("website_check_dst",conversion);
     }
     if(!done.has("website_convert_time"))return use("website_convert_time",conversion);
     return reply(JSON.stringify({cities:resolved,recommended_utc:this.data.convert_time.utc,dst:this.data.check_dst.summary}));
   }
   if(agent==="fairness_advisor"){
     if(!done.has("website_find_overlap"))return use("website_find_overlap",{...a,cities:this.data.resolve_cities?.cities.map(c=>c.city)||a.cities});
     const f=this.data.find_overlap;
     return reply(JSON.stringify({assessment:this.data.convert_time?.fairness||f.candidates[0].assessment}));
   }
   throw new Error("The published network does not match the CrossTime AI planner.");
 }
}
