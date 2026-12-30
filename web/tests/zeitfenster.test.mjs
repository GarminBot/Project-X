// Wann er ein Geraet oder einen Ort hat (Regelart «fenster», R-131, Validator 31).
//
// Der Anlass: «hab kein Rad an der Arbeit», «morgens und mittags kann ich nicht auf die Rolle» stand
// als Satz im Gedaechtnis, und die Planung legte weiter eine Rolleneinheit auf den Morgen. Jetzt
// steht es als feste Regel im Wochenskelett: das Werkzeug lehnt ab, der Planlauf legt um, und die
// Pruefung meldet, was uebrig bleibt. Beispiele frei erfunden.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const { normalisiereRegeln, regelText, regelZeilen, mergeRegeln, aeltereVorgaben } = await import("../lib/festeRegeln.ts");
const { festeRegelnAuftrag, kraftVerbotenAm, nebenDemFenster, regelVerstoesse, setzeRegelnDurch, verbotenAm } = await import("../lib/festeRegelnPruefung.ts");
const { regelArt, schonAlsRegel } = await import("../lib/engines/regelErkennung.ts");
const { gegenFenster } = await import("../lib/planVorgabe.ts");
const { normalisiereSkelett } = await import("../lib/skeleton.ts");
const { pruefePlan, wochenBilanzenFuer } = await import("../lib/planSanity.ts");
const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");

// Mo 01.02.2027 bis So 07.02.2027.
const [MO, DI, MI, DO, FR, SA, SO] = Array.from({ length: 7 }, (_, i) => shiftIsoDate("2027-02-01", i));
const WERKTAGE = ["Mo", "Di", "Mi", "Do", "Fr"];
const K = { heute: MO };
const f = (o) => ({ art: "fenster", einheit: "rad", ...o });
const eine = (r) => normalisiereRegeln([r]);
const RAD_ABENDS = eine(f({ wann: [{ tage: WERKTAGE, abUhr: "17:00" }, { tage: ["Sa", "So"] }], ort: "Rad steht zu Hause", wortlaut: "kein rad bei der arbeit" }));
const z = (date, title, sessionTyp = "z1z2", o = {}) => ({ date, title, detail: "", sessionTyp, durationMin: 60, slot: "ganztags", startTime: null, ...o });
const rad = (date, o = {}) => z(date, "Rad locker", "z1z2", o);
const lauf = (date, o = {}) => z(date, "Lockerer Lauf", "z1z2", o);
const kraft = (date, o = {}) => z(date, "Krafttraining", "kraft", o);
const ERSATZ = { leichteKraft: (x) => ({ ...x, title: "Kraft leicht" }), locker: (x) => ({ ...x, title: "Locker", sessionTyp: "z1z2" }) };
const LEER = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
const skelettMit = (regeln, o = {}) => normalisiereSkelett({ eintraege: [], ausschluesse: [], festeRegeln: regeln, gesetztAm: "2027-01-10T00:00:00Z", quelle: "chat", ...o });

// ── LESEN UND MERKEN ────────────────────────────────────────────────────────

test("Der Satz nennt Tage, Zeit und Grund, wie der Athlet es liest", () => {
  assert.equal(regelText(RAD_ABENDS[0]), "Radfahren nur Mo–Fr ab 17:00 Uhr; Sa, So ganztags (Rad steht zu Hause)");
  assert.equal(regelText(eine(f({ wann: [{ tage: ["So", "Sa"] }], mit: ["Rolle"] }))[0]), "Radfahren (Rolle) nur Sa, So");
  assert.equal(regelText(eine(f({ wann: [{ tage: ["Sa", "So"] }], ausser: ["Rolle"] }))[0]), "Radfahren (ausser Rolle) nur Sa, So");
  assert.equal(regelText(eine(f({ einheit: "kraft", wann: [{ tage: ["Mo", "Mi", "Do", "Fr"], abUhr: "6:30", bisUhr: "8:00" }] }))[0]), "Kraft nur Mo, Mi–Fr 06:30–08:00 Uhr");
  assert.equal(regelText(eine(f({ einheit: "lauf", wann: [{ bisUhr: "08:00" }] }))[0]), "Laufen nur bis 08:00 Uhr");
  // Ein Datum steht in Klammern, sonst laese es sich als Teil der Uhrzeit.
  assert.equal(regelText(eine(f({ einheit: "schwimmen", wann: [], bis: "2027-02-28", ort: "Hallenbad zu" }))[0]), "Keine Schwimmeinheit (Hallenbad zu, bis 2027-02-28)");
  assert.match(regelZeilen(RAD_ABENDS)[0], /«kein rad bei der arbeit».*\[fenster-rad\]$/);
});

