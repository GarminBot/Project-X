// Das letzte Netz des Wochenvertrags (lib/wochenvertragNetz.ts): fehlt einer
// ausgeplanten Woche die Kraft, traegt der Code eine Erhaltungseinheit ein.
//
// Gegen die lokale Datenbank — das Netz liest Profil, Wettkaempfe, Aktivitaeten
// und Gesundheitsdaten und schreibt Planzeilen.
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

const konten = [];
let db, users, athleteProfiles, plannedWorkouts, eq, setPlannedWorkout, getPlannedWorkoutsByDate, getPlannedWorkouts, ergaenzeKraftNetz, netzFuerNeuaufbau;
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, plannedWorkouts } = await import("../db/schema.ts"));
  ({ eq } = await import("drizzle-orm"));
  ({ setPlannedWorkout, getPlannedWorkoutsByDate, getPlannedWorkouts } = await import("../lib/repo.ts"));
  ({ ergaenzeKraftNetz, netzFuerNeuaufbau } = await import("../lib/wochenvertragNetz.ts"));
}
after(async () => {
  if (!LOKAL) return;
  for (const id of konten) await db.delete(users).where(eq(users.id, id));
});

// Sonntag davor: Mo 16.11. bis So 22.11.2026 liegen komplett in der Zukunft.
const HEUTE = "2026-11-15";
const TAGE = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"];
const WOCHE = [
  ["z1z2", 45, "Lockerer Lauf"],
  ["schwelle", 60, "Schwelle"],
  ["z1z2", 50, "Grundlage"],
  ["z1z2", 55, "Grundlage"],
  ["ruhe", 0, "Ruhetag"],
  ["z1z2", 95, "Long Run"],
  ["z1z2", 40, "Lockerer Lauf"],
];

async function konto({ sport = "laufsport", skelett = null, level = "amateur" } = {}) {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `netz-${id}@test.invalid`, name: "Netz", createdAt: new Date("2026-01-05T00:00:00Z") });
  await db.insert(athleteProfiles).values({ userId: id, sport, level, weeklyGoalHours: 8.5, coachIntroCompleted: true, trainingSkeleton: skelett });
  return id;
}

async function schreibeWoche(id, o = {}) {
  for (let i = 0; i < TAGE.length; i++) {
    const [typ, min, titel] = WOCHE[i];
    await setPlannedWorkout(id, TAGE[i], {
      day: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][i],
      title: titel,
      detail: `${titel} — Text`,
      sessionTyp: typ,
      durationMin: min,
      vereinbart: o.pinnedTag === TAGE[i],
      note: "Test",
    });
  }
}

test("Kraft-Netz: die kraftlose Woche bekommt ihre Erhaltungseinheit — an Stelle der kuerzesten lockeren", { skip: !LOKAL }, async () => {
  const id = await konto();
  await schreibeWoche(id);
  const hinweise = await ergaenzeKraftNetz(id, HEUTE);
  assert.equal(hinweise.length, 1);
  assert.match(hinweise[0], /2026-11-22.*Kraft ergaenzt.*an Stelle einer lockeren Einheit/);

  const so = await getPlannedWorkoutsByDate(id, "2026-11-22");
  assert.equal(so.length, 1);
  assert.equal(so[0].sessionTyp, "kraft");
  assert.equal(so[0].durationMin, 30);
  assert.match(so[0].title, /Kraft/);
  assert.equal(so[0].note, "Ergaenzt: Kraft-Untergrenze der Woche");
  assert.equal(so[0].pinned, false, "ein Netz-Eintrag ist keine Abmachung: der Coach darf ihn verschieben");
  assert.equal(so[0].watchEligible, false);
  // Der Rest der Woche ist unberuehrt: Long Run, Schwelle, Ruhetag.
  const alle = await getPlannedWorkouts(id);
  const woche = alle.filter((w) => w.date >= TAGE[0] && w.date <= TAGE[6]);
  assert.equal(woche.length, 7);
  assert.equal(woche.find((w) => w.date === TAGE[5]).durationMin, 95);
  assert.equal(woche.find((w) => w.date === TAGE[4]).sessionTyp, "ruhe");
  assert.equal(woche.find((w) => w.date === TAGE[1]).sessionTyp, "schwelle");

  // Idempotent: die zweite Nacht findet nichts mehr zu tun.
  assert.deepEqual(await ergaenzeKraftNetz(id, HEUTE), []);
});

