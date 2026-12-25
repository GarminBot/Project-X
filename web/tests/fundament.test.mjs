// Die Fundamentphase (lib/fundament.ts) — Fynns Trainingsdokument vom 11.11.2026,
// 11.4 (R-86), mit den Entscheiden vom selben Tag.
//
// Der bestaetigte Fall: ein Wiedereinsteiger blieb rund sechs Monate in der
// Vorsichtslogik, weil kein Exit-Kriterium definiert war. Diese Tests halten die
// Zusagen fest: die Phase hat einen Anfang, drei Kriterien mit drei Antworten,
// Zeit-Leitplanken, einen faelligen Entscheid — und ein Ende ohne stille Verlaengerung.
// Keine echten Werte eines Kontos.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ENTSCHEID_FRIST_TAGE,
  ERFUELLUNG_MIN,
  FUNDAMENT_PAUSE_WOCHEN,
  KRITERIEN_WOCHEN,
  fundamentEintragAus,
  fundamentLage,
  fundamentSteuerungAus,
  langePauseAus,
  neuePauseAus,
} from "../lib/fundament.ts";
import { shiftIsoDate, wochenMontag } from "../lib/time.ts";

const HEUTE = "2026-11-11"; // ein Mittwoch
const vor = (n) => shiftIsoDate(HEUTE, -n);
const MONTAG = wochenMontag(HEUTE);
/** Die vier ganzen Wochen vor der laufenden — das Fenster der Kriterien. */
const FENSTER = { von: shiftIsoDate(MONTAG, -28), bis: shiftIsoDate(MONTAG, -1) };

/** Jeden zweiten Tag eine Einheit, ueber `tage` Tage bis gestern. */
const trainingsTage = (abTag, bisTag = vor(1), alle = 2) => {
  const out = [];
  for (let d = abTag; d <= bisTag; d = shiftIsoDate(d, alle)) out.push(d);
  return out;
};

/** Ein Wochenplan im Fenster: Mo locker, Mi Schwelle, Fr locker, So lang — alles gemacht. */
function einhaltung({ ausgefallen = [], ohneSchwelle = [], von = FENSTER.von, wochen = KRITERIEN_WOCHEN } = {}) {
  const out = [];
  for (let w = 0; w < wochen; w++) {
    const m = shiftIsoDate(von, 7 * w);
    const tag = (i, typ) => ({ date: shiftIsoDate(m, i), sessionTyp: typ, outcome: "gemacht" });
    out.push(tag(0, "z1z2"), tag(1, "ruhe"), tag(4, "z1z2"), tag(6, "z1z2"));
    if (!ohneSchwelle.includes(w)) out.push(tag(2, "schwelle"));
    else out.push(tag(2, "z1z2"));
  }
  for (const d of ausgefallen) {
    const t = out.find((x) => x.date === d);
    if (t) t.outcome = "ausgefallen";
  }
  return out.map((t) => (t.sessionTyp === "ruhe" ? { ...t, outcome: "ruhetag" } : t));
}

/** Einheiten mit stabiler Grundlage: lange lockere Laeufe mit Runden ohne Drift, und Puls fuer den EF-Trend. */
function einheiten({ drift = 0, von = shiftIsoDate(FENSTER.von, -56) } = {}) {
  const out = [];
  let i = 0;
  for (let d = von; d <= vor(1); d = shiftIsoDate(d, 2)) {
    const lang = i % 3 === 0;
    const runden = lang
      ? [0, 1, 2, 3, 4, 5].map((r) => ({ sekunden: 600, paceMinProKm: 6.0 * (r >= 3 ? 1 + drift / 100 : 1), puls: 140 }))
      : null;
    out.push({
      id: `e${i}`,
      date: d,
      type: "Lauf",
      title: "Lockerer Lauf",
      durationMin: lang ? 60 : 45,
      distanceKm: lang ? 10 : 7.5,
      avgHr: 140,
      avgPaceMinPerKm: 6.0,
      avgWatts: null,
      normalizedWatts: null,
      elevationGainM: 20,
      trainingseffektAnaerob: 0.5,
      paceZonen: null,
      pulsRunden: null,
      leistungsZonen: null,
      pulsZonen: null,
      runden,
      // Mit Brustgurt: ohne geprueften Puls traegt weder Trend noch Entkopplung (R-130).
      sensoren: ["Pulssensor"],
      garminDetail: { sensoren: ["Pulssensor"] },
    });
    i++;
  }
  return out;
}