test("Ist ein einziges Fenster unlesbar, faellt die ganze Regel weg, statt einen Tag zu sperren", () => {
  const gut = { tage: WERKTAGE, abUhr: "17:00" };
  for (const wann of [
    undefined, null, "abends", { abUhr: "17:00" },
    [gut, { tage: ["Sa"], abUhr: "25:00" }], [gut, { tage: ["Sa"], bisUhr: "25:00" }], [gut, { tage: ["Sa"], abUhr: "9:60" }], [gut, { tage: ["Samstag"] }], [gut, { tage: ["Sa", "Sonntag"] }],
    [gut, { tage: [] }], [gut, {}], [gut, null], [{ abUhr: "17:00", bisUhr: "09:00" }], [{ abUhr: "17:00", bisUhr: "17:00" }],
    [{ tage: [...WERKTAGE, "Sa", "So"] }], [{ abUhr: "00:00" }], [{ bisUhr: "24:00" }],
  ]) assert.deepEqual(eine(f({ wann })), [], JSON.stringify(wann));
  assert.deepEqual(eine(f({ wann: [gut], einheit: "yoga" })), []);
  // «Gar kein Training» ist eine Pause, keine Regel. Mit Fenster ist es eine.
  assert.deepEqual(eine(f({ einheit: "training", wann: [] })), []);
  assert.equal(eine(f({ einheit: "training", wann: [gut] })).length, 1);
  // Ein Geraet, das nicht zu lesen ist, machte aus der Rolle das ganze Radfahren.
  assert.deepEqual(eine(f({ wann: [gut], mit: ["MTB"] })), []);
  assert.deepEqual(eine(f({ wann: [gut], ausser: ["MTB"] })), []);
  assert.equal(eine(f({ wann: [gut], mit: [], ausser: null })).length, 1);
  // Leere Angaben eines Modells zaehlen nicht, Uhrzeiten werden vereinheitlicht.
  assert.deepEqual(eine(f({ wann: [{ tage: null, abUhr: "7:05", bisUhr: "" }] }))[0].wann, [{ abUhr: "07:05" }]);
  assert.deepEqual(eine(f({ wann: [{ tage: [...WERKTAGE, "Sa", "So"], abUhr: "17:00", bisUhr: "24:00" }] }))[0].wann, [{ abUhr: "17:00" }]);
});

test("Neue Zeiten ersetzen die alten, ein anderes Geraet und eine befristete Sperre stehen daneben", () => {
  const merge = (alt, neu, aufheben = []) => normalisiereRegeln(mergeRegeln(alt, neu, aufheben, "2027-02-01"));
  const neu = merge(RAD_ABENDS, eine(f({ wann: [{ abUhr: "16:00" }] })));
  assert.deepEqual(neu.map((r) => [r.id, r.wann]), [["fenster-rad", [{ abUhr: "16:00" }]]], "nur die neue");
  const rolle = merge(RAD_ABENDS, eine(f({ mit: ["rolle"], wann: [{ tage: ["Sa"] }] })));
  assert.deepEqual(rolle.map((r) => r.id), ["fenster-rad", "fenster-rad-rolle"]);

  const dauernd = eine(f({ einheit: "schwimmen", wann: [{ tage: ["Di", "Do"], abUhr: "18:00" }] }));
  const zu = eine(f({ einheit: "schwimmen", wann: [], bis: "2027-02-28" }));
  const beide = merge(dauernd, zu);
  assert.deepEqual(beide.map((r) => r.id), ["fenster-schwimmen", "fenster-schwimmen-bis-2027-02-28"]);
  // Doch schon am 20. offen: ersetzt die Sperre. Die Revision im April steht daneben.
  const frueher = merge(beide, eine(f({ einheit: "schwimmen", wann: [], bis: "2027-02-19" })));
  assert.deepEqual(frueher.map((r) => r.bis ?? null), [null, "2027-02-19"]);
  const april = merge(beide, eine(f({ einheit: "schwimmen", wann: [], ab: "2027-04-05", bis: "2027-04-18" })));
  assert.deepEqual(april.map((r) => r.bis ?? null), [null, "2027-02-28", "2027-04-18"]);
  // Und eine andere Sportart loest nichts ab.
  assert.equal(merge(beide, eine(f({ einheit: "kraft", wann: [], bis: "2027-02-19" }))).length, 3);
  assert.deepEqual(merge(beide, [], ["fenster-schwimmen-bis-2027-02-28"]).map((r) => r.id), ["fenster-schwimmen"]);
});

// ── PRUEFEN ─────────────────────────────────────────────────────────────────

