// Die Trainingsgrundlagen sind intern (13.10.2026): kein /framework mehr,
// keine Regel- oder Abschnittsnummer und kein "Referenzdokument" in dem, was
// ein Athlet liest — weder auf den Seiten noch in Texten des Modells.
//
// Die Faelle unten sind echte Saetze aus der Produktion vom 13.10. (Coach-
// Nachrichten und Planeinheiten, nur lesend geholt). Die Werte-Faelle sind
// die, an denen eine erste Fassung des Filters gescheitert ist: sie hielt
// "HRV (50.2)" fuer Abschnitt 50.2 und loeschte den Messwert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  enthaeltDokumentVerweis,
  INTERNE_GRUNDLAGEN_KURZ,
  INTERNE_GRUNDLAGEN_REGEL,
  ohneDokumentVerweise,
  verweisFilter,
} from "../lib/internesWissen.ts";
import { coachSystemBlocks } from "../lib/coach.ts";
import { planSystemRahmen } from "../lib/phasePlan.ts";
import { executeFrameworkTool, FRAMEWORK_TOOL } from "../lib/frameworkTool.ts";
import { telegramFassung } from "../lib/telegramTasten.ts";
import { whatsappFassung } from "../lib/whatsappFassung.ts";

const WEB = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");

// ── Der Filter an echten Saetzen ──────────────────────────────────────────

const FAELLE = [
  ["Warum Mikrointervalle: der Reiz rotiert (R-52) — nächste Schwellenwoche ist Bakken-Style.", "Warum Mikrointervalle: der Reiz rotiert — nächste Schwellenwoche ist Bakken-Style."],
  ["Carb-Loading beginnt morgen (R-13: 8-12 g/kg über 36-48 h).", "Carb-Loading beginnt morgen (8-12 g/kg über 36-48 h)."],
  ["16 km bleiben klar unter deiner R-81-Grenze von 37.4 km.", "16 km bleiben klar unter deiner Grenze von 37.4 km."],
  ["Bleibt unter deinem 30-Tage-Maximum (85 Min am 19.09., R-81): 5 Min sehr locker.", "Bleibt unter deinem 30-Tage-Maximum (85 Min am 19.09.): 5 Min sehr locker."],
  ["Das Framework sagt (Abschnitt 4.1): bei Hybrid zählt der dominante Reiz.", "Die Trainingslehre sagt: bei Hybrid zählt der dominante Reiz."],
  ["Mit deinen Antworten baue ich den Plan konsistent zum Framework, nicht zu meinen Annahmen.", "Mit deinen Antworten baue ich den Plan konsistent zur Trainingslehre, nicht zu meinen Annahmen."],
  ["**Kontingent:** Gemäß Abschnitt 4.1 gilt das Gesamt-Kontingent über alle Disziplinen.", "**Kontingent:** Nach sportwissenschaftlichem Stand gilt das Gesamt-Kontingent über alle Disziplinen."],
  ["Ich habe die Framework-Abschnitte 1, 4, 5 und 7 nachgeschlagen.", "Ich habe die Grundsätze nachgeschlagen."],
  ["Wiedereinstiegs-Gate R-07 betrifft nur Intensitätseinheiten.", "Wiedereinstiegs-Gate betrifft nur Intensitätseinheiten."],
  ["Mediane Longruns 65-75 Min — sauber unter der Einheiten-Spitzenregel R-81.", "Mediane Longruns 65-75 Min — sauber unter der Einheiten-Spitzenregel."],
  ["Format nach R-52-Rotation: längere Sub-Schwellen-Intervalle.", "Format nach Rotation: längere Sub-Schwellen-Intervalle."],
  ["Fueling (Abschnitt 13.4): ab 45–60 Min KH-Zufuhr starten.", "Fueling: ab 45–60 Min KH-Zufuhr starten."],
  ["Ich hätte mit `consult_framework` Abschnitt 14 (Hydration) nachschlagen sollen.", "Ich hätte mit meinen Grundlagen (Hydration) nachschlagen sollen."],
  ["Gelände-Deckel: R-81 erlaubt maximal 22 km, R-69a: höchstens 470 Hm bergauf, R-72c: Abfahrt am Stück unter 422 m.", "Gelände-Deckel: erlaubt maximal 22 km, höchstens 470 Hm bergauf, Abfahrt am Stück unter 422 m."],
  ["Die 7h sind eine Norm aus dem Referenzdokument, kein Naturgesetz.", "Die 7h sind eine Norm aus der Trainingslehre, kein Naturgesetz."],
  ["Kraft 45 Min, 2x/Woche-Struktur (R-66): (1) Plyometrie Stufe 1.", "Kraft 45 Min, 2x/Woche-Struktur: (1) Plyometrie Stufe 1."],
  ["- R-61: die Ankereinheit bleibt.\n- Rest locker.", "- die Ankereinheit bleibt.\n- Rest locker."],
];

