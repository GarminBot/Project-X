// Abmachungen jenseits von Doppeltag, "hoechstens eine" und "nie vormittags".
//
// Aus der Analyse aller Chats (30.10.2026): diese Abmachungen standen nur im
// Gedaechtnis, und die Planung hat sie ueberplant —
//   - Alain: "dienstags keine 75 Min, sondern 55-60" (19.10.) — eine Woche
//     spaeter lag wieder ein 80-Min-Lauf auf der Uhr;
//   - Noe: "Mo und Fr Ruhetag" — der Coach machte zusaetzlich den Sonntag frei;
//   - Sabrina: "Ruhetag nur Di", Samstags-Anker 60 Min, Gehen 45 Min — wieder
//     30-40 Min geplant und der Sonntag als Ruhetag;
//   - Erich: "harte Laeufe nicht morgens im Dunkeln" — der Feldtest "morgen
//     frueh", die Bakken-Einheit um 07:20.
// Jetzt sind es Schranken im Wochenskelett: dieselbe Kette wie fuer die drei
// bisherigen (Normalisierung, Pruefung, Auftrag ans Kontextende, Werkzeug).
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
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const { normalisiereSkelett, mergeSkelett, renderSkelett, pruefeVereinbarungen, vereinbarungenAuftrag, istWeicherVerstoss, ausschlussLabel } =
  await import("../lib/skeleton.ts");
const { pruefePlan } = await import("../lib/planSanity.ts");
const { bereinigeVormittag } = await import("../lib/planNormalize.ts");

// Di 27.10., Mi 28.10., Sa 31.10., So 01.11., Mo 02.11. (2026)
const DI = "2026-10-27";
const MI = "2026-10-28";
const SA = "2026-10-31";
const SO = "2026-11-01";
const MO = "2026-11-02";

const skelett = (ausschluesse, eintraege = []) =>
  normalisiereSkelett({ eintraege, ausschluesse, gesetztAm: "2026-10-31T08:00:00.000Z", quelle: "chat" });

const z = (date, title, extra = {}) => ({ date, title, detail: "", durationMin: 60, sessionTyp: "z1z2", ...extra });

/** Wie Alain, Noe, Sabrina und Erich es gesagt haben. */
const ALLE = skelett(
  [
    { tag: "Di", was: "laenger", minuten: 60 },
    { tag: "Sa", was: "kuerzer", minuten: 60 },
    { tag: "So", was: "ruhetag" },
    { tag: "Mo", was: "intensitaetVormittag" },
  ],
  [{ tag: "Fr", rolle: "ruhe" }],
);

test("Normalisierung: die neuen Schranken bleiben, eine Dauer-Grenze nur mit gueltigen Minuten", () => {
  assert.deepEqual(
    ALLE.ausschluesse.map((a) => `${a.tag}|${a.was}|${a.minuten ?? ""}`),
    ["Di|laenger|60", "Sa|kuerzer|60", "So|ruhetag|", "Mo|intensitaetVormittag|"],
  );
  const kaputt = skelett([
    { tag: "Di", was: "laenger" },
    { tag: "Mi", was: "laenger", minuten: 5 },
    { tag: "Do", was: "kuerzer", minuten: 601 },
    { tag: "Fr", was: "kuerzer", minuten: "45" },
    { tag: "Sa", was: "laenger", minuten: 89.6 },
  ]);
  assert.deepEqual(kaputt.ausschluesse.map((a) => `${a.tag}|${a.was}|${a.minuten}`), ["Fr|kuerzer|45", "Sa|laenger|90"]);
  // Zweimal dieselbe Grenze: die spaetere gilt.
  const doppelt = skelett([
    { tag: "Di", was: "laenger", minuten: 60 },
    { tag: "Di", was: "laenger", minuten: 55 },
  ]);
  assert.deepEqual(doppelt.ausschluesse, [{ tag: "Di", was: "laenger", minuten: 55 }]);
});

