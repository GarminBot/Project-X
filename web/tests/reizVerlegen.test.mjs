// Validator 30, erster Halbsatz: Qualitaet wird verschoben, nicht gestrichen (lib/reizVerlegen.ts,
// lib/harteTage.ts erzwingeAbstand). Alle Daten erfunden, ohne Datenbank.
import { test } from "node:test";
import assert from "node:assert/strict";
import { regelVerstoesse, setzeRegelnDurch } from "../lib/festeRegelnPruefung.ts";
import { abstandsVerstoesse, erzwingeAbstand } from "../lib/harteTage.ts";
import { abstandKontextAus, abstandZeilen } from "../lib/planSanity.ts";
import { freieReizTage, stehtRichtig, verlegeReiz } from "../lib/reizVerlegen.ts";
import { normalisiereSkelett } from "../lib/skeleton.ts";

// Mo 05.10. bis So 11.10.2026, danach die naechste Woche.
const [SO0, MO, DI, MI, DO, FR, SA, SO, MO2, DI2, MI2] = ["2026-10-04", "2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-10", "2026-10-11", "2026-10-12", "2026-10-13", "2026-10-14"];
const z = (date, sessionTyp, title, mehr = {}) => ({ date, slot: "ganztags", title, detail: "Text", sessionTyp, durationMin: 50, arbeitMin: null, startTime: null, ...mehr });
const hit = (date, mehr = {}) => z(date, "hit", "VO2max-Intervalle", { arbeitMin: 16, ...mehr });
const schwelle = (date, mehr = {}) => z(date, "schwelle", "Schwellenlauf", { arbeitMin: 24, ...mehr });
const locker = (date, mehr = {}) => z(date, "z1z2", "Lockerer Dauerlauf", mehr);
const lang = (date, mehr = {}) => z(date, "z1z2", "Langer Lauf", { durationMin: 100, ...mehr });
const ruhe = (date) => z(date, "ruhe", "Ruhetag", { durationMin: 0 });
const ctx = (mehr = {}, skelett = null) => ({
  wochen: { heute: MO, soll: () => ({ kraft: null, qualitaet: null, ausnahmen: [] }), vergangenesGeliefert: true, ...(mehr.wochen ?? {}) },
  abstand: { mindestTage: 2, ...(mehr.abstand ?? {}) },
  skelett: skelett ? normalisiereSkelett({ eintraege: [], ...skelett }) : null,
  ...(mehr.vorwoche ? { vorwoche: mehr.vorwoche } : {}),
});
/** Der Anlass wie im Netz: weniger Tage, die zu nah beieinanderliegen. */
const weniger = (zeilen, c) => {
  const zahl = (zs) => abstandsVerstoesse(abstandZeilen(zs, c), abstandKontextAus(c)).length;
  const bisher = zahl(zeilen);
  return (neu) => zahl(neu) < bisher;
};
const lege = (zeilen, datum, c = ctx()) => verlegeReiz(zeilen, datum, c, weniger(zeilen, c));
/** Der Anlass ist mit jedem anderen Tag behoben: hier zaehlt nur, was sich bewegen darf. */
const immer = (zeilen, datum, c = ctx()) => verlegeReiz(zeilen, datum, c, () => true);
const bild = (zeilen) => zeilen.map((x) => `${x.date.slice(8)}${x.slot === "ganztags" ? "" : x.slot} ${x.sessionTyp}`).sort();
const WOCHE = () => [locker(MO), hit(DI), schwelle(MI), locker(DO), locker(FR), ruhe(SA), lang(SO)];
/** Die letzte Sicherung wie im Planlauf und vor dem Schreiben: zuerst verlegen, sonst locker. */
const lockerer = (x) => ({ ...x, sessionTyp: "z1z2", title: "locker", arbeitMin: null });
const sichere = (zeilen, c = ctx(), davor = []) => erzwingeAbstand(zeilen, abstandKontextAus(c), lockerer, davor, (zs, d, behoben) => verlegeReiz(zs, d, c, behoben));

