# AutoImportex advertentie-uitlezer

Deze Worker haalt een Mobile.de- of AutoScout24-advertentie server-side op en probeert Schema.org JSON-LD, Open Graph metadata en zichtbare advertentietekst te lezen.

## Deployen
1. Open Cloudflare Dashboard → Workers & Pages → Create → Worker.
2. Geef de Worker de naam `autoimportex-ad-reader`.
3. Gebruik de inhoud van `worker/index.js` als Worker-code, of deploy deze map met Wrangler:
   ```bash
   cd worker
   npx wrangler deploy
   ```
4. Koppel als Custom Domain `api.autoimportex.nl` aan deze Worker. Cloudflare moet DNS en certificaat voor dit subdomein kunnen beheren.
5. De website is ingesteld op `https://api.autoimportex.nl/vehicle`. De Worker accepteert POST JSON: `{"url":"https://..."}`.

## Belangrijk
Een server-side Worker omzeilt browser-CORS, maar omzeilt geen anti-botmaatregelen, login of advertentiebeperkingen. Mobile.de en AutoScout24 kunnen verzoeken blokkeren of velden weglaten. De calculator vult alleen gegevens in die daadwerkelijk uit de pagina kunnen worden afgeleid. Controleer altijd de prijs, kilometerstand, eerste toelating en CO₂-uitstoot.
