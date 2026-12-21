const RDW = "https://opendata.rdw.nl/resource/m9d7-ebf2.json";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function clean(value, max = 120) {
  return String(value || "").replace(/[<>]/g, "").replace(/\\s+/g, " ").trim().slice(0, max);
}
function norm(value) {
  return String(value || "").toLowerCase().normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}
function escapeSoql(value) {
  return String(value).replace(/'/g, "''");
}
function normalizeMake(make) {
  const value = norm(make);
  if (value.includes("mercedes")) return "MERCEDES-BENZ";
  if (value === "vw" || value.includes("volkswagen")) return "VOLKSWAGEN";
  if (value.includes("skoda")) return "SKODA";
  return clean(make).toUpperCase();
}
function baseModel(model) {
  let value = clean(model);
  value = value.replace(/\\b(t[- ]?modell|estate|touring|avantgarde|amg line|amg|exclusive|limousine|kombi|sedan|panoramadach|ahk|ccs)\\b.*$/i, "").trim();
  return value;
}
export async function onRequestPost({ request }) {
  try {
    const body = await request.json();
    const make = clean(body.make);
    const model = clean(body.model);
    const year = body.year == null || body.year === "" ? null : Number(body.year);
    if (!make || !model || (year !== null && (!Number.isInteger(year) || year < 1980 || year > new Date().getFullYear() + 1))) {
      return json({ error: "Merk en model zijn nodig; bouwjaar is optioneel voor de RDW-vergelijking." }, 400);
    }
    const searchModel = baseModel(model);
    const compact = norm(searchModel);
    const terms = searchModel.match(/[A-Za-z]+|\\d+/g) || [];
    const useful = terms.filter(t => t.length > 1 || /^\\d+$/.test(t)).slice(0, 3);
    if (!useful.length) return json({ error: "Het model kon niet voldoende worden herkend voor de RDW-vergelijking." }, 400);
    const makeValue = normalizeMake(make);
    const conditions = [
      "upper(merk) = '" + escapeSoql(makeValue) + "'",
      ...useful.map(token => "upper(handelsbenaming) like '%" + escapeSoql(token.toUpperCase()) + "%'")
    ];
    if (year !== null) conditions.push("datum_eerste_toelating >= '" + (year - 1) + "0101'", "datum_eerste_toelating <= '" + (year + 1) + "1231'");
    const select = [
      "kenteken","merk","handelsbenaming","datum_eerste_toelating","datum_eerste_toelating_dt",
      "bruto_bpm","inrichting","aantal_zitplaatsen","aantal_cilinders","cilinderinhoud",
      "massa_ledig_voertuig","massa_rijklaar","toegestane_maximum_massa_voertuig",
      "catalogusprijs","typegoedkeuringsnummer","variant","uitvoering","maximum_trekken_massa_geremd"
    ].join(",");
    const url = RDW + "?$select=" + select + "&$where=" + encodeURIComponent(conditions.join(" AND ")) +
      "&$order=datum_eerste_toelating DESC&$limit=30";
    const response = await fetch(url, { headers: { "Accept": "application/json" }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) return json({ error: "De RDW-database is tijdelijk niet bereikbaar." }, 502);
    const rows = await response.json();
    const candidates = (Array.isArray(rows) ? rows : []).map(row => {
      const reg = String(row.datum_eerste_toelating || "");
      const yearFound = reg.length >= 4 ? Number(reg.slice(0,4)) : null;
      const name = clean(row.handelsbenaming);
      const modelExact = norm(name) === compact || (compact.length > 2 && norm(name).includes(compact));
      return {
        kenteken: clean(row.kenteken),
        merk: clean(row.merk),
        handelsbenaming: name,
        eersteToelating: row.datum_eerste_toelating_dt || reg || null,
        bouwjaar: yearFound,
        inrichting: clean(row.inrichting),
        aantalZitplaatsen: row.aantal_zitplaatsen || null,
        aantalCilinders: row.aantal_cilinders || null,
        cilinderinhoud: row.cilinderinhoud || null,
        massaLedigVoertuig: row.massa_ledig_voertuig || null,
        massaRijklaar: row.massa_rijklaar || null,
        maximumMassa: row.toegestane_maximum_massa_voertuig || null,
        brutoBpm: row.bruto_bpm || null,
        catalogusprijs: row.catalogusprijs || null,
        trekgewichtGeremd: row.maximum_trekken_massa_geremd || null,
        typegoedkeuringsnummer: clean(row.typegoedkeuringsnummer),
        variant: clean(row.variant),
        uitvoering: clean(row.uitvoering),
        modelNaamExact: modelExact
      };
    });
    candidates.sort((a,b) => Number(b.modelNaamExact) - Number(a.modelNaamExact) ||
      (year === null ? (b.bouwjaar || 0) - (a.bouwjaar || 0) : Math.abs((a.bouwjaar || year) - year) - Math.abs((b.bouwjaar || year) - year)));
    return json({
      source: "RDW Open Data – Gekentekende voertuigen",
      sourceUrl: "https://opendata.rdw.nl/resource/m9d7-ebf2.json",
      make, requestedModel: model, searchModel, year,
      candidateCount: candidates.length,
      candidates: candidates.slice(0, 10),
      note: candidates.length
        ? (year === null ? "Dit zijn Nederlandse referentievoertuigen met een vergelijkbare merk-/handelsbenaming. Omdat het bouwjaar ontbreekt, kunnen bouwjaren en uitvoeringen uiteenlopen. Een overeenkomst op modelnaam bewijst niet dat motor, hybride aandrijving, carrosserie, uitvoering of typegoedkeuring gelijk is. Gebruik een kandidaat pas als typegoedkeuringsnummer en variant-/uitvoeringscodes overeenkomen." : "Dit zijn Nederlandse referentievoertuigen met een vergelijkbare merk-/handelsbenaming en eerste toelating rond het opgegeven jaar. Een overeenkomst op modelnaam bewijst niet dat motor, hybride aandrijving, carrosserie, uitvoering of typegoedkeuring gelijk is. Gebruik een kandidaat pas als de typegoedkeuringsnummers en variant-/uitvoeringscodes overeenkomen.")
        : "Geen Nederlandse referentievoertuigen gevonden met deze zoektermen en bouwjaar. Dit betekent niet dat het model niet in Nederland voorkomt."
    });
  } catch (error) {
    return json({ error: error.name === "TimeoutError" ? "De RDW-database reageerde niet op tijd." : "De RDW-vergelijking kon niet worden uitgevoerd." }, 502);
  }
}
