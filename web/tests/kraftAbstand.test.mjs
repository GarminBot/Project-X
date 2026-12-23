// Schwere Beinkraft und die harte Einheit (lib/kraftAbstand.ts).
//
// Die Regel: schwere oder explosive Beinkraft liegt nie in den 24 Stunden vor
// einem Schwellen- oder VO2max-Reiz, nie an zwei Tagen in Folge und hoechstens an
// zwei Tagen je Kalenderwoche. Was "schwer" ist, liest der Code am Titel der
// Einheit, den die Planung schreibt, und erst dann am Text.
//
// Alle Daten erfunden. Mo 05.10.2026 bis So 11.10.2026.
import { test } from "node:test";
import assert from "node:assert/strict";
import { KRAFT_VOR_REIZ_STUNDEN, SCHWERE_KRAFT_TAGE_MAX, erzwingeKraftAbstand, istSchwereBeinkraft, kraftAbstandAuftrag, kraftVerstoesse, streicheKraftAmFahrtag } from "../lib/kraftAbstand.ts";

const SO0 = "2026-10-04";
const MO = "2026-10-05";
const DI = "2026-10-06";
const MI = "2026-10-07";
const DO = "2026-10-08";
const FR = "2026-10-09";
const SA = "2026-10-10";
const SO = "2026-10-11";
const MO2 = "2026-10-12";

const z = (date, sessionTyp, title, extra = {}) => ({ date, sessionTyp, title, detail: "", ...extra });
const schwer = (date, extra = {}) => z(date, "kraft", "Krafttraining: Maximalkraft", extra);
const leicht = (date, extra = {}) => z(date, "kraft", "Kraft: Rumpf und Stabilität (leicht)", extra);
const hit = (date, extra = {}) => z(date, "hit", "VO2max-Intervalle", { arbeitMin: 16, ...extra });
const schwelle = (date, extra = {}) => z(date, "schwelle", "Schwellenlauf", { arbeitMin: 24, ...extra });
const locker = (date, extra = {}) => z(date, "z1z2", "Lockerer Dauerlauf", extra);
const k = (extra = {}) => ({ heute: MO, mindestTage: 2, ...extra });

