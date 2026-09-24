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
    .map((z) => z.slice(2, 6));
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

test("das Regel-Register ist lueckenlos ab R-01", () => {
  const regeln = registerRegeln();
  assert.ok(regeln.length >= 52, `nur ${regeln.length} Regeln gefunden — Register kaputt?`);

  const nummern = new Set(regeln.map((r) => Number(r.slice(2))));
  const hoechste = Math.max(...nummern);

  const fehlend = [];
  for (let i = 1; i <= hoechste; i++) {
    if (!nummern.has(i)) fehlend.push("R-" + String(i).padStart(2, "0"));
  }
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
      for (const m of text.matchAll(/\bR-(\d\d)\b/g)) {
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
  const weg = voll.length - planung.length;
  assert.ok(weg > 8_000 && weg < 15_000, `entfernt: ${weg} Zeichen — mehr als die Liste oder fast nichts`);
  // Und der Planer liest genau diese Fassung.
  const phasePlan = readFileSync(new URL("../lib/phasePlan.ts", import.meta.url), "utf8");
  assert.match(phasePlan, /<trainingswissenschaft>\n\$\{frameworkDocFuerPlanung\(\)\}\n<\/trainingswissenschaft>/);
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
