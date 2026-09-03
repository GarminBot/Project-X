// Dieselbe Erinnerung soll nicht zweimal am selben Abend kommen.
//
// ── DER BEFUND ─────────────────────────────────────────────────────────────
// In Produktion standen am 03.09.2026 fuer denselben Abend DREI offene
// Erinnerungen mit derselben Frage ("Rueckmeldung zum Fussballtraining? Wie war
// dein Empfinden (RPE 1-10)...") — zwei davon wortgleich, am 31.08. angelegt,
// eine dritte am 03.09. mit anderem Wortlaut. Fuer den 08.09. und den 10.09.
// je zwei. Der Athlet haette dieselbe Frage dreimal hintereinander bekommen.
//
// Die alte Pruefung war "gleicher Text UND weniger als 60 Sekunden Abstand".
// Sie faengt genau einen Fall: denselben Werkzeug-Aufruf zweimal in EINER
// Tool-Runde. Alles darueber — ein anderer Tag, eine andere Minute, eine
// umformulierte Frage — lief durch.
//
// Der Kalendertag in der Ortszeit des Athleten ist die richtige Koernung: zwei
// Erinnerungen an einem Abend sind auch dann eine zu viel, wenn eine um 21:15
// und die andere um 21:20 steht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// Die Umgebung MUSS vor den Projekt-Importen stehen, und die Importe muessen
// deshalb dynamisch sein: statische werden hochgezogen und laufen sonst vor
// dieser Zeile — genau daran waren die Cache-Tests einmal falsch gruen.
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

const { executeScheduleTool } = await import("../lib/scheduleTool.ts");
const { getOffeneNachrichten } = await import("../lib/repo.ts");
const { db } = await import("../db/index.ts");
const schema = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");

