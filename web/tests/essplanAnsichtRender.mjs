// Der Helfer fuer tests/essplanAnsicht.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert den Wochenplan auf /ernaehrung (components/ernaehrung/Wochenplan.tsx)
// mit einem Meal-Prep-Plan und gibt das HTML als JSON aus. Laeuft unter tsx,
// weil die Komponente JSX ist und "@/"-Pfade nutzt (Muster:
// tests/probezeitBalkenRender.mjs). Das Formular (EssplanAngaben.tsx) nicht:
// es zieht ueber die Server-Aktion die ganze Serverkette nach.

process.env.APP_URL ??= "https://sniixx.com";

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: Wochenplan } = await import("../components/ernaehrung/Wochenplan.tsx");
const { planZeitraum } = await import("../lib/essplan.ts");

const START = "2026-12-07";
const tage = planZeitraum(START);
const mahlzeit = (art, gericht, zubereitung) => ({ art, gericht, portion: "1 Portion", proteinG: 30, zeitpunkt: null, ...(zubereitung ? { zubereitung } : {}) });
const plan = {
  id: "p",
  start: START,
  inhalt: {
    tage: tage.map((datum, i) => ({
      datum,
      fokus: "Normal essen.",
      mahlzeiten: [
        mahlzeit("fruehstueck", "Overnight Oats mit Beeren", "ohne_kochen"),
        mahlzeit("mittag", i === 0 ? "Vollkornbrot mit Hüttenkäse" : "Linsencurry mit Reis", i === 0 ? "ohne_kochen" : "vorgekocht"),
        mahlzeit("abend", "Linsencurry mit Reis", "kochen"),
        // Ein Plan von vor dem 09.12.2026 hat keine Zubereitung.
        mahlzeit("snack", "Banane"),
      ],
      ...(i === 0 ? { vorkochen: "Linsencurry, 3 Portionen: heute Abend, Di- und Mi-Mittag" } : {}),
    })),
    einkaufsliste: [{ kategorie: "Vorrat", artikel: [{ name: "Reis", menge: "1 kg" }] }],
    tipps: [],
  },
  grundlage: { proteinZielG: 130, proteinHerkunft: "Test", tage: tage.map((datum) => ({ datum, training: "Ruhetag", kcal: 2400, trinkenMinMl: 2000, trinkenMaxMl: 2500 })), fehlend: [] },
  erstelltAm: new Date("2026-12-07T08:00:00Z"),
};

process.stdout.write(
  JSON.stringify({
    wochenplan: renderToStaticMarkup(createElement(Wochenplan, { plan, heute: START })),
  }),
);
