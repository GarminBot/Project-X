// Feste Regeln des Athleten: "Kraft nie am MX-Tag", "nach dem Match kein Lauf",
// "keine Unterarm-Uebungen mehr".
//
// ── WARUM ES DAS GIBT (22.12.2026) ─────────────────────────────────────────
//
// Solche Saetze standen im Gedaechtnis und in den Anweisungen. Dort liest sie das Modell
// unter rund 60'000 Tokens — oder es liest sie nicht: am 22.12. stand nach dem Motocross
// wieder eine Krafteinheit, obwohl der Athlet das Gegenteil gesagt hatte. Das Wochenskelett
// kennt Wochentage und Zahlen je Woche, aber keine Beziehung zwischen zwei Einheiten und
// keinen Inhalt, den es nie geben soll. Fynn: «er soll nie mehr etwas einfach so vergessen».
//
// Diese Arten genuegen fuer fast alles, was Athleten und ihre Trainer so sagen:
//
//   "paar"  eine Einheit steht nie am selben Tag wie eine andere, nie am Tag davor, nie am
//           Tag danach. ("Kraft nie am selben Tag wie Motocross")
//   "ohne"  diese Woerter kommen in keiner Einheit vor, auf Wunsch nur in einer Art von
//           Einheit. ("keine Unterarm-Uebungen": unterarm, griffkraft)
//   "vorgabe"  eine Art von Einheit steuert er nach EINER Groesse; Zielwerte in einer anderen
//           stehen dann nicht mehr drin. ("lockere Laeufe nur noch mit Pulsbereich", 24.12.2026,
//           R-144: die Zusage stand im Chat, und zwei Tage spaeter kam wieder ein Tempo)
//   "folge"  so viele Tage hintereinander und nicht mehr, auf Wunsch mit einem Ruhetag danach.
//           ("nach zwei Fahrtagen ein Ruhetag", R-127)
//   "rueckfrage"  nichts wird gekuerzt oder gestrichen, ohne ihn zu fragen. Keine Pruefung an
//           Planzeilen: die Lastpruefung (lib/lastpruefungAblauf.ts) und das Chat-Werkzeug
//           (lib/planAenderungNetz.ts) fragen dann, statt zu kuerzen. (R-128, S-20)
//   "fenster"  wann er das Geraet oder den Ort fuer eine Einheit hat: nur an diesen Tagen, nur ab
//           oder bis zu dieser Uhrzeit, oder eine Zeit lang gar nicht. ("Rad nur abends, bei der
//           Arbeit habe ich keines", "das Hallenbad ist bis Ende Januar zu", R-131)
//
// Was eine Zahl je Woche ist, gehoert weiter in die Wochenregeln, was an einem Wochentag fuer
// jede Einheit gilt, in Rollen und Ausschluesse (lib/skeleton.ts).
//
// Gespeichert im Wochenskelett (JSONB, `festeRegeln`), also ohne Migration. Geprueft wird in
// lib/festeRegelnPruefung.ts — im Chat-Werkzeug, im Neuaufbau, im Planlauf und auf /plan.
// Diese Datei ist rein und ohne Importe ausser der Zeit: lib/skeleton.ts laedt sie.

import type { SkelettRegel, RegelEinheit, RegelFenster, RegelLage, VorgabeGroesse, Wochentag } from "@/db/schema";

export const REGEL_EINHEITEN: readonly RegelEinheit[] = ["kraft", "beinkraft", "hart", "lang", "lauf", "rad", "schwimmen", "mx", "fussball", "training"];
export const REGEL_LAGEN: readonly RegelLage[] = ["selberTag", "tagDavor", "tagDanach"];
/** Wonach er steuern kann, und fuer welche Einheiten das etwas heisst. */
export const REGEL_VORGABEN: readonly VorgabeGroesse[] = ["puls", "tempo", "watt", "gefuehl"];
export const VORGABE_EINHEITEN: readonly RegelEinheit[] = ["lauf", "rad", "schwimmen", "lang", "hart", "training"];
/** Die laengste Folge, die eine Regel nennen kann: danach waere es keine mehr. */
export const FOLGE_MAX = 6;
const AUSGESETZT = "ausgesetzt-";
/** Mehr Regeln hat kein Athlet, und mehr liest kein Modell. */
export const REGELN_MAX = 20;
/** Woerter je "ohne"-Regel. */
export const BEGRIFFE_MAX = 8;
/** Kuerzere Stuecke traefen mitten in fremde Woerter ("arm" in "warm"). */
const BEGRIFF_MIN = 4;

