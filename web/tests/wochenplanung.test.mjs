// Die Wochenplanung (12.11.2026, lib/wochenplanung.ts): wer am Sonntagabend dran ist
// und wie er angestossen wird. WAS geplant wird und WANN es faellig ist, pruefen
// tests/planFenster.test.mjs (rein) und tests/planZuKurz.test.mjs (das Fenster).
//
// Hier gegen die lokale Datenbank, mit den echten Funktionen: Auswahl, atomare
// Beanspruchung, die Frage nach Probezeit und Notbremse vor dem Anstoss, der
// Deckel je Takt. Der Anstoss selbst (ein POST an /api/internal/plan-regenerate)
// geht an eine Adresse, die es nicht gibt, und fetch ist gestellt — nichts verlaesst
// den Rechner, und kein Modell wird gerufen.
//
// Jeder Takt laeuft mit `konten`: ohne den Filter beanspruchte er jedes faellige
// Konto der lokalen Datenbank, auch die der Tests, die gleichzeitig laufen.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const ZIEL = "http://wochenplanung.test.invalid";
process.env.APP_URL = ZIEL;
process.env.INTERNAL_SECRET ??= "test-geheimnis-wochenplanung";
const anstoesse = [];
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith(`${ZIEL}/`)) throw new Error(`Netz im Test gesperrt: ${String(url).slice(0, 60)}`);
  anstoesse.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
  return new Response("{}", { status: 202 });
};

// Ein fester Sonntagabend: So 15.11.2026, 19:30 in Zuerich (UTC+1). Faellig ist, wessen
// letzter gelungener Neuaufbau vor 18 Uhr liegt.
const SONNTAG_ABEND = new Date("2026-11-15T18:30:00Z");
const VOR_SONNTAG = new Date("2026-11-09T07:00:00Z");

const angelegt = [];
let db, users, athleteProfiles, eq, wochenplanungsTakt;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  ({ wochenplanungsTakt } = await import("../lib/wochenplanung.ts"));
}

after(async () => {
  if (!LOKAL) return;
  for (const id of angelegt) await db.delete(users).where(eq(users.id, id));
  delete process.env.COACH_PROBEZEIT_AKTIV;
  const { probezeitCacheLeeren } = await import("../lib/probezeit.ts");
  probezeitCacheLeeren();
});

async function konto(felder = {}) {
  const [u] = await db
    .insert(users)
    .values({ email: `wochenplanung-${randomUUID()}@test.local`, name: "Wochenplanung" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    setupCompletedAt: new Date(Date.now() - 5 * 86_400_000),
    planPhaseLabel: "Aufbau",
    planLastRegeneratedAt: VOR_SONNTAG,
    ...felder,
  });
  angelegt.push(u.id);
  return u.id;
}
const profil = async (id) => (await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, id)))[0];
const anstoesseFuer = (id) => anstoesse.filter((a) => a.body.userId === id);

test("faellig mit Plan des Coachs: angestossen, als Wochenplanung, der Versuch gestempelt", { skip: !LOKAL }, async () => {
  const a = await konto();
  const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [a] });
  assert.equal(t.angesehen, 1);
  assert.equal(t.faellig, 1);
  assert.deepEqual(t.angestossen, [a]);
  const [anstoss] = anstoesseFuer(a);
  assert.ok(anstoss, "kein Anstoss");
  assert.equal(anstoss.url, `${ZIEL}/api/internal/plan-regenerate`);
  assert.deepEqual(anstoss.body, { userId: a, source: "Wochenplanung", wochenplanung: true });
  assert.ok((await profil(a)).planLastAttemptAt, "der Versuch ist nicht gestempelt — der naechste Takt stiesse noch einmal an");

  // Ein zweiter Takt in derselben Stunde stoesst nicht noch einmal an (atomar, ueber Invocations).
  const zwei = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [a] });
  assert.deepEqual(zwei.angestossen, []);
  assert.equal(zwei.spaeter, 1);
  assert.equal(anstoesseFuer(a).length, 1, "doppelt angestossen");
});

test("Standardplan und Kennenlernen planen nicht — nur ein Plan des Coachs wird woechentlich geplant", { skip: !LOKAL }, async () => {
  const standard = await konto({ planPhaseLabel: null });
  const kennenlernen = await konto({ coachIntroCompleted: false });
  const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [standard, kennenlernen] });
  assert.equal(t.angesehen, 0);
  assert.equal(anstoesseFuer(standard).length + anstoesseFuer(kennenlernen).length, 0);
});

test("schon geplant heisst: ein Neuaufbau NACH Sonntag 18 Uhr — einer davor zaehlt nicht", { skip: !LOKAL }, async () => {
  const nachher = await konto({ planLastRegeneratedAt: new Date("2026-11-15T17:10:00Z") }); // 18:10 Uhr
  const vorher = await konto({ planLastRegeneratedAt: new Date("2026-11-15T16:50:00Z") }); // 17:50 Uhr
  const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [nachher, vorher] });
  assert.equal(t.faellig, 1);
  assert.deepEqual(t.angestossen, [vorher]);
  assert.equal(anstoesseFuer(nachher).length, 0);
});

