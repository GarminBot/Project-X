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
  ablaufWorte,
  bandUm,
  brauchtPace,
  istRennen,
  lesePace,
  leseStartzeit,
  mitDistanz,
  moeglicheWahl,
  paceAusRennen,
  paceText,
  rennArt,
  rennenZurZeile,
  renntagAthlet,
  renntagUhr,
  uhrWorte,
  wahlHier,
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
type Profil = Awaited<ReturnType<typeof getAthleteProfile>>;
type Rennen = Awaited<ReturnType<typeof getRaces>>[number];

const zeileZum = async (userId: string, r: Rennen, rennen: readonly Rennen[]): Promise<Zeile | undefined> =>
  (await getPlannedWorkoutsByDate(userId, r.date)).find((z) => rennenZurZeile(z, rennen) === r);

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

/** Was jetzt fuer die Uhr gilt, und der Weg dorthin. */
async function aufDieUhr(userId: string, r: RenntagRennen, zeile: Zeile | undefined, athlet: RenntagAthlet, heute: string, profil: Profil): Promise<string> {
  const teile = [`Für die Uhr: ${uhrWorte(mitDistanz(r, zeile?.title ?? ""), zeile?.detail, athlet)}.`];
  const plan = renntagUhr(r, zeile ?? { title: r.name }, athlet);
  if (plan.auf && plan.plan.renntag !== "einlaufen") teile.push(`Erklär ihm den Ablauf: ${plan.plan.kurz} Rate ihm, das Programm vor dem Rennen einmal zu starten.`);
  teile.push(zeile ? await zieheNach(userId, r, zeile, athlet, heute, genauBisAm(todayIsoZurich(), profil.planLastRegeneratedAt)) : "Es gilt, sobald der Renntag im Plan steht.");
  return teile.filter(Boolean).join(" ");
}

/** manage_races, action renntag. Die Antwort ist fuer den Coach. */
export async function setzeRenntag(userId: string, id: string | undefined, eingabe: RenntagEingabe): Promise<string> {
  const ein = { uhr: eingabe.uhr?.trim() || undefined, zielPace: eingabe.zielPace?.trim() || undefined, startzeit: eingabe.startzeit?.trim() || undefined };
  // Eine leere Startzeit, und sonst nichts: dann soll sie weg.
  const zeitWeg = eingabe.startzeit?.trim() === "" && !hatRenntagAngabe(ein);
  if (!id) return "Fuer renntag brauche ich die id des Wettkampfs aus dem Saisonkalender.";
  if (!zeitWeg && !hatRenntagAngabe(ein)) return "Nichts angegeben: renntag braucht uhr, zielPace oder startzeit.";
  const [rennen, profil] = await Promise.all([getRaces(userId, { mitAbgesagten: true }), getAthleteProfile(userId)]);
  const eintrag = rennen.find((x) => x.id === id);
  if (!eintrag) return `Kein Wettkampf mit dieser id gefunden. ${NICHTS}`;
  if (eintrag.cancelledAt) return `«${eintrag.name}» ist abgesagt. ${NICHTS}`;
  if (!istRennen(eintrag)) return `«${eintrag.name}» ist kein Rennen. ${NICHTS}`;
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  if (eintrag.date < heute) return `«${eintrag.name}» ist vorbei. ${NICHTS}`;

  const athlet = renntagAthlet(profil);
  const zeile = await zeileZum(userId, eintrag, rennen);
  const r = mitDistanz(eintrag, zeile?.title ?? "");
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
    if (!moeglich.includes(wahl)) return `${warumNicht(r, wahl, athlet)} ${NICHTS} Möglich sind hier: ${wahlHier(r, zeile?.detail, athlet).map((w) => wahlWorte(w, r, athlet)).join("; ")}.`;
    neu.uhr = wahl;
  }
  let zielHinweis = "";
  if (brauchtPace(wahl ?? alt?.uhr, r, athlet)) {
    const genannt = ein.zielPace ? lesePace(ein.zielPace) : undefined;
    if (genannt === null) return `«${ein.zielPace}» ist keine lesbare Pace, erwartet wird 4:00 oder 3:55-4:05. ${NICHTS}`;
    const ziel = paceAusRennen(r, athlet);
    if (genannt) {
      // Dieselbe wie sein Ziel am Rennen: dann gilt weiter das Ziel, und die Uhr zieht mit, wenn er es aendert.
      if (ziel && paceText(bandUm(ziel)) === paceText(genannt)) delete neu.zielPace;
      else neu.zielPace = genannt;
      if (!ziel) zielHinweis = "Ein Ziel steht am Rennen noch nicht. Nennt er eins, trag es dort ein (update, note): danach richtet sich die Renneinteilung.";
      else if (ziel < genannt.vonSek || ziel > genannt.bisSek) zielHinweis = `Als Ziel für das Rennen gilt weiter ${paceText({ vonSek: ziel, bisSek: ziel })}. Ist die neue Pace sein Ziel, ändere es am Rennen (update, note).`;
    }
    if (!neu.zielPace && !ziel) return `Am Rennen steht weder eine Zielzeit noch eine Pace. Frag ihn, welche Pace er laufen will. ${NICHTS}`;
  }

  const leer = !neu.uhr && !neu.zielPace && !neu.startzeit;
  await setRaceDaten(userId, id, { renntag: leer ? null : neu });
  revalidatePath("/plan");

  const frisch: RenntagRennen = { ...r, wettkampfDaten: { ...r.wettkampfDaten, renntag: neu } };
  const teile = [`Gespeichert für «${r.name}» am ${r.date}.`];
  if (zeitWeg) teile.push("Ohne Startzeit.");
  teile.push(ablaufWorte(frisch, zeile?.detail, athlet));
  if (ein.uhr || ein.zielPace) teile.push(await aufDieUhr(userId, frisch, zeile, athlet, heute, profil), zielHinweis);
  return teile.filter(Boolean).join(" ");
}

