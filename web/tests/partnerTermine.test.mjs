// Gemeinsame Termine (Verabredungen, Clublaeufe): die Aufloesung auf einen
// Kalendertag — Regel, Einzeltermin, Ausnahme (AUFTRAG-TRAININGSPARTNER.md 4).
//
// Rein, ohne Datenbank. 2026-09-23 ist ein Mittwoch (ISO 3).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decktTerminAb,
  fixTerminAus,
  istAktiv,
  loeseRunclubLaeufe,
  loeseVerabredungen,
  renderGemeinsameTermine,
  termineImZeitraum,
  terminZeile,
} from "../lib/partnerTermine.ts";

const MI = "2026-09-23";
const DO = "2026-09-24";
const NAMEN = new Map([["p1", "Anna"]]);

const regel = (t = {}) => ({
  id: "r1",
  partnerschaftId: "p1",
  datum: null,
  weekdays: [3],
  regelId: null,
  startTime: "18:30",
  dauerMin: 60,
  typ: "locker",
  status: null,
  ...t,
});

test("Regel: gilt am Wochentag, nicht am Tag daneben — ISO-Zaehlung", () => {
  const mi = loeseVerabredungen([regel()], MI, NAMEN);
  assert.equal(mi.length, 1);
  assert.equal(mi[0].mit, "Anna");
  assert.equal(mi[0].startTime, "18:30");
  assert.equal(mi[0].wiederkehrend, true);
  assert.equal(mi[0].status, "offen");
  assert.equal(loeseVerabredungen([regel()], DO, NAMEN).length, 0);
  // Die JavaScript-Zaehlung (Mi = 3 auch dort) taeuscht hier nicht — deshalb
  // ein Sonntag: ISO 7, JS 0.
  const so = "2026-09-27";
  assert.equal(loeseVerabredungen([regel({ weekdays: [7] })], so, NAMEN).length, 1);
  assert.equal(loeseVerabredungen([regel({ weekdays: [0] })], so, NAMEN).length, 0, "0 ist kein Wochentag");
});

test("Ausnahme: an diesem Tag abgesagt oder kleiner — die Regel bleibt", () => {
  const zeilen = [
    regel(),
    regel({ id: "a1", regelId: "r1", datum: MI, weekdays: null, status: "abgesagt", statusVon: "u1" }),
  ];
  const [t] = loeseVerabredungen(zeilen, MI, NAMEN);
  assert.equal(t.status, "abgesagt");
  assert.equal(t.id, "a1", "die Ausnahme traegt den Tag");
  assert.equal(t.regelId, "r1");
  assert.equal(t.statusVon, "u1");
  assert.equal(istAktiv(t), false);
  // Naechste Woche gilt die Regel unveraendert.
  const [n] = loeseVerabredungen(zeilen, "2026-09-30", NAMEN);
  assert.equal(n.status, "offen");
  assert.equal(n.id, "r1");
});

test("Ausnahme mit anderer Zeit erbt den Rest von der Regel", () => {
  const zeilen = [regel(), regel({ id: "a1", regelId: "r1", datum: MI, weekdays: null, startTime: "19:00", dauerMin: null, status: "kleiner" })];
  const [t] = loeseVerabredungen(zeilen, MI, NAMEN);
  assert.equal(t.startTime, "19:00");
  assert.equal(t.dauerMin, 60, "die Dauer kommt von der Regel");
  assert.equal(t.status, "kleiner");
});

test("Einzeltermin: nur an seinem Tag; unbekannter Typ faellt auf locker", () => {
  const z = regel({ id: "e1", datum: DO, weekdays: null, typ: "unsinn" });
  assert.equal(loeseVerabredungen([z], MI, NAMEN).length, 0);
  const [t] = loeseVerabredungen([z], DO, NAMEN);
  assert.equal(t.wiederkehrend, false);
  assert.equal(t.typ, "locker");
  assert.equal(loeseVerabredungen([z], DO, new Map())[0].mit, "Partner", "ohne Namen verschwindet der Termin nicht");
});

