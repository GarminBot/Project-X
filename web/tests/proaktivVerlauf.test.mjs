// Der Vorfall vom 16.09.2026: die automatischen Nachrichten kannten das
// laufende Gespraech nicht.
//
// Belegt in Produktion (coach_messages, Ortszeit):
//   10:33 Er: "Match war krass, 1:1 bis in die 75min dann bekamen wir das 1:2..."
//   10:35 Du: (lange Einordnung)
//   10:37 Er: "jetzt habe ich nur schwere beine sonst nichts"
//   10:37 Du: "Gut, dass nur noch schwere Beine da sind..."
//   10:50 Du: "Hi Fynn — hi, ich melde mich heute etwas spaeter, sorry dafuer.
//              ... Ruhepuls 56, 9 Schlaege ueber deiner Norm ... Beobachte das
//              ... Und kurz in Zahlen von 1 bis 5: Muedigkeit, Muskelkater ...?"
//
// Die 10:50-Zeile ist die Morgennachricht. Dreizehn Minuten nach dem Gespraech
// begruesste sie wie beim ersten Kontakt, nannte den erhoehten Ruhepuls
// raetselhaft (die Ursache — 90 Min Fussball mit RPE 9 — war gerade erzaehlt
// worden) und fragte erneut nach dem Befinden.
//
// URSACHE: der Morgengruss las den Verlauf mit .filter(m => m.role ===
// "assistant") — nur die EIGENEN Nachrichten. Die anderen drei proaktiven
// Pfade lasen gar keinen Verlauf. Der Chat sieht dagegen den vollen
// 4-Tage-Verlauf beider Rollen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  jungerVerlauf,
  renderProaktivVerlauf,
  PROAKTIV_VERLAUF_HINWEIS,
  PROAKTIV_VERLAUF_LADEN,
} from "../lib/proaktivVerlauf.ts";

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// Die echte Lage jenes Vormittags, in Zuercher Ortszeit.
const ZONE = "Europe/Zurich";
const z = (iso, role, content) => ({ role, content, createdAt: new Date(iso) });
const VORFALL = [
  z("2026-09-15T19:20:00Z", "assistant", "Fynn, Match vorbei — wie wars? Kurz zurueck: RPE 1-10 und wie fuehlen sich die Beine an."),
  z("2026-09-16T08:33:00Z", "user", "Match war krass, 1:1 bis in die 75min dann bekamen wir das 1:2, 1:3, 1:4. RPE war 9, am Schluss ging gar nichts mehr."),
  z("2026-09-16T08:35:00Z", "assistant", "Alter, 90 Min bei RPE 9 und dann so zu kollabieren — das war maximaler Einsatz."),
  z("2026-09-16T08:37:00Z", "user", "jetzt habe ich nur schwere beine sonst nichts"),
  z("2026-09-16T08:37:30Z", "assistant", "Gut, dass nur noch schwere Beine da sind — das ist der normale Erholungszustand nach so einem Match."),
];
const JETZT = new Date("2026-09-16T08:50:00Z"); // 10:50 Ortszeit

test("der gemeldete Fall: die Nachrichten des Athleten stehen im Block", () => {
  const block = renderProaktivVerlauf(jungerVerlauf(VORFALL, JETZT), ZONE, JETZT);
  // Genau das, was der alte assistant-Filter weggeworfen hat.
  assert.match(block, /RPE war 9/, "die Antwort auf die RPE-Frage fehlt");
  assert.match(block, /schwere beine/, "die Aussage zum Befinden fehlt");
  // Und die Uhrzeit, an der haengt, ob das "gerade eben" oder "gestern" war.
  assert.match(block, /\[10:37\] Er:/);
  assert.match(block, /\[10:33\] Er:/);
});

test("eigene Nachrichten bleiben drin (Wiederholungsschutz) und sind als solche erkennbar", () => {
  const block = renderProaktivVerlauf(jungerVerlauf(VORFALL, JETZT), ZONE, JETZT);
  assert.match(block, /\[10:35\] Du: Alter, 90 Min/);
  assert.ok(block.includes("bist du selbst"), "die Rollen sind nicht erklaert");
});

