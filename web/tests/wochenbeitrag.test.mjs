// Was die Woche zum Ziel beitraegt (lib/wochenbeitrag.ts, R-134, 26.12.2026). Erfundene Plaene.
import { test } from "node:test";
import assert from "node:assert/strict";
import { beitragKurz, beitragSatz, wochenbeitrag, zielName } from "../lib/wochenbeitrag.ts";

const MONTAG = "2027-01-04";
const SONNTAG = "2027-01-10";
const z = (tag, title, sessionTyp, durationMin, o = {}) => ({ date: `2027-01-${String(tag).padStart(2, "0")}`, title, sessionTyp, durationMin, detail: "", ...o });
const AUFBAU = [
  z(4, "Lockerer Dauerlauf", "z1z2", 45),
  z(5, "Schwellenlauf 3 x 10 Min", "schwelle", 60, { arbeitMin: 30 }),
  z(6, "Ruhetag", "ruhe", 0),
  z(7, "Intervalle 5 x 3 Min", "hit", 55, { arbeitMin: 15 }),
  z(8, "Kraft Beine und Rumpf", "kraft", 45),
  z(9, "Lockerer Dauerlauf", "z1z2", 40),
  z(10, "Langer Lauf", "z1z2", 100),
];
const ausnahme = (art, grund, o = {}) => ({ art, von: MONTAG, bis: SONNTAG, grund, gilt: ["qualitaet"], ...o });
const woche = (o = {}) => wochenbeitrag({ montag: MONTAG, sonntag: SONNTAG, zeilen: AUFBAU, ausnahmen: [], sport: "laufsport", zweitsportarten: [], ...o });

test("Eine Aufbauwoche: kurz fuer den Wochenkopf, als Satz mit dem, was am meisten fehlt", () => {
  const b = woche();
  assert.equal(beitragKurz(b, "10 km in 44:00"), "Für 10 km in 44:00: Tempo (Di, Do), Ausdauer (So), Kraft (Fr)");
  assert.equal(beitragKurz(b, null), "Schwerpunkte: Tempo (Di, Do), Ausdauer (So), Kraft (Fr)", "ohne Ziel keines behaupten");
  assert.equal(
    beitragSatz(b, "10 km in 44:00", "tempo"),
    "Diese Woche für 10 km in 44:00: Tempo am Dienstag und Donnerstag, Ausdauer am Sonntag mit dem langen Lauf und Kraft am Freitag. Bis dahin fehlt dir vor allem Tempo, darum zählen Dienstag und Donnerstag am meisten.",
  );
  assert.match(beitragSatz(b, "Halbmarathon in 1:29:00", "ausdauer"), / Bis dahin fehlt dir vor allem Ausdauer, darum zählt der Sonntag am meisten\.$/);
  assert.doesNotMatch(beitragSatz(b, "dein Ziel", null), /Bis dahin/);
  assert.doesNotMatch(beitragSatz(b, "dein Ziel", "beides"), /Bis dahin/);
});

test("Was fehlt, wird nur genannt, wenn die Woche etwas dafuer hat", () => {
  const ohneTempo = woche({ zeilen: AUFBAU.filter((x) => x.sessionTyp !== "hit" && x.sessionTyp !== "schwelle") });
  assert.doesNotMatch(beitragSatz(ohneTempo, "10 km in 44:00", "tempo"), /Bis dahin/);
  const ohneLang = woche({ zeilen: AUFBAU.filter((x) => x.title !== "Langer Lauf") });
  assert.doesNotMatch(beitragSatz(ohneLang, "Halbmarathon in 1:29:00", "ausdauer"), /Bis dahin/);
});

test("Ausgefallenes, Ruhe und eine harte Einheit unter der Mindestdosis zaehlen nicht", () => {
  const zeilen = AUFBAU.map((x) => (x.date === "2027-01-05" ? { ...x, outcome: "ausgefallen" } : x.date === "2027-01-07" ? { ...x, arbeitMin: 4 } : x));
  assert.equal(beitragKurz(woche({ zeilen }), "dein Ziel"), "Für dein Ziel: Ausdauer (So), Kraft (Fr)");
});

test("Lockere Einheiten stehen nur da, wenn die Woche sonst nichts traegt", () => {
  const zeilen = [z(4, "Lockerer Dauerlauf", "z1z2", 30), z(6, "Lockerer Dauerlauf", "z1z2", 35), z(8, "Kraft Rumpf", "kraft", 30), z(9, "Lockerer Dauerlauf", "z1z2", 35)];
  assert.equal(beitragKurz(woche({ zeilen }), null), "Schwerpunkte: Kraft (Fr), Grundlage (Mo, Mi, Sa)");
  assert.equal(beitragKurz(woche({ zeilen, fundament: true }), "dein Ziel"), "Fundament: Kraft (Fr), Grundlage (Mo, Mi, Sa)");
  assert.equal(beitragSatz(woche({ zeilen, fundament: true }), "dein Ziel"), "Diese Woche legt das Fundament für dein Ziel: Kraft am Freitag und Grundlage am Montag, Mittwoch und Samstag.");
});

