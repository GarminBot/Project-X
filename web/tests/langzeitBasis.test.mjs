// Der Langzeitwert fuer Ruhepuls und HRV (lib/langzeitBasis.ts, lib/langzeitPflege.ts; R-129, Auftrag
// «Stabilisierung nach Audit» R-116, S-23): der Schnitt der letzten vier Wochen gegen den besten des
// letzten halben Jahres, eine Nachricht je Anlass. Die Zahlen hier sind erfunden.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const mitDb = { skip: !LOKAL };
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const L = await import("../lib/langzeitBasis.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const { shiftIsoDate, tageZwischenIso } = await import("../lib/time.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, connections, healthMetrics, healthkitSamples } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const repo = await import("../lib/repo.ts");
const { pflegeLangzeit } = await import("../lib/langzeitPflege.ts");
const { gingHinaus } = await import("../lib/gingHinaus.ts");
const { probezeitCacheLeeren } = await import("../lib/probezeit.ts");
const { buildAthleteContext } = await import("../lib/coach.ts");

const HEUTE = "2031-03-03";
const vor = (n) => shiftIsoDate(HEUTE, -n);
/** 182 Tage bis HEUTE; `f(n)` liefert die Werte des Tages vor n Tagen. */
const reihe = (f) => Array.from({ length: 182 }, (_, n) => ({ date: vor(n), restingHr: null, hrv: null, ...f(n) }));

test("verglichen wird der Schnitt der letzten vier Wochen mit dem besten Vier-Wochen-Schnitt davor", () => {
  // Beste Zeit vor drei bis vier Monaten: 46 und 80. Dazwischen 49 und 72, zuletzt 51 und 70.
  const w = L.langzeitAus(reihe((n) => (n < 28 ? { restingHr: 51, hrv: 70 } : n >= 90 && n < 118 ? { restingHr: 46, hrv: 80 } : { restingHr: 49, hrv: 72 })), HEUTE);
  assert.deepEqual(w, { ruhepuls: { jetzt: 51, basis: 46 }, hrv: { jetzt: 70, basis: 80 } });
  // Gute Tage in den letzten vier Wochen sind kein Bezug: sonst vergliche sich der Schnitt mit sich selbst.
  const zuletztGut = L.langzeitAus(reihe((n) => (n < 28 ? { restingHr: 44, hrv: 90 } : { restingHr: 50, hrv: 70 })), HEUTE);
  assert.deepEqual(zuletztGut, { ruhepuls: { jetzt: 44, basis: 50 }, hrv: { jetzt: 90, basis: 70 } });
  assert.equal(L.auffaelligeWerte(zuletztGut), null, "besser als je ist kein Anlass");
  // Was laenger als ein halbes Jahr her ist, zaehlt nicht mehr.
  const alt = [...reihe(() => ({ restingHr: 52, hrv: 60 })), ...Array.from({ length: 60 }, (_, i) => ({ date: vor(182 + i), restingHr: 40, hrv: 99 }))];
  assert.deepEqual(L.langzeitAus(alt, HEUTE), { ruhepuls: { jetzt: 52, basis: 52 }, hrv: { jetzt: 60, basis: 60 } });
});

test("zu wenige Tage mit einem Wert: kein Urteil, weder fuer jetzt noch fuer den Bezug", () => {
  const { mindestWerte } = STARTWERTE.langzeitBasis;
  const mit = (tageJetzt, tageDavor) =>
    L.langzeitAus(reihe((n) => (n < 28 ? { restingHr: n < tageJetzt ? 56 : null } : { restingHr: n >= 100 && n < 100 + tageDavor ? 48 : null })), HEUTE).ruhepuls;
  assert.deepEqual(mit(mindestWerte, mindestWerte), { jetzt: 56, basis: 48 });
  assert.equal(mit(mindestWerte - 1, 28), null);
  assert.equal(mit(28, mindestWerte - 1), null);
  assert.deepEqual(L.langzeitAus([], HEUTE), { ruhepuls: null, hrv: null });
});

