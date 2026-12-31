// Welche Aufzeichnung eines Renntags ist das Rennen, und welche nur das Ein- oder Auslaufen (R-155)?
// Der Ablauf mit Datenbank und Nachricht steht in renntagRueckmeldung.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { trainingFuerBedarf } from "../lib/bedarfTraining.ts";
import { comparePlanToActual } from "../lib/plan.ts";
import { drumherumVermerk, gelaufeneRennen, nochNichtGelaufen, nurDrumherum, rennenFehlt, rennergebnisText, renntagFakten, renntagStand, schonBesprochen, wartetAufsRennen } from "../lib/renntagAufzeichnung.ts";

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
  for (const d of disziplinen) assert.doesNotMatch(renntagFakten(stand([ein, ...disziplinen], o), d).join("\n"), /Zeit laut Uhr|Aufgezeichnet sind nur/, "eine Disziplin ist nicht die Rennzeit");
});

test("Triathlon: kommt eine Disziplin allein oder zuerst, ist sie weder das Rennen noch seine Zeit", () => {
  const rennen = { name: "Musterwil Triathlon 51.5 km", date: TAG, sport: "triathlon", wettkampfDaten: { zeitbudget: { zielSek: 9000, komponenten: [] }, renntag: { startzeit: "09:00", gesetztAm: TAG } } };
  const o = { rennen, zeile: null, athlet: { level: "amateur", sport: "triathlon" } };
  const schwimmen = auf("Freiwasser", "09:00", 1.5, 29, "open_water_swimming");
  const rad = auf("Radfahren", "09:33", 40.2, 71, "cycling");
  const laufen = auf("Laufen", "10:46", 10.1, 46, "running");
  const amTag = (...liste) => [renntagFakten(stand(liste, o), liste.at(-1)).join("\n"), gelaufeneRennen({ heute: TAG, rennen: [rennen], einheiten: liste.map((a) => ({ date: TAG, ...a })), athlet: o.athlet })];

  const UNTERWEGS = "Das war ein Teil des Rennens «Musterwil Triathlon 51.5 km».\nWelche Zeit das ganze Rennen war, weisst du nicht: nenn keine, und schreib nicht, als wäre er im Ziel.";
  for (const liste of [[schwimmen], [rad], [laufen], [schwimmen, rad]]) {
    assert.deepEqual(amTag(...liste), [UNTERWEGS, []], liste.map((a) => a.title).join(" + "));
  }
  // Nach dem Rad kam das Laufen: jetzt ist er im Ziel, nur die Zeit fehlt. Ein Duathlon beginnt mit dem Laufen.
  const [fakten, danach] = amTag(schwimmen, rad, laufen);
  assert.match(fakten, /weisst du nicht: nenn keine\.$/);
  assert.deepEqual(danach.map((x) => x.zeit), [null]);
  assert.deepEqual(amTag(auf("Laufen", "09:00", 10, 44, "running"), rad)[1], []);
  // Als Ganzes aufgezeichnet ist es das Rennen, mit Zeit und Ziel.
  const [ganz, gelaufen] = amTag(auf("Triathlon", "09:00", 51.6, 151, "multi_sport"));
  assert.match(ganz, /^Das war das Rennen «Musterwil Triathlon 51\.5 km»\.\nZeit laut Uhr: rund 151 Minuten\. Ziel: 2:30 h\./);
  assert.equal(gelaufen[0].zeit.sek, 151 * 60);
  // Eine einzeln aufgezeichnete Wechselzone ist keine Disziplin, aber darum noch nicht das ganze Rennen.
  const wechsel = auf("Wechselzone", "09:30", 0.2, 3, "transition");
  const ohneZiel = stand([wechsel, schwimmen, rad, laufen], { ...o, rennen: { ...rennen, wettkampfDaten: null } });
  assert.deepEqual(renntagFakten(ohneZiel, wechsel), ["Das war ein Teil des Rennens «Musterwil Triathlon 51.5 km»."]);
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

test("die Fakten zum Rennen: die Zeit, das Ziel, und dass die Dauer im Plan beides umfasst", () => {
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
  // Gemessen wird an der Zeit und nicht am Tempo der Uhr (rennzeit.test.mjs).
  assert.match(fakten(30), /Zeit laut Uhr: rund 30 Minuten\. Ziel: 30:07\. Das ist zu knapp für ein Urteil/);
  assert.match(fakten(28), /rund 28 Minuten\. Ziel: 30:07\. Das sind rund 2 Minuten unter dem Ziel\. Nenn ihm im ersten Absatz diese Zeit und den Abstand zum Ziel/);
  assert.match(fakten(33), /rund 3 Minuten über dem Ziel/);
  // Seine eigene Zielpace geht vor.
  const eigen = { rennen: { ...STAUSEE, wettkampfDaten: { renntag: { zielPace: { vonSek: 215, bisSek: 220 }, gesetztAm: TAG } } } };
  assert.match(fakten(30, eigen), /Zielbereich: 26:59 bis 27:37\. Das sind rund 2 Minuten über dem Ziel/);
  assert.match(fakten(30, { rennen: { ...STAUSEE, note: null } }), /rund 30 Minuten\. Eine Zielzeit steht nicht am Rennen/);
  // Zur Aufzeichnung vom Einlaufen gehoert keine Zeit.
  assert.doesNotMatch(renntagFakten(stand([ein, lauf(30)]), ein).join("\n"), /Zeit laut Uhr/);
  const beides = auf("Laufen", "10:50", 10.3, 45);
  const inEiner = renntagFakten(stand([beides]), beides).join("\n");
  assert.doesNotMatch(inEiner, /Zeit laut Uhr|Dauer im Plan/, "die Dauer von Einlaufen und Rennen");
  assert.match(inEiner, /Welche Zeit das Rennen allein war, weisst du nicht: nenn keine, und sag ihm, dass er dir die offizielle schicken kann\./);

  // Bei Kilometer 5 hoert die Aufzeichnung auf: kein Lob fuer eine Zeit, und nicht so tun, als waere er im Ziel.
  const start = { rennen: { ...STAUSEE, wettkampfDaten: { renntag: { startzeit: "11:20", gesetztAm: TAG } } } };
  const halb = auf("Laufen", "11:20", 4.9, 21);
  const ausgestiegen = renntagFakten(stand([ein, halb], start), halb).join("\n");
  assert.match(ausgestiegen, /Aufgezeichnet sind nur 4\.9 von 7\.53 km\. Warum, weisst du nicht: .* nenn keine Rennzeit\./);
  assert.doesNotMatch(ausgestiegen, /Zeit laut Uhr|Dauer im Plan/);
  // Nennt er seine offizielle Zeit, war er im Ziel, was auch immer die Uhr aufzeichnete.
  const imZiel = { rennen: { ...STAUSEE, wettkampfDaten: { ...start.rennen.wettkampfDaten, resultat: { gesamtSek: 1849, segmente: [], erfasstAm: TAG } } } };
  assert.match(renntagFakten(stand([halb], imZiel), halb).join("\n"), /^Das war das Rennen.*(?:\nDie Dauer im Plan.*)?\nOffizielle Zeit: 30:49\./);

  const s = stand([ein]);
  assert.match(renntagFakten(s, ein)[0], /^Das war NICHT das Rennen «Gippingen Stauseelauf» \(7\.53 km\)/);
  assert.equal(drumherumVermerk(s), "Gehört zum Rennen «Gippingen Stauseelauf».");
});

// ── Soll und Ist ────────────────────────────────────────────────────────────

// ── WAS SCHON VORBEI IST ─────────────────────────────────────────────────────

const vorbei = (rennen, einheiten, heute = TAG) => gelaufeneRennen({ heute, rennen, einheiten: einheiten.map((a) => ({ date: TAG, ...a })), athlet: AMATEUR });

test("fehlt die Distanz am Rennen, sagt sie der Plan: die Strecke, nicht ein Abschnitt und nicht das Tempo", () => {
  const rennen = { name: "Quartierlauf", date: TAG, sport: "laufsport", priority: "B", note: "Ziel 4:10/km" };
  const lauf = auf("Laufen", "11:20", 8.31, 35);
  const fakten = (detail) => renntagFakten(stand([lauf], { rennen, zeile: { title: "Quartierlauf", sessionTyp: "wettkampf", durationMin: 60, detail } }), lauf).join("\n");
  for (const detail of [
    "12 Min einlaufen. Rennen über 8,2 km: die ersten 2 km verhalten, dann 4:10/km.",
    "Wettkampf von rund 8.2 km, ab km 6 schneller.",
    "Renndistanz: 8.2 km. Die ersten 2 km ruhig.",
  ]) assert.match(fakten(detail), /«Quartierlauf» \(8\.2 km\)[\s\S]*Zeit laut Uhr: rund 35 Minuten\. Ziel: 34:10\./, detail);
  for (const detail of ["Die ersten 2 km verhalten, dann 4:10/km.", "Vor dem Rennen 2 km einlaufen, dann 4:10/km.", "Im Rennen 4:10/km, ab km 6 schneller.", ""]) {
    assert.match(fakten(detail), /^Das war das Rennen «Quartierlauf»\.[\s\S]*Eine Zielzeit steht nicht am Rennen\./, detail);
  }
});

test("im Gespraech gilt das Rennen erst als vorbei, wenn es sicher gelaufen ist", () => {
  const einlaufen = auf("Laufen", "13:00", 2.1, 13);
  assert.deepEqual(vorbei([STAUSEE], [einlaufen]), [], "nach dem Einlaufen steht er am Start");
  const [g] = vorbei([STAUSEE], [einlaufen, auf("Laufen", "13:30", 7.6, 31)]);
  assert.deepEqual([g.rennen, g.zeit.ziel.vonSek], [STAUSEE, 1807], "das Rennen selbst, damit der Kalender es erkennt");
  assert.deepEqual(nochNichtGelaufen([STAUSEE, { ...STAUSEE }], [g]).length, 1);

  // Ohne Distanz und Startzeit koennten 25 Minuten auch das Einlaufen sein. Am Tag danach stellt sich die Frage nicht mehr.
  const OFFEN = { name: "Quartierlauf", date: TAG, sport: "laufsport", priority: "B" };
  const kurz = auf("Laufen", "10:00", 4.8, 25);
  assert.deepEqual(vorbei([OFFEN], [kurz]), []);
  assert.equal(vorbei([OFFEN], [kurz], "2027-01-01").length, 1);
  assert.equal(vorbei([OFFEN], [auf("Laufen", "10:00", 10.2, 48)]).length, 1, "so lange waermt sich niemand auf");
  assert.equal(vorbei([{ ...OFFEN, wettkampfDaten: { renntag: { startzeit: "10:00", gesetztAm: TAG } } }], [kurz]).length, 1);

  // Nach dem ersten Lauf im Motocross kommt noch einer, auch wenn die Startzeit bekannt ist. Kommende und abgesagte nie.
  const moto = { ...auf("Motocross", "11:00", 12, 25, "motocross") };
  for (const [r, a] of [
    [{ ...OFFEN, name: "MX Musterwil", sport: "motocross" }, moto],
    [{ ...OFFEN, name: "MX Musterwil", sport: "motocross", wettkampfDaten: { renntag: { startzeit: "11:00", gesetztAm: TAG } } }, moto],
    [{ ...OFFEN, name: "FC Musterwil auswärts", sport: "fussball" }, auf("Fussball", "15:00", 9, 95, "soccer")],
    [{ ...STAUSEE, date: "2027-01-10" }, auf("Laufen", "13:30", 7.6, 31)],
    [{ ...STAUSEE, cancelledAt: new Date() }, auf("Laufen", "13:30", 7.6, 31)],
  ]) assert.deepEqual(vorbei([r], [a]), [], r.sport);

  // Drei Etappen: nach dem ersten Tag ist nichts vorbei, auch am letzten Morgen nicht, und eine Etappe ist keine Rennzeit.
  const etappen = { ...STAUSEE, endDate: "2027-01-02" };
  const etappe = auf("Laufen", "13:30", 7.6, 31);
  for (const heute of [TAG, "2027-01-01", "2027-01-02"]) assert.deepEqual(vorbei([etappen], [etappe], heute), [], heute);
  assert.deepEqual(vorbei([etappen], [etappe], "2027-01-03").map((x) => x.zeit), [null]);
  assert.equal(vorbei([{ ...STAUSEE, endDate: TAG }], [etappe]).length, 1, "ein Kalender traegt auch bei einem Tag ein Ende ein");
});

test("die letzten Rennen fuer das Gespraech: das neueste zuerst, die offizielle Zeit bleibt laenger", () => {
  assert.equal(rennergebnisText([], TAG), "");
  const ausgestiegen = vorbei([{ ...STAUSEE, id: "r1", wettkampfDaten: { renntag: { startzeit: "13:30", gesetztAm: TAG } } }], [auf("Laufen", "13:30", 4.1, 18)]);
  // Auch ohne Zeit steht es da, mit der Kennung: die offizielle kommt oft erst am Tag danach, und der Coach bat darum.
  for (const heute of [TAG, "2027-01-01", "2027-01-28"]) assert.match(rennergebnisText(ausgestiegen, heute), /Gippingen Stauseelauf \[id r1\]\. Eine Zeit für das ganze Rennen gibt es nicht\.\nEs zählt die offizielle Zeit\. Nennt er sie, trag sie/, heute);
  assert.equal(rennergebnisText(ausgestiegen, "2027-01-29"), "", "nach vier Wochen fragt niemand mehr danach");

  const offiziell = (date, gesamtSek) => ({ name: `Lauf ${date}`, date, sport: "laufsport", priority: "B", course: { distanzM: 10000 }, wettkampfDaten: { resultat: { gesamtSek, segmente: [], erfasstAm: date } } });
  const alle = ["2025-11-01", "2026-05-02", "2026-06-06", "2026-09-05", "2026-10-03", "2026-11-07"].map((d, i) => offiziell(d, 2500 + i));
  const zeilen = rennergebnisText(vorbei(alle, []), TAG).split("\n").slice(1);
  assert.deepEqual(zeilen.map((z) => z.slice(2, 12)), ["2026-11-07", "2026-10-03", "2026-09-05", "2026-06-06"]);
  assert.match(zeilen[0], /Offizielle Zeit: 41:45\. Eine Zielzeit steht nicht am Rennen\./);
  assert.doesNotMatch(zeilen.join("\n"), /Nennt er sie/, "wer sie schon genannt hat, wird nicht nochmals danach gefragt");
});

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
