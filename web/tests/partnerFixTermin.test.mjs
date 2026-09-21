// Die Verabredung wird ERZWUNGEN, nicht kopiert (AUFTRAG-TRAININGSPARTNER.md
// 3.1): fehlenderFixTermin bekommt die gemeinsamen Termine als zweite Quelle
// neben dem Skelett, und normalisierePlan laeuft ueber dieselbe Pruefung.
// Rein, ohne Datenbank. 2026-09-23 ist ein Mittwoch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fehlendeFixTermine, fehlenderFixTermin, normalisierePlan } from "../lib/planNormalize.ts";
import { loeseVerabredungen, loeseRunclubLaeufe } from "../lib/partnerTermine.ts";

const MI = "2026-09-23";
const NAMEN = new Map([["p1", "Anna"]]);
const verabredung = (t = {}) => ({
  id: "r1",
  partnerschaftId: "p1",
  datum: MI,
  weekdays: null,
  regelId: null,
  startTime: "18:30",
  dauerMin: 60,
  typ: "locker",
  status: null,
  ...t,
});
const termineMi = (t = {}) => loeseVerabredungen([verabredung(t)], MI, NAMEN);

test("fehlenderFixTermin: ohne Skelett, aber mit Verabredung — sie fehlt", () => {
  const f = fehlenderFixTermin([], null, "Mi", termineMi());
  assert.ok(f, "die Verabredung muss als fehlender Termin gemeldet werden");
  assert.match(f.titel, /Gemeinsame Einheit mit Anna/);
  assert.equal(f.sessionTyp, "z1z2", "die eigene Einheit an einer lockeren Verabredung ist z1z2, nicht fix");
  assert.equal(f.startTime, "18:30");
  assert.equal(f.dauerMin, 60);
  assert.equal(f.quelle, "termin");
});

test("fehlenderFixTermin: eine Zeile mit dem Namen oder der Uhrzeit deckt sie ab", () => {
  assert.equal(fehlenderFixTermin([{ title: "Lockerer Lauf mit Anna" }], null, "Mi", termineMi()), null);
  assert.equal(fehlenderFixTermin([{ title: "Dauerlauf", startTime: "18:30" }], null, "Mi", termineMi()), null);
  assert.ok(fehlenderFixTermin([{ title: "Intervalle 6x1000", startTime: "07:00" }], null, "Mi", termineMi()));
});

test("eine abgesagte Verabredung wird nicht erzwungen", () => {
  assert.equal(fehlenderFixTermin([], null, "Mi", termineMi({ status: "abgesagt" })), null);
});

test("Skelett UND Termin am selben Tag: beide fehlen, beide kommen — ueber EINE Pruefung", () => {
  const skelett = { eintraege: [{ tag: "Mi", rolle: "fix", sport: "fussball", hinweis: "Fussballtraining 19:30-21:00" }], gesetztAm: "x", quelle: "chat" };
  const alle = fehlendeFixTermine([], skelett.eintraege, termineMi({ startTime: "06:30" }));
  assert.equal(alle.length, 2);
  assert.equal(alle[0].quelle, "skelett");
  assert.equal(alle[1].quelle, "termin");
  // Der Einzelweg liefert den ersten davon.
  assert.equal(fehlenderFixTermin([], skelett, "Mi", termineMi({ startTime: "06:30" })).quelle, "skelett");
});

test("normalisierePlan: der Modell-Plan hat die Verabredung vergessen — sie wird ergaenzt, nicht ersetzt", () => {
  const { workouts, bericht } = normalisierePlan(
    [{ date: MI, day: "Mi", title: "Intervalle 6x1000", detail: "hart", watchEligible: true, sessionTyp: "hit", durationMin: 60, slot: "ganztags" }],
    { von: "2026-09-21", tage: 7, termine: termineMi() },
  );
  const mi = workouts.filter((w) => w.date === MI);
  assert.equal(mi.length, 2, "die Intervalle bleiben, die Verabredung kommt dazu");
  const gem = mi.find((w) => /Anna/.test(w.title));
  assert.ok(gem);
  assert.equal(gem.slot, "pm", "18:30 ist abends");
  assert.equal(mi.find((w) => /Intervalle/.test(w.title)).slot, "am", "die vorhandene Einheit wandert auf den Morgen");
  assert.equal(gem.startTime, "18:30");
  assert.equal(gem.sessionTyp, "z1z2");
  assert.equal(gem.watchEligible, false);
  assert.deepEqual(bericht.fixErgaenzt, [MI]);
});