test("Was schwere Beinkraft ist — der Titel entscheidet vor dem Text", async (t) => {
  const ist = (title, detail = "", sessionTyp = "kraft") => istSchwereBeinkraft({ sessionTyp, title, detail });

  await t.test("der Titel nennt sie schwer oder explosiv", () => {
    for (const titel of [
      "Krafttraining: Maximalkraft",
      "Kraft — Maximalkraft (Volumen reduziert)",
      "Kraft Maximalkraft + Plyometrie",
      "Kraft: Umwandlung (explosiv) + Plyometrie",
      "Kraft: schwere Kniebeuge",
      "Kraft: Deadlift-Schwerpunkt",
      "Kraft: Clean-Schwerpunkt",
      "Beinkraft",
      "Kraft mit Sprüngen",
      "Kraft Maximalkraft + Rumpf",
    ]) {
      assert.equal(ist(titel), true, titel);
    }
  });

  await t.test("der Titel nennt sie ausdruecklich leicht — das geht jedem anderen Wort vor", () => {
    for (const titel of [
      "Krafttraining — leichter Zusatzreiz",
      "Kraft — Anatomische Anpassung + Plyometrie Stufe 1",
      "Kraft (Erhaltung) — Oberkörper inklusive",
      "Krafttraining (Eigengewicht, zuhause)",
      "Kraft — präventiv",
      "Kraft — Technik Kniebeuge",
    ]) {
      // Auch wenn der Text von schweren Lasten spricht (an einem anderen Tag).
      assert.equal(ist(titel, "Kein Kreuzheben, keine schweren Kniebeugen: die schwere Maximalkraft liegt am Samstag. Kniebeuge 3x5 moderat."), false, titel);
    }
  });

  await t.test("Erhalt heisst nicht leicht: gleiche Intensitaet, weniger Umfang (Pruefer-Befund 16.11.2026)", () => {
    assert.equal(ist("Kraft: Umwandlung (Erhalt)"), true);
    assert.equal(ist("Krafttraining (Erhaltung, Taper)", "Kniebeuge 2x3 @ 85 % 1RM, Kreuzheben 2x3 @ 85 %."), true);
    assert.equal(ist("Kraft In-Season-Erhalt", "Kniebeuge 3x3 @ 85 %."), true);
    assert.equal(ist("Kraft (Erhaltung)", "Kniebeuge 2x10 mit leichtem Gewicht, Rumpf."), false);
  });

  await t.test("Beinkraft heisst Beine und Last: Oberkoerper, hohe Wiederholungen, eine Last unter 80 % sind es nicht", () => {
    assert.equal(ist("Maximalkraft Oberkörper", "Bankdrücken 5x3, Klimmzüge."), false);
    assert.equal(ist("Krafttraining B", "Bankdrücken 5x5 @ 85 % 1RM, Rudern 4x6."), false, "85 % am Bankdruecken");
    assert.equal(ist("Kraft: Kniebeuge und Ausfallschritte", "3x12 mit leichtem Gewicht."), false);
    assert.equal(ist("Kraft Beine: Goblet Squat", "3x12 Kettlebell."), false);
    assert.equal(ist("Krafttraining (Split Squats + Single-Leg Deadlift + Nordic + Arm-Pump)", "3x10 je Bein, Kurzhanteln."), false);
    assert.equal(ist("Krafttraining", "Kniebeuge 3 x 5 bei 75 %."), false, "die genannte Last entscheidet");
    assert.equal(ist("Kraft: Kniebeuge", "Kniebeuge 3x5 bei 75 %."), false);
    // Ohne jede Angabe bleibt eine Hebe-Uebung im Titel schwer.
    assert.equal(ist("Kraft: Kniebeuge"), true);
    // Schweres Gewicht neben einer Beinuebung, auch in eigenen Saetzen.
    assert.equal(ist("Kraft (Basis)", "Kniebeuge oder Ausfallschritte, Kreuzheben. 3 Sätze zu 5–8 Wiederholungen mit schwerem Gewicht."), true);
    // Schweres Gewicht allein, ohne Wiederholungszahl (sonst verdeckt die Regel der Saetze diese).
    assert.equal(ist("Krafttraining", "Kniebeuge und Kreuzheben mit schwerem Gewicht, volle Pausen."), true);
    assert.equal(ist("Krafttraining", "Rudern und Bankdrücken mit schwerem Gewicht."), false, "ohne Beinuebung keine Beinkraft");
  });

  await t.test("Maximalkraft im Text zaehlt nicht, wenn der Satz sie verneint oder einen anderen Tag meint", () => {
    assert.equal(ist("Krafttraining (Arm-Pump-Fokus + Koordination)", "Kein Kreuzheben, keine schweren Kniebeugen: die schwere Maximalkraft liegt am Samstag."), false);
    assert.equal(ist("Krafttraining", "Nach der Maximalkraft vom Montag heute nur Rumpf."), false);
    assert.equal(ist("Krafttraining", "Maximalkraft-Block ist abgeschlossen, heute Kraftausdauer 3x15."), false);
  });

  await t.test("'Schwerpunkt' ist kein 'schwer', und nur leichte Inhalte sind leicht", () => {
    assert.equal(ist("Kraft — Schwerpunkt Rumpf"), false);
    assert.equal(ist("Kraft: Rumpf und Mobilität"), false);
    assert.equal(ist("Plank-Vorbereitung"), false);
  });

  await t.test("bei neutralem Titel entscheidet der Text: Last ab 80 %, wenige Wiederholungen an einer Bein-Grunduebung, das Wort Maximalkraft", () => {
    assert.equal(ist("Krafttraining", "3 Grundübungen à 3–5 Wdh. @ 80–85 % 1RM, Rumpf."), true);
    assert.equal(ist("Krafttraining (Athletik + Arm-Pump)", "Split Squats 3x8/Bein, Single-Leg Deadlift 3x8, Kreuzheben 3x6-8, Bench Press 3x6-8."), true, "Kreuzheben mit sechs Wiederholungen");
    assert.equal(ist("Krafttraining", "Squat 55 kg 4×5, RDL moderat 3×8."), true);
    assert.equal(ist("Krafttraining", "Heute Maximalkraft: Grundübungen mit vollen Pausen."), true);
    // Nicht schwer: hohe Wiederholungszahlen, Prozent vom Umfang, die verneinte Maximalkraft.
    assert.equal(ist("Athletik: Ganzkörper", "Kniebeuge zur Bank 10-12, Liegestütze 6-8, Ausfallschritt 6-8 je Bein, Plank 2x10-15 s."), false);
    assert.equal(ist("Krafttraining", "Ausfallschritte 3×8/Bein, RDL mit Langhantel moderat 3×8, Liegestütz 3×10."), false);
    assert.equal(ist("Krafttraining", "Umfang heute auf ca. 70 % des Üblichen, Volumen um 10 % reduziert."), false);
    assert.equal(ist("Krafttraining", "Keine Maximalkraft heute, nur Rumpf und Beweglichkeit."), false);
    // Die Zahl gehoert zur Uebung: "Deadlift 2x8, Nordic Curls 3x6" ist nicht schwer.
    assert.equal(ist("Krafttraining", "Single-Leg Deadlift 2x8 je Seite, Nordic Curls 3x6."), false);
  });

  await t.test("eine gekoppelte Zeile zaehlt nur ueber ihren Titel — und 'locker' meint dort die Ausfahrt", () => {
    assert.equal(ist("Krafttraining (Maximalkraft) + Lockere Ausfahrt", "Sub-Schwelle bei 88–95 % der Schwelle.", "z1z2"), true);
    assert.equal(ist("Kraft + lockere Ausfahrt", "Tempoblock bei 88–95 % der Schwelle.", "z1z2"), false, "Prozente der Schwelle sind keine Last");
    assert.equal(ist("Lockerer Dauerlauf", "Danach Maximalkraft.", "z1z2"), false, "keine Krafteinheit");
    assert.equal(ist("Ruhetag", "Kraft faellt aus.", "ruhe"), false);
    // Spruenge neben dem Lauf sind Lauf-ABC, keine Beinkraft.
    assert.equal(ist("Lockerer Lauf + Athletik (Sprünge, Skippings)", "Locker, danach 4x Skippings.", "z1z2"), false);
  });
});