const basis = (extra = {}) => ({
  eintrag: null,
  level: "amateur",
  sport: "laufsport",
  setupAm: "2026-05-01",
  heute: HEUTE,
  trainingsTage: trainingsTage("2026-05-01"),
  einhaltung: einhaltung(),
  einheiten: einheiten(),
  reizDaten: einheiten(),
  settings: { thresholdPaceMinPerKm: 4.5, lthrRun: 170 },
  ...extra,
});

const wiedereinstieg = (beginn, extra = {}) => ({ art: "wiedereinstieg", beginn, quelle: "athlet", pauseWochen: 30, ...extra });

test("die Zahlen sind die unteren Enden der Spannen und die Entscheide vom 11.11.", () => {
  assert.equal(KRITERIEN_WOCHEN, 4);
  assert.equal(ERFUELLUNG_MIN, 0.85);
  assert.equal(FUNDAMENT_PAUSE_WOCHEN, 12);
  assert.equal(ENTSCHEID_FRIST_TAGE, 14);
});

test("Beginn: eine lange Pause NACH dem Kontostart aus den Daten; eine aeltere nur, wenn der Athlet sie nennt", () => {
  const tage = [...trainingsTage("2026-02-01", "2026-05-01"), ...trainingsTage("2026-08-20")]; // 111 Tage Pause
  assert.deepEqual(langePauseAus(tage, HEUTE, "2026-06-01"), { beginn: "2026-08-20", pauseWochen: 16 });
  // Die Pause endete VOR dem Kontostart: aus den Daten nichts (Entscheid 2).
  assert.equal(langePauseAus(tage, HEUTE, "2026-09-01"), null);
  // 11 Wochen sind die kurze Fassung (lib/wiedereinstieg.ts), keine Fundamentphase.
  assert.equal(langePauseAus([...trainingsTage("2026-02-01", "2026-05-01"), ...trainingsTage(shiftIsoDate("2026-05-01", 77))], HEUTE, null), null);

  // Die Pause beginnt die PLANPFLEGE als gespeicherten Eintrag — die Lage meldet sie als Aktion.
  // Die Rueckkehr vor zehn Tagen (Pause 15.07. bis 01.11.).
  const frisch = [...trainingsTage("2026-02-01", "2026-07-15"), ...trainingsTage(vor(10))];
  assert.deepEqual(neuePauseAus({ eintrag: null, setupAm: "2026-06-01", heute: HEUTE, trainingsTage: frisch }), { beginn: vor(10), pauseWochen: 15 });
  const lage = fundamentLage(basis({ setupAm: "2026-06-01", trainingsTage: frisch }));
  assert.deepEqual(lage.aktion, { art: "beginnen", beginn: vor(10), pauseWochen: 15 });
  assert.match(lage.text, /LANGE PAUSE ERKANNT: 15 Wochen ohne Einheit/);
  assert.equal(lage.laeuft, false, "bis zur Planpflege laeuft keine Phase — sonst saehen Planung und Chat Verschiedenes");
  // Ein Eintrag, der juenger ist als die Pause, verdraengt sie.
  assert.equal(neuePauseAus({ eintrag: { art: "wiedereinstieg", beginn: vor(5), quelle: "athlet" }, setupAm: "2026-06-01", heute: HEUTE, trainingsTage: frisch }), null);

  // Aus den Daten nur, solange die Rueckkehr im kurzen Wiedereinstieg liegt (sechs Wochen,
  // lib/wiedereinstieg.ts): bis und mit dem 42. Tag ja, danach nicht mehr. Die Rueckkehr
  // vom 20.08. (vor 83 Tagen) beginnt keine Phase — der Athlet trainiert laengst wieder.
  assert.equal(neuePauseAus({ eintrag: null, setupAm: "2026-06-01", heute: HEUTE, trainingsTage: tage }), null);
  const alt = fundamentLage(basis({ setupAm: "2026-06-01", trainingsTage: tage }));
  assert.equal(alt.aktion, null);
  assert.doesNotMatch(alt.text, /LANGE PAUSE ERKANNT/);
  const rueckkehrVor = (n) => [...trainingsTage("2026-02-01", "2026-05-01"), ...trainingsTage(vor(n))];
  assert.equal(neuePauseAus({ eintrag: null, setupAm: "2026-04-01", heute: HEUTE, trainingsTage: rueckkehrVor(41) })?.beginn, vor(41), "der 42. Tag der Rueckkehr: noch");
  assert.equal(neuePauseAus({ eintrag: null, setupAm: "2026-04-01", heute: HEUTE, trainingsTage: rueckkehrVor(42) }), null, "der 43.: nicht mehr");
  // Ein Einsteiger ohne Eintrag hat die Phase ab der Einrichtung.
  assert.deepEqual(fundamentEintragAus({ eintrag: null, level: "einsteiger", setupAm: "2026-10-12" }).eintrag, {
    art: "einsteiger",
    beginn: "2026-10-12",
    quelle: "einrichtung",
  });
  // Ein Amateur ohne Pause hat keine.
  assert.equal(fundamentEintragAus({ eintrag: null, level: "amateur", setupAm: "2026-05-01" }).eintrag, null);
  // Ein beendeter Einsteiger bekommt keine neue abgeleitet — auch wenn das Level noch "einsteiger" waere.
  const beendet = { art: "einsteiger", beginn: "2026-05-01", quelle: "einrichtung", ende: { am: "2026-08-01", grund: "kriterien" } };
  assert.equal(fundamentEintragAus({ eintrag: beendet, level: "einsteiger", setupAm: "2026-05-01" }).eintrag, beendet);
});

