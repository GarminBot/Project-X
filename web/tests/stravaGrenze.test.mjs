// Die Grenze um Strava (lib/stravaGrenze.ts, Entscheid Fynn vom 23.12.2026).
//
// Sniixx braucht Strava-Daten fuer genau zwei Dinge: der Athlet sieht seine
// eigenen Einheiten der letzten sieben Tage, und nach dem Training steht eine
// Zeile in der Beschreibung. Sonst nichts — kein Coach, kein Plan, keine
// Auswertung, keine KI-App. So steht es in der Datenschutzerklaerung, vor dem
// Verbinden-Knopf und im Antrag an Strava. Wird einer dieser Tests rot, stimmt
// eine dieser Zusagen nicht mehr: dann den Code aendern, nicht den Test.
//
//   1. Jede lesende Abfrage auf `activities` laesst Strava weg oder nennt ihre
//      Quelle — am Quelltext, damit eine NEUE Abfrage auffaellt.
//   2. Gegen die Datenbank: nichts davon kommt beim Coach, in der Auswertung
//      oder in einem Werkzeug an.
//   3. Anzeige nur sieben Tage, geloescht wird fuer alle Konten.
//   4. Geholt wird nur, was die Anzeige braucht.
//   5. Der Coach weiss, dass er nichts sieht, und nennt den Ausweg.
// Dass beim Trennen alles mitgeht, prueft tests/stravaPolicy.test.mjs.
//
// Achtung bei anderen Tests: Punkt 3 loescht in der lokalen Datenbank die alten
// Strava-Einheiten ALLER Konten, wie in Produktion. Wer eine Strava-Zeile anlegt
// und wieder liest, gibt ihr ein Datum innerhalb der letzten sieben Tage.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split("\n")) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an und loescht Einheiten — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { STRAVA_QUELLE, STRAVA_TAGE, stravaAb } = await import("../lib/stravaGrenze.ts");
const { fetchStravaActivities, stravaAuthorizeUrl } = await import("../lib/strava.ts");
const { buildAthleteContext, stravaKontextZeile } = await import("../lib/coach.ts");
const { COACH_TOOLS } = await import("../lib/coachTools.ts");
const { ladeEinheiten } = await import("../lib/mcp/lesen.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const HEUTE = todayIsoZurich();
const vor = (n) => shiftIsoDate(HEUTE, -n);

const konten = [];
after(async () => {
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `grenze-${id}@test.invalid`, name: "Grenze" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
  return id;
}
/** Ein auffaelliger Titel: taucht er irgendwo auf, war die Grenze offen. */
const GEHEIM = "Streng geheime Stravarunde";
async function einheit(userId, source, tageZurueck, mehr = {}) {
  const [z] = await db
    .insert(activities)
    .values({
      userId,
      source,
      externalId: `${source}-${randomUUID()}`,
      date: vor(tageZurueck),
      startedAt: `${vor(tageZurueck)}T08:00:00Z`,
      title: source === STRAVA_QUELLE ? GEHEIM : `Lauf ${source}`,
      type: "Lauf",
      distanceKm: 10,
      durationMin: 55,
      avgHr: 150,
      avgPaceMinPerKm: 5.5,
      avgWatts: 250,
      rpe: 7,
      ...mehr,
    })
    .returning();
  return z;
}

// ── 1. Am Quelltext ────────────────────────────────────────────────────────

/** Alle .ts/.tsx unter einem Ordner, ohne node_modules. */
function dateien(ordner) {
  const raus = [];
  for (const e of readdirSync(new URL(`../${ordner}/`, import.meta.url), { withFileTypes: true })) {
    const pfad = `${ordner}/${e.name}`;
    if (e.isDirectory()) raus.push(...dateien(pfad));
    else if (/\.tsx?$/.test(e.name)) raus.push(pfad);
  }
  return raus;
}

/** Die Bedingung der Abfrage ab `stelle`: alles bis zum Semikolon der Anweisung. */
const anweisungAb = (s, stelle) => s.slice(stelle, s.indexOf(";", stelle));

/**
 * Lesende Abfragen in lib/repo.ts, die Strava nicht weglassen und trotzdem gut
 * sind — jede mit ihrem Grund. Eine neue gehoert nur hierher, wenn sie nichts
 * aus der Zeile an Coach, Plan, Auswertung oder ein Werkzeug gibt.
 */
const ERLAUBT = {
  // Genau die zwei Zwecke.
  getStravaOhneBeschreibung: "Zeile in der Beschreibung",
  getStravaZeile: "Zeile in der Beschreibung, eine Einheit",
  getStravaEinheitenFuerAnzeige: "Anzeige fuer den Athleten selbst",
  // Nur Kennungen, fuer das Loeschen (Policy 6.3) und den Erst-Sync.
  hasActivitiesFromSource: "nur ja oder nein",
  hatAktivitaetMitKennung: "nur ja oder nein",
  getExternalIdsSeit: "nur Kennungen, fuer den Abgleich der Loeschungen",
  // Eine Zeile nach ihrer id; die Ids kommen aus einer gefilterten Abfrage.
  getActivities: "die zweite Abfrage laedt Details zu Ids der ersten, gefilterten",
  korrigiereAktivitaet: "liest nur, welche Felder schon von Hand stehen",
};

test("jede lesende Abfrage auf activities laesst Strava weg oder nennt ihre Quelle", () => {
  const s = lies("lib/repo.ts");
  const offen = [];
  let geprueft = 0;
  for (const m of s.matchAll(/\.from\(activitiesTable\)/g)) {
    geprueft++;
    const bedingung = anweisungAb(s, m.index);
    if (bedingung.includes("OHNE_STRAVA")) continue;
    // Eine andere, feste Quelle schliesst Strava ebenso aus.
    if (/eq\(activitiesTable\.source, (GARMIN_SOURCE|"Apple Health")\)/.test(bedingung)) continue;
    const davor = s.slice(0, m.index);
    const name = [...davor.matchAll(/export (?:async )?function (\w+)/g)].at(-1)?.[1] ?? "?";
    if (name in ERLAUBT) continue;
    // Quelle als Parameter: der Aufrufer nennt sie — wer "Strava" hineingibt, faellt unten auf.
    if (/eq\(activitiesTable\.source, source\)/.test(bedingung)) continue;
    offen.push(`${name} (Zeile ${davor.split("\n").length})`);
  }
  assert.ok(geprueft >= 25, `nur ${geprueft} Abfragen gefunden — sucht der Test noch das Richtige?`);
  assert.deepEqual(offen, [], "ohne OHNE_STRAVA: diese Abfragen gaeben Strava-Daten weiter");

  // Rohes SQL kennt kein OHNE_STRAVA, dort steht die Bedingung ausgeschrieben.
  const roh = [...s.matchAll(/\bfrom activities\b/gi)];
  for (const m of roh) {
    const ende = s.indexOf("`);", m.index);
    assert.match(s.slice(m.index, ende), /source <> \$\{STRAVA_QUELLE\}/, `rohes SQL ohne die Grenze, Zeile ${s.slice(0, m.index).split("\n").length}`);
  }
});

test("ausserhalb von lib/repo.ts liest niemand activities, ausser fuer die eigene Quelle", () => {
  const eigene = new Set(["lib/garminEingang.ts", "lib/healthConnect/verarbeite.ts"]);
  const treffer = [];
  for (const d of [...dateien("lib"), ...dateien("app"), ...dateien("components")]) {
    if (d === "lib/repo.ts" || eigene.has(d)) continue;
    const s = lies(d);
    if (/\.from\((?:schema\.)?activities(?:Table)?\)|\bquery\.activities\b|\b(?:from|join) "?activities"?\s+(?:a\b|where|order|on)/i.test(s)) treffer.push(d);
  }
  assert.deepEqual(treffer, [], "eine Abfrage an der Grenze vorbei — sie gehoert nach lib/repo.ts");
  assert.match(lies("lib/garminEingang.ts"), /eq\(activities\.source, /);
  assert.match(lies("lib/healthConnect/verarbeite.ts"), /eq\(activities\.source, /);
});

test("die Anzeige-Abfrage ruft nur die Seite des Athleten auf", () => {
  const rufer = [...dateien("lib"), ...dateien("app"), ...dateien("components")].filter(
    (d) => d !== "lib/repo.ts" && /getStravaEinheitenFuerAnzeige\s*\(/.test(lies(d)),
  );
  assert.deepEqual(rufer, ["app/analytics/page.tsx"]);
  // Und dort haengt sie an der eigenen Kennung, nie an der eines anderen.
  assert.match(lies("app/analytics/page.tsx"), /getStravaEinheitenFuerAnzeige\(user\.sub, /);
});

test("kein Werkzeug des Coachs liest Strava", () => {
  const namen = COACH_TOOLS.map((t) => t.name).filter((n) => /strava/.test(n));
  assert.deepEqual(namen, ["edit_strava_description"], "nur der Schalter fuer die Zeile");
  const schalter = COACH_TOOLS.find((t) => t.name === "edit_strava_description");
  assert.deepEqual(Object.keys(schalter.input_schema.properties), ["an"]);
  assert.doesNotMatch(lies("lib/stravaTextTool.ts"), /from "\.\/stravaBeschreibungAblauf"|getStrava/, "das Werkzeug liest wieder Einheiten");
});

test("der Webhook von Strava loest keine Rueckmeldung und keinen anderen Sync aus", () => {
  const r = lies("app/api/webhooks/strava/route.ts");
  assert.doesNotMatch(r, /sendPostWorkoutFeedback|syncAllProviders|syncGarmin/);
});

// ── 2. Gegen die Datenbank ─────────────────────────────────────────────────

test("eine Strava-Einheit kommt nirgends an, wo der Coach oder die Auswertung liest", async () => {
  const id = await konto();
  const s = await einheit(id, STRAVA_QUELLE, 1, {
    type: "Lauf",
    route: { polyline: "abc", punkte: 40, quelle: "strava" },
    leistungskurve: { bestwerte: { 300: 320 }, quelle: "strava" },
    garminDetail: { hoehenmeter: 300, runden: [{ distanzM: 1000, sekunden: 240, paceMinProKm: 4, puls: 170 }] },
  });
  const g = await einheit(id, "Garmin", 2);

  const nurGarmin = (liste, was) => {
    assert.ok(liste.length > 0, `${was}: nichts gelesen — der Test prueft sonst nichts`);
    assert.ok(!JSON.stringify(liste).includes(s.id) && !JSON.stringify(liste).includes(GEHEIM), `${was}: Strava ist dabei`);
  };
  nurGarmin(await repo.getActivities(id, 500), "getActivities");
  // Auch wer die Quelle ausdruecklich verlangt, bekommt sie nicht.
  assert.ok(!(await repo.getActivities(id, 500, STRAVA_QUELLE)).some((a) => a.source === STRAVA_QUELLE), "getActivities mit Quelle Strava");
  nurGarmin(await ladeEinheiten(id), "ladeEinheiten (KI-Apps)");
  assert.equal(await repo.getPrimaryActivitySource(id), "Garmin");
  assert.equal((await repo.getRoutenFuerAktivitaeten(id, [s.id])).size, 0, "die Strecke fuer das Bild");
  assert.equal((await repo.getBildDetails(id, [s.id])).size, 0, "die Kurven fuer das Bild");
  assert.deepEqual(await repo.getLeistungskurven(id, vor(90)), [], "die Leistungskurven");

  const text = buildAthleteContext({
    profile: await repo.getAthleteProfile(id),
    memory: [],
    activities: await repo.getActivities(id, 500),
    healthDays: [],
    zyklusTage: [],
    races: [],
    plan: [],
    compact: true,
    mahlzeitenFenster: [],
    verbundeneApps: new Set(["garmin", "strava"]),
  });
  assert.match(text, /Lauf Garmin/);
  assert.doesNotMatch(text, new RegExp(GEHEIM));
  assert.match(text, /Strava ist verbunden, aber du siehst davon NICHTS/, "der Coach weiss nicht, warum ihm etwas fehlt");
  assert.ok(g.id);
});

// ── 3. Sieben Tage ─────────────────────────────────────────────────────────

test("sieben Kalendertage, heute mitgezaehlt", () => {
  assert.equal(STRAVA_TAGE, 7);
  assert.equal(stravaAb("2026-12-23"), "2026-12-17");
  assert.equal(stravaAb("2027-01-03"), "2026-12-28", "ueber den Jahreswechsel");
  assert.equal(stravaAb("2026-03-30"), "2026-03-24", "ueber die Zeitumstellung");
});

test("die Anzeige: nur eigene, nur Strava, nur sieben Tage — und nach der Frist geloescht, fuer jedes Konto", async () => {
  const id = await konto();
  const fremd = await konto();
  const heute = await einheit(id, STRAVA_QUELLE, 0);
  const rand = await einheit(id, STRAVA_QUELLE, 6);
  const alt = await einheit(id, STRAVA_QUELLE, 7);
  const garminAlt = await einheit(id, "Garmin", 300);
  const fremdAlt = await einheit(fremd, STRAVA_QUELLE, 40);
  // Vor acht Tagen geholt, Datum in der Zukunft (falsch gestellte Uhr): auch weg.
  const verstellt = await einheit(fremd, STRAVA_QUELLE, -30, { createdAt: new Date(Date.now() - 8 * 86_400_000) });

  const anzeige = await repo.getStravaEinheitenFuerAnzeige(id, HEUTE);
  assert.deepEqual(anzeige.map((a) => a.id), [heute.id, rand.id]);

  assert.ok((await repo.loescheAlteStravaEinheiten(HEUTE)) >= 3);
  const da = async (z) => (await db.select({ id: activities.id }).from(activities).where(eq(activities.id, z.id))).length === 1;
  assert.deepEqual(
    [await da(heute), await da(rand), await da(garminAlt)],
    [true, true, true],
    "in der Frist und andere Quellen bleiben",
  );
  assert.deepEqual([await da(alt), await da(fremdAlt), await da(verstellt)], [false, false, false], "aelter als sieben Tage bleibt nicht liegen");
});

test("die Frist laeuft im Takt fuer alle Konten, nicht im Sync eines einzelnen", () => {
  // Der Sync ruht bei abgelaufenen Konten — dort blieben die Einheiten sonst liegen.
  assert.match(lies("app/api/cron/activity-check/route.ts"), /await loescheAlteStravaEinheiten\(todayIsoZurich\(\)\)/);
});

// ── 4. Nur holen, was die Anzeige braucht ──────────────────────────────────

test("von Strava kommen nur Titel, Sportart, Zeit, Dauer, Distanz, Tempo und Puls", async () => {
  const echt = globalThis.fetch;
  globalThis.fetch = async () =>
    Response.json([
      {
        id: 1,
        name: "Lauf",
        type: "Run",
        start_date_local: "2026-12-22T07:00:00Z",
        distance: 10_000,
        moving_time: 3_600,
        elapsed_time: 4_000,
        average_heartrate: 150,
        total_elevation_gain: 300,
        average_watts: 250,
        weighted_average_watts: 260,
        max_watts: 500,
        calories: 700,
        map: { summary_polyline: "abc" },
        start_latlng: [47, 8],
        device_name: "Uhr",
      },
    ]);
  try {
    const [a] = await fetchStravaActivities("tok", 0);
    // Genau die Felder, die Datenschutzerklaerung und Antrag nennen (Policy 2.3: nur das Noetige).
    assert.deepEqual(Object.keys(a).sort(), ["avgHr", "avgPaceMinPerKm", "date", "distanceKm", "durationMin", "externalId", "source", "startedAt", "title", "type"]);
  } finally {
    globalThis.fetch = echt;
  }
});

test("die Freigabe umfasst nur, was die zwei Zwecke brauchen", () => {
  process.env.STRAVA_CLIENT_ID ??= "1";
  const scope = new URL(stravaAuthorizeUrl("x")).searchParams.get("scope");
  assert.deepEqual(scope.split(",").sort(), ["activity:read_all", "activity:write", "read"]);
});

// ── 5. Der Ausweg ──────────────────────────────────────────────────────────

test("nur Strava verbunden: der Coach sagt, dass er nichts sieht, und nennt drei Wege", () => {
  const z = stravaKontextZeile(new Set(["strava", "telegram"]));
  assert.match(z, /du siehst davon NICHTS/);
  assert.match(z, /auch nicht, ob etwas ankam/);
  assert.match(z, /Das heisst nicht, dass er nicht trainiert/);
  assert.match(z, /log_training/, "gleich jetzt: er erzaehlt es");
  assert.match(z, /\/verbindungen die Uhr direkt verbinden \([^)]*Garmin/, "die Uhr direkt");
  assert.match(z, /Apple Health oder Health Connect/);
  assert.match(z, /Peloton-App Garmin Connect/);
});

test("mit einer Uhr daneben: kein «sonst keine Quelle», und die verbundene Uhr steht nicht als Vorschlag da", () => {
  const z = stravaKontextZeile(new Set(["strava", "garmin"]));
  assert.match(z, /du siehst davon NICHTS/);
  assert.doesNotMatch(z, /Sonst hat er keine Quelle/);
  assert.doesNotMatch(z, /verbinden \([^)]*Garmin/);
});

test("ohne Strava: nie als Weg vorschlagen", () => {
  assert.match(stravaKontextZeile(new Set(["garmin"])), /nenn es nie als Weg/);
});

test("auf der Seite steht dasselbe, vom Code geschrieben", () => {
  const s = lies("components/StravaEinheiten.tsx");
  assert.match(s, /So bekommst du trotzdem eine Rückmeldung vom Coach/);
  for (const weg of [/href="\/verbindungen"/, /href="\/coach"/, /Peloton-App Garmin Connect/]) assert.match(s, weg);
  assert.doesNotMatch(s, /\?frage=|Frage an den Coach"/, "ein Knopf, der die Einheit in den Chat traegt");
});