test("der Filter nimmt Nummern und Dokument aus echten Saetzen", async (t) => {
  for (const [vorher, nachher] of FAELLE) {
    await t.test(vorher.slice(0, 60), () => {
      assert.ok(enthaeltDokumentVerweis(vorher), "der Fall muss einen Verweis enthalten, sonst prueft er nichts");
      const raus = ohneDokumentVerweise(vorher);
      assert.equal(raus, nachher);
      assert.equal(enthaeltDokumentVerweis(raus), false, `Rest: ${raus}`);
      assert.equal(ohneDokumentVerweise(raus), raus, "zweimal filtern aendert nichts mehr");
    });
  }
});

test("Messwerte, Daten und Streckenabschnitte bleiben stehen — byte-gleich", () => {
  for (const text of [
    "Interessant dabei: Dein Ruhepuls (46) und die HRV (50.2) sind heute Morgen angekommen.",
    "Die Nacht auf heute: 6:43 h Schlaf (6.72), Ruhepuls 58.",
    "Drei Nächte unter 7 h (6.6/6.2/6.1) — Schlaf ist dein bester Zusatz.",
    "Intervalle (4.5–5 km) am Sa (19.09), Gewicht (71.4).",
    "Ein ebener Abschnitt von 1.5–2 km reicht, Pacing je Abschnitt, der Tag in vier Abschnitten.",
    "Im Abschnitt 2 der Strecke steigt es an.",
    "Nach dem Swiss-US Data Privacy Framework, soweit zertifiziert.",
    "Kein Verweis hier,  doppelte  Leerzeichen bleiben\n\n  eingerueckt.",
  ]) {
    assert.equal(ohneDokumentVerweise(text), text, text);
  }
});

test("steht ein Verweis daneben, bleiben die Messwerte trotzdem stehen", () => {
  // Der Fall, den die Saetze oben nicht unterscheiden koennen: ohne Verweis
  // steigt der Filter vorher aus. Mit Verweis im selben Satz entscheidet die
  // Klammer-Regel — und die darf eine nackte Zahl im Modelltext nie nehmen.
  assert.equal(
    ohneDokumentVerweise("Der Reiz rotiert (R-52), die HRV (50.2) und der Schlaf (6.72) passen."),
    "Der Reiz rotiert, die HRV (50.2) und der Schlaf (6.72) passen.",
  );
  assert.equal(
    ohneDokumentVerweise("Drei Nächte unter 7 h (6.6, 6.2, 6.1) — Entlastungswoche (R-05)."),
    "Drei Nächte unter 7 h (6.6, 6.2, 6.1) — Entlastungswoche.",
  );
});

test("Texte aus unserem Code: dort ist eine nackte Zahl in Klammern ein Abschnitt", () => {
  const code = { nackteAbschnitte: true };
  assert.equal(
    ohneDokumentVerweise("Plyometrie Stufe 3, erlaubt ist hoechstens Stufe 2 (R-67, 8.6 — erst nach vier Wochen).", code),
    "Plyometrie Stufe 3, erlaubt ist hoechstens Stufe 2 (erst nach vier Wochen).",
  );
  assert.equal(
    ohneDokumentVerweise("Der Kraft-Slot ist Standard (8.2) und der staerkste Verletzungsschutz (R-68) — passt es so.", code),
    "Der Kraft-Slot ist Standard und der staerkste Verletzungsschutz — passt es so.",
  );
  assert.equal(ohneDokumentVerweise("Technik oder locker (R-61, 16.5.2). Weiter.", code), "Technik oder locker. Weiter.");
  // Ohne die Option bleibt die nackte Zahl — im Modelltext kann sie ein Messwert sein.
  assert.equal(ohneDokumentVerweise("Der Kraft-Slot ist Standard (8.2).", {}), "Der Kraft-Slot ist Standard (8.2).");
});

