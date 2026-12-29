// Deterministic timezone calculations powered by native Intl.DateTimeFormat.
import { CITIES, DEFAULT_CITIES, findCity } from "./cities.js";

const MIN=60000, HOUR=3600000, DAY=86400000;
const formats=new Map();
function formatter(zone){
 if(!formats.has(zone)) formats.set(zone,new Intl.DateTimeFormat("en-CA",{
   timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",
   minute:"2-digit",second:"2-digit",hourCycle:"h23",weekday:"short",timeZoneName:"short"
 }));
 return formats.get(zone);
}
export function local(instant,zone){
 const t=typeof instant==="number"?instant:Date.parse(instant);
 const p={};
 for(const x of formatter(zone).formatToParts(new Date(t))) p[x.type]=x.value;
 const date=`${p.year}-${p.month}-${p.day}`;
 const hour=Number(p.hour)%24, minute=Number(p.minute);
 const wall=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),hour,minute,Number(p.second));
 const offset=Math.round((wall-Math.floor(t/1000)*1000)/MIN);
 return {date,time:`${pad(hour)}:${pad(minute)}`,hour,minute,minutes:hour*60+minute,weekday:p.weekday,offset,offset_label:offsetLabel(offset),abbreviation:p.timeZoneName};
}
export const pad=n=>String(n).padStart(2,"0");
export function offsetLabel(o){
 const a=Math.abs(o);
 return `UTC${o<0?"−":"+"}${pad(Math.floor(a/60))}:${pad(a%60)}`;
}
export function addDays(date,n){return new Date(Date.parse(date+"T00:00:00Z")+n*DAY).toISOString().slice(0,10);}
export function dayDiff(a,b){return Math.round((Date.parse(a+"T00:00:00Z")-Date.parse(b+"T00:00:00Z"))/DAY);}
export function validDate(s){return typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s&&s>="1900-01-01"&&s<="2100-12-31";}
export const utcToday=()=>new Date().toISOString().slice(0,10);
export function prettyDate(date,opts={weekday:"short",month:"short",day:"numeric"}){
 return new Intl.DateTimeFormat("en-US",{...opts,timeZone:"UTC"}).format(new Date(date+"T00:00:00Z"));
}
export function clock(minutes){const m=((Math.round(minutes)%1440)+1440)%1440;return `${pad(Math.floor(m/60))}:${pad(m%60)}`;}
function parseTime(time){
 if(typeof time!=="string")return null;
 const m=time.trim().match(/^(\d{1,2}):(\d{2})$/);
 if(!m||+m[1]>23||+m[2]>59)return null;
 return +m[1]*60+ +m[2];
}

// Convert a wall-clock time to UTC. Gaps move forward by the gap length;
// ambiguous autumn times use the earlier occurrence and report both.
export function zonedInstant(date,time,zone){
 const mins=parseTime(time);
 if(!validDate(date)||mins===null) throw new Error("Use a valid date (YYYY-MM-DD) and time (HH:MM).");
 const wall=Date.parse(date+"T00:00:00Z")+mins*MIN;
 const offsets=new Set();
 for(const h of [-36,-24,-12,0,12,24,36]) offsets.add(local(wall+h*HOUR,zone).offset);
 const candidates=[...offsets].map(o=>wall-o*MIN);
 const exact=[...new Set(candidates.filter(t=>{const l=local(t,zone);return l.date===date&&l.minutes===mins;}))].sort((a,b)=>a-b);
 if(exact.length)return {instant:exact[0],ambiguous:exact.length>1,alternatives:exact,nonexistent:false};
 const later=candidates.filter(t=>t>=wall-14*HOUR).sort((a,b)=>a-b);
 // Before-transition offset maps a nonexistent time to the corresponding time after the gap.
 const before=local(wall-DAY,zone).offset;
 const shifted=wall-before*MIN;
 const l=local(shifted,zone);
 const shiftedWall=Date.parse(l.date+"T00:00:00Z")+l.minutes*MIN;
 return {instant:shiftedWall>wall?shifted:(later[0]??shifted),ambiguous:false,alternatives:[],nonexistent:true};
}

