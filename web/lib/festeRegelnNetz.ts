// Die festen Regeln an der Datenbank: das Tor vor dem Schreiben im Chat, und die letzte
// Sicherung fuer einen gespeicherten Plan. Die Rechnung steht in lib/festeRegelnPruefung.ts.
//
// Zwei Wege, weil ein Modell Regeln ueberliest, wenn sie nur im Kontext stehen:
//
//   regelVerstoesseVon   bevor das Chat-Werkzeug eine Einheit setzt oder verschiebt. Bricht sie
//                        eine Regel, wird NICHTS geschrieben (lib/planEditTool.ts).
//   setzeRegelnImPlanDurch  im Planlauf und nach einer Aenderung im Chat: was der Code ohne
//                        Modell richten kann, richtet er, auch eine Einheit ausserhalb ihres
//                        Zeitfensters. Eine harte Einheit sucht im Planlauf zuerst einen anderen Tag
//                        derselben Woche (lib/reizVerlegen.ts), erst dann wird sie locker.
//                        Vereinbartes, Verabredungen und was heute schon aufgezeichnet ist, bleiben stehen.
//
// Wird von Werkzeugen nur dynamisch geladen (haengt ueber wochenvertragNetz an planEditTool).

import type { PerformanceSettings, SkelettRegel } from "@/db/schema";
import { KURZAUFZEICHNUNG_MIN } from "./analyticsShaping";
import { regelText } from "./festeRegeln";
import { uhrGroessen } from "./fuehrendeVorgabe";
import { zonenGrenzenBpm } from "./healthkit/workoutDetail";
import { folgeErlaubtAus } from "./makroplan";
import { MX_KRAFT_REGEL, einheitPasst, regelVerstoesse, setzeRegelnDurch, verlaengertFolge, wirksameRegeln, type PulsGrenzen, type RegelVerstoss, type RegelZeile } from "./festeRegelnPruefung";
import { fahrtageAusserPlan } from "./planPruefKontext";
import { ladeGemeinsameTermine } from "./partnerRepo";
import { aktiveTerminTage } from "./partnerTermine";
import type { NormalisierbarerTag } from "./planNormalize";
import { mitPlanProtokoll, vermerkeVerfall } from "./planProtokoll";
import { tauscheImPlan } from "./planTauschAblauf";
import { verfallOhnePlatz } from "./reizVerfall";
import { verlegeReiz } from "./reizVerlegen";
import { deletePlannedWorkoutByDate, getActivities, getAthleteProfile, getPlannedWorkouts, getPlannedWorkoutsByDate, getRaces, setPlannedWorkout, tauschePlannedWorkouts } from "./repo";
import { shiftIsoDate, weekdayShortZurich } from "./time";
import { sichtbareSchwellen } from "./thresholds";
import { LAST_ZEILEN } from "./trainingLoad";
import { ladeBilanzen, leichteKraftStatt, lockerStattHart } from "./wochenvertragNetz";

export type RegelStand = { regeln: SkelettRegel[]; fahrtage: ReadonlySet<string>; heuteGemacht: boolean; puls: PulsGrenzen; folgeErlaubt: (regelId: string, datum: string) => number | null };

/** Seine Pulszonen je Sportart, fuer den Ersatz eines Tempo- oder Wattziels durch einen Pulsbereich. */
export function pulsGrenzenFuer(ps: PerformanceSettings | null | undefined): PulsGrenzen {
  const s = sichtbareSchwellen(ps);
  return { lauf: zonenGrenzenBpm(s, "run"), rad: zonenGrenzenBpm(s, "ride") };
}

type Zeile = Awaited<ReturnType<typeof getPlannedWorkoutsByDate>>[number];

const alsZeile = (w: Zeile): RegelZeile & { id: string; slot: string | null; detail: string } => ({
  id: w.id,
  slot: w.slot,
  date: w.date,
  title: w.title,
  detail: w.detail ?? "",
  sessionTyp: w.sessionTyp,
  durationMin: w.durationMin,
  arbeitMin: w.arbeitMin,
  startTime: w.startTime,
  pinned: w.pinned,
  outcome: w.outcome,
  watchSport: w.watchPlan?.sport ?? null,
  watchZiele: uhrGroessen(w.watchPlan, true),
});

