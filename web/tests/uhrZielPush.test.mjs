// Der zielunabhaengige Push-Ablauf (lib/uhr/zielPush.ts) und sein Speicher
// (lib/uhr/zielSpeicher.ts), gegen die ECHTE lokale Datenbank.
//
// Das Ziel ist eine Attrappe, die aufzeichnet — alles andere ist echt: die
// Reservierung, die Zeilen, die Struktur, die Abbildung. Geprueft wird vor
// allem, was der Garmin-Pfad teuer gelernt hat: dass genau EIN Lauf gewinnt,
// dass eine Kennung nie weggeworfen wird, solange der Anbieter die Loeschung
// nicht bestaetigt hat, und dass eine geloeschte Planzeile die Kennung als
// Waise stehen laesst statt sie mitzunehmen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const ZIEL = process.env.DATABASE_URL ?? "";
if (!ZIEL.includes("@localhost") && !ZIEL.includes("@127.0.0.1")) {
  throw new Error("Dieser Test legt Zeilen an — er laeuft nur gegen eine lokale Datenbank.");
}

const { eq, isNull, and } = await import("drizzle-orm");
const { db } = await import("../db/index.ts");
const { athleteProfiles, plannedWorkouts, users, watchZiele } = await import("../db/schema.ts");
const speicher = await import("../lib/uhr/zielSpeicher.ts");
const push = await import("../lib/uhr/zielPush.ts");
const repo = await import("../lib/repo.ts");
// Seit dem 12.11.2026 endet jedes Ziel-Fenster am genau geplanten Teil
// (zielFensterBis). Die Tests unten pruefen anderes und setzen die Grenze weit weg;
// die Grenze selbst prueft "Bulk: die Vorschau-Woche geht auf kein Geraet".
const OHNE_GRENZE = "2099-12-31";

const PLAN = {
  sport: "running",
  steps: [
    { kind: "single", stepType: "warmup", durationMinutes: 10, target: { type: "heart_rate", min: 120, max: 140 } },
    {
      kind: "repeat",
      iterations: 4,
      description: "Hauptsatz",
      steps: [
        { kind: "single", stepType: "interval", durationMinutes: 3, target: { type: "heart_rate", min: 160, max: 172 } },
        { kind: "single", stepType: "recovery", durationMinutes: 2 },
      ],
    },
  ],
};

/** Ein Ziel, das alles annimmt — so bleibt der Test auf dem Ablauf, nicht auf der Abbildung. */
const KANN_ALLES = {
  kennung: "intervals",
  label: "Testziel",
  ziele: new Set(["heart_rate", "power", "pace"]),
  struktur: true,
  wiederholungen: true,
  blockname: true,
  schrittname: { maxZeichen: 200 },
  offeneSchritte: true,
  terminieren: true,
  uhrzeit: true,
  aendernLoeschen: true,
};

function attrappe(opts = {}) {
  const log = [];
  let n = 0;
  return {
    log,
    kennung: "intervals",
    faehigkeiten: opts.faehigkeiten ?? KANN_ALLES,
    fensterTage: opts.fensterTage ?? 14,
    async zugang() {
      log.push({ was: "zugang" });
      return opts.keinZugang ? { ok: false, grund: "Nicht verbunden." } : { ok: true, zugang: { token: "t" } };
    },
    async schreibe(_z, auftrag, alt) {
      log.push({ was: "schreibe", datum: auftrag.zeile.date, titel: auftrag.zeile.title, alt, schritte: auftrag.plan.steps.length });
      // Was waehrend des Schreibens passiert — etwa eine Aenderung im Chat.
      if (opts.waehrendDesSchreibens) await opts.waehrendDesSchreibens(auftrag);
      if (opts.schreibFehler) {
        return { ok: false, error: opts.schreibFehler, kennungen: opts.halbFertig, gedrosselt: opts.gedrosselt };
      }
      n += 1;
      return { ok: true, kennungen: { eventId: `e${n}` } };
    },
    async entferne(_z, kennungen) {
      log.push({ was: "entferne", kennungen });
      return opts.entfernFehler ? { ok: false, error: opts.entfernFehler } : { ok: true };
    },
  };
}