test("die Grenzen: vier Schlaege darueber oder zehn Prozent darunter; vorbei ist es bei der Haelfte", () => {
  const r = (jetzt, basis = 50) => ({ ruhepuls: { jetzt, basis }, hrv: null });
  const h = (jetzt, basis = 80) => ({ ruhepuls: null, hrv: { jetzt, basis } });
  assert.equal(L.auffaelligeWerte(r(53.9)), null);
  assert.deepEqual(L.auffaelligeWerte(r(54)), r(54));
  assert.deepEqual(L.auffaelligeWerte(r(54.1, 50.1)), r(54.1, 50.1), "gerechnet in Zehnteln, nicht mit Rundungsresten");
  assert.equal(L.auffaelligeWerte(h(72.1)), null);
  assert.deepEqual(L.auffaelligeWerte(h(72)), h(72));
  // Nur, was auffaellt, kommt in die Nachricht.
  assert.deepEqual(L.auffaelligeWerte({ ...r(55), hrv: { jetzt: 78, basis: 80 } }), r(55));

  const gemeldet = { am: vor(20), ...r(55) };
  assert.equal(L.anlassVorbei(r(52), gemeldet, HEUTE), false);
  assert.equal(L.anlassVorbei(r(51.9), gemeldet, HEUTE), true);
  assert.equal(L.anlassVorbei({ ...r(51), hrv: { jetzt: 75, basis: 80 } }, gemeldet, HEUTE), false, "beide muessen zurueck sein");
  assert.equal(L.anlassVorbei({ ...r(51), hrv: { jetzt: 76.5, basis: 80 } }, gemeldet, HEUTE), true);
  assert.equal(L.anlassVorbei({ ruhepuls: null, hrv: null }, gemeldet, HEUTE), false, "keine Werte heisst unbekannt, nicht zurueck");
  assert.equal(L.anlassVorbei(h(79), gemeldet, HEUTE), false, "der Wert, um den es ging, fehlt");
  assert.equal(L.anlassVorbei(r(56), { ...gemeldet, am: vor(181) }, HEUTE), false);
  assert.equal(L.anlassVorbei(r(56), { ...gemeldet, am: vor(182) }, HEUTE), true, "nach einem halben Jahr ist es ein neuer Anlass");
});

test("die Nachricht nennt beide Zahlen, fragt nach Krankheit, Schlaf und Essen und aendert nichts", () => {
  const r = { jetzt: 54.2, basis: 49.8 };
  const h = { jetzt: 61.4, basis: 70 };
  assert.equal(
    L.langzeitMeldungText({ ruhepuls: r, hrv: null }),
    "Mir ist etwas aufgefallen: Dein Ruhepuls ist höher als in deiner besten Zeit. Im Schnitt der letzten vier Wochen waren es 54, in deinen besten vier Wochen des letzten halben Jahres 50. Am Plan ändere ich deswegen nichts. Warst du zuletzt krank, schläfst du schlechter, oder isst du weniger als sonst?",
  );
  assert.match(L.langzeitMeldungText({ ruhepuls: null, hrv: h }), /Deine HRV ist tiefer als in deiner besten Zeit\. Im Schnitt der letzten vier Wochen waren es 61, in deinen besten vier Wochen des letzten halben Jahres 70\./);
  assert.match(
    L.langzeitMeldungText({ ruhepuls: r, hrv: h }),
    /Dein Ruhepuls ist höher und deine HRV tiefer als in deiner besten Zeit\. Ruhepuls: im Schnitt der letzten vier Wochen 54, in deinen besten vier Wochen des letzten halben Jahres 50\. HRV: 61 gegen 70\./,
  );
  for (const w of [{ ruhepuls: r, hrv: null }, { ruhepuls: null, hrv: h }, { ruhepuls: r, hrv: h }]) {
    assert.doesNotMatch(L.langzeitMeldungText(w), /R-\d|ß|übertrain|krankheit|Verdacht|Alarm/i, "keine Regelnummer, keine Diagnose");
  }
  assert.equal(L.langzeitSatz(r, "bpm"), "Im Schnitt der letzten vier Wochen 54 bpm, in deinen besten vier Wochen des halben Jahres davor 50 bpm.");
  assert.equal(L.langzeitSatz(null, "bpm"), "");
});