test("Kraft-Netz: ein vereinbarter Tag wird nie angefasst — dann kommt die naechstbeste dran", { skip: !LOKAL }, async () => {
  const id = await konto();
  await schreibeWoche(id, { pinnedTag: TAGE[6] });
  const hinweise = await ergaenzeKraftNetz(id, HEUTE);
  assert.equal(hinweise.length, 1);
  assert.match(hinweise[0], /2026-11-16/, "der Sonntag ist gepinnt, der Montag (45 Min) die naechstkuerzere");
  const so = await getPlannedWorkoutsByDate(id, TAGE[6]);
  assert.equal(so[0].sessionTyp, "z1z2");
  assert.equal(so[0].pinned, true);
});

test("Kraft-Netz: eine vereinbarte Kraftpause (Wochenregel min 0) und eine unvollstaendige Woche bleiben unberuehrt", { skip: !LOKAL }, async () => {
  const pause = await konto({
    skelett: { eintraege: [{ tag: "Mo", rolle: "ruhe" }], wochenregeln: [{ typ: "kraft", min: 0, bis: "2026-12-31", grund: "Knie" }], gesetztAm: "2026-11-10T00:00:00Z", quelle: "chat" },
  });
  await schreibeWoche(pause);
  assert.deepEqual(await ergaenzeKraftNetz(pause, HEUTE), [], "der Athlet hat Kraft ausgesetzt");

  const halb = await konto();
  for (let i = 0; i < 4; i++) {
    const [typ, min, titel] = WOCHE[i];
    await setPlannedWorkout(halb, TAGE[i], { day: "Mo", title: titel, detail: titel, sessionTyp: typ, durationMin: min, vereinbart: false });
  }
  assert.deepEqual(await ergaenzeKraftNetz(halb, HEUTE), [], "Fr bis So sind noch nicht geplant — die Woche plant der Coach, nicht das Netz");
});

test("Kraft-Netz: Fitness bekommt zwei Krafteinheiten je Woche, in einer Nacht und mit Abstand (R-157)", { skip: !LOKAL }, async () => {
  const kraftTage = async (id) => (await getPlannedWorkouts(id, HEUTE, TAGE[6])).filter((w) => w.sessionTyp === "kraft").map((w) => w.date).sort();
  const ohne = await konto({ sport: "fitness" });
  await schreibeWoche(ohne);
  const hinweise = await ergaenzeKraftNetz(ohne, HEUTE);
  assert.equal(hinweise.length, 2);
  assert.deepEqual(await kraftTage(ohne), [TAGE[0], TAGE[6]]);
  // Der Montag liegt vor der Schwelle vom Dienstag: dort steht die leichte Fassung.
  assert.match((await getPlannedWorkoutsByDate(ohne, TAGE[0]))[0].title, /leicht/);
  assert.deepEqual(await ergaenzeKraftNetz(ohne, HEUTE), [], "die Untergrenze steht: in der naechsten Nacht passiert nichts mehr");

  // Eine steht schon: es fehlt eine, und sie kommt nicht direkt daneben.
  const eine = await konto({ sport: "fitness" });
  await schreibeWoche(eine);
  await setPlannedWorkout(eine, TAGE[6], { day: "So", title: "Kraft", detail: "Kniebeuge", sessionTyp: "kraft", durationMin: 50, vereinbart: false, note: "Test" });
  assert.equal((await ergaenzeKraftNetz(eine, HEUTE)).length, 1);
  assert.deepEqual(await kraftTage(eine), [TAGE[0], TAGE[6]]);

  // Die anderen Sportarten bleiben bei einer.
  const lauf = await konto();
  await schreibeWoche(lauf);
  await ergaenzeKraftNetz(lauf, HEUTE);
  assert.deepEqual(await kraftTage(lauf), [TAGE[6]]);
});

test("Kraft-Netz: bleibt fuer die zweite kein Tag, steht eine, und das Netz haengt sich nicht auf", { skip: !LOKAL }, async () => {
  const id = await konto({ sport: "fitness" });
  await schreibeWoche(id);
  for (const i of [0, 2, 3, 5]) {
    const [typ, min, titel] = WOCHE[i];
    await setPlannedWorkout(id, TAGE[i], { day: "Mo", title: titel, detail: titel, sessionTyp: typ, durationMin: min, vereinbart: true, note: "Test" });
  }
  const hinweise = await ergaenzeKraftNetz(id, HEUTE);
  assert.equal(hinweise.length, 1, "nur der Sonntag ist frei, alles andere ist vereinbart, hart oder der einzige Ruhetag");
  assert.match(hinweise[0], /2026-11-22/);
});