test("Zusammenfuehren: ein neuer Wert ersetzt den alten, Aufheben trifft genau die eine Art", () => {
  const neu = mergeSkelett(ALLE, [], [], { ausschluesse: [{ tag: "Di", was: "laenger", minuten: 55 }] });
  assert.equal(neu.ausschluesse.find((a) => a.tag === "Di" && a.was === "laenger").minuten, 55);
  assert.equal(neu.ausschluesse.filter((a) => a.tag === "Di").length, 1);
  const ohne = mergeSkelett(neu, [], [], { ausschluesseEntfernen: [{ tag: "Di", was: "laenger" }] });
  assert.ok(!ohne.ausschluesse.some((a) => a.tag === "Di"));
  assert.ok(ohne.ausschluesse.some((a) => a.tag === "So" && a.was === "ruhetag"), "die anderen bleiben");
});

test("Pruefung: Ruhetag an einem Tag ohne Ruhetag — nur, wo wirklich einer geplant ist", () => {
  const ruhe = (date, extra = {}) => z(date, "Ruhetag", { sessionTyp: "ruhe", durationMin: 0, ...extra });
  const v = pruefeVereinbarungen(ALLE, [ruhe(SO)]);
  assert.deepEqual(v.map((x) => x.art), ["ruhetag"]);
  assert.match(v[0].text, /kein Ruhetag vereinbart/);
  assert.deepEqual(pruefeVereinbarungen(ALLE, [z(SO, "Lockerer Lauf")]), [], "Training am Sonntag ist richtig");
  assert.deepEqual(pruefeVereinbarungen(ALLE, [ruhe(SO, { pinned: true })]), [], "einen vereinbarten Ruhetag hat er selbst gewollt");
  assert.deepEqual(pruefeVereinbarungen(ALLE, []), [], "ein Tag ohne Zeile ist keine Entscheidung");
  assert.deepEqual(pruefeVereinbarungen(ALLE, [ruhe("2026-10-30")]), [], "am Freitag ist der Ruhetag vereinbart");
});

test("Pruefung: harte Einheit vormittags — nur die harte, auch nach Titel erkannt", () => {
  const v = (zeilen) => pruefeVereinbarungen(ALLE, zeilen).map((x) => x.art);
  assert.deepEqual(v([z(MO, "VO2max 5x3 Min", { sessionTyp: "hit", slot: "am" })]), ["intensitaetVormittag"]);
  assert.deepEqual(v([z(MO, "Schwelle 3x10 Min", { sessionTyp: "schwelle", startTime: "07:20" })]), ["intensitaetVormittag"]);
  assert.deepEqual(v([z(MO, "Schwelle 3x10 Min", { sessionTyp: null, startTime: "06:30" })]), ["intensitaetVormittag"], "ohne sessionTyp aus dem Titel");
  assert.deepEqual(v([z(MO, "Lockerer Lauf", { slot: "am" })]), [], "locker darf morgens");
  assert.deepEqual(v([z(MO, "Kraft", { sessionTyp: "kraft", startTime: "06:00" })]), [], "Kraft darf morgens");
  assert.deepEqual(v([z(MO, "VO2max 5x3 Min", { sessionTyp: "hit", slot: "pm" })]), [], "abends ist richtig");
  assert.deepEqual(v([z(DI, "VO2max 5x3 Min", { sessionTyp: "hit", slot: "am", durationMin: 50 })]), [], "am Dienstag gilt die Schranke nicht");
});

