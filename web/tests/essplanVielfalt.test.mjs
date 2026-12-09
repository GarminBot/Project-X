// Abwechslung im Wochen-Ernaehrungsplan (lib/essplanVielfalt.ts, 26.10.2026).
//
// Fynn: "die menüs vom menü plan sind immer sehr sehr ähnlich und immer sehr
// gleich". Die Faelle unten stammen aus den gespeicherten Plaenen der
// Produktion (21 Plaene, gelesen am 26.10.2026) — die Pruefung muss an GENAU
// diesen Mustern anschlagen, nicht an ausgedachten.
//
// Dieses Modul zuerst laden, dann lib/essplan.ts: die Grenzen stehen dort, und
// ein Importkreis machte genau diese Reihenfolge zum Fehler ("Cannot access
// … before initialization").
import { test } from "node:test";
import assert from "node:assert/strict";

const V = await import("../lib/essplanVielfalt.ts");
const E = await import("../lib/essplan.ts");

const START = "2026-10-26";
const wochen = (n, ab = START) => Array.from({ length: n }, (_, i) => E.verschiebe(ab, 7 * i));
const namen = (kuechen) => kuechen.map((k) => k.id);

// ── Kuechen ─────────────────────────────────────────────────────────────────

test("Kuechen: drei je Woche, und zwei aufeinanderfolgende Wochen teilen keine — fuer jeden Athleten", () => {
  for (const userId of ["134c54ba-1", "b3c02e08-2", "cd5e720e-3", "672cb090-4", "x"]) {
    const reihe = wochen(30).map((s) => namen(V.kuechenDerWoche(s, userId, null)));
    for (let i = 0; i < reihe.length; i++) {
      assert.equal(reihe[i].length, V.KUECHEN_JE_WOCHE);
      assert.equal(new Set(reihe[i]).size, V.KUECHEN_JE_WOCHE, `doppelt in einer Woche: ${reihe[i]}`);
      if (i > 0) assert.deepEqual(reihe[i].filter((k) => reihe[i - 1].includes(k)), [], `${userId} Woche ${i}: gleich wie die Vorwoche`);
    }
    // Ueber zehn Wochen kommt jede Kueche dran — nicht dieselben drei Paare im Kreis.
    assert.equal(new Set(reihe.slice(0, 10).flat()).size, V.KUECHEN.length);
    assert.ok(new Set(reihe.slice(0, 10).map((w) => [...w].sort().join())).size >= 8, "die Paarungen wechseln");
  }
});

test("Kuechen: Wochentag egal — ein Plan sieben Tage spaeter ist immer die naechste Woche", () => {
  for (const start of ["2026-10-26", "2026-10-28", "2026-10-31", "2026-11-01"]) {
    const a = namen(V.kuechenDerWoche(start, "u", null));
    const b = namen(V.kuechenDerWoche(E.verschiebe(start, 7), "u", null));
    assert.deepEqual(a.filter((k) => b.includes(k)), [], start);
    assert.deepEqual(namen(V.kuechenDerWoche(start, "u", null)), a, "dieselbe Woche, dieselben Kuechen");
  }
});

test("Kuechen: je Athlet anders gemischt", () => {
  const a = wochen(6).map((s) => namen(V.kuechenDerWoche(s, "athlet-a", null)).join());
  const b = wochen(6).map((s) => namen(V.kuechenDerWoche(s, "athlet-b", null)).join());
  assert.notDeepEqual(a, b);
});

test("Kuechen: wer Soja, Fisch oder Sesam nicht vertraegt, bekommt die Kueche nicht, die davon lebt", () => {
  const v = { allergien: ["fisch", "meeresfruechte", "soja"] };
  const alle = new Set(wochen(20).flatMap((s) => namen(V.kuechenDerWoche(s, "cd5e720e", v))));
  for (const weg of ["japan-korea", "china", "suedostasien"]) assert.ok(!alle.has(weg), weg);
  assert.ok(alle.has("mexiko") && alle.has("schweiz"));
  const sesam = new Set(wochen(20).flatMap((s) => namen(V.kuechenDerWoche(s, "u", { allergien: ["sesam"] }))));
  assert.ok(!sesam.has("levante"));
  // Sechs bleiben — genug, dass zwei Wochen hintereinander noch nichts teilen.
  const reihe = wochen(12).map((s) => namen(V.kuechenDerWoche(s, "cd5e720e", v)));
  for (let i = 1; i < reihe.length; i++) assert.deepEqual(reihe[i].filter((k) => reihe[i - 1].includes(k)), []);
});

// ── Saison ──────────────────────────────────────────────────────────────────

test("Saison: aus der WWF-Tabelle — Kürbis im Oktober, keine Spargeln im Oktober, keine Tomaten im Januar", () => {
  const imMonat = (iso) => {
    const s = V.saisonDerWoche(iso, "u", null);
    return [...s.schwerpunkt, ...s.uebrige];
  };
  assert.ok(imMonat("2026-10-26").includes("Kürbis"));
  assert.ok(imMonat("2026-10-26").includes("Quitten"));
  assert.ok(!imMonat("2026-10-26").includes("Spargeln"));
  assert.ok(imMonat("2026-05-11").includes("Spargeln"));
  assert.ok(!imMonat("2027-01-11").includes("Tomaten"));
  assert.ok(imMonat("2027-01-11").includes("Schwarzwurzel"));
  // Was ohnehin in jedem Plan steht, ist kein Anstoss.
  for (const m of ["2026-10-26", "2027-01-11", "2026-07-06"]) for (const x of ["Kartoffeln", "Rüebli", "Zwiebeln", "Lauch"]) assert.ok(!imMonat(m).includes(x), `${x} im ${m}`);
  assert.equal(V.saisonDerWoche("2026-10-26", "u", null).monat, "Oktober");
});