test("Zwei harte Tage nacheinander: die eine tauscht mit dem naechsten Tag derselben Woche, der 48 Stunden haelt", () => {
  const v = lege(WOCHE(), MI);
  assert.equal(v.auf, DO);
  assert.equal(v.vorher, "Schwellenlauf");
  assert.deepEqual(v.op, { action: "swap", date: MI, toDate: DO, vereinbart: false });
  assert.deepEqual(bild(v.zeilen), ["05 z1z2", "06 hit", "07 z1z2", "08 schwelle", "09 z1z2", "10 ruhe", "11 z1z2"]);
  // Es faellt nichts weg und nichts aendert seinen Inhalt.
  assert.equal(v.zeilen.length, 7);
  const neu = v.zeilen.find((x) => x.sessionTyp === "schwelle");
  assert.deepEqual([neu.title, neu.durationMin, neu.arbeitMin], ["Schwellenlauf", 50, 24]);
});

test("Der Wochentag einer neuen Zeile folgt dem Datum, wo es das Feld gibt", () => {
  const mitTag = WOCHE().map((x) => ({ ...x, day: "x" }));
  const v = lege(mitTag, MI);
  assert.equal(v.zeilen.find((x) => x.sessionTyp === "schwelle").day, "Do");
  assert.equal(v.zeilen.find((x) => x.date === MI).day, "Mi");
  assert.equal(v.zeilen.find((x) => x.date === FR).day, "x", "der Rest bleibt unberuehrt");
  assert.equal(lege(WOCHE(), MI).zeilen.some((x) => "day" in x), false, "und sonst kommt keines dazu");
});

test("Ein Trainingstag geht einem freien Tag vor, der naehere dem ferneren, bei gleichem Weg der spaetere", () => {
  // Frei am Donnerstag, Training am Freitag: warum der Donnerstag frei ist, weiss nur er.
  assert.equal(lege([locker(MO), hit(DI), schwelle(MI), ruhe(DO), locker(FR), locker(SA), lang(SO)], MI).auf, FR);
  // Steht nur noch der Ruhetag offen, nimmt er ihn: der Ruhetag wandert mit.
  const v = lege([locker(MO), hit(DI), schwelle(MI), ruhe(DO), lang(FR), locker(SA, { pinned: true }), locker(SO, { pinned: true })], MI);
  assert.equal(v.auf, DO);
  assert.equal(v.zeilen.find((x) => x.date === MI).sessionTyp, "ruhe");
  const mitte = [locker(MO), locker(DI, { pinned: true }), locker(MI, { pinned: true }), schwelle(DO), hit(FR, { pinned: true }), locker(SA), locker(SO)];
  assert.equal(lege(mitte, DO, ctx({ wochen: { heute: SO0 } })).auf, SO, "Montag und Sonntag liegen gleich weit weg");
});

test("Nie in die naechste Woche, nie auf heute oder davor, nie auf einen leeren Tag", () => {
  // Am Freitag und Samstag hart: danach kommt nur noch der Sonntag, und der traegt die lange Einheit.
  const ende = [locker(MO), locker(DI), locker(MI), locker(DO), hit(FR), schwelle(SA), lang(SO), locker(MO2), locker(DI2), locker(MI2)];
  assert.equal(lege(ende, SA, ctx({ wochen: { heute: DO } })), null);
  // Von vorn gesehen war Platz: Montag bis Mittwoch halten den Abstand zum Freitag.
  assert.equal(lege(ende, SA, ctx({ wochen: { heute: SO0 } })).auf, MI);
  assert.equal(lege(ende, SA, ctx({ wochen: { heute: MI } })), null, "heute steht nicht mehr zur Wahl");
  // Ein Tag ohne Zeile ist nicht geplant, kein freier Tag.
  assert.equal(lege([hit(DI), schwelle(MI)], MI), null);
  // Von heute darf sie weg, von gestern nicht mehr.
  const heute = (h) => immer([hit(DI), locker(MI), locker(DO), locker(FR)], DI, ctx({ wochen: { heute: h } }));
  assert.equal(heute(DI).auf, MI);
  assert.equal(heute(MI), null);
});

