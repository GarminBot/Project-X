// Waechter ueber das Regel-Register des Hauptdokuments (Abschnitt 0).
//
// WARUM DIESE DATEI EXISTIERT
// Das Register ist laut Auftragskopf des Dokuments die "primaere
// Implementierungs-Referenz": jede Regel R-xx muss im System abgebildet sein.
// Fuer die RF-Regeln des Athletinnen-Dokuments gibt es diese Pruefung seit
// jeher (tests/athletinnenDokument.test.mjs), fuer die Hauptregeln fehlte sie.
// Das ist genau die Luecke, durch die eine Regel bei einem Import lautlos
// verschwinden kann: splitSections wirft keinen Fehler, und ein fehlender
// Tabelleneintrag sieht aus wie ein Absatz weniger.
//
// KEINE FESTE ZAHL
// Geprueft wird LUECKENLOSIGKEIT ab R-01, nicht "es sind 59". Eine feste Zahl
// veraltet beim naechsten Import lautlos und meldet dann das Falsche — dieselbe
// Lehre wie beim Kaskaden-Waechter (CLAUDE.md, 07.09.2026).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { frameworkDocFuerPlanung, frameworkSection, frameworkSections, fullFrameworkDoc } from "../lib/frameworkDoc.ts";

/** Alle Regel-IDs aus den Tabellenzeilen des Registers, in Dokumentreihenfolge. */
function registerRegeln() {
  const register = frameworkSection(0)?.inhalt ?? "";
  return zeilenVon(register)
    .filter((z) => z.startsWith("| R-"))
    // Die Kennung ganz: seit dem Delta vom 14.11.2026 gibt es dreistellige (R-100 bis R-111).
    .map((z) => z.slice(2).split(" ")[0]);
}

/** Zeilen eines Abschnitts, getrimmt — ohne Regex, siehe Kopf von tabellenZeile(). */
function zeilenVon(text) {
  return text.split("\n").map((z) => z.trim());
}

/**
 * Traegt der Abschnitt eine Tabellenzeile, die mit dieser Kennung beginnt?
 *
 * Bewusst Zeichenketten-Vergleich statt Regex: die Kuerzel stehen auch im
 * Fliesstext ("Speed (MX07)", "Fokus: MX08/MX07"), ein blosses includes()
 * blieb in der Gegenprobe gruen, obwohl die Bibliothekszeile entfernt war.
 */
function tabellenZeile(abschnitt, kennung) {
  return zeilenVon(abschnitt).some((z) => z.startsWith("| " + kennung + " |"));
}

/**
 * Reserviert, nicht verloren: Fynns R-99 bis R-106 (Multisport-Delta vom 06.12.2026) heissen hier
 * R-112 bis R-119, und das Dokument lag im Repo noch nicht vor (Stand 23.12.2026). Kommt es, faellt
 * die Nummer hier weg — nie bekommt eine andere Regel eine davon.
 */
const RESERVIERT = [112, 113, 114, 115, 116, 117, 118, 119];

test("das Regel-Register ist lueckenlos ab R-01", () => {
  const regeln = registerRegeln();
  assert.ok(regeln.length >= 52, `nur ${regeln.length} Regeln gefunden — Register kaputt?`);

  const nummern = new Set(regeln.map((r) => Number(r.slice(2))));
  const hoechste = Math.max(...nummern);

  const fehlend = [];
  for (let i = 1; i <= hoechste; i++) {
    if (RESERVIERT.includes(i)) continue;
    if (!nummern.has(i)) fehlend.push("R-" + String(i).padStart(2, "0"));
  }
  assert.deepEqual(RESERVIERT.filter((n) => nummern.has(n)), [], "die Nummer ist vergeben: aus RESERVIERT nehmen");
  assert.ok(fullFrameworkDoc().includes("**R-112 bis R-119 sind reserviert**"), "die Reservierung steht nicht im Dokument");
  assert.deepEqual(fehlend, [], `Luecke im Register bis R-${hoechste}`);

  // Keine Regel doppelt: zwei Zeilen mit derselben ID waeren zwei Aussagen
  // unter einer Nummer — genau die Drift, die bei den Abschnittsnummern
  // schon einmal passiert ist (lib/mx.ts:4-8).
  assert.equal(nummern.size, regeln.length, "eine Regel-ID steht mehrfach im Register");
});