/** Wie die Einheit in einem Satz heisst, der auch auf /plan steht. */
export const EINHEIT_NAME: Record<RegelEinheit, string> = {
  kraft: "Kraft",
  beinkraft: "schwere Beinkraft",
  hart: "eine harte Einheit",
  lang: "eine lange Einheit",
  lauf: "Laufen",
  rad: "Radfahren",
  schwimmen: "Schwimmen",
  mx: "Motocross",
  fussball: "Fussball",
  training: "Training",
};

/** «kein», Einzahl, Mehrzahl: "2 Krafteinheiten", "kein Fahrtag". */
const ZAEHLFORM: Record<RegelEinheit, readonly [string, string, string]> = {
  kraft: ["keine", "Krafteinheit", "Krafteinheiten"],
  beinkraft: ["keine", "Einheit mit schwerer Beinkraft", "Einheiten mit schwerer Beinkraft"],
  hart: ["keine", "harte Einheit", "harte Einheiten"],
  lang: ["keine", "lange Einheit", "lange Einheiten"],
  lauf: ["kein", "Lauf", "Läufe"],
  rad: ["keine", "Radfahrt", "Radfahrten"],
  schwimmen: ["keine", "Schwimmeinheit", "Schwimmeinheiten"],
  mx: ["kein", "Fahrtag", "Fahrtage"],
  fussball: ["kein", "Fussballtermin", "Fussballtermine"],
  training: ["keine", "Einheit", "Einheiten"],
};

/** Eine Zahl von Einheiten in Worten, die auch der Athlet liest: "2 Fahrtage", "kein Lauf". */
export function anzahlText(n: number, einheit: RegelEinheit): string {
  const [kein, eine, viele] = ZAEHLFORM[einheit];
  return n === 0 ? `${kein} ${eine}` : `${n} ${n === 1 ? eine : viele}`;
}

/** Die Tage einer Folge: "Fahrtage", "harte Tage". */
export const FOLGE_TAGE: Record<RegelEinheit, string> = {
  kraft: "Krafttage",
  beinkraft: "Tage mit schwerer Beinkraft",
  hart: "harte Tage",
  lang: "Tage mit einer langen Einheit",
  lauf: "Lauftage",
  rad: "Radtage",
  schwimmen: "Schwimmtage",
  mx: "Fahrtage",
  fussball: "Fussballtage",
  training: "Trainingstage",
};

const WOCHE: readonly Wochentag[] = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const TAG_MIN = 24 * 60;

/** Minuten seit Mitternacht. Null, wenn dort keine Uhrzeit steht. */
export function uhrMinuten(v: unknown): number | null {
  const m = typeof v === "string" ? /^(\d{1,2}):(\d{2})$/.exec(v.trim()) : null;
  if (!m || Number(m[2]) > 59) return null;
  const min = Number(m[1]) * 60 + Number(m[2]);
  return min <= TAG_MIN ? min : null;
}

/** Minuten seit Mitternacht als "HH:MM". */
export const alsUhr = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/**
 * Die Zeitfenster aus roher Eingabe; eine leere Liste heisst «gar nicht». Null, sobald EIN Eintrag
 * unlesbar ist oder nichts einschraenkt: fiele nur er weg, waere aus «Mo–Fr ab 17 Uhr, Sa ganztags»
 * ein verbotener Samstag geworden.
 */