test("Saison: vier Gemüse und zwei Früchte im Mittelpunkt, jede Woche andere", () => {
  const reihe = wochen(4, "2026-10-01").map((s) => V.saisonDerWoche(s, "u", null).schwerpunkt);
  for (const w of reihe) assert.equal(w.length, V.SCHWERPUNKT_GEMUESE + V.SCHWERPUNKT_FRUECHTE);
  for (let i = 1; i < reihe.length; i++) assert.deepEqual(reihe[i].filter((x) => reihe[i - 1].includes(x)), [], `Woche ${i}`);
  const okt = V.saisonDerWoche("2026-10-26", "u", null);
  const gemuese = new Set(V.SAISON.filter(([, art, m]) => art === "gemuese" && m.includes(10)).map(([n]) => n));
  assert.ok(okt.schwerpunkt.slice(0, 4).every((x) => gemuese.has(x)), "die ersten vier sind Gemüse, kein Salat");
});

test("Saison: was er nicht isst oder nicht mag, kommt nicht vor — dieselbe Prüfung wie für den Plan", () => {
  const alle = (v) => wochen(8, "2026-10-05").flatMap((s) => {
    const x = V.saisonDerWoche(s, "u", v);
    return [...x.schwerpunkt, ...x.uebrige];
  });
  assert.ok(alle(null).includes("Baumnüsse"));
  assert.ok(!alle({ allergien: ["nuesse"] }).includes("Baumnüsse"));
  assert.ok(!alle({ abneigungen: "Rosenkohl, Randen" }).includes("Rosenkohl"));
  assert.ok(!alle({ abneigungen: "Rosenkohl, Randen" }).includes("Randen"));
  // Im Mai gibt es keine volle Fruchtzeile ausser Rhabarber — dann eben eine.
  assert.deepEqual(V.saisonDerWoche("2026-05-11", "u", null).schwerpunkt.slice(4), ["Rhabarber"]);
});

// ── Namen lesen ─────────────────────────────────────────────────────────────

test("Namen: Anlass, Reste und Mengen fallen weg — so wie die Pläne in der Produktion schreiben", () => {
  const faelle = [
    ["Reste vom Mo-Abend: Spaghetti Bolognese, grosszügig", "Spaghetti Bolognese, grosszügig"],
    ["Bolognese-Reste vom Montag: 150 g Pasta, 150 g Sauce", "Bolognese"],
    ["Vor dem Long Run (2-3 h vorher): 80 g Haferflocken mit 350 ml Milch, 1 Banane", "Haferflocken mit Milch, Banane"],
    ["Haferflocken mit Quark & Banane: 80 g Haferflocken, 300 ml Milch", "Haferflocken mit Quark & Banane"],
    ["Spaghetti Bolognese (Reste vom Dienstag)", "Spaghetti Bolognese"],
    ["Reste: Ofengemüse mit Pouletbrust und Kartoffeln (So)", "Ofengemüse mit Pouletbrust und Kartoffeln"],
    ["Reste vom Vorabend", ""],
    ["Linsencurry mit Reis", "Linsencurry mit Reis"],
    // Ueberschrift vor dem Doppelpunkt (Pruefer, 26.10.2026): sonst teilten
    // zwei verschiedene Abendessen den Schluessel "carboloading".
    ["Carbo-Loading: Pasta mit Tomatensauce", "Pasta mit Tomatensauce"],
    ["Post-Workout: Poulet mit Reis", "Poulet mit Reis"],
    ["Rösti nach Berner Art: 200 g Kartoffeln, 1 Ei", "Rösti nach Berner Art"],
    ["Klein und leicht vor dem Lauf: 250 g Joghurt + 2 Toast mit Honig", "Joghurt + Toast mit Honig"],
  ];
  for (const [roh, soll] of faelle) assert.equal(V.gerichtName(roh), soll, roh);
  const abende = plan({ fruehstueck: ["Müesli", "Rührei", "Skyr", "Toast"], mittag: ["Linsensalat"], abend: ["Carbo-Loading: Pasta mit Tomatensauce", "Carbo-Loading: Risotto mit Erbsen", "Dal", "Chili", "Rösti", "Curry", "Quiche"] });
  // "Sieben verschiedene Abendessen" gilt seit dem 09.12.2026 nur fuer "frisch".
  assert.deepEqual(V.vielfaltBefunde(abende, [], "frisch").filter((x) => /Abendessen/.test(x.regel)), []);
});

test("Reste: erkannt, wie sie dastehen — und ein Restaurant ist keiner", () => {
  for (const x of [
    "Reste vom Vorabend",
    "Bolognese-Reste vom Montag",
    "Kichererbsen-Eintopf (Reste vom Vortag)",
    "Reste: Linsen-Bolognese mit Penne (Mo)",
    "Rückstand vom gestrigen Abendessen: Poulet-Curry",
    "Herzhafte Reste-Pfanne",
    "Lachs-Kartoffeln vom Mittwoch",
    "Resteverwertung nach dem Spiel",
  ]) assert.ok(V.istReste(x), x);
  for (const x of ["Restaurant-Pasta", "Pesto rosso mit Penne", "Forest-Bowl", "Lauwarmer Linsensalat"]) assert.ok(!V.istReste(x), x);
});

test("Frühstück: dasselbe Grundrezept ist dasselbe, egal mit welchem Obst", () => {
  const gleich = [
    ["Haferflocken mit Banane", "Haferflocken-Bowl mit Apfel", "Haferflocken gross (wie Mo)", "Haferflocken (60 g) mit Milch (300 ml), Banane (1)"],
    ["Skyr mit Banane und Walnüssen", "Skyr-Bowl: 250 g Skyr, 60 g Müesli", "Skyr mit Früchten"],
    ["Toast-Frühstück: 3 Scheiben Toastbrot mit Honig", "Toast mit Konfitüre"],
  ];
  for (const gruppe of gleich) assert.equal(new Set(gruppe.map(V.fruehstueckKern)).size, 1, gruppe.join(" | "));
  const verschieden = ["Haferflocken mit Banane", "Birchermüesli", "Rührei mit Brot", "Overnight Oats mit Beeren", "Skyr mit Beeren"];
  assert.equal(new Set(verschieden.map(V.fruehstueckKern)).size, verschieden.length);
});