test("Pruefung: Dauer-Grenzen gelten fuer die Trainingszeit des ganzen Tages", () => {
  const v = (zeilen) => pruefeVereinbarungen(ALLE, zeilen).map((x) => x.art);
  assert.deepEqual(v([z(DI, "Grundlage", { durationMin: 80 })]), ["laenger"], "Alains 80 Min");
  assert.deepEqual(v([z(DI, "Grundlage", { durationMin: 60 })]), []);
  assert.deepEqual(v([z(DI, "Lauf", { durationMin: 40, slot: "am" }), z(DI, "Kraft", { durationMin: 30, slot: "pm", sessionTyp: "kraft" })]), ["laenger"], "zusammen 70");
  assert.deepEqual(v([z(DI, "Grundlage", { durationMin: 80 }), z(DI, "Kraft", { durationMin: null, sessionTyp: "kraft" })]), ["laenger"], "zu lang bleibt zu lang, auch wenn eine Dauer fehlt");
  assert.deepEqual(v([z(SA, "Anker", { durationMin: 45 })]), ["kuerzer"], "Sabrinas Samstag");
  assert.deepEqual(v([z(SA, "Anker", { durationMin: 60 })]), []);
  assert.deepEqual(v([z(SA, "Anker", { durationMin: null })]), [], "ohne Dauer laesst sich 'zu kurz' nicht behaupten");
  assert.match(pruefeVereinbarungen(ALLE, [z(DI, "Grundlage", { durationMin: 80 })])[0].text, /80 Min Training — an diesem Tag sind hoechstens 60 Min/);
});

test("Schwere: weniger als vereinbart ist eine Abwaegung, mehr nie", () => {
  for (const art of ["doppeltag", "ruhetag", "kuerzer"]) assert.equal(istWeicherVerstoss(art), true, art);
  for (const art of ["doppel", "vormittag", "laenger", "intensitaetVormittag"]) assert.equal(istWeicherVerstoss(art), false, art);
  const befunde = pruefePlan(
    [z(DI, "Grundlage", { durationMin: 80 }), z(SA, "Anker", { durationMin: 45 }), z(SO, "Ruhetag", { sessionTyp: "ruhe", durationMin: 0 })],
    { einheiten: 0, gruppen: [] },
    { skelett: ALLE },
  ).filter((b) => b.art === "struktur");
  const stufe = (art) => befunde.find((b) => b.vereinbarung === art)?.stufe;
  assert.equal(stufe("laenger"), "fehler");
  assert.equal(stufe("kuerzer"), "warnung");
  assert.equal(stufe("ruhetag"), "warnung");
});

test("Auftrag ans Kontextende und Kontext-Block nennen jede Schranke", () => {
  const auftrag = vereinbarungenAuftrag(ALLE, [MO, DI, SA, SO]);
  assert.match(auftrag, /Mo 02\.11\.: eine harte Einheit \(hit\/schwelle\) erst ab 12 Uhr/);
  assert.match(auftrag, /Di 27\.10\.: zusammen hoechstens 60 Min Training/);
  assert.match(auftrag, /Sa 31\.10\.: wenn trainiert wird, zusammen mindestens 60 Min/);
  assert.match(auftrag, /So 01\.11\.: KEIN Ruhetag/);
  const block = renderSkelett(ALLE);
  assert.match(block, /Harte Einheiten \(hit\/schwelle\) erst ab 12 Uhr an Mo/);
  assert.match(block, /Kein Ruhetag an So/);
  assert.match(block, /Trainingszeit je Tag .*Di hoechstens 60 Min, Sa mindestens 60 Min/);
});

test("Anzeige auf /plan: jede Schranke hat eine Beschriftung, die Dauer mit Minuten", () => {
  assert.deepEqual(ALLE.ausschluesse.map(ausschlussLabel), ["höchstens 60 Min", "mindestens 60 Min", "kein Ruhetag", "harte Einheit erst ab 12 Uhr"]);
  for (const was of ["intensitaet", "doppel", "vormittag"]) assert.ok(ausschlussLabel({ tag: "Mo", was }).length > 0, was);
});

