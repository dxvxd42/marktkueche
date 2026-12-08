# Marktküche

Web-App (PWA): erfasst Supermarkt-Angebote für Lüneburg (PLZ 21335) und schlägt passende gesunde Rezepte vor.
Ernährung: Vegan / Vegetarisch / Mit Fleisch. Menü „Worauf legst du Wert?“ (Eiweiß, Ballaststoffe, kcal, KH, Fett, Zeit, Angebote).
Kommunikation mit dem Nutzer auf Deutsch.

## Stand (07.12.2026, abends) – hier morgen weitermachen
- **Live:** https://dxvxd42.github.io/marktkueche/ – Repo **öffentlich** (dxvxd42/marktkueche), Actions an, Pages über Workflow; täglicher Abruf 04:30 UTC.
  Erster Lauf ok (622 Angebote), Aldi Nord fiel aus (Chromium-Sandbox auf Ubuntu 24.04) → Fix `--no-sandbox` nur bei `GITHUB_ACTIONS` gepusht; **Ergebnis des 2. Laufs prüfen** (`gh run list`).
- Installierbarkeit live geprüft (CDP: keine Fehler), am **echten Handy noch ungetestet** (iPhone + Android).
- Kein API-Guthaben im Console-Konto (ant-Anmeldung in `~/.local/opt/anthropic-cli/ant`, Apache Ant liegt auch auf PATH!) → Haiku-Prospektlesen ungetestet; Messprogramm `holen/haiku_test.py` (venv `.venv`) wartet. Kein Repo-Secret `ANTHROPIC_API_KEY`.
- Testserver im Heimnetz: `cd web && python3 -m http.server 8765 --bind 192.168.178.177` (ufw muss Port freigeben).

## Offen / nächste Schritte
1. ✓ (07.12.) KI-Koch ohne API-Schlüssel automatisch über Claude-App, Schalter + „Prospekt-Foto“ nur mit Schlüssel sichtbar. App kann an Freundin/Kollegen geteilt werden (Link).
2. **Neu gewünscht (für 08.12.):** Auswahl der Personenanzahl (Rezepte sind für 2 Portionen; Mengen/Einkaufsliste/Wochenplan umrechnen) – offen. ✓ (08.12.) Angebote-Reiter mit Filtern (lokal getestet, Commit 9de5ebd, noch NICHT gepusht).
3. Aldi-Nord-Fix wirkt (2. Lauf: Aldi 288, gesamt 910). Aber dessen Veröffentlichung schlug fehl („No artifacts named github-pages“ – laut Meldung GitHub-Störung, 1. Lauf mit gleichen Bausteinen ok). Prüfen, ob die folgenden Läufe veröffentlichen (`gh run list`); sonst Pages-Bausteine (upload-pages-artifact v3 → aktuell) angleichen.
4. Handytest iPhone/Android (Installieren, Teilen-Ziel Android, Zurück-Taste, Wochenplan).
5. Haiku-Test sobald Guthaben da ist; dann Secret im Repo setzen.
6. Hinweis: Node-20-Warnung bei Actions (läuft noch, Bausteine irgendwann auf neuere Versionen heben – per Commit-Hash pinnen).

## Aufbau
- `holen/angebote_holen.py` – Abrufprogramm (Python, nur Standardbibliothek; `anthropic` optional für Prospekte).
  Quellen: Penny + Aldi Nord + Alnatura (eigene Websites), `kaufda.py` (öffentliche kaufDA-Suche, regional, je Begriff aus `begriffe.py`),
  `prospekte.py` (Prospektseiten, die kaufDA zu den Begriffen nennt: Tesseract-OCR siebt vor, Claude Haiku 5.5 liest Preise; Cache `prospekt_cache.json`). Ohne Claude werden reine OCR-Namen NICHT ausgegeben (nur gecacht), Quelle meldet „pausiert“.
  Einstellungen in `holen/einstellungen.json`. Schreibt `web/angebote.json`.
- `web/` – die App ohne Build-Schritt: `index.html`, `app.js`, `zutaten.js` (Wörterbuch Angebot→Zutat), `rezepte.js` (vegan/vegetarisch),
  `rezepte-fleisch.js`, `naehrwerte.js` ([Fett, Ballaststoffe]; KH wird errechnet), `sw.js`, `manifest.webmanifest`.
- KI im Browser: „Rezept erfinden“ (Standard Opus 5.5, wählbar) und „Prospekt-Foto“ (Haiku 5.5) direkt an api.anthropic.com mit dem Schlüssel des Nutzers (localStorage).
- KI-Koch über Claude-App (Schalter in Einstellungen, `mk.kiWeg`=app, Standard aus): Auftrag per claude.ai/new?q= (≤ 8000 Zeichen, sonst Zwischenablage), Teilen oder Kopieren; Antwort mit json-Block wird eingefügt und über `kiSpeichern` geprüft (freie Zutatennamen per `zuordnen`, abgeleitete wie Zitronengras/Tomatenmark nicht).

