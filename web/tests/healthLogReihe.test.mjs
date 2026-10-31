// Eine Messreihe auf einmal nachtragen: log_health_metric mit `reihe`.
//
// ── DER ANLASS (Christof, 18.08.2026, Befund L4-06 der Chat-Analyse) ────────
// "Nimm all diese Werte des Ruhepuls auf" — eine Liste von Ruhepuls-Messungen
// mit Datum, dazu Gewichtswerte von 2022. Das Werkzeug nahm genau EINEN Tag je
// Aufruf; gespeichert wurde ein Gedaechtnis-Eintrag mit der Zusammenfassung
// ("Kern 42-47"), die Einzelwerte nie. Die Antwort war ehrlich, die Faehigkeit
// fehlte.
//
// Geprueft wird: je Tag eine Zeile (Quelle "Manuell"), was nicht passt, wird
// EINZELN zurueckgemeldet statt die ganze Reihe zu kippen, und dieselben
// Regeln wie beim Einzelwert gelten (Plausibilitaet, Schlaf als gerundete
// Kopie einer Messung).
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
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { HEALTH_LOG_TOOL, REIHE_MAX, reiheAusEingabe, executeHealthLogTool } = await import("../lib/healthLogTool.ts");

const HEUTE = "2026-10-31";

// ── LESEN ───────────────────────────────────────────────────────────────────

test("Schema: reihe ist eine Liste von Tagen, jeder mit Datum", () => {
  const reihe = HEALTH_LOG_TOOL.input_schema.properties.reihe;
  assert.equal(reihe.type, "array");
  assert.deepEqual(reihe.items.required, ["date"]);
  for (const feld of ["date", "sleepHours", "restingHr", "hrv", "weightKg"]) {
    assert.ok(reihe.items.properties[feld], `${feld} fehlt im Schema`);
  }
});

test("reiheAusEingabe: Tage zusammenfuehren, was nicht passt einzeln zurueck", () => {
  const r = reiheAusEingabe(
    [
      { date: "2022-03-01", restingHr: 44 },
      { date: "2022-03-01", weightKg: 71.2 },
      { date: "2022-02-30", restingHr: 45 },
      { date: "2022-03-02", restingHr: 4 },
      { date: "2099-01-01", restingHr: 44 },
      { date: "2022-03-03", restingHr: "46" },
      { date: "2022-03-04" },
      { restingHr: 43 },
      // Der Ruhepuls ist in der Tabelle eine ganze Zahl — 44.6 waere beim Schreiben gescheitert.
      { date: "2022-03-05", restingHr: 44.6, hrv: 61.5 },
    ],
    HEUTE,
  );
  assert.ok(!("fehler" in r), JSON.stringify(r));
  assert.deepEqual(Object.fromEntries(r.tage), {
    "2022-03-01": { restingHr: 44, weightKg: 71.2 },
    "2022-03-03": { restingHr: 46 },
    "2022-03-05": { restingHr: 45, hrv: 61.5 },
  });
  const abgelehnt = r.abgelehnt.join(" | ");
  assert.match(abgelehnt, /2022-02-30.*kein gültiges Datum/);
  assert.match(abgelehnt, /2022-03-02 Ruhepuls 4.*unplausibel/);
  assert.match(abgelehnt, /2099-01-01.*Zukunft/);
  assert.match(abgelehnt, /2022-03-04.*kein Wert/);
  assert.match(abgelehnt, /ohne Datum/);
});

test("derselbe Wert zweimal fuer denselben Tag: der spaetere gilt, und das steht da", () => {
  const r = reiheAusEingabe([{ date: "2022-03-01", restingHr: 44 }, { date: "2022-03-01", restingHr: 46 }], HEUTE);
  assert.deepEqual(r.tage.get("2022-03-01"), { restingHr: 46 });
  assert.match(r.abgelehnt.join(" "), /2022-03-01 Ruhepuls zweimal \(44 und 46\) — 46 genommen/);
});

test("JSON-Text wird gelesen; keine Liste und zu lang sind Fehler", () => {
  const text = reiheAusEingabe(JSON.stringify([{ date: "2022-03-01", restingHr: 44 }]), HEUTE);
  assert.ok(!("fehler" in text), `JSON-Text nicht gelesen: ${JSON.stringify(text)}`);
  assert.deepEqual(Object.fromEntries(text.tage), { "2022-03-01": { restingHr: 44 } });
  assert.ok("fehler" in reiheAusEingabe({ date: "2022-03-01" }, HEUTE));
  const lang = Array.from({ length: REIHE_MAX + 1 }, (_, i) => ({ date: "2022-01-01", restingHr: 40 + (i % 5) }));
  assert.match(reiheAusEingabe(lang, HEUTE).fehler, new RegExp(`hoechstens ${REIHE_MAX}`));
});

// ── DATENBANK ───────────────────────────────────────────────────────────────

