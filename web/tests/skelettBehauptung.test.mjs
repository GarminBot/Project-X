// Sagt der Coach, ein Tag sei aus dem Wochenskelett raus — und stimmt das?
// (lib/engines/skelettBehauptung.ts)
//
// Der Vorfall, 29.10.2026: "Umgesetzt: Di und Do sind aus dem Wochenskelett
// raus", gespeichert blieben beide. Die Texte unten sind die echten Saetze aus
// Fynns Chat und aus der Begruendung des Werkzeugaufrufs — und die Saetze, an
// denen ein unabhaengiger Pruefer die erste Fassung hat falsch anschlagen
// lassen (30.10.).
import { test } from "node:test";
import assert from "node:assert/strict";

const { skelettEntferntLaut, skelettWiderspruch, skelettNachfassHinweis, skelettWiderspruchText } = await import(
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

test("29.10.: die Antwort sagt Di und Do raus — der Mittwoch steht in seinem eigenen Punkt", () => {
  assert.deepEqual(skelettEntferntLaut(ANTWORT_2910), ["Di", "Do"]);
});

test("29.10.: gegen den gespeicherten Stand ist das ein Widerspruch, mit dem, was dort wirklich steht", () => {
  const w = skelettWiderspruch(ANTWORT_2910, SKELETT_2910);
  assert.deepEqual(w.nochDrin.map((x) => x.tag), ["Di", "Do"]);
  assert.match(w.nochDrin[0].was, /Di fix \(Fussballtraining 19:30\)/);
  const satz = skelettNachfassHinweis(w);
  assert.match(satz, /^\[System\] Deine Antwort sagt, Di und Do seien aus dem Wochenskelett raus/);
  assert.match(satz, /trainingSkeletonEntfernen: \["Di", "Do"\]/);
});

test("30.10.: dieselbe Behauptung bei richtigem Stand ist kein Widerspruch", () => {
  assert.deepEqual(skelettEntferntLaut(ANTWORT_3010), ["Di", "Do"]);
  assert.equal(skelettWiderspruch(ANTWORT_3010, SKELETT_3010), null);
  assert.equal(skelettWiderspruch(ANTWORT_2910, SKELETT_3010), null);
});

test("die Begruendung des Werkzeugaufrufs vom 29.10. wird genauso gelesen", () => {
  assert.deepEqual(skelettEntferntLaut(BEGRUENDUNG_2910), ["Di", "Do"]);
  const w = skelettWiderspruch(BEGRUENDUNG_2910, SKELETT_2910);
  assert.match(skelettWiderspruchText(w, "Deine Begruendung"), /^Deine Begruendung sagt, Di und Do seien aus dem Wochenskelett raus/);
});

test("ausgeschriebene Tage, Daten, Listen und 'nicht mehr im Skelett' werden erkannt", () => {
  assert.deepEqual(skelettEntferntLaut("Dienstag und Donnerstag habe ich aus dem Skelett genommen."), ["Di", "Do"]);
  assert.deepEqual(skelettEntferntLaut("Di 03.11. und Do 05.11. sind raus, und der Freitag ist nicht mehr im Wochenskelett."), ["Fr"]);
  assert.deepEqual(skelettEntferntLaut("Den Mittwoch habe ich im Skelett gestrichen."), ["Mi"]);
  assert.deepEqual(skelettEntferntLaut("Mo, Di und Do sind aus dem Skelett raus."), ["Mo", "Di", "Do"], "eine Liste mit Komma bleibt zusammen");
  assert.deepEqual(skelettEntferntLaut("So kommt Di aus dem Wochenskelett raus."), ["Di"], "'So' am Anfang ist das Adverb");
  assert.deepEqual(skelettEntferntLaut("Sa und So sind aus dem Skelett raus."), ["Sa", "So"]);
});

test("ein Wochentag mit Datum ist ein Ausfall, keine Aussage ueber das Skelett", () => {
  assert.deepEqual(skelettEntferntLaut("Di 03.11. ist aus dem Skelett raus."), []);
});

test("eine RICHTIGE Antwort, die zugleich etwas eintraegt oder bleiben laesst, schlaegt nicht an (Pruefer-Befund 30.10.)", () => {
  // Stand danach: nur Mi fix. Die erste Fassung meldete hier "Mi sei raus"
  // und haette dem Modell nahegelegt, den Mittwoch zu entfernen.
  for (const satz of [
    "Di und Do aus dem Wochenskelett entfernt, Mi als fixer Termin ins Skelett eingetragen.",
    "Nur noch Mi Matchli, Di und Do fliegen aus dem Wochenskelett.",
    "Neu: Mi fix Matchli ab 11.11., Di und Do aus dem Skelett entfernt",
    "Umgesetzt: Di und Do sind aus dem Wochenskelett raus, übrig bleibt nur das Matchli am Mittwoch.",
    "Di und Do sind raus aus dem Skelett, Mi bleibt als fixer Termin.",
  ]) {
    assert.equal(skelettWiderspruch(satz, SKELETT_3010), null, satz);
  }
});

test("Fragen, Angebote, Bedingungen und Herkunftsangaben sind keine Behauptung", () => {
  for (const satz of [
    "Soll ich Di und Do aus dem Wochenskelett nehmen?",
    "Sind Di und Do jetzt aus dem Skelett raus?",
    "Wenn du willst, nehme ich Di und Do aus dem Skelett raus.",
    "Sobald die Saison vorbei ist, nehmen wir Di und Do aus dem Skelett raus.",
    "Der Fussball am Di stammt aus dem Wochenskelett.",
    "Di und Do habe ich aus dem Skelett übernommen.",
    "Ich habe Di nicht aus dem Skelett genommen, nur diese Woche fällt es aus.",
    "Di und Do sind raus aus dem Plan dieser Woche.",
  ]) {
    assert.deepEqual(skelettEntferntLaut(satz), [], satz);
    assert.equal(skelettWiderspruch(satz, SKELETT_2910), null, satz);
  }
});
