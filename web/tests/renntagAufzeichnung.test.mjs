// Welche Aufzeichnung eines Renntags ist das Rennen, und welche nur das Ein- oder Auslaufen (R-155)?
// Der Ablauf mit Datenbank und Nachricht steht in renntagRueckmeldung.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { trainingFuerBedarf } from "../lib/bedarfTraining.ts";
import { comparePlanToActual } from "../lib/plan.ts";
import { drumherumVermerk, nurDrumherum, rennenFehlt, renntagFakten, renntagStand, schonBesprochen, wartetAufsRennen } from "../lib/renntagAufzeichnung.ts";

const TAG = "2026-12-31";
const STAUSEE = { name: "Gippingen Stauseelauf", date: TAG, sport: "laufsport", priority: "A", note: "Ziel Athlet: Durchschnitt 4:00/km (ca. 30:07)" };
const ZEILE = { title: "Gippingen Stauseelauf 7.53 km", sessionTyp: "wettkampf", durationMin: 50 };
const AMATEUR = { level: "amateur", sport: "laufsport" };
const auf = (title, uhr, distanceKm, durationMin, type = "running") => ({ title, type, distanceKm, durationMin, startedAt: uhr ? `${TAG} ${uhr}:00` : null });
const stand = (amTag, { rennen = STAUSEE, zeile = ZEILE, athlet = AMATEUR } = {}) => renntagStand({ datum: TAG, rennen: [rennen].flat(), zeilen: zeile ? [zeile] : [], athlet, amTag });
const namen = (liste) => liste.map((a) => a.title);
/** [was das Rennen ist, was das Drumherum]: der Titel jeder Aufzeichnung. */
const geteilt = (amTag, o) => {
  const s = stand(amTag, o);
  return [namen(s.teile), namen(s.nebenbei)];
};

test("Laufen: das Einlaufen von der Uhr, das Rennen als eigene Aktivitaet, das Auslaufen", () => {
  const ein = auf("Künten - Einlaufen: Gippingen Stauseelauf", "10:50", 2.4, 14);
  const lauf = auf("Leuggern Laufen", "11:20", 7.58, 30);
  const aus = auf("Leuggern Laufen (2)", "12:05", 1.9, 12);
  assert.deepEqual(geteilt([ein, lauf, aus]), [["Leuggern Laufen"], [ein.title, aus.title]]);
  // Ohne Startzeiten entscheidet die Distanz.
  assert.deepEqual(geteilt([ein, lauf, aus].map((a) => ({ ...a, startedAt: null }))), [["Leuggern Laufen"], [ein.title, aus.title]]);
  assert.deepEqual(geteilt([ein]), [[], [ein.title]]);
});

test("Laufen: ein langes Einlaufen vor einem kurzen Rennen verraet das Tempo", () => {
  const rennen = { ...STAUSEE, name: "Stadtlauf 5 km" };
  const ein = auf("Laufen", null, 4.4, 27);
  assert.deepEqual(geteilt([ein], { rennen, zeile: null }), [[], ["Laufen"]], "6:08/km ist nicht das Rennen bei Ziel 4:00/km");
  // Im Zweifel ist es das Rennen: ein fast ganzer, schneller Lauf, oder einer ohne bekanntes Ziel.
  assert.deepEqual(geteilt([auf("Laufen", null, 4.4, 18)], { rennen, zeile: null })[0], ["Laufen"]);
  assert.deepEqual(geteilt([ein], { rennen: { ...rennen, note: null }, zeile: null })[0], ["Laufen"]);
  // Wer sein Rennen ganz, aber viel langsamer lief als geplant, lief es trotzdem.
  assert.deepEqual(geteilt([auf("Laufen", null, 5.02, 31)], { rennen, zeile: null })[0], ["Laufen"]);
});

test("Laufen: Einlaufen und Rennen in EINER Aufzeichnung sind das Rennen, auch wenn sie «Einlaufen» heisst", () => {
  for (const titel of ["Rennen: Gippingen Stauseelauf", "Künten - Einlaufen: Gippingen Stauseelauf"]) {
    const alles = auf(titel, "10:50", 10.3, 45);
    const s = stand([alles]);
    assert.deepEqual([namen(s.teile), s.nebenbei], [[titel], []]);
    assert.match(renntagFakten(s, alles).join("\n"), /EINER Aufzeichnung: ihr Schnitt ist nicht das Renntempo/);
  }
});