test("gestern wird als gestern beschriftet", () => {
  const block = renderProaktivVerlauf(jungerVerlauf(VORFALL, JETZT), ZONE, JETZT);
  assert.match(block, /\[gestern 21:20\] Du: Fynn, Match vorbei/);
});

test("aelter als das Fenster faellt raus, was davor liegt, bleibt (R-141, 24.12.2026)", () => {
  // Bis dahin galten 24 Stunden: wer sich vorgestern geaeussert hatte, war fuer jede automatische
  // Nachricht ein Unbekannter, obwohl der Chat es noch sah.
  const alt = [z("2026-09-12T08:00:00Z", "user", "das ist fuenf Tage her"), z("2026-09-14T08:00:00Z", "user", "das ist zwei Tage her"), ...VORFALL];
  const block = renderProaktivVerlauf(jungerVerlauf(alt, JETZT), ZONE, JETZT);
  assert.ok(!block.includes("fuenf Tage her"), `Fenster (${PROAKTIV_VERLAUF_LADEN.tage} Tage) greift nicht`);
  assert.match(block, /zwei Tage her/);
  assert.match(block, /RPE war 9/, "das juengste Gespraech wurde mitgeschnitten");
});

test("die letzten zehn Beitraege, auch wenn sie sich ueber mehrere Tage verteilen", () => {
  const verteilt = Array.from({ length: 14 }, (_, i) =>
    z(new Date(JETZT.getTime() - (14 - i) * 6.5 * 3600_000).toISOString(), i % 2 ? "assistant" : "user", `Beitrag ${i}`),
  );
  const zeilen = jungerVerlauf(verteilt, JETZT);
  assert.equal(zeilen.length, 10);
  assert.match(zeilen[0].content, /Beitrag 4/);
  assert.match(zeilen.at(-1).content, /Beitrag 13/);
});

test("Athleten-Nachrichten werden weniger stark gekappt als eigene", () => {
  const lang = "x".repeat(900);
  const block = renderProaktivVerlauf(
    jungerVerlauf([z("2026-09-16T08:40:00Z", "user", lang), z("2026-09-16T08:41:00Z", "assistant", lang)], JETZT),
    ZONE,
    JETZT,
  );
  const zeilen = block.split("\n").filter((l) => l.startsWith("["));
  const [athlet, coach] = zeilen;
  assert.ok(athlet.length > coach.length + 200, "die Fakten des Athleten werden zu frueh abgeschnitten");
  assert.ok(block.includes("…"), "gekappt wird ohne Marke");
});

test("leer heisst nachgesehen-nichts-da, undefined heisst gar nichts", () => {
  // Dieselbe Unterscheidung wie bei den geplanten Nachrichten (10.09.2026):
  // ein Leersatz, den niemand geprueft hat, waere eine Falschaussage.
  const leer = renderProaktivVerlauf([], ZONE, JETZT);
  assert.match(leer, /nicht miteinander geschrieben/);
  assert.equal(renderProaktivVerlauf(undefined, ZONE, JETZT), "");
});

test("leere und kaputte Zeilen stuerzen nicht ab", () => {
  const roh = [
    z("2026-09-16T08:40:00Z", "user", "   "),
    { role: "user", content: "kaputtes Datum", createdAt: "nicht-datum" },
    { role: "assistant", content: "als String datiert", createdAt: "2026-09-16T08:45:00.000Z" },
  ];
  const block = renderProaktivVerlauf(jungerVerlauf(roh, JETZT), ZONE, JETZT);
  assert.ok(!block.includes("kaputtes Datum"));
  assert.match(block, /als String datiert/, "ein ISO-String als createdAt muss durchgehen");
});

