// Die Messgroessen aus dem Auftrag «Gespraech und Glaubwuerdigkeit» (24.12.2026), je Kalenderwoche auf
// /admin/technik. Ein Paket gilt erst als fertig, wenn seine Messgroesse eine Woche lang am Ziel liegt:
// darum zaehlt hier jeder Fall in beide Richtungen, was er zaehlen soll und was nicht.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const DATEI = new URL("../.env.local", import.meta.url);
for (const zeile of existsSync(DATEI) ? readFileSync(DATEI, "utf8").split(String.fromCharCode(10)) : []) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.DATABASE_URL ||= "postgresql://unbenutzt:unbenutzt@localhost:5432/unbenutzt";

const { db } = await import("../db/index.ts");
const { activities, athleteProfiles, coachMessages, healthMetrics, plannedWorkouts, sentNotifications, systemPulse, users } = await import("../db/schema.ts");
const { eq, inArray } = await import("drizzle-orm");
const { MESSGROESSEN, messTreffer, messWochen, messZeilen } = await import("../lib/messgroessen.ts");
const { ladeMessgroessen } = await import("../lib/messgroessenLaden.ts");
const { leseAussagen, zaehleAussagen } = await import("../lib/heartbeat.ts");
const { pruefeAussagen } = await import("../lib/aussagenPruefung.ts");
const { shiftIsoDate, todayIsoIn, wochenMontag } = await import("../lib/time.ts");

const konten = [];
/** Je Lauf eine andere, damit zwei gleichzeitige sich nicht stoeren. */
const PROBEWOCHE = shiftIsoDate("1999-01-04", -7 * (process.pid % 1000));
after(async () => {
  if (!LOKAL) return;
  await db.delete(systemPulse).where(eq(systemPulse.id, `aussagen-${PROBEWOCHE}`));
  if (konten.length > 0) await db.delete(users).where(inArray(users.id, konten));
});

// ── Ein Verlauf: Dienstag, 8. Dezember 2026, Zeiten in Zuerich (UTC+1) ──────

const TAG = "2026-12-08";
const um = (uhr, tag = TAG) => new Date(`${tag}T${uhr}:00+01:00`);
const coach = (uhr, content, tag) => ({ userId: "a", role: "assistant", content, createdAt: um(uhr, tag) });
const er = (uhr, content, tag) => ({ userId: "a", role: "user", content, createdAt: um(uhr, tag) });
/** Wie oft diese Groesse in diesem Verlauf vorkommt. */
const zahl = (id, ...args) => messTreffer(...args).filter((t) => t.id === id).length;

test("nachfassen: er muss sich erklären, oder ein «Nein» widerspricht, statt zu antworten", () => {
  const auf = (davor, seine) => zahl("nachfassen", [coach("08:00", davor), er("08:05", seine)]);
  const AUSSAGE = "Morgen stehen 45 Minuten locker an.";
  for (const t of ["Ich meine das Krafttraining", "Ich hab dich gefragt, ob es reinpasst", "Habe ich dir schon gesagt", "Du verstehst mich nicht", "Nein, heute ist der Test"]) assert.equal(auf(AUSSAGE, t), 1, t);
  for (const t of ["Nein", "Nein, das passt so", "nei nei ist gut", "Noe hier, guten Morgen", "Ok, mache ich"]) assert.equal(auf(AUSSAGE, t), 0, t);
  assert.equal(auf("Hast du heute Schmerzen in der Wade?", "Nein, gar keine"), 0, "ein Nein auf eine Frage ist eine Antwort");
  assert.equal(auf("Hast du heute Schmerzen in der Wade?", "Ich meinte den Lauf von gestern"), 1);
  assert.equal(zahl("nachfassen", [er("08:00", "Verschieb das Training"), er("08:01", "Ich meine das von morgen")]), 0, "er ergänzt sich selbst");
});

