// Die Uebergaenge der Fundamentphase (Phase 5 des Auftrags): was die Planpflege
// (lib/fundamentPflege.ts) im naechtlichen Planlauf tut, was der Athlet davon liest
// (lib/zustandstexte.ts, /plan ueber fundamentHinweise) und was der Coach ueber das
// Werkzeug aendern darf (lib/settingsTool.ts, Feld "fundament").
//
// Die Planpflege und das Werkzeug gegen die lokale Datenbank, mit gesperrtem Netz:
// ohne Messenger steht jede Meldung nur im Chat. Keine echten Werte eines Kontos.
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
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
// Ohne Messenger und ohne Mailversand: die Meldung steht nur im Chat (lib/athletenMeldung.ts).
delete process.env.TELEGRAM_BOT_TOKEN;
delete process.env.RESEND_API_KEY;
delete process.env.COACH_PROBEZEIT_AKTIV;

const echtesFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  throw new Error(`Netz ist in diesem Test gesperrt: ${String(url)}`);
};

const { pflegeFundament } = await import("../lib/fundamentPflege.ts");
const { waechterGemeldet, WAECHTER_MELDUNG } = await import("../lib/fundamentWaechterStand.ts");
const { endeBedingung, fundamentHinweise, fundamentLage, fundamentSteuerungAus, naechstePruefung } = await import("../lib/fundament.ts");
const { fundamentMeldung } = await import("../lib/zustandstexte.ts");
const { ohneDokumentVerweise } = await import("../lib/internesWissen.ts");
const { executeSettingsTool, SETTINGS_TOOL } = await import("../lib/settingsTool.ts");
const { getActivities, getAthleteProfile, vermerkeVersand } = await import("../lib/repo.ts");
const { planRefreshNeed } = await import("../lib/plan.ts");
const { datumLang } = await import("../lib/freischaltung.ts");
const { probezeitCacheLeeren } = await import("../lib/probezeit.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, coachMessages, sentNotifications, connections } = await import("../db/schema.ts");
const { eq, and, asc } = await import("drizzle-orm");

const HEUTE = todayIsoZurich();
const vor = (n) => shiftIsoDate(HEUTE, -n);
// Mittag UTC des Zuercher Kalendertags `vor(n)`: derselbe Tag in Zuerich, auch ueber einen
// Wechsel der Sommerzeit (mit Date.now() - n Tage lag er zwischen 00 und 01 Uhr einen Tag daneben).
const vorTagen = (n) => new Date(`${vor(n)}T12:00:00Z`);
/** Jeden zweiten Tag, von `vonTagen` bis `bisTagen` vor heute. */
const alleZwei = (vonTagen, bisTagen) => {
  const t = [];
  for (let i = bisTagen; i <= vonTagen; i += 2) t.push(vor(i));
  return t;
};

const angelegt = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  for (const id of angelegt) await db.delete(users).where(eq(users.id, id));
  delete process.env.COACH_PROBEZEIT_AKTIV;
  probezeitCacheLeeren();
});

async function konto({ level = "amateur", setupVorTagen = 200, fundament = null, performanceSettings = null } = {}) {
  const [u] = await db.insert(users).values({ email: `fundament-pflege-${randomUUID()}@test.invalid`, name: "Probe" }).returning({ id: users.id });
  angelegt.push(u.id);
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level,
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    setupCompletedAt: vorTagen(setupVorTagen),
    ...(fundament ? { fundament } : {}),
    ...(performanceSettings ? { performanceSettings } : {}),
  });
  return u.id;
}

async function laeufe(userId, tage, { pace = 6.0, dauer = 45 } = {}) {
  if (tage.length === 0) return;
  await db.insert(activities).values(
    tage.map((date) => ({
      userId,
      date,
      title: "Lauf",
      type: "Lauf",
      source: "Manuell",
      externalId: `fundament-${randomUUID()}`,
      durationMin: dauer,
      distanceKm: Math.round((dauer / pace) * 10) / 10,
      avgPaceMinPerKm: pace,
      avgHr: 140,
    })),
  );
}

const pflege = async (id, extra = {}) => pflegeFundament(id, { profile: await getAthleteProfile(id), heute: HEUTE, belastungsWarnung: false, ...extra });
const nachrichten = async (id) =>
  (await db.select().from(coachMessages).where(eq(coachMessages.userId, id)).orderBy(asc(coachMessages.createdAt))).map((m) => m.content);
const meldungen = async (id, kind) => db.select().from(sentNotifications).where(and(eq(sentNotifications.userId, id), eq(sentNotifications.kind, kind)));

// ── Was der Athlet liest — ohne Datenbank ─────────────────────────────────────

const ENDE = { bedingung: endeBedingung("wiedereinstieg", "laufsport"), pruefungText: "Montag, 21. Dezember 2026" };
const KEINE_PAUSE = " Hast du in dieser Zeit trainiert, nur ohne Aufzeichnung, dann sag es mir, und ich plane normal weiter.";