test("ausserhalb des Fensters ist niemand faellig", { skip: !LOKAL }, async () => {
  const x = await konto();
  // So 17:30 (vor der Wochenplanung) und Di 18:30 (nach dem Nachholen bis Di 18 Uhr).
  for (const jetzt of [new Date("2026-11-15T16:30:00Z"), new Date("2026-11-17T17:30:00Z")]) {
    const t = await wochenplanungsTakt({ jetzt, konten: [x] });
    assert.equal(t.faellig, 0, jetzt.toISOString());
  }
  // Mo 07:00 und Di 17:30 holen nach.
  for (const jetzt of [new Date("2026-11-16T06:00:00Z"), new Date("2026-11-17T16:30:00Z")]) {
    assert.equal((await wochenplanungsTakt({ jetzt, konten: [x], max: 0 })).faellig, 1, jetzt.toISOString());
  }
  assert.equal(anstoesseFuer(x).length, 0, "max: 0 stoesst nichts an");
});

test("hoechstens max je Takt, der aelteste Versuch zuerst", { skip: !LOKAL }, async () => {
  const p1 = await konto({ planLastAttemptAt: new Date("2026-11-03T07:00:00Z") });
  const p2 = await konto({ planLastAttemptAt: new Date("2026-11-05T07:00:00Z") });
  const p3 = await konto({ planLastAttemptAt: new Date("2026-11-07T07:00:00Z") });
  const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [p3, p1, p2], max: 2 });
  assert.equal(t.faellig, 3);
  assert.deepEqual(t.angestossen, [p1, p2]);
  assert.equal(t.spaeter, 1);
  assert.equal(anstoesseFuer(p3).length, 0);
});

test("abgelaufene Probezeit: ausgesetzt, kein Anstoss, kein Versuch — und kein Platz belegt", { skip: !LOKAL }, async () => {
  // Dieselbe Lehre wie im Planlauf (27.10.2026, tests/probezeitKeinFehler): eine Absage,
  // die einen Versuch stempelt oder einen Platz belegt, haelt die anderen auf.
  const { probezeitCacheLeeren } = await import("../lib/probezeit.ts");
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();
  try {
    // Das abgelaufene Konto steht vorn (aelterer Stand), der Takt hat nur einen Platz.
    const abgelaufen = await konto({
      setupCompletedAt: new Date(Date.now() - 60 * 86_400_000),
      planLastRegeneratedAt: new Date("2026-11-01T07:00:00Z"),
    });
    const laeuft = await konto();
    const t = await wochenplanungsTakt({ jetzt: SONNTAG_ABEND, konten: [abgelaufen, laeuft], max: 1 });
    assert.equal(t.ausgesetzt.length, 1);
    assert.ok(t.ausgesetzt[0].startsWith(`${abgelaufen}: `), t.ausgesetzt[0]);
    assert.deepEqual(t.angestossen, [laeuft], "das abgelaufene Konto hat den Platz belegt");
    assert.equal(anstoesseFuer(abgelaufen).length, 0);
    assert.equal((await profil(abgelaufen)).planLastAttemptAt, null, "die Absage hat einen Versuch gestempelt");
  } finally {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  }
});

test("Verdrahtung: der Takt laeuft alle 15 Minuten ueber alle Konten und merkt sich seinen Lauf", () => {
  const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.ok(
    vercel.crons.some((c) => c.path === "/api/cron/wochenplanung" && c.schedule === "*/15 * * * *"),
    "der Takt steht nicht in vercel.json",
  );
  const route = readFileSync(new URL("../app/api/cron/wochenplanung/route.ts", import.meta.url), "utf8");
  assert.match(route, /if \(!isAuthorizedCronCall\(req\)\)/);
  assert.match(route, /const t = await wochenplanungsTakt\(\);/, "die Route ruft den Takt mit einem Filter — dann plant nicht jeder");
  assert.match(route, /merkeLauf\("wochenplanung", \{/);
  // Der Anstoss fragt VOR der Beanspruchung, und die Beanspruchung kommt vor dem Anstoss.
  const lib = readFileSync(new URL("../lib/wochenplanung.ts", import.meta.url), "utf8");
  const frage = lib.indexOf('const darf = await darfProaktiv(userId, "plan");');
  const anspruch = lib.indexOf("await beanspruchePlanAnstoss(userId, WOCHENPLANUNG_WIEDERHOLEN_MS)");
  const anstoss = lib.indexOf("await dispatchWochenplanung(userId);");
  assert.ok(frage > 0 && anspruch > frage && anstoss > anspruch, "Reihenfolge Frage, Beanspruchung, Anstoss stimmt nicht");
});
