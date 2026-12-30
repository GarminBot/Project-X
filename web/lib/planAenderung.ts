// EIN Weg fuer jede Planaenderung: Rangfolge und Entscheid.
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», 22.12.2026) ────────────
// Aenderungen aus dem Chat gingen direkt in planned_workouts. Dreizehn Pruefungen liefen erst
// danach und haengten ihr Ergebnis als «ACHTUNG» an die Antwort: gespeichert war es schon, und ob
// der Coach es korrigierte oder erwaehnte, entschied das Modell. Jetzt wird jede Aenderung zuerst
// auf einer KOPIE der Zeilen durchgespielt, die ganze betroffene Woche geht durch denselben
// Validator wie /plan und Neuaufbau (lib/planSanity.ts pruefePlan), und erst dann wird geschrieben.
//
// ── DIE RANGFOLGE ───────────────────────────────────────────────────────────
//   1 Sicherheit             Krankheit, Beschwerden, Warnsymptome
//   2 ausdrueckliche Vorgabe Trainer, Wochenskelett, Verfuegbarkeit, Abmachungen
//   3 Mindestreize           Qualitaet wird verschoben oder verkleinert, nicht gestrichen
//   4 Lastbegrenzung         Umfang, Abstand harter Tage, Dichte
//   5 Optimierung            Abwechslung, Feinschliff
// Eine tiefere Stufe aendert nie still, was eine hoehere gesetzt hat: sie fragt zurueck und nennt
// die Werte. Sicherheit hebt kein Wunsch auf.
//
// Gezaehlt wird nur, was die Aenderung NEU bricht. Ein Plan, der schon vorher eine Warnung trug,
// waere sonst nicht mehr zu aendern — auch nicht zum Besseren.
//
// Rein, ohne Datenbank. Das Laden macht lib/planAenderungNetz.ts.

import type { SkelettEintrag, TrainingSkeleton, Wochentag } from "@/db/schema";
import { arbeitMinFuer, reizArtDesTyps } from "./reiz";
import { istSessionTyp, sessionTypAusText, type SessionTyp } from "./gating";
import type { AenderungsQuelle, Stufe } from "./aenderungsQuelle";
import type { Befund, PruefbarerTag, pruefePlan } from "./planSanity";
import { aufgeloest, nurWorte, platzFuerVerschiebung, steht, tauschZiele, uhrzeitAmPlatz } from "./planTausch";
import { mergeSkelett, mitAusfall, rolleAusSessionTyp } from "./skeleton";
import { STARTWERTE } from "./startwerte";
import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { shiftIsoDate, weekdayShortZurich, wochenMontag } from "./time";

/** Ohne Vergleich mit der Historie: diese Befunde sind Hinweise und halten nichts auf (istVerstoss). */
export const OHNE_HISTORIE = { einheiten: 0, gruppen: [] } as unknown as Parameters<typeof pruefePlan>[1];

export const STUFEN_NAME: Record<Stufe, string> = {
  1: "Sicherheit",
  2: "ausdrückliche Vorgabe",
  3: "Mindestreize",
  4: "Lastbegrenzung",
  5: "Optimierung",
};

/** Was das Modell selbst falsch geschrieben hat: das richtet es selbst, statt den Athleten zu fragen. */
const INHALT: ReadonlySet<Befund["art"]> = new Set<Befund["art"]>(["test", "zielwert", "arbeitszeit"]);

/**
 * Vergleiche mit dem, was er bisher trainiert hat. Der Validator nennt sie selbst «Hinweise, keine
 * Urteile: eine bewusste Steigerung oder eine Absprache koennen genauso aussehen» — sie halten
 * keine Aenderung auf.
 */
const NUR_VERGLEICH: ReadonlySet<Befund["art"]> = new Set<Befund["art"]>(["tempo", "puls", "volumen", "dauer", "tonalitaet", "kontinuitaet"]);

/** Auf welcher Stufe der Rangfolge steht, was dieser Befund verletzt? */
export function stufeDesBefunds(b: Pick<Befund, "art" | "wochenregel" | "kraftAbstand" | "abstand" | "rennserie" | "woche">): Stufe {
  switch (b.art) {
    case "gesundheit":
      return 1;
    case "pflichttermin":
      return 2;
    case "struktur":
      if (b.rennserie) return 4;
      return b.wochenregel === "langerLauf" ? 3 : 2;
    case "kraft":
      return b.kraftAbstand || !b.woche ? 4 : 3;
    case "intensitaet":
      return b.wochenregel ? 2 : 4;
    case "umfang":
      return 4;
    default:
      return 5;
  }
}

/** Haelt dieser Befund eine Aenderung auf? Hinweise, Vergleiche und der weiche lange Lauf (Fynn, 17.11.2026) nicht. */
export function istVerstoss(b: Befund): boolean {
  if (b.stufe === "hinweis" || NUR_VERGLEICH.has(b.art)) return false;
  if (b.wochenregel === "langerLauf") return false;
  // Die festen Regeln prueft das Werkzeug je Operation, mit eigener Reihenfolge (lib/festeRegelnNetz.ts).
  if (b.festeRegel) return false;
  // Ebenso Kraft am Fahrtag: neue lehnt das Werkzeug je Operation ab, stehende raeumt es danach weg
  // oder meldet sie, wenn sie abgemacht ist.
  return b.kraftAbstand?.art !== "amFahrtag";
}

/** «Fehlt in der Woche» — das kann nur verschulden, wer eine ausgeplante Woche aendert. */
const fehltInDerWoche = (b: Befund) => b.woche != null && !b.kraftAbstand && (b.art === "kraft" || b.wochenregel != null);

// ── DIE SIMULATION ──────────────────────────────────────────────────────────

