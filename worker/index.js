const ALLOWED_HOSTS = ["mobile.de", "autoscout24.de", "autoscout24.nl", "autoscout24.be"];
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json; charset=utf-8"
};
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:corsHeaders});}
function allowed(url){return ALLOWED_HOSTS.some(d=>url.hostname===d||url.hostname.endsWith("."+d))&&["https:","http:"].includes(url.protocol);}
function decode(s=""){return s.replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n)));}
function clean(s=""){return decode(String(s).replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ")).replace(/\s+/g," ").trim();}
function meta(html,key){for(const tag of html.match(/<meta\\b[^>]*>/gi)||[]){const k=(tag.match(/(?:property|name)=["']([^"']+)["']/i)||[])[1];const v=(tag.match(/content=["']([^"']+)["']/i)||[])[1];if(k&&v&&k.toLowerCase()===key.toLowerCase())return v;}return "";}
function allJsonLd(html){const out=[];for(const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{const v=JSON.parse(m[1]);const walk=x=>{if(!x||typeof x!=="object")return;if(Array.isArray(x)){x.forEach(walk);return;}out.push(x);Object.values(x).forEach(walk);};walk(v);}catch{}}return out;}
function pick(obj,keys){for(const k of keys){if(obj&&obj[k]!=null&&obj[k]!=="")return obj[k];}return null;}
function number(v){if(v==null)return null;if(typeof v==="number")return v;let s=String(v).replace(/[^\d.,-]/g,"");if(s.includes(",")&&s.includes("."))s=s.replace(/\./g,"").replace(",",".");else if(/,\d{1,2}$/.test(s))s=s.replace(",",".");else s=s.replace(/[.,]/g,"");const n=Number(s);return Number.isFinite(n)?n:null;}
function date(v){if(!v)return null;const s=String(v);let m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return m[1]+"-"+m[2]+"-"+m[3];m=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);if(m)return m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0");m=s.match(/^(\d{1,2})[./-](\d{4})$/);if(m)return m[2]+"-"+m[1].padStart(2,"0")+"-01";return null;}
function parse(html,url){
 const text=clean(html), nodes=allJsonLd(html);let v={make:null,model:null,fuel:null,firstReg:null,mileage:null,co2:null,price:null};
 for(const n of nodes){
  const type=JSON.stringify(n["@type"]||"");
  if(/Vehicle|Car|Product/i.test(type)){
   v.make=v.make||pick(n.brand&&typeof n.brand==="object"?n.brand:{},["name"])||n.brand||null;
   v.model=v.model||pick(n,["model","name","vehicleModelDate"]);
   v.fuel=v.fuel||pick(n,["fuelType"]);
   v.mileage=v.mileage||number(n.mileage&&typeof n.mileage==="object"?n.mileage.value:n.mileage);
   v.firstReg=v.firstReg||date(pick(n,["vehicleFirstRegistration","dateVehicleFirstRegistered","productionDate"]));
   v.co2=v.co2||number(pick(n,["emissionsCO2","CO2Emissions","co2Emissions"]));
  }
  if(n.offers){const o=Array.isArray(n.offers)?n.offers[0]:n.offers;v.price=v.price||number(pick(o,["price"]));}
  v.price=v.price||number(pick(n,["price"]));
 }
 const title=clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||meta(html,"og:title"));
 if(!v.make){const brands=["Mercedes-Benz","BMW","Volkswagen","Audi","Porsche","Volvo","Tesla","Ford","Opel","Skoda","Škoda","Cupra","Toyota","Renault","Peugeot"];v.make=brands.find(b=>(title+" "+url).toLowerCase().includes(b.toLowerCase()))||null;}
 if(!v.model&&title)v.model=title.replace(/^.*?(Mercedes-Benz|BMW|Volkswagen|Audi|Porsche|Volvo|Tesla|Ford|Opel|Skoda|Cupra)\s*/i,"").split(/[|–-]/)[0].trim()||null;
 const find=(re)=>{const m=text.match(re);return m?m[1]:null;};
 v.price=v.price||number(meta(html,"product:price:amount"))||number(find(/(?:Kaufpreis|Fahrzeugpreis|Preis)\s*[:：]?\s*(?:EUR|€)?\s*([\d.]+(?:,\d{2})?)/i))||number(find(/(?:€|EUR)\s*([\d.]{4,}(?:,\d{2})?)/i));
 v.mileage=v.mileage||number(find(/(?:Kilometerstand|Laufleistung|km-Stand)\s*[:：]?\s*([\d.]+)\s*km/i))||number(find(/([\d.]{3,})\s*km\b/i));
 v.co2=v.co2||number(find(/(?:CO₂|CO2)[^\d]{0,80}([\d]{1,3})\s*g\s*\/?\s*km/i));
 v.firstReg=v.firstReg||date(find(/(?:Erstzulassung|Erstzul\.?|EZ)\s*[:：]?\s*((?:0?[1-9]|1[0-2])[./-](?:19|20)\d{2}|(?:0?[1-9]|[12]\d|3[01])[./-](?:0?[1-9]|1[0-2])[./-](?:19|20)\d{2})/i));
 const fuel=find(/(Plug-in-Hybrid|Hybrid|Diesel|Benzin|Elektro|Electric)/i);if(!v.fuel&&fuel)v.fuel=/diesel/i.test(fuel)?"diesel":/hybrid/i.test(fuel)?"hybride":/elektro|electric/i.test(fuel)?"elektrisch":"benzine";
 if(v.make&&typeof v.make==="object")v.make=v.make.name||null;
 if(v.model&&typeof v.model==="object")v.model=String(v.model);
 if(v.fuel){const f=String(v.fuel).toLowerCase();v.fuel=/diesel/.test(f)?"diesel":/hybrid|phev/.test(f)?"hybride":/electric|elektro|strom|bev/.test(f)?"elektrisch":"benzine";}
 if(v.firstReg&&!/^\d{4}-\d{2}-\d{2}$/.test(v.firstReg))v.firstReg=date(v.firstReg);
 return {vehicle:v,text:text.slice(0,30000),title};
}
export default {async fetch(request){
 if(request.method==="OPTIONS")return new Response(null,{headers:corsHeaders});
 if(request.method!=="POST")return json({error:"Gebruik POST met een advertentielink."},405);
 try{
  const body=await request.json();const url=new URL(body.url||"");
  if(!allowed(url))return json({error:"Alleen Mobile.de en AutoScout24-advertenties worden ondersteund."},400);
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
  let response;try{response=await fetch(url.href,{signal:controller.signal,redirect:"follow",headers:{"User-Agent":"Mozilla/5.0 (compatible; AutoImportexBot/1.0; +https://autoimportex.nl)","Accept":"text/html,application/xhtml+xml"}});}finally{clearTimeout(timer);}
  if(!response.ok)return json({error:"De advertentiesite gaf HTTP "+response.status+" terug. De advertentie kan afgeschermd zijn."},502);
  const type=response.headers.get("content-type")||"";if(!type.includes("html"))return json({error:"De advertentiesite gaf geen HTML-advertentiepagina terug."},502);
  const html=await response.text();if(html.length>5000000)return json({error:"De advertentiepagina is te groot om te verwerken."},502);
  const parsed=parse(html,url.href);const count=Object.values(parsed.vehicle).filter(x=>x!==null&&x!=="").length;
  if(!count)return json({error:"De pagina is opgehaald, maar de advertentiesite heeft geen uitleesbare voertuiggegevens meegeleverd."},422);
  return json({vehicle:parsed.vehicle,text:parsed.text,title:parsed.title,source:"listing-html"});
 }catch(e){return json({error:e.name==="AbortError"?"De advertentiesite reageerde niet op tijd.":(e.message||"Onbekende fout bij het ophalen.")},502);}
}};
