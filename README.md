# Marktküche

Gesunde Rezepte aus den aktuellen Supermarkt-Angeboten – vegan, vegetarisch oder mit Fleisch.

## Was die App macht
1. **Angebote sammeln** (täglich, Region Lüneburg): Penny, Aldi Nord und Alnatura direkt von ihren Websites; Lidl, Rewe, Edeka, Kaufland, Netto, Denns u. a. über die öffentliche kaufDA-Suche.
2. **Prospekte sichten**: Prospektseiten, auf denen gesuchte Zutaten vorkommen, werden geladen, per Texterkennung vorgesiebt und von Claude Haiku ausgelesen (nur mit API-Schlüssel; gelesene Seiten werden zwischengespeichert).
3. **Rezepte vorschlagen**: 100 Rezepte (vegan, vegetarisch, mit Fleisch/Fisch), sortiert nach Zutaten im Angebot und den eigenen Schwerpunkten (Eiweiß, Ballaststoffe, Kalorien, Kohlenhydrate, Fett, Zeit).
4. **Selbst ergänzen**: eigene Angebote eintragen oder ein Prospekt-Foto auslesen lassen; mit API-Schlüssel neue Rezepte von Claude erfinden lassen.

## Benutzen
```bash
python3 holen/angebote_holen.py          # Angebote holen → web/angebote.json
cd web && python3 -m http.server 8765    # App: http://127.0.0.1:8765
```
Für das Auslesen der Prospekte: `pip install anthropic`, `ANTHROPIC_API_KEY` setzen, Tesseract mit deutschem Sprachpaket installieren.

## Hinweise
- Angebote ohne Gewähr; maßgeblich ist der Preis im Markt. Nährwerte sind Schätzungen pro Portion.
- Inoffiziell, keine Verbindung zu den genannten Händlern oder kaufDA/Bonial.