test("Was feststeht, bewegt sich nicht: vereinbart, Termin, Rennen, schon gemacht, Platzhalter", () => {
  const nurDo = (d) => [locker(MO), hit(DI), schwelle(MI), d, lang(FR), lang(SA), lang(SO)];
  assert.equal(lege(nurDo(locker(DO)), MI).auf, DO, "ohne Sperre geht es");
  for (const [warum, mehr] of [["vereinbart", { pinned: true }], ["fest", { fest: true }], ["gemacht", { outcome: "erledigt" }], ["Platzhalter", { herkunft: "standard" }], ["Termin", { sessionTyp: "fix", title: "Lauftreff" }], ["Rennen", { sessionTyp: "wettkampf", title: "Stadtlauf" }]]) {
    assert.equal(lege(nurDo(locker(DO, mehr)), MI), null, warum);
    if (mehr.sessionTyp) continue;
    const selbst = nurDo(locker(DO)).map((x) => (x.date === MI ? { ...x, ...mehr } : x));
    assert.equal(lege(selbst, MI), null, `die harte Einheit selbst: ${warum}`);
    // Auch nicht allein, wenn am selben Tag noch etwas Bewegliches steht.
    const zuZweit = [...nurDo(locker(DO)).filter((x) => x.date !== MI), schwelle(MI, { slot: "am", ...mehr }), locker(MI, { slot: "pm" })];
    assert.equal(immer(zuZweit, MI), null, `die harte Einheit neben einer anderen: ${warum}`);
  }
  // Am Ziel genuegt ein Festes von zweien, und der ganze Tag bleibt.
  const paarAmZiel = [locker(MO), hit(DI), schwelle(MI), locker(DO, { slot: "am" }), locker(DO, { slot: "pm", fest: true }), lang(FR), lang(SA), lang(SO)];
  assert.equal(lege(paarAmZiel, MI), null);
});

test("Steht neben der harten Einheit ein Rennen oder ein fester Termin, wechselt nur sie", () => {
  // Zum Rennen haelt sie danach selbst den Abstand, ein lockerer Termin verlangt keinen.
  for (const [typ, titel, auf] of [["wettkampf", "Stadtlauf", FR], ["fix", "Lauftreff", DO]]) {
    const v = immer([locker(MO), locker(DI), schwelle(MI, { slot: "am" }), z(MI, typ, titel, { slot: "pm" }), locker(DO), locker(FR), locker(SA), lang(SO)], MI);
    assert.deepEqual([v.auf, v.op.slot, v.op.toSlot], [auf, "am", "ganztags"], titel);
    assert.equal(v.zeilen.find((x) => x.title === titel).date, MI);
  }
});

test("Die lange Einheit bleibt, wo sie ist: nach dem Namen und nach der Dauer", () => {
  // Offen ist nur der Donnerstag.
  const woche = (d, rest) => [locker(MO), hit(DI), schwelle(MI), locker(DO, { durationMin: d }), locker(FR, { pinned: true, durationMin: rest }), ruhe(SA)].map((x) => (x.date === SA ? { ...x, pinned: true } : x));
  assert.equal(lege(woche(80, 50), MI), null, "die laengste lockere der Woche, auch wenn sie nicht so heisst");
  assert.equal(lege(woche(50, 80), MI).auf, DO);
  assert.equal(lege(woche(50, 50), MI).auf, DO, "sind alle gleich lang, ist keine davon die lange");
  // Ist die lange schon gelaufen, sind die uebrigen frei.
  const gelaufen = ctx({ wochen: { heute: DI }, vorwoche: [lang(MO)] });
  assert.equal(lege(woche(80, 50).slice(1), MI, gelaufen).auf, DO);
  // Ist sie ausgefallen, ist die laengste der uebrigen jetzt die lange.
  const ausgefallen = ctx({ wochen: { heute: DI }, vorwoche: [lang(MO, { outcome: "ausgefallen" })] });
  assert.equal(lege(woche(80, 50).slice(1), MI, ausgefallen), null);
  // Eine einzige lockere in der Woche ist keine lange.
  assert.equal(lege([hit(DI), schwelle(MI), locker(DO)], MI).auf, DO);
  // 90 Minuten auf dem Rad sind keine lange Einheit, solange daneben eine laengere steht.
  const rad = (date, min, mehr = {}) => z(date, "z1z2", "Grundlage Rad", { durationMin: min, ...mehr });
  assert.equal(lege([rad(MO, 90), hit(DI), schwelle(MI), rad(DO, 90), rad(FR, 180, { pinned: true })], MI).auf, DO);
});