export function transitions(zone,start,end){
 const out=[];
 if(end<=start)return out;
 let prev=start, prevOff=local(prev,zone).offset;
 for(let t=Math.min(start+6*HOUR,end); ; t=Math.min(t+6*HOUR,end)){
   const off=local(t,zone).offset;
   if(off!==prevOff){
     let lo=prev,hi=t;
     while(hi-lo>MIN){
       const mid=Math.floor((lo+hi)/2/MIN)*MIN;
       if(mid<=lo||mid>=hi)break;
       if(local(mid,zone).offset===prevOff)lo=mid;else hi=mid;
     }
     // The transition occurs at 'hi' if minute boundaries are reached.
     if(hi-lo>1 && local(lo,zone).offset!==prevOff) hi=lo;
     const after=local(hi,zone).offset;
     out.push({instant:hi,before:prevOff,after,shift:after-prevOff});
     prevOff=off;
   }
   prev=t;
   if(t>=end)break;
 }
 return out;
}

function transitionDay(zone,date){
 const start=Date.parse(date+"T00:00:00Z")-15*HOUR;
 return transitions(zone,start,start+54*HOUR).filter(tr=>local(tr.instant,zone).date===date);
}

const contextDefaults=()=>({cities:[...DEFAULT_CITIES],date:utcToday(),duration:60,work_start:9,work_end:18});
function fail(reason,field){const e=new Error(reason);e.field=field;e.expected=true;throw e;}

