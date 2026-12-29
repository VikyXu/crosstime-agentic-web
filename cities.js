// Built-in city catalog. No geocoding service is used.
// [name, country code, IANA timezone, aliases..., region]
const rows = [
 ["San Francisco","US","America/Los_Angeles","SF,SFO,Bay Area,Silicon Valley","Americas"],
 ["New York","US","America/New_York","NY,NYC,JFK,LGA,EWR,New York City","Americas"],
 ["Toronto","CA","America/Toronto","YYZ,Ottawa,YOW","Americas"],
 ["London","GB","Europe/London","LHR,LGW,STN,LON","Europe"],
 ["Dubai","AE","Asia/Dubai","DXB,DWC,Abu Dhabi,AUH","Middle East & Africa"],
 ["Tokyo","JP","Asia/Tokyo","HND,NRT,TYO,Osaka,KIX","Asia Pacific"],
 ["Berlin","DE","Europe/Berlin","BER,Frankfurt,FRA,Munich,MUC","Europe"],
 ["Singapore","SG","Asia/Singapore","SIN,SG","Asia Pacific"],
 ["Sydney","AU","Australia/Sydney","SYD,Canberra,CBR","Asia Pacific"],
 ["Los Angeles","US","America/Los_Angeles","LA,LAX","Americas"],
 ["Chicago","US","America/Chicago","ORD,MDW,Dallas,DFW,Houston,IAH,Austin","Americas"],
 ["Denver","US","America/Denver","DEN","Americas"],
 ["Seattle","US","America/Los_Angeles","SEA","Americas"],
 ["Miami","US","America/New_York","MIA,Orlando,MCO","Americas"],
 ["Boston","US","America/New_York","BOS","Americas"],
 ["Vancouver","CA","America/Vancouver","YVR","Americas"],
 ["Mexico City","MX","America/Mexico_City","MEX,CDMX","Americas"],
 ["São Paulo","BR","America/Sao_Paulo","Sao Paulo,GRU,CGH","Americas"],
 ["Rio de Janeiro","BR","America/Sao_Paulo","Rio,GIG","Americas"],
 ["Buenos Aires","AR","America/Argentina/Buenos_Aires","EZE,AEP","Americas"],
 ["Bogotá","CO","America/Bogota","Bogota,BOG","Americas"],
 ["Santiago","CL","America/Santiago","SCL","Americas"],
 ["Lima","PE","America/Lima","LIM","Americas"],
 ["Honolulu","US","Pacific/Honolulu","HNL,Hawaii","Americas"],
 ["Anchorage","US","America/Anchorage","ANC","Americas"],
 ["St. John's","CA","America/St_Johns","St Johns,YYT,Newfoundland","Americas"],
 ["Paris","FR","Europe/Paris","CDG,ORY,PAR","Europe"],
 ["Amsterdam","NL","Europe/Amsterdam","AMS","Europe"],
 ["Madrid","ES","Europe/Madrid","MAD,Barcelona,BCN","Europe"],
 ["Rome","IT","Europe/Rome","FCO,Milan,MXP","Europe"],
 ["Zurich","CH","Europe/Zurich","ZRH,Zürich,Geneva,GVA","Europe"],
 ["Dublin","IE","Europe/Dublin","DUB","Europe"],
 ["Lisbon","PT","Europe/Lisbon","LIS","Europe"],
 ["Stockholm","SE","Europe/Stockholm","ARN","Europe"],
 ["Oslo","NO","Europe/Oslo","OSL","Europe"],
 ["Copenhagen","DK","Europe/Copenhagen","CPH","Europe"],
 ["Warsaw","PL","Europe/Warsaw","WAW","Europe"],
 ["Athens","GR","Europe/Athens","ATH","Europe"],
 ["Istanbul","TR","Europe/Istanbul","IST,SAW","Europe"],
 ["Moscow","RU","Europe/Moscow","SVO,DME","Europe"],
 ["Reykjavik","IS","Atlantic/Reykjavik","KEF","Europe"],
 ["Riyadh","SA","Asia/Riyadh","RUH,JED,Jeddah","Middle East & Africa"],
 ["Doha","QA","Asia/Qatar","DOH","Middle East & Africa"],
 ["Tel Aviv","IL","Asia/Jerusalem","TLV","Middle East & Africa"],
 ["Cairo","EG","Africa/Cairo","CAI","Middle East & Africa"],
 ["Johannesburg","ZA","Africa/Johannesburg","JNB,Cape Town,CPT","Middle East & Africa"],
 ["Nairobi","KE","Africa/Nairobi","NBO","Middle East & Africa"],
 ["Lagos","NG","Africa/Lagos","LOS","Middle East & Africa"],
 ["Casablanca","MA","Africa/Casablanca","CMN","Middle East & Africa"],
 ["Mumbai","IN","Asia/Kolkata","BOM,Bombay,Delhi,New Delhi,DEL,Bangalore,Bengaluru,BLR","Asia Pacific"],
 ["Kathmandu","NP","Asia/Kathmandu","KTM","Asia Pacific"],
 ["Karachi","PK","Asia/Karachi","KHI","Asia Pacific"],
 ["Dhaka","BD","Asia/Dhaka","DAC","Asia Pacific"],
 ["Bangkok","TH","Asia/Bangkok","BKK,Phuket,HKT","Asia Pacific"],
 ["Jakarta","ID","Asia/Jakarta","CGK","Asia Pacific"],
 ["Hong Kong","HK","Asia/Hong_Kong","HKG","Asia Pacific"],
 ["Shenzhen","CN","Asia/Shanghai","SZX","Asia Pacific"],
 ["Shanghai","CN","Asia/Shanghai","PVG,SHA","Asia Pacific"],
 ["Beijing","CN","Asia/Shanghai","PEK,PKX,Peking","Asia Pacific"],
 ["Taipei","TW","Asia/Taipei","TPE","Asia Pacific"],
 ["Seoul","KR","Asia/Seoul","ICN,GMP","Asia Pacific"],
 ["Kuala Lumpur","MY","Asia/Kuala_Lumpur","KUL","Asia Pacific"],
 ["Manila","PH","Asia/Manila","MNL","Asia Pacific"],
 ["Ho Chi Minh City","VN","Asia/Ho_Chi_Minh","SGN,Saigon","Asia Pacific"],
 ["Melbourne","AU","Australia/Melbourne","MEL","Asia Pacific"],
 ["Perth","AU","Australia/Perth","PER","Asia Pacific"],
 ["Brisbane","AU","Australia/Brisbane","BNE","Asia Pacific"],
 ["Adelaide","AU","Australia/Adelaide","ADL","Asia Pacific"],
 ["Auckland","NZ","Pacific/Auckland","AKL,Wellington,WLG","Asia Pacific"]
];
const chinese = {
 "San Francisco":"旧金山","New York":"纽约","Toronto":"多伦多","London":"伦敦","Dubai":"迪拜","Tokyo":"东京","Berlin":"柏林","Singapore":"新加坡","Sydney":"悉尼","Los Angeles":"洛杉矶","Paris":"巴黎","Hong Kong":"香港","Shanghai":"上海","Beijing":"北京","Shenzhen":"深圳","Seoul":"首尔","Mumbai":"孟买"
};
const regions = new Intl.DisplayNames(["en"], {type:"region"});
export const normalize = s => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[.']/g,"").replace(/[_]+/g," ").replace(/\s+/g," ").trim();
export const CITIES = rows.map(([name, cc, zone, aliases, region], i) => ({
 name, country: regions.of(cc), country_code:cc, timezone:zone, region,
 code: aliases.split(",")[0],
 aliases:[...aliases.split(","), ...(chinese[name] ? [chinese[name]] : [])],
 index:i
}));
// Use a recognizable short label on the timeline.
const short = {"San Francisco":"SFO","New York":"JFK","Tokyo":"HND","Amsterdam":"AMS","Buenos Aires":"EZE","Rio de Janeiro":"GIG","Mexico City":"MEX","São Paulo":"GRU","Bogotá":"BOG","Honolulu":"HNL","Anchorage":"ANC","St. John's":"YYT","Ho Chi Minh City":"SGN","Kuala Lumpur":"KUL"};
for (const c of CITIES) c.code = short[c.name] || c.aliases.find(a=>/^[A-Z]{3}$/.test(a)) || c.name.slice(0,3).toUpperCase();

const index = new Map();
function add(key, city) { const k=normalize(key); if(!index.has(k)) index.set(k,city); }
for(const c of CITIES){ add(c.name,c); for(const a of c.aliases) add(a,c); }
for(const c of CITIES) add(c.timezone,c);

export const DEFAULT_CITIES = ["San Francisco","London","Dubai","Tokyo"];

export function findCity(input) {
 if(typeof input !== "string" || !input.trim()) return null;
 const raw=input.trim();
 const hit=index.get(normalize(raw));
 if(hit) return hit;
 // Accept "Paris, France" only when the qualifier matches.
 if(raw.includes(",")){
   const [n,...rest]=raw.split(",");
   const c=index.get(normalize(n));
   const q=normalize(rest.join(","));
   if(c && (q===normalize(c.country)||q===normalize(c.country_code))) return c;
 }
 if(raw==="UTC" || raw==="GMT" || raw.toUpperCase()==="UTC"){
   return {name:"UTC",country:"",country_code:"",timezone:"UTC",region:"UTC",code:"UTC",aliases:[]};
 }
 // External callers may also pass any valid IANA timezone.
 if(/^[A-Za-z_]+\/[A-Za-z0-9_+\-/]+$/.test(raw)){
   try{
     const zone=new Intl.DateTimeFormat("en-US",{timeZone:raw}).resolvedOptions().timeZone;
     const known=CITIES.find(c=>c.timezone===zone);
     if(known) return known;
     const name=raw.split("/").pop().replace(/_/g," ");
     return {name,country:"",country_code:"",timezone:zone,region:"Other",code:name.slice(0,3).toUpperCase(),aliases:[]};
   }catch{return null;}
 }
 return null;
}

// Extract known cities from a free-text prompt, preserving mention order.
export function citiesInText(text) {
 const raw=String(text||"");
 const found=[];
 const entries=[];
 for(const c of CITIES){
   entries.push({key:c.name,city:c});
   for(const a of c.aliases) entries.push({key:a,city:c});
 }
 entries.sort((a,b)=>b.key.length-a.key.length);
 let work=raw.normalize("NFKD").replace(/[\u0300-\u036f]/g,"");
 for(const {key,city} of entries){
   const k=key.normalize("NFKD").replace(/[\u0300-\u036f]/g,"");
   // Short abbreviations must be uppercase, so ordinary words such as "la" are ignored.
   const isShort=/^[A-Z]{2,3}$/.test(key);
   const escaped=k.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
   const cjk=/[\u4e00-\u9fff]/.test(k);
   const re=new RegExp(cjk?escaped:`(^|[^A-Za-z0-9])(${escaped})(?=$|[^A-Za-z0-9])`,isShort?"g":"gi");
   work=work.replace(re,(match,...args)=>{
     const offset=args[cjk?0:2];
     const prefix=cjk?"":args[0];
     found.push({at:offset+prefix.length,city});
     return prefix+" ".repeat(match.length-prefix.length);
   });
 }
 return [...new Set(found.sort((a,b)=>a.at-b.at).map(f=>f.city.name))];
}
