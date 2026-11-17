// Die Sichtgrenze — was die App ohne Coach zeigt (16.11.2026).
//
// Fynn: „mit dem mcp soll lediglich die verbindung gehen, sonst nichts, also
// kein analyse etc. pp“. Ruht der Sync (lib/probezeit.ts syncRuht), zeigt die
// App den Stand bis zu seinem letzten Tag (sichtBis). Was danach ankommt —
// weil ein Abo fuer KI-Apps den Sync am Leben haelt, weil Apple Health und
// Strava von selbst liefern —, geht nur an die KI-App. So schaltet das kleine
// Abo in der App nichts frei, und wer ganz ohne Abo ist, sieht nicht mehr.
//
// Drei Teile: die Regel (rein), die Lader gegen die echte Datenbank (die
// Grenze gilt IN der Abfrage, vor dem limit) und ein Waechter ueber app/ und
// components/: wer synchronisierte Daten zeigt, gibt die Grenze mit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
delete process.env.COACH_PROBEZEIT_AKTIV;

const { probezeitLage, probezeitText, sichtBis, syncRuht, probezeitCacheLeeren, SYNC_NACHLAUF_TAGE } = await import("../lib/probezeit.ts");
const { ladeSicht, imSichtfenster, sichtSatz, OHNE_GRENZE } = await import("../lib/sichtgrenze.ts");
const { LEERES_ABO } = await import("../lib/abo.ts");
const { shiftIsoDate, todayIsoZurich, zonenTeile } = await import("../lib/time.ts");

const AN = { COACH_PROBEZEIT_AKTIV: "1" };
const AUS = {};

// Ein Bestandskonto (30 Tage, registriert vor dem Stichtag), Abschluss am 1. September.
const ANKER = { setupCompletedAt: new Date("2026-09-01T07:00:00Z"), registriertAm: new Date("2026-08-20T08:00:00Z"), timezone: "Europe/Zurich" };

test("die Regel: eine Grenze nur, wenn der Sync ruht", async (t) => {
  await t.test("Tag 45, Schalter an: die App zeigt bis zum letzten Sync-Tag (14.10.)", () => {
    const lage = probezeitLage({ ...ANKER, heute: "2026-10-15" });
    assert.equal(lage.status, "abgelaufen");
    assert.equal(syncRuht(lage, AN), true);
    assert.equal(sichtBis(lage, AN), "2026-10-14");
  });

  await t.test("ohne Grenze: Schalter aus, Probezeit, Nachlauf, Abo, Pause, Freischaltung, keine Einrichtung", () => {
    assert.equal(sichtBis(probezeitLage({ ...ANKER, heute: "2026-12-01" }), AUS), null, "ohne Schalter wirkt nichts");
    assert.equal(sichtBis(probezeitLage({ ...ANKER, heute: "2026-09-20" }), AN), null, "Probezeit laeuft");
    assert.equal(sichtBis(probezeitLage({ ...ANKER, heute: "2026-10-14" }), AN), null, "letzter Tag des Nachlaufs");
    assert.equal(sichtBis(probezeitLage({ ...ANKER, heute: "2026-12-01", aboAktiv: true }), AN), null, "Abo");
    assert.equal(sichtBis(probezeitLage({ ...ANKER, heute: "2026-12-01", freiDauerhaft: true }), AN), null, "dauerhaft frei");
    assert.equal(sichtBis(probezeitLage({ ...ANKER, setupCompletedAt: null, heute: "2026-12-01" }), AN), null, "keine Einrichtung");
    assert.equal(sichtBis({ status: "pausiert", abo: {}, bis: "2027-01-01" }, AN), null, "Abo-Pause: der Sync laeuft weiter");
    assert.equal(sichtBis(null, AN), null);
  });

  await t.test("nach einer Freischaltung zaehlt ihr Ende, wie beim Sync", () => {
    const lage = probezeitLage({ ...ANKER, freiBis: new Date("2026-11-01T11:00:00Z"), heute: "2026-11-20" });
    assert.equal(sichtBis(lage, AN), "2026-11-15");
  });
});

