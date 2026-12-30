// Der vorgegebene Plan (R-127; Auftrag «Stabilisierung nach Audit» R-114, Validator 27, S-19):
// lib/makroplan.ts, lib/planVorgabe.ts und die Regeln daraus in lib/festeRegeln.ts.
//
// Reine Rechnung, alle Daten erfunden. Der Weg durch die Werkzeuge steht in trainerplan.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

const { makroBefunde, makroInhalt, makroplanAuftrag, makroplanBlock, mergeMakroplan, normalisiereMakroplan, umfangVorgegeben, vorgabeMinuten, wochenregelnAusMakroplan } = await import("../lib/makroplan.ts");
const { luecken, ohneWiderspruch, trainerGeklaert, ueberSeinemSchnitt, vorgabenTor, zahlenDerVorgabe } = await import("../lib/planVorgabe.ts");
const { mergeRegeln, normalisiereRegeln, regelGiltAm, regelText } = await import("../lib/festeRegeln.ts");
const { regelVerstoesse, setzeRegelnDurch, festeRegelnAuftrag, fragtVorKuerzen, kraftVerbotenAm } = await import("../lib/festeRegelnPruefung.ts");
const { mergeSkelett, normalisiereSkelett, skelettFingerabdruck } = await import("../lib/skeleton.ts");
const { grenzeFuer, umfangsVerstoesse } = await import("../lib/wochenumfang.ts");
const { makroBefundeFuer } = await import("../lib/planSanity.ts");
const { entscheide, neueVerstoesse } = await import("../lib/planAenderung.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { regelArt, schonAlsRegel } = await import("../lib/engines/regelErkennung.ts");
const { offeneZusagen } = await import("../lib/zusagen.ts");

const MO = "2031-03-03";
const tag = (n) => new Date(Date.parse(`${MO}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const [DI, MI, DO, FR, SA, SO, MO2] = [1, 2, 3, 4, 5, 6, 7].map(tag);
const MO3 = tag(14);

const plan = (...wochen) => mergeMakroplan(null, wochen, [], MO);
const er = (content) => ({ role: "user", content });
const coach = (content) => ({ role: "assistant", content });

// ── EINE WOCHE SEINES TRAINERS BLEIBT STEHEN ────────────────────────────────

test("Was er an einer Woche seines Trainers anders will, steht mit beiden Zahlen daneben", () => {
  const p = plan({ woche: MO, stunden: 8, fahrtage: 2, anzahl: { kraft: 2 }, anker: { art: "lang", minuten: 120, tag: "Sa" }, von: "trainer" });
  const n = mergeMakroplan(p, [{ woche: MI, stunden: 8, fahrtage: 4, schwerpunkt: "Rennvorbereitung" }], [], DI, "ich will viermal fahren");
  assert.deepEqual([n.wochen.length, n.wochen[0].von, n.wochen[0].fahrtage, n.wochen[0].schwerpunkt], [1, "trainer", 2, "Rennvorbereitung"]);
  assert.deepEqual(n.abweichungen, [{ montag: MO, was: "fahrtage", soll: 2, ist: 4, am: DI, wortlaut: "ich will viermal fahren" }], "gleiche Stunden sind keine Abweichung");
  assert.equal(makroInhalt(n.wochen[0], n.abweichungen), "8 h, 4 Fahrtage statt 2, gewünscht am 04.03., wichtigste Einheit: lange Einheit, 120 min am Sa, 2 Krafteinheiten, Rennvorbereitung");
  // Eine zweite Abweichung derselben Woche stellt sich daneben, sie ersetzt die erste nicht.
  const zwei = mergeMakroplan(n, [{ woche: MO, anzahl: { kraft: 0 } }], [], MI);
  assert.deepEqual(zwei.abweichungen.map((a) => [a.was, a.soll, a.ist]), [["fahrtage", 2, 4], ["kraft", 2, 0]]);
  // Zurueck auf die Zahl des Trainers: keine Abweichung mehr. Und ein neuer Plan von ihm ersetzt alles.
  assert.equal(mergeMakroplan(n, [{ woche: MO, fahrtage: 2 }], [], MI).abweichungen, undefined);
  const neu = mergeMakroplan(n, [{ woche: MO, stunden: 9, fahrtage: 3, von: "trainer" }], [], MI);
  assert.deepEqual([neu.wochen[0], neu.abweichungen], [{ montag: MO, stunden: 9, fahrtage: 3, von: "trainer" }, undefined]);
  // Eine gemeinsam abgemachte Woche ersetzt er wie bisher ganz.
  assert.deepEqual(mergeMakroplan(plan({ woche: MO, stunden: 8, fahrtage: 2 }), [{ woche: MO, stunden: 6 }], [], MO).wochen, [{ montag: MO, stunden: 6 }]);
});

test("Der Coach sieht, wer die Woche vorgibt, und die Planung stellt sie ueber den Wochenumfang", () => {
  const p = plan({ woche: MO, stunden: 8, von: "trainer" }, { woche: MO2, stunden: 6, von: "athlet" }, { woche: MO3, stunden: 5 });
  const block = makroplanBlock(p, MO);
  assert.match(block, /Woche ab 2031-03-03: 8 h \[Vorgabe seines Trainers\]\n- Woche ab 2031-03-10: 6 h \[von ihm vorgegeben\]\n- Woche ab 2031-03-17: 5 h\n/);
  assert.match(block, /frag EINMAL «Ist das mit dem Trainer abgesprochen\?»/);
  assert.doesNotMatch(makroplanBlock(p, MO2), /abgesprochen/, "ohne Woche des Trainers keine Rueckfrage zu ihm");
  assert.match(makroplanAuftrag(p, MO, SO), /geht auch dem Wochenumfang oben vor\. Sonst gilt: erlaubt der Wochenumfang oben weniger Minuten, gilt der Wochenumfang\./);
  assert.match(makroplanAuftrag(p, MO3, tag(20)), /Schwerpunkt je Woche\. Er gilt vor jeder aelteren Vorgabe dazu in Gedaechtnis, Anweisungen und Wortlaut\. Erlaubt der Wochenumfang/);
});

// ── VALIDATOR 27: HAELT DIE WOCHE DEN PLAN EIN? ─────────────────────────────

test("Stunden mit Toleranz, Fahrtage und Einheiten je Art genau, die wichtigste Einheit muss drin sein", () => {
  const p = plan({ woche: MO, stunden: 8, fahrtage: 2, anzahl: { kraft: 2 }, anker: { art: "lang", minuten: 120 }, von: "trainer" });
  const passt = { montag: MO, vollstaendig: true, fahrtage: 2, minuten: 480, anker: { minuten: 120 }, anzahl: { kraft: { ist: 2, offen: 2 } } };
  const was = (mehr) => makroBefunde(p, [{ ...passt, ...mehr }]).map((b) => `${b.was} ${b.ist}/${b.soll} ${b.zuViel ? "viel" : "wenig"}`);
  assert.deepEqual(was({}), []);
  // Acht Stunden, ein Fuenftel Spiel: 576 geht noch, 384 auch.
  for (const minuten of [576, 384]) assert.deepEqual(was({ minuten }), [], String(minuten));
  assert.deepEqual(was({ minuten: 600 }), ["stunden 10/8 viel"]);
  assert.deepEqual(was({ minuten: 360 }), ["stunden 6/8 wenig"]);
  assert.deepEqual(was({ fahrtage: 3 }), ["fahrtage 3/2 viel"]);
  assert.deepEqual(was({ fahrtage: 1 }), ["fahrtage 1/2 wenig"]);
  assert.deepEqual(was({ anzahl: { kraft: { ist: 1, offen: 1 } } }), ["kraft 1/2 wenig"]);
  assert.deepEqual(was({ anzahl: { kraft: { ist: 3, offen: 1 } } }), ["kraft 3/2 viel"]);
  assert.deepEqual(was({ anker: null }), ["anker 0/120 wenig"]);
  assert.deepEqual([was({ anker: { minuten: 60 } }), was({ anker: { minuten: 100 } })], [["anker 60/120 wenig"], []]);
  // Zu wenig zaehlt erst, wenn die Woche ausgeplant ist, und nie in einer kranken Woche.
  assert.deepEqual([was({ vollstaendig: false, fahrtage: 0, minuten: 60, anker: null }), was({ krank: true, fahrtage: 0, minuten: 60, anker: null, anzahl: { kraft: { ist: 0, offen: 0 } } })], [[], []]);
  // Was geschehen ist, aendert kein Plan mehr.
  assert.deepEqual([was({ fahrtage: 3, fahrtageOffen: 0 }), was({ anzahl: { kraft: { ist: 3, offen: 0 } } })], [[], []]);
  // In einer kurzen Woche zaehlt eine halbe Stunde nicht.
  const kurz = plan({ woche: MO, stunden: 2 });
  const minuten = (m) => makroBefunde(kurz, [{ montag: MO, vollstaendig: true, fahrtage: 0, minuten: m }]).length;
  assert.deepEqual([minuten(150), minuten(155), minuten(90), minuten(85)], [0, 1, 0, 1]);
});

test("Gezaehlt wird am echten Plan: Gemachtes einmal, und was er schon gefahren ist, mahnt niemand mehr an", () => {
  const ruhe = (date) => ({ date, title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0 });
  const befunde = (woche, plan_, wochen, mehr = {}) =>
    makroBefundeFuer(plan_, {
      skelett: normalisiereSkelett({ eintraege: [], makroplan: plan({ woche: MO, von: "trainer", ...woche }), gesetztAm: "2031-01-10", quelle: "chat" }),
      wochen: { heute: DO, soll: () => ({ kraft: null, qualitaet: null, ausnahmen: [] }), vergangenesGeliefert: true, ...wochen },
      ...mehr,
    }).map((b) => `${b.was} ${b.ist}/${b.soll}`);
  const REST = [DO, FR, SA, SO].map(ruhe);
  // Dreimal gefahren, zwei waren vorgesehen: das steht fest. Erst ein weiterer Fahrtag im Plan ist einer zu viel.
  const fahrtage = new Set([MO, DI, MI]);
  assert.deepEqual(befunde({ fahrtage: 2 }, REST, { fahrtage }), []);
  assert.deepEqual(befunde({ fahrtage: 2 }, [ruhe(DO), { date: FR, title: "MX Fahrtag: Motos", detail: "", sessionTyp: "hit" }, ruhe(SA), ruhe(SO)], { fahrtage }), ["fahrtage 4/2"]);
  // Die Kraft vom Montag steht als Planzeile und als Aufzeichnung da: das ist eine, nicht zwei.
  const vorwoche = [{ date: MO, title: "Krafttraining", sessionTyp: "kraft", durationMin: 60 }, ruhe(DI), ruhe(MI)];
  assert.deepEqual(befunde({ anzahl: { kraft: 2 } }, REST, { sportErledigt: [{ date: MO, familie: "kraft", durationMin: 60 }] }, { vorwoche }), ["kraft 1/2"]);
  // Ungeplant gemacht zaehlt mit.
  assert.deepEqual(befunde({ anzahl: { kraft: 2 } }, REST, { sportErledigt: [{ date: MO, familie: "kraft" }, { date: DI, familie: "kraft" }] }, { vorwoche }), []);
});

test("Ein Befund nennt den Trainer, wenn die Woche von ihm kommt, und eine gewollte Abweichung ist keiner", () => {
  const p = plan({ woche: MO, fahrtage: 2, von: "trainer" });
  const viel = (makro, fahrtage) => makroBefunde(makro, [{ montag: MO, vollstaendig: true, fahrtage, minuten: null }]);
  assert.match(viel(p, 4)[0].text, /4 Fahrtage geplant, im Plan seines Trainers sind es 2/);
  assert.equal(viel(p, 4)[0].athletenText, "In der Woche ab 03.03. stehen 4 Fahrtage im Plan, im Plan deines Trainers sind es 2.");
  assert.match(viel(plan({ woche: MO, fahrtage: 2 }), 4)[0].athletenText, /abgemacht sind 2\.$/);
  const gewollt = mergeMakroplan(p, [{ woche: MO, fahrtage: 4 }], [], MO);
  assert.deepEqual([2, 3, 4].map((n) => viel(gewollt, n).length), [0, 0, 0]);
  assert.deepEqual([1, 5].map((n) => viel(gewollt, n).length), [1, 1]);
});

test("Ein vorgegebener Umfang ersetzt die Rampe, eine abgemachte Woche und eine ohne Umfang nicht", () => {
  const p = plan({ woche: MO, stunden: 9, von: "trainer" }, { woche: MO2, fahrtage: 2, von: "trainer" }, { woche: MO3, stunden: 9 });
  assert.deepEqual([MI, MO2, MO3].map((d) => umfangVorgegeben(p, d)), [true, false, false]);
  assert.equal(umfangVorgegeben(plan({ woche: MO, anker: { art: "lang", minuten: 120 }, von: "athlet" }), SO), true);
  assert.deepEqual([MI, MO2, MO3].map((d) => vorgabeMinuten(p, d)), [540, null, null]);
  const schnitt = { minuten: 300, wochen: [], mitDaten: 4 };
  const k = { heute: MO, schnitt, vergangenProTag: new Map(), wochenzielMin: 330, vorgabeMin: (m) => vorgabeMinuten(p, m) };
  assert.deepEqual(grenzeFuer(MO, k), { grenze: 540, schnitt: 300, grund: "vorgabe", ohneVorgabe: 330 });
  assert.equal(grenzeFuer(MO2, k).grund, "ziel");
  // Beide Zahlen, einmal: sie faengt auch eine falsch gelesene Ziffer.
  const satz = ueberSeinemSchnitt(p.wochen, k);
  assert.match(satz, /^MEHR ALS BISHER: Woche ab 03\.03\. 9 h statt höchstens 5\.5 h \(Schnitt seiner letzten normalen Wochen: 5 h\)\. Der Plan gilt so/);
  assert.doesNotMatch(satz, /17\.03/, "eine abgemachte Woche folgt der Rampe");
  assert.equal(ueberSeinemSchnitt(plan({ woche: MO, stunden: 5.8, von: "trainer" }).wochen, { ...k, vorgabeMin: () => 348 }), "", "18 Minuten mehr sind kein Anlass");
  // Wer wenig trainiert: ein Fuenftel mehr, aber keine halbe Stunde.
  const wenig = { ...k, schnitt: { ...schnitt, minuten: 100 }, wochenzielMin: 110 };
  assert.deepEqual([135, 145].map((min) => ueberSeinemSchnitt(plan({ woche: MO, stunden: 2, von: "trainer" }).wochen, { ...wenig, vorgabeMin: () => min }) !== ""), [false, true]);
  // An der Rampe misst die Woche niemand mehr (zehn statt neun Stunden liegen in der Toleranz des Plans), an der naechsten ohne Vorgabe schon.
  const sechs = (ab) => [0, 1, 2, 3, 4, 5].map((n) => ({ date: new Date(Date.parse(`${ab}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10), title: "Lockerer Dauerlauf", detail: "", sessionTyp: "z1z2", durationMin: 100 }));
  const voll = (ab) => [...sechs(ab), { date: new Date(Date.parse(`${ab}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10), title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0 }];
  assert.deepEqual(umfangsVerstoesse([...voll(MO), ...voll(MO2)], k).map((v) => v.montag), [MO2]);
});

test("Die Zahl je Art wird zur Wochenregel dieser einen Woche, mit dem, was er abweichend wollte", () => {
  const p = plan({ woche: MO, fahrtage: 2, anzahl: { kraft: 2, hart: 1, lauf: 3 }, von: "trainer" });
  const rahmen = { ab: MO, bis: SO, grund: "Plan seines Trainers" };
  assert.deepEqual(wochenregelnAusMakroplan(p, MO), [
    { typ: "kraft", min: 2, ...rahmen },
    { typ: "qualitaet", min: 1, max: 3, ...rahmen },
    { typ: "sport", sport: "laufsport", min: 3, ...rahmen },
  ]);
  const ohneKraft = mergeMakroplan(p, [{ woche: MO, anzahl: { kraft: 0 } }], [], MO);
  assert.equal(wochenregelnAusMakroplan(ohneKraft, MO)[0].min, 0, "sonst truege das Kraft-Netz sie wieder ein");
  assert.deepEqual(wochenregelnAusMakroplan(p, MO2), []);
  // Der Wochenvertrag rechnet damit, auch gegen seine allgemeine Wochenzahl. Nur in dieser Woche.
  const { kontext } = baueWochenKontext({
    profile: { sport: "mx", level: "amateur", birthYear: 1998, trainingSkeleton: skelett({ wochenregeln: [{ typ: "kraft", min: 1 }], makroplan: plan({ woche: MO, anzahl: { kraft: 3 }, von: "trainer" }) }) },
    races: [], heute: MO, vergangen: [], aktivitaeten: [], krankheit: null, terminTage: [], rennserien: [],
  });
  assert.deepEqual([kontext.wochen.soll(MO, SO).kraft?.min, kontext.wochen.soll(MO2, tag(13)).kraft?.min], [3, 1]);
});

// ── EINLESEN UND BESTAETIGEN ────────────────────────────────────────────────

const AUS_FOTO = { makroplanVon: "trainer", makroplan: [{ woche: MO, stunden: 8, fahrtage: 2 }, { woche: MO2, stunden: 10, fahrtage: 2 }] };
const GEZEIGT = "Das lese ich aus dem Plan:\n- Woche ab 3. März: 8 Stunden, zwei Fahrtage\n- Woche ab 10. März: 10 Stunden, 2 Fahrtage\nStimmt das so?";
const lage = (mehr = {}) => ({ bestand: null, regeln: [], verlauf: [], athletenText: "Hier der Plan von meinem Trainer", anhang: true, mitFahrtagen: true, heute: MO, ...mehr });

test("Aus einem Dokument gilt nichts, bevor er es gesehen und bestaetigt hat; Luecken werden gefragt", () => {
  const nein = vorgabenTor(AUS_FOTO, lage());
  assert.match(nein, /^NICHT gespeichert: diese Werte hat er noch nicht bestätigt\. Erkannt habe ich:\n- Woche ab 2031-03-03: 8 h, 2 Fahrtage\n- Woche ab 2031-03-10: 10 h, 2 Fahrtage\n/);
  assert.match(nein, /Nicht gelesen: Krafteinheiten sind nicht genannt; die wichtigste Einheit der Woche ist nicht genannt\./);
  assert.match(nein, /Trag dafür nichts ein, auch keine naheliegende Zahl/);
  // Er hat bestaetigt, was der Coach mit allen Zahlen gezeigt hat.
  for (const ja of ["Ja, stimmt", "passt so", "genau", "👍", "Jep, übernimm das"]) assert.equal(vorgabenTor(AUS_FOTO, lage({ verlauf: [coach(GEZEIGT)], athletenText: ja })), null, ja);
  for (const nicht of ["Nein, die zweite Woche ist falsch", "stimmt noch nicht ganz", "Was heisst das für Sonntag?", "warte, das sind mehr"]) assert.match(vorgabenTor(AUS_FOTO, lage({ verlauf: [coach(GEZEIGT)], athletenText: nicht })) ?? "", /^NICHT gespeichert/, nicht);
  // Hat der Coach eine Zahl nicht gezeigt, ist ein Ja darauf keine Bestaetigung.
  assert.match(vorgabenTor(AUS_FOTO, lage({ verlauf: [coach(GEZEIGT.replace("10 Stunden", "etwas mehr Stunden"))], athletenText: "Ja, stimmt" })), /^NICHT gespeichert/);
  // Dieselben Zahlen aus frueheren Nachrichten zu etwas anderem bestaetigen kein Foto.
  const zufall = [er("Ich stehe um 8 auf, laufe 10 km und trinke zwei Kaffee"), coach("Gut.")];
  assert.match(vorgabenTor(AUS_FOTO, lage({ verlauf: zufall })), /^NICHT gespeichert/);
});

test("Auch eine Regel mit einer Zahl gilt aus einem Dokument erst nach dem Ja", () => {
  const folge = (hoechstens) => ({ makroplanVon: "trainer", festeRegeln: [{ art: "folge", einheit: "mx", hoechstens, danach: "ruhe" }] });
  assert.match(vorgabenTor(folge(2), lage()), /Erkannt habe ich:\n- Regel: Höchstens 2 Fahrtage hintereinander, danach ein Ruhetag\nZeig ihm/);
  assert.equal(vorgabenTor(folge(2), lage({ verlauf: [coach("Dort steht: nach zwei Fahrtagen ein Ruhetag. Stimmt das?")], athletenText: "ja" })), null);
  // Selbst geschrieben gilt sie sofort, auch als «nie drei am Stueck».
  for (const t of ["Mein Trainer sagt, nach zwei Fahrtagen ein Ruhetag", "Mein Trainer will nie drei Fahrtage am Stück"]) assert.equal(vorgabenTor(folge(2), lage({ anhang: false, athletenText: t })), null, t);
  // Ohne Zahl gibt es nichts zu bestaetigen.
  assert.equal(vorgabenTor({ makroplanVon: "trainer", festeRegeln: [{ art: "ohne", begriffe: ["burpees"] }] }, lage()), null);
});

test("Seine Berichtigung gilt, und uebersieht das Modell sie, gilt nichts", () => {
  const verlauf = [coach(GEZEIGT)];
  const athletenText = "Stimmt, aber die zweite Woche sind 12 Stunden";
  const richtig = { ...AUS_FOTO, makroplan: [AUS_FOTO.makroplan[0], { woche: MO2, stunden: 12, fahrtage: 2 }] };
  assert.equal(vorgabenTor(richtig, lage({ verlauf, athletenText })), null);
  assert.match(vorgabenTor(AUS_FOTO, lage({ verlauf, athletenText })), /^NICHT gespeichert/);
  // Die fehlende Zahl nennt er ohne «ja».
  const mitKraft = { ...AUS_FOTO, makroplan: AUS_FOTO.makroplan.map((w) => ({ ...w, anzahl: { kraft: 3 } })) };
  assert.equal(vorgabenTor(mitKraft, lage({ verlauf, athletenText: "Dreimal Kraft pro Woche" })), null);
});

test("Hat er die Zahlen selbst geschrieben, braucht es keine zweite Bestaetigung", () => {
  const verlauf = [er("Mein Trainer gibt mir 8 h in der ersten Woche, 10 h in der zweiten, je zwei Fahrtage")];
  assert.equal(vorgabenTor(AUS_FOTO, lage({ verlauf, anhang: false, athletenText: "Trag das bitte so ein" })), null);
  // Von ihm selbst oder abgemacht, ohne Dokument: wie bisher sofort.
  assert.equal(vorgabenTor({ makroplan: [{ woche: MO, stunden: 7 }] }, lage({ anhang: false, athletenText: "ok" })), null);
  assert.equal(vorgabenTor({ makroplanVon: "athlet", makroplan: [{ woche: MO, stunden: 7 }] }, lage({ anhang: false, athletenText: "ok" })), null);
  // Mit einem Foto auch ohne Trainer erst nach dem Ja.
  assert.match(vorgabenTor({ makroplan: [{ woche: MO, stunden: 7 }] }, lage({ athletenText: "hier mein Plan" })), /^NICHT gespeichert/);
  assert.equal(vorgabenTor({}, lage()), null);
});

test("Welche Zahlen zu bestaetigen sind und was fehlt", () => {
  const p = plan({ woche: MO, stunden: 4, fahrtage: 0, anker: { art: "lang", minuten: 90 }, anzahl: { kraft: 2 } }, { woche: MO3, fahrtage: 1 });
  assert.deepEqual(zahlenDerVorgabe(p.wochen), [[4, 240], [90, 1.5], [2], [1]], "keine Null, beide Schreibweisen einer Dauer");
  assert.deepEqual(luecken(p.wochen, true), ["Stunden fehlen (Woche ab 17.03.)", "die Woche ab 10.03. fehlt ganz"]);
  assert.deepEqual(luecken(plan({ woche: MO, stunden: 4 }).wochen, true), ["Zahl der Fahrtage fehlt (Woche ab 03.03.)", "Krafteinheiten sind nicht genannt", "die wichtigste Einheit der Woche ist nicht genannt"]);
  assert.ok(!luecken(plan({ woche: MO, stunden: 4 }).wochen, false).some((l) => /Fahrtage/.test(l)), "wer nicht Motocross faehrt, wird nicht danach gefragt");
});

// ── DIE EINE RUECKFRAGE ZUM TRAINER ─────────────────────────────────────────

test("Ist die Absprache mit dem Trainer geklaert?", () => {
  for (const t of [
    "Mein Trainer hat gesagt, ich soll am Donnerstag auch fahren",
    "ist mit dem Trainer abgesprochen",
    "Abgesprochen mit meinem Trainer",
    "Ja, mein Trainer weiss Bescheid",
    "Das will mein Trainer so",
    "mein Trainer will, dass ich viermal fahre",
    "Ist ok für meinen Trainer",
    "Meine Trainerin findet das gut",
    "Nein, mit dem Trainer habe ich das nicht besprochen",
    "ist mit meinem Coach abgesprochen",
    // Die meisten nennen ihn beim Namen.
    "Ja, mit Erika abgesprochen",
    "Habe mit Erika Rücksprache genommen",
    "Erika weiss Bescheid",
  ]) assert.equal(trainerGeklaert([], t), true, t);
  for (const t of [
    "Das ist der Plan von meinem Trainer",
    "Der Plan vom Trainer ist ok, aber ich will am Donnerstag fahren",
    "Im Plan von meinem Trainer steht Ruhe, ich will aber fahren",
    "Ich will am Donnerstag und Freitag auch fahren",
    "Ok, dann nimm den Trainerplan",
    "Ich will trotz Trainer am Donnerstag fahren",
    "Ich möchte das zuerst meinem Trainer zeigen",
    "Ich fahre am Donnerstag mit Erika",
    "Ist das okay für dich, Coach?",
    "",
  ]) assert.equal(trainerGeklaert([], t), false, t);
  // Der Coach hat gefragt: danach gilt, was er antwortet, auch ohne das Wort Trainer.
  assert.equal(trainerGeklaert([coach("Vier Fahrtage statt zwei. Ist das mit dem Trainer abgesprochen?")], "ja"), true);
  for (const frage of ["Weiss dein Trainer davon?", "Ist das mit Erika abgesprochen?", "Hast du das schon mit ihr besprochen?", "Hast du mit Erika Rücksprache genommen?"]) assert.equal(trainerGeklaert([coach(frage)], "mach es einfach"), true, frage);
  assert.equal(trainerGeklaert([coach("Wie mit dir besprochen bleibt der Samstag lang, passt das?")], "ja"), false);
  assert.equal(trainerGeklaert([coach("Im Plan deines Trainers stehen zwei Fahrtage. Wie geht es dem Knie?")], "gut"), false);
  // Eine Frage von vor vielen Nachrichten zaehlt nicht mehr.
  assert.equal(trainerGeklaert([coach("Ist das mit dem Trainer abgesprochen?"), ...Array.from({ length: 6 }, () => coach("Gut gemacht."))], "ich will mehr fahren"), false);
});

test("Eine Woche oder Regel seines Trainers aendert erst die Rueckfrage", () => {
  const bestand = plan({ woche: MO, stunden: 8, fahrtage: 2, von: "trainer" });
  const regeln = normalisiereRegeln([{ art: "folge", einheit: "mx", hoechstens: 2, danach: "ruhe", von: "trainer" }]);
  const frage = (ein, mehr = {}) => vorgabenTor(ein, lage({ bestand, regeln, anhang: false, athletenText: "Ich will diese Woche viermal fahren", ...mehr }));
  const nein = frage({ makroplan: [{ woche: MO, fahrtage: 4 }] });
  assert.match(nein, /^NICHT gespeichert: die Woche ab 03\.03\. kommt von seinem Trainer\. Frag ihn EINMAL «Ist das mit dem Trainer abgesprochen\?»/);
  assert.match(frage({ makroplanEntfernen: [MI] }), /die Woche ab 03\.03\. kommt/);
  assert.match(frage({ festeRegelnAufheben: ["folge-mx"] }), /die Regel «/);
  // Eine andere Fassung derselben Regel ersetzt sie ebenso.
  assert.match(frage({ festeRegeln: [{ art: "folge", einheit: "mx", hoechstens: 3 }] }), /die Regel «/);
  const verlauf = [coach("Ist das mit dem Trainer abgesprochen?")];
  for (const ein of [{ makroplan: [{ woche: MO, fahrtage: 4 }] }, { makroplanEntfernen: [MI] }, { festeRegelnAufheben: ["folge-mx"] }]) assert.equal(frage(ein, { verlauf, athletenText: "ja" }), null);
  // Eine andere Woche und eine fremde Regel gehen den Trainer nichts an, und sein neuer Plan auch nicht.
  assert.equal(frage({ makroplan: [{ woche: MO2, fahrtage: 4 }], festeRegeln: [{ art: "ohne", begriffe: ["burpees"] }] }), null);
  assert.equal(frage({ makroplanVon: "trainer", makroplan: [{ woche: MO, fahrtage: 4 }] }, { athletenText: "Neuer Plan: 4 Fahrtage" }), null);
});

// ── DAS ALTE WOCHENSKELETT ──────────────────────────────────────────────────

const mx = (tagName, mehr = {}) => ({ tag: tagName, rolle: "fix", sport: "mx", hinweis: "Motocross", ...mehr });
const skelett = (mehr = {}) => normalisiereSkelett({ eintraege: [], gesetztAm: "2031-01-10", quelle: "chat", ...mehr });

test("Was dem vorgegebenen Plan widerspricht, faellt aus dem alten Wochenskelett; der Rest bleibt", () => {
  const alt = skelett({
    eintraege: [{ tag: "Mo", rolle: "athletik", hinweis: "Kraft" }, { tag: "Di", rolle: "schluessel" }, mx("Mi"), mx("Sa"), mx("So")],
    wochenregeln: [{ typ: "kraft", min: 3 }, { typ: "sport", sport: "laufsport", min: 2 }],
    festeRegeln: [{ art: "folge", einheit: "mx", hoechstens: 2, danach: "ruhe", von: "trainer" }],
  });
  const wochen = plan({ woche: MO, fahrtage: 3, anzahl: { kraft: 2 }, von: "trainer" }).wochen;
  const r = ohneWiderspruch(alt, wochen, MO);
  assert.deepEqual(r.skelett.eintraege.map((e) => `${e.tag} ${e.rolle}`), ["Di schluessel", "Mi fix", "Sa fix", "So fix"], "nach zwei Fahrtagen frei: die Kraft vom Montag");
  assert.deepEqual(r.skelett.wochenregeln.map((x) => x.typ), ["sport"]);
  assert.deepEqual(r.entfernt, ["Wochenzahl 3 Krafteinheiten pro Woche", "Mo Kraft"]);
  assert.equal(r.skelett.gesetztAm, alt.gesetztAm);
  // Hat er die Kraft am Montag im selben Zug gesetzt, bleibt sie.
  assert.deepEqual(ohneWiderspruch(alt, wochen, MO, [{ tag: "Mo" }]).entfernt, ["Wochenzahl 3 Krafteinheiten pro Woche"]);
  // Darf der Tag danach locker sein, geht nur, was nicht locker ist.
  const mitLauf = { ...alt, eintraege: [...alt.eintraege.filter((e) => e.tag !== "Mo"), { tag: "Mo", rolle: "grundlage", hinweis: "Lauf" }] };
  const lockerDanach = (s) => ohneWiderspruch({ ...s, festeRegeln: [{ ...s.festeRegeln[0], danach: "locker" }] }, wochen, MO).entfernt.filter((e) => e.startsWith("Mo"));
  assert.deepEqual([lockerDanach(alt), lockerDanach(mitLauf)], [["Mo Kraft"], []]);
  // Nur zwei Fahrtage je Woche: ein fester faellt weg, der hinterste ohne Anker.
  const zwei = ohneWiderspruch(alt, plan({ woche: MO, fahrtage: 2, von: "trainer" }).wochen, MO);
  assert.deepEqual(zwei.skelett.eintraege.filter((e) => e.rolle === "fix").map((e) => e.tag), ["Mi", "Sa"]);
  // Im Gespraech abgemachte Wochen raeumen nichts auf.
  assert.deepEqual(ohneWiderspruch(alt, plan({ woche: MO, fahrtage: 0 }).wochen, MO), { skelett: alt, entfernt: [] });
});

test("Was derselbe Aufruf gesetzt hat, bleibt, und einzelne Wochen fallen nur dort aus", () => {
  const alt = skelett({ eintraege: [mx("Mi"), mx("Sa"), mx("So")] });
  const eben = ohneWiderspruch(alt, plan({ woche: MO, fahrtage: 2, von: "trainer" }).wochen, MO, [{ tag: "So" }]);
  assert.deepEqual(eben.skelett.eintraege.map((e) => e.tag), ["Mi", "So"]);
  // Drei Fahrtage in der ersten, einer in der zweiten Woche: die Termine bleiben, in der zweiten fallen zwei aus.
  const r = ohneWiderspruch(alt, plan({ woche: MO, fahrtage: 3, von: "trainer" }, { woche: MO2, fahrtage: 1, von: "trainer" }).wochen, MO);
  assert.deepEqual(r.skelett.eintraege.map((e) => e.tag), ["Mi", "Sa", "So"]);
  assert.deepEqual(r.skelett.ausfaelle.map((a) => a.datum).sort(), [tag(12), tag(13)]);
  assert.deepEqual(r.entfernt, ["So Motocross am 16.03.", "Sa Motocross am 15.03."]);
});

test("Am Tag der wichtigsten Einheit weicht der Ruhetag, das Verbot und die zu kurze Trainingszeit", () => {
  const alt = skelett({ eintraege: [{ tag: "Sa", rolle: "ruhe" }, { tag: "Mi", rolle: "ruhe" }], ausschluesse: [{ tag: "Sa", was: "laenger", minuten: 60 }, { tag: "Do", was: "intensitaet" }] });
  const lang = ohneWiderspruch(alt, plan({ woche: MO, anker: { art: "lang", minuten: 120, tag: "Sa" }, von: "trainer" }).wochen, MO);
  assert.deepEqual([lang.skelett.eintraege.map((e) => e.tag), lang.skelett.ausschluesse.map((a) => a.tag)], [["Mi"], ["Do"]]);
  assert.deepEqual(lang.entfernt, ["Sa ruhe", "«Sa höchstens 60 Min»"]);
  const hart = ohneWiderspruch(alt, plan({ woche: MO, anker: { art: "hart", tag: "Do" }, von: "trainer" }).wochen, MO);
  assert.deepEqual(hart.entfernt, ["«Do nichts Hartes»"]);
});

// ── DIE REGELN AUS DEM PLAN ─────────────────────────────────────────────────

const FOLGE = { art: "folge", einheit: "mx", hoechstens: 2, danach: "ruhe" };

test("«Nach zwei Fahrtagen ein Ruhetag» und «kürz nichts ohne Rücksprache» sind feste Regeln", () => {
  const [folge, frage] = normalisiereRegeln([{ ...FOLGE, von: "trainer", bis: SO }, { art: "rueckfrage", am: MO }]);
  assert.deepEqual([folge.id, folge.hoechstens, folge.danach, folge.von, folge.bis], ["folge-mx", 2, "ruhe", "trainer", SO]);
  assert.equal(regelText(folge), `Höchstens 2 Fahrtage hintereinander, danach ein Ruhetag (bis ${SO})`);
  assert.equal(regelText(frage), "Nichts kürzen oder streichen, ohne vorher zu fragen");
  assert.equal(frage.id, "rueckfrage-kuerzen");
  assert.deepEqual([fragtVorKuerzen([frage], MO), fragtVorKuerzen([folge], MO), fragtVorKuerzen(undefined, MO), fragtVorKuerzen([{ ...frage, bis: MO }], DI)], [true, false, false, false]);
  for (const kaputt of [{ ...FOLGE, hoechstens: 0 }, { ...FOLGE, hoechstens: 7 }, { ...FOLGE, einheit: "yoga" }, { art: "folge", einheit: "mx" }]) assert.deepEqual(normalisiereRegeln([kaputt]), [], JSON.stringify(kaputt));
});

test("Setzt er eine Regel seines Trainers aus, bleibt sie sichtbar und gilt nicht mehr", () => {
  const alt = normalisiereRegeln([{ ...FOLGE, von: "trainer" }, { art: "ohne", begriffe: ["burpees"] }]);
  const weg = normalisiereRegeln(mergeRegeln(alt, [], ["folge-mx", "ohne-burpees"], DI));
  assert.equal(weg.length, 1, "seine eigene Regel ist weg, die des Trainers ausgesetzt");
  assert.deepEqual([weg[0].id, weg[0].ausgesetzt, regelGiltAm(weg[0], MI)], ["ausgesetzt-folge-mx", DI, false]);
  assert.match(regelText(weg[0]), /\(auf Wunsch ausgesetzt am 2031-03-04\)$/);
  assert.equal(festeRegelnAuftrag(weg, MO, SO), "", "die Planung bekommt sie nicht");
  // Drei statt zwei: seine Fassung gilt, die des Trainers steht daneben.
  const drei = normalisiereRegeln(mergeRegeln(alt, normalisiereRegeln([{ ...FOLGE, hoechstens: 3 }]), [], DI));
  assert.deepEqual(drei.filter((r) => r.art === "folge").map((r) => [r.id, r.hoechstens, r.von ?? null]), [["ausgesetzt-folge-mx", 2, "trainer"], ["folge-mx", 3, null]]);
  // Der Trainer gibt sie neu vor: eine einzige, sie gilt.
  const neu = normalisiereRegeln(mergeRegeln(drei, normalisiereRegeln([{ ...FOLGE, von: "trainer" }]), [], MI));
  assert.deepEqual(neu.filter((r) => r.art === "folge").map((r) => [r.id, r.hoechstens, r.von, r.ausgesetzt]), [["folge-mx", 2, "trainer", undefined]]);
  // Sagt er dasselbe, bleibt es die Regel des Trainers, und es bleibt eine.
  const gleich = normalisiereRegeln(mergeRegeln(alt, normalisiereRegeln([FOLGE]), [], DI)).filter((r) => r.art === "folge");
  assert.deepEqual(gleich.map((r) => [r.id, r.von]), [["folge-mx", "trainer"]]);
  // Was ausgesetzt ist, haelt der Coach ihm nicht als Zusage vor.
  const zusagen = (regeln) => offeneZusagen({ regeln, einheiten: [], nachrichten: [] }, "Europe/Zurich", new Date(`${MI}T12:00:00Z`));
  assert.deepEqual([zusagen(alt.map((r) => ({ ...r, am: DI }))).length, zusagen(weg.map((r) => ({ ...r, am: DI }))).length], [2, 0]);
});

test("Diese Regeln erkennt der Code auch in einem Satz, der nur im Gedaechtnis steht", () => {
  for (const s of ["Nach zwei Fahrtagen ein Ruhetag", "Höchstens zwei harte Einheiten hintereinander", "nie drei Fahrtage am Stück", "Nichts kürzen ohne Rücksprache", "Streich keine Einheit, ohne mich zu fragen"]) assert.equal(regelArt(s), "festeRegeln", s);
  for (const s of ["Er ist zwei Fahrtage hintereinander gefahren", "Er fragt oft nach der kurzen Runde", "Schläft am Ruhetag aus"]) assert.equal(regelArt(s), null, s);
  const regeln = normalisiereRegeln([FOLGE, { art: "rueckfrage", am: MO }]);
  for (const s of ["Nach zwei Fahrtagen ein Ruhetag", "Nichts kürzen ohne Rücksprache"]) assert.deepEqual([schonAlsRegel(s, regeln), schonAlsRegel(s, [])], [true, false], s);
});

test("mergeSkelett haelt die Regeln des Trainers so fest, und eine Abweichung baut den Plan nicht neu", () => {
  const alt = skelett({ festeRegeln: [{ ...FOLGE, von: "trainer" }], makroplan: plan({ woche: MO, fahrtage: 2, von: "trainer" }) });
  const neu = mergeSkelett(alt, [], [], { festeRegelnAufheben: ["folge-mx"], quelle: "chat" });
  assert.deepEqual(neu.festeRegeln.map((r) => [r.id, r.ausgesetzt != null]), [["ausgesetzt-folge-mx", true]]);
  const abgewichen = { ...alt, makroplan: mergeMakroplan(alt.makroplan, [{ woche: MO, fahrtage: 4 }], [], MO) };
  assert.equal(skelettFingerabdruck(abgewichen), skelettFingerabdruck(alt));
});

const fahrt = (date, mehr = {}) => ({ date, title: "MX Fahrtag: Motos", detail: "", sessionTyp: "hit", ...mehr });
const kraft = (date, mehr = {}) => ({ date, title: "Krafttraining", detail: "", sessionTyp: "kraft", ...mehr });
const hart = (date, mehr = {}) => ({ date, title: "Schwellenlauf", detail: "", sessionTyp: "schwelle", ...mehr });
const locker = (date) => ({ date, title: "Lockerer Dauerlauf", detail: "", sessionTyp: "z1z2" });
const NETZ = { leichteKraft: (z) => ({ ...z, title: "Kraft leicht" }), locker: (z) => ({ ...z, title: "Lockerer Dauerlauf", sessionTyp: "z1z2" }) };

test("Folge-Regel: der Tag zu viel und das Training am verlangten Ruhetag sind Verstoesse", () => {
  const regeln = normalisiereRegeln([{ ...FOLGE, von: "trainer" }]);
  const v = (zeilen, k = {}) => regelVerstoesse(zeilen, regeln, { heute: MO, ...k }).map((x) => `${x.datum.slice(8)}${x.folge.ruhetag ? " frei" : ""}`);
  assert.deepEqual(v([fahrt(DO), fahrt(FR), fahrt(SA)]), ["08"]);
  assert.deepEqual(v([fahrt(DO), fahrt(FR), kraft(SA)]), ["08 frei"]);
  assert.deepEqual(v([fahrt(DO), fahrt(FR), { date: SA, title: "Ruhetag", detail: "", sessionTyp: "ruhe" }, fahrt(SO)]), []);
  assert.deepEqual(v([fahrt(DO), kraft(FR), fahrt(SA)]), [], "ein Fahrtag allein verlangt keinen Ruhetag");
  // Gefahren, ohne dass es im Plan stand, zaehlt mit; und was vor heute liegt, ist kein Befund mehr.
  assert.deepEqual(v([fahrt(FR)], { heute: FR, fahrtage: new Set([MI, DO]) }), ["07"]);
  assert.deepEqual(v([fahrt(DO), fahrt(FR), fahrt(SA)], { heute: SO }), []);
  // Diese Woche wollte er ausdruecklich vier hintereinander.
  const erlaubt = { folgeErlaubt: (id, d) => (id === "folge-mx" && d <= SO ? 4 : null) };
  assert.deepEqual(v([fahrt(MI), fahrt(DO), fahrt(FR), fahrt(SA)], erlaubt), []);
  assert.deepEqual(v([fahrt(MI), fahrt(DO), fahrt(FR), fahrt(SA), fahrt(SO)], erlaubt), ["09"]);
  const [einer] = regelVerstoesse([fahrt(DO), fahrt(FR), fahrt(SA)], regeln, { heute: MO });
  assert.match(einer.text, /bricht eine feste Regel aus dem Plan seines Trainers/);
  assert.match(einer.athletenText, /gegen die Regel deines Trainers/);
});

test("Das Netz macht frei oder locker, was es darf, und streicht nie einen Fahrtag", () => {
  const nach = (zeilen, regel) => setzeRegelnDurch(zeilen, normalisiereRegeln([regel]), { heute: MO }, NETZ);
  const frei = nach([fahrt(DO), fahrt(FR), kraft(SA)], FOLGE);
  assert.deepEqual([frei.zeilen.map((z) => z.date), frei.geaendert.map((g) => g.was)], [[DO, FR], ["gestrichen"]]);
  const drei = nach([fahrt(DO), fahrt(FR), fahrt(SA)], FOLGE);
  assert.deepEqual([drei.zeilen.length, drei.geaendert], [3, []]);
  const hartAmStueck = nach([hart(DI), hart(MI), hart(DO)], { art: "folge", einheit: "hart", hoechstens: 2 });
  assert.deepEqual(hartAmStueck.zeilen.map((z) => z.sessionTyp), ["schwelle", "schwelle", "z1z2"]);
  const fest = nach([hart(DI), hart(MI), hart(DO, { pinned: true })], { art: "folge", einheit: "hart", hoechstens: 2 });
  assert.equal(fest.geaendert.length, 0, "Vereinbartes aendert kein Netz");
  // «Ruhetag oder lockerer Tag»: Lockeres darf stehen, Hartes wird locker, die Kraft geht weg, eine lange Einheit klaert der Coach.
  const LOCKER = { ...FOLGE, danach: "locker" };
  assert.equal(regelText(normalisiereRegeln([LOCKER])[0]), "Höchstens 2 Fahrtage hintereinander, danach ein Ruhetag oder ein lockerer Tag");
  const am = (z) => nach([fahrt(DO), fahrt(FR), z], LOCKER);
  assert.deepEqual([am(locker(SA)), am(hart(SA)), am(kraft(SA)), am({ ...locker(SA), title: "Longrun", durationMin: 120 })].map((r) => [r.zeilen.length, r.geaendert.map((g) => g.was).join()]), [[3, ""], [3, "locker"], [2, "gestrichen"], [3, ""]]);
  assert.match(regelVerstoesse([fahrt(DO), fahrt(FR), kraft(SA)], normalisiereRegeln([LOCKER]), { heute: MO })[0].text, /Halt den Tag locker und leg die Einheit auf einen anderen\.$/);
  // Am verlangten Ruhetag traegt auch das Kraft-Netz nichts ein.
  const regeln = normalisiereRegeln([FOLGE]);
  assert.deepEqual([kraftVerbotenAm(SA, [fahrt(DO), fahrt(FR)], regeln, { heute: MO }), kraftVerbotenAm(SO, [fahrt(DO), fahrt(FR), locker(DI)], regeln, { heute: MO })], [true, false]);
  // Und es schliesst keine Luecke zu einer Reihe, die zu lang waere: der Tag zu viel ist dann ein anderer.
  const zweiKraft = normalisiereRegeln([{ art: "folge", einheit: "kraft", hoechstens: 2 }]);
  assert.deepEqual([kraftVerbotenAm(DO, [kraft(MI), kraft(FR)], zweiKraft, { heute: MO }), kraftVerbotenAm(SA, [kraft(DI), kraft(MI), kraft(DO)], zweiKraft, { heute: MO })], [true, false]);
});

// ── EINE AENDERUNG AM PLAN GEGEN DIE VORGABE ────────────────────────────────

const befund = (vorgabe, mehr = {}) => ({ datum: MO, art: "struktur", stufe: "warnung", text: "Woche ab 03.03.: weicht vom Plan ab", vorgabe, ...mehr });
const ruhetage = (...tage) => tage.map((date) => ({ date, title: "Ruhetag", detail: "", sessionTyp: "ruhe", durationMin: 0 }));

test("Zu wenig verschuldet nur, wer eine ausgeplante Woche aendert, und naeher am Plan ist kein Bruch", () => {
  const wenig = (ist) => befund({ was: "kraft", soll: 2, ist, zuViel: false });
  const neu = (vorher, nachher, zeilenVorher) => neueVerstoesse({ vorher, nachher, zeilenVorher, zeilenNachher: zeilenVorher, beruehrt: new Set([DI]), heute: MO }).length;
  const woche = ruhetage(MO, DI, MI, DO, FR, SA, SO);
  assert.deepEqual([neu([], [wenig(1)], woche), neu([], [wenig(1)], woche.slice(0, 4))], [1, 0]);
  // Zu viel ist es auch in einer halb geplanten Woche.
  assert.equal(neu([], [befund({ was: "fahrtage", soll: 2, ist: 3, zuViel: true })], woche.slice(0, 4)), 1);
  assert.deepEqual([neu([wenig(0)], [wenig(1)], woche), neu([wenig(1)], [wenig(1)], woche), neu([wenig(1)], [wenig(0)], woche)], [0, 0, 1]);
});

test("Seine eigene Wochenzahl haelt seine Absage nicht auf, die seines Trainers schon", () => {
  const absage = [{ action: "clear", date: DI }];
  const wer = (von, geklaert = true, ops = absage, belegt = false) => {
    const e = entscheide([befund({ was: "kraft", soll: 2, ist: 1, zuViel: false, ...(von ? { von } : {}) })], ops, () => belegt, geklaert);
    return e.genannt.length === 1 && e.sperrt.length === 0;
  };
  assert.deepEqual([wer(), wer("athlet"), wer("trainer")], [true, true, false]);
  // Beim Trainer braucht es beides: seine Worte und die geklaerte Rueckfrage.
  const mitWort = [{ ...absage[0], aufWunsch: "die Kraft lasse ich weg" }];
  assert.deepEqual([wer("trainer", false, mitWort, true), wer("trainer", true, mitWort, true)], [false, true]);
  // Streicht der Coach von sich aus, gilt auch die eigene Wochenzahl.
  assert.equal(wer(undefined, true, [{ ...absage[0], vereinbart: false }]), false);
});

test("Der gespeicherte Plan ueberlebt das Einlesen, und Unlesbares faellt weg statt ergaenzt zu werden", () => {
  const p = normalisiereMakroplan({ am: MO, wochen: [{ montag: MI, stunden: "8", fahrtage: 9, anker: { art: "yoga", minuten: 60 }, anzahl: { kraft: 2, lauf: -1 }, von: "nachbar" }, { montag: "bald", stunden: 5 }] });
  assert.deepEqual(p.wochen, [{ montag: MO, stunden: 8, anzahl: { kraft: 2 } }]);
  assert.deepEqual(normalisiereMakroplan(JSON.parse(JSON.stringify(p))), p);
});