test("daumen: nur nach einer Frage oder einem Angebot", () => {
  const auf = (davor) => zahl("daumen", [coach("08:00", davor), er("08:05", "Ja gern"), coach("08:06", "👍")]);
  assert.equal(auf("Soll ich den Lauf auf Donnerstag legen?"), 1);
  assert.equal(auf("Wenn du willst, lege ich den Lauf auf Donnerstag."), 1, "ein Angebot ohne Fragezeichen");
  assert.equal(auf("Morgen ist Ruhetag. Schlaf gut."), 0);
  assert.equal(zahl("daumen", [coach("08:00", "Soll ich den Lauf verschieben?"), er("08:05", "Ja"), coach("08:06", "👍 Ist verschoben.")]), 0, "eine richtige Antwort");
});

test("uhrwerte: ungefragt zählt, auf seine Frage nicht", () => {
  const WERT = "Deine Bereitschaft steht bei 76, die Einheit bleibt.";
  assert.equal(zahl("uhrwerte", [coach("07:00", WERT)]), 1);
  assert.equal(zahl("uhrwerte", [er("07:00", "Was steht heute an?"), coach("07:01", WERT)]), 1);
  assert.equal(zahl("uhrwerte", [er("07:00", "Wie ist meine Readiness?"), coach("07:01", WERT)]), 0);
  assert.equal(zahl("uhrwerte", [er("07:00", "wie sieht meine readybess aus"), er("07:01", "?"), coach("07:02", WERT)]), 0, "zwei Nachrichten hintereinander, eine vertippt");
  assert.equal(zahl("uhrwerte", [er("07:00", "Wie ist meine Readiness?"), coach("07:01", WERT), coach("12:00", WERT)]), 1, "am Mittag von sich aus");
  assert.equal(zahl("uhrwerte", [er("07:00", "Wie ist meine Readiness?"), coach("09:00", WERT)]), 1, "zwei Stunden später ist es keine Antwort mehr");
  assert.equal(zahl("uhrwerte", [coach("07:00", "7.2 h Schlaf, Ruhepuls 48, HRV 64.")]), 0, "gemessene Werte sind kein Urteil der Uhr");
});

test("doppelt: dieselbe Stelle zweimal am Tag, ausser er hat geantwortet und neu belastet", () => {
  const FRAGE = "Wie geht es der Wade?";
  assert.equal(zahl("doppelt", [coach("08:00", FRAGE), coach("15:00", "Dein Lauf ist da, 45 Minuten. Zieht die Wade noch?")]), 1);
  assert.equal(zahl("doppelt", [coach("08:00", FRAGE), coach("15:00", "Wie geht es dem Knie?")]), 0, "eine andere Stelle");
  assert.equal(zahl("doppelt", [coach("08:00", FRAGE), coach("08:00", FRAGE, "2026-12-09")]), 0, "am nächsten Tag");
  assert.equal(zahl("doppelt", [coach("20:00", FRAGE, "2026-12-07"), er("20:05", "Die Wade ist ruhig", "2026-12-07"), coach("08:00", FRAGE)]), 0, "am nächsten Tag, auch wenn er schon geantwortet hat");
  const lauf = { userId: "a", id: "l", type: "running", title: "Lauf", date: TAG, startedAt: `${TAG}T12:00:00`, durationMin: 45, createdAt: um("13:00"), rpe: null };
  const beantwortet = [coach("08:00", FRAGE), er("08:10", "Die Wade ist ruhig"), coach("15:00", "Dein Lauf ist da. Wie hat sich die Wade angefühlt?")];
  assert.equal(zahl("doppelt", beantwortet), 1, "ohne Belastung dazwischen ist es dieselbe Frage");
  assert.equal(zahl("doppelt", beantwortet, [], [], [lauf]), 0, "nach dem Lauf ist es eine neue");
  assert.equal(zahl("doppelt", beantwortet, [], [], [{ ...lauf, userId: "b" }]), 1, "der Lauf eines anderen zählt nicht");
  assert.equal(zahl("doppelt", beantwortet, [], [], [{ ...lauf, startedAt: `${TAG}T16:00:00` }]), 1, "ein Lauf nach der Frage erlaubt sie nicht");
  const gesternAbend = { ...lauf, date: "2026-12-07", startedAt: "2026-12-07T19:00:00" };
  assert.equal(zahl("doppelt", beantwortet, [], [], [gesternAbend]), 1, "nach dem Morgen danach hat er schon gefragt");
  const nachts = [coach("00:30", FRAGE), er("00:35", "Die Wade ist ruhig"), coach("08:00", FRAGE)];
  assert.equal(zahl("doppelt", nachts), 1);
  assert.equal(zahl("doppelt", nachts, [], [], [gesternAbend]), 0, "am Morgen nach der Einheit von gestern ist es eine neue Frage");
  assert.equal(zahl("doppelt", [coach("08:00", FRAGE), er("15:00", "Die Wade zieht wieder"), coach("15:01", "Zieht die Wade auch beim Gehen?")]), 0, "er spricht selbst davon");
  const zwei = [er("15:00", "Das Spiel ist vorbei"), er("15:00", "Ich bekam einen Tritt in die Wade"), coach("15:01", "Das tut mir leid."), coach("15:04", "Wie fühlt sich die Wade an?")];
  assert.equal(zahl("doppelt", [coach("08:00", FRAGE), ...zwei]), 0, "zwei Antworten auf zwei Nachrichten");
  assert.equal(zahl("doppelt", [...zwei, coach("15:05", "Und wie geht es der Wade beim Gehen?")]), 1, "zweimal hintereinander, ohne dass er dazwischen schrieb");
  const knie = [er("15:00", "Die Wade zieht wieder"), coach("15:01", "Wie geht es dem Knie?"), coach("15:02", "Zieht die Wade auch beim Gehen?")];
  assert.equal(zahl("doppelt", [coach("08:00", FRAGE), ...knie]), 0, "dazwischen fragte er nach einer anderen Stelle");
});

