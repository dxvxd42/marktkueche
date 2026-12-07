"""Messung: Wie gut liest Claude Haiku Prospektseiten – mit und ohne OCR-Hilfetext?

Holt über die kaufDA-Suche Prospektseiten, siebt per Tesseract vor und lässt jede
Lebensmittelseite zweimal von Haiku lesen:
  A = nur Bild,  B = Bild + OCR-Text (so wie im echten Abruf).
Speichert Bilder, OCR-Text und beide Ergebnisse in test-ergebnisse/<zeit>/ und
schreibt einen Bericht (Anzahl, Preise, Übereinstimmung, Token, Kosten, Zeit).

Aufruf:  .venv/bin/python holen/haiku_test.py --seiten 10
Anmeldung: `ant auth login` oder ANTHROPIC_API_KEY. Kosten bei 10 Seiten: wenige Cent.
"""
import argparse
import json
import re
import sys
import time
from collections import defaultdict
from datetime import datetime
from pathlib import Path

HIER = Path(__file__).resolve().parent
sys.path.insert(0, str(HIER))
import kaufda  # noqa: E402
import prospekte  # noqa: E402

PREIS_EIN, PREIS_AUS = 0.10, 0.50  # $ je Mio. Token, Haiku 5.5 (Prompt ≤ 100K)


def schluessel(name):
    n = prospekte._norm(name)
    return re.sub(r"[^a-z0-9]+", "", n)[:24]


