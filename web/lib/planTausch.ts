// Eine Aenderung aendert nur, was verlangt wurde: tauschen, einzelne Felder, Reihenfolge, Platz am
// Tag (R-148, 24.12.2026).
//
// ── DIE FAELLE ─────────────────────────────────────────────────────────────
// 1. «Tausch Dienstag und Donnerstag»: dafuer gab es keinen Weg. Eine Verschiebung auf einen
//    belegten Tag loeschte, was dort stand, und zwei Verschiebungen ueber Kreuz verloren eine der
//    beiden Einheiten.
// 2. «Stell die Schwelle auf Tempo um»: 'set' ueberschreibt den Tag. Was das Modell dabei nicht
//    noch einmal nannte (Uhrzeit, Dauer, Uhr), war weg.
// 3. «Am Abend noch Kraft dazu»: ein 'set' auf den Abend loeschte die Einheit, die ohne
//    Tageshaelfte an dem Tag stand. Im Ergebnis stand davon nichts.
// 4. Die Reihenfolge im Aufruf entschied: zuerst A auf den Tag von B, dann B weg, und B war schon
//    geloescht.
//
// Das Werkzeug (lib/planEditTool.ts) und die Simulation davor (lib/planAenderung.ts) lesen beide
// hier, sonst pruefte die eine etwas anderes, als das andere schreibt. Rein, ohne Datenbank.

import type { WatchPlan, WatchStep } from "@/db/schema";
import { falte } from "./falte";
import { istSessionTyp, sessionTypAusText } from "./gating";
import { startzeitVon } from "./planStartzeit";
import { reizArtDesTyps } from "./reiz";
import { mitUmlauten } from "./umlaute";
import type { PlanOperation, PlanZeile } from "./planAenderung";

type Haelfte = "am" | "pm";
const slotVon = (z: { slot?: string | null }) => z.slot ?? "ganztags";
const istHaelfte = (s: string | null | undefined): s is Haelfte => s === "am" || s === "pm";
const andere = (h: Haelfte): Haelfte => (h === "am" ? "pm" : "am");
const flach = (t: string | null | undefined) => falte(t ?? "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const haelfteUm = (startTime: string | null | undefined): Haelfte | null => {
  const um = startTime ? startzeitVon({ startTime }) : null;
  return um == null ? null : um.std < 12 ? "am" : "pm";
};

/** Steht dort eine Einheit? Ein Ruhetag und eine ausgefallene Einheit sind keine. */
export const steht = (z: { sessionTyp?: string | null; outcome?: string | null }): boolean => z.sessionTyp !== "ruhe" && z.outcome !== "ausgefallen";

/** Laesst sich nicht verschieben: ein fremder Termin oder das Rennen aus dem Kalender. */
const istFest = (z: { sessionTyp?: string | null; rennen?: boolean }): boolean => z.sessionTyp === "fix" || z.rennen === true;

const HAELFTE_TEXT: Record<Haelfte, string> = { am: "am Morgen", pm: "am Abend" };
/** `"Schwelle"` oder `"Schwelle" am Abend`. */
export const nenne = (zs: readonly PlanZeile[]): string =>
  zs.map((z) => {
    const s = slotVon(z);
    return `"${z.title}"${istHaelfte(s) ? ` ${HAELFTE_TEXT[s]}` : ""}`;
  }).join(" und ");

/** Eine Uhrzeit aus der anderen Tageshaelfte gilt nach dem Wechsel nicht mehr: «auf den Abend» heisst nicht 07:00. */
export const uhrzeitAmPlatz = (startTime: string | null | undefined, slot: string): string | null =>
  istHaelfte(slot) && haelfteUm(startTime) === andere(slot) ? null : (startTime ?? null);

// ── DER PLATZ AM TAG ────────────────────────────────────────────────────────

/**
 * Wo kommt eine Einheit an einem Tag hin, an dem schon etwas steht?
 *   slot    ihre Tageshaelfte ("ganztags", wenn sie allein ist)
 *   weicht  ein fester Termin ohne Tageshaelfte bekommt seine — sein Inhalt bleibt
 *   weg     Zeilen, die keine Einheiten sind (Ruhetag, ausgefallen) und Platz machen
 *   imWeg   kein Platz: diese Einheiten stehen dort, und niemand hat gesagt, dass sie weg sollen
 */
export type Platz<T> = { slot: string; weicht: { zeile: T; slot: Haelfte } | null; weg: T[] } | { imWeg: T[] };

/** Morgen oder Abend: aus der Tageshaelfte der Zeile, sonst aus ihrer Uhrzeit («19:30» in Spalte oder Text). */
const haelfteVon = (z: PlanZeile): Haelfte | null => {
  const s = slotVon(z);
  if (istHaelfte(s)) return s;
  const um = startzeitVon({ startTime: z.startTime, title: z.title, detail: z.detail });
  return um == null ? null : um.std < 12 ? "am" : "pm";
};

