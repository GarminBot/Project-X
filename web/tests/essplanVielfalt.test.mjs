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
  assert.deepEqual(V.vielfaltBefunde(abende, []).filter((x) => /Abendessen/.test(x.regel)), []);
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

test("Prüfung: eine abwechslungsreiche Woche besteht ohne Befund", () => {
  assert.deepEqual(V.vielfaltBefunde(ABWECHSLUNGSREICH, []), []);
});

test("Prüfung: die Woche von 4d911757 vom 18.10. — Skyr und Joghurt im Kreis, viermal Reste, dreimal Bolognese", () => {
  const woche = plan({
    fruehstueck: ["Naturjoghurt mit Beeren", "Skyr mit Haferflocken", "Naturjoghurt mit Haferflocken", "Skyr mit Haferflocken", "Naturjoghurt mit Haferflocken", "Skyr mit Haferflocken", "Naturjoghurt mit Haferflocken"],
    mittag: ["Poulet mit Reis und Broccoli", "Poulet mit Reis und Rüebli", "Poulet mit Reis und Broccoli (Reste)", "Thon-Reis-Pfanne mit Gemüse", "Hackfleisch-Reis-Pfanne mit Broccoli (Reste vom Vortag)", "Poulet mit Reis und Zucchetti (Reste vom Mittwoch)", "Poulet mit Reis und Broccoli (Reste vom Donnerstag)"],
    abend: ["Spaghetti Bolognese", "Hackfleisch-Pfanne mit Zucchetti und Reis", "Spaghetti Bolognese (Reste)", "Poulet-Gemüsecurry mit Reis", "Poulet-Nudeln mit Tomatensauce", "Hackfleisch-Gemüse-Pfanne mit Reis", "Spaghetti Bolognese (Reste vom Dienstag)"],
  });
  const regeln = V.vielfaltBefunde(woche, []).map((x) => x.regel);
  assert.ok(regeln.some((r) => /^Reste an 4 Mittagen/.test(r)), regeln.join(" | "));
  assert.ok(regeln.some((r) => /Frühstück «Naturjoghurt mit Beeren» an 4 Tagen/.test(r)), regeln.join(" | "));
  assert.ok(regeln.some((r) => /Frühstück «Skyr mit Haferflocken» an 3 Tagen/.test(r)), regeln.join(" | "));
  assert.ok(regeln.some((r) => /Abendessen «Spaghetti Bolognese» 3-mal/.test(r)), regeln.join(" | "));
  assert.ok(V.vielfaltBefunde(woche, []).every((x) => x.art === "weich"), "Abwechslung lässt keinen Plan scheitern");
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

test("Prompt: die alte Wiederhol-Regel ist weg, die neuen Grenzen sind dieselben, die geprüft werden", () => {
  assert.doesNotMatch(E.ESSPLAN_SYSTEM, /Reste vom Abendessen als Mittagessen am nächsten Tag/);
  assert.doesNotMatch(E.ESSPLAN_SYSTEM, /zwei bis drei Frühstücke im Wechsel/);
  assert.doesNotMatch(E.ESSPLAN_SYSTEM, /WIEDERHOLBAR/);
  assert.match(E.ESSPLAN_SYSTEM, new RegExp(`Mittagessen: höchstens ${E.RESTE_MITTAG_MAX} aus Resten`));
  assert.match(E.ESSPLAN_SYSTEM, new RegExp(`keines öfter als ${E.FRUEHSTUECK_GLEICH_MAX}-mal`));
  assert.match(E.ESSPLAN_SYSTEM, new RegExp(`höchstens ${E.VORWOCHEN_GLEICH_MAX} Hauptmahlzeiten übernehmen`));
  assert.match(E.ESSPLAN_SYSTEM, /<abwechslung>/);
  assert.match(E.ESSPLAN_SYSTEM, /<vorwochen>/);
});
