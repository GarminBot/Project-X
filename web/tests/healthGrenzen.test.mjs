// Gesundheitswerte wurden auf sechs von sieben Schreibwegen ungeprueft
// uebernommen.
//
// Die Plausibilitaetsgrenzen lagen in lib/healthLogTool.ts — also ausgerechnet
// auf dem Weg, bei dem ein Mensch mitliest. Ungeprueft blieben beide
// Apple-Health-Ingest-Pfade und jeder Geraete-Sync.
//
// Das ist nicht theoretisch: lib/appleHealthPayload.ts gibt bei fehlender
// Einheit den ROHWERT zurueck ("return wert; // hr / h / hour / leer"), weil
// die Metrik-Bezeichner der Export-Apps nicht verbindlich dokumentiert sind
// und zwischen App-Versionen wechseln. Eine Schlafdauer, die als 444 statt
// 7.4 ankommt, war ein gueltiger Datensatz — und Schlaf speist die
// Aufwach-Erkennung (lib/engines/wake.ts), die Baseline der
// Trainingsbereitschaft (lib/analyticsReadiness.ts) und die
// Ueberlastungs-Signale (lib/overload.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// ── LOKALE DATENBANK, UND ZWAR NACHWEISLICH ────────────────────────────────
// In diesem Projekt hat ein Test schon einmal in die PRODUKTIONS-Datenbank
// geschrieben, weil ein Werkzeug im Hintergrund .env.production.local gelesen
// hat.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { filtereUnplausible, istPlausibel, HEALTH_LIMITS } = await import("../lib/healthLimits.ts");
const { db } = await import("../db/index.ts");
const { healthMetrics, users, athleteProfiles } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { upsertHealthMetrics } = await import("../lib/repo.ts");

test("die Grenzen fangen Einheiten-Verwechslungen", async (t) => {
  await t.test("Schlaf in Minuten statt Stunden", () => {
    // Der konkrete Fall aus lib/appleHealthPayload.ts: 444 Minuten sind 7.4 h.
    assert.equal(istPlausibel("sleepHours", 444), false);
    assert.equal(istPlausibel("sleepHours", 7.4), true);
  });

  await t.test("Garmins 0-100-Stress statt des subjektiven 1-10", () => {
    // Zwei verschiedene Groessen in derselben Einheit — die Grenze ist hier
    // Skalentreue, nicht Plausibilitaet.
    assert.equal(istPlausibel("stressScore", 40), false);
    assert.equal(istPlausibel("stressScore", 7), true);
  });

  await t.test("Gewicht in Gramm statt Kilogramm", () => {
    // Garmin liefert Gramm (lib/garminMetrics.ts rechnet um) — bleibt die
    // Umrechnung aus, sind es 75000.
    assert.equal(istPlausibel("weightKg", 75000), false);
    assert.equal(istPlausibel("weightKg", 75), true);
  });

  await t.test("aber PFUND faengt die Grenze bewusst nicht", () => {
    // 165.3 lb sind 75 kg — und 165 kg ist ein plausibles, wenn auch schweres
    // Koerpergewicht. In diesem Bereich ist eine Pfund-Verwechslung von einem
    // echten Wert prinzipiell nicht zu unterscheiden. Die Umrechnung muss
    // deshalb dort stimmen, wo die Einheit noch bekannt ist
    // (lib/appleHealthPayload.ts) — eine Grenze kann das nicht nachholen, und
    // eine engere waere schaedlicher als die Luecke.
    assert.equal(istPlausibel("weightKg", 165.3), true);
  });

  await t.test("aber ein echter Ausdauer-Ruhepuls faellt nicht durch", () => {
    // Der haeufigste Weg, eine Plausibilitaetspruefung schaedlich zu machen:
    // Grenzen, die den Zielnutzer ausschliessen.
    for (const bpm of [28, 35, 42, 48, 60]) assert.equal(istPlausibel("restingHr", bpm), true, `${bpm} bpm`);
  });

  await t.test("und eine niedrige HRV in Krankheitswochen auch nicht", () => {
    for (const ms of [12, 25, 64, 180]) assert.equal(istPlausibel("hrv", ms), true, `${ms} ms`);
  });

  await t.test("NaN und Unendlich sind keine Messwerte", () => {
    assert.equal(istPlausibel("hrv", NaN), false);
    assert.equal(istPlausibel("sleepHours", Infinity), false);
  });
});

test("verworfen wird feldweise, nicht der ganze Datensatz", async (t) => {
  const { item, verworfen } = filtereUnplausible({
    date: "2026-08-25",
    sleepHours: 444, // kaputt
    restingHr: 48, // gut
    hrv: 62, // gut
  });

  await t.test("das kaputte Feld ist null", () => {
    assert.equal(item.sleepHours, null);
  });

  await t.test("die gesunden Felder ueberleben", () => {
    // Den ganzen Datensatz zu verwerfen wuerde aus einem Einheitenfehler
    // einen Datenverlust machen.
    assert.equal(item.restingHr, 48);
    assert.equal(item.hrv, 62);
  });

  await t.test("und es wird gemeldet, welches Feld warum", () => {
    assert.equal(verworfen.length, 1);
    assert.equal(verworfen[0].feld, "sleepHours");
    assert.equal(verworfen[0].wert, 444);
    assert.match(verworfen[0].grenze, /0–24 Stunden/);
  });

  await t.test("ein sauberer Datensatz wird unveraendert durchgereicht", () => {
    const roh = { date: "2026-08-25", sleepHours: 7.4, restingHr: 48 };
    const r = filtereUnplausible(roh);
    assert.equal(r.verworfen.length, 0);
    assert.equal(r.item, roh, "der Normalfall soll nicht einmal kopiert werden");
  });

  await t.test("faellt der Ruhepuls, faellt seine Methode mit", () => {
    // Sonst stuende eine Methode ohne Wert in der Zeile — und
    // upsertHealthMetrics entscheidet anhand der Methode, ob ein gemessener
    // Geraetewert ueberschrieben werden darf.
    const r = filtereUnplausible({ date: "2026-08-25", restingHr: 5, restingHrMethod: "device" });
    assert.equal(r.item.restingHr, null);
    assert.equal(r.item.restingHrMethod, null);
  });
});

