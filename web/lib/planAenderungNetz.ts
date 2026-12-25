// Das Laden zur Rangfolge (lib/planAenderung.ts): der Stand aus der Datenbank, durchgespielt und
// geprueft, BEVOR etwas geschrieben wird. Dieselbe Rechnung wie /plan, Neuaufbau und Netz
// (lib/planPruefKontext.ts baueWochenKontext, lib/planSanity.ts pruefePlan).
//
// Getrennt vom reinen Modul, weil hier die Datenbank haengt. Werkzeuge laden diese Datei dynamisch
// (tests/werkzeugImportKreis.test.mjs).

import type { MakroAbweichung } from "@/db/schema";
import { normalisiereBeschwerden, offeneBeschwerden } from "./beschwerden";
import { getAthleteProfile, getCoachMessages, updateAthleteProfile } from "./repo";
import { fragtVorKuerzen, zitatBelegt } from "./festeRegelnPruefung";
import { mitAbweichungen } from "./makroplan";
import { trainerGeklaert } from "./planVorgabe";
import { fehlenderFixTermin } from "./planNormalize";
import { aktiveTerminTage } from "./partnerTermine";
import { baueWochenKontext } from "./planPruefKontext";
import { pruefePlan, wochenBilanzenFuer, type Befund, type PruefKontext } from "./planSanity";
import { nochOffen, reizHinweis, reizLuecken, reizSperre, type ReizLuecke } from "./reizLuecke";
import { startzeitText } from "./planStartzeit";
import { weekdayShortZurich } from "./time";
import { ladeBilanzen } from "./wochenvertragNetz";
import { nimmtNochmalsHeraus } from "./lastKuerzung";
import { laufendeMassnahme } from "./massnahmeHorizont";
import {
  ablehnungsText,
  beruehrteTage,
  entscheide,
  neueVerstoesse,
  OHNE_HISTORIE,
  quelleDerOperation,
  skelettNach,
  spieleDurch,
  stufeDesBefunds,
  varianten,
  type PlanOperation,
  type PlanZeile,
} from "./planAenderung";

export type Vorpruefung = {
  /** Gesetzt: nichts schreiben, das ist die Antwort des Werkzeugs. */
  ablehnung: string | null;
  /** Geht durch, weil er es ausdruecklich so will — der Coach nennt ihm den Konflikt (genanntText). */
  genannt: Befund[];
  /** Geht durch, und einer Woche fehlt danach eine harte Einheit (lib/reizLuecke.ts) — reizFehltNach macht daraus den Hinweis. */
  luecken?: ReizLuecke[];
};
const FREI: Vorpruefung = { ablehnung: null, genannt: [] };
/** Alles ausser der Rueckmeldung ('mark') und dem Schutz ('pin', 'unpin'). */
const AENDERT_DEN_PLAN: ReadonlySet<string> = new Set(["set", "edit", "move", "swap", "clear"]);

/**
 * Spielt die Operationen durch und entscheidet. Eine gescheiterte Pruefung haelt keine Aenderung
 * auf (sie wird protokolliert): die Sperren fuer Gesundheit und feste Regeln prueft das Werkzeug
 * je Operation noch einmal selbst, und der Planlauf prueft den ganzen Plan jede Nacht.
 */