test("der Coach sieht den Wert erst, wenn die Nachricht draussen ist, und wiederholt sie nicht", () => {
  const werte = { am: HEUTE, ruhepuls: { jetzt: 55, basis: 50 }, hrv: { jetzt: 79, basis: 80 } };
  assert.equal(L.langzeitZeile({ ...werte, gemeldet: null }), "", "sonst sagte er es neben der Nachricht ein zweites Mal");
  assert.equal(L.langzeitZeile(null), "");
  const zeile = L.langzeitZeile({ ...werte, gemeldet: { am: vor(9), ruhepuls: { jetzt: 54, basis: 50 }, hrv: null } });
  assert.match(zeile, /^Langzeitwert: Ruhepuls 55 im Schnitt der letzten vier Wochen gegen 50 /, "mit dem Stand von heute");
  assert.doesNotMatch(zeile, /HRV/, "nur, worauf er ihn angesprochen hat");
  assert.match(zeile, new RegExp(`am ${vor(9)} angesprochen und nach Krankheit, Schlaf und Essen gefragt: nicht von dir aus wiederholen`));
  assert.match(L.langzeitZeile({ am: HEUTE, ruhepuls: null, hrv: null, gemeldet: { am: vor(9), ruhepuls: { jetzt: 54, basis: 50 }, hrv: null } }), /Ruhepuls 54 .* gegen 50/, "ohne neue Werte die von damals");
  // Er antwortet «schlechter Schlaf»: das kann der Grund sein, mehr weiss der Coach nicht (26.12.2026).
  assert.match(zeile, /kann der Grund sein, sicher weisst du es nicht\. Also keine Entwarnung/);
});

// ── Gegen die lokale Datenbank ──────────────────────────────────────────────

const konten = [];
after(async () => {
  if (LOKAL) for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

async function konto(profil = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `langzeit-${id}@test.invalid`, name: "Langzeit" });
  await repo.getAthleteProfile(id);
  await repo.updateAthleteProfile(id, { sport: "laufsport", level: "amateur", ...profil });
  return id;
}
/** Eine Zeile je Tag von `ab` bis `bis`; `f(n)` bekommt die Tage seit `ab`. */
async function trage(id, ab, bis, f, source = "Garmin") {
  const n = tageZwischenIso(ab, bis) + 1;
  await db.insert(healthMetrics).values(Array.from({ length: n }, (_, i) => ({ userId: id, date: shiftIsoDate(ab, i), source, ...f(i) })));
}
const pflege = async (id, heute, mehr = {}) =>
  pflegeLangzeit(id, { profil: await repo.getAthleteProfile(id), heute, krankheit: { zustand: "frei" }, jetztMs: Date.parse(`${heute}T11:30:00Z`), ...mehr });
const nachrichten = async (id) => (await repo.getCoachMessages(id)).filter((m) => m.role === "assistant").map((m) => m.content);
const stand = async (id) => (await repo.getAthleteProfile(id)).langzeitBasis;

