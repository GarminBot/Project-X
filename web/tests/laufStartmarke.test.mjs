// Ein Cron-Lauf, der abbricht, saehe aus wie eine Route, die es nie gab.
//
// merkeLauf steht am ENDE jeder Route. Beendet Vercel die Function vorher hart
// (maxDuration), gibt es keine Zeile — und das umgeht jedes catch und jedes
// finally, es gibt also keinen anderen Weg, es zu bemerken.
//
// Die Startmarke macht daraus drei unterscheidbare Zustaende statt zwei:
// laeuft gerade / abgebrochen / sauber durchgelaufen.
//
// ── EIN FEHLSCHLUSS, DER HIERHER GEHOERT ───────────────────────────────────
//
// Ausloeser war der Befund "von vier Routen hat nur activity-check je eine
// Zeile, obwohl plan-review nachweislich arbeitet". Daraus wurde geschlossen,
// die Route sterbe vor ihrem Ende. Das war FALSCH: merkeLauf("plan-review")
// wurde am selben Tag um 14:14 erst hinzugefuegt, der beobachtete Lauf war um
// 05:53 — Stunden davor. Der erste Lauf danach zog sauber durch
// (angesehen=4 fehler=0 dauer=42s).
//
// Die Lehre steht in CLAUDE.md und ist allgemeiner als dieser Test: eine
// FEHLENDE Messung ist kein Beleg fuer einen Ausfall. Bevor daraus ein Defekt
// wird, gehoert geprueft, seit wann die Messstelle ueberhaupt existiert
// (git log -S). Die Startmarke bleibt trotzdem richtig — sie macht einen
// KUENFTIGEN Abbruch sichtbar, statt ihn erneut erschliessen zu muessen.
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
const { merkeLauf, lesePuls } = await import("../lib/heartbeat.ts");
const { sofortAnnehmen } = await import("../lib/cronAntwort.ts");

// ── EINE ZEILE GEHOERT EINER TESTDATEI ─────────────────────────────────────
//
// system_pulse hat EINE Zeile je Kennung, und der Test-Runner faehrt die
// Dateien PARALLEL gegen dieselbe lokale Datenbank. Zwei Dateien, die sich
// dieselbe Kennung teilen, loeschen sich gegenseitig die Zeile unter den
// Fuessen — der Fehlschlag haengt dann an der Ausfuehrungsreihenfolge und
// taucht nur manchmal auf. Genau das ist hier passiert: diese Datei benutzte
// zuerst "lauf-plan-review", das tests/laufSpur.test.mjs bereits besitzt.
//
// Belegung (bitte beim Anlegen neuer Tests fortschreiben):
//   lauf-activity-check   tests/laufSpur.test.mjs
//   lauf-plan-review      tests/laufSpur.test.mjs
//   lauf-nutrition-check  DIESE Datei
//   kontingent-strava     tests/stravaKontingent.test.mjs
//
// Ein flatternder Test ist schlimmer als keiner: er bringt Leuten bei, Rot zu
// uebersehen.
const ZEILE = "lauf-nutrition-check";
const ROUTE_NAME = "nutrition-check";
const weg = () => db.delete(systemPulse).where(eq(systemPulse.id, ZEILE));

test("der Lauf meldet sich schon beim Start", async (t) => {
  await weg();
  await merkeLauf(ROUTE_NAME, { laeuft: true });
  const p = await lesePuls(ZEILE);

  await t.test("es gibt eine Zeile, bevor die Arbeit fertig ist", () => {
    assert.ok(p, "ohne Startmarke ist ein Abbruch nicht von 'nie deployt' zu unterscheiden");
  });
  await t.test("und sie ist als laufend erkennbar", () => {
    assert.match(p.note, /^laeuft seit/);
  });
});

test("das Ende ersetzt die Marke durch die Zahlen", async (t) => {
  await merkeLauf(ROUTE_NAME, { checked: 4, errors: 0, dauerMs: 12_300 });
  const p = await lesePuls(ZEILE);

  await t.test("die Marke ist weg", () => {
    assert.equal(/laeuft seit/.test(p.note), false);
  });
  await t.test("die Zahlen stehen da", () => {
    assert.match(p.note, /angesehen=4/);
    assert.match(p.note, /fehler=0/);
    assert.match(p.note, /dauer=12s/);
  });
});

