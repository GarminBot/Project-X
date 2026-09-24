// Fan-out: eine Invocation je Athlet statt einer Schleife fuer alle.
//
// Ausloeser, gemessen in Produktion am 25.08.:
//   lauf-activity-check   angesehen=2 vertagt=2 fehler=0 dauer=41s reserve=34s
// Bei VIER Athleten schafft die Schleife zwei pro Tick.
//
// Diese Datei prueft die Entscheidungen, die dabei falsch sein koennen — und
// sie prueft VOR ALLEM die Regression: mit k = 1 muss sich nichts aendern.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { gleichzeitigkeit, stravaDeckel, kontingentProzent, verteile, WORKER_FRIST_MS, STRAVA_MAX_PRO_TICK } =
  await import("../lib/fanout.ts");

const POOLER_T = { art: "transaction-pooler", maxInvocations: 66 };
const POOLER_S = { art: "session-pooler", maxInvocations: 5 };
const DIREKT = { art: "direkt", maxInvocations: 19 };
const LOKAL = { art: "lokal", maxInvocations: null };
const UNBEKANNT = { art: "unbekannt", maxInvocations: null };

test("die Bahnenzahl kommt aus der Verbindung, nicht aus einer Konstante", async (t) => {
  await t.test("Transaction-Pooler (6543) traegt Fan-out", () => {
    // 66 × 0.25 / (1 Arbeiter + 1 Kind) = 8. Das Kind ist nicht theoretisch:
    // der proaktive Lauf stoesst selbst /api/internal/plan-regenerate an, und
    // das Kind lebt mit eigenem Pool weiter, nachdem der ausloesende fetch
    // abgebrochen wurde.
    assert.equal(gleichzeitigkeit(0, POOLER_T).k, 8);
  });

  await t.test("Session-Pooler (5432) bremst sich selbst auf 1", () => {
    // DAS ist der Grund fuer die Ableitung: der Session-Pooler traegt rund
    // fuenf gleichzeitige Invocations. Eine fest eingetragene 8 haette dort
    // den Verbindungspool umgeworfen — und welcher Pooler laeuft, steht in
    // einer Umgebungsvariable, die im Code niemand sieht.
    assert.equal(gleichzeitigkeit(0, POOLER_S).k, 1);
  });

  await t.test("Direktverbindung liegt dazwischen", () => {
    assert.equal(gleichzeitigkeit(0, DIREKT).k, 2);
  });

  await t.test("lokal und unbekannt bleiben sequenziell", () => {
    // Der Ausfallmodus ist der Status quo, nie null.
    assert.equal(gleichzeitigkeit(0, LOKAL).k, 1);
    assert.equal(gleichzeitigkeit(0, UNBEKANNT).k, 1);
  });

  await t.test("und der Grund steht dabei", () => {
    // Ohne ihn ist auf /admin nicht zu sehen, WARUM nur eine Bahn laeuft.
    assert.match(gleichzeitigkeit(0, POOLER_S).grund, /session-pooler/);
    assert.match(gleichzeitigkeit(0, LOKAL).grund, /Kapazität unbekannt/);
  });
});

test("die Einstellung darf nur senken", async (t) => {
  await t.test("ein zu hoher Wert ueberstimmt die Ableitung NICHT", () => {
    // Sonst waere die Einstellung ein Ausfallgrund statt einer Bremse.
    assert.equal(gleichzeitigkeit(50, POOLER_T).k, 8);
  });
  await t.test("ein kleinerer Wert gilt", () => {
    assert.equal(gleichzeitigkeit(3, POOLER_T).k, 3);
    assert.match(gleichzeitigkeit(3, POOLER_T).grund, /Einstellung/);
  });
  await t.test("1 ist der Rueckweg — sequenziell wie frueher", () => {
    assert.equal(gleichzeitigkeit(1, POOLER_T).k, 1);
  });
  await t.test("0 heisst ableiten", () => {
    assert.equal(gleichzeitigkeit(0, POOLER_T).k, 8);
  });
  await t.test("niemals 0 Bahnen", () => {
    // Eine 0 waere ein stiller Totalausfall des Hintergrund-Takts.
    for (const v of [POOLER_T, POOLER_S, DIREKT, LOKAL, UNBEKANNT]) {
      for (const a of [0, 1, -5, 999, null, undefined]) {
        assert.ok(gleichzeitigkeit(a, v).k >= 1, `k < 1 bei ${v.art}/${a}`);
      }
    }
  });
});