test("Selbstgespräch: die sieben Funde aus der Produktion — und kein Fehlalarm bei gewöhnlichen Namen", () => {
  for (const x of [
    "Reste vom Sa: Omelett? — lieber: Quark-Beilage (150 g) + Restes vom Sa-Abend",
    "Zopf nicht — Ruchbrot mit Frischkäse und gekochtem Ei, 1 Orange",
    "Nach dem Training: Käseschnitte mit Rahm-Schnetzel... nein — Kartoffeln (300 g) mit Quark",
    "Poulet-Schenkelpolder... einfach: Reis (90 g trocken) mit Pouletschenkel (1)",
    "Nach dem Training: Nudeln (120 g) mit Tomatensauce, dazu Tofu... kein Tofu — Bergkäse (30 g)",
    "Nach dem Spiel: Ovolacten... einfach: Reis (90 g) mit Spiegelei (2) und Spinat (200 g)",
    "Rüebli-Kartoffelstock (300 g) mit Gehacktes-Schnitzel... einfach: Kartoffelstock (300 g)",
  ]) assert.ok(V.selbstgespraech(x), x);
  for (const x of [
    "Linsen-Dal mit Reis",
    "Chili sin Carne mit Reis",
    "Ofenkartoffeln mit Lachs und Zitronenquark-Dip",
    "Vollkornbrot mit Hüttenkäse, Tomaten und 2 hartgekochten Eiern",
    "Einfaches Rührei mit Brot",
    "Poulet-Curry (schnell, 15 Min) mit Reis",
    "Gemüse – Kichererbsen – Eintopf",
  ]) assert.ok(!V.selbstgespraech(x), x);
});

// ── Pruefung des Entwurfs ───────────────────────────────────────────────────

const ZEITRAUM = E.planZeitraum(START);
/** Ein Plan aus Listen: je Tag Fruehstueck, Mittag, Abend, Snack. */
function plan({ fruehstueck, mittag, abend, snack = ["Apfel"] }) {
  return {
    tage: ZEITRAUM.map((datum, i) => ({
      datum,
      fokus: "",
      mahlzeiten: [
        { art: "fruehstueck", gericht: fruehstueck[i % fruehstueck.length], portion: "1 Portion", proteinG: 30, zeitpunkt: null },
        { art: "mittag", gericht: mittag[i % mittag.length], portion: "1 Portion", proteinG: 40, zeitpunkt: null },
        { art: "abend", gericht: abend[i % abend.length], portion: "1 Portion", proteinG: 40, zeitpunkt: null },
        { art: "snack", gericht: snack[i % snack.length], portion: "1 Stück", proteinG: 10, zeitpunkt: null },
      ],
    })),
    einkaufsliste: [{ kategorie: "Vorrat", artikel: [{ name: "Reis", menge: "1 kg" }] }],
    tipps: [],
  };
}

const ABWECHSLUNGSREICH = plan({
  fruehstueck: ["Overnight Oats mit Beeren", "Rührei mit Vollkornbrot", "Birchermüesli mit Apfel", "Skyr mit Granola", "Overnight Oats mit Zwetschgen", "Rührei mit Spinat", "Birchermüesli"],
  mittag: ["Reste vom Vorabend", "Linsensalat mit Feta", "Lauwarmer Ofengemüse-Salat vom Vorabend", "Gemüsesuppe mit Brot", "Reste vom Vorabend", "Kartoffelsalat mit Ei", "Quinoa-Bowl mit Kichererbsen"],
  abend: ["Linsencurry mit Reis", "Gemüse-Lasagne", "Chili sin Carne mit Reis", "Ofengemüse mit Halloumi", "Kürbisrisotto", "Shakshuka mit Brot", "Spinat-Gnocchi mit Tomaten"],
});

test("Prüfung: eine abwechslungsreiche Woche besteht ohne Befund — in beiden Kochweisen", () => {
  assert.deepEqual(V.vielfaltBefunde(ABWECHSLUNGSREICH, [], "frisch"), []);
  assert.deepEqual(V.vielfaltBefunde(ABWECHSLUNGSREICH, [], "vorkochen"), []);
  assert.deepEqual(V.vielfaltBefunde(ABWECHSLUNGSREICH, []), [], "ohne Angabe: Vorkochen");
});

