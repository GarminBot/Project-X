// Das Laden zur Rangfolge (lib/planAenderung.ts): der Stand aus der Datenbank, durchgespielt und
// geprueft, BEVOR etwas geschrieben wird. Dieselbe Rechnung wie /plan, Neuaufbau und Netz
// (lib/planPruefKontext.ts baueWochenKontext, lib/planSanity.ts pruefePlan).
//
// Getrennt vom reinen Modul, weil hier die Datenbank haengt. Werkzeuge laden diese Datei dynamisch
// (tests/werkzeugImportKreis.test.mjs).

import type { MakroAbweichung } from "@/db/schema";
import { normalisiereBeschwerden, offeneBeschwerden } from "./beschwerden";
import { getAthleteProfile, getCoachMessages, updateAthleteProfile } from "./repo";
import type { FadenZeile } from "./engines/gespraechsFaden";
import { umfangZustimmung, type Grenze, type Zustimmung } from "./engines/umfangZustimmung";
import { fragtVorKuerzen, stehtDa, zitatBelegt } from "./festeRegelnPruefung";
import { mitAbweichungen } from "./makroplan";
import { trainerGeklaert } from "./planVorgabe";
import { fehlenderFixTermin } from "./planNormalize";
import { aktiveTerminTage } from "./partnerTermine";
import { baueWochenKontext } from "./planPruefKontext";
import { pruefePlan, umfangKontextAus, wochenBilanzenFuer, type Befund, type PruefKontext } from "./planSanity";
import { nochOffen, reizHinweis, reizLuecken, reizSperre, type ReizLuecke } from "./reizLuecke";
import { startzeitText } from "./planStartzeit";
import { shiftIsoDate, weekdayShortZurich, wochenMontag } from "./time";
import { umfangVarianten } from "./umfangVarianten";
import { grundlageText, hebtDarueber, nichtAusgeplant, NUR_GERECHNETE, offeneWoche, standText, vergleichText, wochenStand, type WochenStand } from "./wochenStand";
import { ladeBilanzen } from "./wochenvertragNetz";
import { nimmtNochmalsHeraus } from "./lastKuerzung";
import { laufendeMassnahme } from "./massnahmeHorizont";
import {
  ablehnungsText,
  beruehrteTage,
  entscheide,
  MEHR_WILL_ER,
  neueVerstoesse,
  OHNE_HISTORIE,
  quelleDerOperation,
  rechnungsText,
  skelettNach,
  spieleDurch,
  standJetztText,
  stufeDesBefunds,
  ueberDieWoche,
  varianten,
  type Entscheid,
  type PlanOperation,
  type PlanZeile,
  type UmfangFrage,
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
    const rechnung = await ladeRechnung(userId, heute);
    const { zeilen, rechne, massnahme, regeln, kontext, terminTage, schmerzt } = rechnung;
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

    // Den Verlauf nur laden, wenn es etwas zu belegen gibt: ein Zitat, oder sein Ja zu einer vollen Woche.
    // Ohne beides geht auch nichts gegen den Trainer durch.
    const imChat = athletenText !== undefined && !vomCoach;
    const mitZitat = plan.some((o) => o.aufWunsch);
    const verlauf = mitZitat || (imChat && neu.some(ueberDieWoche)) ? await getCoachMessages(userId, 2, 60).catch(() => []) : [];
    const seine = mitZitat ? [...verlauf.filter((m) => m.role === "user").map((m) => m.content), athletenText ?? ""] : [];
    const zitiert = (o: PlanOperation): boolean => o.aufWunsch != null && zitatBelegt(o.aufWunsch, seine);
    const zusagen = imChat ? wochenZusagen(rechnung, plan, neu, mitSeiner(verlauf, athletenText)) : KEINE_ZUSAGEN;
    const entscheid = entscheide(neu, plan, (o, b) => zitiert(o) || zugesagt(b, zusagen), trainerGeklaert(verlauf, athletenText));
    if (entscheid.sperrt.length === 0) return { ablehnung: null, genannt: entscheid.genannt, ...(luecken.length > 0 ? { luecken } : {}) };

    const frage = imChat ? umfangFrage(rechnung, plan, entscheid.sperrt, zusagen) : undefined;
    const falschesZitat = plan.some((o) => o.aufWunsch && !zitiert(o) && !(frage && stehtDa(o.aufWunsch, seine)))
      ? "\nDas Zitat in aufWunsch steht so nicht in seinen Nachrichten — frag ihn, ob er es trotzdem will."
      : "";
    const wochen = entscheid.sperrt.flatMap((b) => ((b.art === "umfang" || frage) && b.datum ? [b.datum] : []));
    const minuten = wochen.length > 0 ? { gerechnet: gerechnet(rechnung, plan, wochen), nur: NUR_GERECHNETE, frage } : undefined;
    return { ablehnung: ablehnungsText(entscheid, auswege(rechnung, plan, entscheid, heute, vomCoach), vomCoach, minuten) + falschesZitat, genannt: [] };
  } catch (err) {
    console.error(`Planaenderung: Vorpruefung fuer ${userId} fehlgeschlagen:`, err);
    return FREI;
  }
}

