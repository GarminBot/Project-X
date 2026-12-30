// Der Wochen-Ernaehrungsplan — die reinen Teile (lib/essplan.ts).
//
// Der wichtigste Block ist die Stichwortpruefung gegen Ernaehrungsform und
// Allergien. Sie muss ZWEI Dinge koennen, und die Faelle sind so gewaehlt,
// dass eine naive Fassung an ihnen scheitert:
//   - Verstoesse in Zusammensetzungen finden ("Pouletbrust", "Freilandeier",
//     "Rahmsauce") — ein reiner Wortvergleich uebersieht sie.
//   - NICHT anschlagen, wo das Wort nur so aussieht ("Hafermilch",
//     "Buchweizen", "Eierschwaemmli", "Butternusskuerbis", "Honigmelone") —
//     ein reiner Teilstring-Vergleich meldet sie alle. Jeder Fehlalarm kostet
//     einen zweiten Modellaufruf und kann einen korrekten Plan scheitern lassen.
import { test } from "node:test";
import assert from "node:assert/strict";

const m = await import("../lib/essplan.ts");

const hart = (text, v) => m.verstoesseImText(text, v).filter((x) => x.art === "hart");
const weich = (text, v) => m.verstoesseImText(text, v).filter((x) => x.art === "weich");
const sauber = (texte, v) => {
  for (const t of texte) assert.deepEqual(hart(t, v), [], `Fehlalarm bei «${t}» (${JSON.stringify(v)})`);
};
const verstoss = (texte, v, regel) => {
  for (const t of texte) {
    const r = hart(t, v);
    assert.ok(r.length > 0, `«${t}» haette gegen ${regel} verstossen muessen (${JSON.stringify(v)})`);
    if (regel) assert.ok(r.some((x) => x.regel === regel), `«${t}»: erwartet ${regel}, bekam ${r.map((x) => x.regel).join(", ")}`);
  }
};

test("Angaben: nur, was es gibt — Allergien in fester Reihenfolge, Freitext gekuerzt", () => {
  const v = m.bereinigeVorlieben({
    form: "vegetarian",
    allergien: ["sesam", "nuesse", "katzen", "nuesse", 3],
    abneigungen: "  Pilze  ",
    budget: "teuer",
    kochzeit: "30",
    allergienText: "x".repeat(500),
  });
  assert.equal(v.form, undefined, "englische Form darf nicht durchrutschen");
  assert.deepEqual(v.allergien, ["nuesse", "sesam"]);
  assert.equal(v.abneigungen, "Pilze");
  assert.equal(v.budget, undefined);
  assert.equal(v.kochzeit, "30");
  assert.equal(v.allergienText.length, m.MAX_ALLERGIEN_TEXT);

  const neu = m.mergeVorlieben({ form: "vegan", budget: "knapp" }, { budget: "mittel" });
  assert.deepEqual(neu, { form: "vegan", budget: "mittel" }, "ein Teil ersetzt nur, was er nennt");
  assert.equal(m.hatVorlieben({}), false);
  assert.equal(m.hatVorlieben({ allergien: [] }), false);
  assert.equal(m.hatVorlieben({ kochzeit: "15" }), true);
});

test("Versandtag: Wochentag, 'aus' oder nichts", () => {
  assert.equal(m.leseVersandtag("Mo"), "Mo");
  assert.equal(m.leseVersandtag("aus"), "aus");
  assert.equal(m.leseVersandtag("Montag"), null);
  assert.equal(m.leseVersandtag(null), null);
});

test("Datum: sieben Tage ab dem Starttag, auch ueber die Zeitumstellung", () => {
  assert.equal(m.wochentagVon("2026-09-28"), "Mo");
  assert.equal(m.wochentagVon("2026-10-04"), "So");
  assert.equal(m.zeitraumText("2026-09-28"), "Mo 28.09.–So 04.10.");
  // 25.10.2026: Ende der Sommerzeit in der Schweiz.
  assert.deepEqual(m.planZeitraum("2026-10-22"), [
    "2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25", "2026-10-26", "2026-10-27", "2026-10-28",
  ]);
  assert.equal(m.planGiltAm("2026-09-28", "2026-10-04"), true);
  assert.equal(m.planGiltAm("2026-09-28", "2026-10-05"), false, "Tag 8 gehoert nicht mehr dazu");
  assert.equal(m.planGiltAm("2026-09-28", "2026-09-27"), false);
});

test("Faelligkeit: am eigenen Tag, zwischen 8 und 20 Uhr, einmal — und hoechstens zwei Versuche", () => {
  const basis = {
    versandtag: "Mo",
    coachIntroCompleted: true,
    heute: "2026-09-28",
    stunde: 9,
    jetztMs: Date.parse("2026-09-28T07:00:00Z"),
    planVorhanden: false,
    spur: null,
  };
  assert.deepEqual(m.essplanFaellig(basis), { faellig: true, versuch: 1 });
  assert.equal(m.essplanFaellig({ ...basis, heute: "2026-09-29" }).faellig, false, "Dienstag ist nicht Montag");
  assert.equal(m.essplanFaellig({ ...basis, stunde: 7 }).faellig, false, "vor 8 Uhr");
  assert.equal(m.essplanFaellig({ ...basis, stunde: 8 }).faellig, true, "ab 8 Uhr");
  assert.equal(m.essplanFaellig({ ...basis, stunde: 20 }).faellig, false, "ab 20 Uhr nicht mehr");
  assert.equal(m.essplanFaellig({ ...basis, planVorhanden: true }).faellig, false);
  assert.equal(m.essplanFaellig({ ...basis, versandtag: "aus" }).faellig, false);
  assert.equal(m.essplanFaellig({ ...basis, versandtag: null }).faellig, false);
  assert.equal(m.essplanFaellig({ ...basis, coachIntroCompleted: false }).faellig, false);

  // Ein gescheiterter Versuch von heute: der zweite erst nach einer Stunde.
  const spur = { status: "fehler", start: "2026-09-28", versuche: 1, at: "2026-09-28T06:30:00Z" };
  assert.equal(m.essplanFaellig({ ...basis, spur }).faellig, false, "30 Minuten nach dem ersten Versuch");
  assert.deepEqual(m.essplanFaellig({ ...basis, spur, jetztMs: Date.parse("2026-09-28T07:31:00Z") }), { faellig: true, versuch: 2 });
  assert.equal(
    m.essplanFaellig({ ...basis, spur: { ...spur, versuche: 2 }, jetztMs: Date.parse("2026-09-28T12:00:00Z") }).faellig,
    false,
    "nach zwei Fehlschlaegen ist fuer heute Schluss",
  );
  // Ein Fehlschlag von letzter Woche zaehlt nicht.
  assert.deepEqual(m.essplanFaellig({ ...basis, spur: { ...spur, start: "2026-09-21", versuche: 2 } }), { faellig: true, versuch: 1 });
});

