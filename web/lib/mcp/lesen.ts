// Die Lesewerkzeuge des MCP — was eine KI-App ueber den Athleten erfaehrt.
//
// ── DIESELBEN ZAHLEN WIE DIE APP ────────────────────────────────────────────
//
// Jede Zahl hier kommt aus derselben Funktion, die auch /plan, /analytics und
// der Coach benutzen: der Plan aus ladePlanSicht und planZeileText (die
// Zeile, die der Coach liest), die Einheiten aus mergeDuplicateActivities
// (Garmin und Strava sind EINE Einheit), die Gesundheit aus getHealthMetrics
// (feldweise je Quelle), die Belastung wie auf /analytics. Sonst saehe Claude
// andere Zahlen als die App — genau die Sorte Widerspruch, die das Projekt
// mit "Die Datenbank ist das Zentrum" beseitigt hat.
//
// ── OHNE STRAVA ─────────────────────────────────────────────────────────────
//
// Stravas API-Regeln untersagen die Weitergabe an KI-Werkzeuge Dritter
// (CLAUDE.md, Policy 5.3; athletedata laesst Strava aus demselben Grund weg).
// Zeilen mit Quelle Strava fallen VOR dem Zusammenfuehren heraus — so steckt
// auch in einer zusammengefuehrten Einheit, in Wochensummen und in der
// Belastung nichts mehr, das nur von Strava kommt. Die Ausgabe sagt, wie viele
// Einheiten deshalb fehlen.
//
// ── GARMIN HEISST BEIM NAMEN ────────────────────────────────────────────────
//
// Werte aus Garmin-Geraeten tragen ihre Quelle auch hier, mit Geraet, wo es
// bekannt ist (lib/garminNennung.ts) — direkt bei den Werten, denn was die
// KI-App daraus macht, sehen wir nicht. ANLEITUNG (./protokoll.ts) bittet sie,
// die Angabe mitzunehmen.
//
// ── NICHTS INTERNES ─────────────────────────────────────────────────────────
//
// Keine Trainingsgrundlagen, keine Regelnummern, keine Zyklus-Begriffe aus der
// Planung: das ist das Wissen des Coachs (lib/internesWissen.ts). Hier stehen
// Daten des Athleten — seine Trainings, seine Werte, sein Plan.

import { groupLikelyDuplicateActivities, mergeDuplicateActivities, tempoMitLabel } from "../analyticsShaping";
import { kalenderwochenSummenText, streckeZeile } from "../coach";
import { disziplinNamen, disziplinReihenfolge } from "../sportreihe";
import { frequenzName } from "../einheitDetail";
import { levelLabel, sportLabel, type Level, type Sport } from "../framework";
import { renderRunden, renderZonenZeile } from "../garminActivityDetail";
import { ausGarminDaten, GARMIN, quelleDerEinheit, quellenDerEinheiten, quellenDerTage, vonGarminGemessen } from "../garminNennung";
import { acwrTragfaehigAus } from "../injuryKriterien";
import { wirksameTagesMahlzeiten } from "../mahlzeitenBilanz";
import { ladePlanSicht } from "../plan";
import { planZeileText } from "../planRender";
import {
  getActivities,
  getActivityById,
  getAthleteProfile,
  getConnectionsOhneToken,
  getHealthMetrics,
  getLatestWeight,
  getMealsForRange,
  getMemoryEntries,
  getPastPlannedWorkouts,
  getRaces,
} from "../repo";
import { schwellenHerkunft, sichtbareSchwellen } from "../thresholds";
import { dayRangeZurich, shiftIsoDate, todayIsoZurich, zurichDayKey } from "../time";
import {
  LAST_ZEILEN,
  activityLoad,
  classifySport,
  computeAcwr,
  computeLoadSeries,
  computeMonotonyStrain,
  computeRampRate,
  wochenSprung,
  wochenSprungText,
} from "../trainingLoad";

export const STRAVA_QUELLE = "Strava";

/** Kommt diese Zeile allein von Strava? Dann bleibt sie im MCP draussen. */
export function istStravaZeile(z: { source?: string | null }): boolean {
  return (z.source ?? "").trim().toLowerCase() === STRAVA_QUELLE.toLowerCase();
}