export async function pruefeAenderung(userId: string, ops: readonly PlanOperation[], heute: string, athletenText?: string): Promise<Vorpruefung> {
  const plan = ops.filter((o) => AENDERT_DEN_PLAN.has(o.action ?? ""));
  if (plan.length === 0) return FREI;
  try {
    const { zeilen, rechne, massnahme, regeln, kontext, terminTage, schmerzt } = await ladeRechnung(userId, heute);
    const { neu, zeilen: nachher } = rechne(plan);
    const vomCoach = plan.every((o) => quelleDerOperation(o) === "coach");
    // «Nicht ohne Ruecksprache kuerzen» (Regel "rueckfrage", lib/festeRegeln.ts): dann fragt er zuerst.
    if (vomCoach && fragtVorKuerzen(regeln, heute) && nimmtNochmalsHeraus(zeilen, nachher, heute, zeilen.reduce((bis, z) => (z.date > bis ? z.date : bis), heute))) {
      return {
        ablehnung:
          "NICHT geaendert: er will gefragt werden, bevor etwas kuerzer, leichter oder gestrichen wird (feste Regel). Nenn ihm die Einheit, was du " +
          "kuerzen wuerdest, und den Grund mit seiner Zahl, und frag ihn. Sagt er Ja, ruf das Werkzeug noch einmal mit vereinbart: true auf.",
        genannt: [],
      };
    }
    // Ueber die Last entscheidet die Lastpruefung, einmal fuer sieben Tage (lib/lastKuerzung.ts). Von
    // sich aus nimmt der Coach in dieser Zeit nichts weiter heraus; was ER will, gilt.
    if (massnahme && vomCoach && nimmtNochmalsHeraus(zeilen, nachher, heute, massnahme.bis)) {
      return {
        ablehnung:
          `NICHT geaendert: ueber die Last hat die Lastpruefung am ${massnahme.am} entschieden, das gilt bis ${massnahme.bis} (${massnahme.was}). ` +
          "Von dir aus kommt in dieser Zeit nichts dazu, auch keine kuerzere, leichtere oder gestrichene Einheit. Will ER es so, ruf das Werkzeug " +
          "noch einmal mit vereinbart: true. Ist er krank oder schmerzt etwas, trag das mit dem Werkzeug dafuer ein: der Plan folgt dann.",
        genannt: [],
      };
    }
    // DER MINDESTREIZ GEHT VOR LASTBEGRENZUNG UND OPTIMIERUNG (R-120 Stufe 3, lib/reizLuecke.ts): von sich aus
    // streicht der Coach keine harte Einheit, die in der Woche noch Platz hat. Schmerzt etwas, darf er: Stufe 1.
    // Fehlt damit eine vereinbarte Zahl, steht das schon in `neu`, dann entscheidet die Rangfolge darunter.
    const mitTermin = (zs: readonly PlanZeile[]) => zs.map((z) => ({ ...z, fest: terminTage.has(z.date) }));
    const luecken = reizLuecken({
      vorher: wochenBilanzenFuer(zeilen, kontext([])),
      nachher: wochenBilanzenFuer(nachher, kontext(plan)),
      zeilenVorher: zeilen,
      zeilenNachher: mitTermin(nachher),
      beruehrt: beruehrteTage(plan),
      heute,
      ctx: kontext(plan),
    }).filter((l) => !neu.some((b) => (b.wochenregel === "qualitaet" || b.wochenregel === "vo2max") && b.woche === l.montag));
    const sperre = vomCoach && !schmerzt ? reizSperre(luecken, mitTermin(zeilen), heute, kontext([])) : null;
    if (sperre) return { ablehnung: sperre, genannt: [] };
    if (neu.length === 0) return luecken.length > 0 ? { ...FREI, luecken } : FREI;

    // Den Verlauf nur laden, wenn ein Zitat zu pruefen ist: ohne Zitat geht auch nichts gegen den Trainer durch.
    const verlauf = plan.some((o) => o.aufWunsch) ? await getCoachMessages(userId, 2, 60).catch(() => []) : [];
    const seine = plan.some((o) => o.aufWunsch) ? [...verlauf.filter((m) => m.role === "user").map((m) => m.content), athletenText ?? ""] : [];
    const entscheid = entscheide(neu, plan, (o) => o.aufWunsch != null && zitatBelegt(o.aufWunsch, seine), trainerGeklaert(verlauf, athletenText));
    if (entscheid.sperrt.length === 0) return { ablehnung: null, genannt: entscheid.genannt, ...(luecken.length > 0 ? { luecken } : {}) };

    const vorschlaege = vomCoach ? [] : varianten({ ops: plan, zeilen, heute, sperrt: entscheid.sperrt, gehtDurch: (o) => rechne(o).neu.length === 0 });
    const falschesZitat = plan.some((o) => o.aufWunsch && !zitatBelegt(o.aufWunsch, seine))
      ? "\nDas Zitat in aufWunsch steht so nicht in seinen Nachrichten — frag ihn, ob er es trotzdem will."
      : "";
    return { ablehnung: ablehnungsText(entscheid, vorschlaege, vomCoach) + falschesZitat, genannt: [] };
  } catch (err) {
    console.error(`Planaenderung: Vorpruefung fuer ${userId} fehlgeschlagen:`, err);
    return FREI;
  }
}