async function testkonto() {
  const [u] = await db
    .insert(users)
    .values({ email: `zielpush-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.invalid`, name: "Zieltest" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  return u.id;
}
async function zeile(userId, werte = {}) {
  const [r] = await db
    .insert(plannedWorkouts)
    .values({
      userId,
      day: "Mo",
      date: "2026-09-15",
      title: "Intervalle",
      detail: "4x3 Min an der Schwelle",
      watchEligible: true,
      watchPlan: PLAN,
      ...werte,
    })
    .returning();
  return r;
}
const alsPush = (r) => ({
  id: r.id,
  title: r.title,
  detail: r.detail,
  date: r.date,
  watchEligible: r.watchEligible,
  watchPlan: r.watchPlan,
  startTime: r.startTime,
});
const zielzeilen = async (userId) =>
  db.select().from(watchZiele).where(eq(watchZiele.userId, userId));

test("Erfolg: Kennung gespeichert, Status gesetzt, Zaehler zurueck auf null", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  const a = attrappe();

  const erg = await push.pushEinheit(a, userId, alsPush(r));
  assert.equal(erg.ok, true);

  const zz = await zielzeilen(userId);
  assert.equal(zz.length, 1);
  assert.deepEqual(zz[0].kennungen, { eventId: "e1" });
  assert.equal(zz[0].status, "gesetzt");
  assert.equal(zz[0].versuche, 0);
  assert.equal(zz[0].claimedAt, null);
  assert.equal(zz[0].datum, "2026-09-15");
  // Die Wiederholung bleibt stehen — das Ziel kann sie.
  assert.equal(a.log.filter((l) => l.was === "schreibe")[0].schritte, 2);
});

test("Zweiter Lauf reicht die alte Kennung durch — der Adapter kann ersetzen statt danebenlegen", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  const a = attrappe();

  await push.pushEinheit(a, userId, alsPush(r));
  await push.pushEinheit(a, userId, alsPush(r));

  const schreibungen = a.log.filter((l) => l.was === "schreibe");
  assert.equal(schreibungen.length, 2);
  assert.equal(schreibungen[0].alt, null);
  assert.deepEqual(schreibungen[1].alt, { eventId: "e1" }, "der zweite Lauf muss die Kennung des ersten kennen");
  assert.equal((await zielzeilen(userId)).length, 1, "keine zweite Zeile");
});

test("Fehlschlag wirft eine halb entstandene Kennung NICHT weg", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  const a = attrappe({ schreibFehler: "Anbieter antwortet 500", halbFertig: { eventId: "halb" } });

  const erg = await push.pushEinheit(a, userId, alsPush(r));
  assert.equal(erg.ok, false);

  const [z] = await zielzeilen(userId);
  assert.equal(z.status, "fehler");
  assert.match(z.fehler, /500/);
  assert.deepEqual(z.kennungen, { eventId: "halb" }, "sonst bleibt beim Anbieter eine Leiche, die niemand findet");
  assert.equal(z.claimedAt, null, "die Reservierung wird sofort freigegeben");
  assert.equal(z.versuche, 1);
});

