# Nyheter
En personlig nyhetsläsare för hemskärmen. GitHub Actions hämtar kanalernas öppna RSS-flöden ungefär varje halvtimme och publicerar sidan på GitHub Pages.

- `channels.json` och `youtube.json`: kanalerna som hämtas. Nya läggs till från appen via ett ärende, som bara repots ägare kan använda.
- Sparade artiklar, ämnen, dolda ord och inloggningsval ligger bara på den egna enheten.
- `python3 build.py` bygger sidan i `dist/`.
