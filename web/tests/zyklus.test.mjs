// Zyklusdaten — besondere Kategorie nach Art. 9 DSGVO.
//
// Drei Zusagen werden hier festgehalten, und alle drei sind Zusagen, die man
// nicht "meistens" einhalten kann:
//
//   1. Ohne ausdrueckliche Einwilligung werden Zyklusdaten VERWORFEN, nicht
//      gespeichert-und-ausgeblendet.
//   2. Der Widerruf LOESCHT sie — und zwar VOR dem Entfernen der Einwilligung,
//      damit es kein Fenster gibt, in dem Daten ohne Rechtsgrundlage
//      dastehen und das Anbieter-Pinning schon abgeschaltet ist.
//   3. Mit Einwilligung laeuft JEDER Modellaufruf dieses Athleten auf EINEM
//      festen Anbieter — durchgesetzt im Transport, damit keine Aufrufstelle
//      es vergessen kann.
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
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, healthMetrics } = await import("../db/schema.ts");
const { and, eq } = await import("drizzle-orm");
const {
  setzeZyklusEinwilligung,
  hatZyklusEinwilligung,
  upsertHealthMetrics,
  getAthleteProfile,
} = await import("../lib/repo.ts");
const { flussAus, istAppleHealthPayload, parseAppleHealthPayload } = await import("../lib/appleHealthPayload.ts");
const { anbieterBlock } = await import("../lib/llm/openrouterBody.ts");

async function konto() {
  const [u] = await db
    .insert(users)
    .values({ email: `zyklus-${randomUUID()}@example.invalid`, name: "Zyklus" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}
const weg = (userId) => db.delete(users).where(eq(users.id, userId));

const zeilen = (userId) =>
  db
    .select({ date: healthMetrics.date, flow: healthMetrics.menstrualFlow })
    .from(healthMetrics)
    .where(eq(healthMetrics.userId, userId));

// ── 1. Einwilligung und Widerruf ───────────────────────────────────────────

test("der Widerruf LOESCHT die Daten, er blendet sie nicht aus", async () => {
  const userId = await konto();
  try {
    await setzeZyklusEinwilligung(userId, true);
    assert.equal(await hatZyklusEinwilligung(userId), true);
    const p = await getAthleteProfile(userId);
    assert.ok(p.cycleConsentAt instanceof Date, "der Zeitpunkt muss nachweisbar sein (Art. 7 Abs. 1)");

    await upsertHealthMetrics(userId, "Apple Health", [
      { date: "2026-08-20", menstrualFlow: "mittel" },
      { date: "2026-08-21", menstrualFlow: "leicht" },
      // Ein gewoehnlicher Messwert am selben Tag — er darf den Widerruf ueberleben.
      { date: "2026-08-22", sleepHours: 7.5 },
    ]);
    assert.equal((await zeilen(userId)).filter((z) => z.flow != null).length, 2);

    await setzeZyklusEinwilligung(userId, false);
    const nachher = await zeilen(userId);
    assert.equal(nachher.filter((z) => z.flow != null).length, 0, "nach dem Widerruf darf kein Fluss mehr dastehen");
    assert.equal(await hatZyklusEinwilligung(userId), false);

    // Und der Schlafwert ist NICHT mitgelöscht worden — der Widerruf betrifft
    // die besondere Kategorie, nicht die Trainingsdaten.
    const [schlaf] = await db
      .select({ h: healthMetrics.sleepHours })
      .from(healthMetrics)
      .where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.date, "2026-08-22")));
    assert.equal(schlaf.h, 7.5);
  } finally {
    await weg(userId);
  }
});

test("ein neuer Wert ueberschreibt den alten — auch mit null", async () => {
  // Ueberall sonst schuetzt coalesce einen bestehenden Wert. Hier waere das
  // falsch herum: wer den Eintrag in seinem Tracker korrigiert oder loescht,
  // muss ihn auch bei uns los werden.
  const userId = await konto();
  try {
    await setzeZyklusEinwilligung(userId, true);
    await upsertHealthMetrics(userId, "Apple Health", [{ date: "2026-08-20", menstrualFlow: "stark" }]);
    await upsertHealthMetrics(userId, "Apple Health", [{ date: "2026-08-20", menstrualFlow: null, sleepHours: 8 }]);
    const [z] = await zeilen(userId);
    assert.equal(z.flow, null, "eine Korrektur im Tracker muss hier ankommen");
  } finally {
    await weg(userId);
  }
});

