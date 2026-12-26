# Hemskärmsappen
Samma app som i Claude, men fristående på GitHub Pages: https://oskarwikstrom85.github.io/nyhetsapp/

`.github/workflows/nyheter.yml` kör ungefär varje halvtimme och vid ändringar på main: `python3 pages/export.py site && python3 site/build.py`, sedan publiceras `site/dist`. `index.html`, `fetch.py` och `youtube.py` i roten delas med Claude-appen. Exporten stoppar om ett ställe den ändrar i `index.html` har skrivits om.

- Kanalerna för hemskärmsappen ligger i `pages/channels.json` och `pages/youtube.json`, inte i rotens `channels.json`.
- Knappen Uppdatera läser in den senaste hämtningen, den startar ingen ny.
- Egna val sparas på enheten (`public/bridge.js`) och synkas inte mellan iPhone och iPad.
- Ny kanal: appen öppnar ett förifyllt ärende på GitHub, `add.py` lägger in den. Bara repots ägare kan göra det. Borttagning döljer kanalen på enheten.