/** Eine Planzeile, wie die Simulation sie braucht. */
export type PlanZeile = PruefbarerTag & {
  id?: string | null;
  slot?: string | null;
  pinned?: boolean | null;
  /** Das Rennen aus dem Kalender (R-155). Es steht so fest wie ein Vereinstermin: Datum und Absage stehen dort. */
  rennen?: boolean;
};

/** Nur, was die Simulation liest — die Eingabe des Werkzeugs erfuellt es. */
export type PlanOperation = {
  action?: string;
  date?: string;
  toDate?: string;
  toSlot?: string;
  slot?: string;
  title?: string;
  detail?: string;
  durationMin?: number;
  arbeitMin?: number;
  startTime?: string;
  sessionTyp?: string;
  watchSport?: string | null;
  vereinbart?: boolean;
  jedeWoche?: boolean;
  fixFaelltAus?: boolean;
  outcomeNote?: string;
  aufWunsch?: string;
};

const slotVon = (z: { slot?: string | null }) => z.slot ?? "ganztags";
const typVon = (op: PlanOperation): SessionTyp =>
  istSessionTyp(op.sessionTyp) ? op.sessionTyp : sessionTypAusText((op.title ?? "").trim(), (op.detail ?? "").trim());

export const ruhetag = (date: string, pinned = false): PlanZeile => ({
  date,
  title: "Ruhetag",
  detail: "Kein Training an diesem Tag.",
  sessionTyp: "ruhe",
  durationMin: 0,
  arbeitMin: null,
  slot: "ganztags",
  startTime: null,
  pinned,
});

/** Die Zeile, die eine Verschiebung meint: mit slot die eine Haelfte, ohne nur, wenn dort genau eine steht. */
export function quelleDerVerschiebung<T extends PlanZeile>(zeilen: readonly T[], op: PlanOperation): T | null {
  const alle = zeilen.filter((z) => z.date === op.date?.trim());
  return (op.slot ? alle.find((z) => slotVon(z) === op.slot) : alle.length === 1 ? alle[0] : null) ?? null;
}

/**
 * Die Zeilen, wie sie nach den Operationen dastuenden — dieselben Regeln, nach denen
 * lib/planEditTool.ts schreibt (ein Tag hat EINE Einheit oder ein am/pm-Paar, ein geraeumter Tag
 * wird Ruhetag, und keine Einheit verschwindet, die niemand genannt hat: lib/planTausch.ts). Was das
 * Werkzeug ablehnt, laesst auch die Simulation weg. `ergaenze` traegt den festen Termin nach, den
 * eine Aenderung verdraengt haette (lib/planNormalize.ts fehlenderFixTermin).
 */
export function spieleDurch(
  zeilen: readonly PlanZeile[],
  ops: readonly PlanOperation[],
  heute: string,
  ergaenze?: (date: string, amTag: PlanZeile[]) => PlanZeile | null,
): PlanZeile[] {
  let stand = zeilen.map((z) => ({ ...z }));
  const amTag = (d: string) => stand.filter((z) => z.date === d);
  const nachtrag = (d: string) => {
    const neu = ergaenze?.(d, amTag(d));
    if (neu) stand.push(neu);
  };
  const ohne = (weg: readonly PlanZeile[]) => (stand = stand.filter((z) => !weg.includes(z)));
  const fuelle = (d: string) => {
    if (amTag(d).length === 0) stand.push(ruhetag(d));
  };
  /** Diese Tage hat ein 'clear' desselben Aufrufs geraeumt: ihr Ruhetag haelt keine Verschiebung auf. */
  const geraeumt = new Set<string>();
  /** Diese Einheiten sollten weg und konnten nicht: nichts darf sie danach ueberschreiben. */
  const geblieben = new Set<PlanZeile>();
  for (const roh of ops) {
    const date = roh.date?.trim();
    if (!date || date < heute) continue;
    // Eine Abmachung aendert der Coach nicht von sich aus: das Werkzeug schreibt es nicht, also zaehlt es auch hier nicht.
    if (abmachungenImWeg(stand.filter((z) => !(z.sessionTyp === "ruhe" && geraeumt.has(z.date))), roh).length > 0) continue;
    const neu = roh.action === "set" || roh.action === "edit" ? aufgeloest(roh, amTag(date)) : null;
    if (neu && "fehlt" in neu) continue;
    const op = neu?.op ?? roh;
    if (op.action === "pin") {
      stand = stand.map((z) => (z.date === date && z.sessionTyp !== "ruhe" && (!op.slot || slotVon(z) === op.slot) ? { ...z, pinned: true } : z));
    } else if (op.action === "unpin") {
      stand = stand.map((z) => (z.date === date ? { ...z, pinned: false } : z));
    } else if (op.action === "move") {
      const quelle = quelleDerVerschiebung(stand, op);
      const ziel = op.toDate?.trim() || date;
      if (!quelle || ziel < heute) continue;
      const platz = platzFuerVerschiebung(amTag(ziel).filter((z) => z !== quelle), quelle, op, geraeumt.has(ziel));
      if ("imWeg" in platz) {
        geblieben.add(quelle);
        continue;
      }
      ohne(platz.weg);
      if (platz.weicht) platz.weicht.zeile.slot = platz.weicht.slot;
      Object.assign(quelle, {
        date: ziel,
        slot: platz.slot,
        startTime: op.startTime !== undefined ? op.startTime.trim() || null : uhrzeitAmPlatz(quelle.startTime, platz.slot),
        ...(ziel !== date ? { outcome: null } : {}),
        ...(op.vereinbart !== false ? { pinned: true } : {}),
      });
      fuelle(date);
    } else if (op.action === "swap") {
      const t = tauschZiele(stand, op);
      const ziel = op.toDate?.trim();
      if ("fehlt" in t || !ziel || ziel < heute) continue;
      for (const x of t.ziele) {
        Object.assign(x.zeile, {
          date: x.date,
          slot: x.slot,
          ...(x.startTime !== undefined ? { startTime: x.startTime } : {}),
          ...(op.vereinbart !== false && steht(x.zeile) ? { pinned: true } : {}),
          ...(ziel !== date ? { outcome: null } : {}),
        });
      }
      fuelle(date);
      fuelle(ziel);
    } else if (op.action === "clear") {
      const weg = amTag(date).filter((z) => !z.rennen && (!op.slot || slotVon(z) === op.slot));
      if (weg.length === 0 || weg.some((z) => geblieben.has(z))) continue;
      ohne(weg);
      nachtrag(date);
      if (amTag(date).length > 0) continue;
      stand.push(ruhetag(date, op.vereinbart !== false));
      geraeumt.add(date);
    } else if (op.action === "set") {
      if (!op.title?.trim() || !op.detail?.trim() || !neu || neu.weg.some((z) => geblieben.has(z))) continue;
      const sessionTyp = typVon(op);
      const arbeitMin = arbeitMinFuer({ sessionTyp, arbeitMin: op.arbeitMin });
      if (reizArtDesTyps(sessionTyp) && arbeitMin == null) continue;
      ohne(neu.weg);
      if (neu.weicht) neu.weicht.zeile.slot = neu.weicht.slot;
      stand.push({
        date,
        title: op.title.trim(),
        detail: op.detail.trim(),
        sessionTyp,
        durationMin: typeof op.durationMin === "number" ? op.durationMin : null,
        arbeitMin,
        slot: op.slot ?? "ganztags",
        startTime: op.startTime?.trim() || null,
        watchSport: op.watchSport ?? null,
        // Ohne ausdruecklichen Wunsch gilt der Schutz erst NACH den Pruefungen (planEditTool.ts). Wer an
        // einer abgemachten Einheit nur Worte aendert, stellt die Abmachung nicht neu zur Pruefung.
        pinned: op.vereinbart === true || (neu.weg[0]?.pinned === true && nurWorte(neu.geaendert)),
      });
      nachtrag(date);
    }
  }
  return stand.sort((a, b) => a.date.localeCompare(b.date) || slotVon(a).localeCompare(slotVon(b)));
}

