// Der Anker und der freiwillige feste Termin — aus der Analyse von Fynns Plan
// (15./16.11.2026: "warum habe ich keine Longruns?", "Matchli (freiwillig)").
//
//   - Am So 15.11. stand "Longrun, waechst woechentlich" als Anker im Skelett
//     (Rolle grundlage). Der Zweitversuch des Neuaufbaus legte dorthin eine
//     VO2max-Einheit ("Ankereinheit alternativ zum Longrun"). Geprueft wurde nur,
//     OB am Ankertag eine Einheit steht — Zweitversuch und Edit-Werkzeug zaehlten
//     den Anker gar nicht.
//   - "Mi fix Matchli (freiwillig)": die Normalisierung haengte das Matchli jede
//     Woche mit 90 Min an, /plan meldete sein Fehlen als Fehler, "clear" setzte es
//     sofort wieder ein, und der Abstand harter Tage zaehlte den Mittwoch als hart,
//     auch in einer Woche ohne Matchli. "freiwillig" las kein Code.
import { test } from "node:test";
import assert from "node:assert/strict";

const { normalisiereSkelett, mergeSkelett, renderSkelett, pruefeVereinbarungen, vereinbarungenAuftrag, istWeicherVerstoss, skelettAbgleich } =
  await import("../lib/skeleton.ts");
