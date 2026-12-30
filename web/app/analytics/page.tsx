/**
 * /analytics — die Tiefe hinter dem Dashboard, in derselben Sprache.
 *
 * Aufbau seit dem 06.11.2026: oben immer die Zahlen von heute (Kennzahlen,
 * drei Urteile), darunter die Kapitel als Reiter (KapitelReiter.tsx, die
 * Liste in lib/analyseKapitel.ts) — Belastung (Trainingslast, Woche fuer
 * Woche), Intensitaet (Zeit in den Zonen, Schwellen und Zonen), Leistung
 * (Dein Ziel, Tempo, Oekonomie, Prognose, Watt), Erholung (HRV, Schlaf, Ruhepuls,
 * Bereitschaft), Koerper und Ernaehrung, Deine Uhr, die Einheiten. Der
 * Zeitraum steht ueber den Reitern und gilt fuer alle.
 *
 * Erklaerungen stehen hinter dem "i" (lib/erklaerungen.ts), nicht als Satz
 * unter Titel und Bild — vorher waren es rund 1'000 Woerter in 55 Absaetzen.
 *
 * Jedes Bild ist handgezeichnetes SVG in den Tokens der Seite, mit einer
 * Erklaerungszeile fuer den Tag unter dem Zeiger und einer versteckten
 * Tabelle fuer Vorleser — keine Diagramm-Bibliothek, keine Karten, keine
 * Farben ohne Bedeutung. Gerechnet wird NICHTS hier neu: alle Zahlen kommen
 * aus denselben Funktionen wie im Coach-Kontext und auf dem Dashboard.
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import { requireExistingUser } from "@/lib/auth";
import {
  getActivities,
  getActivitySources,
  getAthleteProfile,
  getConnectionOhneToken,
  getConnections,
  getStravaEinheitenFuerAnzeige,
  getGarminPrognosen,
  getGarminSnapshots,
  getHealthMetricSources,
  getHealthMetrics,
  getLatestGarminSnapshot,
  getPrimaryActivitySource,
  getPrimaryHealthSource,
  getRaces,
} from "@/lib/repo";
import { zielOhneEinrichtung } from "@/lib/mcp/einstieg";
import { FELD_SPORT, schwellenHerkunft, sichtbareSchwellen, type SchwellenFeld } from "@/lib/thresholds";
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
import { acwrTragfaehigAus, rampeTraegt } from "@/lib/injuryKriterien";
import { computeTrainingReadiness, type ReadinessDay } from "@/lib/analyticsReadiness";
import { computeMonthlyVolume, computeWeeklyVolume, groupLikelyDuplicateActivities, mergeDuplicateActivities } from "@/lib/analyticsShaping";
import { efReihe, efTrend, vo2VsEfDivergenz } from "@/lib/execution";
import { pulsStand } from "@/lib/pulsPruefung";
import { zaehltZumUmfang } from "@/lib/pistentag";
import { disziplinDerEinheit, disziplinNamen, disziplinReihenfolge, hauptSportBucket, laufRadFolge, nurSportart, type Disziplin } from "@/lib/sportreihe";
import { paceBereiche, paceZonenGrenzen, paceZonenZeit } from "@/lib/paceZonen";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import { langzeitSatz } from "@/lib/langzeitBasis";
import { schritteHeute, vo2maxAusMetrics } from "@/lib/geraeteWerte";
import { KOERPERKOMPOSITION_HINWEIS, koerperkompositionAusgeblendet } from "@/lib/koerperkomposition";
import type { GarminSnapshot } from "@/lib/garminMetrics";
import type { GarminZonenMinuten } from "@/db/schema";
import { leseSchlafDetail } from "@/lib/garminSleep";
import { getNutritionSummary } from "@/lib/nutritionStore";
import { shiftIsoDate, todayIsoZurich } from "@/lib/time";
import { dauerText } from "@/lib/zeitformat";
import { raceStatus, sportLabel, taperAnkerRennen } from "@/lib/framework";
import { urteileMitPlan } from "@/lib/overload";
import { ladeSportSchnitte } from "@/lib/wochenvertragNetz";
import { mitFertigerNacht } from "@/lib/nachtLage";
import { bestimmeTrainingsstatus } from "@/lib/trainingsstatus";
import { statusText } from "@/lib/garminStatus";
import { bauePrognoseVerlauf, lesePrognoseVerlaufStand, PROGNOSE_MAX_TAGE, prognoseKennzahlen, prognoseLeerGrund } from "@/lib/prognoseVerlauf";
import { datumPunkt, formatWert, glaetten, trend } from "@/lib/svgChart";

import GarminPanel from "@/components/GarminPanel";
import PerformanceThresholdsForm from "@/components/analytics/PerformanceThresholdsForm";
import ActivityLogPanel from "@/components/analytics/ActivityLogPanel";
import StravaEinheiten from "@/components/StravaEinheiten";
import { hatDatenquelle } from "@/lib/datenquelle";
import { Abschnitt, Kennzahlen, Legende, type Farbe, type Kennzahl } from "@/components/analytics/klartext/Rahmen";
import Erklaerung from "@/components/Erklaerung";
import KapitelReiter from "@/components/analytics/klartext/KapitelReiter";
import { ANALYSE_KAPITEL, kapitelAusAdresse, kapitelFrage, zeitraumAusAdresse, type AnalyseKapitelId } from "@/lib/analyseKapitel";
import type { ReactNode } from "react";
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
import { imSichtfenster, ladeSicht } from "@/lib/sichtgrenze";
import { SichtHinweis } from "@/components/SichtHinweis";
import { eigenePrognoseGrundlage } from "@/lib/eigenePrognose";
import { mitSpannen, zielansicht, zielGrundlage } from "@/lib/zielAnsicht";
import { ziellageVon } from "@/lib/ziellageLaden";
import GarminNennung from "@/components/GarminNennung";
import {
  EIGENE_ANGABEN,
  GARMIN,
  KEINE_QUELLEN,
  ausGarminDaten,
  gemeinsameNennung,
  quellenAusNamen,
  quellenDerEinheiten,
  quellenDerTage,
  vereineQuellen,
  vonGarminGemessen,
} from "@/lib/garminNennung";

export const metadata = { title: "Analyse" };

// Farben der Wochenbalken nach Rang — EINE Akzentfarbe in Stufen wie bisher:
// die eigene Sportart in Signalrot, die zweite und dritte heller, alles
// danach grau. "Anderes" bleibt das hellste Grau.
const SEGMENT_FARBE: readonly Farbe[] = ["brand", "brandLeicht", "brandBlass", "muted"];

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ wochen?: string; teil?: string }> }) {
  const user = await requireExistingUser();
  const sp = await searchParams;
  const wochen = zeitraumAusAdresse(sp.wochen);
  const fensterTage = wochen * 7;
  const todayIso = todayIsoZurich();
  const fensterStart = shiftIsoDate(todayIso, -(fensterTage - 1));

  // Ohne Coach der Stand bis zum Ende des Syncs (lib/sichtgrenze.ts) — in
  // jeder Abfrage unten, auch in Prognose und Ernaehrung.
  const [profile, activitySources, healthSources, races, sicht] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivitySources(user.sub),
    getHealthMetricSources(user.sub),
    getRaces(user.sub),
    ladeSicht(user.sub),
  ]);
  const bisSicht = { bis: sicht.bis };
  // Wie Dashboard und /plan: vor dem Abschluss der Einrichtung gibt es hier
  // nichts (16.11.2026). Ein Konto, das nur Sniixx in KI-Apps nutzt und die
  // Einrichtung nie abschliesst, saehe sonst die ganze Analyse mit frischen
  // Daten, ohne Probezeit und ohne Coach (Fynn: „sonst nichts“). Die
  // Einrichtung selbst fragt vorher die Einwilligung.
  if (!profile.coachIntroCompleted) redirect(await zielOhneEinrichtung(user.sub, profile));
  const [primaryActivitySource, primaryHealthSource] = await Promise.all([
    getPrimaryActivitySource(user.sub, profile.sourcePriority),
    getPrimaryHealthSource(user.sub, profile.sourcePriority),
  ]);
  const [healthDays, allActivities, nutrition, garminRow, garminVerlauf, prognoseZeilen, garminVerbindung, eigene, verbindungen, stravaAlle] = await Promise.all([
    // Ohne feste Quelle: dieselbe feldweise Ergaenzung wie auf dem Dashboard.
    // Mindestens 120 Tage, damit die Normen (60 Tage) auch am Fensteranfang
    // eine Grundlage haben.
    getHealthMetrics(user.sub, Math.max(120, fensterTage + 60), undefined, profile.sourcePriority, bisSicht),
    getActivities(user.sub, LAST_ZEILEN, undefined, bisSicht),
    getNutritionSummary(user.sub, { sicht: bisSicht }),
    getLatestGarminSnapshot(user.sub, bisSicht),
    getGarminSnapshots(user.sub, Math.max(60, fensterTage), todayIso, bisSicht),
    // Wettkampfprognose: nur Datum und vier Zeiten, immer fuer das laengste
    // Fenster der Ansicht (die kuerzeren sind Ausschnitte im Browser) —
    // unabhaengig vom Zeitraum-Schalter der Seite.
    getGarminPrognosen(user.sub, shiftIsoDate(todayIso, -(PROGNOSE_MAX_TAGE - 1)), bisSicht),
    // Fuer den Grund, wenn die Ansicht leer bleibt: ist Garmin ueberhaupt
    // verbunden, und was hat das Nachladen ergeben (connections.meta)?
    getConnectionOhneToken(user.sub, "garmin"),
    // Die eigene Prognose samt Verlauf — derselbe Lader wie im Coach-Kontext
    // (lib/eigenePrognoseLaden.ts), damit beide fuer heute dieselbe Zahl sehen.
    ladeEigenePrognose(user.sub, { heute: todayIso, geburtsjahr: profile.birthYear ?? null, verlaufTage: PROGNOSE_MAX_TAGE, sicht: bisSicht }),
    // Strava steht GETRENNT am Ende der Seite und geht in keine Rechnung ein (lib/stravaGrenze.ts).
    getConnections(user.sub),
    getStravaEinheitenFuerAnzeige(user.sub, todayIso),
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
  // Bei tiefer Grundlast oder weniger als sechs Wochen Daten ist die Load Ratio ein
  // Rechenartefakt (lib/injuryKriterien.ts) — dieselbe Bedingung wie im Coach.
  const acwrOk = acwrTragfaehigAus(dailyLoadByDate, heuteLast?.ctl, todayIso);
  const rampOk = rampeTraegt(dailyLoadByDate, todayIso, profile.fundament?.ohnePauseBis ?? null);
  const injuryRisk = computeInjuryRisk(acwr, rampOk ? rampRate : 0, acwrOk);
  const { monotony, strain } = computeMonotonyStrain(dailyLoadByDate, todayIso);

  const readinessDays: ReadinessDay[] = healthDays.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, sleepHours: h.sleepHours }));
  const readiness = computeTrainingReadiness(readinessDays);
  const garminReadiness =
    garmin && garmin.date === todayIso && garmin.readinessScore != null
      ? { score: garmin.readinessScore, level: garmin.readinessLevel, recoveryTimeHours: garmin.recoveryTimeHours }
      : null;

  const imFenster = activities.filter((a) => a.date >= fensterStart);
  const alle7 = activities.filter((a) => a.date > shiftIsoDate(todayIso, -7));
  // Umfang heisst ueberall: ohne Tage auf der Piste (lib/pistentag.ts, R-156).
  const letzte7 = alle7.filter(zaehltZumUmfang);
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
  const ueberlastung = await urteileMitPlan(
    user.sub,
    {
      activities,
      // Die Norm rechnet mit den juengsten 60 Tagen davor, die weiteren zaehlen nicht mit.
      healthDays: mitFertigerNacht(healthDays, todayIso).tage,
      performanceSettings: profile.performanceSettings,
      today: todayIso,
      sex: profile.sex,
    },
    races,
  );
  const anker = taperAnkerRennen(races, profile.level, todayIso);
  const taper = anker ? raceStatus(anker, profile.level, todayIso).taper.phase !== "keiner" : false;
  const status = bestimmeTrainingsstatus({
    serie: loadSeries.map((d) => ({ date: d.date, ctl: d.ctl, tsb: d.tsb })),
    heute: todayIso,
    ersteAktivitaet: activities.length ? activities[activities.length - 1].date : null,
    letzteAktivitaet: activities[0]?.date ?? null,
    ueberlastung: ueberlastung.level,
    grund: ueberlastung.grund,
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
    { label: "Volumen, 7 Tage", info: ERKLAERUNG.volumen7({ mitPiste: letzte7.length < alle7.length }), wert: dauerText(woche7Min), art: "wort", notiz: `${letzte7.length} ${letzte7.length === 1 ? "Einheit" : "Einheiten"}` },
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
  // Woran die Lastpruefung misst, wie viel in einer Sportart dazukommen darf (R-128).
  const sportSchnitte = await ladeSportSchnitte(user.sub, { profile, races, aktivitaeten: allActivities, heute: todayIso, bis: sicht.bis });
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
      .map((a) => ({
        date: a.date,
        titel: a.title,
        x: a.avgHr as number,
        y: tempoWert(sport, a.avgPaceMinPerKm as number),
        ungeprueft: pulsStand(a, schwellen).grund,
      }));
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
  const quellenNacht = quellenDerTage(gesundheit, ["hrv", "sleepHours", "restingHr"]);
  const quellenText = (feld: "hrv" | "sleepHours" | "restingHr") => {
    // Kommt alles von Garmin, steht es schon im Kopf des Abschnitts.
    if (vonGarminGemessen(quellenNacht) === GARMIN) return "";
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
  const zellenAus = (kennzahlen: ReturnType<typeof prognoseKennzahlen>): Kennzahl[] =>
    kennzahlen.map((k) => ({ label: k.label, wert: k.wert, notiz: k.notiz, ton: k.ton, leerGrund: "keine Prognose" }));
  const prognose = bauePrognoseVerlauf(prognoseZeilen, todayIso);
  const prognoseZellen = zellenAus(prognoseKennzahlen(prognoseZeilen, todayIso));
  const eigeneVerlauf = bauePrognoseVerlauf(eigene.verlauf, todayIso);
  const eigeneZellen = zellenAus(mitSpannen(prognoseKennzahlen(eigene.verlauf, todayIso), eigene.lage));
  const eigeneGrundlage = eigene.lage.ok ? eigenePrognoseGrundlage(eigene.lage.prognose) : [];
  const prognoseGrund = prognose.hatWerte
    ? null
    : prognoseLeerGrund({
        garminVerbunden: Boolean(garminVerbindung),
        stand: lesePrognoseVerlaufStand((garminVerbindung?.meta as Record<string, unknown> | null) ?? null),
        // Damit "geprueft am" den Kalendertag des Athleten nennt, nicht den in UTC.
        zone: profile.timezone,
      });

  // ── Dein Ziel (R-134) ────────────────────────────────────────────────────
  // Aus den Daten dieser Seite, also bis zu ihrer Sichtgrenze; dieselbe Rechnung wie im Chat.
  const ziellage = ziellageVon({ heute: todayIso, profil: profile, races, prognose: eigene.lage, einheiten: activities });
  const zielkarten = zielansicht(ziellage);
  const zielAus = zielGrundlage(ziellage);

  const nutritionTage = nutrition.days.map((d) => ({ date: d.date, ...d.totals, quellen: [...new Set(d.eintraege.map((e) => e.quelle))] }));
  const ziel = nutrition.todayTarget ?? (nutrition.baseTargets?.calories != null ? { calories: nutrition.baseTargets.calories, carbs: nutrition.baseTargets.carbs ?? 0, protein: nutrition.baseTargets.protein ?? 0, fat: nutrition.baseTargets.fat ?? 0 } : null);

  const duplicateGroups = groupLikelyDuplicateActivities(allActivities).map((g) => {
    if (g.activities.length < 2) return g;
    const z = mergeDuplicateActivities(g.activities, profile.sourcePriority)[0];
    return { ...g, activities: [z, ...g.activities.filter((a) => a.id !== z.id)] };
  });

  // ── Die Quelle der Werte ─────────────────────────────────────────────────
  //
  // Jeder Abschnitt nennt Garmin unter seinem Titel, wenn Werte von Garmin-
  // Geraeten darin stehen oder hineingerechnet sind — und nur dann
  // (lib/garminNennung.ts). Ein eigener Titel je Reiter: jedes Kapitel ist fuer
  // sich zu sehen, die Angabe im Seitenkopf reicht dafuer nicht.
  // Nur ob eine Fahrt Watt traegt, keine zweite Reihe: die baut allein der
  // Abschnitt "Leistung auf dem Rad", hinter nurSportart (tests/sportreihe.test.mjs).
  const mitWatt = (a: (typeof imFenster)[number]) => a.normalizedWatts != null || a.avgWatts != null;
  const mitTempoImFenster = imFenster.filter((a) => tempoArten.some((d) => mitTempo(a, d)));
  const gewichtQuelle = koerperAus || !gewichtZeile ? null : (gewichtZeile.herkunft?.weightKg?.quelle ?? gewichtZeile.source);
  const eigeneUhr = quellenAusNamen([garmin ? GARMIN : null]);
  const quellenJe = {
    // Fitness ist die Last von 42 Tagen.
    kennzahlen: vereineQuellen(quellenDerEinheiten(activities.filter((a) => a.date > shiftIsoDate(todayIso, -42))), quellenAusNamen([garmin?.trainingStatus ? GARMIN : null, gewichtQuelle])),
    // Die Norm steht auf 60 Tagen, die Load Ratio auf 28.
    heute: vereineQuellen(
      quellenDerTage(healthDays.slice(0, 60), ["hrv", "restingHr", "sleepHours"]),
      quellenDerEinheiten(activities.filter((a) => a.date > shiftIsoDate(todayIso, -28))),
      quellenAusNamen([garminReadiness ? GARMIN : null]),
    ),
    einheiten: quellenDerEinheiten(imFenster),
    schwellen: quellenAusNamen((Object.keys(FELD_SPORT) as SchwellenFeld[]).map((f) => schwellenHerkunft(profile.performanceSettings, f)?.replace(/^von /, ""))),
    tempo: quellenDerEinheiten(mitTempoImFenster),
    oekonomie: vereineQuellen(quellenDerEinheiten(mitTempoImFenster.filter((a) => a.avgHr != null)), quellenAusNamen([vo2Pruefhinweis ? GARMIN : null])),
    leistung: vereineQuellen(quellenDerEinheiten(nurSportart(imFenster, "ride").filter(mitWatt)), quellenAusNamen([garmin?.ftpWatts != null ? GARMIN : null, gewichtQuelle])),
    prognose: vereineQuellen(quellenDerEinheiten(activities.filter((a) => classifySport(a.type) === "run")), quellenAusNamen([prognose.hatWerte ? GARMIN : null])),
    ziel: vereineQuellen(
      zielAus.laeufe ? quellenDerEinheiten(activities.filter((a) => classifySport(a.type) === "run")) : KEINE_QUELLEN,
      zielAus.ftp ? quellenAusNamen([schwellenHerkunft(profile.performanceSettings, "ftpWatts")?.replace(/^von /, "")]) : KEINE_QUELLEN,
    ),
    nacht: quellenNacht,
    bereitschaft: vereineQuellen(quellenNacht, quellenAusNamen([hatUhrBereitschaft ? GARMIN : null])),
    // Der Bedarf steckt in den Balken, sobald es ein Ziel gibt (lib/nutritionStore.ts, tdeeFuerHeute).
    ernaehrung: vereineQuellen(
      EIGENE_ANGABEN,
      nutrition.todayTarget ? nutrition.quellenHeute : KEINE_QUELLEN,
      quellenAusNamen(nutrition.days.flatMap((d) => d.eintraege.map((e) => e.quelle))),
      quellenAusNamen([gewichtQuelle, ziel ? schritteHeute(garminRow ? { date: garminRow.date, steps: garmin?.steps ?? null } : null, todayIso, healthDays)?.quelle : null]),
    ),
  };
  const einheitenImKopf = gemeinsameNennung(duplicateGroups.flatMap((g) => g.activities));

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
      nennung={ausGarminDaten(quellenJe.prognose)}
      meta={prognose.hatWerte ? "unsere Rechnung oder Garmin · Zeitraum wählbar" : "aus deinen Läufen · Zeitraum wählbar"}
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
            {/* Die Saetze, worauf die Rechnung beruht (Tempo, Ausdauer, was
                die Ausdauer kostet), standen bis zum 06.11.2026 als Liste mit
                vier langen Punkten hier — seither hinter dem "i". */}
            {eigene.lage.ok ? (
              <p className="mt-3 text-[12.5px] text-muted">
                Worauf die Rechnung beruht
                <Erklaerung zu="Worauf die Rechnung beruht" {...ERKLAERUNG.prognoseGrundlage({ saetze: eigeneGrundlage })} />
              </p>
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
    <Abschnitt id="leistung-titel" titel="Leistung auf dem Rad" meta={zeitraumText} info={ERKLAERUNG.radLeistung()} nennung={ausGarminDaten(quellenJe.leistung)}>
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


  // ── Kopf ─────────────────────────────────────────────────────────────────
  // Ein Satz statt drei (06.11.2026): woraus gerechnet wird und was oben,
  // was unten steht, liegt im "i" daneben.
  const kopf = (
    <header className="min-w-0">
      <p className="mb-2 text-[12.5px] text-muted">
        {sportLabel(profile.sport)} · {standText}
      </p>
      <h1 className="font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[40px]">Analyse</h1>
      <GarminNennung text={ausGarminDaten(vereineQuellen(eigeneUhr, ...Object.values(quellenJe)))} className="mt-1.5" />
      <p className="mt-2 max-w-[70ch] text-[14px] text-muted">
        Dein heutiger Stand und wie sich dein Training entwickelt.
        <Erklaerung zu="Die Analyse" {...ERKLAERUNG.analyseSeite({ quellen: quellenZeile })} />
      </p>
      {activitySources.length > 1 || healthSources.length > 1 ? (
        <p className="mt-1 text-[12px] text-faint">
          Quellen: {primaryActivitySource ?? "—"}
          {primaryHealthSource && primaryHealthSource !== primaryActivitySource ? ` / ${primaryHealthSource}` : ""} zuerst ·{" "}
          <Link href="/verbindungen" className="text-brand underline underline-offset-2">
            Reihenfolge ändern
          </Link>
        </p>
      ) : null}
    </header>
  );

  // ── Die Abschnitte, je einmal ────────────────────────────────────────────
  const kennzahlenAbschnitt = (
    <Abschnitt id="kennzahlen-titel" titel="Wo du heute stehst" meta={`Stand ${datumPunkt(todayIso)}`} nennung={ausGarminDaten(quellenJe.kennzahlen)}>
      <Kennzahlen zellen={kennzahlen} />
    </Abschnitt>
  );

  const heuteAbschnitt = (
    <Abschnitt id="heute-titel" titel="Heute" info={ERKLAERUNG.analyseHeute()} nennung={ausGarminDaten(quellenJe.heute)}>
      <Heute readiness={readiness} garminReadiness={garminReadiness} acwr={acwr} acwrTragfaehig={acwrOk} injuryRisk={injuryRisk} rampRate={rampRate} rampTraegt={rampOk} monotony={monotony} strain={strain} sportSplit={sportSplit} mitPiste={letzte7.length < alle7.length} schwellen={schwellen} radZuerst={radZuerst} />
    </Abschnitt>
  );

  // Die Schwellenwerte stehen OFFEN ueber den Zonen, die aus ihnen folgen
  // (gemeldet am 21.09.2026: "die Schwellenwerte sollen ersichtlich sein,
  // nicht in einem eingeklappten Untermenue"). Das Formular bekommt die ROHEN
  // Einstellungen, damit ein unplausibler Wert sichtbar bleibt und korrigiert
  // werden kann; die Zonen darunter rechnen mit den geprueften.
  const schwellenAbschnitt = (
    <Abschnitt id="zonen-titel" titel="Schwellen und Zonen" info={ERKLAERUNG.schwellenZonen()} nennung={ausGarminDaten(quellenJe.schwellen)}>
      <PerformanceThresholdsForm settings={profile.performanceSettings} radZuerst={radZuerst} />
      <div className="mt-6 border-t border-hairline pt-5">
        <ZonenHeute settings={schwellen} reihenfolge={reihenfolge} />
      </div>
    </Abschnitt>
  );

  const lastAbschnitt = (
    <Abschnitt id="last-titel" titel="Trainingslast" meta={`${lastTage.length} Tage`} info={ERKLAERUNG.trainingslast({ schwellen, radZuerst })} nennung={ausGarminDaten(quellenJe.einheiten)}>
      {/* Der Zeitraum-Schalter stand bis zum 06.11.2026 hier; seither steht er
          ueber den Reitern (KapitelReiter.tsx), weil er fuer alle Kapitel gilt. */}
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
          { farbe: "tick", label: "Tageslast", art: "balken" },
        ]}
      />
    </Abschnitt>
  );

  const wochenAbschnitt = (
    <Abschnitt id="wochen-titel" titel={proMonat ? "Monat für Monat" : "Woche für Woche"} meta={`${balkenMeta} · ${trainingsTage} von ${fensterTage} Tagen mit Training`} info={ERKLAERUNG.wochenVolumen({ proMonat, mitPiste: imFenster.some((a) => !zaehltZumUmfang(a)) })} nennung={ausGarminDaten(quellenJe.einheiten)}>
      <Wochenbalken
        ansichten={[
          { name: "Zeit", einheit: "h", gruppen: gruppen("stunden") },
          { name: "Distanz", einheit: "km", gruppen: gruppen("km"), jeSportart: true },
          { name: "Einheiten", einheit: "Einheiten", nachkomma: 0, gruppen: gruppen("einheiten") },
        ]}
        beschreibung={proMonat ? "Monatsvolumen je Sportart" : "Wochenvolumen je Sportart"}
      />
      {sportSchnitte.length > 0 ? (
        <p className="mt-3 text-[12.5px] leading-snug text-muted">
          Im Schnitt deiner letzten normalen Wochen: {sportSchnitte.map((s) => `${s.minuten} Min ${s.wort}`).join(" und ")} je Woche. Daran misst sich, wie viel auf einmal dazukommen darf. Wochen mit Krankheit, Ausfall oder Entlastung zählen nicht mit.
        </p>
      ) : null}
    </Abschnitt>
  );

  const zonenVerteilungAbschnitt = (
    <Abschnitt id="zonenverteilung-titel" titel="Zeit in den Zonen" meta={zeitraumText} info={ERKLAERUNG.zonenAbschnitt({ mitLeistung: mitLeistungsReiter, radZuerst })} nennung={ausGarminDaten(quellenJe.einheiten)}>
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
                hinweis: "Nur Fahrten mit Leistungsmesser.",
              }
            : undefined
        }
        pace={{
          gruppen: paceGruppen,
          // Zwei verschiedene Gruende fuer dasselbe leere Bild — und sie
          // verlangen Verschiedenes vom Athleten.
          leer: schwellenpace ? "Noch kein Lauf mit Tempo in diesem Zeitraum." : "Ohne Schwellenpace gibt es keine Pace-Zonen — weiter unten unter „Schwellen und Zonen“ eintragen, oder sie kommt mit dem nächsten Garmin-Sync.",
          hinweis: "Nur Läufe.",
        }}
      />
    </Abschnitt>
  );

  const tempoAbschnitt = (
    <Abschnitt id="tempo-titel" titel="Tempo-Trend" meta={zeitraumText} info={ERKLAERUNG.tempoTrend()} nennung={vonGarminGemessen(quellenJe.tempo)}>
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
    </Abschnitt>
  );

  const oekonomieAbschnitt = (
    <Abschnitt id="oekonomie-titel" titel="Aerobe Ökonomie" meta={zeitraumText} info={ERKLAERUNG.oekonomie()} nennung={ausGarminDaten(quellenJe.oekonomie)}>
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
      {vo2Pruefhinweis ? <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-400">{vo2Pruefhinweis}</p> : null}
    </Abschnitt>
  );

  // Zuerst, wohin es geht (R-134): Ziel, Standort, naechste Stufe und der Renntag. Vor einem
  // Wettkampf stattdessen die erwartete Zeit und die Einteilung (lib/zielAnsicht.ts).
  const zielAbschnitt = (
    <>
      {zielkarten.karten.length > 0 || zielkarten.hinweis ? (
        <Abschnitt id="ziel-titel" titel="Dein Ziel" info={ERKLAERUNG.zielleiter()} nennung={ausGarminDaten(quellenJe.ziel)}>
          <div className="grid gap-7">
            {zielkarten.karten.map((k, i) => (
              <div key={k.titel ?? `ziel-${i}`}>
                {k.titel ? <h3 className="mb-2.5 text-[14px] font-semibold text-ink">{k.titel}</h3> : null}
                {k.zellen.length > 0 ? <Kennzahlen zellen={k.zellen} klein /> : null}
                {k.saetze.length > 0 ? <p className={["max-w-[80ch] text-[13px] leading-relaxed text-muted", k.zellen.length > 0 ? "mt-3" : ""].join(" ")}>{k.saetze.join(" ")}</p> : null}
              </div>
            ))}
            {zielkarten.hinweis ? (
              <p className="rounded-[10px] border border-dashed border-hairline px-3 py-4 text-[13px] text-muted">
                {zielkarten.hinweis}{" "}
                <Link href="/profil#rahmen" className="underline underline-offset-2">
                  Ziel im Profil ändern
                </Link>
              </p>
            ) : null}
          </div>
        </Abschnitt>
      ) : null}
    </>
  );

  // Fuer wen Rad zuerst kommt, steht die Leistung auf dem Rad vor der
  // Laufprognose (5 km bis Marathon gibt es nur fuers Laufen).
  const leistungTeil = (
    <>
      {zielAbschnitt}
      {tempoAbschnitt}
      {oekonomieAbschnitt}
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
    </>
  );

  // Der zweite Bezug neben der Norm der letzten Wochen (R-129), dieselben Zahlen wie in der Nachricht des
  // Coachs. Aus der Planpflege, darum nur ohne Sichtgrenze und nur, solange der Stand frisch ist.
  const langzeit = sicht.bis == null && profile.langzeitBasis && profile.langzeitBasis.am >= shiftIsoDate(todayIso, -7) ? profile.langzeitBasis : null;
  const langzeitText = (satz: string) => (satz ? <p className="mt-3 text-[12.5px] leading-snug text-muted">{satz}</p> : null);

  const nachtAbschnitt = (
    <Abschnitt id="wellness-titel" titel="Nacht für Nacht" meta={zeitraumText} info={ERKLAERUNG.nachtFuerNacht()} nennung={vonGarminGemessen(quellenJe.nacht)}>
      <Reiter
        label="Messwert"
        reiter={[
          {
            name: "HRV",
            hinweis: quellenText("hrv") || undefined,
            inhalt: (
              <>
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
                {langzeitText(langzeitSatz(langzeit?.hrv, "ms"))}
              </>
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
              <>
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
                {langzeitText(langzeitSatz(langzeit?.ruhepuls, "bpm"))}
              </>
            ),
          },
        ]}
      />
    </Abschnitt>
  );

  const bereitschaftAbschnitt = (
    <Abschnitt id="bereitschaft-titel" titel="Bereitschaft im Verlauf" meta={zeitraumText} info={ERKLAERUNG.bereitschaftVerlauf({ mitUhr: hatUhrBereitschaft })} nennung={ausGarminDaten(quellenJe.bereitschaft)}>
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
          ...(hatUhrBereitschaft ? [{ farbe: "brand" as const, label: "Training Readiness von Garmin" }] : []),
          { farbe: "ink", label: "Abweichung von deiner Norm (unsere Rechnung)", art: "gestrichelt" },
        ]}
      />
    </Abschnitt>
  );

  const gewichtAbschnitt = (
    <Abschnitt id="gewicht-titel" titel="Gewicht" meta={koerperAus ? undefined : [gewichtSpanneText, gewichtQuellen.length ? `von ${gewichtQuellen.join(" und ")}` : null].filter(Boolean).join(" · ")} info={ERKLAERUNG.gewichtTrend()}>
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
            leer="Noch kein Gewicht. Eine Waage über Apple Health, Garmin oder Polar — oder dem Coach im Chat sagen."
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
  );

  const ernaehrungAbschnitt = (
    <Abschnitt id="ernaehrung-titel" titel="Ernährung" meta="letzte 7 Tage · aus deinen Einträgen" nennung={ausGarminDaten(quellenJe.ernaehrung)}>
      <Ernaehrung tage={nutritionTage} ziel={ziel} gewichtKg={gewichtZeile?.weightKg ?? null} />
    </Abschnitt>
  );

  const uhrTeil = (
    <GarminPanel
      snapshot={garmin}
      heute={todayIso}
      stand={garminRow?.fetchedAt ?? null}
      zeitzone={profile.timezone}
      pruefhinweis={vo2Pruefhinweis}
      alternativ={{ vo2max: vo2maxAusMetrics(healthDays), schritte: schritteHeute(null, todayIso, healthDays) }}
      ohneGewicht={koerperAus}
      info={ERKLAERUNG.uhrBlock()}
      reihenfolge={reihenfolge}
    />
  );

  const einheitenAbschnitt = (
    <Abschnitt id="einheiten-titel" titel="Die Einheiten" meta={`${imFenster.length} ${zeitraumText}`} info={ERKLAERUNG.einheitenListe()} nennung={einheitenImKopf}>
      <ActivityLogPanel groups={duplicateGroups} quelleImKopf={einheitenImKopf != null} />
    </Abschnitt>
  );

  const stravaEinheiten = stravaAlle.filter((a) => imSichtfenster(a.date, sicht));
  const stravaAbschnitt =
    stravaEinheiten.length > 0 || (!sicht.bis && verbindungen.some((v) => v.provider === "strava")) ? (
      <StravaEinheiten
        uhrVerbunden={hatDatenquelle(verbindungen)}
        einheiten={stravaEinheiten.map((a) => ({
          id: a.id,
          date: a.date,
          title: a.title,
          type: a.type,
          distanceKm: a.distanceKm,
          durationMin: a.durationMin,
          avgHr: a.avgHr,
          avgPaceMinPerKm: a.avgPaceMinPerKm,
          source: a.source,
          externalId: a.externalId,
        }))}
      />
    ) : null;

  const leer = (
    <p className="rounded-[10px] border border-dashed border-hairline px-4 py-6 text-[13.5px] text-muted">
      Noch keine Trainings- oder Gesundheitsdaten.{" "}
      <Link href="/verbindungen" className="text-brand underline underline-offset-2">
        Gerät verbinden
      </Link>
      , dann füllt sich diese Seite von selbst.
    </p>
  );

  // ── Die Seite: oben der Stand von heute, darunter die Kapitel als Reiter ──
  // Seit dem 06.11.2026 (Fynn: „sehr sehr unübersichtlich … dass sich leute
  // auch getrauen dort zu schauen“; aus drei Entwuerfen die Reiter gewaehlt).
  // Vorher standen alle 15 Abschnitte untereinander, rund 11'600 px. Nichts
  // davon ist weggefallen: jedes Kapitel bleibt im DOM, nur eines ist sichtbar.
  const kapitelInhalt: Record<AnalyseKapitelId, ReactNode> = {
    belastung: (
      <>
        {lastAbschnitt}
        {wochenAbschnitt}
      </>
    ),
    // Die Schwellenwerte direkt unter der Zeit in den Zonen — dort, wo man
    // die Zonen braucht (Entscheid vom 06.11.2026). Offen, nicht eingeklappt
    // (21.09.2026: „die Schwellenwerte sollen ersichtlich sein, nicht in einem
    // eingeklappten Untermenue“).
    intensitaet: (
      <>
        {zonenVerteilungAbschnitt}
        {schwellenAbschnitt}
      </>
    ),
    leistung: leistungTeil,
    erholung: (
      <>
        {nachtAbschnitt}
        {bereitschaftAbschnitt}
      </>
    ),
    koerper: (
      <>
        {gewichtAbschnitt}
        {ernaehrungAbschnitt}
      </>
    ),
    uhr: uhrTeil,
    einheiten: einheitenAbschnitt,
  };

  return (
    <div className="mx-auto w-full max-w-[112rem] space-y-8">
      {kopf}
      <SichtHinweis sicht={sicht} />
      {leerSeite ? (
        leer
      ) : (
        <>
          {kennzahlenAbschnitt}
          {heuteAbschnitt}
          <KapitelReiter
            start={kapitelAusAdresse(sp.teil)}
            wochen={wochen}
            zeitraumInfo={ERKLAERUNG.zeitraum()}
            kapitel={ANALYSE_KAPITEL.map((k) => ({ id: k.id, name: k.name, frage: kapitelFrage(k.id, profile.level), inhalt: kapitelInhalt[k.id] }))}
          />
        </>
      )}
      {stravaAbschnitt}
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