test("Prüfung: die Woche von 4d911757 vom 18.10. — Skyr und Joghurt im Kreis, viermal Reste, dreimal Bolognese", () => {
  const woche = plan({
    fruehstueck: ["Naturjoghurt mit Beeren", "Skyr mit Haferflocken", "Naturjoghurt mit Haferflocken", "Skyr mit Haferflocken", "Naturjoghurt mit Haferflocken", "Skyr mit Haferflocken", "Naturjoghurt mit Haferflocken"],
    mittag: ["Poulet mit Reis und Broccoli", "Poulet mit Reis und Rüebli", "Poulet mit Reis und Broccoli (Reste)", "Thon-Reis-Pfanne mit Gemüse", "Hackfleisch-Reis-Pfanne mit Broccoli (Reste vom Vortag)", "Poulet mit Reis und Zucchetti (Reste vom Mittwoch)", "Poulet mit Reis und Broccoli (Reste vom Donnerstag)"],
    abend: ["Spaghetti Bolognese", "Hackfleisch-Pfanne mit Zucchetti und Reis", "Spaghetti Bolognese (Reste)", "Poulet-Gemüsecurry mit Reis", "Poulet-Nudeln mit Tomatensauce", "Hackfleisch-Gemüse-Pfanne mit Reis", "Spaghetti Bolognese (Reste vom Dienstag)"],
  });
  const regeln = V.vielfaltBefunde(woche, [], "frisch").map((x) => x.regel);
  assert.ok(regeln.some((r) => /^Reste an 4 Mittagen/.test(r)), regeln.join(" | "));
  assert.ok(regeln.some((r) => /Frühstück «Naturjoghurt mit Beeren» an 4 Tagen/.test(r)), regeln.join(" | "));
  assert.ok(regeln.some((r) => /Frühstück «Skyr mit Haferflocken» an 3 Tagen/.test(r)), regeln.join(" | "));
  assert.ok(regeln.some((r) => /Abendessen «Spaghetti Bolognese» 3-mal/.test(r)), regeln.join(" | "));
  assert.ok(V.vielfaltBefunde(woche, [], "frisch").every((x) => x.art === "weich"), "Abwechslung lässt keinen Plan scheitern");

  // Dieselbe Woche als Meal Prep (09.12.2026): Reste sind dort der Sinn der
  // Sache, dreimal Bolognese aus einem Topf auch — fünfmal Poulet mit Reis
  // und viermal dasselbe Frühstück nicht.
  const vorkochen = V.vielfaltBefunde(woche, [], "vorkochen").map((x) => x.regel);
  assert.ok(!vorkochen.some((r) => /^Reste an/.test(r)), vorkochen.join(" | "));
  assert.ok(!vorkochen.some((r) => /Bolognese/.test(r)), vorkochen.join(" | "));
  assert.ok(vorkochen.some((r) => /^«Poulet mit Reis und Broccoli» 5-mal in der Woche — dasselbe Gericht höchstens 3-mal/.test(r)), vorkochen.join(" | "));
  assert.ok(vorkochen.some((r) => /Frühstück «Naturjoghurt mit Beeren» an 4 Tagen — keines öfter als 3-mal/.test(r)), vorkochen.join(" | "));
  assert.ok(!vorkochen.some((r) => /Skyr/.test(r)), "dreimal dasselbe Frühstück ist beim Vorkochen erlaubt");
});

test("Prüfung: genau an der Grenze — drei Reste und zweimal dasselbe Frühstück sind erlaubt, eins mehr nicht", () => {
  const mit = (reste, gleich) =>
    V.vielfaltBefunde(
      plan({
        fruehstueck: [...Array(gleich).fill("Porridge mit Apfel"), "Rührei", "Birchermüesli", "Skyr mit Beeren", "Toast mit Honig", "Pancakes", "Joghurt mit Granola"].slice(0, 7),
        mittag: [...Array(reste).fill("Reste vom Vorabend"), "Linsensalat", "Gemüsesuppe", "Kartoffelsalat", "Quinoa-Bowl", "Wrap mit Hummus", "Tomatensuppe", "Couscous-Salat"].slice(0, 7),
        abend: ABWECHSLUNGSREICH.tage.map((t) => t.mahlzeiten[2].gericht),
      }),
      [],
      "frisch",
    ).map((x) => x.regel);
  assert.deepEqual(mit(E.RESTE_MITTAG_MAX, E.FRUEHSTUECK_GLEICH_MAX), []);
  assert.ok(mit(E.RESTE_MITTAG_MAX + 1, E.FRUEHSTUECK_GLEICH_MAX).some((r) => r.startsWith("Reste an")));
  assert.ok(mit(E.RESTE_MITTAG_MAX, E.FRUEHSTUECK_GLEICH_MAX + 1).some((r) => r.startsWith("Frühstück «Porridge mit Apfel»")));
});

test("Prüfung: mehr als zwei Gerichte aus den letzten Plänen fallen auf — zwei sind erlaubt (ein Lieblingsgericht)", () => {
  const vorwoche = { start: E.verschiebe(START, -7), inhalt: plan({ fruehstueck: ["Müesli"], mittag: ["Reste vom Vorabend"], abend: ["Linsencurry mit Reis (Vorkochen!)", "Gemüse-Lasagne", "Chili sin Carne mit Reis, scharf", "Pasta Primavera"] }) };
  const befund = (w) => V.vielfaltBefunde(w, [vorwoche]).filter((x) => /letzten Wochen/.test(x.regel));
  assert.deepEqual(befund(ABWECHSLUNGSREICH).length, 1, "drei Abendessen wie in der Vorwoche");
  assert.match(befund(ABWECHSLUNGSREICH)[0].regel, /^3 Gerichte wie in den letzten Wochen \(Linsencurry mit Reis, Gemüse-Lasagne, Chili sin Carne mit Reis\)/);
  const nurZwei = plan({ ...{ fruehstueck: ["Overnight Oats", "Rührei", "Birchermüesli", "Skyr"] }, mittag: ["Linsensalat", "Gemüsesuppe", "Kartoffelsalat", "Quinoa-Bowl", "Tomatensuppe", "Wrap mit Bohnen", "Couscous-Salat"], abend: ["Linsencurry mit Reis", "Gemüse-Lasagne", "Kürbisrisotto", "Shakshuka", "Dal mit Naan", "Ratatouille", "Bibimbap mit Tofu"] });
  assert.deepEqual(befund(nurZwei), []);
  // Reste in der Vorwoche zaehlen nicht als Gericht.
  assert.deepEqual(V.vielfaltBefunde(ABWECHSLUNGSREICH, [{ start: "x", inhalt: plan({ fruehstueck: ["Müesli"], mittag: ["Reste vom Vorabend"], abend: ["Pizza"] }) }]), []);
});

test("Prüfung: ein Selbstgespräch im Namen ist ein Befund mit Tag und Mahlzeit", () => {
  const w = structuredClone(ABWECHSLUNGSREICH);
  w.tage[1].mahlzeiten[2].gericht = "Nach dem Training: Nudeln (120 g) mit Tomatensauce, dazu Tofu... kein Tofu — Bergkäse (30 g)";
  const b = V.vielfaltBefunde(w, []);
  assert.equal(b.length, 1);
  assert.equal(b[0].wo, `${E.datumKurz(ZEITRAUM[1])} Abend`);
  assert.match(b[0].regel, /Überlegung/);
});