test("Mit Startzeit zaehlt die Uhr, sonst die Tageshaelfte, ohne beides nur Tag und Laenge", () => {
  const abends = RAD_ABENDS[0];
  const lage = (o, r = abends) => nebenDemFenster({ date: DI, slot: "ganztags", startTime: null, durationMin: 60, ...o }, r);
  assert.equal(lage({}), null, "ganztags ohne Uhrzeit");
  assert.equal(lage({ slot: "am" }), "zeit");
  assert.equal(lage({ slot: "pm" }), null);
  assert.equal(lage({ slot: null }), null);
  assert.equal(lage({ startTime: "16:45" }), "zeit");
  assert.equal(lage({ startTime: "17:00" }), null);
  assert.equal(lage({ slot: "am", startTime: "18:00" }), null, "die genaue Zeit geht vor");
  assert.equal(lage({ date: SA, slot: "am" }), null);
  // Ohne Ende gesagt: eine lange Einheit am spaeten Abend scheitert nicht an Mitternacht.
  assert.equal(lage({ startTime: "22:30", durationMin: 120 }), null);

  const mittag = eine(f({ einheit: "kraft", wann: [{ tage: ["Di"], abUhr: "11:30", bisUhr: "13:00" }] }))[0];
  assert.equal(lage({ slot: "am" }, mittag), "zeit", "eine halbe Stunde vor zwoelf ist kein Vormittag");
  assert.equal(lage({ slot: "pm" }, mittag), null);
  assert.equal(lage({ startTime: "12:15" }, mittag), "zeit", "erst um 13:15 fertig");
  assert.equal(lage({ startTime: "12:00" }, mittag), null);
  assert.equal(lage({ durationMin: 91 }, mittag), "lang");
  assert.equal(lage({ durationMin: 90 }, mittag), null);
  assert.equal(lage({ durationMin: null }, mittag), null);
  assert.equal(lage({ date: MI }, mittag), "tag");
  const kurz = eine(f({ einheit: "kraft", wann: [{ abUhr: "12:00", bisUhr: "12:45" }] }))[0];
  assert.deepEqual([lage({ slot: "pm", durationMin: 40 }, kurz), lage({ slot: "am", durationMin: 40 }, kurz)], [null, "zeit"], "auch ein kurzes Fenster zaehlt");
  // Zwei Fenster am Tag: die Einheit muss in eines davon passen, nicht in beide zusammen.
  const zwei = eine(f({ wann: [{ abUhr: "06:00", bisUhr: "07:00" }, { abUhr: "18:00", bisUhr: "20:00" }] }))[0];
  assert.deepEqual([lage({ startTime: "06:00" }, zwei), lage({ startTime: "18:30", durationMin: 90 }, zwei), lage({ slot: "am", durationMin: 90 }, zwei), lage({ durationMin: 150 }, zwei)], [null, null, "zeit", "lang"]);
});

test("Gemeldet wird nur diese Sportart, an diesem Tag, solange die Regel gilt", () => {
  const plan = [rad(DI, { slot: "am" }), kraft(DI, { slot: "pm" }), lauf(MI, { startTime: "07:00" }), rad(SA, { slot: "am" })];
  const v = regelVerstoesse(plan, RAD_ABENDS, K);
  assert.deepEqual(v.map((x) => [x.datum, x.titel, x.fest]), [[DI, "Rad locker", false]]);
  assert.match(v[0].text, /Di 02\.02\. \("Rad locker" am Vormittag\).*Radfahren nur Mo–Fr ab 17:00 Uhr.*kein rad bei der arbeit.*Leg sie in ihr Zeitfenster/);
  assert.match(v[0].athletenText, /^Am Di 02\.02\. steht «Rad locker» am Vormittag, aber es gilt: Radfahren nur Mo–Fr ab 17:00 Uhr/);
  // Ein fremder Termin und ein Wettkampf haben ihre eigene Zeit, eine ausgefallene Einheit keine mehr.
  for (const o of [{ sessionTyp: "fix" }, { sessionTyp: "wettkampf" }, { outcome: "ausgefallen" }]) assert.equal(regelVerstoesse([rad(DI, { slot: "am", ...o })], RAD_ABENDS, K).length, 0, JSON.stringify(o));
  assert.equal(regelVerstoesse([rad(DI, { slot: "am", pinned: true })], RAD_ABENDS, K)[0].fest, true);
  // Vor heute und ausserhalb der Gueltigkeit.
  assert.equal(regelVerstoesse([rad(DI, { slot: "am" })], RAD_ABENDS, { heute: MI }).length, 0);
  const bald = eine(f({ wann: [], ab: MI, bis: DO }));
  assert.deepEqual(regelVerstoesse([rad(DI), rad(MI), rad(DO), rad(FR)], bald, K).map((x) => x.datum), [MI, DO]);
  assert.match(regelVerstoesse([rad(MI)], bald, K)[0].text, /Nimm eine andere Sportart/);
  assert.match(regelVerstoesse([rad(MI)], eine(f({ wann: [{ tage: ["Sa"] }] })), K)[0].text, /Tag mit Fenster/);
  assert.match(regelVerstoesse([rad(MI, { durationMin: 80 })], eine(f({ wann: [{ abUhr: "12:00", bisUhr: "13:00" }] })), K)[0].text, /60 Minuten lang/);
});

test("Ein Geraet: «Rolle» trifft nur die Rolle, «ausser Rolle» alles andere", () => {
  const rolle = (o = {}) => rad(DI, { detail: "60 Minuten auf der Rolle, locker.", ...o });
  const nurWochenende = (o) => eine(f({ wann: [{ tage: ["Sa", "So"] }], ...o }));
  const zahl = (zeile, regeln) => regelVerstoesse([zeile], regeln, K).length;
  assert.deepEqual([zahl(rolle(), nurWochenende({ mit: ["rolle"] })), zahl(rad(DI), nurWochenende({ mit: ["rolle"] }))], [1, 0]);
  assert.deepEqual([zahl(rolle(), nurWochenende({ ausser: ["rolle"] })), zahl(rad(DI), nurWochenende({ ausser: ["rolle"] }))], [0, 1]);
  // Verneint oder nur als Wortteil ist es nicht das Geraet.
  assert.equal(zahl(rad(DI, { detail: "Draussen, nicht auf der Rolle." }), nurWochenende({ mit: ["rolle"] })), 0);
  assert.equal(zahl(rad(DI, { detail: "Danach fünf Minuten Faszienrolle." }), nurWochenende({ mit: ["rolle"] })), 0);
});

