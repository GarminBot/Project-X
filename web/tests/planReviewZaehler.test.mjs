// Zwei Zaehler in app/api/cron/plan-review/route.ts zaehlten das Falsche.
//
// 1) DIE NEUAUFBAU-SCHRANKE zaehlte ERFOLGE.
//
//    MAX_REGENERATIONS_PER_RUN = 1 begrenzt, wie viele vollstaendige
//    Neuaufbauten in EINE Invocation passen. Der Kommentar dort rechnet es vor:
//    ein einzelner Modellaufruf hat live 58,3 Sekunden gebraucht, zwei passen
//    nie in 60. Gezaehlt wurde aber `regenerated.length`, und dort landet nur,
//    was GELUNGEN ist.
//
//    Folge: ein gescheiterter Neuaufbau liess einen zweiten zu. Der erste ist
//    bezahlt, der zweite laeuft in den harten Vercel-Abbruch — und der umgeht
//    jedes catch und finally, hinterlaesst also weder Fehlereintrag noch
//    Logzeile. Der Fehlschlag ist dabei genau der Fall, in dem der erste Aufruf
//    lange gelaufen ist; die Schranke muss also gerade dann greifen.
//
// 2) DER AUSFALL-NENNER zaehlte erst nach den teuren Abfragen.
//
//    meldeLaufLage unterdrueckt die Totalausfall-Meldung bei checked < 2
//    (lib/opsAlarm.ts:104/112). Stand `checked++` hinter den sechs Abfragen,
//    senkte jeder billig uebersprungene Athlet den Nenner mit. Bei vier Konten
//    reichte es dann, dass drei uebersprungen werden und der vierte scheitert:
//    1 von 1 gescheitert IST ein Totalausfall, wurde aber nicht gemeldet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { entscheideLaufAktion } from "../lib/planRollTage.ts";

const quelle = readFileSync(new URL("../app/api/cron/plan-review/route.ts", import.meta.url), "utf8");
const code = quelle
  .split("\n")
  .filter((l) => !l.trimStart().startsWith("//"))
  .join("\n");

test("Zaehler in plan-review", async (t) => {
  await t.test("die Schranke liest die VERSUCHE, nicht die Erfolgsliste", () => {
    assert.ok(
      /bereitsNeuAufgebaut: neuaufbauVersuche/.test(code),
      "die Schranke haengt wieder an regenerated.length — ein Fehlschlag laesst dann einen zweiten Neuaufbau zu",
    );
    assert.ok(/let neuaufbauVersuche = 0/.test(code), "der Versuchszaehler fehlt");
    assert.ok(/neuaufbauVersuche\+\+/.test(code), "der Versuchszaehler wird nie erhoeht");
  });

  await t.test("und er wird VOR dem Aufruf erhoeht, nicht danach", () => {
    // Danach waere er wertlos: der Abbruch, gegen den er schuetzt, passiert
    // waehrend des Aufrufs.
    const i = code.indexOf("neuaufbauVersuche++");
    const j = code.indexOf("regeneratePlanFromFullContext(userId");
    assert.ok(i >= 0 && j >= 0, "eine der beiden Stellen fehlt");
    assert.ok(i < j, "der Versuch wird erst nach dem Aufruf gezaehlt");
  });

  await t.test("die Schranke wirkt: nach einem Versuch ist Schluss", () => {
    // Das ist die Eigenschaft, an der alles haengt — unabhaengig davon, ob der
    // Versuch gelungen ist.
    assert.equal(entscheideLaufAktion({ neuaufbauFaellig: true, neuaufbauErlaubt: true, bereitsNeuAufgebaut: 0, maxProLauf: 1 }), "neuaufbau");
    assert.equal(
      entscheideLaufAktion({ neuaufbauFaellig: true, neuaufbauErlaubt: true, bereitsNeuAufgebaut: 1, maxProLauf: 1 }),
      "rollen",
      "ein zweiter Neuaufbau im selben Lauf ist wieder moeglich",
    );
  });

  await t.test("der Ausfall-Nenner zaehlt jeden angesehenen Athleten", () => {
    // checked++ muss die erste Zeile des try sein, vor getAthleteProfile.
    const i = code.indexOf("checked++");
    const j = code.indexOf("const profile = await getAthleteProfile(userId)");
    assert.ok(i >= 0 && j >= 0, "eine der beiden Stellen fehlt");
    assert.ok(i < j, "checked++ steht wieder hinter den teuren Abfragen");
  });

  await t.test("und er wird genau einmal erhoeht", () => {
    const treffer = code.match(/checked\+\+/g) ?? [];
    assert.equal(treffer.length, 1, `checked++ steht ${treffer.length}-mal im Code`);
  });
});