// ── Block fuer die Anfrage ──────────────────────────────────────────────────

test("Block: Küchen und Saison immer, Vorwochen nur mit Plänen — ohne Reste und ohne Selbstgespräch", () => {
  const ohne = V.abwechslungBlock({ start: START, userId: "u", vorlieben: null, vorwochen: [] });
  assert.match(ohne, /^<abwechslung>\nKüchen dieser Woche: [^\n]+\.\nSaison im Oktober, diese Woche im Mittelpunkt: [^\n]+\.\nEbenfalls Saison: [^\n]+\.\n<\/abwechslung>$/);
  for (const k of V.kuechenDerWoche(START, "u", null)) assert.ok(ohne.includes(k.name));
  assert.doesNotMatch(ohne, /<vorwochen>/);

  const vorwoche = structuredClone(ABWECHSLUNGSREICH);
  // Ohne Doppelpunkt — sonst fiele der Satzrest schon beim Namen weg, und
  // der Test bliebe gruen, auch wenn niemand das Selbstgespraech aussortiert
  // (Gegenprobe, 26.10.2026).
  vorwoche.tage[3].mahlzeiten[2].gericht = "Nudeln mit Tomatensauce, dazu Tofu... kein Tofu — Bergkäse";
  const mit = V.abwechslungBlock({ start: START, userId: "u", vorlieben: null, vorwochen: [{ start: E.verschiebe(START, -7), inhalt: vorwoche }] });
  const block = mit.slice(mit.indexOf("<vorwochen>"));
  assert.match(block, /Frühstück: Overnight Oats mit Beeren; Rührei mit Vollkornbrot; Birchermüesli mit Apfel; Skyr mit Granola/);
  assert.match(block, /Mittag und Abend: [^\n]*Linsencurry mit Reis/);
  assert.match(block, /Snacks: Apfel/);
  assert.doesNotMatch(block, /Reste vom Vorabend/, "Reste sind kein Gericht");
  assert.doesNotMatch(block, /Tomatensauce/, "ein Selbstgespräch wird nicht weitergereicht");
  // Dasselbe Grundrezept nur einmal ("Overnight Oats mit Zwetschgen" ist schon da).
  assert.doesNotMatch(block, /Zwetschgen/);
});

test("Block: was nach den HEUTIGEN Angaben nicht mehr geht, steht nicht unter den Vorwochen", () => {
  // Er isst seit dieser Woche vegetarisch, der ersetzte Plan hatte Fleisch —
  // der Prompt erlaubt zwei Gerichte daraus zu uebernehmen.
  const alt = plan({ fruehstueck: ["Müesli"], mittag: ["Linsensalat"], abend: ["Zürcher Geschnetzeltes mit Rösti", "Pouletbrust mit Reis", "Kürbisrisotto"] });
  const fuerVeg = V.abwechslungBlock({ start: START, userId: "u", vorlieben: { form: "vegetarisch" }, vorwochen: [{ start: START, inhalt: alt }] });
  assert.match(fuerVeg, /Kürbisrisotto/);
  assert.doesNotMatch(fuerVeg, /Geschnetzeltes|Pouletbrust/);
  const fuerAlle = V.abwechslungBlock({ start: START, userId: "u", vorlieben: { form: "alles" }, vorwochen: [{ start: START, inhalt: alt }] });
  assert.match(fuerAlle, /Zürcher Geschnetzeltes mit Rösti/);
});

test("Anfrage: der Block steht nach den Vorlieben und vor dem Wunsch", () => {
  const grundlage = { proteinZielG: 130, proteinHerkunft: "Test", tage: ZEITRAUM.map((datum) => ({ datum, training: "Ruhetag", kcal: 2400, trinkenMinMl: 2000, trinkenMaxMl: 2500 })), fehlend: [] };
  const abwechslung = V.abwechslungBlock({ start: START, userId: "u", vorlieben: null, vorwochen: [] });
  const text = E.baueAnfrage({ start: START, grundlage, vorlieben: { form: "alles" }, anweisung: "mehr Fisch", abwechslung });
  const i = (s) => text.indexOf(s);
  assert.ok(i("</vorlieben>") < i("<abwechslung>") && i("</abwechslung>") < i("<wunsch>"), text);
  assert.doesNotMatch(E.baueAnfrage({ start: START, grundlage, vorlieben: null }), /<abwechslung>/);
});

test("Prompt: die alte Wiederhol-Regel ist weg, die Grenzen stehen je Kochweise und sind dieselben, die geprüft werden", () => {
  assert.doesNotMatch(E.ESSPLAN_SYSTEM, /Reste vom Abendessen als Mittagessen am nächsten Tag/);
  assert.doesNotMatch(E.ESSPLAN_SYSTEM, /zwei bis drei Frühstücke im Wechsel/);
  assert.doesNotMatch(E.ESSPLAN_SYSTEM, /WIEDERHOLBAR/);
  assert.match(E.ESSPLAN_SYSTEM, new RegExp(`höchstens ${E.VORWOCHEN_GLEICH_MAX} Hauptmahlzeiten übernehmen`));
  assert.match(E.ESSPLAN_SYSTEM, /<abwechslung>/);
  assert.match(E.ESSPLAN_SYSTEM, /<vorwochen>/);
  // Seit dem 09.12.2026: die Regeln INNERHALB der Woche nur im Block der
  // gewaehlten Kochweise — das Modell sieht nie beide.
  assert.match(E.ESSPLAN_SYSTEM, /steht in <kochweise>/);
  assert.doesNotMatch(E.ESSPLAN_SYSTEM, /aus Resten|sieben verschiedene Gerichte/);

  const frisch = E.kochweiseBlock("frisch");
  assert.match(frisch, new RegExp(`Mittagessen: höchstens ${E.RESTE_MITTAG_MAX} aus Resten`));
  assert.match(frisch, new RegExp(`keines öfter als ${E.FRUEHSTUECK_GLEICH_MAX}-mal`));
  assert.match(frisch, /Abendessen: sieben verschiedene Gerichte/);

  const vorkochen = E.kochweiseBlock("vorkochen");
  assert.match(vorkochen, /Höchstens EINE Mahlzeit pro Tag mit zubereitung «kochen»/);
  assert.match(vorkochen, /Mittagessen nie «kochen»/);
  assert.match(vorkochen, new RegExp(`Dasselbe Gericht höchstens ${E.VORKOCHEN_GERICHT_MAX}-mal in der Woche`));
  assert.match(vorkochen, new RegExp(`innert ${E.VORKOCHEN_HALTBAR_TAGE} Tagen gegessen`));
  assert.match(vorkochen, new RegExp(`höchstens ${E.VORKOCHEN_ZUTATEN_MAX} je Gericht`));
  assert.match(vorkochen, new RegExp(`keines öfter als ${E.VORKOCHEN_FRUEHSTUECK_GLEICH_MAX}-mal`));
  assert.doesNotMatch(vorkochen, /aus Resten|sieben verschiedene/, "die Regeln, die zweimal am Tag kochen hiessen, stehen dort nicht");
});