// ── RICHTEN, WAS OHNE MODELL GEHT ───────────────────────────────────────────

const richte = (zeilen, regeln = RAD_ABENDS, k = K) => {
  const r = setzeRegelnDurch(zeilen, regeln, k, ERSATZ);
  return { lage: r.zeilen.map((x) => [x.title, x.slot, x.startTime]), was: r.geaendert.map((g) => `${g.was}:${g.vorher}`) };
};

test("Rad morgens, Lauf abends: die beiden tauschen, jede Einheit bleibt", () => {
  assert.deepEqual(richte([rad(DI, { slot: "am" }), lauf(DI, { slot: "pm" })]), {
    lage: [["Rad locker", "pm", null], ["Lockerer Lauf", "am", null]],
    was: ["zeit:Rad locker", "zeit:Lockerer Lauf"],
  });
  // Mit Uhrzeiten: jede uebernimmt die der anderen, die des Rades liegt danach in seinem Fenster.
  assert.deepEqual(richte([rad(DI, { slot: "am", startTime: "06:30" }), lauf(DI, { slot: "pm", startTime: "16:00" })]).lage, [["Rad locker", "pm", "17:00"], ["Lockerer Lauf", "am", "06:30"]]);
  // Hat nur die eine eine Uhrzeit, wird fuer die andere keine erfunden.
  assert.deepEqual(richte([rad(DI, { slot: "am" }), lauf(DI, { slot: "pm", startTime: "18:30" })]).lage, [["Rad locker", "pm", "18:30"], ["Lockerer Lauf", "am", null]]);
});

test("Allein am Tag wandert nur die Uhrzeit oder die Tageshaelfte", () => {
  assert.deepEqual(richte([rad(DI, { slot: "am" })]).lage, [["Rad locker", "pm", null]]);
  assert.deepEqual(richte([rad(DI, { startTime: "07:00" })]).lage, [["Rad locker", "ganztags", "17:00"]]);
  assert.deepEqual(richte([rad(DI, { slot: "pm", startTime: "13:00" }), lauf(DI, { slot: "am" })]).lage, [["Rad locker", "pm", "17:00"], ["Lockerer Lauf", "am", null]]);
  // Bis 08:00 fertig: eine Stunde Kraft beginnt spaetestens um sieben.
  const frueh = eine(f({ einheit: "kraft", wann: [{ bisUhr: "08:00" }] }));
  assert.deepEqual(richte([kraft(DI, { startTime: "18:00" })], frueh), { lage: [["Krafttraining", "ganztags", "07:00"]], was: ["zeit:Krafttraining"] });
  // Vom Abend auf den Morgen: eine Uhrzeit aus der falschen Haelfte gibt es nicht.
  assert.deepEqual(richte([kraft(DI, { slot: "pm", startTime: "18:00" })], frueh).lage, [["Krafttraining", "am", "07:00"]]);
  // Ein Ruhetag daneben ist keine zweite Einheit, und zwei Zeilen teilen sich nie eine Tageshaelfte.
  const ruhe = (slot) => z(DI, "Ruhetag", "ruhe", { slot, durationMin: 0 });
  assert.deepEqual(richte([rad(DI, { slot: "am" }), ruhe("ganztags")]).lage, [["Rad locker", "pm", null], ["Ruhetag", "ganztags", null]]);
  assert.deepEqual(richte([rad(DI, { slot: "am" }), ruhe("pm")]).lage, [["Rad locker", "pm", null], ["Ruhetag", "am", null]]);
});

test("Was fest steht, bleibt: die Einheit selbst und die andere im Tausch", () => {
  const bleibt = (zeilen, regeln) => assert.deepEqual(richte(zeilen, regeln), { lage: zeilen.map((x) => [x.title, x.slot, x.startTime]), was: [] });
  bleibt([rad(DI, { slot: "am", pinned: true }), lauf(DI, { slot: "pm" })]);
  bleibt([rad(DI, { slot: "am", fest: true }), lauf(DI, { slot: "pm" })]);
  for (const o of [{ pinned: true }, { fest: true }, { sessionTyp: "fix" }]) bleibt([rad(DI, { slot: "am" }), lauf(DI, { slot: "pm", ...o })]);
  // Beide brauchen den Abend: der Tausch loeste die eine Regel und braeche die andere.
  bleibt([rad(DI, { slot: "am" }), lauf(DI, { slot: "pm" })], [...RAD_ABENDS, ...eine(f({ einheit: "lauf", wann: [{ abUhr: "17:00" }] }))]);
  // Daneben eine Einheit ohne Tageshaelfte: ob dort Platz ist, weiss der Code nicht.
  bleibt([rad(DI, { slot: "am" }), lauf(DI)]);
  // Am Tag ohne Fenster ist es eine Trainingsentscheidung: gemeldet, nicht geaendert.
  bleibt([rad(MI)], eine(f({ wann: [{ tage: ["Sa"] }] })));
  bleibt([rad(MI, { slot: "am", durationMin: 90 })], eine(f({ wann: [{ abUhr: "18:00", bisUhr: "19:00" }] })));
});