test("Nie in den 24 Stunden vor einem Reiz", async (t) => {
  await t.test("am Vorabend, am Vormorgen, ohne Tagesabschnitt: ein Verstoss — die Kraft weicht", () => {
    for (const [kraft, reiz, was] of [
      [schwer(SA, { slot: "pm" }), hit(SO, { slot: "am" }), "Vorabend"],
      [schwer(SA, { slot: "am" }), hit(SO, { slot: "am" }), "morgens und morgens: genau 24 h"],
      [schwer(SA, { slot: "pm" }), schwelle(SO, { slot: "pm" }), "abends und abends: genau 24 h"],
      [schwer(SA), hit(SO), "ohne Tagesabschnitt gilt die vorsichtige Lesart"],
    ]) {
      const v = kraftVerstoesse([kraft, reiz], k());
      assert.equal(v.length, 1, was);
      assert.equal(v[0].art, "vorReiz");
      assert.equal(v[0].datum, SA);
      assert.equal(v[0].reizDatum, SO);
      assert.equal(v[0].netzZiel, SA, "die Kraft kann leicht werden");
      assert.equal(v[0].behebbar, true);
      assert.equal(v[0].athletenText, null);
      assert.match(v[0].text, /nie in den 24 h vor/);
    }
  });

  await t.test("weit genug: Kraft am Morgen, Reiz am Abend des Folgetags — oder zwei Tage davor", () => {
    assert.deepEqual(kraftVerstoesse([schwer(SA, { slot: "am" }), hit(SO, { slot: "pm" })], k()), []);
    assert.deepEqual(kraftVerstoesse([schwer(SA, { startTime: "07:00" }), hit(SO, { startTime: "19:00" })], k()), []);
    assert.deepEqual(kraftVerstoesse([schwer(FR), hit(SO)], k()), []);
    // Die Startzeit geht dem Tagesabschnitt vor.
    assert.equal(kraftVerstoesse([schwer(SA, { slot: "am", startTime: "11:30" }), hit(SO, { slot: "am", startTime: "10:00" })], k()).length, 1);
  });

  await t.test("am selben Tag: die Kraft NACH dem Reiz ist richtig, davor nicht", () => {
    assert.deepEqual(kraftVerstoesse([hit(DI, { slot: "am" }), schwer(DI, { slot: "pm" })], k()), []);
    const davor = kraftVerstoesse([schwer(DI, { slot: "am" }), hit(DI, { slot: "pm" })], k());
    assert.equal(davor.length, 1);
    assert.equal(davor[0].reizDatum, DI);
    // Eine gekoppelte Zeile ("erst Schwelle, dann Kraft") ist ihr eigener Reiz.
    assert.deepEqual(kraftVerstoesse([z(DI, "hit", "Schwelle + Maximalkraft", { arbeitMin: 24 })], k()), []);
  });

  await t.test("leichte Kraft, ein Reiz unter der Mindestdosis, ein lockerer Lauf: kein Verstoss", () => {
    assert.deepEqual(kraftVerstoesse([leicht(SA, { slot: "pm" }), hit(SO, { slot: "am" })], k()), []);
    assert.deepEqual(kraftVerstoesse([schwer(SA), z(SO, "hit", "Aktivierung mit Steigerungen", { arbeitMin: 4 })], k()), []);
    assert.deepEqual(kraftVerstoesse([schwer(SA), locker(SO)], k()), []);
    assert.deepEqual(kraftVerstoesse([schwer(SA, { outcome: "ausgefallen" }), hit(SO)], k()), []);
  });

  await t.test("auch vor einem Wettkampf — aus dem Plan oder aus dem Kalender", () => {
    assert.equal(kraftVerstoesse([schwer(SA), z(SO, "wettkampf", "Stadtlauf")], k())[0]?.reizDatum, SO);
    assert.equal(kraftVerstoesse([schwer(SA), locker(SO)], k({ renntage: new Set([SO]) }))[0]?.reizDatum, SO);
  });

  await t.test("steht die Kraft fest, weicht sie nicht: der zweite Versuch verschiebt die harte Einheit, und der Athlet erfaehrt es", () => {
    const v = kraftVerstoesse([schwer(SA, { pinned: true }), hit(SO)], k());
    assert.equal(v[0].netzZiel, null);
    assert.equal(v[0].behebbar, true, "die harte Einheit ist aenderbar");
    assert.match(v[0].text, /Die Krafteinheit steht fest/);
    assert.match(v[0].athletenText, /weniger als 24 Stunden nach deiner schweren Krafteinheit vom Sa 10\.10\./);
    assert.doesNotMatch(v[0].athletenText, /R-\d|ae|oe|ue(?!r)|Reiz/);
    // Stehen beide fest, kann auch der zweite Versuch nichts tun.
    const beide = kraftVerstoesse([schwer(SA, { pinned: true }), hit(SO, { pinned: true })], k());
    assert.equal(beide[0].behebbar, false);
    assert.match(beide[0].text, /Beide stehen fest/);
    // Eine gekoppelte Zeile kann der Code nicht teilen: sie weicht nicht von selbst.
    const gekoppelt = kraftVerstoesse([z(SA, "z1z2", "Krafttraining (Maximalkraft) + lockere Ausfahrt"), hit(SO)], k());
    assert.equal(gekoppelt[0].netzZiel, null);
    assert.equal(gekoppelt[0].behebbar, true);
  });

  await t.test("gestern schwer, heute hart: ein Befund, aber die Kraft von gestern aendert niemand mehr", () => {
    const v = kraftVerstoesse([schwer(MO, { slot: "pm" }), hit(DI, { slot: "am" })], k({ heute: DI }));
    assert.equal(v.length, 1);
    assert.equal(v[0].netzZiel, null);
    assert.equal(v[0].behebbar, true);
    // Liegt auch der Reiz in der Vergangenheit, ist es kein Befund mehr.
    assert.deepEqual(kraftVerstoesse([schwer(MO), hit(DI)], k({ heute: MI })), []);
  });

  await t.test("Trainingslager und Rennserie haben ihre eigene Struktur", () => {
    assert.deepEqual(kraftVerstoesse([schwer(SA), hit(SO)], k({ ausgenommenAm: (d) => d === SO })), []);
    assert.deepEqual(kraftVerstoesse([schwer(SA), hit(SO)], k({ ausgenommenAm: (d) => d === SA })), []);
  });
});