test("hoechstens zwoelf Zeilen, die juengsten", () => {
  const viele = Array.from({ length: 30 }, (_, i) =>
    z(new Date(JETZT.getTime() - (30 - i) * 60_000).toISOString(), i % 2 ? "assistant" : "user", `Nachricht ${i}`),
  );
  const zeilen = jungerVerlauf(viele, JETZT);
  assert.equal(zeilen.length, 12);
  assert.match(zeilen.at(-1).content, /Nachricht 29/);
});

// ── VERDRAHTUNG ────────────────────────────────────────────────────────────
// Der eigentliche Fehler war nicht die Render-Funktion, sondern dass drei von
// vier Pfaden gar keinen Verlauf hatten. Das haelt dieser Teil fest.
const PFADE = [
  ["lib/briefing.ts", "Morgengruss"],
  ["lib/sync.ts", "Post-Workout"],
  ["lib/healthAlert.ts", "Gesundheitsalarm"],
  ["lib/nutrition.ts", "Naehrstoff-Check"],
];

for (const [datei, name] of PFADE) {
  test(`${name}: rendert den Verlauf und nennt die Regel`, () => {
    const q = lies(datei);
    assert.ok(q.includes("renderProaktivVerlauf("), `${name}: kein Verlaufsblock`);
    assert.ok(q.includes("jungerVerlauf("), `${name}: das Fenster wird nicht angewendet`);
    assert.ok(q.includes("PROAKTIV_VERLAUF_HINWEIS"), `${name}: die Regel fehlt im Prompt`);
  });
}

test("der Morgengruss filtert nicht mehr auf die eigenen Nachrichten", () => {
  // OHNE Kommentarzeilen: der Kommentar an der reparierten Stelle nennt den
  // alten Filter woertlich, und ein Waechter, der seine eigene Begruendung
  // findet, misst das Falsche.
  const q = lies("lib/briefing.ts")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");
  assert.ok(
    !/role === "assistant"/.test(q),
    "briefing.ts filtert wieder auf die eigene Rolle — genau der Fehler vom 16.09.2026",
  );
});

test("der Tresor-Zustand traegt den Verlauf (eine Ladung je Phase)", () => {
  const q = lies("lib/engines/state.ts");
  assert.match(q, /verlauf: Awaited<ReturnType<typeof getCoachMessages>>/);
  assert.match(q, /getCoachMessages\(userId, PROAKTIV_VERLAUF_LADEN\.tage, PROAKTIV_VERLAUF_LADEN\.zeilen\)/);
  assert.deepEqual(PROAKTIV_VERLAUF_LADEN, { tage: 4, zeilen: 80 }, "genug fuer das ganze Fenster und fuer die Pruefung, was heute schon gesagt ist");
});

test("die Regel benennt alle drei beobachteten Fehler", () => {
  // Begruessung wie beim ersten Kontakt, ein Symptom ohne die genannte
  // Ursache, und eine schon beantwortete Frage.
  assert.match(PROAKTIV_VERLAUF_HINWEIS, /begruesse ihn nicht wie beim ersten Kontakt/i);
  assert.match(PROAKTIV_VERLAUF_HINWEIS, /frag nichts, was er dort schon beantwortet hat/i);
  assert.match(PROAKTIV_VERLAUF_HINWEIS, /behandle nichts als unklar/i);
});

test("der Post-Workout-Block liegt NICHT im gecachten Kontext", () => {
  // Der einzige proaktive Pfad mit Breakpoint (Schleife ueber die
  // unkommentierten Einheiten). Der Verlauf aendert sich — im gecachten Teil
  // waere er ein Cache-Killer.
  const q = lies("lib/sync.ts");
  const ctx = q.indexOf("const contextBlock = buildAthleteContext({");
  const ende = q.indexOf("});", ctx);
  assert.ok(ctx > 0 && ende > ctx);
  assert.ok(
    !q.slice(ctx, ende).includes("verlaufBlock"),
    "der Verlauf steht im gecachten Athletenkontext — er entwertet den Breakpoint bei jedem Lauf",
  );
});