/** Die geltenden Regeln und was heute und zuletzt gefahren wurde. Null, wenn keine Regel gilt. */
export async function ladeRegelStand(userId: string, heute: string): Promise<RegelStand | null> {
  const profil = await getAthleteProfile(userId);
  const regeln = wirksameRegeln(profil.trainingSkeleton, profil.sport).filter((r) => r.bis == null || r.bis >= heute);
  if (regeln.length === 0) return null;
  const [aktivitaeten, races] = await Promise.all([getActivities(userId, LAST_ZEILEN), getRaces(userId)]);
  return {
    regeln,
    fahrtage: fahrtageAusserPlan(aktivitaeten, races, heute),
    heuteGemacht: aktivitaeten.some((e) => e.date === heute && e.durationMin >= KURZAUFZEICHNUNG_MIN),
    puls: pulsGrenzenFuer(profil.performanceSettings),
    folgeErlaubt: folgeErlaubtAus(profil.trainingSkeleton?.makroplan),
  };
}

/** So viele Tage um einen Tag herum entscheiden mit: eine Folge-Regel reicht weiter als der Nachbartag. */
const reichweite = (regeln: readonly SkelettRegel[]) => Math.max(1, ...regeln.map((r) => (r.art === "folge" ? r.hoechstens + 1 : 1)));

/**
 * Welche Regeln braeche diese neue Zeile? `weg`: Zeilen, die beim Schreiben verschwinden (dieselbe
 * Tageshaelfte, die verschobene Quelle). Bei einer Folge-Regel zaehlt auch, was sie erst zu lang macht:
 * der Donnerstag vor einem Freitag und Samstag, die schon stehen.
 */
export async function regelVerstoesseVon(
  userId: string,
  heute: string,
  stand: RegelStand,
  neu: RegelZeile,
  weg: (w: Zeile) => boolean,
): Promise<RegelVerstoss[]> {
  const folgen = stand.regeln.filter((r) => r.art === "folge");
  const weit = reichweite(folgen);
  const tage = Array.from({ length: 2 * weit + 1 }, (_, i) => shiftIsoDate(neu.date, i - weit));
  const rows = (await Promise.all(tage.map((d) => getPlannedWorkoutsByDate(userId, d)))).flat();
  const bestand = rows.filter((w) => w.herkunft !== "standard" && !weg(w)).map(alsZeile);
  const lage = { heute, fahrtage: stand.fahrtage, folgeErlaubt: stand.folgeErlaubt };
  const vorher = regelVerstoesse(bestand, folgen, lage);
  return regelVerstoesse([...bestand, neu], stand.regeln, lage).filter((v) => (v.datum === neu.date && v.titel === neu.title) || verlaengertFolge(v, neu, vorher));
}

/** Was gegen eine Regel steht: an den beruehrten Tagen (und ihren Nachbarn), ohne `daten` im ganzen Plan. */
export async function regelVerstoesseAn(userId: string, heute: string, daten?: readonly string[]): Promise<string[]> {
  const stand = await ladeRegelStand(userId, heute);
  if (!stand) return [];
  const beruehrt = daten ? new Set(daten) : null;
  const zeilen = (await getPlannedWorkouts(userId)).filter((w) => w.herkunft !== "standard" && w.date >= shiftIsoDate(heute, -reichweite(stand.regeln))).map(alsZeile);
  return regelVerstoesse(zeilen, stand.regeln, { heute, fahrtage: stand.fahrtage, folgeErlaubt: stand.folgeErlaubt })
    .filter((v) => !beruehrt || [v.datum, v.bezugDatum, ...(v.folge?.tage ?? [])].some((d) => beruehrt.has(d)))
    .map((v) => v.text);
}

const slotVon = (z: { slot?: string | null }) => z.slot ?? "ganztags";
const LIEGT: Record<string, string> = { am: "am Vormittag", pm: "nach 12 Uhr" };
/** «"Rad locker" jetzt nach 12 Uhr, 17:30». */
const liegtJetzt = (z: RegelZeile) => `"${z.title}" jetzt ${[LIEGT[slotVon(z)], z.startTime].filter(Boolean).join(", ") || "ohne feste Uhrzeit"}`;

const alsTag = (w: Zeile): NormalisierbarerTag => ({
  date: w.date,
  day: weekdayShortZurich(w.date),
  title: w.title,
  detail: w.detail ?? "",
  watchEligible: w.watchEligible ?? false,
  watchSport: w.watchPlan?.sport,
  slot: (w.slot ?? "ganztags") as "am" | "pm" | "ganztags",
  sessionTyp: (w.sessionTyp ?? undefined) as NormalisierbarerTag["sessionTyp"],
  durationMin: w.durationMin ?? undefined,
  arbeitMin: w.arbeitMin ?? null,
});

