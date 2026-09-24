// Stravas Auslastung ging ausschliesslich in ein console.warn ab 60 %.
//
// Zwei Luecken auf einmal: Vercels Logs sind von hier aus nicht einsehbar, und
// der NORMALZUSTAND wurde gar nicht erst festgehalten — also genau der Wert,
// den eine Takt-Entscheidung braucht. "Vertraegt der Takt einen Athleten
// mehr?" war damit eine Extrapolation.
//
// Warum das mehr ist als Kosmetik: Stravas Kontingent gilt fuer die GANZE
// Anwendung, nicht pro Athlet (lib/strava.ts StravaLimitError). Es waechst
// also mit jedem Konto mit, waehrend die Zeit-Schranke des Cron-Laufs
// (lib/cronBudget.ts) davon nichts weiss. Am 25.08. von Hand gemessen: 164 von
// 2000 im Tag bei vier Athleten und HALBEM Durchsatz. Bei vollem Durchsatz
// waeren es rund 520 — die Decke laege bei etwa 15 Athleten.
//
// Die Reihenfolge der Tests ist Absicht: die Drossel liegt im Prozessspeicher,
// der erste Schreibvorgang muss also VOR dem Drossel-Test stehen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test schreibt in system_pulse — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { systemPulse } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { lesePuls, merkeKontingent } = await import("../lib/heartbeat.ts");
const { protokolliereLimit, limitAus } = await import("../lib/strava.ts");

const ZEILE = "kontingent-strava";
const weg = () => db.delete(systemPulse).where(eq(systemPulse.id, ZEILE));

/** Eine Strava-Antwort mit den vier Kontingent-Headern nachstellen. */
function antwort({ gesamt, gesamtLimit, lesen, lesenLimit }) {
  const h = new Headers();
  if (gesamt) h.set("x-ratelimit-usage", gesamt);
  if (gesamtLimit) h.set("x-ratelimit-limit", gesamtLimit);
  if (lesen) h.set("x-readratelimit-usage", lesen);
  if (lesenLimit) h.set("x-readratelimit-limit", lesenLimit);
  return new Response(null, { headers: h });
}

test("der Normalzustand wird festgehalten, nicht erst die Warnung", async (t) => {
  await weg();

  // Genau der am 25.08. gemessene Stand: 3/200 im Fenster, 164/2000 am Tag.
  // Beide Quoten liegen WEIT unter der Warnschwelle von 60 % — frueher waere
  // hier nichts passiert, weder Log noch Zeile.
  await protokolliereLimit(antwort({ gesamt: "3,164", gesamtLimit: "400,4000", lesen: "3,164", lesenLimit: "200,2000" }), "Aktivitäten");

  const p = await lesePuls(ZEILE);
  await t.test("es gibt eine Zeile, obwohl die Quote klein ist", () => {
    assert.ok(p, "unter der Warnschwelle wurde nichts festgehalten — genau die alte Luecke");
  });

  await t.test("der staerkste der vier Zaehler gewinnt", () => {
    // limitAus bildet vier Quotienten einzeln und nimmt den groessten. Hier ist
    // das lesen/tag mit 164/2000 = 8 %, nicht gesamt/tag mit 164/4000 = 4 %.
    assert.match(p.note, /lesen\/tag 164\/2000/);
  });

  await t.test("mit Prozentangabe, damit die Anzeige nicht rechnen muss", () => {
    assert.match(p.note, /\(8 %\)/);
  });
});

test("die Drossel buendelt Schreibvorgaenge innerhalb eines Laufs", async (t) => {
  // Der Aufrufer kommt bei JEDER Antwort des Anbieters vorbei. Ein Cron-Lauf
  // synchronisiert mehrere Athleten — ohne Drossel waere das ein
  // Schreibvorgang pro externem Request.
  const vorher = await lesePuls(ZEILE);
  assert.ok(vorher, "Vorbedingung: der erste Test muss geschrieben haben");

  await merkeKontingent("strava", { zaehler: "lesen/tag", usage: 999, limit: 2000 });

  const nachher = await lesePuls(ZEILE);
  await t.test("der zweite Aufruf kurz danach schreibt nicht", () => {
    assert.equal(nachher.note, vorher.note, "die Drossel hat nicht gegriffen");
  });
});

test("eine Antwort ohne Kontingent-Header erfindet keine Zeile", async (t) => {
  await weg();

  // Nicht jede Antwort traegt die Header (Fehlerseiten, Weiterleitungen).
  // Eine Zeile mit 0/0 waere schlimmer als keine: sie saehe aus wie eine
  // Messung.
  await protokolliereLimit(new Response(null), "Aktivitäten");

  await t.test("nichts geschrieben", async () => {
    assert.equal(await lesePuls(ZEILE), null);
  });

  await t.test("und limitAus sagt ehrlich null", () => {
    assert.equal(limitAus(new Response(null)), null);
  });

  await t.test("auch bei halben Headern", () => {
    // usage ohne limit ist nicht auswertbar — dann lieber gar nichts.
    assert.equal(limitAus(antwort({ lesen: "3,164" })), null);
  });
});

test("die Aufrufstellen warten auf das Schreiben", async (t) => {
  // protokolliereLimit ist jetzt async. Ein vergessenes await waere eine
  // schwebende Zusage: auf Vercel endet die Invocation nach der Antwort, und
  // der Schreibvorgang kaeme nie an — ohne dass irgendwo ein Fehler steht.
  const strava = readFileSync(new URL("../lib/strava.ts", import.meta.url), "utf8");
  const segmente = readFileSync(new URL("../lib/stravaSegments.ts", import.meta.url), "utf8");

  await t.test("in strava.ts", () => {
    assert.match(strava, /await protokolliereLimit\(res, "Aktivit/);
  });
  await t.test("in stravaSegments.ts", () => {
    assert.match(segmente, /await protokolliereLimit\(res, "Segmente"\)/);
  });
  await t.test("und es gibt keine Stelle ohne await", () => {
    for (const [name, quelle] of [["strava.ts", strava], ["stravaSegments.ts", segmente]]) {
      for (const zeile of quelle.split(String.fromCharCode(10))) {
        if (!zeile.includes("protokolliereLimit(res")) continue;
        // Die Deklaration selbst passt auf dasselbe Muster und ist kein Aufruf.
        if (zeile.includes("function protokolliereLimit")) continue;
        assert.ok(zeile.includes("await "), `${name}: Aufruf ohne await — ${zeile.trim()}`);
      }
    }
  });
});

test("/admin zeigt den Stand neben den Lauf-Zahlen", async (t) => {
  const seite = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");

  await t.test("die Zeile wird geladen", () => {
    assert.match(seite, /lesePuls\("kontingent-strava"\)/);
  });
  await t.test("mit dem Hinweis, dass das Limit der ganzen Anwendung gehoert", () => {
    // Ohne diesen Satz liest man 8 % als "pro Athlet noch viel Luft" — und
    // genau umgekehrt ist es: die Zahl waechst mit jedem Konto.
    assert.match(seite, /ganze Anwendung, nicht pro Athlet/);
  });
  await t.test("und faerbt sich ein, bevor es zu spaet ist", () => {
    assert.match(seite, /prozent >= 80 \? "schlecht" : prozent >= 60 \? "warn"/);
  });
  await t.test("ein fehlender Wert stuerzt die Seite nicht ab", () => {
    // /admin ist die Seite, auf der man nachsieht, wenn etwas kaputt ist.
    assert.match(seite, /noch nicht gemessen/);
  });
});
