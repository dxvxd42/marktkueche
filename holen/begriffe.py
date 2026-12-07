"""Suchbegriffe für kaufDA – eine Liste gesunder Grundzutaten (vegan/vegetarisch).

Jeder Begriff wird einmal pro Lauf gesucht. Mehr Begriffe = längere Laufzeit
(Abstand zwischen zwei Abrufen siehe einstellungen.json).
"""

BEGRIFFE = [
    # Gemüse
    "Kartoffeln", "Süßkartoffeln", "Kürbis", "Karotten", "Möhren", "Zwiebeln", "Knoblauch",
    "Lauch", "Paprika", "Tomaten", "Gurke", "Zucchini", "Aubergine", "Brokkoli", "Blumenkohl",
    "Rosenkohl", "Rotkohl", "Spitzkohl", "Grünkohl", "Spinat", "Salat", "Feldsalat", "Rucola",
    "Champignons", "Pilze", "Sellerie", "Fenchel", "Rote Bete", "Mais", "Erbsen", "Bohnen",
    "Ingwer", "Kräuter", "Gemüsemischung",
    # Obst
    "Avocado", "Zitronen", "Orangen", "Clementinen", "Äpfel", "Birnen", "Bananen", "Beeren",
    "Heidelbeeren", "Kiwi", "Mango", "Trauben", "Granatapfel",
    # Hülsenfrüchte & Proteine
    "Kichererbsen", "Linsen", "Kidneybohnen", "Tofu", "Tempeh", "Sojagranulat", "veganes Hack",
    "Edamame",
    # Getreide & Beilagen
    "Haferflocken", "Müsli", "Reis", "Nudeln", "Vollkornnudeln", "Quinoa", "Bulgur", "Couscous",
    "Gnocchi", "Vollkornbrot", "Wraps", "Polenta",
    # Nüsse & Saaten
    "Nüsse", "Walnüsse", "Mandeln", "Cashew", "Erdnussbutter", "Sonnenblumenkerne", "Leinsamen",
    # Pflanzliche Alternativen
    "Haferdrink", "Sojajoghurt", "Kokosmilch",
    # Milchprodukte & Eier
    "Naturjoghurt", "Skyr", "Quark", "Hüttenkäse", "Feta", "Mozzarella", "Parmesan", "Gouda",
    "Frischkäse", "Halloumi", "Eier", "Milch", "Butter",
    # Vorrat
    "Olivenöl", "Rapsöl", "passierte Tomaten",
    # Fleisch & Fisch (für „Mit Fleisch“) – frisch/natur
    "Hähnchenbrust", "Hähnchenschenkel", "Putenbrust", "Putengeschnetzeltes", "Rinderhackfleisch",
    "Hackfleisch", "Rindfleisch", "Rindersteak", "Schweinefilet", "Lachs", "Lachsfilet", "Seelachs",
    "Kabeljau", "Fischfilet", "Garnelen", "Thunfisch",
]