test("die Bremse nennt ihre Bedingung und den Tag der naechsten Pruefung (Auftrag 22.12.2026, Abschnitt 9)", () => {
  // Donnerstag, 5. November: zwei Wochen ohne Intensitaet bis zum 18., gezaehlt ab Montag, 23.,
  // vier ganze Wochen, also zum ersten Mal am 21. Dezember geprueft. Danach jede Woche.
  const wieder = { art: "wiedereinstieg", beginn: "2026-11-05" };
  assert.equal(naechstePruefung(wieder, "2026-11-10"), "2026-12-21");
  assert.equal(naechstePruefung(wieder, "2026-12-20"), "2026-12-21");
  assert.equal(naechstePruefung(wieder, "2026-12-21"), "2026-12-28", "am Pruefungstag selbst der naechste");
  assert.equal(naechstePruefung(wieder, "2027-01-06"), "2027-01-11");
  assert.equal(naechstePruefung({ art: "einsteiger", beginn: "2026-11-02" }, "2026-11-10"), "2026-11-30", "ohne die zwei Wochen");
  // Es ist derselbe Tag, an dem die Lage ihr Fenster zum ersten Mal hat.
  for (const eintrag of [{ ...wieder, quelle: "daten", pauseWochen: 16 }, { art: "einsteiger", beginn: "2026-11-02", quelle: "einrichtung" }]) {
    const tag = naechstePruefung(eintrag, eintrag.beginn);
    const lage = (heute) =>
      fundamentLage({ eintrag, level: eintrag.art === "einsteiger" ? "einsteiger" : "amateur", sport: "laufsport", setupAm: "2026-01-05", heute, trainingsTage: [], einhaltung: null, einheiten: null, reizDaten: null, settings: null });
    assert.equal(lage(shiftIsoDate(tag, -1)).fenster, null, `${eintrag.art}: am Tag davor noch nicht`);
    assert.ok(lage(tag).fenster, `${eintrag.art}: an diesem Tag`);
    assert.match(lage(shiftIsoDate(tag, -1)).text, new RegExp(`Erste Pruefung: Mo ${tag.slice(8, 10)}\\.${tag.slice(5, 7)}\\.${tag.slice(0, 4)}\\.`));
  }
  assert.match(endeBedingung("wiedereinstieg", "laufsport"), /^du vier Wochen am Stück mindestens 85 % der geplanten Einheiten gemacht hast, dein Puls .* und du die Schwelleneinheit jeder Woche gut verträgst$/);
  assert.match(endeBedingung("einsteiger", "radsport"), /die Tempo-Einheiten gut verträgst$/);
  // Wo nur das erste Kriterium gilt, wird nichts versprochen, was wir dort nicht messen.
  for (const s of ["mx", "fussball", "fitness"]) assert.doesNotMatch(endeBedingung("wiedereinstieg", s), /Puls|Schwelle|Tempo/, s);
});

test("die Texte an den Athleten: in eigenen Worten mit Umlauten, ohne Regelnummer und ohne das Dokument", () => {
  const alle = [
    fundamentMeldung("fundament-beginn", { art: "wiedereinstieg", pauseWochen: 16, lockerBisText: "Donnerstag, 19. November 2026", ende: ENDE }),
    fundamentMeldung("fundament-beginn", { art: "wiedereinstieg", pauseWochen: 16, ende: ENDE }),
    fundamentMeldung("fundament-beginn", { art: "wiedereinstieg", pauseWochen: null, ende: ENDE }),
    fundamentMeldung("fundament-ende", { art: "einsteiger", grund: "kriterien" }),
    fundamentMeldung("fundament-ende", { art: "wiedereinstieg", grund: "kriterien" }),
    fundamentMeldung("fundament-ende", { art: "einsteiger", grund: "ohne-antwort" }),
    fundamentMeldung("fundament-ende", { art: "wiedereinstieg", grund: "ohne-antwort" }),
    fundamentMeldung("fundament-entscheid", { art: "einsteiger", grund: "sechs-monate", woche: 27, endetAmText: "Mittwoch, 25. November 2026" }),
    fundamentMeldung("fundament-entscheid", { art: "einsteiger", grund: "zwoelf-monate", woche: 53, endetAmText: "Mittwoch, 25. November 2026" }),
    fundamentMeldung("fundament-entscheid", { art: "wiedereinstieg", grund: "nicht-messbar", woche: 9, endetAmText: "Mittwoch, 25. November 2026" }),
    fundamentMeldung("fundament-waechter", { art: "wiedereinstieg" }),
  ];
  for (const t of alle) {
    assert.doesNotMatch(t, /R-\d|Abschnitt|\b\d+\.\d+\b(?! [A-Z])|Referenz|Trainingswissenschaft|Dokument|Framework/, t);
    assert.doesNotMatch(t, /\b(fuer|ueber|zurueck|laeuft|faellig|koennen|naechst|waehrend|verlaenger|gefuehl|fuehr)/i, `ohne Umlaute: ${t}`);
    assert.doesNotMatch(t, /ß/, t);
    assert.equal(ohneDokumentVerweise(t), t, "der Filter beim Schreiben findet nichts");
  }
  // Was sie zusagen.
  // Der Code kennt nur die Aufzeichnungen. Er behauptet keine Pause und sagt, was zu tun ist, wenn es keine war.
  assert.match(alle[0], /^Willkommen zurück! Nach 16 Wochen ohne aufgezeichnetes Training starten wir mit einer Fundamentphase: bis und mit Donnerstag, 19\. November 2026 nur locker, danach eine Schwelleneinheit pro Woche/);
  for (const t of alle.slice(0, 2)) assert.ok(t.endsWith(KEINE_PAUSE), t);
  assert.doesNotMatch(alle[1], /nur locker/, "liegen die zwei lockeren Wochen hinter ihm, sagt sie sie nicht an");
  assert.match(alle[1], /starten wir mit einer Fundamentphase: eine Schwelleneinheit pro Woche, noch nichts darüber, ein ruhiger Aufbau\./);
  // Laufen kennt keine Blockwoche mehr (lib/grundmodell.ts): die Meldung verspricht keine.
  assert.doesNotMatch(alle[1], /Blockwoche/);
  assert.match(alle[2], /^Willkommen zurück! Nach der langen Pause/);
  for (const t of alle.slice(0, 3)) assert.ok(t.includes(`Sie endet, sobald ${ENDE.bedingung}. Das prüfe ich an deinen Daten, zum ersten Mal am Montag, 21. Dezember 2026.`), t);
  assert.match(alle[3], /Ich führe dich ab heute als Amateur\.$/, "der Einsteiger hoert vom Level");
  assert.doesNotMatch(alle[4], /Amateur/, "der Wiedereinsteiger nicht — sein Level aendert sich nicht");
  assert.match(alle[5], /Ich hatte dich gefragt, ob wir sie verlängern sollen, und keinen Grund dafür gehört\./);
  assert.match(alle[7], /Läuft es einfach nach Plan, ist das auch ein Grund\. Ohne Antwort endet sie am Mittwoch, 25\. November 2026\.$/);
  assert.doesNotMatch(alle[8], /nach Plan/, "nach zwoelf Monaten ist 'laeuft planmaessig' kein Grund mehr");
  assert.match(alle[8], /seit zwölf Monaten/);
  assert.match(alle[9], /nicht alles lässt sich bei dir messen/);
  // Der Waechter gilt auch ohne Phase: von einer Vorsichtsphase spricht er nur, wenn eine laeuft.
  assert.doesNotMatch(alle[10], /Vorsichtsphase/);
  assert.match(fundamentMeldung("fundament-waechter", { art: "wiedereinstieg", phaseLaeuft: true }), /Das ist länger, als eine Vorsichtsphase dauern sollte\./);
});