/** Die dauerhaften Eintraege, die `jedeWoche` ins Wochenskelett schreibt — auch das Werkzeug liest sie hier. */
export function wiederholungsEintraege(ops: readonly PlanOperation[]): SkelettEintrag[] {
  return ops
    .filter((o) => o.jedeWoche && (o.action === "set" || o.action === "clear") && o.date)
    .map((op) => ({
      tag: weekdayShortZurich(op.date!) as Wochentag,
      ...(op.slot === "am" || op.slot === "pm" ? { slot: op.slot } : {}),
      // 'clear' heisst "an diesem Wochentag ist frei" — die Rolle ist damit eindeutig.
      rolle: op.action === "clear" ? ("ruhe" as const) : rolleAusSessionTyp(istSessionTyp(op.sessionTyp) ? op.sessionTyp : undefined, op.title),
      ...(op.title && op.action === "set" ? { hinweis: op.title.slice(0, 80) } : {}),
    }));
}

/** Das Wochenskelett, wie es nach den Operationen gilt: abgesagte feste Termine und neue Wiederholungen. */
export function skelettNach(skelett: TrainingSkeleton | null, ops: readonly PlanOperation[]): TrainingSkeleton | null {
  let s = skelett;
  for (const op of ops) {
    const tag = op.date ? (weekdayShortZurich(op.date) as Wochentag) : null;
    if (!s || !tag || op.fixFaelltAus !== true || (op.action !== "set" && op.action !== "clear")) continue;
    if (s.eintraege.some((e) => e.rolle === "fix" && e.tag === tag)) s = mitAusfall(s, { datum: op.date!, tag, ...(op.slot === "am" || op.slot === "pm" ? { slot: op.slot } : {}) });
  }
  const neu = wiederholungsEintraege(ops);
  return neu.length > 0 ? mergeSkelett(s, neu, [], { quelle: "chat" }) : s;
}

// ── WAS BRICHT DIE AENDERUNG NEU? ───────────────────────────────────────────

const MIT_ZIELTAG: ReadonlySet<string> = new Set(["move", "swap", "edit"]);

/** Die Tage, die ein Aufruf beruehrt. */
export const beruehrteTage = (ops: readonly PlanOperation[]): Set<string> =>
  new Set(ops.flatMap((o) => (o.action === "mark" ? [] : [o.date?.trim(), MIT_ZIELTAG.has(o.action ?? "") ? o.toDate?.trim() : undefined])).filter((d): d is string => !!d));

const tageDesBefunds = (b: Befund): string[] =>
  [b.datum, b.abstand?.vor, b.abstand?.nach, b.kraftAbstand?.datum, b.kraftAbstand?.reizDatum, b.vortag, ...(b.folge?.tage ?? [])].filter((d): d is string => !!d);

/**
 * Derselbe Befund vorher und nachher. Wo er sagt, was er meint (Woche, Paar, Abmachung), zaehlt das;
 * sonst der Text ohne Zahlen, Wochentage und Titel, denn die bewegen sich mit der Aenderung
 * («Am ehesten passt sie auf: Fr 25.12.»).
 */