test("die Kriterien warten, bis die Phase vier ganze Wochen deckt — beim Wiedereinstieg nach den zwei Wochen ohne Intensitaet", () => {
  // Beginn vor 5 Wochen (Mittwoch): die zwei Wochen ohne Intensitaet reichen ins Fenster -> noch nicht pruefbar.
  const jung = fundamentLage(basis({ eintrag: wiedereinstieg(vor(35)) }));
  assert.equal(jung.laeuft, true);
  assert.equal(jung.fenster, null);
  assert.equal(jung.kriterien, null);
  assert.equal(jung.aktion, null);
  assert.match(jung.text, /Kriterien: noch nicht pruefbar/);
  // Die zwei Wochen ohne Intensitaet stehen da, solange sie laufen.
  const ganzJung = fundamentLage(basis({ eintrag: wiedereinstieg(vor(5)) }));
  assert.equal(ganzJung.ohneIntensitaetBis, shiftIsoDate(vor(5), 13));
  assert.match(ganzJung.text, /keine Intensitaet \(Schwelle\/HIT\) bis/);
  // Ein Konto mit zwei Wochen Verlauf (Einsteiger seit der Einrichtung vor 14 Tagen): keine Kriterien, kein Entscheid.
  const neu = fundamentLage(basis({ level: "einsteiger", setupAm: vor(14), trainingsTage: trainingsTage(vor(14)), einhaltung: [], einheiten: [] }));
  assert.deepEqual([neu.laeuft, neu.fenster, neu.entscheid, neu.aktion], [true, null, null, null]);
});

test("alle drei erfuellt: die Phase endet ueber die Kriterien — beim Einsteiger mit dem Level", () => {
  // Beginn vor 7 Wochen: 14 Tage ohne Intensitaet, dann vier ganze Wochen.
  const l = fundamentLage(basis({ eintrag: wiedereinstieg(shiftIsoDate(FENSTER.von, -14)) }));
  assert.equal(l.kriterien.erfuellung.stand, "erfuellt", l.kriterien.erfuellung.text);
  assert.equal(l.kriterien.grundlage.stand, "erfuellt", l.kriterien.grundlage.text);
  assert.equal(l.kriterien.schwelle.stand, "erfuellt", l.kriterien.schwelle.text);
  assert.deepEqual(l.aktion, { art: "beenden", grund: "kriterien" });
  assert.equal(l.laeuft, false);
  assert.match(l.text, /ENDE: alle Kriterien erfuellt/);

  const e = fundamentLage(basis({ level: "einsteiger", eintrag: { art: "einsteiger", beginn: shiftIsoDate(FENSTER.von, -3), quelle: "einrichtung" } }));
  assert.deepEqual(e.aktion, { art: "beenden", grund: "kriterien" });
  assert.match(e.text, /das Level wird Amateur/);
});

