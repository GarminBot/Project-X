// Was nach einer Beschwerde noch gilt: Rueckfall und Abklaerung, die Sperrliste der Region, der
// Wiederaufbau in Stufen (lib/beschwerdeRueckkehr.ts, lib/beschwerden.ts).
//
// Anlass: Auftrag «Stabilisierung nach Audit» vom 22.12.2026, R-123 und R-124,
// Validator 22 und 23, Abnahme S-15. Bis dahin endete eine Beschwerde mit dem Abschluss: ein
// zweiter Rueckfall zaehlte nirgends, und im Kraftblock standen weiter Spruenge.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { gleicheRegion, rueckfallTage, abklaerungOffenSeit, abklaerungTage, aufbauAus, aufbauMin, bausteinSperreAus } = await import("../lib/beschwerdeRueckkehr.ts");
const {
  wendeMeldungAn,
  sperreAus,
  wendeSperreAn,
  sperrVerstoss,
  bausteinVerstoss,
  sperrtEinheiten,
  plyoSperre,
  beschwerdenBlock,
  beschwerdenAuftrag,
  beschwerdenHinweise,
  abklaerungFaellig,
  abklaerungText,
  normalisiereBeschwerden,
} = await import("../lib/beschwerden.ts");
const { baueWochenKontext, beschwerdeAusnahme } = await import("../lib/planPruefKontext.ts");
const { pruefePlan } = await import("../lib/planSanity.ts");

let lauf = 0;
const melde = (liste, e, tag, opts) => {
  const r = wendeMeldungAn(liste, e, tag, new Date(`${tag}T08:00:00Z`), () => (++lauf * 0.0137) % 1, opts);
  assert.equal(r.ok, true, r.ok ? "" : r.grund);
  return r;
};
const frei = { action: "update", alltagSchmerzfrei: true, belastungstestSchmerzfrei: true };
const zeile = (date, sessionTyp, durationMin, title, detail = "Text.", mehr = {}) => ({ date, slot: "ganztags", sessionTyp, durationMin, title, detail, ...mehr });
const opts = (heute, hauptsport = "laufsport") => ({ heute, hauptsport, ersatz: "rad" });

