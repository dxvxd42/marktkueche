#!/usr/bin/env python3
"""Marktküche – Angebote der Supermärkte einsammeln.

Liest nur öffentlich erreichbare Angebotsseiten. Sperrt ein Markt
automatische Abrufe (Bot-Schutz, 403), wird das NICHT umgangen:
die Quelle wird als „gesperrt“ gemeldet und die App fällt auf die
Handeingabe zurück.

Aufruf:  python3 holen/angebote_holen.py [Zieldatei]
Standard-Ziel: web/angebote.json
"""
import html
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from pathlib import Path

HIER = Path(__file__).resolve().parent
sys.path.insert(0, str(HIER))
UA = "Mozilla/5.0 (X11; Linux x86_64) Marktkueche/1.0 (privater Angebotsabruf)"
TIMEOUT = 30


def lade(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "de-DE,de"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return r.read().decode("utf-8", errors="replace")


def lade_gerendert(url):
    """Seite mit Headless-Chromium laden (für Seiten, die Preise per JS nachladen)."""
    browser = shutil.which("chromium") or shutil.which("google-chrome-stable") or shutil.which("chrome")
    if not browser:
        raise RuntimeError("kein Chromium gefunden")
    cmd = [browser, "--headless=new", "--disable-gpu", "--no-first-run",
           "--virtual-time-budget=15000", f"--user-agent={UA}", "--dump-dom", url]
    # GitHub-Server (Ubuntu 24.04) verbieten die Chromium-Sandbox → Absturz (-6). Nur dort ohne Sandbox:
    # Wegwerf-Server, lädt nur die Händlerseite. Lokal bleibt die Sandbox an.
    if os.environ.get("GITHUB_ACTIONS") == "true":
        cmd.insert(1, "--no-sandbox")
    out = subprocess.run(cmd, capture_output=True, timeout=120, text=True)
    if out.returncode != 0 or len(out.stdout) < 1000:
        raise RuntimeError(f"Chromium-Fehler ({out.returncode}): {out.stderr.strip()[-150:]}")
    return out.stdout


def preis(s):
    if s is None:
        return None
    m = re.search(r"(\d+)[.,](\d{2})", s)
    return round(float(f"{m.group(1)}.{m.group(2)}"), 2) if m else None


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


# ---------------------------------------------------------------- Penny
def penny():
    h = lade("https://www.penny.de/angebote")
    if "Angebotspreis" not in h:
        raise RuntimeError("Seitenaufbau unbekannt (kein ‚Angebotspreis‘)")
    # Jede Kachel: <a class="offer-tile__link" href=…><span class="l-visually-hidden">NAME, Angebotspreis|App-preis X €[ (Nur mit App)]</span>
    funde = re.findall(
        r'<a class="offer-tile__link" href="([^"]*)">\s*<span class="l-visually-hidden">(.*?)</span>', h, re.S)
    out, gesehen = [], set()
    for href, inhalt in funde:
        m = re.match(r"\s*(.*?),\s*(Angebotspreis|App-preis)\s*([0-9.,]+)\s*€", inhalt, re.S)
        if not m:
            continue
        name = text(m.group(1))
        p = m.group(3)
        key = (name.lower(), p)
        if key in gesehen:
            continue
        gesehen.add(key)
        a = {"name": name, "preis": preis(p), "link": "https://www.penny.de" + href if href.startswith("/") else href}
        if m.group(2) == "App-preis":
            a["hinweis"] = "nur mit App"
        out.append(a)
    return out


# ---------------------------------------------------------------- Aldi Nord
def aldi_nord():
    h = lade_gerendert("https://www.aldi-nord.de/angebote.html")
    kacheln = h.split('<div class="product-tile" ')[1:]
    if not kacheln:
        raise RuntimeError("Seitenaufbau unbekannt (keine Produktkacheln)")
    out, gesehen = [], set()
    for k in kacheln:
        def feld(cls):
            m = re.search(r'class="[^"]*' + re.escape(cls) + r'[^"]*"[^>]*>(.*?)</(?:p|h2|span|div)>', k, re.S)
            return text(m.group(1)) if m else ""
        name = feld("product-tile__content__upper__product-name")
        if not name:
            continue
        marke = feld("product-tile__content__upper__brand-name")
        p = preis(feld("tag__label--price"))
        m = re.search(r'strike-price"[^>]*><span>([^<]*)<', k)
        uvp = preis(m.group(1)) if m else None
        einheit = feld("tag__marker--salesunit")
        rabatt = feld("tag__promo")
        m = re.search(r'href="(https://www\.aldi-nord\.de/produkt/[^"]+)"', k)
        key = (marke, name, p, einheit)
        if key in gesehen:
            continue
        gesehen.add(key)
        out.append({"name": name, "marke": marke or None, "preis": p, "uvp": uvp,
                    "einheit": einheit or None, "rabatt": rabatt or None,
                    "link": m.group(1) if m else None})
    return out


# ---------------------------------------------------------------- Alnatura
def alnatura():
    h = lade("https://www.alnatura.de/de-de/angebote/")
    karten = h.split('data-slot="product-card"')[1:]
    if not karten:
        raise RuntimeError("Seitenaufbau unbekannt (keine Produktkarten)")
    m = re.search(r"vom (\d\d)\.(\d\d)\.(\d{4}) - (\d\d)\.(\d\d)\.(\d{4})", text(h))
    von = f"{m.group(3)}-{m.group(2)}-{m.group(1)}T00:00:00+01:00" if m else None
    bis = f"{m.group(6)}-{m.group(5)}-{m.group(4)}T23:59:00+01:00" if m else None
    out, gesehen = [], set()
    for k in karten:
        k = k.split("</article>")[0]
        if "Wochenangebot" not in k:  # nur echte Wochenangebote, keine Sortimentskacheln
            continue
        name_m = re.search(r'<img alt="([^"]+)"', k)
        p = re.search(r"(\d+,\d\d)\s*€", text(k))
        if not name_m or not p:
            continue
        name = html.unescape(name_m.group(1)).strip()
        if name in gesehen:
            continue
        gesehen.add(name)
        e = re.search(r"\b(je [^|€]{1,25}?)(?=\s+(?:WIEGEWARE|\d))", text(k))
        out.append({"name": name, "preis": preis(p.group(1)), "einheit": e.group(1).strip() if e else None,
                    "gueltig_von": von, "gueltig_bis": bis})
    return out


QUELLEN = [
    ("Penny", penny),
    ("Aldi Nord", aldi_nord),
    ("Alnatura", alnatura),
]


ALT_MAX_TAGE = 7  # Ersatzdaten einer ausgefallenen Quelle höchstens so lange behalten


def _wochenende():
    """Samstag dieser Woche, 23:59 Uhr deutscher Zeit (Wochenangebote enden samstags)."""
    jetzt = datetime.now(ZoneInfo("Europe/Berlin"))
    sa = jetzt + timedelta(days=(5 - jetzt.weekday()) % 7)
    return sa.replace(hour=23, minute=59, second=0, microsecond=0).isoformat()


def _quelle(name, fn, alt_liste, quellen, angebote, markt_setzen=None, leer_ok=None):
    """Eine Quelle ausführen; bei Fehler die letzten bekannten Angebote behalten."""
    try:
        liste = fn()
        if not liste and leer_ok and leer_ok():
            quellen.append({"name": name, "ok": True, "anzahl": 0, "hinweis": leer_ok()})
            print(f"– {name}: {leer_ok()}")
            return True
        if not liste:
            raise RuntimeError("keine Angebote gefunden")
        if markt_setzen:
            for a in liste:
                a.setdefault("markt", markt_setzen)
                a.setdefault("quelle", "Website")
        # Websites ohne Datum: als Wochenangebot bis Samstag werten, damit
        # nichts Undatiertes liegen bleibt
        bis = _wochenende()
        for a in liste:
            if not a.get("gueltig_bis"):
                a["gueltig_bis"] = bis
                a["bis_geschaetzt"] = True
        angebote += liste
        quellen.append({"name": name, "ok": True, "anzahl": len(liste)})
        print(f"✓ {name}: {len(liste)} Angebote")
        return True
    except urllib.error.HTTPError as e:
        grund = "gesperrt (Bot-Schutz)" if e.code == 403 else f"HTTP {e.code}"
    except Exception as e:  # noqa: BLE001 – eine kaputte Quelle darf den Rest nicht stoppen
        grund = str(e)[:200]
    q = {"name": name, "ok": False, "fehler": grund}
    if alt_liste:
        angebote += alt_liste
        q["alt"] = len(alt_liste)
    quellen.append(q)
    print(f"✗ {name}: {grund}" + (f" (behalte {len(alt_liste)} alte)" if alt_liste else ""))
    return False


def main():
    import argparse
    ap = argparse.ArgumentParser(description="Marktküche – Angebote holen")
    ap.add_argument("ziel", nargs="?", default=str(HIER.parent / "web" / "angebote.json"))
    ap.add_argument("--ohne-kaufda", action="store_true")
    ap.add_argument("--ohne-prospekte", action="store_true")
    ap.add_argument("--max-seiten", type=int, help="Höchstzahl neu zu lesender Prospektseiten")
    ap.add_argument("--begriffe", help="nur diese Begriffe (Komma-getrennt), zum Testen")
    args = ap.parse_args()

    cfg = json.loads((HIER / "einstellungen.json").read_text(encoding="utf-8"))
    ziel = Path(args.ziel)
    alt = {}
    if ziel.exists():
        try:
            alt = json.loads(ziel.read_text(encoding="utf-8"))
        except ValueError:
            alt = {}
    alt_nach_quelle = {}
    # Ist die alte Datei zu alt, taugt sie nicht mehr als Ersatz
    alt_stand = None
    try:
        alt_stand = datetime.fromisoformat(alt.get("stand", ""))
    except ValueError:
        pass
    alt_frisch = alt_stand is not None and datetime.now(timezone.utc) - alt_stand < timedelta(days=ALT_MAX_TAGE)
    for a in alt.get("angebote", []) if alt_frisch else []:
        q = a.get("quelle") or "Website"
        key = f"Website:{a.get('markt')}" if q == "Website" else q
        alt_nach_quelle.setdefault(key, []).append(a)

    angebote, quellen = [], []
    for markt, fn in QUELLEN:
        _quelle(f"{markt} (Website)", fn, alt_nach_quelle.get("Website:" + markt), quellen, angebote, markt_setzen=markt)

    seiten = {}
    if not args.ohne_kaufda:
        import kaufda
        from begriffe import BEGRIFFE
        begriffe = [b.strip() for b in args.begriffe.split(",")] if args.begriffe else BEGRIFFE
        ergebnis = {}

        def kd():
            a, s = kaufda.suchen(begriffe, cfg["lat"], cfg["lng"], cfg["kaufda_abstand_s"], cfg["max_entfernung_km"])
            ergebnis["seiten"] = s
            return a
        _quelle(f"kaufDA ({cfg['ort']})", kd, alt_nach_quelle.get("kaufDA"), quellen, angebote)
        seiten = ergebnis.get("seiten", {})

    if seiten and not args.ohne_prospekte:
        import prospekte
        st_box = {}

        def pr():
            a, st = prospekte.sichten(seiten, HIER / "prospekt_cache.json", cfg["prospekt_modell"],
                                      args.max_seiten if args.max_seiten is not None else cfg["prospekt_max_seiten_pro_lauf"])
            st_box.update(st)
            print(f"  Prospekte: {st}")
            return a
        def pausiert():
            if st_box and not st_box.get("claude") and st_box.get("nur_ocr_ausgeblendet") is not None:
                return "pausiert – ohne Claude (API-Guthaben/Schlüssel) nur Texterkennung, ausgeblendet"
            return None
        _quelle(f"Prospekte ({len(seiten)} Seiten gefunden)", pr, alt_nach_quelle.get("Prospekt"), quellen, angebote,
                leer_ok=pausiert)
        if st_box:
            quellen[-1]["statistik"] = st_box

    # Abgelaufene Angebote entfernen
    import prospekte as _p
    jetzt = datetime.now(timezone.utc)
    vorher = len(angebote)
    angebote = [a for a in angebote if not (_p.datum(a.get("gueltig_bis")) and _p.datum(a.get("gueltig_bis")) < jetzt)]
    if vorher != len(angebote):
        print(f"  {vorher - len(angebote)} abgelaufene Angebote entfernt")

    daten = {
        "stand": jetzt.isoformat(timespec="seconds"),
        "region": {"plz": cfg["plz"], "ort": cfg["ort"]},
        "quellen": quellen,
        "angebote": angebote,
    }
    if not any(q["ok"] for q in quellen) and alt.get("angebote"):
        print("Alle Quellen fehlgeschlagen – alte Datei bleibt unverändert.")
        return 1
    ziel.parent.mkdir(parents=True, exist_ok=True)
    tmp = ziel.with_suffix(".tmp")
    tmp.write_text(json.dumps(daten, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(ziel)
    print(f"→ {ziel} ({len(angebote)} Angebote)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