test("S-23: der Ruhepuls steigt ueber zehn Wochen um fuenf Schlaege, und er hoert genau einmal davon", mitDb, async () => {
  const id = await konto();
  const beginn = vor(70);
  const vorher = (await repo.getAthleteProfile(id)).settingsChangedAt;
  await trage(id, shiftIsoDate(beginn, -90), shiftIsoDate(beginn, 100), (i) => ({ restingHr: Math.round(48 + (5 * Math.min(70, Math.max(0, i - 90))) / 70), hrv: 70 }));
  const gemeldetAm = [];
  for (let tag = 60; tag <= 84; tag++) {
    const heute = shiftIsoDate(beginn, tag);
    if (/gemeldet \(/.test((await pflege(id, heute)) ?? "")) gemeldetAm.push(tag);
  }
  assert.equal(gemeldetAm.length, 1, `gemeldet an Tag ${gemeldetAm.join(", ")}`);
  assert.ok(Math.abs(gemeldetAm[0] - 70) <= 3, `rund zehn Wochen nach Beginn, war Tag ${gemeldetAm[0]}`);
  const texte = await nachrichten(id);
  assert.equal(texte.length, 1);
  assert.match(texte[0], /waren es 52, in deinen besten vier Wochen des letzten halben Jahres 48\..*Warst du zuletzt krank, schläfst du schlechter, oder isst du weniger als sonst\?$/);
  const s = await stand(id);
  assert.equal(s.gemeldet.am, shiftIsoDate(beginn, gemeldetAm[0]));
  assert.equal(s.am, shiftIsoDate(beginn, 84), "gerechnet wird jeden Tag weiter");
  assert.ok(s.ruhepuls.jetzt > s.gemeldet.ruhepuls.jetzt);
  assert.deepEqual((await repo.getAthleteProfile(id)).settingsChangedAt, vorher, "der Plan wird deswegen nicht neu gebaut");
});

test("nur tagsueber, nie neben einer anderen Meldung, und nicht, wenn er krank gemeldet war", mitDb, async () => {
  const id = await konto();
  await trage(id, vor(150), vor(-60), (i) => ({ restingHr: i > 110 ? 56 : 48 }));
  assert.equal(await pflege(id, HEUTE, { jetztMs: Date.parse(`${HEUTE}T03:30:00Z`) }), null, "um 04:30 schlaeft er");
  assert.equal(await stand(id), null, "und gerechnet wird mit der fertigen Nacht");
  assert.match(await pflege(id, HEUTE, { andereMeldung: true }), /nicht gemeldet: heute ging schon eine andere/);
  assert.match(await pflege(id, HEUTE, { krankheit: { zustand: "wiedereinstieg" } }), /nicht gemeldet: der Grund ist bekannt/);
  assert.deepEqual((await stand(id)).ruhepuls, { jetzt: 56, basis: 48 }, "gerechnet und gespeichert ist es trotzdem");
  // Vor drei Wochen hustete er, inzwischen ist er wieder gesund: das weiss der Coach schon.
  await repo.addManualHealthMetric(id, { date: vor(21), tagesDetail: { symptome: { Husten: 3 } } });
  assert.match(await pflege(id, HEUTE), /nicht gemeldet: der Grund ist bekannt/);
  assert.deepEqual(await nachrichten(id), []);
  // Liegt der Husten nicht mehr in den vier Wochen, erklaert er den Schnitt nicht mehr.
  assert.match(await pflege(id, shiftIsoDate(HEUTE, 7)), /gemeldet \(nur-chat\)/);
  assert.equal((await nachrichten(id)).length, 1);
});

test("ein neuer Anlass meldet erst wieder, wenn der Wert zurueck war", mitDb, async () => {
  const id = await konto();
  // 48, dann 54 bis zum Tag 150, dann wieder 48, ab Tag 200 nochmals 54.
  await trage(id, HEUTE, shiftIsoDate(HEUTE, 260), (i) => ({ restingHr: i < 100 || (i >= 150 && i < 200) ? 48 : 54 }));
  const am = (tag) => pflege(id, shiftIsoDate(HEUTE, tag));
  assert.match(await am(130), /gemeldet \(nur-chat\)/);
  assert.equal(await am(131), null);
  assert.equal(await am(160), null, "noch nicht zurueck");
  assert.match(await am(180), /Anlass ist vorbei/);
  assert.equal((await stand(id)).gemeldet, null);
  assert.match(await am(230), /gemeldet \(nur-chat\)/);
  assert.equal((await nachrichten(id)).length, 2);
});

test("misslang nur das Speichern nach dem Versand, geht keine zweite Nachricht hinaus", mitDb, async () => {
  const id = await konto();
  await trage(id, vor(150), HEUTE, (i) => ({ hrv: i > 122 ? 60 : 75 }));
  assert.match(await pflege(id, HEUTE), /gemeldet \(nur-chat\)/);
  await repo.updateAthleteProfile(id, { langzeitBasis: null });
  assert.match(await pflege(id, HEUTE), /gemeldet \(schon-gesendet\)/);
  assert.equal((await stand(id)).gemeldet.am, HEUTE);
  assert.equal((await nachrichten(id)).length, 1);
});

test("scheitert der Versand, gilt der Anlass nicht als gemeldet und kommt am naechsten Tag wieder", mitDb, async () => {
  const id = await konto();
  await trage(id, vor(150), HEUTE, (i) => ({ restingHr: i > 122 ? 56 : 48 }));
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: "4711" });
  const [echt, token] = [globalThis.fetch, process.env.TELEGRAM_BOT_TOKEN];
  const antwort = (ok) => async (url) => {
    assert.ok(String(url).startsWith("https://api.telegram.org/"), String(url));
    return new Response(JSON.stringify(ok ? { ok, result: {} } : { ok, description: "kaputt" }), { status: ok ? 200 : 500, headers: { "content-type": "application/json" } });
  };
  process.env.TELEGRAM_BOT_TOKEN = "123:langzeit";
  try {
    globalThis.fetch = antwort(false);
    assert.match(await pflege(id, HEUTE), /gemeldet \(fehler\)/);
    assert.equal((await stand(id)).gemeldet, null);
    globalThis.fetch = antwort(true);
    assert.match(await pflege(id, HEUTE), /gemeldet \(gesendet\)/);
    assert.equal((await stand(id)).gemeldet.am, HEUTE);
    assert.equal((await nachrichten(id)).length, 1);
  } finally {
    globalThis.fetch = echt;
    if (token == null) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = token;
  }
});

