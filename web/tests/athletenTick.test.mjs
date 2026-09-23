// Der Schleifenkoerper des Hintergrund-Takts, jetzt an EINER Stelle.
//
// Mit dem Fan-out gibt es zwei Ausfuehrungsorte: den Verteiler selbst
// (sequenziell, k = 1) und eine eigene Invocation je Athlet (k > 1). Zwei
// Kopien desselben Ablaufs waeren die sicherste Art, den Rueckweg zu
// verlieren — er soll ja genau das heutige Verhalten wiederherstellen, und das
// kann er nur, wenn es dieselbe Funktion ist.
//
// Diese Datei prueft vor allem die REGRESSION. Was neu ist, faellt frueh auf;
// was sich still verschiebt, nicht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt ein Konto an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { athletenTick, fehlerAus } = await import("../lib/athletenTick.ts");

const ROUTE = readFileSync(new URL("../app/api/cron/activity-check/route.ts", import.meta.url), "utf8");

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `tick-${id}@test.invalid`, name: "Tick-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));

test("ein Athlet ohne Verbindungen laeuft sauber durch", async (t) => {
  const id = await testkonto();
  try {
    const e = await athletenTick(id, Date.now() + 60_000);

    await t.test("wirft nicht", () => {
      assert.equal(e.userId, id);
    });
    await t.test("keine Sync-Fehler, weil es nichts zu syncen gibt", () => {
      assert.deepEqual(e.syncFehler, []);
    });
    await t.test("der proaktive Lauf hat stattgefunden", () => {
      assert.ok(e.proaktiv, "kein Ergebnis vom proaktiven Lauf");
      assert.equal(e.proaktivFehler, null);
    });
    await t.test("und die Dauer wird gemessen", () => {
      assert.ok(e.dauerMs >= 0);
    });

    await t.test("der Zeitstempel ist gesetzt — daran haengt die ganze Diagnose", async () => {
      // getUserIdsForBackgroundWork sortiert danach (nulls first), der Watchdog
      // nutzt ihn als zweiten Beleg, und /verbindungen zeigt ihn an. Bleibt er
      // leer, steht derselbe Athlet bei jedem Tick wieder vorn.
      const [p] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, id));
      assert.ok(p.lastBackgroundCheckAt, "lastBackgroundCheckAt wurde nicht gesetzt");
      assert.ok(Date.now() - new Date(p.lastBackgroundCheckAt).getTime() < 60_000);
    });
  } finally {
    await weg(id);
  }
});

