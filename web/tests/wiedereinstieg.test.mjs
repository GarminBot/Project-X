// Der Wiedereinstieg als gerechneter Zustand mit Anfang und Ende
// (lib/wiedereinstieg.ts).
//
// Anlass (Audit Erich, 10.11.2026, F1): "Wiedereinstieg" war ein Wort im
// Gedaechtnis. Gerechnet wurde nur "seit 14 Tagen keine Einheit" — wahr bis zur
// ersten Einheit danach. Zwei Gedaechtnis-Eintraege vom August begruendeten im
// November noch, warum es nur einen Qualitaetsreiz pro Woche gab, bei einem
// Athleten ohne eine einzige Pause von 14 Tagen seit Mai. Und der Code bot das
// Wort an drei Stellen selbst als Entschuldigung an.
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

const { wiedereinstiegAus, kraftImWiedereinstieg, WIEDEREINSTIEG_PAUSE_TAGE, OHNE_INTENSITAET_TAGE, WIEDEREINSTIEG_WOCHEN } = await import("../lib/wiedereinstieg.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { ANSATZ_GRENZEN } = await import("../lib/coachStil.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const HEUTE = "2026-11-11";
/** Alle `schritt` Tage eine Einheit, von `von` bis `bis` Tage vor HEUTE (beide Enden eingeschlossen). */
const reihe = (von, bis, schritt = 2) => {
  // Beide Enden gehoeren immer dazu — an ihnen haengen die Pausen der Tests.
  const vor = new Set([von, bis]);
  for (let i = bis; i <= von; i += schritt) vor.add(i);
  return [...vor].map((i) => shiftIsoDate(HEUTE, -i));
};

test("die drei Zahlen stammen aus Abschnitt 11 — 14 Tage Pause, 14 Tage ohne Intensitaet, 6 Wochen", () => {
  assert.equal(WIEDEREINSTIEG_PAUSE_TAGE, 14);
  assert.equal(OHNE_INTENSITAET_TAGE, 14);
  // Start bei rund 60 %, +10 % je Woche: nach der sechsten Steigerung ist der Ausgangsumfang erreicht.
  assert.ok(0.6 * 1.1 ** (WIEDEREINSTIEG_WOCHEN - 1) < 1 && 0.6 * 1.1 ** WIEDEREINSTIEG_WOCHEN >= 1);
});

test("Erichs Fall: wer durchgehend trainiert, ist NICHT im Wiedereinstieg — und der Block sagt, was mit dem Etikett im Gedaechtnis ist", () => {
  // Seit einem halben Jahr alle zwei Tage eine Einheit, keine Pause von 14 Tagen.
  const w = wiedereinstiegAus(reihe(190, 0), HEUTE);
  assert.equal(w.lage, "keiner");
  assert.equal(w.ohneIntensitaetBis, null);
  assert.equal(w.letzter, null);
  assert.equal(w.durchgehendSeit, shiftIsoDate(HEUTE, -190));
  assert.match(w.text, /^Nicht aktiv\. In den aufgezeichneten Einheiten .* gibt es keine Trainingspause von 14 Tagen oder mehr/);
  assert.match(w.text, /gilt NUR, wenn er hier als aktiv steht/);
  assert.match(w.text, /ist diese Behauptung ueberholt/);
  assert.match(w.text, /Vorgeschichte, eine Verletzung, ein kuenftiger Termin — gilt weiter/);
  assert.doesNotMatch(w.text, /forget|manage_memory/, "kein Loeschauftrag ans Modell: ueberholte Notizen laufen von selbst ab");
  assert.equal(w.datenKurz, false);
  // Eine Luecke von 13 Tagen ist noch keine Pause.
  assert.equal(wiedereinstiegAus([...reihe(60, 20), ...reihe(7, 0)], HEUTE).lage, "keiner");
});

test("Pause: seit 14 Tagen keine Einheit — mit der naechsten beginnt er", () => {
  const w = wiedereinstiegAus(reihe(60, 14), HEUTE);
  assert.equal(w.lage, "pause");
  assert.equal(w.pauseTage, 14);
  assert.equal(w.seit, shiftIsoDate(HEUTE, -14));
  assert.equal(w.ohneIntensitaetBis, shiftIsoDate(HEUTE, 13), "beginnt er heute, ist die Intensitaet in 14 Tagen wieder dran");
  assert.match(w.text, /Trainingspause: die letzte Einheit war am .* \(14 Tage her\)/);
  assert.match(w.text, /endet dann von selbst/);
  assert.equal(wiedereinstiegAus(reihe(60, 13), HEUTE).lage, "keiner", "13 Tage sind ein verlaengertes Wochenende mit Ferien, keine Pause");
});

test("laeuft: Woche, Ende und die Intensitaet — nach zwei Wochen begruendet er keinen Verzicht auf Qualitaet mehr", () => {
  // 20 Tage Pause, erste Einheit vor 5 Tagen.
  const vor5 = wiedereinstiegAus([...reihe(60, 25), ...reihe(5, 0)], HEUTE);
  assert.equal(vor5.lage, "laeuft");
  assert.equal(vor5.seit, shiftIsoDate(HEUTE, -5));
  assert.equal(vor5.pauseTage, 20);
  assert.equal(vor5.woche, 1);
  assert.equal(vor5.ende, shiftIsoDate(HEUTE, -5 + 41));
  assert.equal(vor5.ohneIntensitaetBis, shiftIsoDate(HEUTE, -5 + 13));
  assert.match(vor5.text, /^AKTIV seit .* \(nach 20 Tagen Pause\): Woche 1 von 6/);
  assert.match(vor5.text, /Intensitaet \(Schwelle\/HIT\): noch nicht — wieder ab/);

  // Erste Einheit vor 16 Tagen: Woche 3, die Intensitaet ist wieder dran.
  const vor16 = wiedereinstiegAus([...reihe(70, 36), ...reihe(16, 0)], HEUTE);
  assert.equal(vor16.woche, 3);
  assert.equal(vor16.ohneIntensitaetBis, null);
  assert.match(vor16.text, /begruendet KEINEN Verzicht auf Qualitaet mehr, nur noch den Umfang/);

  // Der letzte Tag der sechsten Woche gehoert noch dazu, der Tag danach nicht mehr.
  const letzterTag = wiedereinstiegAus([...reihe(100, 61), ...reihe(41, 0)], HEUTE);
  assert.equal(letzterTag.lage, "laeuft");
  assert.equal(letzterTag.woche, 6);
  assert.equal(letzterTag.ende, HEUTE);
  const danach = wiedereinstiegAus([...reihe(100, 62), ...reihe(42, 0)], HEUTE);
  assert.equal(danach.lage, "keiner");
  assert.deepEqual(danach.letzter, { beginn: shiftIsoDate(HEUTE, -42), ende: shiftIsoDate(HEUTE, -1) });
  assert.match(danach.text, /^Nicht aktiv\. Der letzte Wiedereinstieg begann am .* und ist seit dem .* abgeschlossen/);
});

test("eine neue Pause beginnt ihn neu; Doppelte, Unsinn und Zukunft zaehlen nicht", () => {
  // Zwei Pausen: die juengste zaehlt.
  const zwei = wiedereinstiegAus([...reihe(120, 100), ...reihe(80, 40), ...reihe(10, 0)], HEUTE);
  assert.equal(zwei.lage, "laeuft");
  assert.equal(zwei.seit, shiftIsoDate(HEUTE, -10));
  assert.equal(zwei.pauseTage, 30);
  const tage = reihe(60, 25);
  const gleich = wiedereinstiegAus([...tage, ...tage, "kein-datum", shiftIsoDate(HEUTE, 3)], HEUTE);
  assert.equal(gleich.lage, "pause", "eine Einheit in der Zukunft beendet keine Pause");
  assert.equal(gleich.pauseTage, 25);
  const leer = wiedereinstiegAus([], HEUTE);
  assert.equal(leer.lage, "keiner");
  assert.equal(leer.datenKurz, true);
  assert.match(leer.text, /noch keine aufgezeichneten Einheiten/);
  assert.match(leer.text, /was der Athlet dazu sagt, gilt/);
});

test("Kraft: anatomische Anpassung in der Pause und in den ersten drei Wochen danach — nicht nur bis zur ersten Einheit", () => {
  assert.equal(kraftImWiedereinstieg({ lage: "pause", woche: null }), true);
  assert.equal(kraftImWiedereinstieg({ lage: "laeuft", woche: 1 }), true);
  assert.equal(kraftImWiedereinstieg({ lage: "laeuft", woche: 3 }), true);
  assert.equal(kraftImWiedereinstieg({ lage: "laeuft", woche: 4 }), false);
  assert.equal(kraftImWiedereinstieg({ lage: "keiner", woche: null }), false);
});

test("Wochenvertrag: der Pruef-Kontext rechnet ihn selbst aus den Aktivitaeten — zwei Wochen Ausnahme fuers Qualitaetsfenster, die Kraft bleibt", () => {
  const MEMBER = new Date("2026-01-05T00:00:00Z");
  const profil = { sport: "laufsport", level: "amateur", memberSince: MEMBER, birthYear: 1990, weeklyGoalHours: 8, trainingSkeleton: null };
  const akt = (tage) => tage.map((date) => ({ date, type: "Lauf", title: "Lauf", durationMin: 45 }));
  const baue = (tage) => baueWochenKontext({ profile: profil, races: [], heute: HEUTE, aktivitaeten: akt(tage) });

  const frisch = baue([...reihe(60, 25), ...reihe(5, 0)]);
  const ausnahme = frisch.ausnahmen.find((x) => x.art === "wiedereinstieg");
  assert.ok(ausnahme, "erste Einheit vor 5 Tagen: die Ausnahme gilt");
  assert.equal(ausnahme.bis, shiftIsoDate(HEUTE, -5 + 13));
  assert.deepEqual([...ausnahme.gilt], ["qualitaet"], "Kraft IST Teil des Wiedereinstiegs");
  assert.doesNotMatch(ausnahme.grund, /Abschnitt|R-\d/, "der Grund steht in Befunden, die /plan zeigt");
  assert.equal(frisch.kontext.kraftphase, "anatomisch");

  // Woche 3: keine Ausnahme mehr, aber noch leichte Lasten. Woche 5: gar nichts mehr.
  const woche3 = baue([...reihe(70, 36), ...reihe(16, 0)]);
  assert.equal(woche3.ausnahmen.find((x) => x.art === "wiedereinstieg"), undefined);
  assert.equal(woche3.kontext.kraftphase, "anatomisch");
  const woche5 = baue([...reihe(90, 50), ...reihe(30, 0)]);
  assert.notEqual(woche5.kontext.kraftphase, "anatomisch");

  // Durchgehend trainiert: nichts davon.
  const durch = baue(reihe(190, 0));
  assert.equal(durch.ausnahmen.find((x) => x.art === "wiedereinstieg"), undefined);
  assert.notEqual(durch.kontext.kraftphase, "anatomisch");
});

test("die drei Entschuldigungen sind weg: kein Satz im Code bietet den Wiedereinstieg mehr ungeprueft an", () => {
  const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  // 1. Check 6 (lib/planSanity.ts): "Ist es Absicht (Erholung, Krankheit, Wiedereinstieg), passt es so."
  assert.doesNotMatch(lies("../lib/planSanity.ts"), /Absicht \([^)]*Wiedereinstieg/);
  // 2. Auffaelligkeiten im Plan (lib/coach.ts): "eine bewusste Steigerung, ein Wiedereinstieg oder eine Absprache".
  assert.doesNotMatch(lies("../lib/coach.ts"), /ein Wiedereinstieg oder eine Absprache/);
  // 3. Der Ansatz-Satz liess "den Wiedereinstieg nach einer Pause" ueber den Ansatz "hard" siegen — das Modell
  //    wandte es auf das Etikett aus dem Gedaechtnis an. Er nennt jetzt den gerechneten Block.
  assert.match(ANSATZ_GRENZEN, /der Wiedereinstieg \(nur solange der Block "## Wiedereinstieg" ihn als aktiv fuehrt — nie aus dem Gedaechtnis\)/);
  assert.doesNotMatch(ANSATZ_GRENZEN, /Wiedereinstieg nach einer Pause/);
  // Und der Progressionssatz haelt die Qualitaetsreize des Wochenvertrags nicht mehr zurueck (F3c).
  const fw = lies("../lib/framework.ts");
  assert.match(fw, /Intensitaet UEBER die Zahl im Wochenvertrag hinaus erst erhoehen/);
  assert.match(fw, /sie warten nicht auf den Zielumfang/);
});

test("Kontext: der Block steht IMMER da — auch wenn nichts laeuft, damit das Gedaechtnis nicht gewinnt", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  process.env.ENCRYPTION_KEY ??= "0".repeat(64);
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const repo = await import("../lib/repo.ts");
  const { buildAthleteContext } = await import("../lib/coach.ts");
  const { todayIsoZurich } = await import("../lib/time.ts");
  const heute = todayIsoZurich();
  const konto = async () => {
    const [u] = await db.insert(users).values({ email: `wieder-${randomUUID()}@example.invalid`, name: "Wieder" }).returning({ id: users.id });
    await db.insert(athleteProfiles).values({ userId: u.id, sport: "laufsport", level: "amateur", coachIntroCompleted: true });
    return u.id;
  };
  const lauf = (vorTagen) => ({
    externalId: `wieder-${vorTagen}`,
    date: shiftIsoDate(heute, -vorTagen),
    title: "Lockerer Lauf",
    type: "Lauf",
    distanceKm: 8,
    durationMin: 48,
    avgHr: 140,
    avgPaceMinPerKm: 6,
    source: "Garmin",
  });
  const kontext = async (uid) =>
    buildAthleteContext({
      profile: await repo.getAthleteProfile(uid),
      memory: [],
      activities: await repo.getActivities(uid, 500),
      healthDays: [],
      zyklusTage: [],
      races: [],
      plan: [],
      compact: true,
      mahlzeitenFenster: [],
    });

  const durch = await konto();
  const frisch = await konto();
  t.after(async () => {
    await db.delete(users).where(eq(users.id, durch));
    await db.delete(users).where(eq(users.id, frisch));
  });
  await repo.upsertActivities(durch, Array.from({ length: 30 }, (_, i) => lauf(i * 3 + 1)));
  const ruhig = await kontext(durch);
  assert.match(ruhig, /## Wiedereinstieg \(gerechnet aus den Trainingstagen, Abschnitt 11\)\nNicht aktiv\./);
  assert.match(ruhig, /keine Trainingspause von 14 Tagen oder mehr/);

  // 22 Tage Pause, erste Einheit vor 4 Tagen.
  await repo.upsertActivities(frisch, [...Array.from({ length: 10 }, (_, i) => lauf(26 + i * 3)), lauf(4), lauf(2), lauf(1)]);
  const aktiv = await kontext(frisch);
  assert.match(aktiv, /## Wiedereinstieg \(gerechnet aus den Trainingstagen, Abschnitt 11\)\nAKTIV seit .* \(nach 22 Tagen Pause\): Woche 1 von 6/);
  assert.match(aktiv, /Intensitaet \(Schwelle\/HIT\): noch nicht/);
});

test("was die Daten nicht wissen: ein junges Konto bekommt 'nicht zu rechnen' statt 'nicht aktiv'", () => {
  // Drei Wochen Verlauf. Ob die erste aufgezeichnete Einheit die erste nach zwei Jahren Pause war, steht
  // nirgends — "Nicht aktiv" haette dem "Wiedereinsteiger nach zwei Jahren" des Athleten widersprochen.
  const jung = wiedereinstiegAus(reihe(20, 0), HEUTE);
  assert.equal(jung.lage, "keiner");
  assert.equal(jung.datenKurz, true);
  assert.match(jung.text, /^Nicht zu rechnen: die aufgezeichneten Einheiten reichen erst bis zum .* zurueck \(20 Tage\)/);
  assert.match(jung.text, /was der Athlet dazu sagt, gilt/);
  assert.doesNotMatch(jung.text, /Nicht aktiv|ueberholt/);
  // Ab acht Wochen Verlauf (sechs Wochen plus die 14 Tage Pause davor) ist "keine Pause" eine Aussage.
  assert.equal(wiedereinstiegAus(reihe(55, 0, 1), HEUTE).datenKurz, true);
  assert.equal(wiedereinstiegAus(reihe(56, 0, 1), HEUTE).datenKurz, false);
  // Eine Pause IN den Daten ist immer eine Aussage, auch bei kurzem Verlauf.
  assert.equal(wiedereinstiegAus([...reihe(40, 30), ...reihe(5, 0)], HEUTE).lage, "laeuft");
});
