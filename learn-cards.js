// Bilboa's card for the learning screen "Leren": the 8 open wines and 4 cheeses of chapter 1.
// Dutch text is exactly as on the card (knowledge/bilboa_learning.md, from Tim, 11 Dec 2026); a test checks
// that. English and Spanish only translate it and keep the same facts. Names and grapes stay as they are.
// A field is either one text for every language or { nl, en, es }.

/** @typedef {{ nl: string, en: string, es: string } | string} Text */

export const CARD = [
  {
    id: "w1", kind: "wine", color: "white",
    name: "Luna de Ana", heading: "Luna de Ana — Verdejo",
    grape: "Verdejo",
    region: { nl: "La Mancha, Spanje", en: "La Mancha, Spain", es: "La Mancha, España" },
    taste: {
      nl: "Fris en fruitig met tonen van citrus en exotisch fruit",
      en: "Fresh and fruity with notes of citrus and exotic fruit",
      es: "Fresco y afrutado, con notas de cítricos y fruta exótica",
    },
    story: {
      nl: "Een moderne, levendige Verdejo afkomstig van de uitgestrekte, zonovergoten hoogvlaktes van La Mancha. De druiven worden direct na de oogst koel vergist op roestvrijstalen tanks om de ultieme, tropische frisheid maximaal in de wijn te bewaren.",
      en: "A modern, lively Verdejo from the vast, sun-drenched high plains of La Mancha. Right after the harvest the grapes are fermented cool in stainless steel tanks to keep the ultimate tropical freshness in the wine as much as possible.",
      es: "Un Verdejo moderno y vivo, procedente de las extensas y soleadas altiplanicies de La Mancha. Justo después de la vendimia, las uvas fermentan en frío en depósitos de acero inoxidable para conservar al máximo en el vino la mejor frescura tropical.",
    },
  },
  {
    id: "w2", kind: "wine", color: "white",
    name: "A Veira do Mar", heading: "A Veira do Mar — Albariño",
    grape: "Albariño",
    region: { nl: "Rías Baixas, Galicië", en: "Rías Baixas, Galicia", es: "Rías Baixas, Galicia" },
    taste: {
      nl: "Ziltig en mineraal met rijpe perzik en frisse zuren",
      en: "Saline and mineral with ripe peach and fresh acidity",
      es: "Salino y mineral, con melocotón maduro y acidez fresca",
    },
    story: {
      nl: "Klassieke kustwijn uit het groene Galicië, waar de Atlantische oceaanwind de druiven afkoelt. Na de vergisting rijpt de wijn kort op de gistcellen (sur lie), wat hem een prachtig zuiver karakter en een zachte, volle textuur geeft.",
      en: "Classic coastal wine from green Galicia, where the Atlantic ocean wind cools the grapes. After fermentation the wine ages briefly on its lees (sur lie), which gives it a beautifully pure character and a soft, full texture.",
      es: "Clásico vino costero de la verde Galicia, donde el viento del océano Atlántico refresca las uvas. Tras la fermentación, el vino reposa brevemente sobre sus lías (sur lie), lo que le da un carácter precioso y puro y una textura suave y amplia.",
    },
  },
  {
    id: "w3", kind: "wine", color: "white",
    name: "Kaori", heading: "Bodegas Ontañón — Kaori",
    grape: "Viura",
    region: { nl: "Rioja, Spanje", en: "Rioja, Spain", es: "Rioja, España" },
    taste: {
      nl: "Intens en verfrissend met grapefruit en tropisch fruit",
      en: "Intense and refreshing with grapefruit and tropical fruit",
      es: "Intenso y refrescante, con pomelo y fruta tropical",
    },
    story: {
      nl: "Een unieke en aromatische witte Rioja. De Viura-druiven ondergaan een korte schilinwerking voor extra diepgang, waarna een zorgvuldige temperatuurgecontroleerde fermentatie zorgt voor een complexe, intense smaakbeleving.",
      en: "A unique and aromatic white Rioja. The Viura grapes get a short skin contact for extra depth, after which a careful temperature-controlled fermentation gives a complex, intense taste experience.",
      es: "Un Rioja blanco único y aromático. Las uvas Viura pasan por una breve maceración con sus pieles para ganar profundidad, y después una cuidadosa fermentación a temperatura controlada aporta una experiencia de sabor compleja e intensa.",
    },
  },
  {
    id: "w4", kind: "wine", color: "white",
    name: "Nius", heading: "Nius — Chardonnay",
    grape: "Chardonnay",
    region: { nl: "Tierra de Castilla, Spanje", en: "Tierra de Castilla, Spain", es: "Tierra de Castilla, España" },
    taste: {
      nl: "Rond en elegant met ananas, citrus en zachte vanille",
      en: "Round and elegant with pineapple, citrus and soft vanilla",
      es: "Redondo y elegante, con piña, cítricos y vainilla suave",
    },
    story: {
      nl: "Afkomstig van hooggelegen wijngaarden op 750 meter hoogte. Na een vroege ochtendoogst en koude inweking gist de wijn op roestvrij staal, waarna hij een rijping van 3 maanden op vaten van Amerikaans eikenhout krijgt voor subtiele complexiteit.",
      en: "From high vineyards at 750 metres altitude. After an early morning harvest and a cold soak the wine ferments in stainless steel, then ages for 3 months in American oak barrels for subtle complexity.",
      es: "Procede de viñedos de altura, a 750 metros. Tras una vendimia temprana por la mañana y una maceración en frío, el vino fermenta en acero inoxidable y después reposa 3 meses en barricas de roble americano para una complejidad sutil.",
    },
  },
  {
    id: "w5", kind: "wine", color: "red",
    name: "Impío", heading: "Impío — Tempranillo",
    grape: "Tempranillo",
    region: { nl: "Jumilla, Spanje", en: "Jumilla, Spain", es: "Jumilla, España" },
    taste: {
      nl: "Soepel en fruitig met kersen, aardbeien en lichte kruidigheid",
      en: "Smooth and fruity with cherries, strawberries and light spice",
      es: "Suave y afrutado, con cerezas, fresas y un ligero toque especiado",
    },
    story: {
      nl: "Een zeer toegankelijke en verrassend lichte rode wijn. Dankzij de kalkrijke bodems van Jumilla en een milde houtrijping van slechts 4 maanden op nieuw hout behoudt de wijn zijn soepele structuur zonder zwaar te worden.",
      en: "A very approachable and surprisingly light red wine. Thanks to the limestone-rich soils of Jumilla and a mild oak ageing of only 4 months in new wood, the wine keeps its smooth structure without becoming heavy.",
      es: "Un vino tinto muy accesible y sorprendentemente ligero. Gracias a los suelos calizos de Jumilla y a una suave crianza de solo 4 meses en madera nueva, el vino conserva su estructura suave sin volverse pesado.",
    },
  },
  {
    id: "w6", kind: "wine", color: "red",
    name: "Labarranca", heading: "Labarranca — Crianza",
    grape: "Tempranillo",
    region: { nl: "Rioja Alavesa, Spanje", en: "Rioja Alavesa, Spain", es: "Rioja Alavesa, España" },
    taste: {
      nl: "Vol en krachtig met rijp rood fruit, peper en vanille",
      en: "Full and powerful with ripe red fruit, pepper and vanilla",
      es: "Lleno y potente, con fruta roja madura, pimienta y vainilla",
    },
    story: {
      nl: "Gemaakt door een traditioneel collectief van lokale boeren in Rioja Alavesa. Deze klassieke Crianza rijpt eerst 12 maanden in vaten van Amerikaans eikenhout en rust vervolgens nog eens 8 maanden in de kelders voor een zijdezachte structuur.",
      en: "Made by a traditional collective of local farmers in Rioja Alavesa. This classic Crianza first ages 12 months in American oak barrels and then rests another 8 months in the cellars for a silky structure.",
      es: "Elaborado por un colectivo tradicional de agricultores locales de Rioja Alavesa. Este Crianza clásico envejece primero 12 meses en barricas de roble americano y después reposa otros 8 meses en las bodegas para lograr una estructura sedosa.",
    },
  },
  {
    id: "w7", kind: "wine", color: "red",
    name: "Herència Altés", heading: "Herència Altés — Garnatxa Negra",
    grape: "Garnacha Negra",
    region: { nl: "Terra Alta, Catalonië", en: "Terra Alta, Catalonia", es: "Terra Alta, Cataluña" },
    taste: {
      nl: "Fris en omhullend met aalbessen, frambozen en zachte tannines",
      en: "Fresh and enveloping with redcurrants, raspberries and soft tannins",
      es: "Fresco y envolvente, con grosellas, frambuesas y taninos suaves",
    },
    story: {
      nl: "Een biologische wijn van bushrank-wijnstokken op kalkrijke bodems. De druiven worden handmatig geoogst en ondergaan een spontane vergisting met inheemse gisten, gevolgd door een rijping van 4 maanden in grote Oostenrijkse eikenhouten foudres.",
      en: "An organic wine from bush vines on limestone-rich soils. The grapes are harvested by hand and go through a spontaneous fermentation with native yeasts, followed by 4 months of ageing in large Austrian oak foudres.",
      es: "Un vino ecológico de cepas en vaso sobre suelos calizos. Las uvas se vendimian a mano y fermentan de forma espontánea con levaduras autóctonas, y después reposan 4 meses en grandes fudres de roble austriaco.",
    },
  },
  {
    id: "w8", kind: "wine", color: "red",
    name: "Pino Doncel 12 meses", heading: "Pino Doncel 12 meses",
    grape: "70% Monastrell, 30% Syrah",
    region: { nl: "Jumilla, Spanje", en: "Jumilla, Spain", es: "Jumilla, España" },
    taste: {
      nl: "Complex en vol met bramen, zoete kruiden en subtiele toast",
      en: "Complex and full with blackberries, sweet spices and subtle toast",
      es: "Complejo y lleno, con moras, especias dulces y un sutil tostado",
    },
    story: {
      nl: "Een krachtige en zware wijn gemaakt als eerbetoon aan de mediterrane dennenbomen in Jumilla. De Monastrell en Syrah druiven worden apart vergist en rijpen daarna minimaal 12 maanden op Frans en Amerikaans eiken voor maximale diepgang.",
      en: "A powerful and heavy wine made as a tribute to the Mediterranean pine trees of Jumilla. The Monastrell and Syrah grapes are fermented separately and then age for at least 12 months in French and American oak for maximum depth.",
      es: "Un vino potente y con cuerpo, elaborado como homenaje a los pinos mediterráneos de Jumilla. Las uvas Monastrell y Syrah fermentan por separado y después envejecen un mínimo de 12 meses en roble francés y americano para lograr la máxima profundidad.",
    },
  },
  {
    id: "c1", kind: "cheese",
    name: "Monte Enebro", heading: "Monte Enebro",
    milk: { nl: "Gepasteuriseerde geitenmelk", en: "Pasteurised goat's milk", es: "Leche de cabra pasteurizada" },
    region: { nl: "Ávila, Midden-Spanje", en: "Ávila, central Spain", es: "Ávila, centro de España" },
    taste: { nl: "Fris, met een pittige korst", en: "Fresh, with a piquant rind", es: "Fresco, con una corteza picante" },
    story: {
      nl: "Geitenkaas van kaasmaker Rafael Báez. De kaas wordt bedekt met as en blauwschimmel, wat de korst een pittige smaak geeft.",
      en: "Goat's cheese by cheesemaker Rafael Báez. The cheese is covered with ash and blue mould, which gives the rind a piquant taste.",
      es: "Queso de cabra del quesero Rafael Báez. El queso se cubre con ceniza y moho azul, lo que da a la corteza un sabor picante.",
    },
  },
  {
    id: "c2", kind: "cheese",
    name: "Queso Vino y Flores", heading: "Queso Vino y Flores",
    milk: { nl: "Rauwe schapenmelk", en: "Raw sheep's milk", es: "Leche cruda de oveja" },
    region: { nl: "Toledo, Midden-Spanje", en: "Toledo, central Spain", es: "Toledo, centro de España" },
    taste: { nl: "Fruitig en bloemig", en: "Fruity and floral", es: "Afrutado y floral" },
    story: {
      nl: "Manchego die rijpt in vaten gevuld met Rioja-wijn. Daarna wordt de kaas ingelegd in gedroogde bloemen uit de weides waar de schapen grazen.",
      en: "Manchego that ripens in barrels filled with Rioja wine. Then the cheese is laid in dried flowers from the meadows where the sheep graze.",
      es: "Manchego que madura en barricas llenas de vino de Rioja. Después, el queso se cubre con flores secas de los prados donde pastan las ovejas.",
    },
  },
  {
    id: "c3", kind: "cheese",
    name: "Cabra El Esprimijo", heading: "Cabra El Esprimijo",
    milk: { nl: "Rauwe geitenmelk", en: "Raw goat's milk", es: "Leche cruda de cabra" },
    region: "Badajoz, Extremadura",
    taste: { nl: "Aromatisch, met een licht zoetje", en: "Aromatic, with a light sweetness", es: "Aromático, con un ligero dulzor" },
    story: {
      nl: "Halfharde kaas van geiten die grazen in Badajoz, vlak bij de Portugese grens. Door de hitte is hun melk extra geconcentreerd.",
      en: "Semi-hard cheese from goats that graze in Badajoz, close to the Portuguese border. Because of the heat their milk is extra concentrated.",
      es: "Queso semiduro de cabras que pastan en Badajoz, muy cerca de la frontera con Portugal. Por el calor, su leche está más concentrada.",
    },
  },
  {
    id: "c4", kind: "cheese",
    name: "Bleu des Basques", heading: "Bleu des Basques",
    milk: { nl: "Rauwe schapenmelk", en: "Raw sheep's milk", es: "Leche cruda de oveja" },
    region: { nl: "Macaye, Frans Baskenland", en: "Macaye, French Basque Country", es: "Macaye, País Vasco francés" },
    taste: { nl: "Nootachtig, met een licht zoetje", en: "Nutty, with a light sweetness", es: "Con notas de frutos secos y un ligero dulzor" },
    story: {
      nl: "Blauwaderkaas van kaasmakerij Onetik, die melk verzamelt van herders die hun schapen in de Pyreneeën laten grazen.",
      en: "Blue-veined cheese from the Onetik dairy, which collects milk from shepherds who let their sheep graze in the Pyrenees.",
      es: "Queso azul de la quesería Onetik, que recoge leche de pastores cuyas ovejas pastan en los Pirineos.",
    },
  },
];

/** The text of a field in a language; Dutch when a translation is missing. */
export const text = (value, lang = "nl") => (value == null || typeof value === "string" ? value : value[lang] ?? value.nl);
