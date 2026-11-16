// Eine im Chat zugesagte Zahl pro Woche ohne Wochenregel: die Schleife fasst einmal nach.
//
// Fynn, 05.11.2026, 18:54: "Rad bleibt Erhaltung, eine Einheit pro Woche." — kein
// Werkzeug, keine Wochenregel. Zwei Tage spaeter stand in den Anweisungen "0-1x optional",
// und ab dem 16.11. war zwei Wochen kein Rad im Plan.
//
// Gemessen an allen 3039 Antworten des Coachs seit dem 01.08.2026 (nur lesend): 13
// Treffer, davon 7 die Ankuendigung des Essplans. Nach dem Ausschluss 6, davon 4 echte
// Zusagen — die zwei uebrigen kosten je eine kurze Runde.
import { test } from "node:test";
import assert from "node:assert/strict";

const S = await import("../lib/engines/speicherBehauptung.ts");
const N = await import("../lib/engines/nachfassen.ts");

test("Zusagen werden erkannt — auch Noes zwei Qualitaetsreize", () => {
  assert.equal(S.zugesagteWochenzahl("Gut. Rad bleibt Erhaltung, eine Einheit pro Woche. Schau in einer Minute auf den Plan."), "Rad bleibt Erhaltung, eine Einheit pro Woche.");
  assert.ok(S.zugesagteWochenzahl("Dann sind es ab jetzt fest zwei Qualitätsreize pro Woche statt einem."));
  assert.ok(S.zugesagteWochenzahl("- **Kraft bleibt** — mindestens einmal pro Woche."));
});

test("keine Zusage: Empfehlung, Frage, Essplan-Ankuendigung, Satz ohne Zahl pro Woche", () => {
  assert.equal(S.zugesagteWochenzahl("Ideal wäre einmal pro Woche ein langer Lauf."), null);
  assert.equal(S.zugesagteWochenzahl("Soll ich dir ab jetzt einmal pro Woche Rad einplanen?"), null);
  assert.equal(S.zugesagteWochenzahl("Ich kann dir ab sofort einmal pro Woche einen Essplan für die nächsten sieben Tage schicken."), null);
  // Nur das Wort Essplan entscheidet hier (Gegenprobe: der Satz oben scheitert auch an «schicken»).
  assert.equal(S.zugesagteWochenzahl("Ab jetzt kommt einmal pro Woche ein Essplan."), null);
  assert.equal(S.zugesagteWochenzahl("Ab jetzt bleibt der Dienstag hart, und ich schicke dir Nachrichten."), null);
  assert.equal(S.zugesagteWochenzahl("Kraft zweimal pro Woche reicht in der Regel."), null);
});

const jetzt = new Date("2026-11-05T17:54:00Z");
const stand = {
  gedaechtnisSeit: async () => 1,
  offeneNachrichten: async () => [],
  profil: async () => ({ zone: "Europe/Zurich", morgengruss: null }),
  einheiten: async () => [],
};
const zug = (werkzeuge) => ({ athletenText: "Top", werkzeuge, beginn: new Date(jetzt.getTime() - 20_000), jetzt });

test("die Schleife fasst nach, wenn keine Wochenregel gesetzt wurde — und schweigt, wenn doch", async () => {
  const satz = "Rad bleibt Erhaltung, eine Einheit pro Woche.";
  const w = await N.pruefeSpeicherBehauptung(satz, zug([]), stand);
  assert.deepEqual(w?.wochenzahl, { satz });
  const hinweis = S.speicherNachfassHinweis(w);
  assert.match(hinweis, /Deine Antwort sagt eine Zahl pro Woche zu \(«Rad bleibt Erhaltung, eine Einheit pro Woche\.»\)/);
  assert.match(hinweis, /setz sie jetzt mit update_athlete_settings \(wochenregeln: typ sport mit sport/);
  assert.match(hinweis, /Steht sie schon unter «Wochenzahlen» im Wochenskelett .*stimmt die Antwort so/);
  assert.equal(S.speicherGrund(w), "wochenzahl");
  const gesetzt = [{ name: "update_athlete_settings", text: "Einstellungen aktualisiert: Wochenskelett … Wochenzahlen: Rad: mindestens 1 Einheit je Woche, dauerhaft." }];
  assert.equal(await N.pruefeSpeicherBehauptung(satz, zug(gesetzt), stand), null);
});