function fensterAus(roh: unknown): RegelFenster[] | null {
  if (!Array.isArray(roh)) return null;
  const out: RegelFenster[] = [];
  for (const w of roh as unknown[]) {
    if (!w || typeof w !== "object") return null;
    const { tage: t, abUhr, bisUhr } = w as Record<string, unknown>;
    const genannt = (v: unknown) => v != null && v !== "";
    const [ab, bis] = [uhrMinuten(abUhr), uhrMinuten(bisUhr)];
    if ((genannt(abUhr) && ab == null) || (genannt(bisUhr) && bis == null) || (ab ?? 0) >= (bis ?? TAG_MIN)) return null;
    const tage = Array.isArray(t) ? WOCHE.filter((x) => t.includes(x)) : [];
    if (genannt(t) && (tage.length === 0 || tage.length !== new Set(t as unknown[]).size)) return null;
    const f: RegelFenster = {
      ...(tage.length > 0 && tage.length < 7 ? { tage } : {}),
      ...(ab ? { abUhr: alsUhr(ab) } : {}),
      ...(bis != null && bis < TAG_MIN ? { bisUhr: alsUhr(bis) } : {}),
    };
    if (Object.keys(f).length === 0) return null;
    out.push(f);
  }
  return out;
}

/** Woerter einer Regel: klein, ohne Doppelte, keine Stuecke, die mitten in fremde Woerter traefen. */
const worteAus = (roh: unknown): string[] =>
  [
    ...new Set(
      (Array.isArray(roh) ? roh : [])
        .filter((b): b is string => typeof b === "string")
        .map((b) => b.trim().toLowerCase().slice(0, 40))
        .filter((b) => b.length >= BEGRIFF_MIN),
    ),
  ].slice(0, BEGRIFFE_MAX);

const gross = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const istTag = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Die Kennung folgt aus dem Inhalt: dieselbe Regel zweimal gesagt ist eine Regel. */
function kennung(
  r:
    | { art: "paar"; einheit: RegelEinheit; bezug: RegelEinheit; lage: RegelLage }
    | { art: "ohne"; begriffe: readonly string[]; in?: RegelEinheit }
    | { art: "vorgabe"; einheit: RegelEinheit; nur?: "locker" | "hart" }
    | { art: "folge"; einheit: RegelEinheit }
    | { art: "rueckfrage" }
    | { art: "fenster"; einheit: RegelEinheit; mit?: readonly string[]; ausser?: readonly string[]; wann: readonly RegelFenster[]; ort?: string },
): string {
  if (r.art === "paar") return `${r.einheit}-${r.lage}-${r.bezug}`;
  // Ohne die Zahl: "nach drei Fahrtagen" ersetzt "nach zwei Fahrtagen".
  if (r.art === "folge") return `folge-${r.einheit}`;
  if (r.art === "rueckfrage") return "rueckfrage-kuerzen";
  const alsKennung = (w: string) => w.replace(/[^a-z0-9äöüß]+/g, "-").replace(/^-+|-+$/g, "");
  // Ohne die Zeiten: «ab jetzt schon ab 16 Uhr» ersetzt «ab 17 Uhr».
  if (r.art === "fenster") return `fenster-${r.einheit}${r.mit?.length ? `-${alsKennung(r.mit[0])}` : ""}`;
  // Ohne die Groesse: «doch wieder nach Tempo» ersetzt «nur nach Puls», statt danebenzustehen.
  if (r.art === "vorgabe") return `vorgabe-${r.einheit}${r.nur ? `-${r.nur}` : ""}`;
  return `ohne-${alsKennung(r.begriffe[0])}${r.in ? `-in-${r.in}` : ""}`;
}

/**
 * Aus roher Eingabe oder Bestand die gueltigen Regeln. Unlesbares faellt weg, dieselbe
 * Kennung ersetzt die aeltere. Liest keine Uhr (wie normalisiereSkelett): ob eine Regel heute
 * gilt, sagt `regelGiltAm`.
 */