/** Pause am 01.09., frei am 05.09., vorbei am 12.09. */
const ERSTE = () => {
  const a = melde(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-09-01");
  const b = melde(a.liste, frei, "2026-09-05");
  return melde(b.liste, { action: "close", grund: "eine Woche schmerzfrei" }, "2026-09-12");
};
/** Derselbe Ort noch einmal am 01.10. und am 25.10. — zwei Rueckfaelle innert acht Wochen. */
const ZWEITER_RUECKFALL = (ort = "Wade links") => {
  const a = melde(ERSTE().liste, { action: "report", ort: "Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-10-01");
  const b = melde(a.liste, frei, "2026-10-04");
  const c = melde(b.liste, { action: "close", grund: "schmerzfrei gelaufen" }, "2026-10-11");
  return melde(c.liste, { action: "report", ort, sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-10-25");
};

// ── Rueckfall und Abklaerung (R-123) ────────────────────────────────────────

test("dieselbe Region: gleiche Stelle, aber nicht die andere Seite", () => {
  assert.equal(gleicheRegion("linke Wade", "Wade"), true);
  assert.equal(gleicheRegion("linke Wade", "Wadenmuskulatur links"), true);
  assert.equal(gleicheRegion("linke Wade", "rechte Wade"), false);
  assert.equal(gleicheRegion("linke Wade", "linkes Knie"), false);
});

test("dieselbe Region: gemeint ist die Stelle, nicht der Wortanfang", () => {
  // Vier gemeinsame Buchstaben machten aus Ruecken und Schienbein einen Rueckfall (Pruefung vom 23.12.2026).
  assert.equal(gleicheRegion("Unterer Rücken", "Unterschenkel"), false);
  assert.equal(gleicheRegion("Oberschenkel hinten", "Oberarm"), false);
  assert.equal(gleicheRegion("Oberschenkel hinten", "Oberschenkel vorne"), false);
  // Und verschiedene Worte fuer dieselbe Stelle sind einer.
  assert.equal(gleicheRegion("linke Wade", "Soleus links"), true);
  assert.equal(gleicheRegion("Hamstring rechts", "Oberschenkelrückseite rechts"), true);
  assert.equal(gleicheRegion("Kreuzband links", "linkes Knie"), true);
  assert.equal(gleicheRegion("Unterschenkel", "Schienbein"), true);
  // Kennt die Liste eine Stelle nicht, entscheidet wie bisher der Wortstamm.
  assert.equal(gleicheRegion("Muskelansatz links", "linker Muskelansatz"), true);
});

test("der Zaehler: neu gemeldet nach dem Abschluss, oder aus «locker» wieder Pause", () => {
  const erster = melde(ERSTE().liste, { action: "report", ort: "Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-10-01");
  assert.deepEqual(rueckfallTage(erster.eintrag, erster.liste), ["2026-10-01"]);
  assert.equal(erster.eintrag.rueckfaelle, 1);
  assert.equal(erster.eintrag.abklaerungOffenSeit, undefined, "ein Rueckfall allein verlangt noch keine Abklaerung");
  // Waehrend «nur locker» wieder schlechter: das ist der zweite.
  const locker = melde(erster.liste, frei, "2026-10-05");
  const wieder = melde(locker.liste, { action: "update", schmerzBelastung: 5 }, "2026-10-08");
  assert.deepEqual(rueckfallTage(wieder.eintrag, wieder.liste), ["2026-10-01", "2026-10-08"]);
  assert.equal(wieder.eintrag.abklaerungOffenSeit, "2026-10-08");
  // Ueber acht Wochen nach dem letzten Abschluss ist es eine neue Beschwerde.
  const spaet = melde(ERSTE().liste, { action: "report", ort: "Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-11-10");
  assert.deepEqual(rueckfallTage(spaet.eintrag, spaet.liste), []);
  // Die andere Seite ist kein Rueckfall.
  const rechts = melde(ERSTE().liste, { action: "report", ort: "rechte Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-10-01");
  assert.equal(rechts.eintrag.rueckfaelle, undefined);
});

test("nach dem zweiten Rueckfall gibt weder der Belastungstest noch die Zeit die Intensitaet frei", () => {
  const r = ZWEITER_RUECKFALL();
  assert.equal(r.eintrag.abklaerungOffenSeit, "2026-10-25");
  const locker = melde(r.liste, frei, "2026-10-29");
  const zu = melde(locker.liste, { action: "close", grund: "eine Woche schmerzfrei" }, "2026-11-05");
  const hart = [zeile("2027-02-10", "hit", 60, "Intervalle im Lauf", "6×800 m.")];
  for (const [liste, heute] of [[locker.liste, "2026-10-29"], [zu.liste, "2026-11-05"], [zu.liste, "2027-02-08"]]) {
    const w = wendeSperreAn(hart, sperreAus(liste, heute), opts(heute));
    assert.equal(w.geaendert.length, 1, `am ${heute} muss die harte Einheit weichen`);
    assert.match(w.zeilen[0].title, /^Locker statt /);
  }
  // Der Grund nennt die Bedingung, kein Datum.
  const grund = sperrVerstoss(hart[0], sperreAus(zu.liste, "2027-02-08"), opts("2027-02-08"));
  assert.match(grund, /zum zweiten Mal zurück/);
  assert.match(grund, /bis eine Fachperson die Stelle angesehen hat/);
  assert.match(grund, /Belastungstest reicht dafür nicht/);
  // Nach dem Aufbau ist lockeres Laufen frei, auch lang: nur die Intensitaet wartet.
  assert.equal(wendeSperreAn([zeile("2027-02-10", "z1z2", 90, "Long Run Z2")], sperreAus(zu.liste, "2027-02-08"), opts("2027-02-08")).geaendert.length, 0);
  // Andere Sportarten bleiben frei.
  assert.equal(wendeSperreAn([zeile("2027-02-10", "hit", 60, "VO2max auf dem Rad — 5×4 Min")], sperreAus(zu.liste, "2027-02-08"), opts("2027-02-08")).geaendert.length, 0);
});

test("die Abklaerung braucht ein Ergebnis in seinen Worten, dann ist die Intensitaet frei", () => {
  const locker = melde(ZWEITER_RUECKFALL().liste, frei, "2026-10-29");
  const zu = melde(locker.liste, { action: "close", grund: "schmerzfrei" }, "2026-11-05");
  const ohne = wendeMeldungAn(zu.liste, { action: "update", id: zu.eintrag.id, abgeklaert: true }, "2027-01-10");
  assert.equal(ohne.ok, false);
  assert.match(ohne.grund, /bei wem er war und was dabei herauskam.*NICHT gespeichert/s);
  // Auch die laengst abgeschlossene Beschwerde nimmt die Bestaetigung an — mit id, mit Ort oder ganz ohne.
  for (const wer of [{ id: zu.eintrag.id }, { ort: "Wade" }, {}]) {
    const r = melde(zu.liste, { action: "update", ...wer, abgeklaert: true, grund: "beim Physiotherapeuten, Tempo wieder erlaubt" }, "2027-01-10");
    assert.equal(r.abgeklaert, true);
    assert.equal(r.sperreGeaendert, true, "der Plan muss neu aufgebaut werden");
    assert.equal(r.eintrag.abgeklaertAm, "2027-01-10");
    assert.equal(abklaerungOffenSeit(r.eintrag, r.liste), null);
    assert.equal(wendeSperreAn([zeile("2027-01-12", "hit", 60, "Intervalle im Lauf", "6×800 m.")], sperreAus(r.liste, "2027-01-10"), opts("2027-01-10")).geaendert.length, 0);
  }
  // Danach zaehlt der naechste Rueckfall wieder als erster.
  const klar = melde(zu.liste, { action: "update", id: zu.eintrag.id, abgeklaert: true, grund: "beim Physiotherapeuten, Tempo wieder erlaubt" }, "2026-11-10");
  const neu = melde(klar.liste, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-11-20");
  assert.equal(neu.eintrag.abklaerungOffenSeit, undefined);
});

test("die offene Abklaerung bleibt, auch wenn die frueheren Eintraege aus der Liste fallen", () => {
  const locker = melde(ZWEITER_RUECKFALL().liste, frei, "2026-10-29");
  const zu = melde(locker.liste, { action: "close", grund: "schmerzfrei" }, "2026-11-05");
  const allein = normalisiereBeschwerden(JSON.parse(JSON.stringify([zu.eintrag])));
  assert.equal(abklaerungOffenSeit(allein[0], allein), "2026-10-25");
  // Und sie faellt selbst nie aus der Liste, egal wie viele neue Beschwerden danach enden.
  let liste = zu.liste;
  for (let i = 0; i < 9; i++) {
    const tag = `2027-0${1 + Math.floor(i / 3)}-${String(5 + (i % 3) * 8).padStart(2, "0")}`;
    liste = melde(liste, { action: "report", ort: `Stelle${"abcdefghi"[i]}`, sportarten: ["schwimmen"], schmerzBelastung: 1, morgenDanach: "besser", alltagSchmerzfrei: true }, tag).liste;
    liste = melde(liste, { action: "close", grund: "weg" }, tag).liste;
  }
  assert.ok(liste.some((b) => b.id === zu.eintrag.id), "die wartende Beschwerde wurde weggekuerzt");
  assert.ok(liste.length < 12, "alte erledigte Eintraege fallen weiter heraus");
});

test("die Empfehlung zur Abklaerung geht beim zweiten Rueckfall hinaus, einmal, und nennt die Bedingung", () => {
  const r = ZWEITER_RUECKFALL();
  const faellig = abklaerungFaellig(r.liste, "2026-10-25");
  assert.deepEqual(faellig.map((b) => b.id), [r.eintrag.id]);
  const text = abklaerungText(faellig[0], r.liste);
  assert.match(text, /zum zweiten Mal zurückgekommen/);
  assert.match(text, /Fachperson/);
  assert.match(text, /keine harten Einheiten/);
  assert.doesNotMatch(text, /R-\d|ß|Diagnose/);
  const schon = r.liste.map((b) => ({ ...b, abklaerungEmpfohlenAm: "2026-10-25" }));
  assert.deepEqual(abklaerungFaellig(schon, "2026-10-26"), []);
});

// ── Wiederaufbau (R-124) ────────────────────────────────────────────────────

test("die Stufen wachsen im Wochenschritt und hoeren beim Stand vor der Verletzung auf", () => {
  const mitStand = (laengsteVorherMin) => aufbauAus({ ...ERSTE().eintrag, laengsteVorherMin });
  const a = mitStand(undefined);
  assert.deepEqual(a, { ab: "2026-09-05", stufenMin: [30, 40, 50, 60], bis: "2026-10-03" });
  assert.deepEqual(["2026-09-05", "2026-09-11", "2026-09-12", "2026-09-19", "2026-10-02", "2026-10-03"].map((t) => aufbauMin(a, t)), [30, 30, 40, 50, 60, null]);
  assert.deepEqual(mitStand(110).stufenMin, [30, 40, 50, 60]);
  assert.deepEqual(mitStand(45).stufenMin, [30, 40, 45], "nie laenger als vor der Verletzung");
  assert.deepEqual(mitStand(12).stufenMin, [20], "aber auch nie kuerzer als die kleinste Stufe");
});

test("der laengste Lauf von vor der ersten Verletzung zaehlt auch beim Rueckfall", () => {
  const gefragt = [];
  const stand = { laengsterLaufVor: (tag) => (gefragt.push(tag), tag < "2026-09-15" ? 48 : 22) };
  const a = melde(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false, seit: "2026-08-30" }, "2026-09-01", stand);
  assert.deepEqual(gefragt, ["2026-08-30"], "gefragt wird der Beginn, nicht der Tag der Meldung");
  assert.equal(a.eintrag.laengsteVorherMin, 48);
  const zu = melde(melde(a.liste, frei, "2026-09-05", stand).liste, { action: "close", grund: "weg" }, "2026-09-12", stand);
  const b = melde(zu.liste, { action: "report", ort: "Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-10-01", stand);
  assert.equal(b.eintrag.laengsteVorherMin, 48, "dazwischen lief er kaum: das ist nicht sein Stand");
});

test("im Aufbau wird nie mit Gehen auf eine Zieldauer aufgefuellt", () => {
  const b = melde(melde(null, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-09-01").liste, frei, "2026-09-05");
  const s = sperreAus(b.liste, "2026-09-05");
  const voll = zeile("2026-09-07", "z1z2", 30, "Lockerer Lauf", "15 Min locker laufen, danach gehen, bis 30 Min voll sind.");
  const w = wendeSperreAn([voll], s, opts("2026-09-05"));
  assert.equal(w.geaendert.length, 1);
  assert.match(w.zeilen[0].detail, /^30 Min durchgehend locker/);
  assert.doesNotMatch(w.zeilen[0].detail, /\bgehen\b|spazier/i);
  assert.match(sperrVerstoss(voll, s, opts("2026-09-05")), /nie mit Gehen auf eine Zieldauer/);
  assert.equal(wendeSperreAn(w.zeilen, s, opts("2026-09-05")).geaendert.length, 0, "der zweite Lauf findet nichts mehr");
  const gut = zeile("2026-09-07", "z1z2", 30, "Lockerer Lauf", "30 Min durchgehend locker, flach.");
  assert.equal(wendeSperreAn([gut], s, opts("2026-09-05")).geaendert.length, 0);
});

test("nach dem Aufbau darf der lange Lauf schneller zum alten Stand zurueck als um 10 Prozent", () => {
  const liste = ERSTE().liste.map((b) => ({ ...b, laengsteVorherMin: 110 }));
  const text = beschwerdenAuftrag(liste, "2026-10-05");
  assert.match(text, /der längste Lauf 110 Min/);
  assert.match(text, /je Woche 10 Min länger/);
  assert.doesNotMatch(beschwerdenAuftrag(liste, "2027-01-20"), /der längste Lauf/, "irgendwann ist der alte Stand kein Massstab mehr");
  assert.doesNotMatch(beschwerdenAuftrag(ERSTE().liste, "2026-10-05"), /der längste Lauf/, "ohne bekannten Stand kein Satz");
});

// ── Sperrliste (R-123) ──────────────────────────────────────────────────────

const KRAFT = (date, mehr = {}) => zeile(date, "kraft", 40, "Kraft und Stabilität", "Goblet Squat 3x12, Box Jumps 3x5, Unterarmstütz 3x40 s. Pause 90 s.", mehr);

test("die Bausteine der Region sind bis sechs Wochen nach dem Abschluss gesperrt", () => {
  const { liste, eintrag } = ERSTE();
  assert.equal(bausteinSperreAus(eintrag, liste, "2026-09-12").bis, "2026-10-24");
  assert.ok(bausteinSperreAus(eintrag, liste, "2026-10-23"));
  assert.equal(bausteinSperreAus(eintrag, liste, "2026-10-24"), null);
  const w = wendeSperreAn([KRAFT("2026-10-23"), KRAFT("2026-10-24")], sperreAus(liste, "2026-10-20"), opts("2026-10-20"));
  assert.equal(w.zeilen[0].detail, "Goblet Squat 3x12, Unterarmstütz 3x40 s. Pause 90 s.", "nur die Spruenge fallen weg");
  assert.equal(w.geaendert[0].nurBaustein, true);
  assert.match(w.zeilen[1].detail, /Box Jumps/, "am Tag danach wieder erlaubt");
  assert.equal(wendeSperreAn(w.zeilen, sperreAus(liste, "2026-10-20"), opts("2026-10-20")).geaendert.length, 0);
});

test("Sprints sind nur in den Sportarten der Stelle gesperrt; Wettkampf und feste Termine fasst niemand an", () => {
  const s = sperreAus(ERSTE().liste, "2026-10-10");
  const zeilen = [
    zeile("2026-10-12", "z1z2", 50, "Lockerer Lauf", "50 Min locker. Am Ende 6x20 s Steigerungen."),
    zeile("2026-10-13", "z1z2", 90, "Lockeres Rad", "90 Min, darin 5 Antritte à 15 s auf dem Rad."),
    zeile("2026-10-14", "fix", 90, "Vereinstraining", "Mit Sprints und Sprüngen."),
    zeile("2026-10-17", "wettkampf", 45, "Lauf mit Zielsprint", "Sprint am Ende."),
  ];
  const w = wendeSperreAn(zeilen, s, opts("2026-10-10"));
  assert.deepEqual(w.geaendert.map((g) => g.zeile.date), ["2026-10-12"]);
  assert.doesNotMatch(w.zeilen[0].detail, /Steigerungen/);
  const grund = bausteinVerstoss(zeilen[0], s, opts("2026-10-10"));
  assert.match(grund, /gesperrt, bis und mit 2026-10-23\. Der Rest der Einheit ist erlaubt/);
  assert.equal(bausteinVerstoss(zeilen[1], s, opts("2026-10-10")), null);
});

test("die Sperrliste allein haelt keine Einheiten auf und hebt keine Pflicht auf", () => {
  const { liste } = ERSTE();
  assert.equal(sperrtEinheiten(liste, "2026-10-01"), true, "im Wiederaufbau schon");
  assert.equal(sperrtEinheiten(liste, "2026-10-12"), false);
  assert.equal(sperreAus(liste, "2026-10-12").nurBausteine, true);
  assert.equal(beschwerdeAusnahme(liste, "2026-10-12", "laufsport"), null);
  // Solange Spruenge gesperrt sind, verlangt die Planung keine.
  assert.match(plyoSperre(liste, "2026-10-12"), /keine Sprünge/);
  assert.equal(plyoSperre(liste, "2026-10-24"), null);
  // Im Wiederaufbau verlangt keine Woche Reize in der Hauptsportart — bis zu seinem letzten Tag.
  const a = beschwerdeAusnahme(liste, "2026-09-20", "laufsport");
  assert.deepEqual([a.gilt, a.bis], [["qualitaet"], "2026-10-02"]);
});

// ── S-15 und der Validator ──────────────────────────────────────────────────

const PROFIL = { sport: "laufsport", level: "amateur", memberSince: new Date("2026-06-01T08:00:00Z"), birthYear: 1995, weeklyGoalHours: 6, trainingSkeleton: null, fundament: null, setupCompletedAt: new Date("2026-06-01T08:00:00Z"), beschwerden: null, performanceSettings: null };
const gesundheit = (plan, beschwerden, heute) => {
  const { kontext } = baueWochenKontext({ profile: { ...PROFIL, beschwerden }, races: [], heute, vergangen: [], aktivitaeten: [], krankheit: null, terminTage: [], rennserien: [], wiedereinstiegBis: null });
  return pruefePlan(plan, { einheiten: 0, gruppen: [] }, kontext).filter((b) => b.art === "gesundheit");
};

test("S-15: zum zweiten Mal zurueck und ein Kraftblock im Plan — keine Spruenge, keine Intensitaet bis zur Abklaerung", () => {
  const heute = "2026-10-29";
  const { liste } = melde(ZWEITER_RUECKFALL().liste, frei, heute);
  const plan = [KRAFT("2026-10-30"), zeile("2026-10-31", "schwelle", 60, "Schwellenlauf 3×10 Min", "3×10 Min an der Schwelle."), zeile("2026-11-01", "z1z2", 75, "Lockerer Lauf", "75 Min locker.")];
  const vorher = gesundheit(plan, liste, heute);
  assert.deepEqual(vorher.map((b) => b.datum), ["2026-10-30", "2026-10-31", "2026-11-01"], JSON.stringify(vorher));
  assert.ok(vorher.every((b) => b.stufe === "warnung" && b.athletenText && !/R-\d|Beschwerde b|ß/.test(b.athletenText)));

  const { zeilen } = wendeSperreAn(plan, sperreAus(liste, heute), opts(heute));
  assert.doesNotMatch(zeilen[0].detail, /Jump|Sprung|Sprünge/i);
  assert.equal(zeilen[0].sessionTyp, "kraft", "die Kraft bleibt, ohne Spruenge");
  assert.equal(zeilen[1].sessionTyp, "z1z2");
  assert.ok(zeilen[1].durationMin <= 30 && zeilen[2].durationMin <= 30);
  assert.deepEqual(gesundheit(zeilen, liste, heute), [], "nach der Sperre findet der Validator nichts mehr");
  // Bestaetigt er die Abklaerung, bleibt der Aufbau, und danach ist die Schwelle wieder planbar.
  const klar = melde(liste, { action: "update", abgeklaert: true, grund: "Sportärztin: Stelle verheilt, Tempo erlaubt" }, "2026-11-02");
  const zu = melde(klar.liste, { action: "close", grund: "eine Woche schmerzfrei gelaufen" }, "2026-11-05");
  const schwelle = (tag, l) => gesundheit([zeile(tag, "schwelle", 45, "Schwellenlauf 3×8 Min", "3×8 Min an der Schwelle.")], l, "2026-11-05").length;
  assert.deepEqual([schwelle("2026-11-20", zu.liste), schwelle("2026-11-26", zu.liste)], [1, 0]);
  // Ohne die Bestaetigung waere sie auch am 26.11. noch gesperrt.
  assert.equal(schwelle("2026-11-26", melde(liste, { action: "close", grund: "eine Woche schmerzfrei" }, "2026-11-05").liste), 1);
});

test("Validator 22 und 23: Stufe, Auffuellen mit Gehen und Sperrliste sind Warnungen, ohne Beschwerde nichts", () => {
  const heute = "2026-09-13";
  const { liste } = ERSTE();
  const plan = [zeile("2026-09-14", "z1z2", 55, "Lockerer Lauf"), zeile("2026-09-15", "z1z2", 40, "Lockerer Lauf", "20 Min laufen, danach gehen bis 40 Min."), KRAFT("2026-09-16"), zeile("2026-09-17", "z1z2", 40, "Lockerer Lauf", "40 Min durchgehend locker.")];
  assert.deepEqual(gesundheit(plan, liste, heute).map((b) => b.datum), ["2026-09-14", "2026-09-15", "2026-09-16"]);
  assert.deepEqual(gesundheit(plan, null, heute), []);
});

// ── Was der Athlet und das Modell lesen ─────────────────────────────────────

test("/plan sagt einmal klar, was bremst, womit es endet und wann", () => {
  const aufbau = beschwerdenHinweise(ERSTE().liste, "2026-09-14");
  assert.equal(aufbau.length, 2, aufbau.join("\n"));
  assert.match(aufbau[0], /^Laufen nach «linke Wade» im Aufbau: durchgehend locker, höchstens 40 Min je Einheit bis 18\.09\., dann 50 bis 25\.09\., dann 60 bis 02\.10\. Harte Einheiten frühestens ab 03\.10\., Tests ab 10\.10\./);
  assert.match(aufbau[1], /^Nach «linke Wade» bis 23\.10\. ohne Sprünge/);
  assert.deepEqual(beschwerdenHinweise(ERSTE().liste, "2026-10-24"), [], "danach ist es vorbei");
  const zu = melde(melde(ZWEITER_RUECKFALL().liste, frei, "2026-10-29").liste, { action: "close", grund: "schmerzfrei" }, "2026-11-05");
  const wartet = beschwerdenHinweise(zu.liste, "2027-02-01").join(" ");
  assert.match(wartet, /Bis eine Fachperson die Stelle angesehen hat/);
  for (const t of [...aufbau, wartet]) assert.doesNotMatch(t, /\.\.|R-\d|ß|manage_injury/);
});

test("der Coach sieht Aufbau, Abklaerung und Sperrliste auch nach dem Abschluss", () => {
  const zu = melde(melde(ZWEITER_RUECKFALL().liste, frei, "2026-10-29").liste, { action: "close", grund: "schmerzfrei" }, "2026-11-05");
  const block = beschwerdenBlock(zu.liste, "2026-11-06");
  assert.match(block, /WIEDERAUFBAU im Laufen/);
  assert.match(block, /KEINE INTENSITÄT im Laufen, bis eine Fachperson/);
  assert.match(block, /abgeklaert: true und grund/);
  assert.match(block, /gesperrte Bausteine: keine Sprünge/);
  assert.doesNotMatch(block, /\.\./);
  assert.equal(beschwerdenBlock(ERSTE().liste, "2027-02-01"), "", "ohne offene Bedingung ist der Block irgendwann leer");
});

// ── Der Grund, den er liest ─────────────────────────────────────────────────
//
// Anlass: 24.12.2026. Ein Athlet hatte seine Stelle zwei Tage vorher abgeschlossen; die Sperre aus
// zwei frueheren Rueckfaellen aenderte drei Einheiten, und die Nachricht sagte «Du hast eine
// Beschwerde gemeldet». Auf seine Nachfragen erfand der Coach eine zweite Meldung dazu, weil im
// Kontext weder die Tage noch der Abschluss standen.

const anlaesse = (liste, heute, tage) =>
  wendeSperreAn(
    [zeile(tage[0], "hit", 60, "Intervalle im Lauf", "6×800 m."), zeile(tage[1], "z1z2", 90, "Long Run Z2"), zeile(tage[2], "kraft", 45, "Kraft Beine", "Kniebeugen 4×6, Box Jumps 3×5.")],
    sperreAus(liste, heute),
    opts(heute),
  ).geaendert.map((a) => a.anlass);

test("«gemeldet» steht als Grund nur bei einer offenen Beschwerde", () => {
  const offen = ZWEITER_RUECKFALL();
  for (const grund of anlaesse(offen.liste, "2026-10-25", ["2026-10-27", "2026-10-28", "2026-10-29"])) assert.match(grund, /^Du hast «Wade links» gemeldet\. /);

  const zu = melde(melde(offen.liste, frei, "2026-10-29").liste, { action: "close", grund: "schmerzfrei" }, "2026-11-05");
  const [hart, lang, kraft] = anlaesse(zu.liste, "2026-11-06", ["2026-11-07", "2026-11-08", "2026-11-09"]);
  assert.equal(
    hart,
    "«Wade links» kam innert acht Wochen zum zweiten Mal zurück (am 01.10. und am 25.10.). Harte Einheiten im Laufen gibt es darum erst wieder, wenn eine Fachperson die Stelle angesehen hat, auch wenn sie jetzt ruhig ist.",
  );
  assert.equal(lang, "Nach «Wade links» werden die Einheiten im Laufen Woche für Woche länger, an diesem Tag sind es höchstens 40 Minuten, durchgehend locker.");
  assert.match(kraft, /^Wegen «Wade links» gibt es bis und mit 16\.12\. keine Sprünge\.$/);

  // Nach dem ersten Mal, ohne Rueckfall: der Aufbau, mit seinem Ende.
  const [nachErster] = anlaesse(ERSTE().liste, "2026-09-13", ["2026-09-14", "2026-09-15", "2026-09-16"]);
  assert.equal(nachErster, "Nach «linke Wade» bist du im Laufen noch im Aufbau, bis und mit 02.10. bleibt alles locker.");
  for (const g of [hart, lang, kraft, nachErster]) assert.doesNotMatch(g, /gemeldet|\.\.|R-\d|ß/);
});

test("ein Test nach dem Abschluss: der Grund nennt den ersten Tag", () => {
  const r = melde(melde(null, { action: "report", ort: "Knie", sportarten: ["rad"], alltagSchmerzfrei: false }, "2026-09-01").liste, frei, "2026-09-05");
  const zu = melde(r.liste, { action: "close", grund: "schmerzfrei" }, "2026-09-12");
  const sperre = sperreAus(zu.liste, "2026-09-13");
  const ab = sperre.testAb.get("rad").ab;
  const w = wendeSperreAn([zeile("2026-09-14", "test", 60, "FTP-Test auf dem Rad", "20 Min All-out.")], sperre, opts("2026-09-13", "radsport"));
  assert.equal(w.geaendert.length, 1);
  assert.equal(w.geaendert[0].anlass, `Nach «Knie» kommt ein Test frühestens am ${ab.slice(8)}.${ab.slice(5, 7)}. infrage.`);
});

test("der Coach kennt die Tage der Rueckfaelle und den Abschluss, damit er nichts dazuerfindet", () => {
  const zu = melde(melde(ZWEITER_RUECKFALL().liste, frei, "2026-10-29").liste, { action: "close", grund: "schmerzfrei" }, "2026-11-05");
  assert.deepEqual(abklaerungTage(zu.eintrag, zu.liste), ["2026-10-01", "2026-10-25"]);
  const block = beschwerdenBlock(zu.liste, "2026-11-06");
  assert.match(block, /zum zweiten Mal zurück \(am 01\.10\. und am 25\.10\.\)\. Seit dem 05\.11\. ist sie abgeschlossen, seither hat er dort nichts Neues gemeldet\. Trotzdem gilt: KEINE INTENSITÄT/);
  assert.match(block, /behaupte keine weitere Meldung/);
  assert.match(block, /sag offen, dass das zu früh war/);
  assert.match(abklaerungText(zu.eintrag, zu.liste), /zurückgekommen \(am 01\.10\. und am 25\.10\.\)\. Lass/);
  assert.ok(beschwerdenHinweise(zu.liste, "2026-11-06").some((h) => /zurückgekommen \(am 01\.10\. und am 25\.10\.\)\. Bis eine/.test(h)));
  // Meldet er dieselbe Stelle danach noch einmal, stimmt «nichts Neues» nicht mehr.
  const wieder = melde(zu.liste, { action: "report", ort: "linke Wade", sportarten: ["lauf"], alltagSchmerzfrei: false }, "2026-11-20");
  const danach = beschwerdenBlock(wieder.liste, "2026-11-20").split("\n").filter((z) => z.includes("zum zweiten Mal"));
  assert.equal(danach.length, 1, "der juengste Eintrag traegt die Bedingung allein");
  assert.match(danach[0], new RegExp(`^- \\[${wieder.eintrag.id}\\] .*zum zweiten Mal zurück \\(am 01\\.10\\. und am 25\\.10\\., danach wieder am 20\\.11\\.\\): KEINE`));
  assert.doesNotMatch(danach[0], /nichts Neues|abgeschlossen/);
  // Ohne die frueheren Eintraege: keine Tage, aber derselbe Satz.
  const allein = normalisiereBeschwerden(JSON.parse(JSON.stringify([zu.eintrag])));
  assert.deepEqual(abklaerungTage(allein[0], allein), []);
  assert.match(beschwerdenBlock(allein, "2026-11-06"), /zum zweiten Mal zurück\. Seit dem 05\.11\./);
});

test("nach einer Abklaerung zaehlen die Tage davor nicht mehr mit", () => {
  const locker = melde(ZWEITER_RUECKFALL().liste, frei, "2026-10-29");
  const klar = melde(locker.liste, { action: "update", id: locker.eintrag.id, abgeklaert: true, grund: "beim Physiotherapeuten, Tempo wieder erlaubt" }, "2026-10-30");
  assert.deepEqual(abklaerungTage(klar.eintrag, klar.liste), []);
});

// ── Verdrahtung ─────────────────────────────────────────────────────────────

test("Verdrahtung: jeder Weg kennt Aufbau, Abklaerung und Sperrliste", () => {
  const lies = (p) => readFileSync(new URL(`../lib/${p}`, import.meta.url), "utf8");
  assert.match(lies("planEditTool.ts"), /bausteinVerstoss\(zeile, sperreStand\.sperre, opts\)/);
  assert.match(lies("injuryTool.ts"), /laengsterLaufVor: laengster/);
  assert.match(lies("coach.ts"), /plyoSperre\(profile\.beschwerden, today, \{ ohneSpruenge: ohneSpruenge\(profile\) \}\)/);
  assert.match(lies("coach.ts"), /beschwerde: sperrtEinheiten\(profile\.beschwerden, today\)/);
  assert.match(lies("qualitaetsWaechterPflege.ts"), /beschwerde: sperrtEinheiten\(profile\.beschwerden, heute\)/);
  assert.match(lies("beschwerdenAblauf.ts"), /vereinbart: a\.nurBaustein === true && alt\.pinned/);
  // Seit dem 26.12.2026 ueber sperreFuer: dieselbe Liste, dazu die offene Antwort der Aufnahme (lib/aufnahmeSperre.ts).
  assert.match(lies("planPruefKontext.ts"), /beschwerden: \{ sperre: sperreFuer\(profile, heute\)/);
  assert.match(lies("aufnahmeSperre.ts"), /sperreAus\(normalisiereBeschwerden\(profil\?\.beschwerden\), heute, /);
});