const { normalisierePlan, fehlenderFixTermin } = await import("../lib/planNormalize.ts");
const { pruefePlan } = await import("../lib/planSanity.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { harteTage } = await import("../lib/harteTage.ts");
const { SETTINGS_TOOL } = await import("../lib/settingsTool.ts");

const SA = "2026-11-14";
const SO = "2026-11-15"; // Sonntag
const MI = "2026-11-18"; // Mittwoch

// Fynns Skelett, wie es am 15.11.2026 um 19:02 stand — mit dem neuen Feld.
const FYNN = normalisiereSkelett({
  eintraege: [
    { tag: "Mi", rolle: "fix", hinweis: "Matchli (freiwillig)", freiwillig: true },
    { tag: "So", rolle: "grundlage", hinweis: "Longrun, waechst woechentlich", anker: true },
  ],
});
// Derselbe Mittwoch als Pflichttermin — so verhielt sich das Matchli bis heute.
const PFLICHT = normalisiereSkelett({ eintraege: [{ tag: "Mi", rolle: "fix", hinweis: "Matchli" }] });

const z = (date, title, extra = {}) => ({ date, title, detail: "", durationMin: 60, sessionTyp: "z1z2", ...extra });
const anker = (s, zeilen, opts) => pruefeVereinbarungen(s, zeilen, "amateur", opts).filter((v) => v.art === "anker");

// ── DER ANKER ───────────────────────────────────────────────────────────────

test("Anker: die VO2max-Einheit vom 15.11. am Longrun-Sonntag ist ein harter Verstoss", () => {
  const v = anker(FYNN, [z(SA, "Schwelle 3x10", { sessionTyp: "schwelle" }), z(SO, "Bossi-Variation (VO2max)", { sessionTyp: "hit" })]);
  assert.equal(v.length, 1);
  assert.equal(v[0].datum, SO);
  assert.match(v[0].text, /Bossi-Variation \(VO2max\)" ist hart/);
  assert.equal(istWeicherVerstoss("anker"), false, "ein Anker wird nie gestrichen — auch im Taper kein Freispruch");
  // Ohne Session-Typ erkennt der Titel die harte Einheit.
  assert.equal(anker(FYNN, [z(SO, "VO2max-Intervalle 5x3", { sessionTyp: null })]).length, 1);
});

test("Anker erfuellt: ein lockerer Lauf, auch mit Kraft am Abend — und was sich nicht bestimmen laesst, sperrt nichts", () => {
  assert.deepEqual(anker(FYNN, [z(SO, "Longrun 70 Min")]), []);
  assert.deepEqual(anker(FYNN, [z(SO, "Lockerer Lauf 40 Min", { slot: "am" }), z(SO, "Kraft Rumpf", { sessionTyp: "kraft", slot: "pm" })]), []);
  assert.deepEqual(anker(FYNN, [z(SO, "Grundlage 70 Min")]), []);
});

test("Anker: nur Kraft oder ein Rad ersetzen den langen Lauf nicht", () => {
  const kraft = anker(FYNN, [z(SO, "Kraft Ganzkoerper", { sessionTyp: "kraft" })]);
  assert.equal(kraft.length, 1);
  assert.match(kraft[0].text, /keine lockere Einheit \(Laufen\) am Anker/);
  const rad = anker(FYNN, [z(SO, "Rad Z2 60 Min")]);
  assert.equal(rad.length, 1);
  assert.match(rad[0].text, /geplant ist "Rad Z2 60 Min"/);
  // Ein Anker ohne Sportart im Eintrag nimmt auch das Rad.
  const OHNE = normalisiereSkelett({ eintraege: [{ tag: "So", rolle: "grundlage", hinweis: "lang und locker", anker: true }] });
  assert.deepEqual(anker(OHNE, [z(SO, "Rad Z2 60 Min")]), []);
});

test("Anker: was der Athlet selbst gesetzt hat und ein Wettkampf gehen vor", () => {
  assert.deepEqual(anker(FYNN, [z(SO, "Bossi-Variation (VO2max)", { sessionTyp: "hit", pinned: true }), z(SO, "Kraft", { sessionTyp: "kraft" })]), []);
  assert.deepEqual(anker(FYNN, [z(SO, "Rad Z2", { pinned: true }), z(SO, "Kraft", { sessionTyp: "kraft" })]), []);
  assert.deepEqual(anker(FYNN, [z(SO, "Bossi-Variation (VO2max)", { sessionTyp: "hit" })], { ohnePaar: new Set([SO]) }), []);
});

test("Anker mit Tageshaelfte: die harte Einheit am Morgen eines Paars stoert den Abend-Anker nicht", () => {
  const PAAR = normalisiereSkelett({
    eintraege: [
      { tag: "So", slot: "am", rolle: "schluessel" },
      { tag: "So", slot: "pm", rolle: "grundlage", hinweis: "Longrun", anker: true },
    ],
  });
  assert.deepEqual(anker(PAAR, [z(SO, "Schwelle", { sessionTyp: "schwelle", slot: "am" }), z(SO, "Longrun", { slot: "pm" })]), []);
  assert.equal(anker(PAAR, [z(SO, "Schwelle", { sessionTyp: "schwelle", slot: "am" }), z(SO, "Schwelle 2", { sessionTyp: "schwelle", slot: "pm" })]).length, 1);
  // Nur der Grundlage-Anker wird inhaltlich geprueft — eine harte Einheit ist kein Muss.
  const SCHL = normalisiereSkelett({ eintraege: [{ tag: "Di", rolle: "schluessel", anker: true }] });
  assert.deepEqual(anker(SCHL, [z("2026-11-17", "Lockerer Lauf")]), []);
});

test("/plan, Zweitversuch und Edit-Werkzeug lesen denselben Befund: er ist ein Fehler", () => {
  const b = pruefePlan([z(SO, "Bossi-Variation (VO2max)", { sessionTyp: "hit" })], { einheiten: 0, gruppen: [] }, { skelett: FYNN });
  assert.ok(b.some((x) => x.vereinbarung === "anker" && x.stufe === "fehler"));
});

test("Kontextende: der Anker steht bei den festen Vereinbarungen — am Wettkampftag nicht", () => {
  const t = vereinbarungenAuftrag(FYNN, [SA, SO]);
  assert.match(t, /So 15\.11\.: Anker: Longrun, waechst woechentlich — eine lockere Einheit \(Laufen\), keine harte und nicht nur Kraft; wird nie gestrichen/);
  assert.doesNotMatch(vereinbarungenAuftrag(FYNN, [SO], "amateur", { ohnePaar: new Set([SO]) }), /Anker/);
  const SCHL = normalisiereSkelett({ eintraege: [{ tag: "Di", rolle: "schluessel", hinweis: "Intervalle", anker: true }] });
  assert.match(vereinbarungenAuftrag(SCHL, ["2026-11-17"]), /Anker: Intervalle — ein Qualitaetsreiz der Woche/);
});

// ── DER FREIWILLIGE FESTE TERMIN ─────────────────────────────────────────────

test("freiwillig gibt es nur am festen Termin, und eine neue Benennung behaelt es", () => {
  assert.equal(FYNN.eintraege.find((e) => e.tag === "Mi").freiwillig, true);
  assert.equal(normalisiereSkelett({ eintraege: [{ tag: "Di", rolle: "grundlage", freiwillig: true }] }).eintraege[0].freiwillig, undefined);
  const umbenannt = mergeSkelett(FYNN, [{ tag: "Mi", rolle: "fix", hinweis: "Matchli 18:30" }]);
  assert.equal(umbenannt.eintraege.find((e) => e.tag === "Mi").freiwillig, true, "weglassen macht keinen Pflichttermin");
  const fest = mergeSkelett(FYNN, [], [], { freiwilligAufheben: [{ tag: "Mi" }] });
  assert.equal(fest.eintraege.find((e) => e.tag === "Mi").freiwillig, undefined);
  const lauf = mergeSkelett(FYNN, [{ tag: "Mi", rolle: "grundlage" }]);
  assert.equal(lauf.eintraege.find((e) => e.tag === "Mi").freiwillig, undefined, "ein Lauf am Mittwoch ist kein Termin");
});

test("Normalisierung und Einzeltag erzwingen den freiwilligen Termin nicht — den verbindlichen schon", () => {
  const plan = [{ date: MI, day: "Mi", title: "Lockerer Lauf", detail: "", watchEligible: true, sessionTyp: "z1z2", durationMin: 45 }];
  const frei = normalisierePlan(plan, { von: MI, tage: 1, skelett: FYNN });
  assert.deepEqual(frei.bericht.fixErgaenzt, []);
  assert.ok(!frei.workouts.some((w) => /Matchli/.test(w.title)));
  const pflicht = normalisierePlan(plan, { von: MI, tage: 1, skelett: PFLICHT });
  assert.deepEqual(pflicht.bericht.fixErgaenzt, [MI]);
  // Derselbe Weg nach "clear" im Edit-Werkzeug (ergaenzeFixenTermin).
  assert.equal(fehlenderFixTermin([], FYNN, "Mi", [], MI), null);
  assert.notEqual(fehlenderFixTermin([], PFLICHT, "Mi", [], MI), null);
});

test("planSanity: ein fehlender freiwilliger Termin ist kein Fehler, der Abgleich meldet keine Abweichung", () => {
  const woche = ["2026-11-16", "2026-11-17", MI, "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"].map((d) => z(d, "Lockerer Lauf"));
  const frei = pruefePlan(woche, { einheiten: 0, gruppen: [] }, { skelett: FYNN });
  assert.ok(!frei.some((b) => b.stufe === "fehler" && /Matchli/.test(b.text)));
  const pflicht = pruefePlan(woche, { einheiten: 0, gruppen: [] }, { skelett: PFLICHT });
  assert.ok(pflicht.some((b) => b.stufe === "fehler" && /Matchli/.test(b.text)));
  const tag = [{ date: MI, day: "Mi", sessionTyp: "z1z2", title: "Lockerer Lauf" }];
  const ctx = { blockwoche: false, taper: false, level: "amateur" };
  assert.deepEqual(skelettAbgleich(FYNN, tag, ctx), []);
  assert.equal(skelettAbgleich(PFLICHT, tag, ctx).length, 1);
});

test("harter Tag: der freiwillige Termin zaehlt nur, wenn er im Plan steht", () => {
  const abstand = (skelett) =>
    baueWochenKontext({
      profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1990, weeklyGoalHours: 6, trainingSkeleton: skelett },
      races: [],
      heute: "2026-11-16",
      aktivitaeten: [],
    }).kontext.abstand;
  assert.equal(abstand(FYNN).harterFixTag(MI), false, "eine Woche ohne Matchli hat am Mittwoch keinen harten Tag");
  assert.equal(abstand(PFLICHT).harterFixTag(MI), true);
  // Die Kraft-Sicherung: an einem Tag mit festem Termin ist eine Krafteinheit meist der
  // Termin selbst und weicht nie — beim freiwilligen nur, wenn er im Plan steht.
  const kraft = (skelett) =>
    baueWochenKontext({
      profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1990, weeklyGoalHours: 6, trainingSkeleton: skelett },
      races: [],
      heute: "2026-11-16",
      aktivitaeten: [],
    }).kontext.kraftAbstand;
  assert.equal(kraft(FYNN).fixTag(MI), false);
  assert.equal(kraft(PFLICHT).fixTag(MI), true);
  // Steht es im Plan, zaehlt es ueber seine Zeile.
  const k = { heute: "2026-11-16", mindestTage: 2, harterFixTag: abstand(FYNN).harterFixTag };
  assert.equal(harteTage([{ date: MI, title: "Matchli (freiwillig)", sessionTyp: "fix" }], k).get(MI)?.gegeben, true);
  assert.equal(harteTage([{ date: MI, title: "Lockerer Lauf", sessionTyp: "z1z2" }], k).get(MI)?.gegeben ?? false, false);
});

test("Kontext und Werkzeug: das Skelett sagt FREIWILLIG, der Auftrag erzwingt nichts, der Coach kann es setzen", () => {
  const text = renderSkelett(FYNN);
  assert.match(text, /^Mi\|-\|fix\|\|Matchli \(freiwillig\)\|FREIWILLIG$/m);
  assert.match(text, /Freiwillige feste Termine \(FREIWILLIG: Mi Matchli \(freiwillig\)\): er geht hin, wenn es passt/);
  assert.doesNotMatch(renderSkelett(PFLICHT), /FREIWILLIG/);
  assert.match(vereinbarungenAuftrag(FYNN, [MI]), /freiwilliger fester Termin \(Matchli \(freiwillig\)\) — er geht hin, wenn es passt/);
  assert.match(vereinbarungenAuftrag(PFLICHT, [MI]), /fester Termin \(Matchli\), nicht verschiebbar/);
  const eintrag = SETTINGS_TOOL.input_schema.properties.trainingSkeleton.items;
  assert.equal(eintrag.properties.freiwillig.type, "boolean", "ohne die Eigenschaft lehnt additionalProperties das Feld ab");
  assert.equal(eintrag.additionalProperties, false);
});