test("Kraft an einem Tag ohne Fenster faellt weg, und ihr Ersatz sucht sich einen Tag mit Fenster", () => {
  const gym = eine(f({ einheit: "kraft", wann: [{ tage: ["Mo", "Do"] }] }));
  assert.deepEqual(richte([kraft(MI), lauf(DO)], gym), { lage: [["Lockerer Lauf", "ganztags", null]], was: ["gestrichen:Krafttraining"] });
  assert.deepEqual([MO, MI, DO, SA].map((d) => kraftVerbotenAm(d, [], gym, K)), [false, true, false, true]);
  // Dieselbe Frage fuer eine andere Sportart, und eine Regel nur fuer die Rolle sperrt das Rad nicht.
  const nurWe = (o) => eine(f({ wann: [{ tage: ["Sa", "So"] }], ...o }));
  assert.deepEqual([verbotenAm(rad(DI), [], nurWe({}), K), verbotenAm(rad(SA), [], nurWe({}), K), verbotenAm(rad(DI), [], nurWe({ mit: ["rolle"] }), K)], [true, false, false]);
});

// ── PLANUNG UND PRUEFUNG ────────────────────────────────────────────────────

test("Der Auftrag an die Planung nennt die Regel und was sie fuer Doppeltage heisst", () => {
  const text = festeRegelnAuftrag(RAD_ABENDS, MO, SO);
  assert.match(text, /- Radfahren nur Mo–Fr ab 17:00 Uhr; Sa, So ganztags \(Rad steht zu Hause\)\. Seine Worte: «kein rad bei der arbeit»/);
  assert.match(text, /Zu den Zeitfenstern/);
  assert.doesNotMatch(festeRegelnAuftrag(eine({ art: "ohne", begriffe: ["burpees"] }), MO, SO), /Zeitfenster/);
  assert.equal(festeRegelnAuftrag(eine(f({ wann: [], bis: "2027-01-31" })), MO, SO), "", "vorbei");
});

test("pruefePlan (Validator 31): neben dem Fenster und laenger als das Fenster ist ein Fehler", () => {
  const ctx = (regeln) => ({ skelett: skelettMit(regeln), wochen: { heute: MO, soll: () => ({ kraft: null, qualitaet: null, ausnahmen: [] }), vergangenesGeliefert: true }, abstand: { mindestTage: 2 } });
  const befunde = (zeilen, regeln) => pruefePlan(zeilen, LEER, ctx(regeln)).filter((b) => b.festeRegel).map((b) => [b.datum, b.stufe]);
  assert.deepEqual(befunde([lauf(MO), rad(DI, { slot: "am" }), kraft(DI, { slot: "pm" })], RAD_ABENDS), [[DI, "fehler"]]);
  assert.deepEqual(befunde([lauf(MO), kraft(DI, { slot: "am" }), rad(DI, { slot: "pm" })], RAD_ABENDS), []);
  const kurz = eine(f({ wann: [{ abUhr: "18:00", bisUhr: "19:00" }] }));
  assert.deepEqual([befunde([rad(DI, { durationMin: 90 })], kurz), befunde([rad(DI, { durationMin: 60 })], kurz)], [[[DI, "fehler"]], []]);
});

test("Den Platz fuer das gewuenschte Rad und fuer die harte Einheit sucht der Vertrag nur in den Fenstern", () => {
  const woche = [lauf(MO), z(DI, "Ruhetag", "ruhe", { durationMin: 0 }), lauf(MI), lauf(DO), z(FR, "Ruhetag", "ruhe", { durationMin: 0 }), lauf(SA), lauf(SO, { durationMin: 90 })];
  const soll = () => ({ kraft: null, qualitaet: { min: 2, max: 2, vereinbart: true }, sportarten: [{ sport: "cycling", familie: "rad", name: "Rad", min: 1, weich: true }], ausnahmen: [] });
  const bilanz = (regeln) => wochenBilanzenFuer(woche, { skelett: skelettMit(regeln), wochen: { heute: MO, soll, vergangenesGeliefert: true }, abstand: { mindestTage: 2 } })[0];
  const ohne = bilanz([]);
  assert.equal(ohne.sportarten[0].platz, DI);
  assert.ok(ohne.qualitaet.platz.includes(DI) && ohne.qualitaet.platz.includes(SA));
  assert.equal(bilanz(eine(f({ wann: [{ tage: ["Fr", "Sa"] }] }))).sportarten[0].platz, FR);
  assert.equal(bilanz(eine(f({ wann: [] }))).sportarten[0].platz, null);
  assert.equal(bilanz(eine(f({ einheit: "schwimmen", wann: [] }))).sportarten[0].platz, DI, "eine andere Sportart sperrt nichts");
  assert.deepEqual(bilanz(eine(f({ einheit: "hart", wann: [{ tage: ["Sa", "So"] }] }))).qualitaet.platz.filter((d) => ![SA, SO].includes(d)), []);
});