test("Eine harte Einheit, die zugleich die lange der Woche ist, bleibt an ihrem Tag", () => {
  const blocks = (date, title, durationMin) => schwelle(date, { title, durationMin });
  const woche = (so, mo = 50) => [locker(MO, { durationMin: mo }), locker(DI), locker(MI), locker(DO), locker(FR), hit(SA, { pinned: true }), so];
  assert.equal(lege(woche(blocks(SO, "Langer Lauf mit Blöcken", 110)), SO), null);
  assert.equal(lege(woche(blocks(SO, "Langer Lauf mit Blöcken", 110), 180), SO), null, "der Name allein reicht");
  assert.equal(lege(woche(blocks(SO, "Blöcke an der Schwelle", 110)), SO), null);
  // Lang genug, aber nicht die laengste: dann ist sie eine gewoehnliche harte Einheit.
  assert.equal(lege(woche(blocks(SO, "Blöcke an der Schwelle", 110), 180), SO).auf, DO);
  assert.equal(lege(woche(blocks(SO, "Blöcke an der Schwelle", 80)), SO).auf, DO, "80 Minuten sind noch keine lange");
});

test("Sein Wochenskelett haelt: «keine harte Einheit», eine Hoechstdauer und ein gesperrter Tag", () => {
  const woche = [locker(MO), hit(DI), schwelle(MI), locker(DO), locker(FR), locker(SA), lang(SO)];
  assert.equal(lege(woche, MI).auf, DO);
  assert.equal(lege(woche, MI, ctx({}, { ausschluesse: [{ tag: "Do", was: "intensitaet" }] })).auf, FR);
  // Der Tausch bringt 70 Minuten auf einen Tag mit hoechstens 60.
  const laenger = woche.map((x) => (x.date === MI ? { ...x, durationMin: 70 } : x));
  assert.equal(lege(laenger, MI, ctx({}, { ausschluesse: [{ tag: "Do", was: "laenger", minuten: 60 }] })).auf, FR);
  assert.equal(lege(laenger, MI, ctx({}, { ausschluesse: [{ tag: "Do", was: "laenger", minuten: 75 }] })).auf, DO);
  assert.equal(lege(woche, MI, ctx({ wochen: { heute: MO, gesperrteTage: new Set([DO, FR, SA]) } })), null);
});

test("Ab 45 Jahren liegen 72 Stunden dazwischen, auch zur naechsten Woche", () => {
  const alt = ctx({ abstand: { mindestTage: 3 } });
  assert.equal(lege([locker(MO), hit(DI), schwelle(DO), locker(FR), locker(SA), lang(SO), locker(MO2)], DO, alt).auf, FR);
  // Am Montag danach ist wieder ein harter Tag: der Samstag liegt dafuer zu nah.
  assert.equal(lege([locker(MO), hit(DI), schwelle(DO), locker(FR, { pinned: true }), locker(SA), lang(SO), hit(MO2)], DO, alt), null);
});

test("Zwei Einheiten am Tag: beide wandern mit, oder nur die harte, wenn die andere feststeht", () => {
  const paar = (mehr = {}) => [locker(MO), hit(DI), schwelle(MI, { slot: "am", startTime: "06:30" }), z(MI, "z1z2", "Lockeres Schwimmen", { slot: "pm", startTime: "18:00", ...mehr }), locker(DO, { startTime: "12:15" }), locker(FR), ruhe(SA), lang(SO)];
  const zwei = (zeilen) => bild(zeilen).filter((x) => /^0[78]/.test(x));
  const ganz = lege(paar(), MI);
  assert.equal(ganz.op.slot, undefined);
  assert.deepEqual(zwei(ganz.zeilen), ["07 z1z2", "08am schwelle", "08pm z1z2"]);
  assert.equal(ganz.zeilen.find((x) => x.sessionTyp === "schwelle").startTime, "06:30", "am selben Tagesabschnitt bleibt ihre Uhrzeit");
  const einzeln = lege(paar({ pinned: true }), MI);
  assert.deepEqual(einzeln.op, { action: "swap", date: MI, toDate: DO, slot: "am", toSlot: "ganztags", vereinbart: false });
  assert.deepEqual(zwei(einzeln.zeilen), ["07am z1z2", "07pm z1z2", "08 schwelle"]);
  assert.equal(einzeln.zeilen.find((x) => x.sessionTyp === "schwelle").startTime, "12:15", "wer den Platz wechselt, nimmt dessen Uhrzeit");
  // Gegen einen Ruhetag laesst sich eine einzelne Einheit nicht tauschen.
  assert.equal(lege([locker(MO), hit(DI), schwelle(MI, { slot: "am" }), locker(MI, { slot: "pm", pinned: true }), ruhe(DO), lang(FR)], MI), null);
  // Zwei harte an einem Tag ruehrt der Code nicht an.
  assert.equal(lege([hit(DI), schwelle(MI, { slot: "am" }), hit(MI, { slot: "pm" }), locker(DO), locker(FR), lang(SO)], MI), null);
});