test("Kriterium 1 an der Grenze: 85 % reicht, darunter nicht; ein Wochensprung ueber 10 % ist ein Warnzeichen", () => {
  const eintrag = wiedereinstieg(shiftIsoDate(FENSTER.von, -14));
  // 16 Trainingseinheiten im Fenster (4 je Woche): 2 ausgefallen = 87.5 % -> erfuellt (die Schwelle bleibt gemacht).
  const zwei = einhaltung({ ausgefallen: [FENSTER.von, shiftIsoDate(FENSTER.von, 7)] });
  assert.equal(fundamentLage(basis({ eintrag, einhaltung: zwei })).kriterien.erfuellung.stand, "erfuellt");
  // 3 ausgefallen = 81 % -> nicht erfuellt.
  const drei = einhaltung({ ausgefallen: [FENSTER.von, shiftIsoDate(FENSTER.von, 7), shiftIsoDate(FENSTER.von, 14)] });
  const l = fundamentLage(basis({ eintrag, einhaltung: drei }));
  assert.equal(l.kriterien.erfuellung.stand, "nicht-erfuellt");
  assert.match(l.kriterien.erfuellung.text, /81 % von 16/);
  assert.equal(l.aktion, null, "ein nicht erfuelltes Kriterium: weder Ende noch Entscheid");

  // Das Warnzeichen: in der letzten Fensterwoche dreimal so viel wie davor — Wochensprung UND Load Ratio.
  const viel = einheiten().flatMap((x) => (x.date >= shiftIsoDate(FENSTER.bis, -6) ? [x, { ...x, id: `${x.id}b` }, { ...x, id: `${x.id}c` }] : [x]));
  const s = fundamentLage(basis({ eintrag, einheiten: viel, reizDaten: viel }));
  assert.equal(s.kriterien.erfuellung.stand, "nicht-erfuellt");
  assert.match(s.kriterien.erfuellung.text, /muskuloskelettales Warnzeichen in der Woche ab/);
  // Der Sprung ALLEIN ist kein Flag: wer jeden zweiten Tag trainiert, hat abwechselnd drei und vier
  // Einheiten je Woche (jede zweite Woche +11 % gegen den Schnitt) — das darf Kriterium 1 nie kippen.
  assert.equal(fundamentLage(basis({ eintrag })).kriterien.erfuellung.stand, "erfuellt");
});

test("Kriterium 2: Entkopplung unter 5 % und Oekonomie stabil — eines davon reicht, keines ist 'nicht messbar'", () => {
  const eintrag = wiedereinstieg(shiftIsoDate(FENSTER.von, -14));
  const drift = fundamentLage(basis({ eintrag, reizDaten: einheiten({ drift: 12 }) }));
  assert.equal(drift.kriterien.grundlage.stand, "nicht-erfuellt", drift.kriterien.grundlage.text);
  // Ohne Runden (keine Entkopplung), aber mit Puls und Tempo: der Oekonomie-Trend allein entscheidet (Entscheid 5).
  const ohneRunden = einheiten().map((x) => ({ ...x, runden: null }));
  const ef = fundamentLage(basis({ eintrag, einheiten: ohneRunden, reizDaten: ohneRunden }));
  assert.equal(ef.kriterien.grundlage.stand, "erfuellt", ef.kriterien.grundlage.text);
  assert.doesNotMatch(ef.kriterien.grundlage.text, /Entkopplung/);
  // Ohne Puls und ohne Runden: nicht messbar.
  const nichts = einheiten().map((x) => ({ ...x, runden: null, avgHr: null }));
  assert.equal(fundamentLage(basis({ eintrag, einheiten: nichts, reizDaten: nichts })).kriterien.grundlage.stand, "nicht-messbar");
  // Springt der Puls ohne Gurt bei gleichem Tempo, misst die Uhr falsch: auch die Entkopplung zaehlt dann nicht (R-130).
  const mit = (o) => fundamentLage(basis({ eintrag, einheiten: nichts, reizDaten: einheiten().map((x) => ({ ...x, runden: x.runden?.map((r, i) => (i === 2 ? { ...r, puls: 165 } : r)) ?? null, ...o })) })).kriterien.grundlage.text;
  assert.match(mit({}), /Entkopplung/, "mit Gurt gilt er");
  assert.doesNotMatch(mit({ sensoren: null }), /^Entkopplung|Median/);
});