test("Fuenf gleichzeitige Laeufe legen hoechstens EINEN Eintrag beim Anbieter an", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  const a = attrappe();

  await Promise.all(Array.from({ length: 5 }, () => push.pushZeileAufZiel(a, { token: "t" }, userId, alsPush(r), null)));

  // NICHT "genau ein Schreibvorgang": nach einem Erfolg wird die Reservierung
  // freigegeben, sonst waere "push das nochmal" zehn Minuten lang gesperrt.
  // Ein Lauf, der danach drankommt, schreibt also erneut — aber er KENNT dann
  // die Kennung des ersten und ersetzt statt danebenzulegen.
  //
  // Die Zusage, an der alles haengt, ist deshalb: hoechstens ein Schreibvorgang
  // OHNE Vorkennung. Gaebe es zwei, laegen beim Anbieter zwei Eintraege —
  // genau die vier Trainings an einem Freitag vom 12.08.2026.
  const schreibungen = a.log.filter((l) => l.was === "schreibe");
  const ohneVorkennung = schreibungen.filter((s) => !s.alt);
  assert.equal(ohneVorkennung.length, 1, "nur der allererste Lauf darf von null anfangen");
  assert.ok(schreibungen.length >= 1);
  assert.equal((await zielzeilen(userId)).length, 1, "eine Zeile, eine Kennung");
});

test("Verfallene Reservierung wird uebernommen, frische nicht", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);

  const erste = await speicher.beanspruchZiel(userId, r.id, "intervals", r.date);
  assert.equal(erste.ok, true);
  const zweite = await speicher.beanspruchZiel(userId, r.id, "intervals", r.date);
  assert.equal(zweite.ok, false, "frische Reservierung haelt");

  await db
    .update(watchZiele)
    .set({ claimedAt: new Date(Date.now() - speicher.ZIEL_CLAIM_TTL_MS - 60_000) })
    .where(eq(watchZiele.plannedWorkoutId, r.id));

  const dritte = await speicher.beanspruchZiel(userId, r.id, "intervals", r.date);
  assert.equal(dritte.ok, true, "nach dem Verfall uebernehmbar");
  assert.equal(dritte.zeile.versuche, 2);
});

test("Kann das Ziel den Plan nicht ausfuehren, gibt es GAR KEINEN Netzaufruf", async () => {
  const userId = await testkonto();
  // Der Text sagt selbst nicht, wie lange: sonst baute der Code die Schritte neu (R-135), und der Push ginge durch.
  const r = await zeile(userId, {
    detail: "Lauf-ABC, bis du merkst, dass es reicht.",
    durationMin: null,
    watchPlan: { sport: "running", steps: [{ kind: "single", stepType: "interval", description: "bis du drueckst" }] },
  });
  const a = attrappe({ faehigkeiten: { ...KANN_ALLES, offeneSchritte: false } });

  const erg = await push.pushEinheit(a, userId, alsPush(r));
  assert.equal(erg.ok, false);
  assert.equal(a.log.filter((l) => l.was === "schreibe").length, 0);

  const [z] = await zielzeilen(userId);
  assert.equal(z.status, "fehler");
  assert.match(z.fehler, /weder eine Dauer noch eine Distanz|Dauer/i);
});

test("Entfernen: bestaetigt loescht die Zeile, gescheitert behaelt sie samt Kennung", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  await push.pushEinheit(attrappe(), userId, alsPush(r));

  const kaputt = attrappe({ entfernFehler: "Netzfehler" });
  const misserfolg = await push.entferneVonZiel(kaputt, userId, r.id);
  assert.equal(misserfolg.ok, false);
  const [nochDa] = await zielzeilen(userId);
  assert.deepEqual(nochDa.kennungen, { eventId: "e1" }, "Kennung bleibt, solange der Anbieter nicht bestaetigt hat");

  const gut = attrappe();
  const erfolg = await push.entferneVonZiel(gut, userId, r.id);
  assert.equal(erfolg.ok, true);
  assert.equal(erfolg.entfernt, true);
  assert.deepEqual(gut.log.filter((l) => l.was === "entferne")[0].kennungen, { eventId: "e1" });
  assert.equal((await zielzeilen(userId)).length, 0);
});

