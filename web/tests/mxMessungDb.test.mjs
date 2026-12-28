// R-55 / R-56 end-to-end: vom Werkzeug-Aufruf bis in den Faktenblock nach
// dem Training — gegen die echte lokale Datenbank.
//
// Die Stellen, an denen der Weg lautlos reissen kann:
//   1. Die Spalte fehlt in KONTEXT_SPALTEN — dann sieht die Muster-Erkennung
//      ausserhalb der neuesten Zeilen gar keine Griffkraft.
//   2. Der Parametertyp von describeCompletedWorkout kennt das Feld nicht.
//      Der Typ ist ein Objektliteral; ein fehlendes Feld verschwindet dort
//      lautlos (so ist schon einmal outcomeNote verlorengegangen).
//   3. Der Schreibpfad ERSETZT statt zu mergen — dann loescht der Wert nach
//      zehn Minuten die Messung von vor der Moto.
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
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq, and } = await import("drizzle-orm");
const { executeTrainingLogTool } = await import("../lib/trainingLogTool.ts");
const { getActivities, DETAIL_ZEILEN } = await import("../lib/repo.ts");
const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = todayIsoZurich();

async function testkonto() {
  const id = randomUUID();
  await db.insert(users).values({ id, email: `mx-${id}@test.invalid`, name: "MX-Test" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "mx", level: "amateur" });
  return id;
}
const weg = (id) => db.delete(users).where(eq(users.id, id));

/** Eine Moto mit zehn Runden, die letzten fuenf langsamer. */
async function saeeMoto(id) {
  const [row] = await db
    .insert(activities)
    .values({
      userId: id,
      date: HEUTE,
      title: "Kuenten Mo",
      type: "other",
      durationMin: 25,
      distanceKm: 0,
      source: "Garmin",
      externalId: `mx-${randomUUID()}`,
      avgHr: 168,
      garminDetail: {
        runden: [100, 101, 99, 100, 100, 106, 107, 105, 106, 106].map((s, i) => ({
          sekunden: s,
          puls: [150, 151, 149, 150, 150, 152, 151, 153, 152, 152][i],
        })),
      },
    })
    .returning({ id: activities.id });
  return row.id;
}

test("Griffkraft kommt ueber log_training herein und wird gerechnet", async () => {
  const id = await testkonto();
  try {
    const aktId = await saeeMoto(id);
    const antwort = await executeTrainingLogTool(id, {
      action: "rate",
      activityId: aktId,
      rpe: 8,
      mx: {
        gripLinksPre: 50,
        gripLinksPost: 40,
        gripRechtsPre: 54,
        gripRechtsPost: 45,
        baustein: "MX09",
      },
    });
    assert.match(antwort, /Griffkraft/);
    assert.match(antwort, /MX09/);

    const [r] = await db.select().from(activities).where(eq(activities.id, aktId));
    assert.equal(r.rpe, 8, "das RPE muss weiterhin in seiner eigenen Spalte landen");
    assert.equal(r.mxMessung.gripLinksPre, 50);
    assert.equal(r.mxMessung.gripRechtsPost, 45);
    assert.equal(r.mxMessung.baustein, "MX09");
  } finally {
    await weg(id);
  }
});

test("der Wert nach zehn Minuten ergaenzt, statt die erste Messung zu loeschen", async () => {
  const id = await testkonto();
  try {
    const aktId = await saeeMoto(id);
    await executeTrainingLogTool(id, {
      action: "rate",
      activityId: aktId,
      mx: { gripLinksPre: 50, gripLinksPost: 40 },
    });
    // Zehn Minuten spaeter, zweiter Aufruf.
    await executeTrainingLogTool(id, {
      action: "rate",
      activityId: aktId,
      mx: { gripLinksPlus10: 46 },
    });

    const [r] = await db.select().from(activities).where(eq(activities.id, aktId));
    assert.equal(r.mxMessung.gripLinksPre, 50, "die erste Messung wurde geloescht — der Schreibpfad ersetzt statt zu mergen");
    assert.equal(r.mxMessung.gripLinksPost, 40);
    assert.equal(r.mxMessung.gripLinksPlus10, 46);
  } finally {
    await weg(id);
  }
});

test("unplausible Werte werden abgelehnt — und nichts wird gespeichert", async () => {
  const id = await testkonto();
  try {
    const aktId = await saeeMoto(id);
    const antwort = await executeTrainingLogTool(id, {
      action: "rate",
      activityId: aktId,
      mx: { gripLinksPre: 500, gripRechtsPre: 54 },
    });
    assert.match(antwort, /unplausibel/);

    const [r] = await db.select().from(activities).where(eq(activities.id, aktId));
    assert.equal(r.mxMessung, null, "eine halbe Messung darf nicht entstehen");
  } finally {
    await weg(id);
  }
});