test("jede im Code genannte Regel steht auch im Register", () => {
  const bekannt = new Set(registerRegeln());

  // Der Code nennt Regeln in Kommentaren, Prompt-Texten und Befund-Feldern.
  // Eine Nummer, die es im Register nicht gibt, ist entweder ein Tippfehler
  // oder ein Rest aus einer frueheren Fassung — beides soll auffallen.
  const genannt = new Map();

  function lauf(ordner) {
    for (const eintrag of readdirSync(ordner, { withFileTypes: true })) {
      const pfad = join(ordner, eintrag.name);
      if (eintrag.isDirectory()) { lauf(pfad); continue; }
      if (!eintrag.name.endsWith(".ts")) continue;
      const text = readFileSync(pfad, "utf8");
      for (const m of text.matchAll(/\bR-(\d{2,3})\b/g)) {
        const id = "R-" + m[1];
        if (!genannt.has(id)) genannt.set(id, eintrag.name);
      }
    }
  }
  lauf(join(import.meta.dirname, "..", "lib"));

  const unbekannt = [...genannt].filter(([id]) => !bekannt.has(id));
  assert.deepEqual(
    unbekannt.map(([id, datei]) => `${id} (${datei})`),
    [],
    "Regel im Code, aber nicht im Register",
  );
});

test("die Regeln vom 22./23.12.2026 stehen im Register, aber nicht im Auftrag der Planung", () => {
  const zeile = (id) => zeilenVon(frameworkSection(0)?.inhalt ?? "").find((z) => z.startsWith(`| ${id} |`)) ?? "";
  assert.match(zeile("R-107"), /Warnsymptome/, "R-107 behaelt ihre Bedeutung (seine neue R-107 ist hier R-120)");
  for (const [id, wort] of [
    ["R-120", /Rangfolge/], ["R-121", /Ein Weg/], ["R-122", /Krankheit als Zustand/], ["R-123", /Sperrliste/],
    ["R-124", /Wiederaufbau/], ["R-125", /Messbare Zielgrössen/], ["R-126", /Plausibilität/], ["R-132", /Eine Auswertung pro Einheit/],
    ["R-136", /Ausgabe/], ["R-138", /Gesprächsfaden/], ["R-154", /Sauberer Verlauf/],
  ]) assert.match(zeile(id), wort, id);

  const planung = frameworkDocFuerPlanung();
  assert.ok(!planung.includes("### 0.8 "), "0.8 gehoert nicht in den Auftrag der Planung");
  assert.ok(planung.includes("### 0.7 ") && planung.includes("## 1. Kern-Periodisierungsmodell"), "der Schnitt nimmt zu viel mit");
  assert.ok(planung.includes("| R-81 |"), "die Zeile vor dem Schnitt fehlt");
  // Was der Planer zum Test und zur Rueckkehr braucht, steht im Abschnitt selbst.
  assert.ok(planung.includes("**Schwellentempo = Testtempo ÷ 0,95**"), "3.2 ohne die Korrektur vom 22.12.2026");
  assert.ok(planung.includes("**Krankheit als Zustand (R-122, 22.12.2026):**"), "11.2 ohne den Zustand");
});

test("Fynns Entscheide vom 26.12.2026 stehen im Register und im Auftrag der Planung", () => {
  const zeile = (id) => zeilenVon(frameworkSection(0)?.inhalt ?? "").find((z) => z.startsWith(`| ${id} |`)) ?? "";
  assert.match(zeile("R-111"), /mit höchstens einem Tag dazwischen nur vor dem ersten/);
  assert.match(zeile("R-156"), /Zählt nicht zum Trainingsumfang/);
  assert.match(zeile("R-157"), /Mindestens zwei Krafteinheiten pro Woche/);
  const planung = frameworkDocFuerPlanung();
  assert.ok(planung.includes("| R-156 |") && planung.includes("**Tage auf der Piste zählen nicht zum Umfang (R-156"), "der Planer liest die Regel zu Skitagen nicht");
  assert.ok(planung.includes("**Mindestens zwei Krafteinheiten pro Woche (R-157"), "der Planer liest die Kraft bei Fitness nicht");
});