test("die Startmarke ueberschreibt alte Zahlen — das ist der Kern", async (t) => {
  // Ohne das waere ein Dauerausfall unsichtbar: die Route bricht seit Tagen
  // ab, in der Zeile stehen aber noch die Zahlen des letzten Laufs, der
  // durchkam. Das saehe aus wie gesunder Betrieb — nur mit altem Zeitstempel,
  // und den liest man leicht als "laeuft halt selten".
  const vorher = await lesePuls(ZEILE);
  assert.match(vorher.note, /angesehen=4/, "Vorbedingung: es stehen Zahlen da");

  await merkeLauf(ROUTE_NAME, { laeuft: true });
  const nachher = await lesePuls(ZEILE);

  await t.test("die alten Zahlen sind fort", () => {
    assert.equal(/angesehen=4/.test(nachher.note), false, "alte Zahlen ueberleben einen Neustart");
  });
  await t.test("stattdessen steht die Marke da", () => {
    assert.match(nachher.note, /^laeuft seit/);
  });

  await weg();
});

test("sofortAnnehmen setzt die Marke auf beiden Wegen", async (t) => {
  const quelle = readFileSync(new URL("../lib/cronAntwort.ts", import.meta.url), "utf8");

  await t.test("im synchronen Weg — und zwar wirklich, nicht nur im Quelltext", async () => {
    await weg();
    const req = new Request("https://beispiel.invalid/api/cron/nutrition-check?warten=1");
    await sofortAnnehmen(req, { name: ROUTE_NAME }, async () => ({ checked: 0 }));
    const p = await lesePuls(ZEILE);
    assert.ok(p, "der synchrone Weg hat keine Marke gesetzt");
    assert.match(p.note, /^laeuft seit/);
    await weg();
  });

  await t.test("und im asynchronen Weg innerhalb von after()", () => {
    // Hier nur am Quelltext: after() ist im Testlauf ein No-op (tests/hook.mjs),
    // der Rueckruf laeuft also gar nicht. Geprueft wird deshalb die
    // Reihenfolge — die Marke muss INNERHALB von after() stehen, sonst haengt
    // eine Datenbank-Abfrage vor der Antwort, und genau darauf soll sie nicht
    // warten.
    const nachAfter = quelle.slice(quelle.indexOf("after(async () => {"));
    assert.match(nachAfter, /await merkeLauf\(name, \{ laeuft: true \}\)/);
  });

  await t.test("der Name ist typisiert, nicht irgendein String", () => {
    // Ein Tippfehler im Namen wuerde eine Puls-Zeile anlegen, die niemand
    // liest — und die echte bliebe fuer immer leer.
    assert.match(quelle, /name: CronRoute/);
  });
});

test("/admin erkennt den Abbruch an der Marke", async (t) => {
  const seite = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");

  await t.test("die Marke ist das Kriterium, nicht mehr der Umweg ueber den Tick", () => {
    assert.match(seite, /puls\?\.note\?\.startsWith\("laeuft seit"\)/);
    // Der alte Weg verglich das Alter mit dem tick-Eintrag und griff deshalb
    // NUR bei activity-check — die drei anderen Routen konnten gar nicht
    // auffallen.
    assert.equal(/route === "activity-check" && alt != null && startAlt/.test(seite), false);
  });

  await t.test("mit Nachsicht fuer einen gerade laufenden Tick", () => {
    // maxDuration ist 60 Sekunden; ohne Karenz waere jeder laufende Tick ein
    // gemeldeter Abbruch.
    assert.match(seite, /laeuftNoch && alt != null && alt > 2/);
  });

  await t.test("und sagt im Klartext, was passiert ist", () => {
    assert.match(seite, /abgebrochen — der Lauf hat begonnen, aber nie sein Ende erreicht/);
  });
});
