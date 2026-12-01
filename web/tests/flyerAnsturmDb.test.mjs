// Der Ansturm nach dem Flyer (5.12.2026) gegen die ECHTE lokale Datenbank:
// die Zaehler selbst, die Strava-Plaetze je Athlet und der Morgengruss fuer
// Konten ohne Messenger. Die Verdrahtung prueft flyerAnsturm.test.mjs.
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
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq, sql } = await import("drizzle-orm");
const { upsertConnection } = await import("../lib/repo.ts");
const { pruefeUndZaehle, limitZuruecksetzen, SIGNUP_REGEL, SIGNUP_ADRESSE_REGEL, GARMIN_LOGIN_REGEL } = await import("../lib/rateLimit.ts");
const { stravaPlaetzeFrei, stravaVollFuer } = await import("../lib/stravaKapazitaet.ts");
const { zustellwege } = await import("../lib/deliver.ts");

async function konto({ setupVorTagen = null } = {}) {
  const [u] = await db.insert(users).values({ email: `ansturm-${randomUUID()}@example.invalid`, name: "Ansturm" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    setupCompletedAt: setupVorTagen == null ? null : new Date(Date.now() - setupVorTagen * 86_400_000),
  });
  return u.id;
}
const weg = (...ids) => Promise.all(ids.map((id) => db.delete(users).where(eq(users.id, id))));
const zaehlerWeg = (bucket, schluessel) => db.execute(sql`delete from rate_limits where bucket = ${bucket} and schluessel = ${schluessel}`);

/** n Versuche hintereinander; gibt zurueck, der wievielte als erster gesperrt war (oder null). */
async function ersterGesperrter(bucket, schluessel, regel, n) {
  for (let i = 1; i <= n; i++) {
    const stand = await pruefeUndZaehle(bucket, schluessel, regel, "sperren");
    if (!stand.erlaubt) return i;
  }
  return null;
}

test("Registrierung: sechzig hinter derselben IP gehen durch, die einundsechzigste wartet", async () => {
  const ip = `203.0.113.${Math.floor(Math.random() * 250)}-${randomUUID()}`;
  try {
    // Gegen die Zahl des Anlasses, nicht gegen die Konstante: mit der
    // Konstante allein bliebe dieser Test bei einer Rueckkehr auf 5 gruen.
    // Seit dem 01.12.2026 sechzig (Mobilfunk-NAT am Chlauslauf), vorher zwanzig.
    const erster = await ersterGesperrter("signup", ip, SIGNUP_REGEL, 70);
    assert.ok(erster === null || erster > 60, `schon die ${erster}. Registrierung hinter derselben IP wartet`);
    assert.equal(erster, SIGNUP_REGEL.maxVersuche + 1);
  } finally {
    await zaehlerWeg("signup", ip);
  }
});

test("Registrierung: dieselbe Adresse hoechstens fuenfmal in der Stunde", async () => {
  const adresse = `skript-${randomUUID()}@example.invalid`;
  try {
    assert.equal(await ersterGesperrter("signup-adresse", adresse, SIGNUP_ADRESSE_REGEL, 6), 6);
  } finally {
    await zaehlerWeg("signup-adresse", adresse);
  }
});

test("Garmin verbinden: der vierte Anlauf in 30 Minuten wartet — nach einem Erfolg (Zuruecksetzen) geht es sofort wieder", async () => {
  const userId = randomUUID();
  try {
    assert.equal(await ersterGesperrter("garmin-login", userId, GARMIN_LOGIN_REGEL, 4), 4);
    await limitZuruecksetzen("garmin-login", userId);
    assert.equal((await pruefeUndZaehle("garmin-login", userId, GARMIN_LOGIN_REGEL)).erlaubt, true);
  } finally {
    await zaehlerWeg("garmin-login", userId);
  }
});

test("Strava voll: ein NEUER Athlet bekommt keinen Platz mehr, ein schon verbundener darf neu verbinden (Schreibrecht)", async () => {
  const vorher = process.env.STRAVA_KAPAZITAET;
  const verbunden = await konto();
  const neu = await konto();
  try {
    await upsertConnection(verbunden, "strava", { externalId: `strava-${randomUUID()}` });
    // Mindestens diese eine Strava-Verbindung gibt es — mit Kapazitaet 1 ist
    // die App voll, egal was parallel laufende Tests anlegen.
    process.env.STRAVA_KAPAZITAET = "1";
    assert.equal(await stravaPlaetzeFrei(), 0);
    assert.equal(await stravaVollFuer(neu), true, "der neue Athlet muss 'voll' lesen");
    assert.equal(await stravaVollFuer(verbunden), false, "wer schon verbunden ist, belegt seinen Platz bereits");
    process.env.STRAVA_KAPAZITAET = "100000";
    assert.equal(await stravaVollFuer(neu), false);
  } finally {
    if (vorher === undefined) delete process.env.STRAVA_KAPAZITAET;
    else process.env.STRAVA_KAPAZITAET = vorher;
    await weg(verbunden, neu);
  }
});

test("Ohne Messenger: wer die Einrichtung vor zwei Tagen abschloss, bekommt den versprochenen Morgengruss im Web-Chat", async () => {
  const frisch = await konto({ setupVorTagen: 2 });
  const alt = await konto({ setupVorTagen: 20 });
  const nie = await konto();
  try {
    const w = await zustellwege(frisch);
    assert.equal(w.moeglich, true, "Einrichtung abgeschlossen, nie geschrieben — galt bisher als unbenutzt");
    assert.equal(w.nurWebChat, true);
    // Die Kostenbremse bleibt: nach zwei Wochen ohne Lebenszeichen nichts mehr.
    assert.equal((await zustellwege(alt)).moeglich, false);
    assert.equal((await zustellwege(nie)).moeglich, false);
  } finally {
    await weg(frisch, alt, nie);
  }
});
