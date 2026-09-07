// Der Eisen-Hinweis (RF-11) kommt im TATSAECHLICH ans Modell gehenden Text an.
//
// Die Modul-Tests (tests/eisen.test.mjs) belegen die Regel. Dieser Test belegt
// die Verdrahtung: gegen die echte lokale Datenbank, ueber buildAthleteContext,
// also denselben Weg wie der Chat.
//
// Ohne ihn waere "der Coach schlaegt jetzt den Eisen-Check vor" eine Aussage
// ueber eine Funktion, die niemand aufruft — genau der Zustand, in dem
// lib/kontextBausteine.ts seit Monaten steht.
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
const { eq } = await import("drizzle-orm");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
const { lastDaysZurich } = await import("../lib/time.ts");

const TAGE = lastDaysZurich(30).days;
const HEUTE = TAGE[TAGE.length - 1];

async function konto(sex) {
  const [u] = await db
    .insert(users)
    .values({ email: `eisen-${randomUUID()}@example.invalid`, name: "Eisen" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  await updateAthleteProfile(u.id, { birthYear: 1996, heightCm: 168, sex });
  return u.id;
}
const weg = (userId) => db.delete(users).where(eq(users.id, userId));

/**
 * Gesundheitszeilen mit Blutungseintraegen. Direkt gebaut statt ueber den
 * Ingest: geprueft wird hier die Kontext-Ausgabe, nicht das Einwilligungstor
 * (das haben tests/zyklusMerge und tests/art9Felder).
 */
function healthDays(episoden) {
  // ZWEI GETRENNTE PERIODEN, nicht zwei Tage. Die erste Fassung dieses
  // Fixtures markierte zwei aufeinanderfolgende Tage — genau die
  // Konstellation, die eine ganz normale Periode hat und die deshalb bewusst
  // nicht mehr ausloest (siehe BLUTUNG_STARK_EPISODEN).
  const stark = new Set();
  for (let e = 0; e < episoden; e++) {
    stark.add(TAGE.length - 1 - e * 28);
    stark.add(TAGE.length - 2 - e * 28);
  }
  return TAGE.map((date, i) => ({
    date,
    source: "Manuell",
    sleepHours: 7.5,
    menstrualFlow: stark.has(i) ? "stark" : null,
  }));
}

async function kontext(userId, tage) {
  const profile = await getAthleteProfile(userId);
  return buildAthleteContext({
    profile,
    memory: [],
    activities: [],
    healthDays: tage,
    // Seit dem 07.09.2026 Pflicht: der Kontext leitet das Fenster nicht mehr
    // aus healthDays ab (das war der 60-Tage-Rueckfall). Hier ist dasselbe
    // Fixture die Quelle — genau wie getZyklusTage es aus health_metrics
    // liefern wuerde.
    zyklusTage: tage.filter((h) => h.menstrualFlow != null).map((h) => ({ date: h.date, fluss: h.menstrualFlow })),
    races: [],
    plan: [],
    compact: true,
    mahlzeitenFenster: [],
  });
}

test("zwei starke Perioden bringen den Eisen-Block in den Kontext", async () => {
  const userId = await konto("w");
  try {
    const text = await kontext(userId, healthDays(2));
    assert.ok(text.includes("## Eisen"), "der Block fehlt im Kontext");
    assert.match(text, /Ferritin/);
    assert.match(text, /GRENZE/, "die Dosierungs-Grenze muss mitgehen");
  } finally {
    await weg(userId);
  }
});

test("ohne Anlass steht nichts davon im Kontext", async () => {
  const userId = await konto("w");
  try {
    const text = await kontext(userId, healthDays(0));
    assert.ok(!text.includes("## Eisen"), "ein Hinweis ohne Anlass waere eine Unterstellung");
  } finally {
    await weg(userId);
  }
});

test("Regression: fuer einen Mann aendert dieselbe Datenlage nichts", async () => {
  const userId = await konto("m");
  try {
    const text = await kontext(userId, healthDays(2));
    assert.ok(!text.includes("## Eisen"));
  } finally {
    await weg(userId);
  }
});

test("die Dosierungs-Grenze steht im System-Prompt praeziser da als vorher", async () => {
  const { SUPPLEMENT_GRENZE } = await import("../lib/nutritionRules.ts");
  // Die alte Fassung verbot jede Eisen-AUSSAGE und haette RF-11 im selben
  // Prompt wieder aufgehoben. Die Trennlinie des Dokuments (Zeile 234) ist
  // eine andere: Messung ja, Dosierung nein.
  assert.match(SUPPLEMENT_GRENZE, /KEIN Praeparat und KEINE Dosis/);
  assert.match(SUPPLEMENT_GRENZE, /MESSUNG/);
  assert.match(SUPPLEMENT_GRENZE, /RF-11/);
});

// ── Der Hoehen-Hinweis muss VOR dem Lager stehen, nicht darin ─────────────

test("der Hinweis nennt den Lagerbeginn und schweigt, sobald sie im Lager ist", async () => {
  const { HOEHE_LAGER_AB_TAGE } = await import("../lib/mx.ts");
  const userId = await konto("w");
  try {
    const profile = await getAthleteProfile(userId);
    const inTagen = (n) =>
      new Date(Date.parse(`${HEUTE}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

    const mitRennen = (tageBisRennen) =>
      buildAthleteContext({
        profile,
        memory: [],
        activities: [],
        healthDays: healthDays(0),
        zyklusTage: [],
        races: [
          {
            id: "r1",
            date: inTagen(tageBisRennen),
            name: "Hoehenrennen",
            priority: "A",
            vorbereitung: "hoehe",
            sport: "laufsport",
          },
        ],
        plan: [],
        compact: true,
        mahlzeitenFenster: [],
      });

    // Das Lager beginnt HOEHE_LAGER_AB_TAGE vor dem Rennen. 42 Tage davor ist
    // der Hinweis faellig — und er muss die 42 nennen, nicht die 91.
    const frueh = mitRennen(HOEHE_LAGER_AB_TAGE + 42);
    assert.ok(frueh.includes("## Eisen"), "der Hinweis fehlt, obwohl er faellig ist");
    assert.match(frueh, /In 42 Tagen beginnt/);
    assert.doesNotMatch(frueh, new RegExp("In " + (HOEHE_LAGER_AB_TAGE + 42) + " Tagen"));

    // Genau das war der Fehler: 40 Tage vor dem RENNEN ist sie laut derselben
    // Zeitschiene mitten im Lager. Vorher stand dort "steht an … jetzt bleibt
    // noch Zeit".
    const imLager = mitRennen(40);
    assert.ok(!imLager.includes("## Eisen"), "im laufenden Lager darf kein 'beginnt bald' mehr kommen");
  } finally {
    await weg(userId);
  }
});