test("Clublauf: ohne Eintrag nur Information, mit Eintrag ein Termin; Club-Ausnahme nimmt den Tag, eigene Absage bleibt sichtbar", () => {
  const lauf = {
    id: "l1",
    runclubId: "c1",
    titel: "Dienstagslauf",
    datum: null,
    weekdays: [2],
    regelId: null,
    entfaellt: false,
    startTime: "18:30",
    dauerMin: 60,
    typ: "locker",
    treffpunkt: "Bürkliplatz",
  };
  const DI = "2026-09-22";
  const clubNamen = new Map([["c1", "Runclub Zürich"]]);
  // Ein Runclub ist kein Freund: ohne Eintrag ist der Lauf INFORMATION —
  // sichtbar, aber nicht aktiv (nicht erzwungen, nicht im Eigen-Check).
  const [info] = loeseRunclubLaeufe([lauf], DI, { teilnahmen: new Set(), absagen: new Set(), clubNamen });
  assert.ok(info, "ohne Eintrag bleibt der Lauf als Info stehen");
  assert.equal(info.eingetragen, false);
  assert.equal(istAktiv(info), false, "Information ist kein anstehender Termin");
  // Eine Absage ohne Eintrag gibt es nicht — nichts abzusagen.
  assert.equal(loeseRunclubLaeufe([lauf], DI, { teilnahmen: new Set(), absagen: new Set(["l1|" + DI]), clubNamen })[0].status, "offen");

  const [t] = loeseRunclubLaeufe([lauf], DI, { teilnahmen: new Set(["l1"]), absagen: new Set(), clubNamen });
  assert.equal(t.art, "runclub");
  assert.equal(t.mit, "Runclub Zürich");
  assert.equal(t.titel, "Dienstagslauf");
  assert.equal(t.treffpunkt, "Bürkliplatz");
  assert.equal(t.status, "offen");
  assert.equal(t.eingetragen, true);
  assert.equal(istAktiv(t), true);
  // Eintrag fuer EINEN Tag einer Regel: "laufId|datum".
  const [einTag] = loeseRunclubLaeufe([lauf], DI, { teilnahmen: new Set(["l1|" + DI]), absagen: new Set(), clubNamen });
  assert.equal(einTag.eingetragen, true);
  assert.equal(loeseRunclubLaeufe([lauf], "2026-09-29", { teilnahmen: new Set(["l1|" + DI]), absagen: new Set(), clubNamen })[0].eingetragen, false, "der naechste Dienstag ist wieder nur Info");

  // Der Club sagt diesen Dienstag ab.
  const ausnahme = { ...lauf, id: "x1", regelId: "l1", datum: DI, weekdays: null, entfaellt: true };
  assert.equal(loeseRunclubLaeufe([lauf, ausnahme], DI, { teilnahmen: new Set(["l1"]), absagen: new Set(), clubNamen }).length, 0);

  // Der Athlet sagt selbst ab: sichtbar, aber nicht aktiv.
  const [a] = loeseRunclubLaeufe([lauf], DI, { teilnahmen: new Set(["l1"]), absagen: new Set(["l1|" + DI]), clubNamen });
  assert.equal(a.status, "abgesagt");
  assert.equal(a.eigeneAbsage, true);
  assert.equal(istAktiv(a), false);
});

test("Zeitraum: Deckel und Reihenfolge", () => {
  const zeilen = [regel({ weekdays: [1, 2, 3, 4, 5, 6, 7], startTime: "07:00" }), regel({ id: "r2", weekdays: [3], startTime: "18:30" })];
  const alle = termineImZeitraum((d) => loeseVerabredungen(zeilen, d, NAMEN), "2026-09-21", "2026-09-27");
  assert.equal(alle.length, 8, "7 Tage plus der zweite Mittwoch-Termin");
  const mi = alle.filter((t) => t.datum === MI);
  assert.deepEqual(
    mi.map((t) => t.startTime),
    ["07:00", "18:30"],
    "innerhalb eines Tages nach Uhrzeit",
  );
  assert.equal(termineImZeitraum(() => [regel()], "2026-01-01", "2027-01-01").length, 60, "Deckel 60 Tage");
});

test("fixTerminAus: die Verabredung wird zur eigenen Einheit, der Clublauf zum fremden Termin", () => {
  const [v] = loeseVerabredungen([regel({ typ: "hart" })], MI, NAMEN);
  const f = fixTerminAus(v);
  assert.equal(f.sessionTyp, "hit", "harte Verabredung = eigene HIT-Einheit, gegatet wie jede andere");
  assert.match(f.titel, /Anna/);
  assert.match(f.detail, /eigene Intensität/);
  assert.equal(f.startTime, "18:30");
  assert.equal(f.dauerMin, 60);

  const clubNamen = new Map([["c1", "Runclub Zürich"]]);
  const lauf = { id: "l1", runclubId: "c1", titel: "Tempo-Dienstag", datum: MI, weekdays: null, regelId: null, entfaellt: false, startTime: "18:30", dauerMin: null, typ: "hart", treffpunkt: null };
  const [c] = loeseRunclubLaeufe([lauf], MI, { teilnahmen: new Set(["l1"]), absagen: new Set(), clubNamen });
  const g = fixTerminAus(c);
  assert.equal(g.sessionTyp, "fix", "der Club plant den Lauf — nie gegatet, nie auf die Uhr");
  assert.equal(g.dauerMin, 60, "ohne Dauer: 60 Min als Schaetzung");
  assert.match(g.titel, /Runclub Zürich: Tempo-Dienstag/);
});