test("Nie an zwei Tagen in Folge, hoechstens an zwei Tagen je Woche", async (t) => {
  await t.test("zwei Tage in Folge: der spaetere wird leicht", () => {
    const v = kraftVerstoesse([schwer(DI), schwer(MI), locker(DO)], k());
    assert.equal(v.length, 1);
    assert.equal(v[0].art, "folgetag");
    assert.equal(v[0].netzZiel, MI);
    assert.match(v[0].text, /an zwei Tagen in Folge \(Di 06\.10\. und Mi 07\.10\.\)/);
    // Steht der spaetere fest, der fruehere; stehen beide fest, entscheidet der Athlet.
    assert.equal(kraftVerstoesse([schwer(DI), schwer(MI, { pinned: true })], k())[0].netzZiel, DI);
    const beide = kraftVerstoesse([schwer(DI, { pinned: true }), schwer(MI, { pinned: true })], k());
    assert.equal(beide[0].netzZiel, null);
    assert.match(beide[0].athletenText, /an zwei Tagen in Folge, und beide Einheiten stehen fest/);
    // Eine leichte Einheit daneben ist in Ordnung.
    assert.deepEqual(kraftVerstoesse([schwer(DI), leicht(MI), schwer(DO)], k()), []);
    // Ueber die Wochengrenze.
    assert.equal(kraftVerstoesse([schwer(SO), schwer(MO2)], k())[0].netzZiel, MO2);
  });

  await t.test("dreimal dieselbe schwere Einheit an drei Tagen in Folge: der mittlere Tag wird leicht, zwei bleiben", () => {
    const zeilen = [schwer(DI), schwer(MI), schwer(DO)];
    const r = erzwingeKraftAbstand(zeilen, k(), (zeile) => ({ ...zeile, title: "Kraft: Rumpf und Stabilität (leicht)" }));
    assert.deepEqual(r.geaendert.map((g) => g.datum), [MI]);
    assert.deepEqual(kraftVerstoesse(r.zeilen, k()), []);
  });

  await t.test("an drei Tagen der Woche: der letzte aenderbare wird leicht", () => {
    const v = kraftVerstoesse([schwer(MO), schwer(MI), schwer(FR)], k());
    assert.equal(v.length, 1);
    assert.equal(v[0].art, "zuOft");
    assert.equal(v[0].netzZiel, FR);
    assert.match(v[0].text, new RegExp(`an 3 Tagen — hoechstens an ${SCHWERE_KRAFT_TAGE_MAX}`));
    assert.equal(kraftVerstoesse([schwer(MO), schwer(MI), schwer(FR, { pinned: true })], k())[0].netzZiel, MI);
    // Zwei sind in Ordnung, und die Woche zaehlt von Montag bis Sonntag.
    assert.deepEqual(kraftVerstoesse([schwer(MO), schwer(DO)], k()), []);
    assert.deepEqual(kraftVerstoesse([schwer(SO0), schwer(DI), schwer(FR)], k()), []);
  });

  await t.test("wo Kraft der Sport ist, gelten Folgetage und Wochenzahl nicht — die 24 Stunden vor dem Reiz schon", () => {
    const sport = k({ ohneHaeufigkeit: true });
    assert.deepEqual(kraftVerstoesse([schwer(MO), schwer(DI), schwer(DO), schwer(SA)], sport), []);
    assert.equal(kraftVerstoesse([schwer(SA), schwelle(SO)], sport).length, 1);
  });
});