test("Anfrage: ohne Wahl Meal Prep, mit «frisch» die Regeln vom 26.10. — nie beide", () => {
  const grundlage = { proteinZielG: 130, proteinHerkunft: "Test", tage: ZEITRAUM.map((datum) => ({ datum, training: "Ruhetag", kcal: 2400, trinkenMinMl: 2000, trinkenMaxMl: 2500 })), fehlend: [] };
  for (const vorlieben of [null, {}, { form: "vegan" }, { kochweise: "vorkochen" }, { kochweise: "unsinn" }]) {
    const text = E.baueAnfrage({ start: START, grundlage, vorlieben });
    assert.match(text, /<kochweise>\nVorkochen \(Meal Prep\)/, JSON.stringify(vorlieben));
    assert.doesNotMatch(text, /Jeden Tag frisch kochen/);
  }
  const frisch = E.baueAnfrage({ start: START, grundlage, vorlieben: { kochweise: "frisch" } });
  assert.match(frisch, /<kochweise>\nJeden Tag frisch kochen/);
  assert.doesNotMatch(frisch, /Meal Prep/);
  // Nach Haushalt und Vorlieben, vor Abwechslung und Wunsch.
  const abwechslung = V.abwechslungBlock({ start: START, userId: "u", vorlieben: null, vorwochen: [] });
  const t = E.baueAnfrage({ start: START, grundlage, vorlieben: { personen: 2 }, anweisung: "mehr Fisch", abwechslung });
  const i = (x) => t.indexOf(x);
  assert.ok(i("</haushalt>") < i("<kochweise>") && i("</kochweise>") < i("<abwechslung>") && i("</abwechslung>") < i("<wunsch>"), t);
});

// ── Meal Prep (09.12.2026) ──────────────────────────────────────────────────
//
// Die Bewertung: "Die KI Ernährungshilfe versteht das Prinzip von Meal Prep
// nicht. Ich kann nicht 2 mal am Tag kochen mit 5 Zutaten pro Mahlzeit."
// Entscheid Fynn: «Wählbar, Standard Meal Prep» (KOCHWEISEN, lib/essplan.ts).

/** Eine Meal-Prep-Woche, wie der Prompt sie verlangt: drei Töpfe reichen fuer acht Mahlzeiten. */
const [K, V_, O] = ["kochen", "vorgekocht", "ohne_kochen"];
const MEAL_PREP_TAGE = [
  // [Frühstück, Mittag, Abend, vorkochen]
  [["Overnight Oats mit Beeren", O], ["Vollkornbrot mit Hüttenkäse und Gurke", O], ["Linsencurry mit Reis", K], "Linsencurry, 3 Portionen: heute Abend, Di- und Mi-Mittag"],
  [["Overnight Oats mit Beeren", O], ["Linsencurry mit Reis", V_], ["Chili sin Carne mit Reis", K], "Chili, 3 Portionen: heute Abend, Mi-Abend, Do-Mittag"],
  [["Overnight Oats mit Beeren", O], ["Linsencurry mit Reis", V_], ["Chili sin Carne mit Reis", V_], null],
  [["Birchermüesli mit Apfel", O], ["Chili sin Carne mit Reis", V_], ["Ofengemüse mit Halloumi", K], "Ofengemüse, doppelte Menge: heute Abend, Fr-Mittag"],
  [["Birchermüesli mit Apfel", O], ["Ofengemüse mit Halloumi", V_], ["Kürbisrisotto", K], "Kürbisrisotto, 2 Portionen: heute Abend, Sa-Mittag"],
  [["Joghurt mit Granola", O], ["Kürbisrisotto", V_], ["Shakshuka mit Brot", K], null],
  [["Joghurt mit Granola", O], ["Quinoa-Salat mit Kichererbsen", O], ["Spinat-Gnocchi mit Tomaten", K], null],
];
function mealPrep(aendern = () => {}) {
  const w = {
    tage: ZEITRAUM.map((datum, i) => {
      const [f, m, a, vorkochen] = MEAL_PREP_TAGE[i];
      return {
        datum,
        fokus: "",
        mahlzeiten: [
          { art: "fruehstueck", gericht: f[0], portion: "1 Portion", proteinG: 30, zeitpunkt: null, zubereitung: f[1] },
          { art: "mittag", gericht: m[0], portion: "1 Portion", proteinG: 40, zeitpunkt: null, zubereitung: m[1] },
          { art: "abend", gericht: a[0], portion: "1 Portion", proteinG: 40, zeitpunkt: null, zubereitung: a[1] },
          { art: "snack", gericht: ["Apfel", "Banane"][i % 2], portion: "1 Stück", proteinG: 10, zeitpunkt: null, zubereitung: O },
        ],
        ...(vorkochen ? { vorkochen } : {}),
      };
    }),
    einkaufsliste: [{ kategorie: "Vorrat", artikel: [{ name: "Reis", menge: "1 kg" }] }],
    tipps: [],
  };
  aendern(w);
  return w;
}
const mahlzeit = (w, tag, art) => w.tage[tag].mahlzeiten.find((m) => m.art === art);

