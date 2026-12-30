// Die Messgroessen aus Abschnitt 11 des Auftrags vom 22.12.2026 (R-137) und der Vergleich fuer den
// Modelltest: jede Groesse zaehlt, was sie zaehlen soll, und nichts daneben.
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
const { activities, apiUsage, athleteProfiles, bewertungen, coachMessages, plannedWorkouts, sentNotifications, userModelSettings, users } = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const { BETRIEB, bereiteVor, betriebsWerte, betriebsZeilen, kostenJeMonat } = await import("../lib/messgroessenBetrieb.ts");
const { ladeBetrieb, vergleichAus } = await import("../lib/messgroessenBetriebLaden.ts");
const { PLANZAHL_ART, planZahlAus, planZahlSchluessel, planZahlen, zaehleGeliefertenPlan } = await import("../lib/messgroessenPlan.ts");
const { zurueckgedreht } = await import("../lib/planProtokoll.ts");
const { AUFRUF_ARTEN } = await import("../lib/kontextBudget.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const { planFenster } = await import("../lib/planFenster.ts");
const { shiftIsoDate, todayIsoZurich } = await import("../lib/time.ts");

const konten = [];
after(async () => {
  if (LOKAL && konten.length > 0) await db.delete(users).where(inArray(users.id, konten));
});

// ── Ein Verlauf: die Woche ab Montag, 7. Dezember 2026, Zeiten in Zuerich (UTC+1) ──

const um = (uhr, tag = "2026-12-08") => new Date(`${tag}T${uhr}:00+01:00`);
const JETZT = um("12:00", "2026-12-20");
const WOCHE = { von: "2026-12-07", bis: "2026-12-13" };
const NOTIZ = "Ruhiger Lauf, der Puls blieb unter deiner Schwelle.";
const coach = (uhr, content, userId = "a") => ({ userId, role: "assistant", content, createdAt: um(uhr) });
const er = (uhr, content, userId = "a") => ({ userId, role: "user", content, createdAt: um(uhr) });
const roh = (teil = {}) => ({ nachrichten: [], einheiten: [], aufrufe: [], plaene: [], zurueckgedreht: [], bewertungen: [], gedaechtnis: new Map(), gezaehlt: new Map(), ...teil });
const wert = (id, teil, seite = WOCHE) => betriebsWerte(bereiteVor(roh(teil), JETZT), seite).get(id);

test("falsch beurteilt: er widerspricht der Auswertung, oder der Coach nimmt sie zurück", () => {
  const einheiten = [{ userId: "a", notizen: [NOTIZ] }];
  const zahl = (...danach) => wert("beurteilung", { einheiten, nachrichten: [coach("10:00", `${NOTIZ}\n\nWie war's?`), ...danach] }).wert;
  assert.equal(zahl(er("10:05", "Nein, das war kein Lauf"), coach("10:06", "Alles klar.")), 0, "nach einer Frage ist ein Nein eine Antwort");
  assert.equal(zahl(er("10:05", "Ich meinte die Velofahrt"), coach("10:06", "Alles klar.")), 1);
  assert.equal(zahl(er("10:05", "Das war Intervalltraining"), coach("10:06", "Du hast recht, mein Fehler.")), 1);
  assert.equal(zahl(er("10:05", "Ich meinte die Velofahrt"), coach("10:06", "Du hast recht, mein Fehler.")), 1, "eine Einheit, einmal");
  assert.equal(zahl(er("10:05", "Danke"), coach("10:06", "Gern."), er("10:07", "Und morgen?"), coach("10:08", "Mein Fehler, morgen ist frei.")), 0, "das betrifft nicht mehr die Auswertung");
  assert.equal(wert("beurteilung", { einheiten, nachrichten: [coach("10:00", "Morgen ist Ruhetag."), er("10:05", "Ich meinte Freitag")] }).wert, 0, "keine Auswertung");
});

test("Nachrichten je Einheit: zwei Auswertungen derselben Einheit sind zu viel", () => {
  const ZWEITE = "Noch ein Blick auf den Lauf: die Kadenz war stabil.";
  const andere = "Die Kraft heute war sauber, 45 Minuten am Stück.";
  const f = (einheiten, nachrichten) => wert("jeEinheit", { einheiten, nachrichten });
  assert.deepEqual(f([{ userId: "a", notizen: [NOTIZ, ZWEITE] }], [coach("10:00", NOTIZ), coach("10:30", ZWEITE)]), { wert: 2, text: "2.00", dazu: "1" });
  assert.equal(f([{ userId: "a", notizen: [NOTIZ] }, { userId: "a", notizen: [andere] }], [coach("10:00", NOTIZ), coach("10:30", andere)]).wert, 1);
  assert.equal(f([{ userId: "b", notizen: [NOTIZ] }], [coach("10:00", NOTIZ)]).wert, null, "die Notiz eines anderen Kontos zählt nicht");
});

test("Verstösse und Zielwerte: Hinweise zählen nicht, und ohne gelieferten Plan steht kein Null da", () => {
  assert.deepEqual(planZahlen([{ art: "kraft", stufe: "warnung" }, { art: "struktur", stufe: "fehler" }, { art: "dauer", stufe: "hinweis" }, { art: "zielwert", stufe: "warnung" }]), { verstoesse: 2, zielwerte: 1 });
  const am = um("03:00");
  assert.deepEqual(planZahlAus(planZahlSchluessel(am, { verstoesse: 12, zielwerte: 0 })), { am, verstoesse: 12, zielwerte: 0 });
  assert.equal(planZahlAus("aktiv"), null);
  const plaene = [{ userId: "a", am, verstoesse: 2, zielwerte: 1 }, { userId: "b", am, verstoesse: 0, zielwerte: 0 }];
  assert.deepEqual([wert("verstoesse", { plaene }), wert("zielwerte", { plaene })], [{ wert: 2, dazu: "2" }, { wert: 1, dazu: "2" }]);
  assert.equal(wert("verstoesse", { plaene }, { ...WOCHE, konten: new Set(["b"]) }).wert, 0, "je Konto auswählbar");
  assert.equal(wert("verstoesse", {}).wert, null);
});

test("zurückgedreht: der Athlet stellt innert 24 Stunden her, was vorher da stand", () => {
  const inhalt = (title, date = "2026-12-10") => ({ date, slot: "ganztags", title, detail: "Locker, 45 Minuten.", sessionTyp: "z1z2", durationMin: 45, arbeitMin: null, startTime: null, herkunft: "coach" });
  const z = (uhr, quelle, vorher, nachher, tag) => ({ userId: "a", createdAt: um(uhr, tag), quelle, vorher, nachher });
  const [LAUF, RAD] = [inhalt("Dauerlauf"), inhalt("Radfahrt")];
  const n = (...zeilen) => zurueckgedreht(zeilen).length;
  assert.equal(n(z("08:00", "planer", LAUF, RAD), z("18:00", "athlet", RAD, LAUF)), 1);
  assert.equal(n(z("08:00", "planer", LAUF, inhalt("Dauerlauf", "2026-12-11")), z("18:00", "athlet", inhalt("Dauerlauf", "2026-12-11"), LAUF)), 1, "zurückverschoben");
  assert.equal(n(z("08:00", "planer", null, RAD), z("18:00", "athlet", RAD, null)), 1, "die neue Einheit wieder gestrichen");
  assert.equal(n(z("08:00", "planer", LAUF, RAD), z("18:00", "planer", RAD, LAUF)), 0, "nicht der Athlet");
  assert.equal(n(z("08:00", "planer", LAUF, RAD), z("09:00", "athlet", RAD, LAUF, "2026-12-09")), 0, "nach mehr als 24 Stunden");
  assert.equal(n(z("08:00", "planer", LAUF, RAD), z("18:00", "athlet", RAD, inhalt("Dauerlauf lang"))), 0, "etwas Drittes");
  assert.equal(n(z("08:00", "planer", null, RAD), z("18:00", "athlet", LAUF, null)), 0, "eine andere Einheit gestrichen");
  assert.equal(n(z("08:00", "planer", LAUF, RAD), z("09:00", "athlet", RAD, LAUF), z("10:00", "athlet", LAUF, RAD)), 1, "hin und her zählt einmal");
});

test("Token je Aufruf-Art: Cache zählt mit, gescheiterte Aufrufe ziehen den Schnitt nicht nach unten", () => {
  const a = (etikett, aufrufe, mitEingabe, eingabe, userId = "a") => ({ userId, tag: "2026-12-08", etikett, aufrufe, mitEingabe, eingabe, usd: 0.1 });
  const aufrufe = [a("chat", 3, 2, 60_000), a("plan", 1, 1, 50_000), a("uhr-schritte", 2, 0, 0)];
  assert.deepEqual(wert("token-chat", { aufrufe }), { wert: 30_000, text: "30'000", dazu: "2" });
  assert.equal(wert("token-uhrSchritte", { aufrufe }).wert, 2, "hier zählt jeder Aufruf");
  assert.equal(wert("token-umplanung", { aufrufe }).wert, null);
  const zeilen = betriebsZeilen(bereiteVor(roh({ aufrufe }), JETZT), [WOCHE]);
  const feld = (id) => zeilen.find((z) => z.id === id).je[0];
  assert.deepEqual([feld("token-chat").ton, feld("token-wochenplan").ton, feld("token-uhrSchritte").ton], ["schlecht", "gut", "schlecht"]);
  for (const art of AUFRUF_ARTEN) if (art.art !== "uhrSchritte") assert.equal(BETRIEB.find((g) => g.id === `token-${art.art}`).hoechstens, STARTWERTE.kosten.budget[art.art]);
});

test("Kosten je Monat: hochgerechnet auf 30 Tage, die laufende Woche nur bis heute", () => {
  const a = (userId, tag, usd) => ({ userId, tag, etikett: "chat", aufrufe: 1, mitEingabe: 1, eingabe: 1, usd });
  const woche = wert("kosten", { aufrufe: [a("a", "2026-12-08", 1.4), a("b", "2026-12-09", 0.7)] });
  assert.deepEqual([woche.text, woche.dazu], ["6.00", "4.50"]);
  // Der 20. Dezember ist ein Sonntag: am Mittwoch derselben Woche waeren es drei Tage.
  const mittwoch = bereiteVor(roh({ aufrufe: [a("a", "2026-12-15", 0.3)] }), um("12:00", "2026-12-16"));
  assert.equal(betriebsWerte(mittwoch, { von: "2026-12-14", bis: "2026-12-20" }).get("kosten").text, "3.00");
});

test("abgebrochen: die Bitte, nochmals zu schreiben, und eine Nachricht ganz ohne Antwort", () => {
  const w = (...nachrichten) => wert("abgebrochen", { nachrichten });
  assert.deepEqual(w(er("10:00", "Hallo"), coach("10:01", "Da ist bei mir gerade etwas schiefgelaufen. Versuch es nochmal.")), { wert: 1, dazu: "0" });
  assert.deepEqual(w(er("10:00", "Hallo")), { wert: 1, dazu: "1" });
  assert.deepEqual(w(er("10:00", "Hallo"), er("10:40", "Noch da?"), coach("10:41", "Ja, da bin ich.")), { wert: 0, dazu: "0" }, "eine Antwort auf beide");
  assert.equal(betriebsWerte(bereiteVor(roh({ nachrichten: [er("10:00", "Hallo")] }), um("10:05")), WOCHE).get("abgebrochen").wert, 0, "die Antwort kann noch kommen");
});

test("Gedächtnis, Bewertungen, zu grosse Aufrufe: ein Strich, wo nichts gemessen ist", () => {
  const gedaechtnis = new Map([["a", 6000], ["b", 2000]]);
  assert.equal(wert("gedaechtnis", { gedaechtnis }).wert, null, "für eine vergangene Woche nicht gespeichert");
  assert.deepEqual(wert("gedaechtnis", { gedaechtnis }, { von: "2026-12-14", bis: "2026-12-20" }), { wert: 6000, text: "6'000", dazu: "4'000" });
  assert.deepEqual(wert("bewertungen", { bewertungen: [{ userId: "a", am: um("10:00"), wert: 5 }, { userId: "b", am: um("11:00"), wert: 4 }] }), { wert: 2, dazu: "4.5" });
  const gezaehlt = new Map([["2026-12-07", { eingabeGekuerzt: 2, eingabeAbgewiesen: 1 }]]);
  assert.deepEqual(wert("zuGross", { gezaehlt }), { wert: 3, dazu: "1" });
  assert.equal(wert("zuGross", { gezaehlt }, { von: "2026-11-30", bis: "2026-12-06" }).wert, null, "vor dem Einbau");
  assert.equal(wert("zuGross", { gezaehlt }, { ...WOCHE, konten: new Set(["a"]) }).wert, null, "nicht je Konto gezählt");
});

test("der Kostenstand nennt Nummern statt Konten, in jedem Monat dieselbe", () => {
  const a = (userId, tag, etikett, usd) => ({ userId, tag, etikett, aufrufe: 1, mitEingabe: 1, eingabe: 1, usd });
  const monate = kostenJeMonat([a("anna", "2026-11-03", "chat", 1), a("beat", "2026-11-04", "plan", 2), a("anna", "2026-12-03", "chat", 3), a("anna", "2026-12-04", "gehirn", 0.5), a("beat", "2026-12-04", "chat", 0.1)]);
  assert.deepEqual(monate.map((m) => m.monat), ["2026-12", "2026-11"]);
  assert.deepEqual(monate[0].konten[0], { nummer: 1, je: { chat: 3, uebriges: 0.5 }, total: 3.5 });
  assert.deepEqual(monate[1].konten.map((k) => k.nummer), [2, 1]);
  assert.doesNotMatch(JSON.stringify(monate), /anna|beat/);
});

test("der Vergleich nimmt nur gültige Tage, in der richtigen Reihenfolge", () => {
  const HEUTE = "2026-12-23";
  assert.deepEqual(vergleichAus({}, HEUTE), [{ von: "2026-11-23", bis: "2026-12-06", gruppe: "alle" }, { von: "2026-12-07", bis: "2026-12-20", gruppe: "alle" }]);
  const [a, b] = vergleichAus({ avon: "2026-12-10", abis: "2026-12-01", awer: "test", bvon: "'; drop", bbis: "2030-01-01", bwer: "x" }, HEUTE);
  assert.deepEqual(a, { von: "2026-12-01", bis: "2026-12-10", gruppe: "test" });
  assert.deepEqual(b, { von: "2026-12-07", bis: HEUTE, gruppe: "alle" });
});

// ── Mit der Datenbank ───────────────────────────────────────────────────────

async function konto(profil = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `betrieb-${id}@test.local`, name: "Probe" });
  await db.insert(athleteProfiles).values({ userId: id, ...profil }).onConflictDoUpdate({ target: athleteProfiles.userId, set: { userId: id, ...profil } });
  return id;
}