test("ein beendetes Abo ist ein letzter freier Tag — der Sync laeuft 14 Tage weiter, die Grenze steht dahinter", async (t) => {
  // Probezeit im September, danach ein Jahr Abo bis zum 01.10.2027.
  const abo = { ...LEERES_ABO, status: "canceled", bis: new Date("2027-10-01T10:00:00Z"), plan: "jahr" };

  await t.test("vorher stand das Ende der Probezeit da — das bezahlte Jahr waere verborgen gewesen", () => {
    const lage = probezeitLage({ ...ANKER, abo, heute: "2027-11-01" });
    assert.equal(lage.status, "abgelaufen");
    assert.equal(lage.syncBis, shiftIsoDate("2027-10-01", SYNC_NACHLAUF_TAGE));
    assert.equal(sichtBis(lage, AN), "2027-10-15");
  });

  await t.test("im Nachlauf nach dem Abo: der Sync laeuft, keine Grenze", () => {
    const lage = probezeitLage({ ...ANKER, abo, heute: "2027-10-10" });
    assert.equal(lage.syncLaeuft, true);
    assert.equal(sichtBis(lage, AN), null);
  });

  await t.test("ein nie bezahltes Abo zaehlt nicht, ein Ende in der Zukunft als heute", () => {
    const nie = probezeitLage({ ...ANKER, abo: { ...abo, status: "incomplete_expired" }, heute: "2027-11-01" });
    assert.equal(nie.syncBis, "2026-10-14", "incomplete_expired: es gilt die Probezeit");
    const sofort = probezeitLage({ ...ANKER, abo: { ...abo, status: "canceled", bis: new Date("2028-01-01T10:00:00Z") }, heute: "2027-11-01" });
    assert.equal(sofort.syncBis, shiftIsoDate("2027-11-01", SYNC_NACHLAUF_TAGE));
  });
});

test("die Saetze: wohin neue Daten gehen und welcher Stand dasteht", () => {
  const lage = probezeitLage({ ...ANKER, heute: "2026-10-20" });
  assert.equal(probezeitText(lage), "Probezeit seit 20 Tagen abgelaufen — der Coach pausiert, der Sync ruht. Hier siehst du den Stand bis 14.10.2026.");
  assert.equal(
    probezeitText(lage, { syncFuerKiApps: true }),
    "Probezeit seit 20 Tagen abgelaufen — der Coach pausiert. Neue Daten gehen nur noch an deine KI-App, hier siehst du den Stand bis 14.10.2026.",
  );
  assert.equal(sichtSatz(OHNE_GRENZE), null);
  assert.equal(sichtSatz({ bis: "2026-10-14", kiApp: false }), "Der Sync ruht. Hier siehst du den Stand bis 14.10.2026. Mit einem Abo siehst du wieder alles.");
  assert.equal(
    sichtSatz({ bis: "2026-10-14", kiApp: true }),
    "Neue Daten gehen nur an deine KI-App. Hier siehst du den Stand bis 14.10.2026. Mit dem Coach siehst du wieder alles.",
  );
  assert.equal(imSichtfenster("2026-10-15", OHNE_GRENZE), true);
  assert.equal(imSichtfenster("2026-10-14", { bis: "2026-10-14" }), true);
  assert.equal(imSichtfenster("2026-10-14T21:30:00", { bis: "2026-10-14" }), true);
  assert.equal(imSichtfenster("2026-10-15", { bis: "2026-10-14" }), false);
  assert.equal(imSichtfenster(null, { bis: "2026-10-14" }), false);
});

// ── Gegen die echte Datenbank ───────────────────────────────────────────────

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, mcpKonten, activities, healthMetrics, garminMetrics } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");

const vorTagen = (n) => new Date(Date.now() - n * 86_400_000);
const BESTAND_REGISTRIERT = new Date("2026-10-01T08:00:00Z");

async function konto(setupVorTagen, extra = {}) {
  const [u] = await db
    .insert(users)
    .values({ email: `sicht-${randomUUID()}@test.local`, name: "Sicht", createdAt: BESTAND_REGISTRIERT })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    setupCompletedAt: setupVorTagen == null ? null : vorTagen(setupVorTagen),
    ...extra,
  });
  return u.id;
}

