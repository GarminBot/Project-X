// Die Aufnahme neuer Athleten: neun Pflichtfelder, das Tor vor dem ersten Plan und was gilt, solange
// etwas fehlt (lib/aufnahme.ts, lib/aufnahmeFormular.ts). Rein, ohne Datenbank. Alle Personen erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";

const A = await import("../lib/aufnahme.ts");
const { aufnahmeLage } = await import("../lib/aufnahmeLage.ts");
const F = await import("../lib/aufnahmeFormular.ts");
const { sperreFuer } = await import("../lib/aufnahmeSperre.ts");
const { ohneZielwerteFuer } = await import("../lib/messbar.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const AB = "2026-12-01T09:00:00.000Z";
const HEUTE = "2026-12-05";
const LEER = { hatWettkampf: false, messLage: { radWatt: null, laufTempo: null, radGrund: null, laufGrund: null }, umfangAusDaten: false };

/** Ein neues Konto, dem nichts fehlt. */
const voll = (o = {}) => ({
  sport: "laufsport",
  secondarySports: ["radsport"],
  goal: "10 km unter 50 Minuten",
  level: "amateur",
  weeklyGoalHours: 5,
  performanceSettings: {
    geraete: [
      { sport: "lauf", misst: ["tempo"], seit: "2026-12-01" },
      { sport: "rad", misst: ["watt"], seit: "2026-12-01" },
    ],
    ftpWatts: 210,
    ftpProtokoll: { protokoll: "20min_rad", wert: 210 },
    thresholdPaceMinPerKm: 5,
    paceProtokoll: { protokoll: "30min_lauf_letzte20", wert: 5 },
  },
  planPhaseLabel: null,
  planLastRegeneratedAt: null,
  aufnahme: {
    ab: AB,
    rollen: { radsport: "ausgleich" },
    beschwerden: { antwort: "nein", am: "2026-12-01" },
    trainer: { ja: false, am: "2026-12-01" },
    umfang: { minuten: { laufsport: 120, radsport: 60 }, am: "2026-12-01" },
    vorliebenAm: "2026-12-01",
  },
  ...o,
});
const ohneAntwort = (feld) => {
  const p = voll();
  const rest = { ...p.aufnahme };
  delete rest[feld];
  return { ...p, aufnahme: rest };
};

/** Je Pflichtfeld: ein Konto, dem genau das fehlt. */
const FEHLT = {
  sportarten: ohneAntwort("rollen"),
  verfuegbarkeit: voll({ weeklyGoalHours: null }),
  beschwerden: ohneAntwort("beschwerden"),
  ziel: voll({ goal: "  " }),
  umfang: ohneAntwort("umfang"),
  geraete: voll({ performanceSettings: { ...voll().performanceSettings, geraete: [{ sport: "lauf", misst: ["tempo"], seit: "2026-12-01" }] } }),
  trainer: ohneAntwort("trainer"),
  vorlieben: ohneAntwort("vorliebenAm"),
  schwellen: voll({ performanceSettings: { ...voll().performanceSettings, paceProtokoll: undefined } }),
};

test("die Einschraenkungen kommen dort an, wo gesperrt und gerechnet wird", () => {
  assert.equal(sperreFuer(voll(), HEUTE).leer, true);
  assert.equal(sperreFuer(FEHLT.beschwerden, HEUTE).leer, false, "die Sperrliste kennt die offene Antwort");
  assert.equal(sperreFuer({ ...FEHLT.beschwerden, aufnahme: null }, HEUTE).leer, true, "Bestandskonto");
  const zahlen = (p) => ohneZielwerteFuer(p.performanceSettings, [], HEUTE, p);
  assert.deepEqual(zahlen(voll()), {});
  assert.match(zahlen(FEHLT.schwellen).lauf, /geschätzt/, "die Zielbaender kennen die geschaetzte Schwelle");
  assert.match(zahlen(FEHLT.geraete).rad, /nicht bekannt/);
  assert.deepEqual(zahlen({ ...FEHLT.schwellen, aufnahme: null }), {}, "Bestandskonto");
});

test("neun Felder, und einem Konto mit allen Angaben fehlt keines", () => {
  assert.equal(A.AUFNAHME_FELDER.length, 9);
  assert.deepEqual(Object.keys(FEHLT).sort(), [...A.AUFNAHME_FELDER].sort(), "je Feld ein Fall");
  const s = A.aufnahmeStand(voll(), LEER);
  assert.deepEqual(s.fehlt, []);
  assert.equal(s.vollstaendig, true);
  assert.equal(s.darfPlanen, true);
});

for (const feld of A.AUFNAHME_FELDER) {
  test(`${feld}: fehlt und gesetzt`, () => {
    const s = A.aufnahmeStand(FEHLT[feld], LEER);
    assert.deepEqual(s.fehlt, [feld], "genau dieses Feld fehlt");
    assert.deepEqual(s.einschraenkungen.map((e) => e.feld), [feld]);
    assert.equal(A.FELD_REGELN[feld].gesetzt(voll(), LEER), true, "gesetzt");
    // Nur Sportarten und Verfuegbarkeit halten den Plan auf.
    const sperrt = feld === "sportarten" || feld === "verfuegbarkeit";
    assert.equal(s.darfPlanen, !sperrt);
    assert.equal(A.torOffen(FEHLT[feld]), !sperrt);
    // Ein Bestandskonto mit derselben Luecke merkt davon nichts.
    const { ab: _, ...ohneMarke } = FEHLT[feld].aufnahme;
    const alt = { ...FEHLT[feld], aufnahme: ohneMarke };
    assert.deepEqual(A.aufnahmeStand(alt, LEER), { neu: false, fehlt: [], vollstaendig: true, darfPlanen: true, einschraenkungen: [] });
    assert.equal(A.naechsteFrage(alt, A.aufnahmeStand(alt, LEER), HEUTE), null);
    assert.equal(A.aufnahmeBlock(alt, A.aufnahmeStand(alt, LEER)), "");
    assert.equal(A.aufnahmeAuftrag(alt, A.aufnahmeStand(alt, LEER)), "");
  });
}

test("Aufzeichnungen und Wettkaempfe beantworten, was sie zeigen", () => {
  assert.equal(A.FELD_REGELN.umfang.gesetzt(FEHLT.umfang, { ...LEER, umfangAusDaten: true }), true);
  assert.equal(A.FELD_REGELN.ziel.gesetzt(FEHLT.ziel, { ...LEER, hatWettkampf: true }), true);
  assert.equal(A.FELD_REGELN.geraete.gesetzt(FEHLT.geraete, { ...LEER, messLage: { ...LEER.messLage, radWatt: false } }), true, "auch «kein Leistungsmesser» ist bekannt");
  const fuss = voll({ sport: "fussball", secondarySports: [], performanceSettings: null });
  assert.equal(A.FELD_REGELN.geraete.gesetzt(fuss, LEER), true, "wer weder laeuft noch faehrt, wird nicht nach Watt gefragt");
  assert.equal(A.FELD_REGELN.schwellen.gesetzt(fuss, LEER), true);
  assert.equal(A.FELD_REGELN.verfuegbarkeit.gesetzt(voll({ weeklyGoalHours: 0 }), LEER), true, "«Bestimm du das» ist eine Antwort");
});

test("das Tor schliesst nur vor dem ersten Plan eines neuen Kontos", () => {
  const leer = { sport: "laufsport", secondarySports: ["radsport"], weeklyGoalHours: null, planPhaseLabel: null, planLastRegeneratedAt: null };
  assert.equal(A.torOffen({ ...leer, aufnahme: { ab: AB } }), false);
  assert.equal(A.torOffen({ ...leer, aufnahme: null }), true, "Bestandskonto ohne die Spalte");
  assert.equal(A.torOffen({ ...leer, aufnahme: {} }), true);
  assert.equal(A.torOffen({ ...leer, aufnahme: { ab: AB }, planPhaseLabel: "Aufbau" }), true, "eine Zweitsportart, die spaeter kommt, nimmt den Plan nicht weg");
  assert.equal(A.torOffen({ ...leer, aufnahme: { ab: AB }, planLastRegeneratedAt: new Date(AB) }), true, "auch nicht nach der Rueckkehr zum Standardplan");
  assert.equal(A.torText({ ...leer, aufnahme: { ab: AB } }), "Für deinen Plan fehlt noch: die Rolle deiner Zweitsportart und deine Zeit pro Woche.");
});

test("Was solange gilt, stimmt auch fuer ein Konto, das schon einen Plan hat, und nennt nur die Sportart, die fehlt", () => {
  const satz = (p, feld, d = LEER) => A.aufnahmeStand(p, d).einschraenkungen.find((e) => e.feld === feld)?.solange;
  // Ohne Plan haelt das Tor den ersten auf.
  assert.match(satz(FEHLT.sportarten, "sportarten"), /^kein Plan, bis/);
  assert.match(satz(FEHLT.verfuegbarkeit, "verfuegbarkeit"), /^kein Plan, bis/);
  // Mit Plan geht er weiter: der Coach darf nicht hoeren, es gebe keinen.
  const mitPlan = { planPhaseLabel: "Aufbau" };
  assert.match(satz({ ...FEHLT.sportarten, ...mitPlan }, "sportarten"), /^der Plan läuft weiter; offen ist, ob er Radsport ernsthaft trainiert oder zum Ausgleich$/);
  assert.match(satz({ ...FEHLT.verfuegbarkeit, ...mitPlan }, "verfuegbarkeit"), /^der Plan läuft weiter; offen sind seine Wochenstunden$/);
  assert.doesNotMatch(A.aufnahmeBlock({ ...FEHLT.sportarten, ...mitPlan }, A.aufnahmeStand({ ...FEHLT.sportarten, ...mitPlan }, LEER)), /kein Plan/);
  // Auf dem Rad ist unbekannt, was er sieht; beim Laufen sieht er Tempo.
  assert.equal(satz(FEHLT.geraete, "geraete"), "auf dem Rad keine Watt, dort Vorgaben nach Puls und Anstrengung");
  const beides = voll({ performanceSettings: { ...voll().performanceSettings, geraete: [] } });
  assert.equal(satz(beides, "geraete"), "beim Laufen kein Tempo und auf dem Rad keine Watt, dort Vorgaben nach Puls und Anstrengung");
  // Das Rad ist getestet, das Laufen nicht.
  assert.equal(satz(FEHLT.schwellen, "schwellen"), "die Schwelle beim Laufen gilt als geschätzt, dort Vorgaben nach Puls und Anstrengung, der Test in der zweiten Woche klärt es");
  const alsAusgleich = { ...FEHLT.schwellen, sport: "fussball", secondarySports: ["laufsport"], aufnahme: { ...FEHLT.schwellen.aufnahme, rollen: { laufsport: "ausgleich" } } };
  assert.match(satz(alsAusgleich, "schwellen"), /beim Laufen gilt als geschätzt, .*, bis ein Test sie belegt$/, "zum Ausgleich plant der Code keinen Test");
});

test("keine Sprünge, bis er gesagt hat, dass nichts war oder dass er springen kann", () => {
  const mit = (b, ab = AB) => A.ohneSpruenge(voll({ aufnahme: { ...voll().aufnahme, ab, beschwerden: b } }));
  assert.equal(mit(undefined), true, "unbeantwortet");
  assert.equal(mit({ antwort: "nein", am: HEUTE }), false);
  assert.equal(mit({ antwort: "ja", am: HEUTE }), true, "ja, aber die zweite Antwort fehlt");
  assert.equal(mit({ antwort: "ja", springen: false, am: HEUTE }), true);
  assert.equal(mit({ antwort: "ja", springen: true, am: HEUTE }), false);
  assert.equal(A.ohneSpruenge({ ...voll(), aufnahme: null }), false, "Bestandskonto");
});

test("keine Watt und kein Tempo, solange Geraet oder Test fehlen", () => {
  const lage = { radWatt: true, laufTempo: true, radGrund: null, laufGrund: null };
  assert.deepEqual(A.ohneZahlen(voll(), lage), {});
  assert.match(A.ohneZahlen(FEHLT.geraete, LEER.messLage).rad, /nicht bekannt/);
  assert.match(A.ohneZahlen(FEHLT.schwellen, lage).lauf, /geschätzt/);
  assert.equal(A.ohneZahlen(FEHLT.schwellen, lage).rad, undefined, "das Rad ist getestet");
  assert.deepEqual(A.ohneZahlen({ ...FEHLT.schwellen, aufnahme: null }, lage), {}, "Bestandskonto");
});

test("eine Schwelle ohne Herkunft ist geschaetzt", () => {
  assert.equal(A.schwelleBelegt({ ftpWatts: 200 }, "rad"), false);
  assert.equal(A.schwelleBelegt({ ftpWatts: 200, ftpProtokoll: { protokoll: "rampentest", wert: 200 } }, "rad"), true);
  assert.equal(A.schwelleBelegt({ ftpWatts: 240, ftpProtokoll: { protokoll: "rampentest", wert: 200 } }, "rad"), false, "nach dem Test von Hand geaendert");
  assert.equal(A.schwelleBelegt({ ftpWatts: 200, __garmin: { ftpWatts: 200 } }, "rad"), true);
  assert.equal(A.schwelleBelegt({ ftpWatts: 200, __garmin: { ftpWatts: 190 } }, "rad"), false, "der Wert des Geraets ist ein anderer");
  assert.equal(A.schwelleBelegt({ thresholdPaceMinPerKm: 5, testVerlauf: [{ datum: HEUTE, feld: "thresholdPaceMinPerKm", wert: 5, protokoll: "20min_lauf" }] }, "lauf"), true);
  assert.equal(
    A.schwelleBelegt({ thresholdPaceMinPerKm: 4.5, testVerlauf: [{ datum: HEUTE, feld: "thresholdPaceMinPerKm", wert: 5, protokoll: "20min_lauf" }] }, "lauf"),
    false,
    "getestet war 5:00, 4:30 hat er danach getippt",
  );
  assert.equal(A.schwelleBelegt(null, "lauf"), false);
});

test("der Umfang beginnt bei dem, was er nennt, sonst am unteren Ende", () => {
  const unten = STARTWERTE.aufnahme.startMinuten;
  assert.deepEqual(A.startUmfang(voll()), { minuten: 180, quelle: "angabe" });
  assert.deepEqual(A.startUmfang(FEHLT.umfang), { minuten: unten.amateur, quelle: "start" });
  assert.deepEqual(A.startUmfang({ ...FEHLT.umfang, level: "einsteiger" }), { minuten: unten.einsteiger, quelle: "start" });
  assert.deepEqual(A.startUmfang({ ...FEHLT.umfang, weeklyGoalHours: 1.5 }), { minuten: 90, quelle: "start" }, "nie mehr, als er Zeit hat");
  const nichts = voll({ aufnahme: { ...voll().aufnahme, umfang: { minuten: { laufsport: 0, radsport: 0 }, am: HEUTE } } });
  assert.deepEqual(A.startUmfang(nichts), { minuten: unten.amateur, quelle: "angabe" }, "von null aus laesst sich nichts steigern");
  assert.equal(A.startUmfang({ ...voll(), aufnahme: null }), null);
  assert.equal(A.genannteMinuten(voll(), "lauf"), 120);
  assert.equal(A.genannteMinuten(voll(), "fussball"), null);
  assert.equal(A.nurErhalten(FEHLT.ziel, false), true);
  assert.equal(A.nurErhalten(FEHLT.ziel, true), false, "ein Wettkampf ist ein Ziel");
  assert.equal(A.nurErhalten({ ...FEHLT.ziel, aufnahme: null }, false), false);
});

test("die Zielsportarten: die Hauptsportart und was er ernsthaft trainiert", () => {
  assert.deepEqual(A.zielSportarten(voll()), ["lauf"], "Ausgleich bekommt keinen Test");
  const ernst = voll({ aufnahme: { ...voll().aufnahme, rollen: { radsport: "ernsthaft" } } });
  assert.deepEqual(A.zielSportarten(ernst), ["lauf", "rad"]);
  assert.deepEqual(A.zielSportarten({ ...ernst, sport: "radsport", secondarySports: ["laufsport"], aufnahme: { ab: AB, rollen: { laufsport: "ernsthaft" } } }), ["rad", "lauf"]);
  assert.deepEqual(A.zielSportarten(voll({ sport: "fussball", secondarySports: [] })), []);
});

test("höchstens eine Frage am Tag, die wichtigste zuerst, und keine Dauerschleife", () => {
  const p = { ...voll(), goal: null, aufnahme: { ab: AB, rollen: { radsport: "ausgleich" } } };
  const frage = (q, tag) => A.naechsteFrage(q, A.aufnahmeStand(q, LEER), tag);
  assert.equal(frage(p, "2026-12-01"), null, "am Tag der Einrichtung keine, wenn der Plan entstehen kann");
  assert.equal(frage({ ...p, aufnahme: { ab: AB } }, "2026-12-01"), "sportarten", "ausser es fehlt etwas fuer den Plan");
  let q = p;
  const gefragt = [];
  for (let i = 1; i <= 40; i++) {
    const tag = shiftIsoDate("2026-12-01", i);
    const feld = frage(q, tag);
    if (!feld) continue;
    gefragt.push({ tag, feld });
    q = { ...q, aufnahme: A.mitFrage(q.aufnahme, feld, tag) };
    assert.equal(frage(q, tag), null, "keine zweite am selben Tag");
  }
  assert.deepEqual(gefragt.slice(0, 5).map((g) => g.feld), ["beschwerden", "ziel", "umfang", "trainer", "vorlieben"]);
  // Steht der Plan schon, kommt zuerst die Frage, die erklaert, warum er so klein ist.
  const mitPlan = { ...p, planPhaseLabel: "Aufbau", aufnahme: { ab: AB } };
  assert.equal(frage(mitPlan, "2026-12-02"), "umfang");
  assert.match(A.FELD_REGELN.umfang.frage(mitPlan, LEER), /plane ich vorsichtig/);
  assert.equal(frage({ ...mitPlan, aufnahme: A.mitFrage(mitPlan.aufnahme, "umfang", "2026-12-02") }, "2026-12-03"), "sportarten", "danach der Reihe nach");
  assert.equal(frage({ ...mitPlan, planPhaseLabel: null }, "2026-12-02"), "sportarten", "vor dem ersten Plan geht vor, was ihn aufhaelt");
  for (const feld of new Set(gefragt.map((g) => g.feld))) {
    const am = gefragt.filter((g) => g.feld === feld).map((g) => g.tag);
    assert.ok(am.length <= STARTWERTE.aufnahme.frageHoechstens, `${feld} zu oft gefragt`);
    if (am[1]) assert.ok(am[1] >= shiftIsoDate(am[0], STARTWERTE.aufnahme.frageWiederholenTage), `${feld} zu frueh wiederholt`);
  }
  assert.ok(!gefragt.some((g) => g.feld === "schwellen"), "nach der Schwelle fragt niemand: der Test klaert sie");
});

test("jede Nachfrage: eine Frage, kurz, ohne interne Woerter", async () => {
  const { stelltFrage, zuVieleFragen } = await import("../lib/engines/fragen.ts");
  for (const feld of A.AUFNAHME_FELDER) {
    const f = A.FELD_REGELN[feld].frage;
    if (!f) continue;
    const t = f(FEHLT[feld], LEER);
    assert.ok(stelltFrage(t), `${feld}: keine Frage`);
    assert.equal(zuVieleFragen(t), null, `${feld}: zu viele Fragen`);
    assert.ok(t.length <= 220, `${feld}: ${t.length} Zeichen`);
    assert.doesNotMatch(t, /ß|R-\d|Framework|Dokument|update_|Garmin|Strava|undefined|null/, feld);
  }
});

test("Antworten: nur ja, nein und Zahlen; Text zur Gesundheit bleibt draussen", () => {
  const alle = ["laufsport", "radsport"];
  const mit = (e, alt = {}) => A.mitAntworten(alt, e, alle, HEUTE);
  assert.deepEqual(mit({ rollen: { radsport: "ernsthaft", tennis: "ernsthaft", laufsport: "egal" } }), { rollen: { radsport: "ernsthaft" } });
  assert.deepEqual(mit({ beschwerden: "nein" }), { beschwerden: { antwort: "nein", am: HEUTE } });
  assert.deepEqual(mit({ beschwerden: "ja" }), { beschwerden: { antwort: "ja", am: HEUTE } });
  assert.deepEqual(mit({ springen: true }), { beschwerden: { antwort: "ja", springen: true, am: HEUTE } });
  assert.deepEqual(mit({ beschwerden: "nein", springen: false }), { beschwerden: { antwort: "ja", springen: false, am: HEUTE } }, "nichts gehabt, aber springen geht nicht: keine Spruenge");
  assert.deepEqual(mit({ beschwerden: "ja" }, { beschwerden: { antwort: "ja", springen: false, am: AB } }), { beschwerden: { antwort: "ja", springen: false, am: HEUTE } });
  assert.equal(mit({ beschwerden: "das Knie links" }), null);
  assert.equal(mit({ trainer: "ja" }), null);
  assert.deepEqual(mit({ umfangMinuten: { laufsport: 90, radsport: -5, tennis: 60 } }), { umfang: { minuten: { laufsport: 90 }, am: HEUTE } });
  assert.equal(mit({ umfangMinuten: { laufsport: 90_000 } }), null);
  // Die Schreibweise des Coachs ist egal, gespeichert wird die Kennung aus dem Profil.
  assert.deepEqual(mit({ rollen: { Velo: "ausgleich" }, umfangMinuten: { laufen: 60 } }), { rollen: { radsport: "ausgleich" }, umfang: { minuten: { laufsport: 60 }, am: HEUTE } });
  assert.deepEqual(A.mitAntworten({}, { rollen: { rudern: "ernsthaft" } }, ["laufsport", "Rudern"], HEUTE), { rollen: { Rudern: "ernsthaft" } });
  assert.equal(mit({}), null);
  assert.deepEqual(mit({ trainer: true }, { ab: AB }), { ab: AB, trainer: { ja: true, am: HEUTE } }, "die Marke bleibt");
});

test("der Auftrag an die Planung nennt Rolle, Trainer und was fehlt", () => {
  const p = { ...FEHLT.ziel, aufnahme: { ab: AB, rollen: { radsport: "ausgleich" }, trainer: { ja: true, am: HEUTE } } };
  const s = A.aufnahmeStand(p, LEER);
  const t = A.aufnahmeAuftrag(p, s);
  assert.match(t, /Ausgleich/);
  assert.match(t, /Trainer/);
  assert.match(t, /Fitness erhalten/);
  assert.match(t, /unteren Ende/);
  assert.match(t, /Keine Sprünge/);
  assert.equal(A.aufnahmeAuftrag(voll({ secondarySports: [] }), A.aufnahmeStand(voll({ secondarySports: [] }), LEER)), "", "wer alles gesagt hat, braucht keinen Satz");
});

test("die Lage aus Aufzeichnungen: vier Wochen Training beantworten den Umfang", () => {
  const einheiten = [];
  for (let i = 1; i <= 40; i += 2) einheiten.push({ date: shiftIsoDate(HEUTE, -i), type: "running", title: "Lauf", durationMin: 45, distanceKm: 8, avgHr: 140 });
  const p = { ...FEHLT.umfang };
  assert.ok(!aufnahmeLage(p, { einheiten, races: [], heute: HEUTE }).fehlt.includes("umfang"));
  assert.ok(aufnahmeLage(p, { einheiten: [], races: [], heute: HEUTE }).fehlt.includes("umfang"));
  assert.ok(!aufnahmeLage(FEHLT.ziel, { einheiten: [], races: [{ date: "2027-03-01" }], heute: HEUTE }).fehlt.includes("ziel"));
  assert.ok(aufnahmeLage(FEHLT.ziel, { einheiten: [], races: [{ date: "2027-03-01", cancelledAt: new Date() }], heute: HEUTE }).fehlt.includes("ziel"));
});

// ── DAS FORMULAR ────────────────────────────────────────────────────────────

const RASTER = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((tag) => ({ tag, art: tag === "Mo" ? "ruhe" : "frei", was: "" }));

test("Tageszeit: eine Wahl fuer alle, Ausnahmen je Tag, und zurueck", async () => {
  const { normalisiereRegeln } = await import("../lib/festeRegeln.ts");
  assert.equal(F.zeitRegel({ meist: "egal", anders: {} }, RASTER), null);
  const wahl = { meist: "abends", anders: { Sa: "morgens", So: "egal" } };
  const r = F.zeitRegel(wahl, RASTER);
  assert.deepEqual(r.wann.flatMap((w) => w.tage).sort(), RASTER.map((x) => x.tag).sort(), "jeder Tag steht darin, sonst waere er gesperrt");
  const [regel] = normalisiereRegeln([{ ...r, am: HEUTE }]);
  assert.equal(regel.id, F.ZEIT_REGEL);
  assert.deepEqual(F.zeitWahlAus([regel], RASTER), wahl);
  assert.deepEqual(F.zeitWahlAus([], RASTER), { meist: "egal", anders: {} });
  assert.equal(F.zeitWahlText(wahl), "meist abends, Samstag morgens, Sonntag jederzeit");
  assert.equal(F.zeitWahlText({ meist: "egal", anders: {} }), "");
  assert.equal(F.leseZeitWahl({ meist: "nachts" }), null);
  assert.deepEqual(F.leseZeitWahl({ meist: "abends", anders: { Mo: "abends", Di: "morgens", X: "morgens" } }), { meist: "abends", anders: { Di: "morgens" } });
});

test("Übungen, Geräte und Stunden werden gelesen, wie er sie eingibt", async () => {
  const { normalisiereRegeln } = await import("../lib/festeRegeln.ts");
  const liste = F.uebungenAusText("Kniebeugen, Klimmzüge und Kniebeugen; x");
  assert.deepEqual(liste, ["kniebeugen", "klimmzüge"]);
  const regeln = normalisiereRegeln(F.uebungsRegeln(liste).map((r) => ({ ...r, am: HEUTE })));
  assert.deepEqual(F.uebungenAus(regeln), liste, "gespeichert und zurueckgelesen");
  assert.equal(F.uebungenWeg(regeln, ["klimmzüge"]).length, 1);
  assert.deepEqual(F.umgeschaltet(["watt"], "nichts"), ["nichts"]);
  assert.deepEqual(F.umgeschaltet(["nichts"], "watt"), ["watt"]);
  assert.deepEqual(F.umgeschaltet(["watt"], "watt"), []);
  assert.deepEqual(F.leseGroessen("lauf", ["watt", "tempo"]), ["tempo"], "Laufwatt fragt niemand ab");
  assert.equal(F.minutenAusStunden("4,5"), 270);
  assert.equal(F.minutenAusStunden(""), null);
  assert.equal(F.minutenAusStunden("viel"), null);
  assert.equal(F.minutenAusStunden("0"), 0);
});