// ── 2. Der Parser ──────────────────────────────────────────────────────────

test("flussAus deutet Text, aber NIEMALS Zahlen", () => {
  assert.equal(flussAus("none"), "keine");
  assert.equal(flussAus("light"), "leicht");
  assert.equal(flussAus("Medium"), "mittel");
  assert.equal(flussAus("heavy"), "stark");
  assert.equal(flussAus("stark"), "stark");
  assert.equal(flussAus("unspecified"), "unbekannt");
  // DER WICHTIGE FALL: HealthKit zaehlt unspecified(1) light(2) medium(3)
  // heavy(4) none(5), Health Connect UNKNOWN(0) LIGHT(1) MEDIUM(2) HEAVY(3).
  // Die beiden Skalen widersprechen sich — eine "2" zu deuten hiesse raten.
  assert.equal(flussAus(2), null, "Zahlen dürfen nicht als Blutungsstärke gedeutet werden");
  assert.equal(flussAus(null), null);
  assert.equal(flussAus(""), null);
});

test("ein Zyklus-Payload wird als solcher erkannt und gelesen", () => {
  // Vorher fiel er durch istAppleHealthPayload (verlangte metrics ODER
  // workouts), landete im Legacy-Pfad und ergab HTTP 400 — der Athlet richtet
  // alles korrekt ein und bekommt einen roten Fehler.
  const payload = {
    data: { symptoms: [{ name: "menstrual_flow", data: [{ date: "2026-08-20 00:00:00 +0200", value: "medium" }] }] },
  };
  assert.equal(istAppleHealthPayload(payload), true, "Cycle Tracking ist ein eigener datatype");
  const { tage } = parseAppleHealthPayload(payload);
  assert.equal(tage.length, 1);
  assert.equal(tage[0].date, "2026-08-20");
  assert.equal(tage[0].menstrualFlow, "mittel");
});

test("Zyklus und Messwerte desselben Tages landen in EINER Zeile", () => {
  const payload = {
    data: {
      metrics: [{ name: "resting_heart_rate", units: "bpm", data: [{ date: "2026-08-20 07:00:00 +0200", qty: 48 }] }],
      symptoms: [{ name: "menstrual_flow", data: [{ date: "2026-08-20 08:00:00 +0200", value: "light" }] }],
    },
  };
  const { tage } = parseAppleHealthPayload(payload);
  assert.equal(tage.length, 1, "kein doppelter Tag");
  assert.equal(tage[0].restingHr, 48);
  assert.equal(tage[0].menstrualFlow, "leicht");
});

test("ohne Zyklus-Eintrag bleibt alles wie vorher", () => {
  // REGRESSION: der Normalfall darf von der ganzen Erweiterung nichts merken.
  const payload = {
    data: { metrics: [{ name: "step_count", units: "count", data: [{ date: "2026-08-20 00:00:00 +0200", qty: 9843 }] }] },
  };
  const { tage } = parseAppleHealthPayload(payload);
  assert.equal(tage.length, 1);
  assert.equal(tage[0].steps, 9843);
  assert.equal(tage[0].menstrualFlow, null);
});

// ── 3. Das Anbieter-Pinning ────────────────────────────────────────────────

test("gepinnt heisst: EIN Anbieter und kein Ausweichen", () => {
  const offen = anbieterBlock("z-ai/glm-5.3-flash", false);
  const gepinnt = anbieterBlock("z-ai/glm-5.3-flash", true);

  assert.equal(offen.allow_fallbacks, true, "der Normalfall weicht aus — das hob 3/5 auf 5/5");
  assert.equal(gepinnt.allow_fallbacks, false);
  assert.equal(gepinnt.only.length, 1, "genau ein Anbieter, sonst ist der Empfänger nicht bestimmbar");
  assert.equal(gepinnt.only[0], offen.only[0], "und zwar derselbe, den allow_fallbacks zuerst genommen hätte");
  // Die Trainingsdaten-Zusage gilt in BEIDEN Faellen unveraendert.
  assert.equal(offen.data_collection, "deny");
  assert.equal(gepinnt.data_collection, "deny");
});