test("Fynns Entscheid zu Golf vom 30.12.2026 steht im Register und im Auftrag der Planung", () => {
  const zeile = (id) => zeilenVon(frameworkSection(0)?.inhalt ?? "").find((z) => z.startsWith(`| ${id} |`)) ?? "";
  assert.match(zeile("R-161"), /Gilt wie ein Spaziergang:\*\* Last 0, und sie zählt nicht zum Trainingsumfang/);
  assert.match(zeile("R-106"), /Spaziergänge und Golf \(R-161\) Last 0/, "zwei Zeilen mit verschiedener Last");
  const planung = frameworkDocFuerPlanung();
  assert.ok(planung.includes("| R-161 |") && planung.includes("**Golf gilt wie ein Spaziergang (R-161"), "der Planer liest die Regel nicht");
});

test("Fynns Ergaenzung zur 10-%-Regel vom 28.12.2026 steht im Register und im Auftrag der Planung", () => {
  const zeile = (id) => zeilenVon(frameworkSection(0)?.inhalt ?? "").find((z) => z.startsWith(`| ${id} |`)) ?? "";
  assert.match(zeile("R-160"), /Schnitt der letzten normalen Wochen \(mindestens drei\), nie die letzte allein/);
  assert.match(zeile("R-105"), /Schnitt der letzten normalen Wochen \(R-160\)/, "zwei Zeilen mit verschiedenem Bezug");
  assert.match(zeile("R-07"), /zwei Stufen aus R-160/);
  const planung = frameworkDocFuerPlanung();
  assert.ok(planung.includes("| R-160 |") && planung.includes("**Bezug für die 10 % (R-160") && planung.includes("**Umfang nach einer Krankheit unter 14 Tagen (R-160"), "der Planer liest die Regel nicht");
  // Umplanung und fehlendes Geraet setzt der Code durch: Register ja, Auftrag nein.
  assert.match(zeile("R-158"), /Umplanung statt Neuaufbau/);
  assert.match(zeile("R-159"), /Feste Regel mit Ende/);
  assert.ok(!planung.includes("| R-158 |") && !planung.includes("| R-159 |"));
});

test("Fynns Entscheid zum Umfang nach einer Verletzung vom 31.12.2026 steht im Register und im Auftrag der Planung", () => {
  const zeile = (id) => zeilenVon(frameworkSection(0)?.inhalt ?? "").find((z) => z.startsWith(`| ${id} |`)) ?? "";
  assert.match(zeile("R-162"), /Start bei rund 60 % des Umfangs vor der Verletzung/);
  assert.match(zeile("R-162"), /ihre eigene Wochengrenze/);
  for (const id of ["R-07", "R-105", "R-128"]) assert.match(zeile(id), /der Weg zurück(?: aus R-162|,? \(?R-162\)?)/, `${id}: zwei Zeilen mit verschiedenem Bezug`);
  const planung = frameworkDocFuerPlanung();
  assert.ok(planung.includes("| R-162 |") && planung.includes("**Umfang nach einer Verletzung (R-162"), "der Planer liest die Regel nicht");
  assert.ok(planung.includes("**Nach einer Verletzung bleiben die Entlastungswochen (R-162"), "daneben steht, dass der 3:1-Zyklus pausiert");
});

test("die neuen MX-Abschnitte 16.4.5 bis 16.4.9 stehen im Dokument", () => {
  const sechzehn = frameworkSection(16)?.inhalt ?? "";
  for (const nr of ["16.4.5", "16.4.6", "16.4.7", "16.4.8", "16.4.9"]) {
    assert.ok(sechzehn.includes("### " + nr), `Abschnitt ${nr} fehlt`);
  }
  // Die Bibliothek traegt zwoelf Bausteine — sie ist die Grundlage von R-54.
  for (let i = 1; i <= 12; i++) {
    const id = "MX" + String(i).padStart(2, "0");
    assert.ok(tabellenZeile(sechzehn, id), `${id} fehlt als Zeile in der Trainingsbibliothek`);
  }
});

