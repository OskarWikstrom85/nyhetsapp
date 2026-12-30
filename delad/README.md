# Den delade appen
Mina nyheter för fler än ägaren, utan konto. Appen ligger på en egen server hos Cloudflare. Var och en väljer ämnen och kanaler, och kan lägga till vilken sajt som helst som har ett nyhetsflöde (RSS). Kanaler, val och sparade artiklar finns bara i den egna telefonen.

## Sätt upp servern
Du behöver ett gratis Cloudflare-konto.
1. Öppna https://dash.cloudflare.com och gå till Workers & Pages.
2. Tryck på Create application och välj GitHub. Välj repot `nyhetsapp`.
3. Skriv `nyhetsapp` som namn. Lämna Root directory och Build command tomma och Deploy command som `npx wrangler deploy`. Inställningarna ligger i `wrangler.jsonc` i repots rot.
4. Tryck på Save and Deploy. Adressen slutar på `workers.dev`. Det är den du delar.

Varje ändring på main publiceras sedan automatiskt.

## Bra att veta
- Gratisnivån räcker till 100 000 hämtningar per dygn för alla användare tillsammans. En uppdatering är ungefär en hämtning per flöde plus en per ny artikel som kan vara låst.
- Alla som har adressen kan använda appen. Servern svarar bara på anrop från appen själv, lämnar bara ut rubriker och ingresser och har ett tak per användare och minut.
- Servern sparar inget om vem som läser vad.

## Filer
- `server.js`: hämtar och tolkar flöden, kontrollerar om artiklar är låsta och hämtar YouTube-kanaler.
- `app/app.js`: sparar val på enheten och visar startvalet.
- `build.mjs`: gör appen av `index.html` i roten. Stoppar om ett ställe den ändrar har skrivits om.
- `katalog.json` och `settings.json`: kanalerna och ämnena i startvalet.

Prova lokalt: `npx wrangler dev` i repots rot.