test("das Pinning wird im TRANSPORT durchgesetzt, nicht an den Aufrufstellen", () => {
  // Es gibt ueber ein Dutzend Aufrufstellen. Eine vergessene hiesse: Art.-9-
  // Daten gehen doch an einen beliebigen Anbieter — ohne Fehler, ohne Meldung.
  // Deshalb fragt jeder der drei Transporte selbst.
  for (const datei of ["../lib/llm/aufruf.ts", "../lib/llm/strukturiert.ts", "../lib/llm/chatAufruf.ts"]) {
    const quelle = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.match(
      quelle,
      /const gepinnt = await brauchtAnbieterPinning\(a\.userId\)/,
      `${datei} muss das Pinning selbst bestimmen`,
    );
  }
  // Und es gibt nur EINEN provider-Block — drei Kopien waeren drei Stellen,
  // an denen das Pinning fehlen kann.
  const chat = readFileSync(new URL("../lib/llm/chatAufruf.ts", import.meta.url), "utf8");
  assert.doesNotMatch(chat, /allow_fallbacks:/, "chatAufruf darf den Block nicht selbst bauen");
});

test("MIT Einwilligung wird gepinnt, ohne nicht", async () => {
  const { brauchtAnbieterPinning, vergissZyklusEinwilligung } = await import("../lib/llm/zyklusSchutz.ts");
  const userId = await konto();
  try {
    assert.equal(await brauchtAnbieterPinning(userId), false);
    await setzeZyklusEinwilligung(userId, true);
    vergissZyklusEinwilligung(userId); // sonst gilt bis zu 60 s der alte Stand
    assert.equal(await brauchtAnbieterPinning(userId), true);
    await setzeZyklusEinwilligung(userId, false);
    vergissZyklusEinwilligung(userId);
    assert.equal(await brauchtAnbieterPinning(userId), false, "der Widerruf hebt es auf");
  } finally {
    await weg(userId);
  }
});

test("ohne erreichbare Datenbank wird NICHT gepinnt — dort gibt es nichts zu schuetzen", async () => {
  // KORREKTUR EINER EIGENEN ENTSCHEIDUNG. Die erste Fassung pinnte bei einem
  // Datenbankfehler vorsorglich ("im Zweifel die strengere Variante"). Das
  // klingt richtig und ist es nicht: der Athletenkontext kommt aus DERSELBEN
  // Datenbank — ist sie weg, enthaelt die Nutzlast gar keine Art.-9-Daten.
  // Dafuer haette jeder kurze Aussetzer JEDEN Athleten auf einen einzigen
  // Anbieter gezwungen (gemessen 3/5 statt 5/5 erfolgreiche Aufrufe). Sicherer
  // Schaden gegen hypothetischen Nutzen.
  //
  // Aufgefallen ist es, weil neun Testdateien kippten: sie ruehren die
  // Transporte an, ohne eine Datenbank zu brauchen, und bekamen ploetzlich ein
  // anderes Verhalten. Ein Verhalten, das niemand bestellt hat.
  const quelle = readFileSync(new URL("../lib/llm/zyklusSchutz.ts", import.meta.url), "utf8");
  const catchBlock = quelle.slice(quelle.indexOf("} catch (err)"));
  assert.match(catchBlock.slice(0, 600), /return treffer\.ja;/, "der letzte bekannte Stand gilt weiter");
  assert.match(catchBlock.slice(0, 600), /return false;/, "sonst wird nicht gepinnt");

  const { brauchtAnbieterPinning } = await import("../lib/llm/zyklusSchutz.ts");
  assert.equal(await brauchtAnbieterPinning(undefined), false, "ohne Athlet gibt es nichts zu pinnen");
});

// ── 4. Das RED-S-Signal ────────────────────────────────────────────────────

const { screenEnergieverfuegbarkeit } = await import("../lib/reds.ts");