test("Kriterium 3: jede Woche eine Schwelleneinheit, erledigt; bei Neulingen eine Tempo-Einheit alle drei Wochen", () => {
  const eintrag = wiedereinstieg(shiftIsoDate(FENSTER.von, -14));
  const fehlt = fundamentLage(basis({ eintrag, einhaltung: einhaltung({ ohneSchwelle: [2] }) }));
  assert.equal(fehlt.kriterien.schwelle.stand, "nicht-erfuellt");
  assert.match(fehlt.kriterien.schwelle.text, /keine in der Woche ab/);
  const ausgelassen = fundamentLage(basis({ eintrag, einhaltung: einhaltung({ ausgefallen: [shiftIsoDate(FENSTER.von, 9)] }) }));
  assert.equal(ausgelassen.kriterien.schwelle.stand, "nicht-erfuellt");
  assert.match(ausgelassen.kriterien.schwelle.text, /ausgefallen/);
  // Neuling: eine Tempo-Einheit in vier Wochen genuegt.
  const neuling = { art: "einsteiger", beginn: shiftIsoDate(FENSTER.von, -3), quelle: "einrichtung" };
  const eine = fundamentLage(basis({ level: "einsteiger", eintrag: neuling, einhaltung: einhaltung({ ohneSchwelle: [0, 2, 3] }) }));
  assert.equal(eine.kriterien.schwelle.stand, "erfuellt", eine.kriterien.schwelle.text);
  assert.match(eine.kriterien.schwelle.text, /^Tempo-Einheit/);
});

test("nicht messbar oder nicht passend (Fitness, MX, Fussball): der Entscheid wird sofort faellig, nicht erst nach sechs Monaten", () => {
  const eintrag = wiedereinstieg(shiftIsoDate(FENSTER.von, -14));
  const fitness = fundamentLage(basis({ sport: "fitness", eintrag }));
  assert.deepEqual([fitness.kriterien.grundlage.stand, fitness.kriterien.schwelle.stand], ["passt-nicht", "passt-nicht"]);
  assert.deepEqual(fitness.aktion, { art: "entscheid-vermerken", grund: "nicht-messbar" });
  assert.deepEqual(fitness.entscheid, { seit: HEUTE, grund: "nicht-messbar", endetAm: shiftIsoDate(HEUTE, 14) });
  assert.match(fitness.text, /ENTSCHEID FAELLIG/);
  // Nicht messbare Grundlage beim Laeufer, die anderen erfuellt: ebenfalls der Entscheid.
  const nichts = einheiten().map((x) => ({ ...x, runden: null, avgHr: null }));
  assert.equal(fundamentLage(basis({ eintrag, einheiten: nichts, reizDaten: nichts })).aktion.grund, "nicht-messbar");
  // Ein NICHT ERFUELLTES Kriterium daneben: kein Entscheid — dann laeuft die Phase weiter.
  const beides = fundamentLage(basis({ eintrag, einheiten: nichts, reizDaten: nichts, einhaltung: einhaltung({ ohneSchwelle: [1] }) }));
  assert.equal(beides.aktion, null);
});

test("Zeit-Leitplanken: nach sechs Monaten der Entscheid, bei Neulingen 'laeuft planmaessig' als Grund, nach zwoelf Monaten faellig", () => {
  // Kriterien nicht erfuellt (eine Woche ohne Schwelle), Beginn vor 26 Wochen.
  const offen = { einhaltung: einhaltung({ ohneSchwelle: [0] }) };
  const sechs = fundamentLage(basis({ ...offen, eintrag: wiedereinstieg(vor(26 * 7)) }));
  assert.deepEqual(sechs.aktion, { art: "entscheid-vermerken", grund: "sechs-monate" });
  assert.equal(fundamentLage(basis({ ...offen, eintrag: wiedereinstieg(vor(26 * 7 - 1)) })).aktion, null, "einen Tag vorher noch nicht");
  const neuling = (beginn, extra = {}) => ({ art: "einsteiger", beginn, quelle: "einrichtung", ...extra });
  // Beim Neuling genuegt eine Tempo-Einheit in vier Wochen — offen ist er erst ganz ohne.
  const offenNeu = { einhaltung: einhaltung({ ohneSchwelle: [0, 1, 2, 3] }) };
  const n6 = fundamentLage(basis({ ...offenNeu, level: "einsteiger", eintrag: neuling(vor(26 * 7)) }));
  assert.equal(n6.aktion.grund, "sechs-monate");
  assert.match(n6.text, /"laeuft planmaessig" ist bei einem Neuling ein Grund/);
  // Mit Verlaengerung ("laeuft planmaessig") bis vor die 12 Monate: kein Entscheid.
  const verlaengert = neuling(vor(30 * 7), { verlaengerungen: [{ am: vor(4 * 7), bis: shiftIsoDate(HEUTE, 30), grund: "laeuft planmaessig" }] });
  const v = fundamentLage(basis({ ...offenNeu, level: "einsteiger", eintrag: verlaengert }));
  assert.deepEqual([v.aktion, v.entscheid, v.verlaengertBis], [null, null, shiftIsoDate(HEUTE, 30)]);
  // Nach zwoelf Monaten ohne geltende Verlaengerung: faellig wie beim Wiedereinsteiger.
  const n12 = fundamentLage(basis({ ...offenNeu, level: "einsteiger", eintrag: neuling(vor(52 * 7)) }));
  assert.equal(n12.aktion.grund, "zwoelf-monate");
  assert.doesNotMatch(n12.text, /laeuft planmaessig/);
});