test("Geloeschte Planzeile laesst die Kennung als Waise stehen (ON DELETE SET NULL)", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  await push.pushEinheit(attrappe(), userId, alsPush(r));

  await db.delete(plannedWorkouts).where(eq(plannedWorkouts.id, r.id));

  const waisen = await db
    .select()
    .from(watchZiele)
    .where(and(eq(watchZiele.userId, userId), isNull(watchZiele.plannedWorkoutId)));
  assert.equal(waisen.length, 1, "die Zeile ueberlebt die Planzeile");
  assert.deepEqual(waisen[0].kennungen, { eventId: "e1" });
  assert.equal(waisen[0].datum, "2026-09-15", "ohne Datum waere nicht entscheidbar, ob sie noch stoert");
});

test("Waisen abraeumen: entfernt beim Anbieter und loescht die Zeile", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  await push.pushEinheit(attrappe(), userId, alsPush(r));
  await db.delete(plannedWorkouts).where(eq(plannedWorkouts.id, r.id));

  const a = attrappe();
  const erg = await push.raeumeZielWaisen(a, userId, "2026-09-01");
  assert.equal(erg.abgeraeumt, 1);
  assert.deepEqual(a.log.filter((l) => l.was === "entferne")[0].kennungen, { eventId: "e1" });
  assert.equal((await zielzeilen(userId)).length, 0);
});

test("Waisen in der Vergangenheit werden in Ruhe gelassen", async () => {
  const userId = await testkonto();
  const r = await zeile(userId, { date: "2026-01-05" });
  await push.pushEinheit(attrappe(), userId, alsPush(r));
  await db.delete(plannedWorkouts).where(eq(plannedWorkouts.id, r.id));

  const a = attrappe();
  const erg = await push.raeumeZielWaisen(a, userId, "2026-09-01");
  assert.equal(erg.abgeraeumt, 0);
  assert.equal(a.log.filter((l) => l.was === "entferne").length, 0);
  assert.equal((await zielzeilen(userId)).length, 1, "sie bleibt liegen, sie stoert niemanden");
});

test("Ohne Zugang bleiben Waisen liegen statt geloescht zu werden", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  await push.pushEinheit(attrappe(), userId, alsPush(r));
  await db.delete(plannedWorkouts).where(eq(plannedWorkouts.id, r.id));

  const erg = await push.raeumeZielWaisen(attrappe({ keinZugang: true }), userId, "2026-09-01");
  assert.equal(erg.abgeraeumt, 0);
  assert.equal(erg.offen, 1);
  assert.equal((await zielzeilen(userId)).length, 1, "wegzuwerfen waere hier der teure Fehler");
});

test("Bulk: nur offene Einheiten im Fenster, gesetzte bleiben unberuehrt", async () => {
  const userId = await testkonto();
  const a1 = await zeile(userId, { date: "2026-09-15", title: "A" });
  const a2 = await zeile(userId, { date: "2026-09-16", title: "B" });
  await zeile(userId, { date: "2026-10-30", title: "Weit weg" });
  await zeile(userId, { date: "2026-09-17", title: "Nicht tauglich", watchEligible: false });

  const lade = async (ids) => {
    const rows = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));
    return rows.filter((r) => ids.includes(r.id)).map(alsPush);
  };

  const a = attrappe({ fensterTage: 14 });
  const erg = await push.pushOffeneEinheiten(a, userId, "2026-09-14", lade, OHNE_GRENZE);
  assert.equal(erg.angesehen, 2, "nur A und B");
  assert.equal(erg.gesetzt, 2);

  const zweiterLauf = await push.pushOffeneEinheiten(attrappe(), userId, "2026-09-14", lade, OHNE_GRENZE);
  assert.equal(zweiterLauf.angesehen, 0, "was gesetzt ist, wird nicht erneut geschrieben");

  const ids = (await zielzeilen(userId)).map((z) => z.plannedWorkoutId);
  assert.equal(ids.length, 2);
  assert.ok(ids.includes(a1.id) && ids.includes(a2.id));
});