test("Steht im Wochenskelett noch das Gegenteil, sagt es der Coach", () => {
  const s = (regeln) => skelettMit(regeln, { eintraege: [
    { tag: "Di", slot: "am", rolle: "grundlage", sport: "cycling", hinweis: "Rolle locker" },
    { tag: "Di", slot: "pm", rolle: "athletik" },
    { tag: "Mi", rolle: "grundlage", sport: "cycling", hinweis: "Rad draussen" },
    { tag: "Sa", rolle: "fix", sport: "cycling", hinweis: "Social Ride" },
  ] });
  assert.deepEqual(gegenFenster(s(RAD_ABENDS)), ["Di am Rolle locker"]);
  assert.deepEqual(gegenFenster(s(eine(f({ wann: [{ tage: ["So"] }] })))), ["Di am Rolle locker", "Mi Rad draussen"], "der Social Ride hat seine eigene Zeit");
  assert.deepEqual(gegenFenster(s(eine(f({ wann: [{ tage: ["So"] }], mit: ["rolle"] })))), ["Di am Rolle locker"]);
  assert.deepEqual(gegenFenster(s(eine(f({ wann: [{ tage: ["So"] }], ausser: ["rolle"] })))), ["Mi Rad draussen"]);
  assert.deepEqual(gegenFenster(s(eine(f({ wann: [], bis: "2027-02-28" })))), [], "eine befristete Sperre aendert die Struktur nicht");
  assert.deepEqual(gegenFenster(null), []);
});

// ── ERKENNEN, WAS NUR IM GEDAECHTNIS STEHT ──────────────────────────────────

test("Ein Zeitfenster im Gedaechtnis erkennt der Code, eine Beschreibung laesst er in Ruhe", () => {
  for (const s of ["Rad ist nur abends möglich", "Kann morgens und mittags nicht auf die Rolle", "Maximalkraft immer abends", "Schwimmen nur am Di und Do", "Kein Lauftraining vor 9 Uhr", "Harte Läufe nicht morgens im Dunkeln", "Kein Training vor 8 Uhr", "Das Hallenbad ist bis Ende Februar zu", "Gym über die Feiertage geschlossen"]) assert.equal(regelArt(s), "festeRegeln", s);
  for (const s of ["Macht Krafttraining zu Hause mit Hanteln", "Di und Do Doppeltag: morgens Lauf, abends Kraft", "Isst abends gern Pasta", "Isst abends keine Pasta", "Hat nur abends Zeit", "Morgen kein Lauf", "Geht nach der Arbeit ins Gym", "Schläft am Wochenende länger"]) assert.equal(regelArt(s), null, s);
  assert.deepEqual([schonAlsRegel("Rad ist nur abends möglich", RAD_ABENDS), schonAlsRegel("Schwimmen nur am Di und Do", RAD_ABENDS), schonAlsRegel("Fährt gern Rad", RAD_ABENDS)], [true, false, false]);
  assert.equal(schonAlsRegel("Laufband nur am Wochenende", eine(f({ einheit: "lauf", mit: ["laufband"], wann: [{ tage: ["Sa", "So"] }] }))), true);
});

test("Aeltere Saetze zum selben Fenster gehoeren auf den Tisch, andere nicht", () => {
  const quellen = [{ woher: "Anweisungen", text: "Rad am Morgen ist kein Problem, da bin ich zu Hause. Kraft zweimal pro Woche. Fährt ein Rennrad mit Wattmesser." }];
  assert.deepEqual(aeltereVorgaben(quellen, { regeln: RAD_ABENDS, makroplan: false }).map((a) => a.satz), ["Rad am Morgen ist kein Problem, da bin ich zu Hause."]);
});

// ── AN DER DATENBANK ────────────────────────────────────────────────────────

const konten = [];
let db, users, athleteProfiles, planAenderungen, eq, repo, edit, settings, netz;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, planAenderungen } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  repo = await import("../lib/repo.ts");
  edit = await import("../lib/planEditTool.ts");
  settings = await import("../lib/settingsTool.ts");
  netz = await import("../lib/festeRegelnNetz.ts");
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});
const HEUTE = todayIsoZurich();
const tag = (n) => shiftIsoDate(HEUTE, n);
const ABENDS = { art: "fenster", einheit: "rad", wann: [{ abUhr: "17:00" }], ort: "kein Rad bei der Arbeit", wortlaut: "hab kein rad bei der arbeit" };

async function konto(regeln = [], o = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `fenster-${id}@test.invalid`, name: "Fenster", createdAt: new Date("2026-01-05T00:00:00Z") });
  const skelett = regeln.length || o.eintraege ? skelettMit(normalisiereRegeln(regeln), { gesetztAm: "2026-06-01T00:00:00Z", ...o }) : null;
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufen", level: "amateur", weeklyGoalHours: 6, birthYear: 1998, coachIntroCompleted: true, trainingSkeleton: skelett });
  return id;
}
const lege = (id, date, title, sessionTyp, o = {}) =>
  repo.setPlannedWorkout(id, date, { day: weekdayShortZurich(date), title, detail: `${title}, ruhig und gleichmässig.`, watchPlan: null, sessionTyp, durationMin: 60, slot: o.slot ?? "ganztags", startTime: o.startTime ?? null, vereinbart: o.vereinbart === true, note: "Test" });