def vergleich(a, b):
    """Angebote zweier Läufe über Namen zuordnen; Preise vergleichen."""
    ka = {schluessel(x["name"]): x for x in a}
    kb = {schluessel(x["name"]): x for x in b}
    gemeinsam = [k for k in ka if k in kb]
    gleicher_preis = sum(1 for k in gemeinsam if ka[k]["preis"] is not None and ka[k]["preis"] == kb[k]["preis"])
    return {"nur_A": len(ka) - len(gemeinsam), "nur_B": len(kb) - len(gemeinsam),
            "gemeinsam": len(gemeinsam), "gleicher_preis": gleicher_preis}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seiten", type=int, default=10)
    ap.add_argument("--begriffe", default="Brokkoli,Hähnchenbrust,Tomaten,Naturjoghurt,Lachs,Äpfel,Paprika,Haferflocken")
    ap.add_argument("--modell", default="claude-haiku-5-5")
    args = ap.parse_args()

    import anthropic
    client = anthropic.Anthropic()  # nimmt ant-Anmeldung oder ANTHROPIC_API_KEY

    cfg = json.loads((HIER / "einstellungen.json").read_text(encoding="utf-8"))
    print("kaufDA-Suche …")
    _, seiten = kaufda.suchen([b.strip() for b in args.begriffe.split(",")], cfg["lat"], cfg["lng"],
                              cfg["kaufda_abstand_s"], cfg["max_entfernung_km"])
    # reihum je Markt, damit verschiedene Prospekt-Layouts drankommen
    je_markt = defaultdict(list)
    for s in sorted(seiten.values(), key=lambda s: -len(s["begriffe"])):
        je_markt[s["markt"]].append(s)
    reihe = []
    while any(je_markt.values()):
        for m in list(je_markt):
            if je_markt[m]:
                reihe.append(je_markt[m].pop(0))
    print(f"{len(seiten)} Seiten gefunden, Märkte: {', '.join(sorted({s['markt'] for s in seiten.values()}))}")

    aus = HIER.parent / "test-ergebnisse" / datetime.now().strftime("%Y%m%d-%H%M")
    aus.mkdir(parents=True, exist_ok=True)
    ergebnisse, uebersprungen = [], 0
    for s in reihe:
        if len(ergebnisse) >= args.seiten:
            break
        nr = len(ergebnisse) + 1
        jpg_pfad = aus / f"{nr:02d}-{s['markt'].replace(' ', '_')}-S{s['seite']}.jpg"
        try:
            jpg = prospekte.lade_bild(s["bild"], jpg_pfad)
        except Exception as e:  # noqa: BLE001
            print(f"  Bild fehlt: {e}")
            continue
        time.sleep(1)
        text = prospekte.ocr(jpg_pfad) or ""
        if not prospekte.ist_nahrung(text):
            uebersprungen += 1
            jpg_pfad.unlink()
            continue
        jpg_pfad.with_suffix(".ocr.txt").write_text(text, encoding="utf-8")
        eintrag = {"datei": jpg_pfad.name, "markt": s["markt"], "seite": s["seite"], "ocr_zeichen": len(text)}
        for art, hilfe in (("A_nur_bild", None), ("B_mit_ocr", text)):
            t0 = time.time()
            try:
                liste, u = prospekte.claude_lesen(client, args.modell, jpg, s["markt"], hilfe)
                eintrag[art] = {"angebote": liste, "zeit_s": round(time.time() - t0, 1),
                                "ein": u.input_tokens, "aus": u.output_tokens}
            except Exception as e:  # noqa: BLE001
                eintrag[art] = {"fehler": str(e)[:200], "angebote": [], "ein": 0, "aus": 0, "zeit_s": 0}
        eintrag["ocr_allein"] = len(prospekte.ocr_namen(text))
        eintrag["vergleich"] = vergleich(eintrag["A_nur_bild"]["angebote"], eintrag["B_mit_ocr"]["angebote"])
        ergebnisse.append(eintrag)
        a, b = eintrag["A_nur_bild"], eintrag["B_mit_ocr"]
        print(f"  {nr:2d} {s['markt']:<10} S.{s['seite']:<3} A: {len(a['angebote']):2d} Angebote  "
              f"B: {len(b['angebote']):2d}  gleich: {eintrag['vergleich']['gemeinsam']}  "
              f"OCR-allein: {eintrag['ocr_allein']}")

    # Bericht
    zeilen = [f"Haiku-Prospekttest {aus.name} – {len(ergebnisse)} Lebensmittelseiten, "
              f"{uebersprungen} Seiten von OCR als Non-Food aussortiert", ""]
    for art in ("A_nur_bild", "B_mit_ocr"):
        ang = [x for e in ergebnisse for x in e[art]["angebote"]]
        ein = sum(e[art]["ein"] for e in ergebnisse)
        aus_t = sum(e[art]["aus"] for e in ergebnisse)
        kosten = ein / 1e6 * PREIS_EIN + aus_t / 1e6 * PREIS_AUS
        fehler = sum(1 for e in ergebnisse if "fehler" in e[art])
        zeit = sum(e[art]["zeit_s"] for e in ergebnisse)
        zeilen.append(f"{art}: {len(ang)} Angebote, davon mit Preis {sum(1 for x in ang if x['preis'] is not None)}, "
                      f"Fehler {fehler}, Token ein/aus {ein}/{aus_t}, Kosten ${kosten:.4f} "
                      f"(${kosten / max(1, len(ergebnisse)):.4f}/Seite), Zeit {zeit:.0f} s")
    v = defaultdict(int)
    for e in ergebnisse:
        for k, n in e["vergleich"].items():
            v[k] += n
    zeilen.append(f"Vergleich A↔B: gemeinsam {v['gemeinsam']} (davon gleicher Preis {v['gleicher_preis']}), "
                  f"nur A {v['nur_A']}, nur B {v['nur_B']}")
    zeilen.append(f"OCR allein (ohne Claude): {sum(e['ocr_allein'] for e in ergebnisse)} Namenszeilen, keine Preise")
    bericht = "\n".join(zeilen)
    (aus / "ergebnisse.json").write_text(json.dumps(ergebnisse, ensure_ascii=False, indent=1), encoding="utf-8")
    (aus / "bericht.txt").write_text(bericht + "\n", encoding="utf-8")
    print("\n" + bericht + f"\n\n→ {aus}")


if __name__ == "__main__":
    main()