test("der Strava-Deckel misst statt zu rechnen", async (t) => {
  // Warum keine Intervallformel: genau die ist im ersten Entwurf um den Faktor
  // zwei danebengegangen und haette den Strava-Abstand bei vier Athleten von 4
  // auf 17 Minuten vervierfacht, ohne dass es jemandem aufgefallen waere.
  await t.test("unauffaellig -> volle Zahl", () => {
    assert.equal(stravaDeckel(8, false), STRAVA_MAX_PRO_TICK);
  });
  await t.test("ab der Haelfte wird gebremst", () => {
    assert.equal(stravaDeckel(55, false), 8);
  });
  await t.test("ab 80 % stark", () => {
    assert.equal(stravaDeckel(85, false), 3);
  });
  await t.test("nach einem 429 gar nicht", () => {
    assert.equal(stravaDeckel(8, true), 0);
  });
  await t.test("nicht lesbar -> volle Zahl, nicht null", () => {
    // Wichtig: die Grenze wirkt AUCH ohne Messung. Ein Deckel, der bei
    // fehlender Zahl auf 0 faellt, waere ein stiller Ausfall.
    assert.equal(stravaDeckel(null, false), STRAVA_MAX_PRO_TICK);
  });
  await t.test("bei vier Athleten wird kein einziger Strava-Sync ausgelassen", () => {
    // Die Zusage "heute aendert sich nichts" — und zwar geprueft, nicht behauptet.
    assert.ok(stravaDeckel(8, false) >= 4);
  });
});