test("Bricht der Tausch ganzer Tage etwas, wechselt nur die harte Einheit", () => {
  // Mittwochs hoechstens 60 Minuten: mit dem ganzen Donnerstag kaemen 50 + 45 dorthin.
  const c = ctx({}, { ausschluesse: [{ tag: "Mi", was: "laenger", minuten: 60 }] });
  const v = lege([locker(MO), hit(DI), schwelle(MI), locker(DO, { slot: "am" }), z(DO, "z1z2", "Rolle locker", { slot: "pm", durationMin: 80 }), lang(FR), lang(SA), lang(SO)], MI, c);
  assert.deepEqual([v.op.slot, v.op.toSlot], ["ganztags", "am"]);
  assert.deepEqual(bild(v.zeilen).filter((x) => /^0[78]/.test(x)), ["07 z1z2", "08am schwelle", "08pm z1z2"]);
});

test("Nichts Neues bricht: eine feste Regel sperrt den Platz", () => {
  // Keine Kraft am Tag nach einer harten Einheit: neben der Kraft vom Freitag bleibt nur der Samstag.
  const regel = { festeRegeln: [{ id: "r1", art: "paar", einheit: "kraft", bezug: "hart", lage: "tagDanach" }] };
  const woche = [locker(MO), hit(DI), schwelle(MI), locker(DO), z(FR, "kraft", "Oberkörper", { durationMin: 40 }), locker(SA), lang(SO)];
  assert.equal(lege(woche, MI).auf, DO);
  assert.equal(lege(woche, MI, ctx({}, regel)).auf, SA);
  // Und ein Zeitfenster: harte Einheiten nur an diesen Tagen.
  const fenster = { festeRegeln: [{ id: "r2", art: "fenster", einheit: "hart", wann: [{ tage: ["Di", "Mi", "Sa"] }] }] };
  assert.equal(lege([locker(MO), hit(DI), schwelle(MI), locker(DO), locker(FR), locker(SA), lang(SO)], MI, ctx({}, fenster)).auf, SA);
});

const fahrtag = (date, mehr = {}) => z(date, "hit", "Motocross Moto-Serie", { durationMin: 90, arbeitMin: 40, ...mehr });

test("Ein Fahrtag bewegt sich nie, auch wenn er als harte Einheit gefuehrt ist", () => {
  assert.equal(immer([locker(MO), fahrtag(DI), locker(MI), locker(DO), locker(FR), locker(SA), lang(SO)], DI), null);
  // Steht er neben der harten Einheit am selben Tag, wechselt nur sie.
  const v = immer([locker(MO), locker(DI), schwelle(MI, { slot: "am" }), fahrtag(MI, { slot: "pm", sessionTyp: "z1z2" }), locker(DO), locker(FR), locker(SA), lang(SO)], MI);
  assert.equal(v.op.slot, "am");
  assert.equal(v.zeilen.find((x) => x.title === "Motocross Moto-Serie").date, MI);
  // Und in der Sicherung weicht immer die andere Seite.
  const r = sichere([locker(MO), locker(DI), hit(MI), fahrtag(DO), locker(FR), locker(SA), lang(SO)]);
  assert.deepEqual(r.schritte.map((s) => [s.art, s.datum]), [["verlegt", MI]]);
  assert.equal(r.zeilen.find((x) => x.title === "Motocross Moto-Serie").date, DO);
});