/** Minimale Eingabe — alle anderen Signale bleiben unbeurteilbar. */
const basis = (zyklusTage) => ({
  tsbSeries: [],
  belastungProTag: new Map(),
  today: "2026-08-31",
  schlafTage: [],
  tage: [],
  oekonomie: null,
  efDetailAnteil: 0,
  adhaerenz: null,
  bewerteteTage: 0,
  geplanteReduktion: { aktiv: false, grund: "" },
  bedarfFehlt: [],
  zyklusTage,
});

const zyklusSignal = (eingabe) => screenEnergieverfuegbarkeit(eingabe).signals.find((s) => s.key === "zyklus-ausbleibend");

test("ohne Zyklusdaten gibt es das Signal GAR NICHT", () => {
  // Nicht "nicht beurteilbar", sondern nicht anwendbar. Der Renderer schreibt
  // "X von N Signalen beurteilbar" — ein Athlet ohne Zyklusdaten laese sonst
  // fuer immer "3 von 5" statt "3 von 4" und haette den Eindruck, dem
  // Screening fehle dauerhaft etwas. Fuer einen maennlichen Athleten waere das
  // unsinnig, fuer eine Athletin ohne Einwilligung eine stille Aufforderung.
  const alle = screenEnergieverfuegbarkeit(basis([])).signals;
  assert.equal(alle.length, 4, "die vier Standardsignale, kein fuenftes");
  assert.equal(zyklusSignal(basis([])), undefined);
});

test("mit Daten kommt es dazu", () => {
  const alle = screenEnergieverfuegbarkeit(basis([{ date: "2026-08-20", fluss: "mittel" }])).signals;
  assert.equal(alle.length, 5);
});

test("frisch eingeschaltet gibt es noch kein Urteil", () => {
  // Wer die Erfassung gerade erst aktiviert hat, bekaeme nach 35 Tagen sonst
  // ein Flag, obwohl nur die Historie fehlt.
  const s = zyklusSignal(basis([{ date: "2026-08-01", fluss: "mittel" }]));
  assert.equal(s.beurteilbar, false, "eine einzelne Episode trägt keine Aussage");
});

test("ausbleibende Blutung nach belegter Historie schlaegt an", () => {
  const s = zyklusSignal(
    basis([
      { date: "2026-06-02", fluss: "mittel" },
      { date: "2026-06-30", fluss: "leicht" },
    ]),
  );
  assert.equal(s.beurteilbar, true);
  assert.equal(s.active, true, "62 Tage sind weit über den normalen 21-35");
  assert.equal(s.domaene, "energie", "der IOC-Konsens führt sie als Energie-Signal");
  assert.match(s.detail, /62 Tagen/);
});

test("ein normaler Zyklus schlaegt NICHT an", () => {
  const s = zyklusSignal(
    basis([
      { date: "2026-07-05", fluss: "mittel" },
      { date: "2026-08-04", fluss: "mittel" },
    ]),
  );
  assert.equal(s.beurteilbar, true);
  assert.equal(s.active, false, "27 Tage sind im normalen Bereich");
});

test("Tage OHNE Blutung zaehlen nicht als Episode", () => {
  // "keine" belegt, dass mitgefuehrt wird — aber es ist keine Blutung. Sonst
  // waere jeder Tag ohne Periode ein Beleg fuer eine Periode.
  const s = zyklusSignal(
    basis([
      { date: "2026-08-20", fluss: "keine" },
      { date: "2026-08-21", fluss: "keine" },
      { date: "2026-08-22", fluss: "unbekannt" },
    ]),
  );
  assert.equal(s.beurteilbar, false);
});

// ── 5. Die drei Eingabewege des Kurzbefehl-Nutzers ─────────────────────────
//
// Der App-Payload-Weg (Health Auto Export) war zuerst der einzige verdrahtete.
// Wer mit dem Kurzbefehl arbeitet, benutzt aber GET oder den flachen POST —
// dort waeren Zyklusdaten kommentarlos verschwunden.

const { GET, POST } = await import("../app/api/connections/apple-health/ingest/route.ts");
const { createHash } = await import("node:crypto");
const { connections } = await import("../db/schema.ts");

