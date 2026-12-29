import { createActions, utcToday } from "./core.js";

const cities={type:"array",items:{type:"string",minLength:1,maxLength:80},minItems:1,maxItems:12,
 description:"City names, aliases, airport codes (for example SFO), or IANA timezones. Omit to use the cities currently selected on this page."};
const date={type:"string",format:"date",description:"UTC calendar date, YYYY-MM-DD. For convert_time with a local source_city, this is the source city's local date. Omit to use the date selected on the page."};
const duration={type:"integer",minimum:15,maximum:240,description:"Meeting duration in minutes. Defaults to the page selection."};
const work_start={type:"integer",minimum:0,maximum:23,description:"Start of local working hours, 0–23. Defaults to the page selection (usually 9)."};
const work_end={type:"integer",minimum:1,maximum:24,description:"End of local working hours, 1–24. Must be after work_start. Defaults to the page selection (usually 18)."};
const time={type:"string",minLength:4,maxLength:5,description:"24-hour time HH:MM, for example 14:30. Defaults to the selected meeting time."};
const source_city={type:"string",minLength:1,maxLength:80,description:"City or timezone in which 'time' is expressed. Pass UTC for a UTC time. Defaults to the first participating city."};
const schema=properties=>({type:"object",properties,additionalProperties:false});

export function definitions({getContext,onResult,shared=false}={}){
 const core=createActions({
   getContext:getContext||(()=>({cities:["San Francisco","London","Dubai","Tokyo"],date:utcToday(),duration:60,work_start:9,work_end:18})),
   onResult
 });
 const list=[
  {name:"resolve_cities",description:"Resolve city names, aliases, airports, or IANA timezones to canonical cities, countries, IANA timezones, current local times, and UTC offsets. Call before other timezone actions when working with visitor-supplied city names.",inputSchema:schema({cities})},
  {name:"convert_time",description:"Convert one meeting time into the local date and time of every participating city. Each result includes day_change (+1d, -1d, or 0d), UTC offset, and working-hour category, plus a fairness assessment. Read-only.",inputSchema:schema({cities,date,time,source_city,duration,work_start,work_end})},
  {name:"find_overlap",description:"Find shared working-hour windows during the given UTC day and return the three highest-ranked distinct meeting slots, each with a 0–100 fairness score, per-city local times, and a weekly rotation suggestion. If no shared working window exists, returns the fairest alternatives. Does not read personal calendars.",inputSchema:schema({cities,date,duration,work_start,work_end})},
  {name:"check_dst",description:"Detect daylight saving transitions in the 30 days starting at 00:00 UTC on the given date. For each transition, show exact clock changes and the resulting local-time drift of a recurring meeting, both when fixed in UTC and when anchored to one city's local time.",inputSchema:schema({cities,date,time,source_city,duration,work_start,work_end})}
 ];
 return list.map(d=>({...d,effect:"read",...(shared?{availability:"bridge",callerOrigins:["*"]}:{}),execute:core[d.name]}));
}