test("zielFensterBis: das Fenster des Ziels, aber nie ueber den genau geplanten Teil", () => {
  // Mo 14.09.: genau bis So 20.09.
  assert.equal(push.zielFensterBis("2026-09-14", 14, "2026-09-20"), "2026-09-20");
  assert.equal(push.zielFensterBis("2026-09-14", 7, "2026-09-20"), "2026-09-20");
  // Do 17.09.: genau bis So 20.09., das Wahoo-Fenster (7) reichte bis Do 24.09.
  assert.equal(push.zielFensterBis("2026-09-17", 7, "2026-09-20"), "2026-09-20");
  // So nach der Wochenplanung: genau bis So 27.09., das Fenster ist dann die Grenze.
  assert.equal(push.zielFensterBis("2026-09-20", 3, "2026-09-27"), "2026-09-23");
});

test("Bulk: die Vorschau-Woche geht auf kein Geraet, auch wenn das Ziel 14 Tage fuellt", async () => {
  const userId = await testkonto();
  const genau = await zeile(userId, { date: "2026-09-17", title: "Do genau" });
  const sonntag = await zeile(userId, { date: "2026-09-20", title: "So genau" });
  const vorschau = await zeile(userId, { date: "2026-09-22", title: "Di Vorschau" });
  const a = attrappe({ fensterTage: 14 });
  const lade = async (ids) => {
    const rows = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));
    return rows.filter((r) => ids.includes(r.id)).map(alsPush);
  };
  const erg = await push.pushOffeneEinheiten(a, userId, "2026-09-17", lade, "2026-09-20");
  assert.equal(erg.gesetzt, 2);
  const geschrieben = a.log.filter((l) => l.was === "schreibe").map((l) => l.titel).sort();
  assert.deepEqual(geschrieben, ["Do genau", "So genau"]);
  const ids = (await zielzeilen(userId)).filter((z) => z.status === "gesetzt").map((z) => z.plannedWorkoutId);
  assert.ok(ids.includes(genau.id) && ids.includes(sonntag.id));
  assert.ok(!ids.includes(vorschau.id), "die Vorschau liegt auf dem Geraet");
});

test("Bulk bricht ab, wenn der Anbieter bremst", async () => {
  const userId = await testkonto();
  await zeile(userId, { date: "2026-09-15", title: "A" });
  await zeile(userId, { date: "2026-09-16", title: "B" });
  await zeile(userId, { date: "2026-09-17", title: "C" });

  const lade = async (ids) => {
    const rows = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));
    return rows.filter((r) => ids.includes(r.id)).map(alsPush);
  };
  const a = attrappe({ schreibFehler: "Zu viele Anfragen", gedrosselt: true });
  const erg = await push.pushOffeneEinheiten(a, userId, "2026-09-14", lade, OHNE_GRENZE);

  assert.equal(erg.gedrosselt, true);
  assert.equal(a.log.filter((l) => l.was === "schreibe").length, 1, "nach der ersten Absage wird nicht weitergehaemmert");
});

test("Nach der Versuchsgrenze wird eine Einheit nicht mehr angefasst", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  const lade = async (ids) => {
    const rows = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));
    return rows.filter((x) => ids.includes(x.id)).map(alsPush);
  };

  for (let i = 0; i < speicher.ZIEL_MAX_VERSUCHE; i += 1) {
    await push.pushOffeneEinheiten(attrappe({ schreibFehler: "kaputt" }), userId, "2026-09-14", lade, OHNE_GRENZE);
  }
  const [z] = await zielzeilen(userId);
  assert.equal(z.versuche, speicher.ZIEL_MAX_VERSUCHE);

  const a = attrappe();
  const erg = await push.pushOffeneEinheiten(a, userId, "2026-09-14", lade, OHNE_GRENZE);
  assert.equal(erg.angesehen, 0, "sie faellt aus der Auswahl");
  assert.equal(a.log.filter((l) => l.was === "schreibe").length, 0);
});