test("decktTerminAb: Name, Clubname, Lauf-Titel oder gleiche Startzeit", () => {
  const [v] = loeseVerabredungen([regel()], MI, NAMEN);
  assert.equal(decktTerminAb({ title: "Lockerer Lauf mit Anna" }, v), true);
  assert.equal(decktTerminAb({ title: "Dauerlauf", detail: "gemeinsam mit Anna am See" }, v), true);
  assert.equal(decktTerminAb({ title: "Dauerlauf", startTime: "18:30" }, v), true);
  assert.equal(decktTerminAb({ title: "Intervalle 6x1000", startTime: "07:00" }, v), false);
  assert.equal(decktTerminAb({ title: "Ruhetag" }, v), false);

  const clubNamen = new Map([["c1", "Runclub Zürich"]]);
  const lauf = { id: "l1", runclubId: "c1", titel: "Dienstagslauf", datum: MI, weekdays: null, regelId: null, entfaellt: false, startTime: null, dauerMin: 60, typ: "locker" };
  const [c] = loeseRunclubLaeufe([lauf], MI, { teilnahmen: new Set(["l1"]), absagen: new Set(), clubNamen });
  assert.equal(decktTerminAb({ title: "Runclub Zürich (fix)" }, c), true);
  assert.equal(decktTerminAb({ title: "Dienstagslauf in der Gruppe" }, c), true);
  assert.equal(decktTerminAb({ title: "Lockerer Lauf" }, c), false);
});

test("Kontext-Block: ein Clublauf ohne Eintrag steht als 'nur Info', mit der Anweisung dazu", () => {
  const clubNamen = new Map([["c1", "Runclub Zürich"]]);
  const lauf = { id: "l1", runclubId: "c1", titel: "Dienstagslauf", datum: null, weekdays: [2], regelId: null, entfaellt: false, startTime: "18:30", dauerMin: 60, typ: "locker", treffpunkt: null };
  const info = termineImZeitraum((d) => loeseRunclubLaeufe([lauf], d, { teilnahmen: new Set(), absagen: new Set(), clubNamen }), "2026-09-21", "2026-09-27");
  const text = renderGemeinsameTermine(info, { heute: "2026-09-21", tage: 14 });
  assert.match(text, /\[nur Info — nicht eingetragen\]/);
  assert.match(text, /stehen NICHT im Plan/);
  assert.match(text, /edit_planned_workouts/);
  const eingetragen = termineImZeitraum((d) => loeseRunclubLaeufe([lauf], d, { teilnahmen: new Set(["l1"]), absagen: new Set(), clubNamen }), "2026-09-21", "2026-09-27");
  const text2 = renderGemeinsameTermine(eingetragen, { heute: "2026-09-21", tage: 14 });
  assert.doesNotMatch(text2, /nur Info/);
});

test("Kontext-Block: die Regel steht drin, die Termine im Fenster, lesen ja, schreiben nein", () => {
  const zeilen = [regel(), regel({ id: "e1", datum: "2026-11-01", weekdays: null })];
  const termine = termineImZeitraum((d) => loeseVerabredungen(zeilen, d, NAMEN), "2026-09-21", "2026-11-05");
  const text = renderGemeinsameTermine(termine, { heute: "2026-09-21", tage: 14 });
  assert.match(text, /## Gemeinsame Einheiten/);
  assert.match(text, /gleiche STRUKTUR, EIGENE Intensitaet/);
  assert.match(text, /6x1000 in 4:00" ist keine/);
  assert.match(text, /halten \/ halten, aber kleiner \/ absagen/);
  assert.match(text, /Mi 23\.09\. 18:30: Gemeinsame Einheit mit Anna — 18:30, 60 Min, locker \(wiederkehrend\)/);
  assert.match(text, /Mi 30\.09\./);
  assert.doesNotMatch(text, /01\.11\./, "ausserhalb des Fensters");
  assert.equal(renderGemeinsameTermine([], { heute: "2026-09-21", tage: 14 }), "", "ohne Termine kein Block");
  // Die Zeile selbst nennt den Status nur, wenn er etwas sagt.
  const [t] = loeseVerabredungen([regel({ id: "e2", datum: MI, weekdays: null, status: "kleiner" })], MI, NAMEN);
  assert.match(terminZeile(t), /\[kleiner vorgeschlagen\]$/);
});