test("die Lader: die Grenze steht in der Abfrage, vor dem limit", async (t) => {
  const userId = await konto(10);
  t.after(() => db.delete(users).where(eq(users.id, userId)));
  const heute = todayIsoZurich();
  const bis = shiftIsoDate(heute, -20);
  // 31 Tage mit je einem Lauf, Messwerten und einem Garmin-Stand — die neuesten 20 hinter der Grenze.
  const tage = Array.from({ length: 31 }, (_, i) => shiftIsoDate(heute, -i));
  await db.insert(activities).values(
    tage.map((d) => ({ userId, date: d, title: `Lauf ${d}`, type: "running", source: "Garmin", distanceKm: 10, durationMin: 50, avgHr: 150, startedAt: `${d}T07:00:00` })),
  );
  await db.insert(healthMetrics).values(tage.map((d) => ({ userId, date: d, source: "Garmin", restingHr: 50, weightKg: 70 })));
  await db.insert(garminMetrics).values(tage.map((d) => ({ userId, date: d, payload: { steps: 8000, race5kSec: 1500 } })));

  await t.test("getActivities: die fuenf letzten VOR der Grenze, nicht null Zeilen", async () => {
    const ohne = await repo.getActivities(userId, 5);
    assert.equal(ohne[0].date, heute);
    const mit = await repo.getActivities(userId, 5, undefined, { bis });
    assert.equal(mit.length, 5);
    assert.equal(mit[0].date, bis);
    assert.ok(mit.every((a) => a.date <= bis));
  });

  await t.test("getHealthMetrics: die Tage bis zur Grenze", async () => {
    const mit = await repo.getHealthMetrics(userId, 3, undefined, undefined, { bis });
    assert.equal(mit.length, 3);
    assert.equal(mit[0].date, bis);
    assert.ok(mit.every((h) => h.date <= bis));
  });

  await t.test("Gewicht, Garmin-Stand, Verlauf, Prognosen, Laeufe fuer die eigene Prognose", async () => {
    assert.equal((await repo.getLatestWeight(userId, { bis }))?.date, bis);
    assert.equal((await repo.getLatestGarminSnapshot(userId, { bis }))?.date, bis);
    assert.equal((await repo.getLatestGarminSnapshot(userId))?.date, heute);
    const verlauf = await repo.getGarminSnapshots(userId, 60, heute, { bis });
    assert.equal(verlauf.length, 11);
    assert.ok(verlauf.every((z) => z.date <= bis));
    const prognosen = await repo.getGarminPrognosen(userId, shiftIsoDate(heute, -60), { bis });
    assert.ok(prognosen.length > 0 && prognosen.every((z) => z.date <= bis));
    const laeufe = await repo.getLaeufeFuerPrognose(userId, shiftIsoDate(heute, -60), { bis });
    assert.equal(laeufe.length, 11);
    assert.ok(laeufe.every((z) => z.date <= bis));
  });
});