test("der Stromfilter liefert stueckweise dasselbe wie am Stueck — und nie einen halben Verweis", () => {
  const texte = [...FAELLE.map(([v]) => v), "Lauf locker. Danach Kraft (R-68, Abschnitt 8.7): Nordic Curls 2×6, dann (R-52) fertig."];
  for (const text of texte) {
    for (const groesse of [1, 2, 3, 5, 8, 13]) {
      const f = verweisFilter();
      let raus = "";
      for (let i = 0; i < text.length; i += groesse) {
        raus += f.schreib(text.slice(i, i + groesse));
        assert.equal(enthaeltDokumentVerweis(raus), false, `Zwischenstand mit Verweis (${groesse}): ${raus}`);
        assert.doesNotMatch(raus, /R-\d?$|RF-\d?$|\(R?F?-?$/, `halber Verweis am Ende (${groesse}): ${raus}`);
      }
      raus += f.ende();
      assert.equal(raus, ohneDokumentVerweise(text), `Stueckgroesse ${groesse}`);
    }
  }
});

test("nach einem Neustart beginnt der Stromfilter leer", () => {
  const f = verweisFilter();
  f.schreib("Erster Anlauf, rotiert (R-5");
  f.neustart();
  const raus = f.schreib("Neu: rotiert (R-52) bewusst.") + f.ende();
  assert.equal(raus, "Neu: rotiert bewusst.");
});

// ── Die Ausgaenge ─────────────────────────────────────────────────────────

test("Telegram und WhatsApp verschicken keinen Verweis", () => {
  const roh = "Heute Schwelle, Format nach R-52-Rotation (Abschnitt 4.1).\n[[antworten: Passt | Lieber locker]]";
  const tg = telegramFassung(roh, "https://app.sniixx.com");
  assert.equal(enthaeltDokumentVerweis(tg.text), false, tg.text);
  assert.match(tg.text, /Heute Schwelle, Format nach Rotation\./);
  const wa = whatsappFassung(roh, "https://app.sniixx.com");
  const waText = wa.stuecke.join("\n");
  assert.equal(enthaeltDokumentVerweis(waText), false, waText);
  assert.match(waText, /Format nach Rotation\./);
});

test("der Web-Chat gibt keinen Modelltext ungefiltert in den Strom", () => {
  // Gespeichert wird ueber addCoachMessage (Fluss-Test), gestreamt hier — und
  // was gestreamt ist, laesst sich nicht zuruecknehmen.
  const route = readFileSync(path.join(WEB, "app/api/coach/route.ts"), "utf8");
  assert.doesNotMatch(route, /encoder\.encode\(delta\)/, "ein Stueck Modelltext geht roh hinaus");
  assert.doesNotMatch(route, /encoder\.encode\(rundenText\)/, "der Rundentext geht roh hinaus");
  // Seit dem 23.12.2026 ueber lib/ausgabeFilter.ts: derselbe Filter, dazu Namen aus dem Code.
  assert.match(route, /encoder\.encode\(fuerAthleten\(rundenText\)\)/);
  // Seit dem 25.12.2026 mit seinen Vorlieben fuer den Text (R-131): sonst stuende im Strom, was am Schluss fehlt.
  assert.equal((route.match(/= ausgabeStrom\(await vorliebenFilter\(/g) ?? []).length, 2, "Rueckfall und Abschluss brauchen je einen Stromfilter");
  assert.equal((route.match(/= ausgabeStrom\(/g) ?? []).length, 2, "ein Stromfilter ohne seine Vorlieben");
  assert.equal((route.match(/strom\.ende\(\)/g) ?? []).length, 2, "das Zurueckgehaltene muss am Ende hinaus");
});

// ── Die Prompts ───────────────────────────────────────────────────────────

test("der Coach bekommt die Regel in jedem Kanal — sie steht im gemeinsamen System-Block", () => {
  const [basis] = coachSystemBlocks("irgendein Kanal");
  assert.ok(basis.text.includes(INTERNE_GRUNDLAGEN_REGEL));
  assert.match(INTERNE_GRUNDLAGEN_REGEL, /keinen Wortlaut, keine Liste, keine Nummern/);
});

test("die Planung bekommt die Regel — Titel und Beschreibung liest der Athlet", () => {
  assert.ok(planSystemRahmen().includes(INTERNE_GRUNDLAGEN_KURZ));
});

for (const datei of ["lib/meal.ts", "lib/nutrition.ts", "lib/nutritionStore.ts"]) {
  test(`${datei} gibt die Regel neben der Grundlage mit`, () => {
    const s = readFileSync(path.join(WEB, datei), "utf8");
    assert.match(s, /INTERNE_GRUNDLAGEN_KURZ/);
  });
}

test("consult_framework markiert, was aus dem Dokument kommt, als intern", async () => {
  assert.match(FRAMEWORK_TOOL.description, /INTERN/);
  const abschnitt = await executeFrameworkTool("egal", { abschnitt: 7 });
  assert.ok(abschnitt.startsWith("[INTERN"), abschnitt.slice(0, 80));
  const regel = await executeFrameworkTool("egal", { regel: "R-14" });
  assert.ok(regel.startsWith("[INTERN"), regel.slice(0, 80));
});

// ── Waechter: was der Athlet auf den Seiten liest ─────────────────────────

test("/framework gibt es nicht mehr — und niemand verlinkt darauf", () => {
  assert.equal(existsSync(path.join(WEB, "app", "framework")), false, "app/framework ist zurueck");
  const config = readFileSync(path.join(WEB, "next.config.ts"), "utf8");
  assert.match(config, /source: "\/framework", destination: "\/"/, "ein alter Link soll aufs Dashboard fuehren");
});

/** Alle Quelltexte unter einem Ordner. */
function dateien(ordner) {
  const raus = [];
  for (const name of readdirSync(ordner)) {
    const voll = path.join(ordner, name);
    if (statSync(voll).isDirectory()) raus.push(...dateien(voll));
    else if (/\.(tsx?|md)$/.test(name)) raus.push(voll);
  }
  return raus;
}

/** Kommentare und Importzeilen raus — uebrig bleibt, was gerendert werden kann. */
function sichtbarerText(quelle) {
  return quelle
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/^import .*$/gm, "")
    .replace(/^\s*\} from ".*";$/gm, "");
}

const SICHTBARE_VERWEISE = [
  /Referenzdokument/,
  /Trainings-?[Ww]issenschafts?-?(Framework|Dokument)/,
  /Regelwerk/,
  /(?<![\w-])RF?-\d{2}[a-z]?(?![\w])/,
  /Abschnitt(e|s)? \d/,
  /\/framework\b/,
  /(?<!Data Privacy |@\/lib\/|\.\/|components\/)\bFramework\b/,
  /\(\d{1,2}\.[1-9]\d?(\.[1-9]\d?)?\)/,
  // "ein Richtwert aus 15.4", "Maximalkraft nach 8.1" (Rechner, bis 23.12.2026) — ohne Masse und Daten ("nach 2.5 Stunden", "nach 01.03.").
  /\b(aus|nach|laut|gemäss) \d{1,2}\.[1-9]\d?(\.[1-9]\d?)?(?![\d.]| ?(km|m|kg|g|l|ml|h|%|Std|Stunden?|Min|Minuten|Uhr|Punkte?)\b)/,
  // "Regeln, die du nachlesen kannst" stand bis zum 13.10. in Beschreibung, AGB und Impressum.
  /nachles|nachzules|zum Nachlesen/i,
  /(als|einem) Dokument (im Produkt|stehen)|das Dokument vorsieht/i,
  // "die Regeln, auf denen er steht" (Website, 13.10.). Ein breites "Dokument" geht hier nicht:
  // in der App ist es auch das, was der Athlet hochlaedt (Datenschutz, Einrichtung).
  /Regeln?, (auf|aus) (der|denen) (er|sie|es)\b/i,
];

test("keine Seite, keine Komponente und kein Inhalt der App nennt das Dokument", () => {
  const funde = [];
  for (const ordner of ["app", "components", "content"]) {
    for (const datei of dateien(path.join(WEB, ordner))) {
      const relativ = path.relative(WEB, datei).replace(/\\/g, "/");
      // Die Betreiber-Seiten sieht nur der Inhaber — dort darf die Technik stehen.
      if (relativ.startsWith("app/admin/") || relativ.startsWith("app/api/")) continue;
      const text = sichtbarerText(readFileSync(datei, "utf8"));
      for (const muster of SICHTBARE_VERWEISE) {
        const m = text.match(muster);
        if (m) funde.push(`${relativ}: ${m[0]} — …${text.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, " ")}…`);
      }
    }
  }
  assert.deepEqual(funde, []);
});
