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
import { planLaufAktion } from "../lib/planFenster.ts";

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

  await t.test("die Schranke wirkt: nach den erlaubten Versuchen ist Schluss", () => {
    // Das ist die Eigenschaft, an der alles haengt — unabhaengig davon, ob der
    // Versuch gelungen ist. (Seit dem 31.10.2026 zwei Neuaufbauten je Lauf, seit
    // dem 12.11.2026 heisst "sonst" das Kraft-Netz statt des Rollens.)
    const e = { wochenplanungFaellig: false, neuaufbauFaellig: true, neuaufbauErlaubt: true, maxProLauf: 2 };
    assert.equal(planLaufAktion({ ...e, bereitsNeuAufgebaut: 0 }), "neuaufbau");
    assert.equal(planLaufAktion({ ...e, bereitsNeuAufgebaut: 1 }), "neuaufbau");
    assert.equal(planLaufAktion({ ...e, bereitsNeuAufgebaut: 2 }), "netz", "ein dritter Neuaufbau im selben Lauf ist wieder moeglich");
  });

  await t.test("eine faellige Wochenplanung geht vor und belegt keinen Neuaufbau-Platz", () => {
    // Sie laeuft in einer eigenen Invocation (lib/wochenplanung.ts) und plant aus
    // demselben vollen Kontext — ein Ereignis daneben plant sie gleich mit.
    const e = { wochenplanungFaellig: true, neuaufbauFaellig: true, neuaufbauErlaubt: true, maxProLauf: 2 };
    assert.equal(planLaufAktion({ ...e, bereitsNeuAufgebaut: 0 }), "wochenplanung");
    assert.equal(planLaufAktion({ ...e, bereitsNeuAufgebaut: 2 }), "wochenplanung", "der Deckel des Laufs gilt nur fuer den Neuaufbau im Lauf");
    // Der Zweig reicht bis zum naechsten (dem Neuaufbau) — NICHT bis zum ersten Zaehler:
    // stuende der Zaehler im Zweig der Wochenplanung, waere er selbst das erste Vorkommen,
    // und der Ausschnitt davor waere leer (Gegenprobe vom 12.11.2026, sie blieb gruen).
    const i = code.indexOf('if (aktion === "wochenplanung")');
    const j = code.indexOf('if (aktion === "neuaufbau")', i);
    assert.ok(i > 0 && j > i, "der Zweig der Wochenplanung fehlt oder steht hinter dem Neuaufbau");
    assert.ok(!code.slice(i, j).includes("neuaufbauVersuche++"), "die Wochenplanung zaehlt als Neuaufbau-Versuch");
    assert.ok(code.slice(j).includes("neuaufbauVersuche++"), "der Neuaufbau zaehlt seinen Versuch nicht mehr");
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
