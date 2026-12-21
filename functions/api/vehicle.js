const ALLOWED = new Set(["mobile.de","www.mobile.de","autoscout24.de","www.autoscout24.de","autoscout24.nl","www.autoscout24.nl","autoscout24.be","www.autoscout24.be"]);
const clean = v => typeof v === "string" ? v.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim() : v;
function walk(value, out, depth=0) {
  if (!value || typeof value !== "object" || depth > 9) return;
  if (Array.isArray(value)) { for (const x of value) walk(x,out,depth+1); return; }
  const pairs = Object.entries(value);
  for (const [k,v] of pairs) {
    const key=k.toLowerCase().replace(/[^a-z0-9]/g,"");
    if (v !== null && typeof v !== "object") {
      const s=String(v);
      if (/^(brand|manufacturer)$/.test(key) && !out.make) out.make=clean(s);
      if (/^(model|modelname|vehiclemodel)$/.test(key) && !out.model) out.model=clean(s);
      if (/^(fueltype|fuel)$/.test(key) && !out.fuel) out.fuel=clean(s);
      if (/^(datevehiclefirstregistered|firstregistration|registrationdate|vehiclemodeldate|modelyear)$/.test(key) && !out.firstReg) out.firstReg=normalDate(s);
      if (/^(mileagefromodometer|mileage|mileagevalue|odometer)$/.test(key) && !out.mileage) out.mileage=number(s);
      if (/^(emissionsco2|co2emissions|co2|co2emission)$/.test(key) && !out.co2) out.co2=number(s);
      if (/^(price|lowprice)$/.test(key) && !out.price) out.price=number(s);
      if (/^(name|title)$/.test(key) && !out.title) out.title=clean(s);
    } else if (v && typeof v === "object") {
      if (/^(brand|manufacturer)$/.test(key) && !out.make && v.name) out.make=clean(v.name);
      if (/^(mileagefromodometer)$/.test(key) && !out.mileage && v.value) out.mileage=number(v.value);
      walk(v,out,depth+1);
    }
  }
}
function number(v){ if(typeof v==="number") return v; let s=String(v).replace(/[^0-9,.-]/g,""); if(/,\\d{1,2}$/.test(s)) s=s.replace(/\\./g,"").replace(",","."); else s=s.replace(/\\./g,""); const n=Number(s); return Number.isFinite(n)&&n>0?n:null; }
function normalDate(v){ const s=String(v); if(/^\d{4}$/.test(s)) return s+"-01-01"; if(/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0,10); const m=s.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/); return m?m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0"):null; }
function meta(html,name){ const tags=html.match(/<meta\\b[^>]*>/gi)||[]; for(const tag of tags){const n=tag.match(/(?:property|name)=["']([^"']+)["']/i);const v=tag.match(/content=["']([^"']*)["']/i);if(n&&v&&n[1].toLowerCase()===name.toLowerCase())return clean(v[1]);}return null;}
function extract(html){
 const out={make:null,model:null,fuel:null,firstReg:null,mileage:null,co2:null,price:null,title:null};
 const scripts=[...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
 for(const m of scripts){try{walk(JSON.parse(m[1]),out)}catch{}}
 const title=meta(html,"og:title") || ((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||"");
 out.title=out.title||clean(title);
 out.price=out.price||number(meta(html,"product:price:amount")||meta(html,"og:price:amount"));
 const desc=meta(html,"og:description")||meta(html,"description")||"";
 const combined=[out.title,desc].filter(Boolean).join(" ");
 if(!out.make){const m=combined.match(/\b(BMW|Mercedes[- ]?Benz|Audi|Volkswagen|VW|Porsche|Opel|Ford|Volvo|Skoda|Škoda|Seat|Cupra|Toyota|Tesla|Peugeot|Renault|Mazda|Kia|Hyundai|Mini|Land Rover|Jaguar|Fiat|Dacia|Nissan|Honda)\b/i);if(m)out.make=m[0]}
 if(!out.model && out.title && out.make){const i=out.title.toLowerCase().indexOf(out.make.toLowerCase());const t=(i>=0?out.title.slice(i+out.make.length):out.title).replace(/\\s*[|–-].*$/,"").trim();if(t)out.model=t.slice(0,90)}
 const patterns=[["mileage",/(\d[\d. ]{2,})\s*km\b/i],["co2",/(?:co.?2|co₂)[^0-9]{0,12}(\d{2,3})\s*g\/?km/i]];
 for(const [key,re] of patterns){if(!out[key]){const m=combined.match(re);if(m)out[key]=number(m[1])}}
 if(!out.firstReg){const m=combined.match(/(?:EZ|Erstzulassung|registration)[^0-9]{0,12}(\d{1,2})[./-](\d{4})/i);if(m)out.firstReg=m[2]+"-"+m[1].padStart(2,"0")+"-01"}
 if(out.fuel){const f=String(out.fuel).toLowerCase();if(/electric|elektro|bev/.test(f))out.fuel="elektrisch";else if(/hybrid|plug-in|phev/.test(f))out.fuel="hybride";else if(/diesel/.test(f))out.fuel="diesel";else if(/petrol|gasoline|benzine|otto/.test(f))out.fuel="benzine"}
 return out;
}
export async function onRequestGet({request}) {
 const u=new URL(request.url); const raw=u.searchParams.get("url");
 if(!raw) return Response.json({error:"Geen advertentielink ontvangen."},{status:400});
 let target; try{target=new URL(raw)}catch{return Response.json({error:"Ongeldige advertentielink."},{status:400})}
 if(target.protocol!=="https:"||!ALLOWED.has(target.hostname.toLowerCase())) return Response.json({error:"Alleen beveiligde links van Mobile.de en AutoScout24 worden ondersteund."},{status:400});
 try {
  const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),9000);
  const response=await fetch(target.href,{headers:{"User-Agent":"Mozilla/5.0 (compatible; AutoImportexCalculator/1.0)","Accept":"text/html,application/xhtml+xml","Accept-Language":"de-DE,de;q=0.9,en;q=0.8"},signal:controller.signal,redirect:"follow"});
  clearTimeout(timer);
  if(!response.ok) return Response.json({error:"De advertentiesite gaf geen toegang (HTTP "+response.status+"). Probeer het later of vul de gegevens handmatig in."},{status:502});
  const html=(await response.text()).slice(0,1800000); const data=extract(html);
  if(!Object.values(data).some(Boolean)) return Response.json({error:"De advertentie kon niet automatisch worden uitgelezen. De aanbieder blokkeert mogelijk externe uitleesverzoeken."},{status:422});
  data.notice="Controleer vooral bouwjaar, kilometerstand, CO₂ en prijs. BPM wordt niet automatisch berekend.";
  return Response.json(data,{headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 } catch(e) { return Response.json({error:"De advertentie kon niet worden bereikt. Mogelijk blokkeert de advertentiesite het uitlezen."},{status:502}); }
}