async function kontoMitToken() {
  const userId = await konto();
  const token = "t-" + randomUUID();
  await db.insert(connections).values({
    userId,
    provider: "apple_health",
    externalId: createHash("sha256").update(token).digest("hex"),
  });
  return { userId, token };
}

test("GET LEHNT Zyklusdaten ab — sie gehoeren nicht in eine URL", async () => {
  // Dieser Weg traegt Werte UND Token im Query-String. Fuer Trainingsdaten ein
  // bewusster Handel gegen eine einfache Einrichtung; fuer Art.-9-Daten falsch,
  // weil Query-Strings in Server-Protokollen und Zwischenstationen landen.
  const { userId, token } = await kontoMitToken();
  try {
    await setzeZyklusEinwilligung(userId, true); // selbst MIT Einwilligung nicht
    const r = await GET(new Request(`http://x/ingest?token=${token}&date=2026-08-20&menstrualFlow=mittel`));
    assert.equal(r.status, 400, "abgelehnt, nicht still ignoriert");
    const j = await r.json();
    assert.match(j.error, /Zyklusdaten/, "und mit einem Satz, der den richtigen Weg nennt");
    assert.match(j.error, /POST|Chat/, "der Ausweg muss drinstehen");
    assert.equal((await zeilen(userId)).filter((z) => z.flow != null).length, 0);
  } finally {
    await weg(userId);
  }
});

test("GET bleibt fuer alles andere unveraendert", async () => {
  // REGRESSION: der bestehende Kurzbefehl darf von der Ablehnung nichts merken.
  const { userId, token } = await kontoMitToken();
  try {
    const r = await GET(new Request(`http://x/ingest?token=${token}&date=2026-08-20&sleepHours=7,4&restingHr=48`));
    assert.equal(r.status, 200);
    const [z] = await db
      .select({ s: healthMetrics.sleepHours, r: healthMetrics.restingHr })
      .from(healthMetrics)
      .where(eq(healthMetrics.userId, userId));
    assert.equal(z.s, 7.4, "Komma-Dezimalzahl wie bisher");
    assert.equal(z.r, 48);
  } finally {
    await weg(userId);
  }
});

test("flacher POST nimmt sie an — mit demselben Riegel", async () => {
  const { userId, token } = await kontoMitToken();
  const senden = () =>
    POST(
      new Request("http://x/ingest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, date: "2026-08-20", menstrualFlow: "Heavy", restingHr: 48 }),
      }),
    );
  try {
    // Ohne Einwilligung: verworfen und gemeldet, der Ruhepuls kommt trotzdem an.
    let j = await (await senden()).json();
    assert.equal(j.zyklusVerworfen, 1);
    let z = (await zeilen(userId))[0];
    assert.equal(z.flow, null);

    // Mit Einwilligung: gespeichert, und "Heavy" wird zu "stark".
    await setzeZyklusEinwilligung(userId, true);
    j = await (await senden()).json();
    assert.equal(j.zyklusVerworfen, undefined);
    z = (await zeilen(userId))[0];
    assert.equal(z.flow, "stark", "der englische Kategoriewert des Kurzbefehls wird übersetzt");
  } finally {
    await weg(userId);
  }
});

test("der Chat-Weg speichert — und ohne Einwilligung NICHT", async () => {
  // Fuer Zyklusdaten der natuerlichste Weg: ein Eintrag im Monat, kein
  // taeglicher Messwert. Dafuer braucht es keinen Kurzbefehl.
  const { executeHealthLogTool } = await import("../lib/healthLogTool.ts");
  const userId = await konto();
  try {
    const ohne = await executeHealthLogTool(userId, { action: "add", date: "2026-08-20", menstrualFlow: "mittel" });
    assert.match(ohne, /Einwilligung/, "ohne Zustimmung wird abgelehnt, mit einem weitergebbaren Satz");
    assert.equal((await zeilen(userId)).filter((z) => z.flow != null).length, 0);

    await setzeZyklusEinwilligung(userId, true);
    const mit = await executeHealthLogTool(userId, { action: "add", date: "2026-08-20", menstrualFlow: "mittel" });
    assert.match(mit, /eingetragen/);
    const [z] = await zeilen(userId);
    assert.equal(z.flow, "mittel");
  } finally {
    await weg(userId);
  }
});