test("ein gelieferter Plan wird am gespeicherten Stand gezählt und steht nicht im Versandprotokoll", { skip: !LOKAL }, async () => {
  const id = await konto({ sport: "running", level: "amateur" });
  const heute = todayIsoZurich();
  const fenster = planFenster(new Date());
  // Zwei harte Einheiten an zwei Tagen nacheinander: ein Verstoss, den die Planpruefung kennt.
  for (const n of [1, 2])
    await db.insert(plannedWorkouts).values({ userId: id, date: shiftIsoDate(fenster.von, n), day: "Mo", title: "VO2max-Intervalle", detail: "5 x 4 Minuten hart.", sessionTyp: "hit", durationMin: 60, arbeitMin: 20, herkunft: "coach" });
  await zaehleGeliefertenPlan(id, fenster);
  const zeilen = await db.select().from(sentNotifications).where(and(eq(sentNotifications.userId, id), eq(sentNotifications.kind, PLANZAHL_ART)));
  assert.equal(zeilen.length, 1);
  assert.ok(planZahlAus(zeilen[0].dedupKey).verstoesse > 0, `${heute}: ${zeilen[0].dedupKey}`);
  const { getRecentNotifications } = await import("../lib/repo.ts");
  assert.equal((await getRecentNotifications(id)).length, 0);
});

