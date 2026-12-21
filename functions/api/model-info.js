const RDW = "https://opendata.rdw.nl/resource/x5v3-sewk.json";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function clean(value, max = 120) {
  return String(value || "").replace(/[<>]/g, "").replace(/\\s+/g, " ").trim().slice(0, max);
}
function normalize(value) {
  return String(value || "").toLowerCase().normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}
function modelSearchTerm(model) {
  let value = clean(model, 120);
  // Trim common body style and trim names; keep the engine/model designation.
  value = value.replace(/\\b(t[- ]?modell|estate|touring|avantgarde|amg line|amg|avantgarde|exclusive|limousine|kombi|sedan)\\b.*$/i, "").trim();
  return value;
}
export async function onRequestPost({ request }) {
  try {
    const body = await request.json();
    const make = clean(body.make);
    const model = clean(body.model);
    const year = Number(body.year);
    if (!make || !model || !Number.isInteger(year) || year < 1980 || year > new Date().getFullYear() + 1) {
      return json({ error: "Merk, model en een geldig bouwjaar zijn nodig voor de RDW-controle." }, 400);
    }
    const searchTerm = modelSearchTerm(model);
    const tokens = searchTerm.split(/\\s+/).filter(Boolean).slice(0, 4);
    if (!tokens.length) return json({ error: "Onvoldoende modelinformatie voor de RDW-controle." }, 400);
    const clauses = tokens.map(token => "upper(handelsbenamingfabrikant) like '%" + token.toUpperCase().replace(/'/g, "''") + "%'");
    const url = RDW + "?$select=typegoedkeuringsnummer,codevarianttgk,codeuitvoeringtgk,handelsbenamingfabrikant,typeaanduidingfabrikant&$where=" +
      encodeURIComponent(clauses.join(" AND ")) + "&$limit=20";
    const response = await fetch(url, {
      headers: { "Accept": "application/json" },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return json({ error: "De RDW-typegoedkeuringsdatabase is tijdelijk niet bereikbaar." }, 502);
    const rows = await response.json();
    const wanted = normalize(searchTerm);
    const candidates = (Array.isArray(rows) ? rows : []).map(row => ({
      tradeName: clean(row.handelsbenamingfabrikant),
      manufacturerType: clean(row.typeaanduidingfabrikant),
      approvalNumber: clean(row.typegoedkeuringsnummer),
      variantCode: clean(row.codevarianttgk),
      versionCode: clean(row.codeuitvoeringtgk)
    })).filter(row => row.tradeName || row.manufacturerType);
    candidates.sort((a, b) => {
      const as = normalize(a.tradeName), bs = normalize(b.tradeName);
      return Number(bs === wanted) - Number(as === wanted);
    });
    return json({
      source: "RDW Europese typegoedkeuringen – TGK Handelsbenaming Fabrikant",
      sourceUrl: "https://opendata.rdw.nl/Typegoedkeuring/Open-Data-RDW-TGK-Handelsbenaming-Fabrikant/x5v3-sewk",
      year,
      make,
      requestedModel: model,
      searchTerm,
      candidateCount: candidates.length,
      candidates: candidates.slice(0, 12),
      exactModelMatch: candidates.some(row => normalize(row.tradeName) === wanted),
      note: candidates.length
        ? "De RDW heeft mogelijke Europese typegoedkeuringsvarianten gevonden. Dit zijn kandidaten, geen bevestigde match met deze occasion. Voor het automatisch overnemen van CO2, massa en motorwaarden is het exacte type/variant/version-nummer van het CVO of de voertuigdocumenten nodig."
        : "Geen overeenkomst gevonden op de handelsbenaming. Dit sluit het bestaan van het voertuig niet uit; de advertentienaam kan afwijken van de naam in de typegoedkeuring."
    });
  } catch (error) {
    return json({ error: error.name === "TimeoutError" ? "De RDW-database reageerde niet op tijd." : "De RDW-controle kon niet worden uitgevoerd." }, 502);
  }
}