const setze = (id, ops, text) => edit.executePlanEditTool(id, { reasoning: "", operations: ops }, text);
const op = (date, title, sessionTyp, o = {}) => ({ action: "set", date, title, detail: `${title}, ruhig und gleichmässig.`, sessionTyp, durationMin: 45, ...o });
const stand = async (id, date) => (await repo.getPlannedWorkoutsByDate(id, date)).map((w) => `${w.slot} ${w.startTime ?? "-"} ${w.title}`).sort();

test("Chat: das Rad am Vormittag setzt das Werkzeug nicht, am Abend schon", { skip: !LOKAL }, async () => {
  const id = await konto([ABENDS]);
  const nein = await setze(id, [op(tag(2), "Rad locker", "z1z2", { startTime: "07:00" })]);
  assert.match(nein, /Nichts geändert für/);
  assert.match(nein, /Radfahren nur ab 17:00 Uhr \(kein Rad bei der Arbeit\)/);
  assert.deepEqual(await stand(id, tag(2)), []);
  assert.match(await setze(id, [op(tag(2), "Rad locker", "z1z2", { startTime: "18:00" })]), /gesetzt/);
  assert.deepEqual(await stand(id, tag(2)), ["ganztags 18:00 Rad locker"]);
  // Dieselbe Zeit gilt fuer den Lauf nicht.
  assert.match(await setze(id, [op(tag(3), "Lockerer Lauf", "z1z2", { startTime: "07:00" })]), /gesetzt/);
});

test("Chat: am selben Tag umlegen prueft die neue Zeit, sein ausdrueckliches Ja geht vor", { skip: !LOKAL }, async () => {
  const id = await konto([ABENDS]);
  await lege(id, tag(2), "Rad locker", "z1z2", { startTime: "18:00" });
  const nein = await setze(id, [{ action: "move", date: tag(2), startTime: "07:00" }]);
  assert.match(nein, /Nichts verschoben/);
  assert.match(nein, /07:00/);
  assert.deepEqual(await stand(id, tag(2)), ["ganztags 18:00 Rad locker"]);
  assert.match(await setze(id, [{ action: "move", date: tag(2), startTime: "19:30" }]), /auf 19:30 Uhr/);
  const worte = "am Freitag hab ich frei, leg das Rad auf 7 Uhr morgens";
  assert.match(await setze(id, [{ action: "move", date: tag(2), startTime: "07:00", aufWunsch: "leg das Rad auf 7 Uhr morgens" }], worte), /auf 07:00 Uhr/);
  // Was schon daneben liegt, laesst sich trotzdem anders anpassen: nur NEU Gebrochenes haelt auf.
  assert.match(await setze(id, [{ action: "edit", date: tag(2), durationMin: 40 }]), /angepasst/);
  assert.deepEqual(await stand(id, tag(2)), ["ganztags 07:00 Rad locker"]);
});

test("Chat: der Tausch der Tageshaelften schiebt das Rad nicht auf den Morgen", { skip: !LOKAL }, async () => {
  const id = await konto([ABENDS]);
  await lege(id, tag(2), "Lockerer Lauf", "z1z2", { slot: "am" });
  await lege(id, tag(2), "Rad locker", "z1z2", { slot: "pm" });
  assert.match(await setze(id, [{ action: "swap", date: tag(2), toDate: tag(2) }]), /Nichts geändert, kein Tausch.*Radfahren nur ab 17:00 Uhr/s);
  assert.deepEqual(await stand(id, tag(2)), ["am - Lockerer Lauf", "pm - Rad locker"]);
  // Umgekehrt loest derselbe Tausch, was schon falsch liegt.
  await lege(id, tag(4), "Rad locker", "z1z2", { slot: "am" });
  await lege(id, tag(4), "Lockerer Lauf", "z1z2", { slot: "pm" });
  assert.doesNotMatch(await setze(id, [{ action: "swap", date: tag(4), toDate: tag(4) }]), /Nichts geändert/);
  assert.deepEqual(await stand(id, tag(4)), ["am - Lockerer Lauf", "pm - Rad locker"]);
});

