// Was der Athlet dem Coach zum Renntag sagt: was auf die Uhr kommt, die Zielpace, die Startzeit (R-155, 26.12.2026).
//
// Gespeichert wird am Rennen (races.wettkampf_daten.renntag). Steht der Renntag schon im Plan, zieht die
// Planzeile gleich nach, und was auf der Uhr liegt, wird ersetzt oder entfernt. Neu geplant wird nicht:
// am Training aendert sich nichts.

import { revalidatePath } from "next/cache";
import type { WettkampfDaten } from "@/db/schema";
import { merkeWatchWaisen, pushWorkoutToWatch, removeWorkoutFromWatch } from "./garminWorkouts";
import { dispatchWatchSync } from "./plan";
import { genauBisAm } from "./planFenster";
import { coachRuhtFuer } from "./probezeit";
import { getAthleteProfile, getGarminAutoPush, getPlannedWorkoutsByDate, getRaces, getVerbundeneApps, hatGarminVerbindung, setRaceDaten, setzeUhrPlan } from "./repo";
import {
  UHR_WAHLEN,
  aufwaermWort,
  bandUm,
  istRennen,
  lesePace,
  leseStartzeit,
  moeglicheWahl,
  paceAusRennen,
  rennArt,
  rennenZurZeile,
  renntagAthlet,
  renntagUhr,
  renntagZeiten,
  uhrWorte,
  wahlWorte,
  type RenntagAthlet,
  type RenntagRennen,
  type UhrWahl,
} from "./renntag";
import { shiftIsoDate, todayIsoIn, todayIsoZurich, zeitzoneOderZurich } from "./time";
import { sendeText } from "./watchPushTool";

export type RenntagEingabe = { uhr?: string; zielPace?: string; startzeit?: string };

/** Leere Felder zaehlen als nicht genannt: Modelle schicken sie gern mit. */
export const hatRenntagAngabe = (e: RenntagEingabe): boolean => Boolean(e.uhr?.trim() || e.zielPace?.trim() || e.startzeit?.trim());

type Zeile = Awaited<ReturnType<typeof getPlannedWorkoutsByDate>>[number];

const NICHTS = "Nichts geändert.";

/** Warum es diese Wahl bei diesem Rennen nicht gibt. */
function warumNicht(r: RenntagRennen, wahl: UhrWahl, athlet: RenntagAthlet): string {
  switch (rennArt(r, athlet.sport)) {
    case "lauf":
      return "Diese Strecke hat zu viele Höhenmeter für eine Zielpace: bergauf wäre sie zu schnell, bergab zu langsam.";
    case "hyrox":
      return "Beim HYROX gibt es keine Zielpace über das ganze Rennen.";
    case "rad":
    case "mtb":
      return "Für ein Radrennen gibt es kein Rennprogramm mit Zielpace. Die Strecke kommt mit strecke_auf_uhr aufs Gerät.";
    case "triathlon":
      return "Im Triathlon startet er den Triathlon-Modus der Uhr, ein Rennprogramm gibt es dafür nicht.";
    case "langlauf":
      return "Im Langlauf startet er den Langlauf-Modus der Uhr, ein Programm gibt es am Renntag nicht.";
    default:
      return wahl === "einlaufen" ? "Das Aufwärmen macht er hier ohne Programm auf der Uhr." : "Für dieses Rennen gibt es kein Programm auf der Uhr.";
  }
}

/**
 * Die Planzeile und die Uhr auf die neue Wahl bringen. Sagt nur, was wirklich geschehen ist.
 *
 * Gleich gesendet wird, was schon auf der Uhr lag (dort stuende sonst die alte Fassung) oder was der
 * Auto-Push in dieser Woche ohnehin senden wuerde. Alles andere geht den gewoehnlichen Weg.
 */
