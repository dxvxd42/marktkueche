/* Marktküche – zusätzliche Nährwerte pro Portion (grobe Schätzung): [Fett g, Ballaststoffe g].
 * Kohlenhydrate werden in der App aus kcal, Eiweiß, Fett und Ballaststoffen errechnet:
 * KH ≈ (kcal − 4·Eiweiß − 9·Fett − 2·Ballaststoffe) / 4
 */
window.MKNaehrwerte = {
  'overnight-oats-beeren': [15, 11], 'porridge-apfel-zimt': [18, 10], 'quark-bowl-beeren': [10, 7],
  'ruehrei-spinat-tomate': [18, 8], 'tofu-scramble': [18, 9], 'smoothie-bowl-banane': [9, 9],
  'avocado-brot-ei': [26, 12], 'chia-mango': [22, 13], 'joghurt-muesli-obst': [8, 9],
  'linsen-dal': [16, 14], 'kichererbsen-curry': [22, 13], 'gemuese-chili': [10, 18],
  'ofengemuese-feta': [30, 12], 'vollkornpasta-brokkoli': [18, 14], 'pasta-tomate-linsen': [10, 17],
  'kuerbis-risotto': [15, 6], 'gnocchi-pfanne': [16, 9], 'suesskartoffel-bowl': [22, 16],
  'tofu-gemuese-pfanne': [20, 9], 'gemuese-lasagne-spinat': [20, 12], 'kartoffel-quark': [8, 8],
  'shakshuka': [22, 7], 'gemuese-curry-kokos': [26, 10], 'ofenkartoffel-kraeuterquark': [10, 8],
  'wraps-bohnen': [20, 18], 'bulgur-pfanne': [14, 10], 'gefuellte-paprika': [9, 13],
  'polenta-pilze': [16, 6], 'blumenkohl-steak': [20, 14], 'rotkohl-linsen-pfanne': [16, 14],
  'gruenkohl-kartoffel': [18, 13], 'halloumi-couscous': [30, 7], 'gemuese-frittata': [26, 5],
  'quinoa-gemuese-pfanne': [17, 11], 'zucchini-nudeln-tomate': [20, 12], 'kartoffel-gemuese-curry': [12, 11],
  'tempeh-pak-choi': [26, 10], 'kidney-burger': [14, 15], 'spaetzle-ersatz-linsen': [10, 16],
  'aubergine-tomate-ofen': [18, 13], 'erbsen-pasta-minze': [18, 16], 'hirse-gemuese': [16, 8],
  'gemuese-reis-pfanne': [16, 8], 'kartoffel-blumenkohl-ofen': [20, 8], 'mediterrane-bohnen': [12, 15],
  'kuerbis-ofen-linsen': [20, 13], 'zucchini-puffer': [22, 5], 'chili-bowl-suesskartoffel': [16, 18],
  'fenchel-orangen-pasta': [18, 14], 'kohlrouladen-light': [16, 10], 'kuerbissuppe': [22, 7],
  'linsensuppe-rot': [9, 10], 'minestrone': [9, 13], 'brokkoli-suppe': [10, 11],
  'kartoffel-lauch-suppe': [10, 7], 'tomatensuppe-kichererbsen': [12, 11], 'gemuese-eintopf': [9, 11],
  'rote-bete-suppe': [8, 8], 'pilzsuppe': [10, 6], 'erbsensuppe': [13, 15],
  'karotten-ingwer-suppe': [12, 9], 'kichererbsen-eintopf': [10, 13], 'buddha-bowl': [28, 14],
  'linsensalat': [18, 13], 'quinoa-salat': [22, 15], 'griechischer-salat': [25, 10],
  'rotkohl-salat': [22, 8], 'feldsalat-rote-bete': [24, 8], 'brokkoli-salat': [22, 8],
  'couscous-salat': [14, 11], 'kartoffelsalat-leicht': [10, 7], 'nudelsalat-gemuese': [22, 12],
  'spinat-salat-erdbeeren': [24, 8], 'asia-salat-edamame': [18, 11], 'bowl-halloumi-suesskartoffel': [30, 12],
  'gurken-kichererbsen-bowl': [20, 15], 'reis-bowl-mango-tofu': [18, 8], 'apfel-sellerie-salat': [18, 7],
};
