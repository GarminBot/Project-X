// Das Streckenbild nach dem Training — und der Wettlauf, der es verschluckt hat.
//
// Gemeldet am 19.09.2026: "ich habe heute einen lauf gemacht, aber ich habe
// kein screenshot von der route bekommen." An den Produktionsdaten auf die
// Millisekunde nachvollzogen ("Kuenten Laufen", Garmin, 6.72 km, 394 Punkte):
//
//   09:30:42.254  Zeile angelegt
//   09:30:43.208  Post-Workout reserviert   ← laedt die Zeile
//   09:30:43.411  Spur geschrieben          ← 203 ms zu spaet
//
// Die Reihenfolge im Code ist richtig (Detail vor Bewertung, in beiden
// Garmin-Pfaden). Aber gewinnt ein ZWEITER, gleichzeitiger Lauf die
// Reservierung, waehrend der erste noch das Detail schreibt, hilft keine
// Reihenfolge: das Objekt im Speicher ist dann aelter als die Datenbank.
//
// Die Zusage hier: die Spur wird beim Bildversand FRISCH gelesen.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

for (const z of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  if (!z.includes("=") || z.trimStart().startsWith("#")) continue;
  const i = z.indexOf("=");
  const k = z.slice(0, i).trim();
  if (!process.env[k]) process.env[k] = z.slice(i + 1).trim().replace(/^["']|["']$/g, "");
}

const { db } = await import("../db/index.ts");
const { activities, users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { getRoutenFuerAktivitaeten } = await import("../lib/repo.ts");
const { waehleSpurFuerBild } = await import("../lib/sync.ts");
const { baueRoute } = await import("../lib/route.ts");

/** Dicht wie eine Garmin-Aufzeichnung. */
const DICHT = baueRoute(
  Array.from({ length: 60 }, (_, i) => ({ lat: 47.4 + i * 0.0006, lon: 8.3 + (i % 7) * 0.0004 })),
  "garmin",
);
/** Duenner, wie Stravas Kopie derselben Runde. */
const DUENN = baueRoute(
  Array.from({ length: 20 }, (_, i) => ({ lat: 47.4 + i * 0.0018, lon: 8.3 + (i % 3) * 0.0009 })),
  "strava",
);

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `bild-${randomUUID()}@example.invalid`, name: "Bild" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}

async function einheit(userId, source, route) {
  const [row] = await db
    .insert(activities)
    .values({
      userId,
      date: new Date().toISOString().slice(0, 10),
      title: "Kuenten Laufen",
      type: "Lauf",
      distanceKm: 6.72,
      durationMin: 38,
      source,
      externalId: `${source}-${randomUUID()}`,
      route: route ?? null,
    })
    .returning({ id: activities.id });
  return row.id;
}

const weg = (userId) => db.delete(users).where(eq(users.id, userId));

test("Die Spur wird beim Bildversand frisch gelesen", async (t) => {
  await t.test("der gemeldete Fall: im Speicher fehlt sie, in der Datenbank steht sie", async () => {
    const userId = await konto();
    try {
      // So lag die Zeile vor, als die Nachricht sie geladen hat.
      const id = await einheit(userId, "Garmin", null);
      const imSpeicher = { id, route: null };

      // 203 ms spaeter schreibt der Detail-Abruf die Spur.
      await db.update(activities).set({ route: DICHT }).where(eq(activities.id, id));

      // Der alte Weg haette hier aufgegeben.
      assert.equal(imSpeicher.route, null, "die Vorbedingung des Fehlers");

      const routen = await getRoutenFuerAktivitaeten(userId, [id]);
      const gewaehlt = waehleSpurFuerBild(id, [id], routen);
      assert.ok(gewaehlt, "die Spur muss gefunden werden");
      assert.equal(gewaehlt.punkte, DICHT.punkte);
    } finally {
      await weg(userId);
    }
  });

  await t.test("eine Zeile ohne Spur liefert nichts — kein erfundenes Bild", async () => {
    const userId = await konto();
    try {
      const id = await einheit(userId, "Garmin", null);
      const routen = await getRoutenFuerAktivitaeten(userId, [id]);
      assert.equal(routen.size, 0);
      assert.equal(waehleSpurFuerBild(id, [id], routen), undefined);
    } finally {
      await weg(userId);
    }
  });

  await t.test("fremde Zeilen kommen nicht mit", async () => {
    const a = await konto();
    const b = await konto();
    try {
      const fremd = await einheit(b, "Garmin", DICHT);
      const routen = await getRoutenFuerAktivitaeten(a, [fremd]);
      assert.equal(routen.size, 0, "die Abfrage muss nach userId filtern");
    } finally {
      await weg(a);
      await weg(b);
    }
  });

  await t.test("ohne ids gar keine Abfrage", async () => {
    const userId = await konto();
    try {
      assert.equal((await getRoutenFuerAktivitaeten(userId, [])).size, 0);
    } finally {
      await weg(userId);
    }
  });
});

test("Welche Spur der Gruppe ins Bild kommt", async (t) => {
  await t.test("die primaere gewinnt, auch wenn die andere dichter ist", async () => {
    // Die Quellen-Prioritaet gilt hier genauso wie im Rest der Nachricht.
    const userId = await konto();
    try {
      const garmin = await einheit(userId, "Garmin", DUENN);
      const strava = await einheit(userId, "Strava", DICHT);
      const routen = await getRoutenFuerAktivitaeten(userId, [garmin, strava]);
      const gewaehlt = waehleSpurFuerBild(garmin, [garmin, strava], routen);
      assert.equal(gewaehlt.punkte, DUENN.punkte, "die primaere Zeile bestimmt die Spur");
    } finally {
      await weg(userId);
    }
  });

  await t.test("fehlt sie, kommt die dichteste der Gruppe", async () => {
    // Der live beobachtete Fall: Garmins Detail-Abruf war noch nicht durch,
    // die Strava-Kopie kam eine Minute spaeter mit ihrer eigenen Spur.
    const userId = await konto();
    try {
      const garmin = await einheit(userId, "Garmin", null);
      const strava = await einheit(userId, "Strava", DICHT);
      const dritte = await einheit(userId, "Apple Health", DUENN);
      const routen = await getRoutenFuerAktivitaeten(userId, [garmin, strava, dritte]);
      const gewaehlt = waehleSpurFuerBild(garmin, [garmin, strava, dritte], routen);
      assert.equal(gewaehlt.punkte, DICHT.punkte, "die dichteste der uebrigen");
    } finally {
      await weg(userId);
    }
  });

  await t.test("hat niemand eine Spur, gibt es kein Bild", () => {
    assert.equal(waehleSpurFuerBild("a", ["a", "b"], new Map()), undefined);
  });
});

test("Der Bildversand haengt nicht mehr am geladenen Objekt", () => {
  // Waechter gegen einen Rueckfall: die Bedingung darf NICHT wieder auf
  // `primary.route` pruefen, und die Spur muss aus der frischen Abfrage
  // kommen.
  const quelle = readFileSync("lib/sync.ts", "utf8");
  const start = quelle.indexOf("Das Bild nach der Einheit hinterher");
  assert.ok(start > 0, "der Bildversand wurde umbenannt — Suchmuster pruefen");
  const block = quelle.slice(start, start + 2000);
  assert.doesNotMatch(
    block,
    /&&\s*primary\.route/,
    "der Versand haengt wieder am geladenen Objekt statt an der Datenbank",
  );
  assert.match(block, /getRoutenFuerAktivitaeten/, "die Spur wird nicht frisch gelesen");
  assert.match(block, /waehleSpurFuerBild/, "die Auswahlregel wird nicht benutzt");
});