test("die Kraft-Abschnitte 8.5 bis 8.7 stehen im Dokument (R-66 bis R-68)", () => {
  const acht = frameworkSection(8)?.inhalt ?? "";
  for (const nr of ["8.5", "8.6", "8.7"]) {
    assert.ok(acht.includes("### " + nr), `Abschnitt ${nr} fehlt`);
  }
  // Die vier Phasen der Kraft-Saisonperiodisierung sind die Grundlage von R-66;
  // die drei Plyometrie-Stufen die von R-67. Nordic Hamstring Curls tragen R-68.
  for (const wort of ["In-Season-Erhalt", "Anatomische Anpassung", "Stufe 3", "Nordic Hamstring"]) {
    assert.ok(acht.includes(wort), `${wort} fehlt in Abschnitt 8`);
  }
});

test("die Hyrox-Abschnitte 16.5.1 bis 16.5.5 und 16.6 stehen im Dokument (R-60 bis R-65)", () => {
  const sechzehn = frameworkSection(16)?.inhalt ?? "";
  for (const nr of ["16.5.1", "16.5.2", "16.5.3", "16.5.4", "16.5.5"]) {
    assert.ok(sechzehn.includes("#### " + nr), `Abschnitt ${nr} fehlt`);
  }
  assert.ok(sechzehn.includes("### 16.6"), "Abschnitt 16.6 fehlt");
  // Die Sportart-Tabelle aus 16.6 — jede Zeile ist eine Entscheidung darueber,
  // ob die Segment-Diagnostik fuer die Sportart gilt.
  for (const sport of ["Hyrox", "Triathlon", "MX", "Laufen (Straße)", "Fußball / Ski"]) {
    assert.ok(tabellenZeile(sechzehn, sport), `${sport} fehlt als Zeile in der 16.6-Tabelle`);
  }
});

test("Abschnitt 5.8 traegt die subjektiven Kurzabfragen (R-59)", () => {
  const fuenf = frameworkSection(5)?.inhalt ?? "";
  assert.ok(fuenf.includes("### 5.8"), "5.8 fehlt");
  for (const wort of ["Müdigkeit", "Muskelkater", "Motivation"]) {
    assert.ok(fuenf.includes(wort), `${wort} fehlt in 5.8`);
  }
});

test("Abschnitt 19 (Gelaende) und 5.4.1 stehen im Dokument (R-69 bis R-81)", () => {
  const neunzehn = frameworkSection(19)?.inhalt ?? "";
  assert.ok(neunzehn.length > 20_000, `Abschnitt 19 fehlt oder ist abgeschnitten (${neunzehn.length} Zeichen)`);
  for (let i = 1; i <= 12; i++) {
    assert.ok(neunzehn.includes(`### 19.${i} `), `Abschnitt 19.${i} fehlt`);
  }
  // Je Regel ihre tragende Zahl — ein Import, der Formeln verschluckt, soll auffallen.
  for (const [regel, wort] of [
    ["R-69", "1.10 × grösster Aufstieg einer Einheit der letzten 30 Tage, dieser + 150 Hm"],
    ["R-72", "max(1.10 × grösste Abfahrt der letzten 30 Tage, diese + 100 m)"],
    ["R-73", "10–28 Tage vor dem Rennen, am besten 14–21"],
    ["R-74", "höchstens 200 m auseinander"],
    ["R-80", "unter 10 Hm/km"],
  ]) {
    assert.ok(neunzehn.includes(`**${regel} `), `${regel} fehlt als Regelkopf in Abschnitt 19`);
    assert.ok(neunzehn.includes(wort), `${regel}: "${wort}" fehlt`);
  }
  const fuenf = frameworkSection(5)?.inhalt ?? "";
  assert.ok(fuenf.includes("### 5.4.1"), "5.4.1 (R-81) fehlt");
  assert.ok(fuenf.includes("Kein Lauf über 1.10 × dem längsten der letzten 30 Tage"), "R-81 ohne Zahl");
  assert.ok(fuenf.includes("oder eine Einheiten-Spitze in den letzten 7 Tagen (5.4.1)"), "5.4 Kriterium 1 ohne Einheiten-Spitze");
});