test("zurueck: er nimmt etwas zurück, eine Entschuldigung für die Uhrzeit zählt nicht", () => {
  for (const t of ["Du hast recht, das war ein Feldtest.", "Das war mein Fehler, es sind 53 Minuten.", "Da lag ich falsch.", "Kurze Korrektur: es waren 7 h."]) assert.equal(zahl("zurueck", [coach("08:00", t)]), 1, t);
  for (const t of ["Sorry, dass ich mich erst jetzt melde.", "Rechts etwas weniger Gewicht.", "Der häufigste Fehler ist ein zu schneller Start."]) assert.equal(zahl("zurueck", [coach("08:00", t)]), 0, t);
});

test("der Morgenbericht: Schlaf, HRV und Ruhepuls gegen das, was heute gespeichert ist", () => {
  const bericht = { userId: "a", tag: TAG, am: um("07:01") };
  const nacht = (sleepHours, hrv, restingHr) => ({ userId: "a", date: TAG, sleepHours, hrv, restingHr });
  const mit = (id, text, naechte, b = bericht) => zahl(id, [coach("07:00", text)], [b], naechte);
  const TEXT = "Guten Morgen. 7.4 h Schlaf, Ruhepuls 51 und HRV 60.";
  assert.equal(mit("nacht", TEXT, [nacht(8.7, 60, 51)]), 1, "die Nacht war noch nicht zu Ende");
  assert.equal(mit("nacht", TEXT, [nacht(7.4, 82, 51)]), 1, "die HRV war eine andere");
  assert.equal(mit("nacht", TEXT, [nacht(7.6, 58, 51)]), 0);
  assert.equal(mit("nacht", TEXT, [nacht(8.7, 60, 51), nacht(7.4, null, null)]), 0, "eine der Quellen passt");
  assert.equal(mit("nacht", TEXT, []), 0, "ohne gespeicherte Nacht lässt sich nichts vergleichen");
  assert.equal(mit("nacht", "Dein Ruhepuls liegt bei 51, das ist erhöht. Schlaf und HRV fehlen mir noch.", [nacht(8.1, 80, 51)]), 1, "die Nacht fehlt, und er urteilt trotzdem");
  assert.equal(mit("nacht", "Deine Nacht ist noch nicht übertragen. Heute 45 Minuten locker.", [nacht(8.1, 80, 51)]), 0);
  assert.equal(mit("nacht", "7.4 h Schlaf, du bist gut erholt. Der Ruhepuls fehlt mir noch.", [nacht(7.4, 60, 46)]), 0, "der Schlaf war da");
  assert.equal(mit("nacht", TEXT, [{ ...nacht(8.7, 60, 51), userId: "b" }, { ...nacht(8.7, 60, 51), date: "2026-12-07" }]), 0, "weder die Nacht eines anderen noch die von gestern");
  assert.equal(zahl("nacht", [coach("07:00", TEXT), coach("07:30", "Alles klar.")], [bericht], [nacht(8.7, 60, 51)]), 1, "verglichen wird der Bericht, nicht die nächste Nachricht");
  assert.equal(mit("puls", TEXT, [nacht(7.4, 60, 46)]), 1);
  assert.equal(mit("puls", TEXT, [nacht(7.4, 60, 49)]), 0, "zwei Schläge");
  assert.equal(mit("puls", TEXT, [nacht(7.4, 60, 46), nacht(null, null, 49)]), 0, "eine der Quellen passt");
  assert.equal(mit("puls", TEXT, [nacht(7.4, 60, 56)]), 0, "tiefer als am Abend");
  assert.equal(mit("puls", TEXT, [nacht(7.4, 60, 46)], { ...bericht, am: um("09:00") }), 0, "die Nachricht gehört nicht zu diesem Versand");
});