test("ein vermerkter Entscheid endet nach 14 Tagen ohne Antwort; eine Verlaengerung danach haelt ihn an", () => {
  const offen = { einhaltung: einhaltung({ ohneSchwelle: [0] }) };
  const mitEntscheid = (seit, extra = {}) => wiedereinstieg(vor(200), { entscheid: { seit, grund: "sechs-monate" }, ...extra });
  const tag13 = fundamentLage(basis({ ...offen, eintrag: mitEntscheid(vor(13)) }));
  assert.deepEqual([tag13.aktion, tag13.entscheid.endetAm, tag13.laeuft], [null, shiftIsoDate(vor(13), 14), true]);
  const tag14 = fundamentLage(basis({ ...offen, eintrag: mitEntscheid(vor(14)) }));
  assert.deepEqual(tag14.aktion, { art: "beenden", grund: "ohne-antwort" });
  assert.equal(tag14.laeuft, false);
  // Verlaengerung mit Grund und Datum, nach dem Entscheid: keine Frist mehr, solange sie gilt.
  const v = fundamentLage(basis({ ...offen, eintrag: mitEntscheid(vor(20), { verlaengerungen: [{ am: vor(15), bis: shiftIsoDate(HEUTE, 20), grund: "Knie, Physio" }] }) }));
  assert.deepEqual([v.aktion, v.entscheid], [null, null]);
  // Ist die Verlaengerung abgelaufen, ist der Entscheid sofort wieder faellig — keine stille Verlaengerung.
  const ab = fundamentLage(basis({ ...offen, eintrag: mitEntscheid(vor(60), { verlaengerungen: [{ am: vor(55), bis: vor(1), grund: "Knie" }] }) }));
  assert.deepEqual(ab.aktion, { art: "entscheid-vermerken", grund: "sechs-monate" });
});