test("Update vom 24.10.2026: 1.3, 4.2 und 16.4.10 stehen im Dokument (R-82 bis R-84)", () => {
  const eins = frameworkSection(1)?.inhalt ?? "";
  const vier = frameworkSection(4)?.inhalt ?? "";
  const sechzehn = frameworkSection(16)?.inhalt ?? "";
  assert.ok(eins.includes("### 1.3 Masters-Modifier"), "1.3 fehlt");
  assert.ok(vier.includes("### 4.2 Session-Varianten-Bibliothek"), "4.2 fehlt");
  assert.ok(sechzehn.includes("### 16.4.10 Arm-Pump-Prävention"), "16.4.10 fehlt");
  // Die Bibliothek aus 4.2: fuenf LIT-Varianten, vier VO2max-Varianten.
  for (const v of ["V1 Klassisch gleichmäßig", "V2 Kadenz-Blöcke (2.1)", "V3 Neuromuskulärer Abschluss", "V4 Fahrtspiel im Z2-Deckel", "V5 Negative Split"]) {
    assert.ok(tabellenZeile(vier, v), `${v} fehlt als Zeile in 4.2`);
  }
  for (const v of ["(a) Klassisch", "(b) Rønnestad-Kurzintervalle", "(c) Bossi-Variation", "(d) Hügelwiederholungen"]) {
    assert.ok(tabellenZeile(vier, v), `${v} fehlt als Zeile in 4.2`);
  }
  // Das Protokoll aus 16.4.10: vier Bausteine.
  for (const b of ["Isometrische Haltekraft", "Exzentrische Unterarm-Arbeit", "Griff-Kraftausdauer", "Schultergürtel-Stabilität"]) {
    assert.ok(tabellenZeile(sechzehn, b), `${b} fehlt als Zeile in 16.4.10`);
  }
  // Der Entscheid zur Blockwoche gehoert ins Dokument — der Planer liest den
  // Abschnitt im Volltext, und ohne die Auslegung stuende dort der Widerspruch.
  assert.ok(eins.includes("**Auslegung im Repo (Entscheid vom 24.10.2026):**"), "die Auslegung zu R-83 fehlt in 1.3");
});

test("die Gelaende-Nummern R-69 bis R-71 behalten ihre Bedeutung (Update vom 24.10.2026)", () => {
  // Das Update kam mit R-69/R-70/R-71 fuer Arm-Pump, Masters und
  // Session-Varianten. Hier tragen diese Nummern seit dem 24.09.2026 die
  // Gelaende-Regeln — im Code, in den Tests und in gespeicherten
  // Coach-Nachrichten. Ein Import, der die Nummern des Updates uebernimmt,
  // gaebe einer Nummer zwei Bedeutungen. Dieser Test faellt dann.
  const register = frameworkSection(0)?.inhalt ?? "";
  const zeile = (id) => zeilenVon(register).find((z) => z.startsWith(`| ${id} |`)) ?? "";
  assert.match(zeile("R-69"), /Höhenmetern/, "R-69 ist die Gelaende-Spitze bergauf");
  assert.match(zeile("R-70"), /Flachland-Modus/, "R-70 ist der Flachland-Modus");
  assert.match(zeile("R-71"), /renntypischen Gelände/, "R-71 ist die spezifische Vorbereitung im Gelaende");
  assert.match(zeile("R-82"), /Arm-Pump-Präventionsprotokoll/, "R-82 ist das Arm-Pump-Protokoll");
  assert.match(zeile("R-83"), /Masters/, "R-83 ist der Masters-Modifier");
  assert.match(zeile("R-84"), /Session-Bibliothek \(4\.2\)/, "R-84 sind die Session-Varianten");
  // Die neuen Abschnitte verweisen auf die neuen Nummern, nie auf die des Updates.
  const eins = frameworkSection(1)?.inhalt ?? "";
  const vier = frameworkSection(4)?.inhalt ?? "";
  const masters = eins.slice(eins.indexOf("### 1.3"));
  const varianten = vier.slice(vier.indexOf("### 4.2"), vier.indexOf("### Radsport"));
  assert.ok(masters.length > 500 && varianten.length > 500, "Abschnitte nicht gefunden — sonst prueft der Rest nichts");
  assert.ok(masters.includes("Engine-Regel R-83") && !/R-7[01]\b/.test(masters), "1.3 nennt R-70/R-71 statt R-83");
  assert.ok(varianten.includes("Engine-Regeln (R-84)") && varianten.includes("aus R-83") && !/R-7[01]\b/.test(varianten), "4.2 nennt R-70/R-71 statt R-83/R-84");
  const quellen = frameworkSection(18)?.inhalt ?? "";
  assert.ok(quellen.includes("(stützt 1.3/R-83)") && quellen.includes("4.2/R-84"), "die neuen Quellen verweisen nicht auf R-83/R-84");
});