test("Welche Tage noch eine harte Einheit aufnehmen", () => {
  const woche = (mehr = {}) => [locker(MO), hit(DI), locker(MI), locker(DO), locker(FR), ruhe(SA), lang(SO)].map((x) => ({ ...x, ...(mehr[x.date] ?? {}) }));
  assert.deepEqual(freieReizTage(woche(), MO, ctx()), [DO, FR, SA], "mit Abstand zum Dienstag, ohne den Tag der langen Einheit");
  assert.deepEqual(freieReizTage(woche({ [FR]: { pinned: true } }), MO, ctx()), [DO, SA]);
  assert.deepEqual(freieReizTage(woche().filter((x) => x.date !== DO), MO, ctx()), [FR, SA], "ein Tag ohne Zeile ist nicht geplant");
  assert.deepEqual(freieReizTage(woche(), MO, ctx({ wochen: { heute: DO } })), [FR, SA], "heute nicht");
  assert.deepEqual(freieReizTage(woche(), MO, ctx({}, { ausschluesse: [{ tag: "Do", was: "intensitaet" }] })), [FR, SA]);
  assert.deepEqual(freieReizTage(woche(), MO, { wochen: ctx().wochen }), [], "ohne Abstands-Kontext keine Aussage");
});

test("Steht eine harte Einheit an ihrem Tag richtig?", () => {
  const nah = WOCHE();
  assert.deepEqual([nah[1], nah[2]].map((x) => stehtRichtig(nah, x, ctx())), [false, false], "beide Haelften des Paars liegen zu nah");
  const gut = nah.map((x) => (x.date === MI ? locker(MI) : x));
  assert.equal(stehtRichtig(gut, gut[1], ctx()), true);
  assert.equal(stehtRichtig(gut, gut[1], ctx({}, { ausschluesse: [{ tag: "Di", was: "intensitaet" }] })), false, "sein Tag ohne harte Einheit");
  const regel = { festeRegeln: [{ id: "r1", art: "paar", einheit: "hart", bezug: "kraft", lage: "tagDanach" }] };
  const nachKraft = gut.map((x) => (x.date === MO ? z(MO, "kraft", "Oberkörper") : x));
  assert.equal(stehtRichtig(nachKraft, nachKraft[1], ctx()), true);
  assert.equal(stehtRichtig(nachKraft, nachKraft[1], ctx({}, regel)), false, "gegen seine feste Regel");
  // Ein Fahrtag steht, wo er ihn hingelegt hat, auch neben einem harten Tag.
  const mitFahrtag = nah.map((x) => (x.date === MI ? fahrtag(MI) : x));
  assert.equal(stehtRichtig(mitFahrtag, mitFahrtag[2], ctx()), true);
});

test("Ohne Abstands-Kontext, ohne harte Einheit oder ohne Wirkung geschieht nichts", () => {
  const c = ctx();
  assert.equal(verlegeReiz(WOCHE(), MI, { wochen: c.wochen }, () => true), null);
  assert.equal(lege(WOCHE(), DO), null, "am Donnerstag steht keine harte Einheit");
  assert.equal(verlegeReiz(WOCHE(), MI, c, () => false), null, "der Anlass muss danach weg sein");
  assert.equal(immer([hit(DI), schwelle(MI, { arbeitMin: 6 }), locker(DO), locker(FR), lang(SO)], MI), null, "unter der Dosis ist es kein Reiz");
});

// ── IN DER SICHERUNG ────────────────────────────────────────────────────────

test("Sicherung: zuerst verschieben, erst ohne freien Tag locker machen", () => {
  const platz = sichere(WOCHE());
  assert.deepEqual(platz.geaendert, []);
  assert.deepEqual(platz.schritte.map((s) => [s.art, s.datum, s.weg?.auf]), [["verlegt", MI, DO]]);
  assert.equal(platz.zeilen.filter((x) => x.sessionTyp === "hit" || x.sessionTyp === "schwelle").length, 2, "kein Reiz verloren");
  const voll = sichere([locker(MO), hit(DI), schwelle(MI), lang(DO, { pinned: true }), locker(FR, { pinned: true }), locker(SA, { pinned: true }), locker(SO, { pinned: true })]);
  assert.deepEqual(voll.schritte.map((s) => [s.art, s.datum]), [["locker", MI]]);
  assert.deepEqual(voll.geaendert, [{ datum: MI, vorher: "Schwellenlauf" }]);
});

test("Sicherung: hat die spaetere keinen anderen Tag, weicht die fruehere", () => {
  // Der Sonntag ist hart und lang (bleibt), am Samstag davor liegt die zweite harte Einheit.
  const r = sichere([locker(MO), locker(DI), locker(MI), locker(DO), locker(FR), hit(SA), schwelle(SO, { title: "Langer Lauf mit Blöcken", durationMin: 110 })]);
  assert.deepEqual(r.schritte.map((s) => [s.art, s.datum, s.weg?.auf]), [["verlegt", SA, FR]]);
  assert.deepEqual(r.geaendert, []);
});