async function zieheNach(userId: string, r: RenntagRennen, zeile: Zeile, athlet: RenntagAthlet, heute: string, genauBis: string): Promise<string> {
  const soll = renntagUhr(r, zeile, athlet);
  if (!soll.auf) {
    await setzeUhrPlan(zeile.id, null);
    if (!zeile.garminWorkoutId && !zeile.garminScheduleId) return "";
    const weg = await removeWorkoutFromWatch(userId, zeile);
    if (weg.ok) return "Das Training, das schon auf der Uhr lag, ist dort weg.";
    await merkeWatchWaisen(userId, [zeile]);
    return `Das alte Training liegt noch auf der Uhr, das Entfernen ging nicht: ${weg.error}`;
  }

  await setzeUhrPlan(zeile.id, soll.plan);
  // Dieselben Bedingungen wie nach einer Planaenderung (lib/planEditTool.ts): ruht der Coach, geht nichts von selbst hinaus.
  const ruht = await coachRuhtFuer(userId);
  const teile: string[] = [];
  if (await hatGarminVerbindung(userId)) {
    const auto = !ruht && (await getGarminAutoPush(userId));
    const dieseWoche = r.date <= genauBis && r.date <= shiftIsoDate(heute, 6);
    if (zeile.watchStatus === "pushed" || zeile.garminWorkoutId || (auto && dieseWoche)) {
      const result = await pushWorkoutToWatch(userId, { ...zeile, watchEligible: true, watchPlan: soll.plan });
      teile.push(result.ok ? `Das Training ${sendeText(result)}` : `Senden an die Uhr fehlgeschlagen: ${result.error}`);
    } else {
      teile.push(auto ? "Auf die Uhr geht es von selbst, mit den anderen Einheiten der Rennwoche." : "Auf der Uhr ist es noch nicht. Will er es jetzt dort haben: push_workout_to_watch für den Renntag.");
    }
  }
  // COROS, Wahoo und Intervals.icu: dort ist das Verbinden die Freigabe.
  const apps = await getVerbundeneApps(userId);
  if (["coros", "wahoo", "intervals"].some((p) => apps.has(p))) {
    if (!ruht && (await import("./uhr/zieleLauf").then((m) => m.hatOffeneFernZiele(userId)).catch(() => false))) await dispatchWatchSync(userId);
    teile.push("Auf seine anderen verbundenen Geräte geht es im Hintergrund.");
  }
  return teile.join(" ") || "Eine Uhr ist nicht verbunden: auf /plan kann er das Training als Datei laden.";
}

