// Die Kalibrierphase aus dem Planlauf (app/api/cron/plan-review): den Test der zweiten Woche setzen und
// am Ende die eine Zusammenfassung schicken. Rechnung und Texte: lib/kalibrierung.ts. Ohne Modell.
//
// DER TEST geht denselben Weg wie jede andere Aenderung: durchgespielt und geprueft
// (lib/planAenderungNetz.ts), dann geschrieben und protokolliert (lib/planProtokoll.ts); die Meldung an ihn
// kommt am Ende des Laufs (lib/planMeldungPflege.ts). Passt er an keinem Tag, bleibt der Plan, wie er ist.

import { istNeuesKonto, zielSportarten } from "./aufnahme";
import { normalisiereBeschwerden, offeneBeschwerden } from "./beschwerden";
import { darfProaktiv } from "./budget";
import { testSperreAusRegel } from "./festeRegeln";
import {
  istKalibrierTest,
  KALIBRIERUNG_ENDE,
  kalibrierLage,
  offeneTests,
  testInhalt,
  testReihenfolge,
  testVorhanden,
  zusammenfassungFaellig,
  zusammenfassungText,
  type TestLage,
  type TestZeile,
} from "./kalibrierung";
import type { KrankheitsLage } from "./krankheit";
import { aktiveTerminTage } from "./partnerTermine";
import { ladeGemeinsameTermine } from "./partnerRepo";
import { istGolf } from "./lastfrei";
import { istPistentag, zaehltZumUmfang } from "./pistentag";
import { mitPlanProtokoll } from "./planProtokoll";
import type { AthleteProfile } from "./repo";
import { aendereAufnahme, getAthleteProfile, getPlannedWorkouts, getPlannedWorkoutsByDate, setPlannedWorkout } from "./repo";
import { sportFamilie } from "./sportFamilie";
import { shiftIsoDate, weekdayShortZurich, wochenMontag, zonenTeile } from "./time";
import { zielteile } from "./zielAnsicht";
import { ladeZiellageStill } from "./ziellageLaden";

type Race = TestLage["races"][number];
type Krankheit = Pick<KrankheitsLage, "zustand"> | null;

/** Eine offene Beschwerde sperrt den Test ganz: in der Kalibrierphase gibt es keinen Grund zur Eile. */
export function testLageAus(a: { profil: AthleteProfile; heute: string; zeilen: readonly TestZeile[]; races: readonly Race[]; terminTage: Iterable<string>; krankheit: Krankheit }): TestLage {
  const schmerzt = offeneBeschwerden(normalisiereBeschwerden(a.profil.beschwerden)).length > 0;
  return {
    heute: a.heute,
    zeilen: a.zeilen,
    races: a.races,
    terminTage: new Set(a.terminTage),
    krank: a.krankheit != null && a.krankheit.zustand !== "frei",
    gesperrt: (sport, tag) => schmerzt || testSperreAusRegel(a.profil.trainingSkeleton?.festeRegeln, tag, sport) != null,
  };
}

const alsZeile = (w: Awaited<ReturnType<typeof getPlannedWorkouts>>[number]): TestZeile => ({
  id: w.id,
  date: w.date,
  title: w.title,
  detail: w.detail,
  sessionTyp: w.sessionTyp,
  slot: w.slot,
  durationMin: w.durationMin,
  watchSport: w.watchPlan?.sport ?? null,
  pinned: w.pinned,
  outcome: w.outcome,
  herkunft: w.herkunft,
});

