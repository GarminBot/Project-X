// Ein Plan-Aufruf stand zweimal in der Kostenuebersicht.
//
// In Produktion: zwei api_usage-Zeilen fuer dieselbe Generierung, 655 ms
// auseinander, mit IDENTISCHEN Tokenzahlen (in=107011, out=3534) — zwei
// getrennte Modellaufrufe koennen das praktisch nicht treffen. Die zweite
// Zeile trug provider=null und duration_ms=null, also genau die Felder, die
// lib/plan.ts nicht kennt.
//
// Ursache: `generatePlanFromKnowledge` lief frueher direkt ueber das SDK und
// protokollierte gar nicht — lib/plan.ts holte das nach. Seit der Aufruf ueber
// `strukturierterAufruf` laeuft, bucht die LLM-Schicht selbst. Der Nachtrag
// blieb stehen und wurde zur Dopplung. Gemessen: 8.3 % zu hohe Plan-Kosten,
// und der Budget-Waechter sah dieselbe ueberhoehte Zahl.
//
// Warum ein struktureller Test und kein Ablauftest: eine echte Buchung
// entsteht nur bei einem echten Modellaufruf. Was sich pruefen laesst, ist die
// Regel dahinter — und die ist scharf genug, um den Fehler zu verhindern.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function quelldateien(ordner) {
  const raus = [];
  for (const e of readdirSync(join(WURZEL, ordner))) {
    const p = join(WURZEL, ordner, e);
    if (statSync(p).isDirectory()) raus.push(...quelldateien(join(ordner, e)));
    else if (e.endsWith(".ts") || e.endsWith(".tsx")) raus.push(p);
  }
  return raus;
}
const DATEIEN = [...quelldateien("lib"), ...quelldateien("app")];