test("Normalisierung: eine harte Einzel-Einheit verliert den Morgen, eine lockere und ein Paar nicht", () => {
  const hart = [{ date: MO, title: "VO2max 5x3 Min", sessionTyp: "hit", slot: "am", startTime: "07:00" }];
  assert.equal(bereinigeVormittag(hart, ALLE), true);
  assert.equal(hart[0].slot, "ganztags");
  assert.equal(hart[0].startTime, null);
  const locker = [{ date: MO, title: "Lockerer Lauf", sessionTyp: "z1z2", slot: "am", startTime: "07:00" }];
  assert.equal(bereinigeVormittag(locker, ALLE), false);
  assert.equal(locker[0].slot, "am");
  const paar = [
    { date: MO, title: "Schwelle", sessionTyp: "schwelle", slot: "am", startTime: null },
    { date: MO, title: "Kraft", sessionTyp: "kraft", slot: "pm", startTime: null },
  ];
  assert.equal(bereinigeVormittag(paar, ALLE), false, "welche der zwei weicht, ist eine Trainingsentscheidung");
  const vereinbart = [{ id: "x", date: MO, title: "Feldtest", sessionTyp: "schwelle", slot: "am", startTime: "07:00" }];
  assert.equal(bereinigeVormittag(vereinbart, ALLE), false, "eine vereinbarte Zeile bleibt");
});

test("Werkzeug: Dauer-Grenzen, 'kein Ruhetag' und 'harte erst ab 12' landen im Skelett und in der Rueckmeldung", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile } = await import("../lib/repo.ts");
  const { executeSettingsTool } = await import("../lib/settingsTool.ts");
  const [u] = await db.insert(users).values({ email: `abmachung-${randomUUID()}@test.local`, name: "Abmachung" }).returning();
  try {
    await getAthleteProfile(u.id);
    const r = await executeSettingsTool(u.id, {
      reasoning: "Alain Di hoechstens 60, Noe nur Mo und Fr Ruhetag, Erich harte nicht morgens",
      dauerGrenzen: [{ tag: "Di", hoechstensMin: 60 }, { tag: "Sa", mindestensMin: 60 }],
      keinRuhetagAn: ["So"],
      harteErstNachmittagsAn: ["Mo", "Mi"],
    });
    assert.match(r, /kein Ruhetag an So/, r);
    assert.match(r, /harte Einheit erst ab 12 Uhr an Mo, Mi/, r);
    assert.match(r, /Trainingszeit Di hoechstens 60 Min, Sa mindestens 60 Min/, r);
    const aus = (p) => p.trainingSkeleton.ausschluesse.map((a) => `${a.tag}|${a.was}|${a.minuten ?? ""}`).sort();
    assert.deepEqual(aus(await getAthleteProfile(u.id)), ["Di|laenger|60", "Mi|intensitaetVormittag|", "Mo|intensitaetVormittag|", "Sa|kuerzer|60", "So|ruhetag|"]);

    // Ein neuer Wert ersetzt den alten — auch als einzelnes Objekt geschickt.
    await executeSettingsTool(u.id, { reasoning: "Di doch 55", dauerGrenzen: { tag: "Di", hoechstensMin: 55 } });
    assert.ok(aus(await getAthleteProfile(u.id)).includes("Di|laenger|55"));
    assert.ok(!aus(await getAthleteProfile(u.id)).includes("Di|laenger|60"));

    // Widerspruch (mindestens ueber hoechstens) faellt weg, statt etwas Falsches zu speichern.
    await executeSettingsTool(u.id, { reasoning: "Widerspruch", dauerGrenzen: [{ tag: "Do", hoechstensMin: 40, mindestensMin: 60 }] });
    assert.ok(!aus(await getAthleteProfile(u.id)).some((x) => x.startsWith("Do|")));

    // Aufheben trifft genau die genannten.
    await executeSettingsTool(u.id, { reasoning: "aufheben", dauerGrenzenAufheben: ["Di"], keinRuhetagAufheben: ["So"] });
    assert.deepEqual(aus(await getAthleteProfile(u.id)), ["Mi|intensitaetVormittag|", "Mo|intensitaetVormittag|", "Sa|kuerzer|60"]);
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});