/**
 * Die Regeln in einem GESPEICHERTEN Plan durchsetzen, ohne Modell. `nurTage`: nur an diesen Tagen
 * (das Edit-Werkzeug raeumt hinter der eigenen Aenderung auf). Steht der Verstoss am Nachbartag,
 * aendert es dort nichts: der Coach nennt ihn und wartet auf ein Ja (R-148). Die Fahrtag-Regel der MX-Athleten setzt streicheKraftAmFahrtagImPlan durch.
 *
 * `tausche`: so oft darf eine harte Einheit noch den Tag wechseln. Danach wird entschaerft.
 */
export async function setzeRegelnImPlanDurch(userId: string, heute: string, nurTage?: readonly string[], tausche = 5): Promise<string[]> {
  const stand = await ladeRegelStand(userId, heute);
  const regeln = (stand?.regeln ?? []).filter((r) => r !== MX_KRAFT_REGEL);
  if (!stand || regeln.length === 0) return [];
  const [rows, termine] = await Promise.all([getPlannedWorkouts(userId), ladeGemeinsameTermine(userId, heute, shiftIsoDate(heute, 20))]);
  const terminTage = new Set(aktiveTerminTage(termine));
  const nah = nurTage ? new Set(nurTage) : null;
  const sicht = rows.filter((w) => w.herkunft !== "standard" && w.date >= shiftIsoDate(heute, -reichweite(regeln)));
  const zeilen = sicht.map((w) => ({
    ...alsZeile(w),
    fest: terminTage.has(w.date) || (w.date === heute && stand.heuteGemacht && !einheitPasst(alsZeile(w), "kraft")) || (nah != null && !nah.has(w.date)),
  }));
  const lage = { heute, fahrtage: stand.fahrtage, puls: stand.puls, folgeErlaubt: stand.folgeErlaubt };
  const ersatz = {
    // Fuer die Rechnung genuegen Titel und Typ; geschrieben wird unten aus der Zeile der Datenbank.
    leichteKraft: (z: (typeof zeilen)[number]) => ({ ...z, title: "Kraft leicht" }),
    locker: (z: (typeof zeilen)[number]) => ({ ...z, title: "Lockere Einheit", sessionTyp: "z1z2", arbeitMin: null }),
  };
  const r = setzeRegelnDurch(zeilen, regeln, lage, ersatz);
  /** Wegen einer Regel locker, weil sie dort nicht stehen darf. Ein ausgeschlossener Test (Art "ohne") hat nirgends Platz. */
  const ohnePlatz = (g: { was: string; regel: SkelettRegel }) => g.was === "locker" && g.regel.art !== "ohne";
  // ZUERST VERLEGEN: muesste eine harte Einheit locker werden, sucht der Planlauf ihr einen anderen Tag
  // derselben Woche. Ein Tausch nach dem anderen, jeder auf dem Stand, den der davor hinterlaesst.
  if (!nah && tausche > 0 && r.geaendert.some(ohnePlatz)) {
    const { pruef } = await ladeBilanzen(userId, heute);
    const mitTausch = setzeRegelnDurch(zeilen, regeln, lage, { ...ersatz, verlege: (zs, datum, behoben) => verlegeReiz(zs, datum, pruef.kontext, behoben) });
    const erster = mitTausch.geaendert.find((g) => g.weg);
    if (erster?.weg) {
      const { op, zeile, auf } = erster.weg;
      const grund = regelText(erster.regel);
      const konflikt = await (await import("./planAenderungNetz")).brichtVorgabe(userId, op, heute);
      if (!konflikt && (await tauscheImPlan(userId, op, zeile, { quelle: "athlet", grund: `Deine feste Regel: ${grund}`, melden: true }))) {
        return [`${erster.datum}: "${erster.vorher}" steht neu am ${auf} — feste Regel des Athleten: ${grund}.`, ...(await setzeRegelnImPlanDurch(userId, heute, undefined, tausche - 1))];
      }
    }
  }
  const hinweise: string[] = [];
  const { bestEffortRemoveFromWatch } = await import("./planEditTool");
  for (const vorher of zeilen) {
    const nachher = r.zeilen.find((z) => z.id === vorher.id);
    if (nachher && nachher.title === vorher.title && nachher.detail === vorher.detail && nachher.watchZiele === vorher.watchZiele) continue;
    // Der Stand von eben kann ueberholt sein: geaendert wird nur, was noch so dasteht.
    const alt = (await getPlannedWorkoutsByDate(userId, vorher.date)).find((w) => w.id === vorher.id && !w.pinned && w.title === vorher.title);
    if (!alt) continue;
    const aenderung = r.geaendert.find((g) => g.datum === vorher.date && g.vorher === vorher.title);
    const regel = aenderung?.regel;
    const grund = regel ? regelText(regel) : "feste Regel";
    await bestEffortRemoveFromWatch(userId, alt);
    const basis = { day: weekdayShortZurich(alt.date), slot: alt.slot ?? "ganztags", vereinbart: false, note: `Angepasst: ${grund}`.slice(0, 120) };
    const vorgang = { quelle: "athlet" as const, grund: `Deine feste Regel: ${grund}`, melden: true };
    if (!nachher) {
      await mitPlanProtokoll(userId, vorgang, async () => {
        await deletePlannedWorkoutByDate(userId, alt.date, alt.slot);
        if ((await getPlannedWorkoutsByDate(userId, alt.date)).length === 0) {
          await setPlannedWorkout(userId, alt.date, { ...basis, slot: "ganztags", title: "Ruhetag", detail: "Kein Training an diesem Tag.", watchPlan: null, sessionTyp: "ruhe", durationMin: 0 });
        }
      });
      hinweise.push(`${alt.date}: "${alt.title}" gestrichen — feste Regel des Athleten: ${grund}.`);
      continue;
    }
    const neu =
      nachher.title === vorher.title
        ? { ...alsTag(alt), detail: nachher.detail ?? "" }
        : aenderung?.was === "locker"
          ? lockerStattHart(alsTag(alt))
          : leichteKraftStatt(alsTag(alt), { art: "folgetag" });
    await mitPlanProtokoll(userId, vorgang, async () => {
      // Hat niemand nach einem anderen Tag gesucht (im Chat, nach dem letzten Tausch), sagt das Protokoll nur, dass der Reiz fehlt.
      if (!nah && tausche > 0 && aenderung && ohnePlatz(aenderung)) vermerkeVerfall(alt.date, verfallOhnePlatz(alt.date, alt.title, "regel"));
      await setPlannedWorkout(userId, alt.date, {
        ...basis,
        title: neu.title,
        detail: neu.detail,
        watchPlan: alt.watchPlan ? { sport: alt.watchPlan.sport, steps: [] } : null,
        sessionTyp: neu.sessionTyp ?? alt.sessionTyp,
        durationMin: neu.durationMin ?? null,
        arbeitMin: neu.arbeitMin ?? null,
      });
    });
    hinweise.push(`${alt.date}: "${alt.title}" angepasst — feste Regel des Athleten: ${grund}.`);
  }

  // Was zur falschen Zeit lag, wandert in sein Zeitfenster: die Einheiten eines Tages zusammen oder
  // gar nicht, sonst laegen zwei auf derselben Tageshaelfte. Der Inhalt bleibt, die Uhr kennt nur den Tag.
  const umgelegt = zeilen.flatMap((vorher) => {
    const nachher = r.zeilen.find((z) => z.id === vorher.id);
    return nachher && (slotVon(nachher) !== slotVon(vorher) || (nachher.startTime ?? null) !== (vorher.startTime ?? null)) ? [{ vorher, nachher }] : [];
  });
  for (const tag of new Set(umgelegt.map((u) => u.vorher.date))) {
    const paare = umgelegt.filter((u) => u.vorher.date === tag);
    const stehen = await getPlannedWorkoutsByDate(userId, tag);
    if (!paare.every((u) => stehen.some((w) => w.id === u.vorher.id && !w.pinned && slotVon(w) === slotVon(u.vorher)))) continue;
    const regel = r.geaendert.find((g) => g.datum === tag && g.was === "zeit")?.regel;
    const grund = regel ? regelText(regel) : "feste Regel";
    await mitPlanProtokoll(userId, { quelle: "athlet", grund: `Deine feste Regel: ${grund}`, melden: true }, () =>
      tauschePlannedWorkouts(userId, paare.map((u) => ({ id: u.vorher.id, vonDate: tag, date: tag, slot: slotVon(u.nachher), startTime: u.nachher.startTime ?? null, vereinbart: false }))),
    );
    hinweise.push(`${tag}: ${paare.map((u) => liegtJetzt(u.nachher)).join(", ")} — feste Regel des Athleten: ${grund}.`);
  }
  return hinweise;
}
