# Träning

Träningsdagbok för iPhone. En webbapp som läggs på hemskärmen, fungerar offline och sparar allt i telefonen (IndexedDB). Ingen server och ingen inloggning. Koden i repot innehåller ingen träningsdata.

## Filer

| Fil | Innehåll |
| --- | --- |
| `data.js` | Övningslista, kettlebells, viktskivor och standardinställningar |
| `app.js` | Skärmar och knappar |
| `app.css` | Utseende, med temana längst ner |
| `themes/` | Bilderna högst upp på startsidan för varje tema |
| `logic.js` | Beräkningar, texter och kontroll av säkerhetskopior |
| `db.js` | Databasen i telefonen |
| `sw.js` | Offline och uppdateringar |

Inget byggsteg behövs. Filerna publiceras som de är med GitHub Pages.

## När du ändrar något

1. Ändra filen.
2. Höj `VERSION` i `sw.js`, till exempel från `1.0.0` till `1.0.1`. Annars märker telefonen inte ändringen.
3. Lägg nya filer i listan `FILES` i `sw.js`.
4. Kör testerna.
5. Publicera. Appen visar "Ny version finns" nästa gång den öppnas med nät.

Ändra aldrig id på en övning i `data.js` eller ett gammalt block i `db.js`. Gamla pass hänger på dem.

## Tester

    npm i --no-save playwright && npx playwright install chromium
    node --test tests/logic.test.js
    node tests/app.test.mjs

Typsnitten Barlow, Righteous, Anton och Outfit ingår med sina licenser i `fonts/`.