// ── WAS DIE WOCHE TRAEGT, RECHNET DER CODE (lib/wochenStand.ts, 28.12.2026) ─

type Rechnung = Awaited<ReturnType<typeof ladeRechnung>>;

/** Die Woche, wie diese Operationen sie hinterlassen. */
function standNach(r: Rechnung, ops: readonly PlanOperation[], montag: string): WochenStand | null {
  const k = umfangKontextAus(r.kontext(ops));
  return k ? wochenStand(r.rechne(ops).zeilen, k, montag) : null;
}

// ── SEIN JA ZU EINER VOLLEN WOCHE (lib/engines/umfangZustimmung.ts, 29.12.2026) ─

type Zusagen = ReadonlyMap<string, Zustimmung>;
const KEINE_ZUSAGEN: Zusagen = new Map();
const zugesagt = (b: Befund, zusagen: Zusagen): boolean => ueberDieWoche(b) && zusagen.get(b.datum ?? "") === "ja";

/** Das Gespraech samt seiner Nachricht. Meist ist sie schon gespeichert, doppelt schadet sie nicht. Fehlte sie, gaelte das «ja» davor, obwohl er gerade «doch nicht» schreibt. */
const mitSeiner = (verlauf: readonly FadenZeile[], athletenText: string): FadenZeile[] =>
  verlauf.at(-1)?.role === "user" && verlauf.at(-1)?.content === athletenText ? [...verlauf] : [...verlauf, { role: "user", content: athletenText, createdAt: new Date() }];

/** Was diese vollen Wochen tragen und hoechstens tragen duerfen, je Montag, die ganze Woche vor der einzelnen Sportart. */
function volleWochen(r: Rechnung, ops: readonly PlanOperation[], befunde: readonly Befund[]): Map<string, Grenze[]> {
  const je = new Map<string, Grenze[]>();
  for (const b of befunde.filter(ueberDieWoche).sort((x, y) => Number(x.sport != null) - Number(y.sport != null))) {
    if (!b.datum) continue;
    // Eine Vorgabe steht in Stunden da, auf eine Stelle gerundet: die Minuten kommen aus der Rechnung.
    const v = b.vorgabe;
    const g = v ? { minuten: standNach(r, ops, b.datum)?.minuten ?? Math.round(v.ist * 60), hoechstens: Math.round(v.soll * 60) } : { minuten: b.minuten ?? 0, hoechstens: b.hoechstens ?? 0 };
    je.set(b.datum, [...(je.get(b.datum) ?? []), g]);
  }
  return je;
}

/**
 * Hat er den vollen Wochen dieser Aenderung eben zugestimmt? Jede Woche einzeln. Nur im Gespraech: eine
 * automatische Runde und seine KI-App bringen keinen `athletenText` mit, dort hat er nichts gesagt.
 */
function wochenZusagen(r: Rechnung, ops: readonly PlanOperation[], neu: readonly Befund[], verlauf: readonly FadenZeile[]): Zusagen {
  const zeile = (z: PlanZeile): string => JSON.stringify([z.date, z.title, z.durationMin ?? null]);
  const war = new Set(r.zeilen.map(zeile));
  const neue = r.rechne(ops).zeilen.filter((z) => !war.has(zeile(z)));
  return new Map(
    [...volleWochen(r, ops, neu)].map(([montag, grenzen]): [string, Zustimmung] => {
      const einheiten = neue.filter((z) => wochenMontag(z.date) === montag).flatMap((z) => (z.durationMin ? [z.durationMin] : []));
      return [montag, umfangZustimmung(verlauf, { jetzt: standNach(r, [], montag)?.minuten ?? null, grenzen, einheiten }, new Date())];
    }),
  );
}