## Rezeptliste
- „Einkaufen bei“ (`S.laden`, localStorage `mk.laden`): Angebote nur eines Markts zählen.
- Sortierung: erst Anzahl fehlender Zutaten, dann Gesamtwert (Fokus + Angebotsquote). Gezeigt werden alle Komplett-Rezepte, bei < 12 Stufen mit 1, 2 … fehlenden; Rest über „weitere zeigen“.
- Nicht als „fehlt“ zählen: Vorrat (Gewürze, Öl …), `GRUND` (Zwiebel, Knoblauch, Kräuter, Zitrone, Chili, Ingwer) und Kleinstmengen (EL/TL/Prise …) ab der 4. Zutat.
- Design: frische Palette (Blattgrün/Limette/Tomate/Zitrone), Kontraste ≥ 4,5 gemessen; Kartenfarbe oben je Kategorie.

## Angebote-Reiter
- Umschalter „Für Rezepte“ (nur Angebote mit Zutat passend zur Ernährung) / „Alle Lebensmittel“; Markt-Auswahl, Sortierung (Warengruppe/Zutat/Markt/Preis/Rabatt), Warengruppen-Chips mit Anzahl, „Mit Rabatt“ (≥ 5 %), „Startet bald“. Filter in `mk.angebotFilter`.
- `warengruppe(a)`: 1. Wörter Non-Food/Fertig/Süß, vegan, Fleisch im Namen → 2. Zutat (`Z[k].gruppe`, Abschnitte in zutaten.js) → 3. kaufDA-Kategorie → 4. übrige Wörter (`WG_WOERTER`). Non-Food („sonst“) nur, wenn der Chip gewählt ist. Prüfen: Skript gibt je Gruppe die Namen aus (node, lädt zutaten.js + Ausschnitt aus app.js).

## Wochenplan (Reiter „Woche“)
- `planErstellen`: gierige Auswahl aus Haupt-Kategorien (5/7 Tage, optional 2 Frühstücke im Wechsel), Punkte = Gesamtwert − fehlende Zutaten + Zutaten-Wiederverwendung − gleiche Hauptzutat − >2 Suppen − >3 Fleischtage − 1 je zusätzlichem Markt (nur bei „Alle Märkte“). Gemessen: 2–3 Märkte, 7/7 komplett (veggie/fleisch).
- Einkaufsliste: Zutaten zusammengefasst, Märkte per Mengenüberdeckung gebündelt, Grundzutaten nur bei ohnehin besuchten Märkten. Plan in `mk.plan`, Optionen `mk.planOpt`; „↻“ tauscht einen Tag.

## Handy (iPhone + Android, PWA)
- Icons: `icon.svg` (rund) → icon-192/512; `icon-maskable.svg` (randlos) → icon-maskable-512 (Android) + apple-touch-icon.png 180 (iPhone). Mit `rsvg-convert` neu erzeugen.
- Zurück-Taste: Rezept-Dialog und Reiter legen Verlaufseinträge an (`zeigeTab`, popstate) – Zurück schließt erst den Dialog, dann → Rezepte, dann App verlassen.
- Android-Teilen-Ziel (`share_target`, GET `?antwort=`): Claude-Antwort direkt an die App teilen → wird eingelesen. Kurzbefehle `?tab=angebote|ki`.
- Installieren-Hinweis nur in den Einstellungen (Nutzer will Übersichtlichkeit, keine Banner).
- Installierbarkeit prüfen: Server auf 127.0.0.1, CDP `Page.getInstallabilityErrors` (muss leer sein).

## Regeln
- Bot-Schutz (403) wird NICHT umgangen; keine aus Apps/Websites extrahierten Schlüssel oder Zertifikate (Marktguru, Rewe-mTLS, Lidl-Plus-Imitation ausgeschlossen).
- kaufDA: crawl-delay ≥ 2 s, ehrlicher User-Agent, nur Lebensmittelhändler (Liste `MARKTNAMEN`).
- Neue Rezepte: Zutaten-Schlüssel müssen in `zutaten.js` existieren; `art` muss zu den Zutaten passen (v:1 Milch/Ei, v:2 Fleisch/Fisch). Prüfskript siehe Verlauf (node, lädt alle JS-Dateien).
- Neue Web-Dateien in `sw.js` (APP-Liste) eintragen und CACHE-Version erhöhen.

## Testen
- `python3 holen/angebote_holen.py --begriffe "Brokkoli,Tofu" --max-seiten 3` (schnell), voll ca. 5 Min.
- `cd web && python3 -m http.server 8765` → http://127.0.0.1:8765/?ern=fleisch&fokus=eiweiss