test("die Reihenfolge ist nicht beliebig", async (t) => {
  const quelle = readFileSync(new URL("../lib/athletenTick.ts", import.meta.url), "utf8");
  const i = (s) => quelle.indexOf(s);

  await t.test("Sync, dann Zeitstempel, dann proaktiver Lauf", () => {
    // Stand der Zeitstempel frueher am Ende, war die Folge teuer:
    // runDueProactiveWork prueft SELBST, ob der letzte Hintergrund-Lauf zu
    // lange her ist, und synct dann nach. Beim ersten Tick nach jeder
    // Cron-Luecke war das immer erfuellt — jeder Athlet wurde ZWEIMAL
    // synchronisiert, direkt vor dem Modellaufruf, in derselben Invocation.
    const s = i("syncAllProviders(userId");
    const z = i("lastBackgroundCheckAt");
    const p = i("runDueProactiveWork(userId");
    assert.ok(s > 0 && z > s, "der Zeitstempel steht vor dem Sync");
    assert.ok(p > z, "der proaktive Lauf steht vor dem Zeitstempel");
  });

  await t.test("die Ausfall-Pruefung liest die Spur DIESES Laufs und haengt nicht am Modell-Pfad", () => {
    // Seit dem 21.09.2026 (lib/quellenAusfall.ts): NACH dem Sync, weil der
    // Sync die Spur schreibt, die sie liest — und VOR dem proaktiven Lauf,
    // weil dessen Sperren (Probezeit, Nachtschutz) fuer Modell-Nachrichten
    // gelten, nicht fuer "deine Uhr ist tot".
    const s = i("syncAllProviders(userId");
    const q = i("pruefeQuellenAusfall({");
    const p = i("runDueProactiveWork(userId");
    assert.ok(q > s, "die Ausfall-Pruefung steht vor dem Sync — sie saehe die Spur des letzten Ticks");
    assert.ok(p > q, "die Ausfall-Pruefung steht hinter dem proaktiven Lauf");
  });

  await t.test("jeder Schritt ist einzeln gekapselt", () => {
    // Ein fehlgeschlagener Sync darf weder den Zeitstempel noch die
    // Ausfall-Pruefung noch den proaktiven Lauf mitreissen — sonst faellt ein
    // Athlet mit abgelaufenem Token dauerhaft aus der Rotation. Fuenf Schritte,
    // fuenf try-Bloecke (seit 23.09.2026 der Anstoss der Streckensuche;
    // 21.09. vier, davor drei).
    assert.equal((quelle.match(/try \{/g) ?? []).length, 5);
  });

  await t.test("der Anstoss der Streckensuche steht ganz am Schluss", () => {
    // Er ist nur eine Abfrage und ein Anstoss — aber wirft er, darf das den
    // proaktiven Lauf nicht treffen, und er soll dessen Zeitbudget nicht
    // vorab anknabbern.
    const p = i("runDueProactiveWork(userId");
    const s = i("stosseOffeneStreckensuchenAn(userId)");
    assert.ok(s > p, "der Anstoss steht vor dem proaktiven Lauf");
  });

  await t.test("und der Zeitstempel-Fehler wird bewusst geschluckt", () => {
    assert.match(quelle, /Reine Anzeige-Information/);
  });
});

test("die Fehlerbeschriftung bleibt wie in der alten Schleife", async (t) => {
  await t.test("Sync-Fehler tragen die Kennung voran", () => {
    const e = { userId: "u1", syncFehler: ["strava: 401"], proaktivFehler: null };
    assert.deepEqual(fehlerAus(e), ["u1: strava: 401"]);
  });
  await t.test("der proaktive Fehler ist als solcher erkennbar", () => {
    // errors[0] landet in der Alarmnachricht — dort muss stehen, WO es klemmt.
    const e = { userId: "u1", syncFehler: [], proaktivFehler: "kaputt" };
    assert.deepEqual(fehlerAus(e), ["u1: Proaktiv-Lauf: kaputt"]);
  });
  await t.test("ohne Fehler bleibt die Liste leer", () => {
    assert.deepEqual(fehlerAus({ userId: "u1", syncFehler: [], proaktivFehler: null }), []);
  });
});

test("REGRESSION: mit k = 1 laeuft alles wie bisher", async (t) => {
  await t.test("die sequenzielle Schleife nutzt weiterhin budget.miss und reichtNoch", () => {
    // Dort laeuft die Arbeit IM Verteiler — ein zu optimistischer Start kostet
    // also den Rest des Laufs. Genau der Fall, fuer den cronBudget gebaut ist.
    assert.match(ROUTE, /if \(k === 1\) \{/);
    const teil = ROUTE.slice(ROUTE.indexOf("if (k === 1) {"), ROUTE.indexOf("} else {"));
    assert.match(teil, /budget\.reichtNoch\(\)/);
    assert.match(teil, /budget\.miss\(/);
    assert.match(teil, /athletenTick\(userId, budget\.endetUm\(\)/);
  });

  await t.test("Vercels Tagescron laeuft immer sequenziell", () => {
    // Seine Zeit ist um bis zu 59 Minuten gestreut — zwei Verteiler
    // gleichzeitig waeren doppelt so viele Invocations fuer nichts. Damit
    // entfaellt der Ueberlappungsfall, ohne neuen Zustand.
    assert.match(ROUTE, /vercelTick\s*\?\s*\{ k: 1/);
  });

  await t.test("und der Rueckweg ist eine Einstellung, kein Deploy", () => {
    assert.match(ROUTE, /gleichzeitigkeit\(einstellungen\.fanoutMax\)/);
  });
});

test("die drei Ausgaenge des Arbeiters werden unterschieden", async (t) => {
  await t.test("nur 401/404/400 loesen einen Rueckfall aus", () => {
    // Sie beweisen, dass der Handler NIE lief. Ein Transportfehler beweist das
    // nicht — ein nie zustande gekommener und ein mitten in der Antwort
    // abgerissener Aufruf sind fuer fetch dieselbe Fehlerklasse. Ein Rueckfall
    // waere dort ein doppelter Sync.
    assert.match(ROUTE, /res\.status === 401 \|\| res\.status === 404 \|\| res\.status === 400/);
    assert.match(ROUTE, /art: "abgelehnt"/);
  });

  await t.test("jeder andere Fehlschlag ist offen, nicht gescheitert", () => {
    assert.match(ROUTE, /if \(!res\.ok\) return \{ art: "offen"/);
    assert.match(ROUTE, /return \{ art: "offen", grund: err instanceof Error/);
  });

  await t.test("unbeantwortet zaehlt als angesehen, aber nicht als erfolgreich", () => {
    // Genau der dritte Zustand, fuer den meldeLaufLage umgebaut wurde.
    assert.match(ROUTE, /checked = ergebnisse\.length \+ offen;/);
    // Die Fehlerliste ist zusammengesetzt (errors plus die Gruende der
    // unbeantworteten Bahnen) — geprueft in tests/offeneBahn.test.mjs.
    assert.match(ROUTE, /meldeLaufLage\("activity-check", checked, erfolgreich, \[/);
  });

  await t.test("und er wird NICHT als Fehler gezaehlt", () => {
    // Sonst alarmiert ein einzelner langsamer Athlet den Betreiber.
    const teil = ROUTE.slice(ROUTE.indexOf("offen++;"), ROUTE.indexOf("offen++;") + 200);
    assert.equal(/errors\.push/.test(teil), false, "ein offener Athlet erzeugt einen Fehlereintrag");
  });
});

test("der Arbeiter meldet einen Fehler als 200, nicht als 500", async (t) => {
  const s = readFileSync(new URL("../app/api/internal/athlete-tick/route.ts", import.meta.url), "utf8");

  await t.test("es gibt einen try/catch um den ganzen Aufruf", () => {
    assert.match(s, /} catch \(err\) \{/);
  });
  await t.test("und die Antwort bleibt eine normale Antwort", () => {
    // Ein 500 waere fuer den Verteiler nicht von "die Route gibt es gar nicht"
    // zu unterscheiden — und der faellt bei 404 auf die eigene Ausfuehrung
    // zurueck. Nach einem Lauf, der bereits gearbeitet hat, waere das ein
    // doppelter Sync.
    const teil = s.slice(s.indexOf("} catch (err) {"));
    assert.match(teil, /Response\.json\(\{/);
    assert.match(teil, /proaktivFehler:/);
    assert.equal(/status: 500/.test(teil), false);
  });
  await t.test("die Berechtigung wird VOR jeder Arbeit geprueft", () => {
    // Seit 05.09.2026 prueft die Route ueber istInternerAufruf (lib/internalAuth.ts).
    // Der Index MUSS >= 0 sein: mit dem alten Namen lieferte indexOf -1, und
    // "-1 < x" war immer wahr — der Test lief gruen und prueft nichts mehr.
    const auth = s.indexOf("istInternerAufruf(");
    assert.ok(auth >= 0, "die Route prueft nicht ueber istInternerAufruf");
    assert.ok(auth < s.indexOf("athletenTick("), "Berechtigung muss VOR der Arbeit stehen");
  });
});