test("Die letzte Sicherung macht aus der schweren Krafteinheit eine leichte — nie mehr", async (t) => {
  const ersatz = (zeile) => ({ ...zeile, title: "Kraft: Rumpf und Stabilität (leicht)", detail: "Rumpf.", durationMin: 30 });

  await t.test("vor dem Reiz: die Kraft wird leicht, die harte Einheit bleibt", () => {
    const r = erzwingeKraftAbstand([schwer(SA, { slot: "pm" }), hit(SO, { slot: "am" })], k(), ersatz);
    assert.deepEqual(r.geaendert, [{ datum: SA, vorher: "Krafttraining: Maximalkraft", art: "vorReiz" }]);
    assert.equal(r.zeilen[0].sessionTyp, "kraft", "es bleibt eine Krafteinheit — die Kraft der Woche geht nicht verloren");
    assert.equal(r.zeilen[1].sessionTyp, "hit");
    assert.deepEqual(kraftVerstoesse(r.zeilen, k()), []);
  });

  await t.test("Vereinbartes, Gekoppeltes und Zeilen des Aufrufers, die feststehen, bleiben", () => {
    for (const fest of [schwer(SA, { pinned: true }), schwer(SA, { fest: true }), z(SA, "z1z2", "Krafttraining (Maximalkraft) + lockere Ausfahrt")]) {
      const r = erzwingeKraftAbstand([fest, hit(SO)], k(), ersatz);
      assert.deepEqual(r.geaendert, []);
      assert.equal(r.zeilen[1].sessionTyp, "hit", "die harte Einheit fasst die Sicherung nie an");
    }
  });

  await t.test("die Kraft von gestern zaehlt als Zeile DAVOR, geaendert wird nur der Plan", () => {
    const r = erzwingeKraftAbstand([schwer(DI), locker(MI)], k({ heute: DI }), ersatz, [schwer(MO)]);
    assert.deepEqual(r.geaendert.map((g) => g.datum), [DI], "zwei Tage in Folge: heute wird leicht");
  });

  await t.test("ein Ersatz, der die Einheit nicht entschaerft, laeuft nicht endlos", () => {
    const r = erzwingeKraftAbstand([schwer(SA), hit(SO)], k(), (zeile) => zeile);
    assert.equal(r.geaendert.length, 1);
  });
});