test("Laufen: die Startzeit entscheidet vor der Distanz", () => {
  const rennen = { ...STAUSEE, wettkampfDaten: { renntag: { startzeit: "11:20", gesetztAm: TAG } } };
  // Weit und zuegig eingelaufen, aber vor dem Start fertig.
  assert.deepEqual(geteilt([auf("Laufen", "10:20", 6.9, 32)], { rennen }), [[], ["Laufen"]]);
  // Beim Startschuss losgelaufen und nach 3 km ausgestiegen: das war das Rennen.
  assert.deepEqual(geteilt([auf("Laufen", "11:21", 3.1, 13)], { rennen }), [["Laufen"], []]);
});

test("Marathon, bei Kilometer 25 ausgestiegen: so lange waermt sich niemand auf", () => {
  const o = { rennen: { name: "Zürich Marathon", date: TAG }, zeile: null };
  assert.deepEqual(geteilt([auf("Laufen", null, 25, 132)], o), [["Laufen"], []]);
  assert.deepEqual(geteilt([auf("Laufen", null, 1.5, 10)], o), [[], ["Laufen"]]);
});

test("mit dem Velo zum Start: kurz gehoert es dazu, eine lange Fahrt ist ein eigenes Training", () => {
  const lauf = auf("Laufen", "11:20", 7.58, 30);
  assert.deepEqual(geteilt([auf("Radfahren", "10:10", 8, 24, "cycling"), lauf]), [["Laufen"], ["Radfahren"]]);
  // Auch wenn vom Lauf noch nichts da ist: das Rennen war es nicht.
  assert.deepEqual(geteilt([auf("Radfahren", "10:10", 8, 24, "cycling")]), [[], ["Radfahren"]]);
  const lang = auf("Radfahren", "15:00", 45, 95, "cycling");
  const s = stand([lauf, lang]);
  assert.deepEqual([namen(s.teile), s.nebenbei], [["Laufen"], []]);
  assert.deepEqual(renntagFakten(s, lang), [], "die Ausfahrt danach hat mit dem Rennen nichts zu tun");
});

test("Fitness: laeuft jemand mit, gilt dasselbe wie im Laufsport", () => {
  const o = { rennen: { name: "Zürcher Silvesterlauf 10 km", date: TAG }, zeile: null, athlet: { level: "einsteiger", sport: "fitness" } };
  assert.deepEqual(geteilt([auf("Laufen", "15:30", 1.6, 11), auf("Laufen (2)", "16:00", 10.1, 58)], o), [["Laufen (2)"], ["Laufen"]]);
});

test("Rad und Mountainbike", () => {
  const rad = { rennen: { name: "Zeitfahren Dielsdorf 20 km", date: TAG }, zeile: null, athlet: { level: "amateur", sport: "radsport" } };
  assert.deepEqual(geteilt([auf("Einfahren: Zeitfahren Dielsdorf", "09:20", 10, 23, "cycling"), auf("Radfahren", "10:00", 20.1, 31, "cycling")], rad), [["Radfahren"], ["Einfahren: Zeitfahren Dielsdorf"]]);
  assert.deepEqual(geteilt([auf("Radfahren", "09:20", 10, 23, "cycling")], rad), [[], ["Radfahren"]]);

  const mtb = { rennen: { name: "Bike Cup Schaan", date: TAG }, zeile: null, athlet: { level: "amateur", sport: "mtb" } };
  const ein = auf("Einfahren: Bike Cup Schaan", "12:20", 6, 21, "mountain_biking");
  assert.deepEqual(geteilt([ein], mtb), [[], [ein.title]]);
  assert.deepEqual(geteilt([ein, auf("Mountainbiken", "13:00", 24, 78, "mountain_biking")], mtb), [["Mountainbiken"], [ein.title]]);
  // Ohne Distanz und ohne unseren Titel sind 21 Minuten nicht sicher das Einfahren.
  assert.deepEqual(geteilt([{ ...ein, title: "Mountainbiken" }], mtb)[0], ["Mountainbiken"]);
  // Steht das Rennen daneben, ist es klar.
  assert.deepEqual(geteilt([{ ...ein, title: "Runde 1" }, auf("Runde 2", "13:00", 24, 78, "mountain_biking")], mtb), [["Runde 2"], ["Runde 1"]]);
});

