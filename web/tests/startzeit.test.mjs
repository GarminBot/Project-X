// Die Startzeit einer Einheit — und warum sie NICHT ueber new Date() gelesen wird.
//
// ── AUSGANGSLAGE (gemessen am 31.08.2026 gegen die Produktion) ─────────────
//
// Die Startzeit lag nur im Garmin-Detail-jsonb. Ergebnis: 411 von 414
// Garmin-Zeilen hatten eine, Strava 0 von 391. Der AM/PM-Soll-Ist-Abgleich
// (Abschnitt 8.4) funktionierte damit ausschliesslich fuer Garmin — bei jedem
// Doppeltag mit einer Strava-Einheit fiel er auf "Zuordnung unsicher" zurueck.
//
// ── DIE FALLE, DIE DABEI AUFFIEL ──────────────────────────────────────────
//
// Beide Quellen meinen die ORTSZEIT, schreiben sie aber verschieden:
//   Garmin: "2026-08-30T08:28:54.0"  — ohne Zonenangabe
//   Strava: "2026-08-30T08:28:54Z"   — mit Z, meint aber trotzdem Ortszeit
//
// `new Date(...).getHours()` deutet das erste als SERVERZEIT und das zweite als
// UTC. Auf Vercel (UTC) liefern beide zufaellig dieselbe Stunde, auf einem
// Rechner in Zuerich unterscheiden sie sich um zwei. Ein Fehler, der in
// Produktion nicht auftritt und im Test zuschlaegt, ist die unangenehmste
// Sorte — deshalb wird die Stunde aus der ZEICHENKETTE gelesen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Nur gegen die lokale Datenbank — eine Pruefung hat hier schon einmal in die
// PRODUKTIONS-Datenbank geschrieben.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { stundeAus, comparePlanToActual } = await import("../lib/plan.ts");
const { upsertActivities } = await import("../lib/repo.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `startzeit-${crypto.randomUUID()}@example.invalid`, name: "Startzeit" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}

async function weg(userId) {
  await db.delete(users).where(eq(users.id, userId));
}

async function zeile(userId, externalId) {
  const [r] = await db
    .select()
    .from(activities)
    .where(and(eq(activities.userId, userId), eq(activities.externalId, externalId)));
  return r;
}

test("beide Quellformate ergeben dieselbe Stunde", () => {
  const garmin = "2026-08-30T08:28:54.0";
  const strava = "2026-08-30T08:28:54Z";
  assert.equal(stundeAus(garmin), 8);
  assert.equal(stundeAus(strava), 8);
  assert.equal(stundeAus(garmin), stundeAus(strava), "dieselbe Wanduhrzeit muss dieselbe Stunde ergeben");
});

test("das ist NICHT selbstverstaendlich — new Date() macht es je nach Zeitzone anders", () => {
  // Die Gegenprobe zur Regel oben. Sie belegt, dass der alte Weg von der
  // Serverzeitzone abhing: laeuft dieser Test irgendwo ausser in UTC, gehen
  // die beiden Werte auseinander. In UTC sind sie gleich — dann sagt der Test
  // nichts, und das ist ehrlich so vermerkt statt uebersprungen.
  const alt = (s) => new Date(s).getHours();
  const inUtc = new Date().getTimezoneOffset() === 0;
  if (inUtc) {
    assert.equal(alt("2026-08-30T08:28:54.0"), alt("2026-08-30T08:28:54Z"), "in UTC fallen beide zusammen");
  } else {
    assert.notEqual(
      alt("2026-08-30T08:28:54.0"),
      alt("2026-08-30T08:28:54Z"),
      "ausserhalb UTC weichen sie ab — genau das war der latente Fehler",
    );
  }
  // Und unabhaengig davon: der neue Weg ist in JEDER Zeitzone stabil.
  assert.equal(stundeAus("2026-08-30T08:28:54.0"), 8);
  assert.equal(stundeAus("2026-08-30T08:28:54Z"), 8);
});

test("stundeAus verkraftet Randfaelle, statt zu raten", () => {
  assert.equal(stundeAus("2026-08-30 08:28:54"), 8, "Leerzeichen statt T (manche Anbieter)");
  assert.equal(stundeAus("2026-08-30T00:00:00"), 0, "Mitternacht ist eine gueltige Stunde, nicht falsy");
  assert.equal(stundeAus("2026-08-30T23:59:59"), 23);
  assert.equal(stundeAus(null), null);
  assert.equal(stundeAus(undefined), null);
  assert.equal(stundeAus(""), null);
  assert.equal(stundeAus("2026-08-30"), null, "ohne Uhrzeit wird nichts erfunden");
  assert.equal(stundeAus("Unsinn"), null);
  assert.equal(stundeAus("2026-08-30T99:00:00"), null, "unmoegliche Stunde wird verworfen");
});

test("AM/PM: mit Startzeit wird zugeordnet, ohne wird ehrlich unsicher", () => {
  const geplant = [
    { date: "2026-08-30", day: "So", title: "Longrun", slot: "am" },
    { date: "2026-08-30", day: "So", title: "Kraft", slot: "pm" },
  ];
  const morgens = { date: "2026-08-30", title: "Lauf", distanceKm: 20, durationMin: 100, startZeit: "2026-08-30T07:15:00Z" };
  const abends = { date: "2026-08-30", title: "Gym", distanceKm: 0, durationMin: 45, startZeit: "2026-08-30T18:40:00.0" };

  const mit = comparePlanToActual(geplant, [morgens, abends]);
  const am = mit.find((t) => t.planned.includes("Longrun"));
  const pm = mit.find((t) => t.planned.includes("Kraft"));
  assert.equal(am.outcome, "gemacht", "die Morgeneinheit bekommt den Morgenlauf");
  assert.equal(pm.outcome, "gemacht", "die Abendeinheit bekommt das Gym");
  // Und zwar JEDE ihre eigene — nicht beide dieselbe Liste.
  assert.ok(am.actual?.includes("Lauf"), `Morgeneinheit bekam: ${am.actual}`);
  assert.ok(pm.actual?.includes("Gym"), `Abendeinheit bekam: ${pm.actual}`);
  assert.ok(!am.actual?.includes("Gym"), "die Abendeinheit darf nicht der Morgeneinheit zugeschlagen werden");

  // Fehlt bei EINER Zeile die Zeit, entscheidet seit dem 02.09. die SPORTART
  // (lib/sportFamilie.ts): "Gym" ist Kraft, "Lauf" ist Lauf — das Gym gehoert
  // also auch ohne Uhrzeit zur Krafteinheit. Vorher bekamen beide dieselbe
  // Liste, und das Dashboard sagte "Alles gemacht", obwohl das Krafttraining
  // noch ausstand.
  const ohne = comparePlanToActual(geplant, [morgens, { ...abends, startZeit: null }]);
  assert.ok(ohne.find((t) => t.planned === "Longrun")?.actual?.includes("Lauf"));
  assert.ok(!ohne.find((t) => t.planned === "Longrun")?.actual?.includes("Gym"), "die Sportart trennt auch ohne Uhrzeit");
  assert.ok(ohne.find((t) => t.planned === "Kraft")?.actual?.includes("Gym"));

  // Die dokumentierte Regel gilt weiter, wo die Sportart NICHT trennt: zwei
  // Laufeinheiten und ein Lauf ohne Zeit — dann wird nicht geraten, beide
  // bekommen dieselbe Liste.
  const zweiLaeufe = [
    { date: "2026-08-30", day: "So", title: "Longrun", slot: "am" },
    { date: "2026-08-30", day: "So", title: "Tempolauf", slot: "pm" },
  ];
  const unklar = comparePlanToActual(zweiLaeufe, [morgens, { ...morgens, title: "Lauf 2", startZeit: null }]);
  assert.equal(unklar[0].actual, unklar[1].actual, "ohne vollständige Zeiten wird nicht zugeordnet");
});

test("ein normaler Tag mit EINER Einheit verhaelt sich unveraendert", () => {
  // REGRESSION: die Zuordnung greift nur bei zwei geplanten Einheiten. Der
  // Normalfall darf von alldem nichts merken — auch ohne Startzeit.
  const geplant = [{ date: "2026-08-29", day: "Sa", title: "Longrun", slot: "ganztags" }];
  const gemacht = [{ date: "2026-08-29", title: "Lauf", distanceKm: 22, durationMin: 110, startZeit: null }];
  const r = comparePlanToActual(geplant, gemacht);
  assert.equal(r.length, 1);
  assert.equal(r[0].outcome, "gemacht");
});

// ── WAECHTER ──────────────────────────────────────────────────────────────
//
// Die Spalte nuetzt nichts, wenn die Mapper sie nicht fuellen — und ein
// falscher Wert waere schlimmer als keiner. Beides haelt dieser Test fest.
test("Garmin und Strava fuellen started_at", () => {
  const strava = readFileSync(new URL("../lib/strava.ts", import.meta.url), "utf8");
  assert.match(strava, /startedAt: a\.start_date_local/, "Strava muss seine Ortszeit mitgeben");

  const garmin = readFileSync(new URL("../lib/garminConnect.ts", import.meta.url), "utf8");
  assert.match(garmin, /startedAt: a\.startTimeLocal/, "Garmin muss seine Ortszeit mitgeben");
});

test("die absoluten Quellen reichen KEINE Startzeit an die Aktivitaeten weiter", () => {
  // WHOOP, Polar und Apple Health liefern ABSOLUTE Zeitstempel. Ohne
  // Umrechnung in die Zone des Athleten wuerde eine 13-Uhr-Einheit in Zuerich
  // als 11 Uhr dastehen und als Morgeneinheit gelten — die AM/PM-Zuordnung
  // kippte lautlos.
  //
  // Geprueft wird der uebergebene Objekt-Literal, nicht die Datei: Apple
  // Health hat ein internes Feld dieses Namens (AppleHealthWorkout.startedAt,
  // ein Date), das dort voellig zu Recht steht — es wird beim Mappen bewusst
  // NICHT durchgereicht, sondern nur ueber zurichDayKey in `date` verwandelt.
  // Ein Dateitext-Vergleich haette daran haengenbleiben (beim ersten Anlauf
  // dieses Tests genau so passiert).
  const stellen = [
    ["../app/api/connections/apple-health/ingest/route.ts", "Apple Health"],
    ["../lib/whoop.ts", "WHOOP"],
    ["../lib/polar.ts", "Polar"],
    ["../lib/suunto.ts", "Suunto"],
  ];
  for (const [pfad, name] of stellen) {
    const quelle = readFileSync(new URL(pfad, import.meta.url), "utf8");
    // Das Objekt, das in activities landet, traegt IMMER externalId und date.
    // Von dort bis zur schliessenden Klammer darf kein startedAt stehen.
    for (const block of quelle.matchAll(/externalId:[\s\S]{0,900}?source:/g)) {
      assert.doesNotMatch(
        block[0],
        /\bstartedAt:/,
        `${name} liefert absolute Zeitstempel — ohne Umrechnung gehören sie nicht in started_at`,
      );
    }
  }
});

test("started_at ueberlebt den Sync einer Quelle, die keine hat", async () => {
  // DER WICHTIGSTE FALL, und deshalb gegen die echte Datenbank statt gegen den
  // Quelltext: ohne coalesce wuerde der naechste Sync eines Anbieters ohne
  // Startzeit sie loeschen — und die Zuordnung fiele fuer den ganzen Tag auf
  // "unsicher" zurueck, ohne dass irgendwo ein Fehler auftritt. Dieselbe
  // Klasse wie der Vorfall, bei dem ein blindes Ueberschreiben allen 75
  // Aktivitaeten den Puls geloescht hat.
  const userId = await konto();
  try {
    const basis = {
      externalId: "start-test-1",
      date: "2026-08-30",
      title: "Longrun",
      type: "Lauf",
      distanceKm: 20,
      durationMin: 100,
      avgHr: 140,
      avgPaceMinPerKm: 5,
      source: "Garmin",
    };
    await upsertActivities(userId, [{ ...basis, startedAt: "2026-08-30T07:15:00.0" }]);
    assert.equal((await zeile(userId, basis.externalId)).startedAt, "2026-08-30T07:15:00.0");

    // Zweiter Sync durch eine Quelle OHNE Startzeit (z.B. eine manuelle
    // Korrektur oder ein Anbieter, der keine liefert).
    await upsertActivities(userId, [{ ...basis, distanceKm: 21 }]);
    const nachher = await zeile(userId, basis.externalId);
    assert.equal(nachher.startedAt, "2026-08-30T07:15:00.0", "die Startzeit darf NICHT gelöscht werden");
    assert.equal(nachher.distanceKm, 21, "der Rest wird sehr wohl aktualisiert");

    // Und eine NEUE Startzeit gewinnt weiterhin — coalesce blockiert nicht.
    await upsertActivities(userId, [{ ...basis, startedAt: "2026-08-30T07:20:00.0" }]);
    assert.equal((await zeile(userId, basis.externalId)).startedAt, "2026-08-30T07:20:00.0");
  } finally {
    await weg(userId);
  }
});

/** Nur die ausfuehrbaren Zeilen — Kommentare zitieren den alten Zustand absichtlich. */
function ohneKommentare(pfad, praefixe = ["//", "*", "/*"]) {
  return readFileSync(new URL(pfad, import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((z) => !praefixe.some((p) => z.trimStart().startsWith(p)))
    .join("\n");
}

test("es gibt genau EINEN Leser fuer die Startzeit", () => {
  // Der Bestand wurde in Migration 0079 in die Spalte uebernommen. Ein
  // zusaetzlicher Rueckfall auf garmin_detail.startZeit waere ein zweiter
  // Leser fuer denselben Fakt — genau das, was dieses Projekt vermeidet.
  //
  // Geprueft wird auf den CODE, nicht auf den Dateitext: die Begruendungen im
  // Quelltext zitieren den alten Weg woertlich, und ein reiner Textvergleich
  // bliebe daran haengen (beim ersten Anlauf dieses Tests genau so passiert).
  const plan = ohneKommentare("../lib/plan.ts");
  assert.match(plan, /startZeit: a\.startedAt \?\? null/, "getPlanAdherence liest die Spalte");
  assert.doesNotMatch(
    plan,
    /garminDetail\?\.startZeit/,
    "kein Rückfall auf das jsonb-Feld — die Migration hat den Bestand übernommen",
  );
  assert.doesNotMatch(plan, /new Date\(a\.startZeit/, "die Stunde kommt aus der Zeichenkette, nicht aus new Date()");
});

test("die Migration ist rein additiv und traegt den Bestand nach", () => {
  const roh = readFileSync(new URL("../db/migrations/0079_many_texas_twister.sql", import.meta.url), "utf8");
  assert.match(roh, /ADD COLUMN "started_at" text/);
  assert.match(roh, /UPDATE "activities"[\s\S]*garmin_detail"->>'startZeit'/, "der Bestand muss übernommen werden");

  // Auch hier nur die ausfuehrbaren Zeilen (SQL-Kommentare beginnen mit --),
  // und gezielt auf die gefaehrlichen Formen statt auf die Zeichenkette
  // "NOT NULL" — die steht voellig zu Recht in der WHERE-Bedingung.
  const sql = roh
    .split(/\r?\n/)
    .filter((z) => !z.trimStart().startsWith("--"))
    .join("\n");
  assert.doesNotMatch(sql, /\bDROP\b/i, "eine Spalte hinzufügen darf nichts entfernen");
  assert.doesNotMatch(sql, /SET NOT NULL|text NOT NULL/i, "und nichts erzwingen — Bestandszeilen haben keinen Wert");
});