test("kein Sync-Weg kann die Pruefung umgehen", async (t) => {
  const email = `grenzen-${randomUUID()}@example.invalid`;
  const [u] = await db.insert(users).values({ email, name: "Grenzen-Test" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  const lies = async (quelle) => {
    const [r] = await db
      .select()
      .from(healthMetrics)
      .where(and(eq(healthMetrics.userId, u.id), eq(healthMetrics.source, quelle)));
    return r ?? null;
  };

  try {
    // Genau die Form, die lib/appleHealthPayload.ts bei fehlender Einheit
    // erzeugt.
    const verworfen = await upsertHealthMetrics(u.id, "Apple Health", [
      { date: "2026-08-25", sleepHours: 444, restingHr: 48, hrv: 62 },
    ]);

    await t.test("der unplausible Wert steht nicht in der Datenbank", async () => {
      const zeile = await lies("Apple Health");
      assert.ok(zeile, "es wurde gar nichts geschrieben");
      assert.equal(zeile.sleepHours, null);
    });

    await t.test("die plausiblen Werte desselben Payloads schon", async () => {
      const zeile = await lies("Apple Health");
      assert.equal(zeile.restingHr, 48);
      assert.equal(Number(zeile.hrv), 62);
    });

    await t.test("und der Aufrufer erfaehrt davon", () => {
      // Ohne Rueckgabe saehe der Ingest-Endpunkt "ok: true" und meldete
      // Erfolg fuer einen Wert, den er verworfen hat.
      assert.equal(verworfen.length, 1);
      assert.equal(verworfen[0].feld, "sleepHours");
    });

    await t.test("ein spaeterer GUTER Wert fuellt die Luecke", async () => {
      // Das Verwerfen darf den Tag nicht dauerhaft blockieren.
      await upsertHealthMetrics(u.id, "Apple Health", [{ date: "2026-08-25", sleepHours: 7.4 }]);
      const zeile = await lies("Apple Health");
      assert.equal(Number(zeile.sleepHours), 7.4);
      assert.equal(zeile.restingHr, 48, "die anderen Felder duerfen dabei nicht verloren gehen");
    });

    await t.test("Regression: ein sauberer Garmin-Datensatz kommt vollstaendig an", async () => {
      await upsertHealthMetrics(u.id, "Garmin", [
        { date: "2026-08-25", sleepHours: 8.1, restingHr: 45, hrv: 71, bodyBattery: 82 },
      ]);
      const zeile = await lies("Garmin");
      assert.equal(Number(zeile.sleepHours), 8.1);
      assert.equal(zeile.restingHr, 45);
      assert.equal(Number(zeile.hrv), 71);
      assert.equal(zeile.bodyBattery, 82);
    });
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});

test("die Grenzen leben an genau einer Stelle", async (t) => {
  await t.test("das Werkzeug haelt keine eigene Kopie mehr", () => {
    // Zwei Kopien derselben Regel driften auseinander — das ist in diesem
    // Projekt schon mehrfach passiert (siehe vergleichswert in lib/repo.ts).
    const s = readFileSync(new URL("../lib/healthLogTool.ts", import.meta.url), "utf8");
    assert.equal(/const LIMITS = \{/.test(s), false);
    assert.match(s, /from "\.\/healthLimits"/);
  });

  await t.test("und upsertHealthMetrics ruft sie auf", () => {
    const s = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
    const i = s.indexOf("export async function upsertHealthMetrics");
    assert.ok(i > 0, "Funktion nicht gefunden");

    // Gesucht wird in der GANZEN Funktion, nicht in den ersten 2500 Zeichen.
    // Die Zeichenzahl war eine Naeherung an "in der Funktion" — sie kippte,
    // als der Parametertyp um ein Feld samt Begruendung wuchs, obwohl der
    // Aufruf unveraendert dastand. Ein Waechter, der bei einem laengeren
    // Kommentar Alarm schlaegt, misst nicht mehr seine eigene Zusage.
    const naechste = s.indexOf(String.fromCharCode(10) + "export ", i + 1);
    const koerper = s.slice(i, naechste > 0 ? naechste : s.length);
    assert.match(koerper, /filtereUnplausible/);
  });

  await t.test("jedes geschriebene Zahlenfeld hat eine Grenze", () => {
    // Kommt eine Spalte dazu, ohne dass jemand eine Grenze setzt, faellt es
    // hier auf statt erst an einem kaputten Wert in Produktion.
    for (const feld of ["sleepHours", "restingHr", "hrv", "weightKg", "stressScore", "bodyBattery"]) {
      assert.ok(HEALTH_LIMITS[feld], `${feld} hat keine Grenze`);
    }
  });
});