test("Update vom 11.11.2026: 11.4, 16.4.11, 1.1, 1.3 und 4.2 stehen im Dokument (R-85, R-86)", () => {
  const register = frameworkSection(0)?.inhalt ?? "";
  const zeile = (id) => zeilenVon(register).find((z) => z.startsWith(`| ${id} |`)) ?? "";
  // Seine R-72 und R-73 tragen hier Gelaende-Regeln (Abstieg, Taper vor Bergrennen) —
  // die neuen Regeln heissen R-85 und R-86. Eine vergebene Nummer aendert nie ihre Bedeutung.
  assert.match(zeile("R-72"), /Abfahrt/, "R-72 ist die Gelaende-Spitze bergab");
  assert.match(zeile("R-73"), /Rennen/, "R-73 bleibt die Gelaende-Regel vor dem Rennen");
  assert.match(zeile("R-85"), /Rennserie/, "R-85 ist der Rennserien-Mikrozyklus");
  assert.match(zeile("R-86"), /Exit-Kriterien/, "R-86 ist die Fundamentphase mit Ende");
  assert.match(zeile("R-86"), /12 Wochen ohne einen Z4\/Z5-Reiz/, "R-86 traegt den Waechter");
  assert.match(zeile("R-39"), /4 Wochen bei schneller Progression/, "R-39 traegt die adaptive Testkadenz");
  assert.match(zeile("R-83"), /phasenabhängig/, "R-83 traegt den VO2max-Entwicklungsblock");
  assert.match(zeile("R-83"), /Proteinempfehlungen fix am oberen Ende/, "R-83 traegt Punkt 4 (Protein)");
  assert.match(zeile("R-83"), /gilt ausserhalb der Blockwoche, Auslegung in 1\.3/, "der lokale Zusatz zu R-83 Punkt 2 bleibt");

  const eins = frameworkSection(1)?.inhalt ?? "";
  const vier = frameworkSection(4)?.inhalt ?? "";
  const elf = frameworkSection(11)?.inhalt ?? "";
  const sechzehn = frameworkSection(16)?.inhalt ?? "";
  const quellen = frameworkSection(18)?.inhalt ?? "";
  assert.ok(eins.includes("**Messhinweis (verhindert Fehlinterpretation von Zonen-Reports):**"), "1.1 ohne Messhinweis");
  assert.ok(eins.includes("**Vier konkrete Anpassungen (Engine-Regel R-83):**"), "1.3 hat nicht vier Punkte");
  assert.ok(eins.includes("4. **Protein ans obere Ende (anabole Resistenz):**"), "1.3 Punkt 4 fehlt");
  assert.ok(eins.includes("**Auslegung im Repo (Entscheid vom 24.10.2026):**"), "die lokale Auslegung in 1.3 ist weg");
  assert.ok(vier.includes("4. **Mindestdosis pro Qualitätsreiz"), "4.2 Punkt 4 fehlt");
  assert.ok(elf.includes("### 11.4 Langer Wiedereinstieg & Einsteiger"), "11.4 fehlt");
  assert.ok(elf.includes("**Fundament-Fallen-Guard (R-86):**"), "11.4 nennt den Waechter nicht als R-86");
  assert.ok(sechzehn.includes("### 16.4.11 Elite-Praxisprofil MX/SX"), "16.4.11 fehlt");
  // Im uebernommenen Text stehen nur die Repo-Nummern.
  const elfVier = elf.slice(elf.indexOf("### 11.4"));
  const serie = sechzehn.slice(sechzehn.indexOf("### 16.4.11"), sechzehn.indexOf("### 16.5 "));
  assert.ok(elfVier.length > 500 && serie.length > 500, "Abschnitte nicht gefunden");
  assert.ok(!/R-7[0-3]\b/.test(elfVier), "11.4 nennt seine Nummern statt R-83/R-86");
  assert.ok(!/R-(69|7[0-3])\b/.test(serie), "16.4.11 nennt seine Nummern statt R-82/R-83");
  // Die neuen Quellen, und der Hinweis zu Mujika & Padilla (am Abstract geprueft).
  for (const q of ["Moore, D.R. et al. (2015", "Breen, L. & Phillips, S.M. (2011", "Hickson, R.C. et al. (1981/1982/1985", "Mujika, I. & Padilla, S. (2000", "Racer X (2018). Open Mic: Gareth Swanepoel"]) {
    assert.ok(quellen.includes(q), `Quelle fehlt: ${q}`);
  }
  assert.ok(quellen.includes("11.4/R-86") && !quellen.includes("11.4/R-73"), "die Quelle zu 11.4 verweist nicht auf R-86");
  assert.ok(quellen.includes("Quellenhinweis 11.11.2026"), "der Hinweis zu Mujika & Padilla fehlt");
});