test("die Wochen gehen von Montag bis Sonntag in Zürcher Zeit, die laufende zuletzt", () => {
  assert.deepEqual(messWochen("2026-12-27", 3), ["2026-12-07", "2026-12-14", "2026-12-21"]);
  assert.deepEqual(messWochen("2026-12-28", 2), ["2026-12-21", "2026-12-28"]);
  const je = messZeilen(messTreffer([er("23:30", "Spät", "2026-12-13"), er("00:30", "Früh", "2026-12-14"), er("12:00", "Zu alt", "2026-12-01")]), ["2026-12-07", "2026-12-14"]);
  assert.deepEqual(je.find((z) => z.id === "nachrichten").je.map((f) => f.text), ["1 (1)", "1 (1)"]);
});

test("die Karte: am Ziel ist nur eine ganze Woche, und vor dem Einbau hat der Zähler keine Zahl", () => {
  const wochen = ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"];
  const treffer = [{ id: "uhrwerte", userId: "a", am: um("07:00") }, ...["a", "a", "a", "b"].map((userId) => ({ id: "nachrichten", userId, am: um("07:00") }))];
  const zeilen = messZeilen(treffer, wochen, new Map([["2026-12-07", { plan: 3 }], ["2026-12-21", { zusage: 1, zusageUngeprueft: 2 }]]));
  const von = (id) => zeilen.find((z) => z.id === id).je;
  assert.deepEqual(zeilen.map((z) => z.id), MESSGROESSEN.map((m) => m.id));
  assert.deepEqual(von("uhrwerte"), [{ text: "0", ton: "gut" }, { text: "1", ton: "schlecht" }, { text: "0", ton: "gut" }, { text: "0", ton: undefined }]);
  assert.deepEqual(von("nachrichten").map((f) => [f.text, f.ton]), [["0", undefined], ["4 (2)", undefined], ["0", undefined], ["0", undefined]]);
  assert.deepEqual(von("plan"), [{ text: "–" }, { text: "0 (3)", ton: "gut" }, { text: "0 (0)", ton: "gut" }, { text: "0 (0)", ton: undefined }]);
  assert.deepEqual(von("zusage").at(-1), { text: "2 (1)", ton: "schlecht" });
  assert.deepEqual(messZeilen([], wochen).find((z) => z.id === "zusage").je.map((f) => f.text), ["–", "–", "–", "–"]);
});

// ── Mit der lokalen Datenbank ───────────────────────────────────────────────

test("zwei Antworten zugleich zählen beide", { skip: !LOKAL }, async () => {
  await Promise.all(Array.from({ length: 8 }, (_, i) => zaehleAussagen(i % 2 ? { zusage: 1 } : { zusage: 1, plan: 2 }, PROBEWOCHE)));
  assert.deepEqual((await leseAussagen()).get(PROBEWOCHE), { zusage: 8, plan: 8 });
});