// ── Geaendert, verschoben, gestrichen: was beim Anbieter liegt, zieht nach ──
//
// Bis zum 29.10.2026 blieb eine an Ort und Stelle geaenderte Einheit fuer die
// Fern-Ziele „gesetzt“: bei Intervals stand weiter das alte Training, am alten
// Tag. Die Tests gehen ueber die ECHTEN Schreibwege der Planzeile (repo.ts),
// denn genau dort fehlte der Anschluss.

const ladeFuer = (userId) => async (ids) => {
  const rows = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));
  return rows.filter((x) => ids.includes(x.id)).map(alsPush);
};

test("Im Chat geaendert: der naechste Lauf ersetzt den alten Eintrag statt ihn stehen zu lassen", async () => {
  const userId = await testkonto();
  const r = await zeile(userId, { title: "Intervalle" });
  const a = attrappe();
  await push.pushOffeneEinheiten(a, userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);

  await repo.setPlannedWorkout(userId, "2026-09-15", { day: "Di", title: "Lockerer Lauf", detail: "40 Min locker", watchPlan: PLAN });
  const [veraltet] = await zielzeilen(userId);
  assert.equal(veraltet.status, "offen", "die alte Fassung gilt nicht mehr als gesetzt");
  assert.equal(veraltet.versuche, 0, "eine neue Fassung bekommt die vollen Versuche");
  assert.deepEqual(veraltet.kennungen, { eventId: "e1" }, "die Kennung bleibt — mit ihr wird der alte Eintrag abgeraeumt");

  const erg = await push.pushOffeneEinheiten(a, userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);
  assert.equal(erg.gesetzt, 1);
  const zweite = a.log.filter((l) => l.was === "schreibe")[1];
  assert.equal(zweite.titel, "Lockerer Lauf", "die NEUE Fassung geht hinaus");
  assert.deepEqual(zweite.alt, { eventId: "e1" }, "der Adapter kennt den alten Eintrag");
  const [z] = await zielzeilen(userId);
  assert.equal(z.status, "gesetzt");
  assert.equal(z.plannedWorkoutId, r.id, "dieselbe Zeile, keine zweite");
});

test("Zum Ruhetag gemacht: der Eintrag wird zur Waise und beim Aufraeumen entfernt", async () => {
  const userId = await testkonto();
  await zeile(userId);
  const a = attrappe();
  await push.pushOffeneEinheiten(a, userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);

  await repo.setPlannedWorkout(userId, "2026-09-15", { day: "Di", title: "Ruhetag", detail: "Pause", watchPlan: null });
  const [w] = await zielzeilen(userId);
  assert.equal(w.plannedWorkoutId, null, "ohne Einheit auf dem Geraet ist es eine Waise");

  const erg = await push.raeumeZielWaisen(a, userId, "2026-09-14");
  assert.equal(erg.abgeraeumt, 1);
  assert.deepEqual(a.log.filter((l) => l.was === "entferne")[0].kennungen, { eventId: "e1" });
  assert.equal((await zielzeilen(userId)).length, 0);
});

test("Verschoben: neues Datum geht mit, der alte Eintrag wird ersetzt", async () => {
  const userId = await testkonto();
  await zeile(userId);
  const a = attrappe();
  await push.pushOffeneEinheiten(a, userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);

  assert.equal(await repo.verschiebePlannedWorkout(userId, "2026-09-15", "ganztags", { date: "2026-09-17" }), true);
  const [z] = await zielzeilen(userId);
  assert.equal(z.status, "offen");
  assert.equal(z.datum, "2026-09-17", "an diesem Datum haengt, ob eine spaetere Waise noch in der Zukunft liegt");

  await push.pushOffeneEinheiten(a, userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);
  const zweite = a.log.filter((l) => l.was === "schreibe")[1];
  assert.equal(zweite.datum, "2026-09-17");
  assert.deepEqual(zweite.alt, { eventId: "e1" });
});

