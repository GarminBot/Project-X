// Die Sperre um die Token-Erneuerung, bei Garmin.
//
// Garmin wird aus mehreren Richtungen gleichzeitig angefasst: der
// 10-Minuten-Takt, der Nachhol-Lauf beim App-Besuch, der Weg auf die Uhr, die
// Knoepfe auf /verbindungen, und jede Anfrage laeuft in ihrem eigenen Prozess.
// Loesen zwei davon dasselbe Erneuerungs-Token ein, lehnt Garmin das zweite ab
// — und ein abgelehntes Token sieht aus wie ein beendeter Zugang.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { garminVerbindung, testUmgebung } = await import("./garminServer.mjs");
testUmgebung();

const { eq } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { connections, users } = await import("../db/schema.ts");
const { beanspruecheTokenRefresh, gibTokenRefreshFrei } = await import("../lib/repo.ts");
const { frischesToken } = await import("../lib/anbieterZugang.ts");
after(() => db.$client.end?.());

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `garmin-${Date.now()}@example.invalid`, name: "Garmintest" })
    .returning({ id: users.id });
  await db.insert(connections).values({ userId: u.id, provider: "garmin", accessTokenEnc: "x" });
  return u.id;
}

test("Garmin-Refresh-Sperre", async (t) => {
  const userId = await testkonto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  await t.test("von fuenf gleichzeitigen Anlaeufen gewinnt genau einer", async () => {
    // Genau das verhindert den zweiten Refresh mit einem verbrauchten Token.
    const ergebnisse = await Promise.all([
      beanspruecheTokenRefresh(userId, "garmin"),
      beanspruecheTokenRefresh(userId, "garmin"),
      beanspruecheTokenRefresh(userId, "garmin"),
      beanspruecheTokenRefresh(userId, "garmin"),
      beanspruecheTokenRefresh(userId, "garmin"),
    ]);
    assert.equal(
      ergebnisse.filter(Boolean).length,
      1,
      `${ergebnisse.filter(Boolean).length} Laeufe haetten gleichzeitig erneuert`,
    );
  });

  await t.test("nach der Freigabe ist wieder einer dran", async () => {
    await gibTokenRefreshFrei(userId, "garmin");
    assert.equal(await beanspruecheTokenRefresh(userId, "garmin"), true);
    await gibTokenRefreshFrei(userId, "garmin");
  });

  await t.test("die Sperre eines ANDEREN Anbieters blockiert Garmin nicht", async () => {
    // Sonst wuerde ein haengender Strava-Refresh den Garmin-Sync mitreissen.
    await db.insert(connections).values({ userId, provider: "strava", accessTokenEnc: "x" });
    assert.equal(await beanspruecheTokenRefresh(userId, "strava"), true);
    assert.equal(await beanspruecheTokenRefresh(userId, "garmin"), true);
    await gibTokenRefreshFrei(userId, "strava");
    await gibTokenRefreshFrei(userId, "garmin");
  });
});

test("fuenf Laeufe mit abgelaufenem Zugang: Garmin wird EINMAL gefragt, alle bekommen dasselbe Token", async (t) => {
  const userId = await testkonto();
  await db.delete(connections).where(eq(connections.userId, userId));
  await db.insert(connections).values(await garminVerbindung(userId, { expiresAt: new Date(Date.now() - 60_000) }));
  const echt = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = echt;
    await db.delete(users).where(eq(users.id, userId));
  });
  let rufe = 0;
  globalThis.fetch = async () => {
    rufe++;
    await new Promise((r) => setTimeout(r, 200));
    return Response.json({ access_token: "erneuert", refresh_token: "naechstes", expires_in: 86_400 });
  };
  const token = await Promise.all(Array.from({ length: 5 }, () => frischesToken(userId, "garmin")));
  assert.equal(rufe, 1);
  assert.deepEqual(new Set(token), new Set(["erneuert"]));
});

test("die Verdrahtung stimmt", async (t) => {
  const ohneKommentare = (p) =>
    readFileSync(new URL(p, import.meta.url), "utf8")
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
      .join("\n");

  await t.test("das Warten auf einen fremden Refresh pollt, statt einmal fest zu warten", () => {
    // Die Wartelogik liegt seit dem Zusammenlegen in lib/anbieterZugang.ts.
    // Der Grund fuer die lange Frist steht dort: mit 2.5 Sekunden erschien auf
    // /verbindungen ein roter Eintrag, obwohl nichts kaputt war und der andere
    // Lauf gerade das Token beschaffte, das gebraucht wurde.
    const code = ohneKommentare("../lib/anbieterZugang.ts");
    assert.ok(!/FREMDER_REFRESH_WARTE_MS/.test(code), "die feste Wartezeit ist zurueck");
    const ab = code.indexOf("export async function frischesToken");
    const abschnitt = code.slice(ab);
    assert.ok(/while \(Date\.now\(\) < bis\)/.test(abschnitt), "es wird nicht gepollt");
    assert.ok(/TOKEN_FRIST_MS/.test(abschnitt), "die Obergrenze ist nicht an die Frist des Gewinners gebunden");
  });

  await t.test("und es gibt sie nur EINMAL", () => {
    // Der eigentliche Punkt des Zusammenlegens. Die Beschaffung stand fuenfmal
    // fast wortgleich in sync.ts und ein sechstes Mal fuer die
    // Live-Werkzeuge — und die Kopien waren bereits auseinandergelaufen (15 s
    // im 500-ms-Takt gegen 30 s im 250-ms-Takt). Wer sie erneut kopiert,
    // faellt hier auf.
    for (const datei of ["../lib/sync.ts", "../lib/live/hilfe.ts"]) {
      const code = ohneKommentare(datei);
      assert.ok(
        !/beanspruecheTokenRefresh|warteAufFremdenRefresh/.test(code),
        `${datei} beschafft wieder selbst ein Token — das gehoert in lib/anbieterZugang.ts`,
      );
    }
  });
});