test("Meal Prep: eine Woche mit einmal Kochen am Tag und Vorgekochtem zu Mittag besteht ohne Befund", () => {
  assert.deepEqual(V.vielfaltBefunde(mealPrep(), [], "vorkochen"), []);
  assert.deepEqual(V.vorkochBefunde(mealPrep()), []);
  // Dieselbe Woche wäre für «frisch» zu eintönig — dort gelten die Regeln vom 26.10.
  const frisch = V.vielfaltBefunde(mealPrep(), [], "frisch").map((x) => x.regel);
  assert.ok(frisch.some((r) => /Abendessen «Chili sin Carne mit Reis» 2-mal/.test(r)), frisch.join(" | "));
  assert.ok(frisch.some((r) => /Frühstück «Overnight Oats mit Beeren» an 3 Tagen/.test(r)), frisch.join(" | "));
});

test("Meal Prep: zweimal kochen an einem Tag ist ein Befund — genau das, was die Bewertung beschreibt", () => {
  const w = mealPrep((x) => {
    mahlzeit(x, 2, "mittag").zubereitung = K;
    mahlzeit(x, 2, "abend").zubereitung = K;
  });
  const b = V.vielfaltBefunde(w, [], "vorkochen");
  assert.equal(b.length, 1, JSON.stringify(b));
  assert.equal(b[0].art, "weich");
  assert.equal(b[0].wo, E.datumKurz(ZEITRAUM[2]));
  assert.match(b[0].regel, /^2-mal kochen an einem Tag \(Mittag, Abend\) — höchstens einmal, mittags Vorgekochtes oder ohne Kochen$/);
  // Frühstück und Abend gekocht: auch zweimal.
  const fruehUndAbend = mealPrep((x) => (mahlzeit(x, 6, "fruehstueck").zubereitung = K));
  assert.match(V.vorkochBefunde(fruehUndAbend)[0]?.regel ?? "", /^2-mal kochen an einem Tag \(Frühstück, Abend\)/);
});

test("Meal Prep: ein frisch gekochtes Mittagessen ist ein Befund, auch wenn der Abend vorgekocht ist", () => {
  const w = mealPrep((x) => (mahlzeit(x, 2, "mittag").zubereitung = K));
  const b = V.vorkochBefunde(w);
  assert.deepEqual(b.map((x) => [x.regel, x.wo]), [["Mittagessen frisch gekocht — mittags Vorgekochtes oder ohne Kochen", E.datumKurz(ZEITRAUM[2])]]);
});

test("Meal Prep: Vorgekochtes braucht einen Kochtag mit «vorkochen» davor — mittags nie vom selben Abend", () => {
  // Am ersten Tag gibt es mittags noch nichts Vorgekochtes — das Curry wird erst abends gekocht.
  const erster = V.vorkochBefunde(mealPrep((x) => (mahlzeit(x, 0, "mittag").zubereitung = V_)));
  assert.deepEqual(
    erster.map((b) => [b.regel, b.wo]),
    [["vorgekocht am ersten Tag — es ist noch nichts vorgekocht, also ohne Kochen", `${E.datumKurz(ZEITRAUM[0])} Mittag`]],
  );
  // Abends darf es vom selben Tag sein (am Nachmittag vorgekocht).
  assert.deepEqual(V.vorkochBefunde(mealPrep((x) => (mahlzeit(x, 0, "abend").zubereitung = V_))), []);

  // Ohne «vorkochen» am ersten Tag hat das Curry am zweiten Tag keine Quelle;
  // am dritten zählt der zweite Tag (Chili) — geprüft wird die Quelle, nicht das Gericht.
  const b = V.vorkochBefunde(mealPrep((x) => delete x.tage[0].vorkochen));
  assert.deepEqual(b.map((x) => x.wo), [`${E.datumKurz(ZEITRAUM[1])} Mittag`]);
  assert.match(b[0].regel, /an den 2 Tagen davor steht kein «vorkochen» \(Vorgekochtes hält 3 Tage, der Kochtag mitgezählt\)/);
  assert.equal(b[0].wort, "Linsencurry mit Reis");

  // Drei Tage nach dem letzten Kochtag ist zu spät.
  const spaet = V.vorkochBefunde(
    mealPrep((x) => {
      delete x.tage[4].vorkochen;
      delete x.tage[5].vorkochen;
      mahlzeit(x, 6, "mittag").zubereitung = V_;
    }),
  );
  assert.ok(spaet.some((b) => b.wo === `${E.datumKurz(ZEITRAUM[6])} Mittag`), JSON.stringify(spaet));
});

test("Meal Prep: dasselbe Gericht höchstens dreimal und nie mittags und abends am selben Tag", () => {
  const viermal = V.vorkochBefunde(mealPrep((x) => (mahlzeit(x, 4, "mittag").gericht = "Linsencurry mit Reis")));
  assert.deepEqual(viermal.map((b) => b.regel), ["«Linsencurry mit Reis» 4-mal in der Woche — dasselbe Gericht höchstens 3-mal"]);
  const gleicherTag = V.vorkochBefunde(mealPrep((x) => (mahlzeit(x, 5, "abend").gericht = "Kürbisrisotto")));
  assert.deepEqual(gleicherTag.map((b) => [b.regel, b.wo]), [["«Kürbisrisotto» mittags und abends am selben Tag", E.datumKurz(ZEITRAUM[5])]]);
  // Reste ohne Namen zählen nicht als Gericht.
  assert.deepEqual(V.vorkochBefunde(mealPrep((x) => x.tage.slice(1, 6).forEach((t) => (t.mahlzeiten[1].gericht = "Reste vom Vorabend")))), []);
});