test("addManualHealthMetric fuehrt das Feld im TYP", () => {
  // Es lief zuerst per Spread mit — und ein Spread umgeht TypeScripts Pruefung
  // auf ueberzaehlige Eigenschaften. Der Wert waere stillschweigend nicht
  // gespeichert worden, ohne Fehler und ohne Meldung.
  const repo = readFileSync(new URL("../lib/repo.ts", import.meta.url), "utf8");
  const block = repo.slice(repo.indexOf("export async function addManualHealthMetric"));
  assert.match(block.slice(0, 1200), /menstrualFlow\?: string \| null;/);
});

test("DER CLUE-WEG: ein flacher symptoms-Eintrag darf nicht still verschwinden", async () => {
  // Health Auto Export liefert Zyklusdaten als eigenen datatype, und dort ist
  // jeder Eintrag FLACH:
  //     symptoms: { name, date, value }
  // waehrend metrics verschachtelt ist:
  //     metrics:  { name, units, data: [ { date, qty } ] }
  //
  // Die erste Fassung verlangte immer die Verschachtelung. Der Eintrag wurde
  // angenommen (istAppleHealthPayload kennt "symptoms"), fand kein data-Array
  // und lieferte NICHTS — HTTP 200, "ok", Wert weg. Von "die App hat nichts
  // geschickt" war das nicht zu unterscheiden.
  //
  // Der Test von gestern hat das nicht gefangen, weil er die metrics-Form
  // benutzte, also genau die, die funktionierte.
  const { istAppleHealthPayload, parseAppleHealthPayload } = await import("../lib/appleHealthPayload.ts");

  const flach = { data: { symptoms: [{ name: "menstrual_flow", date: "2026-08-30 00:00:00 +0200", value: "medium" }] } };
  assert.equal(istAppleHealthPayload(flach), true);
  assert.equal(parseAppleHealthPayload(flach).tage[0]?.menstrualFlow, "mittel");

  // Regression: die verschachtelte Form muss weiter gehen.
  const tief = {
    data: { metrics: [{ name: "menstrual_flow", units: "", data: [{ date: "2026-08-30 00:00:00 +0200", value: "heavy" }] }] },
  };
  assert.equal(parseAppleHealthPayload(tief).tage[0]?.menstrualFlow, "stark");

  // Und beides zusammen in einem Payload — der realistische Fall, wenn die App
  // Schlaf und Zyklus in derselben Automatisierung schickt.
  const gemischt = {
    data: {
      metrics: [{ name: "sleep_analysis", units: "hr", data: [{ date: "2026-08-30 07:00:00 +0200", qty: 7.4 }] }],
      symptoms: [{ name: "menstrual_flow", date: "2026-08-30 00:00:00 +0200", value: "light" }],
    },
  };
  const tag = parseAppleHealthPayload(gemischt).tage[0];
  assert.equal(tag?.menstrualFlow, "leicht", "der Zyklus faellt neben dem Schlaf raus");
  assert.equal(tag?.sleepHours, 7.4, "der Schlaf faellt neben dem Zyklus raus");

  // Zahlen bleiben ungedeutet — HealthKit und Health Connect widersprechen sich
  // in der Bedeutung, eine "2" zu deuten hiesse raten.
  const zahl = { data: { symptoms: [{ name: "menstrual_flow", date: "2026-08-30 00:00:00 +0200", value: 2 }] } };
  assert.equal(parseAppleHealthPayload(zahl).tage[0]?.menstrualFlow ?? null, null);
});

// ── DIE VIER WEITEREN BRUECHE ──────────────────────────────────────────────
//
// Der symptoms-Fix weiter oben war nur der erste von fuenf. Die uebrigen vier
// wurden bei einer gezielten Durchsicht des Clue-Wegs gefunden, drei davon
// still. Zusammen konnte das RED-S-Zyklussignal nachweislich nie urteilen.