/** Der Hinweis zu den Luecken, die nach dem Schreiben noch bestehen: eine Operation kann gescheitert sein. "" ohne eine. */
export async function reizFehltNach(userId: string, heute: string, luecken: readonly ReizLuecke[] | undefined): Promise<string> {
  if (!luecken || luecken.length === 0) return "";
  try {
    return reizHinweis(nochOffen(luecken, (await ladeBilanzen(userId, heute)).bilanzen));
  } catch (err) {
    console.error(`Planaenderung: fehlende harte Einheit fuer ${userId} nicht pruefbar:`, err);
    return "";
  }
}

/** Was er gegen den vorgegebenen Plan ausdruecklich so wollte, als Abweichungen des Makroplans. */
export const abweichungenAus = (genannt: readonly Befund[], wortlaut?: string): Omit<MakroAbweichung, "am">[] =>
  genannt.flatMap((b) => (b.vorgabe && b.datum ? [{ montag: b.datum, was: b.vorgabe.was, soll: b.vorgabe.soll, ist: b.vorgabe.ist, ...(wortlaut ? { wortlaut } : {}) }] : []));

/**
 * Haelt fest, was er anders wollte als der vorgegebene Plan (lib/makroplan.ts): Soll und Ist stehen
 * danach nebeneinander, und kein Lauf dreht es zurueck. `gesetztAm` bleibt, sonst baute der Planlauf
 * den eben geaenderten Plan neu. True, wenn es gespeichert ist.
 */
export async function speichereAbweichungen(userId: string, neu: readonly Omit<MakroAbweichung, "am">[], heute: string): Promise<boolean> {
  if (neu.length === 0) return false;
  try {
    const skelett = (await getAthleteProfile(userId)).trainingSkeleton;
    if (!skelett?.makroplan) return false;
    const makroplan = mitAbweichungen(skelett.makroplan, neu.map((a) => ({ ...a, am: heute })));
    if (JSON.stringify(makroplan) === JSON.stringify(skelett.makroplan)) return false;
    await updateAthleteProfile(userId, { trainingSkeleton: { ...skelett, makroplan } });
    return true;
  } catch (err) {
    console.error(`Planaenderung: Abweichung vom Makroplan fuer ${userId} nicht vermerkt:`, err);
    return false;
  }
}

/**
 * Dieselbe Rechnung fuer die Netze der Nacht (lib/wochenvertragNetz.ts): bricht ihre Aenderung eine
 * Abmachung oder die Sicherheit, die vorher hielt? Dann setzt das Netz aus — eine tiefere Stufe
 * aendert nie still, was eine hoehere gesetzt hat. Gibt den Konflikt zurueck, null = frei. Eine
 * gescheiterte Pruefung haelt das Netz nicht auf: es rechnet mit demselben Kontext schon selbst.
 */
export async function brichtVorgabe(userId: string, op: PlanOperation, heute: string): Promise<string | null> {
  try {
    return (await neuGebrochen(userId, [op], heute)).find((b) => b.stufe <= 2)?.text ?? null;
  } catch (err) {
    console.error(`Planaenderung: Pruefung eines Netzes fuer ${userId} fehlgeschlagen:`, err);
    return null;
  }
}

/** Alles, was diese Operationen zusammen neu braechen, mit der Stufe der Rangfolge. Wirft, wenn sich der Plan nicht laden laesst. */
export async function neuGebrochen(userId: string, ops: readonly PlanOperation[], heute: string): Promise<{ stufe: number; text: string }[]> {
  const { rechne } = await ladeRechnung(userId, heute);
  return rechne(ops).neu.map((b) => ({ stufe: stufeDesBefunds(b), text: b.text }));
}