test("Was ein langer Lauf ist, sagt die Schwelle aus seinen Laeufen, sonst der Startwert", () => {
  const zeilen = [z(5, "Dauerlauf", "z1z2", 55), z(10, "Dauerlauf", "z1z2", 70)];
  assert.match(beitragKurz(woche({ zeilen, langAbMin: 60 }), null), /: Ausdauer \(So\)$/);
  assert.match(beitragKurz(woche({ zeilen }), null), /: Grundlage \(Di, So\)$/);
  assert.equal(beitragKurz(woche({ zeilen: [z(9, "Radfahrt Grundlage", "z1z2", 150), z(10, "Radfahrt Grundlage", "z1z2", 60)] }), null), "Schwerpunkte: Ausdauer (Sa)");
});

test("Eine frei geschriebene Zweitsportart zaehlt nie als Tempo oder langer Lauf der Hauptsportart", () => {
  const zeilen = [z(4, "Rudern Intervalle 5 x 4 Min", "hit", 55, { arbeitMin: 20 }), z(5, "Schwelle 3 x 10 Min", "schwelle", 60, { arbeitMin: 30 }), z(9, "Ruderergometer locker", "z1z2", 100)];
  const mit = woche({ zeilen, zweitsportarten: ["Rudern"] });
  assert.equal(beitragKurz(mit, "dein Ziel"), "Für dein Ziel: Tempo (Di), Kondition (Mo), Ausdauer (Sa)");
  assert.match(beitragSatz(mit, "dein Ziel", "tempo"), /Ausdauer am Samstag mit der langen Einheit\. Bis dahin fehlt dir vor allem Tempo, darum zählt der Dienstag am meisten\.$/);
  // Mit eigenem Profil sagt es wie bisher der Titel, und ein Titel ohne Sportart bleibt die Hauptsportart.
  assert.equal(beitragKurz(woche({ zeilen: AUFBAU, zweitsportarten: ["radsport", "Rudern"] }), null), beitragKurz(woche(), null));
  assert.equal(beitragKurz(woche({ zeilen: [z(5, "Rad Schwelle 3 x 10 Min", "schwelle", 60, { arbeitMin: 30 })], zweitsportarten: ["radsport"] }), null), "Schwerpunkte: Leistung (Di)");
});

test("Rad heisst Leistung, Motocross heisst Fahren, ein Test zeigt den Stand", () => {
  const rad = woche({ zeilen: [z(5, "Rad Sweet Spot 3 x 12 Min", "schwelle", 75, { arbeitMin: 36 }), z(9, "Rad 20-Minuten-Test", "schwelle", 60, { arbeitMin: 20 }), z(10, "Lange Ausfahrt", "z1z2", 180)] });
  assert.equal(beitragKurz(rad, "FTP 250 W"), "Für FTP 250 W: Test (Sa), Leistung (Di), Ausdauer (So)");
  assert.equal(
    beitragSatz(rad, "FTP 250 W", "tempo"),
    "Diese Woche für FTP 250 W: Leistung am Dienstag und Ausdauer am Sonntag mit der langen Ausfahrt. Bis dahin fehlt dir vor allem Leistung, darum zählt der Dienstag am meisten. Der Test am Samstag zeigt, wo du stehst.",
  );
  assert.equal(beitragKurz(woche({ zeilen: [z(9, "MX-Training Motos", "hit", 120, { arbeitMin: 40 }), z(5, "Kraft", "kraft", 45)] }), null), "Schwerpunkte: Fahren (Sa), Kraft (Di)");
});

test("Entlastung, Taper und Wettkampf sagen, wozu die Woche da ist", () => {
  const leicht = [z(5, "Lockerer Dauerlauf", "z1z2", 35), z(9, "5-km-Test", "hit", 45, { arbeitMin: 21 })];
  const entlastung = woche({ zeilen: leicht, ausnahmen: [ausnahme("deload", "Entlastungswoche (Zyklus)")] });
  assert.equal(beitragKurz(entlastung, "10 km in 44:00"), "Entlastung: Test (Sa)");
  assert.equal(beitragSatz(entlastung, "10 km in 44:00", "tempo"), "Diese Woche ist Entlastung für 10 km in 44:00: weniger Umfang, damit dein Körper den Aufbau der letzten Wochen verarbeitet. Der Test am Samstag zeigt, wo du stehst.");

  const rennen = [{ name: "Quartierlauf", date: "2027-01-16", kind: "wettkampf" }, { name: "Dorflauf Musterwil", date: "2027-01-24", kind: "wettkampf" }];
  const taper = woche({ rennen, ausnahmen: [ausnahme("taper", "Taper vor Dorflauf Musterwil")] });
  assert.match(beitragKurz(taper, "10 km in 44:00"), /^Frisch werden für Dorflauf Musterwil: Tempo \(Di, Do\)/, "das Rennen aus dem Grund, nicht das naechste");
  assert.match(beitragSatz(taper, "10 km in 44:00", "tempo"), /^Diese Woche bringt dich frisch an den Start von Dorflauf Musterwil: weniger Umfang, die Intensität bleibt\. Im Plan: Tempo am Dienstag/);

  const renntag = [{ name: "Dorflauf Musterwil", date: "2027-01-10", kind: "wettkampf" }];
  const start = woche({ zeilen: [], rennen: renntag, ausnahmen: [ausnahme("taper", "Taper vor Dorflauf Musterwil"), ausnahme("wettkampf", "Wettkampfwoche (Dorflauf Musterwil)")] });
  assert.equal(beitragKurz(start, "10 km in 44:00"), "Frisch für Dorflauf Musterwil");
  assert.equal(beitragSatz(start, "10 km in 44:00", "tempo"), "Diese Woche zählt Dorflauf Musterwil am Sonntag. Alles davor hält dich frisch.");
});