export function normalisiereRegeln(roh: unknown): SkelettRegel[] {
  const je = new Map<string, SkelettRegel>();
  for (const r of Array.isArray(roh) ? roh : []) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const wortlaut = typeof o.wortlaut === "string" ? o.wortlaut.trim().slice(0, 200) : "";
    const basis = {
      ...(wortlaut ? { wortlaut } : {}),
      ...(istTag(o.ab) ? { ab: o.ab } : {}),
      ...(istTag(o.bis) && (!istTag(o.ab) || o.ab <= o.bis) ? { bis: o.bis } : {}),
      ...(istTag(o.am) ? { am: o.am } : {}),
      ...(o.von === "trainer" ? { von: "trainer" as const, ...(istTag(o.ausgesetzt) ? { ausgesetzt: o.ausgesetzt } : {}) } : {}),
    };
    // Eine ausgesetzte Regel seines Trainers steht neben der, die er statt ihrer will.
    const ablegen = (kern: Parameters<typeof kennung>[0]) => {
      // Ein Fenster mit Ende steht neben dem dauerhaften: «Hallenbad bis Ende Januar zu» loescht «Schwimmen nur Di und Do» nicht.
      const id = `${"ausgesetzt" in basis ? AUSGESETZT : ""}${kennung(kern)}${kern.art === "fenster" && basis.bis ? `-bis-${basis.bis}` : ""}`;
      je.delete(id);
      je.set(id, { id, ...kern, ...basis } as SkelettRegel);
    };
    if (o.art === "folge" || o.art === "rueckfrage") {
      let kern: { art: "rueckfrage" } | { art: "folge"; einheit: RegelEinheit; hoechstens: number; danach?: "ruhe" | "locker" };
      if (o.art === "rueckfrage") kern = { art: "rueckfrage" };
      else {
        const hoechstens = Number(o.hoechstens);
        if (!REGEL_EINHEITEN.includes(o.einheit as RegelEinheit) || !Number.isInteger(hoechstens) || hoechstens < 1 || hoechstens > FOLGE_MAX) continue;
        kern = { art: "folge", einheit: o.einheit as RegelEinheit, hoechstens, ...(o.danach === "ruhe" || o.danach === "locker" ? { danach: o.danach } : {}) };
      }
      ablegen(kern);
      continue;
    }
    if (o.art === "paar") {
      const einheit = o.einheit as RegelEinheit;
      const bezug = o.bezug as RegelEinheit;
      const lage = o.lage as RegelLage;
      if (!REGEL_EINHEITEN.includes(einheit) || !REGEL_EINHEITEN.includes(bezug) || !REGEL_LAGEN.includes(lage)) continue;
      // "Training nie am selben Tag wie Training" ist die Doppeltag-Regel des Skeletts, und
      // "Kraft nie am selben Tag wie Kraft" traefe jede Krafteinheit mit sich selbst.
      if (lage === "selberTag" && einheit === bezug) continue;
      ablegen({ art: "paar" as const, einheit, bezug, lage });
      continue;
    }
    if (o.art === "vorgabe") {
      const einheit = o.einheit as RegelEinheit;
      const fuehrt = o.fuehrt as VorgabeGroesse;
      if (!VORGABE_EINHEITEN.includes(einheit) || !REGEL_VORGABEN.includes(fuehrt)) continue;
      const nur = o.nur === "locker" || o.nur === "hart" ? { nur: o.nur as "locker" | "hart" } : {};
      const kern = { art: "vorgabe" as const, einheit, ...nur, fuehrt };
      ablegen(kern);
      continue;
    }
    if (o.art === "fenster") {
      const einheit = o.einheit as RegelEinheit;
      const wann = fensterAus(o.wann);
      if (!REGEL_EINHEITEN.includes(einheit) || !wann) continue;
      // «Gar kein Training mehr» ist keine Regel, sondern eine Pause.
      if (wann.length === 0 && einheit === "training") continue;
      const [mit, ausser] = [worteAus(o.mit), worteAus(o.ausser)];
      // Ein genanntes Geraet, das nicht zu lesen ist, machte aus «Rolle nur abends» ein «Rad nur abends».
      if ([[o.mit, mit], [o.ausser, ausser]].some(([roh, w]) => Array.isArray(roh) && roh.length > 0 && (w as string[]).length === 0)) continue;
      const ort = typeof o.ort === "string" ? o.ort.trim().slice(0, 60) : "";
      ablegen({ art: "fenster" as const, einheit, ...(mit.length > 0 ? { mit } : {}), ...(ausser.length > 0 ? { ausser } : {}), wann, ...(ort ? { ort } : {}) });
      continue;
    }
    if (o.art === "ohne") {
      const begriffe = worteAus(o.begriffe);
      if (begriffe.length === 0) continue;
      ablegen({ art: "ohne" as const, begriffe, ...(REGEL_EINHEITEN.includes(o.in as RegelEinheit) ? { in: o.in as RegelEinheit } : {}) });
    }
  }
  // Ueber der Grenze faellt die AELTESTE weg, nicht die eben gesagte.
  return [...je.values()].slice(-REGELN_MAX);
}