/** Stehen ihm nur Minuten der Woche im Weg? Dann kann er sie mit einem Knopf freigeben. Hoechstens 20 Zeichen, sonst kuerzt ihn WhatsApp. */
function umfangFrage(r: Rechnung, ops: readonly PlanOperation[], sperrt: readonly Befund[], zusagen: Zusagen): UmfangFrage | undefined {
  if (sperrt.length === 0 || !sperrt.every(ueberDieWoche)) return undefined;
  const [erste, ...weitere] = volleWochen(r, ops, sperrt).values();
  return erste ? { knopf: weitere.length > 0 ? "Trotzdem so" : `Trotzdem ${erste[0].minuten} Min`, unklar: [...zusagen.values()].includes("unklar") } : undefined;
}

/** Je Woche ein Satz: jetzt, mit der Aenderung (falls es eine gibt), hoechstens. Danach einmal, worauf die Grenze beruht. */
function gerechnet(r: Rechnung, ops: readonly PlanOperation[], wochen: readonly string[]): string[] {
  const k = umfangKontextAus(r.kontext(ops));
  const staende = [...new Set(wochen)].sort().map((montag) => ({ stand: standNach(r, ops, montag), offen: k ? offeneWoche(k, montag) : { montag, grenze: null, vorgegeben: false } }));
  const grundlage = grundlageText(staende.map(({ stand, offen }) => stand ?? offen));
  return [
    ...staende.map(({ stand, offen }) => (!stand ? nichtAusgeplant(offen) : ops.length > 0 ? vergleichText(standNach(r, [], stand.montag), stand) : standText(stand))),
    ...(grundlage ? [grundlage] : []),
  ];
}

/**
 * Hoechstens zwei Auswege, jeder durch dieselbe Pruefung gelaufen und mit der Summe der Woche danach.
 * Aendert der Coach von sich aus, gibt es sie nur beim Umfang: dort rechnete er sich sonst selbst einen aus.
 */
function auswege(r: Rechnung, ops: readonly PlanOperation[], e: Entscheid, heute: string, vomCoach: boolean): string[] {
  const gehtDurch = (o: readonly PlanOperation[]): boolean => {
    const { neu, regeln } = r.rechne(o);
    return neu.length === 0 && regeln.length === 0;
  };
  const wochen = [...new Set(e.sperrt.flatMap((b) => (b.art === "umfang" && b.datum ? [b.datum] : [])))];
  const summe = (o: readonly PlanOperation[]): string => {
    const staende = wochen.flatMap((montag) => standNach(r, o, montag) ?? []);
    return staende.length > 0 ? ` → ${staende.map(standText).join("; ")}` : "";
  };
  if (vomCoach && wochen.length === 0) return [];
  const platz = umfangVarianten({
    ops,
    vorher: r.zeilen,
    nachher: r.rechne(ops).zeilen,
    heute,
    sperrt: e.sperrt,
    hauptsport: umfangKontextAus(r.kontext(ops))?.jeSportart?.hauptsport ?? null,
    istFest: (z) => r.terminTage.has(z.date),
    gehtDurch,
  }).map((v) => `${v.text}${summe(v.ops)}`);
  // Zuerst sein Wunsch unveraendert, dann die gewuenschte Einheit kuerzer, zuletzt faellt etwas weg.
  const eigene = varianten({ ops, zeilen: r.zeilen, heute, sperrt: e.sperrt, gehtDurch, summe: wochen.length > 0 ? summe : undefined });
  return [...platz.slice(0, 1), ...eigene, ...platz.slice(1)].slice(0, 2);
}

/**
 * Nur rechnen (nurPruefen): was traegt die Woche, wenn er zustimmt, und ginge es durch? Schreibt nichts.
 * Gerechnet wird darum als SEINE Aenderung, auch wenn der Vorschlag vom Coach kommt.
 *
 * Ohne Operationen: was diese und die naechste Woche tragen und hoechstens tragen duerfen. In der
 * Gespraechsprobe erfand der Coach auf «wie viel darf ich hoechstens?» eine Aenderung, die keine war,
 * bekam keine Zahl zurueck und rechnete sich selbst eine aus (29.12.2026).
 *
 * `athletenText`: er schreibt gerade mit. Dann steht dabei, womit er eine volle Woche freigibt, und ob er
 * es eben getan hat: sonst fragte der Coach nach dem Ja noch einmal.
 */