/** Die Woche als Zeilenliste, wie der Neuaufbau sie nach der Normalisierung hat. */
const liste = () =>
  TAGE.map((d, i) => ({
    date: d,
    day: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][i],
    title: WOCHE[i][2],
    detail: "Text",
    watchEligible: false,
    slot: "ganztags",
    sessionTyp: WOCHE[i][0],
    durationMin: WOCHE[i][1],
  }));

test("Neuaufbau: ein Tag mit einer Verabredung oder einem Clublauf gehoert dem Termin", { skip: !LOKAL }, async () => {
  const id = await konto();
  const termin = (o = {}) => ({ datum: TAGE[6], status: "offen", eingetragen: true, ...o });
  // Ohne Termin weicht die kuerzeste lockere Einheit (So, 40 Min). Mit ihm nicht: die Einheit dort
  // IST der gemeinsame Lauf — sie zu ersetzen hiesse, die Verabredung aus dem Plan zu nehmen.
  const mit = await netzFuerNeuaufbau(id, liste(), HEUTE, [], [termin()]);
  assert.match(mit.eingetragen[0], /2026-11-16 \(ersetzt\)/, "die naechstkuerzere lockere Einheit (Mo, 45 Min) weicht");
  assert.equal(mit.zeilen.find((w) => w.date === TAGE[6]).sessionTyp, "z1z2");
  // Ein abgesagter Termin und ein Clublauf, fuer den der Athlet nicht eingetragen ist, sperren nichts.
  for (const frei of [termin({ status: "abgesagt" }), termin({ eingetragen: false })]) {
    const ohne = await netzFuerNeuaufbau(id, liste(), HEUTE, [], [frei]);
    assert.match(ohne.eingetragen[0], /2026-11-22/);
  }
});

test("der Inhalt folgt dem Level: Einsteiger bekommen leichte Lasten, und der Text ist fuer den Athleten geschrieben", { skip: !LOKAL }, async () => {
  const amateur = (await netzFuerNeuaufbau(await konto(), liste(), HEUTE, [])).zeilen.find((w) => w.sessionTyp === "kraft");
  assert.match(amateur.detail, /5–8 Wiederholungen mit schwerem/);
  const einsteiger = (await netzFuerNeuaufbau(await konto({ level: "einsteiger" }), liste(), HEUTE, [])).zeilen.find((w) => w.sessionTyp === "kraft");
  assert.match(einsteiger.detail, /10–15 sauberen Wiederholungen/);
  assert.doesNotMatch(einsteiger.detail, /schwerem/);
  // Die Zeile steht im Plan: keine Regelnummer, echte Umlaute.
  for (const k of [amateur, einsteiger]) {
    assert.doesNotMatch(`${k.title} ${k.detail}`, /R-\d|Abschnitt/);
    assert.match(k.detail, /Ganzkörper mit Grundübungen/);
  }
});

test("Neuaufbau: das Netz arbeitet auf der Zeilenliste, BEVOR geschrieben wird", { skip: !LOKAL }, async () => {
  const id = await konto();
  const zeilen = liste();
  const { zeilen: neu, eingetragen } = await netzFuerNeuaufbau(id, zeilen, HEUTE, []);
  assert.equal(eingetragen.length, 1);
  assert.match(eingetragen[0], /2026-11-22 \(ersetzt\)/);
  assert.equal(neu.length, 7, "ersetzt, nicht angehaengt");
  const so = neu.find((w) => w.date === TAGE[6]);
  assert.equal(so.sessionTyp, "kraft");
  assert.equal(so.slot, "ganztags");
  assert.equal(so.watchEligible, false);
  assert.ok(!neu.some((w) => w.date === TAGE[6] && w.sessionTyp === "z1z2"));
  // Die Eingabe bleibt unveraendert (reine Rechnung auf einer Kopie).
  assert.equal(zeilen.find((w) => w.date === TAGE[6]).sessionTyp, "z1z2");

  // Eine Zeile mit id ist vereinbart (gepinnt): der Sonntag bleibt, der Montag wird Kraft.
  const mitPin = zeilen.map((w) => (w.date === TAGE[6] ? { ...w, id: "vorhanden" } : w));
  const zwei = await netzFuerNeuaufbau(id, mitPin, HEUTE, []);
  assert.match(zwei.eingetragen[0], /2026-11-16/);
  assert.equal(zwei.zeilen.find((w) => w.date === TAGE[6]).id, "vorhanden");

  // Hat die Woche Kraft, bleibt die Liste gleich.
  const mitKraft = zeilen.map((w) => (w.date === TAGE[3] ? { ...w, sessionTyp: "kraft", title: "Kraft" } : w));
  const drei = await netzFuerNeuaufbau(id, mitKraft, HEUTE, []);
  assert.deepEqual(drei.eingetragen, []);
  assert.deepEqual(drei.zeilen, mitKraft);
});

