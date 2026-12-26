# Hemskärmsappen
Samma app som i Claude, men fristående på GitHub Pages. Det här repot är privat och är källan. Ett separat publikt repo får bara det som `export.py` skriver ut, så README, historik och rutiner härifrån blir inte publika.

`python3 pages/export.py <mapp med det publika repot>`, granska, committa och pusha. `index.html`, `fetch.py` och `youtube.py` delas med Claude-appen. Exporten stoppar om ett ställe den ändrar i `index.html` har skrivits om.

- Hämtning: `workflow.yml`, varje halvtimme, utan Claude. Knappen Uppdatera läser in den senaste hämtningen.
- Egna val sparas på enheten (`public/bridge.js`) och synkas inte mellan iPhone och iPad.
- Ny kanal: appen öppnar ett förifyllt ärende på GitHub, `add.py` lägger in den. Borttagning döljer kanalen på enheten.