test("Der Auftrag ans Planungsmodell nennt die Regel", () => {
  const text = kraftAbstandAuftrag({});
  assert.match(text, /## Kraft und harte Einheiten/);
  assert.match(text, new RegExp(`nie in den ${KRAFT_VOR_REIZ_STUNDEN} h vor`));
  assert.match(text, /Nie an zwei Tagen in Folge/);
  assert.match(text, /im Titel so/);
  assert.doesNotMatch(kraftAbstandAuftrag({ ohneHaeufigkeit: true }), /Nie an zwei Tagen in Folge/);
});

test("Ein Tag mit festem Termin: die Krafteinheit dort ist der Termin und weicht nie von selbst", () => {
  const fix = k({ fixTag: (d) => d === SA });
  const crossfit = z(SA, "kraft", "Kraft/CrossFit: Squat-Schwerpunkt + WOD");
  const v = kraftVerstoesse([crossfit, schwelle(SO)], fix);
  assert.equal(v.length, 1);
  assert.equal(v[0].netzZiel, null, "der Termin weicht nicht");
  assert.equal(v[0].behebbar, true, "der zweite Versuch verschiebt die harte Einheit");
  assert.match(v[0].athletenText, /nach deiner schweren Krafteinheit vom Sa 10\.10\./);
  const r = erzwingeKraftAbstand([crossfit, schwelle(SO)], fix, (zeile) => ({ ...zeile, title: "Kraft leicht" }));
  assert.deepEqual(r.geaendert, []);
  // Folgetage: weicht der andere Tag.
  assert.equal(kraftVerstoesse([crossfit, schwer(SO)], fix)[0].netzZiel, SO);
  assert.equal(kraftVerstoesse([schwer(FR), crossfit], fix)[0].netzZiel, FR);
});

test("In der Plan-Pruefung: ein Befund fuer den Coach, fuer den Athleten nur, wenn die Kraft feststeht", async () => {
  const { pruefePlan, athletenZeile } = await import("../lib/planSanity.ts");
  const LEER = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  const soll = () => ({ kraft: null, qualitaet: null, ausnahmen: [] });
  const ctx = (extra = {}) => ({ wochen: { soll, heute: MO, vergangenesGeliefert: true }, abstand: { mindestTage: 2 }, kraftAbstand: { ohneHaeufigkeit: false }, ...extra });
  const tag = (zeile) => ({ ...zeile, durationMin: 60 });
  const plan = [tag(locker(MO)), tag(locker(DI)), tag(locker(MI)), tag(locker(DO)), tag(locker(FR)), tag(schwer(SA, { slot: "pm" })), tag(hit(SO, { slot: "am" }))];
  const befunde = pruefePlan(plan, LEER, ctx()).filter((b) => b.kraftAbstand);
  assert.equal(befunde.length, 1);
  assert.equal(befunde[0].art, "kraft");
  assert.equal(befunde[0].stufe, "warnung");
  assert.deepEqual(befunde[0].kraftAbstand, { art: "vorReiz", datum: SA, reizDatum: SO, netzZiel: SA });
  assert.equal(athletenZeile(befunde[0]), null, "ein Verstoss fuehrt zur Korrektur, nicht zu einem Hinweis an den Athleten");
  // Vereinbart: der Athlet liest es.
  const fest = pruefePlan(plan.map((t) => (t.date === SA ? { ...t, pinned: true } : t)), LEER, ctx()).filter((b) => b.kraftAbstand);
  assert.match(athletenZeile(fest[0]), /weniger als 24 Stunden nach deiner schweren Krafteinheit/);
  // Ohne den Kontext laeuft die Pruefung nicht.
  assert.deepEqual(pruefePlan(plan, LEER, ctx({ kraftAbstand: null })).filter((b) => b.kraftAbstand), []);
  // Die Startzeit der Zeile zaehlt: Kraft am Samstagmorgen, Reiz am Sonntagabend.
  const frueh = plan.map((t) => (t.date === SA ? { ...t, slot: "am", startTime: "07:30" } : t.date === SO ? { ...t, slot: "pm", startTime: "18:00" } : t));
  assert.deepEqual(pruefePlan(frueh, LEER, ctx()).filter((b) => b.kraftAbstand), []);
});

test("Ist die Krafteinheit schon vorbei, nennt der Satz nur noch die harte Einheit", () => {
  const v = kraftVerstoesse([schwer(MO, { slot: "pm", pinned: true }), hit(DI, { slot: "am" })], k({ heute: DI }));
  assert.match(v[0].athletenText, /wenn er die harte Einheit verschieben soll/);
  const zukunft = kraftVerstoesse([schwer(MO, { slot: "pm", pinned: true }), hit(DI, { slot: "am" })], k());
  assert.match(zukunft[0].athletenText, /wenn er eine der beiden verschieben soll/);
});

test("Ein Wettkampftag zaehlt ueber die Renntage, auch wenn die Zeile des Tages ihren eigenen Grund traegt (Pruefer-Befund 16.11.2026)", () => {
  // Die Normalisierung setzt an einen leeren Wettkampftag eine fix-Zeile mit dem Namen des
  // Matchs. Ihr Titel ist Fussball (oder ein Fahrtag), und harteTage legte den Grund danach fest:
  // schwere Kraft am Vorabend blieb unbemerkt.
  const kraftFr = schwer(FR, { slot: "pm" });
  for (const titel of ["Meisterschaftsmatch FC Künten", "MX-Rennen Frauenfeld"]) {
    const v = kraftVerstoesse([kraftFr, z(SA, "fix", titel)], k({ renntage: new Set([SA]) }));
    assert.equal(v.filter((x) => x.art === "vorReiz").length, 1, titel);
  }
  // Ohne Renntag ist ein Match-Titel allein kein Wettkampf fuer diese Regel.
  assert.equal(kraftVerstoesse([kraftFr, z(SA, "fix", "Meisterschaftsmatch FC Künten")], k()).length, 0);
});

test("Der Standardplan legt am Tag vor einer harten Einheit nur leichte Kraft (Pruefer-Befund 16.11.2026)", async () => {
  const { generateWeekPlan } = await import("../lib/planner.ts");
  let leichtGesetzt = 0;
  for (const level of ["amateur", "elite"]) {
    for (const woche of [1, 2, 3, 4]) {
      const tage = generateWeekPlan("laufsport", level, woche, MO, null, false);
      const hartAm = new Set(tage.filter((t) => t.sessionTyp === "hit" || t.sessionTyp === "schwelle").map((t) => t.date));
      for (const t of tage) {
        if (t.sessionTyp !== "kraft") continue;
        const morgen = new Date(Date.parse(`${t.date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
        if (!hartAm.has(morgen)) continue;
        assert.equal(istSchwereBeinkraft(t), false, `${level} Woche ${woche} ${t.date}: ${t.title}`);
        assert.equal(t.title, "Krafttraining (leicht)");
        leichtGesetzt++;
      }
      // Die uebrige Kraft bleibt Maximalkraft.
      assert.ok(tage.filter((t) => t.sessionTyp === "kraft").every((t) => t.title === "Krafttraining (leicht)" || istSchwereBeinkraft(t)));
    }
  }
  assert.ok(leichtGesetzt > 0, "das Muster legt die Kraft vor eine harte Einheit — sonst prueft der Test nichts");
});

// ── AM FAHRTAG KEINE KRAFT (Entscheid Fynn, 22.12.2026) ─────────────────────
//
// Ein MX-Athlet fuhr am Nachmittag Motocross, und am Abend stand Kraft im Plan. Die Pruefung sagte
// nichts dazu: ein Fahrtag zaehlte nicht als Reiz, und «am selben Tag danach» galt als richtig.
const mx = (date, extra = {}) => z(date, "hit", "MX Fahrtag: Motos", { arbeitMin: 60, ...extra });

test("Fahrtag: jede Krafteinheit am selben Tag ist ein Verstoss, auch leicht und auch nach dem Fahren", () => {
  for (const kraft of [schwer(MI, { slot: "pm" }), leicht(MI, { slot: "pm" }), z(MI, "kraft", "Oberkörper und Rumpf", { slot: "am" })]) {
    const v = kraftVerstoesse([mx(MI, { slot: "am" }), kraft], k());
    assert.deepEqual(v.map((x) => [x.art, x.datum]), [["amFahrtag", MI]], kraft.title);
    assert.equal(v[0].behebbar, true);
  }
  // Reine Beweglichkeit bleibt, und ohne Fahrt ist dieselbe Kraft in Ordnung.
  assert.deepEqual(kraftVerstoesse([mx(MI), z(MI, "kraft", "Mobilität und Dehnen")], k()), []);
  assert.deepEqual(kraftVerstoesse([locker(MI), leicht(MI)], k()), []);
});

test("Fahrtag: gefahren ist gefahren, auch wenn es nie im Plan stand; abgesagt ist kein Fahrtag", () => {
  assert.deepEqual(kraftVerstoesse([leicht(MO)], k({ fahrtage: new Set([MO]) })).map((x) => x.art), ["amFahrtag"]);
  assert.deepEqual(kraftVerstoesse([mx(MI, { outcome: "ausgefallen" }), leicht(MI)], k()), []);
});

test("Fahrtag: schwere Beinkraft in den 24 h davor ist ein Verstoss, leichte nicht, 48 h davor auch nicht", () => {
  assert.deepEqual(kraftVerstoesse([schwer(DI), mx(MI, { slot: "am" })], k()).map((x) => [x.art, x.datum, x.reizDatum]), [["vorReiz", DI, MI]]);
  assert.deepEqual(kraftVerstoesse([leicht(DI), mx(MI)], k()), []);
  assert.deepEqual(kraftVerstoesse([schwer(MO), mx(MI)], k()), []);
});

test("Fahrtag: gestrichen wird nur freie Kraft, Vereinbartes geht als Frage an den Athleten", () => {
  const frei = streicheKraftAmFahrtag([mx(MI, { slot: "am" }), schwer(MI, { slot: "pm" }), leicht(DO)], k());
  assert.deepEqual(frei.zeilen.map((x) => x.date), [MI, DO]);
  assert.deepEqual(frei.gestrichen, [{ datum: MI, vorher: "Krafttraining: Maximalkraft" }]);
  const zeilen = [mx(MI, { slot: "am" }), leicht(MI, { slot: "pm", pinned: true })];
  assert.equal(streicheKraftAmFahrtag(zeilen, k()).zeilen.length, 2);
  const [v] = kraftVerstoesse(zeilen, k());
  assert.equal(v.behebbar, false);
  assert.match(v.athletenText, /Tag ohne Motorrad/);
});

test("Fahrtag: ein Kraftteil in der Fahreinheit zaehlt, Griffkraft und «statt Kraft» nicht", () => {
  const arten = (title) => kraftVerstoesse([z(MI, "hit", title, { arbeitMin: 40 })], k()).map((x) => x.art);
  assert.deepEqual(arten("MX Motos + Krafttraining"), ["amFahrtag"]);
  assert.deepEqual(arten("MX Motos, Fokus Griffkraft"), []);
  assert.deepEqual(arten("MX Motos statt Kraft"), []);
});

test("Fahrtag: der Auftrag an die Planung sagt es, aber nur, wer faehrt, liest es", () => {
  assert.match(kraftAbstandAuftrag(k(), { mx: true }), /Fahrtag/);
  assert.doesNotMatch(kraftAbstandAuftrag(k()), /Fahrtag/);
});