export async function rechneDurch(userId: string, ops: readonly PlanOperation[], heute: string, athletenText?: string): Promise<string> {
  const plan = ops.filter((o) => AENDERT_DEN_PLAN.has(o.action ?? "")).map((o): PlanOperation => ({ ...o, ...(o.action === "set" ? { detail: o.detail?.trim() || o.title } : {}), vereinbart: undefined, aufWunsch: undefined }));
  if (plan.length === 0 && ops.length > 0) return "Nichts geändert, nur durchgerechnet. Zu rechnen gibt es nur bei set, edit, move, swap und clear etwas.";
  try {
    const r = await ladeRechnung(userId, heute);
    const staende = plan.map((_, i) => JSON.stringify(r.rechne(plan.slice(0, i + 1)).zeilen));
    const ohneWirkung = plan.flatMap((o, i) => (staende[i] === (i === 0 ? JSON.stringify(r.rechne([]).zeilen) : staende[i - 1]) ? [`${o.action} am ${o.date ?? "?"}`] : []));
    if (ohneWirkung.length === plan.length) {
      const montag = wochenMontag(heute);
      const wochen = plan.length > 0 ? [...beruehrteTage(plan)].filter((d) => d >= heute).map(wochenMontag) : [montag, shiftIsoDate(montag, 7)];
      return standJetztText(ohneWirkung, gerechnet(r, [], wochen), athletenText !== undefined ? `${MEHR_WILL_ER} ${NUR_GERECHNETE}` : NUR_GERECHNETE);
    }
    const { neu, regeln } = r.rechne(plan);
    const zusagen = athletenText !== undefined && neu.some(ueberDieWoche) ? wochenZusagen(r, plan, neu, mitSeiner(await getCoachMessages(userId, 2, 60).catch(() => []), athletenText)) : KEINE_ZUSAGEN;
    const e = entscheide(neu, plan, (_, b) => zugesagt(b, zusagen));
    const wochen = [...beruehrteTage(plan)].filter((d) => d >= heute).map(wochenMontag);
    const darueber = Math.max(0, ...wochen.map((montag) => hebtDarueber(standNach(r, [], montag), standNach(r, plan, montag))));
    return rechnungsText({
      gerechnet: gerechnet(r, plan, wochen),
      darueber,
      e,
      regeln,
      vorschlaege: e.sperrt.length > 0 ? auswege(r, plan, e, heute, false) : [],
      ohneWirkung,
      nur: NUR_GERECHNETE,
      frage: athletenText !== undefined && regeln.length === 0 ? umfangFrage(r, plan, e.sperrt, zusagen) : undefined,
      zugesagt: e.genannt.some((b) => zugesagt(b, zusagen)),
    });
  } catch (err) {
    console.error(`Planaenderung: Durchrechnen fuer ${userId} fehlgeschlagen:`, err);
    return "Nichts geändert, und durchrechnen ging gerade nicht. Nenn ihm zu diesem Vorschlag keine Wochenminuten.";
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

/**
 * Was das Werkzeug je Operation selbst prueft und `istVerstoss` darum auslaesst: seine festen Regeln und
 * Kraft am Fahrtag. Wer nur rechnet oder einen Ausweg anbietet, muss es trotzdem wissen.
 */
const jeOperation = (b: Befund): boolean => b.festeRegel === true || b.kraftAbstand?.art === "amFahrtag";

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
        bestaetigteWochen: g.bestaetigteWochen,
      }).kontext;

    const alt = g.profile.trainingSkeleton ?? null;
    const vorher = pruefePlan(zeilen, OHNE_HISTORIE, kontextMit(alt));
    const schonGebrochen = new Set(vorher.filter(jeOperation).map((b) => b.text));

    /** Derselbe Aufruf wird mehrmals gefragt (Entscheid, Summe, Auswege): gerechnet wird er einmal. */
    const gemerkt = new Map<string, { zeilen: PlanZeile[]; neu: Befund[]; regeln: Befund[] }>();
    const rechne = (o: readonly PlanOperation[]) => {
      const schluessel = JSON.stringify(o);
      const da = gemerkt.get(schluessel) ?? rechneNeu(o);
      gemerkt.set(schluessel, da);
      return da;
    };
    const rechneNeu = (o: readonly PlanOperation[]): { zeilen: PlanZeile[]; neu: Befund[]; regeln: Befund[] } => {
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
      return {
        zeilen: nachher,
        neu: neueVerstoesse({ vorher, nachher: befunde, zeilenVorher: zeilen, zeilenNachher: nachher, beruehrt: beruehrteTage(o), heute }),
        regeln: befunde.filter((b) => jeOperation(b) && !schonGebrochen.has(b.text)),
      };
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