test("Triathlon: das Einlaufen allein ist es nicht, die drei Disziplinen einzeln sind es alle", () => {
  const o = { rennen: { name: "Zuger Triathlon 51.5 km", date: TAG }, zeile: null, athlet: { level: "amateur", sport: "triathlon" } };
  const ein = auf("Laufen", "07:10", 2, 13);
  const disziplinen = [auf("Schwimmen", "08:00", 1.5, 29, "lap_swimming"), auf("Radfahren", "08:32", 40, 68, "cycling"), auf("Laufen (2)", "09:42", 5, 23)];
  assert.deepEqual(geteilt([ein], o), [[], ["Laufen"]]);
  assert.deepEqual(geteilt([ein, ...disziplinen], o), [["Schwimmen", "Radfahren", "Laufen (2)"], ["Laufen"]]);
  assert.deepEqual(geteilt([ein, auf("Triathlon", "08:00", 51.2, 142, "multi_sport")], o), [["Triathlon"], ["Laufen"]]);
  assert.match(renntagFakten(stand([ein, ...disziplinen], o), disziplinen[1])[0], /^Das war ein Teil des Rennens «Zuger Triathlon 51\.5 km»\.$/);
});

test("HYROX, Langlauf und Motocross", () => {
  const hyrox = { rennen: { name: "HYROX Zürich", date: TAG }, zeile: null, athlet: { level: "amateur", sport: "hyrox" } };
  assert.deepEqual(geteilt([auf("Laufen", "09:00", 1.6, 10), auf("Cardio", "09:40", 0, 82, "indoor_cardio")], hyrox), [["Cardio"], ["Laufen"]]);
  assert.deepEqual(geteilt([auf("Laufen", "09:00", 1.6, 10)], hyrox), [[], ["Laufen"]]);

  const ski = { rennen: { name: "Engadin Skimarathon", date: TAG }, zeile: null, athlet: { level: "amateur", sport: "ski" } };
  assert.deepEqual(geteilt([auf("Skating", "08:00", 3, 14, "skate_skiing_ws"), auf("Skating (2)", "08:40", 42, 141, "skate_skiing_ws")], ski), [["Skating (2)"], ["Skating"]]);

  // Mehrere Laeufe an einem Tag: jeder zaehlt, das Velo davor nie.
  const mx = { rennen: { name: "SM Lauf 3", date: TAG, sport: "mx" }, zeile: null, athlet: { level: "amateur", sport: "mx" } };
  const tag = [auf("Radfahren", "10:00", 3, 10, "cycling"), auf("Motocross", "10:30", 18, 27, "motocross"), auf("Rudern", "13:00", 2, 10, "indoor_rowing"), auf("Motocross (2)", "13:30", 18, 28, "motocross")];
  assert.deepEqual(geteilt(tag, mx), [["Motocross", "Motocross (2)"], ["Radfahren", "Rudern"]]);
});

test("Fussball, Trainingslager, Pflichttermine, Abgesagtes und andere Tage: kein Renntag", () => {
  const lauf = [auf("Laufen", "10:00", 2, 12)];
  assert.equal(stand(lauf, { rennen: { name: "Match gegen Aarau", date: TAG }, zeile: null, athlet: { level: "amateur", sport: "fussball" } }), null);
  assert.equal(stand(lauf, { rennen: { ...STAUSEE, kind: "trainingslager" } }), null);
  assert.equal(stand(lauf, { rennen: { ...STAUSEE, kind: "pflichttermin" } }), null);
  assert.equal(stand(lauf, { rennen: { ...STAUSEE, cancelledAt: new Date() } }), null);
  assert.equal(stand(lauf, { rennen: { ...STAUSEE, date: "2027-01-01" } }), null);
});

test("zwei Rennen am selben Tag: keines ist das Drumherum des anderen", () => {
  const rennen = [{ name: "Kinderlauf 2 km", date: TAG }, { name: "Dorflauf 10 km", date: TAG }];
  assert.deepEqual(geteilt([auf("Laufen", "13:00", 2.02, 11), auf("Laufen (2)", "14:00", 10.1, 49), auf("Laufen (3)", "15:00", 1.5, 10)], { rennen, zeile: null }), [["Laufen", "Laufen (2)"], ["Laufen (3)"]]);
});

// ── Warten und fragen ───────────────────────────────────────────────────────

const um = (uhr, iso = TAG) => ({ iso, minuten: Number(uhr.slice(0, 2)) * 60 + Number(uhr.slice(3)) });

