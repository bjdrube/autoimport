const API = "https://vpic.nhtsa.dot.gov/api/vehicles";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function clean(value) {
  return String(value || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
}
function norm(value) {
  return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}
export async function onRequestPost({ request }) {
  try {
    const body = await request.json();
    const make = clean(body.make);
    const model = clean(body.model);
    const year = Number(body.year);
    if (!make || !model || !Number.isInteger(year) || year < 1980 || year > new Date().getFullYear() + 1) {
      return json({ error: "Merk, model en een geldig bouwjaar zijn nodig voor de modelcontrole." }, 400);
    }
    const makeAliases = { "Mercedes-Benz": "Mercedes-Benz", "VW": "Volkswagen", "Škoda": "Skoda" };
    const apiMake = makeAliases[make] || make;
    const url = API + "/GetModelsForMakeYear/make/" + encodeURIComponent(apiMake) + "/modelyear/" + year + "?format=json";
    const response = await fetch(url, { headers: { "Accept": "application/json" }, signal: AbortSignal.timeout(9000) });
    if (!response.ok) return json({ error: "De openbare voertuigdatabase is tijdelijk niet bereikbaar." }, 502);
    const data = await response.json();
    const models = (data.Results || []).map(x => clean(x.Model_Name)).filter(Boolean);
    const wanted = norm(model);
    const exact = models.find(x => norm(x) === wanted);
    const partial = models.find(x => norm(x).includes(wanted) || wanted.includes(norm(x)));
    const match = exact || partial || null;
    return json({
      source: "NHTSA vPIC",
      sourceUrl: "https://vpic.nhtsa.dot.gov/",
      year,
      make,
      requestedModel: model,
      modelMatch: match,
      verifiedInDatabase: Boolean(match),
      note: "Deze openbare database is primair op de Amerikaanse markt gericht. Een match bevestigt alleen dat de modelnaam voor dit jaar voorkomt; het identificeert niet de Europese motorvariant, uitvoering, CO₂-uitstoot of BPM-gegevens.",
      alternatives: match ? [] : models.slice(0, 12)
    });
  } catch (error) {
    return json({ error: error.name === "TimeoutError" ? "De openbare voertuigdatabase reageerde niet op tijd." : "De modelcontrole kon niet worden uitgevoerd." }, 502);
  }
}