// Seit dem 23.12.2026 (lib/planAenderung.ts): zuerst die Rueckfrage, gespeichert erst auf seinen belegten Wunsch.
test("Plan-Werkzeug: 80 Min an Alains Dienstag speichert es erst auf seinen Wunsch", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const { todayIsoZurich, shiftIsoDate, weekdayShortZurich } = await import("../lib/time.ts");
  let dienstag = shiftIsoDate(todayIsoZurich(), 1);
  while (weekdayShortZurich(dienstag) !== "Di") dienstag = shiftIsoDate(dienstag, 1);
  const [u] = await db.insert(users).values({ email: `abmachung-plan-${randomUUID()}@test.local`, name: "Abmachung Plan" }).returning();
  try {
    await getAthleteProfile(u.id);
    await updateAthleteProfile(u.id, { trainingSkeleton: skelett([{ tag: "Di", was: "laenger", minuten: 60 }]) });
    const op = { action: "set", date: dienstag, title: "Grundlage", detail: "80 Min locker", durationMin: 80, sessionTyp: "z1z2" };
    const nein = await executePlanEditTool(u.id, { operations: [op] });
    assert.match(nein, /^Nichts geändert/, nein);
    assert.match(nein, /80 Min Training — an diesem Tag sind hoechstens 60 Min vereinbart/, nein);
    const r = await executePlanEditTool(u.id, { operations: [{ ...op, aufWunsch: "am Dienstag hab ich mehr Zeit" }] }, "am Dienstag hab ich mehr Zeit");
    assert.match(r, /Gespeichert, weil er es so will\. Nenn ihm in dieser Antwort einmal, was es kostet/, r);
    assert.match(r, /80 Min Training — an diesem Tag sind hoechstens 60 Min vereinbart/, r);
    const ok = await executePlanEditTool(u.id, {
      operations: [{ action: "set", date: dienstag, title: "Grundlage", detail: "55 Min locker", durationMin: 55, sessionTyp: "z1z2" }],
    });
    assert.match(ok, /^Direkt im Trainingsplan geändert/, ok);
    assert.doesNotMatch(ok, /ACHTUNG, gegen eine feste Vereinbarung|Gespeichert, weil er es so will/, ok);
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});

test("Neuaufbau: der Vorschlag laeuft durch die echte Normalisierung und wird gegen die neuen Schranken gezaehlt", async () => {
  const { vereinbarungsVerstoesseImVorschlag } = await import("../lib/plan.ts");
  const ruhe = (date) => z(date, "Ruhetag", { sessionTyp: "ruhe", durationMin: 0 });
  const woche = (ueber = {}) =>
    Object.values({
      [DI]: z(DI, "Grundlage", { durationMin: 80 }),
      [MI]: z(MI, "Lauf"),
      "2026-10-29": z("2026-10-29", "Lauf"),
      "2026-10-30": ruhe("2026-10-30"),
      [SA]: z(SA, "Anker"),
      [SO]: z(SO, "Lauf"),
      // Startzeit statt Slot: den Morgen-Slot einer Einzel-Einheit nimmt die
      // Normalisierung auch ohne Abmachung weg, die fruehe Startzeit einer
      // harten Einheit nur Regel 0c.
      [MO]: z(MO, "VO2max", { sessionTyp: "hit", startTime: "07:00", durationMin: 50 }),
      ...ueber,
    }).flat();
  const zaehle = (w) => vereinbarungsVerstoesseImVorschlag(w, [], ALLE, "amateur", { von: DI, tage: 7 }).map((v) => v.art).sort();
  // Die harte EINZEL-Einheit am Montagmorgen behebt Regel 0c selbst — es bleibt Alains Dienstag.
  assert.deepEqual(zaehle(woche()), ["laenger"]);
  // Ein Paar mit der harten Einheit am Morgen behebt sie nicht, und ein Ruhetag am Sonntag ist einer zu viel.
  assert.deepEqual(
    zaehle(
      woche({
        [MO]: [z(MO, "VO2max", { sessionTyp: "hit", slot: "am", durationMin: 50 }), z(MO, "Kraft", { sessionTyp: "kraft", slot: "pm", durationMin: 40 })],
        [SO]: ruhe(SO),
      }),
    ),
    ["intensitaetVormittag", "laenger", "ruhetag"],
  );
  // Laesst der Vorschlag den Sonntag leer, wird er ein Ruhetag — und auch das zaehlt.
  const ohneSonntag = woche().filter((x) => x.date !== SO);
  assert.ok(zaehle(ohneSonntag).includes("ruhetag"));
});