test("Sicherung: getauscht wird nur, was den Abstand wirklich behebt", () => {
  // Der Dienstag bleibt wegen des Fahrtags hart, auch ohne die Schwelle. Weichen muss der Mittwoch, und der ist die lange Einheit.
  const fahrt = z(DI, "fix", "Motocross Moto-Serie", { slot: "am", durationMin: 90 });
  const r = sichere([locker(MO), fahrt, schwelle(DI, { slot: "pm" }), schwelle(MI, { title: "Langer Lauf mit Blöcken", durationMin: 110 }), locker(DO), locker(FR), locker(SA), locker(SO)]);
  assert.deepEqual(r.schritte.map((s) => [s.art, s.datum]), [["locker", MI]]);
  assert.equal(r.zeilen.find((x) => x.title === "Schwellenlauf").date, DI);
});

test("Sicherung: drei harte Tage nacheinander, ein Tag frei — der mittlere wandert, und die aeusseren halten den Abstand", () => {
  const drei = [hit(MO, { fest: true }), hit(DI), schwelle(MI), locker(DO), locker(FR), locker(SA), lang(SO)];
  const r = sichere(drei);
  assert.deepEqual(abstandsVerstoesse(r.zeilen, abstandKontextAus(ctx())), []);
  assert.deepEqual(r.schritte.map((s) => [s.art, s.datum, s.weg?.auf]), [["verlegt", DI, FR]]);
  assert.equal(r.zeilen.length, 7);
});

test("Sicherung: der harte Tag von gestern zaehlt, und was davor liegt, bewegt sich nie", () => {
  const c = ctx({ wochen: { heute: DI }, vorwoche: [hit(MO)] });
  const r = sichere([schwelle(DI), locker(MI), locker(DO), locker(FR), lang(SO)], c, [hit(MO)]);
  assert.deepEqual(r.schritte.map((s) => [s.art, s.datum, s.weg?.auf]), [["verlegt", DI, MI]]);
});

// ── BEI EINER FESTEN REGEL ──────────────────────────────────────────────────

test("Feste Regel: zuerst ein anderer Tag, erst ohne ihn locker, und einen Fahrtag oder ein Rennen aendert kein Code", () => {
  const c = ctx({}, { festeRegeln: [{ id: "r1", art: "paar", einheit: "hart", bezug: "kraft", lage: "tagDanach" }] });
  const regeln = c.skelett.festeRegeln;
  const setze = (zeilen, verlege = (zs, d, behoben) => verlegeReiz(zs, d, c, behoben)) => setzeRegelnDurch(zeilen, regeln, { heute: MO }, { leichteKraft: (x) => x, locker: lockerer, verlege });
  const woche = (fr, mehr = {}) => [locker(MO, mehr), locker(DI, mehr), locker(MI, mehr), z(DO, "kraft", "Oberkörper", mehr), fr, locker(SA, mehr), lang(SO)];
  const tat = (r) => r.geaendert.map((g) => [g.was, g.datum, g.weg?.auf]);

  const frei = setze(woche(schwelle(FR)));
  assert.deepEqual(tat(frei), [["verlegt", FR, SA]]);
  assert.deepEqual(regelVerstoesse(frei.zeilen, regeln, { heute: MO }), []);
  assert.equal(frei.zeilen.filter((x) => x.sessionTyp === "schwelle").length, 1);
  assert.deepEqual(tat(setze(woche(schwelle(FR), { pinned: true }))), [["locker", FR, undefined]]);
  assert.deepEqual(tat(setzeRegelnDurch(woche(schwelle(FR)), regeln, { heute: MO }, { leichteKraft: (x) => x, locker: lockerer })), [["locker", FR, undefined]], "ohne Suche wie bisher");

  for (const fest of [fahrtag(FR), z(FR, "wettkampf", "Stadtlauf")]) {
    const r = setze(woche(fest));
    assert.deepEqual(tat(r), [], fest.title);
    assert.equal(r.zeilen.find((x) => x.date === FR).title, fest.title);
  }
});