/**
 * Ein Tag hat EINE Einheit oder ein Paar aus Morgen und Abend (8.4). Neben einer eigenen Einheit
 * ohne Tageshaelfte ist kein Platz: ob sie bleiben oder weichen soll, sagt der Athlet, nicht der
 * Code. Ein fester Termin (Vereinstraining, Match) laesst sich nicht verschieben, er behaelt seine
 * Haelfte und die neue Einheit nimmt die andere (wie lib/planNormalize.ts).
 */
export function platzAm<T extends PlanZeile>(amTag: readonly T[], wunsch?: string | null, startTime?: string | null): Platz<T> {
  const halb = istHaelfte(wunsch) ? wunsch : null;
  const fest = amTag.find((z) => steht(z) && istFest(z));
  const eigene = amTag.filter((z) => steht(z) && z !== fest);
  const imWeg = eigene.filter((z) => !halb || slotVon(z) === "ganztags" || slotVon(z) === halb);
  if (imWeg.length > 0) return { imWeg };
  let slot: string = halb ?? "ganztags";
  let weicht: { zeile: T; slot: Haelfte } | null = null;
  if (fest) {
    const seine = haelfteVon(fest) ?? (halb ? andere(halb) : "pm");
    const meine = halb ?? haelfteUm(startTime) ?? andere(seine);
    if (meine === seine) return { imWeg: [fest] };
    slot = meine;
    if (slotVon(fest) === "ganztags") weicht = { zeile: fest, slot: seine };
  }
  return { slot, weicht, weg: amTag.filter((z) => !steht(z) && (slot === "ganztags" || slotVon(z) === "ganztags" || slotVon(z) === slot)) };
}

/**
 * Der Platz am Ziel einer Verschiebung. `amZiel` ohne die verschobene Zeile. Ein abgemachter Ruhetag
 * haelt sie auf — abgesagt heisst abgesagt —, ausser derselbe Aufruf hat den Tag gerade geraeumt.
 */
export function platzFuerVerschiebung<T extends PlanZeile>(amZiel: readonly T[], quelle: PlanZeile, op: PlanOperation, geraeumt: boolean): Platz<T> {
  const ruht = geraeumt ? undefined : amZiel.find((z) => z.sessionTyp === "ruhe" && z.pinned === true);
  return ruht ? { imWeg: [ruht] } : platzAm(amZiel, op.toSlot ?? slotVon(quelle), op.startTime);
}

/** Warum nichts verschoben ist, und die genauen Aufrufe fuer das, was er meinen kann. */
export function imWegText(imWeg: readonly PlanZeile[], quelle: PlanZeile, op: PlanOperation): string {
  const von = op.date?.trim() ?? "";
  const nach = op.toDate?.trim() || von;
  if (imWeg.every((z) => z.sessionTyp === "ruhe")) return `der ${nach} ist als Ruhetag vereinbart. Will er dort trainieren, gib den Tag zuerst mit 'unpin' frei oder nimm einen anderen.`;
  if (imWeg.every(istFest)) return `dort steht ${nenne(imWeg)}, ein fester Termin. Nimm mit toSlot die andere Tageshaelfte oder einen anderen Tag.`;
  const y = imWeg[0];
  const kopf = `dort steht ${imWeg.some((z) => z.pinned) ? "eine vereinbarte Einheit" : "schon eine Einheit"} (${nenne(imWeg)}). Hat er nicht gesagt, was mit ihr werden soll, frag ihn.`;
  const tauschen = nach === von ? `Sollen die beiden die Tageszeit tauschen: 'swap' mit date und toDate ${nach}.` : `Tauschen: 'swap' mit date ${von} und toDate ${nach}.`;
  const seine = slotVon(y);
  const beide =
    nach === von || imWeg.length > 1 ? ""
    : istHaelfte(seine) ? ` Beide am selben Tag: noch einmal 'move' mit toSlot ${andere(seine)}.`
    : ` Beide am selben Tag: zuerst "${y.title}" mit 'move', date ${nach} und toSlot am, danach "${quelle.title}" mit 'move' und toSlot pm (oder umgekehrt), im selben Aufruf.`;
  return `${kopf} ${tauschen}${beide} Faellt ${nenne([y])} weg: 'clear' und danach 'move', im selben Aufruf.`;
}

// ── TAUSCHEN ────────────────────────────────────────────────────────────────

/** Wohin eine Zeile geht. `startTime` nur, wenn sie die Tageshaelfte wechselt: dann gilt die Zeit des Platzes. */
export type TauschZiel<T> = { zeile: T; date: string; slot: string; startTime?: string | null };
export type Tausch<T> = { ziele: TauschZiel<T>[] } | { fehlt: string };

/**
 * Zwei Tage tauschen ihre Einheiten. Ohne slot und toSlot wechselt alles, was dort steht, den Tag
 * und behaelt seine Tageshaelfte. Mit einer Angabe wechselt genau eine Einheit gegen genau eine:
 * jede nimmt den Platz der anderen. Ein fester Termin bleibt, wo er ist. `date` gleich `toDate`
 * tauscht Morgen und Abend.
 */
