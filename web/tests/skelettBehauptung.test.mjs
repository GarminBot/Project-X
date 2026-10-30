// Sagt der Coach, ein Tag sei aus dem Wochenskelett raus — und stimmt das?
// (lib/engines/skelettBehauptung.ts)
//
// Der Vorfall, 29.10.2026: "Umgesetzt: Di und Do sind aus dem Wochenskelett
// raus", gespeichert blieben beide. Die Texte unten sind die echten Saetze aus
// Fynns Chat und aus der Begruendung des Werkzeugaufrufs.
import { test } from "node:test";
import assert from "node:assert/strict";

const { skelettBehauptungen, skelettWiderspruch, skelettNachfassHinweis, skelettWiderspruchText } = await import(
  "../lib/engines/skelettBehauptung.ts"
);
const { normalisiereSkelett } = await import("../lib/skeleton.ts");

// Die Antwort vom 29.10., 21:34 — Stand danach: Di, Mi, Do fix.
const ANTWORT_2910 =
  "Umgesetzt:\n\n" +
  "- **Di und Do sind aus dem Wochenskelett raus** — ab 11.11. hast du dort nichts mehr fix. Der Plan baut sich gerade im Hintergrund neu.\n" +
  "- **Mi bleibt als fixer Termin** drin: Matchli, 90 Min, freiwillig. Steht so jede Woche — absagen kannst du es jederzeit, dann streiche ich es für die Woche.\n" +
  "- Was das freisetzt: zwei Abende pro Woche, die vorher im Fussball steckten.";
// Die Begruendung im Werkzeugaufruf davor.
const BEGRUENDUNG_2910 =
  "Fynn bestätigt: ab 11.11. kein Di/Do-Fussballtraining mehr, nur noch freiwilliges Mittwoch-Matchli. " +
  "Di und Do fliegen aus dem Wochenskelett, die Kapazität geht ins Lauftraining.";
// Die Antwort vom 30.10., 10:36 — da stimmte es.
const ANTWORT_3010 = "Raus — Di und Do sind ab jetzt nicht mehr im Wochenskelett. Damit gelten sie in jeder künftigen Woche als frei.";

const fix = (tag, hinweis) => ({ tag, rolle: "fix", hinweis });
const SKELETT_2910 = normalisiereSkelett({
  eintraege: [fix("Di", "Fussballtraining 19:30"), fix("Mi", "Matchli (freiwillig)"), fix("Do", "Fussballtraining 19:30")],
  gesetztAm: "2026-10-29T20:33:55.000Z",
  quelle: "chat",
});
const SKELETT_3010 = normalisiereSkelett({ eintraege: [fix("Mi", "Matchli (freiwillig)")], gesetztAm: "2026-10-30T09:36:32.471Z", quelle: "chat" });

test("29.10.: die Antwort behauptet Di und Do raus — nicht den Mittwoch, der 'bleibt'", () => {
  assert.deepEqual(skelettBehauptungen(ANTWORT_2910), { raus: ["Di", "Do"], drin: [] });
  // Im SELBEN Teilsatz: hier unterscheidet nur die "bleibt"-Regel, ob der
  // Mittwoch als entfernt gilt (im Text oben steht er in einem eigenen Punkt).
  assert.deepEqual(skelettBehauptungen("Di und Do sind raus aus dem Skelett, Mi bleibt als fixer Termin.").raus, ["Di", "Do"]);
  assert.deepEqual(skelettBehauptungen("Di und Do sind raus aus dem Skelett, der Mittwoch bleibt drin.").raus, ["Di", "Do"]);
});