/** Die Zeilen ab heute, die Rechnung «was bricht diese Aenderung neu?» darauf, die Massnahme der Lastpruefung, die gerade gilt, und seine festen Regeln. */
async function ladeRechnung(userId: string, heute: string) {
    const { g, rows, termine } = await ladeBilanzen(userId, heute);
    // Ein Platzhalter aus dem Standardplan ist keine Planung — wie im Netz.
    const zeilen: PlanZeile[] = rows
      .filter((w) => w.date >= heute && w.herkunft !== "standard")
      .map((w) => ({
        id: w.id,
        date: w.date,
        title: w.title,
        detail: w.detail ?? "",
        durationMin: w.durationMin,
        arbeitMin: w.arbeitMin,
        sessionTyp: w.sessionTyp,
        slot: w.slot,
        startTime: w.startTime,
        pinned: w.pinned,
        outcome: w.outcome,
        watchSport: w.watchPlan?.sport ?? null,
      }));

    const kontextMit = (skelett: typeof g.profile.trainingSkeleton): PruefKontext =>
      baueWochenKontext({
        profile: { ...g.profile, trainingSkeleton: skelett },
        races: g.races,
        heute,
        vergangen: rows.filter((w) => w.date < heute).map((w) => ({ ...w, detail: w.detail ?? "" })),
        aktivitaeten: g.activities,
        krankheit: g.krankheit,
        terminTage: aktiveTerminTage(termine),
        rennserien: g.rennserien,
      }).kontext;

    const alt = g.profile.trainingSkeleton ?? null;
    const vorher = pruefePlan(zeilen, OHNE_HISTORIE, kontextMit(alt));

    const rechne = (o: readonly PlanOperation[]): { zeilen: PlanZeile[]; neu: Befund[] } => {
      const skelett = skelettNach(alt, o);
      const nachher = spieleDurch(zeilen, o, heute, (date, amTag) => {
        const f = fehlenderFixTermin(amTag, skelett, weekdayShortZurich(date), termine.filter((t) => t.datum === date), date);
        // Nur, wo das Werkzeug ihn auch eintragen kann: neben einer Ganztags-Einheit ist kein Platz.
        const belegt = new Set(amTag.map((z) => z.slot ?? "ganztags"));
        if (!f || belegt.has("ganztags")) return null;
        const wunsch = f.startTime && Number(f.startTime.slice(0, 2)) < 12 ? "am" : "pm";
        const slot = !belegt.has(wunsch) ? wunsch : wunsch === "am" ? "pm" : "am";
        if (belegt.has(slot)) return null;
        return {
          date,
          title: f.titel,
          detail: f.detail,
          sessionTyp: f.sessionTyp,
          durationMin: f.dauerMin,
          slot,
          startTime: f.startTime ?? startzeitText({ title: f.titel, detail: f.detail, slot, day: weekdayShortZurich(date) }),
          pinned: false,
        };
      });
      const befunde = pruefePlan(nachher, OHNE_HISTORIE, kontextMit(skelett));
      return { zeilen: nachher, neu: neueVerstoesse({ vorher, nachher: befunde, zeilenVorher: zeilen, zeilenNachher: nachher, beruehrt: beruehrteTage(o), heute }) };
    };

    return {
      zeilen,
      rechne,
      massnahme: laufendeMassnahme(g.profile.lastMassnahme, heute),
      regeln: alt?.festeRegeln,
      /** Der Pruef-Kontext, wie ihn diese Operationen hinterlassen (eine Abmachung kann mitgehen). */
      kontext: (o: readonly PlanOperation[]) => kontextMit(skelettNach(alt, o)),
      terminTage: new Set(aktiveTerminTage(termine)),
      schmerzt: offeneBeschwerden(normalisiereBeschwerden(g.profile.beschwerden)).length > 0,
    };
}