test("der Planer bekommt Abschnitt 19 ohne dessen Quellenliste — und sonst das ganze Dokument", () => {
  const voll = fullFrameworkDoc();
  const planung = frameworkDocFuerPlanung();
  const kopf = "**Gelände: Höhenmeter, Bergab, Bergauf (stützt Abschnitt 19";
  assert.ok(voll.includes(kopf), "die Quellenliste steht im Dokument (sonst prueft dieser Test nichts)");
  assert.ok(!planung.includes(kopf), "die Quellenliste steht noch im Planer-Dokument");
  assert.ok(voll.includes("DOI 10.1136/bjsports-2024-109380"), "Frandsen 2025 steht in der Liste");
  assert.ok(!planung.includes("DOI 10.1136/bjsports-2024-109380"), "ein Eintrag der Liste blieb stehen");
  // Alles andere bleibt: die Regeln samt Kurzbeleg, die uebrige Quellenbasis, der Hinweis danach.
  assert.ok(planung.includes("## 19. Gelände"), "Abschnitt 19 fehlt dem Planer");
  assert.ok(planung.includes("(Frandsen et al. 2025)"), "der Kurzbeleg im Regeltext fehlt");
  assert.ok(planung.includes("**Athletik/Krafttraining (stützt 8.5–8.7):**"), "die uebrige Quellenbasis fehlt");
  assert.ok(planung.includes("**Hinweis für App-Content:**"), "der Hinweis nach der Liste fehlt");
  // Seit dem 23.12.2026 fehlt ausserdem das Register 0.8 (setzt der Code durch) — genau dieser Block.
  const von = voll.indexOf("\n### 0.8 ");
  const register08 = voll.slice(von, voll.indexOf("\n---\n", von));
  assert.ok(register08.split("\n").filter((z) => z.startsWith("| R-")).length >= 35, "0.8 nicht gefunden");
  const weg = voll.length - planung.length - register08.length;
  assert.ok(weg > 8_000 && weg < 15_000, `entfernt: ${weg} Zeichen — mehr als die Liste oder fast nichts`);
  // Und der Planer liest genau diese Fassung.
  const phasePlan = readFileSync(new URL("../lib/phasePlan.ts", import.meta.url), "utf8");
  assert.match(phasePlan, /<trainingswissenschaft>\n\$\{frameworkDocFuerPlanung\(auswahl\)\}\n<\/trainingswissenschaft>/);
});