export function createActions({getContext=contextDefaults,onResult=()=>{}}={}){
 function ctx(args={}){
   const c=getContext();
   const names=args.cities??c.cities;
   if(!Array.isArray(names)||!names.length||names.length>12)fail("Choose between 1 and 12 cities.","cities");
   const cities=[],unknown=[];
   for(const n of names){
     const city=findCity(n);
     if(!city)unknown.push(n);
     else if(!cities.some(x=>x.name===city.name))cities.push(city);
   }
   if(unknown.length)fail(`Unknown city or timezone: ${unknown.join(", ")}. Try a city name, airport code, or IANA timezone.`,"cities");
   const date=args.date??c.date;
   if(!validDate(date))fail("Choose a valid date between 1900 and 2100.","date");
   const duration=args.duration??c.duration??60;
   const work_start=args.work_start??c.work_start??9;
   const work_end=args.work_end??c.work_end??18;
   if(!Number.isInteger(duration)||duration<15||duration>240)fail("Duration must be between 15 and 240 minutes.","duration");
   if(!Number.isInteger(work_start)||!Number.isInteger(work_end)||work_start<0||work_end>24||work_start>=work_end)fail("Working hours must start before they end.","work_start");
   return {cities,date,duration,work_start,work_end};
 }
 function describe(city,t,baseDate,hours){
   const l=local(t,city.timezone), diff=dayDiff(l.date,baseDate);
   const category=classify(l.minutes,hours.work_start,hours.work_end);
   return {city:city.name,country:city.country,timezone:city.timezone,date:l.date,time:l.time,weekday:l.weekday,
     utc_offset:l.offset_label,abbreviation:l.abbreviation,day_offset:diff,
     day_change:diff>0?`+${diff}d`:diff<0?`${diff}d`:"0d",category};
 }
 function instantFor(args,c){
   if(args.time===undefined) return {instant:null};
   const sourceName=args.source_city??c.cities[0].name;
   const source=findCity(sourceName);
   if(!source)fail(`Unknown source city: ${sourceName}.`,"source_city");
   const time=parseTime(args.time);
   if(time===null)fail("Use a 24-hour time in HH:MM format.","time");
   return {...zonedInstant(c.date,clock(time),source.timezone),source};
 }
 function evaluate(t,c){
   const start=Date.parse(c.date+"T00:00:00Z");
   const samples=[];
   for(let m=0;m<c.duration;m+=15)samples.push(t+m*MIN);
   if((c.duration%15)!==0)samples.push(t+(c.duration-1)*MIN);
   else samples.push(t+(c.duration-1)*MIN);
   const per=c.cities.map(city=>{
     let lowest=100, sleep=false, work=true, sum=0;
     for(const s of [...new Set(samples)]){
       const sc=comfort(local(s,city.timezone).minutes,c.work_start,c.work_end);
       lowest=Math.min(lowest,sc.score);sum+=sc.score;
       if(sc.category==="sleep")sleep=true;
       if(sc.category!=="work")work=false;
     }
     const n=new Set(samples).size;
     const d=describe(city,t,c.date,c);
     const weekend=[ "Sat","Sun"].includes(d.weekday);
     return {...d,comfort:Math.round(lowest*.7+(sum/n)*.3),working:work,sleeping:sleep,weekend};
   });
   const scores=per.map(p=>p.comfort);
   const avg=scores.reduce((a,b)=>a+b,0)/scores.length;
   const min=Math.min(...scores),max=Math.max(...scores);
   const score=Math.max(0,Math.min(100,Math.round(avg*.65+min*.25+ (100-(max-min))*.10)));
   return {utc:new Date(t).toISOString(),end_utc:new Date(t+c.duration*MIN).toISOString(),
     utc_time:local(t,"UTC").time,duration:c.duration,fairness_score:score,
     shared_work:per.every(p=>p.working),participants:per};
 }

 function resolve_cities(args={}){
   const names=args.cities??getContext().cities;
   if(!names.length)fail("Provide at least one city.","cities");
   const now=Date.now(),seen=new Set(),cities=[],unresolved=[];
   for(const n of names){
     const city=findCity(n);
     if(!city){
       const q=String(n).toLowerCase().slice(0,3);
       unresolved.push({input:n,suggestions:CITIES.filter(c=>c.name.toLowerCase().startsWith(q)).slice(0,3).map(c=>c.name)});
       continue;
     }
     if(seen.has(city.name))continue;
     seen.add(city.name);
     const l=local(now,city.timezone);
     cities.push({input:n,city:city.name,country:city.country,timezone:city.timezone,current_date:l.date,current_time:l.time,utc_offset:l.offset_label,abbreviation:l.abbreviation});
   }
   return {ok:cities.length>0&&unresolved.length===0,...(unresolved.length?{reason:"Some cities could not be resolved.",field:"cities"}:{}),cities,unresolved};
 }

 function convert_time(args={}){
   const c=ctx(args);
   let r=instantFor(args,c);
   if(r.instant===null){
     const cc=getContext();
     r=cc.selected_utc&&cc.date===c.date?{instant:Date.parse(cc.selected_utc),source:findCity("UTC")}:zonedInstant(c.date,"14:00","UTC");
     if(!r.source)r.source=findCity("UTC");
   }
   const t=r.instant, utcDate=local(t,"UTC").date, baseDate=local(t,r.source.timezone).date;
   const notes=[];
   if(r.nonexistent)notes.push("The requested local time does not exist because clocks move forward. The time was moved forward by the length of the gap.");
   if(r.ambiguous)notes.push("The requested local time occurs twice because clocks move back. The earlier occurrence was used.");
   return {ok:true,utc:new Date(t).toISOString(),end_utc:new Date(t+c.duration*MIN).toISOString(),source_city:r.source.name,
     reference_date:baseDate,utc_date:utcDate,ambiguous:!!r.ambiguous,nonexistent:!!r.nonexistent,notes,
     conversions:c.cities.map(city=>describe(city,t,baseDate,c)),
     fairness:summarize(evaluate(t,c),c)};
 }

 function find_overlap(args={}){
   const c=ctx(args), start=Date.parse(c.date+"T00:00:00Z");
   const all=[];
   for(let m=0;m<1440;m+=15)all.push(evaluate(start+m*MIN,c));
   const windows=[];
   for(let i=0;i<all.length;i++){
     if(!all[i].shared_work)continue;
     let j=i;
     while(j+1<all.length&&all[j+1].shared_work&&Date.parse(all[j+1].utc)<=Date.parse(all[j].utc)+(c.duration)*MIN)j++;
     const s=Date.parse(all[i].utc),e=Date.parse(all[j].end_utc);
     if(windows.length&&s<=Date.parse(windows.at(-1).end_utc)){
       windows.at(-1).end_utc=new Date(Math.max(e,Date.parse(windows.at(-1).end_utc))).toISOString();
     }else windows.push({start_utc:new Date(s).toISOString(),end_utc:new Date(e).toISOString()});
     i=j;
   }
   for(const w of windows){
     w.duration_minutes=Math.round((Date.parse(w.end_utc)-Date.parse(w.start_utc))/MIN);
     w.local=c.cities.map(city=>({city:city.name,start:local(Date.parse(w.start_utc),city.timezone).time,end:local(Date.parse(w.end_utc),city.timezone).time}));
   }
   const ranked=[...all].sort((a,b)=>Number(b.shared_work)-Number(a.shared_work)||b.fairness_score-a.fairness_score||
      (Date.parse(a.utc)%HOUR)-(Date.parse(b.utc)%HOUR)||Date.parse(a.utc)-Date.parse(b.utc));
   const picked=[];
   const separation=Math.max(120,c.duration)*MIN;
   for(const s of ranked){
     if(picked.every(p=>Math.abs(Date.parse(p.utc)-Date.parse(s.utc))>=separation))picked.push(s);
     if(picked.length===3)break;
   }
   const candidates=picked.map((s,i)=>({rank:i+1,...s,...{assessment:summarize(s,c)}}));
   const rotation=picked.map((s,i)=>{
     const burden=s.participants.filter(p=>!p.working).map(p=>p.city);
     return {week:i+1,date:addDays(c.date,i*7),...rotationSlot(c,i*7,s),burden};
   });
   return {ok:true,date:c.date,duration:c.duration,work_start:c.work_start,work_end:c.work_end,
     cities:c.cities.map(x=>x.name),has_shared_work:windows.length>0,shared_windows:windows,
     candidates,rotation,
     summary:windows.length?`${windows.length} shared working-hour window${windows.length===1?"":"s"} found.`:
       "No time fits everyone's working hours. The candidates are the fairest alternatives."};
 }

 // Keep subsequent weekly occurrences at the same UTC time and recompute local times.
 function rotationSlot(c,days,s){
   const t=Date.parse(s.utc)+days*DAY,cc={...c,date:addDays(c.date,days)};
   const ev=evaluate(t,cc);
   return {utc:ev.utc,utc_time:ev.utc_time,fairness_score:ev.fairness_score,
     local:ev.participants.map(p=>({city:p.city,time:p.time,date:p.date,category:p.category}))};
 }

 function check_dst(args={}){
   const c=ctx(args);
   let r=instantFor(args,c);
   if(r.instant===null){
     const cc=getContext();
     if(cc.selected_utc&&cc.date===c.date)r={instant:Date.parse(cc.selected_utc)};
   }
   const start=Date.parse(c.date+"T00:00:00Z"),end=start+30*DAY;
   const found=[];
   for(const city of c.cities){
     for(const tr of transitions(city.timezone,start,end)){
       const l=local(tr.instant,city.timezone);
       found.push({city:city.name,timezone:city.timezone,transition_utc:new Date(tr.instant).toISOString(),
         effective_date:l.date,days_from_date:dayDiff(l.date,c.date),
         before_offset:offsetLabel(tr.before),after_offset:offsetLabel(tr.after),
         clock_shift_minutes:tr.shift,
         local_before:local(tr.instant-MIN+MIN,city.timezone)&&clock(((tr.instant/MIN)+tr.before)),
         local_after:l.time,
         direction:tr.shift>0?"forward":"backward"});
     }
   }
   found.sort((a,b)=>Date.parse(a.transition_utc)-Date.parse(b.transition_utc));
   let meeting=r.instant;
   if(meeting===null||meeting===undefined){
     // A neutral default for callers that only supply cities and date.
     meeting=start+14*HOUR;
   }
   const baseline=local(meeting,"UTC");
   const anchor=args.source_city?findCity(args.source_city):c.cities[0];
   if(!anchor)fail("Unknown source city.","source_city");
   const anchorLocal=local(meeting,anchor.timezone);
   const anchorDay=dayDiff(anchorLocal.date,c.date);

   const future=(tr)=>{
     // Compare the next occurrence one or more days later at which all clocks
     // have passed this transition, while avoiding the transition day itself.
     const trTime=Date.parse(tr.transition_utc);
     let n=Math.max(0,Math.floor((trTime-meeting)/DAY)+1);
     while(n<34){
       const d=addDays(c.date,n);
       const fixed=Date.parse(d+"T00:00:00Z")+baseline.minutes*MIN;
       const anchored=zonedInstant(addDays(d,anchorDay),anchorLocal.time,anchor.timezone).instant;
       if(fixed>=trTime&&anchored>=trTime)return {n,d,fixed,anchored};
       n++;
     }
     const n2=Math.min(31,Math.max(1,n)),d=addDays(c.date,n2);
     return {n:n2,d,fixed:Date.parse(d+"T00:00:00Z")+baseline.minutes*MIN,
       anchored:zonedInstant(addDays(d,anchorDay),anchorLocal.time,anchor.timezone).instant};
   };
   const signed=d=>Math.abs(d);
   function drift(a,b){
     // Difference between local clock times, normalized to the shortest signed change.
     let d=parseTime(b)-parseTime(a);
     if(d>720)d-=1440;if(d< -720)d+=1440;
     return d;
   }
   for(const tr of found){
     const f=future(tr);
     tr.comparison_date=f.d;
     tr.fixed_utc_impact=c.cities.map(city=>{
       const a=local(meeting,city.timezone),b=local(f.fixed,city.timezone);
       return {city:city.name,before:a.time,after:b.time,before_date:a.date,after_date:b.date,shift_minutes:drift(a.time,b.time)};
     });
     tr.anchored_impact=c.cities.map(city=>{
       const a=local(meeting,city.timezone),b=local(f.anchored,city.timezone);
       return {city:city.name,before:a.time,after:b.time,before_date:a.date,after_date:b.date,shift_minutes:drift(a.time,b.time)};
     });
   }
   const last=found.at(-1);
   const cumulative=last?future(last):null;
   return {ok:true,date:c.date,window_days:30,has_transitions:found.length>0,
     meeting_utc:new Date(meeting).toISOString(),anchor_city:anchor.name,
     transitions:found,
     cumulative:cumulative?{date:cumulative.d,fixed_utc:c.cities.map(city=>{
       const a=local(meeting,city.timezone),b=local(cumulative.fixed,city.timezone);
       return {city:city.name,before:a.time,after:b.time,after_date:b.date,shift_minutes:drift(a.time,b.time)};
     })}:null,
     summary:found.length?`${found.length} clock change${found.length===1?"":"s"} in the next 30 days across ${new Set(found.map(f=>f.city)).size} cit${new Set(found.map(f=>f.city)).size===1?"y":"ies"}.`:
       "No daylight saving changes for these cities in the next 30 days."};
 }

 const wrap=(name,fn)=>args=>{
   try{
     const result=fn(args||{});
     onResult(name,args||{},result);
     return result;
   }catch(e){
     if(e.expected)return {ok:false,reason:e.message,field:e.field};
     throw e;
   }
 };
 return {
   resolve_cities:wrap("resolve_cities",resolve_cities),
   convert_time:wrap("convert_time",convert_time),
   find_overlap:wrap("find_overlap",find_overlap),
   check_dst:wrap("check_dst",check_dst),
   inspect(args={}){const c=ctx(args);const r=instantFor(args,c);const e=evaluate(r.instant??Date.parse(c.date+"T14:00:00Z"),c);return {...e,assessment:summarize(e,c)};},
   inspectInstant(t,args={}){const c=ctx(args);const e=evaluate(t,c);return {...e,assessment:summarize(e,c)};}
 };
}