test("ein erfundener Baustein wird abgelehnt", async () => {
  const id = await testkonto();
  try {
    const aktId = await saeeMoto(id);
    const antwort = await executeTrainingLogTool(id, {
      action: "rate",
      activityId: aktId,
      mx: { baustein: "MX99" },
    });
    assert.match(antwort, /kein Baustein/);
    assert.match(antwort, /MX01 bis MX12/);
  } finally {
    await weg(id);
  }
});

test("die Messung ueberlebt den schlanken Abruf der Aktivitaetsliste", async () => {
  const id = await testkonto();
  try {
    const aktId = await saeeMoto(id);
    await executeTrainingLogTool(id, {
      action: "rate",
      activityId: aktId,
      mx: { gripLinksPre: 50, gripLinksPost: 40 },
    });

    // DIE EINHEIT MUSS AUS DEM DETAIL-FENSTER FALLEN.
    //
    // getActivities laedt nur die DETAIL_ZEILEN neuesten Zeilen mit vollem
    // jsonb; alles davor kommt ueber die schlanke Spaltenliste. Ein Test mit
    // einer einzigen Einheit blieb deshalb gruen, auch als mxMessung aus
    // KONTEXT_SPALTEN entfernt war — er mass die falsche Haelfte.
    for (let i = 1; i <= DETAIL_ZEILEN + 2; i++) {
      await db.insert(activities).values({
        userId: id,
        date: shiftIsoDate(HEUTE, i),
        title: "Fuellzeile",
        type: "Rad",
        durationMin: 30,
        distanceKm: 10,
        source: "Garmin",
        externalId: `fuell-${i}-${randomUUID()}`,
      });
    }

    const liste = await getActivities(id, 200);
    const meine = liste.find((a) => a.id === aktId);
    assert.ok(meine, "Einheit nicht in der Liste");
    const platz = liste.findIndex((a) => a.id === aktId);
    assert.ok(
      platz >= DETAIL_ZEILEN,
      `die Einheit liegt auf Platz ${platz} und damit noch im Detail-Fenster — der Test misst die falsche Haelfte`,
    );
    assert.equal(meine.mxMessung?.gripLinksPre, 50, "mxMessung fehlt in der schlanken Abfrage");
  } finally {
    await weg(id);
  }
});
test("Kennzahlen und Muster stehen im Faktenblock nach dem Training", async () => {
  const { describeCompletedWorkout } = await import("../lib/sync.ts");
  const block = describeCompletedWorkout(
    {
      title: "Kuenten Mo",
      date: HEUTE,
      type: "other",
      distanceKm: 0,
      durationMin: 25,
      avgHr: 168,
      avgPaceMinPerKm: null,
      garminDetail: {
        runden: [100, 101, 99, 100, 100, 106, 107, 105, 106, 106].map((s, i) => ({
          sekunden: s,
          puls: [150, 151, 149, 150, 150, 152, 151, 153, 152, 152][i],
        })),
      },
      mxMessung: { gripLinksPre: 50, gripLinksPost: 39, baustein: "MX09" },
    },
    ["Garmin"],
    [],
    [],
  );

  assert.match(block, /Runden-Kennzahlen/);
  assert.match(block, /Lap Decay/);
  assert.match(block, /Griffkraft/);
  assert.match(block, /Muster A/, "Lap Decay hoch + Grip hoch + Puls stabil ist Muster A");
  assert.match(block, /Hypothese/, "die Leitplanken aus R-57 fehlen");
  assert.match(block, /MX09/);
});

test("Eine Radfahrt als Ersatz fuer den Fahrtag bekommt keine Runden-Kennzahlen (28.12.2026)", async () => {
  const { describeCompletedWorkout } = await import("../lib/sync.ts");
  const block = (type, title) =>
    describeCompletedWorkout(
      {
        title, date: HEUTE, type, distanceKm: 0, durationMin: 25, avgHr: 168, avgPaceMinPerKm: null,
        garminDetail: { runden: [100, 101, 99, 100, 100, 106, 107, 105, 106, 106].map((s) => ({ sekunden: s, puls: 150 })) },
      },
      ["Garmin"], [], [],
    );
  assert.match(block("other", "Ortsname Mo"), /Runden-Kennzahlen/);
  assert.match(block("motocross_v2", "Harte Intervalle – MX-Ersatz"), /Runden-Kennzahlen/, "nennt die Uhr Motocross, ist er gefahren");
  for (const typ of ["indoor_cycling", "indoor_rowing", "other"]) {
    assert.doesNotMatch(block(typ, "Harte Intervalle – MX-Ersatz"), /Runden-Kennzahlen|Lap Decay|Muster [A-D]/, typ);
  }
});