test("ladeSicht: wer eine Grenze hat und wohin die neuen Daten gehen", async (t) => {
  const laengstVorbei = await konto(60);
  const mitKiAbo = await konto(60);
  const imNachlauf = await konto(35);
  const mitAbo = await konto(60, { aboStatus: "active", aboBis: vorTagen(-20), aboPlan: "monat" });
  // Ein Jahr bezahlt, seit 30 Tagen vorbei: die Grenze steht 14 Tage nach dem Abo-Ende.
  const exAbo = await konto(400, { aboStatus: "canceled", aboBis: vorTagen(30), aboPlan: "jahr" });
  const alle = [laengstVorbei, mitKiAbo, imNachlauf, mitAbo, exAbo];
  t.after(async () => {
    for (const uid of alle) await db.delete(users).where(eq(users.id, uid));
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  });
  await db.insert(mcpKonten).values({ userId: mitKiAbo, probeAb: vorTagen(40), aboStatus: "active", aboBis: vorTagen(-20), aboPlan: "monat", aboKuendigt: false });

  const erwartet = (setupVorTagen) =>
    probezeitLage({ setupCompletedAt: vorTagen(setupVorTagen), registriertAm: BESTAND_REGISTRIERT, timezone: "Europe/Zurich" }).syncBis;

  await t.test("Schalter aus: keine Grenze", async () => {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
    assert.deepEqual(await ladeSicht(laengstVorbei), OHNE_GRENZE);
  });

  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();

  await t.test("ohne Abo: der Stand bis zum Ende des Syncs", async () => {
    assert.deepEqual(await ladeSicht(laengstVorbei), { bis: erwartet(60), kiApp: false });
  });

  await t.test("mit dem Abo fuer KI-Apps: dieselbe Grenze — das kleine Abo schaltet in der App nichts frei", async () => {
    assert.deepEqual(await ladeSicht(mitKiAbo), { bis: erwartet(60), kiApp: true });
  });

  await t.test("Nachlauf und Coach-Abo: keine Grenze", async () => {
    assert.deepEqual(await ladeSicht(imNachlauf), OHNE_GRENZE);
    assert.deepEqual(await ladeSicht(mitAbo), OHNE_GRENZE);
  });

  await t.test("nach einem Jahr Abo: die Grenze steht beim Abo-Ende plus 14 Tage, nicht bei der Probezeit von damals", async () => {
    const aboEnde = zonenTeile(vorTagen(30), "Europe/Zurich").iso;
    assert.deepEqual(await ladeSicht(exAbo), { bis: shiftIsoDate(aboEnde, SYNC_NACHLAUF_TAGE), kiApp: false });
  });
});

// ── Der Waechter: wer synchronisierte Daten zeigt, gibt die Grenze mit ─────

const WEB = fileURLToPath(new URL("..", import.meta.url));

/** Die Lader synchronisierter Daten, die eine Seite rufen kann. */
const LADER = [
  "getActivities",
  "getHealthMetrics",
  "getLatestWeight",
  "getLatestGarminSnapshot",
  "getGarminSnapshots",
  "getGarminPrognosen",
  "getLaeufeFuerPrognose",
  "getNutritionSummary",
  "ladeEigenePrognose",
];

/** Wo die App keine Grenze braucht — je mit Grund. */
const AUSGENOMMEN = new Map([
  ["app/admin/", "Diagnose des Betreibers, kein Athlet sieht sie"],
  ["app/api/coach/route.ts", "der Chat ist ohne Coach gesperrt (darfChatten), bevor er etwas zeigt"],
  ["app/api/cron/", "Hintergrund-Laeufe zeigen nichts an"],
  ["app/api/internal/", "intern, zeigt keinem Athleten etwas"],
  ["app/einrichten/page.tsx", "vor dem Abschluss der Einrichtung gibt es keine Grenze (keine-einrichtung)"],
]);

function dateien(dir) {
  const aus = [];
  for (const name of readdirSync(dir)) {
    const p = `${dir}/${name}`;
    if (statSync(p).isDirectory()) aus.push(...dateien(p));
    else if (/\.(ts|tsx)$/.test(name)) aus.push(p);
  }
  return aus;
}