test("cycleTracking ist die DOKUMENTIERTE Form — sie wurde gar nicht gelesen", async () => {
  const { istAppleHealthPayload, parseAppleHealthPayload } = await import("../lib/appleHealthPayload.ts");
  // Health Auto Export dokumentiert diesen Container fuer Menstrual Flow.
  // Er kam im ganzen Repo nicht vor: allein geschickt gab es HTTP 400, neben
  // metrics kam er als ok:true durch und der Wert war weg.
  const doku = {
    data: {
      cycleTracking: [
        { start: "2026-02-01 00:00:00 +0100", end: "2026-02-01 23:59:59 +0100", name: "Menstrual Flow", value: "Medium" },
      ],
    },
  };
  assert.equal(istAppleHealthPayload(doku), true, "allein geschickt faellt es in den Legacy-Pfad (HTTP 400)");
  assert.equal(parseAppleHealthPayload(doku).tage[0]?.menstrualFlow, "mittel");
});

test("ein Zeitraum wird zu Tagen — sonst wird aus fuenf Blutungstagen einer", async () => {
  const { parseAppleHealthPayload } = await import("../lib/appleHealthPayload.ts");
  // Das ist nicht kosmetisch: das RED-S-Signal verlangt mindestens zwei
  // Blutungstage, bevor es ueberhaupt urteilt. Mit der Bereichsform und nur
  // dem Starttag konnte es NIE feuern.
  const bereich = {
    data: {
      cycleTracking: [
        { start: "2026-02-01 00:00:00 +0100", end: "2026-02-05 23:59:59 +0100", name: "Menstrual Flow", value: "Medium" },
      ],
    },
  };
  const tage = parseAppleHealthPayload(bereich).tage.filter((t) => t.menstrualFlow);
  assert.deepEqual(
    tage.map((t) => t.date),
    ["2026-02-01", "2026-02-02", "2026-02-03", "2026-02-04", "2026-02-05"],
  );

  // Notbremse gegen eine kaputte Nutzlast: ein Datumsfehler im Feed wuerde
  // sonst Monate fuellen.
  const kaputt = {
    data: { cycleTracking: [{ start: "2026-02-01 00:00:00 +0100", end: "2026-12-31 00:00:00 +0100", value: "Light", name: "Menstrual Flow" }] },
  };
  assert.equal(parseAppleHealthPayload(kaputt).tage.filter((t) => t.menstrualFlow).length, 10);

  // Ein Eintrag ohne Ende bleibt ein Tag (Regression).
  const einTag = { data: { cycleTracking: [{ start: "2026-02-01 00:00:00 +0100", value: "Heavy", name: "Menstrual Flow" }] } };
  assert.equal(parseAppleHealthPayload(einTag).tage.filter((t) => t.menstrualFlow).length, 1);
});

/** Die Pflichtfelder von RedsEingabe, alle leer — nur das Zyklussignal wird hier geprueft. */
function leereRedsEingabe() {
  return {
    tsbSeries: [],
    belastungProTag: new Map(),
    today: "2026-08-30",
    schlafTage: [],
    tage: [],
    oekonomie: { richtung: "stabil", aenderungPct: 0, anzahl: 0, vonDatum: "", bisDatum: "" },
    efDetailAnteil: 0,
    adhaerenz: null,
    bewerteteTage: 0,
    geplanteReduktion: { aktiv: false, grund: "" },
    bedarfFehlt: [],
  };
}

test("HealthKits 'unspecified' ist eine erfasste Blutung, keine Nicht-Blutung", async () => {
  const { screenEnergieverfuegbarkeit } = await import("../lib/reds.ts");
  // `unspecified` ist der Vorgabewert, wenn jemand den Tag markiert, ohne die
  // Staerke zu waehlen. Als Nicht-Blutung gezaehlt ergab eine vollstaendig
  // erfasste Periode gemessen "Erst 0 erfasste Blutungstage".
  const tage = ["2026-08-01", "2026-08-02", "2026-08-03"].map((date) => ({ date, fluss: "unbekannt" }));
  const r = screenEnergieverfuegbarkeit({ heute: "2026-08-30", ...leereRedsEingabe(), zyklusTage: tage });
  const sig = r.signals.find((s) => s.key === "zyklus-ausbleibend");
  assert.ok(sig, "das Signal fehlt ganz");
  assert.equal(sig.beurteilbar, true, `nicht beurteilbar: ${sig.detail}`);

  // Gegenprobe: "keine" ist weiterhin KEINE Blutung.
  const ohne = screenEnergieverfuegbarkeit({
    heute: "2026-08-30",
    ...leereRedsEingabe(), 
    zyklusTage: ["2026-08-01", "2026-08-02"].map((date) => ({ date, fluss: "keine" })),
  });
  assert.equal(ohne.signals.find((s) => s.key === "zyklus-ausbleibend")?.beurteilbar, false);
});