test("Angebot: nur an Unentschiedene, die vor dem Start eingerichtet waren — ab dem 24.09., 9 bis 20 Uhr", () => {
  const basis = {
    versandtag: null,
    coachIntroCompleted: true,
    setupCompletedAt: new Date("2026-09-01T10:00:00Z"),
    heute: "2026-09-24",
    stunde: 10,
    spur: null,
  };
  assert.equal(m.angebotFaellig(basis).faellig, true);
  assert.equal(m.angebotFaellig({ ...basis, setupCompletedAt: null }).faellig, true, "Altkonten ohne Datum (Chat-Kennenlernen)");
  assert.equal(m.angebotFaellig({ ...basis, heute: "2026-09-23" }).faellig, false, "erst morgen");
  assert.equal(m.angebotFaellig({ ...basis, stunde: 8 }).faellig, false);
  assert.equal(m.angebotFaellig({ ...basis, stunde: 20 }).faellig, false);
  assert.equal(m.angebotFaellig({ ...basis, versandtag: "Mo" }).faellig, false);
  assert.equal(m.angebotFaellig({ ...basis, versandtag: "aus" }).faellig, false);
  assert.equal(m.angebotFaellig({ ...basis, coachIntroCompleted: false }).faellig, false);
  assert.equal(m.angebotFaellig({ ...basis, spur: { angebotAm: "2026-09-24" } }).faellig, false, "nur einmal");
  assert.equal(
    m.angebotFaellig({ ...basis, setupCompletedAt: new Date("2026-09-24T06:00:00Z") }).faellig,
    false,
    "wer nach dem Start eingerichtet ist, hat die Frage gesehen",
  );
  assert.equal(m.angebotFaellig({ ...basis, setupCompletedAt: new Date("2026-09-23T21:59:00Z") }).faellig, true, "23.09. 23:59 Zuerich zaehlt noch als vorher");
});

test("vegetarisch: Fleisch und Fisch in Zusammensetzungen — aber Eier, Pilze und Pflanzenersatz sind erlaubt", () => {
  const v = { form: "vegetarisch" };
  verstoss(["Pouletbrust mit Reis", "Rindsgeschnetzeltes", "Hackfleischsauce", "Lammkotelett", "Bratwurst", "Thonsalat", "Räucherlachs", "Crevetten-Curry"], v);
  sauber(
    [
      "Rührei aus 2 Hühnereiern",
      "Planted Chicken mit Gemüse",
      "Tofu-Wurst",
      "vegane Bratwurst",
      "Muschelnudeln mit Tomatensauce",
      "Austernpilze aus dem Ofen",
      "Mango (Fruchtfleisch)",
      "Flammkuchen mit Zwiebeln",
      "Studentenfutter",
    ],
    v,
  );
});

test("pescetarisch: Fisch ja, Fleisch nein", () => {
  const v = { form: "pescetarisch" };
  sauber(["Lachsfilet mit Kartoffeln", "Thon aus der Dose", "Crevetten"], v);
  verstoss(["Pouletbrust", "Rohschinken"], v, "Fleisch");
});

test("vegan: alles Tierische — Pflanzenmilch, Nussbutter, Honigmelone und Butternuss bleiben erlaubt", () => {
  const v = { form: "vegan" };
  verstoss(["Honig", "Butterbrot", "Parmesan", "Emmentaler", "Rührei", "Freilandeier", "Magerquark", "Milchreis", "Fetakäse", "Ghee"], v);
  sauber(
    [
      "Hafermilch",
      "Sojajoghurt",
      "Kokosjoghurt",
      "Soja-Joghurt",
      "Erdnussbutter",
      "Butternusskürbis",
      "Honigmelone",
      "vegane Mayo",
      "veganer Käse",
      "Cashewkäse",
      "Pasta ohne Käse",
      "Kichererbsen-Curry mit Kokosmilch",
    ],
    v,
  );
});

test("Ei-Allergie: Eier in jeder Form — aber Eierschwaemmli, Eiweiss, Brei, Salbei und 'zwei' sind keine", () => {
  const v = { allergien: ["ei"] };
  verstoss(["2 Eier", "ein Ei", "Eiernudeln", "Freilandeier", "Spätzli", "Rührei", "Mayonnaise", "Spaghetti Carbonara", "Zopf"], v, "Ei");
  sauber(["Eierschwämmli-Risotto", "Eiweissreiche Linsen", "Haferbrei", "Salbeibutter", "zwei Scheiben Brot", "Gemüse-Allerlei", "Eisbergsalat", "Eiersatz"], v);
});

test("Laktose: Milch, Joghurt, Rahm — Hartkaese und laktosefreie Varianten sind in Ordnung", () => {
  const v = { allergien: ["laktose"] };
  verstoss(["Joghurt nature", "Rahmsauce", "Buttermilch", "Milchreis", "Mozzarella", "Crème fraîche", "Hüttenkäse", "Skyr"], v, "Laktose");
  sauber(["Parmesan", "Emmentaler", "Gruyère", "laktosefreier Joghurt", "laktosefreie Milch", "Hafermilch", "Kokosrahm", "Chiapudding mit Hafermilch", "Butternusskürbis"], v);
});

test("Gluten: Weizen, Dinkel, Hafer, Brot, Pasta — Buchweizen, Reisnudeln, glutenfreie Varianten und Brotaufstrich nicht", () => {
  const v = { allergien: ["gluten"] };
  verstoss(["Haferflocken", "Vollkornbrot", "Dinkelnudeln", "Couscous", "Vollkornwrap", "Paniermehl", "Birchermüesli", "Müesli", "Müsli", "Pizza", "Sojasauce"], v, "Gluten");
  sauber(
    [
      "Buchweizen",
      "Buchweizenmehl",
      "Reisnudeln",
      "Linsenpasta",
      "Kichererbsenmehl",
      "glutenfreie Haferflocken",
      "glutenfreies Brot",
      "Brotaufstrich aus Linsen",
      "getoastete Kürbiskerne",
      "Pastinaken",
      "Tomatenpaste",
      "Tortilla-Chips",
      "Maistortilla",
      "Reiswaffeln",
      "Zucchinispaghetti",
    ],
    v,
  );
});