// ── Eingaben ─────────────────────────────────────────────────────────────────

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Ein Datum aus der Eingabe — oder der Standard, wenn es fehlt oder keins ist. */
export function datumAus(wert: unknown, standard: string): string {
  if (typeof wert !== "string" || !ISO.test(wert)) return standard;
  const d = new Date(`${wert}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === wert ? wert : standard;
}

/**
 * Ein Zeitraum aus von/bis, hoechstens `maxTage` lang und in der richtigen
 * Reihenfolge. Fehlen beide, gilt der Standard.
 */
export function zeitraumAus(
  args: Record<string, unknown>,
  standard: { von: string; bis: string },
  maxTage: number,
): { von: string; bis: string; gekuerzt: boolean } {
  let von = datumAus(args.von, standard.von);
  let bis = datumAus(args.bis, standard.bis);
  if (von > bis) [von, bis] = [bis, von];
  const tage = Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000) + 1;
  if (tage > maxTage) return { von: shiftIsoDate(bis, -(maxTage - 1)), bis, gekuerzt: true };
  return { von, bis, gekuerzt: false };
}

function zahl(wert: unknown, standard: number, min: number, max: number): number {
  const n = typeof wert === "number" ? wert : typeof wert === "string" ? Number(wert) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : standard;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

// ── Profil ───────────────────────────────────────────────────────────────────

export async function profilText(userId: string): Promise<string> {
  const [p, gewicht, verbindungen] = await Promise.all([getAthleteProfile(userId), getLatestWeight(userId), getConnectionsOhneToken(userId)]);
  const zeilen: string[] = ["Sniixx-Profil"];
  zeilen.push(`- Name: ${p.name || "—"}`);
  const weitere = (p.secondarySports ?? []).map((s) => sportLabel(s as Sport));
  zeilen.push(`- Sportart: ${sportLabel(p.sport)}${weitere.length ? ` (dazu: ${weitere.join(", ")})` : ""}; Level: ${levelLabel(p.level as Level)}`);
  if (p.goal) zeilen.push(`- Ziel: ${p.goal}`);
  if (p.weeklyGoalHours) zeilen.push(`- Wochenziel: ${r1(p.weeklyGoalHours)} h Training`);
  const koerper: string[] = [];
  if (p.birthYear) koerper.push(`Jahrgang ${p.birthYear}`);
  if (p.sex) koerper.push(p.sex === "w" || p.sex === "female" ? "weiblich" : p.sex === "m" || p.sex === "male" ? "männlich" : p.sex);
  if (p.heightCm) koerper.push(`${p.heightCm} cm`);
  if (gewicht) koerper.push(`${r1(gewicht.weightKg)} kg (gemessen ${gewicht.date}${gewicht.quelle === GARMIN ? `, ${GARMIN}` : ""})`);
  if (koerper.length) zeilen.push(`- Körper: ${koerper.join(", ")}`);
  if (p.city) zeilen.push(`- Wohnort: ${p.city} (Zeitzone ${p.timezone || "Europe/Zurich"})`);
  if (p.experience) zeilen.push(`- Erfahrung (eigene Worte): ${p.experience}`);
  if (p.constraints) zeilen.push(`- Einschränkungen (eigene Worte): ${p.constraints}`);
  if (p.preferences) zeilen.push(`- Vorlieben (eigene Worte): ${p.preferences}`);
  const s = sichtbareSchwellen(p.performanceSettings);
  const garmin = (feld: Parameters<typeof schwellenHerkunft>[1]) => (schwellenHerkunft(p.performanceSettings, feld) === "von Garmin" ? ` (${GARMIN})` : "");
  const schwellen: string[] = [];
  if (s?.ftpWatts) schwellen.push(`FTP ${s.ftpWatts} W${garmin("ftpWatts")}`);
  if (s?.lthrRide) schwellen.push(`Schwellenpuls Rad ${s.lthrRide} bpm${garmin("lthrRide")}`);
  if (s?.lthrRun) schwellen.push(`Schwellenpuls Laufen ${s.lthrRun} bpm${garmin("lthrRun")}`);
  if (s?.thresholdPaceMinPerKm)
    schwellen.push(`Schwellenpace ${tempoMitLabel(s.thresholdPaceMinPerKm, "Lauf", "")}`.replace(/\s+/g, " ").trim() + garmin("thresholdPaceMinPerKm"));
  if (s?.strydCpWatts) schwellen.push(`Lauf-CP (Stryd) ${s.strydCpWatts} W`);
  zeilen.push(`- Leistungswerte: ${schwellen.length ? schwellen.join(", ") : "noch keine hinterlegt"}`);
  const quellen = verbindungen
    .map((v) => v.provider)
    .filter((q) => q !== "telegram" && q !== "whatsapp")
    .sort();
  zeilen.push(`- Verbundene Quellen: ${quellen.length ? quellen.join(", ") : "keine"}${quellen.includes("strava") ? " (Strava-Daten gibt Sniixx nicht an KI-Apps weiter)" : ""}`);
  return zeilen.join("\n");
}

// ── Plan ─────────────────────────────────────────────────────────────────────

/** Rueckblick auf vergangene Planzeilen: hoechstens so viele Tage. */
export const PLAN_RUECKBLICK_MAX = 35;

export async function planText(userId: string, args: Record<string, unknown>): Promise<string> {
  const heute = todayIsoZurich();
  const profile = await getAthleteProfile(userId);
  const sicht = await ladePlanSicht(userId, profile);
  const letzter = sicht.tage.length ? sicht.tage[sicht.tage.length - 1].date : heute;
  const { von, bis } = zeitraumAus(args, { von: heute, bis: letzter }, 70);
  const zeilen: string[] = [];

  const vorHeute = von < heute ? (await getPastPlannedWorkouts(userId, von < shiftIsoDate(heute, -PLAN_RUECKBLICK_MAX) ? shiftIsoDate(heute, -PLAN_RUECKBLICK_MAX) : von, shiftIsoDate(heute, -1))) : [];
  if (vorHeute.length) {
    zeilen.push("Vergangen (geplant, mit Rückmeldung):");
    for (const z of vorHeute) {
      if (z.date > bis) continue;
      const ergebnis = z.outcome ? ` — ${z.outcome === "done" ? "erledigt" : z.outcome === "missed" ? "ausgefallen" : z.outcome === "partial" ? "teilweise" : z.outcome}` : "";
      zeilen.push(`${planZeileText({ date: z.date, day: z.day, title: z.title, slot: z.slot, durationMin: z.durationMin, sessionTyp: z.sessionTyp }, true)}${ergebnis}`);
    }
  }

  const kommend = sicht.tage.filter((t) => t.date >= von && t.date <= bis);
  if (kommend.length) {
    zeilen.push(`Ab heute (${heute}). Genau geplant bis ${sicht.genauBis}; danach eine grobe Vorschau, die die Wochenplanung am Sonntagabend ausarbeitet.`);
    for (const t of kommend) zeilen.push(planZeileText(t, t.grob));
  }
  const termine = sicht.gemeinsameTermine.filter((t) => t.datum > letzter && t.datum <= bis);
  for (const t of termine) zeilen.push(`- ${t.datum}: gemeinsamer Termin — ${t.titel}${t.startTime ? ` um ${t.startTime}` : ""}`);

  if (!zeilen.length) return `Im Zeitraum ${von} bis ${bis} steht nichts im Plan. Der Plan reicht bis ${letzter}.`;
  return zeilen.join("\n");
}

// ── Einheiten ────────────────────────────────────────────────────────────────

type Einheit = Awaited<ReturnType<typeof getActivities>>[number];

/**
 * Die Einheiten des Athleten wie auf /analytics: zusammengefuehrt, ohne Strava.
 *
 * `nurStravaDaten` sind die Tage der Einheiten, die NUR Strava hat — gezaehlt an
 * den Gruppen derselben realen Einheit ueber ALLE Zeilen. Laedt Garmin eine
 * Einheit zu Strava hoch, steht sie ueber Garmin da und fehlt nicht; als
 * "nur von Strava" zaehlte sie sonst bei jedem Athleten mit beiden Quellen.
 */
export async function ladeEinheiten(userId: string, order?: string[]): Promise<{ einheiten: Einheit[]; nurStravaDaten: string[] }> {
  const roh = await getActivities(userId, LAST_ZEILEN);
  const ohne = roh.filter((a) => !istStravaZeile(a));
  const nurStravaDaten = groupLikelyDuplicateActivities(roh)
    .filter((g) => g.activities.every(istStravaZeile))
    .map((g) => g.activities[0].date);
  return { einheiten: mergeDuplicateActivities(ohne, order), nurStravaDaten };
}

/** Wie viele Einheiten im Zeitraum nur Strava hat. */
export function nurStravaIm(daten: string[], von: string, bis: string): number {
  return daten.filter((d) => d >= von && d <= bis).length;
}

const SPORT_FILTER: Record<string, string> = { laufen: "run", rad: "ride", schwimmen: "swim", andere: "other" };

function startzeit(a: { startedAt?: string | null }): string {
  const m = (a.startedAt ?? "").match(/T(\d{2}:\d{2})/);
  return m ? ` ${m[1]}` : "";
}

export function einheitZeile(a: Einheit): string {
  const teile: string[] = [];
  if (a.distanceKm > 0) teile.push(`${r1(a.distanceKm)} km`);
  if (a.durationMin > 0) teile.push(`${a.durationMin} Min`);
  if (a.avgHr) teile.push(`Ø Puls ${a.avgHr}`);
  const tempo = a.avgPaceMinPerKm ? tempoMitLabel(a.avgPaceMinPerKm, a.type) : "";
  if (tempo) teile.push(tempo);
  if (a.normalizedWatts) teile.push(`NP ${a.normalizedWatts} W`);
  else if (a.avgWatts) teile.push(`Ø ${a.avgWatts} W`);
  if (a.elevationGainM != null && a.elevationGainM >= 50) teile.push(`${a.elevationGainM} Hm`);
  if (a.rpe != null) teile.push(`RPE ${a.rpe}`);
  if (a.feeling) teile.push(`Empfinden: ${a.feeling}`);
  return `- ${a.date}${startzeit(a)}: ${a.title} [${a.type}] (${teile.join(", ") || "ohne Messwerte"}) · Quelle ${quelleDerEinheit(a)} [id ${a.id}]`;
}

export async function einheitenText(userId: string, args: Record<string, unknown>): Promise<string> {
  const heute = todayIsoZurich();
  const profile = await getAthleteProfile(userId);
  const { von, bis, gekuerzt } = zeitraumAus(args, { von: shiftIsoDate(heute, -27), bis: heute }, 366);
  const limit = zahl(args.limit, 60, 1, 200);
  const sportart = typeof args.sportart === "string" ? SPORT_FILTER[args.sportart.toLowerCase()] : undefined;
  const { einheiten, nurStravaDaten } = await ladeEinheiten(userId, profile.sourcePriority ?? undefined);
  const ohneStrava = nurStravaIm(nurStravaDaten, von, bis);
  const treffer = einheiten.filter((a) => a.date >= von && a.date <= bis && (!sportart || classifySport(a.type) === sportart));
  const kopf = `Einheiten ${von} bis ${bis}${sportart ? ` (${args.sportart})` : ""}: ${treffer.length}${gekuerzt ? " (Zeitraum auf ein Jahr gekürzt)" : ""}`;
  const zeilen = [kopf, ...treffer.slice(0, limit).map(einheitZeile)];
  if (treffer.length > limit) zeilen.push(`(+${treffer.length - limit} weitere — Zeitraum kürzer wählen oder limit erhöhen)`);
  if (ohneStrava > 0) zeilen.push(`Hinweis: ${ohneStrava} Einheit(en) in diesem Zeitraum kommen nur von Strava. Strava-Daten gibt Sniixx nicht an KI-Apps weiter.`);
  if (treffer.length === 0 && einheiten.length === 0) zeilen.push("Noch keine Einheiten — verbinde eine Uhr oder Trainings-App in Sniixx unter Verbindungen.");
  return zeilen.join("\n");
}

export async function einheitDetailText(userId: string, args: Record<string, unknown>): Promise<string> {
  const id = typeof args.activity_id === "string" ? args.activity_id.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return "activity_id fehlt oder ist keine gültige id (aus get_activities).";
  const a = await getActivityById(userId, id);
  if (!a) return `Keine Einheit mit der id ${id}.`;
  if (istStravaZeile(a)) return "Diese Aufzeichnung kommt von Strava. Strava-Daten gibt Sniixx nicht an KI-Apps weiter.";
  const zeilen = [einheitZeile(a as unknown as Einheit)];
  const d = a.garminDetail;
  const mehr: string[] = [];
  if (d?.maxHr) mehr.push(`max. Puls ${d.maxHr}`);
  if (a.maxWatts) mehr.push(`max. ${a.maxWatts} W`);
  if (d?.trittfrequenz) mehr.push(`${frequenzName(a.type)} ${Math.round(d.trittfrequenz)}/min`);
  const kcal = a.calories ?? d?.kalorien;
  if (kcal) mehr.push(`${kcal} kcal`);
  if (a.elevationGainM != null) mehr.push(`+${a.elevationGainM}/-${a.elevationLossM ?? "?"} Hm`);
  if (d?.trainingseffektAerob != null) mehr.push(`Trainingseffekt aerob ${d.trainingseffektAerob}`);
  if (d?.trainingseffektAnaerob != null) mehr.push(`anaerob ${d.trainingseffektAnaerob}`);
  if (mehr.length) zeilen.push(`- Weitere Werte: ${mehr.join(", ")}`);
  const zonen = renderZonenZeile(d, a.title, a.date);
  if (zonen) zeilen.push(zonen.trim().startsWith("-") ? zonen.trim() : `- ${zonen.trim()}`);
  const runden = renderRunden(d, a.type);
  if (runden) zeilen.push(runden);
  if (d?.kraftSaetze?.length) {
    zeilen.push(`- Kraftsätze: ${d.kraftSaetze.slice(0, 30).map((s) => JSON.stringify(s)).join("; ")}`);
  }
  if (d?.wetter) zeilen.push(`- Wetter: ${JSON.stringify(d.wetter)}`);
  if (a.coachNote) zeilen.push(`- Einordnung des Sniixx-Coachs: ${a.coachNote}`);
  return zeilen.join("\n");
}

// ── Gesundheit ───────────────────────────────────────────────────────────────

export async function gesundheitText(userId: string, args: Record<string, unknown>): Promise<string> {
  const heute = todayIsoZurich();
  const profile = await getAthleteProfile(userId);
  const { von, bis, gekuerzt } = zeitraumAus(args, { von: shiftIsoDate(heute, -13), bis: heute }, 366);
  const tageZurueck = Math.round((Date.parse(`${heute}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000) + 1;
  const tage = await getHealthMetrics(userId, Math.max(1, tageZurueck), undefined, profile.sourcePriority ?? undefined);
  const imFenster = tage.filter((h) => h.date >= von && h.date <= bis).sort((x, y) => x.date.localeCompare(y.date));
  if (!imFenster.length) return `Keine Gesundheitswerte zwischen ${von} und ${bis}.`;
  const garmin = vonGarminGemessen(
    quellenDerTage(imFenster, ["sleepHours", "restingHr", "hrv", "bodyBattery", "stressScore", "weightKg", "bodyFatPct", "vo2max", "steps"]),
  );
  const zeilen = [
    `Gesundheitswerte ${von} bis ${bis}${gekuerzt ? " (auf ein Jahr gekürzt)" : ""}, je Feld aus der bevorzugten Quelle${garmin ? ` (${garmin})` : ""}:`,
  ];
  for (const h of imFenster) {
    const t: string[] = [];
    if (h.sleepHours != null) t.push(`Schlaf ${r1(h.sleepHours)} h${h.sleepStatus ? ` (${h.sleepStatus})` : ""}`);
    if (h.restingHr != null) {
      const methode = h.restingHrMethod === "polar_nightly" ? ", Nachtmittel" : h.restingHrMethod === "estimated" ? ", geschätzt" : "";
      t.push(`Ruhepuls ${h.restingHr}${methode}`);
    }
    if (h.hrv != null) t.push(`HRV ${Math.round(h.hrv)} ms`);
    if (h.bodyBattery != null) t.push(`Body Battery ${h.bodyBattery}`);
    if (h.stressScore != null) t.push(`Stress ${h.stressScore}`);
    if (h.weightKg != null) t.push(`Gewicht ${r1(h.weightKg)} kg`);
    if (h.bodyFatPct != null) t.push(`Körperfett ${r1(h.bodyFatPct)} %`);
    if (h.vo2max != null) t.push(`VO2max ${r1(h.vo2max)}`);
    if (h.steps != null) t.push(`${h.steps} Schritte`);
    if (h.morgenCheck) t.push(`Morgen-Check ${JSON.stringify(h.morgenCheck)}`);
    if (t.length) zeilen.push(`- ${h.date}: ${t.join(", ")}`);
  }
  return zeilen.join("\n");
}