export function classify(minutes,ws=9,we=18){
 const h=minutes/60;
 if(h>=ws*1&&h<we)return "work";
 if(h>=22||h<6)return "sleep";
 return "edge";
}
function comfort(minutes,ws,we){
 const category=classify(minutes,ws,we),h=minutes/60;
 if(category==="work"){
   // Prefer the middle of the working day very slightly.
   const mid=(ws+we)/2;
   return {category,score:100-Math.abs(h-mid)*1.2};
 }
 if(category==="sleep"){
   const deep=h>=0&&h<5;
   return {category,score:deep?8:18};
 }
 const distance=h<ws?ws-h:h-we;
 return {category,score:Math.max(28,82-distance*16)};
}
function summarize(e,c){
 const off=e.participants.filter(p=>!p.working).sort((a,b)=>a.comfort-b.comfort);
 const sleep=e.participants.filter(p=>p.sleeping);
 const weekend=e.participants.filter(p=>p.weekend).map(p=>p.city);
 const list=a=>a.length<=1?(a[0]||""):a.slice(0,-1).join(", ")+" and "+a.at(-1);
 let badge,explanation;
 if(!off.length){
   badge="Everyone in hours";
   explanation="The whole meeting falls within working hours for everyone.";
 }else{
   badge=sleep.length?"Late-night trade-off":"Shared compromise";
   const worst=off[0];
   explanation=`${worst.city} has the hardest time at ${worst.time}. ${list(off.map(p=>p.city))} ${off.length===1?"is":"are"} outside working hours.`;
 }
 return {score:e.fairness_score,badge,
   level:e.fairness_score>=80?"great":e.fairness_score>=55?"okay":"hard",
   off_hours:off.map(p=>({city:p.city,time:p.time,date:p.date,category:p.category})),
   sleeping:sleep.map(p=>p.city),weekend,explanation,
   rotation_suggestion:off.length?"Rotate recurring meetings between the recommended times so the same cities do not always carry the off-hours burden.":"Keep this time for now, and recheck it after daylight saving changes."};
}

export function nextDstDemoDate(today=utcToday()){
 // Find a date two to seven days before a transition affecting Toronto.
 let cursor=Date.parse(today+"T00:00:00Z");
 for(let i=0;i<13;i++){
   const found=transitions("America/Toronto",cursor,cursor+32*DAY);
   // Prefer a Monday or Tuesday close to the transition.
   for(const tr of found){
     const d=local(tr.instant,"America/Toronto").date;
     for(const delta of [-5,-4,-6,-3,3,4]){
       const candidate=addDays(d,delta);
       if(candidate>=today){
         const wd=new Date(candidate+"T00:00:00Z").getUTCDay();
         if(wd>=1&&wd<=3)return candidate;
       }
     }
   }
   cursor+=32*DAY;
 }
 return today;
}