test("Meal Prep: ohne «zubereitung» (alter Plan, Modell ohne Schema) wird nicht geraten", () => {
  const w = mealPrep((x) => {
    for (const t of x.tage) {
      delete t.vorkochen;
      for (const m of t.mahlzeiten) delete m.zubereitung;
    }
  });
  assert.deepEqual(V.vorkochBefunde(w), []);
  // Die Zählung der Gerichte braucht keine Zubereitung.
  w.tage[4].mahlzeiten[1].gericht = "Linsencurry mit Reis";
  assert.equal(V.vorkochBefunde(w).length, 1);
});

test("Meal Prep: der Entwurf trägt Zubereitung und Vorkochen bis auf die Seite — Unsinn fällt weg", () => {
  const roh = mealPrep((x) => {
    x.tage[5].vorkochen = "nichts";
    x.tage[6].vorkochen = "  ";
    mahlzeit(x, 6, "abend").zubereitung = "grillieren";
  });
  const r = E.leseEntwurf(roh, ZEITRAUM);
  assert.ok(r.ok, JSON.stringify(r.fehler));
  const t = r.inhalt.tage;
  assert.equal(t[0].vorkochen, "Linsencurry, 3 Portionen: heute Abend, Di- und Mi-Mittag");
  assert.equal("vorkochen" in t[2], false);
  assert.equal("vorkochen" in t[5], false, "«nichts» ist kein Vorkochen");
  assert.equal("vorkochen" in t[6], false);
  assert.equal(t[1].mahlzeiten.find((m) => m.art === "mittag").zubereitung, "vorgekocht");
  assert.equal("zubereitung" in t[6].mahlzeiten.find((m) => m.art === "abend"), false, "nur die drei Werte");

  const zeilen = E.tagZeilen(t[1]);
  assert.match(zeilen[1], /^Mittag: Linsencurry mit Reis \(vorgekocht\) — 1 Portion/);
  assert.match(zeilen[2], /^Abend: Chili sin Carne mit Reis — /, "kochen ist der Normalfall und steht nicht dabei");
  assert.match(zeilen[0], /^Frühstück: Overnight Oats mit Beeren \(ohne Kochen\)/);
  assert.equal(zeilen.at(-1), "Vorkochen: Chili, 3 Portionen: heute Abend, Mi-Abend, Do-Mittag");
  assert.ok(!E.tagZeilen(t[2]).some((z) => z.startsWith("Vorkochen")));

  // Im Coach-Kontext: dieselben Angaben, und welche Kochweise gilt.
  const plan = { start: START, inhalt: r.inhalt, grundlage: { proteinZielG: 130, proteinHerkunft: "", tage: [], fehlend: [] }, erstelltAm: new Date() };
  const b = E.kontextBlock({ versandtag: "Mo", vorlieben: null, spur: null, plan, heute: START });
  assert.match(b, /M: Linsencurry mit Reis \[vorgekocht\]|M: Vollkornbrot mit Hüttenkäse und Gurke \[ohne Kochen\]/);
  assert.match(b, /\| Vorkochen: Linsencurry, 3 Portionen/);
  assert.match(b, /Kochweise im Plan: Vorkochen \(Meal Prep\), die Vorgabe/);
  assert.match(E.kontextBlock({ versandtag: "Mo", vorlieben: { kochweise: "frisch" }, spur: null, plan, heute: START }), /Kochweise im Plan: jeden Tag frisch \(seine Wahl\)/);
  // Die Kurznachricht nennt, was heute vorgekocht wird.
  assert.match(E.kurznachricht({ plan, heute: START, ohneAngaben: false }), /\nVorkochen: Linsencurry, 3 Portionen/);
});

test("Meal Prep: die Angabe — nur «vorkochen» oder «frisch», ohne Angabe gilt Vorkochen", () => {
  assert.equal(E.bereinigeVorlieben({ kochweise: "frisch" }).kochweise, "frisch");
  assert.equal(E.bereinigeVorlieben({ kochweise: "mealprep" }).kochweise, undefined);
  assert.equal(E.kochweiseVon(null), "vorkochen");
  assert.equal(E.kochweiseVon({}), "vorkochen");
  assert.equal(E.kochweiseVon({ kochweise: "frisch" }), "frisch");
  assert.equal(E.kochweiseVon({ kochweise: "quatsch" }), "vorkochen");
  assert.equal(E.hatVorlieben({ kochweise: "frisch" }), true);
  assert.equal(E.vorliebenZeile({ form: "vegan", kochweise: "frisch" }), "vegan · kocht jeden Tag frisch");
  assert.equal(E.vorliebenZeile({ kochweise: "vorkochen" }), "kocht vor (Meal Prep)");
  assert.deepEqual(E.mergeVorlieben({ form: "vegan", kochweise: "frisch" }, { kochweise: "vorkochen" }), { form: "vegan", kochweise: "vorkochen" });
});

test("Meal Prep: das Schema verlangt Zubereitung und Vorkochen — so prüft der Code, was der Prompt verlangt", () => {
  const tag = E.ESSPLAN_SCHEMA.properties.tage.items;
  assert.ok(tag.required.includes("vorkochen"));
  assert.deepEqual(tag.properties.vorkochen.type, ["string", "null"]);
  const m = tag.properties.mahlzeiten.items;
  assert.ok(m.required.includes("zubereitung"));
  assert.deepEqual(m.properties.zubereitung.enum, ["kochen", "vorgekocht", "ohne_kochen"]);
  // Strenges Schema: jede Eigenschaft steht in required.
  assert.deepEqual([...m.required].sort(), Object.keys(m.properties).sort());
  assert.deepEqual([...tag.required].sort(), Object.keys(tag.properties).sort());
});
