/* Marktküche – App-Logik. Keine Fremdbibliotheken, keine Tracker.
 * Daten: angebote.json (vom Abrufprogramm), eigene Angebote + Einstellungen in localStorage.
 */
(function () {
  'use strict';
  const { Z, zuordnen, AUCH, norm } = window.MKZutaten;
  const REZEPTE = window.MKRezepte;
  const NW = window.MKNaehrwerte || {};
  function naehrwerte(r) {
    if (r.f == null && NW[r.id]) [r.f, r.b] = NW[r.id];
    if (r.kh == null && r.kcal && r.f != null && r.eiweiss != null) r.kh = Math.max(0, Math.round((r.kcal - 4 * (r.eiweiss || 0) - 9 * r.f - 2 * (r.b || 0)) / 4));
    return r;
  }
  REZEPTE.forEach(naehrwerte);
  const FOKUS = [
    { id: 'eiweiss', name: 'Viel Eiweiß', wert: r => r.eiweiss, hoch: true },
    { id: 'ballast', name: 'Viele Ballaststoffe', wert: r => r.b, hoch: true },
    { id: 'kcal', name: 'Wenig Kalorien', wert: r => r.kcal, hoch: false },
    { id: 'kh', name: 'Wenig Kohlenhydrate', wert: r => r.kh, hoch: false },
    { id: 'fett', name: 'Wenig Fett', wert: r => r.f, hoch: false },
    { id: 'schnell', name: 'Schnell (Zeit)', wert: r => r.zeit, hoch: false },
    { id: 'angebote', name: 'Viele Angebote (günstig)', wert: null },
  ];
  const ALLE_MAERKTE = ['Aldi Nord', 'Aldi Süd', 'Alnatura', 'Denns', 'Edeka', 'Kaufland', 'Lidl', 'Netto', 'Penny', 'Rewe', 'Norma', 'Marktkauf', 'Famila', 'Combi', 'Globus'];
  const API = 'https://api.anthropic.com/v1/messages';
  const API_VERSION = '2026-10-21';

  // ---------------------------------------------------------- Speicher
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('mk.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('mk.' + k, JSON.stringify(v)); } catch { /* voll */ } },
  };
  const S = {
    ern: LS.get('ern', 'vegan'),
    maerkte: LS.get('maerkte', null), // null = alle
    favs: new Set(LS.get('favs', [])),
    eigene: LS.get('eigene', []),
    kiRezepte: LS.get('kiRezepte', []).map(naehrwerte),
    fokus: LS.get('fokus', []), nurFleisch: false,
    laden: LS.get('laden', null), alleZeigen: false, plan: LS.get('plan', null), // laden: ein Markt für die Rezepte (null = alle)
    kat: null, zeit: false, nurFav: false, nurKi: false, suche: '',
    ansicht: 'zutaten', aSuche: '',
    daten: null,
  };

  // ---------------------------------------------------------- Helfer
  const $ = (s, el = document) => el.querySelector(s);
  function h(tag, attrs, ...kinder) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kinder.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
    return el;
  }
  const breite = (el, q) => { el.style.width = Math.round(q * 100) + '%'; return el; }; // CSSOM statt style-Attribut (CSP)
  const euro = p => (p == null ? '' : p.toFixed(2).replace('.', ',') + ' €');
  const datum = s => { const d = new Date(s); return isNaN(d) ? null : d; };
  const kurzDatum = d => d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
  function marktAktiv(m) { return !S.maerkte || S.maerkte.includes(m); }

  // ---------------------------------------------------------- Angebote aufbereiten
  let ANGEBOTE = [];     // alle gültigen Lebensmittel-Angebote der gewählten Märkte, mit .keys
  let PRO_ZUTAT = {};    // key → Angebote, nach Preis sortiert

  function aufbereiten() {
    const jetzt = Date.now();
    const bald = jetzt + 3 * 864e5; // Angebote, die in den nächsten 3 Tagen starten, zählen mit
    const roh = (S.daten?.angebote || []).concat(S.eigene.map(e => ({ ...e, quelle: 'eigene' })));
    const gesehen = new Set();
    ANGEBOTE = [];
    for (const a of roh) {
      if (!a || !a.name || !marktAktiv(a.markt)) continue;
      // Reine Texterkennung ohne Claude (kein Preis, unsaubere Namen) ausblenden
      if (a.quelle === 'Prospekt' && a.preis == null && /Texterkennung/.test(a.hinweis || '')) continue;
      const bis = datum(a.gueltig_bis), von = datum(a.gueltig_von);
      if (bis && bis.getTime() < jetzt) continue;
      if (von && von.getTime() > bald) continue;
      const sig = (a.markt + '|' + (a.marke || '') + '|' + a.name + '|' + a.preis).toLowerCase();
      if (gesehen.has(sig)) continue;
      gesehen.add(sig);
      const keys = zuordnen((a.marke || '') + ' ' + a.name, a.kategorie);
      ANGEBOTE.push({ ...a, keys, _von: von, _bis: bis });
    }
    PRO_ZUTAT = {};
    for (const a of ANGEBOTE) for (const k of a.keys) (PRO_ZUTAT[k] ||= []).push(a);
    for (const l of Object.values(PRO_ZUTAT)) l.sort((x, y) => (x.preis ?? 99) - (y.preis ?? 99));
  }

  const imLaden = l => (S.laden ? l.filter(a => a.markt === S.laden) : l);
  function angeboteFuer(key) {
    const l = imLaden(PRO_ZUTAT[key] || []);
    if (l.length) return { ang: l, ersatz: null };
    for (const alt of AUCH[key] || []) {
      const la = imLaden(PRO_ZUTAT[alt] || []);
      if (la.length) return { ang: la, ersatz: alt };
    }
    return { ang: [], ersatz: null };
  }

  // ---------------------------------------------------------- Rezepte bewerten
  // Grundzutaten, die man meist im Haus hat: zählen weder als Angebot noch als „fehlt“ (Gewürze, Öl usw. stehen ohnehin im Vorrat)
  const GRUND = new Set(['zwiebel', 'knoblauch', 'kraeuter', 'zitrone', 'chili', 'ingwer']);
  // Kleinstmengen (Topping, Würze) einer Nebenzutat zählen ebenfalls nicht als „fehlt“
  const KLEIN = /\b(el|tl|prise|prisen|etwas|spritzer|handvoll|zum (bestreuen|garnieren)|nach geschmack)\b/i;
  function bewerten(r) {
    let punkte = 0, max = 0, treffer = 0, noetig = 0;
    const fehlt = [];
    const details = r.z.map(([key, menge], i) => {
      const { ang, ersatz } = angeboteFuer(key);
      const grund = GRUND.has(key) || !!Z[key]?.vorrat || (i >= 3 && KLEIN.test(menge || ''));
      if (!grund) {
        const gew = i < 3 ? 2 : 1;      // die ersten drei sind die Hauptzutaten
        max += gew; noetig++;
        if (ang.length) { punkte += ersatz ? gew * 0.6 : gew; treffer++; } else fehlt.push(key);
      }
      return { key, menge, ang, ersatz, grund };
    });
    return { r, punkte, quote: max ? punkte / max : 0, treffer, noetig, fehlt, details };
  }

  let letzteFilter = '';
  function sichtbareRezepte() {
    // Ändern sich die Filter, wird „weitere zeigen“ wieder eingeklappt
    const sig = JSON.stringify([S.ern, S.laden, S.kat, S.zeit, S.nurFleisch, S.fokus]);
    if (sig !== letzteFilter) { letzteFilter = sig; S.alleZeigen = false; }
    const alle = REZEPTE.concat(S.kiRezepte);
    const q = S.suche.trim().toLowerCase();
    return alle
      .filter(r => S.ern === 'fleisch' || r.art === 'vegan' || (S.ern === 'veggie' && r.art === 'veggie'))
      .filter(r => !S.nurFleisch || r.art === 'fleisch')
      .filter(r => !S.kat || r.kat === S.kat)
      .filter(r => !S.zeit || r.zeit <= 30)
      .filter(r => !S.nurFav || S.favs.has(r.id))
      .filter(r => !S.nurKi || r.ki)
      .filter(r => !q || r.name.toLowerCase().includes(q) || r.z.some(([k]) => (Z[k]?.name || k).toLowerCase().includes(q)))
      .map(bewerten)
      .map((b, _, alle) => { b.gesamt = gesamtwert(b, alle); return b; })
      // Erst die Rezepte, für die alles im Angebot ist, dann mit 1, 2 … fehlenden Zutaten
      .sort((a, b) => a.fehlt.length - b.fehlt.length || b.gesamt - a.gesamt || b.punkte - a.punkte || a.r.zeit - b.r.zeit);
  }

  // Gesamtwert: Angebots-Passung + gewählte Schwerpunkte (je 0..1, über die sichtbaren Rezepte normiert)
  function gesamtwert(b, alle) {
    let w = b.quote * (S.fokus.length ? 1 : 3) + b.punkte / 100;
    for (const id of S.fokus) {
      const f = FOKUS.find(x => x.id === id);
      if (!f) continue;
      if (!f.wert) { w += b.quote * 1.5; continue; }
      const werte = alle.map(x => f.wert(x.r)).filter(v => v != null);
      const v = f.wert(b.r);
      if (v == null || !werte.length) continue;
      const min = Math.min(...werte), max = Math.max(...werte);
      const n = max > min ? (v - min) / (max - min) : 0.5;
      w += 1.5 * (f.hoch ? n : 1 - n);
    }
    return w;
  }

  // ---------------------------------------------------------- Darstellung: Rezepte
  function etiketten(r) {
    return h('div', { class: 'meta' },
      h('span', { class: 'etikett ' + r.art }, r.art === 'vegan' ? 'vegan' : r.art === 'veggie' ? 'vegetarisch' : r.fisch ? 'mit Fisch' : 'mit Fleisch'),
      r.ki ? h('span', { class: 'etikett ki' }, '✦ KI') : null,
      r.zeit != null ? h('span', { class: 'etikett' + (S.fokus.includes('schnell') ? ' hervor' : '') }, '⏱ ' + r.zeit + ' Min.') : null,
      r.kcal ? h('span', { class: 'etikett' + (S.fokus.includes('kcal') ? ' hervor' : '') }, 'ca. ' + r.kcal + ' kcal') : null,
      r.eiweiss ? h('span', { class: 'etikett' + (S.fokus.includes('eiweiss') ? ' hervor' : '') }, r.eiweiss + ' g Eiweiß') : null,
      r.b != null && S.fokus.includes('ballast') ? h('span', { class: 'etikett hervor' }, r.b + ' g Ballaststoffe') : null,
      r.kh != null && S.fokus.includes('kh') ? h('span', { class: 'etikett hervor' }, r.kh + ' g KH') : null,
      r.f != null && S.fokus.includes('fett') ? h('span', { class: 'etikett hervor' }, r.f + ' g Fett') : null);
  }

  function naehrTabelle(r) {
    const z = [['kcal', r.kcal, 'kcal'], ['eiweiss', r.eiweiss, 'Eiweiß g'], ['kh', r.kh, 'KH g'], ['fett', r.f, 'Fett g'], ['ballast', r.b, 'Ballastst. g']];
    return h('div', { class: 'naehr', 'aria-label': 'Nährwerte pro Portion (Schätzung)' },
      z.map(([id, v, t]) => h('div', { class: S.fokus.includes(id) ? 'hervor' : null }, h('b', null, v ?? '–'), t)));
  }

  const MIN_REZEPTE = 12;  // so viele sollen mindestens sichtbar sein – sonst kommen Rezepte mit fehlenden Zutaten dazu
  const KAT_ICON = { 'Frühstück': '🥣', 'Hauptgericht': '🍲', 'Suppe': '🥕', 'Salat & Bowl': '🥗' };
  const katKlasse = k => 'kat-' + norm(k || '').trim().replace(/[^a-z]+/g, '-');
  const zName = k => Z[k]?.name || k;

  function zeigeRezepte() {
    const liste = sichtbareRezepte();
    const box = $('#rezept-liste');
    box.replaceChildren();
    if (!liste.length) {
      $('#rezept-info').textContent = '';
      box.append(h('p', { class: 'leer' }, S.nurKi ? 'Noch keine KI-Rezepte. Im Reiter „KI-Koch“ kannst du eins erfinden lassen.' : 'Keine passenden Rezepte.'));
      return;
    }
    // Bei gezielter Suche/Favoriten alles zeigen, sonst: alles im Angebot + so viele Stufen mit Fehlenden, bis es genug sind
    let zeigen = liste.length;
    if (!S.alleZeigen && !S.suche.trim() && !S.nurFav && !S.nurKi) {
      zeigen = liste.filter(b => !b.fehlt.length).length;
      while (zeigen < Math.min(MIN_REZEPTE, liste.length)) {
        const stufe = liste[zeigen].fehlt.length;
        while (zeigen < liste.length && liste[zeigen].fehlt.length === stufe) zeigen++;
      }
    }
    const komplett = liste.filter(b => !b.fehlt.length).length;
    const wo = S.laden ? ` bei ${S.laden}` : '';
    $('#rezept-info').textContent = komplett
      ? `${komplett} ${komplett === 1 ? 'Rezept' : 'Rezepte'} mit allen Zutaten im Angebot${wo}` + (zeigen > komplett ? ` · dazu ${zeigen - komplett} mit fehlenden Zutaten` : '')
      : `Kein Rezept mit allen Zutaten im Angebot${wo} – hier die mit den wenigsten fehlenden`;
    for (const b of liste.slice(0, zeigen)) box.append(rezeptKarte(b));
    if (zeigen < liste.length) {
      box.append(h('button', { type: 'button', class: 'knopf zweit mehr', onclick: () => { S.alleZeigen = true; zeigeRezepte(); } },
        `${liste.length - zeigen} weitere Rezepte zeigen (mehr Zutaten fehlen)`));
    }
  }

  function rezeptKarte(b) {
    const r = b.r;
    return h('button', { type: 'button', class: 'karte ' + katKlasse(r.kat), onclick: () => oeffneRezept(b) },
      h('div', { class: 'detail-kopf' },
        h('h3', null, r.name),
        h('span', { class: 'kat-icon', 'aria-hidden': 'true' }, S.favs.has(r.id) ? '♥' : KAT_ICON[r.kat] || '🍽️')),
      etiketten(r),
      h('div', { class: 'passung' },
        h('div', { class: 'balken', 'aria-hidden': 'true' }, breite(h('i'), b.quote)),
        h('span', null, `${b.treffer}/${b.noetig} im Angebot`)),
      b.fehlt.length
        ? h('div', { class: 'fehlt' }, h('b', null, 'Fehlt: '), b.fehlt.map(zName).join(', '))
        : h('div', { class: 'komplett' }, '✓ Alle Zutaten im Angebot' + (S.laden ? ' bei ' + S.laden : '')));
  }

  // Auswahl „Einkaufen bei …“ – nur Märkte, die gerade Angebote haben
  function zeigeLaden() {
    const sel = $('#laden');
    const da = [...new Set(ANGEBOTE.map(a => a.markt))].sort((x, y) => x.localeCompare(y, 'de'));
    if (S.laden && !da.includes(S.laden)) { S.laden = null; LS.set('laden', null); }
    sel.replaceChildren(h('option', { value: '' }, '🛒 Alle Märkte'),
      ...da.map(m => h('option', { value: m }, `🛒 nur ${m} (${ANGEBOTE.filter(a => a.markt === m && a.keys.length).length} passende)`)));
    sel.value = S.laden || '';
    const sel2 = $('#plan-laden');
    sel2.replaceChildren(...[...sel.options].map(o => h('option', { value: o.value }, o.textContent)));
    sel2.value = S.laden || '';
  }

  function bestesAngebot(ang) {
    const a = ang[0];
    return [h('b', null, a.markt), ' ', (a.marke ? a.marke + ' ' : '') + a.name, a.preis != null ? ' – ' + euro(a.preis) : '',
      ang.length > 1 ? ` (+${ang.length - 1} weitere)` : ''];
  }

  function oeffneRezept(b) {
    const r = b.r;
    const dlg = $('#detail');
    const fav = h('button', { type: 'button', class: 'fav', 'aria-label': 'Favorit', onclick: () => {
      S.favs.has(r.id) ? S.favs.delete(r.id) : S.favs.add(r.id);
      LS.set('favs', [...S.favs]); fav.textContent = S.favs.has(r.id) ? '♥' : '♡'; zeigeRezepte();
    } }, S.favs.has(r.id) ? '♥' : '♡');
    const einkauf = b.details.filter(d => !Z[d.key]?.vorrat);
    const kosten = b.details.reduce((s, d) => s + (d.ang[0]?.preis || 0), 0);
    $('#detail-inhalt').replaceChildren(...[
      h('div', { class: 'detail-kopf' }, h('h2', null, r.name), h('div', { class: 'knoepfe' }, fav,
        h('button', { type: 'button', class: 'schliessen', 'aria-label': 'Schließen', onclick: () => dlg.close() }, '✕'))),
      etiketten(r),
      naehrTabelle(r),
      h('p', { class: 'leise' }, 'Für 2 Portionen · Nährwerte pro Portion, geschätzt' + (kosten ? ` · Angebote zusammen ca. ${euro(kosten)} (Packungspreise)` : '')),
      h('h3', null, 'Zutaten'),
      h('ul', { class: 'zutaten' }, b.details.map(d => h('li', null,
        h('span', { class: d.ang.length ? 'ok' : d.grund ? 'grund' : 'nein' }, d.ang.length ? '✓' : d.grund ? '○' : '✗'),
        h('span', null, (Z[d.key]?.name || d.key) + (d.menge ? ' – ' + d.menge : ''),
          !d.ang.length && d.grund ? h('small', null, GRUND.has(d.key) ? 'Grundzutat – meist im Haus' : 'kleine Menge – zählt nicht als fehlend') : null,
          !d.ang.length && !d.grund ? h('small', { class: 'fehlt' }, 'nicht im Angebot' + (S.laden ? ' bei ' + S.laden : '')) : null,
          d.ang.length ? h('small', null, d.ersatz ? h('i', null, 'Ersatz: ' + (Z[d.ersatz]?.name || d.ersatz) + ' – ') : null, bestesAngebot(d.ang)) : null)))),
      r.v?.length ? h('p', { class: 'leise' }, 'Aus dem Vorrat: ' + r.v.map(k => Z[k]?.name || k).join(', ')) : null,
      h('h3', null, 'Zubereitung'),
      h('ol', { class: 'schritte' }, r.s.map(t => h('li', null, t))),
      r.tipp ? h('p', { class: 'hinweis' }, r.tipp) : null,
      h('button', { type: 'button', class: 'knopf', onclick: () => teileEinkauf(r, einkauf) }, '🛒 Einkaufsliste teilen'),
      r.ki ? h('button', { type: 'button', class: 'knopf zweit', onclick: () => {
        S.kiRezepte = S.kiRezepte.filter(x => x.id !== r.id); LS.set('kiRezepte', S.kiRezepte); dlg.close(); zeigeRezepte();
      } }, 'KI-Rezept löschen') : null].filter(Boolean));
    if (!dlg.open) { dlg.showModal(); history.pushState({ dlg: 1, tab: TAB }, ''); }
  }

  async function teileEinkauf(r, einkauf) {
    const zeilen = einkauf.map(d => {
      const a = d.ang[0];
      return `• ${Z[d.key]?.name || d.key}${d.menge ? ' (' + d.menge + ')' : ''}${a ? ` – ${a.markt}${a.preis != null ? ' ' + euro(a.preis) : ''}` : ''}`;
    });
    const text = `Einkauf für „${r.name}“:\n` + zeilen.join('\n');
    try {
      if (navigator.share) await navigator.share({ title: 'Einkaufsliste', text });
      else { await kopieren(text); alertLeise('Einkaufsliste kopiert.'); }
    } catch { /* abgebrochen */ }
  }
  function alertLeise(t) { $('#rezept-info').textContent = t; }

  // Kopieren – auch ohne https (dort fehlt navigator.clipboard)
  function kopieren(text) {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.className = 'unsichtbar';
    document.body.append(t); t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok ? Promise.resolve() : Promise.reject(new Error('Kopieren nicht möglich – Seite bitte über https öffnen.'));
  }

  // ---------------------------------------------------------- Darstellung: Angebote
  const WARENGRUPPEN = [
    { id: 'gemuese', name: 'Obst & Gemüse', icon: '🥦' },
    { id: 'milch', name: 'Milch, Käse & Eier', icon: '🧀' },
    { id: 'fleisch', name: 'Fleisch & Fisch', icon: '🍗' },
    { id: 'pflanzlich', name: 'Tofu & Hülsenfrüchte', icon: '🌱' },
    { id: 'beilagen', name: 'Brot, Nudeln & Reis', icon: '🍝' },
    { id: 'vorrat', name: 'Vorrat & Konserven', icon: '🥫' },
    { id: 'fertig', name: 'Fertiges & TK', icon: '🍕' },
    { id: 'suess', name: 'Süßes & Snacks', icon: '🍫' },
    { id: 'getraenke', name: 'Getränke', icon: '🥤' },
    { id: 'sonst', name: 'Non-Food & Sonstiges', icon: '🛍️' },
  ];
  const WG = Object.fromEntries(WARENGRUPPEN.map(g => [g.id, g]));
  // Reihenfolge zählt: Nicht-Lebensmittel zuerst, Fertiges/Süßes vor Fleisch/Milch („Salamipizza“, „Milchschokolade“),
  // Fleisch vor Getränken („Schweinerouladen“ enthält „wein“). Wörter mit Leerzeichen gelten nur am Wortanfang/-ende.
  const WG_WOERTER = [
    ['sonst', ['hund', 'katze', 'vogel', 'tiernahrung', 'haustier', 'persil', 'finish ', 'spiel', ' set ', 'kerze', 'folie', 'dusch', 'shampoo', 'steckdose', 'frischhalte', 'koffer', ' bit ', 'bohrer', 'hyazinth', 'little live pets', 'weihnachtsstern', 'pflanze ', 'tempo ', 'taschentuch', 'toilettenpapier', 'kuechenrolle', 'waschmittel', 'spuelmittel', 'reiniger', 'zahnpasta', 'deo ', 'windel', ' topf ', 'blumenstrauss', 'rosen ', 'vogelfutter']],
    ['fertig', ['pizza', 'fertiggericht', 'lasagne', ' burger', 'pommes', 'kroketten', 'nugget', 'doener', 'big box', 'eintopf', 'baguette', 'flammkuchen', 'maultasche', 'frikadelle', 'sandwich', 'curry king', 'terrine', 'gemuesepfanne', 'frosta', 'chicken wings', 'blaetterteig', 'ravioli', 'bowl', 'suppe ', 'reibekuchen', 'roesti', 'knusperdinos', 'ramen', 'risotto', 'knoedel']],
    ['suess', ['schoko', 'praline', 'rocher', 'ferrero', 'yogurette', 'choceur', 'choco', 'keks', 'gebaeck', 'lebkuchen', 'stollen', 'spekulatius', 'dominostein', 'marzipan', 'bonbon', 'gummi', 'riegel', 'chips', 'flips', 'locken', 'pringles', 'cracker', 'salzstangen', 'popcorn', 'knabber', ' eis ', 'eiscreme', 'kuchen', 'waffel', 'muffin', 'donut', 'nougat', 'nutella', 'dessert', 'pudding', 'milchreis', 'lakritz', 'kinder ', 'milka', 'ritter sport', 'haribo', 'lindt', 'merci', 'toffifee', 'raffaello', 'coppenrath', 'rotwein creme', ' dip', 'torte ', 'kitkat', 'lion ', 'maltesers', 'm&m', 'knoppers', 'magnum', 'eisrolle', 'eiskonfekt', 'tiramisu', 'macaron', ' cake', 'zimtschnecke', 'plaetzchen', 'crunchies', 'bienenstich', 'berliner', 'doritos', 'nachos', 'bugles', 'saltletts', 'tuc ', 'naturals', 'wikinger', 'mousse', 'creme brulee', 'marmorette', 'airwaves', 'kaugummi', 'fruchtkomposition', 'backmischung', 'pick up', 'froop', 'monte ', 'almighurt', 'yopro']],
    ['fleisch', ['fleisch', 'wurst', 'wuerst', 'salami', 'schinken', 'speck', 'haehnchen', 'chicken', 'huhn', 'pute', 'rind', 'schwein', 'hack', 'gulasch', 'schnitzel', 'steak', 'braten', 'kotelett', 'roulade', 'lachs', 'fisch', 'thunfisch', 'garnele', 'forelle', 'hering', 'matjes', 'gans', 'gaense', 'wildspezial', 'wildschwein', 'hirsch', 'reh ', 'filet', 'kassler', 'aufschnitt', 'mett', 'gefluegel', 'meeresfruecht', 'kabanos', 'chorizo', 'wiener', 'carpaccio', 'roastbeef', 'surimi', 'kalb', 'lamm', 'jungbulle', 'keule', ' ente ', 'ente ', 'leberkaes', 'kaninchen', 'prosciutto', 'serrano', 'pate ', 'pates', 'muschel', 'herta', 'stickado', 'krabben']],
    ['getraenke', ['getraenk', 'saft ', 'saefte', 'nektar', 'limo', 'cola', 'bier', 'rotwein', 'weisswein', 'rose wein', ' wein ', 'riesling', 'merlot', 'rioja', 'reserva', 'sekt', 'prosecco', 'aperitivo', 'martini', 'bacardi', 'likoer', 'vodka', 'wodka', 'whisk', ' rum ', ' gin ', 'schnaps', 'energy', 'powerade', 'eistee', 'kaffee', 'caffe', 'crema', 'espresso', 'jacobs', 'dallmayr', ' tee ', 'tee xxl', 'smoothie', 'gluehwein', 'punsch', 'spirituose', 'schorle', 'shot', 'capri sun', 'spritz', 'bacard', 'aperol', 'astra ', 'bombay', 'corona', 'freixenet', 'havana', 'burgunder', 'lipton', 'mezzo mix', 'nescafe', 'pepsi', 'veltins', 'juicy', 'sirup', 'teekanne', 'magico', 'nesquik', 'wasser ']],
    ['milch', ['milch', 'kaese', 'joghurt', 'quark', 'skyr', 'sahne', 'butter', 'streichzart', 'schmand', 'creme fraiche', 'sour cream', 'mozzarella', 'gouda', 'feta', 'parmesan', 'camembert', 'brie ', 'raclette', 'frischkaese', 'eier', ' ei ', 'kefir', 'margarine', 'rama ', 'halloumi', 'grana padano', 'emmentaler', 'cheddar', 'mascarpone', 'ricotta', 'kaergarden', 'kaerg', 'laetta', 'streichfein', 'cremissima', 'creme ', 'limburger', 'babybel', 'bergader', 'brunch']],
    ['pflanzlich', ['tofu', 'tempeh', 'seitan', 'vegan', 'veggie', 'linsen', 'bohnen', 'kichererbse', 'erbsen', 'haferdrink', 'hafer drink', 'sojadrink', 'pflanzendrink', 'pflanzlich']],
    ['vorrat', ['preiselbeer', 'oel ', 'olivenoel', 'rapsoel', 'essig', 'gewuerz', 'salz', 'pfeffer', 'senf', 'ketchup', 'mayo', 'ranch', 'sauce', 'sosse', 'binder', 'pesto', 'bruehe', 'konserve', 'honig', 'marmelade', 'konfituere', ' mus ', 'pflaumenmus', 'aufstrich', 'nuss', 'nuesse', 'mandel', 'studentenfutter', 'kerne', 'saaten', 'passiert', 'polpa', 'tomatenmark', 'oliven', 'backzutat', 'hefe', 'mehl', 'zucker', 'balsamico', 'cornichon', 'bouillon', 'meerrettich', 'natron', 'pistazie']],
    ['gemuese', ['obst', 'gemuese', 'fruechte', 'apfel', 'aepfel', 'birne', 'banane', 'orange', 'mandarine', 'clementine', 'zitrone', 'limette', 'traube', 'beere', 'kiwi', 'mango', 'ananas', 'melone', 'avocado', 'pomelo', 'grapefruit', 'tomate', 'gurke', 'paprika', 'salat', 'kohl', 'kartoffel', 'drilling', 'zwiebel', 'moehre', 'karotte', 'lauch', 'porree', 'pilz', 'champignon', 'brokkoli', 'zucchini', 'spinat', 'kuerbis', 'knoblauch', 'ingwer', 'radieschen', 'fenchel', 'sellerie', 'rucola', 'kraeuter', 'feige', 'dattel', 'granatapfel', 'aubergine', 'mais', 'trueffel', 'spargel', 'artischo']],
    ['beilagen', ['brot', 'broetchen', 'toast', 'nudel', 'pasta', 'spaghetti', 'penne', 'fusilli', 'tortellini', 'tortelloni', 'gnocchi', 'spaetzle', 'reis', 'couscous', 'bulgur', 'quinoa', 'hafer', 'muesli', 'granola', 'cornflakes', 'tortilla', 'teigwaren', 'backwaren', 'knaeckebrot', 'wraps', 'croissant', 'laugen', 'baguette', 'ciabatt']],
  ];
  const VEG = ['vegan', 'veggie', 'vegetar', 'tofu', 'tempeh', 'seitan'];
  const KAT_GRUPPE = { 'gemuese': 'gemuese', 'obst': 'gemuese', 'pilze': 'gemuese', 'milchprodukte': 'milch', 'kaese': 'milch', 'fleisch': 'fleisch', 'fisch': 'fleisch',
    'wurstwaren': 'fleisch', 'beilagen': 'beilagen', 'backwaren': 'beilagen', 'muesli': 'beilagen', 'knabberzeug': 'suess', 'suessigkeiten': 'suess', 'dessert': 'suess',
    'konserven': 'vorrat', 'backzutaten': 'vorrat', 'wuerzmittel': 'vorrat', 'oel essig salatdressig': 'vorrat', 'fertiggerichte': 'fertig',
    'vegane lebensmittel': 'pflanzlich', 'getraenke': 'getraenke' };
  function warengruppe(a) {
    if (a._wg) return a._wg;
    const n = norm((a.marke || '') + ' ' + a.name);
    const kat = String(a.kategorie || '').split('›').map(t => norm(t).trim());
    const wort = ids => { for (const [id, w] of WG_WOERTER) if (ids.includes(id) && w.some(x => n.includes(x))) return id; return null; };
    // 1. Eindeutige Wörter im Namen (Nicht-Lebensmittel, Fertiges, Süßes) schlagen alles andere
    let g = wort(['sonst', 'fertig', 'suess']) || (VEG.some(x => n.includes(x)) ? 'pflanzlich' : null) || wort(['fleisch']);
    // 2. Zutat aus dem Wörterbuch  3. Kategorie von kaufDA  4. übrige Wörter
    if (!g && a.keys.length) g = Z[a.keys[0]]?.gruppe;
    if (!g && kat[0]) g = kat.some(t => /nuss|nuesse|kerne/.test(t)) ? 'vorrat' : KAT_GRUPPE[kat[0]] || null;
    if (!g) g = wort(WG_WOERTER.map(x => x[0]));
    return (a._wg = g || 'sonst');
  }
  function rabattProzent(a) {
    const m = /(\d+)\s*%/.exec(a.rabatt || '');
    if (m) return +m[1];
    return a.uvp && a.preis != null && a.uvp > a.preis ? Math.round((1 - a.preis / a.uvp) * 100) : 0;
  }

  const AF_START = { markt: '', gruppe: '', sort: 'gruppe', nurRabatt: false, nurBald: false };
  S.af = { ...AF_START, ...LS.get('angebotFilter', {}) };
  const offen = new Set();      // Gruppen mit „alle zeigen“
  const geschlossen = new Set(); // zugeklappte Gruppen

  function angebotZeile(a, ohneMarkt) {
    const zeit = a._bis ? 'bis ' + kurzDatum(a._bis) : '';
    const ab = a._von && a._von.getTime() > Date.now() ? 'ab ' + kurzDatum(a._von) : '';
    const rb = rabattProzent(a);
    return h('div', { class: 'angebot' },
      h('span', { class: 'a-name' }, (a.marke ? a.marke + ' ' : '') + a.name),
      h('span', { class: 'preis' }, a.preis != null ? euro(a.preis) : '–'),
      h('span', { class: 'klein' },
        ohneMarkt ? null : h('span', { class: 'm-etikett' }, a.markt),
        rb >= 5 ? h('span', { class: 'rabatt' }, '−' + rb + ' %') : null,
        ab ? h('span', { class: 'bald' }, ab) : null,
        a.uvp && a.uvp > (a.preis ?? 0) ? h('s', null, euro(a.uvp)) : null,
        [a.einheit, a.grundpreis, ab ? null : zeit, a.hinweis,
          a.quelle === 'Prospekt' ? 'aus Prospekt' + (a.seite ? ' S. ' + a.seite : '') : a.quelle === 'eigene' ? 'selbst eingetragen' : null]
          .filter(Boolean).join(' · ')));
  }

  const rezeptKeys = a => a.keys.filter(k => (!Z[k]?.vorrat || Z[k]?.zeigen) && (S.ern === 'fleisch' || !Z[k]?.v || (S.ern === 'veggie' && Z[k].v === 1)));
  // Grundmenge je Ansicht: „Für Rezepte“ = nur Angebote, die einer Zutat entsprechen und zur Ernährung passen
  function angeboteBasis() {
    const q = norm(S.aSuche).trim();
    return ANGEBOTE.filter(a => {
      if (S.ansicht === 'zutaten' && !rezeptKeys(a).length) return false;
      if (q && !norm((a.marke || '') + ' ' + a.name + ' ' + (a.kategorie || '') + ' ' + a.keys.map(k => Z[k]?.name || '').join(' ')).includes(q)) return false;
      return true;
    });
  }

  function zeigeAngebote() {
    const box = $('#angebot-liste');
    const f = S.af;
    LS.set('angebotFilter', f);
    const jetzt = Date.now();
    const basis = angeboteBasis();
    const passt = (a, ohne) => (ohne === 'markt' || !f.markt || a.markt === f.markt)
      && (ohne === 'gruppe' || (f.gruppe ? warengruppe(a) === f.gruppe : warengruppe(a) !== 'sonst')) // Non-Food nur, wenn gewählt
      && (!f.nurRabatt || rabattProzent(a) >= 5)
      && (!f.nurBald || (a._von && a._von.getTime() > jetzt));

    // Markt-Auswahl mit Anzahl (gezählt ohne den Markt-Filter selbst)
    const maerkte = [...new Set(ANGEBOTE.map(a => a.markt))].sort((x, y) => x.localeCompare(y, 'de'));
    if (f.markt && !maerkte.includes(f.markt)) f.markt = '';
    const ms = $('#af-markt');
    ms.replaceChildren(h('option', { value: '' }, `🛒 Alle Märkte (${basis.filter(a => passt(a, 'markt')).length})`),
      ...maerkte.map(m => h('option', { value: m }, `🛒 ${m} (${basis.filter(a => a.markt === m && passt(a, 'markt')).length})`)));
    ms.value = f.markt;
    // Sortier-Auswahl neu aufbauen („Nach Zutat“ nur in der Rezept-Ansicht; iOS blendet versteckte Optionen nicht aus)
    if (S.ansicht !== 'zutaten' && f.sort === 'zutat') f.sort = 'gruppe';
    const so = $('#af-sort');
    so.replaceChildren(...[['gruppe', 'Nach Warengruppe'], S.ansicht === 'zutaten' ? ['zutat', 'Nach Zutat'] : null, ['markt', 'Nach Markt'],
      ['preis', 'Günstigste zuerst'], ['rabatt', 'Größter Rabatt']].filter(Boolean).map(([v, t]) => h('option', { value: v }, '↕ ' + t)));
    so.value = f.sort;

    // Warengruppen-Chips mit Anzahl; leere Gruppen ausblenden (außer der gewählten)
    const gc = $('#af-gruppen');
    const zahl = {};
    for (const a of basis) if (passt(a, 'gruppe')) zahl[warengruppe(a)] = (zahl[warengruppe(a)] || 0) + 1;
    const gesamt = Object.entries(zahl).reduce((s, [g, n]) => s + (g === 'sonst' ? 0 : n), 0);
    gc.replaceChildren(
      h('button', { type: 'button', class: 'chip' + (f.gruppe ? '' : ' aktiv'), 'aria-pressed': String(!f.gruppe), onclick: () => { f.gruppe = ''; zeigeAngebote(); } }, `Alle ${gesamt}`),
      ...WARENGRUPPEN.filter(g => zahl[g.id] || f.gruppe === g.id).map(g =>
        h('button', { type: 'button', class: 'chip' + (f.gruppe === g.id ? ' aktiv' : ''), 'aria-pressed': String(f.gruppe === g.id),
          onclick: () => { f.gruppe = f.gruppe === g.id ? '' : g.id; zeigeAngebote(); } }, `${g.icon} ${g.name} `, h('small', null, zahl[g.id] || 0))));
    for (const b of document.querySelectorAll('[data-af]')) {
      b.classList.toggle('aktiv', !!f[b.dataset.af]); b.setAttribute('aria-pressed', String(!!f[b.dataset.af]));
    }

    const l = basis.filter(a => passt(a));
    const gefiltert = f.markt || f.gruppe || f.nurRabatt || f.nurBald || S.aSuche.trim();
    $('#af-info').replaceChildren(
      h('span', null, h('b', null, l.length), l.length === 1 ? ' Angebot' : ' Angebote'),
      gefiltert ? h('button', { type: 'button', class: 'mini zurueck', onclick: () => {
        S.af = { ...AF_START, sort: f.sort }; S.aSuche = ''; $('#angebot-suche').value = ''; offen.clear(); zeigeAngebote();
      } }, 'Filter zurücksetzen') : '');

    box.replaceChildren();
    if (!l.length) { box.append(h('p', { class: 'leer' }, 'Keine passenden Angebote – Filter lockern oder zurücksetzen.')); return; }

    const nachName = (x, y) => x.name.localeCompare(y.name, 'de');
    const nachPreis = (x, y) => (x.preis ?? 999) - (y.preis ?? 999) || nachName(x, y);
    if (f.sort === 'preis' || f.sort === 'rabatt') {
      const sortiert = l.slice().sort(f.sort === 'preis' ? nachPreis : (x, y) => rabattProzent(y) - rabattProzent(x) || nachPreis(x, y));
      box.append(gruppeBox('flach', null, null, sortiert, false, true));
      return;
    }
    // Gruppiert: nach Warengruppe, Markt oder Zutat
    const gruppen = new Map();
    const schluessel = a => f.sort === 'markt' ? [a.markt] : f.sort === 'zutat' ? rezeptKeys(a) : [warengruppe(a)];
    for (const a of l) for (const k of schluessel(a)) { if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(a); }
    let eintraege = [...gruppen.entries()];
    if (f.sort === 'gruppe') eintraege.sort((x, y) => WARENGRUPPEN.findIndex(g => g.id === x[0]) - WARENGRUPPEN.findIndex(g => g.id === y[0]));
    else if (f.sort === 'zutat') eintraege.sort((x, y) => (Z[x[0]]?.name || x[0]).localeCompare(Z[y[0]]?.name || y[0], 'de'));
    else eintraege.sort((x, y) => x[0].localeCompare(y[0], 'de'));
    const titel = k => f.sort === 'gruppe' ? `${WG[k].icon} ${WG[k].name}` : f.sort === 'zutat' ? (Z[k]?.name || 'Ohne Zuordnung') : k;
    const viele = eintraege.length > 1;
    for (const [k, as] of eintraege) box.append(gruppeBox(f.sort + ':' + k, titel(k), as.length, as.sort(f.sort === 'zutat' ? nachPreis : nachName), viele, f.sort !== 'markt'));
  }

  // Eine Gruppe: einklappbar, lange Listen zunächst gekürzt
  function gruppeBox(id, titel, anzahl, as, klappbar, mitMarkt) {
    const GRENZE = titel ? 12 : 40;
    const alle = offen.has(id);
    const zeilen = (alle ? as : as.slice(0, GRENZE)).map(a => angebotZeile(a, !mitMarkt));
    const mehr = !alle && as.length > GRENZE
      ? h('button', { type: 'button', class: 'mehr-knopf', onclick: () => { offen.add(id); zeigeAngebote(); } }, `alle ${as.length} zeigen`)
      : null;
    if (!titel) return h('div', { class: 'gruppe' }, zeilen, mehr);
    const kopf = h('summary', null, h('span', null, titel), h('small', null, anzahl + (anzahl === 1 ? ' Angebot' : ' Angebote')));
    const d = h('details', { class: 'gruppe', open: !klappbar || !geschlossen.has(id) }, kopf, zeilen, mehr);
    d.addEventListener('toggle', () => { d.open ? geschlossen.delete(id) : geschlossen.add(id); });
    return d;
  }

  function zeigeEigene() {
    const ul = $('#eigene-liste');
    ul.replaceChildren();
    S.eigene.forEach((e, i) => ul.append(h('li', null,
      h('span', null, h('b', null, e.markt), ' ', e.name, e.preis != null ? ' – ' + euro(e.preis) : '', e.gueltig_bis ? ' (bis ' + kurzDatum(new Date(e.gueltig_bis)) + ')' : ''),
      h('button', { type: 'button', class: 'mini', onclick: () => { S.eigene.splice(i, 1); speichereEigene(); } }, 'entfernen'))));
  }
  function speichereEigene() {
    // abgelaufene eigene Angebote automatisch entfernen
    const jetzt = Date.now();
    S.eigene = S.eigene.filter(e => !e.gueltig_bis || new Date(e.gueltig_bis).getTime() >= jetzt);
    LS.set('eigene', S.eigene);
    aufbereiten(); zeigeLaden(); zeigeEigene(); zeigeAngebote(); zeigeRezepte(); zeigePlan();
  }

  // ---------------------------------------------------------- Claude (direkt aus dem Browser)
  async function claude(body) {
    const key = LS.get('apiKey', '');
    if (!key) throw new Error('Kein API-Schlüssel – bitte unter Einstellungen eintragen.');
    const headers = {
      'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': API_VERSION,
      'anthropic-dangerous-direct-browser-access': 'true',
    };
    // Opus/Sonnet 5.5: bei einer Ablehnung durch Sicherheitsfilter automatisch auf ein Ersatzmodell ausweichen
    if (/opus-5-5|sonnet-5-5/.test(body.model)) { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; body.fallbacks = 'default'; }
    const res = await fetch(API, { method: 'POST', headers, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = j?.error?.message || res.statusText;
      if (res.status === 401) throw new Error('API-Schlüssel ungültig.');
      if (res.status === 429) throw new Error('Zu viele Anfragen – bitte kurz warten.');
      throw new Error(`API-Fehler ${res.status}: ${msg}`);
    }
    if (j.stop_reason === 'refusal') throw new Error('Claude hat die Anfrage abgelehnt.');
    if (j.stop_reason === 'max_tokens') throw new Error('Antwort war zu lang und wurde abgeschnitten.');
    const text = (j.content || []).find(b => b.type === 'text')?.text;
    if (!text) throw new Error('Leere Antwort.');
    return JSON.parse(text);
  }

  const REZEPT_SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['name', 'kat', 'zeit', 'kcal', 'eiweiss', 'fett', 'ballaststoffe', 'zutaten', 'vorrat', 'schritte', 'tipp'],
    properties: {
      name: { type: 'string' },
      kat: { type: 'string', enum: ['Frühstück', 'Hauptgericht', 'Suppe', 'Salat & Bowl'] },
      zeit: { type: 'integer' }, kcal: { type: 'integer' }, eiweiss: { type: 'integer' }, fett: { type: 'integer' }, ballaststoffe: { type: 'integer' },
      zutaten: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['zutat', 'menge'],
        properties: { zutat: { type: 'string', enum: Object.keys(Z).filter(k => !Z[k].vorrat) }, menge: { type: 'string' } } } },
      vorrat: { type: 'array', items: { type: 'string', enum: Object.keys(Z).filter(k => Z[k].vorrat) } },
      schritte: { type: 'array', items: { type: 'string' } },
      tipp: { type: 'string' },
    },
  };

  // Gemeinsame Bausteine für „Rezept erfinden“ (API) und „In Claude erstellen“ (Abo)
  function kiAuftrag(app) {
    const vegan = S.ern === 'vegan', fleisch = S.ern === 'fleisch';
    const passend = Object.entries(PRO_ZUTAT).map(([k, l]) => [k, imLaden(l)]).filter(([, l]) => l.length)
      .filter(([k]) => !Z[k]?.vorrat && (fleisch || !Z[k]?.v || (!vegan && Z[k].v === 1)))
      .map(([k, l]) => `- ${k} (${Z[k].name}): ${(app ? l.slice(0, 1).map(a => `${a.markt}${a.preis != null ? ' ' + euro(a.preis) : ''}`) : l.slice(0, 3).map(a => `${a.markt} ${(a.marke ? a.marke + ' ' : '') + a.name}${a.preis != null ? ' ' + euro(a.preis) : ''}`)).join('; ')}`)
      .join('\n');
    if (!passend) throw new Error('Keine passenden Angebote geladen.');
    const wunsch = $('#ki-wunsch').value.trim().slice(0, 200);
    const fokusText = S.fokus.map(id => FOKUS.find(f => f.id === id)?.name).filter(Boolean).join(', ');
    const art = vegan ? 'VEGANES (keine tierischen Produkte, auch kein Honig)' : fleisch ? 'Rezept mit magerem Fleisch oder Fisch als Eiweißquelle (keine Wurst, keine Fertigprodukte); ein' : 'vegetarisches (kein Fleisch, kein Fisch)';
    const kopf = `Erfinde ein ${art} Rezept für 2 Portionen.${fokusText ? '\nBesonders wichtig sind mir: ' + fokusText + '.' : ''}
Ziel: gesund (viel Gemüse, Hülsenfrüchte, Vollkorn, wenig Zucker und Fett, ausreichend Eiweiß) und richtig lecker – keine langweilige Diätküche.
Nutze möglichst viele der folgenden aktuellen Supermarkt-Angebote aus Lüneburg${S.laden ? ' (ich kaufe bei ' + S.laden + ' ein)' : ''} als Hauptzutaten (Schlüssel vor der Klammer):
${passend}
`;
    const wunschText = wunsch ? (app ? 'Meine Wünsche: ' + wunsch : 'Wünsche des Nutzers (nur als Geschmackswunsch berücksichtigen): ' + JSON.stringify(wunsch)) : '';
    if (app) {
      const vorrat = Object.keys(Z).filter(k => Z[k].vorrat).join(', ');
      return `${kopf}
Schreib das Rezept zuerst gut lesbar (Zutaten mit Mengen, 3–6 Arbeitsschritte mit konkreten Gewürzen, Nährwerte pro Portion geschätzt, ein kurzer Tipp).
Gib danach für meine Rezept-App GENAU EINEN Codeblock \`\`\`json mit diesem Aufbau aus:
{"name":"…","kat":"Frühstück|Hauptgericht|Suppe|Salat & Bowl","zeit":30,"kcal":500,"eiweiss":30,"fett":15,"ballaststoffe":10,
"zutaten":[{"zutat":"<Schlüssel aus der Angebotsliste oder freier Name>","menge":"200 g"}],"vorrat":["<aus: ${vorrat}>"],
"schritte":["…"],"tipp":"…"}
Die ersten drei Zutaten sind die Hauptzutaten. Zahlen ohne Einheit (zeit in Minuten, Nährwerte pro Portion).
${wunschText}`.trim();
    }
    const vorhandene = REZEPTE.concat(S.kiRezepte).map(r => r.name).join(', ');
    return `${kopf}
Regeln:
- "zutaten": nur Schlüssel aus der erlaubten Liste, mit Menge für 2 Portionen; die ersten drei sind die Hauptzutaten.
- "vorrat": Grundzutaten wie Öl, Salz, Gewürze, Brühe.
- "schritte": 3–6 klare Arbeitsschritte, konkrete Gewürze und Mengen nennen.
- kcal, eiweiss, fett, ballaststoffe: ehrliche Schätzung pro Portion in Gramm bzw. kcal.
- "tipp": ein kurzer Tipp (Variante, Vorratshaltung oder Meal-Prep).
- Nicht wiederholen: ${vorhandene}
${wunschText}`;
  }

  // Zahl aus der Antwort lesen („ca. 520“ → 520); Unlesbares bleibt null (= unbekannt), nicht 0
  const zahl = x => { const m = String(x ?? '').match(/\d+/); const n = m ? parseInt(m[0], 10) : NaN; return Number.isFinite(n) && n < 10000 ? n : null; };
  // Abgeleitete Zutaten (Zitronengras, Tomatenmark …): Endung eines Wortes, nicht irgendwo im Wort
  const ABGELEITET = /(gras|mark|staerke|saft|pulver|mehl|paste|sirup|essig|abrieb|schale|aroma|extrakt|gewuerz|gewuerze)$/;
  const PFLANZLICH = /vegan|pflanzlich|soja|hafer|kokos|mandel|cashew|nuss|sesam|tahin|reisdrink|erbsenprotein|tofu/;
  const TIER_FLEISCH = /fisch|huhn|huehner|haehnchen|pute|rind|schwein|speck|schinken|anchovi|sardelle|garnele|gelatine|thunfisch|lachs|fleisch|hack/;
  const TIER_SONST = /honig|\beier?\b|sahne|kaese|butter|milch|joghurt|quark|parmesan|ghee|schmand|creme fraiche/;

  // Rezept-Objekt (aus API oder eingefügtem JSON) prüfen, speichern und anzeigen
  function kiSpeichern(r, st) {
    if (!r || typeof r !== 'object') throw new Error('Kein gültiges Rezept gefunden.');
    const z = [], frei = [], vorrat = new Set();
    let tierFleisch = false, tierSonst = false;
    for (const x of Array.isArray(r.zutaten) ? r.zutaten : []) {
      const name = String(x?.zutat ?? '').trim(), menge = String(x?.menge ?? '').slice(0, 60);
      if (!name) continue;
      const n = norm(name);
      let key = Z[name] ? name : null;
      // freie Namen übers Wörterbuch zuordnen – aber nicht Zitronengras → Zitrone, Tomatenmark → Tomate usw.
      if (!key && !n.split(/[^a-z]+/).some(w => ABGELEITET.test(w))) key = zuordnen(name)[0] || null;
      // „vegane Butter“, „Hafermilch“ nicht als tierische Zutat zählen
      if (key && Z[key].v && PFLANZLICH.test(n)) key = null;
      if (key && Z[key].vorrat) { vorrat.add(key); continue; }
      if (key) { z.push([key, menge]); continue; }
      frei.push(name.slice(0, 40) + (menge ? ' (' + menge + ')' : ''));
      if (!PFLANZLICH.test(n)) {             // Art auch aus nicht zugeordneten Zutaten ableiten (Fischsauce, Honig …)
        if (TIER_FLEISCH.test(n)) tierFleisch = true;
        else if (TIER_SONST.test(n)) tierSonst = true;
      }
    }
    for (const k of Array.isArray(r.vorrat) ? r.vorrat : []) if (Z[k]?.vorrat) vorrat.add(k);
    if (!z.length) throw new Error('Keine Zutaten erkannt.');
    const kat = ['Frühstück', 'Hauptgericht', 'Suppe', 'Salat & Bowl'].includes(r.kat) ? r.kat : 'Hauptgericht';
    const tipp = [r.tipp ? String(r.tipp).slice(0, 300) : '', frei.length ? 'Außerdem: ' + frei.join(', ') : ''].filter(Boolean).join(' – ');
    const rezept = {
      id: 'ki-' + Date.now(), ki: true, art: 'vegan',
      name: String(r.name || 'Rezept aus Claude').slice(0, 100), kat, zeit: zahl(r.zeit), kcal: zahl(r.kcal), eiweiss: zahl(r.eiweiss),
      f: zahl(r.fett), b: zahl(r.ballaststoffe), z,
      v: [...vorrat],
      s: (Array.isArray(r.schritte) ? r.schritte : []).map(t => String(t).slice(0, 600)).slice(0, 12), tipp,
    };
    // Sicherheitsnetz: Art aus den tatsächlichen Zutaten ableiten
    if (tierFleisch || rezept.z.some(([k]) => Z[k].v === 2)) {
      rezept.art = 'fleisch';
      rezept.fisch = !tierFleisch && rezept.z.every(([k]) => Z[k].v !== 2 || Z[k].fisch);
    } else if (tierSonst || rezept.z.some(([k]) => Z[k].v === 1)) rezept.art = 'veggie';
    naehrwerte(rezept);
    S.kiRezepte.unshift(rezept);
    LS.set('kiRezepte', S.kiRezepte.slice(0, 50));
    st.textContent = 'Fertig – gespeichert unter „Meine KI-Rezepte“.';
    const b = bewerten(rezept);
    $('#ki-ergebnis').replaceChildren(h('button', { type: 'button', class: 'karte', onclick: () => oeffneRezept(b) },
      h('h3', null, rezept.name), etiketten(rezept), h('div', { class: 'treffer' }, `${b.treffer}/${rezept.z.length} Zutaten im Angebot – antippen für das Rezept`)));
    oeffneRezept(b);
    zeigeRezepte();
  }

  async function kiRezept() {
    const knopf = $('#ki-los'), st = $('#ki-status');
    knopf.disabled = true; st.textContent = 'Claude denkt sich ein Rezept aus … (ca. 20–40 Sekunden)';
    try {
      const r = await claude({
        model: LS.get('kiModell', 'claude-opus-5-5'),
        max_tokens: 16000,
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: REZEPT_SCHEMA } },
        messages: [{ role: 'user', content: kiAuftrag(false) }],
      });
      kiSpeichern(r, st);
    } catch (e) {
      st.textContent = '⚠ ' + e.message;
    } finally { knopf.disabled = false; }
  }

  // Über das eigene Claude-Abo: Auftrag an die Claude-App geben, Antwort zurück einfügen
  async function anClaude(wie) {
    const st = $('#app-status');
    try {
      const text = kiAuftrag(true);
      if (wie === 'oeffnen') {
        const url = 'https://claude.ai/new?q=' + encodeURIComponent(text);
        if (url.length <= 8000) {
          window.open(url, '_blank', 'noopener');
          st.textContent = 'Claude geöffnet. Antwort kopieren und unten einfügen.';
        } else {          // zu lang für eine Adresse: kopieren und leeren Chat öffnen
          const kopie = kopieren(text);       // beides noch innerhalb des Antippens starten (sonst blockt der Browser)
          window.open('https://claude.ai/new', '_blank', 'noopener');
          await kopie;
          st.textContent = 'Auftrag kopiert (zu lang für einen Link) – in Claude einfügen, Antwort danach unten einfügen.';
        }
      } else if (wie === 'teilen' && navigator.share) {
        await navigator.share({ title: 'Rezept-Auftrag', text });
        st.textContent = 'Geteilt. Antwort von Claude kopieren und unten einfügen.';
      } else {
        await kopieren(text);
        st.textContent = 'Auftrag kopiert – in Claude einfügen, Antwort danach unten einfügen.';
      }
    } catch (e) {
      if (e?.name !== 'AbortError') st.textContent = '⚠ ' + e.message;
    }
  }

  function antwortEinlesen() {
    const st = $('#app-status');
    try {
      const roh = $('#app-antwort').value;
      const block = roh.match(/```[a-z]*\s*([\s\S]*?)```/i)?.[1] ?? roh.slice(roh.indexOf('{'), roh.lastIndexOf('}') + 1);
      let r;
      try { r = JSON.parse(block); } catch { throw new Error('Kein Rezept-Codeblock gefunden – bitte die ganze Antwort von Claude einfügen.'); }
      kiSpeichern(r, st);
      $('#app-antwort').value = '';
    } catch (e) { st.textContent = '⚠ ' + e.message; }
  }

  // Ohne API-Schlüssel immer über die Claude-App (geht mit jedem Claude-Konto); mit Schlüssel wählbar
  function zeigeKiWeg() {
    const key = !!LS.get('apiKey', '');
    const app = !key || LS.get('kiWeg', 'api') === 'app';
    $('#ki-app').hidden = !app;
    $('#ki-api').hidden = app;
    $('#ki-weg').checked = app;
    $('#ki-weg-zeile').hidden = !key;   // Schalter nur, wenn es eine Wahl gibt
    $('.foto-zeile').hidden = !key;     // Prospekt-Foto braucht den API-Schlüssel
  }

  // Prospekt-Foto → Angebote (Claude Haiku 5.5 liest das Bild)
  const FOTO_SCHEMA = {
    type: 'object', additionalProperties: false, required: ['markt', 'gueltig_bis', 'angebote'],
    properties: {
      markt: { anyOf: [{ type: 'string' }, { type: 'null' }] },
      gueltig_bis: { anyOf: [{ type: 'string', format: 'date' }, { type: 'null' }] },
      angebote: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'preis'],
        properties: { name: { type: 'string' }, preis: { anyOf: [{ type: 'number' }, { type: 'null' }] } } } },
    },
  };
  async function bildVerkleinern(datei, max = 1600) {
    const bmp = await createImageBitmap(datei);
    const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  async function fotoAuslesen(datei) {
    const st = $('#foto-status');
    st.textContent = 'Lese Prospekt …';
    try {
      const b64 = await bildVerkleinern(datei);
      const heute = new Date().toISOString().slice(0, 10);
      const r = await claude({
        model: 'claude-haiku-5-5', max_tokens: 8000,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: FOTO_SCHEMA } },
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
          { type: 'text', text: `Foto aus einem deutschen Supermarkt-Prospekt. Heute ist ${heute}. Lies alle LEBENSMITTEL-Angebote ab: name (mit Marke, wie gedruckt) und preis in Euro als Zahl (großes "1" mit kleinem "19" = 1.19; unklar = null). markt: Name des Supermarkts, falls erkennbar. gueltig_bis: letztes Gültigkeitsdatum (YYYY-MM-DD), falls aufgedruckt. Erfinde nichts.` },
        ] }],
      });
      const markt = ALLE_MAERKTE.find(m => (r.markt || '').toLowerCase().includes(m.toLowerCase().split(' ')[0])) || $('#ea-markt').value;
      const bis = r.gueltig_bis && /^\d{4}-\d\d-\d\d$/.test(r.gueltig_bis) ? r.gueltig_bis + 'T23:59:00' : null;
      const neu = r.angebote.filter(a => a.name).slice(0, 60).map(a => ({
        markt, name: String(a.name).slice(0, 80), preis: typeof a.preis === 'number' ? a.preis : null, gueltig_bis: bis, hinweis: 'aus Foto',
      }));
      S.eigene.push(...neu);
      speichereEigene();
      st.textContent = `${neu.length} Angebote von ${markt} übernommen – bitte kurz prüfen.`;
      $('#eigene').open = true;
    } catch (e) { st.textContent = '⚠ ' + e.message; }
  }

  // ---------------------------------------------------------- Einstellungen & Status
  function zeigeEinstellungen() {
    const box = $('#markt-auswahl');
    box.replaceChildren();
    const vorhanden = new Set((S.daten?.angebote || []).map(a => a.markt));
    const liste = [...new Set(ALLE_MAERKTE.concat([...vorhanden]))].sort((a, b) => a.localeCompare(b, 'de'));
    for (const m of liste) {
      const cb = h('input', { type: 'checkbox', checked: marktAktiv(m), onchange: () => {
        const aktiv = liste.filter(x => (x === m ? cb.checked : marktAktiv(x)));
        S.maerkte = aktiv.length === liste.length ? null : aktiv;
        LS.set('maerkte', S.maerkte); alles();
      } });
      box.append(h('label', { class: vorhanden.has(m) ? null : 'ohne-daten' }, cb,
        h('span', { class: 'markt-name' }, m, vorhanden.has(m) ? null : h('small', null, 'nur Handeingabe'))));
    }
    const sel = $('#ea-markt');
    sel.replaceChildren(...liste.map(m => h('option', null, m)));
    $('#api-key').value = LS.get('apiKey', '') ? '••••••••••••' : '';
    $('#ki-modell').value = LS.get('kiModell', 'claude-opus-5-5');

    const q = $('#quellen');
    q.replaceChildren();
    for (const x of S.daten?.quellen || []) {
      q.append(h('li', null, h('span', null, x.name),
        h('span', { class: 'leise' }, x.hinweis ? x.hinweis : x.ok ? `${x.anzahl} Angebote ✓` : `${x.fehler}${x.alt ? ` (zeige ${x.alt} vom letzten Lauf)` : ''}`)));
    }
    if (S.eigene.length) q.append(h('li', null, h('span', null, 'Eigene Einträge'), h('span', { class: 'leise' }, S.eigene.length + ' ✓')));
  }

  function zeigeStand() {
    const d = S.daten;
    if (!d) { $('#stand').textContent = 'Keine Angebotsdaten – nur eigene Einträge.'; return; }
    const t = new Date(d.stand);
    const alt = (Date.now() - t.getTime()) / 864e5;
    const wann = t.toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    $('#stand').textContent = `${ANGEBOTE.filter(a => a.keys.length).length} Angebote · ${d.region?.ort || ''} · ${wann}${alt > 3 ? ' ⚠ veraltet' : ''}`;
    $('#stand').title = 'Stand ' + t.toLocaleString('de-DE');
  }

  function setzeErnaehrung() {
    for (const b of document.querySelectorAll('[data-ern]')) b.setAttribute('aria-checked', String(b.dataset.ern === S.ern));
    const c = document.querySelector('[data-nurfleisch]');
    c.hidden = S.ern !== 'fleisch';
    if (c.hidden && S.nurFleisch) { S.nurFleisch = false; c.classList.remove('aktiv'); }
  }

  function zeigeFokus() {
    const box = $('#fokus-auswahl');
    box.replaceChildren();
    for (const f of FOKUS) {
      const cb = h('input', { type: 'checkbox', checked: S.fokus.includes(f.id), onchange: () => {
        S.fokus = cb.checked ? [...new Set(S.fokus.concat(f.id))] : S.fokus.filter(x => x !== f.id);
        LS.set('fokus', S.fokus); zeigeFokusText(); zeigeRezepte();
      } });
      box.append(h('label', null, cb, f.name));
    }
    zeigeFokusText();
  }
  function zeigeFokusText() {
    $('#fokus-text').textContent = S.fokus.length ? '· ' + S.fokus.map(id => FOKUS.find(f => f.id === id)?.name).filter(Boolean).join(', ') : '· nichts gewählt';
  }

  function alles() { aufbereiten(); zeigeLaden(); zeigeStand(); zeigeRezepte(); zeigePlan(); zeigeAngebote(); zeigeEinstellungen(); zeigeEigene(); }

  // ---------------------------------------------------------- Wochenplan
  // Plan = { start: 'YYYY-MM-DD', tage: n, fruehstueck: bool, essen: [id …], frueh: [id …] }
  const PLAN_OPT = () => LS.get('planOpt', { tage: 7, fruehstueck: false });
  const HAUPT_KAT = new Set(['Hauptgericht', 'Suppe', 'Salat & Bowl']);
  const heute0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const isoTag = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // Kandidaten wie in der Rezeptliste (Ernährung, Markt, Schwerpunkte), aber ohne Such-/Chip-Filter
  function planKandidaten(kats) {
    const alle = REZEPTE.concat(S.kiRezepte)
      .filter(r => S.ern === 'fleisch' || r.art === 'vegan' || (S.ern === 'veggie' && r.art === 'veggie'))
      .filter(r => kats.has(r.kat))
      .map(bewerten);
    for (const b of alle) b.gesamt = gesamtwert(b, alle);
    return alle;
  }

  // Wie viele Märkte braucht man für diese Rezepte? (gierige Mengenüberdeckung, wie in der Einkaufsliste)
  function marktAnzahl(rezepte) {
    const offen = new Map();
    for (const b of rezepte) for (const d of b.details) if (d.ang.length && !d.grund) offen.set(d.key, new Set(d.ang.map(a => a.markt)));
    let n = 0;
    while (offen.size) {
      const zaehl = new Map();
      for (const ms of offen.values()) for (const m of ms) zaehl.set(m, (zaehl.get(m) || 0) + 1);
      const markt = [...zaehl.entries()].sort((a, b) => b[1] - a[1])[0][0];
      for (const [k, ms] of offen) if (ms.has(markt)) offen.delete(k);
      n++;
    }
    return n;
  }

  // Punktzahl eines Kandidaten im Zusammenhang mit dem bisherigen Plan
  function planPunkte(b, gewaehlt) {
    let w = b.gesamt - 1.2 * b.fehlt.length;                 // Angebote & Schwerpunkte, fehlende Zutaten kosten
    const haupt = b.r.z[0]?.[0];
    const gekauft = new Set(gewaehlt.flatMap(g => g.details.filter(d => d.ang.length && !d.grund).map(d => d.key)));
    const geteilt = b.details.filter(d => d.ang.length && !d.grund && gekauft.has(d.key)).length;
    w += Math.min(geteilt, 3) * 0.25;                          // Zutaten wiederverwenden = weniger Reste
    if (gewaehlt.some(g => g.r.z[0]?.[0] === haupt)) w -= 1.5;  // Abwechslung bei der Hauptzutat
    if (b.r.kat === 'Suppe' && gewaehlt.filter(g => g.r.kat === 'Suppe').length >= 2) w -= 1;
    if (!S.laden) w -= 1 * Math.max(0, marktAnzahl([...gewaehlt, b]) - Math.max(1, marktAnzahl(gewaehlt))); // wenig Märkte ablaufen
    const tier = gewaehlt.filter(g => g.r.art === 'fleisch').length;
    if (b.r.art === 'fleisch' && tier >= 3) w -= 0.8 * (tier - 2); // gesund: nicht jeden Tag Fleisch/Fisch
    return w;
  }

  function planWaehlen(kandidaten, anzahl, vorgabe = [], sperre = new Set()) {
    const gewaehlt = [...vorgabe];
    while (gewaehlt.length < anzahl) {
      let best = null, bw = -Infinity;
      for (const b of kandidaten) {
        if (sperre.has(b.r.id) || gewaehlt.some(g => g.r.id === b.r.id)) continue;
        const w = planPunkte(b, gewaehlt);
        if (w > bw) { bw = w; best = b; }
      }
      if (!best) break;
      gewaehlt.push(best);
    }
    return gewaehlt;
  }

  function planErstellen() {
    const opt = PLAN_OPT();
    const essen = planWaehlen(planKandidaten(HAUPT_KAT), opt.tage);
    // Frühstück: zwei gute im Wechsel – spart Einkauf
    const frueh = opt.fruehstueck ? planWaehlen(planKandidaten(new Set(['Frühstück'])), 2) : [];
    S.plan = { start: isoTag(heute0()), tage: opt.tage, fruehstueck: opt.fruehstueck, essen: essen.map(b => b.r.id), frueh: frueh.map(b => b.r.id), gesperrt: {} };
    LS.set('plan', S.plan);
    zeigePlan();
  }

  function planTauschen(i) {
    const plan = S.plan;
    const kand = planKandidaten(HAUPT_KAT);
    const nachId = new Map(kand.map(b => [b.r.id, b]));
    const andere = plan.essen.filter((_, j) => j !== i).map(id => nachId.get(id)).filter(Boolean);
    const sperre = new Set([...(plan.gesperrt[i] || []), plan.essen[i]]);
    const neu = planWaehlen(kand, andere.length + 1, andere, sperre).slice(andere.length)[0];
    if (!neu) return;
    plan.gesperrt[i] = [...sperre].slice(-15);
    plan.essen[i] = neu.r.id;
    LS.set('plan', plan);
    zeigePlan();
  }

  function zeigePlan() {
    const opt = PLAN_OPT();
    for (const c of document.querySelectorAll('[data-plantage]')) c.classList.toggle('aktiv', +c.dataset.plantage === opt.tage);
    $('[data-planfrueh]').classList.toggle('aktiv', !!opt.fruehstueck);
    const box = $('#plan-liste'), ek = $('#plan-einkauf');
    box.replaceChildren(); ek.hidden = true;
    const plan = S.plan;
    $('#plan-los').textContent = plan ? '↻ Neuen Plan erstellen' : '✦ Wochenplan erstellen';
    if (!plan) return;
    const alle = new Map(REZEPTE.concat(S.kiRezepte).map(r => [r.id, r]));
    const start = new Date(plan.start + 'T00:00:00');
    const ende = new Date(start); ende.setDate(ende.getDate() + plan.tage - 1);
    if (ende < heute0()) {
      box.append(h('p', { class: 'leer' }, 'Dieser Plan ist abgelaufen – erstelle einen neuen mit den aktuellen Angeboten.'));
      return;
    }
    const essen = plan.essen.map(id => alle.get(id)).filter(Boolean).map(bewerten);
    const frueh = (plan.frueh || []).map(id => alle.get(id)).filter(Boolean).map(bewerten);
    const angebotsEnde = Math.min(...ANGEBOTE.map(a => a._bis?.getTime() || Infinity));
    plan.essen.forEach((id, i) => {
      const b = essen.find(x => x.r.id === id);
      if (!b) return;
      const tag = new Date(start); tag.setDate(tag.getDate() + i);
      const f = frueh.length ? frueh[i % frueh.length] : null;
      box.append(h('div', { class: 'plan-tag' + (tag < heute0() ? ' vorbei' : '') },
        h('div', { class: 'plan-datum' }, h('b', null, tag.toLocaleDateString('de-DE', { weekday: 'short' })), tag.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })),
        h('div', { class: 'plan-essen' },
          f ? h('button', { type: 'button', class: 'plan-frueh', onclick: () => oeffneRezept(f) }, '🥣 ', f.r.name) : null,
          h('button', { type: 'button', class: 'plan-rezept', onclick: () => oeffneRezept(b) },
            h('span', { class: 'plan-name' }, b.r.name),
            h('span', { class: b.fehlt.length ? 'fehlt' : 'komplett' },
              b.fehlt.length ? 'Fehlt: ' + b.fehlt.map(zName).join(', ') : '✓ alles im Angebot',
              tag.getTime() > angebotsEnde ? ' · Angebote evtl. schon vorbei' : ''))),
        h('button', { type: 'button', class: 'tauschen', 'aria-label': 'Anderes Rezept für diesen Tag', title: 'Tauschen', onclick: () => planTauschen(i) }, '↻')));
    });
    zeigePlanEinkauf(essen.concat(frueh));
  }

  // Einkaufsliste der Woche: je Zutat einmal, nach Markt gruppiert
  function planListe(rezepte) {
    const pro = new Map();
    for (const b of rezepte) for (const d of b.details) {
      if (Z[d.key]?.vorrat) continue;
      const e = pro.get(d.key) || { key: d.key, mengen: [], ang: d.ang, ersatz: d.ersatz, grund: d.grund };
      if (d.menge) e.mengen.push(d.menge);
      pro.set(d.key, e);
    }
    // Möglichst wenige Märkte: immer den Markt nehmen, der die meisten noch offenen Zutaten hat
    const offen = new Set([...pro.values()].filter(e => e.ang.length && !e.grund).map(e => e.key));
    const gewaehlteMaerkte = new Set();
    while (offen.size) {
      const zaehl = new Map();
      for (const k of offen) for (const m of new Set(pro.get(k).ang.map(a => a.markt))) zaehl.set(m, (zaehl.get(m) || 0) + 1);
      const [markt] = [...zaehl.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de'))[0];
      gewaehlteMaerkte.add(markt);
      for (const k of [...offen]) {
        const e = pro.get(k), hier = e.ang.filter(a => a.markt === markt);
        if (hier.length) { e.ang = hier; offen.delete(k); }   // innerhalb des Markts ist das günstigste vorn
      }
    }
    // Grundzutaten nur mitnehmen, wenn ein ohnehin besuchter Markt sie im Angebot hat
    for (const e of pro.values()) if (e.grund) e.ang = e.ang.filter(a => gewaehlteMaerkte.has(a.markt));
    const gruppen = new Map();
    for (const e of pro.values()) {
      const g = e.ang.length ? e.ang[0].markt : e.grund ? 'Grundzutaten – schau, ob noch da' : 'Sonst noch besorgen';
      if (!gruppen.has(g)) gruppen.set(g, []);
      gruppen.get(g).push(e);
    }
    const reihenfolge = [...gruppen.keys()].sort((a, b) => (a.startsWith('Grund') || a.startsWith('Sonst')) - (b.startsWith('Grund') || b.startsWith('Sonst')) || a.localeCompare(b, 'de'));
    const summe = [...pro.values()].reduce((s, e) => s + (e.ang[0]?.preis || 0), 0);
    return { gruppen: reihenfolge.map(g => [g, gruppen.get(g)]), summe };
  }

  function zeigePlanEinkauf(rezepte) {
    const { gruppen, summe } = planListe(rezepte);
    const ek = $('#plan-einkauf');
    ek.hidden = false;
    $('#plan-einkauf-liste').replaceChildren(...gruppen.map(([g, l]) => h('div', { class: 'ek-gruppe' },
      h('h3', null, g),
      h('ul', { class: 'liste' }, l.map(e => h('li', null,
        h('span', null, zName(e.key), e.mengen.length ? h('small', { class: 'leise' }, ' · ' + e.mengen.join(' + ')) : null),
        h('span', { class: 'leise' }, e.ang[0] ? euro(e.ang[0].preis) : '')))))));
    $('#plan-summe').textContent = summe ? `Angebote zusammen ca. ${euro(summe)} (je Packung einmal gerechnet)` : '';
  }

  async function planTeilen() {
    if (!S.plan) return;
    const alle = new Map(REZEPTE.concat(S.kiRezepte).map(r => [r.id, r]));
    const essen = S.plan.essen.map(id => alle.get(id)).filter(Boolean);
    const frueh = (S.plan.frueh || []).map(id => alle.get(id)).filter(Boolean);
    const start = new Date(S.plan.start + 'T00:00:00');
    const tage = essen.map((r, i) => { const t = new Date(start); t.setDate(t.getDate() + i); return `${kurzDatum(t)}: ${r.name}`; });
    const { gruppen } = planListe(essen.concat(frueh).map(bewerten));
    const liste = gruppen.map(([g, l]) => `\n${g}:\n` + l.map(e => `• ${zName(e.key)}${e.mengen.length ? ' (' + e.mengen.join(' + ') + ')' : ''}${e.ang[0]?.preis != null ? ' – ' + euro(e.ang[0].preis) : ''}`).join('\n')).join('\n');
    const text = `Essensplan\n${tage.join('\n')}${frueh.length ? '\nFrühstück im Wechsel: ' + frueh.map(r => r.name).join(' / ') : ''}\n\nEinkaufsliste:${liste}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Essensplan', text });
      else { await kopieren(text); $('#plan-summe').textContent = 'Plan und Einkaufsliste kopiert.'; }
    } catch { /* abgebrochen */ }
  }

  // ---------------------------------------------------------- Reiter & Verlauf
  let TAB = 'rezepte';
  function zeigeTab(name, verlauf) {
    if (!document.getElementById('tab-' + name)) name = 'rezepte';
    if (verlauf && name !== TAB) {
      const st = { tab: name };
      if (TAB === 'rezepte') history.pushState(st, ''); else history.replaceState(st, '');
      if (name === 'rezepte') history.replaceState(null, '');
    }
    const neu = name !== TAB;
    TAB = name;
    for (const x of document.querySelectorAll('.leiste [data-tab]')) x.classList.toggle('aktiv', x.dataset.tab === name);
    for (const s of document.querySelectorAll('.tab')) s.hidden = s.id !== 'tab-' + name;
    if (neu) window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------- Installieren (nur in den Einstellungen sichtbar)
  let installEreignis = null;
  const istApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const istIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function zeigeInstallieren() {
    const kasten = $('#installieren');
    const ios = istIOS() && !istApp();
    $('#install-knopf').hidden = !installEreignis;
    $('#install-ios').hidden = !ios;
    kasten.hidden = istApp() || (!installEreignis && !ios);
  }

  // ---------------------------------------------------------- Ereignisse
  function verdrahten() {
    for (const b of document.querySelectorAll('[data-ern]')) b.addEventListener('click', () => {
      S.ern = b.dataset.ern; LS.set('ern', S.ern); setzeErnaehrung(); zeigeRezepte(); zeigeAngebote();
    });
    for (const b of document.querySelectorAll('.leiste [data-tab]')) b.addEventListener('click', () => zeigeTab(b.dataset.tab, true));
    // Zurück-Taste (Android) bzw. Wischgeste: erst Rezept schließen, dann zurück zu „Rezepte“, erst dann App verlassen
    window.addEventListener('popstate', e => {
      const dlg = $('#detail');
      if (dlg.open) { dlg.close(); return; }
      zeigeTab(e.state?.tab || 'rezepte', false);
    });
    $('#detail').addEventListener('close', () => { if (history.state?.dlg) history.back(); });
    const kats = ['Frühstück', 'Hauptgericht', 'Suppe', 'Salat & Bowl'];
    const kc = $('#kat-chips');
    for (const k of kats) kc.append(h('button', { type: 'button', class: 'chip', onclick: e => {
      S.kat = S.kat === k ? null : k;
      for (const c of kc.children) c.classList.toggle('aktiv', c.textContent === S.kat);
      zeigeRezepte();
    } }, k));
    document.querySelector('[data-zeit]').addEventListener('click', e => { S.zeit = !S.zeit; e.currentTarget.classList.toggle('aktiv', S.zeit); zeigeRezepte(); });
    document.querySelector('[data-fav]').addEventListener('click', e => { S.nurFav = !S.nurFav; e.currentTarget.classList.toggle('aktiv', S.nurFav); zeigeRezepte(); });
    document.querySelector('[data-nurfleisch]').addEventListener('click', e => { S.nurFleisch = !S.nurFleisch; e.currentTarget.classList.toggle('aktiv', S.nurFleisch); zeigeRezepte(); });
    document.querySelector('[data-ki]').addEventListener('click', e => { S.nurKi = !S.nurKi; e.currentTarget.classList.toggle('aktiv', S.nurKi); zeigeRezepte(); });
    $('#suche').addEventListener('input', e => { S.suche = e.target.value; zeigeRezepte(); });
    $('#angebot-suche').addEventListener('input', e => { S.aSuche = e.target.value; zeigeAngebote(); });
    for (const b of document.querySelectorAll('[data-ansicht]')) b.addEventListener('click', () => {
      S.ansicht = b.dataset.ansicht;
      for (const x of document.querySelectorAll('[data-ansicht]')) { x.classList.toggle('aktiv', x === b); x.setAttribute('aria-pressed', String(x === b)); }
      zeigeAngebote();
    });
    $('#af-markt').addEventListener('change', e => { S.af.markt = e.target.value; zeigeAngebote(); });
    $('#af-sort').addEventListener('change', e => { S.af.sort = e.target.value; zeigeAngebote(); });
    for (const b of document.querySelectorAll('[data-af]')) b.addEventListener('click', () => { S.af[b.dataset.af] = !S.af[b.dataset.af]; zeigeAngebote(); });
    $('#form-angebot').addEventListener('submit', e => {
      e.preventDefault();
      const p = parseFloat($('#ea-preis').value.replace(',', '.'));
      const bis = $('#ea-bis').value;
      S.eigene.push({ markt: $('#ea-markt').value, name: $('#ea-name').value.trim().slice(0, 80),
        preis: isFinite(p) ? Math.round(p * 100) / 100 : null, gueltig_bis: bis ? bis + 'T23:59:00' : null });
      e.target.reset(); speichereEigene();
    });
    $('#foto').addEventListener('change', e => { const f = e.target.files?.[0]; if (f) fotoAuslesen(f); e.target.value = ''; });
    $('#ki-los').addEventListener('click', kiRezept);
    $('#plan-los').addEventListener('click', planErstellen);
    $('#plan-laden').addEventListener('change', e => { S.laden = e.target.value || null; LS.set('laden', S.laden); zeigeLaden(); zeigeRezepte(); zeigePlan(); });
    $('#plan-teilen').addEventListener('click', planTeilen);
    for (const c of document.querySelectorAll('[data-plantage]')) c.addEventListener('click', () => { LS.set('planOpt', { ...PLAN_OPT(), tage: +c.dataset.plantage }); zeigePlan(); });
    $('[data-planfrueh]').addEventListener('click', () => { const o = PLAN_OPT(); LS.set('planOpt', { ...o, fruehstueck: !o.fruehstueck }); zeigePlan(); });
    $('#laden').addEventListener('change', e => { S.laden = e.target.value || null; LS.set('laden', S.laden); zeigeLaden(); zeigeRezepte(); zeigePlan(); });
    $('#app-oeffnen').addEventListener('click', () => anClaude('oeffnen'));
    $('#app-teilen').addEventListener('click', () => anClaude(navigator.share ? 'teilen' : 'kopieren'));
    $('#app-kopieren').addEventListener('click', () => anClaude('kopieren'));
    $('#app-einlesen').addEventListener('click', antwortEinlesen);
    $('#ki-weg').addEventListener('change', e => { LS.set('kiWeg', e.target.checked ? 'app' : 'api'); zeigeKiWeg(); });
    $('#key-speichern').addEventListener('click', () => {
      const v = $('#api-key').value.trim();
      if (v && !v.startsWith('•')) LS.set('apiKey', v);
      zeigeKiWeg();
      LS.set('kiModell', $('#ki-modell').value);
      zeigeEinstellungen();
    });
    $('#key-loeschen').addEventListener('click', () => { localStorage.removeItem('mk.apiKey'); zeigeEinstellungen(); zeigeKiWeg(); });
    $('#detail').addEventListener('click', e => { if (e.target.id === 'detail') e.target.close(); });
  }

  // ---------------------------------------------------------- Start
  async function start() {
    // Startwerte optional aus der Adresse, z. B. ?ern=fleisch&fokus=eiweiss,ballast
    const qp = new URLSearchParams(location.search);
    if (['vegan', 'veggie', 'fleisch'].includes(qp.get('ern'))) S.ern = qp.get('ern');
    if (qp.get('fokus')) S.fokus = qp.get('fokus').split(',').filter(id => FOKUS.some(f => f.id === id));
    setzeErnaehrung(); verdrahten(); zeigeFokus(); zeigeKiWeg();
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEreignis = e; zeigeInstallieren(); });
    window.addEventListener('appinstalled', () => { installEreignis = null; zeigeInstallieren(); });
    $('#install-knopf').addEventListener('click', async () => {
      if (!installEreignis) return;
      installEreignis.prompt();
      await installEreignis.userChoice.catch(() => {});
      installEreignis = null; zeigeInstallieren();
    });
    zeigeInstallieren();
    try {
      const res = await fetch('angebote.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(res.status);
      S.daten = await res.json();
    } catch { S.daten = null; }
    speichereEigene(); // räumt Abgelaufenes auf und zeichnet
    zeigeStand(); zeigeEinstellungen();
    S.geladen = Date.now();

    // Geteilte Antwort aus der Claude-App (Android: „Teilen → Marktküche“) oder Kurzbefehl ?tab=
    const geteilt = [qp.get('antwort'), qp.get('titel'), qp.get('link')].filter(Boolean).join('\n');
    if (geteilt) {
      LS.set('kiWeg', 'app'); zeigeKiWeg(); zeigeTab('ki', false);
      $('#app-antwort').value = geteilt.slice(0, 20000);
      antwortEinlesen();
    } else if (qp.get('tab')) zeigeTab(qp.get('tab'), false);
    if ([...qp.keys()].some(k => ['antwort', 'titel', 'link', 'tab'].includes(k))) history.replaceState(null, '', location.pathname);

    // Nach längerer Pause (App im Hintergrund) Angebote neu laden
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible' || Date.now() - S.geladen < 6 * 3600e3) return;
      try {
        const res = await fetch('angebote.json', { cache: 'no-cache' });
        if (res.ok) { S.daten = await res.json(); S.geladen = Date.now(); alles(); }
      } catch { /* offline – alte Daten bleiben */ }
    });
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      const hatteSW = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('sw.js').catch(() => {});
      // Neue App-Version: einmal neu laden, aber nicht mitten im geöffneten Rezept
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hatteSW) return;
        if ($('#detail').open) $('#detail').addEventListener('close', () => location.reload(), { once: true });
        else location.reload();
      });
    }
  }
  start();
})();
