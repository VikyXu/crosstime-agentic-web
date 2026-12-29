import test from "node:test";
import assert from "node:assert/strict";
import { createActions, local, zonedInstant } from "../core.js";
import { CITIES, findCity, citiesInText } from "../cities.js";
import { interpret } from "../local-planner.js";

const a=createActions();

test("catalog resolves aliases, airports, and IANA zones",()=>{
 assert.ok(CITIES.length>=40);
 for(const c of CITIES)assert.equal(findCity(c.name)?.name,c.name);
 const r=a.resolve_cities({cities:["SFO","NYC","LHR","东京","Asia/Kathmandu"]});
 assert.equal(r.cities[0].city,"San Francisco");
 assert.equal(r.cities[1].city,"New York");
 assert.equal(r.cities[3].city,"Tokyo");
 assert.equal(r.cities[4].timezone,"Asia/Kathmandu");
 assert.equal(a.resolve_cities({cities:["Atlantis"]}).ok,false);
});

test("conversion reports day rollover and fractional offsets",()=>{
 const r=a.convert_time({cities:["San Francisco","Tokyo","Kathmandu","Mumbai"],date:"2027-01-05",time:"08:00",source_city:"Tokyo"});
 assert.equal(r.conversions[0].date,"2027-01-04");
 assert.equal(r.conversions[0].day_change,"-1d");
 assert.equal(r.conversions[0].time,"15:00");
 assert.equal(r.conversions[2].utc_offset,"UTC+05:45");
 assert.equal(r.conversions[3].time,"04:30");
});

test("DST gaps and repeated local times are handled",()=>{
 const gap=zonedInstant("2027-03-14","02:30","America/Toronto");
 assert.equal(gap.nonexistent,true);
 assert.equal(local(gap.instant,"America/Toronto").time,"03:30");
 const fold=zonedInstant("2027-11-07","01:30","America/Toronto");
 assert.equal(fold.ambiguous,true);
 assert.equal(fold.alternatives.length,2);
 const d=a.check_dst({cities:["Toronto","London","Sydney"],date:"2027-03-09",time:"14:00",source_city:"UTC"});
 assert.deepEqual(d.transitions.map(t=>[t.city,t.clock_shift_minutes]),[["Toronto",60],["London",60],["Sydney",-60]]);
 assert.equal(a.check_dst({cities:["Dubai","Tokyo"],date:"2027-03-09"}).has_transitions,false);
});

test("overlap ranks valid slots and separates working windows",()=>{
 const r=a.find_overlap({cities:["London","Berlin","Paris"],date:"2027-01-05",duration:45});
 assert.equal(r.has_shared_work,true);
 assert.equal(r.candidates.length,3);
 assert.ok(r.candidates[0].shared_work);
 assert.equal(r.shared_windows[0].start_utc,"2027-01-05T09:00:00.000Z");
 assert.equal(r.shared_windows[0].end_utc,"2027-01-05T17:00:00.000Z");
 const none=a.find_overlap({cities:["London","Honolulu"],date:"2027-01-05",duration:60});
 assert.equal(none.has_shared_work,false);
 for(const c of none.candidates)assert.ok(c.fairness_score>=0&&c.fairness_score<=100);
 assert.equal(a.find_overlap({date:"2027-02-30"}).ok,false);
});

test("local prompt interpretation",()=>{
 const ctx={cities:["London","Dubai"],date:"2027-01-05",duration:60,work_start:9,work_end:18};
 const p=interpret("Find a 30 minute meeting for Paris, New York and Tokyo on 2027-03-09",ctx);
 assert.deepEqual(p.args.cities,["Paris","New York","Tokyo"]);
 assert.equal(p.args.duration,30);
 assert.equal(p.args.date,"2027-03-09");
 const c=interpret("Convert 14:00 London to Tokyo",ctx);
 assert.equal(c.intent,"convert");assert.equal(c.time,"14:00");assert.equal(c.source,"London");
 assert.deepEqual(citiesInText("東京"),[]);
});
