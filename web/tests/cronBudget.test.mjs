// Das Zeitbudget der Hintergrund-Routen.
//
// Zwei Fehlerrichtungen, und beide sind teuer:
//   ZU PESSIMISTISCH — ein einziger normal langer Durchgang vertagt alle
//   restlichen Athleten dieses Ticks.
//   ZU OPTIMISTISCH — ein Durchgang startet zu spaet, Vercel schneidet die
//   Function hart ab, und das umgeht jedes catch und finally.
//
// Getestet wird mit gefaelschter Uhr gegen das ECHTE Modul.
import { test } from "node:test";
import assert from "node:assert/strict";
import { starteZeitbudget } from "../lib/cronBudget.ts";

/**
 * Fuehrt `f` mit einer stellbaren Uhr aus.
 *
 * Das `await` ist hier keine Formsache: ohne es raeumt das `finally` die
 * gefaelschte Uhr ab, sobald `f` das erste Mal await sagt — der Rest des Tests
 * laeuft dann gegen die ECHTE Uhr und misst nichts. Genau so ist die erste
 * Fassung dieses Tests durchgelaufen, obwohl sie nichts geprueft hat.
 */
async function mitUhr(f) {
  const echt = Date.now;
  let jetzt = 1_000_000;
  Date.now = () => jetzt;
  const uhr = { vor: (ms) => (jetzt += ms) };
  try {
    return await f(uhr);
  } finally {
    Date.now = echt;
  }
}

/** Simuliert einen Durchgang bekannter Dauer. */
async function durchgang(budget, uhr, dauerMs) {
  await budget.miss(async () => {
    uhr.vor(dauerMs);
  });
}

test("Zeitbudget", async (t) => {
  await t.test("ohne hartes Limit rechnet es wie bisher (Regression)", async () => {
    // Die Bedingung wurde nur umgestellt, nicht geaendert:
    // frueher `verbraucht <= gesamt - reserve`, jetzt `verbraucht + reserve <= gesamt`.
    await mitUhr(async (uhr) => {
      const b = starteZeitbudget(50_000, 25_000);
      assert.equal(b.reichtNoch(), true, "am Anfang reicht es");
      await durchgang(b, uhr, 21_000);
      // 21_000 + 21_000*1.4 = 50_400 > 50_000
      assert.equal(b.reichtNoch(), false, "nach 21 s ist bei 50 s Budget Schluss");
    });
  });

  await t.test("mit hartem Limit passt derselbe Durchgang noch einmal", async () => {
    // Der eigentliche Gewinn: gerechnet wird gegen 60 s minus Antwortreserve
    // statt gegen den bereits gekuerzten 50-s-Wert.
    await mitUhr(async (uhr) => {
      const b = starteZeitbudget(50_000, 25_000, 60_000);
      await durchgang(b, uhr, 21_000);
      // 21_000 + 29_400 = 50_400 <= 57_000
      assert.equal(b.reichtNoch(), true, "21 s blockieren nicht mehr den Rest des Ticks");
    });
  });

  await t.test("bei vier Konten kommen dadurch mehr dran", async () => {
    // Der real gemessene Fall: Durchgaenge um 21 s, vier Athleten.
    const zaehle = async (hartesLimit) =>
      mitUhr(async (uhr) => {
        const b = starteZeitbudget(50_000, 25_000, hartesLimit);
        let fertig = 0;
        for (let i = 0; i < 4; i++) {
          if (!b.reichtNoch()) break;
          await durchgang(b, uhr, 21_000);
          fertig++;
        }
        return fertig;
      });
    const vorher = await zaehle(undefined);
    const nachher = await zaehle(60_000);
    assert.equal(vorher, 1, "vorher kam genau einer durch");
    assert.ok(nachher > vorher, `nachher mehr (${nachher} statt ${vorher})`);
  });

  await t.test("ein Ausreisser bestimmt weiterhin die Reserve — mit Absicht", async () => {
    // Festgehalten, weil die Gegenrichtung nahe liegt und geprueft wurde: der
    // ZWEITgroesste Wert waere angenehmer (ein Haenger bremst den Tick nicht),
    // fuehrt aber nachweislich in den harten Abbruch — siehe den Test ganz
    // unten und den Kommentar in lib/cronBudget.ts.
    await mitUhr(async (uhr) => {
      const b = starteZeitbudget(50_000, 25_000, 60_000);
      await durchgang(b, uhr, 5_000);
      await durchgang(b, uhr, 30_000);
      assert.equal(b.reserveMs(), 42_000, "das Maximum zaehlt, nicht der Zweitgroesste");
      assert.equal(b.reichtNoch(), false);
    });
  });

  await t.test("die erste Messung zaehlt fuer sich selbst", async () => {
    await mitUhr(async (uhr) => {
      const b = starteZeitbudget(50_000, 25_000, 60_000);
      await durchgang(b, uhr, 10_000);
      assert.equal(b.reserveMs(), 14_000, "bei nur einer Messung gilt sie");
    });
  });

  await t.test("die Mindestreserve gilt auch nach sehr kurzen Durchgaengen", async () => {
    await mitUhr(async (uhr) => {
      const b = starteZeitbudget(50_000, 25_000, 60_000);
      await durchgang(b, uhr, 100);
      await durchgang(b, uhr, 100);
      assert.equal(b.reserveMs(), 4_000);
    });
  });

  await t.test("ein FEHLGESCHLAGENER Durchgang zaehlt mit (Regression)", async () => {
    // Sonst unterschaetzt die Reserve genau dann, wenn es ohnehin klemmt.
    await mitUhr(async (uhr) => {
      const b = starteZeitbudget(50_000, 25_000, 60_000);
      await assert.rejects(() =>
        b.miss(async () => {
          uhr.vor(20_000);
          throw new Error("Anbieter kaputt");
        }),
      );
      assert.equal(b.reserveMs(), 28_000);
    });
  });

  await t.test("es wird NIE ein Durchgang gestartet, der ins harte Limit laeuft", async () => {
    // Die eigentliche Zusage. Geprueft ueber viele Dauer-Folgen: solange
    // reichtNoch() true sagt, muss der schlimmste anzunehmende Durchgang
    // (die Reserve) noch vor das harte Limit passen.
    const dauern = [3_000, 21_000, 8_000, 30_000, 5_000, 12_000, 25_000];
    await mitUhr(async (uhr) => {
      const LIMIT = 60_000;
      const b = starteZeitbudget(50_000, 25_000, LIMIT);
      for (const d of dauern) {
        if (!b.reichtNoch()) break;
        const vorher = b.verbrauchtMs();
        const reserve = b.reserveMs();
        assert.ok(
          vorher + reserve <= LIMIT - 3_000,
          `Start bei ${vorher} ms mit Reserve ${reserve} verletzt das Limit`,
        );
        await durchgang(b, uhr, d);
      }
      // Der eigentliche Beweis: der Gesamtlauf bleibt unter dem harten Limit.
      // Mit der zunaechst gebauten Zweitgroesst-Regel endete genau diese Folge
      // bei 62_000 ms — dieser Test hat sie gekippt, bevor sie ausgeliefert war.
      assert.ok(b.verbrauchtMs() < LIMIT, `Gesamtlauf bleibt unter dem Limit (${b.verbrauchtMs()} ms)`);
    });
  });
});