test("Neue Startzeit am selben Tag: auch das ist fuer Intervals eine Aenderung", async () => {
  const userId = await testkonto();
  await zeile(userId);
  const a = attrappe();
  await push.pushOffeneEinheiten(a, userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);

  await repo.verschiebePlannedWorkout(userId, "2026-09-15", "ganztags", { startTime: "18:00" });
  assert.equal((await zielzeilen(userId))[0].status, "offen");
});

test("Verschieben ohne Datum und ohne Uhrzeit laesst den Eintrag in Ruhe", async () => {
  const userId = await testkonto();
  await zeile(userId);
  await push.pushOffeneEinheiten(attrappe(), userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);

  await repo.verschiebePlannedWorkout(userId, "2026-09-15", "ganztags", { slot: "pm" });
  assert.equal((await zielzeilen(userId))[0].status, "gesetzt", "dieselbe Einheit, derselbe Zeitpunkt — nichts neu zu senden");
});

test("Neu gebaute Schrittfolge (markiereUhrVeraltet) gilt auch fuer die Fern-Ziele", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  await push.pushOffeneEinheiten(attrappe(), userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);

  await repo.markiereUhrVeraltet(r.id);
  assert.equal((await zielzeilen(userId))[0].status, "offen");
});

test("Waehrend des Schreibens geaendert: die alte Fassung gilt NICHT als gesetzt", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  const a = attrappe({ waehrendDesSchreibens: () => speicher.markiereZieleVeraltet(r.id) });
  await push.pushEinheit(a, userId, alsPush(r));

  const [z] = await zielzeilen(userId);
  assert.equal(z.status, "offen", "sonst ginge die Aenderung verloren, waehrend der Lauf die alte Fassung schrieb");
  assert.deepEqual(z.kennungen, { eventId: "e1" }, "der eben angelegte Eintrag bleibt auffindbar und wird ersetzt");

  const b = attrappe();
  await push.pushOffeneEinheiten(b, userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);
  assert.deepEqual(b.log.filter((l) => l.was === "schreibe")[0].alt, { eventId: "e1" });
});

test("Von Vercel abgebrochener Lauf (offen, Reservierung verfallen) wird wieder aufgenommen", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  await db.insert(watchZiele).values({
    userId,
    plannedWorkoutId: r.id,
    ziel: "intervals",
    datum: r.date,
    status: "offen",
    versuche: 1,
    claimedAt: new Date(Date.now() - speicher.ZIEL_CLAIM_TTL_MS - 60_000),
  });
  const a = attrappe();
  const erg = await push.pushOffeneEinheiten(a, userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);
  assert.equal(erg.gesetzt, 1, "vorher stand so eine Einheit fuer immer auf „steht noch aus“");
});

test("Eine frische Reservierung bleibt draussen — sie gehoert einem laufenden Lauf", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  await db.insert(watchZiele).values({
    userId,
    plannedWorkoutId: r.id,
    ziel: "intervals",
    datum: r.date,
    status: "offen",
    versuche: 1,
    claimedAt: new Date(),
  });
  const a = attrappe();
  const erg = await push.pushOffeneEinheiten(a, userId, "2026-09-14", ladeFuer(userId), OHNE_GRENZE);
  assert.equal(erg.angesehen, 0);
  assert.equal(a.log.filter((l) => l.was === "schreibe").length, 0);
});

test("Ohne Zugang wird gar nichts reserviert", async () => {
  const userId = await testkonto();
  const r = await zeile(userId);
  const a = attrappe({ keinZugang: true });

  const erg = await push.pushEinheit(a, userId, alsPush(r));
  assert.equal(erg.ok, false);
  assert.match(erg.error, /Nicht verbunden/);
  assert.equal((await zielzeilen(userId)).length, 0, "keine Buchhaltung fuer etwas, das nie versucht wurde");
});

test.after(async () => {
  const alle = await db.select({ id: users.id, email: users.email }).from(users);
  for (const u of alle) {
    if (u.email?.startsWith("zielpush-")) await db.delete(users).where(eq(users.id, u.id));
  }
  await db.$client.end?.();
});
