// Phase 2: der Ton erreicht ALLE Kanaele, nicht nur den Chat.
//
// Warum dieser Test existiert: die adversarische Pruefung von Phase 1 hat
// genau hier den zweiten kritischen Befund gefunden — vier Ton-Saetze waren
// aus dem geteilten Basisblock entfernt, aber nur zwei von fuenf Kanaelen
// ersetzten sie. Fuer Morgengruss, Post-Workout und Naehrstoff-Hinweis waren
// sie ersatzlos geloescht. Der Befund war moeglich, weil KEIN Test je einen
// proaktiven Kanal angesehen hat — sie prueften alle nur stilSuffix() fuer
// sich.
//
// Geprueft wird deshalb der Quelltext der Aufrufstellen. Die Alternative
// waere, briefing/sync/nutrition wirklich auszufuehren — das braucht
// Datenbank, Wetter, Kalender und einen Modellaufruf und misst am Ende
// dasselbe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { satzzahlFuer, REPLY_LENGTHS } from "../lib/coachStil.ts";

/** Die Datei einlesen und den Aufruf samt seiner Argumente herausschneiden. */
function aufrufText(datei, ab = "coachSystemBlocks(") {
  const q = readFileSync(new URL(`../${datei}`, import.meta.url), "utf8");
  const i = q.indexOf(ab);
  assert.ok(i > 0, `${datei}: "${ab}" nicht gefunden`);
  // Grosszuegig: der Aufruf erstreckt sich ueber mehrere Zeilen mit Kommentaren.
  return q.slice(i, i + 900);
}

test("die drei Prosa-Kanaele haengen den Stil an", async (t) => {
  await t.test("Morgengruss (lib/briefing.ts)", () => {
    assert.match(aufrufText("lib/briefing.ts"), /stilSuffix\(stilFuer\(profile\)\)/);
  });
  await t.test("Nachricht nach dem Training (lib/sync.ts)", () => {
    assert.match(aufrufText("lib/sync.ts"), /stilSuffix\(stil\)/);
  });
  await t.test("Naehrstoff-Hinweis (lib/nutrition.ts) — eigener Prompt, eigener Block", () => {
    // Baut sein System-Array selbst, geht nicht ueber coachSystemBlocks.
    const q = readFileSync(new URL("../lib/nutrition.ts", import.meta.url), "utf8");
    assert.match(q, /text:\s*stilSuffix\(stilFuer\(profile\)\)/);
  });
});

test("der Gesundheitsalarm bleibt BEWUSST ohne Stil", () => {
  // Eine Warnung wird nicht weichgespuelt. Der Ton wirkt dort ueber den
  // Basisblock (der die Standard-Saetze traegt), die Substanz bleibt
  // unberuehrt. Faellt dieser Test, hat jemand den Alarm mitverdrahtet —
  // dann gehoert das begruendet, nicht nebenbei.
  const q = readFileSync(new URL("../lib/healthAlert.ts", import.meta.url), "utf8");
  assert.ok(!q.includes("stilSuffix"), "der Gesundheitsalarm hat einen Stil bekommen — war das Absicht?");
  // Den Namen kennt er (R-154): derselbe Coach schreibt, nur ohne Ton.
  assert.match(aufrufText("lib/healthAlert.ts"), /namensSatz\(stilFuer\(profile\)\)/);
});

test("REGRESSION: der Naehrstoff-Block bleibt fuer alle Athleten byte-identisch", () => {
  // Der erste System-Block traegt dort einen cache_control-Breakpoint und ist
  // fuer jeden Athleten gleich. Der Stil MUSS deshalb ein eigener Block sein —
  // im selben Block haette jede Kombination ihren eigenen Cache-Eintrag.
  const q = readFileSync(new URL("../lib/nutrition.ts", import.meta.url), "utf8");
  const ersterBlock = q.slice(q.indexOf("system: ["), q.indexOf("schema: SUFFICIENCY_SCHEMA"));
  const bp = ersterBlock.indexOf("cache_control");
  const stil = ersterBlock.indexOf("stilSuffix");
  assert.ok(bp > 0 && stil > 0, "Breakpoint oder Stil nicht gefunden");
  assert.ok(stil > bp, "der Stil steht VOR dem cache_control — damit landet er im gecachten Block");
});

test("die Satzzahl haengt an der eingestellten Laenge", () => {
  // Vorher stand in beiden Kanaelen eine feste Zahl im Prompt ("Sechs bis
  // zehn Saetze", "drei bis sechs Saetze") — der Laengen-Regler wirkte dort
  // nicht.
  const morgen = REPLY_LENGTHS.map((l) => satzzahlFuer(l, "morgengruss"));
  const kurz = REPLY_LENGTHS.map((l) => satzzahlFuer(l, "kurznachricht"));
  assert.equal(new Set(morgen).size, 3);
  assert.equal(new Set(kurz).size, 3);
  // Die Push-Nachricht bleibt in jeder Stufe knapper als der Morgengruss.
  assert.notEqual(satzzahlFuer("mittel", "morgengruss"), satzzahlFuer("mittel", "kurznachricht"));
});

test("REGRESSION: mittel ist woertlich die bisherige Vorgabe", () => {
  // Alle Bestandskonten stehen auf mittel — sie duerfen von Phase 2 nichts
  // merken. Die beiden Zeichenketten standen bis dahin fest im Prompt.
  assert.equal(satzzahlFuer("mittel", "morgengruss"), "Sechs bis zehn Saetze");
  assert.equal(satzzahlFuer("mittel", "kurznachricht"), "drei bis sechs Saetze");
});

test("kurz laesst die Morgenzahlen NICHT wegfallen", () => {
  // R-50 verlangt, JEDEN vorliegenden Morgenwert zu nennen (Schlaf, Score,
  // Ruhepuls, HRV, je mit Abweichung). Eine reine "fass dich kurz"-Anweisung
  // wuerde genau das wegkuerzen — deshalb traegt die kurze Stufe die
  // Untergrenze im Text mit.
  assert.match(satzzahlFuer("kurz", "morgengruss"), /Morgenzahlen/);
});

test("die Zahlendichte steht nur noch an EINER Stelle", () => {
  // sync.ts hatte eine eigene "Höchstens zwei Zahlen"-Regel. Das ist exakt
  // die Zahlendichte, die der Charakter regelt — zwei Quellen dafuer
  // widersprechen sich, sobald der Athlet etwas anderes als partner waehlt.
  const q = readFileSync(new URL("../lib/sync.ts", import.meta.url), "utf8");
  assert.ok(
    !q.includes("Höchstens zwei Zahlen"),
    "sync.ts setzt wieder eine eigene Zahlengrenze — die gehoert in den Charakter",
  );
  // Die Ziffern-Regel bleibt: das ist Schreibweise, nicht Dichte.
  assert.match(q, /Zahlen immer als Ziffern/);
});