test("Nuesse: Baumnuesse, Mandeln, Pesto — Muskat, Kokos, Butternuss und Erdnuesse gehoeren nicht dazu", () => {
  const v = { allergien: ["nuesse"] };
  verstoss(["Haselnüsse", "Baumnüsse", "Mandelmilch", "Cashewkerne", "Pesto", "Studentenfutter", "Pistazien"], v, "Nüsse");
  sauber(["Muskatnuss", "Kokosnuss", "Butternusskürbis", "Erdnüsse", "nussfreies Pesto", "Kokosflocken"], v);
  sauber(["Sag in der Kantine, dass du eine Nussallergie hast", "Für Nussallergiker geeignet"], v);
  assert.equal(hart("Trotz Nussallergie: Baumnüsse zum Müesli", v).length, 1, "die Nuss daneben zaehlt weiter");
  // Die Erdnuss hat ihre eigene Regel.
  verstoss(["Erdnussbutter", "Satay-Sauce"], { allergien: ["erdnuesse"] }, "Erdnüsse");
});

test("Sesam, Soja, Fisch, Meeresfruechte", () => {
  verstoss(["Hummus", "Tahini", "Sesamöl"], { allergien: ["sesam"] }, "Sesam");
  verstoss(["Tofu", "Edamame", "Sojasauce", "Misosuppe"], { allergien: ["soja"] }, "Soja");
  verstoss(["Thon", "Egli-Filet", "Fischstäbchen"], { allergien: ["fisch"] }, "Fisch");
  verstoss(["Crevetten", "Miesmuscheln", "Calamari"], { allergien: ["meeresfruechte"] }, "Meeresfrüchte");
  sauber(["Muschelnudeln", "Austernpilze"], { allergien: ["meeresfruechte"] });
});

// Seit dem 26.10.2026 kommen jede Woche andere Kuechen dazu
// (lib/essplanVielfalt.ts) — und mit ihnen Gerichte, deren Name die Zutat
// nicht nennt. Zwei Arten:
//   - HART, was es praktisch nur mit der Zutat gibt (Tagliatelle, Naan,
//     Paneer, Saltimbocca) — wie bisher "Spaghetti".
//   - WEICH (Verdacht), was es auch angepasst gibt (Bolognese, Burrito,
//     Tzatziki): das Modell schreibt den Hinweis oft HINTER das Gericht
//     ("Bolognese mit Linsen"), und hart geprueft gaebe es dann keinen Plan
//     (zwei Pruefer, 26.10.2026).
// Gegen alle 21 Plaene der Produktion (mit den echten Angaben) loesten die
// neuen Muster keinen einzigen harten Befund aus.
const verdacht = (texte, v, regel) => {
  for (const t of texte) {
    assert.deepEqual(hart(t, v), [], `«${t}» ist kein harter Befund (${JSON.stringify(v)})`);
    const w = weich(t, v);
    assert.ok(w.length > 0, `«${t}» haette einen Verdacht geben muessen (${JSON.stringify(v)})`);
    if (regel) assert.ok(w.some((x) => regel.test(x.regel)), `«${t}»: erwartet ${regel}, bekam ${w.map((x) => x.regel).join(" | ")}`);
  }
};
const ganzSauber = (texte, v) => {
  for (const t of texte) assert.deepEqual(m.verstoesseImText(t, v), [], `weder hart noch Verdacht bei «${t}» (${JSON.stringify(v)})`);
};

test("Gerichte, deren Name die Zutat nicht nennt: Fleisch — hart nur, was es nur mit Fleisch gibt", () => {
  const v = { form: "vegetarisch" };
  verstoss(["Saltimbocca", "Ossobuco", "Cevapcici", "Peking-Ente", "Pulled Pork"], v, "Fleisch");
  verdacht(
    ["Spaghetti Bolognese", "Chili con Carne", "Hamburger", "Cheeseburger", "Burger", "Döner", "Gyros-Teller", "Souvlaki", "Zürcher Geschnetzeltes", "Gschnetzlets mit Rösti", "Zürcher Gschnätzlets", "Cordon bleu", "Capuns", "Spaghetti Carbonara", "Bolognese mit Linsen"],
    v,
    /klingt nach Fleisch/,
  );
  ganzSauber(
    ["Linsen-Bolognese", "Gemüse-Bolognese", "Kürbis-Bolognese", "vegetarische Bolognese", "Chili sin Carne", "Veggie Burger", "Randenburger", "Halloumi-Burger", "Portobello-Burger", "Burgerbrötchen", "Pilzgeschnetzeltes", "Champignon-Geschnetzeltes", "Soja-Geschnetzeltes", "Halloumi-Souvlaki", "Zucchetti-Carbonara", "Falafel-Döner", "Gyros-Gewürz", "Käsefondue mit Freiburger Vacherin", "Salzburger Nockerl", "Beefsteaktomaten"],
    v,
  );
});

test("Gerichte, deren Name die Zutat nicht nennt: 'sin' entkraeftet nur als ganzes Wort", () => {
  // Der Pruefer fand es: mit "sin" als Wortanfang ging "sind Poulet" bei einem Vegetarier durch.
  verstoss(["Gute Proteinquellen sind Poulet, Eier und Quark", "Ideal sind Rindfleisch und Reis"], { form: "vegetarisch" }, "Fleisch");
  verstoss(["Sinnvoll: Pouletbrust mit Reis"], { form: "pescetarisch" }, "Fleisch");
});