/** Code ohne Kommentare — eine Erwaehnung im Kommentar ist kein Aufruf. */
function ohneKommentare(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/** Die Argumente jedes Aufrufs von `name(` — bis zur passenden Klammer. */
function aufrufe(code, name) {
  const aus = [];
  const re = new RegExp(`\\b${name}\\(`, "g");
  let m;
  while ((m = re.exec(code))) {
    let tiefe = 1;
    let i = m.index + m[0].length;
    for (; i < code.length && tiefe > 0; i++) {
      if (code[i] === "(") tiefe++;
      else if (code[i] === ")") tiefe--;
    }
    aus.push(code.slice(m.index + m[0].length, i - 1));
  }
  return aus;
}

test("Waechter: jede Seite und Route mit synchronisierten Daten gibt die Sichtgrenze mit", () => {
  const funde = [];
  let geprueft = 0;
  for (const wurzel of ["app", "components"]) {
    for (const pfad of dateien(`${WEB}${wurzel}`)) {
      const rel = pfad.slice(WEB.length);
      if ([...AUSGENOMMEN.keys()].some((a) => rel.startsWith(a))) continue;
      const code = ohneKommentare(readFileSync(pfad, "utf8"));
      for (const name of LADER) {
        for (const args of aufrufe(code, name)) {
          geprueft++;
          if (!/\bbis\b|sicht/i.test(args)) funde.push(`${rel}: ${name}(${args.replace(/\s+/g, " ").slice(0, 80)}) ohne Grenze`);
        }
      }
      if (/\bgetActivityById\(/.test(code)) {
        geprueft++;
        if (!/\bimSichtfenster\(/.test(code)) funde.push(`${rel}: getActivityById ohne imSichtfenster`);
      }
    }
  }
  assert.ok(geprueft >= 15, `nur ${geprueft} Aufrufe gefunden — sucht der Waechter am richtigen Ort?`);
  assert.deepEqual(funde, [], `Ohne Coach zeigt die App den Stand bis zum Ende des Syncs (lib/sichtgrenze.ts):\n${funde.join("\n")}`);
});

test("Waechter: ohne Coach zieht /ernaehrung keinen Tagesbedarf nach (kein Modell, kein Training von heute)", () => {
  const actions = ohneKommentare(readFileSync(new URL("../lib/actions.ts", import.meta.url), "utf8"));
  const aktion = actions.slice(actions.indexOf("export async function refreshDailyNutritionTargetAction"));
  const sicht = aktion.indexOf("ladeSicht(");
  const modell = aktion.indexOf("refreshDailyNutritionTarget(user.sub)");
  assert.ok(sicht > 0 && modell > sicht, "die Grenze wird vor dem Modell gefragt");
  const seite = ohneKommentare(readFileSync(new URL("../app/ernaehrung/page.tsx", import.meta.url), "utf8"));
  assert.match(seite, /<BedarfNachziehen stale=\{summary\.todayTargetStale && !sicht\.bis\} \/>/);
});

test("Verdrahtung: Ernaehrung und eigene Prognose reichen die Grenze bis in die Abfrage", () => {
  // Der Seiten-Waechter oben sieht nur app/ und components/. Diese zwei Lader
  // laden selbst nach: ohne Durchreichen staende der Tagesbedarf aus dem
  // Training von heute da, und die Prognose aus Laeufen hinter der Grenze.
  const ernaehrung = ohneKommentare(readFileSync(new URL("../lib/nutritionStore.ts", import.meta.url), "utf8"));
  assert.match(ernaehrung, /async function ladeTrainingHeute\(userId: string, sicht: SichtOpts = \{\}\)/);
  assert.match(ernaehrung, /getActivities\(userId, LAST_ZEILEN, undefined, sicht\)/);
  assert.match(ernaehrung, /ladeTrainingHeute\(userId, opts\.sicht\)/);
  const prognose = ohneKommentare(readFileSync(new URL("../lib/eigenePrognoseLaden.ts", import.meta.url), "utf8"));
  assert.match(prognose, /getLaeufeFuerPrognose\([^;]*, opts\.sicht\)/);
});

test("Waechter: vor dem Abschluss der Einrichtung zeigen Dashboard, Plan, Coach, Analyse und Ernaehrung nichts", () => {
  // Ein Konto, das nur Sniixx in KI-Apps nutzt, schliesst die Einrichtung oft nie
  // ab (/einrichten schickt den Auftrag zurueck zur KI-App). Dann laeuft keine
  // Probezeit, also gibt es auch keine Sichtgrenze, und der Sync laeuft weiter:
  // ohne diese Weiche saehe es hier alles mit frischen Daten.
  for (const seite of ["../app/page.tsx", "../app/plan/page.tsx", "../app/coach/page.tsx", "../app/analytics/page.tsx", "../app/ernaehrung/page.tsx"]) {
    const code = ohneKommentare(readFileSync(new URL(seite, import.meta.url), "utf8"));
    // Wohin, entscheidet zielOhneEinrichtung: die Einrichtung, ein Konto fuer
    // KI-Apps auf /ki (lib/mcp/einstieg.ts). Gezeigt wird hier so oder so nichts.
    assert.match(
      code,
      /if \(!profile\.coachIntroCompleted\)\s*\{?\s*redirect\(await zielOhneEinrichtung\(user\.sub, profile\)\)/,
      `${seite} leitet ohne abgeschlossene Einrichtung nicht um`,
    );
  }
});