test("der taegliche Sync loescht den Zykluseintrag nicht mehr", async () => {
  // Der Bruch, der alles andere zunichte gemacht haette: der GET-Kurzbefehl und
  // jeder Geraete-Sync bauen ihr `item` OHNE menstrualFlow. Die erste Fassung
  // schrieb `item.menstrualFlow ?? null` — also null — und loeschte den Wert
  // jeden Morgen. Die Athletin haette ihn eingetragen und am naechsten Tag
  // waere er weg gewesen, ohne Meldung.
  const { upsertHealthMetrics, getHealthMetrics, setzeZyklusEinwilligung } = await import("../lib/repo.ts");
  const userId = await konto();
  try {
    await setzeZyklusEinwilligung(userId, true);
    await upsertHealthMetrics(userId, "Apple Health", [{ date: "2026-08-30", menstrualFlow: "mittel" }]);
    // Ein gewoehnlicher Sync am naechsten Morgen: Schlaf, kein Zyklusfeld.
    await upsertHealthMetrics(userId, "Apple Health", [{ date: "2026-08-30", sleepHours: 7.4 }]);
    const [tag] = await getHealthMetrics(userId, 7);
    assert.equal(tag?.menstrualFlow, "mittel", "der Eintrag wurde vom Sync geloescht");
    assert.equal(tag?.sleepHours, 7.4);

    // Und die Gegenrichtung, die absichtlich so ist: ein AUSDRUECKLICHES null
    // entfernt den Wert — wer den Eintrag im Tracker korrigiert, muss ihn auch
    // hier los werden.
    await upsertHealthMetrics(userId, "Apple Health", [{ date: "2026-08-30", menstrualFlow: null }]);
    const [danach] = await getHealthMetrics(userId, 7);
    assert.equal(danach?.menstrualFlow ?? null, null, "ein ausdrueckliches null muss loeschen");
  } finally {
    await weg(userId);
  }
});

test("das Zyklus-Fenster reicht ueber die 60 Tage des Kontexts hinaus", async () => {
  // ZYKLUS_WIEDERHOLT_TAGE = 90, HEALTH_CONTEXT_DAYS = 60. Aus healthDays
  // abgeleitet konnte "wiederholt" nie feuern, und "ausbleibend" nur im Band
  // 46-60 Tage — also genau bis knapp vor den Abstand, ab dem eine
  // ausbleibende Menstruation klinisch interessant wird.
  const { upsertHealthMetrics, getZyklusTage, setzeZyklusEinwilligung } = await import("../lib/repo.ts");
  const { todayIsoZurich, shiftIsoDate } = await import("../lib/time.ts");
  const userId = await konto();
  try {
    await setzeZyklusEinwilligung(userId, true);
    const heute = todayIsoZurich();
    await upsertHealthMetrics(userId, "Apple Health", [
      { date: shiftIsoDate(heute, -100), menstrualFlow: "mittel" },
      { date: shiftIsoDate(heute, -99), menstrualFlow: "mittel" },
      { date: shiftIsoDate(heute, -10), sleepHours: 7 },
    ]);
    const tage = await getZyklusTage(userId);
    assert.equal(tage.length, 2, "die 100 Tage alten Eintraege fehlen");
    assert.ok(
      tage.every((t) => t.fluss === "mittel"),
      "es kommen Zeilen ohne Zyklusangabe mit",
    );
  } finally {
    await weg(userId);
  }
});