export function tauschZiele<T extends PlanZeile>(zeilen: readonly T[], op: PlanOperation): Tausch<T> {
  const von = op.date?.trim();
  const nach = op.toDate?.trim();
  if (!von || !nach) return { fehlt: "'swap' braucht date und toDate, die beiden Tage" };
  const alle = zeilen.filter((z) => z.date === von || z.date === nach);
  const fest = alle.find(istFest);
  const hier = alle.filter((z) => z.date === von && !istFest(z));
  const dort = alle.filter((z) => z.date === nach && !istFest(z));
  const aufPlatz = (z: T, p: T): TauschZiel<T> => ({ zeile: z, date: p.date, slot: slotVon(p), ...(slotVon(z) !== slotVon(p) ? { startTime: p.startTime ?? null } : {}) });
  if (von === nach) return hier.length === 2 ? { ziele: [aufPlatz(hier[0], hier[1]), aufPlatz(hier[1], hier[0])] } : { fehlt: `am ${von} stehen keine zwei Einheiten, die sich tauschen lassen` };
  if (![...hier, ...dort].some(steht)) return { fehlt: `weder am ${von} noch am ${nach} steht eine Einheit, die sich tauschen laesst` };
  if (!op.slot && !op.toSlot && !fest) return { ziele: [...hier.map((z) => ({ zeile: z, date: nach, slot: slotVon(z) })), ...dort.map((z) => ({ zeile: z, date: von, slot: slotVon(z) }))] };
  const eine = (tag: readonly T[], slot: string | undefined) => (slot ? tag.find((z) => slotVon(z) === slot) : tag.length === 1 ? tag[0] : undefined);
  const a = eine(hier, op.slot);
  const b = eine(dort, op.toSlot);
  if (a && b) return { ziele: [aufPlatz(a, b), aufPlatz(b, a)] };
  return {
    fehlt: fest
      ? `"${fest.title}" am ${fest.date} ist ein fester Termin und bleibt. Leg die andere Einheit mit 'move' um`
      : "es ist nicht klar, welche Einheit gemeint ist: slot nennt die am ersten Tag, toSlot die am zweiten",
  };
}

/** «Tausch», «umgekehrt», «dreh die beiden um», «die Plätze wechseln», «Samstag auf Sonntag und Sonntag auf Samstag». */
const TAUSCH = [
  /tausch|\bswitch|\bswap|\bumgekehrt\b|\banders ?(?:he)?rum\b|\bumdreh(?:en|e|t)?\b/i,
  /\bdreh\w*\b[^.!?\n]{0,40}\bum\b(?= *(?:$|[.,;!?\n]|bitte\b|und\b))|\bpl(?:ä|ae)tze\b[^.!?\n]{0,20}\bwechs|\bwechs\w*\b[^.!?\n]{0,20}\bpl(?:ä|ae)tze\b/i,
  /\b(\w+tag|mittwoch|heute|morgen)\b[^.!?\n]{0,40}\bauf (?:den )?(\w+tag|mittwoch|heute|morgen)\b[^.!?\n]{0,40}\b\2\b[^.!?\n]{0,40}\bauf (?:den )?\1\b/i,
];
/** Hat er selbst von einem Tausch gesprochen? Dann gelten zwei neu getippte Tage auch mit anderen Worten als Tausch. */
export const verlangtTausch = (text: string | null | undefined): boolean => TAUSCH.some((r) => r.test(text ?? ""));

/** `zeile` muss von ihrem Tag, weil `durch` in diesem Aufruf dorthin kommt. `nach`: ihr neuer Tag, null = sie faellt weg. */
export type Weicht<T> = { zeile: T; durch: T; nach: string | null };

/**
 * Welche Einheiten weichen einer anderen? Verglichen wird der Plan vor und nach dem Aufruf: ob das
 * Modell tauscht, raeumt und verschiebt oder zwei Tage neu tippt, ist dasselbe. Der Wechsel zwischen
 * Morgen und Abend desselben Tags zaehlt nicht.
 */
export function verdraengt<T extends PlanZeile>(vorher: readonly T[], nachher: readonly PlanZeile[]): Weicht<T>[] {
  const stehtAm = (z: PlanZeile, tag: string) => nachher.some((x) => x.date === tag && steht(x) && titelNaehe(x.title, z.title) === 1);
  const fort = vorher.filter((z) => steht(z) && !stehtAm(z, z.date));
  return fort.flatMap((zeile) => {
    const durch = fort.find((y) => y.date !== zeile.date && stehtAm(y, zeile.date));
    const neu = nachher.find((x) => x.date !== zeile.date && steht(x) && titelNaehe(x.title, zeile.title) === 1 && !vorher.some((v) => v.date === x.date && steht(v) && titelNaehe(v.title, x.title) === 1));
    return durch ? [{ zeile, durch, nach: neu?.date ?? null }] : [];
  });
}

