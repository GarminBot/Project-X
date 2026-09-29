// Der Geburtstagsgruss gegen die lokale Datenbank — der ECHTE Ablauf:
// sent_notifications, coach_messages, Zustellwege, Budget, Modellwahl und
// Telegram. Das Modell und Telegram sind abgefangen.
//
// Entschieden am 29.09.2026: eine eigene Nachricht rund zwei Stunden nach dem
// Aufstehen, nur Glueckwuensche. Die Regeln selbst prueft
// tests/geburtstag.test.mjs; hier geht es darum, dass der Gruss genau einmal
// ankommt, nie verbrennt, wenn er nicht zugestellt werden kann, und nie mehr
// sagt, als entschieden ist.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.APP_URL = "https://sniixx.com";
process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.TELEGRAM_BOT_TOKEN = "123:geburtstag";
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

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, coachMessages, sentNotifications } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const { getAthleteProfile, addCoachMessage } = await import("../lib/repo.ts");
const { pruefeGeburtstagsgruss } = await import("../lib/geburtstagsgruss.ts");
const { GEBURTSTAG_ART, grussRueckfall } = await import("../lib/geburtstag.ts");
const { runDueProactiveWork } = await import("../lib/proactive.ts");
const { executeSettingsTool } = await import("../lib/settingsTool.ts");
const { pruefeKoerperEingabe, speichereKoerperdaten } = await import("../lib/koerperdaten.ts");
const { mitSpur } = await import("../lib/llm/kontext.ts");
const { _sicherungZuruecksetzen } = await import("../lib/llm/rueckfall.ts");
const { todayIsoIn } = await import("../lib/time.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");
const { FLASH } = await import("../lib/llm/modelle.ts");

// ── Netz: OpenRouter und Telegram abgefangen, alles andere gesperrt ─────────

const MODELL_TEXT = "Alles Gute zum Geburtstag, Gaby! Geniess deinen Tag in vollen Zügen. 🎂";
const echtesFetch = globalThis.fetch;
const netz = { gruss: [], andere: 0, telegram: [], grussAntwort: MODELL_TEXT, grussStatus: 200, telegramAblehnen: false, grussVerzoegerungMs: 0 };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    // Nur der Gruss bekommt den Gruss. Andere Pfade des proaktiven Laufs
    // (die Zweitmeinung) bekommen eine harmlose Antwort — ein Fehler dort
    // oeffnete die Sicherung des Modells, und der Gruss liefe danach auf den
    // festen Text, ohne dass dieser Test es merkt.
    if (JSON.stringify(body).includes("Geburtstagsgruss")) {
      netz.gruss.push(body);
      if (netz.grussVerzoegerungMs) await new Promise((r) => setTimeout(r, netz.grussVerzoegerungMs));
      if (netz.grussStatus !== 200) return json({ error: { message: "kaputt" } }, netz.grussStatus);
      return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: netz.grussAntwort }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 30 } });
    }
    netz.andere++;
    return json({ model: body.model, provider: "TestProvider", choices: [{ message: { content: "{}" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 2 } });
  }
  if (u.startsWith("https://api.telegram.org/")) {
    const methode = u.split("/").pop();
    const rumpf = init?.body && typeof init.body === "string" ? JSON.parse(init.body) : {};
    if (methode === "sendMessage") netz.telegram.push(rumpf);
    if (netz.telegramAblehnen && methode === "sendMessage") return json({ ok: false, description: "Forbidden: bot was blocked by the user" }, 403);
    return json({ ok: true, result: methode === "sendMessage" ? { message_id: 1 } : true });
  }
  return json({ error: "im Test gesperrt" }, 503);
};

beforeEach(() => {
  netz.gruss = [];
  netz.andere = 0;
  netz.telegram = [];
  netz.grussAntwort = MODELL_TEXT;
  netz.grussStatus = 200;
  netz.telegramAblehnen = false;
  netz.grussVerzoegerungMs = 0;
  _sicherungZuruecksetzen();
});

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

