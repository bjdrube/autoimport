const ALLOWED_HOSTS = ["mobile.de", "autoscout24.de", "autoscout24.nl", "autoscout24.be"];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
function isAllowed(url) {
  return ["http:", "https:"].includes(url.protocol) && ALLOWED_HOSTS.some(host => url.hostname === host || url.hostname.endsWith("." + host));
}
function decodeEntities(value = "") {
  return String(value).replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}
function stripHtml(value = "") {
  return decodeEntities(String(value).replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}
function getMeta(html, key) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const name = (tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i) || [])[1];
    const value = (tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i) || [])[1];
    if (name && value != null && name.toLowerCase() === key.toLowerCase()) return decodeEntities(value);
  }
  return "";
}
function jsonLdObjects(html) {
  const out = [];
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const visit = value => {
        if (!value || typeof value !== "object") return;
        if (Array.isArray(value)) return value.forEach(visit);
        out.push(value); Object.values(value).forEach(visit);
      };
      visit(parsed);
    } catch {}
  }
  return out;
}
function first(obj, keys) {
  for (const key of keys) if (obj && obj[key] != null && obj[key] !== "") return obj[key];
  return null;
}
function toNumber(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let s = String(value).replace(/[^\d,.-]/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else s = s.replace(/[.,]/g, "");
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
function toDate(value) {
  if (!value) return null;
  const s = String(value).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) return m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0");
  m = s.match(/^(\d{1,2})[./-](\d{4})$/);
  if (m) return m[2] + "-" + m[1].padStart(2, "0") + "-01";
  return null;
}
function parseListing(html) {
  const text = stripHtml(html);
  const title = stripHtml((html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || getMeta(html, "og:title"));
  const vehicle = { make: null, model: null, fuel: null, firstReg: null, mileage: null, co2: null, price: null, power: null, engineCC: null, weight: null, transmission: null };
  for (const node of jsonLdObjects(html)) {
    const type = JSON.stringify(node["@type"] || "");
    if (/Vehicle|Car|Product/i.test(type)) {
      const brand = node.brand;
      vehicle.make ||= (brand && typeof brand === "object" ? first(brand, ["name"]) : brand) || null;
      vehicle.model ||= first(node, ["model", "name"]);
      vehicle.fuel ||= first(node, ["fuelType"]);
      const mileage = node.mileage;
      vehicle.mileage ||= toNumber(mileage && typeof mileage === "object" ? first(mileage, ["value"]) : mileage);
      vehicle.firstReg ||= toDate(first(node, ["vehicleFirstRegistration", "dateVehicleFirstRegistered", "productionDate"]));
      vehicle.co2 ||= toNumber(first(node, ["emissionsCO2", "CO2Emissions", "co2Emissions"]));
    }
    const offers = node.offers;
    if (offers) vehicle.price ||= toNumber(first(Array.isArray(offers) ? offers[0] : offers, ["price", "lowPrice"]));
    vehicle.price ||= toNumber(first(node, ["price"]));
  }
  const brands = ["Mercedes-Benz", "BMW", "Volkswagen", "Audi", "Porsche", "Volvo", "Tesla", "Ford", "Opel", "Skoda", "Škoda", "Cupra", "Toyota", "Renault", "Peugeot", "Land Rover", "Mazda", "Kia", "Hyundai"];
  if (!vehicle.make) vehicle.make = brands.find(b => title.toLowerCase().includes(b.toLowerCase())) || null;
  if (!vehicle.model && title && vehicle.make) {
    const escaped = vehicle.make.replace(/-/g, "\\-");
    vehicle.model = title.replace(new RegExp("^.*?" + escaped + "\\s*", "i"), "").split(/[|–-]/)[0].trim() || null;
  }
  const find = regex => { const m = text.match(regex); return m ? m[1] : null; };
  vehicle.price ||= toNumber(getMeta(html, "product:price:amount")) ||
    toNumber(find(/(?:Kaufpreis|Fahrzeugpreis|Verkaufspreis|Preis)\s*[:：]?\s*(?:EUR|€)?\s*([\d. ]+(?:,\d{2})?)/i)) ||
    toNumber(find(/(?:€|EUR)\s*([\d. ]{4,}(?:,\d{2})?)/i));
  vehicle.mileage ||= toNumber(find(/(?:Kilometerstand|Laufleistung|km[- ]?Stand)\s*[:：]?\s*([\d. ]+)\s*km/i)) || toNumber(find(/([\d. ]{3,})\s*km\b/i));
  vehicle.co2 ||= toNumber(find(/(?:CO₂|CO2)[^\d]{0,100}(\d{1,3})\s*g\s*\/?\s*km/i));
  vehicle.firstReg ||= toDate(find(/(?:Erstzulassung|Erstzul\.?|EZ)\s*[:：]?\s*((?:0?[1-9]|1[0-2])[./-](?:19|20)\d{2}|(?:0?[1-9]|[12]\d|3[01])[./-](?:0?[1-9]|1[0-2])[./-](?:19|20)\d{2})/i));
  const fuel = find(/\b(Plug.?in.?Hybrid|PHEV|Hybrid|Diesel|Benzin|Petrol|Gasoline|Elektro|Electric|Strom|BEV)\b/i);
  const powerMatch = text.match(/(?:Leistung|Motorleistung|Power)\\s*[:：]?\\s*(\\d{2,4})\\s*(PS|hp|bhp|kW)\\b/i) || text.match(/\\b(\\d{2,4})\\s*(PS|hp|bhp|kW)\\b/i);
  if (powerMatch) {
    const rawPower = Number(powerMatch[1]);
    vehicle.power = /kw/i.test(powerMatch[2]) ? Math.round(rawPower * 1.35962) : rawPower;
  }
  const ccMatch = text.match(/(?:Hubraum|Zylinder\\s*inhalt|Engine\\s*capacity)\\s*[:：]?\\s*([0-9. ]{3,})\\s*(?:cm³|cm3|ccm|cc)\\b/i);
  if (ccMatch) vehicle.engineCC = toNumber(ccMatch[1]);
  const weightMatch = text.match(/(?:Leergewicht|Masse\\s*des\\s*fahrzeugs|Eigengewicht|Unladen\\s*weight)\\s*[:：]?\\s*([0-9. ]{3,})\\s*kg\\b/i);
  if (weightMatch) vehicle.weight = toNumber(weightMatch[1]);
  const transmissionMatch = text.match(/\\b(Automatik|Schaltgetriebe|Manuell|Automatic|Manual|Doppelkupplungsgetriebe|DSG|DCT|CVT)\\b/i);
  if (transmissionMatch) vehicle.transmission = /automatik|automatic|dsg|dct|cvt|doppelkupplung/i.test(transmissionMatch[1]) ? "Automaat" : "Handgeschakeld";
  if (!vehicle.fuel && fuel) vehicle.fuel = /diesel/i.test(fuel) ? "diesel" : /hybrid|phev/i.test(fuel) ? "hybride" : /elektro|electric|strom|bev/i.test(fuel) ? "elektrisch" : "benzine";
  if (vehicle.make && typeof vehicle.make === "object") vehicle.make = vehicle.make.name || null;
  if (vehicle.model && typeof vehicle.model === "object") vehicle.model = String(vehicle.model);
  if (vehicle.fuel) {
    const f = String(vehicle.fuel).toLowerCase();
    vehicle.fuel = /diesel/.test(f) ? "diesel" : /hybrid|phev/.test(f) ? "hybride" : /electric|elektro|strom|bev/.test(f) ? "elektrisch" : "benzine";
  }
  if (vehicle.firstReg && !/^\d{4}-\d{2}-\d{2}$/.test(vehicle.firstReg)) vehicle.firstReg = toDate(vehicle.firstReg);
  return { vehicle, text: text.slice(0, 30000), title };
}
async function fetchListing(startUrl, signal) {
  let current = new URL(startUrl);
  for (let redirects = 0; redirects <= 5; redirects++) {
    if (!isAllowed(current)) throw new Error("De advertentie verwijst naar een niet-ondersteund domein.");
    const response = await fetch(current.href, {
      redirect: "manual", signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AutoImportex/1.0; +https://autoimportex.nl)", "Accept": "text/html,application/xhtml+xml" }
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("Location");
      if (!location) throw new Error("De advertentiesite stuurde een onvolledige doorverwijzing.");
      current = new URL(location, current); continue;
    }
    return response;
  }
  throw new Error("De advertentie bevat te veel doorverwijzingen.");
}
export async function onRequestPost({ request }) {
  try {
    const body = await request.json();
    const rawUrl = String(body.url || "").trim();
    if (!rawUrl) return json({ error: "Vul eerst een advertentielink in." }, 400);
    let url;
    try { url = new URL(rawUrl); } catch { return json({ error: "Dit is geen geldige advertentielink." }, 400); }
    if (!isAllowed(url)) return json({ error: "Alleen Mobile.de en AutoScout24-advertenties worden ondersteund." }, 400);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let response;
    try { response = await fetchListing(url.href, controller.signal); } finally { clearTimeout(timeout); }
    if (!response.ok) return json({ error: "De advertentiesite gaf HTTP " + response.status + " terug. De pagina is mogelijk niet openbaar uitleesbaar." }, 502);
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) return json({ error: "De advertentiesite gaf geen HTML-advertentiepagina terug." }, 502);
    const html = await response.text();
    if (html.length > 5000000) return json({ error: "De advertentiepagina is te groot om te verwerken." }, 502);
    const parsed = parseListing(html);
    const count = Object.values(parsed.vehicle).filter(v => v !== null && v !== "").length;
    if (!count) return json({ error: "De pagina is opgehaald, maar bevatte geen herkenbare voertuiggegevens. Probeer de advertentietekst te plakken." }, 422);
    return json({ ...parsed, source: "pages-function-html" });
  } catch (error) {
    return json({ error: error.name === "AbortError" ? "De advertentiesite reageerde niet binnen 12 seconden." : (error.message || "Onbekende fout bij het ophalen.") }, 502);
  }
}
export async function onRequestGet() {
  return json({ status: "ok", message: "AutoImportex advertentie-uitlezer is actief. Gebruik POST met { url }." });
}