test("beendet ist beendet: ein Ende, ein Levelwechsel des Einsteigers, und der Block sagt es", () => {
  const ende = fundamentLage(basis({ eintrag: wiedereinstieg(vor(90), { ende: { am: vor(10), grund: "kriterien" } }) }));
  assert.equal(ende.laeuft, false);
  assert.match(ende.text, /^Keine laufende Fundamentphase\. Die letzte \(wiedereinstieg/);
  const level = fundamentLage(basis({ level: "amateur", eintrag: { art: "einsteiger", beginn: vor(40), quelle: "einrichtung" } }));
  assert.equal(level.laeuft, false);
  assert.match(level.text, /durch den Wechsel des Levels/);
  const keine = fundamentLage(basis());
  assert.equal(keine.text, "Keine Fundamentphase. Level: amateur.");
  // Der Block sagt immer, dass die Phase nur hier steht, nie im Gedaechtnis.
  assert.match(fundamentLage(basis({ eintrag: wiedereinstieg(vor(20)) })).text, /nie im Gedaechtnis/);
});

test("fehlen fuer eine Woche die Planzeilen (Aufbewahrung, Zug ohne Ladung), wartet die Pruefung — kein Entscheid daraus", () => {
  // Der Fitness-Einsteiger nach vier Wochen: Kriterium 2 und 3 passen nicht zur Sportart.
  const neuling = { art: "einsteiger", beginn: shiftIsoDate(FENSTER.von, -3), quelle: "einrichtung" };
  // Nur die letzten drei Wochen haben Planzeilen (heute stehen sie 21 Tage).
  const drei = einhaltung().filter((t) => t.date >= shiftIsoDate(FENSTER.von, 7));
  const l = fundamentLage(basis({ sport: "fitness", level: "einsteiger", eintrag: neuling, einhaltung: drei }));
  assert.equal(l.kriterien.erfuellung.stand, "nicht-messbar");
  assert.equal(l.kriterien.erfuellung.wartet, true);
  assert.match(l.kriterien.erfuellung.text, /stehen keine Planzeilen — die Pruefung wartet/);
  assert.deepEqual([l.aktion, l.entscheid], [null, null], "ein Zustand unserer Daten loest keinen Entscheid aus");
  // Ein Zug ohne geladene Einhaltung ebenso.
  const ohne = fundamentLage(basis({ sport: "fitness", level: "einsteiger", eintrag: neuling, einhaltung: null }));
  assert.deepEqual([ohne.aktion, ohne.entscheid], [null, null]);
  // Mit allen vier Wochen: Kriterium 1 erfuellt, 2 und 3 passen nicht -> der Entscheid (Entscheid 5).
  assert.equal(fundamentLage(basis({ sport: "fitness", level: "einsteiger", eintrag: neuling })).aktion.grund, "nicht-messbar");
});

test("die Steuerung: waehrend der Phase Zyklus wie ein Einsteiger, beim Wiedereinstieg genau eine Schwelle und nichts darueber", () => {
  const w = fundamentSteuerungAus({ eintrag: wiedereinstieg(vor(20)), level: "amateur", setupAm: "2026-05-01", heute: HEUTE });
  assert.deepEqual(w, { laeuft: true, art: "wiedereinstieg", beginn: vor(20), zyklusLevel: "einsteiger", ohneIntensitaetBis: null, schwelleJeWoche: 1, ohneUeberSchwelle: true });
  // In den ersten 14 Tagen: keine Intensitaet.
  assert.equal(fundamentSteuerungAus({ eintrag: wiedereinstieg(vor(3)), level: "elite", setupAm: null, heute: HEUTE }).ohneIntensitaetBis, shiftIsoDate(vor(3), 13));
  // Ein Einsteiger: Zyklus wie bisher (kein Block), Formate der Einsteiger — keine Zahl je Woche.
  const n = fundamentSteuerungAus({ eintrag: null, level: "einsteiger", setupAm: vor(30), heute: HEUTE });
  assert.deepEqual([n.laeuft, n.art, n.zyklusLevel, n.schwelleJeWoche, n.ohneUeberSchwelle], [true, "einsteiger", "einsteiger", null, false]);
  // Beendet, oder kein Eintrag: das Level des Profils.
  const ende = fundamentSteuerungAus({ eintrag: wiedereinstieg(vor(90), { ende: { am: vor(1), grund: "kriterien" } }), level: "amateur", setupAm: null, heute: HEUTE });
  assert.deepEqual([ende.laeuft, ende.zyklusLevel], [false, "amateur"]);
  assert.equal(fundamentSteuerungAus({ eintrag: null, level: "elite", setupAm: null, heute: HEUTE }).zyklusLevel, "elite");
  // Die Lage traegt dieselbe Steuerung.
  assert.deepEqual(fundamentLage(basis({ eintrag: wiedereinstieg(vor(20)) })).steuerung, w);
});

// ── Pruefer-Befunde vom 11.11.2026 ────────────────────────────────────────────

test("ein Neuling hat keinen Wiedereinstieg aus den Daten — seine Einsteiger-Phase laeuft weiter", () => {
  // Sonst ersetzte ein "wiedereinstieg"-Eintrag seine Phase, und deren Ende stellte das
  // Level nie auf Amateur.
  const frisch = [...trainingsTage("2026-02-01", "2026-07-15"), ...trainingsTage(vor(10))];
  assert.equal(neuePauseAus({ eintrag: null, level: "einsteiger", setupAm: "2026-06-01", heute: HEUTE, trainingsTage: frisch }), null);
  assert.equal(neuePauseAus({ eintrag: null, level: "amateur", setupAm: "2026-06-01", heute: HEUTE, trainingsTage: frisch })?.beginn, vor(10));
  const lage = fundamentLage(basis({ level: "einsteiger", setupAm: "2026-06-01", trainingsTage: frisch }));
  assert.notEqual(lage.aktion?.art, "beginnen");
  assert.equal(lage.eintrag?.art, "einsteiger", "die abgeleitete Einsteiger-Phase bleibt");
  assert.doesNotMatch(lage.text, /LANGE PAUSE ERKANNT/);
});

test("ruhte die Planpflege ueber die Frist hinaus (Abo-Pause, Probezeit), beginnt der Entscheid neu — sonst endete die Phase ohne Antwort", () => {
  const offen = { einhaltung: einhaltung({ ohneSchwelle: [0] }) };
  const mitEntscheid = (seit) => wiedereinstieg(vor(200), { entscheid: { seit, grund: "sechs-monate" } });
  // Drei Tage Nachlauf (eine ausgefallene Nacht): die Frist gilt noch.
  const tag17 = fundamentLage(basis({ ...offen, eintrag: mitEntscheid(vor(17)) }));
  assert.deepEqual(tag17.aktion, { art: "beenden", grund: "ohne-antwort" });
  // Danach hat die Pflege geruht: dieselbe Frage neu, mit neuer Frist.
  const tag18 = fundamentLage(basis({ ...offen, eintrag: mitEntscheid(vor(18)) }));
  assert.deepEqual(tag18.aktion, { art: "entscheid-vermerken", grund: "sechs-monate" });
  assert.deepEqual(tag18.entscheid, { seit: HEUTE, grund: "sechs-monate", endetAm: shiftIsoDate(HEUTE, ENTSCHEID_FRIST_TAGE) });
  assert.equal(tag18.laeuft, true);
});

test("Kriterien vor Kalender: auch waehrend einer begruendeten Verlaengerung endet die Phase, sobald alle drei erfuellt sind", () => {
  const eintrag = wiedereinstieg(shiftIsoDate(FENSTER.von, -14), { verlaengerungen: [{ am: vor(10), bis: shiftIsoDate(HEUTE, 30), grund: "Knie" }] });
  const l = fundamentLage(basis({ eintrag }));
  assert.deepEqual(l.aktion, { art: "beenden", grund: "kriterien" });
});

test("Kriterium 3: ein Feldtest ist die Schwelleneinheit seiner Woche; Krankheit in den drei Tagen danach heisst nicht vertragen", () => {
  const eintrag = wiedereinstieg(shiftIsoDate(FENSTER.von, -14));
  // Woche 3 ohne Schwelle, dafuer ein Feldtest ohne harten Typ.
  const testTag = shiftIsoDate(FENSTER.von, 14 + 2);
  const ohne = fundamentLage(basis({ eintrag, einhaltung: einhaltung({ ohneSchwelle: [2] }) }));
  assert.equal(ohne.kriterien.schwelle.stand, "nicht-erfuellt", "ohne den Test fehlt die Woche");
  const mitTest = einhaltung({ ohneSchwelle: [2] }).map((t) => (t.date === testTag ? { ...t, title: "Feldtest 20 Min" } : t));
  const test3 = fundamentLage(basis({ eintrag, einhaltung: mitTest }));
  assert.equal(test3.kriterien.schwelle.stand, "erfuellt", test3.kriterien.schwelle.text);
  // Ein Krankheitszeichen zwei Tage nach einer Schwelleneinheit: nicht problemlos vertragen.
  const schwelleTag = shiftIsoDate(FENSTER.von, 7 + 2);
  const krank = fundamentLage(basis({ eintrag, krankTage: [shiftIsoDate(schwelleTag, 2)] }));
  assert.equal(krank.kriterien.schwelle.stand, "nicht-erfuellt");
  assert.match(krank.kriterien.schwelle.text, /Krankheitszeichen/);
  assert.equal(krank.aktion, null, "ein nicht erfuelltes Kriterium: weder Ende noch Entscheid");
  // Vier Tage danach ist es keine Folge dieser Einheit mehr.
  const spaeter = fundamentLage(basis({ eintrag, krankTage: [shiftIsoDate(schwelleTag, 4)] }));
  assert.equal(spaeter.kriterien.schwelle.stand, "erfuellt", spaeter.kriterien.schwelle.text);
  // Ein Belastungs-Warnzeichen in der Woche der Einheit (Wochensprung mit zweitem Zeichen) ebenso.
  const viel = einheiten().flatMap((x) => (x.date >= shiftIsoDate(FENSTER.bis, -6) ? [x, { ...x, id: `${x.id}b` }, { ...x, id: `${x.id}c` }] : [x]));
  const belastet = fundamentLage(basis({ eintrag, einheiten: viel, reizDaten: viel }));
  assert.equal(belastet.kriterien.schwelle.stand, "nicht-erfuellt");
  assert.match(belastet.kriterien.schwelle.text, /Belastungs-Warnzeichen — nicht problemlos vertragen/);
});