const kennung = (b: Befund): string => {
  const struktur = [
    b.woche ?? "",
    b.vereinbarung ?? "",
    b.wochenregel ?? "",
    b.sport ?? "",
    b.rennserie ?? "",
    b.abstand ? `${b.abstand.vor}>${b.abstand.nach}` : "",
    b.kraftAbstand ? `${b.kraftAbstand.art}>${b.kraftAbstand.reizDatum ?? ""}` : "",
    b.vorgabe ? `${b.vorgabe.was}>${b.vorgabe.zuViel ? "viel" : "wenig"}` : "",
  ].join("|");
  const text = /[^|]/.test(struktur) ? "" : b.text.replace(/["«„“][^"»“”]*["»“”]/g, "").replace(/\d+/g, "#").replace(/(?<![A-Za-zÄÖÜäöü])(?:Mo|Di|Mi|Do|Fr|Sa|So)(?![A-Za-zÄÖÜäöü])/g, "");
  return [b.art, b.woche ?? b.datum ?? "", struktur, text].join("|");
};

const wocheVon = (zeilen: readonly PlanZeile[], montag: string) => zeilen.filter((z) => wochenMontag(z.date) === montag && z.outcome !== "ausgefallen");
const minutenIn = (zeilen: readonly PlanZeile[], montag: string) => wocheVon(zeilen, montag).reduce((s, z) => s + (z.durationMin ?? 0), 0);
const harteIn = (zeilen: readonly PlanZeile[], montag: string) => wocheVon(zeilen, montag).filter((z) => QUALITAET_SESSION_TYPEN.has(z.sessionTyp ?? "")).length;
const kraftIn = (zeilen: readonly PlanZeile[], montag: string) => wocheVon(zeilen, montag).filter((z) => z.sessionTyp === "kraft").length;

/**
 * Die Verstoesse, die erst durch die Aenderung entstehen — oder durch sie groesser werden (mehr
 * Minuten ueber der Grenze, eine harte Einheit mehr als erlaubt).
 */
export function neueVerstoesse(a: {
  vorher: readonly Befund[];
  nachher: readonly Befund[];
  zeilenVorher: readonly PlanZeile[];
  zeilenNachher: readonly PlanZeile[];
  beruehrt: ReadonlySet<string>;
  heute: string;
}): Befund[] {
  const bekannt = new Map(a.vorher.map((b) => [kennung(b), b]));
  const wochen = new Set([...a.beruehrt].map(wochenMontag));
  const tageVorher = new Set(a.zeilenVorher.map((z) => z.date));
  const ausgeplant = (montag: string) => [0, 1, 2, 3, 4, 5, 6].map((i) => shiftIsoDate(montag, i)).every((d) => d < a.heute || tageVorher.has(d));
  return a.nachher.filter((b) => {
    if (!istVerstoss(b)) return false;
    const tage = tageDesBefunds(b);
    const montag = b.woche ?? (b.datum ? wochenMontag(b.datum) : null);
    if (fehltInDerWoche(b)) {
      if (montag == null || !wochen.has(montag) || !ausgeplant(montag)) return false;
      if (!bekannt.has(kennung(b))) return true;
      // Es fehlte schon vorher etwas: neu ist es nur, wenn die Aenderung noch eine Einheit nimmt.
      if (b.art === "kraft") return kraftIn(a.zeilenNachher, montag) < kraftIn(a.zeilenVorher, montag);
      return b.wochenregel === "qualitaet" && harteIn(a.zeilenNachher, montag) < harteIn(a.zeilenVorher, montag);
    }
    // Der Makroplan (lib/makroplan.ts): zu wenig verschuldet nur, wer eine ausgeplante Woche aendert,
    // und neu ist es, wenn die Woche weiter weg vom Vorgegebenen liegt als vorher.
    if (b.vorgabe) {
      if (montag == null || !wochen.has(montag) || (!b.vorgabe.zuViel && !ausgeplant(montag))) return false;
      const alt = bekannt.get(kennung(b))?.vorgabe;
      return alt == null || Math.abs(b.vorgabe.ist - b.vorgabe.soll) > Math.abs(alt.ist - alt.soll);
    }
    // Eine Reihe von Fahrtagen, die es so oder laenger schon gab, ist nicht neu (auch nicht, wenn sie kuerzer wird).
    if (b.folge) return tage.some((d) => a.beruehrt.has(d)) && !a.vorher.some((v) => v.folge != null && b.folge!.tage.every((d) => v.folge!.tage.includes(d)));
    // «Fester Termin fehlt»: nur an einem Tag, den die Aenderung anfasst. Ein einzelner Tag weit
    // voraus verlaengert das Planfenster, und jeder leere Tag dazwischen saehe wie eine Luecke aus.
    if (b.art === "struktur" && b.stufe === "fehler" && !b.vereinbarung) return tage.some((d) => a.beruehrt.has(d)) && !bekannt.has(kennung(b));
    if (!(tage.some((d) => a.beruehrt.has(d)) || (montag != null && wochen.has(montag)))) return false;
    if (!bekannt.has(kennung(b))) return true;
    if (montag == null) return false;
    // Eine Woche, die schon ueber der Grenze lag: ein paar Minuten mehr sind keine neue Entscheidung.
    // Bei EINER Sportart (lib/lastJeSportart.ts) zaehlen nur ihre Minuten, die der Befund mitbringt.
    if (b.art === "umfang") {
      const mehr = b.sport ? (b.minuten ?? 0) - (bekannt.get(kennung(b))?.minuten ?? 0) : minutenIn(a.zeilenNachher, montag) - minutenIn(a.zeilenVorher, montag);
      return mehr >= STARTWERTE.planAenderung.mehrMinutenAb;
    }
    return b.art === "intensitaet" && !b.abstand && harteIn(a.zeilenNachher, montag) > harteIn(a.zeilenVorher, montag);
  });
}

// ── DER ENTSCHEID ───────────────────────────────────────────────────────────

/** Eine Aenderung, die der Coach von sich aus macht (`vereinbart: false`), steht auf Stufe 5 — die Bitte des Athleten auf Stufe 2. */
export const quelleDerOperation = (op: PlanOperation): AenderungsQuelle => (op.vereinbart === false ? "coach" : "athlet");

export type Entscheid = {
  /** Diese Verstoesse halten die Aenderung auf: nichts wird geschrieben. */
  sperrt: Befund[];
  /** Diese gehen durch, weil er es so will — der Coach nennt sie ihm. */
  genannt: Befund[];
};

/**
 * Wer geht vor? `belegt` heisst: der Athlet hat genau diese Aenderung TROTZ dieses Konflikts verlangt,
 * und der Code hat seine Worte in seinen Nachrichten gefunden (lib/festeRegelnPruefung.ts zitatBelegt).
 * Bei einer vollen Woche (ueberDieWoche) genuegt sein Ja auf die Rueckfrage.
 *
 *   - Sicherheit (1) haelt immer auf.
 *   - Was das Modell falsch geschrieben hat (Testvorgabe, Zielwert, Arbeitszeit), richtet das Modell.
 *     Nennt der Athlet selbst eine Zahl, ist es seine Vorgabe.
 *   - Streicht er etwas, gilt das ohne Rueckfrage: Stufe 2 steht ueber Mindestreiz und Last. Eine
 *     Abmachung (2), die dabei bricht, wird erst gefragt. Seine eigenen Wochenzahlen nicht: wer sie
 *     gesetzt hat und jetzt absagt, hat entschieden.
 *   - Der Plan seines Trainers (lib/makroplan.ts) weicht erst, wenn einmal gefragt ist, ob es mit ihm
 *     abgesprochen ist (`trainerGeklaert`, lib/planVorgabe.ts). Danach gilt sein Wunsch.
 *   - Alles andere: zuerst die Rueckfrage mit den Werten, danach auf seinen belegten Wunsch.
 */
export function entscheide(neu: readonly Befund[], ops: readonly PlanOperation[], belegt: (op: PlanOperation, b: Befund) => boolean, trainerGeklaert = true): Entscheid {
  const sperrt: Befund[] = [];
  const genannt: Befund[] = [];
  for (const b of neu) {
    const stufe = stufeDesBefunds(b);
    const tage = new Set(tageDesBefunds(b));
    const wochenweit = b.woche != null || b.vorgabe != null || b.art === "umfang" || ![...tage].some((d) => beruehrteTage(ops).has(d));
    const montag = b.woche ?? (b.datum ? wochenMontag(b.datum) : null);
    const beteiligt = ops.filter((op) => {
      const seine = [...beruehrteTage([op])];
      return wochenweit ? seine.some((d) => wochenMontag(d) === montag) : seine.some((d) => tage.has(d));
    });
    const vomAthleten = beteiligt.length > 0 && beteiligt.every((op) => quelleDerOperation(op) === "athlet");
    const wunsch = beteiligt.find((op) => quelleDerOperation(op) === "athlet" && belegt(op, b));
    let gilt = false;
    if (stufe === 1) gilt = false;
    else if (INHALT.has(b.art)) gilt = wunsch != null && /\d/.test(wunsch.aufWunsch ?? "");
    else if (b.vorgabe?.von === "trainer") gilt = wunsch != null && trainerGeklaert;
    else if (wunsch) gilt = true;
    else if (vomAthleten && (stufe >= 3 || b.vorgabe)) gilt = beteiligt.every((op) => op.action === "clear");
    (gilt ? genannt : sperrt).push(b);
  }
  return { sperrt, genannt };
}

/**
 * Geht es nur um zu viele Minuten in der Woche: ueber dem gerechneten Hoechsten oder ueber den Stunden,
 * die er sich selbst vorgegeben hat? Dafuer genuegt nach der Rueckfrage ein Ja oder ein Knopf
 * (lib/engines/umfangZustimmung.ts, Entscheid Fynn 29.12.2026). Der Plan seines Trainers gehoert nicht
 * dazu: der weicht erst nach der Frage, ob es abgesprochen ist.
 */
export const ueberDieWoche = (b: Befund): boolean =>
  b.art === "umfang" ? b.hoechstens != null : b.vorgabe?.was === "stunden" && b.vorgabe.zuViel && b.vorgabe.von !== "trainer";

/**
 * Greift der Coach von sich aus in eine Abmachung ein? Die Zeilen, die er dafuer ueberschreiben,
 * verschieben oder streichen wuerde. Leer, wenn der Athlet die Aenderung verlangt.
 */
export function abmachungenImWeg(zeilen: readonly PlanZeile[], op: PlanOperation): PlanZeile[] {
  if (quelleDerOperation(op) !== "coach" || !op.date) return [];
  if (op.action === "swap") {
    const t = tauschZiele(zeilen, op);
    return "fehlt" in t ? [] : t.ziele.map((x) => x.zeile).filter((z) => z.pinned);
  }
  if (op.action === "edit") {
    const a = aufgeloest(op, zeilen.filter((z) => z.date === op.date));
    const z = "fehlt" in a ? null : (a.weg[0] ?? quelleDerVerschiebung(zeilen, a.op));
    return z?.pinned ? [z] : [];
  }
  // Auch ein abgemachter Ruhetag: abgesagt heisst abgesagt.
  const amTag = zeilen.filter((z) => z.date === op.date && z.pinned);
  if (op.action === "clear") return amTag.filter((z) => !op.slot || slotVon(z) === op.slot);
  if (op.action === "move") {
    const q = quelleDerVerschiebung(zeilen, op);
    return q?.pinned ? [q] : [];
  }
  if (op.action !== "set") return [];
  const slot = op.slot ?? "ganztags";
  return amTag.filter((z) => slot === "ganztags" || slotVon(z) === "ganztags" || slotVon(z) === slot);
}

// ── HOECHSTENS ZWEI VARIANTEN ───────────────────────────────────────────────

export const tagText = (d: string) => `${weekdayShortZurich(d)} ${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`;
const aufFuenf = (min: number) => Math.round(min / 5) * 5;

/**
 * Was stattdessen ginge, vom Code durchgerechnet: jede Variante lief durch denselben Validator und
 * bricht nichts. Nur fuer eine einzelne Einheit — bei mehreren waere jede Kombination geraten.
 *   A) dieselbe Einheit am naechstgelegenen freien Tag der Woche (nicht, wenn er nur eine stehende
 *      anpasst: sie staende dann an zwei Tagen),
 *   B) am gewuenschten Tag kuerzer (Umfang) oder locker (harte Einheit).
 */
export function varianten(a: {
  ops: readonly PlanOperation[];
  zeilen: readonly PlanZeile[];
  heute: string;
  sperrt: readonly Befund[];
  /** Bricht der Plan mit diesen Operationen neu etwas? */
  gehtDurch: (ops: PlanOperation[]) => boolean;
  /** Was die Woche mit diesen Operationen traegt (lib/wochenStand.ts): steht hinter der Variante. */
  summe?: (ops: PlanOperation[]) => string;
}): string[] {
  const plan = a.ops.filter((o) => o.action === "set" || o.action === "move");
  if (plan.length !== 1 || a.sperrt.some((b) => INHALT.has(b.art))) return [];
  const op = plan[0];
  const rest = a.ops.filter((o) => o !== op);
  const quelle = op.action === "move" ? quelleDerVerschiebung(a.zeilen, op) : null;
  const titel = (op.action === "move" ? quelle?.title : op.title)?.trim();
  const ziel = (op.action === "move" ? op.toDate : op.date)?.trim();
  if (!titel || !ziel || (op.action === "move" && !quelle)) return [];
  const out: string[] = [];

  const montag = wochenMontag(ziel);
  const frei = [0, 1, 2, 3, 4, 5, 6]
    .map((i) => shiftIsoDate(montag, i))
    .filter((d) => d !== ziel && d !== op.date && d >= a.heute)
    .filter((d) => a.zeilen.filter((z) => z.date === d).every((z) => z.sessionTyp === "ruhe" && !z.pinned))
    .sort((x, y) => Math.abs(Date.parse(x) - Date.parse(ziel)) - Math.abs(Date.parse(y) - Date.parse(ziel)) || x.localeCompare(y));
  const stehende = op.action === "set" ? aufgeloest(op, a.zeilen.filter((z) => z.date === ziel)) : null;
  const nurAngepasst = stehende != null && !("fehlt" in stehende) && stehende.geaendert != null;
  const dazu = (ops: PlanOperation[]) => a.summe?.(ops) ?? "";
  const amAnderen = (d: string): PlanOperation[] => [...rest, op.action === "move" ? { ...op, toDate: d } : { ...op, date: d }];
  const tag = nurAngepasst ? undefined : frei.find((d) => a.gehtDurch(amAnderen(d)));
  if (tag) out.push(`«${titel}» am ${tagText(tag)} statt am ${tagText(ziel)}${dazu(amAnderen(tag))}`);

  // Was am gewuenschten Tag stehen koennte, als eigene Zeile (auch aus einer Verschiebung).
  const basis: PlanOperation = quelle
    ? { action: "set", date: ziel, title: quelle.title, detail: quelle.detail || quelle.title, sessionTyp: quelle.sessionTyp ?? undefined, durationMin: quelle.durationMin ?? undefined, arbeitMin: quelle.arbeitMin ?? undefined, slot: op.toSlot === "am" || op.toSlot === "pm" ? op.toSlot : undefined }
    : op;
  const davor: PlanOperation[] = quelle && op.date !== ziel ? [...rest, { action: "clear", date: op.date, slot: op.slot }] : rest;
  const hart = QUALITAET_SESSION_TYPEN.has(typVon(basis));
  if (a.sperrt.every((b) => b.art === "umfang") && (basis.durationMin ?? 0) >= 40) {
    const gekuerzt = (min: number): PlanOperation[] => [...davor, { ...basis, durationMin: min }];
    const kurz = [0.75, 0.5].map((f) => aufFuenf(basis.durationMin! * f)).find((min) => a.gehtDurch(gekuerzt(min)));
    if (kurz) out.push(`«${titel}» am ${tagText(ziel)}, aber ${kurz} statt ${basis.durationMin} Minuten${dazu(gekuerzt(kurz))}`);
  } else if (hart && a.gehtDurch([...davor, { ...basis, title: "Locker im Grundlagenbereich", detail: "Locker im Grundlagenbereich.", sessionTyp: "z1z2", arbeitMin: undefined }])) {
    out.push(`am ${tagText(ziel)} locker statt hart${basis.durationMin ? ` (${basis.durationMin} Minuten im Grundlagenbereich)` : ""}`);
  }
  return out.slice(0, 2);
}

// ── WAS DER COACH ERFAEHRT ──────────────────────────────────────────────────

const zeilenText = (bs: readonly Befund[]) =>
  [...bs]
    .sort((x, y) => stufeDesBefunds(x) - stufeDesBefunds(y))
    .map((b) => `- (${INHALT.has(b.art) ? "Vorgabe der Einheit" : STUFEN_NAME[stufeDesBefunds(b)]}) ${b.text}`)
    .join("\n");

/** Die Nachpruefungen des Werkzeugs; `true`: sie haben den Konflikt nach dem Schreiben schon genannt. */
export type SchonGenannt = Partial<Record<"abmachung" | "abstand" | "kraftAbstand" | "kraft" | "sport" | "langerLauf" | "rennserie" | "umfang" | "test" | "zielwert", boolean>>;

const nachpruefungVon = (b: Befund): keyof SchonGenannt | null =>
  b.abstand ? "abstand"
  : b.kraftAbstand ? "kraftAbstand"
  : b.rennserie ? "rennserie"
  : b.vereinbarung ? "abmachung"
  : b.wochenregel === "sport" ? "sport"
  : b.wochenregel === "langerLauf" ? "langerLauf"
  : b.art === "kraft" || b.art === "umfang" || b.art === "test" || b.art === "zielwert" ? b.art
  : null;

/** Was er trotzdem will, traegt keinen Auftrag mehr, es zu kuerzen: der stand noch da, als er schon Ja gesagt hatte. */
const ohneKuerzen = (b: Befund): Befund => (ueberDieWoche(b) ? { ...b, text: b.text.replace(/\s*Kuerze [\s\S]*$/, "") } : b);

/**
 * Was auf seinen Wunsch trotz Konflikt gespeichert wurde. Nennt eine Nachpruefung denselben Konflikt
 * schon, steht er hier nicht noch einmal — schweigt sie (eine ausdruecklich abgemachte Einheit gilt
 * dort als Ausnahme vom Skelett), steht er hier: nie still.
 */
export function genanntText(genannt: readonly Befund[], schon: SchonGenannt = {}, vermerkt = false): string {
  const rest = genannt.filter((b) => {
    const wo = nachpruefungVon(b);
    return wo == null || !schon[wo];
  });
  // Auch allein: brach nur eine feste Regel seines Trainers, nennt sie die Pruefung je Operation, nicht `genannt`.
  const satz = vermerkt ? "Die Abweichung vom vorgegebenen Plan ist vermerkt und steht unter «Plan» bei der festen Struktur. Sag ihm das in einem Satz." : "";
  const bleibt = rest.some(ueberDieWoche) ? "Die Woche bleibt so voll, wie er sie will: kürz dafür nichts, auch nicht an einem anderen Tag." : "";
  return [rest.length > 0 ? `Gespeichert, weil er es so will. Nenn ihm in dieser Antwort einmal, was es kostet:\n${zeilenText(rest.map(ohneKuerzen))}` : "", bleibt, satz].filter(Boolean).join("\n");
}

const moeglich = (vorschlaege: readonly string[]) =>
  vorschlaege.length > 0 ? `\nDurchgerechnet und möglich:\n${vorschlaege.map((t, i) => `${i === 0 ? "A" : "B"}) ${t}`).join("\n")}` : "";

/**
 * Nur die Minuten der Woche stehen im Weg, und er kann sie im Gespraech selbst freigeben. `knopf`: was
 * er dafuer antippt. `unklar`: er hat eben Ja gesagt, aber in der Frage standen diese Minuten nicht.
 */
export type UmfangFrage = { knopf: string; unklar: boolean };

/** So wird aus der Rueckfrage eine, auf die ein Ja genuegt: beide Zahlen, und ein Knopf fuer den vollen Wunsch. */
const BEIDE_ZAHLEN = "nenn ihm beide Zahlen, was die Woche damit trägt und was sie höchstens tragen darf";
const mitKnopf = (f: UmfangFrage): string => `gib ihm als letzten Knopf «${f.knopf}»`;
/** In der Gespraechsprobe hiess es auf «ich will diese Woche sicher 5 Stunden» zweimal «trage ich dir nicht ein» (29.12.2026). */
const ABRATEN = "Du darfst abraten, aber nicht ablehnen: er entscheidet.";
const nachDemJa = (ohne: string): string => `Tippt er ihn an oder sagt er Ja dazu, ruf das Werkzeug gleich mit DENSELBEN Operationen ${ohne} auf: dann geht es durch, ohne eine zweite Rückfrage.`;

/**
 * Das Ergebnis des Werkzeugs, wenn nichts geschrieben wurde. Beginnt mit «Nichts geändert»: daran erkennt das Nachfassen eine Ablehnung.
 * `minuten`: geht es um den Umfang, die gerechnete Woche und woher seine Zahlen kommen (lib/wochenStand.ts).
 */
export function ablehnungsText(e: Entscheid, vorschlaege: readonly string[], ungefragt: boolean, minuten?: { gerechnet: readonly string[]; nur: string; frage?: UmfangFrage }): string {
  const eigene = e.sperrt.filter((b) => INHALT.has(b.art));
  const kopf = `Nichts geändert — so gespeichert würde der Plan eine Grenze brechen (die ganze Woche geprüft):\n${zeilenText(e.sperrt)}`;
  if (eigene.length === e.sperrt.length) return `${kopf}\nDas ist deine Formulierung, nicht sein Wunsch: schreib die Einheit in DIESER Antwort richtig und ruf das Werkzeug noch einmal auf.`;
  const v = `${minuten?.gerechnet.length ? `\nGerechnet: ${minuten.gerechnet.join(". ")}.` : ""}${moeglich(vorschlaege)}`;
  const nur = minuten ? ` ${minuten.nur}` : "";
  if (ungefragt) return `${kopf}${v}\nDu änderst hier von dir aus. Lass den Plan stehen, erwähne nichts als geändert. Ist es dir wichtig, nenn ihm den Konflikt mit diesen Werten und frag ihn.${nur}`;
  const frage = minuten?.frage;
  if (frage) {
    return (
      `${kopf}${v}\n${frage.unklar ? "Er hat eben zugestimmt, aber in deiner Frage stand diese Summe nicht, oder es standen mehrere Wege da. Frag ihn darum noch einmal, genau so: " : ""}` +
      `N${BEIDE_ZAHLEN.slice(1)}${vorschlaege.length > 0 ? ", biete ihm genau das Durchgerechnete an" : ""}, und ${mitKnopf(frage)}. ${ABRATEN} Speichere erst, was er wählt. ${nachDemJa("noch einmal")}${nur}`
    );
  }
  const trainer = e.sperrt.some((b) => b.vorgabe?.von === "trainer") ? ` ${TRAINER_FRAGE}` : "";
  return (
    `${kopf}${v}\nNenn ihm den Konflikt mit diesen Werten${vorschlaege.length > 0 ? " und biete ihm genau das an" : " und biete höchstens zwei Varianten an"}. Speichere erst, was er wählt.${trainer} ` +
    `Will er es danach ausdrücklich trotzdem, ruf das Werkzeug noch einmal mit aufWunsch auf (seine Worte, wörtlich).${nur}`
  );
}

const NUR_GERECHNET = "Nichts geändert, nur durchgerechnet.";
const wirkungslos = (ohneWirkung: readonly string[]): string =>
  ohneWirkung.length > 0 ? `Ohne Wirkung blieb: ${ohneWirkung.join(", ")}. Prüf Datum und Tageshälfte. 'set' braucht einen Titel, eine harte Einheit arbeitMin, und der neue Platz muss frei sein.` : "";

/** Fragt er nur, wie viel drinliegt, und will mehr: ohne diesen Satz sagte der Coach «gehen 180» und dabei blieb es. Nur im Gespraech. */
export const MEHR_WILL_ER =
  "Will er mehr, als die Woche höchstens trägt, und ist er gesund, darfst du abraten, aber nicht ablehnen: rechne ihm die Einheiten dafür mit nurPruefen durch. Dann hast du beide Zahlen und den Knopf, mit dem er es freigibt.";

/** Es gab nichts zu rechnen, oder keine Operation traf etwas: was die Wochen jetzt tragen. Dass eine Aenderung nicht zaehlt, steht dabei. */
export const standJetztText = (ohneWirkung: readonly string[], jetzt: readonly string[], nur: string): string =>
  [NUR_GERECHNET, wirkungslos(ohneWirkung), jetzt.length > 0 ? `So steht es jetzt${ohneWirkung.length > 0 ? ", ohne diese Änderung" : ""}: ${jetzt.join(". ")}.` : "", nur].filter(Boolean).join("\n");

/**
 * Die Antwort auf «nur rechnen» (nurPruefen): was gaelte, wenn er zustimmt, und ginge es durch? Beginnt
 * ebenfalls mit «Nichts geändert»: gespeichert ist nichts.
 */
export function rechnungsText(a: { gerechnet: readonly string[]; /** Minuten ueber der Grenze, innerhalb des Spielraums (hebtDarueber). */ darueber?: number; e: Entscheid; regeln: readonly Befund[]; vorschlaege: readonly string[]; ohneWirkung: readonly string[]; nur: string; frage?: UmfangFrage; /** Zu so vielen Minuten hat er eben Ja gesagt. */ zugesagt?: boolean }): string {
  const sperrt = [...a.regeln, ...a.e.sperrt];
  const trotzdem = a.frage
    ? `Hat ER genau das verlangt, ${BEIDE_ZAHLEN}, und ${mitKnopf(a.frage)}. ${ABRATEN} ${nachDemJa("ohne nurPruefen")} War es deine Idee, lass diesen Knopf weg.`
    : "Trotzdem geht es nur, wenn er es danach ausdrücklich will (aufWunsch, seine Worte), und an Krankheit oder Beschwerden vorbei nie.";
  const teile = [
    NUR_GERECHNET,
    a.gerechnet.length > 0 ? `${a.gerechnet.join(". ")}.` : "",
    wirkungslos(a.ohneWirkung),
    sperrt.length > 0
      ? `So nimmt es das Werkzeug nicht an:\n${zeilenText(sperrt)}${moeglich(a.vorschlaege)}\n${
          a.vorschlaege.length > 0 ? "Biete ihm genau das an" : a.frage ? "Von dir aus bietest du das nicht an" : "Biete es ihm so nicht an"
        }. ${trotzdem}`
      : a.zugesagt
        ? `Zu so vielen Minuten hat er eben Ja gesagt. Ist es diese Änderung, ruf dieselben Operationen jetzt ohne nurPruefen auf, ohne noch einmal zu fragen. Es kostet:\n${zeilenText(a.e.genannt.map(ohneKuerzen))}`
      : a.gerechnet.length > 0 || a.ohneWirkung.length === 0
        ? `${a.darueber ? `Das sind ${a.darueber} Min mehr als das Höchste` : "Das geht so"}${a.e.genannt.length > 0 ? `, es kostet aber:\n${zeilenText(a.e.genannt)}\n` : ". "}${
            a.darueber ? `Biete es ihm ${a.darueber} Min kürzer an, dann passt es genau. Mehr nur, wenn er es ausdrücklich so will.` : "Biete es ihm mit diesen Zahlen an."
          } Gespeichert ist es erst, wenn du nach seinem Ja ${a.darueber ? "die Operationen" : "dieselben Operationen"} ohne nurPruefen aufrufst.`
        : "",
    a.nur,
  ];
  return teile.filter(Boolean).join("\n");
}

/** Der eine Satz, bevor etwas gegen den Plan seines Trainers in den Plan kommt (R-120 und R-127). */
export const TRAINER_FRAGE = "Die Woche gibt sein Trainer vor: frag ihn EINMAL «Ist das mit dem Trainer abgesprochen?». Bleibt er dabei, führst du es aus, ohne noch einmal zu fragen.";