// ── Belastung ────────────────────────────────────────────────────────────────

export async function belastungText(userId: string, args: Record<string, unknown>): Promise<string> {
  const heute = todayIsoZurich();
  const tage = zahl(args.tage, 42, 7, 120);
  const profile = await getAthleteProfile(userId);
  const { einheiten, nurStravaDaten } = await ladeEinheiten(userId, profile.sourcePriority ?? undefined);
  const schwellen = sichtbareSchwellen(profile.performanceSettings);
  const last = new Map<string, number>();
  for (const a of einheiten) last.set(a.date, (last.get(a.date) ?? 0) + activityLoad(a, schwellen));
  const start = shiftIsoDate(heute, -(tage - 1));
  const serie = computeLoadSeries(last, start, heute, "voll");
  const jetzt = serie[serie.length - 1] ?? null;
  const acwr = computeAcwr(last, heute);
  const tragfaehig = acwrTragfaehigAus(last, jetzt?.ctl, heute);
  const ramp = computeRampRate(serie);
  const { monotony, strain } = computeMonotonyStrain(last, heute);
  const sprung = wochenSprung(
    einheiten.map((a) => ({ date: a.date, type: a.type, durationMin: a.durationMin, avgHr: a.avgHr ?? null, title: a.title })),
    heute,
  );
  // Auch die sechs Wochen vor dem Fenster: aus ihnen kommt die Fitness am ersten Tag.
  const garmin = ausGarminDaten(quellenDerEinheiten(einheiten.filter((a) => a.date >= shiftIsoDate(start, -42))));
  const zeilen = [
    `Trainingsbelastung${garmin ? ` ${garmin}` : ""} (Tageslast aus Dauer und Puls, Fitness = 42-Tage-Schnitt, Ermüdung = 7-Tage-Schnitt, Form = Differenz):`,
    jetzt ? `- Heute: Fitness ${r1(jetzt.ctl)}, Ermüdung ${r1(jetzt.atl)}, Form ${r1(jetzt.tsb)}` : "- Heute: keine Daten",
    `- Load Ratio (7 zu 28 Tage): ${r1(acwr)}${tragfaehig ? "" : " — noch nicht aussagekräftig (zu wenig Daten oder tiefe Grundlast)"}`,
    `- Veränderung der Fitness pro Woche: ${r1(ramp)}`,
    `- Monotonie ${monotony != null ? r1(monotony) : "—"}, Strain ${strain != null ? Math.round(strain) : "—"}`,
    `- Wochenumfang: ${wochenSprungText(sprung)}`,
    `- Wochen Mo–So: ${kalenderwochenSummenText(einheiten, heute, 8, disziplinReihenfolge(profile.sport, { zweitsportarten: profile.secondarySports, einheiten, heute }), disziplinNamen(profile.sport, profile.secondarySports)) || "keine Daten"}`,
    `Verlauf der letzten ${tage} Tage (Datum: Tageslast, Fitness, Ermüdung, Form):`,
    ...serie.map((d) => `  ${d.date}: ${Math.round(d.load)}, ${r1(d.ctl)}, ${r1(d.atl)}, ${r1(d.tsb)}`),
  ];
  const ohneStrava = nurStravaIm(nurStravaDaten, start, heute);
  if (ohneStrava > 0) zeilen.push(`Hinweis: ohne ${ohneStrava} Einheit(en) der letzten ${tage} Tage, die nur von Strava kommen.`);
  return zeilen.join("\n");
}