const ZONE = "Europe/Zurich";
const HEUTE = todayIsoIn(ZONE);
/** Heute vor 30 Jahren — Geburtstag ist heute. */
const GEBURTSTAG = `${Number(HEUTE.slice(0, 4)) - 30}${HEUTE.slice(4)}`;
const MORGEN_GEBOREN = (() => {
  const d = new Date(`${HEUTE}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return `${d.getUTCFullYear() - 30}${d.toISOString().slice(4, 10)}`;
})();

async function athlet({ birthDate = GEBURTSTAG, telegram = true, zone = ZONE, name = "Gaby Muster", ...rest } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `geburtstag-${id}@test.invalid`, name });
  await db.insert(athleteProfiles).values({
    userId: id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: zone,
    birthDate,
    birthYear: birthDate ? Number(birthDate.slice(0, 4)) : null,
    ...rest,
  });
  if (telegram) await db.insert(connections).values({ userId: id, provider: "telegram", externalId: String(4_200_000 + konten.length) });
  return id;
}

/** Ohne Schlaf-Tracking (leere Gesundheitstage): aufgestanden = 07:00, faellig ab 09:00. */
async function gruss(id, jetztMin, extra = {}) {
  return pruefeGeburtstagsgruss({
    userId: id,
    profile: await getAthleteProfile(id),
    heuteIso: HEUTE,
    jetztMin,
    heutigerWert: null,
    morgenzeitMin: null,
    gesundheitsTage: [],
    schlafNormStunden: null,
    schonEineNachricht: false,
    ...extra,
  });
}
const zeilen = async (id) => db.select().from(sentNotifications).where(and(eq(sentNotifications.userId, id), eq(sentNotifications.kind, GEBURTSTAG_ART)));
const verlauf = async (id) => db.select().from(coachMessages).where(eq(coachMessages.userId, id));

test("am Geburtstag, zur richtigen Zeit: genau ein Gruss", async (t) => {
  const id = await athlet();

  await t.test("vor der Zeit: wartet, nennt die Uhrzeit, fasst nichts an", async () => {
    const r = await gruss(id, 8 * 60 + 30);
    assert.equal(r?.status, "wartet");
    assert.match(r.grund, /ab 09:00/);
    assert.equal(netz.gruss.length + netz.telegram.length, 0);
    assert.equal((await zeilen(id)).length, 0, "nichts reserviert");
  });

  await t.test("dann: vom Modell geschrieben, per Telegram zugestellt, im Verlauf, bestaetigt", async () => {
    const r = await gruss(id, 9 * 60);
    assert.equal(r?.status, "gesendet", r?.grund);
    assert.equal(netz.gruss.length, 1, "genau ein Modellaufruf");
    assert.equal(netz.telegram.length, 1);
    assert.equal(netz.telegram[0].text.includes("Alles Gute zum Geburtstag, Gaby!"), true);
    const v = await verlauf(id);
    assert.equal(v.length, 1);
    assert.equal(v[0].role, "assistant");
    assert.equal(v[0].content, MODELL_TEXT);
    const z = await zeilen(id);
    assert.equal(z.length, 1);
    assert.equal(z[0].dedupKey, HEUTE.slice(0, 4), "ein Gruss je Jahr");
    assert.ok(z[0].confirmedAt, "bestaetigt, nicht nur reserviert");
  });

  await t.test("ein zweiter Lauf am selben Tag schickt nichts mehr", async () => {
    const r = await gruss(id, 15 * 60);
    assert.equal(r?.status, "schon-gesendet");
    assert.equal(netz.telegram.length, 0);
    assert.equal((await verlauf(id)).length, 1);
  });
});

test("zwei Laeufe gleichzeitig: genau ein Gruss", async () => {
  // Die Sperre direkt pruefen: beide starten vom selben Stand (noch nichts
  // gesendet, nichts im Verlauf), und das Modell braucht eine Weile. Ohne
  // Reservierung kaemen beide an allen Pruefungen vorbei und schickten je
  // einen Gruss.
  const id = await athlet();
  netz.grussVerzoegerungMs = 400;
  const [a, b] = await Promise.all([gruss(id, 12 * 60), gruss(id, 12 * 60)]);
  assert.deepEqual([a?.status, b?.status].sort(), ["gesendet", "schon-gesendet"]);
  assert.equal(netz.telegram.length, 1);
  assert.equal((await verlauf(id)).length, 1);
});

test("was ans Modell geht", async () => {
  const id = await athlet({ name: "Noé Beispiel" });
  const r = await gruss(id, 12 * 60);
  assert.equal(r?.status, "gesendet", r?.grund);
  assert.equal(netz.gruss.length, 1);
  const anfrage = JSON.stringify(netz.gruss[0]);
  assert.ok(anfrage.includes("»Noé«"), "der Vorname woertlich");
  assert.ok(!anfrage.includes("athlete_context"), "kein Athletenkontext");
  assert.ok(!anfrage.includes(GEBURTSTAG), "das Geburtsdatum geht nicht mit");
  // Das Modell hat Gaby geschrieben, der Athlet heisst Noé — der Text faellt
  // durch, und der feste Satz mit dem richtigen Namen geht raus.
  assert.equal(netz.telegram[0].text, grussRueckfall("Noé"));
  assert.match(r.grund, /Vorname/);
});

test("das Chat-Modell schreibt, und Umschrift wird zu Umlauten statt zum festen Text", async () => {
  const id = await athlet();
  netz.grussAntwort = "Gaby, ich wuensche dir einen wunderschoenen Geburtstag – geniess ihn in vollen Zuegen! 🎂";
  const r = await gruss(id, 12 * 60);
  assert.equal(r?.status, "gesendet", r?.grund);
  assert.equal(netz.gruss[0].model, FLASH, "die Chat-Route, nicht die der kurzen proaktiven Nachrichten");
  assert.equal(netz.telegram[0].text, "Gaby, ich wünsche dir einen wunderschönen Geburtstag – geniess ihn in vollen Zügen! 🎂");
  assert.match(r.grund, /vom Modell/);
});

test("nur Glueckwuensche: ein Modelltext mit Alter geht nicht raus", async () => {
  const id = await athlet();
  netz.grussAntwort = "Alles Gute zum 30., Gaby! Geniess den Tag.";
  const r = await gruss(id, 12 * 60);
  assert.equal(r?.status, "gesendet");
  assert.equal(netz.telegram[0].text, grussRueckfall("Gaby"));
  assert.match(r.grund, /Modelltext verworfen: enthaelt eine Zahl/);
});

test("faellt das Modell aus, kommt der feste Text — der Gruss kommt trotzdem", async () => {
  const id = await athlet();
  netz.grussStatus = 500;
  const r = await gruss(id, 12 * 60);
  assert.equal(r?.status, "gesendet", r?.grund);
  assert.equal(netz.telegram.length, 1);
  assert.equal(netz.telegram[0].text, grussRueckfall("Gaby"));
  assert.match(r.grund, /Modellaufruf fehlgeschlagen/);
});

test("kein Zeitbudget mehr in diesem Lauf: freigeben, der naechste schreibt ihn", async () => {
  const id = await athlet();
  const r = await mitSpur({ quelle: "hintergrund", userId: id, budgetMs: 1_000 }, () => gruss(id, 12 * 60));
  assert.equal(r?.status, "wartet");
  assert.match(r.grund, /Zeitbudget/);
  assert.equal((await zeilen(id)).length, 0, "Reservierung zurueckgegeben");
  assert.equal(netz.telegram.length, 0);
  // Und im naechsten Lauf, mit Zeit, geht er raus.
  const danach = await gruss(id, 12 * 60 + 10);
  assert.equal(danach?.status, "gesendet", danach?.grund);
});

test("hat der Coach heute schon gratuliert, entfaellt der eigene Gruss", async () => {
  const id = await athlet();
  await addCoachMessage(id, "user", "Heute ist übrigens mein Geburtstag!");
  await addCoachMessage(id, "assistant", "Oh, alles Gute zum Geburtstag, Gaby! Dann geniess den Tag.");
  const r = await gruss(id, 12 * 60);
  assert.equal(r?.status, "entfaellt");
  assert.equal(netz.gruss.length + netz.telegram.length, 0);
  assert.equal((await zeilen(id)).length, 0);
});

test("ging in diesem Lauf schon eine Nachricht raus, kommt der Gruss im naechsten", async () => {
  const id = await athlet();
  const r = await gruss(id, 12 * 60, { schonEineNachricht: true });
  assert.equal(r?.status, "wartet");
  assert.match(r.grund, /für sich allein/);
  assert.equal(netz.gruss.length + netz.telegram.length, 0);
  assert.equal((await zeilen(id)).length, 0);
});

test("ohne Kanal: ausgesetzt, nichts reserviert, kein Modellaufruf", async () => {
  const id = await athlet({ telegram: false });
  const r = await gruss(id, 12 * 60);
  assert.equal(r?.status, "ausgesetzt");
  assert.equal(netz.gruss.length, 0);
  assert.equal((await zeilen(id)).length, 0, "verbindet er um elf Telegram, kommt der Gruss noch");
});

test("ohne Messenger, aber im Web aktiv: der Gruss steht im Web-Chat", async () => {
  const id = await athlet({ telegram: false });
  await addCoachMessage(id, "user", "Wie sieht mein Plan aus?");
  const r = await gruss(id, 12 * 60);
  assert.equal(r?.status, "gesendet", r?.grund);
  assert.match(r.grund, /nur im Web-Chat/);
  assert.equal(netz.telegram.length, 0);
  assert.ok((await verlauf(id)).some((m) => m.role === "assistant" && m.content === MODELL_TEXT));
});

test("lehnt Telegram ab: der Text steht im Verlauf, und es gibt keinen zweiten", async () => {
  const id = await athlet();
  netz.telegramAblehnen = true;
  const r = await gruss(id, 12 * 60);
  assert.equal(r?.status, "fehler");
  assert.match(r.grund, /Web-Chat/);
  const z = await zeilen(id);
  assert.ok(z[0]?.confirmedAt, "verbraucht — ein zweiter Versuch waere ein zweiter Text");
  netz.telegramAblehnen = false;
  const nochmal = await gruss(id, 12 * 60 + 10);
  assert.equal(nochmal?.status, "schon-gesendet");
});

test("kein Geburtstag: nichts, ohne Abfrage", async (t) => {
  await t.test("morgen Geburtstag", async () => {
    const id = await athlet({ birthDate: MORGEN_GEBOREN });
    assert.equal(await gruss(id, 12 * 60), null);
  });
  await t.test("nur der Jahrgang", async () => {
    const id = await athlet({ birthDate: null, birthYear: 1990 });
    assert.equal(await gruss(id, 12 * 60), null);
  });
  assert.equal(netz.gruss.length + netz.telegram.length, 0);
});

test("im proaktiven Lauf: verdrahtet, protokolliert, und am Geburtstag kein Fragebogen", async () => {
  // Eine Zone, in der es gerade Nachmittag ist: ohne Schlafdaten gilt 07:00
  // als Aufstehen, der Gruss ist also dran — egal, wann dieser Test laeuft.
  // Vor 18 Uhr, damit der Naehrstoff-Hinweis am Abend nicht mitlaeuft.
  const stundeUtc = new Date().getUTCHours();
  let versatz = 15 - stundeUtc;
  if (versatz > 14) versatz -= 24;
  if (versatz < -12) versatz += 24;
  const zone = versatz >= 0 ? `Etc/GMT-${versatz}` : `Etc/GMT+${-versatz}`;
  const heute = todayIsoIn(zone);
  const id = await athlet({ zone, birthDate: `1990${heute.slice(4)}`, morningBriefingEnabled: false });

  const out = await runDueProactiveWork(id);
  assert.match(out.geburtstag ?? "", /^gesendet/, out.geburtstag);
  assert.equal(netz.gruss.length, 1);
  assert.equal(netz.telegram.filter((m) => m.text === MODELL_TEXT).length, 1);
  assert.equal(out.screening, "verschoben (Geburtstag)");
  const p = await getAthleteProfile(id);
  assert.match(p.proactiveLastRun?.geburtstag ?? "", /^gesendet/, "steht auf /admin/technik");

  const zweiter = await runDueProactiveWork(id);
  assert.match(zweiter.geburtstag ?? "", /^schon-gesendet/);
  assert.equal(netz.telegram.filter((m) => m.text === MODELL_TEXT).length, 1, "kein zweiter Gruss");
});

test("ohne Geburtstag bleibt das Protokoll des Laufs wie es war", async () => {
  const id = await athlet({ birthDate: MORGEN_GEBOREN, morningBriefingEnabled: false });
  const out = await runDueProactiveWork(id);
  assert.equal("geburtstag" in out, false);
  assert.equal(netz.gruss.length, 0);
});

test("der Coach weiss es: die Zeile im echten Athletenkontext", async () => {
  const baue = async (id) =>
    buildAthleteContext({
      profile: await getAthleteProfile(id),
      memory: [],
      activities: [],
      healthDays: [],
      zyklusTage: [],
      races: [],
      plan: [],
      compact: true,
      mahlzeitenFenster: [],
    });
  const heute = await baue(await athlet());
  const block = heute.slice(heute.indexOf("## Athlet"));
  assert.ok(heute.indexOf("## Athlet") >= 0, "Athletenblock fehlt");
  assert.match(block.split("\n## ")[0], /Heute hat er Geburtstag\./, "die Zeile steht im Athletenblock");
  const morgen = await baue(await athlet({ birthDate: MORGEN_GEBOREN }));
  assert.ok(!morgen.includes("Geburtstag"), "an einem anderen Tag steht nichts davon");
});

test("das Datum setzen: Einrichtung und /profil (ein Schreibweg)", async (t) => {
  const id = await athlet({ birthDate: null, birthYear: 1990 });

  await t.test("ein Tag, den es nicht gibt, kommt als Satz zurueck statt als Datenbankfehler", async () => {
    assert.equal(pruefeKoerperEingabe({ birthDate: "1990-02-30" }).ok, false);
    const r = await speichereKoerperdaten(id, { birthDate: "1990-02-30" });
    assert.equal(r.ok, false);
    assert.match(r.text, /gibt es nicht/);
    const p = await getAthleteProfile(id);
    assert.equal(p.birthDate, null);
    assert.equal(p.birthYear, 1990, "der Jahrgang bleibt stehen");
  });

  await t.test("ein echtes Datum setzt Datum und Jahr", async () => {
    const r = await speichereKoerperdaten(id, { birthDate: "1991-06-15" });
    assert.ok(r.ok);
    const p = await getAthleteProfile(id);
    assert.equal(p.birthDate, "1991-06-15");
    assert.equal(p.birthYear, 1991);
  });
});

test("das Datum setzen: Coach im Chat", async (t) => {
  const id = await athlet({ birthDate: null, birthYear: 1974 });

  await t.test("das ganze Datum setzt das Jahr mit", async () => {
    const antwort = await executeSettingsTool(id, { birthDate: "1974-03-14" });
    assert.match(antwort, /Geburtsdatum → 14\.03\.1974/);
    const p = await getAthleteProfile(id);
    assert.equal(p.birthDate, "1974-03-14");
    assert.equal(p.birthYear, 1974);
  });

  await t.test("einen Tag, den es nicht gibt, lehnt er ab und aendert nichts", async () => {
    const antwort = await executeSettingsTool(id, { birthDate: "1974-02-30" });
    assert.match(antwort, /gibt es nicht — nichts geändert/);
    assert.equal((await getAthleteProfile(id)).birthDate, "1974-03-14");
  });

  await t.test("nur den Jahrgang korrigiert: der Geburtstag bleibt, das Jahr wandert mit", async () => {
    await executeSettingsTool(id, { birthYear: 1975 });
    const p = await getAthleteProfile(id);
    assert.equal(p.birthYear, 1975);
    assert.equal(p.birthDate, "1975-03-14");
  });
});