test("ruht der Coach, kommt keine Nachricht", mitDb, async () => {
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  try {
    const id = await konto({ coachIntroCompleted: true });
    await db.update(athleteProfiles).set({ setupCompletedAt: new Date(Date.now() - 200 * 86_400_000) }).where(eq(athleteProfiles.userId, id));
    probezeitCacheLeeren();
    await trage(id, vor(150), HEUTE, (i) => ({ restingHr: i > 122 ? 56 : 48 }));
    assert.match(await pflege(id, HEUTE), /nicht gemeldet: .*abgelaufen/);
    assert.deepEqual(await nachrichten(id), []);
  } finally {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  }
});

test("die Nacht auf heute zaehlt erst, wenn sie fertig ist", mitDb, async () => {
  const id = await konto();
  // 13 fertige Naechte in den letzten vier Wochen und heute eine, die das Geraet noch schreibt: es fehlt der vierzehnte Wert.
  await trage(id, vor(150), vor(1), (i) => (i >= 137 || i < 122 ? { restingHr: i >= 137 ? 56 : 48, sleepHours: 7.5, sleepStatus: "AUTO_FINAL" } : { weightKg: 70 }));
  await trage(id, HEUTE, HEUTE, () => ({ restingHr: 56, sleepHours: 2, sleepStatus: "AUTO_TENTATIVE" }));
  assert.equal(await pflege(id, HEUTE), null);
  assert.equal(await stand(id), null);
  await db.update(healthMetrics).set({ sleepHours: 7.5, sleepStatus: "AUTO_FINAL" }).where(and(eq(healthMetrics.userId, id), eq(healthMetrics.date, HEUTE)));
  assert.match(await pflege(id, HEUTE), /gemeldet \(nur-chat\)/);
});

test("ein neues Geraet mit anderer Skala ist kein Anlass", mitDb, async () => {
  const id = await konto();
  await trage(id, vor(170), vor(25), () => ({ hrv: 80, restingHr: 48, restingHrMethod: "device" }));
  await trage(id, vor(24), HEUTE, () => ({ hrv: 45, restingHr: 55 }), "Oura");
  await pflege(id, HEUTE);
  assert.deepEqual(await nachrichten(id), []);
  assert.equal(await stand(id), null, "keine gemischte Reihe: fuer die letzten vier Wochen reicht es nicht");
});

test("eine eingetragene Schwangerschaft erklaert den Wert", mitDb, async () => {
  const id = await konto({ sex: "female", cycleConsentAt: new Date() });
  await trage(id, vor(150), HEUTE, (i) => ({ restingHr: i > 122 ? 58 : 50 }));
  await db.insert(healthkitSamples).values({
    userId: id, hkUuid: `test-${id}`, family: "category", type: "HKCategoryTypeIdentifierPregnancy", sourceName: "Test",
    startAt: new Date(Date.now() - 60 * 86_400_000), endAt: new Date(Date.now() + 100 * 86_400_000),
  });
  assert.equal(await pflege(id, HEUTE), "Langzeitwert auffaellig, nicht gemeldet: der Grund ist bekannt", "ohne den Grund im Protokoll");
  assert.deepEqual(await nachrichten(id), []);
});