test("Anzeige und Bremse lesen dieselbe Zeile", async (t) => {
  await t.test("das Format von merkeKontingent wird verstanden", () => {
    // Genau die Zeichenkette, die lib/heartbeat.ts merkeKontingent baut.
    assert.equal(kontingentProzent("lesen/tag 164/2000 (8 %)"), 8);
    assert.equal(kontingentProzent("gesamt/15min 380/400 (95 %)"), 95);
  });
  await t.test("und Unlesbares ergibt null, nicht 0", () => {
    // 0 waere "kein Verbrauch" und damit das Gegenteil von "unbekannt".
    assert.equal(kontingentProzent(null), null);
    assert.equal(kontingentProzent("laeuft seit gerade eben"), null);
    assert.equal(kontingentProzent(undefined), null);
  });
  await t.test("dieselbe Funktion nutzt auch /admin", () => {
    const s = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");
    assert.match(s, /kontingentProzent\(/, "/admin hat eine eigene Kopie der Regex");
  });
});

test("der Verteiler haelt sein Zeitbudget ein", async (t) => {
  const ids = Array.from({ length: 20 }, (_, i) => `u${i}`);

  await t.test("bei knapper Zeit startet niemand", () => {
    // erwarteteWartezeit startet bei BEDARF_SYNC_MS (25 s) plus 3 s Reserve.
    return verteile(ids, 8, Date.now() + 5_000, async () => "x").then(({ ergebnisse, lage }) => {
      assert.equal(ergebnisse.length, 0);
      assert.equal(lage.vertagt, 20);
    });
  });

  await t.test("bei reichlich Zeit laufen alle", async () => {
    const { ergebnisse, lage } = await verteile(ids, 8, Date.now() + 600_000, async (id) => id);
    assert.equal(ergebnisse.length, 20);
    assert.equal(lage.vertagt, 0);
  });

  await t.test("und es laufen wirklich k gleichzeitig", async () => {
    let gleichzeitig = 0;
    let hoechstens = 0;
    await verteile(ids, 4, Date.now() + 600_000, async () => {
      gleichzeitig++;
      hoechstens = Math.max(hoechstens, gleichzeitig);
      await new Promise((r) => setTimeout(r, 20));
      gleichzeitig--;
      return 1;
    });
    assert.equal(hoechstens, 4, `hoechstens ${hoechstens} gleichzeitig statt 4`);
  });
});

test("EIN langsamer Athlet legt nicht den ganzen Tick lahm", async (t) => {
  // ── DER FALL, DER DEN ERSTEN ENTWURF GEKIPPT HAT ────────────────────────
  //
  // cronBudget verlangt vor jedem Start, dass ein KOMPLETTER weiterer
  // Durchgang hineinpasst — mit dem MAXIMUM aller bisherigen Dauern mal 1.4.
  // Fuer eine sequenzielle Schleife ist das genau richtig.
  //
  // Fuer den Verteiler waere es selbstverstaerkend falsch: laeuft EIN Arbeiter
  // in die Frist (30 s), ergaebe die Regel eine Reserve von 42 s. Die liegt
  // ueber dem nutzbaren Budget von 57 s minus verstrichener Zeit — ab diesem
  // Moment duerfte KEINE Bahn mehr starten.
  //
  // Der Unterschied ist sachlich: der Verteiler misst WARTEN auf eine Antwort,
  // nicht Arbeit. Bricht er ab, laeuft der Arbeiter weiter.
  const ids = Array.from({ length: 10 }, (_, i) => `u${i}`);
  let fertig = 0;

  const { ergebnisse } = await verteile(ids, 4, Date.now() + 600_000, async (id, i) => {
    // Der erste ist zaeh, der Rest schnell.
    await new Promise((r) => setTimeout(r, i === 0 ? 300 : 5));
    fertig++;
    return id;
  });

  await t.test("alle zehn kommen durch, trotz des zaehen ersten", () => {
    assert.equal(ergebnisse.length, 10);
    assert.equal(fertig, 10);
  });

  await t.test("die Wartezeit wird gemessen, aber deckelt sich", () => {
    // Sie geht nur bis WORKER_FRIST_MS in die Startentscheidung ein — genau
    // deshalb kann ein einzelner Ausreisser die Rechnung nicht vergiften.
    assert.ok(WORKER_FRIST_MS <= 30_000, "die Frist liegt ueber der Vergiftungsschwelle");
  });

  await t.test("ein Wurf beendet die Bahn, aber nicht den Verteiler", async () => {
    // Ein Fehler bei einem Athleten darf die uebrigen nicht mitreissen.
    let gelaufen = 0;
    await assert.rejects(() =>
      verteile(["a", "b", "c"], 2, Date.now() + 600_000, async (id) => {
        gelaufen++;
        if (id === "a") throw new Error("kaputt");
        return id;
      }),
    );
    // Die uebrigen Bahnen haben trotzdem gearbeitet.
    assert.ok(gelaufen >= 2, `nur ${gelaufen} gestartet`);
  });
});

test("die Puls-Spur zeigt die neuen Zaehler nur, wenn es sie gibt", async (t) => {
  const s = readFileSync(new URL("../lib/heartbeat.ts", import.meta.url), "utf8");
  await t.test("offen und abgelehnt nur bei Wert", () => {
    // Eine Zeile voller Nullen liest sich schlechter als eine kurze, und drei
    // der vier Routen kennen die Zahlen gar nicht.
    assert.match(s, /zahlen\.offen \? `offen=/);
    assert.match(s, /zahlen\.abgelehnt \? `abgelehnt=/);
  });
  await t.test("bahnen immer, damit k ablesbar ist", () => {
    assert.match(s, /zahlen\.bahnen !== undefined \? `bahnen=/);
  });
});