test("nach dem Einlaufen wartet der Coach auf das Rennen, aber nicht ewig und nie bis in die Nacht hinein", () => {
  const ein = auf("Laufen", "10:50", 2.4, 14);
  const ohneStart = stand([ein]);
  assert.equal(rennenFehlt(ohneStart, ein), true);
  // Ohne Startzeit ab dem Ende des Einlaufens: 11:04 + 2 h Rennen + 4 h.
  assert.equal(wartetAufsRennen(ohneStart, ein, um("11:10")), true);
  assert.equal(wartetAufsRennen(ohneStart, ein, um("17:03")), true);
  assert.equal(wartetAufsRennen(ohneStart, ein, um("17:04")), false);

  // Mit Startzeit ab dem Start, und ein langes Rennen braucht laenger.
  const spaet = stand([ein], { rennen: { ...STAUSEE, wettkampfDaten: { renntag: { startzeit: "14:00", gesetztAm: TAG } } } });
  assert.equal(wartetAufsRennen(spaet, ein, um("19:59")), true);
  assert.equal(wartetAufsRennen(spaet, ein, um("20:00")), false);
  const frueh = auf("Laufen", "06:30", 1.5, 10);
  const marathon = (mehr) => stand([frueh], { rennen: { ...STAUSEE, name: "Marathon", wettkampfDaten: { zeitbudget: { zielSek: 5 * 3600 }, renntag: { startzeit: "07:00", gesetztAm: TAG } }, ...mehr }, zeile: null });
  const lang = marathon({ note: null });
  assert.equal(wartetAufsRennen(lang, frueh, um("15:59")), true);
  assert.equal(wartetAufsRennen(lang, frueh, um("16:00")), false);
  // Steht ein Ziel in der Notiz, gilt das und nicht das Zeitbudget: 42.2 km in 4:00/km sind 2 h 49.
  assert.equal(wartetAufsRennen(marathon({}), frueh, um("13:48")), true);
  assert.equal(wartetAufsRennen(marathon({}), frueh, um("13:49")), false);

  // Ein Abendlauf: gefragt wird am naechsten Morgen.
  const abend = auf("Laufen", "17:30", 2.4, 14);
  const s = stand([abend]);
  assert.equal(wartetAufsRennen(s, abend, um("23:50")), true);
  assert.equal(wartetAufsRennen(s, abend, um("06:59", "2027-01-01")), true);
  assert.equal(wartetAufsRennen(s, abend, um("07:00", "2027-01-01")), false);

  // Ist das Rennen da, wartet niemand mehr.
  const lauf = auf("Laufen (2)", "11:20", 7.6, 30);
  const da = stand([ein, lauf]);
  assert.equal(wartetAufsRennen(da, ein, um("12:00")), false);
  assert.equal(wartetAufsRennen(da, lauf, um("12:00")), false);
});

test("hat er seit dem Start geschrieben oder der Coach schon gefragt, fragt er nicht noch einmal", () => {
  const ein = auf("Laufen", "10:50", 2.4, 14);
  const s = stand([ein], { rennen: { ...STAUSEE, wettkampfDaten: { renntag: { startzeit: "11:20", gesetztAm: TAG } } } });
  const m = (role, content, zeit) => ({ role, content, createdAt: new Date(`${TAG}T${zeit}:00+01:00`) });
  const besprochen = (...verlauf) => schonBesprochen(s, ein, verlauf, "Europe/Zurich");
  assert.equal(besprochen(), false);
  assert.equal(besprochen(m("user", "Bin eingelaufen, gleich gehts los", "11:10")), false, "vor dem Start");
  assert.equal(besprochen(m("user", "29:48!", "12:05")), true);
  assert.equal(besprochen(m("assistant", "Wie lief der Stauseelauf?", "13:00")), true);
  assert.equal(besprochen(m("assistant", "Wie ist es dir im Rennen gegangen?", "13:00")), true);
  assert.equal(besprochen(m("assistant", "Viel Erfolg im Rennen!", "11:25")), false, "ein Wunsch ist keine Frage");
  assert.equal(besprochen(m("assistant", "Passt die Woche so?", "18:00")), false, "eine andere Frage");
});

// ── Was die Nachricht weiss ─────────────────────────────────────────────────