// ── DIE REIHENFOLGE IM AUFRUF ───────────────────────────────────────────────

const tagVon = (op: PlanOperation) => op.date?.trim();
const zielVon = (op: PlanOperation) => op.toDate?.trim() || tagVon(op);
const wechseltTag = (op: PlanOperation) => op.action === "move" && !!tagVon(op) && zielVon(op) !== tagVon(op);
const selbeHaelfte = (a: PlanOperation, b: PlanOperation) => !a.slot || !b.slot || a.slot === b.slot;

/** Muss `x` vor `op` laufen? Sonst faende `op` keinen Platz oder naehme weg, was `x` noch braucht. */
function laeuftZuerst(x: PlanOperation, op: PlanOperation, offen: readonly PlanOperation[], zeilen: readonly PlanZeile[]): boolean {
  if (wechseltTag(op)) {
    // Wer den Zieltag verlaesst oder dort die Haelfte wechselt, macht Platz.
    if (tagVon(x) !== zielVon(op)) return false;
    if (x.action === "move") return wechseltTag(x) || (x.toSlot != null && op.toSlot != null && x.toSlot !== op.toSlot);
    return x.action === "clear" && !offen.some((m) => wechseltTag(m) && tagVon(m) === zielVon(op));
  }
  if ((op.action !== "set" && op.action !== "clear") || tagVon(x) !== tagVon(op)) return false;
  if (x.action === "clear") return op.action === "set" && selbeHaelfte(x, op);
  if (x.action !== "move") return false;
  // «Kuerze sie und schieb sie auf Freitag»: dieses 'set' meint die Einheit, die danach geht.
  if (op.action === "set" && offen.indexOf(op) < offen.indexOf(x) && zeilen.some((z) => z.date === tagVon(op) && steht(z) && titelNaehe(op.title, z.title) === 1)) return false;
  // Was an diesem Tag noch woanders hin soll, geht zuerst: sonst loeschte 'clear' es, und 'set' ueberschriebe es.
  return (wechseltTag(x) && selbeHaelfte(x, op)) || (op.action === "set" && x.toSlot != null && op.slot != null && x.toSlot !== op.slot);
}

/**
 * Dieselben Operationen so, dass keine der anderen etwas wegnimmt:
 *   - zwei Verschiebungen ueber Kreuz (oder ein Ring aus mehreren) werden Tausche,
 *   - wer einen Tag raeumt, kommt vor dem, der dorthin will,
 *   - zwei 'set', die nur neu tippen, was am jeweils anderen Tag steht, sind ein Tausch: der Inhalt
 *     bleibt dann Wort fuer Wort. `tauschVerlangt`: er hat ausdruecklich einen Tausch verlangt.
 *   - zwei 'set' an einem leeren Tag, eines davon ohne Tageshaelfte, sollen nebeneinander stehen.
 */
export function ordneOperationen<T extends PlanOperation>(ops: readonly T[], zeilen: readonly PlanZeile[], tauschVerlangt = false): T[] {
  let rest = mitGetipptemTausch(mitFreierHaelfte(ops.flatMap((op) => (op.action === "edit" ? geteilt(op) : [op])), zeilen), zeilen, tauschVerlangt);

  // Ringe: A→B, B→A oder A→B, B→C, C→A. Ein Ring aus n Tagen sind n−1 Tausche mit dem ersten Tag.
  for (const start of rest.filter(wechseltTag)) {
    if (!rest.includes(start)) continue;
    const ring = [start];
    while (zielVon(ring[ring.length - 1]) !== tagVon(start)) {
      const weiter = rest.find((x) => wechseltTag(x) && !ring.includes(x) && tagVon(x) === zielVon(ring[ring.length - 1]));
      if (!weiter) break;
      ring.push(weiter);
    }
    if (ring.length < 2 || zielVon(ring[ring.length - 1]) !== tagVon(start) || (ring.length > 2 && ring.some((x) => x.slot))) continue;
    const stelle = rest.indexOf(start);
    // Eine neue Uhrzeit oder Tageshaelfte gilt nach dem Tausch, am neuen Tag.
    const danach = ring
      .filter((x) => x.toSlot || x.startTime !== undefined)
      .map((x) => ({ ...x, date: x.toDate, toDate: undefined, slot: ring.length === 2 ? ring.find((y) => y !== x)?.slot : undefined }));
    rest = [...rest.slice(0, stelle).filter((x) => !ring.includes(x)), ...ring.slice(1).map((x) => tausch(start, x)), ...danach, ...rest.slice(stelle).filter((x) => !ring.includes(x))];
  }

  const out: T[] = [];
  const offen = [...rest];
  while (offen.length > 0) {
    let i = 0;
    for (let schritt = 0; schritt < offen.length; schritt++) {
      const davor = offen.findIndex((x, k) => k !== i && laeuftZuerst(x, offen[i], offen, zeilen));
      if (davor < 0) break;
      i = davor;
    }
    out.push(offen.splice(i, 1)[0]);
  }
  return out;
}

