"""kaufDA-Suche: regionale Angebote + Prospektseiten, auf denen Suchbegriffe vorkommen.

Nutzt nur die öffentliche Suche, die auch die Website verwendet (laut robots.txt
nicht gesperrt), mit ehrlichem User-Agent und Abstand zwischen den Abrufen
(robots.txt verlangt crawl-delay 2). Kein Login, keine Schlüssel.
Vorbild: github.com/smlfg/angebote-cli (MIT).
"""
import json
import time
import urllib.parse
import urllib.request

UA = "Mozilla/5.0 (X11; Linux x86_64) Marktkueche/1.0 (privater Angebotsabruf)"

# kaufDA-Händlernamen → Anzeigenamen in der App
MARKTNAMEN = {
    "REWE": "Rewe", "EDEKA": "Edeka", "Netto Marken-Discount": "Netto", "ALDI Nord": "Aldi Nord",
    "ALDI SÜD": "Aldi Süd", "Denns BioMarkt": "Denns", "Penny": "Penny", "Lidl": "Lidl",
    "Kaufland": "Kaufland", "Alnatura": "Alnatura", "NORMA": "Norma", "Marktkauf": "Marktkauf",
    "Globus": "Globus", "famila": "Famila", "Famila": "Famila", "combi": "Combi", "nah und gut": "Edeka",
}
# Nur diese Lebensmittelhändler werden übernommen (alles andere – IKEA, Tchibo, Drogerien … – fällt raus).


def _get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def _preis(p):
    if not isinstance(p, dict):
        return None
    v = p.get("mainPrice")
    if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
        return round(float(v), 2)
    return None


def suchen(begriffe, lat, lng, abstand_s=2.5, max_km=25, log=print):
    """Liefert (angebote, prospektseiten).

    prospektseiten: dict schlüssel → {markt, bild, prospekt_id, seite, gueltig_von, gueltig_bis, begriffe:set}
    """
    angebote, gesehen = [], set()
    seiten = {}
    fehler = 0
    for i, begriff in enumerate(begriffe):
        if i:
            time.sleep(abstand_s)
        q = urllib.parse.urlencode({"query": begriff, "lat": lat, "lng": lng, "offset": 0, "limit": 48})
        try:
            d = _get(f"https://www.kaufda.de/api/search?{q}")
        except Exception as e:  # noqa: BLE001
            fehler += 1
            log(f"  kaufDA „{begriff}“: {e}")
            if fehler >= 5 and fehler > i // 2:
                raise RuntimeError(f"zu viele Fehler ({fehler}) – abgebrochen") from e
            continue
        c = (d.get("searchResults") or {}).get("contents") or {}

        gueltig = {}
        for b in c.get("brochures") or []:
            x = b.get("content") or {}
            pub = (x.get("publisher") or {}).get("name") or ""
            gueltig[str(x.get("id"))] = (x.get("validFrom"), x.get("validUntil"))
            if pub not in MARKTNAMEN or (x.get("distance") or 0) > max_km:
                continue
            bild = (x.get("brochureImage") or {}).get("url") or x.get("image") or ""
            bild = bild.split("?")[0]
            if "content-media.bonial.biz" not in bild:
                continue
            key = bild
            s = seiten.setdefault(key, {
                "markt": MARKTNAMEN.get(pub, pub), "bild": bild, "prospekt_id": x.get("id"),
                "seite": x.get("pageNumber"), "gueltig_von": x.get("validFrom"),
                "gueltig_bis": x.get("validUntil"), "begriffe": set(),
            })
            s["begriffe"].add(begriff)

        for o in c.get("offers") or []:
            if o.get("type") not in (None, "OFFER"):
                continue
            pub = o.get("publisherName") or ""
            if pub not in MARKTNAMEN:  # nur Lebensmittelhändler
                continue
            oid = str(o.get("id"))
            if oid in gesehen:
                continue
            gesehen.add(oid)
            titel = (o.get("title") or "").strip()
            if not titel:
                continue
            pfade = o.get("categoryPaths") or []
            namen = [x.get("name", "") for x in (pfade[0] if pfade else []) if isinstance(x, dict)]
            if namen and "Lebensmittel" not in namen:
                continue  # Getränke, Drogerie, Non-Food
            kategorie = " › ".join(n for n in namen if n not in ("Lebensmittel und Getränke", "Produkte", "Lebensmittel")) or None
            vf, vu = o.get("validFrom"), o.get("validUntil")
            parent = o.get("parentContent") or {}
            if (not vf or not vu) and str(parent.get("id")) in gueltig:
                vf, vu = gueltig[str(parent.get("id"))]
            pr = o.get("prices") or {}
            angebote.append({
                "markt": MARKTNAMEN.get(pub, pub),
                "name": titel,
                "marke": (o.get("brand") or None),
                "preis": _preis(pr),
                "uvp": round(float(pr["secondaryPrice"]), 2) if isinstance(pr.get("secondaryPrice"), (int, float)) and pr.get("secondaryPrice") and pr["secondaryPrice"] > (pr.get("mainPrice") or 0) else None,
                "einheit": (o.get("description") or pr.get("description") or None),
                "kategorie": kategorie,
                "grundpreis": pr.get("priceByBaseUnit") or None,
                "gueltig_von": vf, "gueltig_bis": vu,
                "quelle": "kaufDA",
            })
        if (i + 1) % 10 == 0:
            log(f"  kaufDA: {i + 1}/{len(begriffe)} Begriffe, {len(angebote)} Angebote, {len(seiten)} Prospektseiten")
    return angebote, seiten