/**
 * Loest die neue Regel diese ab? Dieselbe Kennung. Bei zwei befristeten Fenstern auch, wenn sie sich
 * ueberschneiden: «macht doch schon am 20. wieder auf» ersetzt «bis Ende Januar zu», die Ferien im
 * Maerz nicht. Und nennt er zu «kein Rad» spaeter das Ende, ist es dieselbe Sperre: sonst galte die
 * ohne Ende daneben weiter.
 */
const loestAb = (n: SkelettRegel, r: SkelettRegel): boolean =>
  n.id === r.id ||
  (n.art === "fenster" && r.art === "fenster" && n.wann.length === 0 && r.wann.length === 0 && r.bis == null && r.ausgesetzt == null && kennung(n) === kennung(r)) ||
  (n.art === "fenster" && r.art === "fenster" && n.bis != null && r.bis != null && r.ausgesetzt == null && kennung(n) === kennung(r) && (n.ab ?? "") <= r.bis && (r.ab ?? "") <= n.bis);

/** Was die Regel sagt, ohne wann und von wem. */
const inhalt = (r: SkelettRegel) => regelText({ ...r, ab: undefined, bis: undefined, ausgesetzt: undefined });

/**
 * Neue Regeln in den Bestand: dieselbe Kennung ersetzt die aeltere, aufgehobene fallen weg. Nur eine
 * Regel seines Trainers bleibt dabei sichtbar, als ausgesetzt: was er anders will, ist eine Abweichung
 * von dessen Plan (R-127). Gibt der Trainer sie neu vor, gilt sie wieder.
 */
export function mergeRegeln(alt: readonly SkelettRegel[], neu: readonly SkelettRegel[], aufheben: readonly string[], am: string): SkelettRegel[] {
  const bleibt = alt.flatMap((r): SkelettRegel[] => {
    const selbe = neu.find((n) => loestAb(n, r) || `${AUSGESETZT}${n.id}` === r.id);
    if (selbe?.von === "trainer") return [];
    if (r.von === "trainer" && !r.ausgesetzt && (aufheben.includes(r.id) || (selbe && inhalt(selbe) !== inhalt(r)))) return [{ ...r, ausgesetzt: am }];
    return aufheben.includes(r.id) || (selbe && selbe.id !== r.id && loestAb(selbe, r)) ? [] : [r];
  });
  // Sagt er dasselbe wie sein Trainer, bleibt es dessen Regel.
  return [...bleibt, ...neu.filter((n) => n.von === "trainer" || !bleibt.some((r) => r.von === "trainer" && !r.ausgesetzt && r.id === n.id))];
}

/** «Kein Test» meint den Leistungstest — nicht den Gel-Test und nicht den Testlauf in neuen Schuhen. */
export const istTestBegriff = (begriff: string): boolean => /^(?:(?:leistungs|feld|schwellen|stufen|rampen|laktat|ftp|vdot|css)[- ]?)?tests?$/.test(begriff);

/**
 * Hat er Leistungstests bis zu einem Tag ausgeschlossen («kein Test vor dem 10.», R-144)? Dann
 * steht keiner im Plan, und niemand kuendigt einen an. Der Grund als halber Satz, sonst null.
 * `familie`: die Sportart, deren Test gemeint ist; eine Regel nur fuers Rad sperrt den Lauftest nicht.
 */
