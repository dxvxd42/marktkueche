"""Prospektseiten sichten und Angebote auslesen.

Ablauf je Seite:
 1. Seitenbild laden (Bildserver content-media.bonial.biz, robots.txt erlaubt Bilder).
 2. Texterkennung (Tesseract, deutsch) – kostenlos. Seiten ohne Lebensmittel werden
    übersprungen und nicht an Claude geschickt.
 3. Claude (Standard: Haiku 5.5) liest Name, Preis, Menge – der OCR-Text geht als
    Hilfe mit. Ohne API-Schlüssel: nur OCR → Produktnamen ohne Preis.
Bereits gelesene Seiten liegen in prospekt_cache.json und kosten beim nächsten Lauf nichts.
"""
import base64
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

UA = "Mozilla/5.0 (X11; Linux x86_64) Marktkueche/1.0 (privater Angebotsabruf)"
HIER = Path(__file__).resolve().parent

# Wortstämme, an denen die OCR eine Lebensmittelseite erkennt (normalisiert: ä→ae …)
NAHRUNG = [
    "kartoffel", "zwiebel", "tomate", "paprika", "gurke", "zucchini", "brokkoli", "broccoli", "kohl",
    "salat", "spinat", "champignon", "pilz", "moehre", "karotte", "kuerbis", "lauch", "porree", "bohne",
    "erbse", "linse", "kichererbse", "tofu", "apfel", "aepfel", "birne", "banane", "orange", "zitrone",
    "clementine", "mandarine", "beere", "kiwi", "mango", "traube", "avocado", "obst", "gemuese",
    "haferflocken", "muesli", "reis", "nudel", "spaghetti", "penne", "fusilli", "gnocchi", "quinoa",
    "couscous", "bulgur", "brot", "nuss", "nuesse", "mandel", "cashew", "joghurt", "skyr", "quark",
    "kaese", "feta", "mozzarella", "gouda", "parmesan", "eier", "milch", "butter", "haferdrink",
    "kokosmilch", "oel", "ingwer", "knoblauch", "mais", "sellerie", "fenchel", "rote bete", "kraeuter",
    "haehnchen", "puten", "rind", "schwein", "hackfleisch", "gulasch", "steak", "filet", "lachs", "fisch",
    "garnele", "fleisch",
]

SCHEMA = {
    "type": "object",
    "properties": {
        "angebote": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "marke": {"anyOf": [{"type": "string"}, {"type": "null"}]},
                    "preis": {"anyOf": [{"type": "number"}, {"type": "null"}]},
                    "einheit": {"anyOf": [{"type": "string"}, {"type": "null"}]},
                    "hinweis": {"anyOf": [{"type": "string"}, {"type": "null"}]},
                },
                "required": ["name", "marke", "preis", "einheit", "hinweis"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["angebote"],
    "additionalProperties": False,
}

ANWEISUNG = """Du liest eine Seite aus einem deutschen Supermarkt-Prospekt ({markt}).
Liste alle LEBENSMITTEL-Angebote dieser Seite auf (keine Getränke mit Alkohol, keine Non-Food-Artikel wie Kleidung, Pflanzen, Technik, Drogerie).
Pro Angebot:
- name: Produktbezeichnung wie gedruckt, ohne Marke (z. B. "Bio-Cherrytomaten")
- marke: Marke oder null
- preis: Angebotspreis in Euro als Zahl (z. B. 1.19; ein großes "1" mit kleinem "19" daneben bedeutet 1.19). Unklar → null
- einheit: Packungsgröße/Menge wie gedruckt (z. B. "500-g-Schale", "je kg") oder null
- hinweis: Bedingungen wie "nur mit App", "ab 2 Stück", "Mo–Mi" oder null
Erfinde nichts. Wenn die Seite keine Lebensmittel zeigt, gib eine leere Liste zurück.
Zur Hilfe der Text einer automatischen Texterkennung derselben Seite (fehlerhaft, Preise fehlen oft):
---
{ocr}
---"""


def datum(s):
    """'2026-12-12T22:00:00.000+0000' → aware datetime (oder None)."""
    from datetime import datetime, timedelta, timezone
    m = re.match(r"(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?", str(s or ""))
    if not m:
        return None
    y, mo, d, h, mi, se, tz = m.groups()
    off = timezone.utc
    if tz and tz != "Z":
        tz = tz.replace(":", "")
        sign = 1 if tz[0] == "+" else -1
        off = timezone(sign * timedelta(hours=int(tz[1:3]), minutes=int(tz[3:5])))
    return datetime(int(y), int(mo), int(d), int(h), int(mi), int(se or 0), tzinfo=off)


def _norm(s):
    return (s or "").lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")


def _tessdata():
    """Pfad mit deu.traineddata finden (System oder holen/tessdata)."""
    eigen = HIER / "tessdata"
    if (eigen / "deu.traineddata").exists():
        return str(eigen)
    try:
        out = subprocess.run(["tesseract", "--list-langs"], capture_output=True, text=True, timeout=20)
        if "deu" in out.stdout.split():
            return None  # System-Standard reicht
    except (OSError, subprocess.SubprocessError):
        pass
    return False  # kein Deutsch verfügbar


def ocr(pfad):
    if not shutil.which("tesseract"):
        return None
    td = _tessdata()
    if td is False:
        return None
    cmd = ["tesseract", str(pfad), "-", "-l", "deu"]
    if td:
        cmd += ["--tessdata-dir", td]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.SubprocessError):
        return None
    return out.stdout if out.returncode == 0 else None