/** Ortszeit-ISO fuer heute plus n Tage, zur gewuenschten Stunde. */
function tagUm(tageHin, stunde, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + tageHin);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(stunde)}:${p(minute)}`;
}

async function testkonto() {
  const [u] = await db
    .insert(schema.users)
    .values({ email: `dop-${randomUUID()}@test.local`, name: "Doppelt" })
    .returning();
  await db.insert(schema.athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur" });
  return u.id;
}

test("VORAUSSETZUNG: die Datenbank ist erreichbar", async () => {
  // Ohne diese Pruefung waeren die Tests unten still gruen, wenn die Verbindung
  // fehlt — genau die falsch-gruene Klasse aus dem Recherche-Cache-Test.
  const uid = await testkonto();
  assert.ok(uid, "kein Testkonto angelegt");
  await db.delete(schema.users).where(eq(schema.users.id, uid));
});

test("DER VORFALL: zweite Erinnerung am selben Abend wird abgelehnt", async (t) => {
  const uid = await testkonto();
  t.after(async () => { await db.delete(schema.users).where(eq(schema.users.id, uid)); });

  const erste = await executeScheduleTool(uid, {
    operation: "plan",
    zeitpunkt: tagUm(1, 21, 15),
    text: "Rueckmeldung zum Fussballtraining? Wie war dein Empfinden (RPE 1-10)?",
    anlass: "rpe-fussball",
  });
  assert.match(erste, /Eingeplant/, `erste Nachricht abgelehnt: ${erste}`);

  // Anderer Wortlaut, andere Minute, gleicher Anlass, gleicher Tag.
  const zweite = await executeScheduleTool(uid, {
    operation: "plan",
    zeitpunkt: tagUm(1, 21, 45),
    text: "Hey, wie war das Fussballtraining? RPE und Beine?",
    anlass: "rpe-fussball",
  });
  assert.match(zweite, /hoechstens eine pro Tag/, `Duplikat durchgelassen: ${zweite}`);

  const offen = await getOffeneNachrichten(uid);
  assert.equal(offen.length, 1, "es steht mehr als eine Erinnerung fuer den Abend");
});

test("ohne Anlass greift der Text — auch bei anderer Uhrzeit", async (t) => {
  const uid = await testkonto();
  t.after(async () => { await db.delete(schema.users).where(eq(schema.users.id, uid)); });

  const text = "Wie fuehlen sich die Beine an?";
  await executeScheduleTool(uid, { operation: "plan", zeitpunkt: tagUm(1, 18, 0), text });
  const zweite = await executeScheduleTool(uid, { operation: "plan", zeitpunkt: tagUm(1, 20, 30), text });
  assert.match(zweite, /hoechstens eine pro Tag/);
  assert.equal((await getOffeneNachrichten(uid)).length, 1);
});

test("REGRESSION: derselbe Anlass an einem ANDEREN Tag ist erlaubt", async (t) => {
  // Das ist der ganze Sinn einer wiederkehrenden Erinnerung — Di und Do.
  const uid = await testkonto();
  t.after(async () => { await db.delete(schema.users).where(eq(schema.users.id, uid)); });

  const eins = { operation: "plan", text: "RPE nach dem Training?", anlass: "rpe-fussball" };
  await executeScheduleTool(uid, { ...eins, zeitpunkt: tagUm(1, 21, 15) });
  const anderer = await executeScheduleTool(uid, { ...eins, zeitpunkt: tagUm(3, 21, 15) });
  assert.match(anderer, /Eingeplant/, `zweiter Tag faelschlich blockiert: ${anderer}`);
  assert.equal((await getOffeneNachrichten(uid)).length, 2);
});

test("DER ECHTE FALL: auch bei anders formuliertem Anlass nur eine", async (t) => {
  // Das ist der Fall, an dem eine Anlass-Gleichheitspruefung gescheitert waere.
  // Die beiden Zeilen aus Produktion hiessen "Fussballtraining RPE-Check" und
  // "Trainingsempfinden Fussball" — dieselbe Absicht, kein gemeinsames Wort.
  const uid = await testkonto();
  t.after(async () => { await db.delete(schema.users).where(eq(schema.users.id, uid)); });

  await executeScheduleTool(uid, {
    operation: "plan", zeitpunkt: tagUm(1, 21, 15),
    text: "Hey, Fussballtraining gleich bzw. vorbei — wie war's: RPE 1-10?",
    anlass: "Fussballtraining RPE-Check",
  });
  const zweite = await executeScheduleTool(uid, {
    operation: "plan", zeitpunkt: tagUm(1, 21, 30),
    text: "Rueckmeldung zum Fussballtraining? Wie war dein Empfinden (RPE 1-10)?",
    anlass: "Trainingsempfinden Fussball",
  });
  assert.match(zweite, /hoechstens eine pro Tag/, `Duplikat durchgelassen: ${zweite}`);
  assert.equal((await getOffeneNachrichten(uid)).length, 1, "der Athlet bekaeme zweimal dieselbe Frage");
});

test("die Ablehnung nennt, was schon dasteht — sonst kann der Coach nicht entscheiden", async (t) => {
  // Ohne den bestehenden Text weiss das Modell nicht, ob die alte Nachricht
  // noch passt oder ob es stornieren soll.
  const uid = await testkonto();
  t.after(async () => { await db.delete(schema.users).where(eq(schema.users.id, uid)); });

  await executeScheduleTool(uid, {
    operation: "plan", zeitpunkt: tagUm(1, 12, 0), text: "Denk ans Trinken heute.", anlass: "hydration",
  });
  const zweite = await executeScheduleTool(uid, { operation: "plan", zeitpunkt: tagUm(1, 21, 15), text: "RPE?" });
  assert.match(zweite, /Denk ans Trinken/, "der bestehende Text fehlt in der Ablehnung");
  assert.match(zweite, /hydration/, "der Anlass fehlt");
  assert.match(zweite, /storno/, "der Ausweg fehlt");
});

test("nach einem Storno ist der Tag wieder frei", async (t) => {
  const uid = await testkonto();
  t.after(async () => { await db.delete(schema.users).where(eq(schema.users.id, uid)); });

  await executeScheduleTool(uid, { operation: "plan", zeitpunkt: tagUm(1, 21, 15), text: "RPE?", anlass: "rpe" });
  const [n] = await getOffeneNachrichten(uid);
  await executeScheduleTool(uid, { operation: "storno", id: n.id });
  const neu = await executeScheduleTool(uid, { operation: "plan", zeitpunkt: tagUm(1, 20, 0), text: "RPE?", anlass: "rpe" });
  assert.match(neu, /Eingeplant/, `nach dem Storno blockiert die alte Zeile weiter: ${neu}`);
});