/** «Tag raeumen, Kraft setzen, Dehnen am Abend setzen»: die Kraft bekommt den Morgen, sonst waere fuer das Dehnen kein Platz mehr. */
function mitFreierHaelfte<T extends PlanOperation>(ops: readonly T[], zeilen: readonly PlanZeile[]): T[] {
  return ops.map((op) => {
    if (op.action !== "set" || op.slot || (zeilen.some((z) => z.date === tagVon(op) && steht(z)) && !ops.some((x) => x.action === "clear" && !x.slot && tagVon(x) === tagVon(op)))) return op;
    const daneben = ops.filter((x) => x !== op && x.action === "set" && tagVon(x) === tagVon(op));
    const h = daneben[0]?.slot;
    return daneben.length === 1 && istHaelfte(h) && haelfteUm(op.startTime) !== h && titelNaehe(op.title, daneben[0].title) < 1 ? { ...op, slot: andere(h) } : op;
  });
}

const INHALT_FELDER = ["title", "detail", "durationMin", "arbeitMin", "sessionTyp", "watchSport", "watchEligible"] as const;
const aendertInhalt = (op: PlanOperation): boolean => INHALT_FELDER.some((f) => (op as Record<string, unknown>)[f] != null);

/** 'edit' mit neuem Tag oder neuer Tageshaelfte: zuerst umlegen, dann dort anpassen. */
function geteilt<T extends PlanOperation>(op: T): T[] {
  if (zielVon(op) === tagVon(op) && !op.toSlot) return [op];
  const { toDate, toSlot, startTime, ...rest } = op;
  const umlegen = {
    action: "move", date: op.date, toDate, toSlot, slot: op.slot, startTime,
    ...(op.vereinbart !== undefined ? { vereinbart: op.vereinbart } : {}),
    ...(op.aufWunsch ? { aufWunsch: op.aufWunsch } : {}),
  } as T;
  return aendertInhalt(op) ? [umlegen, { ...rest, date: zielVon(op), slot: toSlot === "ganztags" ? undefined : (toSlot ?? op.slot) } as unknown as T] : [umlegen];
}

/** Ein Tausch aus zwei Operationen. Er gilt als seine Bitte, wenn eine davon es tut. */
function tausch<T extends PlanOperation>(a: T, b: T): T {
  const zitat = a.aufWunsch ?? b.aufWunsch;
  const vomCoach = a.vereinbart === false && b.vereinbart === false;
  return {
    action: "swap", date: tagVon(a), toDate: tagVon(b),
    ...(a.slot ? { slot: a.slot } : {}), ...(b.slot ? { toSlot: b.slot } : {}),
    ...(vomCoach ? { vereinbart: false } : {}), ...(zitat ? { aufWunsch: zitat } : {}),
  } as unknown as T;
}

const woerter = (t: string | null | undefined) => new Set(flach(t).split(" ").filter((w) => w.length > 2 && !/^\d/.test(w)));
/** Wie sehr meinen zwei Titel dieselbe Einheit, 0 bis 1? Zahlen zaehlen nicht: «Schwelle 4x8» ist «Schwelle 3x10», angepasst. */
function titelNaehe(a: string | null | undefined, b: string | null | undefined): number {
  if (flach(a) !== "" && flach(a) === flach(b)) return 1;
  const [x, y] = [woerter(a), woerter(b)];
  return x.size + y.size === 0 ? 0 : (2 * [...x].filter((w) => y.has(w)).length) / (x.size + y.size);
}

// Wiederholungen, Minuten, Strecken — Zielwerte («4:05 min/km», «10 km/h») gehoeren nicht dazu.
const AUFBAU = /(?<![\d:.,])\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:x|min|km|m|s)(?![a-z])(?!\s*\/)/g;
/** Der Aufbau einer Einheit: Wiederholungen, Minuten, Strecken — ohne die Zielwerte. Gefaltet, sonst sind «20 mässig» 20 Meter. */
const aufbau = (t: string | null | undefined): string =>
  (falte(t ?? "").replace(/×/g, "x").replace(/minuten?/g, "min").replace(/(?:sekunden?|sek|sec)(?![a-z])/g, "s").replace(/kilometer/g, "km").replace(/['′](?!['′])/g, "min").match(AUFBAU) ?? [])
    .map((m) => m.replace(/\s+/g, ""))
    .sort()
    .join(" ");
export const gleicherAufbau = (a: string | null | undefined, b: string | null | undefined): boolean => aufbau(a) === aufbau(b);

