// AutoImportex BPM calculator
// Scope: 2026 passenger-car CO2 tariff + official forfaitary depreciation table.
// Deliberately excludes historical tariff comparison, koerslijst and taxatierapport.

const TARIFF_YEAR = 2026;
const PASSENGER_CAR_RATES = [
  { from: 0, base: 687, perGram: 2 },
  { from: 77, base: 841, perGram: 82 },
  { from: 100, base: 2727, perGram: 181 },
  { from: 139, base: 9786, perGram: 297 },
  { from: 155, base: 14538, perGram: 594 }
];
const DIESEL_THRESHOLD = 69;
const DIESEL_RATE = 114.83;

// Minimum age in calendar months, base depreciation, extra depreciation per
// calendar month wholly or partly elapsed after the threshold.
const DEPRECIATION_BANDS = [
  { from: 0, base: 0, step: 12 },
  { from: 1, base: 12, step: 4 },
  { from: 3, base: 20, step: 3.5 },
  { from: 5, base: 27, step: 1.5 },
  { from: 9, base: 33, step: 1 },
  { from: 18, base: 42, step: 0.75 },
  { from: 30, base: 51, step: 0.5 },
  { from: 42, base: 57, step: 0.42 },
  { from: 54, base: 62, step: 0.42 },
  { from: 66, base: 67, step: 0.42 },
  { from: 78, base: 72, step: 0.25 },
  { from: 90, base: 75, step: 0.25 },
  { from: 102, base: 78, step: 0.25 },
  { from: 114, base: 81, step: 0.19 }
];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(value + "T00:00:00Z");
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : d;
}
function addMonthsClamped(date, months) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const targetFirst = new Date(Date.UTC(year, month, 1));
  const lastDay = new Date(Date.UTC(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth(), Math.min(day, lastDay)));
}
function calendarMonthsRoundedUp(start, end) {
  let whole = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    end.getUTCMonth() - start.getUTCMonth();
  if (addMonthsClamped(start, whole) > end) whole--;
  return whole + (addMonthsClamped(start, whole).getTime() < end.getTime() ? 1 : 0);
}
function grossBpm(co2) {
  let band = PASSENGER_CAR_RATES[0];
  for (const candidate of PASSENGER_CAR_RATES) {
    if (co2 >= candidate.from) band = candidate;
    else break;
  }
  return Math.round((band.base + (co2 - band.from) * band.perGram) * 100) / 100;
}
function depreciationPercent(months) {
  if (months >= 214) return 100; // 17 years and 10 months
  let band = DEPRECIATION_BANDS[0];
  for (const candidate of DEPRECIATION_BANDS) {
    if (months >= candidate.from) band = candidate;
    else break;
  }
  return Math.min(100, Math.round((band.base + (months - band.from) * band.step) * 100) / 100);
}
export async function onRequestPost({ request }) {
  try {
    const body = await request.json();
    const firstReg = validDate(body.firstReg);
    const approvalDate = validDate(body.approvalDate);
    const co2 = Number(body.co2);
    const mileage = Number(body.mileage);
    const fuel = String(body.fuel || "").toLowerCase();
    const co2Method = String(body.co2Method || "").toLowerCase();

    if (!firstReg || !approvalDate) return json({ error: "Vul een geldige datum eerste toelating en verwachte RDW-goedkeurdatum in." }, 400);
    if (approvalDate < firstReg) return json({ error: "De RDW-goedkeurdatum kan niet vóór de datum eerste toelating liggen." }, 400);
    if (!Number.isFinite(co2) || co2 < 0 || co2 > 1000) return json({ error: "Vul een geldige CO₂-uitstoot in gram per kilometer in." }, 400);
    if (!Number.isFinite(mileage) || mileage < 0) return json({ error: "Vul een geldige kilometerstand in." }, 400);
    if (!["benzine", "diesel", "hybride", "hybride-diesel", "elektrisch"].includes(fuel)) {
      return json({ error: "Kies een ondersteunde brandstofsoort." }, 400);
    }
    if (co2Method !== "wltp") {
      return json({ error: "Voor deze eerste versie is een bevestigde WLTP-waarde nodig. Controleer het CVO of RDW-register." }, 400);
    }
    if (firstReg < new Date("2020-07-01T00:00:00Z")) {
      return json({
        error: "Deze auto heeft een datum eerste toelating vóór 1 juli 2020. Daarvoor is een historische NEDC/WLTP-tariefberekening nodig. Deze versie rekent dit bewust niet met het 2026-tarief door."
      }, 422);
    }
    if (new Date().getUTCFullYear() !== TARIFF_YEAR) {
      return json({ error: "De BPM-tarieven voor het huidige jaar zijn nog niet bijgewerkt. Deze berekening is tijdelijk uitgeschakeld om een verouderde uitkomst te voorkomen." }, 503);
    }

    const gross = grossBpm(co2);
    const isDiesel = fuel === "diesel" || fuel === "hybride-diesel";
    const dieselSurcharge = isDiesel && co2 > DIESEL_THRESHOLD
      ? Math.round((co2 - DIESEL_THRESHOLD) * DIESEL_RATE * 100) / 100
      : 0;
    const grossIncludingSurcharge = Math.round((gross + dieselSurcharge) * 100) / 100;
    const used = mileage >= 3000;
    const months = calendarMonthsRoundedUp(firstReg, approvalDate);
    const depreciation = used ? depreciationPercent(months) : 0;
    const payable = Math.max(0, Math.round(grossIncludingSurcharge * (1 - depreciation / 100) * 100) / 100);

    return json({
      tariffYear: TARIFF_YEAR,
      currency: "EUR",
      grossBpm: gross,
      dieselSurcharge,
      grossIncludingSurcharge,
      depreciationPercent: depreciation,
      depreciationMonths: months,
      payableBpm: payable,
      vehicleStatus: used ? "gebruikt" : "nieuw of nauwelijks gebruikt",
      depreciationMethod: "forfaitaire tabel",
      co2Method: "WLTP",
      approvalDate: body.approvalDate,
      notes: [
        "Berekend met het 2026-tarief voor personenauto's en de forfaitaire afschrijvingstabel.",
        used ? "De afschrijving is berekend tot de opgegeven verwachte RDW-goedkeurdatum." : "Bij minder dan 3.000 km is geen afschrijving toegepast.",
        "Historische tarieven, koerslijstafschrijving en taxatierapport zijn niet meegenomen. Vergelijk deze afzonderlijk voordat BPM-aangifte wordt gedaan."
      ]
    });
  } catch {
    return json({ error: "De BPM-berekening kon niet worden uitgevoerd." }, 500);
  }
}