test("normalisierePlan: ein leerer Tag mit Verabredung wird KEIN Ruhetag", () => {
  const { workouts, bericht } = normalisierePlan([], { von: "2026-09-21", tage: 7, termine: termineMi() });
  const mi = workouts.filter((w) => w.date === MI);
  assert.equal(mi.length, 1);
  assert.match(mi[0].title, /Anna/);
  assert.equal(mi[0].slot, "ganztags");
  assert.equal(bericht.ruhetageErgaenzt.includes(MI), false);
  // Die anderen sechs Tage sind Ruhetage wie bisher.
  assert.equal(bericht.ruhetageErgaenzt.length, 6);
});

test("normalisierePlan: der Plan traegt die Verabredung schon — kein Duplikat", () => {
  const { workouts } = normalisierePlan(
    [{ date: MI, day: "Mi", title: "Lockerer Dauerlauf mit Anna", detail: "60 Min Z1/Z2, gemeinsam", watchEligible: false, sessionTyp: "z1z2", durationMin: 60, slot: "ganztags", startTime: "18:30" }],
    { von: "2026-09-21", tage: 7, termine: termineMi() },
  );
  assert.equal(workouts.filter((w) => w.date === MI).length, 1);
});

test("normalisierePlan: ein Clublauf am Morgen nimmt den Morgen, die Einheit wandert auf den Abend", () => {
  const lauf = { id: "l1", runclubId: "c1", titel: "Fruehlauf", datum: MI, weekdays: null, regelId: null, entfaellt: false, startTime: "06:30", dauerMin: 45, typ: "locker", treffpunkt: null };
  const termine = loeseRunclubLaeufe([lauf], MI, { teilnahmen: new Set(["l1"]), absagen: new Set(), clubNamen: new Map([["c1", "Runclub Zürich"]]) });
  const { workouts } = normalisierePlan(
    [{ date: MI, day: "Mi", title: "Kraft Rumpf", detail: "", watchEligible: false, sessionTyp: "kraft", durationMin: 40, slot: "ganztags" }],
    { von: "2026-09-21", tage: 7, termine },
  );
  const mi = workouts.filter((w) => w.date === MI);
  const club = mi.find((w) => /Runclub Zürich/.test(w.title));
  assert.equal(club.slot, "am");
  assert.equal(club.sessionTyp, "fix", "der Club plant ihn — fix, nie gegatet, nie auf die Uhr");
  assert.equal(mi.find((w) => /Kraft/.test(w.title)).slot, "pm");
});

test("normalisierePlan: ein Clublauf, der nur Information ist, wird NICHT erzwungen", () => {
  // Der Athlet ist Mitglied, hat sich fuer den Lauf aber nicht eingetragen —
  // der Plan bleibt seiner: ein Ruhetag am Mittwoch bleibt ein Ruhetag.
  const lauf = { id: "l1", runclubId: "c1", titel: "Dienstagslauf", datum: MI, weekdays: null, regelId: null, entfaellt: false, startTime: "18:30", dauerMin: 60, typ: "locker", treffpunkt: null };
  const termine = loeseRunclubLaeufe([lauf], MI, { teilnahmen: new Set(), absagen: new Set(), clubNamen: new Map([["c1", "Runclub Zürich"]]) });
  assert.equal(termine.length, 1);
  assert.equal(termine[0].eingetragen, false);
  const { workouts, bericht } = normalisierePlan([], { von: "2026-09-21", tage: 7, termine });
  const mi = workouts.filter((w) => w.date === MI);
  assert.equal(mi.length, 1);
  assert.equal(mi[0].title, "Ruhetag");
  assert.equal(bericht.fixErgaenzt.length, 0);
  assert.equal(fehlenderFixTermin([], null, "Mi", termine), null);
});

test("normalisierePlan: ohne termine verhaelt sich alles wie bisher", () => {
  const { workouts, bericht } = normalisierePlan([], { von: "2026-09-21", tage: 7 });
  assert.equal(workouts.length, 7);
  assert.equal(bericht.fixErgaenzt.length, 0);
});