function mitGetipptemTausch<T extends PlanOperation>(ops: T[], zeilen: readonly PlanZeile[], verlangt: boolean): T[] {
  const einzige = (date: string | undefined): PlanZeile | null => {
    const amTag = zeilen.filter((z) => z.date === date && steht(z));
    return amTag.length === 1 && !istFest(amTag[0]) ? amTag[0] : null;
  };
  /** Tippt dieses 'set' nur ab, was an einem anderen Tag steht? Eine andere Dauer oder ein anderer Aufbau ist eine echte Aenderung. */
  const tipptAb = (op: T, dort: PlanZeile | null): boolean => {
    if (op.action !== "set" || op.slot || op.jedeWoche || op.fixFaelltAus || !dort) return false;
    const naehe = titelNaehe(op.title, dort.title);
    if (naehe < 0.5 || naehe <= titelNaehe(op.title, einzige(tagVon(op))?.title)) return false;
    if (op.sessionTyp && dort.sessionTyp && op.sessionTyp !== dort.sessionTyp) return false;
    return verlangt || ((op.durationMin == null || dort.durationMin == null || op.durationMin === dort.durationMin) && gleicherAufbau(op.detail, dort.detail));
  };
  for (let i = 0; i < ops.length; i++) {
    for (let k = 0; k < ops.length; k++) {
      const [a, b] = [ops[i], ops[k]];
      if (i === k || !tagVon(a) || !tagVon(b)) continue;
      // «set A = Inhalt von B» und «set B = Inhalt von A» — oder «move A→B» und «set A = Inhalt von B».
      const zweiSets = tagVon(a) !== tagVon(b) && tipptAb(a, einzige(tagVon(b))) && tipptAb(b, einzige(tagVon(a)));
      const moveUndSet = wechseltTag(b) && !b.slot && tagVon(b) === tagVon(a) && tipptAb(a, einzige(zielVon(b)));
      if (!zweiSets && !moveUndSet) continue;
      const neu: T[] = [tausch(a, moveUndSet ? { ...b, date: zielVon(b) } : b)];
      if (moveUndSet && (b.toSlot || b.startTime !== undefined)) neu.push({ ...b, date: zielVon(b), toDate: undefined });
      return mitGetipptemTausch(ops.flatMap((x, n) => (n === Math.min(i, k) ? neu : n === Math.max(i, k) ? [] : [x])), zeilen, verlangt);
    }
  }
  return ops;
}

// ── EINZELNE FELDER ─────────────────────────────────────────────────────────

export type Bestand = PlanZeile & { watchPlan?: Pick<WatchPlan, "sport" | "steps"> | null };
type MitUhr = { watchEligible?: boolean; watchSteps?: WatchStep[] };

/** Die Felder, die eine Einheit ausmachen, in der Sprache des Werkzeug-Ergebnisses. */
const FELD = { title: "Titel", detail: "Beschreibung", durationMin: "Dauer", arbeitMin: "Arbeitszeit", startTime: "Uhrzeit", sessionTyp: "Typ", watchSport: "Uhr" } as const;

/** Aendert sich an der Einheit nur, wie sie heisst und beschrieben ist? Dann bleibt, was fuer sie abgemacht war. */
export const nurWorte = (geaendert: readonly string[] | null): boolean => geaendert != null && geaendert.every((f) => f === FELD.title || f === FELD.detail || f === FELD.watchSport);

/** Eine andere Dauer neben derselben Beschreibung: «mach 40 Min daraus» (lib/planDauerOperation.ts). */
export const dauerOhneText = (geaendert: readonly string[] | null): boolean => geaendert != null && geaendert.includes(FELD.durationMin) && !geaendert.includes(FELD.detail);

const sportAufDerUhr = (z: Bestand): string | null => z.watchPlan?.sport ?? z.watchSport ?? null;

/** Ein anderer Text? Nicht, wenn er gespeichert derselbe waere: das Modell schreibt «Huefte», im Plan steht «Hüfte» (lib/umlaute.ts). */
const andererText = (neu: string | undefined, steht: string): boolean => {
  const t = neu?.trim();
  return !!t && t !== steht && mitUmlauten(t) !== steht;
};

/** Welche Felder die Operation wirklich aendert, gemessen an der Zeile. */
export function geaenderteFelder(op: PlanOperation & MitUhr, z: Bestand): string[] {
  const out: string[] = [];
  if (andererText(op.title, z.title)) out.push(FELD.title);
  if (andererText(op.detail, z.detail)) out.push(FELD.detail);
  if (typeof op.durationMin === "number" && op.durationMin !== z.durationMin) out.push(FELD.durationMin);
  if (op.arbeitMin != null && op.arbeitMin !== z.arbeitMin) out.push(FELD.arbeitMin);
  if (op.startTime !== undefined && (op.startTime.trim() || null) !== (z.startTime ?? null)) out.push(FELD.startTime);
  if (!z.rennen && istSessionTyp(op.sessionTyp) && op.sessionTyp !== z.sessionTyp) out.push(FELD.sessionTyp);
  if ((op.watchSport != null && op.watchSport !== sportAufDerUhr(z)) || (op.watchEligible === false && sportAufDerUhr(z) != null)) out.push(FELD.watchSport);
  return out;
}

