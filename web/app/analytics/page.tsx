/**
 * /analytics — die Tiefe hinter dem Dashboard, in derselben Sprache.
 *
 * Aufbau von oben nach unten: erst die Zahlen von heute (Kennzahlen, drei
 * Urteile, Zonen), dann die Trainingslast ueber den Zeitraum, dann Fitness
 * und Last (Woche, Konsistenz, Volumen, Sport, Zonen), Leistung (Tempo,
 * Oekonomie, Watt), Erholung (HRV, Schlaf, Ruhepuls, Bereitschaft der Uhr),
 * Koerper und Ernaehrung, Garmins Kennzahlen, die Einheiten.
 *
 * Jedes Bild ist handgezeichnetes SVG in den Tokens der Seite, mit einer
 * Erklaerungszeile fuer den Tag unter dem Zeiger und einer versteckten
 * Tabelle fuer Vorleser — keine Diagramm-Bibliothek, keine Karten, keine
 * Farben ohne Bedeutung. Gerechnet wird NICHTS hier neu: alle Zahlen kommen
 * aus denselben Funktionen wie im Coach-Kontext und auf dem Dashboard.
 */

import Link from "next/link";
import { requireExistingUser } from "@/lib/auth";
import {
  getActivities,
  getActivitySources,
  getAthleteProfile,
  getConnectionOhneToken,
  getGarminPrognosen,
  getGarminSnapshots,
  getHealthMetricSources,
  getHealthMetrics,
  getLatestGarminSnapshot,
  getPrimaryActivitySource,
  getPrimaryHealthSource,
  getRaces,
} from "@/lib/repo";
import { sichtbareSchwellen } from "@/lib/thresholds";
import {
  activityLoad,
  classifySport,
  computeAcwr,
  computeInjuryRisk,
  computeLoadSeries,
  computeMonotonyStrain,
  computeRampRate,
  LAST_ZEILEN,
  lastZeilenWarnung,
} from "@/lib/trainingLoad";
import { computeTrainingReadiness, type ReadinessDay } from "@/lib/analyticsReadiness";
import { computeMonthlyVolume, computeWeeklyVolume, groupLikelyDuplicateActivities, mergeDuplicateActivities } from "@/lib/analyticsShaping";
import { efReihe, efTrend, vo2VsEfDivergenz } from "@/lib/execution";
import { disziplinDerEinheit, disziplinNamen, disziplinReihenfolge, hauptSportBucket, laufRadFolge, nurSportart, type Disziplin } from "@/lib/sportreihe";
import { paceBereiche, paceZonenGrenzen, paceZonenZeit } from "@/lib/paceZonen";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import { schritteHeute, vo2maxAusMetrics } from "@/lib/geraeteWerte";
import { KOERPERKOMPOSITION_HINWEIS, koerperkompositionAusgeblendet } from "@/lib/koerperkomposition";
import type { GarminSnapshot } from "@/lib/garminMetrics";
import type { GarminZonenMinuten } from "@/db/schema";
import { leseSchlafDetail } from "@/lib/garminSleep";
import { getNutritionSummary } from "@/lib/nutritionStore";
import { shiftIsoDate, todayIsoZurich } from "@/lib/time";
import { dauerText } from "@/lib/zeitformat";
import { raceStatus, sportLabel, taperAnkerRennen } from "@/lib/framework";
import { urteileUeberlastung } from "@/lib/overload";
import { bestimmeTrainingsstatus } from "@/lib/trainingsstatus";
import { statusText } from "@/lib/garminStatus";
import { bauePrognoseVerlauf, lesePrognoseVerlaufStand, PROGNOSE_MAX_TAGE, prognoseKennzahlen, prognoseLeerGrund } from "@/lib/prognoseVerlauf";
import { datumPunkt, formatWert, glaetten, trend } from "@/lib/svgChart";

import GarminPanel from "@/components/GarminPanel";
import PerformanceThresholdsForm from "@/components/analytics/PerformanceThresholdsForm";
import ActivityLogPanel from "@/components/analytics/ActivityLogPanel";
import { Abschnitt, Kapitel, Kennzahlen, Legende, type Farbe, type Kennzahl } from "@/components/analytics/klartext/Rahmen";
import Zeitreihe from "@/components/analytics/klartext/Zeitreihe";
import Reiter from "@/components/analytics/klartext/Reiter";
import Heute from "@/components/analytics/klartext/Heute";
import ZonenHeute, { hfZonen } from "@/components/analytics/klartext/ZonenHeute";
import Wochenbalken, { type BalkenGruppe } from "@/components/analytics/klartext/Wochenbalken";
import Zonenverteilung, { type ZonenGruppe } from "@/components/analytics/klartext/Zonenverteilung";
import Streu from "@/components/analytics/klartext/Streu";
import Leistungsprofil, { LeistungsZonen } from "@/components/analytics/klartext/Leistungsprofil";
import Ernaehrung from "@/components/analytics/klartext/Ernaehrung";
import PrognoseVerlauf from "@/components/analytics/klartext/PrognoseVerlauf";
import { ladeEigenePrognose } from "@/lib/eigenePrognoseLaden";
import { eigenePrognoseGrundlage } from "@/lib/eigenePrognose";

export const metadata = { title: "Analyse" };

const ZEITRAEUME = [
  { wochen: 4, label: "4 Wochen" },
  { wochen: 12, label: "12 Wochen" },
  { wochen: 26, label: "6 Monate" },
  { wochen: 52, label: "1 Jahr" },
] as const;