test("Gerichte, deren Name die Zutat nicht nennt: Gluten — Mais-Tortillas, Bowls und Gewürz nur als Verdacht oder gar nicht", () => {
  const v = { allergien: ["gluten"] };
  verstoss(
    ["Älplermagronen", "Hörnli mit Ghackets", "Tagliatelle", "Rigatoni al forno", "Orzo-Salat", "Udon-Suppe", "Ramen", "Knoblauch-Naan", "Pitabrot", "Pita mit Falafel", "Gyoza", "Panko-Poulet", "paniertes Schnitzel", "Pizokel", "Börek", "Samosas", "Mie-Nudeln"],
    v,
    "Gluten",
  );
  verdacht(["Bohnen-Burrito", "Quesadilla", "Fajitas", "Enchiladas mit Maistortillas", "Burrito Bowl mit Reis", "Frühlingsrollen"], v, /Weizenfladen/);
  ganzSauber(["Burrito-Bowl", "Fajita-Bowl", "Mais-Enchiladas", "Fajita-Gewürz", "Pitaya", "glutenfreie Tagliatelle", "glutenfreie Hörnli", "Reispapier-Frühlingsrollen", "Glasnudeln", "Reisnudeln"], v);
});

test("Gerichte, deren Name die Zutat nicht nennt: Laktose, Ei, Fisch, Nüsse, Erdnüsse, Soja, Sesam", () => {
  verstoss(["Paneer Tikka", "Labneh"], { allergien: ["laktose"] }, "Laktose");
  verdacht(["Gurken-Raita", "Tzatziki", "Zaziki", "Tsatsiki", "Mango-Lassi", "Béchamel", "Tzatziki aus laktosefreiem Joghurt"], { allergien: ["laktose"] }, /klingt nach Milch/);
  ganzSauber(["Soja-Tzatziki", "veganes Tzatziki", "laktosefreie Béchamel", "Hafer-Béchamel"], { allergien: ["laktose"] });
  verstoss(["Paneer"], { form: "vegan" }, "Tierisches");
  verdacht(["Tzatziki", "Béchamel mit Hafermilch"], { form: "vegan" }, /ist es vegan/);
  ganzSauber(["Hafer-Béchamel", "Kokos-Raita"], { form: "vegan" });
  verstoss(["Mie-Nudeln", "Okonomiyaki", "Kaiserschmarrn", "Capuns", "Patatas bravas mit Aioli"], { allergien: ["ei"] }, "Ei");
  verstoss(["Worcestershiresauce", "Misosuppe mit Bonitoflocken", "Bacalhau à Brás"], { allergien: ["fisch"] }, "Fisch");
  verdacht(["Miso-Dashi"], { allergien: ["fisch"] }, /Bonito/);
  ganzSauber(["Misosuppe mit Kombu-Dashi"], { form: "vegetarisch" });
  verstoss(["Baklava"], { allergien: ["nuesse"] }, "Nüsse");
  verdacht(["Gemüse-Korma"], { allergien: ["nuesse"] }, /Cashews/);
  ganzSauber(["nussfreies Korma", "Nüsslisalat mit Ei", "Nüsslisalat"], { allergien: ["nuesse"] });
  verstoss(["Gado-Gado", "Gado Gado"], { allergien: ["erdnuesse"] }, "Erdnüsse");
  verstoss(["Hoisin-Sauce", "Ponzu", "Natto"], { allergien: ["soja"] }, "Soja");
  verstoss(["Baba Ganoush", "Baba Ghanoush", "Baba Ganousch", "Baba Ghanouj", "Za'atar-Brot", "Zaatar", "Zatar-Brot", "Furikake"], { allergien: ["sesam"] }, "Sesam");
  sauber(["Katar-Reis", "Ananas"], { allergien: ["sesam"] });
});

test("Ohne Angaben prueft nichts — 'alles' auch nicht", () => {
  assert.deepEqual(m.verstoesseImText("Pouletbrust mit Parmesan", null), []);
  assert.deepEqual(m.verstoesseImText("Pouletbrust mit Parmesan", { form: "alles" }), []);
});

test("Abneigungen: Stichworte aus kurzen Listen, weich — Oel und ganze Saetze loesen nichts aus", () => {
  assert.deepEqual(m.abneigungsStichworte("Pilze, Oliven und Rosenkohl"), ["pilz", "oliv", "rosenkohl"]);
  assert.deepEqual(m.abneigungsStichworte("Ich mag keine Pilze"), ["pilz"]);
  assert.deepEqual(m.abneigungsStichworte("ich esse ungern spät am Abend etwas Schweres"), [], "ein Satz ist keine Liste");
  const v = { abneigungen: "Pilze, Oliven" };
  assert.equal(weich("Pilzrisotto", v).length, 1);
  assert.equal(weich("Steinpilze", v).length, 1);
  assert.deepEqual(weich("Olivenöl", v), [], "Olivenoel ist keine Olive");
  assert.deepEqual(hart("Pilzrisotto", v), [], "Abneigungen sind weich, nie hart");
});

const zeitraum = m.planZeitraum("2026-09-28");
function entwurf(anpassen = (t) => t) {
  return {
    tage: zeitraum.map((datum) =>
      anpassen({
        datum,
        fokus: "Locker, normale Portionen.",
        mahlzeiten: [
          { art: "abend", gericht: "Linsencurry mit Reis", portion: "80 g Linsen, 90 g Reis", proteinG: 28, zeitpunkt: null },
          { art: "snack", gericht: "Banane", portion: "1 Stück", proteinG: 1, zeitpunkt: "vor dem Training" },
          { art: "fruehstueck", gericht: "Overnight Oats", portion: "80 g Haferflocken, 200 g Skyr", proteinG: 30, zeitpunkt: null },
          { art: "mittag", gericht: "Reste vom Vorabend", portion: "1 Portion", proteinG: 25, zeitpunkt: null },
        ],
      }),
    ),
    einkaufsliste: [{ kategorie: "Vorrat", artikel: [{ name: "Linsen", menge: "560 g" }, { name: "", menge: "1" }] }],
    tipps: ["Sonntag Reis vorkochen.", "", "a", "b", "c"],
  };
}

test("Entwurf lesen: sieben Tage per Datum, Mahlzeiten sortiert, Leeres weg", () => {
  const r = m.leseEntwurf(entwurf(), zeitraum);
  assert.ok(r.ok, JSON.stringify(r.fehler));
  assert.equal(r.inhalt.tage.length, 7);
  assert.deepEqual(r.inhalt.tage[0].mahlzeiten.map((x) => x.art), ["fruehstueck", "mittag", "abend", "snack"]);
  assert.equal(r.inhalt.einkaufsliste[0].artikel.length, 1, "Artikel ohne Namen fallen weg");
  assert.equal(r.inhalt.tipps.length, 4, "leere Tipps weg, hoechstens vier");
});