/**
 * Die Operation als vollstaendiges 'set', in dem alles Ungenannte aus der stehenden Zeile kommt.
 *
 * Zwei Dinge kommen nicht einfach mit: die Arbeitszeit einer harten Einheit nur, solange ihr Aufbau
 * bleibt (sonst fragt das Werkzeug danach, R-84), und die Uhr-Schritte nur, solange Beschreibung und
 * Dauer bleiben. Leer heisst, sie entstehen beim Senden aus dem neuen Text (lib/watchStepGen.ts).
 */
export function ausBestand<T extends PlanOperation & MitUhr>(op: T, z: Bestand): T {
  const title = op.title?.trim() || z.title;
  const detail = op.detail?.trim() || z.detail;
  const felder = geaenderteFelder(op, z);
  const abgeleitet = sessionTypAusText(title, detail);
  // Ein neuer Titel kann eine andere Art Einheit beschreiben: dann gilt der Typ des neuen Texts.
  const typ = z.rennen ? "wettkampf" : istSessionTyp(op.sessionTyp) ? op.sessionTyp : felder.includes(FELD.title) && abgeleitet !== sessionTypAusText(z.title, z.detail) ? abgeleitet : (z.sessionTyp ?? abgeleitet);
  const sport = op.watchSport ?? sportAufDerUhr(z);
  const neueSchritte = [FELD.detail, FELD.durationMin, FELD.watchSport].some((f) => felder.includes(f));
  return {
    ...op,
    action: "set",
    title,
    detail,
    durationMin: typeof op.durationMin === "number" ? op.durationMin : (z.durationMin ?? undefined),
    arbeitMin: reizArtDesTyps(typ) ? (op.arbeitMin ?? (gleicherAufbau(detail, z.detail) ? (z.arbeitMin ?? undefined) : undefined)) : undefined,
    startTime: op.startTime !== undefined ? op.startTime : (uhrzeitAmPlatz(z.startTime, op.slot ?? "ganztags") ?? undefined),
    sessionTyp: typ,
    watchEligible: op.watchEligible !== false && sport != null,
    watchSport: sport ?? undefined,
    watchSteps: neueSchritte ? undefined : (z.watchPlan?.steps ?? undefined),
  } as T;
}

/**
 * Was 'set' und 'edit' an diesem Tag wirklich schreiben — oder warum nicht.
 *
 *   geaendert  dieselbe Einheit, nur diese Felder sind neu; null bei einer anderen Einheit
 *   ersetzt    diese Einheiten stehen danach nicht mehr da (das Werkzeug nennt sie)
 *   weicht     diese Zeile wechselt zuerst ihre Tageshaelfte (der feste Termin, oder die Einheit selbst)
 *   weg        an die Stelle dieser Zeilen tritt die neue
 *   fehlt      nichts schreiben: es traefe eine Einheit, die niemand genannt hat
 *
 * Aendern sich nur Uhrzeit oder Tageshaelfte, kommt ein 'move' heraus: die Zeile bleibt, wie sie ist.
 */
export type Aufgeloest<T, Z> =
  | { op: T; geaendert: string[] | null; ersetzt: Z[]; weicht: { zeile: Z; slot: string } | null; weg: Z[] }
  | { fehlt: string };