/** Setzt die fehlenden Tests der zweiten Woche. Was geschah, als Zeilen fuer das Protokoll des Laufs. */
export async function setzeKalibrierTests(userId: string, a: { heute: string; races: readonly Race[]; krankheit: Krankheit }): Promise<string[]> {
  // Frisch gelesen: in diesem Lauf kann der Plan eben neu entstanden sein.
  const profil = await getAthleteProfile(userId);
  const k = kalibrierLage(profil, a.heute);
  if (!k || a.heute >= k.testBis || profil.planPhaseLabel == null) return [];
  const hinweise: string[] = [];
  for (const sport of zielSportarten(profil)) {
    const [rows, termine] = await Promise.all([getPlannedWorkouts(userId), ladeGemeinsameTermine(userId, a.heute, k.testBis)]);
    const lage = testLageAus({ profil, heute: a.heute, zeilen: rows.map(alsZeile), races: a.races, terminTage: aktiveTerminTage(termine), krankheit: a.krankheit });
    if (!offeneTests(profil, lage).includes(sport)) continue;
    const { pruefeAenderung } = await import("./planAenderungNetz");
    let gesetzt = false;
    for (const z of testReihenfolge(profil, sport, lage)) {
      const t = testInhalt(sport, profil.level, z.durationMin);
      const op = { action: "set", date: z.date, slot: z.slot ?? "ganztags", title: t.title, detail: t.detail, sessionTyp: t.sessionTyp, durationMin: t.durationMin, arbeitMin: t.arbeitMin ?? undefined, watchSport: t.watchSport, vereinbart: false };
      if ((await pruefeAenderung(userId, [op], a.heute)).ablehnung != null) continue;
      const alt = (await getPlannedWorkoutsByDate(userId, z.date)).find((w) => w.id === z.id && w.title === z.title && !w.pinned);
      if (!alt) continue;
      const { bestEffortRemoveFromWatch } = await import("./planEditTool");
      await bestEffortRemoveFromWatch(userId, alt);
      await mitPlanProtokoll(userId, { quelle: "planer", grund: "In der zweiten Woche steht ein Test, damit deine Vorgaben zu dir passen.", melden: true }, () =>
        setPlannedWorkout(userId, alt.date, {
          day: weekdayShortZurich(alt.date),
          title: t.title,
          detail: t.detail,
          slot: alt.slot ?? "ganztags",
          watchPlan: { sport: t.watchSport, steps: [] },
          sessionTyp: t.sessionTyp,
          durationMin: t.durationMin,
          arbeitMin: t.arbeitMin,
          vereinbart: false,
          andereEinheit: true,
          note: "Test der zweiten Woche",
        }),
      );
      await aendereAufnahme(userId, (e) => ({
        ...e,
        kalibrierung: { ...e.kalibrierung, tests: [...(e.kalibrierung?.tests ?? []).filter((x) => x.sport !== sport), { sport, datum: alt.date, am: new Date().toISOString() }] },
      }));
      hinweise.push(`${alt.date}: "${t.title}" statt "${alt.title}" (Kalibrierphase).`);
      gesetzt = true;
      break;
    }
    if (!gesetzt) hinweise.push(`Kalibrierphase: kein passender Tag fuer den Test (${sport}) zwischen ${k.testVon} und ${k.testBis}.`);
  }
  return hinweise;
}

/** Die eine Zusammenfassung am Ende. Tagsueber, einmal, wirft nie. */
export async function pflegeKalibrierEnde(
  userId: string,
  a: { profil: AthleteProfile; heute: string; einheiten: readonly { date: string; durationMin: number; type: string; title?: string | null }[]; ausblick: readonly { weekOffset: number; label: string }[]; andereMeldung?: boolean; jetztMs?: number },
): Promise<string | null> {
  try {
    if (!istNeuesKonto(a.profil) || !zusammenfassungFaellig(a.profil, a.heute)) return null;
    const minute = zonenTeile(a.jetztMs ?? Date.now(), "Europe/Zurich").minuten;
    if (minute < 8 * 60 || minute >= 20 * 60) return null;
    if (a.andereMeldung) return "Kalibrierphase: die Zusammenfassung wartet, heute ging schon eine andere Meldung hinaus";
    const darf = await darfProaktiv(userId, KALIBRIERUNG_ENDE.kind);
    if (!darf.erlaubt) return `Kalibrierphase: Zusammenfassung ausgesetzt (${darf.nachricht ?? "nicht erlaubt"})`;
    const k = kalibrierLage(a.profil, a.heute)!;
    const start = shiftIsoDate(k.bis, -13);
    const inDerZeit = a.einheiten.filter((e) => e.date >= start && e.date <= k.bis);
    const drin = inDerZeit.filter(zaehltZumUmfang);
    // Dieselbe Rechnung wie im Chat und auf der Analyse-Seite. Fehlt sie, steht der Text ohne Zahlen.
    const [ziellage, rows] = await Promise.all([ladeZiellageStill(userId), getPlannedWorkouts(userId)]);
    const zeilen = rows.map(alsZeile);
    const montag = wochenMontag(a.heute);
    const text = zusammenfassungText({
      ...(ziellage ? zielteile(ziellage) : { standort: "", abstand: "", stufen: "" }),
      einheiten: drin.length,
      minutenProWoche: drin.length > 0 ? drin.reduce((s, e) => s + e.durationMin, 0) / 2 : null,
      pistentage: inDerZeit.filter(istPistentag).length,
      golfrunden: inDerZeit.filter(istGolf).length,
      tests: zielSportarten(a.profil).map((sport) => ({
        sport,
        stand: testVorhanden(a.profil.performanceSettings, sport) || zeilen.some((z) => istKalibrierTest(z, sport) && z.date <= a.heute && (z.outcome === "erledigt" || a.einheiten.some((e) => e.date === z.date && sportFamilie(e.type, e.title) === sport))) ? ("gemacht" as const) : ("offen" as const),
      })),
      wochen: a.ausblick.map((w) => ({ montag: shiftIsoDate(montag, 7 * w.weekOffset), label: w.label })),
    });
    // Dynamisch: athletenMeldung zieht telegram und chatbot nach (Importkreis).
    const { meldeAthleten } = await import("./athletenMeldung");
    const r = await meldeAthleten(userId, { ...KALIBRIERUNG_ENDE, text });
    if (r.status !== "fehler") await aendereAufnahme(userId, (e) => ({ ...e, kalibrierung: { ...e.kalibrierung, zusammenfassungAm: a.heute } }));
    return `Kalibrierphase: Zusammenfassung (${r.status})`;
  } catch (err) {
    console.error(`Kalibrierphase ${userId}:`, err);
    return null;
  }
}