test("Entwurf lesen: ß wird ss, und ein Zeitpunkt, der nur die Mahlzeit wiederholt, faellt weg", () => {
  const roh = entwurf((t) => ({
    ...t,
    mahlzeiten: t.mahlzeiten.map((x) =>
      x.art === "fruehstueck"
        ? { ...x, zeitpunkt: "Morgen" }
        : x.art === "abend"
          ? { ...x, gericht: "Nudeln mit Rahm-Zitronen-Soße", zeitpunkt: "Abend" }
          : x.art === "mittag"
            ? { ...x, zeitpunkt: "ca. 12:00, 3 h vor dem Lauf" }
            : x,
    ),
  }));
  const r = m.leseEntwurf(roh, zeitraum);
  assert.ok(r.ok);
  const [f, mi, ab, sn] = r.inhalt.tage[0].mahlzeiten;
  assert.equal(f.zeitpunkt, null, "'Morgen' beim Fruehstueck sagt nichts");
  assert.equal(ab.zeitpunkt, null);
  assert.equal(ab.gericht, "Nudeln mit Rahm-Zitronen-Sosse");
  assert.equal(mi.zeitpunkt, "ca. 12:00, 3 h vor dem Lauf", "was etwas sagt, bleibt");
  assert.equal(sn.zeitpunkt, "vor dem Training");
});

// 28.12.2026: in 27 von 69 Plaenen endete mindestens ein Text mitten im Wort oder in einer offenen Klammer.
test("Entwurf lesen: zu lange Texte enden sauber, und die Allergie-Pruefung liest sie ganz", () => {
  const lang = "Hirse mit Lauch und Fenchel doppelt kochen, ".repeat(6);
  const roh = entwurf((t) => ({
    ...t,
    fokus: `${lang}dann ruhen.`,
    vorkochen: `Griessbrei für zwei Tage ansetzen (Milch, Zimt). ${lang}fertig.`,
    // Die Erdnuss steht in jedem Feld ganz hinten, je Mahlzeit in einem anderen.
    mahlzeiten: t.mahlzeiten.map((x) => ({
      ...x,
      ...(x.art === "abend" ? { gericht: `Hirsepfanne mit Lauch, ${"Fenchel, ".repeat(13)}gerösteten Erdnüssen und Kräutern`, zeitpunkt: "Abends — die Pfanne gleich doppelt kochen für morgen Mittag und Abend" } : {}),
      ...(x.art === "mittag" ? { portion: `${lang}2 EL Erdnussmus` } : {}),
      ...(x.art === "snack" ? { fuerAlle: `${lang}80 g Erdnüsse` } : {}),
    })),
  }));
  roh.tipps = [`${lang}Erdnüsse separat aufbewahren.`];
  roh.einkaufsliste[0].artikel[0].name = `Hirse, ${"Lauch, ".repeat(11)}Erdnüsse`;
  const r = m.leseEntwurf(roh, zeitraum, 2);
  assert.ok(r.ok, JSON.stringify(r.fehler));
  const tag = r.inhalt.tage[0];
  const [, mittag, abend, snack] = tag.mahlzeiten;
  for (const [t, max] of [[tag.fokus, 220], [tag.vorkochen, 240], [abend.gericht, 140], [mittag.portion, 240], [snack.fuerAlle, 240], [r.inhalt.tipps[0], 240], [r.inhalt.einkaufsliste[0].artikel[0].name, 80]]) {
    assert.ok(t.length <= max && t.length > max * 0.6, `${t.length} von ${max}: ${t}`);
    assert.match(t, /(?:kochen|Fenchel|Lauch)\.?$/, t);
  }
  assert.equal(abend.zeitpunkt, null, "vom Zeitpunkt bliebe «Abends», und das sagt nichts");

  const hart = (inhalt) => m.verstoesse(inhalt, { allergien: ["erdnuesse"] }).filter((x) => x.art === "hart").map((x) => x.wo);
  assert.deepEqual(hart(r.inhalt), [], "im gekuerzten Plan steht die Erdnuss nicht mehr");
  const ganz = hart(m.leseEntwurf(roh, zeitraum, 2, true).inhalt);
  for (const wo of ["Mo 28.09. Abend", "Mo 28.09. Mittag", "Mo 28.09. Snack", "Einkaufsliste", "Tipps"]) assert.ok(ganz.includes(wo), `${wo} fehlt in ${ganz.join(", ")}`);
});

test("Entwurf lesen: fehlender Tag, fehlende Hauptmahlzeit, fehlende Einkaufsliste", () => {
  const ohneTag = entwurf();
  ohneTag.tage = ohneTag.tage.filter((t) => t.datum !== "2026-10-01");
  const r1 = m.leseEntwurf(ohneTag, zeitraum);
  assert.equal(r1.ok, false);
  assert.ok(r1.fehler.some((f) => f.includes("Do 01.10.")));

  // Ein Tag mit falschem Datum ist ein fehlender Tag — nicht still der naechste.
  const verrutscht = entwurf((t) => (t.datum === "2026-09-30" ? { ...t, datum: "2026-10-30" } : t));
  assert.equal(m.leseEntwurf(verrutscht, zeitraum).ok, false);

  const ohneMittag = entwurf((t) => ({ ...t, mahlzeiten: t.mahlzeiten.filter((x) => x.art !== "mittag") }));
  const r2 = m.leseEntwurf(ohneMittag, zeitraum);
  assert.equal(r2.ok, false);
  assert.ok(r2.fehler.some((f) => f.includes("Mittag fehlt")));

  const ohneListe = { ...entwurf(), einkaufsliste: [] };
  assert.equal(m.leseEntwurf(ohneListe, zeitraum).ok, false);
});

test("Pruefung am ganzen Entwurf: Mahlzeit, Einkaufsliste und Tipps zaehlen", () => {
  const r = m.leseEntwurf(entwurf(), zeitraum);
  assert.ok(r.ok);
  const v = m.verstoesse(r.inhalt, { form: "vegan" });
  assert.ok(v.some((x) => x.wort === "skyr" && x.wo.startsWith("Mo 28.09.")), "Skyr im Fruehstueck ist nicht vegan");
  assert.ok(v.every((x) => x.art === "hart"));
  const tipp = { ...r.inhalt, tage: [], einkaufsliste: [], tipps: ["Am Sonntag Pouletbrust vorkochen."] };
  assert.equal(m.verstoesse(tipp, { form: "vegetarisch" })[0]?.wo, "Tipps");
});