test("Neuaufbau: bei Fitness fuellt das Netz bis zwei auf, sonst bis eine (R-157)", { skip: !LOKAL }, async () => {
  const kraft = (r) => r.zeilen.filter((w) => w.sessionTyp === "kraft").map((w) => w.date).sort();
  const id = await konto({ sport: "fitness" });
  const keine = await netzFuerNeuaufbau(id, liste(), HEUTE, []);
  assert.equal(keine.eingetragen.length, 2);
  assert.deepEqual(kraft(keine), [TAGE[0], TAGE[6]]);
  assert.equal(keine.zeilen.length, 7, "ersetzt, nicht angehaengt");

  const mit = (...i) => liste().map((w, n) => (i.includes(n) ? { ...w, sessionTyp: "kraft", title: "Kraft" } : w));
  const eine = await netzFuerNeuaufbau(id, mit(3), HEUTE, []);
  assert.equal(eine.eingetragen.length, 1);
  assert.deepEqual(kraft(eine), [TAGE[3], TAGE[6]]);
  const zwei = await netzFuerNeuaufbau(id, mit(0, 3), HEUTE, []);
  assert.deepEqual(zwei.eingetragen, []);
  assert.deepEqual(zwei.zeilen, mit(0, 3));

  assert.equal((await netzFuerNeuaufbau(await konto(), mit(3), HEUTE, [])).eingetragen.length, 0, "Laufsport: eine genuegt");
});

test("Neuaufbau: ein Fehler im Netz kostet nie den Plan", { skip: !LOKAL }, async () => {
  // Ein unbekanntes Konto: das Profil laesst sich nicht laden — die Liste kommt unveraendert zurueck.
  const zeilen = [{ date: TAGE[0], day: "Mo", title: "Lauf", detail: "x", watchEligible: false, slot: "ganztags", sessionTyp: "z1z2", durationMin: 45 }];
  const r = await netzFuerNeuaufbau(randomUUID(), zeilen, HEUTE, []);
  assert.deepEqual(r.zeilen, zeilen);
  assert.deepEqual(r.eingetragen, []);
});

test("Kraft-Netz: Platzhalter aus dem Standardplan sind keine Planung — das Netz ueberschreibt sie nicht", { skip: !LOKAL }, async () => {
  // Eine Woche voller Saatzeilen galt als "ausgeplant": das Netz ueberschrieb einen Platzhalter, die Zeile
  // hiess danach "coach" und war fuer den Planlauf kein freier Tag mehr (Pruefer-Befund 11.11.2026).
  const id = await konto();
  await db.insert(plannedWorkouts).values(
    TAGE.map((date, i) => ({
      userId: id,
      date,
      day: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][i],
      slot: "ganztags",
      title: WOCHE[i][2],
      detail: "Standard-Rhythmus",
      sessionTyp: WOCHE[i][0],
      durationMin: WOCHE[i][1],
      herkunft: "standard",
    })),
  );
  assert.deepEqual(await ergaenzeKraftNetz(id, HEUTE), []);
  const danach = await getPlannedWorkouts(id);
  assert.ok(!danach.some((w) => w.sessionTyp === "kraft"));
  assert.ok(danach.every((w) => w.herkunft === "standard"), "kein Platzhalter wurde zur Coach-Zeile");
});