/** manage_races, action renntag. Die Antwort ist fuer den Coach. */
export async function setzeRenntag(userId: string, id: string | undefined, eingabe: RenntagEingabe): Promise<string> {
  const ein = { uhr: eingabe.uhr?.trim() || undefined, zielPace: eingabe.zielPace?.trim() || undefined, startzeit: eingabe.startzeit?.trim() || undefined };
  // Eine leere Startzeit, und sonst nichts: dann soll sie weg.
  const zeitWeg = eingabe.startzeit?.trim() === "" && !hatRenntagAngabe(ein);
  if (!id) return "Fuer renntag brauche ich die id des Wettkampfs aus dem Saisonkalender.";
  if (!zeitWeg && !hatRenntagAngabe(ein)) return "Nichts angegeben: renntag braucht uhr, zielPace oder startzeit.";
  const [rennen, profil] = await Promise.all([getRaces(userId, { mitAbgesagten: true }), getAthleteProfile(userId)]);
  const r = rennen.find((x) => x.id === id);
  if (!r) return `Kein Wettkampf mit dieser id gefunden. ${NICHTS}`;
  if (r.cancelledAt) return `«${r.name}» ist abgesagt. ${NICHTS}`;
  if (!istRennen(r)) return `«${r.name}» ist kein Rennen. ${NICHTS}`;
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  if (r.date < heute) return `«${r.name}» ist vorbei. ${NICHTS}`;

  const athlet = renntagAthlet(profil);
  const alt = r.wettkampfDaten?.renntag;
  const neu: NonNullable<WettkampfDaten["renntag"]> = { ...alt, gesetztAm: new Date().toISOString() };

  if (zeitWeg) delete neu.startzeit;
  if (ein.startzeit) {
    const zeit = leseStartzeit(ein.startzeit);
    if (!zeit) return `«${ein.startzeit}» ist keine Uhrzeit, erwartet wird HH:MM. ${NICHTS}`;
    neu.startzeit = zeit;
  }

  // Eine Zielpace ohne Wahl heisst: die soll auf die Uhr. «Alles in einem» bleibt dabei stehen.
  const wahl = (ein.uhr ?? (ein.zielPace && alt?.uhr !== "ganz" ? "zielpace" : undefined)) as UhrWahl | undefined;
  if (wahl) {
    if (!UHR_WAHLEN.includes(wahl)) return `uhr kennt nur ${UHR_WAHLEN.join(", ")}. ${NICHTS}`;
    const moeglich = moeglicheWahl(r, athlet);
    if (!moeglich.includes(wahl)) return `${warumNicht(r, wahl, athlet)} ${NICHTS} Möglich sind hier: ${moeglich.map((w) => wahlWorte(w, r, athlet)).join("; ")}.`;
    neu.uhr = wahl;
  }
  const gewaehlt = wahl ?? alt?.uhr;
  if (gewaehlt === "zielpace" || (gewaehlt === "ganz" && rennArt(r, athlet.sport) === "lauf")) {
    const genannt = ein.zielPace ? lesePace(ein.zielPace) : undefined;
    if (genannt === null) return `«${ein.zielPace}» ist keine lesbare Pace, erwartet wird 4:00 oder 3:55-4:05. ${NICHTS}`;
    const ausRennen = paceAusRennen(r);
    const pace = genannt ?? neu.zielPace ?? (ausRennen ? bandUm(ausRennen) : null);
    if (!pace) return `Am Rennen steht weder eine Zielzeit noch eine Pace. Frag ihn, welche Pace er laufen will. ${NICHTS}`;
    neu.zielPace = pace;
  }

  const leer = !neu.uhr && !neu.zielPace && !neu.startzeit;
  await setRaceDaten(userId, id, { renntag: leer ? null : neu });
  revalidatePath("/plan");

  const frisch: RenntagRennen = { ...r, wettkampfDaten: { ...r.wettkampfDaten, renntag: neu } };
  const zeile = (await getPlannedWorkoutsByDate(userId, r.date)).find((z) => rennenZurZeile(z, rennen) === r);
  const teile = [`Gespeichert für «${r.name}» am ${r.date}.`];
  if (zeitWeg) teile.push("Ohne Startzeit.");
  const zeiten = renntagZeiten(frisch, zeile?.detail, athlet);
  if (zeiten) teile.push(`Start ${zeiten.start}${zeiten.ab ? `, ${aufwaermWort(frisch, athlet)} ab ${zeiten.ab}` : ""}.`);
  if (ein.uhr || ein.zielPace) {
    teile.push(`Für die Uhr: ${uhrWorte(frisch, zeile?.detail, athlet)}.`);
    const plan = renntagUhr(frisch, zeile ?? { title: r.name }, athlet);
    if (plan.auf && plan.plan.renntag !== "einlaufen") teile.push(`Erklär ihm den Ablauf: ${plan.plan.kurz} Rate ihm, das Programm vor dem Rennen einmal zu starten.`);
    teile.push(zeile ? await zieheNach(userId, frisch, zeile, athlet, heute, genauBisAm(todayIsoZurich(), profil.planLastRegeneratedAt)) : "Es gilt, sobald der Renntag im Plan steht.");
  }
  return teile.filter(Boolean).join(" ");
}

/** Nach einer neuen Notiz am Rennen: steht auf der Uhr noch die alte Zielpace? */
export function alteZielpaceHinweis(vorher: RenntagRennen, note: string | undefined): string {
  const band = vorher.wettkampfDaten?.renntag?.zielPace;
  if (!band || note === undefined) return "";
  const neu = paceAusRennen({ ...vorher, note });
  if (!neu || (neu >= band.vonSek && neu <= band.bisSek)) return "";
  return ` Für die Uhr gilt noch die alte Zielpace. Soll sie sich ändern, ruf renntag mit zielPace auf.`;
}