// Die Einstiegspunkte, die IMMER selbst buchen — auch im Erfolgsfall.
const BUCHT_SELBST = ["strukturierterAufruf(", "frageModell("];
// Die Buchungsaufrufe. `merkeTokens` (lib/coach.ts) schreibt ebenfalls eine
// api_usage-Zeile, nur zusaetzlich noch die /admin-Momentaufnahme.
const BUCHT = /\b(protokolliereNutzung|merkeTokens)\s*\(/;

const ohneKommentare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("wer die LLM-Schicht ruft, bucht nicht selbst", async (t) => {
  const treffer = [];
  for (const datei of DATEIEN) {
    const roh = readFileSync(datei, "utf8");
    // Die Schicht selbst ist ausgenommen — sie IST der Buchungsort.
    const rel = relative(WURZEL, datei).replace(/\\/g, "/");
    if (rel.startsWith("lib/llm/") || rel === "lib/usage.ts" || rel === "lib/coach.ts") continue;

    const s = ohneKommentare(roh);
    const ruftSchicht = BUCHT_SELBST.some((f) => s.includes(f));
    if (ruftSchicht && BUCHT.test(s)) treffer.push(rel);
  }

  await t.test("keine Datei tut beides", () => {
    assert.deepEqual(
      treffer,
      [],
      `Doppelbuchung: ${treffer.join(", ")} ruft strukturierterAufruf/frageModell UND protokolliert selbst. ` +
        "Beide Einstiegspunkte buchen im Erfolgsfall bereits — mit Anbieter und Dauer, die der Aufrufer nicht hat.",
    );
  });

  await t.test("und die Regel hat ueberhaupt Aufrufer, die sie treffen koennte", () => {
    // Ohne das waere der Test gruen, weil er nichts findet — nicht, weil die
    // Regel haelt.
    const rufer = DATEIEN.filter((d) => {
      const rel = relative(WURZEL, d).replace(/\\/g, "/");
      if (rel.startsWith("lib/llm/")) return false;
      return BUCHT_SELBST.some((f) => ohneKommentare(readFileSync(d, "utf8")).includes(f));
    });
    assert.ok(rufer.length >= 6, `nur ${rufer.length} Aufrufer gefunden — sucht der Test noch das Richtige?`);
  });
});

test("lib/plan.ts protokolliert den direkten Weg nicht mehr", async (t) => {
  const s = readFileSync(join(WURZEL, "lib/plan.ts"), "utf8");

  await t.test("kein Buchungsaufruf in der Datei", () => {
    assert.equal(BUCHT.test(ohneKommentare(s)), false);
  });

  await t.test("aber der Grund steht da, damit ihn niemand wieder nachtraegt", () => {
    // Der alte Kommentar ("protokollierte bisher gar nicht") war die
    // Begruendung fuer die Dopplung und stimmte einmal — genau deshalb muss
    // die Gegenbegruendung an derselben Stelle stehen.
    assert.match(s, /HIER WIRD NICHT PROTOKOLLIERT/);
    assert.match(s, /strukturiert/);
  });
});

test("der Batch-Weg bucht weiterhin selbst", async (t) => {
  // Gegenprobe: planBatch.ts umgeht die Schicht (eigene Requests an die
  // Batches-API). Wuerde jemand die Buchung dort im selben Zug entfernen,
  // fehlte der halbe Plan-Verbrauch — der Batch ist der Normalfall.
  const s = readFileSync(join(WURZEL, "lib/planBatch.ts"), "utf8");
  await t.test("protokolliereNutzung ist da", () => {
    assert.match(ohneKommentare(s), BUCHT);
  });
  await t.test("und es laeuft nicht ueber die Schicht", () => {
    assert.equal(BUCHT_SELBST.some((f) => s.includes(f)), false);
  });
});

test("die Chat-Pfade duerfen weiterhin selbst buchen", async (t) => {
  // Die andere Richtung, und sie ist kein Versehen: `chatAufruf` bucht NUR
  // den gescheiterten Versuch (mit usage {}), weil im Erfolgsfall der
  // Aufrufer die cache_control-Frist kennt und die Schicht nicht. Wer die
  // Regel oben zu weit fasst, entfernt hier die einzige Buchung.
  const schicht = readFileSync(join(WURZEL, "lib/llm/chatAufruf.ts"), "utf8");
  await t.test("chatAufruf bucht nur Fehlversuche — an beiden Stellen als Nullzeile", () => {
    // Seit Phase 4 (Runde 3) sind es ZWEI Stellen: die Fehlzeile des
    // Primaerversuchs und die des gescheiterten Kreuz-Versuchs (vorher
    // verschwand der zweite, bis zu 120 s lange Request spurlos aus
    // api_usage). Die Arbeitsteilung bleibt: der ERFOLG bucht beim Aufrufer
    // — deshalb muss JEDE Stelle hier eine usage:{}-Nullzeile sein.
    // Seit dem 30.10.2026 eine DRITTE Stelle mit echten Tokens: der
    // verworfene Anlauf des Text-Zwangs (textZwang). Er ist kein Doppel —
    // zurueckgegeben wird der zweite Anlauf, und nur den bucht der Aufrufer.
    // Ohne diese Zeile waere der verworfene, bezahlte Anlauf unsichtbar.
    // Und eine dritte Nullzeile: der gescheiterte zweite Anlauf des Text-Zwangs.
    const stellen = [...schicht.matchAll(/protokolliereNutzung\(\{/g)];
    assert.equal(stellen.length, 4, "chatAufruf bucht an einer unerwarteten Zahl von Stellen");
    const nullzeilen = stellen.filter((m) => /usage: \{\}/.test(schicht.slice(m.index, m.index + 400)));
    assert.equal(nullzeilen.length, 3, "die Fehlzeilen (Primaer, Kreuz, zweiter Anlauf) muessen Nullzeilen bleiben");
    const echte = stellen.filter((m) => !nullzeilen.includes(m));
    assert.equal(echte.length, 1);
    // Die eine Buchung mit echten Tokens gehoert dem verworfenen Anlauf: sie
    // steht in textZwang, bucht `r` und gibt danach den ZWEITEN Anlauf zurueck.
    const zwang = schicht.indexOf("const textZwang = async");
    assert.ok(zwang >= 0, "textZwang nicht gefunden");
    const zwangEnde = schicht.indexOf("\n  };", zwang);
    assert.ok(echte[0].index > zwang && echte[0].index < zwangEnde, "echte Tokens werden ausserhalb des verworfenen Anlaufs gebucht — Doppelbuchung");
    assert.match(schicht.slice(echte[0].index, echte[0].index + 200), /usage: r\.usage/);
    assert.match(schicht.slice(echte[0].index, zwangEnde), /return fertig\(\{ \.\.\.r2/, "zurueckgegeben werden muss der zweite Anlauf, nicht der gebuchte");
  });

  await t.test("und die Aufrufer buchen den Erfolg", () => {
    const bot = ohneKommentare(readFileSync(join(WURZEL, "lib/chatbot.ts"), "utf8"));
    assert.ok(bot.includes("chatAufruf("));
    assert.match(bot, BUCHT);
  });
});