export function aufgeloest<T extends PlanOperation & MitUhr, Z extends Bestand>(op: T, amTag: readonly Z[]): Aufgeloest<T, Z> {
  const stehende = amTag.filter(steht);
  const eigene = stehende.filter((z) => !istFest(z));
  const fest = stehende.find((z) => z.sessionTyp === "fix");
  const halb = istHaelfte(op.slot) ? op.slot : null;

  // Ein 'set' ohne Titel nennt nur Felder («auf 40 Minuten»): dasselbe wie 'edit'.
  if (op.action === "edit" || (!op.title?.trim() && stehende.length > 0 && (aendertInhalt(op) || op.startTime !== undefined))) {
    // Steht nur eine da, ist sie gemeint, auch wenn das Modell eine Tageshaelfte dazu sagt.
    const z = stehende.length === 1 ? stehende[0] : halb ? stehende.find((x) => slotVon(x) === halb) : eigene.length === 1 ? eigene[0] : undefined;
    if (!z) return { fehlt: stehende.length === 0 ? "dort steht keine Einheit, an der etwas zu aendern waere. Eine neue setzt 'set'" : `dort stehen zwei Einheiten (${nenne(stehende)}) — sag mit slot, welche gemeint ist` };
    if (geaenderteFelder(op, z).length === 0) return { fehlt: `"${z.title}" steht schon genau so da, es gibt nichts zu aendern` };
    return angepasst(op, z, slotVon(z));
  }

  const typ = istSessionTyp(op.sessionTyp) ? op.sessionTyp : sessionTypAusText((op.title ?? "").trim(), (op.detail ?? "").trim());
  // Auch der feste Termin kann gemeint sein: «Fussball dauert heute nur 60 Minuten». Und ein Tag hat EIN Rennen, wie es auch heisst.
  const dieselbe = stehende.filter((z) => (titelNaehe(op.title, z.title) === 1 || (z.rennen && typ === "wettkampf")) && (!halb || slotVon(z) === halb || slotVon(z) === "ganztags"));
  if (dieselbe.length === 1) return angepasst(op, dieselbe[0], halb ?? slotVon(dieselbe[0]));

  const rennen = stehende.find((z) => z.rennen);
  if (rennen && !halb && typ === "ruhe") return { fehlt: `dort steht "${rennen.title}", das Rennen aus dem Kalender. Startet er nicht, sag es zuerst mit manage_races ab (action cancel)` };
  const faelltAus = fest != null && op.fixFaelltAus === true;
  if (fest && !faelltAus && !halb && (typ === "ruhe" || typ === "fix")) {
    return { fehlt: `dort steht "${fest.title}", ein fester Termin. Faellt er aus, gib fixFaelltAus mit${typ === "ruhe" ? "; soll nur seine eigene Einheit weg, 'clear' mit slot" : "; sonst sag mit slot, wann der andere stattfindet"}` };
  }
  // Faellt der feste Termin aus, tritt die neue Einheit an seine Stelle; eine eigene daneben bleibt.
  // «Der Trainer hat abgesagt, dann ruhe ich» gilt dagegen fuer den ganzen Tag.
  const anStelle = faelltAus ? (typ === "ruhe" && !halb ? stehende : [fest]) : eigene;
  if (!halb && typ !== "ruhe" && anStelle.length > 1) {
    return { fehlt: `dort stehen zwei Einheiten (${nenne(anStelle)}) — sag mit slot, welche du ersetzt. Soll der ganze Tag neu werden: 'clear' und danach 'set', im selben Aufruf` };
  }
  const ganztags = anStelle.find((z) => slotVon(z) === "ganztags");
  if (halb && ganztags && !faelltAus) {
    return {
      fehlt:
        `dort steht schon "${ganztags.title}". Sollen beide an dem Tag stehen: zuerst "${ganztags.title}" mit 'move' und toSlot ${andere(halb)}, danach 'set' mit slot ${halb}, im selben Aufruf. ` +
        `Soll "${ganztags.title}" weg: 'clear' und danach 'set', im selben Aufruf. Ist nicht klar, was er will, frag ihn`,
    };
  }
  const ersetzt = anStelle.filter((z) => !halb || slotVon(z) === halb || slotVon(z) === "ganztags");
  // Sie uebernimmt Tageshaelfte und Uhrzeit der einen Einheit, an deren Stelle sie tritt.
  const vorher = ersetzt.length === 1 && typ !== "ruhe" ? ersetzt[0] : null;
  const platz = platzAm(amTag.filter((z) => !ersetzt.includes(z)), halb ?? (vorher ? slotVon(vorher) : null), op.startTime);
  if ("imWeg" in platz) {
    const z = platz.imWeg[0];
    return { fehlt: `dort steht ${nenne([z])}${z.rennen ? ", das Rennen aus dem Kalender. Nimm mit slot die andere Tageshaelfte, oder sag es zuerst mit manage_races ab (action cancel), wenn er nicht startet" : z.sessionTyp === "fix" ? ", ein fester Termin. Nimm mit slot die andere Tageshaelfte, oder gib fixFaelltAus mit, wenn er ausfaellt" : ". Nimm mit slot die andere Tageshaelfte, oder raeum den Tag mit 'clear' vor dem 'set', im selben Aufruf"}` };
  }
  const startTime = op.startTime ?? (vorher ? (uhrzeitAmPlatz(vorher.startTime, platz.slot) ?? undefined) : undefined);
  return {
    op: { ...op, action: "set", slot: istHaelfte(platz.slot) ? platz.slot : undefined, startTime },
    geaendert: null,
    ersetzt,
    weicht: platz.weicht,
    weg: [...ersetzt, ...platz.weg],
  };
}

/** Dieselbe Einheit mit den genannten Feldern, auf ihrer Tageshaelfte oder auf der genannten. */
function angepasst<T extends PlanOperation & MitUhr, Z extends Bestand>(op: T, z: Z, slot: string): Aufgeloest<T, Z> {
  const geaendert = geaenderteFelder(op, z);
  const seine = slotVon(z);
  const wechselt = slot !== seine;
  if (geaendert.every((f) => f === FELD.startTime) && (wechselt || geaendert.length > 0)) {
    return { op: { ...op, action: "move", toDate: undefined, slot: istHaelfte(seine) ? seine : undefined, toSlot: wechselt ? slot : undefined }, geaendert, ersetzt: [], weicht: null, weg: [] };
  }
  return { op: ausBestand({ ...op, slot: istHaelfte(slot) ? slot : undefined }, z), geaendert, ersetzt: [], weicht: wechselt ? { zeile: z, slot } : null, weg: [z] };
}