export function testSperreAusRegel(regeln: readonly SkelettRegel[] | null | undefined, tag: string, familie?: string | null): string | null {
  const r = (regeln ?? []).find((x) => x.art === "ohne" && regelGiltAm(x, tag) && x.begriffe.some(istTestBegriff) && (x.in == null || x.in === "training" || x.in === "hart" || x.in === familie));
  return r ? `so mit ihm vereinbart: kein Leistungstest${r.bis ? ` bis ${r.bis}` : ""}` : null;
}

/** Gilt die Regel an diesem Tag (ab/bis)? Eine ausgesetzte nie. */
export const regelGiltAm = (r: Pick<SkelettRegel, "ab" | "bis" | "ausgesetzt">, datum: string): boolean =>
  r.ausgesetzt == null && (r.ab == null || r.ab <= datum) && (r.bis == null || datum <= r.bis);

const LAGE_TEXT: Record<RegelLage, (bezug: string) => string> = {
  selberTag: (b) => `nie am selben Tag wie ${b}`,
  tagDavor: (b) => `nie am Tag vor ${b}`,
  tagDanach: (b) => `nie am Tag nach ${b}`,
};
/** Der Dativ nach "vor" und "nach" ("vor einer harten Einheit"). */
const DATIV: Partial<Record<RegelEinheit, string>> = { hart: "einer harten Einheit", lang: "einer langen Einheit", beinkraft: "schwerer Beinkraft" };

/** Die Art von Einheit in der Mehrzahl: "Lockere Läufe". */
const MEHRZAHL: Partial<Record<RegelEinheit, string>> = { lauf: "Läufe", rad: "Radfahrten", schwimmen: "Schwimmeinheiten", lang: "lange Einheiten", hart: "harte Einheiten", training: "Einheiten" };
const OHNE_ZIEL: Record<VorgabeGroesse, string> = {
  puls: "nur nach Puls, ohne Tempo- oder Wattziel",
  tempo: "nur nach Tempo, ohne Puls- oder Wattziel",
  watt: "nur nach Watt, ohne Tempo- oder Pulsziel",
  gefuehl: "nur nach Gefühl, ohne Zielwerte",
};

/** Wochentage, ab drei am Stueck als Spanne: "Mo–Fr", "Di, Do", "Sa, So". */
function tageText(tage: readonly Wochentag[]): string {
  const folgen: Wochentag[][] = [];
  for (const t of WOCHE.filter((x) => tage.includes(x))) {
    const letzte = folgen.at(-1);
    if (letzte && WOCHE.indexOf(letzte[letzte.length - 1]) + 1 === WOCHE.indexOf(t)) letzte.push(t);
    else folgen.push([t]);
  }
  return folgen.map((f) => (f.length >= 3 ? `${f[0]}–${f[f.length - 1]}` : f.join(", "))).join(", ");
}

/** Seine Fenster in Worten: "Mo–Fr ab 17:00 Uhr; Sa, So ganztags". */
export function fensterText(wann: readonly RegelFenster[]): string {
  const uhr = (w: RegelFenster) => (w.abUhr && w.bisUhr ? `${w.abUhr}–${w.bisUhr} Uhr` : w.abUhr ? `ab ${w.abUhr} Uhr` : w.bisUhr ? `bis ${w.bisUhr} Uhr` : "");
  const mitUhr = wann.some((w) => uhr(w) !== "");
  return wann.map((w) => [w.tage ? tageText(w.tage) : "", uhr(w) || (mitUhr ? "ganztags" : "")].filter(Boolean).join(" ")).join("; ");
}

const ohneStrich = (wort: string) => wort.replace(/[\s-]+/g, "");
/** Der Abgleich braucht jede Schreibweise («step-up», «step up»), gelesen wird das Wort einmal. */
const jedesWortEinmal = (woerter: readonly string[]) => woerter.filter((w, i) => woerter.findIndex((x) => ohneStrich(x) === ohneStrich(w)) === i);