test("/plan zeigt, was die Planpflege gespeichert hat: die laufende Phase, den faelligen Entscheid, den Waechter", () => {
  const wieder = { art: "wiedereinstieg", beginn: vor(5), quelle: "daten", pauseWochen: 16 };
  const s = fundamentSteuerungAus({ eintrag: wieder, level: "amateur", setupAm: vor(300), heute: HEUTE });
  const h = fundamentHinweise({ steuerung: s, eintrag: wieder, waechterGemeldet: false, heute: HEUTE, sport: "laufsport" });
  assert.equal(h.length, 1);
  const tagKurz = (iso) => `Montag, ${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`;
  assert.ok(h[0].text.endsWith(`Sie endet, sobald ${ENDE.bedingung}. Nächste Prüfung: ${tagKurz(naechstePruefung(wieder, HEUTE))}`), h[0].text);
  assert.equal(h[0].dringend, false);
  assert.match(h[0].text, /in der Fundamentphase nach deiner Pause: bis .* nur lockere Einheiten, danach eine Schwelleneinheit pro Woche\./);

  // Ein vermerkter Entscheid ist dringend und nennt den Tag, an dem die Phase ohne Antwort endet.
  const neuling = { art: "einsteiger", beginn: vor(190), quelle: "einrichtung", entscheid: { seit: vor(3), grund: "sechs-monate" } };
  const sn = fundamentSteuerungAus({ eintrag: neuling, level: "einsteiger", setupAm: vor(190), heute: HEUTE });
  const hn = fundamentHinweise({ steuerung: sn, eintrag: neuling, waechterGemeldet: false, heute: HEUTE });
  assert.doesNotMatch(hn[0].text, /Nächste Prüfung/, "mit einem faelligen Entscheid zaehlt dessen Frist");
  assert.deepEqual(hn.map((x) => [x.art, x.dringend]), [["info", false], ["warnung", true]]);
  assert.match(hn[1].text, /Für deine Fundamentphase ist ein Entscheid fällig: beenden, oder mit einem Grund verlängern\? Sag es dem Coach im Chat\. Ohne Antwort endet sie am /);
  // Das Datum traegt seinen Punkt, der Satz keinen zweiten (Sichtpruefung 11.11.2026: "22.11..").
  assert.equal(hn[1].text.endsWith(`endet sie am ${["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"][new Date(`${shiftIsoDate(vor(3), 14)}T12:00:00Z`).getUTCDay()]}, ${Number(shiftIsoDate(vor(3), 14).slice(8, 10))}.${Number(shiftIsoDate(vor(3), 14).slice(5, 7))}.`), true, hn[1].text);
  for (const x of fundamentHinweise({ steuerung: sn, eintrag: neuling, waechterGemeldet: true, heute: HEUTE })) assert.doesNotMatch(x.text, /\.\./, x.text);
  // Eine Verlaengerung nach dem Entscheid nimmt ihn weg.
  const verlaengert = { ...neuling, verlaengerungen: [{ am: vor(1), bis: shiftIsoDate(HEUTE, 30), grund: "laeuft planmaessig" }] };
  const hv = fundamentHinweise({ steuerung: sn, eintrag: verlaengert, waechterGemeldet: false, heute: HEUTE });
  assert.equal(hv.length, 1);
  assert.match(hv[0].text, /Nächste Prüfung: Montag, /, "verlaengert laeuft die Pruefung weiter");

  // Der Waechter gilt auch ohne Phase.
  const ohne = fundamentSteuerungAus({ eintrag: null, level: "amateur", setupAm: vor(300), heute: HEUTE });
  assert.deepEqual(fundamentHinweise({ steuerung: ohne, eintrag: null, waechterGemeldet: false, heute: HEUTE }), []);
  const w = fundamentHinweise({ steuerung: ohne, eintrag: null, waechterGemeldet: true, heute: HEUTE });
  assert.equal(w.length, 1);
  assert.equal(w[0].dringend, true);
  for (const x of [...h, ...hn, ...w]) assert.doesNotMatch(x.text, /R-\d|Abschnitt|\b(fuer|ueber|laeuft|faellig)\b/);

  // Verdrahtet: /plan liest nur den gespeicherten Stand und laedt den Versand nicht mit.
  const seite = readFileSync(new URL("../app/plan/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /fundamentHinweise\(\{\s*steuerung: pruef\.fundament,\s*eintrag: profile\.fundament,\s*waechterGemeldet: await waechterGemeldet\(user\.sub\),\s*heute: today,\s*sport: profile\.sport,\s*\}\)/);
  assert.match(seite, /from "@\/lib\/fundamentWaechterStand"/);
  assert.doesNotMatch(seite, /fundamentPflege/);
  assert.doesNotMatch(readFileSync(new URL("../lib/fundamentWaechterStand.ts", import.meta.url), "utf8"), /^import (?!.*from "\.\/repo")/m, "nur repo");
});

test("krankheitsTage: Fieber ab 38 Grad oder ein Symptom der Liste — und Kriterium 3 bekommt sie in Pflege und Kontext", async () => {
  const { krankheitsTage, KRANKHEITS_SYMPTOME } = await import("../lib/krankheit.ts");
  const tage = [
    { date: "2026-11-05", tagesDetail: null },
    { date: "2026-11-01", tagesDetail: { koerpertempC: 38.0 } },
    { date: "2026-11-02", tagesDetail: { koerpertempC: 37.9 } },
    { date: "2026-11-03", tagesDetail: { symptome: { [KRANKHEITS_SYMPTOME[0]]: "leicht" } } },
    { date: "2026-11-04", tagesDetail: { symptome: { erfunden: "stark" } } },
  ];
  assert.deepEqual(krankheitsTage(tage), ["2026-11-01", "2026-11-03"]);
  // Verdrahtet: die Pflege liest die Gesundheitsdaten ueber das Fenster der Kriterien und drei
  // Tage danach, der Kontext aus denselben Tagen wie die Sperre.
  const quelle = readFileSync(new URL("../lib/fundamentPflege.ts", import.meta.url), "utf8");
  assert.match(quelle, /const GESUNDHEIT_TAGE = 40;/);
  assert.match(quelle, /getHealthMetrics\(userId, GESUNDHEIT_TAGE\)/);
  assert.match(quelle, /krankTage: krankheitsTage\(gesundheit\),/);
  assert.match(readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8"), /krankTage: krankheitsTage\(healthDays\),/);
  // Die Einhaltung der Kriterien zaehlt keine Platzhalter des Standardplans (CLAUDE.md, Regel 1).
  assert.match(readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8"), /getPastPlannedWorkouts\(userId, von, bis\)\)\.filter\(\(p\) => p\.herkunft !== "standard"\)/);
});

test("der Planlauf pflegt die Phase VOR der Planung — und liest das Profil danach neu", () => {
  const route = readFileSync(new URL("../app/api/cron/plan-review/route.ts", import.meta.url), "utf8");
  const pflegeAn = route.indexOf("await pflegeFundament(userId, {");
  const planAn = route.indexOf("const need = planRefreshNeed(");
  assert.ok(pflegeAn > 0 && planAn > pflegeAn, "die Pflege steht vor planRefreshNeed");
  assert.match(route, /belastungsWarnung: overload\.level === "reduzieren",/);
  assert.match(route, /const planProfil = pflege\.geaendert \? await getAthleteProfile\(userId\) : profile;/);
  assert.match(route, /const need = planRefreshNeed\(\s*planProfil,/);
});

// ── Die Planpflege gegen die lokale Datenbank ─────────────────────────────────

test("Beginn aus den Daten: lange Pause nach dem Kontostart, Rueckkehr vor fuenf Tagen — einmal, mit Meldung", async () => {
  const id = await konto({ setupVorTagen: 220 });
  await laeufe(id, [...alleZwei(210, 120), ...alleZwei(5, 1)]);
  const r = await pflege(id);
  assert.equal(r.geaendert, true, JSON.stringify(r));
  assert.equal(r.ausgesetzt, false);
  assert.match(r.text, /Fundamentphase begonnen \(Wiedereinstieg nach 16 Wochen Pause/);
  assert.deepEqual((await getAthleteProfile(id)).fundament, { art: "wiedereinstieg", beginn: vor(5), quelle: "daten", pauseWochen: 16 });
  const msgs = await nachrichten(id);
  assert.equal(msgs.length, 1);
  assert.equal(
    msgs[0],
    `Willkommen zurück! Nach 16 Wochen ohne aufgezeichnetes Training starten wir mit einer Fundamentphase: bis und mit ${datumLang(shiftIsoDate(HEUTE, 8))} nur locker, danach eine Schwelleneinheit pro Woche, noch nichts darüber, ein ruhiger Aufbau. ` +
      `Sie endet, sobald ${endeBedingung("wiedereinstieg", (await getAthleteProfile(id)).sport)}. Das prüfe ich an deinen Daten, zum ersten Mal am ${datumLang(naechstePruefung({ art: "wiedereinstieg", beginn: vor(5) }, HEUTE))}.` +
      KEINE_PAUSE,
  );
  // Der Neuaufbau danach nennt seinen Grund: geaendert hat der Planlauf etwas, nicht der Athlet.
  const danach = { ...(await getAthleteProfile(id)), coachIntroCompleted: true, planLastRegeneratedAt: new Date(Date.now() - 3_600_000) };
  assert.equal(
    planRefreshNeed(danach, "2099-01-01", HEUTE).athlet,
    "Die Grundlage deines Plans hat sich geändert (etwa Ziel, Wochenstunden oder Trainingsphase), darum habe ich neu geplant.",
  );
  // Die naechste Nacht: der Eintrag ist da, die Pause ist nicht mehr neu — nichts.
  const r2 = await pflege(id);
  assert.equal(r2.geaendert, false, JSON.stringify(r2));
  assert.equal((await nachrichten(id)).length, 1);
});

// Am 27.12.2026 widersprach jemand der Pause, der Coach gab ihm recht, und der naechste Planlauf begann
// damit die Phase: das Werkzeug lehnte «beenden» ab, solange keine lief.
test("widerspricht er der Pause, beginnt keine Phase, und niemand spricht ihn nochmals darauf an", async () => {
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const kontext = async (id, gespraech, compact = true, letztePlanung = {}) =>
    buildAthleteContext({
      profile: await getAthleteProfile(id), memory: [], activities: await getActivities(id, 500), healthDays: [], zyklusTage: [], races: [], plan: [], mahlzeitenFenster: [],
      compact, ...(gespraech ? { verbundeneApps: new Set() } : {}), ...letztePlanung,
    });
  const sagen = (id) => executeSettingsTool(id, { reasoning: "Er widerspricht der Pause.", fundament: { aktion: "keinePause", grund: "dreimal pro Woche gelaufen, ohne Uhr" } });

  const id = await konto({ setupVorTagen: 220 });
  await laeufe(id, [...alleZwei(210, 120), ...alleZwei(5, 1)]);
  assert.match(await kontext(id, true), /LANGE PAUSE ERKANNT[\s\S]*aktion 'keinePause'/, "der Coach weiss, wie er es festhaelt");
  for (const compact of [true, false]) assert.doesNotMatch(await kontext(id, false, compact), /keinePause/, "Nachrichten von sich aus und die Planung haben das Werkzeug nicht");
  assert.ok(SETTINGS_TOOL.input_schema.properties.fundament.properties.aktion.enum.includes("keinePause"));
  assert.match(await sagen(id), /war keine Pause[\s\S]*neu erstellt/);
  assert.equal((await pflege(id)).geaendert, false);
  assert.deepEqual(await nachrichten(id), []);
  const danach = await kontext(id, true);
  assert.match(danach, /## Wiedereinstieg \(.*\)\nNicht aktiv\. In den Aufzeichnungen fehlen 115 Tage/);
  assert.match(danach, /## Fundamentphase \(.*\)\nKeine Fundamentphase\. Level: amateur\.\n/);
  assert.doesNotMatch(danach, /LANGE PAUSE ERKANNT|keinePause/);

  // Und wenn er erst nach der Meldung widerspricht: die Phase endet und beginnt nicht wieder.
  const spaet = await konto({ setupVorTagen: 220 });
  await laeufe(spaet, [...alleZwei(210, 120), ...alleZwei(5, 1)]);
  assert.equal((await pflege(spaet)).geaendert, true);
  // Was unter der falschen Pause geplant wurde, gibt der naechsten Planung die Grenze nicht weiter.
  const phase = { label: "Wiedereinstieg – Grundlage", focus: "Im Wiedereinstieg bleibt der Umfang klein. Kraft zweimal." };
  const letzte = { currentPhase: phase, macroOutlook: [{ weekOffset: 0, ...phase }, { weekOffset: 1, label: "Aufbau", focus: "Umfang hält an der Grenze von rund 180 Min." }] };
  const vorher = await kontext(spaet, false, false, letzte);
  assert.match(vorher, /— Phase: Wiedereinstieg – Grundlage, Im Wiedereinstieg bleibt der Umfang klein\. Kraft zweimal\.\n/);
  assert.match(vorher, /Ausblick bis 4 Wochen[^\n]*\n- Woche \+0: Wiedereinstieg – Grundlage[^\n]*\n- Woche \+1: Aufbau — Umfang hält an der Grenze von rund 180 Min\./);
  assert.match(await sagen(spaet), /die Fundamentphase ist beendet/);
  const nachher = await kontext(spaet, false, false, letzte);
  assert.match(nachher, /— Phase: Grundlage, Kraft zweimal\.\n/);
  assert.doesNotMatch(nachher, /Ausblick bis 4 Wochen|180 Min/);
  // Der kurze Wiedereinstieg endet nach sechs Wochen, die Fundamentphase laeuft weiter: beides gilt noch.
  const lang = await konto({ setupVorTagen: 300, fundament: { art: "wiedereinstieg", beginn: vor(50), quelle: "daten", pauseWochen: 16 } });
  await laeufe(lang, [...alleZwei(290, 165), ...alleZwei(50, 1)]);
  const laeuftWeiter = await kontext(lang, false, false, letzte);
  assert.match(laeuftWeiter, /## Wiedereinstieg \(.*\)\nNicht aktiv/);
  assert.match(laeuftWeiter, /\n- Woche \+1: Aufbau — Umfang hält an der Grenze von rund 180 Min\./);
  assert.match(laeuftWeiter, /— Phase: Wiedereinstieg – Grundlage, Im Wiedereinstieg bleibt der Umfang klein\. Kraft zweimal\.\n/);
  assert.deepEqual((await getAthleteProfile(spaet)).fundament, {
    art: "wiedereinstieg", beginn: vor(5), quelle: "daten", pauseWochen: 16, ohnePauseBis: HEUTE, ende: { am: HEUTE, grund: "athlet" },
  });
  assert.equal((await pflege(spaet)).geaendert, false);
  assert.equal((await nachrichten(spaet)).length, 1);
});

test("scheitert die Zustellung, steht die Meldung trotzdem im Chat — der Zustand ist da schon geschrieben", async () => {
  // Pruefer-Befund 11.11.2026: meldeAthleten schreibt bei einem Fehlschlag nichts in den
  // Chat, und die naechste Nacht hat keine Aktion mehr — die Meldung waere verloren.
  const id = await konto({ setupVorTagen: 220 });
  await laeufe(id, [...alleZwei(210, 120), ...alleZwei(5, 1)]);
  await db.insert(connections).values({ userId: id, provider: "telegram", externalId: "4242" });
  process.env.TELEGRAM_BOT_TOKEN = "123:nur-fuer-den-test";
  try {
    const r = await pflege(id);
    assert.equal(r.geaendert, true, JSON.stringify(r));
    assert.match(r.text ?? "", /fundament-beginn nicht zugestellt \(.+\) — steht im Chat/, JSON.stringify(r));
    const msgs = await nachrichten(id);
    assert.equal(msgs.length, 1, "genau einmal im Chat");
    assert.match(msgs[0], /^Willkommen zurück! Nach 16 Wochen ohne aufgezeichnetes Training/);
  } finally {
    delete process.env.TELEGRAM_BOT_TOKEN;
  }
});

test("eine Rueckkehr vor mehr als sechs Wochen beginnt keine Phase — der Athlet trainiert laengst wieder", async () => {
  const id = await konto({ setupVorTagen: 300 });
  await laeufe(id, [...alleZwei(290, 200), ...alleZwei(80, 1)]);
  const r = await pflege(id);
  assert.equal(r.geaendert, false, JSON.stringify(r));
  assert.equal((await getAthleteProfile(id)).fundament ?? null, null);
  assert.deepEqual(await nachrichten(id), []);
});

test("ein vermerkter Entscheid ohne Antwort beendet die Phase nach 14 Tagen — beim Einsteiger mit dem Level Amateur", async () => {
  const id = await konto({
    level: "einsteiger",
    setupVorTagen: 200,
    fundament: { art: "einsteiger", beginn: vor(200), quelle: "einrichtung", entscheid: { seit: vor(15), grund: "sechs-monate" } },
  });
  await laeufe(id, alleZwei(190, 1));
  const r = await pflege(id);
  assert.equal(r.geaendert, true, JSON.stringify(r));
  assert.match(r.text, /Fundamentphase beendet \(ohne-antwort\), Level jetzt Amateur/);
  const p = await getAthleteProfile(id);
  assert.equal(p.level, "amateur");
  assert.deepEqual(p.fundament.ende, { am: HEUTE, grund: "ohne-antwort" });
  const msgs = await nachrichten(id);
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /^Deine Fundamentphase endet heute\..*Ich führe dich ab heute als Amateur\./s);
  // Beendet ist beendet: die naechste Nacht schreibt und meldet nichts mehr.
  const r2 = await pflege(id);
  assert.equal(r2.geaendert, false, JSON.stringify(r2));
  assert.equal((await nachrichten(id)).length, 1);
});

test("nach sechs Monaten wird der Entscheid vermerkt und angekuendigt — einmal, mit dem Tag des Endes", async () => {
  const id = await konto({ level: "einsteiger", setupVorTagen: 190, fundament: { art: "einsteiger", beginn: vor(190), quelle: "einrichtung" } });
  await laeufe(id, alleZwei(185, 1));
  const r = await pflege(id);
  assert.equal(r.geaendert, true, JSON.stringify(r));
  assert.match(r.text, /Entscheid zur Fundamentphase faellig \(sechs-monate\)/);
  assert.deepEqual((await getAthleteProfile(id)).fundament.entscheid, { seit: HEUTE, grund: "sechs-monate" });
  const msgs = await nachrichten(id);
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /^Deine Fundamentphase läuft seit sechs Monaten\. Zeit für einen Entscheid/);
  assert.ok(msgs[0].endsWith(`Läuft es einfach nach Plan, ist das auch ein Grund. Ohne Antwort endet sie am ${datumLang(shiftIsoDate(HEUTE, 14))}.`), msgs[0]);
  // Der vermerkte Entscheid laeuft mit seiner Frist — kein zweiter, keine zweite Meldung.
  const r2 = await pflege(id);
  assert.equal(r2.geaendert, false, JSON.stringify(r2));
  assert.equal((await nachrichten(id)).length, 1);
});

test("der Waechter: zwoelf Wochen gemessen ohne Reiz melden einmal; ein Schwellenlauf gibt ihn frei", async () => {
  const id = await konto({ setupVorTagen: 120, performanceSettings: { thresholdPaceMinPerKm: 4.5 } });
  await laeufe(id, alleZwei(110, 2));
  const r = await pflege(id);
  assert.equal(r.geaendert, false, "der Waechter aendert das Profil nicht");
  assert.match(r.text ?? "", /Waechter gemeldet \(nur-chat\)/, JSON.stringify(r));
  assert.equal(await waechterGemeldet(id), true);
  assert.deepEqual(await nachrichten(id), [fundamentMeldung("fundament-waechter", { art: "wiedereinstieg" })]);
  // Die naechste Nacht: derselbe Anlass meldet nicht noch einmal.
  await pflege(id);
  assert.equal((await nachrichten(id)).length, 1);
  assert.equal((await meldungen(id, WAECHTER_MELDUNG.kind)).length, 1);
  // Mit belastungsWarnung schweigt er — die Meldung bleibt aber bis zum naechsten Reiz stehen.
  const still = await pflege(id, { belastungsWarnung: true });
  assert.doesNotMatch(still.text ?? "", /Waechter/);
  assert.equal(await waechterGemeldet(id), true);

  // Gestern 25 Minuten an der Schwelle (4:30/km bei Schwelle 4:30): der Anlass ist vorbei.
  await laeufe(id, [vor(1)], { pace: 4.5, dauer: 25 });
  const r3 = await pflege(id);
  assert.match(r3.text ?? "", /Waechter zurueckgesetzt \(wieder ein Reiz\)/, JSON.stringify(r3));
  assert.equal(await waechterGemeldet(id), false);
  assert.equal((await meldungen(id, WAECHTER_MELDUNG.kind)).length, 0, "ein spaeterer Anlass darf wieder melden");
});

// Der Zehn-Tage-Waechter (lib/qualitaetsWaechterPflege.ts) laeuft im selben Planlauf nach der Pflege hier.
const qualitaet = async (id) => {
  const { pflegeQualitaetsWaechter } = await import("../lib/qualitaetsWaechterPflege.ts");
  return pflegeQualitaetsWaechter(id, { profile: await getAthleteProfile(id), heute: HEUTE, belastungsWarnung: false, races: [], rennserien: [], plan: [] });
};

test("bis gestern ohne Aufzeichnung trainiert: beide Waechter schweigen, und was schon gemeldet war, faellt weg (28.12.2026)", async () => {
  // Drei Tage nach der ersten Aufzeichnung seit Monaten bekam jemand «seit zwoelf Wochen» und «seit 28 Tagen
  // keine Einheit an der Schwelle», einen Tag nach der Klarstellung, dass es keine Pause war.
  const { QUALITAETS_MELDUNG } = await import("../lib/qualitaetsWaechter.ts");
  const fundament = { art: "wiedereinstieg", beginn: vor(5), quelle: "daten", pauseWochen: 16, ende: { am: vor(1), grund: "athlet" }, ohnePauseBis: vor(1) };
  const id = await konto({ setupVorTagen: 220, performanceSettings: { thresholdPaceMinPerKm: 4.5 }, fundament });
  await laeufe(id, [...alleZwei(210, 120), ...alleZwei(5, 1)]);
  assert.deepEqual([(await pflege(id)).text, await qualitaet(id)], [null, null]);
  assert.deepEqual(await nachrichten(id), []);

  // Stehen die Meldungen schon (vor der Klarstellung oder aus dem Fehler vom 28.12.), nimmt der naechste Lauf sie zurueck.
  for (const m of [WAECHTER_MELDUNG, QUALITAETS_MELDUNG]) await vermerkeVersand(id, m.kind, [m.dedupKey]);
  assert.equal(await waechterGemeldet(id), true);
  assert.match((await pflege(id)).text ?? "", /Waechter zurueckgesetzt \(Luecke in der Aufzeichnung\)/);
  assert.equal(await waechterGemeldet(id), false, "/plan zeigt die Warnung nicht weiter");
  assert.match((await qualitaet(id)) ?? "", /zurueckgesetzt \(kein Anlass mehr\)/);
  assert.equal((await meldungen(id, QUALITAETS_MELDUNG.kind)).length, 0);
  assert.deepEqual(await nachrichten(id), []);
});

test("ein Anlass, ein Hinweis: nach dem Zwoelf-Wochen-Hinweis schweigt der Zehn-Tage-Waechter", async () => {
  const ohneReiz = async () => {
    const id = await konto({ setupVorTagen: 120, performanceSettings: { thresholdPaceMinPerKm: 4.5 } });
    await laeufe(id, alleZwei(110, 2));
    return id;
  };
  // Allein haette er denselben Anlass (nachts wartet die Meldung aufs Tagesfenster).
  assert.match((await qualitaet(await ohneReiz())) ?? "", /^Qualitaets-Waechter.*seit 28 Tagen kein Reiz/);
  const id = await ohneReiz();
  assert.match((await pflege(id)).text ?? "", /Waechter gemeldet/);
  assert.equal(await qualitaet(id), null);
  assert.deepEqual(await nachrichten(id), [fundamentMeldung("fundament-waechter", { art: "wiedereinstieg" })]);
});

test("laeuft eine Phase, nennt der Waechter sie; eine begruendete Verlaengerung gibt ihn frei", async () => {
  const phase = { art: "wiedereinstieg", beginn: vor(100), quelle: "athlet", pauseWochen: 16 };
  const id = await konto({ setupVorTagen: 120, performanceSettings: { thresholdPaceMinPerKm: 4.5 }, fundament: phase });
  await laeufe(id, alleZwei(110, 2));
  const r = await pflege(id);
  assert.match(r.text ?? "", /Waechter gemeldet/, JSON.stringify(r));
  assert.deepEqual(await nachrichten(id), [fundamentMeldung("fundament-waechter", { art: "wiedereinstieg", phaseLaeuft: true })]);
  // Coach und Athlet verlaengern die Phase begruendet — eine bewusste Abmachung: der Anlass
  // ist vorbei, /plan zeigt ihn nicht weiter, ein spaeterer darf neu melden.
  await db
    .update(athleteProfiles)
    .set({ fundament: { ...phase, verlaengerungen: [{ am: vor(1), bis: shiftIsoDate(HEUTE, 30), grund: "Knie, Physio" }] } })
    .where(eq(athleteProfiles.userId, id));
  const r2 = await pflege(id);
  assert.match(r2.text ?? "", /Waechter zurueckgesetzt \(begruendet verlaengert\)/, JSON.stringify(r2));
  assert.equal(await waechterGemeldet(id), false);
  assert.equal((await nachrichten(id)).length, 1, "keine zweite Meldung");
});

test("das Werkzeug: beginnen ab 12 Wochen, verlaengern nur mit Grund und Datum, beenden mit Grund", async () => {
  const id = await konto({ setupVorTagen: 300 });
  const kurz = await executeSettingsTool(id, { reasoning: "acht Wochen Pause", fundament: { aktion: "beginnen", pauseWochen: 8 } });
  assert.match(kurz, /Fundamentphase NICHT begonnen: sie gilt ab 12 Wochen Pause/, kurz);
  assert.equal((await getAthleteProfile(id)).fundament ?? null, null);

  const los = await executeSettingsTool(id, { reasoning: "Er war fuenf Monate verletzt.", fundament: { aktion: "beginnen", pauseWochen: 22 } });
  assert.match(los, /Fundamentphase \(Wiedereinstieg nach 22 Wochen Pause\) beginnt heute/, los);
  assert.deepEqual((await getAthleteProfile(id)).fundament, { art: "wiedereinstieg", beginn: HEUTE, quelle: "athlet", pauseWochen: 22 });

  const ohneDatum = await executeSettingsTool(id, { reasoning: "verlaengern", fundament: { aktion: "verlaengern", grund: "Knie noch empfindlich" } });
  assert.match(ohneDatum, /Verlaengerung NICHT gespeichert: sie braucht ein Datum nach heute/, ohneDatum);
  const zuWeit = await executeSettingsTool(id, { reasoning: "verlaengern", fundament: { aktion: "verlaengern", grund: "Knie", bis: shiftIsoDate(HEUTE, 120) } });
  assert.match(zuWeit, /Verlaengerung NICHT gespeichert: hoechstens bis/, zuWeit);
  const ok = await executeSettingsTool(id, { reasoning: "verlaengern", fundament: { aktion: "verlaengern", grund: "Knie noch empfindlich", bis: shiftIsoDate(HEUTE, 28) } });
  assert.match(ok, /begruendet verlaengert/, ok);
  assert.deepEqual((await getAthleteProfile(id)).fundament.verlaengerungen, [{ am: HEUTE, bis: shiftIsoDate(HEUTE, 28), grund: "Knie noch empfindlich" }]);

  const ohneGrund = await executeSettingsTool(id, { reasoning: "beenden", fundament: { aktion: "beenden" } });
  assert.match(ohneGrund, /Fundamentphase NICHT beendet: das Ende braucht einen Grund/, ohneGrund);
  const ende = await executeSettingsTool(id, { reasoning: "beenden", fundament: { aktion: "beenden", grund: "fuehlt sich wieder voll fit" } });
  assert.match(ende, /Fundamentphase beendet/, ende);
  const p = await getAthleteProfile(id);
  assert.deepEqual(p.fundament.ende, { am: HEUTE, grund: "athlet" });
  assert.equal(p.level, "amateur", "ein Wiedereinsteiger behaelt sein Level");
  assert.deepEqual(await nachrichten(id), [], "das Werkzeug schreibt dem Athleten nichts — das tut die Antwort des Coachs");
});

test("das Werkzeug beim Einsteiger: kein Wiedereinstieg fuer einen Neuling; ein Levelwechsel beendet seine Phase", async () => {
  const id = await konto({ level: "einsteiger", setupVorTagen: 40 });
  const nein = await executeSettingsTool(id, { reasoning: "Pause", fundament: { aktion: "beginnen", pauseWochen: 20 } });
  assert.match(nein, /ein Neuling hat keinen Wiedereinstieg/, nein);
  // Der Levelwechsel ueber das Werkzeug traegt die abgeleitete Phase mit: sie endet mit Grund "level".
  const wechsel = await executeSettingsTool(id, { reasoning: "Er laeuft seit Jahren, nur gerade wenig.", level: "amateur" });
  assert.match(wechsel, /Einsteiger-Fundament beendet \(Levelwechsel\)/, wechsel);
  const p = await getAthleteProfile(id);
  assert.equal(p.level, "amateur");
  assert.deepEqual(p.fundament, { art: "einsteiger", beginn: vor(40), quelle: "einrichtung", ende: { am: HEUTE, grund: "level" } });
});

test("ruht der Coach (Probezeit abgelaufen), ist die Pflege ausgesetzt — kein Fehler, keine Aenderung, keine Meldung", async () => {
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();
  try {
    const id = await konto({ level: "einsteiger", setupVorTagen: 190, fundament: { art: "einsteiger", beginn: vor(190), quelle: "einrichtung" } });
    await laeufe(id, alleZwei(185, 1));
    const r = await pflege(id);
    assert.equal(r.ausgesetzt, true, JSON.stringify(r));
    assert.equal(r.geaendert, false);
    assert.match(r.text, /Probezeit abgelaufen — fundament ausgesetzt/);
    assert.doesNotMatch(r.text, /nicht gepflegt/, "kein Fehler");
    assert.equal((await getAthleteProfile(id)).fundament.entscheid ?? null, null);
    assert.deepEqual(await nachrichten(id), []);
  } finally {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  }
});