test("die Fakten zum Rennen: das Ziel, der Schnitt, und dass die Dauer im Plan beides umfasst", () => {
  const ein = auf("Einlaufen: Gippingen Stauseelauf", "10:50", 2.4, 14);
  const lauf = (min) => auf("Laufen", "11:20", 7.58, min);
  const fakten = (min, o) => {
    const a = lauf(min);
    return renntagFakten(stand([ein, a], o), a).join("\n");
  };
  assert.match(fakten(30), /^Das war das Rennen «Gippingen Stauseelauf» \(7\.53 km\)\.\nEin- oder Auslaufen steht in einer eigenen Aufzeichnung \(2\.4 km in 14 Min\)\.\nDie Dauer im Plan umfasst auch das Einlaufen/);
  // Ohne Uhr eingelaufen: 30 statt der geplanten 50 Minuten sind trotzdem das ganze Rennen.
  const nurRennen = lauf(30);
  const ohneUhr = (detail) => renntagFakten(stand([nurRennen], { zeile: { ...ZEILE, detail } }), nurRennen).join("\n");
  assert.match(ohneUhr("12 Min locker einlaufen, dann 3 Steigerungen."), /Die Dauer im Plan umfasst auch das Einlaufen/);
  assert.doesNotMatch(ohneUhr("Das Rennen in 4:00/km."), /Dauer im Plan/);
  assert.match(fakten(30), /Ziel am Rennen: 4:00\/km\. Schnitt laut Uhr: 3:57\/km, im Ziel\./);
  assert.match(fakten(28), /3:42\/km, schneller als das Ziel/);
  assert.match(fakten(33), /4:21\/km, langsamer als das Ziel/);
  // Seine eigene Zielpace geht vor.
  const eigen = { rennen: { ...STAUSEE, wettkampfDaten: { renntag: { zielPace: { vonSek: 215, bisSek: 220 }, gesetztAm: TAG } } } };
  assert.match(fakten(30, eigen), /Ziel am Rennen: 3:35–3:40\/km\..*langsamer als das Ziel/);
  // Kein Urteil ohne Ziel, und keines am Berg.
  assert.doesNotMatch(fakten(30, { rennen: { ...STAUSEE, note: null } }), /Ziel am Rennen/);
  assert.doesNotMatch(fakten(30, { rennen: { ...STAUSEE, name: "Trail am Stausee" } }), /Ziel am Rennen/);

  const s = stand([ein]);
  assert.match(renntagFakten(s, ein)[0], /^Das war NICHT das Rennen «Gippingen Stauseelauf» \(7\.53 km\)/);
  assert.equal(drumherumVermerk(s), "Gehört zum Rennen «Gippingen Stauseelauf».");
});

// ── Soll und Ist ────────────────────────────────────────────────────────────

const soll = (mehr = {}) => ({ date: TAG, day: "Do", detail: "Einlaufen, dann das Rennen.", ...ZEILE, ...mehr });
const urteil = (zeile, ...ist) => comparePlanToActual([zeile], ist.map((a) => ({ ...a, date: TAG, startZeit: a.startedAt })))[0].outcome;

test("nach dem Einlaufen ist der Wettkampf nicht «gemacht», nach dem Rennen schon", () => {
  const ein = auf("Einlaufen: Gippingen Stauseelauf", "10:50", 2.4, 14);
  const lauf = auf("Laufen", "11:20", 7.58, 30);
  assert.equal(urteil(soll(), ein), "ausgefallen");
  assert.equal(urteil(soll(), { ...ein, title: "Laufen" }), "ausgefallen", "auch ohne unseren Titel: 2.4 von 7.53 km");
  assert.equal(urteil(soll({ title: "Stauseelauf" }), ein), "ausgefallen", "auch ohne Distanz im Plan: der Titel sagt es");
  assert.equal(urteil(soll(), ein, lauf), "gemacht");
  assert.equal(urteil(soll(), auf("Einlaufen: Gippingen Stauseelauf", "10:50", 10.3, 45)), "gemacht", "die Uhr lief bis ins Ziel");
  // Eine gewoehnliche Einheit bleibt, wie sie war.
  assert.equal(urteil(soll({ sessionTyp: "z1z2" }), ein), "gemacht");
  assert.equal(nurDrumherum({ title: "Zuger Triathlon 51.5 km", sessionTyp: "wettkampf" }, auf("Schwimmen", "08:00", 1.5, 29, "lap_swimming")), false, "eine Disziplin ist kein Aufwaermen");
});

test("der Energiebedarf des Rennens faellt nach dem Einlaufen nicht weg", () => {
  const einheit = (a, id) => ({ id, date: TAG, avgHr: 130, avgPaceMinPerKm: null, source: "Garmin", ...a });
  const offen = (...liste) => trainingFuerBedarf({ datum: TAG, aktivitaeten: liste, plan: [soll()] }).offen.map((u) => u.title);
  assert.deepEqual(offen(einheit(auf("Laufen", "10:50", 2.4, 14), "a")), [ZEILE.title]);
  assert.deepEqual(offen(einheit(auf("Laufen", "10:50", 2.4, 14), "a"), einheit(auf("Laufen (2)", "11:20", 7.58, 30), "b")), []);
  // Eine richtige Einheit statt des Rennens ersetzt es wie bisher.
  assert.deepEqual(offen(einheit(auf("Radfahren", "10:50", 40, 95, "cycling"), "a")), []);
});