const grundlage = {
  proteinZielG: 130,
  proteinHerkunft: "aus deinen Ernährungszielen",
  tage: zeitraum.map((datum, i) => ({ datum, training: i === 5 ? "Longrun 120 Min." : "Ruhetag", kcal: 2600 + i * 10, trinkenMinMl: 2400, trinkenMaxMl: i === 5 ? 3600 : 2800 })),
  fehlend: [],
};

test("Anfrage: Tage mit Training, Energie und Trinken, die Angaben — und beim zweiten Versuch die Befunde", () => {
  const text = m.baueAnfrage({
    start: "2026-09-28",
    grundlage,
    vorlieben: { form: "vegetarisch", allergien: ["nuesse"], abneigungen: "Pilze", budget: "knapp", kochzeit: "15" },
    anweisung: "mehr Meal Prep",
    nachbessern: ["Pilzrisotto (mag nicht: pilz)"],
  });
  assert.match(text, /Plan für Mo 28\.09\.–So 04\.10\./);
  assert.match(text, /Sa 03\.10\. \(2026-10-03\): Training: Longrun 120 Min\. · Energiebedarf ~2'650 kcal \(gerechnet\) · Trinken 2\.4–3\.6 l/);
  assert.match(text, /Proteinziel: 130 g pro Tag/);
  assert.match(text, /Ernährungsform: Vegetarisch/);
  assert.match(text, /Allergien\/Unverträglichkeiten: Nüsse/);
  assert.match(text, /<wunsch>\nmehr Meal Prep/);
  assert.match(text, /<nachbessern>[\s\S]*Pilzrisotto/);

  const ohne = m.baueAnfrage({ start: "2026-09-28", grundlage, vorlieben: null });
  assert.match(ohne, /Keine Angaben zu Ernährungsform/);
  assert.doesNotMatch(ohne, /<wunsch>|<nachbessern>/);
});

test("Kurznachricht: der heutige Tag, Proteinziel, Link — und die Rueckfrage, wenn Angaben fehlen", () => {
  const inhalt = m.leseEntwurf(entwurf(), zeitraum).inhalt;
  const plan = { start: "2026-09-28", inhalt, grundlage, erstelltAm: new Date() };
  const text = m.kurznachricht({ plan, heute: "2026-09-28", ohneAngaben: false });
  assert.match(text, /\*\*Dein Ernährungsplan für Mo 28\.09\.–So 04\.10\. steht\.\*\*/);
  assert.match(text, /Proteinziel 130 g pro Tag · trinken 2\.4–3\.6 l je nach Training\./);
  assert.match(text, /Heute: Overnight Oats · Reste vom Vorabend · Linsencurry mit Reis · Snack: Banane\./);
  // Seit dem 25.09.2026 ein Verweis (in Telegram ein Knopf), keine Adresse im
  // Text — seit dem 28.09. gefolgt von den zwei PDFs als Knoepfe.
  assert.match(
    text,
    /\[\[link: Ganzer Essplan \| \/ernaehrung#wochenplan\]\]\n\[\[pdfknopf: einkaufsliste 2026-09-28\]\]\n\[\[pdfknopf: essensplan 2026-09-28\]\]$/,
  );
  assert.doesNotMatch(text, /https?:\/\//);
  assert.doesNotMatch(text, /noch nicht gesagt/);
  assert.ok(text.length < 900, `kurz heisst kurz: ${text.length} Zeichen`);
  assert.match(m.kurznachricht({ plan, heute: "2026-09-28", ohneAngaben: true }), /noch nicht gesagt, was du isst/);
});

test("Kontext-Block: Einstellung, Angaben, nur die Tage ab heute — und der offene Fehlschlag", () => {
  const inhalt = m.leseEntwurf(entwurf(), zeitraum).inhalt;
  const plan = { start: "2026-09-28", inhalt, grundlage, erstelltAm: new Date() };
  const b = m.kontextBlock({ versandtag: "Mo", vorlieben: { form: "vegan" }, spur: null, plan, heute: "2026-09-30" });
  assert.match(b, /^## Ernährungsplan \(Woche\)/);
  assert.match(b, /kommt jeden Montag/);
  assert.match(b, /Was er isst: vegan\./);
  assert.doesNotMatch(b, /^- Mo 28\.09\./m, "vergangene Tage kosten nur Tokens");
  assert.match(b, /- Mi 30\.09\. \(heute\) \[Ruhetag\]: F: Overnight Oats/);
  assert.match(b, /- So 04\.10\./);

  const nie = m.kontextBlock({ versandtag: null, vorlieben: null, spur: null, plan: null, heute: "2026-09-30" });
  assert.match(nie, /noch nie gefragt/);
  const angebot = m.kontextBlock({ versandtag: null, vorlieben: null, spur: { angebotAm: "2026-09-24" }, plan: null, heute: "2026-09-30" });
  assert.match(angebot, /am 2026-09-24 angeboten/);
  assert.match(angebot, /manage_meal_plan/);
  const aus = m.kontextBlock({ versandtag: "aus", vorlieben: null, spur: null, plan: null, heute: "2026-09-30" });
  assert.match(aus, /ausgeschaltet/);
  const fehler = m.kontextBlock({
    versandtag: "Mo",
    vorlieben: null,
    spur: { status: "fehler", start: "2026-10-05", grund: "Modell nicht erreichbar" },
    plan,
    heute: "2026-10-05",
  });
  assert.match(fehler, /ab Mo 05\.10\. konnte NICHT erstellt werden \(Modell nicht erreichbar\)/);
  assert.doesNotMatch(fehler, /Aktueller Plan/, "der alte Plan gilt am 05.10. nicht mehr");
});

test("Protein: ein Tag unter 80 % oder ueber 135 % des Ziels ist ein weicher Befund — Snacks zaehlen mit", () => {
  const tag = (datum, werte) => ({
    datum,
    fokus: "",
    mahlzeiten: werte.map((p, i) => ({ art: ["fruehstueck", "mittag", "abend", "snack"][i], gericht: "x", portion: "y", proteinG: p, zeitpunkt: null })),
  });
  const inhalt = {
    tage: [
      tag("2026-09-28", [30, 30, 30, 0]), // 90 von 130: darunter
      tag("2026-09-29", [30, 30, 30, 20]), // 110: erst MIT dem Snack ueber 104
      tag("2026-09-30", [60, 60, 60, 0]), // 180: darueber
      tag("2026-10-01", [35, 40, 40, 15]), // 130: genau
    ],
    einkaufsliste: [],
    tipps: [],
  };
  const b = m.proteinBefunde(inhalt, 130);
  assert.deepEqual(b.map((x) => x.wo), ["Mo 28.09.", "Mi 30.09."], "der Snack am Dienstag bringt den Tag ins Ziel");
  assert.ok(b.every((x) => x.art === "weich"));
  assert.match(b[0].regel, /Protein 90 g statt rund 130 g/);
  assert.deepEqual(m.proteinBefunde(inhalt, null), [], "ohne Ziel (kein Gewicht) nichts pruefen");
  assert.deepEqual(m.proteinSpanne(130), { von: 117, bis: 143 });
});

test("Datum: ISO genau, sonst Tag und Monat — aber nie ueber die Position", () => {
  assert.equal(m.gleicherTag("2026-09-23", "2026-09-23"), true);
  assert.equal(m.gleicherTag("23.09.", "2026-09-23"), true);
  assert.equal(m.gleicherTag("Mi 23.09.2026", "2026-09-23"), true);
  assert.equal(m.gleicherTag("3.9.", "2026-09-03"), true);
  assert.equal(m.gleicherTag("24.09.", "2026-09-23"), false);
  assert.equal(m.gleicherTag("23.10.", "2026-09-23"), false);
  assert.equal(m.gleicherTag(null, "2026-09-23"), false);
  // Ein ganzer Entwurf in Schweizer Schreibweise wird gelesen, nicht verworfen.
  const roh = entwurf();
  for (const t of roh.tage) t.datum = `${t.datum.slice(8, 10)}.${t.datum.slice(5, 7)}.`;
  const r = m.leseEntwurf(roh, zeitraum);
  assert.ok(r.ok, JSON.stringify(r.fehler));
  assert.deepEqual(r.inhalt.tage.map((t) => t.datum), zeitraum, "gespeichert wird immer ISO");
});

test("Faelligkeit: laeuft gerade — warten; steht es laenger als zehn Minuten, war es ein abgebrochener Versuch", () => {
  const basis = { versandtag: "Mo", coachIntroCompleted: true, heute: "2026-09-28", stunde: 9, planVorhanden: false };
  const spur = { status: "laeuft", start: "2026-09-28", versuche: 1, at: "2026-09-28T06:05:00Z" };
  assert.equal(m.essplanFaellig({ ...basis, spur, jetztMs: Date.parse("2026-09-28T06:08:00Z") }).faellig, false, "3 Minuten: laeuft noch");
  assert.equal(m.laeuftGerade(spur, Date.parse("2026-09-28T06:08:00Z")), true);
  assert.equal(m.laeuftGerade(spur, Date.parse("2026-09-28T06:20:00Z")), false, "nach zehn Minuten nicht mehr");
  assert.equal(m.essplanFaellig({ ...basis, spur, jetztMs: Date.parse("2026-09-28T06:30:00Z") }).faellig, false, "abgebrochen, aber erst eine Stunde spaeter nochmals");
  assert.deepEqual(m.essplanFaellig({ ...basis, spur, jetztMs: Date.parse("2026-09-28T07:06:00Z") }), { faellig: true, versuch: 2 });
  // Ein "laeuft" von letzter Woche haelt nichts auf.
  assert.deepEqual(m.essplanFaellig({ ...basis, spur: { ...spur, start: "2026-09-21" }, jetztMs: Date.parse("2026-09-28T07:06:00Z") }), { faellig: true, versuch: 1 });
});

test("Anfrage: Laktose- und Gluten-Hinweise NUR, wenn angegeben — und das Protein als Spanne je Tag", () => {
  const ohne = m.baueAnfrage({ start: "2026-09-28", grundlage, vorlieben: { form: "vegetarisch" } });
  assert.doesNotMatch(ohne, /^Laktose:|^Gluten:/m, "sonst schreibt das Modell 'laktosefrei' fuer jeden");
  assert.match(ohne, /die proteinG der Mahlzeiten EINES Tages ergeben zusammen 117-143 g/);
  const mit = m.baueAnfrage({ start: "2026-09-28", grundlage, vorlieben: { allergien: ["laktose", "gluten"] } });
  assert.match(mit, /^Laktose: laktosefreie Milchprodukte/m);
  assert.match(mit, /^Gluten: glutenfreie Produkte/m);
  assert.doesNotMatch(m.ESSPLAN_SYSTEM, /Bei Laktose/, "im System-Prompt stand es als Beispiel und wurde fuer alle angewandt");
});

test("Kontext-Block: ein laufender Plan wird gesagt, damit der Coach keine Gerichte erfindet", () => {
  const spur = { status: "laeuft", start: "2026-09-28", at: "2026-09-28T06:05:00Z" };
  const b = m.kontextBlock({ versandtag: "Mo", vorlieben: null, spur, plan: null, heute: "2026-09-28", jetztMs: Date.parse("2026-09-28T06:07:00Z") });
  assert.match(b, /GERADE erstellt/);
  const spaeter = m.kontextBlock({ versandtag: "Mo", vorlieben: null, spur, plan: null, heute: "2026-09-28", jetztMs: Date.parse("2026-09-28T07:00:00Z") });
  assert.doesNotMatch(spaeter, /GERADE erstellt/);
});

test("Angebot: erste Person, Montag als Vorschlag, Antwort-Chips", () => {
  const t = m.angebotText();
  assert.match(t, /\*\*Neu: dein Ernährungsplan für die Woche\*\*/);
  assert.match(t, /Montagmorgen/);
  assert.match(t, /\[\[antworten: Ja, montags \| Ja, an einem anderen Tag \| Nein, danke\]\]/);
});

// ── Ein Wettkampf steht nur einmal da (24.09.2026) ─────────────────────────
//
// Gemeldet mit Screenshot: "Fussballspiel (Meisterschaft) FC Muri 2b - FC
// Tägerig 1a (90 Min.) + Wettkampf: FC Muri 2b (4.) - FC Tägerig 1a (4.)" —
// "ich hab nicht ein match + ein wettkampf, das ist das selbe". Die positiven
// Faelle sind die Paare, die am 24.09. in der Produktion standen.
test("Wettkampf und Einheit: am Namen erkannt — Klammern, Kuerzel und Zahlen zaehlen nicht, ein gemeinsames Wort allein auch nicht", () => {
  for (const [einheit, wettkampf] of [
    // Die vier Paare aus der Produktion.
    ["Fussballspiel (Meisterschaft) FC Muri 2b - FC Tägerig 1a", "FC Muri 2b (4.) - FC Tägerig 1a (4.)"],
    ["Wettkampf: FC Tägerig 1a - FC Mellingen 2 (Heimspiel 18:00)", "FC Tägerig 1a (4.) - FC Mellingen 2 (4.)"],
    ["Backyard Ultra (Wettkampf, Prio C)", "Backyard Ultra"],
    ["WETTKAMPF: Trail & Tarmac", "Trail & Tarmac"],
    // Kuerzel und Mannschaftsnummern zaehlen nicht mit, sonst fehlten hier zwei von vier.
    ["Meisterschaft Muri - Tägerig", "FC Muri 2b (4.) - FC Tägerig 1a (4.)"],
    // Die Jahreszahl auch nicht.
    ["City Marathon Luzern", "Swiss City Marathon 2026"],
    // Was im NAMEN in Klammern steht, ist Zusatz.
    ["Backyard Ultra", "Backyard Ultra (Schweizer Meisterschaft)"],
    // Bindestrich im Namen trennt.
    ["Spiel FC Muri gegen FC Tägerig", "Muri-Tägerig Derby"],
    // Als Teil eines Wortes, und Fuellwoerter zaehlen nicht.
    ["Hallwilerseelauf", "Lauf um den Hallwilersee"],
    ["Hallwil-Seelauf", "Lauf um den See von Hallwil"],
  ]) {
    assert.equal(m.stehtFuerWettkampf(einheit, wettkampf), true, `«${einheit}» ist «${wettkampf}»`);
  }
  for (const [einheit, wettkampf] of [
    ["Lockerer Lauf", "Gippinger Lauf"],
    ["Lauf locker", "Aarelauf"],
    ["Lockerer Lauf (vor dem Gippinger Lauf)", "Gippinger Lauf"],
    ["Aktivierung vor dem Spiel", "FC Muri 2b - FC Tägerig 1a"],
    ["Fussballtraining FC Tägerig", "FC Muri 2b - FC Tägerig 1a"],
    ["Rennen", "10 km"],
  ]) {
    assert.equal(m.stehtFuerWettkampf(einheit, wettkampf), false, `«${einheit}» ist nicht «${wettkampf}»`);
  }
});

test("Gespeicherte Trainingszeile: der doppelte Wettkampf faellt weg, alles andere bleibt Wort fuer Wort", () => {
  const f = m.ohneDoppeltenWettkampf;
  // Fynns Freitag, so gespeichert am 24.09.2026.
  assert.equal(
    f("Fussballspiel (Meisterschaft) FC Muri 2b - FC Tägerig 1a (90 Min.) + Wettkampf: FC Muri 2b (4.) - FC Tägerig 1a (4.)"),
    "Fussballspiel (Meisterschaft) FC Muri 2b - FC Tägerig 1a (90 Min.)",
  );
  // Die Einheit heisst selbst "Wettkampf: …" — weg faellt der hintere Teil.
  assert.equal(
    f("Wettkampf: FC Tägerig 1a - FC Mellingen 2 (Heimspiel 18:00) (90 Min.) + Wettkampf: FC Tägerig 1a (4.) - FC Mellingen 2 (4.)"),
    "Wettkampf: FC Tägerig 1a - FC Mellingen 2 (Heimspiel 18:00) (90 Min.)",
  );
  // Zwei verschiedene Dinge bleiben zwei.
  assert.equal(f("Lockerer Lauf (30 Min.) + Wettkampf: Gippinger Lauf"), "Lockerer Lauf (30 Min.) + Wettkampf: Gippinger Lauf");
  assert.equal(f("Grundlage 3h (180 Min.) + Trainingslager: Mallorca"), "Grundlage 3h (180 Min.) + Trainingslager: Mallorca");
  // Nennt die Einheit das Lager schon, steht es auch nur einmal da.
  assert.equal(f("Trainingslager Mallorca: Grundlage (180 Min.) + Trainingslager: Trainingslager Mallorca"), "Trainingslager Mallorca: Grundlage (180 Min.)");
  // Ohne Doppel: unveraendert — auch ein "+" im Titel einer Einheit.
  for (const s of ["Ruhetag", "nichts geplant", "Kraft + Mobility (45 Min.)", "Wettkampf: Gippinger Lauf", ""]) assert.equal(f(s), s);
  // Zweimal angewendet wie einmal: neue Zeilen entstehen schon ohne Doppel.
  const einmal = f("Backyard Ultra (Wettkampf, Prio C) (90 Min.) + Wettkampf: Backyard Ultra");
  assert.equal(einmal, "Backyard Ultra (Wettkampf, Prio C) (90 Min.)");
  assert.equal(f(einmal), einmal);
});

test("«Morgen» im Tagesfokus: nur, wenn das Training von heute gemeint ist, wird daraus «Heute»", () => {
  const f = m.fokusAmRichtigenTag;
  const [schwelle, lauf, ruhe] = ["Sub-Schwelle reduziert — 2×8 Min (50 Min.) + Kraft (30 Min., abends)", "Lockerer Lauf (60 Min.)", "Ruhetag"];
  assert.equal(f("Morgen Sub-Schwelle 2×8 Min (reduziert): Frühstück leicht.", schwelle, lauf), "Heute Sub-Schwelle 2×8 Min (reduziert): Frühstück leicht.");
  assert.equal(f("Morgen lockere Lauf-Einheit: danach ein Snack.", lauf, ""), "Heute lockere Lauf-Einheit: danach ein Snack.");
  for (const [fokus, heute, morgen] of [
    ["Morgen Sub-Schwelle 2×8 Min: heute Abend die grosse Portion.", lauf, schwelle],
    ["Morgen lockerer Lauf: heute normal essen.", lauf, lauf],
    ["Morgen ist frei: nach dem Lauf heute gut essen.", lauf, ruhe],
    ["Morgens vor dem Lauf eine Banane: danach Quark.", lauf, ruhe],
    ["Vor dem Lauf eine Banane, morgen ist Ruhetag.", lauf, ruhe],
    ["", lauf, ruhe],
  ]) assert.equal(f(fokus, heute, morgen), fokus, fokus);
});