test("29.10.: gegen den gespeicherten Stand ist das ein Widerspruch, mit dem, was dort wirklich steht", () => {
  const w = skelettWiderspruch(ANTWORT_2910, SKELETT_2910);
  assert.deepEqual(w.nochDrin.map((x) => x.tag), ["Di", "Do"]);
  assert.match(w.nochDrin[0].was, /Di fix \(Fussballtraining 19:30\)/);
  assert.deepEqual(w.fehlt, []);
  const satz = skelettNachfassHinweis(w);
  assert.match(satz, /^\[System\] Deine Antwort sagt, Di und Do seien aus dem Wochenskelett raus/);
  assert.match(satz, /trainingSkeletonEntfernen: \["Di", "Do"\]/);
});

test("30.10.: dieselbe Behauptung bei richtigem Stand ist kein Widerspruch", () => {
  assert.deepEqual(skelettBehauptungen(ANTWORT_3010).raus, ["Di", "Do"]);
  assert.equal(skelettWiderspruch(ANTWORT_3010, SKELETT_3010), null);
  assert.equal(skelettWiderspruch(ANTWORT_2910, SKELETT_3010), null);
});

test("die Begruendung des Werkzeugaufrufs vom 29.10. wird genauso gelesen", () => {
  assert.deepEqual(skelettBehauptungen(BEGRUENDUNG_2910).raus, ["Di", "Do"]);
  const w = skelettWiderspruch(BEGRUENDUNG_2910, SKELETT_2910);
  assert.match(skelettWiderspruchText(w, "Deine Begruendung"), /^Deine Begruendung sagt, Di und Do seien aus dem Wochenskelett raus/);
});

test("ausgeschriebene Tage, Daten und 'nicht mehr im Skelett' werden erkannt", () => {
  assert.deepEqual(skelettBehauptungen("Dienstag und Donnerstag habe ich aus dem Skelett genommen.").raus, ["Di", "Do"]);
  assert.deepEqual(skelettBehauptungen("Di 03.11. und Do 05.11. sind raus, und der Freitag ist nicht mehr im Wochenskelett.").raus, ["Fr"]);
  assert.deepEqual(skelettBehauptungen("Den Mittwoch habe ich im Skelett gestrichen.").raus, ["Mi"]);
  assert.deepEqual(skelettBehauptungen("Mo, Di und Do sind aus dem Skelett raus.").raus, ["Mo", "Di", "Do"], "eine Liste mit Komma bleibt zusammen");
});

test("ein Wochentag mit Datum ist ein Ausfall, keine Aussage ueber das Skelett", () => {
  // So schrieb der Coach am 29.10. um 22:04 ueber die Ausfaelle — das Skelett
  // blieb dabei zu Recht stehen.
  assert.deepEqual(skelettBehauptungen("Di 03.11. ist aus dem Skelett raus, das gilt nur für dieses Datum.").raus, []);
});

test("verneint, ohne Skelett oder 'So' als Adverb: keine Behauptung", () => {
  assert.deepEqual(skelettBehauptungen("Ich habe Di nicht aus dem Skelett genommen, nur diese Woche fällt es aus.").raus, []);
  assert.deepEqual(skelettBehauptungen("Di und Do sind raus aus dem Plan dieser Woche."), { raus: [], drin: [] });
  assert.deepEqual(skelettBehauptungen("So kommt Di aus dem Wochenskelett raus.").raus, ["Di"]);
  assert.deepEqual(skelettBehauptungen("Sa und So sind aus dem Skelett raus.").raus, ["Sa", "So"]);
});

test("'steht im Skelett' gegen einen Stand ohne den Tag ist ebenfalls ein Widerspruch", () => {
  assert.deepEqual(skelettBehauptungen("Mi ist jetzt als fester Termin im Wochenskelett eingetragen.").drin, ["Mi"]);
  const w = skelettWiderspruch("Mi ist jetzt als fester Termin im Wochenskelett eingetragen.", normalisiereSkelett({ eintraege: [fix("Do", "Fussball")] }));
  assert.deepEqual(w, { nochDrin: [], fehlt: ["Mi"] });
  assert.equal(skelettWiderspruch("Mi ist jetzt als fester Termin im Wochenskelett eingetragen.", SKELETT_3010), null);
});