/** Die Regel in einem Satz, den auch der Athlet liest: "Kraft nie am selben Tag wie Motocross". */
export function regelText(r: SkelettRegel): string {
  const gilt = `${r.ab ? ` ab ${r.ab}` : ""}${r.bis ? ` bis ${r.bis}` : ""}`;
  const weg = r.ausgesetzt ? ` (auf Wunsch ausgesetzt am ${r.ausgesetzt})` : "";
  const zeit = `${gilt}${weg}`;
  if (r.art === "paar") {
    const bezug = r.lage === "selberTag" ? EINHEIT_NAME[r.bezug] : (DATIV[r.bezug] ?? EINHEIT_NAME[r.bezug]);
    return `${gross(EINHEIT_NAME[r.einheit])} ${LAGE_TEXT[r.lage](bezug)}${zeit}`;
  }
  if (r.art === "vorgabe") {
    const was = `${r.nur === "locker" ? "lockere " : r.nur === "hart" && r.einheit !== "hart" ? "harte " : ""}${MEHRZAHL[r.einheit] ?? "Einheiten"}`;
    return `${gross(was)} ${OHNE_ZIEL[r.fuehrt]}${zeit}`;
  }
  if (r.art === "folge") {
    const zahl = r.hoechstens === 1 ? `Nie zwei ${FOLGE_TAGE[r.einheit]} hintereinander` : `Höchstens ${r.hoechstens} ${FOLGE_TAGE[r.einheit]} hintereinander`;
    // In Klammern: «danach ein Ruhetag bis 09.03.» laese sich als Ruhe bis dahin.
    return r.danach ? `${zahl}, danach ein Ruhetag${r.danach === "locker" ? " oder ein lockerer Tag" : ""}${gilt ? ` (${gilt.trim()})` : ""}${weg}` : `${zahl}${zeit}`;
  }
  if (r.art === "rueckfrage") return `Nichts kürzen oder streichen, ohne vorher zu fragen${zeit}`;
  if (r.art === "fenster") {
    const geraet = r.mit ? ` (${r.mit.map(gross).join(", ")})` : r.ausser ? ` (ausser ${r.ausser.map(gross).join(", ")})` : "";
    // In Klammern: «ab 17:00 Uhr bis 31.01.» laese sich als eine Zeit.
    const dazu = [r.ort, gilt.trim()].filter(Boolean).join(", ");
    const was = r.wann.length === 0 ? `${gross(anzahlText(0, r.einheit))}${geraet}` : `${gross(EINHEIT_NAME[r.einheit])}${geraet} nur ${fensterText(r.wann)}`;
    return `${was}${dazu ? ` (${dazu})` : ""}${weg}`;
  }
  const wo = r.in ? ` (gilt für ${EINHEIT_NAME[r.in]})` : "";
  return `Nie im Plan: ${jedesWortEinmal(r.begriffe).map(gross).join(", ")}${wo}${zeit}`;
}