// Farben der Wochenbalken nach Rang — EINE Akzentfarbe in Stufen wie bisher:
// die eigene Sportart in Signalrot, die zweite und dritte heller, alles
// danach grau. "Anderes" bleibt das hellste Grau.
const SEGMENT_FARBE: readonly Farbe[] = ["brand", "brandLeicht", "brandBlass", "muted"];

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ wochen?: string }> }) {
  const user = await requireExistingUser();
  const sp = await searchParams;
  const wochen = ZEITRAEUME.some((z) => z.wochen === Number(sp.wochen)) ? Number(sp.wochen) : 12;
  const fensterTage = wochen * 7;
  const todayIso = todayIsoZurich();
  const fensterStart = shiftIsoDate(todayIso, -(fensterTage - 1));

  const [profile, activitySources, healthSources, races] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivitySources(user.sub),
    getHealthMetricSources(user.sub),
    getRaces(user.sub),
  ]);
  const [primaryActivitySource, primaryHealthSource] = await Promise.all([
    getPrimaryActivitySource(user.sub, profile.sourcePriority),
    getPrimaryHealthSource(user.sub, profile.sourcePriority),
  ]);
  const [healthDays, allActivities, nutrition, garminRow, garminVerlauf, prognoseZeilen, garminVerbindung, eigene] = await Promise.all([
    // Ohne feste Quelle: dieselbe feldweise Ergaenzung wie auf dem Dashboard.
    // Mindestens 120 Tage, damit die Normen (60 Tage) auch am Fensteranfang
    // eine Grundlage haben.
    getHealthMetrics(user.sub, Math.max(120, fensterTage + 60), undefined, profile.sourcePriority),
    getActivities(user.sub, LAST_ZEILEN),
    getNutritionSummary(user.sub),
    getLatestGarminSnapshot(user.sub),
    getGarminSnapshots(user.sub, Math.max(60, fensterTage), todayIso),
    // Wettkampfprognose: nur Datum und vier Zeiten, immer fuer das laengste
    // Fenster der Ansicht (die kuerzeren sind Ausschnitte im Browser) —
    // unabhaengig vom Zeitraum-Schalter der Seite.
    getGarminPrognosen(user.sub, shiftIsoDate(todayIso, -(PROGNOSE_MAX_TAGE - 1))),
    // Fuer den Grund, wenn die Ansicht leer bleibt: ist Garmin ueberhaupt
    // verbunden, und was hat das Nachladen ergeben (connections.meta)?
    getConnectionOhneToken(user.sub, "garmin"),
    // Die eigene Prognose samt Verlauf — derselbe Lader wie im Coach-Kontext
    // (lib/eigenePrognoseLaden.ts), damit beide fuer heute dieselbe Zahl sehen.
    ladeEigenePrognose(user.sub, { heute: todayIso, geburtsjahr: profile.birthYear ?? null, verlaufTage: PROGNOSE_MAX_TAGE }),
  ]);
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;
  // RF-12: Gewicht ausblenden, solange ein Energie-Verdacht nicht aerztlich
  // geklaert ist. Der Marker kommt aus dem proaktiven Lauf (lib/koerperkomposition.ts);
  // die Seite rechnet kein eigenes Urteil — das waere eine zweite Aufloesung.
  const koerperAus = koerperkompositionAusgeblendet({
    sex: profile.sex,
    redsVerdachtSeit: profile.redsVerdachtSeit,
    koerperkompositionGeklaertAm: profile.koerperkompositionGeklaertAm,
  });
  const activities = mergeDuplicateActivities(allActivities, profile.sourcePriority);
  const schwellen = sichtbareSchwellen(profile.performanceSettings);
  lastZeilenWarnung(allActivities.length, "/analytics");
  // Welche Daten zuerst kommen — EINE Regel fuer die ganze Seite, dieselbe wie
  // im Coach (lib/sportreihe.ts). Fuer einen Radfahrer Rad vor Laufen, fuer
  // Motocross Athletik und Motos, fuer Langlauf die Langlauf-Einheiten.
  const reihenfolge = disziplinReihenfolge(profile.sport, { zweitsportarten: profile.secondarySports, einheiten: activities, heute: todayIso });
  const radZuerst = laufRadFolge(reihenfolge)[0] === "ride";
  const NAME = disziplinNamen(profile.sport, profile.secondarySports);

  // ── Trainingslast ────────────────────────────────────────────────────────
  const dailyLoadByDate = new Map<string, number>();
  for (const a of activities) dailyLoadByDate.set(a.date, (dailyLoadByDate.get(a.date) ?? 0) + activityLoad(a, schwellen));
  const loadSeries = computeLoadSeries(dailyLoadByDate, fensterStart, todayIso, "voll");
  const heuteLast = loadSeries[loadSeries.length - 1] ?? null;
  const acwr = computeAcwr(dailyLoadByDate, todayIso);
  const rampRate = computeRampRate(loadSeries);
  const injuryRisk = computeInjuryRisk(acwr, rampRate);
  const { monotony, strain } = computeMonotonyStrain(dailyLoadByDate, todayIso);

  const readinessDays: ReadinessDay[] = healthDays.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, sleepHours: h.sleepHours }));
  const readiness = computeTrainingReadiness(readinessDays);
  const garminReadiness =
    garmin && garmin.date === todayIso && garmin.readinessScore != null
      ? { score: garmin.readinessScore, level: garmin.readinessLevel, recoveryTimeHours: garmin.recoveryTimeHours }
      : null;

  const imFenster = activities.filter((a) => a.date >= fensterStart);
  const letzte7 = activities.filter((a) => a.date > shiftIsoDate(todayIso, -7));
  const eimer = (t: string) => {
    const b = classifySport(t);
    return b === "ride" || b === "run" ? b : "other";
  };
  // Sport-Anteil der letzten 7 Tage: jede Disziplin ein Teil, die eigene
  // zuerst; was keine hat (Wandern, Gehen), als "Anderes" am Ende. Vorher nur
  // Rad gegen Laufen — die Motos eines MX-Fahrers kamen gar nicht vor.
  const minutenJe = new Map<Disziplin | "andere", number>();
  for (const a of letzte7) {
    const d = disziplinDerEinheit(a) ?? "andere";
    minutenJe.set(d, (minutenJe.get(d) ?? 0) + a.durationMin);
  }
  const sportSplit = anteileInProzent(
    [...reihenfolge, "andere" as const]
      .filter((d) => (minutenJe.get(d) ?? 0) > 0)
      // rang: Platz in der ganzen Folge (die eigene Sportart 0), "Anderes" -1 — die Farbe haengt daran.
      .map((d) => ({ name: d === "andere" ? "Anderes" : NAME[d], minuten: minutenJe.get(d) ?? 0, rang: d === "andere" ? -1 : reihenfolge.indexOf(d) })),
  );

  // Dieselbe Ueberlastungs-Rechnung und derselbe Status wie auf dem
  // Dashboard — zwei Seiten, ein Urteil.
  const ueberlastung = urteileUeberlastung({
    activities: activities.map((a) => ({ date: a.date, type: a.type, durationMin: a.durationMin, avgHr: a.avgHr ?? null, rpe: a.rpe ?? null, title: a.title })),
    healthDays,
    performanceSettings: profile.performanceSettings,
    today: todayIso,
    sex: profile.sex,
  });
  const anker = taperAnkerRennen(races, profile.level, todayIso);
  const taper = anker ? raceStatus(anker, profile.level, todayIso).taper.phase !== "keiner" : false;
  const status = bestimmeTrainingsstatus({
    serie: loadSeries.map((d) => ({ date: d.date, ctl: d.ctl, tsb: d.tsb })),
    heute: todayIso,
    ersteAktivitaet: activities.length ? activities[activities.length - 1].date : null,
    letzteAktivitaet: activities[0]?.date ?? null,
    ueberlastung: ueberlastung.level,
    taper,
  });

  // ── Kennzahlen ───────────────────────────────────────────────────────────
  const tsb = heuteLast?.tsb ?? null;
  const formWort =
    tsb == null ? null : tsb >= 15 ? "sehr frisch" : tsb >= 5 ? "frisch" : tsb >= -20 ? "im Aufbau normal" : tsb >= -30 ? "deutlich belastet" : "stark ermüdet";
  const formTon = tsb == null ? null : tsb >= 5 ? "gut" : tsb >= -20 ? null : tsb >= -30 ? "warn" : "schlecht";
  const woche7Min = letzte7.reduce((s, a) => s + a.durationMin, 0);
  const gewichtZeile = healthDays.find((h) => h.weightKg != null) ?? null;
  // Koerperfett aus der neuesten Zeile, die eines traegt (Waage ueber Apple Health).
  const fettZeile = healthDays.find((h) => h.bodyFatPct != null) ?? null;
  const kennzahlen: Kennzahl[] = [
    { label: "Fitness", info: ERKLAERUNG.fitness({ schwellen, radZuerst }), wert: heuteLast ? heuteLast.ctl.toFixed(0) : null, einheit: "CTL", notiz: "42-Tage-Last", leerGrund: "noch keine Einheit" },
    { label: "Ermüdung", info: ERKLAERUNG.ermuedung(), wert: heuteLast ? heuteLast.atl.toFixed(0) : null, einheit: "ATL", notiz: "7-Tage-Last", leerGrund: "noch keine Einheit" },
    { label: "Form", info: ERKLAERUNG.form(), wert: tsb != null ? (tsb > 0 ? `+${tsb.toFixed(0)}` : tsb.toFixed(0)) : null, einheit: "TSB", ton: formTon, notiz: formWort, leerGrund: "noch keine Einheit" },
    status.key === "zu-wenig-daten"
      ? { label: "Trainingsstatus", wert: null, leerGrund: status.grund, notiz: garmin?.trainingStatus ? `Garmin: ${statusText(garmin.trainingStatus).text}` : null }
      : { label: "Trainingsstatus", info: ERKLAERUNG.trainingsstatus(), wert: status.text, art: "wort", ton: status.ton === "neutral" ? null : status.ton, notiz: [status.kurz, garmin?.trainingStatus ? `Garmin: ${statusText(garmin.trainingStatus).text}` : null].filter(Boolean).join(" · ") },
    // Als Std/Min statt "5.3 h": eine Dezimalstunde rechnet niemand im Kopf um.
    { label: "Volumen, 7 Tage", info: ERKLAERUNG.volumen7(), wert: dauerText(woche7Min), art: "wort", notiz: `${letzte7.length} ${letzte7.length === 1 ? "Einheit" : "Einheiten"}` },
    koerperAus
      ? { label: "Gewicht", wert: null, einheit: "kg", leerGrund: "ausgeblendet", notiz: "bis zur ärztlichen Klärung" }
      : {
          label: "Gewicht",
          wert: gewichtZeile?.weightKg != null ? gewichtZeile.weightKg.toFixed(1) : null,
          einheit: "kg",
          leerGrund: "kein Wert",
          notiz: gewichtZeile
            ? [
                `${gewichtZeile.herkunft?.weightKg?.quelle ?? gewichtZeile.source} · ${gewichtZeile.date === todayIso ? "heute" : datumPunkt(gewichtZeile.date)}`,
                fettZeile?.bodyFatPct != null ? `Körperfett ${fettZeile.bodyFatPct.toFixed(1)} %` : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : "Waage, Apple Health oder dem Coach sagen",
        },
  ];

  // ── Trainingslast-Verlauf ────────────────────────────────────────────────
  const lastTage = loadSeries.map((d) => d.date);
  const lastDetail = loadSeries.map(
    (d) => `Fitness ${d.ctl.toFixed(1)} · Ermüdung ${d.atl.toFixed(1)} · Form ${d.tsb > 0 ? "+" : ""}${d.tsb.toFixed(1)}${d.load > 0 ? ` · Tageslast ${Math.round(d.load)}` : " · Ruhetag"}`,
  );

  // ── Woche fuer Woche ─────────────────────────────────────────────────────
  // Im Jahresfenster Monate statt Wochen: 52 Balken sind auf dem Telefon
  // nicht lesbar, und ein Deckel bei 26 machte "1 Jahr" und "6 Monate"
  // ununterscheidbar (gemeldet am 20.09.2026).
  const proMonat = wochen === 52;
  // Konsistenz als eine Zahl in der Kopfzeile: Tage mit Training im Fenster.
  // Das Tagesraster unter den Balken war dem Nutzer zu unuebersichtlich.
  const trainingsTage = new Set(imFenster.map((a) => a.date)).size;
  const volumen = proMonat ? computeMonthlyVolume(imFenster, todayIso, 12) : computeWeeklyVolume(imFenster, todayIso, wochen);
  const balkenMeta = proMonat ? "12 Monate" : `${wochen} Wochen`;
  // Ein Teil je Disziplin, die im Fenster vorkommt — die eigene Sportart
  // zuerst (unten im Stapel) und in Signalrot, jede weitere in der Folge des
  // Profils; "Anderes" (Wandern, Gehen …) grau obenauf. Vorher fest Rad in
  // Signalrot, Laufen blass, alles andere grau — auch fuer Laeufer, und die
  // Motos, Matches und Langlauf-Einheiten verschwanden im grauen Rest.
  const imVolumen = [...reihenfolge, "andere" as const].filter((d) => volumen.some((w) => (w.jeDisziplin[d]?.einheiten ?? 0) > 0));
  const gruppen = (mass: "stunden" | "km" | "einheiten"): BalkenGruppe[] =>
    volumen.map((w) => ({
      label: proMonat ? w.label : `Woche ab ${datumPunkt(w.weekStart)}`,
      kurz: proMonat ? w.label.slice(0, 3) : datumPunkt(w.weekStart),
      // Die Farbe nach dem Rang in der GANZEN Folge, nicht unter den
      // vorhandenen: fehlt die eigene Sportart im Fenster, wird keine fremde
      // Signalrot (gleich wie die Farben auf dem Dashboard).
      segmente: imVolumen.map((d) => ({
        name: d === "andere" ? "Anderes" : NAME[d],
        wert: w.jeDisziplin[d]?.[mass] ?? 0,
        farbe: d === "andere" ? ("tick" as const) : SEGMENT_FARBE[Math.min(reihenfolge.indexOf(d), SEGMENT_FARBE.length - 1)],
      })),
    }));

  // ── Zonenverteilung ──────────────────────────────────────────────────────
  // Nach "Alle Einheiten" die Sportarten in der Folge des Profils (vorher fest
  // Rad, Laufen). Langlauf als eigene Gruppe, ohne eigene Grenzen — fuer Ski
  // gibt es keinen Schwellenpuls; leere Gruppen blendet die Anzeige aus.
  const zonenArten = ["alle" as const, ...reihenfolge.filter((d): d is "lauf" | "rad" | "ski" => d === "lauf" || d === "rad" || d === "ski")];
  const zonenGruppen: ZonenGruppe[] = zonenArten.map((art) => {
    const minuten = [0, 0, 0, 0, 0];
    let gemessen = 0;
    let geschaetzt = 0;
    const lthr = art === "lauf" ? schwellen?.lthrRun : art === "rad" ? schwellen?.lthrRide : null;
    const eigene = art === "lauf" ? schwellen?.customZones?.run : art === "rad" ? schwellen?.customZones?.ride : undefined;
    for (const a of imFenster) {
      const sport = eimer(a.type);
      if (art !== "alle" && disziplinDerEinheit(a) !== art) continue;
      const detail = a.garminDetail as { zonenMinuten?: GarminZonenMinuten[] } | null | undefined;
      const z = detail?.zonenMinuten?.filter((m) => m.einheit !== "watt");
      if (z && z.length) {
        gemessen++;
        for (const m of z) if (m.zone >= 1 && m.zone <= 5) minuten[m.zone - 1] += m.minuten;
        continue;
      }
      // Ohne Zonen der Uhr: die ganze Einheit in die Zone ihres Ø-Pulses —
      // grob, aber ehrlich als Schaetzung gezaehlt.
      const s = sport === "ride" ? schwellen?.lthrRide : schwellen?.lthrRun;
      const e = sport === "ride" ? schwellen?.customZones?.ride : schwellen?.customZones?.run;
      const zonen = hfZonen(s, e);
      if (a.avgHr == null || !zonen) continue;
      geschaetzt++;
      const idx = a.avgHr < zonen.z1 ? 0 : a.avgHr < zonen.z2 ? 1 : a.avgHr < zonen.z3 ? 2 : a.avgHr < zonen.z4 ? 3 : 4;
      minuten[idx] += a.durationMin;
    }
    const zonen = art === "alle" || art === "ski" ? null : hfZonen(lthr ?? undefined, eigene);
    return {
      name: art === "alle" ? "Alle Einheiten" : NAME[art],
      minuten: minuten.map((m) => Math.round(m)),
      grenzen: zonen ? [`<${zonen.z1}`, `${zonen.z1}–${zonen.z2}`, `${zonen.z2}–${zonen.z3}`, `${zonen.z3}–${zonen.z4}`, `>${zonen.z4}`] : undefined,
      gemessen,
      geschaetzt,
    };
  });

  // ── Pace-Zonen (Laufen) ──────────────────────────────────────────────────
  // Dieselbe Darstellung wie die Pulszonen, andere Quelle: die Runden der
  // Uhr statt ihrer Zonenminuten (lib/paceZonen.ts sagt, warum und wann
  // stattdessen die Ø-Pace der Einheit zaehlt). Nur Laeufe — die Funktion
  // filtert selbst, damit die Regel an einer Stelle steht.
  const schwellenpace = schwellen?.thresholdPaceMinPerKm ?? null;
  const paceGrenzen = paceZonenGrenzen(schwellenpace);
  const paceZeit = schwellenpace
    ? paceZonenZeit(
        imFenster.map((a) => ({ type: a.type, durationMin: a.durationMin, avgPaceMinPerKm: a.avgPaceMinPerKm, runden: a.garminDetail?.runden ?? null })),
        schwellenpace,
      )
    : null;
  const paceGruppen: ZonenGruppe[] = paceZeit
    ? [{ name: "Laufen", minuten: paceZeit.minuten.map((m) => Math.round(m)), grenzen: paceGrenzen ? paceBereiche(paceGrenzen, "/km") : undefined, gemessen: paceZeit.gemessen, geschaetzt: paceZeit.geschaetzt }]
    : [];

  // ── Leistungszonen auf dem Rad (Coggan, aus den Watt-Zonenminuten der Uhr) ─
  const wattZonen = [0, 0, 0, 0, 0, 0, 0];
  let wattZonenFahrten = 0;
  for (const a of imFenster) {
    if (eimer(a.type) !== "ride") continue;
    const detail = a.garminDetail as { zonenMinuten?: GarminZonenMinuten[] } | null | undefined;
    const z = detail?.zonenMinuten?.filter((m) => m.einheit === "watt");
    if (!z || z.length === 0) continue;
    wattZonenFahrten++;
    for (const m of z) if (m.zone >= 1 && m.zone <= 7) wattZonen[m.zone - 1] += m.minuten;
  }
  const mitLeistungsReiter = radZuerst || wattZonen.some((m) => m > 0);

  // ── Tempo und Oekonomie ──────────────────────────────────────────────────
  // Jeder Punkt ist eine Einheit — mit ihrem Namen in der Erklaerungszeile,
  // damit ein Ausreisser zuzuordnen ist ("das war der Longrun").
  // Je Disziplin eine Reihe: Laufen als Pace, Rad und Langlauf als
  // Geschwindigkeit. Die Reiter stehen in der Folge des Profils (vorher fest
  // "Laufen, Rad"), Langlauf nur fuer wen er zur Sportart gehoert oder im
  // Fenster vorkommt.
  type TempoArt = "lauf" | "rad" | "ski";
  const mitTempo = (a: (typeof imFenster)[number], d: TempoArt) => disziplinDerEinheit(a) === d && a.avgPaceMinPerKm != null && a.avgPaceMinPerKm > 0;
  const tempoWert = (d: TempoArt, paceMinPerKm: number) => (d === "lauf" ? paceMinPerKm : Math.round((60 / paceMinPerKm) * 10) / 10);
  const tempoReihe = (sport: TempoArt) => {
    const punkte = imFenster
      .filter((a) => mitTempo(a, sport))
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));
    const werte = punkte.map((p) => tempoWert(sport, p.avgPaceMinPerKm as number));
    const glatt = glaetten(werte, 5);
    const fmt = (v: number | null) => (sport === "lauf" ? `${formatWert(v, "pace")} min/km` : `${formatWert(v, "eine")} km/h`);
    return {
      tage: punkte.map((p) => p.date),
      werte,
      glatt,
      detail: punkte.map((p, i) => `${p.title} · ${fmt(werte[i])}${p.avgHr != null ? ` bei ${p.avgHr} bpm` : ""} · Trend ${fmt(glatt[i])}`),
    };
  };
  const streu = (sport: TempoArt) =>
    imFenster
      .filter((a) => mitTempo(a, sport) && a.avgHr != null)
      .map((a) => ({ date: a.date, titel: a.title, x: a.avgHr as number, y: tempoWert(sport, a.avgPaceMinPerKm as number) }));
  const skiGehoertDazu = profile.sport === "ski" || (profile.secondarySports ?? []).includes("ski") || imFenster.some((a) => mitTempo(a, "ski"));
  const tempoArten = reihenfolge.filter((d): d is TempoArt => d === "lauf" || d === "rad" || (d === "ski" && skiGehoertDazu));
  const TEMPO_TEXT: Record<TempoArt, { name: string; reihe: string; einheit: string; leer: string; streu: string }> = {
    lauf: { name: "Pace", reihe: "Ø Pace je Lauf", einheit: "min/km", leer: "Noch keine Läufe mit Tempo in diesem Zeitraum.", streu: "Pace gegen Puls je Lauf" },
    rad: { name: "Geschwindigkeit", reihe: "Ø Geschwindigkeit je Fahrt", einheit: "km/h", leer: "Noch keine Fahrten mit Tempo in diesem Zeitraum.", streu: "Geschwindigkeit gegen Puls je Fahrt" },
    ski: { name: "Geschwindigkeit", reihe: `Ø Geschwindigkeit je ${NAME.ski}-Einheit`, einheit: "km/h", leer: `Noch keine ${NAME.ski}-Einheit mit Tempo in diesem Zeitraum.`, streu: `Geschwindigkeit gegen Puls je ${NAME.ski}-Einheit` },
  };

  // Der Oekonomie-Trend nimmt die Reihe der Hauptsportart (bei Fitness ohne
  // Zweitsportart die Mehrheit), und die VO2max daneben folgt der Reihe, die
  // der Trend TATSAECHLICH genommen hat — vorher stand bei einem Radfahrer
  // ohne brauchbare Fahrten die Rad-VO2max neben einem Lauf-Trend.
  // Nur Tempo-Basis (die Geraete-VO2max ist eine Lauf- bzw. Radgroesse ohne
  // Watt), und dieselbe Reihe wie im Coach, samt Gelaende-Grenze (R-80).
  const oekonomie = efTrend(efReihe(activities, schwellen, { ohneWatt: true }), hauptSportBucket(profile.sport, profile.secondarySports));
  const vo2Rad = oekonomie?.sport === "ride";
  const vo2Reihe =
    oekonomie?.sport === "ride" || oekonomie?.sport === "run"
      ? garminVerlauf.map((r) => (vo2Rad ? (r.payload as GarminSnapshot | null)?.vo2maxCycling : (r.payload as GarminSnapshot | null)?.vo2maxRunning))
      : [];
  const vo2Pruefhinweis = vo2VsEfDivergenz(vo2Reihe, oekonomie, vo2Rad ? "Rad" : "Laufen");

  // ── Erholung ─────────────────────────────────────────────────────────────
  const gesundheit = healthDays.filter((h) => h.date >= fensterStart).slice().reverse();
  const gTage = gesundheit.map((h) => h.date);
  const hrv = gesundheit.map((h) => h.hrv);
  const schlaf = gesundheit.map((h) => h.sleepHours);
  const ruhepuls = gesundheit.map((h) => h.restingHr);
  const erholungDetail = gesundheit.map((h) => {
    const d = leseSchlafDetail(h.sleepDetail ?? null);
    const phasen = d && (d.tiefMin || d.remMin) ? ` (Tief ${d.tiefMin ?? 0}, REM ${d.remMin ?? 0}, Leicht ${d.leichtMin ?? 0} Min)` : "";
    return [
      h.hrv != null ? `HRV ${h.hrv} ms` : null,
      h.sleepHours != null ? `Schlaf ${formatWert(h.sleepHours, "eine")} h${phasen}` : null,
      h.restingHr != null ? `Ruhepuls ${h.restingHr} bpm${h.herkunft?.restingHr?.unterdrueckt ? " (andere Messung)" : ""}` : null,
      h.bodyBattery != null ? `Body Battery ${h.bodyBattery}` : null,
    ]
      .filter(Boolean)
      .join(" · ") || "kein Wert";
  });
  // Die Nacht nach Phasen in Stunden, gestapelt gezeichnet — Naechte ohne
  // Phasen (aeltere Zeilen, Geraete ohne Phasen) als ein Balken derselben
  // Stapelgruppe, damit die Reihe nicht reisst.
  const phasen: Record<"tief" | "rem" | "leicht" | "wach" | "ohne", (number | null)[]> = { tief: [], rem: [], leicht: [], wach: [], ohne: [] };
  for (const h of gesundheit) {
    const d = leseSchlafDetail(h.sleepDetail ?? null);
    const hat = Boolean(d && (d.tiefMin != null || d.remMin != null || d.leichtMin != null));
    const std = (m: number | null | undefined) => (m != null ? Math.round((m / 60) * 100) / 100 : 0);
    phasen.tief.push(hat ? std(d?.tiefMin) : null);
    phasen.rem.push(hat ? std(d?.remMin) : null);
    phasen.leicht.push(hat ? std(d?.leichtMin) : null);
    phasen.wach.push(hat ? std(d?.wachMin) : null);
    phasen.ohne.push(hat ? null : h.sleepHours);
  }
  const feldQuellen = (feld: "hrv" | "sleepHours" | "restingHr") => [
    ...new Set(gesundheit.map((h) => h.herkunft?.[feld]).filter((q) => q != null && !q.unterdrueckt).map((q) => q!.quelle)),
  ];
  const quellenText = (feld: "hrv" | "sleepHours" | "restingHr") => {
    const q = feldQuellen(feld);
    return q.length ? `von ${q.join(" und ")}` : "";
  };

  const garminReadinessByDate = new Map<string, number>();
  for (const r of garminVerlauf) {
    const s = (r.payload as GarminSnapshot | null)?.readinessScore;
    if (s != null) garminReadinessByDate.set(r.date, s);
  }
  const bereitschaftTage: string[] = [];
  for (let d = fensterStart; d <= todayIso; d = shiftIsoDate(d, 1)) bereitschaftTage.push(d);
  const uhrBereitschaft = bereitschaftTage.map((d) => garminReadinessByDate.get(d) ?? null);
  const eigeneByDate = new Map<string, number>();
  healthDays.forEach((_, i) => {
    const r = computeTrainingReadiness(readinessDays.slice(i));
    if (r.asOfDate) eigeneByDate.set(healthDays[i].date, r.score);
  });
  const eigeneBereitschaft = bereitschaftTage.map((d) => eigeneByDate.get(d) ?? null);
  const hatUhrBereitschaft = uhrBereitschaft.some((v) => v != null);
  const bereitschaftDetail = bereitschaftTage.map((d, i) =>
    [uhrBereitschaft[i] != null ? `Uhr ${uhrBereitschaft[i]} von 100` : null, eigeneBereitschaft[i] != null ? `Abweichung von der Norm ${eigeneBereitschaft[i]}` : null].filter(Boolean).join(" · ") || "kein Wert",
  );

  // ── Gewicht ──────────────────────────────────────────────────────────────
  // Mindestens 90 Tage, auch im 4-Wochen-Fenster: unter drei Monaten hat eine
  // Gewichtstrendlinie keine Aussage. Was tatsaechlich gezeigt wird, steht seit
  // dem 20.09.2026 in der Kopfzeile — vorher sah es aus, als ignoriere der
  // Abschnitt den Schalter.
  const gewichtTage = Math.max(fensterTage, 90);
  const gewichtSpanneText = gewichtTage > fensterTage ? `letzte ${gewichtTage} Tage (Mindestspanne für den Trend)` : `letzte ${gewichtTage} Tage`;
  const gewichte = healthDays.filter((h) => h.weightKg != null && h.date >= shiftIsoDate(todayIso, -gewichtTage)).slice().reverse();
  const gewichtWerte = gewichte.map((h) => h.weightKg as number);
  const gewichtTrend = trend(gewichtWerte, 0.3);
  const gewichtQuellen = [...new Set(gewichte.map((h) => h.herkunft?.weightKg?.quelle ?? h.source))];

  // ── Wettkampfprognose ────────────────────────────────────────────────────
  // Zwei Rechnungen, NIE gemeinsam in einem Bild: unsere eigene aus den
  // Laeufen (lib/eigenePrognose.ts) und Garmins, wenn die Uhr eine liefert.
  // Umgeschaltet wird per Reiter (Entscheidung vom 23.09.2026; bis dahin
  // stand hier nur Garmin).
  const zellenAus = (zeilen: typeof prognoseZeilen): Kennzahl[] =>
    prognoseKennzahlen(zeilen, todayIso).map((k) => ({ label: k.label, wert: k.wert, notiz: k.notiz, ton: k.ton, leerGrund: "keine Prognose" }));
  const prognose = bauePrognoseVerlauf(prognoseZeilen, todayIso);
  const prognoseZellen = zellenAus(prognoseZeilen);
  const eigeneVerlauf = bauePrognoseVerlauf(eigene.verlauf, todayIso);
  const eigeneZellen = zellenAus(eigene.verlauf);
  const eigeneGrundlage = eigene.lage.ok ? eigenePrognoseGrundlage(eigene.lage.prognose) : [];
  const prognoseGrund = prognose.hatWerte
    ? null
    : prognoseLeerGrund({
        garminVerbunden: Boolean(garminVerbindung),
        stand: lesePrognoseVerlaufStand((garminVerbindung?.meta as Record<string, unknown> | null) ?? null),
        // Damit "geprueft am" den Kalendertag des Athleten nennt, nicht den in UTC.
        zone: profile.timezone,
      });

  const nutritionTage = nutrition.days.map((d) => ({ date: d.date, ...d.totals, quellen: [...new Set(d.eintraege.map((e) => e.quelle))] }));
  const ziel = nutrition.todayTarget ?? (nutrition.baseTargets?.calories != null ? { calories: nutrition.baseTargets.calories, carbs: nutrition.baseTargets.carbs ?? 0, protein: nutrition.baseTargets.protein ?? 0, fat: nutrition.baseTargets.fat ?? 0 } : null);

  const duplicateGroups = groupLikelyDuplicateActivities(allActivities).map((g) => {
    if (g.activities.length < 2) return g;
    const z = mergeDuplicateActivities(g.activities, profile.sourcePriority)[0];
    return { ...g, activities: [z, ...g.activities.filter((a) => a.id !== z.id)] };
  });

  const standText = garminRow?.fetchedAt ? `Uhr-Daten ${relativSeit(garminRow.fetchedAt)}` : activities[0] ? `letztes Training ${relativTag(activities[0].date, todayIso)}` : "noch nicht synchronisiert";
  const quellenZeile = [...new Set([...activitySources, ...healthSources])];
  const zeitraumText = wochen === 52 ? "im letzten Jahr" : wochen === 26 ? "in den letzten 6 Monaten" : `in den letzten ${wochen} Wochen`;
  const leerSeite = activities.length === 0 && healthDays.length === 0;

  // Die beiden Abschnitte, deren Reihenfolge von der Sportart abhaengt
  // (lib/sportreihe.ts) — als Konstanten, damit der Inhalt nicht doppelt steht.
  const prognoseAbschnitt = (
    <Abschnitt
      id="prognose-titel"
      titel="Wettkampfprognose im Verlauf"
      info={ERKLAERUNG.wettkampfprognose()}
      meta={prognose.hatWerte ? "unsere Rechnung oder Garmin · Zeitraum wählbar" : "aus deinen Läufen · Zeitraum wählbar"}
      satz="Geschätzte Zeiten für 5 km bis Marathon auf flacher Strecke, Tag für Tag. Die Frage ist nicht der heutige Wert, sondern die Richtung."
    >
      {(() => {
        // Unsere Rechnung: Kennzahlen und Verlauf, sobald es einen Tag
        // mit Prognose gibt; der Grund, wenn es HEUTE keine gibt (auch
        // unter einem aelteren Verlauf — "Stand 12.07." allein erklaert
        // nicht, warum es danach keine mehr gab).
        const unsere = (
          <>
            {eigeneVerlauf.hatWerte ? (
              <>
                {/* Die Kennzahlen nur, wenn es HEUTE eine Prognose gibt: sonst
                    staende hier die letzte gueltige Zahl ("Stand 06.09."),
                    waehrend der Coach "keine eigene Prognose" sagt — zwei
                    Aussagen aus denselben Laeufen. Der aeltere Verlauf bleibt
                    als Bild, der Grund steht darunter. */}
                {eigene.lage.ok ? <Kennzahlen zellen={eigeneZellen} /> : null}
                <div className={eigene.lage.ok ? "mt-5" : ""}>
                  <PrognoseVerlauf tage={eigeneVerlauf.tage} reihen={eigeneVerlauf.reihen} detail={eigeneVerlauf.detail} wer="Unsere Prognose" />
                </div>
              </>
            ) : null}
            {eigene.lage.ok ? (
              <div className="mt-4">
                <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">Worauf die Rechnung beruht</p>
                <ul className="max-w-[80ch] list-disc space-y-1.5 pl-4 text-[13px] leading-snug text-muted marker:text-faint">
                  {eigeneGrundlage.map((satz) => (
                    <li key={satz}>{satz}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className={["rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted", eigeneVerlauf.hatWerte ? "mt-4" : ""].join(" ")}>
                {eigene.lage.grund}
              </p>
            )}
            {!prognose.hatWerte && prognoseGrund ? <p className="mt-3 max-w-[80ch] text-[12px] text-faint">{prognoseGrund}</p> : null}
          </>
        );
        if (!prognose.hatWerte) return unsere;
        const garminAnsicht = (
          <>
            <Kennzahlen zellen={prognoseZellen} />
            <div className="mt-5">
              <PrognoseVerlauf tage={prognose.tage} reihen={prognose.reihen} detail={prognose.detail} wer="Garmins Prognose" />
            </div>
            <p className="mt-2 max-w-[80ch] text-[12px] text-faint">
              Garmin rechnet aus VO2max und Trainingshistorie für eine flache Strecke. Springt der Wert zwischen zwei Ständen, melden meist zwei Geräte verschiedene Zahlen.
            </p>
          </>
        );
        return (
          <Reiter
            label="Herkunft der Prognose"
            reiter={[
              { name: "Unsere Rechnung", inhalt: unsere },
              { name: "Garmin", inhalt: garminAnsicht },
            ]}
          />
        );
      })()}
    </Abschnitt>
  );
  const radLeistungAbschnitt = (
    <Abschnitt id="leistung-titel" titel="Leistung auf dem Rad" meta={zeitraumText}>
      <Leistungsprofil
        ftpWatts={garmin?.ftpWatts ?? schwellen?.ftpWatts ?? null}
        vonGarmin={garmin?.ftpWatts != null}
        gewichtKg={gewichtZeile?.weightKg ?? null}
        heute={todayIso}
        wattZonen={wattZonen}
        wattZonenFahrten={wattZonenFahrten}
        // NUR Rad. Laufwatt (Stryd) liegen in denselben Spalten — ohne
        // diesen Filter standen 64 Laeufe mit 310 W "ueber der FTP".
        einheiten={nurSportart(imFenster, "ride")
          .filter((a) => (a.normalizedWatts ?? a.avgWatts) != null)
          .map((a) => ({
            date: a.date,
            title: a.title,
            watts: (a.normalizedWatts ?? a.avgWatts) as number,
            gemessen: a.deviceWatts !== false,
            durationMin: a.durationMin,
            distanceKm: a.distanceKm ?? null,
            avgHr: a.avgHr ?? null,
          }))}
      />
    </Abschnitt>
  );

  return (
    <div className="mx-auto w-full max-w-[112rem] space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="mb-2 text-[12.5px] text-muted">
            {sportLabel(profile.sport)} · {standText}
          </p>
          <h1 className="font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[40px]">Analyse</h1>
          <p className="mt-2 max-w-[70ch] text-[13.5px] text-muted">
            Oben dein heutiger Stand, ab der Trainingslast die Entwicklung über den Zeitraum, den du dort wählst. Gerechnet aus{" "}
            {quellenZeile.length ? quellenZeile.join(", ") : "deinen Daten"} — dieselben Zahlen, die auch der Coach sieht.
            {activitySources.length > 1 || healthSources.length > 1 ? (
              <>
                {" "}
                Reihenfolge der Quellen: {primaryActivitySource ?? "—"}
                {primaryHealthSource && primaryHealthSource !== primaryActivitySource ? ` / ${primaryHealthSource}` : ""} zuerst,{" "}
                <Link href="/verbindungen" className="text-brand underline underline-offset-2">
                  auf Verbindungen änderbar
                </Link>
                .
              </>
            ) : null}
          </p>
        </div>
      </header>

      {leerSeite ? (
        <p className="rounded-[10px] border border-dashed border-hairline px-4 py-6 text-[13.5px] text-muted">
          Noch keine Trainings- oder Gesundheitsdaten.{" "}
          <Link href="/verbindungen" className="text-brand underline underline-offset-2">
            Gerät verbinden
          </Link>
          , dann füllt sich diese Seite von selbst.
        </p>
      ) : (
        <>
          {/* ── KENNZAHLEN ─────────────────────────────────────────────── */}
          <Abschnitt id="kennzahlen-titel" titel="Wo du heute stehst" meta={`Stand ${datumPunkt(todayIso)}`}>
            <Kennzahlen zellen={kennzahlen} />
          </Abschnitt>

          {/* ── HEUTE ──────────────────────────────────────────────────── */}
          <Abschnitt id="heute-titel" titel="Heute" satz="Drei Urteile aus deinen Daten: wie weit du von deiner eigenen Norm entfernt bist, wie hoch das Verletzungsrisiko aus der Lastkurve ist, und ob die letzte Woche zur Grundlage passt.">
            <Heute readiness={readiness} garminReadiness={garminReadiness} acwr={acwr} injuryRisk={injuryRisk} rampRate={rampRate} monotony={monotony} strain={strain} sportSplit={sportSplit} schwellen={schwellen} radZuerst={radZuerst} />
          </Abschnitt>

          {/* ── SCHWELLEN UND ZONEN ────────────────────────────────────── */}
          {/* Die Schwellenwerte stehen OFFEN ueber den Zonen, die aus ihnen
              folgen — nicht mehr eingeklappt am Ende der Trainingslast
              (gemeldet am 21.09.2026: "die Schwellenwerte sollen ersichtlich
              sein, nicht in einem eingeklappten Untermenue"). Das Formular
              bekommt die ROHEN Einstellungen, damit ein unplausibler Wert
              sichtbar bleibt und korrigiert werden kann; die Zonen darunter
              rechnen mit den geprueften. */}
          <Abschnitt
            id="zonen-titel"
            titel="Schwellen und Zonen"
            satz="Deine Schwellenwerte, und darunter die Zonen, die daraus folgen. Änderst du oben einen Wert, rechnen Zonen, Trainingslast und die Ziele auf der Uhr damit."
          >
            <PerformanceThresholdsForm settings={profile.performanceSettings} radZuerst={radZuerst} />
            <div className="mt-6 border-t border-hairline pt-5">
              <ZonenHeute settings={schwellen} reihenfolge={reihenfolge} />
            </div>
          </Abschnitt>

          {/* ── TRAININGSLAST ──────────────────────────────────────────── */}
          <Abschnitt
            id="last-titel"
            titel="Trainingslast"
            meta={`${lastTage.length} Tage · Tageslast aus Puls und Dauer`}
            satz="Fitness ist die 42-Tage-Last, Ermüdung die 7-Tage-Last, Form die Differenz. Eine negative Form im Aufbau ist normal — entscheidend ist ihre Richtung über einige Tage, und im Taper wird sie zum Steuerwert."
          >
            {/* Hier statt im Kopf: die Auswahl steht dort, wo sie wirkt. Die
                Kennzahlen oben sind Momentaufnahmen von heute und aendern sich
                mit ihr nicht — das sah aus, als taete der Schalter nichts
                (gemeldet am 20.09.2026). Der Anker haelt die Seite beim Klick
                an dieser Stelle, sonst springt sie nach oben. */}
            <nav aria-label="Zeitraum" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-[12px] text-muted">Zeitraum für alles ab hier:</span>
              <span className="inline-flex flex-wrap gap-1 rounded-full border border-hairline p-0.5">
                {ZEITRAEUME.map((z) => (
                  <Link
                    key={z.wochen}
                    href={z.wochen === 12 ? "/analytics#last-titel" : `/analytics?wochen=${z.wochen}#last-titel`}
                    aria-current={z.wochen === wochen ? "page" : undefined}
                    className={["rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150", z.wochen === wochen ? "bg-ink text-[color:var(--background)]" : "text-muted hover:text-ink"].join(" ")}
                  >
                    {z.label}
                  </Link>
                ))}
              </span>
            </nav>
            {/* Die Tageslast als Hintergrund mit eigenem Massstab (untere
                Bildhaelfte), damit die drei Linien die volle Hoehe bekommen —
                auf einer gemeinsamen Achse drueckten 230er-Tage die Linien in
                das untere Drittel. Die Werte stehen an den Linienenden und
                beim Zeiger neben den Markern direkt im Bild. */}
            <Zeitreihe
              tage={lastTage}
              serien={[
                { name: "Tageslast", werte: loadSeries.map((d) => (d.load > 0 ? Math.round(d.load) : null)), art: "balken", farbe: "tick", achse: "eigen", format: "zahl" },
                { name: "Fitness (CTL)", kurz: "Fitness", werte: loadSeries.map((d) => d.ctl), art: "linie", farbe: "brand", glatt: true, format: "eine", einheit: "", endWert: true, markerWert: true },
                { name: "Ermüdung (ATL)", kurz: "Ermüdung", werte: loadSeries.map((d) => d.atl), art: "linie", farbe: "ink", glatt: true, format: "eine", einheit: "", endWert: true, markerWert: true },
                { name: "Form (TSB)", kurz: "Form", werte: loadSeries.map((d) => d.tsb), art: "linie", farbe: "sky", format: "eine", einheit: "", endWert: true, markerWert: true },
              ]}
              links={{ einheit: "Punkte" }}
              linien={[{ wert: 0, farbe: "muted" }]}
              detail={lastDetail}
              beschreibung="Fitness, Ermüdung, Form und Tageslast je Tag"
              hoehe={340}
            />
            <Legende
              eintraege={[
                { farbe: "brand", label: "Fitness (CTL)" },
                { farbe: "ink", label: "Ermüdung (ATL)" },
                { farbe: "sky", label: "Form (TSB)" },
                { farbe: "tick", label: "Tageslast (eigener Massstab, Wert in der Zeile)", art: "balken" },
              ]}
            />
          </Abschnitt>

          {/* ── UMFANG UND ZONEN ───────────────────────────────────────── */}
          {/* Die letzten sieben Tage im Einzelnen stehen auf dem Dashboard —
              hier bewusst nicht noch einmal. */}
          <Kapitel titel="Umfang und Zonen" satz="Wie viel, wie regelmässig, in welcher Sportart und in welcher Zone." />

          <Abschnitt
            id="wochen-titel"
            titel={proMonat ? "Monat für Monat" : "Woche für Woche"}
            meta={`${balkenMeta} · ${trainingsTage} von ${fensterTage} Tagen mit Training`}
            satz={`Das Volumen je ${proMonat ? "Monat" : "Woche"} nach Sportart — als Zeit, Distanz oder Anzahl Einheiten. Ein gleichmässiges Muster ist mehr wert als eine einzelne grosse ${proMonat ? "Phase" : "Woche"}.`}
          >
            <Wochenbalken
              ansichten={[
                { name: "Zeit", einheit: "h", gruppen: gruppen("stunden") },
                { name: "Distanz", einheit: "km", gruppen: gruppen("km") },
                { name: "Einheiten", einheit: "Einheiten", nachkomma: 0, gruppen: gruppen("einheiten") },
              ]}
              beschreibung={proMonat ? "Monatsvolumen je Sportart" : "Wochenvolumen je Sportart"}
            />
          </Abschnitt>

          <Abschnitt
            id="zonenverteilung-titel"
            titel="Zeit in den Zonen"
            meta={zeitraumText}
            satz={
              mitLeistungsReiter
                ? `Wo deine Minuten landen — nach Puls, ${radZuerst ? "nach Leistung oder nach Pace" : "nach Pace oder nach Leistung"}. Die Pulszonen kommen von der Uhr je Einheit, die Pace-Zonen aus ihren Runden, die Leistungszonen aus den Watt-Zonen der Uhr; wo die Uhr weder Puls- noch Pace-Zonen liefert, zählt die ganze Einheit nach ihrem Durchschnitt — als Schätzung gekennzeichnet.`
                : "Wo deine Minuten landen — nach Puls oder nach Pace. Die Pulszonen kommen von der Uhr je Einheit, die Pace-Zonen aus ihren Runden; wo die Uhr keines von beidem liefert, zählt die ganze Einheit nach ihrem Durchschnitt — als Schätzung gekennzeichnet."
            }
          >
            <Zonenverteilung
              gruppen={zonenGruppen}
              radZuerst={radZuerst}
              // Die Watt-Zonen der Uhr als eigene Ansicht — fuer wen Rad zuerst
              // kommt immer (auch leer, dann mit Grund), sonst sobald es sie gibt.
              leistung={
                mitLeistungsReiter
                  ? {
                      inhalt:
                        wattZonen.some((m) => m > 0) ? (
                          <LeistungsZonen wattZonen={wattZonen} wattZonenFahrten={wattZonenFahrten} ftpWatts={garmin?.ftpWatts ?? schwellen?.ftpWatts ?? null} />
                        ) : (
                          <p className="rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">Noch keine Fahrt mit Watt-Zonen der Uhr in diesem Zeitraum — sie kommen mit einem Leistungsmesser.</p>
                        ),
                      hinweis: "Nur Fahrten mit Leistungsmesser, Zonen nach Coggan aus deiner FTP.",
                    }
                  : undefined
              }
              pace={{
                gruppen: paceGruppen,
                // Zwei verschiedene Gruende fuer dasselbe leere Bild — und sie
                // verlangen Verschiedenes vom Athleten.
                leer: schwellenpace ? "Noch kein Lauf mit Tempo in diesem Zeitraum." : "Ohne Schwellenpace gibt es keine Pace-Zonen — oben unter „Schwellen und Zonen“ eintragen, oder sie kommt mit dem nächsten Garmin-Sync.",
                hinweis: "Nur Läufe. Die Pace ist nicht höhenkorrigiert — eine Runde bergauf zählt langsamer, als sie sich angefühlt hat.",
              }}
            />
          </Abschnitt>

          {/* ── LEISTUNG ───────────────────────────────────────────────── */}
          <Kapitel titel="Leistung" satz="Wird es schneller bei gleichem Puls? Das ist die Frage, die diese Bilder beantworten." />

          {/* Untereinander statt nebeneinander — die Bilder brauchen die
              Breite, damit die kleinen Zahlen lesbar sind. */}
          <div className="space-y-8">
            <Abschnitt id="tempo-titel" titel="Tempo-Trend" meta={zeitraumText}>
              <Reiter
                label="Sportart"
                reiter={tempoArten.map((d) => {
                  const r = tempoReihe(d);
                  const t = TEMPO_TEXT[d];
                  const format = d === "lauf" ? ("pace" as const) : ("eine" as const);
                  return {
                    name: NAME[d],
                    inhalt: (
                      <Zeitreihe
                        tage={r.tage}
                        serien={[
                          { name: t.name, werte: r.werte, art: "punkte", farbe: "brand", format, markerWert: true },
                          { name: "Trend", werte: r.glatt, art: "linie", farbe: "brand", glatt: true, format },
                        ]}
                        links={{ format, einheit: t.einheit }}
                        detail={r.detail}
                        beschreibung={t.reihe}
                        hoehe={300}
                        leer={t.leer}
                      />
                    ),
                  };
                })}
              />
              <p className="mt-2 text-[12px] text-faint">Jeder Punkt ist eine Einheit, die Linie ein gleitender Schnitt über fünf. Das Tempo allein sagt wenig — der Puls dazu steht rechts.</p>
            </Abschnitt>
            <Abschnitt id="oekonomie-titel" titel="Aerobe Ökonomie" meta={zeitraumText}>
              <Reiter
                label="Sportart"
                reiter={tempoArten.map((d) => ({
                  name: NAME[d],
                  inhalt:
                    d === "lauf" ? (
                      <Streu punkte={streu(d)} xLabel="Ø Puls" yLabel="Pace" xEinheit="bpm" yEinheit="min/km" xFormat="zahl" yFormat="pace" yUmgekehrt beschreibung={TEMPO_TEXT[d].streu} />
                    ) : (
                      <Streu punkte={streu(d)} xLabel="Ø Puls" yLabel="km/h" xEinheit="bpm" yEinheit="km/h" xFormat="zahl" yFormat="eine" beschreibung={TEMPO_TEXT[d].streu} />
                    ),
                }))}
              />
              <p className="mt-2 text-[12px] text-faint">Wandern die Punkte mit der Zeit nach links oben (schneller bei weniger Puls), wird die Grundlage besser.</p>
              {vo2Pruefhinweis ? <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-400">{vo2Pruefhinweis}</p> : null}
            </Abschnitt>
            {/* Fuer wen Rad zuerst kommt, steht die Leistung auf dem Rad vor der
                Laufprognose (5 km bis Marathon gibt es nur fuers Laufen). */}
            {radZuerst ? (
              <>
                {radLeistungAbschnitt}
                {prognoseAbschnitt}
              </>
            ) : (
              <>
                {prognoseAbschnitt}
                {radLeistungAbschnitt}
              </>
            )}
          </div>

          {/* ── ERHOLUNG ───────────────────────────────────────────────── */}
          <Kapitel titel="Erholung" satz="Die Nacht entscheidet, was der nächste Tag hergibt. Jede Kurve trägt ihre Quelle — bei mehreren Geräten kann sie je Feld eine andere sein." />

          <div className="space-y-8">
            <Abschnitt id="wellness-titel" titel="Nacht für Nacht" meta={zeitraumText}>
              <Reiter
                label="Messwert"
                reiter={[
                  {
                    name: "HRV",
                    hinweis: quellenText("hrv") || undefined,
                    inhalt: (
                      <Zeitreihe
                        tage={gTage}
                        serien={[
                          { name: "HRV", werte: hrv, art: "punkte", farbe: "brand", format: "zahl", markerWert: true },
                          { name: "7-Tage-Schnitt", werte: glaetten(hrv, 7), art: "linie", farbe: "brand", glatt: true, format: "zahl" },
                        ]}
                        links={{ einheit: "ms" }}
                        detail={erholungDetail}
                        beschreibung="HRV je Nacht"
                        hoehe={300}
                        leer="Dein Gerät liefert keine HRV."
                      />
                    ),
                  },
                  {
                    name: "Schlaf",
                    hinweis: quellenText("sleepHours") || undefined,
                    inhalt: (
                      <>
                        <Zeitreihe
                          tage={gTage}
                          serien={[
                            { name: "Tiefschlaf", kurz: "Tief", werte: phasen.tief, art: "balken", farbe: "brand", stapel: "nacht", format: "eine", markerWert: true },
                            { name: "REM", werte: phasen.rem, art: "balken", farbe: "sky", stapel: "nacht", format: "eine", markerWert: true },
                            { name: "Leichtschlaf", kurz: "Leicht", werte: phasen.leicht, art: "balken", farbe: "brandLeicht", stapel: "nacht", format: "eine", markerWert: true },
                            { name: "Wach", werte: phasen.wach, art: "balken", farbe: "tick", stapel: "nacht", format: "eine", markerWert: true },
                            { name: "Schlaf ohne Phasen", kurz: "Schlaf", werte: phasen.ohne, art: "balken", farbe: "brandLeicht", stapel: "nacht", format: "eine", markerWert: true },
                            { name: "7-Tage-Schnitt", kurz: "Schnitt", werte: glaetten(schlaf, 7), art: "linie", farbe: "ink", glatt: true, format: "eine", markerWert: true },
                          ]}
                          links={{ min: 0, einheit: "h", format: "eine" }}
                          linien={[{ wert: 7.5, label: "7.5 h", farbe: "muted" }]}
                          detail={erholungDetail}
                          beschreibung="Schlafdauer je Nacht, nach Phasen"
                          hoehe={300}
                          leer="Noch keine Nacht aufgezeichnet."
                        />
                        <Legende
                          eintraege={[
                            { farbe: "brand", label: "Tief", art: "balken" },
                            { farbe: "sky", label: "REM", art: "balken" },
                            { farbe: "brandLeicht", label: "Leicht", art: "balken" },
                            { farbe: "tick", label: "Wach", art: "balken" },
                            { farbe: "ink", label: "7-Tage-Schnitt" },
                          ]}
                        />
                      </>
                    ),
                  },
                  {
                    name: "Ruhepuls",
                    hinweis: quellenText("restingHr") || undefined,
                    inhalt: (
                      <Zeitreihe
                        tage={gTage}
                        serien={[
                          { name: "Ruhepuls", werte: ruhepuls, art: "punkte", farbe: "rose", format: "zahl", markerWert: true },
                          { name: "7-Tage-Schnitt", werte: glaetten(ruhepuls, 7), art: "linie", farbe: "rose", glatt: true, format: "zahl" },
                        ]}
                        links={{ einheit: "bpm" }}
                        detail={erholungDetail}
                        beschreibung="Ruhepuls je Tag"
                        hoehe={300}
                        leer="Noch kein Ruhepuls aufgezeichnet."
                      />
                    ),
                  },
                ]}
              />
            </Abschnitt>
            <Abschnitt id="bereitschaft-titel" titel="Bereitschaft im Verlauf" meta={zeitraumText}>
              <Zeitreihe
                tage={bereitschaftTage}
                serien={[
                  ...(hatUhrBereitschaft
                    ? [
                        { name: "Uhr", werte: uhrBereitschaft, art: "linie" as const, farbe: "brand" as const, format: "zahl" as const },
                        { name: "Uhr (Punkte)", kurz: "Uhr", werte: uhrBereitschaft, art: "punkte" as const, farbe: "brand" as const, format: "zahl" as const, markerWert: true },
                      ]
                    : []),
                  { name: "Abweichung von der Norm", kurz: "Norm", werte: eigeneBereitschaft, art: "linie", farbe: "ink", gestrichelt: true, glatt: true, format: "zahl", markerWert: true },
                ]}
                links={{ min: 0, max: 100, einheit: "von 100" }}
                baender={[
                  { von: 70, bis: 100, farbe: "brand", label: "bereit" },
                  { von: 40, bis: 70, farbe: "amber", label: "mittel" },
                  { von: 0, bis: 40, farbe: "rose", label: "erholen" },
                ]}
                detail={bereitschaftDetail}
                beschreibung="Trainingsbereitschaft je Tag"
                hoehe={300}
                leer="Noch kein Wert."
              />
              <Legende
                eintraege={[
                  ...(hatUhrBereitschaft ? [{ farbe: "brand" as const, label: "Training Readiness deiner Uhr" }] : []),
                  { farbe: "ink", label: "Abweichung von deiner Norm (unsere Rechnung)", art: "gestrichelt" },
                ]}
              />
              <p className="mt-2 text-[12px] text-faint">
                {hatUhrBereitschaft
                  ? "Zwei Skalen: die Uhr rechnet last-getrieben und fällt nach einer harten Einheit, unsere Rechnung misst die Abweichung von deiner Norm — deshalb nebeneinander, nicht übereinander."
                  : "Deine Uhr liefert keine eigene Training Readiness; die Kurve ist unsere Rechnung aus HRV, Ruhepuls und Schlaf gegen deine Norm."}
              </p>
            </Abschnitt>
          </div>

          {/* ── KOERPER UND ERNAEHRUNG ─────────────────────────────────── */}
          <Kapitel titel="Körper und Ernährung" />

          <div className="space-y-8">
            <Abschnitt id="gewicht-titel" titel="Gewicht" info={ERKLAERUNG.gewichtTrend()} meta={koerperAus ? undefined : [gewichtSpanneText, gewichtQuellen.length ? `von ${gewichtQuellen.join(" und ")}` : null].filter(Boolean).join(" · ")}>
              {koerperAus ? (
                <p className="text-[13px] text-muted">{KOERPERKOMPOSITION_HINWEIS}</p>
              ) : (
                <>
              <Zeitreihe
                tage={gewichte.map((h) => h.date)}
                serien={[
                  { name: "Gewicht", werte: gewichtWerte, art: "punkte", farbe: "muted", format: "eine", markerWert: true },
                  { name: "Trend", werte: gewichtTrend, art: "linie", farbe: "brand", glatt: true, format: "eine" },
                ]}
                links={{ einheit: "kg", format: "eine" }}
                detail={gewichte.map((h, i) => `${formatWert(h.weightKg, "eine")} kg${gewichtTrend[i] != null ? ` · Trend ${formatWert(gewichtTrend[i], "eine")} kg` : ""} · ${h.herkunft?.weightKg?.quelle ?? h.source}`)}
                beschreibung="Gewicht je Messung"
                hoehe={260}
                leer="Noch kein Gewicht. Eine Waage über Apple Health, Garmin, Oura oder Polar — oder dem Coach im Chat sagen."
              />
              {gewichtWerte.length >= 2 ? (
                <p className="mt-2 text-[12px] text-muted">
                  {(() => {
                    const d = gewichtWerte[gewichtWerte.length - 1] - gewichtWerte[0];
                    return `${d > 0 ? "+" : ""}${d.toFixed(1)} kg seit ${datumPunkt(gewichte[0].date)} · ${gewichtWerte.length} Messungen`;
                  })()}
                </p>
              ) : null}
                </>
              )}
            </Abschnitt>
            <Abschnitt id="ernaehrung-titel" titel="Ernährung" meta="letzte 7 Tage · aus deinen Einträgen">
              <Ernaehrung tage={nutritionTage} ziel={ziel} gewichtKg={gewichtZeile?.weightKg ?? null} />
            </Abschnitt>
          </div>

          {/* ── GARMIN ─────────────────────────────────────────────────── */}
          <Kapitel titel="Was deine Uhr selbst rechnet" satz="Garmins eigene Kennzahlen, unverändert. Sie sind anders skaliert als unsere — deshalb ein eigener Block." />
          <GarminPanel
            snapshot={garmin}
            heute={todayIso}
            stand={garminRow?.fetchedAt ?? null}
            zeitzone={profile.timezone}
            pruefhinweis={vo2Pruefhinweis}
            alternativ={{ vo2max: vo2maxAusMetrics(healthDays), schritte: schritteHeute(null, todayIso, healthDays) }}
            ohneGewicht={koerperAus}
            reihenfolge={reihenfolge}
          />

          {/* ── EINHEITEN ──────────────────────────────────────────────── */}
          <Abschnitt id="einheiten-titel" titel="Die Einheiten" meta={`${imFenster.length} ${zeitraumText}`} satz="Jede reale Einheit einmal — liefern zwei Geräte dieselbe, sind sie zusammengeführt und lassen sich hier trennen.">
            <ActivityLogPanel groups={duplicateGroups} />
          </Abschnitt>
        </>
      )}
    </div>
  );
}

/**
 * Minuten in ganze Prozent, die zusammen 100 ergeben (groesster Rest) — mit
 * blossem Runden standen bei drei Teilen 33 + 33 + 33 da. Leer: kein Balken.
 */
function anteileInProzent(teile: { name: string; minuten: number; rang: number }[]): { name: string; pct: number; rang: number }[] | null {
  const summe = teile.reduce((s, t) => s + t.minuten, 0);
  if (summe <= 0) return null;
  const roh = teile.map((t) => (t.minuten / summe) * 100);
  const ganz = roh.map(Math.floor);
  const fehlt = 100 - ganz.reduce((s, v) => s + v, 0);
  roh
    .map((v, i) => ({ i, rest: v - Math.floor(v) }))
    .sort((a, b) => b.rest - a.rest)
    .slice(0, fehlt)
    .forEach(({ i }) => ganz[i]++);
  return teile.map((t, i) => ({ name: t.name, pct: ganz[i], rang: t.rang }));
}

function relativTag(dateIso: string, heute: string): string {
  const tage = Math.round((Date.parse(`${heute}T12:00:00Z`) - Date.parse(`${dateIso}T12:00:00Z`)) / 86_400_000);
  if (tage <= 0) return "heute";
  if (tage === 1) return "gestern";
  return `vor ${tage} Tagen`;
}

function relativSeit(wann: Date): string {
  const min = Math.max(0, Math.floor((Date.now() - wann.getTime()) / 60_000));
  if (min < 60) return min <= 1 ? "gerade eben" : `vor ${min} Min`;
  const std = Math.floor(min / 60);
  if (std < 24) return std === 1 ? "vor 1 Std" : `vor ${std} Std`;
  const tage = Math.floor(std / 24);
  return tage === 1 ? "vor 1 Tag" : `vor ${tage} Tagen`;
}