// ── Wettkaempfe ──────────────────────────────────────────────────────────────

export async function wettkaempfeText(userId: string, args: Record<string, unknown>): Promise<string> {
  const heute = todayIsoZurich();
  const mitVergangenen = args.vergangene === true;
  const races = await getRaces(userId, { mitAbgesagten: true });
  const liste = races
    .filter((r) => mitVergangenen || (r.endDate ?? r.date) >= heute)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!liste.length) return mitVergangenen ? "Keine Wettkämpfe eingetragen." : "Keine kommenden Wettkämpfe eingetragen.";
  return [
    `Wettkämpfe${mitVergangenen ? "" : " ab heute"} (Priorität A = Saisonhöhepunkt, B = wichtig, C = Trainingswettkampf):`,
    ...liste.map((r) => {
      const art = r.kind === "trainingslager" ? "Trainingslager" : r.kind === "rennserie" ? "Rennserie" : `Prio ${r.priority}`;
      const zeit = r.endDate && r.endDate !== r.date ? `${r.date} bis ${r.endDate}` : r.date;
      const abgesagt = r.cancelledAt ? " — ABGESAGT" : "";
      const notiz = r.note ? ` · Notiz: ${r.note}` : "";
      return `- ${zeit}: ${r.name} (${art}${r.sport ? `, ${sportLabel(r.sport as Sport)}` : ""})${streckeZeile(r)}${notiz}${abgesagt} [id ${r.id}]`;
    }),
  ].join("\n");
}