test("im Kontext des Coachs steht er bei den Gesundheitsdaten, im Planlauf nicht", mitDb, async () => {
  const id = await konto();
  const profile = await repo.getAthleteProfile(id);
  const kontext = (langzeitBasis, compact = true) =>
    buildAthleteContext({ profile: { ...profile, langzeitBasis }, memory: [], activities: [], healthDays: [], zyklusTage: [], races: [], plan: [], roughPlan: [], compact, mahlzeitenFenster: [] });
  const offen = { am: HEUTE, ruhepuls: { jetzt: 55, basis: 50 }, hrv: null, gemeldet: { am: vor(3), ruhepuls: { jetzt: 55, basis: 50 }, hrv: null } };
  const block = (await kontext(offen)).split("## Gesundheitsdaten")[1].split("\n## ")[0];
  assert.match(block, /Langzeitwert: Ruhepuls 55 .* gegen 50/);
  assert.doesNotMatch(await kontext({ ...offen, gemeldet: null }), /Langzeitwert/);
  assert.doesNotMatch(await kontext(offen, false), /Langzeitwert/, "am Plan aendert er nichts");
});

test("Eine Frage wartet nur, wenn vorher wirklich etwas hinausging: es zaehlt der Status, nicht die Protokollzeile", () => {
  for (const nichts of [null, "Fahrtag-Rueckfrage wartet aufs Tagesfenster (8–20 Uhr)", "Level-Rueckfrage ausgesetzt (nicht erlaubt)", "Langzeitwert auffaellig, nicht gemeldet: der Grund ist bekannt", "Langzeitwert gemeldet (fehler)"])
    assert.equal(gingHinaus(null, nichts), false, String(nichts));
  for (const status of ["gesendet", "nur-chat", "schon-gesendet"]) assert.equal(gingHinaus("Level-Rueckfrage ausgesetzt (nicht erlaubt)", null, `Langzeitwert gemeldet (${status})`), true, status);

  // Jeder Schritt, der etwas sendet, schliesst seine Zeile mit dem Status, und der Planlauf fragt nur danach.
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  for (const datei of ["qualitaetsWaechterPflege", "levelRueckfragePflege", "fahrtagFragePflege", "radFragePflege", "startzeitFragePflege", "langzeitPflege", "kalibrierungPflege", "aufnahmePflege"])
    assert.match(lies(`../lib/${datei}.ts`), /\(\$\{(?:r\.)?status\}\)`/, datei);
  const route = lies("../app/api/cron/plan-review/route.ts");
  const stellen = [...route.matchAll(/andereMeldung: ([^\n]+),\n/g)].map((m) => m[1]);
  assert.equal(stellen.length, 4);
  assert.ok(stellen.every((s) => /^gingHinaus\([\w, ]+\)$/.test(s)), stellen.join(" | "));
});

test("verdrahtet: im Planlauf vor der Planung, auf der Analyse-Seite nur mit Sicht und frischem Stand", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const route = lies("../app/api/cron/plan-review/route.ts");
  const pos = route.indexOf("await pflegeLangzeit(");
  assert.ok(pos > route.indexOf("await pflegeFahrtagFrage(") && pos < route.indexOf("const need = planRefreshNeed("));
  assert.match(route.slice(pos, pos + 300), /andereMeldung: gingHinaus\(qualitaet, levelFrage, fahrtagFrage, radFrage, startzeitFrage\)/);
  const seite = lies("../app/analytics/page.tsx");
  assert.match(seite, /sicht\.bis == null && profile\.langzeitBasis && profile\.langzeitBasis\.am >= shiftIsoDate\(todayIso, -7\)/);
  assert.match(seite, /langzeitSatz\(langzeit\?\.hrv, "ms"\)/);
  assert.match(seite, /langzeitSatz\(langzeit\?\.ruhepuls, "bpm"\)/);
});