test("die Struktur des Hauptdokuments bleibt vollstaendig", () => {
  const s = frameworkSections();
  const nummern = s.map((x) => x.nummer);
  // Lueckenlos 0..19 — faengt den Export-Defekt, bei dem "## 6." verschwand
  // (viermal aufgetreten: Session 43, 47, Import vom 11.09.2026 und 14.09.2026).
  // 19 (Gelaende) kam am 24.09.2026 dazu, bewusst NACH der Quellenbasis 18:
  // eine Umnummerierung haette jede Verweisung auf "Quellen in 18" verschoben.
  assert.deepEqual(nummern, [...Array(20).keys()]);
});

test("Die Regeln des Deltas vom 14.11.2026 tragen ihre Bedeutung (R-87 bis R-111, Versatz 13)", () => {
  // Fynns R-74 bis R-98 heissen hier R-87 bis R-111. Seit dem 17.11.2026 stehen sie im Register.
  // Gerade deshalb gilt die Bedeutung: in SEINER Zaehlung ist R-87 der Kraft-Abstand, hier das
  // Grundmodell — am 16.11.2026 standen sieben Kommentare mit seinen Nummern im Code.
  const zeile = (id) => zeilenVon(frameworkSection(0)?.inhalt ?? "").find((z) => z.startsWith(`| ${id} |`)) ?? "";
  const bedeutung = {
    "R-87": /Grundmodell nach Sportart/,
    "R-88": /Reiz-Mindestkatalog nach Wochenstunden/,
    "R-89": /VO2max-Erhalt universell/,
    "R-90": /Einheitenfamilien/,
    "R-91": /Fortschrittspfad/,
    "R-92": /Test ohne Zielvorgabe/,
    "R-93": /Schmerz-Monitoring/,
    "R-94": /Deduplizierung/,
    "R-95": /Steuergrössen neben dem Level/,
    "R-96": /Single Source of Truth/,
    "R-97": /Progression innerhalb der Reizart/,
    "R-98": /Plausibilitätsbänder/,
    "R-99": /Nebensportart zählt mit/,
    "R-100": /Abstand Kraft → Schlüsseleinheit/,
    "R-101": /Sportwechsel nie still/,
    "R-102": /Abstand geht vor Anzahl/,
    "R-103": /Ziel und Kennzahl in der Hauptsportart/,
    "R-104": /Guard bei tiefer Grundlast/,
    "R-105": /Wochenvolumen aus dem Ist/,
    "R-106": /Lastmethode je Typ/,
    "R-107": /Warnsymptome vor Trainingslogik/,
    "R-108": /Pflichttermin als eigener Typ/,
    "R-109": /Reize nach Fahrtagen/,
    "R-110": /Limiter-Gespräch/,
    "R-111": /Plan B je Fahrtag/,
  };
  for (const [id, re] of Object.entries(bedeutung)) assert.match(zeile(id), re, id);
});

test("Eine Regelnummer, die das Register nicht fuehrt, nennt der Code nicht (Framework-Delta vom 14.11.2026)", () => {
  // Die Kennung ganz, auch dreistellig.
  const imRegister = new Set(zeilenVon(frameworkSection(0)?.inhalt ?? "").filter((z) => z.startsWith("| R-")).map((z) => z.slice(2).split(" ")[0]));
  assert.ok(imRegister.has("R-86") && imRegister.has("R-01"), "das Register wird gelesen");
  const wurzel = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const dateien = [];
  const sammle = (ordner) => {
    for (const e of readdirSync(join(wurzel, ordner), { withFileTypes: true })) {
      const pfad = join(ordner, e.name);
      if (e.isDirectory()) sammle(pfad);
      else if (/\.(ts|tsx)$/.test(e.name)) dateien.push(pfad);
    }
  };
  for (const ordner of ["lib", "app", "components"]) sammle(ordner);
  const funde = [];
  for (const datei of dateien) {
    const text = readFileSync(join(wurzel, datei), "utf8");
    for (const m of text.matchAll(/R-(8[7-9]|9\d|10\d|11[01])(?!\d)/g)) {
      if (!imRegister.has(`R-${m[1]}`)) funde.push(`${datei}: R-${m[1]}`);
    }
  }
  assert.deepEqual(funde, []);
});
