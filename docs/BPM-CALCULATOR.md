# BPM-calculator AutoImportex (eerste versie)

## Wat deze versie doet
- Berekent bruto BPM voor een personenauto met het 2026 CO2-tarief.
- Voegt de dieseltoeslag toe voor diesel en diesel-plug-inhybride.
- Berekent afschrijving met de forfaitaire tabel.
- Gebruikt de opgegeven verwachte RDW-goedkeurdatum als peildatum.
- Past geen afschrijving toe bij minder dan 3.000 km.
- Geeft de uitkomst terug aan de bestaande importcalculator en vult het BPM-veld.

## Bewuste afbakening
Deze eerste versie rekent uitsluitend met personenauto's, eerste toelating vanaf 1 juli 2020, een door de gebruiker bevestigde WLTP-CO2-waarde, het 2026-tarief en de forfaitaire afschrijvingstabel.

Niet inbegrepen: historische BPM-tarieven of vergelijking van oude en huidige tarieven, NEDC-berekeningen voor auto's van vóór 1 juli 2020, koerslijstafschrijving, taxatierapporten en schadecorrecties, bestelauto's, motoren, campers en bijzondere voertuigcategorieën.

Bij auto's met eerste toelating vóór 1 juli 2020 geeft de API bewust geen bedrag terug. Een actuele WLTP- of historische NEDC-berekening vereist aanvullende tarief- en meetmethodekeuzes. Een schijnbaar precies bedrag zou misleidend zijn.

## API
POST /api/bpm

Voorbeeld body:

    {
      "firstReg": "2022-04-15",
      "approvalDate": "2026-12-21",
      "co2": 142,
      "mileage": 65000,
      "fuel": "benzine",
      "co2Method": "wltp"
    }

Mogelijke brandstoffen: benzine, diesel, hybride, hybride-diesel, elektrisch.

De API retourneert onder meer bruto BPM, dieseltoeslag, afschrijvingspercentage, aantal kalendermaanden en te betalen rest-BPM.

## RDW en eigen voertuiggegevens
De bestaande RDW-modelvergelijking blijft behouden. Deze levert Nederlandse referentievoertuigen op basis van merk, model en bouwjaar. Omdat zo'n referentie niet automatisch dezelfde motor, variant, CO2-meetmethode of uitvoering bewijst, wordt de CO2-waarde niet stilzwijgend overgenomen. De gebruiker moet de CO2-waarde en WLTP-meetmethode controleren aan de hand van het CVO of de juiste RDW-registratie.

## Jaarlijkse actualisatie
De 2026-tarieven staan als versiegegevens bovenaan functions/api/bpm.js. Bij een nieuw kalenderjaar moet de tariefconfiguratie worden bijgewerkt aan de hand van de actuele Belastingdienst-tarieven. De API schakelt zichzelf uit als het huidige jaar niet overeenkomt met het geconfigureerde tariefjaar.

## Officiële uitgangspunten
- Belastingdienst, BPM berekenen voor een personenauto: https://www.belastingdienst.nl/wps/wcm/connect/nl/bpm/content/personenauto-bpm-tarief-berekenen
- Belastingdienst, afschrijving gebruikte motorrijtuigen: https://www.belastingdienst.nl/wps/wcm/connect/nl/bpm/content/bpm-afschrijving-koerslijst-taxatierapport-forfaitaire-tabel
- RDW Open Data, gekentekende voertuigen: https://opendata.rdw.nl/resource/m9d7-ebf2.json
- RDW Open Data, brandstofgegevens: https://opendata.rdw.nl/resource/8ys7-d773.json

De berekening is een indicatie en geen garantie dat de Belastingdienst een aangifte of gekozen methode accepteert. Controleer altijd de gegevens en actuele regelgeving vóór aangifte.