/**
 * Nach einer Aenderung am Rennen (Zielzeit in der Notiz, Distanz, Hoehenmeter): hat er dafuer die Zielpace auf der
 * Uhr, zieht sie mit. Eine Pace, die er eigens fuer die Uhr genannt hat, bleibt stehen, mit einem Hinweis.
 */
export async function zieheZielpaceNach(userId: string, vorher: Rennen): Promise<string> {
  const wahl = vorher.wettkampfDaten?.renntag?.uhr;
  if (wahl !== "zielpace" && wahl !== "ganz") return "";
  const [rennen, profil] = await Promise.all([getRaces(userId), getAthleteProfile(userId)]);
  const r = rennen.find((x) => x.id === vorher.id);
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  const athlet = renntagAthlet(profil);
  // Nach dem Rennen steht in der Notiz das Ergebnis: das ist kein neues Ziel.
  if (!r || r.date < heute || !brauchtPace(wahl, r, athlet)) return "";
  const zeile = await zeileZum(userId, r, rennen);
  const [alt, neu] = [vorher, r].map((x) => mitDistanz(x, zeile?.title ?? ""));
  if (uhrWorte(alt, zeile?.detail, athlet) !== uhrWorte(neu, zeile?.detail, athlet)) return ` ${await aufDieUhr(userId, r, zeile, athlet, heute, profil)}`;
  const eigene = r.wettkampfDaten?.renntag?.zielPace;
  const ziel = paceAusRennen(neu, athlet);
  // Zuerst die Pace fuer die Uhr genannt, dann dasselbe als Ziel eingetragen: ab jetzt gilt das Ziel, und die Uhr zieht mit.
  if (eigene && ziel && paceText(bandUm(ziel)) === paceText(eigene)) {
    const renntag = { ...r.wettkampfDaten!.renntag! };
    delete renntag.zielPace;
    await setRaceDaten(userId, r.id, { renntag });
    return "";
  }
  if (!eigene || !ziel || ziel === paceAusRennen(alt, athlet) || (ziel >= eigene.vonSek && ziel <= eigene.bisSek)) return "";
  return ` Für die Uhr gilt weiter die Zielpace ${paceText(eigene)}, die er dafür genannt hat. Soll sie sich ändern, ruf renntag mit zielPace auf.`;
}