test("das Netz haengt nicht am Modell: der Planlauf traegt die Kraft ohne Modellaufruf ein", { skip: !LOKAL }, async () => {
  // Bis zum 11.11.2026 lief das Netz nur am Ende einer gelungenen Modellrunde. War das Fenster voll (und im
  // Chat wurde gerade die einzige Kraft der Woche gestrichen) oder fiel der Anbieter aus, blieb die Woche leer.
  // Bis zum 12.11.2026 hing es dann am naechtlichen Rollen; seither ruft der Planlauf es fuer jeden Athleten
  // ohne Neuaufbau, einmal am Tag (app/api/cron/plan-review, Verdrahtung im Test darunter).
  const { todayIsoZurich, shiftIsoDate, wochenMontag, weekdayShortZurich } = await import("../lib/time.ts");
  const id = await konto();
  await db.update(athleteProfiles).set({ planPhaseLabel: "Aufbau", planPhaseFocus: "Grundlage" }).where(eq(athleteProfiles.userId, id));
  const heute = todayIsoZurich();
  // 14 Tage Coach-Plan ohne Kraft, heute+6 vereinbart.
  for (let i = 0; i < 14; i++) {
    const date = shiftIsoDate(heute, i);
    const ruhe = weekdayShortZurich(date) === "Fr";
    await setPlannedWorkout(id, date, {
      day: weekdayShortZurich(date),
      title: ruhe ? "Ruhetag" : "Lockerer Lauf",
      detail: "Text",
      sessionTyp: ruhe ? "ruhe" : "z1z2",
      durationMin: ruhe ? 0 : 45 + (i % 3),
      vereinbart: i === 6,
      note: "Test",
    });
  }
  const hinweise = await ergaenzeKraftNetz(id, heute);
  assert.ok(hinweise.some((h) => /Kraft ergaenzt/.test(h)), JSON.stringify(hinweise));
  // Die naechste Kalenderwoche liegt immer ganz im Fenster: dort steht jetzt genau eine Krafteinheit.
  const mo = shiftIsoDate(wochenMontag(heute), 7);
  const woche = (await getPlannedWorkouts(id)).filter((w) => w.date >= mo && w.date <= shiftIsoDate(mo, 6));
  assert.equal(woche.filter((w) => w.sessionTyp === "kraft").length, 1);
  assert.equal(woche.length, 7, "ersetzt, nicht dazugelegt");
  assert.ok(!woche.some((w) => w.sessionTyp === "kraft" && w.pinned), "der vereinbarte Tag blieb unberuehrt");
});

test("der Planlauf ruft das Netz: nur mit Plan des Coachs, nur wenn geplant werden darf, einmal am Tag, ohne Modell", () => {
  const route = readFileSync(new URL("../app/api/cron/plan-review/route.ts", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//"))
    .join("\n");
  const i = route.indexOf("if (!planProfil.planPhaseLabel) return;");
  assert.ok(i > 0, "ohne Plan des Coachs (Standardplan) ist das Netz nicht zustaendig — die Pruefung fehlt");
  const j = route.indexOf("ergaenzeKraftNetz(userId, heute)", i);
  assert.ok(j > i, "das Netz wird nicht hinter der Pruefung gerufen");
  const vorher = route.slice(i, j);
  assert.ok(vorher.includes('if (!(await darfProaktiv(userId, "plan")).erlaubt) return;'), "Probezeit und Abo-Pause halten das Netz nicht an");
  assert.ok(vorher.includes('if (!(await claimNotification(userId, "plan-netz", heute))) return;'), "das Netz laeuft mehr als einmal am Tag");
  const k = route.indexOf("} catch (err) {", j);
  assert.ok(k > j, "kein catch um das Netz");
  assert.ok(route.slice(j, k).includes('confirmNotification(userId, "plan-netz", heute)'), "der Tag wird nicht bestaetigt");
  assert.ok(route.slice(k, k + 300).includes('releaseNotification(userId, "plan-netz", heute)'), "nach einem Fehler bleibt der Tag reserviert");
  // Vor dem Netz kehrt jeder Modellweg zurueck: die Wochenplanung und der Neuaufbau tragen ihr eigenes Netz.
  const wochenplanung = route.indexOf('if (aktion === "wochenplanung")');
  const neuaufbau = route.indexOf('if (aktion === "neuaufbau")');
  assert.ok(wochenplanung > 0 && neuaufbau > wochenplanung && i > neuaufbau, "die Reihenfolge Wochenplanung, Neuaufbau, Netz stimmt nicht");
  for (const [von, bis, name] of [[wochenplanung, neuaufbau, "Wochenplanung"], [neuaufbau, i, "Neuaufbau"]]) {
    assert.match(route.slice(von, bis), /\n\s*return;\n\s*\}/, `${name}: der Zweig kehrt nicht zurueck, das Netz liefe danach noch`);
  }
});