def lade_bild(url, ziel):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        daten = r.read()
    if not daten.startswith(b"\xff\xd8"):
        raise RuntimeError("kein JPEG erhalten")
    Path(ziel).write_bytes(daten)
    return daten


def ist_nahrung(text):
    n = _norm(text)
    return sum(1 for w in NAHRUNG if w in n) >= 2


def claude_lesen(client, modell, jpg, markt, ocr_text):
    import anthropic  # nur nötig, wenn ein Schlüssel da ist

    prompt = ANWEISUNG.format(markt=markt, ocr=(ocr_text or "(keine Texterkennung verfügbar)")[:6000])
    try:
        r = client.messages.create(
            model=modell,
            max_tokens=8000,
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
            messages=[{"role": "user", "content": [
                {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                             "data": base64.standard_b64encode(jpg).decode()}},
                {"type": "text", "text": prompt},
            ]}],
        )
    except anthropic.RateLimitError:
        time.sleep(30)
        raise
    if r.stop_reason == "refusal":
        raise RuntimeError("Claude hat die Seite abgelehnt")
    if r.stop_reason == "max_tokens":
        raise RuntimeError("Antwort abgeschnitten (max_tokens)")
    text = next(b.text for b in r.content if b.type == "text")
    return json.loads(text)["angebote"], r.usage


def ocr_namen(ocr_text):
    """Notbehelf ohne Claude: Zeilen mit Lebensmittel-Wörtern als Produktnamen."""
    out = []
    for z in (ocr_text or "").splitlines():
        z = z.strip(" |‚,.;:-*{}()[]")
        if 4 <= len(z) <= 60 and any(w in _norm(z) for w in NAHRUNG) and not re.search(r"\d{3,}|kg =|= \d", z):
            out.append({"name": z, "marke": None, "preis": None, "einheit": None, "hinweis": "aus Texterkennung, Preis unbekannt"})
    return out


def sichten(seiten, cache_pfad, modell, max_seiten, log=print):
    """seiten: dict von kaufda.suchen(). Liefert (angebote, statistik)."""
    cache = {}
    if Path(cache_pfad).exists():
        try:
            cache = json.loads(Path(cache_pfad).read_text(encoding="utf-8"))
        except ValueError:
            cache = {}

    client = None
    if os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        try:
            import anthropic
            client = anthropic.Anthropic()
        except ImportError:
            log("  Prospekte: Paket ‚anthropic‘ fehlt – nur Texterkennung")
    else:
        log("  Prospekte: kein ANTHROPIC_API_KEY – nur Texterkennung (ohne Preise)")
    ocr_da = bool(shutil.which("tesseract")) and _tessdata() is not False
    if not ocr_da:
        log("  Prospekte: Tesseract mit Deutsch fehlt – Vorsieben entfällt")

    st = {"neu": 0, "aus_cache": 0, "ohne_lebensmittel": 0, "claude": 0, "fehler": 0, "eingabe_token": 0, "ausgabe_token": 0}
    reihenfolge = sorted(seiten.values(), key=lambda s: -len(s["begriffe"]))
    angebote = []
    with tempfile.TemporaryDirectory() as tmp:
        for s in reihenfolge:
            key = s["bild"]
            eintrag = cache.get(key)
            # Ein Cache-Eintrag ohne Claude wird neu gelesen, sobald ein Schlüssel da ist
            if eintrag and not (client and eintrag.get("art") == "ocr"):
                st["aus_cache"] += 1
            else:
                if st["neu"] >= max_seiten:
                    continue
                st["neu"] += 1
                jpg_pfad = Path(tmp) / "seite.jpg"
                try:
                    jpg = lade_bild(key, jpg_pfad)
                    time.sleep(1)
                    text = ocr(jpg_pfad) if ocr_da else None
                    if text is not None and not ist_nahrung(text):
                        eintrag = {"art": "leer", "angebote": []}
                        st["ohne_lebensmittel"] += 1
                    elif client:
                        liste, usage = claude_lesen(client, modell, jpg, s["markt"], text)
                        st["claude"] += 1
                        st["eingabe_token"] += usage.input_tokens
                        st["ausgabe_token"] += usage.output_tokens
                        eintrag = {"art": "claude", "angebote": liste}
                    else:
                        eintrag = {"art": "ocr", "angebote": ocr_namen(text)}
                except Exception as e:  # noqa: BLE001 – eine Seite darf den Lauf nicht stoppen
                    st["fehler"] += 1
                    log(f"  Prospektseite {s['markt']} S. {s['seite']}: {e}")
                    continue
                eintrag["gueltig_bis"] = s["gueltig_bis"]
                cache[key] = eintrag
            # Reine OCR-Namen (ohne Claude) sind zu unsauber und ohne Preis: nicht
            # ausgeben, nur im Cache merken – sie werden mit Schlüssel neu gelesen
            if eintrag.get("art") == "ocr":
                st["nur_ocr_ausgeblendet"] = st.get("nur_ocr_ausgeblendet", 0) + 1
                continue
            for a in eintrag.get("angebote", []):
                angebote.append({**a, "markt": s["markt"], "quelle": "Prospekt",
                                 "seite": s["seite"], "gueltig_von": s["gueltig_von"],
                                 "gueltig_bis": s["gueltig_bis"]})

    # Abgelaufene Prospekte aus dem Cache werfen
    from datetime import datetime, timezone
    jetzt = datetime.now(timezone.utc)

    def abgelaufen(e):
        d = datum(e.get("gueltig_bis"))
        return d is not None and d < jetzt
    cache = {k: v for k, v in cache.items() if not abgelaufen(v)}
    Path(cache_pfad).write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")
    return angebote, st