/** Womit eine aeltere Vorgabe dasselbe Thema nennt — fuer aeltereVorgaben. */
const THEMA: Record<RegelEinheit, RegExp> = {
  kraft: /kraft|gym|hantel|gewichte/i,
  beinkraft: /beinkraft|beintraining|kniebeug|squat|kreuzheb/i,
  hart: /intervall|schwelle|vo2|hart|intensiv/i,
  lang: /long\s?run|lange[rns]?\s|long\s?ride/i,
  lauf: /lauf|jogg/i,
  rad: /rad(?![a-zäöü]*ikal)|velo|bike/i,
  schwimmen: /schwimm/i,
  mx: /(?<![a-zäöüß])mx(?![a-zäöüß])|moto|fahrtag|töff|toeff/i,
  fussball: /fussball|match/i,
  training: /training|einheit/i,
};
const VORGABE_THEMA = /puls|herzfrequenz|tempo|pace|watt|zielwert|min\/km|nach gef(?:ü|ue)hl/i;
const FOLGE_THEMA = /hintereinander|nacheinander|in folge|am st(?:ü|ue)ck|ruhetag/i;
const RUECKFRAGE_THEMA = /(?:nicht|nichts|nie)[^.!?]{0,40}(?:k(?:ü|ue)rz|streich)|(?:ohne|erst|zuerst|vorher)[^.!?]{0,20}(?:r(?:ü|ue)ck(?:sprache|frage)|frag)/i;
const FENSTER_THEMA = /morgens|mittag|abends|feierabend|uhr(?![a-zäöüß])|wochenende|unter der woche|werktag|b(?:ü|ue)ro|arbeit|zu ?hause|daheim|geschlossen|verf(?:ü|ue)gbar|(?:mon|diens|donners|frei|sams|sonn)tag|mittwoch/i;
const MAKRO_THEMA = /(?<![a-zäöüß])mx(?![a-zäöüß])|motocross|fahrtag|\d\s*(?:h|std|stunden)(?![a-zäöüß])|wochenstunden|umfang|entlastung/i;

/**
 * Aeltere Vorgaben zum selben Thema — Neues ersetzt Altes nur, wenn jemand das Alte sieht. Beim
 * Fall vom 22.12.2026 standen im Gedaechtnis und in den Anweisungen noch Vorgaben vom Oktober
 * («kein MX unter der Woche») neben der neuen Abmachung, und die Planung las beide.
 *
 * Findet nur, was dasselbe Thema NENNT; ob es widerspricht, entscheidet das Modell mit dem
 * Athleten. Bei einer Paarregel muessen beide Seiten vorkommen, sonst kaeme jede Notiz zu Kraft.
 */
export function aeltereVorgaben(quellen: readonly { woher: string; text: string }[], neu: { regeln: readonly SkelettRegel[]; makroplan: boolean }): { woher: string; satz: string }[] {
  const out: { woher: string; satz: string }[] = [];
  const passt = (satz: string) =>
    (neu.makroplan && MAKRO_THEMA.test(satz)) ||
    neu.regeln.some((r) =>
      r.art === "paar"
        ? THEMA[r.einheit].test(satz) && THEMA[r.bezug].test(satz)
        : r.art === "vorgabe"
          ? THEMA[r.einheit].test(satz) && VORGABE_THEMA.test(satz)
          : r.art === "folge"
            ? THEMA[r.einheit].test(satz) && FOLGE_THEMA.test(satz)
            : r.art === "rueckfrage"
              ? RUECKFRAGE_THEMA.test(satz)
              : r.art === "fenster"
                ? (THEMA[r.einheit].test(satz) || r.mit?.some((w) => satz.toLowerCase().includes(w)) === true) && FENSTER_THEMA.test(satz)
                : r.begriffe.some((b) => satz.toLowerCase().includes(b)),
    );
  for (const q of quellen) {
    for (const satz of q.text.split(/\n+|(?<=[.!?;])\s+(?=[A-ZÄÖÜ-])/)) {
      const s = satz.trim();
      if (s.length >= 8 && passt(s) && !out.some((o) => o.satz === s)) out.push({ woher: q.woher, satz: s.slice(0, 220) });
    }
  }
  return out.slice(0, 8);
}

/** Eine Zeile je Regel fuer den Kontext des Modells: Satz, Wortlaut, Kennung zum Aufheben. */
export function regelZeilen(regeln: readonly SkelettRegel[] | null | undefined, heute?: string): string[] {
  return (regeln ?? [])
    .filter((r) => !heute || r.bis == null || r.bis >= heute)
    .map((r) => `- ${regelText(r)}${r.von === "trainer" ? " (aus dem Plan seines Trainers)" : ""}${r.art === "ohne" && r.begriffe.some(istTestBegriff) ? " — solange auch keinen vorschlagen, ankündigen oder in Aussicht stellen" : ""}${r.wortlaut ? ` — seine Worte: «${r.wortlaut}»` : ""}${r.am ? ` (gesagt am ${r.am})` : ""} [${r.id}]`);
}