test("die Prüfung vor dem Senden zählt, was sie aufhält, und was ungeprüft hinausgeht", { skip: !LOKAL }, async () => {
  const montag = wochenMontag(todayIsoIn(null));
  const stand = async () => ({ zusage: 0, plan: 0, zusageUngeprueft: 0, planUngeprueft: 0, ...(await leseAussagen()).get(montag) });
  const id = await konto();
  // Andere Testdateien zaehlen gleichzeitig: die Zahl kann nur steigen.
  let vorher = await stand();
  assert.deepEqual((await pruefeAussagen(id, "Ab jetzt plane ich deine Läufe nach Puls.", "Bitte nur noch nach Puls", [])).map((f) => f.art), ["zusage"]);
  assert.ok((await stand()).zusage > vorher.zusage);
  await db.insert(plannedWorkouts).values({ userId: id, date: shiftIsoDate(todayIsoIn(null), 1), day: "Do", title: "Lockerer Lauf", detail: "40 Min locker.", durationMin: 40 });
  assert.deepEqual((await pruefeAussagen(id, "Der Lauf für morgen liegt auf deiner Uhr.", "ok", [])).map((f) => f.art), ["plan"]);
  assert.ok((await stand()).plan > vorher.plan);
  vorher = await stand();
  assert.equal(await pruefeAussagen(id, "Schlaf gut.", "ok", []), null);

  const still = console.error;
  console.error = () => {};
  try {
    // Ein Konto, das es nicht gibt: nichts laesst sich lesen.
    assert.equal(await pruefeAussagen(randomUUID(), "Ab jetzt plane ich deine Läufe nach Puls.", "Bitte nur noch nach Puls", []), null);
  } finally {
    console.error = still;
  }
  assert.ok((await stand()).zusageUngeprueft > vorher.zusageUngeprueft);
});

test("geladen werden Nachrichten, Berichte, Nächte und Einheiten aller Konten", { skip: !LOKAL }, async () => {
  const heute = todayIsoIn(null);
  const id = await konto();
  const vor = (min) => new Date(Date.now() - min * 60_000);
  await db.insert(coachMessages).values([
    { userId: id, role: "assistant", content: "Guten Morgen. 5.1 h Schlaf, Ruhepuls 58. Wie geht es der Wade?", createdAt: vor(3) },
    { userId: id, role: "user", content: "Nein, ich meine das Krafttraining", createdAt: vor(2) },
    { userId: id, role: "assistant", content: "Deine Bereitschaft steht bei 76.", createdAt: vor(1) },
  ]);
  await db.insert(sentNotifications).values([{ userId: id, kind: "morning", dedupKey: heute, confirmedAt: vor(3), createdAt: vor(4) }]);
  await db.insert(healthMetrics).values([{ userId: id, date: heute, source: "Garmin", sleepHours: 8.2, restingHr: 48 }]);
  await db.insert(activities).values([{ userId: id, externalId: `m-${id}`, source: "Garmin", type: "running", title: "Lauf", date: heute, durationMin: 30 }]);
  const stand = await ladeMessgroessen();
  assert.equal(stand.wochen.length, 8);
  assert.equal(stand.wochen.at(-1), wochenMontag(heute));
  assert.deepEqual(stand.zuletzt.filter((t) => t.userId === id).map((t) => t.id).sort(), ["nachfassen", "nacht", "puls", "uhrwerte"]);
  assert.ok(stand.zuletzt.every((t, i, alle) => i === 0 || alle[i - 1].am >= t.am), "neueste zuerst");
  assert.ok(stand.zeilen.find((z) => z.id === "nachrichten").je.at(-1).text !== "0");
});

test("die Karte rechnet nur auf Klick und zeigt nie den Text einer Nachricht", () => {
  const seite = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /messwerte === "1"\s*\? await ladeMessgroessen\(\)/);
  const karte = readFileSync(new URL("../components/admin/Messgroessen.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(karte, /content/);
});

async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `messwert-${id}@test.invalid`, name: "Messwert" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "running" });
  return id;
}