test("geladen wird je Konto, und die Testgruppe sind die Konten mit eigenem Planungsmodell", { skip: !LOKAL }, async () => {
  const [a, b] = [await konto(), await konto()];
  const heute = todayIsoZurich();
  const am = new Date(Date.now() - 2 * 3600_000);
  await db.insert(userModelSettings).values({ userId: a, planModel: "claude-sonnet-5" });
  await db.insert(sentNotifications).values([a, b].map((userId, i) => ({ userId, kind: PLANZAHL_ART, dedupKey: planZahlSchluessel(am, { verstoesse: 100_000 + i, zielwerte: 0 }), confirmedAt: am })));
  await db.insert(apiUsage).values({ userId: a, createdAt: am, model: "x", label: "plan", inputTokens: 40_000, cacheReadTokens: 2_000, cacheWriteTokens: 0, outputTokens: 5, costUsd: 0.2 });
  await db.insert(activities).values({ userId: a, source: "garmin", externalId: randomUUID(), date: heute, title: "Lauf", type: "Laufen", distanceKm: 8, durationMin: 45, coachNote: NOTIZ });
  await db.insert(coachMessages).values({ userId: a, role: "assistant", content: NOTIZ, createdAt: am });
  await db.insert(bewertungen).values({ userId: a, wert: 5, bewertetAm: am });
  const tag = todayIsoZurich();
  const seite = { von: shiftIsoDate(tag, -1), bis: tag };
  const stand = await ladeBetrieb([{ ...seite, gruppe: "test" }, { ...seite, gruppe: "rest" }]);
  const feld = (id) => stand.vergleich.zeilen.find((z) => z.id === id).je.map((f) => f.text);
  assert.ok(feld("verstoesse")[0].startsWith("100000 (1"), feld("verstoesse")[0]);
  assert.ok(Number.parseInt(feld("verstoesse")[1], 10) >= 100_001);
  assert.equal(feld("token-wochenplan")[0], "42'000 (1)");
  assert.equal(feld("jeEinheit")[0], "1.00 (1)");
  assert.equal(feld("bewertungen")[0], "1 (5.0)");
  assert.equal(stand.zeilen.length, BETRIEB.length);
  assert.doesNotMatch(JSON.stringify(stand), new RegExp(`${a}|${b}|${NOTIZ.slice(0, 12)}`), "keine Konten und keine Texte im Ergebnis");
});

test("jeder gelieferte Plan wird gezählt, und die Seite rechnet nur auf Klick", () => {
  const plan = readFileSync(new URL("../lib/plan.ts", import.meta.url), "utf8");
  assert.match(plan, /if \(geschrieben\.ok\) await zaehleGeliefertenPlan\(/);
  const seite = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /messwerte === "betrieb" \|\| avon[^?]*\? await ladeBetrieb\(/);
});