test("Rueckt «Kraft abends» auf den Vormittag, faellt das «abends», im Plan und in der Nachricht", { skip: !LOKAL }, async () => {
  const { planMeldungText } = await import("../lib/planMeldung.ts");
  const { imGespraech, ungemeldeteAenderungen } = await import("../lib/planProtokoll.ts");
  const id = await konto([ABENDS]);
  await lege(id, tag(2), "Rad locker (morgens)", "z1z2", { slot: "am" });
  // Die zweite Einheit steht seit dem 27.12.2026 als Aenderung im Protokoll: hier ist sie Vorgeschichte.
  await imGespraech(() => lege(id, tag(2), "Kraft — Oberkörper abends", "kraft", { slot: "pm" }));
  assert.match((await netz.setzeRegelnImPlanDurch(id, HEUTE)).join(" "), /nach 12 Uhr/);
  assert.deepEqual(await stand(id, tag(2)), ["am - Kraft — Oberkörper", "pm - Rad locker"]);
  const text = planMeldungText(await ungemeldeteAenderungen(id), await repo.getPlannedWorkouts(id), HEUTE);
  assert.match(text, /«Rad locker» neu am Abend/);
  assert.match(text, /«Kraft — Oberkörper» neu am Morgen/);
  assert.doesNotMatch(text, / statt /);
  // Im Chat verschoben: dasselbe. Was zur neuen Haelfte passt, bleibt.
  await lege(id, tag(3), "Gehen (morgens) mit Antritten", "z1z2", { slot: "am" });
  await setze(id, [{ action: "move", date: tag(3), slot: "am", toSlot: "pm" }], "mach das am Abend");
  assert.deepEqual(await stand(id, tag(3)), ["pm - Gehen mit Antritten"]);
});

test("Einstellungen: gespeichert, im Plan umgelegt, im Protokoll, ohne den Plan neu zu bauen", { skip: !LOKAL }, async () => {
  const id = await konto([], { eintraege: [{ tag: "Mi", slot: "am", rolle: "grundlage", sport: "cycling", hinweis: "Rad locker" }, { tag: "Mi", slot: "pm", rolle: "athletik" }] });
  await lege(id, tag(2), "Rad locker", "z1z2", { slot: "am" });
  await lege(id, tag(2), "Lockerer Lauf", "z1z2", { slot: "pm" });
  await lege(id, tag(3), "Rad Grundlage", "z1z2", { slot: "am", vereinbart: true });
  await lege(id, tag(5), "Rad Ausfahrt", "z1z2", { startTime: "09:00" });
  const vorher = (await repo.getAthleteProfile(id)).trainingSkeleton.gesetztAm;
  const r = await settings.executeSettingsTool(id, { reasoning: "", festeRegeln: [ABENDS] });
  assert.match(r, /Im Plan schon angepasst: .*"Rad locker" jetzt nach 12 Uhr, "Lockerer Lauf" jetzt am Vormittag/);
  assert.match(r, /"Rad Ausfahrt" jetzt 17:00/);
  assert.match(r, /Noch gegen die Regel: .*Rad Grundlage/s, "die vereinbarte bleibt und wird genannt");
  assert.match(r, /IM WOCHENSKELETT STEHT ES NOCH ANDERS: Mi am Rad locker/);
  assert.deepEqual(await stand(id, tag(2)), ["am - Lockerer Lauf", "pm - Rad locker"]);
  assert.deepEqual(await stand(id, tag(3)), ["am - Rad Grundlage"]);
  assert.deepEqual(await stand(id, tag(5)), ["ganztags 17:00 Rad Ausfahrt"]);
  const profil = await repo.getAthleteProfile(id);
  assert.deepEqual(profil.trainingSkeleton.festeRegeln.map((x) => x.id), ["fenster-rad"]);
  assert.equal(profil.trainingSkeleton.gesetztAm, vorher);
  const protokoll = await db.select().from(planAenderungen).where(eq(planAenderungen.userId, id));
  const umgelegt = protokoll.filter((p) => /^Deine feste Regel: Radfahren nur ab 17:00 Uhr/.test(p.grund));
  assert.equal(umgelegt.length, 3, "zwei am Tauschtag, eine am freien Tag");
  // Ein zweiter Lauf aendert nichts mehr.
  assert.deepEqual(await netz.setzeRegelnImPlanDurch(id, HEUTE), []);
});

test("Einstellungen: gesperrte Tage nennt die Rueckmeldung, Unlesbares wird nicht gespeichert", { skip: !LOKAL }, async () => {
  const id = await konto();
  const wochentags = await settings.executeSettingsTool(id, { reasoning: "", festeRegeln: [{ ...ABENDS, wann: [{ tage: WERKTAGE, abUhr: "17:00" }] }] });
  assert.match(wochentags, /Damit ist Radfahren an Sa, So gesperrt/);
  const alle = await settings.executeSettingsTool(id, { reasoning: "", festeRegeln: [{ ...ABENDS, wann: [{ tage: WERKTAGE, abUhr: "17:00" }, { tage: ["Sa", "So"] }] }] });
  assert.doesNotMatch(alle, /gesperrt|WOCHENSKELETT STEHT/);
  const kaputt = await settings.executeSettingsTool(id, { reasoning: "", festeRegeln: [{ ...ABENDS, einheit: "schwimmen", wann: [{ tage: ["Di"], abUhr: "abends" }] }] });
  assert.match(kaputt, /nicht lesbar.*bei 'fenster' einheit und wann.*NICHT gespeichert/s);
  assert.deepEqual((await repo.getAthleteProfile(id)).trainingSkeleton.festeRegeln.map((r) => [r.id, r.wann.length]), [["fenster-rad", 2]]);
});