// ── Ernaehrung ───────────────────────────────────────────────────────────────

export async function ernaehrungText(userId: string, args: Record<string, unknown>): Promise<string> {
  const heute = todayIsoZurich();
  const { von, bis, gekuerzt } = zeitraumAus(args, { von: heute, bis: heute }, 31);
  const [profile, meals] = await Promise.all([
    getAthleteProfile(userId),
    getMealsForRange(userId, dayRangeZurich(von).start, dayRangeZurich(bis).end),
  ]);
  const zeilen: string[] = [];
  const z = profile.nutritionTargets;
  if (z && (z.calories || z.protein || z.carbs || z.fat)) {
    zeilen.push(`Tagesziel (ruhiger Tag): ${[z.calories ? `${z.calories} kcal` : null, z.carbs ? `${z.carbs} g KH` : null, z.protein ? `${z.protein} g Protein` : null, z.fat ? `${z.fat} g Fett` : null].filter(Boolean).join(", ")}`);
  }
  const jeTag = new Map<string, typeof meals>();
  for (const m of meals) {
    const tag = zurichDayKey(m.createdAt);
    jeTag.set(tag, [...(jeTag.get(tag) ?? []), m]);
  }
  for (let t = von; t <= bis; t = shiftIsoDate(t, 1)) {
    const tagMeals = jeTag.get(t) ?? [];
    if (!tagMeals.length) continue;
    const a = wirksameTagesMahlzeiten(tagMeals);
    const sum = (k: "calories" | "protein" | "carbs" | "fat") => a.wirksam.reduce((s, m) => s + (m[k] || 0), 0);
    zeilen.push(`${t}: ${sum("calories")} kcal, ${sum("carbs")} g KH, ${sum("protein")} g Protein, ${sum("fat")} g Fett${a.bilanzGilt ? ` (Tagesbilanz aus ${a.bilanzQuelle})` : ""}`);
    for (const m of a.wirksam) {
      const uhr = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit" }).format(m.createdAt);
      zeilen.push(`  - ${uhr} ${m.dish}: ${m.calories} kcal, ${m.carbs} g KH, ${m.protein} g P, ${m.fat} g F [id ${m.id}]`);
    }
  }
  if (zeilen.length === 0 || (zeilen.length === 1 && zeilen[0].startsWith("Tagesziel"))) zeilen.push(`Keine Mahlzeiten zwischen ${von} und ${bis} erfasst.`);
  if (gekuerzt) zeilen.push("(Zeitraum auf 31 Tage gekürzt.)");
  return zeilen.join("\n");
}

// ── Gedaechtnis ──────────────────────────────────────────────────────────────

export async function gedaechtnisText(userId: string): Promise<string> {
  const eintraege = await getMemoryEntries(userId);
  if (!eintraege.length) return "Der Sniixx-Coach hat noch nichts über dich festgehalten.";
  return [
    "Was der Sniixx-Coach über dich festgehalten hat (Abmachungen, Gesundheit, Ziele; neueste zuerst):",
    ...eintraege.slice(0, 200).map((e) => `- ${zurichDayKey(e.createdAt)} (${e.source}): ${e.content.replace(/\s+/g, " ").slice(0, 900)}`),
  ].join("\n");
}
