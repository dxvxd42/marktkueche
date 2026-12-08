/* Marktküche – Zutaten-Wörterbuch.
 * Jede Zutat: name (Anzeige), such (Teilwörter, die im Angebotsnamen vorkommen),
 * nicht (Teilwörter, die einen Treffer ausschließen), v (0 = vegan, 1 = vegetarisch, nicht vegan).
 * Vergleich: kleingeschrieben, ä→ae, ö→oe, ü→ue, ß→ss, Bindestriche → Leerzeichen.
 * Zutaten mit vorrat:true werden nie als Angebot gesucht (Öl, Salz, Gewürze …).
 */
(function () {
  const NICHT_FERTIG = ['chips', 'crunchips', 'pueree', 'kartoffelbrei', 'terrine', 'maggi', 'knoedel', 'pommes', 'noisettes', 'kroketten', 'herzogin', 'gratin', 'pizza', 'suppe', 'eintopf', 'sauce', 'sosse', 'ketchup', 'saft', 'drink', 'shot', ' eis ', 'speiseeis', 'eiscreme', 'kuchen', 'torte', 'schokolade', 'riegel', 'likoer', 'tee', 'aromen', 'aromastoff', 'mit aroma', 'gummi', 'bonbon'];
  const FLEISCH = ['schinken', 'speck', 'wurst', 'salami', 'haehnchen', 'huhn', 'pute', 'rind', 'schwein', 'lachs', 'thunfisch', 'garnele', 'fisch', 'ente', 'gans', 'wild', 'hack', 'kaninchen', 'leber', 'sardelle', 'chicken', 'nugget', 'doener', 'kabanos', 'aufschnitt', 'pastete', 'pate'];
  const S = NICHT_FERTIG.concat(FLEISCH);
  // Fleisch/Fisch: verarbeitete Produkte ausschließen
  const FERTIG_FL = ['wurst', 'salami', 'schinken', 'aufschnitt', 'nugget', 'paniert', 'panade', 'cordon', 'doener', 'kebab', 'gyros', 'frikadelle', 'boulette', 'leberkaese', 'mortadella', 'pastete', 'pate', 'chips', 'snack', 'pizza', 'burger', 'fertig', 'sauce', 'sosse', 'mariniert in', 'wiener', 'krakauer', 'cevapcici', 'spiess', 'grillteller', 'pfanne mit', 'suppe', 'eintopf', 'roulade fertig', 'katzen', 'hunde', 'tiernahrung', 'rahm', 'frosta', 'iglo', 'gericht', 'lasagne', 'ragout fin', 'mettende', 'surimi', 'imitat'];

  const Z = {
    // ---------- Gemüse
    kartoffel:    { name: 'Kartoffeln', such: ['kartoffel', 'drillinge'], nicht: S.concat(['suess']) },
    suesskartoffel:{ name: 'Süßkartoffeln', such: ['suesskartoffel'], nicht: S },
    kuerbis:      { name: 'Kürbis', such: ['kuerbis', 'butternut', 'hokkaido'], nicht: S.concat(['kerne', 'oel']) },
    karotte:      { name: 'Karotten', such: ['karotte', 'moehre', 'mohrrueb'], nicht: S },
    zwiebel:      { name: 'Zwiebeln', such: ['zwiebel', 'schalotte'], nicht: S.concat(['roest', 'fruehlings']) },
    fruehlingszwiebel: { name: 'Frühlingszwiebeln', such: ['fruehlingszwiebel', 'lauchzwiebel'], nicht: S },
    knoblauch:    { name: 'Knoblauch', such: ['knoblauch'], nicht: S.concat(['baguette', 'butter', 'dip']) },
    lauch:        { name: 'Lauch', such: ['lauch', 'porree'], nicht: S.concat(['zwiebel']) },
    paprika:      { name: 'Paprika', such: ['paprika'], nicht: S.concat(['pulver', 'gewuerz', 'lorenz', 'naturals', 'flips', 'paprikamark', ' mark ']) },
    tomate:       { name: 'Tomaten', such: ['tomate', 'tomaten', 'romatomate', 'rispentomate', 'cherrytomate', 'datteltomate'], nicht: S.concat(['passiert', 'gehackt', 'dose', 'tomatenmark', ' mark ', 'getrocknet', 'pesto', 'mozzarella']) },
    tomate_dose:  { name: 'Tomaten (Dose/passiert)', such: ['passierte tomate', 'gehackte tomate', 'tomaten stueck', 'polpa', 'passata', 'tomaten in stuecken'], nicht: ['ketchup', 'suppe'] },
    gurke:        { name: 'Gurke', such: ['gurke', 'salatgurke', 'minigurke'], nicht: ['cornichon', 'gewuerzgurke', 'essig'] },
    zucchini:     { name: 'Zucchini', such: ['zucchini'], nicht: S },
    aubergine:    { name: 'Aubergine', such: ['aubergine'], nicht: S },
    brokkoli:     { name: 'Brokkoli', such: ['brokkoli', 'broccoli'], nicht: S },
    blumenkohl:   { name: 'Blumenkohl', such: ['blumenkohl'], nicht: S },
    rosenkohl:    { name: 'Rosenkohl', such: ['rosenkohl'], nicht: S },
    rotkohl:      { name: 'Rotkohl', such: ['rotkohl', 'blaukraut', 'rotkraut'], nicht: S },
    weisskohl:    { name: 'Weißkohl / Spitzkohl', such: ['weisskohl', 'spitzkohl', 'wirsing'], nicht: S },
    gruenkohl:    { name: 'Grünkohl', such: ['gruenkohl'], nicht: S.concat(['pinkel']) },
    spinat:       { name: 'Spinat', such: ['spinat', 'babyspinat'], nicht: S.concat(['rahm', 'lasagne', 'tasche']) },
    salat:        { name: 'Blattsalat', such: ['salat', 'eisberg', 'romana', 'feldsalat', 'rucola', 'pfluecksalat', 'kopfsalat', 'lollo'], nicht: S.concat(['kroenung', 'dressing', 'nudelsalat', 'kartoffelsalat', 'fleischsalat', 'eiersalat', 'thunfischsalat', 'krautsalat', 'oel']) },
    champignon:   { name: 'Champignons / Pilze', such: ['champignon', 'pilz', 'kraeuterseitling', 'shiitake', 'pfifferling', 'steinpilz', 'austernpilz'], nicht: S.concat(['getrocknet', 'rahm', 'sahne']) },
    sellerie:     { name: 'Sellerie', such: ['sellerie'], nicht: S.concat(['salz']) },
    fenchel:      { name: 'Fenchel', such: ['fenchel'], nicht: S.concat(['samen']) },
    rote_bete:    { name: 'Rote Bete', such: ['rote bete', 'rote beete', 'rote rueben'], nicht: S },
    mais:         { name: 'Mais', such: ['mais', 'sonnenmais', 'zuckermais'], nicht: S.concat(['waffel', 'flakes', 'mehl', 'staerke', 'popcorn', 'nachos', 'tortilla', 'doritos', 'keim']) },
    erbsen:       { name: 'Erbsen', such: ['erbsen', 'erbse'], nicht: S.concat(['kicher', 'protein', 'drink']) },
    gruene_bohnen:{ name: 'Grüne Bohnen', such: ['gruene bohnen', 'prinzessbohnen', 'brechbohnen', 'buschbohnen', 'stangenbohnen', 'keniabohnen'], nicht: S.concat(['speck']) },
    suppengemuese:{ name: 'Suppengemüse', such: ['suppengemuese', 'suppengruen'], nicht: S.filter(w => w !== 'suppe') },
    ingwer:       { name: 'Ingwer', such: ['ingwer'], nicht: S.concat(['shot', 'kandiert', 'bier', 'ale']) },
    chili:        { name: 'Chili', such: ['chili', 'peperoni', 'jalapeno'], nicht: S.concat(['sauce', 'con carne', 'flocken', 'buldak', 'nachos']) },
    kraeuter:     { name: 'Frische Kräuter', such: ['petersilie', 'koriander', 'basilikum', 'schnittlauch', 'dill', 'minze', 'kraeutertopf'], nicht: S.concat(['getrocknet', 'tk ', 'butter', 'quark']) },
    rucola:       { name: 'Rucola', such: ['rucola'], nicht: S },
    pak_choi:     { name: 'Pak Choi', such: ['pak choi', 'pak choy', 'mangold'], nicht: S },
    gemuesepfanne:{ name: 'TK-Gemüse', such: ['gemuesepfanne', 'wintergemuese', 'buttergemuese', 'gemuesemischung', 'kaisergemuese', 'tk gemuese', 'balkangemuese'], nicht: S.concat(['rahm', 'haehnchen']) },

    // ---------- Obst
    avocado:      { name: 'Avocado', such: ['avocado'], nicht: S.concat(['oel', 'dip', 'creme']) },
    zitrone:      { name: 'Zitrone / Limette', such: ['zitrone', 'limette'], nicht: S.concat(['saft', 'konzentrat', 'tee', 'kuchen', 'sorbet', 'limonade', 'lemon']) },
    orange:       { name: 'Orangen', such: ['orange', 'saftorange', 'navelorange', 'blutorange'], nicht: S.concat(['saft', 'direktsaft', 'limonade', 'marmelade', 'fanta']) },
    clementine:   { name: 'Clementinen / Mandarinen', such: ['clementine', 'mandarine'], nicht: S.concat(['dose']) },
    apfel:        { name: 'Äpfel', such: ['apfel', 'aepfel', 'braeburn', 'pink lady', 'elstar', 'jonagold', ' gala ', 'boskoop', 'tafelaepfel'], nicht: S.concat(['rotkohl', 'saft', 'mus', 'kuchen', 'strudel', 'tasche', 'chips', 'essig', 'schorle', 'brat', 'muss', 'kraut', 'obstwiese', 'granat']) },
    birne:        { name: 'Birnen', such: ['birne', 'birnen'], nicht: S.concat(['saft', 'helene', 'dose']) },
    banane:       { name: 'Bananen', such: ['banane', 'bananen'], nicht: S.concat(['chips', 'milch']) },
    beeren:       { name: 'Beeren', such: ['erdbeere', 'heidelbeere', 'blaubeere', 'himbeere', 'brombeere', 'johannisbeere', 'beerenmischung', 'beeren mix'], nicht: S.concat(['joghurt', 'marmelade', 'konfituere', 'fruchtaufstrich', 'gelee', 'quark', 'pudding', 'wein']) },
    kiwi:         { name: 'Kiwi', such: ['kiwi'], nicht: S },
    granatapfel:  { name: 'Granatapfel', such: ['granatapfel'], nicht: S },
    ananas:       { name: 'Ananas', such: ['ananas'], nicht: S.concat(['dose', 'stuecke im saft']) },
    mango:        { name: 'Mango', such: ['mango'], nicht: S.concat(['chutney', 'lassi', 'sorbet']) },
    trauben:      { name: 'Weintrauben', such: ['trauben', 'weintraube'], nicht: S.concat(['saft', 'zucker', 'wein ']) },

    // ---------- Hülsenfrüchte & Proteine
    kichererbsen: { name: 'Kichererbsen', such: ['kichererbse'], nicht: ['chips', 'snack'] },
    linsen:       { name: 'Linsen', such: ['linsen', 'belugalinse', 'berglinse', 'tellerlinse'], nicht: ['chips', 'eintopf', 'suppe', 'waffel'] },
    rote_linsen:  { name: 'Rote Linsen', such: ['rote linsen', 'rote linse'], nicht: ['chips', 'nudel', 'pasta'] },
    kidneybohnen: { name: 'Kidneybohnen', such: ['kidney', 'chilibohnen'], nicht: ['con carne'] },
    weisse_bohnen:{ name: 'Weiße Bohnen', such: ['weisse bohnen', 'cannellini', 'butterbohnen'], nicht: ['tomatensauce', 'speck'] },
    schwarze_bohnen:{ name: 'Schwarze Bohnen', such: ['schwarze bohnen', 'black beans'], nicht: [] },
    tofu:         { name: 'Tofu', such: ['tofu'], nicht: [] },
    tempeh:       { name: 'Tempeh', such: ['tempeh'], nicht: [] },
    sojagranulat: { name: 'Sojagranulat / veg. Hack', such: ['sojagranulat', 'sojaschnetzel', 'veganes hack', 'vegane hack', 'veggie hack', 'vegetarisches hack', 'plant based hack', 'hack vegan'], nicht: [] },
    edamame:      { name: 'Edamame', such: ['edamame'], nicht: [] },

    // ---------- Getreide & Beilagen
    haferflocken: { name: 'Haferflocken', such: ['haferflocken', 'hafer flocken', 'porridge'], nicht: ['keks', 'riegel', 'drink'] },
    muesli:       { name: 'Müsli (ungesüßt)', such: ['muesli'], nicht: ['riegel', 'schoko', 'crunchy', 'knusper'] },
    reis:         { name: 'Reis', such: [' reis ', 'basmati', 'jasminreis', 'vollkornreis', 'risottoreis', 'langkornreis', 'expressreis', 'parboiled', 'naturreis', 'wildreis'], nicht: ['waffel', 'drink', 'milch', 'pudding', 'reichenhaller', 'preis', 'kreis', 'reise', 'nudel', 'sauce', 'cracker'] },
    nudeln:       { name: 'Nudeln (am besten Vollkorn)', such: ['nudel', 'spaghetti', 'penne', 'fusilli', 'farfalle', 'rigatoni', 'tagliatelle', 'linguine', 'makkaroni', 'spirelli', 'pasta'], nicht: ['sauce', 'salat', 'suppe', 'ramen', 'cup', 'buldak', 'fertig', 'gefuellt', 'tortellini', 'ravioli', 'haribo', 'gnocchi', 'spaetzle'] },
    vollkornnudeln:{ name: 'Vollkornnudeln', such: ['vollkornnudel', 'vollkorn spaghetti', 'vollkorn penne', 'vollkorn fusilli', 'vollkornpasta'], nicht: [] },
    quinoa:       { name: 'Quinoa', such: ['quinoa'], nicht: ['riegel'] },
    bulgur:       { name: 'Bulgur', such: ['bulgur'], nicht: [] },
    couscous:     { name: 'Couscous', such: ['couscous', 'cous cous'], nicht: [] },
    hirse:        { name: 'Hirse', such: ['hirse'], nicht: [] },
    gnocchi:      { name: 'Gnocchi', such: ['gnocchi'], nicht: ['gefuellt', 'gefuellte'] },
    brot:         { name: 'Vollkornbrot', such: ['vollkornbrot', 'roggenbrot', 'dinkelbrot', 'koernerbrot', 'sauerteigbrot', 'bauernbrot', 'pumpernickel'], nicht: ['toast', 'chips'] },
    tortilla:     { name: 'Tortilla-Fladen / Wraps', such: ['tortillas', 'wraps', 'tortilla wrap', 'weizentortilla'], nicht: ['chips', 'nachos'] },
    polenta:      { name: 'Polenta', such: ['polenta', 'maisgriess'], nicht: [] },

    // ---------- Nüsse & Saaten
    nuesse:       { name: 'Nüsse', such: ['walnuss', 'walnuesse', 'haselnusskerne', 'cashew', 'mandeln', 'mandelkerne', 'studentenfutter', 'nussmischung', 'pekannuss'], nicht: ['schoko', 'creme', 'nougat', 'drink', 'milch', 'gebrannt', 'nussbeisser', 'kuchen', 'likoer'] },
    erdnussbutter:{ name: 'Erdnussbutter / -mus', such: ['erdnussbutter', 'erdnussmus', 'peanut butter', 'erdnusscreme'], nicht: [] },
    tahin:        { name: 'Tahin (Sesammus)', such: ['tahin', 'tahini', 'sesammus'], nicht: [] },
    saaten:       { name: 'Kerne & Saaten', such: ['sonnenblumenkerne', 'kuerbiskerne', 'leinsamen', 'chiasamen', 'chia samen', 'sesam'], nicht: ['brot', 'broetchen', 'riegel', 'oel'] },

    // ---------- Pflanzliche Alternativen
    pflanzendrink:{ name: 'Haferdrink / Pflanzendrink', such: ['haferdrink', 'hafer drink', 'sojadrink', 'mandeldrink', 'oatly', 'alpro drink', 'pflanzendrink', 'barista hafer'], nicht: ['schoko', 'kakao'] },
    sojajoghurt:  { name: 'Sojajoghurt / Pflanzenjoghurt', such: ['sojajoghurt', 'soja joghurt', 'hafer joghurt', 'pflanzenjoghurt', 'skyr vegan', 'alpro joghurt', 'joghurtalternative'], nicht: [] },
    kokosmilch:   { name: 'Kokosmilch', such: ['kokosmilch', 'coconut milk', 'kokos creme', 'kokoscreme'], nicht: ['drink', 'schoko'] },

    // ---------- Milchprodukte & Eier (vegetarisch)
    joghurt:      { name: 'Naturjoghurt / Skyr', v: 1, such: ['naturjoghurt', 'joghurt natur', 'griechischer joghurt', 'skyr', 'joghurt 3', 'joghurt 1'], nicht: ['drink', 'frucht', 'ecke', 'almighurt', 'froop', 'vegan', 'soja', 'hafer'] },
    quark:        { name: 'Magerquark', v: 1, such: ['magerquark', 'speisequark', 'quark'], nicht: ['cremig', 'kraeuter', 'dessert', 'frucht', 'vegan', 'sahne', 'creme', 'cream', 'sour', 'fruehlings'] },
    huettenkaese: { name: 'Hüttenkäse', v: 1, such: ['huettenkaese', 'koerniger frischkaese', 'cottage'], nicht: [] },
    feta:         { name: 'Feta / Hirtenkäse', v: 1, such: ['feta', 'hirtenkaese', 'schafskaese', 'salakis'], nicht: ['vegan'] },
    mozzarella:   { name: 'Mozzarella', v: 1, such: ['mozzarella', 'burrata'], nicht: ['pizza', 'sticks', 'vegan'] },
    parmesan:     { name: 'Parmesan / Hartkäse', v: 1, such: ['parmesan', 'grana padano', 'parmigiano', 'pecorino', 'bergkaese', 'hartkaese'], nicht: ['vegan'] },
    gouda:        { name: 'Käse (Gouda o. ä.)', v: 1, such: ['gouda', 'emmentaler', 'cheddar', 'edamer', 'tilsiter', 'maasdamer', 'reibekaese', 'raclette'], nicht: ['vegan', 'speck', 'schinken', 'croissant', 'snack'] },
    frischkaese:  { name: 'Frischkäse', v: 1, such: ['frischkaese', 'bresso', 'philadelphia', 'exquisa'], nicht: ['vegan', 'koerniger', 'torte'] },
    halloumi:     { name: 'Halloumi / Grillkäse', v: 1, such: ['halloumi', 'grillkaese', 'hirtenkaese zum grillen'], nicht: ['vegan'] },
    ei:           { name: 'Eier', v: 1, such: ['eier', 'fruehstueckseier', 'freiland eier', 'bodenhaltung'], nicht: ['nudel', 'likoer', 'salat', 'schoko', 'kinder', 'spaetzle', 'ueberraschung', 'osterei'] },
    milch:        { name: 'Milch', v: 1, such: ['vollmilch', 'frische milch', 'h milch', 'fettarme milch', 'weidemilch'], nicht: ['schoko', 'drink', 'kaffee', 'schokolade', 'reis', 'mischgetraenk', 'nussbeisser', 'edel', 'nuss', 'riegel', 'praline', 'kakao', 'suesswaren', 'knabber'] },
    butter:       { name: 'Butter', v: 1, such: ['butter', 'kaergarden', 'kerrygold butter'], nicht: ['erdnuss', 'rama', 'kraeuterbutter', 'knoblauchbutter', 'streichzart', 'croissant', 'keks', 'gemuese', 'kuchen', 'schmalz', 'bohnen', 'milch', 'karamell', 'truffle', 'brezel', 'streichzart', 'knoblauch', 'buttergemuese', 'butternut', 'gebaeck', 'spritz', 'kekse', 'buttermilch'] },

    // ---------- Fleisch & Fisch (v: 2) – nur frisch/TK-natur, keine Wurst oder Fertigware
    haehnchen:    { name: 'Hähnchenbrust / -filet', v: 2, such: ['haehnchenbrust', 'haehnchenfilet', 'haehncheninnenfilet', 'haehnchen brustfilet', 'haehnchen innenfilet', 'haehnchengeschnetzeltes', 'haehnchen geschnetzeltes', 'haehnchen minutenschnitzel', 'haehnchenschnitzel', 'huehnerbrust', 'maishaehnchen'], nicht: FERTIG_FL },
    haehnchenkeule:{ name: 'Hähnchenschenkel / -keulen', v: 2, such: ['haehnchenschenkel', 'haehnchenkeule', 'haehnchenunterschenkel', 'haehnchen keule', 'ganzes haehnchen', 'brathaehnchen'], nicht: FERTIG_FL },
    pute:         { name: 'Putenbrust / -geschnetzeltes', v: 2, such: ['putenbrust', 'putenfilet', 'putengeschnetzeltes', 'puten geschnetzeltes', 'putenschnitzel', 'puten minutenschnitzel', 'putenoberkeule', 'putenrollbraten'], nicht: FERTIG_FL },
    rinderhack:   { name: 'Rinderhackfleisch', v: 2, such: ['rinderhack', 'hackfleisch vom rind', 'rinder hackfleisch', 'hackfleisch rind'], nicht: FERTIG_FL.concat(['gemischt']) },
    hack:         { name: 'Hackfleisch (gemischt)', v: 2, such: ['hackfleisch gemischt', 'gemischtes hackfleisch', 'hackfleisch'], nicht: FERTIG_FL.concat(['rind ', 'vegan', 'vegetarisch', 'veggie', 'soja', 'plant']) },
    rind:         { name: 'Rindfleisch (Steak, Gulasch, Hüfte)', v: 2, such: ['rindersteak', 'rumpsteak', 'huefte', 'rinderhuefte', 'rindergulasch', 'rinder gulasch', 'rinderroulade', 'entrecote', 'roastbeef frisch', 'rinderbraten', 'minutensteak'], nicht: FERTIG_FL.concat(['hack', 'dose', 'aufschnitt']) },
    schwein:      { name: 'Schweinefilet / -schnitzel (mager)', v: 2, such: ['schweinefilet', 'schweineschnitzel', 'schweinelachs', 'schweinerueckensteak', 'schweinemedaillon', 'minutensteaks vom schwein', 'schweinerueckenbraten'], nicht: FERTIG_FL },
    lachs:        { name: 'Lachsfilet', v: 2, fisch: 1, such: ['lachsfilet', 'lachs filet', 'wildlachs', 'lachsportion', 'lachsloin', 'lachs natur', 'lachsforelle'], nicht: FERTIG_FL.concat(['raeucher', 'geraeuchert', 'graved', 'creme', 'aufstrich']) },
    fisch:        { name: 'Weißfisch (Seelachs, Kabeljau …)', v: 2, fisch: 1, such: ['seelachs', 'kabeljau', 'alaska seelachs', 'pangasius', 'rotbarsch', 'zander', 'scholle', 'dorsch', 'hokifilet', 'fischfilet natur', 'forellenfilet'], nicht: FERTIG_FL.concat(['schlemmer', 'backfisch', 'knusper', 'staebchen', 'raeucher']) },
    garnelen:     { name: 'Garnelen', v: 2, fisch: 1, such: ['garnele', 'shrimps', 'scampi', 'gambas', 'riesengarnele', 'king prawns'], nicht: FERTIG_FL.concat(['cocktail']) },
    thunfisch:    { name: 'Thunfisch (Dose, im eigenen Saft)', v: 2, fisch: 1, such: ['thunfisch'], nicht: ['salat', 'pizza', 'creme', 'aufstrich', 'pastete'] },

    // ---------- Vorrat (nicht gesucht)
    oel:          { name: 'Olivenöl / Rapsöl', vorrat: 1, such: ['olivenoel', 'rapsoel'], nicht: [] },
    salz:         { name: 'Salz & Pfeffer', vorrat: 1, such: [], nicht: [] },
    gewuerze:     { name: 'Gewürze', vorrat: 1, such: [], nicht: [] },
    bruehe:       { name: 'Gemüsebrühe', vorrat: 1, such: [], nicht: [] },
    sojasauce:    { name: 'Sojasauce', vorrat: 1, such: [], nicht: [] },
    essig:        { name: 'Essig', vorrat: 1, such: [], nicht: [] },
    senf:         { name: 'Senf', vorrat: 1, such: [], nicht: [] },
    tomatenmark:  { name: 'Tomatenmark', vorrat: 1, such: [], nicht: [] },
    ahornsirup:   { name: 'Ahornsirup / Agavendicksaft', vorrat: 1, such: [], nicht: [] },
    honig:        { name: 'Honig', v: 1, vorrat: 1, such: [], nicht: [] },
    mehl:         { name: 'Mehl', vorrat: 1, such: [], nicht: [] },
    hefeflocken:  { name: 'Hefeflocken', vorrat: 1, such: [], nicht: [] },
    currypaste:   { name: 'Currypaste', vorrat: 1, such: [], nicht: [] },
    kakao:        { name: 'Kakaopulver', vorrat: 1, such: [], nicht: [] },
  };

  // Rapsöl ist häufig im Angebot – Öl darf deshalb als Angebot erkannt werden, zählt aber nicht zur Passung.
  Z.oel.zeigen = 1;

  function norm(s) {
    return ' ' + String(s || '').toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .replace(/[éèê]/g, 'e').replace(/[áà]/g, 'a').replace(/æ/g, 'ae').replace(/[­]/g, '')
      .replace(/[-–_/,.„“"'’()]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  }

  // Liefert die Zutaten-Schlüssel, zu denen ein Angebot passt.
  const KAT_AUS = ['knabberzeug', 'suesswaren', 'suessigkeiten', 'wurst', 'getraenke', 'alkohol', 'fertiggericht', 'tiefkuehlpizza', 'kuchen', 'gebaeck', 'tiernahrung', 'drogerie', 'saucen', 'dressing', 'chips', 'aufschnitt'];
  const KAT_TIER = ['fleisch', 'gefluegel', 'fisch', 'meeresfruechte'];

  function zuordnen(angebotName, kategorie) {
    const k = norm(kategorie || '');
    if (kategorie && KAT_AUS.some(w => k.includes(w))) return [];
    const tierKat = !!kategorie && KAT_TIER.some(w => k.includes(w));
    // Zuerst nur der Produktname; die Kategorie (nur ihr letzter Teil) hilft nur, wenn der Name nichts ergibt.
    // Sonst macht z. B. „Gemüse › Zwiebeln › Lauch › Porree“ aus „Porree“ eine Zwiebel.
    const name = norm(angebotName);
    const letzte = norm(String(kategorie || '').split('›').pop());
    const suche = (n, nichtIn) => {
      const t = [];
      for (const [key, z] of Object.entries(Z)) {
        if (!z.such.length) continue;
        if (tierKat && z.v !== 2) continue; // Fleisch-Kategorie → nur Fleisch-/Fischzutaten
        if (!z.such.some(w => n.includes(w))) continue;
        if (z.nicht.some(w => nichtIn.includes(w))) continue;
        t.push(key);
      }
      return t;
    };
    let treffer = suche(name, name);
    if (!treffer.length && letzte.trim()) treffer = suche(letzte, name + letzte);
    // Spezifischere Treffer verdrängen allgemeinere
    const weg = { rinderhack: 'hack', vollkornnudeln: 'nudeln', rote_linsen: 'linsen', rucola: 'salat', tomate_dose: 'tomate', suesskartoffel: 'kartoffel', fruehlingszwiebel: 'zwiebel' };
    for (const [spez, allg] of Object.entries(weg)) {
      if (treffer.includes(spez)) { const i = treffer.indexOf(allg); if (i >= 0) treffer.splice(i, 1); }
    }
    return treffer;
  }

  // Ersatz: wenn ein Rezept die allgemeine Zutat will, zählt auch die speziellere (und umgekehrt teils).
  const AUCH = {
    nudeln: ['vollkornnudeln'], vollkornnudeln: ['nudeln'], linsen: ['rote_linsen'], rote_linsen: ['linsen'],
    salat: ['rucola'], rucola: ['salat'], zwiebel: [], tomate: [], kraeuter: [], zitrone: [], clementine: ['orange'], orange: ['clementine'],
    weisse_bohnen: ['kidneybohnen', 'schwarze_bohnen'], kidneybohnen: ['schwarze_bohnen'], schwarze_bohnen: ['kidneybohnen'],
    gouda: ['parmesan'], parmesan: ['gouda'], quark: ['joghurt'], joghurt: ['quark'],
    weisskohl: ['rotkohl'], beeren: [], champignon: [], pak_choi: ['spinat'], spinat: ['pak_choi'],
    haehnchen: ['pute'], pute: ['haehnchen'], haehnchenkeule: ['haehnchen'], rinderhack: ['hack'], hack: ['rinderhack'],
    fisch: ['lachs'], lachs: ['fisch'], rind: [], schwein: ['pute'],
  };

  // Warengruppe je Zutat (für die Filter im Angebote-Reiter): Abschnitte oben, je ab dem ersten Schlüssel
  const ABSCHNITT = { kartoffel: 'gemuese', avocado: 'gemuese', kichererbsen: 'pflanzlich', haferflocken: 'beilagen', nuesse: 'vorrat',
    pflanzendrink: 'pflanzlich', joghurt: 'milch', haehnchen: 'fleisch', oel: 'vorrat' };
  let gr = 'gemuese';
  for (const [key, z] of Object.entries(Z)) { gr = ABSCHNITT[key] || gr; z.gruppe = gr; }

  window.MKZutaten = { Z, norm, zuordnen, AUCH };
})();