let db, users, athleteProfiles, healthMetrics, eq, and, inArray;
const konten = [];
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, healthMetrics } = await import("../db/schema.ts"));
  ({ eq, and, inArray } = await import("drizzle-orm"));
}
after(async () => {
  if (LOKAL && konten.length > 0) await db.delete(users).where(inArray(users.id, konten));
});

async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `reihe-${id}@test.invalid`, name: "Reihe" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "radsport", level: "amateur", coachIntroCompleted: true });
  return id;
}
const zeilenVon = (userId) => db.select().from(healthMetrics).where(eq(healthMetrics.userId, userId));

test("CHRISTOF: eine Liste alter Ruhepuls- und Gewichtswerte steht danach je Tag in den Daten", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const uid = await konto();
  const ruhepuls = [
    ["2022-01-10", 46], ["2022-02-14", 45], ["2022-03-21", 44], ["2022-04-25", 43],
    ["2022-05-30", 42], ["2022-06-27", 43], ["2022-08-22", 44], ["2022-09-26", 47],
  ];
  const reihe = [
    ...ruhepuls.map(([date, restingHr]) => ({ date, restingHr })),
    { date: "2022-01-10", weightKg: 74.1 },
    { date: "2022-06-27", weightKg: 72.6 },
  ];
  const antwort = await executeHealthLogTool(uid, { action: "add", reihe });
  assert.match(antwort, /Messreihe eingetragen: 8 Tage \(2022-01-10 bis 2022-09-26\)/, antwort);
  assert.match(antwort, /Ruhepuls 8 Werte/);
  assert.match(antwort, /Gewicht 2 Werte/);

  const zeilen = await zeilenVon(uid);
  assert.equal(zeilen.length, 8, "nicht je Tag eine Zeile");
  assert.ok(zeilen.every((z) => z.source === "Manuell"), "Quelle ist nicht Manuell");
  for (const [date, wert] of ruhepuls) {
    const z = zeilen.find((r) => r.date === date);
    assert.equal(z?.restingHr, wert, `${date}: Ruhepuls fehlt`);
    assert.equal(z.restingHrMethod, "manual");
  }
  assert.equal(zeilen.find((r) => r.date === "2022-06-27").weightKg, 72.6);
});

test("was nicht passt, wird einzeln genannt — der Rest steht trotzdem", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const uid = await konto();
  const antwort = await executeHealthLogTool(uid, {
    action: "add",
    reihe: [{ date: "2022-03-01", restingHr: 44 }, { date: "2022-03-02", restingHr: 4 }, { date: "2022-13-01", restingHr: 45 }],
  });
  assert.match(antwort, /Messreihe eingetragen: 1 Tag/, antwort);
  assert.match(antwort, /Nicht eingetragen: .*2022-03-02 Ruhepuls 4/);
  assert.match(antwort, /2022-13-01/);
  assert.match(antwort, /Frag bei diesen nach/);
  const zeilen = await zeilenVon(uid);
  assert.deepEqual(zeilen.map((z) => z.date), ["2022-03-01"]);
});

test("nichts Lesbares oder zu lang: nichts geschrieben, und das steht da", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const uid = await konto();
  const nichts = await executeHealthLogTool(uid, { action: "add", reihe: [{ date: "2022-03-02", restingHr: 4 }] });
  assert.match(nichts, /Nichts eingetragen/, nichts);
  const lang = Array.from({ length: REIHE_MAX + 1 }, (_, i) => ({ date: `2021-01-${String((i % 28) + 1).padStart(2, "0")}`, restingHr: 44 }));
  const zuLang = await executeHealthLogTool(uid, { action: "add", reihe: lang });
  assert.match(zuLang, new RegExp(`hoechstens ${REIHE_MAX}`), zuLang);
  assert.equal((await zeilenVon(uid)).length, 0);
});

test("reihe und Einzelwerte zugleich: die Einzelwerte werden genannt, nicht still verworfen", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const uid = await konto();
  const antwort = await executeHealthLogTool(uid, { action: "add", restingHr: 50, reihe: [{ date: "2022-03-01", restingHr: 44 }] });
  assert.match(antwort, /Einzelwerte .* nicht eingetragen/, antwort);
  const zeilen = await zeilenVon(uid);
  assert.deepEqual(zeilen.map((z) => [z.date, z.restingHr]), [["2022-03-01", 44]]);
});

test("Schlaf als gerundete Kopie einer Messung wird auch in der Reihe nicht eingetragen", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const uid = await konto();
  await db.insert(healthMetrics).values({ userId: uid, date: "2026-10-20", source: "Garmin", sleepHours: 7.42 });
  const antwort = await executeHealthLogTool(uid, {
    action: "add",
    reihe: [{ date: "2026-10-20", sleepHours: 7.4 }, { date: "2026-10-21", sleepHours: 6.5 }],
  });
  assert.match(antwort, /2026-10-20 Schlaf 7.4 h.*Messung von 7.42 h/, antwort);
  const manuell = (await zeilenVon(uid)).filter((z) => z.source === "Manuell");
  assert.deepEqual(manuell.map((z) => [z.date, z.sleepHours]), [["2026-10-21", 6.5]]);
});