test("Vor dem Rennen zaehlt nur, was vor dem Start liegt", () => {
  // Rennen am Donnerstag: der lange Lauf am Sonntag danach macht niemanden frisch dafuer.
  const rennen = [{ name: "Silvesterlauf Musterwil", date: "2027-01-07", kind: "wettkampf" }];
  const b = woche({ rennen, ausnahmen: [ausnahme("taper", "Taper vor Silvesterlauf Musterwil"), ausnahme("wettkampf", "Wettkampfwoche (Silvesterlauf Musterwil)")] });
  assert.equal(beitragKurz(b, "10 km in 44:00"), "Frisch für Silvesterlauf Musterwil: Tempo (Di)");
  // Liegt das Rennen erst in der Woche danach, zaehlt die ganze Woche.
  const davor = woche({ rennen: [{ ...rennen[0], date: "2027-01-14" }], ausnahmen: [ausnahme("taper", "Taper vor Silvesterlauf Musterwil")] });
  assert.equal(beitragKurz(davor, "10 km in 44:00"), "Frisch werden für Silvesterlauf Musterwil: Tempo (Di, Do), Ausdauer (So), Kraft (Fr)");
});

test("Wiederaufbau nennt den ersten Tag, an dem wieder hart trainiert wird; krank gibt es keine Zeile", () => {
  const leicht = [z(5, "Lockerer Dauerlauf", "z1z2", 30), z(8, "Lockerer Dauerlauf", "z1z2", 35)];
  const auf = woche({ zeilen: leicht, ausnahmen: [ausnahme("wiedereinstieg", "Wiedereinstieg nach der Trainingspause", { bis: SONNTAG })] });
  assert.equal(beitragSatz(auf, "dein Ziel"), "Diese Woche baust du für dein Ziel wieder auf. Harte Einheiten kommen ab Montag, 11.01., wieder dazu. Im Plan: Grundlage am Dienstag und Freitag.");
  assert.equal(woche({ ausnahmen: [ausnahme("krank", "Krankheit oder Wiedereinstieg danach")] }), null);
  assert.equal(woche({ zeilen: [z(6, "Ruhetag", "ruhe", 0)] }), null, "ohne Einheit keine Zeile");
});

test("Eine Nachricht mitten in der Woche zaehlt nur auf, was noch kommt", () => {
  assert.match(beitragKurz(woche({ ab: "2027-01-07" }), null), /: Tempo \(Do\), Ausdauer \(So\), Kraft \(Fr\)$/);
});

test("Wie das Ziel heisst: die Zahl, der A-Wettkampf, sonst «dein Ziel»; nie sein Zieltext", () => {
  const heute = "2027-01-04";
  const rennen = [{ name: "Quartierlauf", date: "2027-02-01", priority: "C" }, { name: "Dorflauf Musterwil", date: "2027-03-28", priority: "A" }];
  const name = (goal, o = {}) => zielName({ goal, sport: "laufsport", heute, rennen: [], ...o });
  assert.equal(name("10 km unter 44 Minuten", { rennen }), "10 km in 44:00");
  assert.equal(name("fitter werden und mehr Energie haben", { rennen }), "Dorflauf Musterwil");
  assert.equal(name("fitter werden und mehr Energie haben"), "dein Ziel");
  assert.equal(name("Bestzeit über 10 km"), "dein Ziel über 10 km");
  assert.equal(name("", { rennen: [rennen[0]] }), "Quartierlauf");
  assert.equal(name(""), null);
  assert.equal(name("77 kg wiegen"), "dein Ziel");
});

test("Kein Satz nennt eine Regelnummer, eine Gerätemarke oder das Dokument", () => {
  const arten = [[], [ausnahme("deload", "x")], [ausnahme("lager", "Trainingslager (Tessin)")], [ausnahme("lager", "Abklingwoche nach dem Trainingslager")], [ausnahme("rennserie", "x")], [ausnahme("wiedereinstieg", "x")]];
  for (const ausnahmen of arten) {
    const b = woche({ ausnahmen });
    for (const s of [beitragKurz(b, "dein Ziel"), beitragSatz(b, "dein Ziel", "tempo")]) {
      assert.doesNotMatch(s, /R-\d|garmin|coros|polar|wissenschaft|undefined|null|ß|\.\.|  /i, s);
      assert.ok(s.length > 10, s);
    }
  }
});
