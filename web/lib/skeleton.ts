// R-35 — das dauerhafte Trainingsskelett.
//
// DIE REGEL (Referenzdokument, Abschnitt 0.1):
//   "Athlet/Coach vereinbart explizit eine Struktur-Praeferenz (z.B. 'Di/Do:
//    Lauf morgens + Athletik abends') -> Als DAUERHAFTES Athleten-Trainings-
//    skelett speichern (Wochentag-Slot-Zuordnung), nicht nur fuer die aktuelle
//    Woche anwenden. Bei jeder Wochengenerierung - nah oder fern - zuerst
//    pruefen, ob ein gespeichertes Skelett existiert, und Session-TYP-Zuweisung
//    (Abschnitt 1/4) darin einsetzen, statt Struktur pauschal neu abzuleiten.
//    Skelett bleibt gueltig, bis Athlet/Coach es explizit aendert."
//
// WAS VORHER FEHLTE: der Uebertragungsweg gab es schon — eine Struktur-Angabe
// landet als Freitext in `methodologyPreference`/`constraints` und damit im
// Planungs-Prompt. Was fehlte, ist (a) eine maschinenlesbare Form, die auch der
// deterministische Fallback sehen kann (der bekam nur sport/level/woche/datum),
// und (b) etwas, gegen das sich PRUEFEN laesst, ob der erzeugte Plan die
// Vereinbarung eingehalten hat. Freitext in einem 30'000-Token-Kontext ist
// keine Zusage, sondern eine Hoffnung.
//
// ROLLE STATT SESSION-TYP: siehe den Kommentar bei SKELETT_ROLLEN in
// db/schema.ts. Kurz: das Skelett ist der Behaelter, die Periodisierung legt
// den Inhalt woechentlich hinein.

import {
  AUSSCHLUSS_ARTEN,
  SKELETT_ROLLEN,
  WOCHENTAGE,
  type AusschlussArt,
  type SkelettAusfall,
  type SkelettAusschluss,
  type SkelettEintrag,
  type SkelettRegel,
  type SkelettRolle,
  type SkelettSportwechsel,
  type SkelettWochenregel,
  type StreichEintrag,
  type TrainingSkeleton,
  type Wochentag,
} from "@/db/schema";
import { sessionTypAusText, type SessionTyp } from "./gating";
import type { Level } from "./framework";
import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { BLOCK_OPTION_SPORTARTEN } from "./grundmodell";
import { falte } from "./falte";
import { sportSchluessel } from "./freieSportart";
import { passtZurEinheit, sportFamilie, type SportFamilie } from "./sportFamilie";
import { SPORTWECHSEL_FOLGE_MS } from "./sportwahl";
import { mergeRegeln, normalisiereRegeln, regelZeilen } from "./festeRegeln";
import { todayIsoZurich } from "./time";
import { makroplanBlock, normalisiereMakroplan } from "./makroplan";
import { eigenesProfil } from "./sportProfil";

const MAX_HINWEIS = 60;
/** Dauer-Grenzen eines Tages ("laenger"/"kuerzer"): darunter und darueber ist es keine Abmachung, sondern ein Tippfehler. */
const DAUER_MIN = 10;
const DAUER_MAX = 600;
/** R-61: "1-2 Ankereinheiten". */
export const MAX_ANKER = 2;
/** Einmalige Ausfaelle, die im Skelett stehen bleiben — die juengsten gewinnen. */
const MAX_AUSFAELLE = 40;

function istWochentag(v: unknown): v is Wochentag {
  return typeof v === "string" && (WOCHENTAGE as readonly string[]).includes(v);
}

function istAusschlussArt(v: unknown): v is AusschlussArt {
  return typeof v === "string" && (AUSSCHLUSS_ARTEN as readonly string[]).includes(v);
}

/** Gilt an diesem Wochentag die Schranke `was`? */
export function hatAusschluss(s: TrainingSkeleton | null | undefined, tag: string, was: AusschlussArt): boolean {
  return (s?.ausschluesse ?? []).some((a) => a.tag === tag && a.was === was);
}

/** Die Minuten einer Dauer-Grenze ("laenger"/"kuerzer") an diesem Wochentag — null ohne Grenze. */
export function ausschlussMinuten(s: TrainingSkeleton | null | undefined, tag: string, was: "laenger" | "kuerzer"): number | null {
  const a = (s?.ausschluesse ?? []).find((x) => x.tag === tag && x.was === was);
  return a?.minuten ?? null;
}

/** Wie eine Schranke auf /plan heisst. Eine Stelle fuer Seite und Werkzeug-Rueckmeldung. */
export function ausschlussLabel(a: SkelettAusschluss): string {
  switch (a.was) {
    case "intensitaet":
      return "keine harte Einheit";
    case "doppel":
      return "höchstens eine Einheit";
    case "vormittag":
      return "nie vormittags";
    case "ruhetag":
      return "kein Ruhetag";
    case "intensitaetVormittag":
      return "harte Einheit erst ab 12 Uhr";
    case "laenger":
      return `höchstens ${a.minuten} Min`;
    case "kuerzer":
      return `mindestens ${a.minuten} Min`;
  }
}

// ── EINMALIGE AUSFAELLE FESTER TERMINE ─────────────────────────────────────

/**
 * Faellt dieser feste Termin an diesem Datum aus? Ein Ausfall ohne Slot nimmt
 * alle festen Termine des Tages, einer mit Slot nur den einen.
 */
export function faelltAus(s: TrainingSkeleton | null | undefined, datum: string, e: { rolle: SkelettRolle; slot?: "am" | "pm" }): boolean {
  if (e.rolle !== "fix") return false;
  return (s?.ausfaelle ?? []).some((a) => a.datum === datum && (!a.slot || !e.slot || a.slot === e.slot));
}

/** Das Skelett mit einem weiteren Ausfall — gesetztAm bleibt, es ist keine neue Vereinbarung. */
export function mitAusfall(s: TrainingSkeleton, ausfall: SkelettAusfall): TrainingSkeleton {
  const ohne = (s.ausfaelle ?? []).filter((a) => !(a.datum === ausfall.datum && (a.slot ?? "-") === (ausfall.slot ?? "-")));
  return normalisiereSkelett({ ...s, ausfaelle: [ausfall, ...ohne] }) ?? s;
}

/**
 * Sagt eine Planzeile AUSDRUECKLICH, dass dieser feste Termin ausfaellt?
 *
 * Das Netz fuer den Fall, dass kein Ausfall gespeichert ist, das Modell ihn
 * aber kennt (Gedaechtnis, Chat) und den Tag bewusst anders plant — genau
 * der Fall vom 24.09.2026: "Ruhetag — Abweichung vom Skelett (Do fix
 * Fussballtraining): vom Trainer abgesagt". Die Normalisierung haengte das
 * Training trotzdem wieder an, weil decktFixenTerminAb nur den Titel liest.
 *
 * Streng: der Termin muss genannt sein (Sportart oder erstes Wort des
 * Hinweises) UND ein Wort, das ihn absagt. "morgen ist Fussballmatch" allein
 * reicht nicht — deshalb liest decktFixenTerminAb das detail bewusst nicht.
 */
export function fixAusdruecklichAbgesagt(
  zeile: { title: string; detail?: string | null },
  fix: { sport?: string | null; hinweis?: string | null },
): boolean {
  const text = falte(`${zeile.title} ${zeile.detail ?? ""}`);
  const kern = fix.hinweis?.trim().split(/[\s,;(–\-—]/)[0] ?? "";
  const genannt = Boolean((fix.sport && text.includes(falte(fix.sport))) || (kern.length >= 4 && text.includes(falte(kern))));
  if (!genannt) return false;
  return /abgesagt|f(?:ä|ae)llt\s+aus|ausgefallen|entf(?:ä|ae)llt|findet\s+nicht\s+statt|abweichung\s+vom\s+skelett/.test(text);
}

function istRolle(v: unknown): v is SkelettRolle {
  return typeof v === "string" && (SKELETT_ROLLEN as readonly string[]).includes(v);
}

/**
 * Schreib- UND leseseitige Normalisierung. WIRFT NIE.
 *
 * Wirft nie, weil das Feld auch von Hand in der Datenbank landen kann und
 * getAthleteProfile auf praktisch jeder angemeldeten Seite laeuft — dieselbe
 * Lektion wie bei getCocktail, wo ein ungeprueftes Nachschlagen einmal JEDE
 * Seite mit einem 500 abstuerzen liess.
 *
 * Erzwungene Invariante (8.4): pro Wochentag hoechstens zwei Eintraege, und
 * wenn zwei, dann genau einer "am" und einer "pm". Ein einzelner Eintrag
 * verliert seinen Slot — ein Tagesabschnitt ohne Partner ist kein Split.
 */
/**
 * EIN Eintrag aus Werkzeug, Formular oder Datenbank — geprueft, aber MIT
 * seinem Slot. null, wenn Tag oder Rolle fehlen.
 *
 * Eigene Funktion, weil ein Patch seinen Slot bis zum Zusammenfuehren
 * behalten muss: "Di pm Kraft" allein ist eine Tageshaelfte, kein ganzer Tag.
 * Lief der Patch vorher durch normalisiereSkelett, verlor die einzelne
 * Haelfte ihren Slot, und mergeSkelett ersetzte damit den ganzen Dienstag —
 * der Morgenlauf war aus dem Skelett (Pruefer-Befund 26.10.2026).
 */
export function skelettEintragAus(r: unknown): SkelettEintrag | null {
  if (!r || typeof r !== "object") return null;
  const e = r as Record<string, unknown>;
  if (!istWochentag(e.tag) || !istRolle(e.rolle)) return null;
  const eintrag: SkelettEintrag = { tag: e.tag, rolle: e.rolle };
  if (e.slot === "am" || e.slot === "pm") eintrag.slot = e.slot;
  if (typeof e.sport === "string" && e.sport.trim()) eintrag.sport = e.sport.trim();
  if (typeof e.hinweis === "string" && e.hinweis.trim()) eintrag.hinweis = e.hinweis.trim().slice(0, MAX_HINWEIS);
  // R-61: nur eine Trainings-Rolle kann Anker sein. Ein fixer Termin ist
  // ohnehin unverschiebbar, ein Ruhetag ist nichts, was man streichen koennte.
  if (e.anker === true && (e.rolle === "schluessel" || e.rolle === "grundlage" || e.rolle === "athletik")) eintrag.anker = true;
  // Ein freiwilliger fester Termin ("Matchli, wenn ich Lust habe") — nur ein fremder
  // Termin kann freiwillig sein; eine eigene Einheit plant ohnehin die Planung.
  if (e.freiwillig === true && e.rolle === "fix") eintrag.freiwillig = true;
  return eintrag;
}

/** Hoechstwert einer vereinbarten Wochenzahl — dieselbe Grenze wie lib/wochenvertrag.ts WOCHENREGEL_MAX. */
const WOCHENREGEL_MAX = 5;

/**
 * Vereinbarte Wochenzahlen: je Art hoechstens eine, die juengste gewinnt (der
 * Coach ersetzt, haengt nicht an). Eine Regel ohne gueltige Zahl ist keine Regel.
 *
 * Eine ABGELAUFENE Regel (bis vor dem Montag der Woche) bleibt hier stehen: ob sie
 * gilt, entscheidet lib/wochenvertrag.ts wendeRegelnAn je Woche. Diese Funktion
 * liest keine Uhr — sonst faellt dieselbe Eingabe morgen anders aus, und ein Test
 * mit einem festen Datum wird von selbst rot. Zu fuellen gibt es nichts: es sind
 * hoechstens zwei Eintraege.
 */
function wochenregelnAus(roh: unknown): SkelettWochenregel[] {
  // Je Art eine — bei "sport" je Art UND Sportart ("Rad 1x" und "Schwimmen 1x" stehen nebeneinander).
  const je = new Map<string, SkelettWochenregel>();
  for (const r of Array.isArray(roh) ? roh : []) {
    if (!r || typeof r !== "object") continue;
    const w = r as Record<string, unknown>;
    // Die Blockphase von Rad/MTB (lib/grundmodell.ts): ein Zeitraum, keine Zahl — Beginn und
    // Ende sind Pflicht, sonst ruhte der Zyklus der Phase auf einem unbekannten Anfang.
    if (w.typ === "block") {
      const tag = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
      const ab = tag(w.ab);
      const bis = tag(w.bis);
      if (!ab || !bis || ab > bis) continue;
      je.set("block", { typ: "block", ab, bis, ...(typeof w.grund === "string" && w.grund.trim() ? { grund: w.grund.trim().slice(0, 120) } : {}) });
      continue;
    }
    if (w.typ !== "kraft" && w.typ !== "qualitaet" && w.typ !== "vo2max" && w.typ !== "sport") continue;
    const regel: SkelettWochenregel = { typ: w.typ };
    if (w.typ === "sport") {
      // Nur eine Sportart, deren Einheiten sich zaehlen lassen (lib/freieSportart.ts). Die Kennung steht
      // klein, sein eigenes Wort («Rudern») so, wie er es schreibt.
      const sport = typeof w.sport === "string" ? w.sport.trim() : "";
      if (!sportSchluessel(sport)) continue;
      regel.sport = eigenesProfil(sport.toLowerCase()) ? sport.toLowerCase() : sport;
      // "wenn es drin liegt" (Entscheid vom 17.11.2026): nur bei einer Sportart.
      if (w.weich === true) regel.weich = true;
    }
    let gueltig = true;
    for (const k of ["min", "max"] as const) {
      if (w[k] === undefined || w[k] === null) continue;
      const n = Math.round(Number(w[k]));
      if (!Number.isFinite(n) || n < 0 || n > WOCHENREGEL_MAX) gueltig = false;
      else regel[k] = n;
    }
    if (!gueltig || (regel.min === undefined && regel.max === undefined)) continue;
    // Das Maximum liegt nie unter dem Minimum.
    if (regel.min !== undefined && regel.max !== undefined && regel.max < regel.min) regel.max = regel.min;
    if (typeof w.bis === "string" && /^\d{4}-\d{2}-\d{2}$/.test(w.bis)) regel.bis = w.bis;
    // Der Beginn ("ab naechster Woche"): nie nach dem Ende — sonst gaelte die Regel nie.
    if (typeof w.ab === "string" && /^\d{4}-\d{2}-\d{2}$/.test(w.ab) && (regel.bis == null || w.ab <= regel.bis)) regel.ab = w.ab;
    // Ein Entwicklungsblock ohne Ende ist keiner (R-83: 3-6 Wochen) — er waere ein
    // Dauerzustand, und den sieht das Dokument nicht vor.
    if (regel.typ === "vo2max" && !regel.bis) continue;
    if (typeof w.grund === "string" && w.grund.trim()) regel.grund = w.grund.trim().slice(0, 120);
    // Eine Sportart ohne Untergrenze ist keine Abmachung ueber diese Sportart.
    if (regel.typ === "sport" && !(typeof regel.min === "number" && regel.min >= 1)) continue;
    je.set(regel.typ === "sport" ? `sport|${falte(regel.sport ?? "")}` : regel.typ, regel);
  }
  return [...je.values()];
}

/** Wie die Sportart einer Wochenregel heisst ("Rad", "Schwimmen") — fuer Kontext, Werkzeug und /plan. */
export function wochenregelSportName(sport: string | undefined): string {
  if (!sport) return "Sportart";
  // Eine Kennung bekommt den Namen ihrer Familie, sein eigenes Wort bleibt: «Skitouren» ist kein Langlauf.
  const f = eigenesProfil(sport) ? sportFamilie(sport) : null;
  return (f && FAMILIE_NAME[f]) ?? sport.charAt(0).toUpperCase() + sport.slice(1);
}

/**
 * Eine vereinbarte Wochenzahl in Worten — EINE Fassung fuer den Skelett-Block im
 * Kontext und die Rueckmeldung des Einstellungs-Werkzeugs.
 */
export function wochenregelText(r: SkelettWochenregel): string {
  const mehr = (n: number, ein: string, viele: string) => `${n} ${n === 1 ? ein : viele}`;
  // Die Blockphase ist ein Zeitraum, keine Zahl je Woche.
  if (r.typ === "block") {
    return `Blockphase (Rad im Blockmodell: Blockwoche, dann drei Grundlagenwochen)${r.ab ? ` ab ${r.ab}` : ""}${r.bis ? ` bis ${r.bis}` : ""}${r.grund ? ` — ${r.grund}` : ""}`;
  }
  let zahl: string;
  if (r.typ === "kraft") {
    zahl = r.min === 0 ? "keine Krafteinheit verlangt" : `mindestens ${mehr(r.min ?? 1, "Krafteinheit", "Krafteinheiten")}`;
  } else if (r.typ === "sport") {
    zahl = `${wochenregelSportName(r.sport)}: mindestens ${mehr(r.min ?? 1, "Einheit", "Einheiten")}${r.weich ? " (wenn es drin liegt)" : ""}`;
  } else if (r.typ === "vo2max") {
    const min = r.min ?? 1;
    const max = r.max ?? min;
    zahl = `VO2max-Entwicklungsblock: ${min === max ? `genau ${mehr(min, "VO2max-Format", "VO2max-Formate")}` : `${min} bis ${max} VO2max-Formate`} (Schwelle nur auf Erhalt)`;
  } else {
    const hart = (n: number) => mehr(n, "harte Einheit", "harte Einheiten");
    zahl =
      r.min !== undefined && r.max !== undefined
        ? r.min === r.max
          ? r.min === 0
            ? "keine harte Einheit"
            : `genau ${hart(r.min)}`
          : `${r.min} bis ${hart(r.max)}`
        : r.min !== undefined
          ? `mindestens ${hart(r.min)}`
          : r.max === 0
            ? "keine harte Einheit"
            : `hoechstens ${hart(r.max ?? 0)}`;
    zahl += " (Schwelle/HIT)";
  }
  return `${zahl} je Woche${r.ab ? ` ab ${r.ab}` : ""}${r.bis ? ` bis ${r.bis}` : ", dauerhaft"}${r.grund ? ` — ${r.grund}` : ""}`;
}

/**
 * Dieselbe Regel fuer /plan: in den Worten des Athleten, mit Umlauten und ohne
 * die Typ-Kuerzel. Aus wochenregelText abgeleitet, damit Seite und Coach nie
 * Verschiedenes sagen.
 */
export function wochenregelLabel(r: SkelettWochenregel): string {
  // Die Zeile auf /plan nennt das Ende schon ("Bis …"); hier steht, was in der Zeit gilt.
  if (r.typ === "block") return "Blockphase: eine Woche mit dichten harten Einheiten, dann drei Wochen Grundlage";
  return wochenregelText({ typ: r.typ, min: r.min, max: r.max, ...(r.sport ? { sport: r.sport } : {}), ...(r.weich ? { weich: true as const } : {}) })
    .replace(" (Schwelle/HIT)", "")
    .replace("hoechstens", "höchstens")
    .replace(/ je Woche, dauerhaft$/, "");
}

/** Der gespeicherte Sportwechsel, geprueft — offen bleibt nur, was im Skelett noch steht. */
function sportwechselAus(roh: unknown, eintraege: SkelettEintrag[], wochenregeln: SkelettWochenregel[]): SkelettSportwechsel | null {
  if (!roh || typeof roh !== "object") return null;
  const w = roh as Record<string, unknown>;
  if (typeof w.am !== "string" || !w.am) return null;
  const offen: SkelettSportwechsel["offen"] = [];
  for (const r of Array.isArray(w.offen) ? w.offen : []) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (!istWochentag(o.tag) || typeof o.sport !== "string" || typeof o.name !== "string") continue;
    const slot = o.slot === "am" || o.slot === "pm" ? o.slot : undefined;
    // Ein inzwischen entfernter Termin ist keine offene Frage mehr.
    if (!eintraege.some((e) => e.tag === o.tag && e.rolle === "fix" && (!slot || !e.slot || e.slot === slot))) continue;
    offen.push({ tag: o.tag, ...(slot ? { slot } : {}), sport: o.sport.slice(0, 30), name: o.name.slice(0, 40) });
  }
  const entfernt = (Array.isArray(w.entfernt) ? w.entfernt : [])
    .filter((t): t is string => typeof t === "string" && t.trim() !== "")
    .map((t) => t.trim().slice(0, 120))
    .slice(0, 10);
  // Eine offene Wochenzahl ist nur offen, solange sie gespeichert ist.
  const regeln = [...new Set(Array.isArray(w.regeln) ? w.regeln : [])].filter(
    (typ): typ is "qualitaet" | "vo2max" => (typ === "qualitaet" || typ === "vo2max") && wochenregeln.some((r) => r.typ === typ),
  );
  // Der Stand vor einer Folge von Wechseln (30.11.2026, skelettNachSportwechselFolge) — nie
  // verschachtelt: sein eigener Vermerk verliert hier `vorher`, `basis` und `stand`.
  const vorher = w.vorher && typeof w.vorher === "object" ? normalisiereSkelett(ohneFolgeStand(w.vorher as TrainingSkeleton)) : null;
  const basis = Array.isArray(w.basis) ? [...new Set(w.basis.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().slice(0, 30)))].slice(0, 12) : null;
  const stand = typeof w.stand === "string" && w.stand ? w.stand.slice(0, 40) : null;
  const folge = vorher && basis && stand ? { vorher, basis, stand } : null;
  if (offen.length === 0 && entfernt.length === 0 && regeln.length === 0 && !folge) return null;
  return { am: w.am, offen, entfernt, ...(regeln.length > 0 ? { regeln } : {}), ...(folge ?? {}) };
}

/** Der Vermerk ohne den Stand einer Folge — fuer `vorher` (keine Verschachtelung) und den Vergleich. */
function ohneFolgeStand(s: TrainingSkeleton): TrainingSkeleton {
  if (!s.sportwechsel) return s;
  const { vorher: _v, basis: _b, stand: _s, ...rest } = s.sportwechsel;
  void _v;
  void _b;
  void _s;
  return { ...s, sportwechsel: rest };
}

export function normalisiereSkelett(roh: unknown): TrainingSkeleton | null {
  if (!roh || typeof roh !== "object") return null;
  const o = roh as Record<string, unknown>;
  if (!Array.isArray(o.eintraege)) return null;

  // Pro Tag sammeln, damit die 8.4-Invariante ueberhaupt pruefbar ist.
  const proTag = new Map<Wochentag, SkelettEintrag[]>();
  for (const r of o.eintraege) {
    const eintrag = skelettEintragAus(r);
    if (!eintrag) continue;
    const e = eintrag;

    const liste = proTag.get(e.tag) ?? [];
    // Derselbe (Tag, Slot) zweimal: der spaetere gewinnt, sonst haengt das
    // Ergebnis an der Eingabereihenfolge.
    const vorhanden = liste.findIndex((x) => x.slot === eintrag.slot);
    if (vorhanden >= 0) liste[vorhanden] = eintrag;
    else liste.push(eintrag);
    proTag.set(e.tag, liste);
  }

  const eintraege: SkelettEintrag[] = [];
  for (const tag of WOCHENTAGE) {
    const liste = proTag.get(tag);
    if (!liste || liste.length === 0) continue;
    if (liste.length === 1) {
      // Ein einzelner Eintrag ist die Einheit des Tages, kein Tagesabschnitt.
      const { slot: _weg, ...ohneSlot } = liste[0];
      void _weg;
      eintraege.push(ohneSlot);
      continue;
    }
    const am = liste.find((x) => x.slot === "am");
    const pm = liste.find((x) => x.slot === "pm");
    if (am && pm) {
      eintraege.push(am, pm);
      continue;
    }
    // Zwei oder mehr Eintraege, aber kein sauberes am/pm-Paar: der erste gilt
    // als Einheit des Tages, der Rest faellt weg. Lieber ein gueltiges Skelett
    // mit weniger Aussage als ein ungueltiges.
    const { slot: _w, ...ersterOhneSlot } = liste[0];
    void _w;
    eintraege.push(ersterOhneSlot);
  }

  // R-61: "1-2 Ankereinheiten" — hoechstens zwei. Der dritte und jeder
  // weitere verliert die Markierung, in Wochentag-Reihenfolge; sonst waere
  // "Anker" nur ein anderes Wort fuer "Einheit".
  let ankerZahl = 0;
  for (const e of eintraege) {
    if (!e.anker) continue;
    ankerZahl += 1;
    if (ankerZahl > MAX_ANKER) delete e.anker;
  }

  // Ausschlussregeln ("freitags nie Schwelle", "Mi keine Doppeleinheit",
  // "Di nichts vormittags", "Di hoechstens 60 Min"). Entdoppelt je (Tag, Art),
  // damit derselbe Tag nicht mehrfach in den Prompt-Block wandert; der
  // spaetere gewinnt (wie bei den Eintraegen) — fuer eine Dauer-Grenze heisst
  // das: der neue Wert ersetzt den alten. Unbekanntes faellt weg, eine
  // Dauer-Grenze ohne gueltige Minuten auch.
  const ausJe = new Map<string, SkelettAusschluss>();
  for (const r of Array.isArray(o.ausschluesse) ? o.ausschluesse : []) {
    if (!r || typeof r !== "object") continue;
    const a = r as Record<string, unknown>;
    if (!istWochentag(a.tag) || !istAusschlussArt(a.was)) continue;
    const eintrag: SkelettAusschluss = { tag: a.tag, was: a.was };
    if (a.was === "laenger" || a.was === "kuerzer") {
      const min = Math.round(Number(a.minuten));
      if (!Number.isFinite(min) || min < DAUER_MIN || min > DAUER_MAX) continue;
      eintrag.minuten = min;
    }
    ausJe.set(`${a.tag}|${a.was}`, eintrag);
  }
  const ausschluesse: SkelettAusschluss[] = [...ausJe.values()];

  // R-61: die Streichreihenfolge zeigt auf Skelett-Eintraege. Was auf keinen
  // zeigt, auf einen Anker, einen fixen Termin oder einen Ruhetag, faellt weg:
  // Anker werden nie gestrichen, der fremde Termin ist unverschiebbar, und
  // einen Ruhetag kann man nicht ausfallen lassen.
  const streichreihenfolge: StreichEintrag[] = [];
  const streichGesehen = new Set<string>();
  for (const r of Array.isArray(o.streichreihenfolge) ? o.streichreihenfolge : []) {
    if (!r || typeof r !== "object") continue;
    const s = r as Record<string, unknown>;
    if (!istWochentag(s.tag)) continue;
    const slot = s.slot === "am" || s.slot === "pm" ? s.slot : undefined;
    const ziel = eintraege.find((e) => e.tag === s.tag && (slot ? e.slot === slot : true));
    if (!ziel || ziel.anker || ziel.rolle === "fix" || ziel.rolle === "ruhe") continue;
    const k = `${ziel.tag}|${ziel.slot ?? "-"}`;
    if (streichGesehen.has(k)) continue;
    streichGesehen.add(k);
    streichreihenfolge.push(ziel.slot ? { tag: ziel.tag, slot: ziel.slot } : { tag: ziel.tag });
  }

  // Ein Skelett, das NUR aus Ausschluessen besteht, ist gueltig — "freitags nie
  // Schwelle" ist eine vollwertige Vereinbarung, auch ohne einen einzigen
  // gesetzten Tag.
  // Einmalige Ausfaelle fester Termine. Entdoppelt je (Datum, Slot), die
  // juengsten zuerst und gedeckelt — alte Eintraege haben keine Wirkung mehr,
  // sie sollen das JSON aber auch nicht endlos wachsen lassen.
  const ausfallGesehen = new Set<string>();
  const ausfaelle: SkelettAusfall[] = [];
  for (const r of Array.isArray(o.ausfaelle) ? o.ausfaelle : []) {
    if (!r || typeof r !== "object") continue;
    const a = r as Record<string, unknown>;
    if (typeof a.datum !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(a.datum) || !istWochentag(a.tag)) continue;
    const slot = a.slot === "am" || a.slot === "pm" ? a.slot : undefined;
    const k = `${a.datum}|${slot ?? "-"}`;
    if (ausfallGesehen.has(k)) continue;
    ausfallGesehen.add(k);
    const aus: SkelettAusfall = { datum: a.datum, tag: a.tag };
    if (slot) aus.slot = slot;
    if (typeof a.grund === "string" && a.grund.trim()) aus.grund = a.grund.trim().slice(0, 120);
    ausfaelle.push(aus);
  }
  ausfaelle.sort((x, y) => (x.datum < y.datum ? 1 : x.datum > y.datum ? -1 : 0));
  ausfaelle.splice(MAX_AUSFAELLE);

  const wochenregeln = wochenregelnAus(o.wochenregeln);
  // Feste Regeln («Kraft nie am MX-Tag») und der abgemachte Makroplan (22.12.2026).
  const festeRegeln = normalisiereRegeln(o.festeRegeln);
  const makroplan = normalisiereMakroplan(o.makroplan);
  // Ein Skelett aus NUR einer Wochenzahl ist ebenso gueltig ("mindestens zwei
  // Qualitaetsreize pro Woche" sagt nichts ueber einen Wochentag) — und eines aus nur einer
  // festen Regel oder nur dem Makroplan auch.
  if (eintraege.length === 0 && ausschluesse.length === 0 && wochenregeln.length === 0 && festeRegeln.length === 0 && !makroplan) return null;
  const sportwechsel = sportwechselAus(o.sportwechsel, eintraege, wochenregeln);
  return {
    eintraege,
    ...(sportwechsel ? { sportwechsel } : {}),
    ...(ausschluesse.length > 0 ? { ausschluesse } : {}),
    ...(wochenregeln.length > 0 ? { wochenregeln } : {}),
    ...(festeRegeln.length > 0 ? { festeRegeln } : {}),
    ...(makroplan ? { makroplan } : {}),
    ...(ausfaelle.length > 0 ? { ausfaelle } : {}),
    ...(streichreihenfolge.length > 0 ? { streichreihenfolge } : {}),
    gesetztAm: typeof o.gesetztAm === "string" && o.gesetztAm ? o.gesetztAm : new Date().toISOString(),
    quelle: o.quelle === "profil" ? "profil" : "chat",
    ...(typeof o.wortlaut === "string" && o.wortlaut.trim()
      ? { wortlaut: o.wortlaut.trim().slice(0, 300) }
      : {}),
  };
}

/**
 * «Struktur aufheben» meint das Wochengeruest: Tage, Ausschluesse, Wochenzahlen. Eine feste Regel
 * («Kraft nie am MX-Tag») und der abgemachte Makroplan haengen nicht daran und bleiben — aufgehoben
 * werden sie nur einzeln (festeRegelnAufheben, makroplanEntfernen). Null, wenn beides fehlt.
 */
export function nurRegelnUndMakroplan(s: TrainingSkeleton | null | undefined): TrainingSkeleton | null {
  if (!s) return null;
  return normalisiereSkelett({ eintraege: [], festeRegeln: s.festeRegeln, makroplan: s.makroplan, gesetztAm: s.gesetztAm, quelle: s.quelle });
}

/**
 * Teil-Aenderung: nicht genannte Tage bleiben stehen.
 *
 * WARUM MERGE UND NICHT ERSETZEN: eine Struktur wird im Gespraech ueber
 * mehrere Zuege ausgehandelt ("Di und Do" ... "ach ja, Sa ist der Longrun").
 * Ein voll ersetzendes Werkzeug wuerde beim zweiten Zug alles verlieren, was
 * im ersten vereinbart wurde — und das Modell muesste den kompletten Stand
 * jedes Mal fehlerfrei wiederholen.
 */
export function mergeSkelett(
  alt: TrainingSkeleton | null,
  patch: SkelettEintrag[],
  entfernen: { tag: Wochentag; slot?: "am" | "pm" }[] = [],
  meta: {
    quelle?: "chat" | "profil";
    wortlaut?: string;
    /** Ausschluesse ergaenzen. Wie die Eintraege: Teil-Aenderung, nicht Ersatz. */
    ausschluesse?: SkelettAusschluss[];
    /**
     * Ausschluesse aufheben. Ein blosser Wochentag hebt "keine harte Einheit"
     * auf (die Bedeutung von vor den anderen Arten), ein Paar genau diese Art.
     * Nie alle Arten eines Tages auf einmal: "freitags wieder Schwelle" darf
     * "freitags keine Doppeleinheit" nicht mitnehmen.
     */
    ausschluesseEntfernen?: (Wochentag | SkelettAusschluss)[];
    /** R-61: ERSETZT die ganze Streichreihenfolge — sie ist eine Rangfolge, kein Zusatz. */
    streichreihenfolge?: StreichEintrag[];
    streichreihenfolgeAufheben?: boolean;
    /** R-61: diesen Eintraegen die Anker-Markierung nehmen. */
    ankerAufheben?: StreichEintrag[];
    /** Diese festen Termine wieder verbindlich machen ("das Matchli ist ab jetzt fix"). */
    freiwilligAufheben?: StreichEintrag[];
    /** Wochenzahlen setzen: je Art ersetzt die neue die alte (Teil-Aenderung ueber die Arten hinweg). */
    wochenregeln?: SkelettWochenregel[];
    /** Wochenzahlen aufheben: dieser Art wird die vereinbarte Zahl genommen, es gelten wieder die Standardwerte. */
    wochenregelnAufheben?: SkelettWochenregel["typ"][];
    /** Feste Regeln ergaenzen; dieselbe Regel ersetzt sich selbst (lib/festeRegeln.ts). */
    festeRegeln?: SkelettRegel[];
    /** Feste Regeln aufheben, an ihrer Kennung. */
    festeRegelnAufheben?: string[];
    /** Der neue Makroplan als Ganzes (mergeMakroplan hat die Wochen schon zusammengefuehrt); null hebt ihn auf. */
    makroplan?: TrainingSkeleton["makroplan"] | null;
  } = {},
): TrainingSkeleton | null {
  const schluessel = (t: string, s?: string) => `${t}|${s ?? "-"}`;
  const map = new Map<string, SkelettEintrag>();
  for (const e of alt?.eintraege ?? []) map.set(schluessel(e.tag, e.slot), e);
  // Ein Patch-Eintrag OHNE Slot ersetzt den ganzen Tag — sonst blieben bei
  // einem Wechsel von "zwei Einheiten" auf "eine" die alten Haelften stehen.
  for (const e of patch) {
    // Ein Anker bleibt Anker, wenn der Tag nur neu benannt wird — aufgehoben
    // wird er ausdruecklich (ankerAufheben), nicht durch Weglassen.
    const vorher = map.get(schluessel(e.tag, e.slot));
    if (!e.slot) {
      for (const k of [...map.keys()]) if (k.startsWith(`${e.tag}|`)) map.delete(k);
    } else {
      // EINE TAGESHAELFTE NEBEN EINER GANZTAGS-EINHEIT MACHT DARAUS EIN PAAR.
      // "Di bleibt Lauf, dazu abends Kraft": der bisherige Dienstag wird die
      // andere Haelfte. Vorher standen danach Di|- und Di|pm nebeneinander,
      // und die Normalisierung behielt nur den ALTEN Eintrag — die neue
      // Haelfte war still weg, waehrend das Werkzeug "gespeichert" meldete.
      // Ein Ruhetag wird keine Haelfte: wer an dem Tag jetzt trainiert, hat
      // ihn aufgehoben.
      const ganz = map.get(schluessel(e.tag));
      if (ganz) {
        map.delete(schluessel(e.tag));
        const andere = e.slot === "am" ? "pm" : "am";
        if (ganz.rolle !== "ruhe" && !map.has(schluessel(e.tag, andere))) map.set(schluessel(e.tag, andere), { ...ganz, slot: andere });
      }
    }
    let neu: SkelettEintrag = e.anker === undefined && vorher?.anker ? { ...e, anker: true } : e;
    // Ebenso "freiwillig": ein fester Termin, der nur neu benannt wird ("Matchli
    // 18:30"), wird dadurch nicht zum Pflichttermin, den die Normalisierung jede
    // Woche erzwingt. Verbindlich wird er ausdruecklich (freiwilligAufheben).
    if (neu.rolle === "fix" && neu.freiwillig === undefined && vorher?.rolle === "fix" && vorher.freiwillig) neu = { ...neu, freiwillig: true };
    map.set(schluessel(e.tag, e.slot), neu);
  }
  for (const a of meta.ankerAufheben ?? []) {
    const e = map.get(schluessel(a.tag, a.slot));
    if (e?.anker) {
      const { anker: _weg, ...ohne } = e;
      void _weg;
      map.set(schluessel(a.tag, a.slot), ohne);
    }
  }
  for (const a of meta.freiwilligAufheben ?? []) {
    const e = map.get(schluessel(a.tag, a.slot));
    if (e?.freiwillig) {
      const { freiwillig: _weg, ...ohne } = e;
      void _weg;
      map.set(schluessel(a.tag, a.slot), ohne);
    }
  }
  for (const w of entfernen) {
    if (w.slot) map.delete(schluessel(w.tag, w.slot));
    else for (const k of [...map.keys()]) if (k.startsWith(`${w.tag}|`)) map.delete(k);
  }
  const weg = new Set(
    (meta.ausschluesseEntfernen ?? []).map((w) => (typeof w === "string" ? `${w}|intensitaet` : `${w.tag}|${w.was}`)),
  );
  // Die neuen nach den alten: die Normalisierung behaelt je (Tag, Art) den
  // spaeteren — "Di hoechstens 55" ersetzt "Di hoechstens 60".
  const ausschluesse = [...(alt?.ausschluesse ?? []), ...(meta.ausschluesse ?? [])].filter((a) => !weg.has(`${a.tag}|${a.was}`));

  return normalisiereSkelett({
    eintraege: [...map.values()],
    ausschluesse,
    // Einmalige Ausfaelle sind keine Vereinbarung ueber Wochentage — sie
    // bleiben bei jeder Aenderung des Skeletts stehen (sonst kaeme das
    // abgesagte Training mit der naechsten Skelett-Aenderung zurueck).
    ausfaelle: alt?.ausfaelle ?? [],
    streichreihenfolge: meta.streichreihenfolgeAufheben ? [] : (meta.streichreihenfolge ?? alt?.streichreihenfolge ?? []),
    // Die neuen nach den alten: die Normalisierung behaelt je Art die juengste.
    wochenregeln: [...(alt?.wochenregeln ?? []).filter((r) => !(meta.wochenregelnAufheben ?? []).includes(r.typ)), ...(meta.wochenregeln ?? [])],
    festeRegeln: mergeRegeln(alt?.festeRegeln ?? [], meta.festeRegeln ?? [], meta.festeRegelnAufheben ?? [], todayIsoZurich()),
    makroplan: meta.makroplan === undefined ? alt?.makroplan : meta.makroplan,
    gesetztAm: new Date().toISOString(),
    quelle: meta.quelle ?? alt?.quelle ?? "chat",
    ...(meta.wortlaut ?? alt?.wortlaut ? { wortlaut: meta.wortlaut ?? alt?.wortlaut } : {}),
  });
}

/** Rangfolge, wenn zwei Eintraege auf einen Tag zusammenfallen muessen. */
const ROLLEN_RANG: Record<SkelettRolle, number> = {
  fix: 5,
  schluessel: 4,
  athletik: 3,
  grundlage: 2,
  ruhe: 1,
};

/**
 * Was gilt an diesem Wochentag — unter Beruecksichtigung des Levels.
 *
 * EINSTEIGER: Abschnitt 8.4 verbietet fuer sie zwei Einheiten am selben Tag.
 * Ein gespeichertes am/pm-Paar wird deshalb auf EINEN Eintrag reduziert.
 * GESPEICHERT bleibt, was der Athlet gesagt hat — ANGEWANDT wird, was erlaubt
 * ist. Das ist der Unterschied zwischen "wir haben ihn nicht verstanden" und
 * "wir haben ihn verstanden und halten uns trotzdem an die Regel".
 */
export function skelettFuerTag(
  s: TrainingSkeleton | null,
  tag: string,
  level: Level,
): SkelettEintrag[] {
  if (!s) return [];
  const treffer = s.eintraege.filter((e) => e.tag === tag);
  if (treffer.length <= 1 || level !== "einsteiger") return treffer;
  // Der wichtigere Eintrag ueberlebt; ein fremder Termin immer.
  return [[...treffer].sort((a, b) => ROLLEN_RANG[b.rolle] - ROLLEN_RANG[a.rolle])[0]];
}

/**
 * DIE R-35-Kernabbildung: Rolle + Wochenlage -> Session-Typ.
 *
 * Genau das, was die Regel mit "Session-Typ-Zuweisung darin einsetzen" meint.
 * Rein, ohne Datenbank, ohne Modell — damit pruefbar.
 */
export function rolleZuSessionTyp(
  rolle: SkelettRolle,
  // KEIN `testwoche` mehr: es wurde durch beide Signaturen gereicht und in
  // keinem Rumpf gelesen. Der Testbefehl aus Abschnitt 3.2 kommt ueber den
  // Kontext-Block (lib/coach.ts), nicht ueber das Skelett. Soll er auch hier
  // wirken (in der Testwoche wird aus `schluessel` der Testbefehl statt
  // HIT/Schwelle), ist das eine bewusste fachliche Entscheidung samt Test —
  // kein durchgereichter Wert, der im Ziel verpufft.
  ctx: { blockwoche: boolean; taper: boolean },
): SessionTyp {
  switch (rolle) {
    case "fix":
      return "fix";
    case "ruhe":
      return "ruhe";
    case "athletik":
      // AUCH IM TAPER KRAFT — R-66 / Abschnitt 8.5 (Fassung v7). Hier stand
      // "im Taper faellt Athletik weg, der Tag wird locker", mit Verweis auf
      // Abschnitt 7. Das Dokument sagt jetzt das Gegenteil, mit Evidenzgrad A:
      // "In-Season-Erhalt 1x/Woche reicht nachweislich — null Einheiten fuehren
      // zum Verlust" (Roennestad 2010), und fuer die Wettkampfphase woertlich
      // "der Kraft-Slot wird NIE auf null gesetzt". Der Taper senkt den UMFANG
      // (Saetze halbieren, Gewichte halten, 16.5.4), nicht die Einheit — das
      // steht als Regel im Planungs-Prompt; hier bleibt der Typ "kraft".
      return "kraft";
    case "grundlage":
      return "z1z2";
    case "schluessel":
      // Die Zyklustabelle aus Abschnitt 1: Blockwoche = HIT, LIT-Woche =
      // Schwelle. Im Taper bleibt die Intensitaet, nur der Umfang sinkt.
      return ctx.blockwoche ? "hit" : "schwelle";
  }
}

/**
 * Session-Typ -> Skelett-ROLLE.
 *
 * Das Skelett speichert bewusst die Rolle und nicht die Intensitaet: welche
 * Woche wie hart ist, entscheidet der 3:1-Zyklus (Abschnitt 1/4), nicht eine
 * Absprache von vor drei Monaten. "schluessel" wird in der Blockwoche zu HIT,
 * in der LIT-Woche zur Schwelleneinheit.
 */
export function rolleAusSessionTyp(typ: SessionTyp | undefined, titel: string | undefined): SkelettRolle {
  // DER FALL, DER IN DER PRAXIS SCHIEFGING (R-35, Fassung v5): "fix" fehlte
  // hier, obwohl es ein gueltiger Session-Typ ist. Ein ausdruecklich als
  // fremder Termin markierter Tag fiel damit durch bis zur Titel-Heuristik und
  // landete meist auf "grundlage" — also "irgendeine lockere Einheit". Genau
  // dann ersetzt die naechste Neuplanung den Termin durch ein beliebiges
  // Grundlagentraining, und der vereinbarte "Social Ride" ist nach einer Woche
  // kommentarlos weg. Nur "fix" wird von fehlenderFixTermin (planNormalize)
  // in jeder kuenftigen Woche wieder eingesetzt.
  if (typ === "fix") return "fix";
  if (typ === "ruhe") return "ruhe";
  if (typ === "kraft") return "athletik";
  if (typ === "hit" || typ === "schwelle" || typ === "wettkampf") return "schluessel";
  if (typ === "z1z2") return "grundlage";
  // Ohne Session-Typ am Titel erkennen: ein fremder Termin (Vereinstraining,
  // Match, Gruppenausfahrt) ist nie eine Trainingsentscheidung und darf nie
  // verschoben werden. Bewusst breiter als vorher — ein wiederkehrender Termin
  // mit ANDEREN Leuten traegt fast immer einen Eigennamen ("Social Ride",
  // "Lauftreff") und keine Trainingsbeschreibung.
  const t = (titel ?? "").toLowerCase();
  if (/\bfix\b|verein|match|mannschaft|training mit|treff|social|gruppe|club|kurs|stamm/.test(t)) return "fix";
  if (/ruhe|frei|pause/.test(t)) return "ruhe";
  if (/kraft|athletik|gym/.test(t)) return "athletik";
  return "grundlage";
}

/** Wieviele harte Einheiten die Woche laut Abschnitt 1 traegt. */
export function hartBudget(blockwoche: boolean): number {
  return blockwoche ? 3 : 1;
}

/** Session-Typen, die als "harte Einheit" im Sinne einer Ausschlussregel gelten. */
const HART = QUALITAET_SESSION_TYPEN;

/**
 * Verstoesst dieser Tag gegen eine Ausschlussregel ("freitags nie Schwelle")?
 *
 * WETTKAMPF IST AUSGENOMMEN — und das ist kein Versehen: ein Wettkampf ist
 * keine Trainingsentscheidung der Engine. Faellt er auf den ausgeschlossenen
 * Tag, hat der Athlet ihn selbst dorthin gelegt.
 */
export function verletztAusschluss(
  s: TrainingSkeleton | null,
  tag: string,
  sessionTyp: string | null | undefined,
): boolean {
  if (!s?.ausschluesse?.length || !sessionTyp) return false;
  if (!HART.has(sessionTyp)) return false;
  return hatAusschluss(s, tag, "intensitaet");
}

// ── FESTE VEREINBARUNGEN: PRUEFEN, NICHT HOFFEN ────────────────────────────
//
// Anlass (26.10.2026, zwei Athleten an einem Tag):
//   - Erich hatte "Di und Do Doppeltag: morgens Lauf, abends Kraft" abgemacht.
//     Es stand zweimal im Gedaechtnis, im Skelett aber Di und Do als EINE
//     Grundlage — und keine Pruefung merkte, dass der Plan am 03.11. und
//     05.11. nur je eine Einheit trug.
//   - Noe hatte "Di-Do keine Doppeleinheit" und "morgens Di-Fr nie" gesagt.
//     Die Neuplanung legte am Dienstag Kraft auf den Morgen.
// Die Rolle allein sagt nur, WAS der Tag traegt. Diese Pruefung sagt, ob der
// Plan die Abmachung ueber Anzahl und Tageszeit eingehalten hat — dieselbe
// Antwort fuer /plan, das Edit-Werkzeug und den Neuaufbau.

/** Eine Planzeile, wie sie aus Modell, Plansicht oder Datenbank kommt. */
export type VereinbarungsZeile = {
  date: string;
  title: string;
  slot?: string | null;
  startTime?: string | null;
  sessionTyp?: string | null;
  durationMin?: number | null;
  pinned?: boolean | null;
};

/**
 * doppel = zwei Einheiten trotz "hoechstens eine"; vormittag = vor 12 Uhr trotz
 * Verbot; doppeltag = vereinbartes Paar fehlt; ruhetag = Ruhetag, wo keiner
 * vereinbart ist; intensitaetVormittag = harte Einheit vor 12 Uhr; laenger /
 * kuerzer = Trainingszeit des Tages ueber / unter der Abmachung; anker = am
 * Ankertag einer Grundlage steht eine harte Einheit oder keine lockere Einheit
 * der vereinbarten Sportart (nur Kraft, ein Rad statt des langen Laufs).
 */
export type VereinbarungsArt = "doppel" | "vormittag" | "doppeltag" | "ruhetag" | "intensitaetVormittag" | "laenger" | "kuerzer" | "anker";

export type VereinbarungsVerstoss = {
  datum: string;
  tag: Wochentag;
  art: VereinbarungsArt;
  text: string;
};

/**
 * Kann diese Abweichung eine Abwaegung sein statt eines Fehlers? Weniger als
 * vereinbart — ein fehlendes Paar, ein Ruhetag, eine kuerzere Einheit — ist im
 * Taper, im Deload oder bei einem Infekt die Absicht. Mehr als vereinbart
 * (zwei Einheiten, zu lang, zur falschen Tageszeit) ist es nie.
 *
 * DIE EINE STELLE dafuer: /plan (Warnung statt Fehler), der Zweitversuch des
 * Neuaufbaus und der Batch-Weg lesen sie (bis zum 12.11.2026 auch der Nachtlauf). Vorher stand an vier
 * Stellen `art === "doppeltag"` — eine neue weiche Art haette jede davon
 * einzeln gebraucht.
 *
 * "anker" ist bewusst HART: ein Anker wird nie gestrichen (R-61), auch nicht im
 * Taper oder in der Entlastung — dort wird er kuerzer, nicht hart und nicht Kraft.
 */
export function istWeicherVerstoss(art: VereinbarungsArt): boolean {
  return art === "doppeltag" || art === "ruhetag" || art === "kuerzer";
}

/** Ein Ruhetag ist keine Einheit — weder fuer "hoechstens eine" noch fuer das Paar. */
export function istTrainingsZeile(z: { title: string; sessionTyp?: string | null; durationMin?: number | null }): boolean {
  if (z.sessionTyp === "ruhe") return false;
  if (/^\s*ruhetag/i.test(z.title)) return false;
  return !(z.durationMin === 0 && /ruhe|frei|pause/i.test(z.title));
}

/** Stunde aus "HH:MM" — null bei allem, was keine lesbare Uhrzeit ist. */
function stundeAus(zeit: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((zeit ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  return h >= 0 && h <= 23 ? h : null;
}

/** Liegt die Zeile vor 12 Uhr — als Morgen-Slot oder mit einer Startzeit davor? */
export function liegtVormittags(z: { slot?: string | null; startTime?: string | null }): boolean {
  if (z.slot === "am") return true;
  const h = stundeAus(z.startTime);
  return h != null && h < 12;
}

/** "Di 27.10." */
function datumKurz(iso: string, tag: string): string {
  const [, m, t] = iso.split("-");
  return `${tag} ${t}.${m}.`;
}

/** Wochentag eines Datums-Labels, rein aus Jahr/Monat/Tag (wie lib/time.ts). */
function wochentagAus(iso: string): Wochentag | null {
  const [j, m, t] = iso.split("-").map(Number);
  if (!j || !m || !t) return null;
  const d = new Date(Date.UTC(j, m - 1, t)).getUTCDay();
  return WOCHENTAGE[(d + 6) % 7];
}

/**
 * Verletzt der Plan eine feste Vereinbarung ueber Anzahl oder Tageszeit?
 *
 * Bewusst nachsichtig, wo der Athlet selbst entschieden hat: ein Tag, dessen
 * Einheiten alle vereinbart (gepinnt) sind, ist seine Entscheidung und wird
 * nicht gemeldet. Ein Tag OHNE Einheit meldet kein fehlendes Paar — ein
 * bewusster Ruhetag (Infekt, Taper, Deload) ist eine Abwaegung, kein
 * Vergessen; der fehlende Anker ist eine andere Pruefung (planSanity).
 */
export function pruefeVereinbarungen(
  s: TrainingSkeleton | null | undefined,
  zeilen: VereinbarungsZeile[],
  level: Level = "amateur",
  opts: {
    /**
     * Tage, an denen ein fehlendes Paar keine Abweichung ist: Wettkampftage.
     * Der Wettkampf IST die Belastung des Tages (Normalisierung und
     * Planungs-Prompt sagen dasselbe) — ein Morgenlauf davor waere falsch.
     */
    ohnePaar?: ReadonlySet<string>;
  } = {},
): VereinbarungsVerstoss[] {
  if (!s) return [];
  const proTag = new Map<string, VereinbarungsZeile[]>();
  for (const z of zeilen) (proTag.get(z.date) ?? proTag.set(z.date, []).get(z.date)!).push(z);

  const out: VereinbarungsVerstoss[] = [];
  for (const [datum, alle] of [...proTag].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const tag = wochentagAus(datum);
    if (!tag) continue;
    const kurz = datumKurz(datum, tag);
    const training = alle.filter(istTrainingsZeile);
    if (training.length === 0) {
      // Ein geplanter Ruhetag an einem Tag, an dem der Athlet keinen hat
      // ("nur Mo und Fr sind Ruhetage"). Ein Tag ohne jede Zeile zaehlt nicht —
      // dort hat niemand etwas entschieden —, ein vereinbarter (gepinnter) auch
      // nicht: den hat er selbst so gewollt.
      if (hatAusschluss(s, tag, "ruhetag") && !alle.every((z) => z.pinned)) {
        out.push({ datum, tag, art: "ruhetag", text: `${kurz}: Ruhetag geplant — an diesem Tag ist kein Ruhetag vereinbart, seine Ruhetage sind andere Tage.` });
      }
      continue;
    }
    if (training.every((z) => z.pinned)) continue;

    // DER ANKER TRAEGT, WAS VEREINBART IST (R-61). Dass am Ankertag ueberhaupt etwas
    // steht, prueft planSanity; hier geht es um den Inhalt. Am 15.11.2026 stand an
    // Fynns Longrun-Sonntag eine VO2max-Einheit ("Ankereinheit alternativ zum
    // Longrun"), und weil nur gezaehlt wurde, OB eine Einheit dasteht, galt der Anker
    // als erfuellt — im Zweitversuch und im Edit-Werkzeug zaehlte er gar nicht.
    // Ein Wettkampf an diesem Tag ersetzt den Anker (wie das Paar).
    if (!opts.ohnePaar?.has(datum)) {
      for (const e of skelettFuerTag(s, tag, level).filter((x) => x.anker && x.rolle === "grundlage")) {
        const befund = ankerInhaltVerletzt(e, training);
        if (befund) out.push({ datum, tag, art: "anker", text: `${kurz}: ${befund}` });
      }
    }

    // Harte Einheit vormittags, wo nur die harte nicht darf ("harte Laeufe
    // nicht morgens im Dunkeln") — lockere und Kraft duerfen morgens bleiben.
    if (hatAusschluss(s, tag, "intensitaetVormittag")) {
      for (const z of training.filter((x) => !x.pinned && HART.has(x.sessionTyp ?? sessionTypAusText(x.title)) && liegtVormittags(x))) {
        out.push({
          datum,
          tag,
          art: "intensitaetVormittag",
          text: `${kurz}: "${z.title}" ist hart und liegt vormittags${z.startTime ? ` (${z.startTime})` : ""} — an diesem Tag gehoert eine harte Einheit auf ab 12 Uhr.`,
        });
      }
    }
    // Dauer-Grenzen gelten fuer die Trainingszeit des GANZEN Tages ("dienstags
    // habe ich hoechstens eine Stunde"). Fehlt bei einer Zeile die Dauer, zaehlt
    // fuer "laenger" das Bekannte (zu lang bleibt zu lang); "kuerzer" laesst sich
    // dann nicht behaupten und wird nicht gemeldet.
    const bekannt = training.filter((z) => typeof z.durationMin === "number");
    const summe = bekannt.reduce((acc, z) => acc + (z.durationMin as number), 0);
    const hoechstens = ausschlussMinuten(s, tag, "laenger");
    if (hoechstens != null && summe > hoechstens) {
      out.push({ datum, tag, art: "laenger", text: `${kurz}: ${summe} Min Training — an diesem Tag sind hoechstens ${hoechstens} Min vereinbart.` });
    }
    const mindestens = ausschlussMinuten(s, tag, "kuerzer");
    if (mindestens != null && bekannt.length === training.length && summe < mindestens) {
      out.push({ datum, tag, art: "kuerzer", text: `${kurz}: ${summe} Min Training — an diesem Tag sind mindestens ${mindestens} Min vereinbart.` });
    }

    if (hatAusschluss(s, tag, "doppel") && training.length > 1) {
      out.push({
        datum,
        tag,
        art: "doppel",
        text: `${kurz}: ${training.length} Einheiten (${training.map((z) => z.title).join(" + ")}) — an diesem Tag ist hoechstens EINE Einheit vereinbart. Eine gekoppelte Einheit gehoert in EINEN Eintrag.`,
      });
    }
    if (hatAusschluss(s, tag, "vormittag")) {
      for (const z of training.filter((x) => !x.pinned && liegtVormittags(x))) {
        out.push({
          datum,
          tag,
          art: "vormittag",
          text: `${kurz}: "${z.title}" liegt vormittags${z.startTime ? ` (${z.startTime})` : ""} — an diesem Tag ist vor 12 Uhr kein Training moeglich.`,
        });
      }
    }
    // Faellt eine Haelfte (ein fester Termin) an diesem Datum aus, ist der Tag
    // kein vereinbarter Doppeltag mehr — sonst forderte die Pruefung den
    // abgesagten Termin zurueck ("abgesagt heisst abgesagt").
    const paar = paarAm(s, tag, datum, level);
    if (paar.length === 2 && training.length < 2 && !opts.ohnePaar?.has(datum)) {
      const soll = paar.map((e) => `${e.slot}: ${e.rolle}${e.sport ? ` (${e.sport})` : ""}`).join(", ");
      out.push({
        datum,
        tag,
        art: "doppeltag",
        text: `${kurz}: nur eine Einheit geplant — vereinbart ist ein Doppeltag (${soll}).`,
      });
    }
  }
  return out;
}

/**
 * Die Tage mit einem Wettkampf (keine Trainingslager) — fuer `ohnePaar`. Eine
 * Stelle fuer /plan, Chat-Befunde und Neuaufbau.
 */
export function wettkampfDaten(races: { date: string; kind?: string | null }[]): Set<string> {
  return new Set(races.filter((r) => (r.kind ?? "wettkampf") === "wettkampf").map((r) => r.date));
}

/** Wie eine Sportart-Familie in einem Befund heisst. */
const FAMILIE_NAME: Partial<Record<SportFamilie, string>> = {
  lauf: "Laufen",
  rad: "Rad",
  schwimmen: "Schwimmen",
  ski: "Langlauf",
  mx: "Motocross",
  fussball: "Fussball",
};

/** Die Sportart, die ein Skelett-Eintrag nennt (Feld `sport` oder Hinweis: "Longrun" ist Laufen) — null, wenn keine eindeutige. */
function eintragSportart(e: SkelettEintrag): SportFamilie | null {
  const f = sportFamilie(e.sport, e.hinweis);
  return f && f !== "sonst" ? f : null;
}

/**
 * Was am Ankertag einer Grundlage nicht stimmt — null, wenn er traegt, was vereinbart ist.
 *
 * Vereinbart ist eine LOCKERE Einheit: keine harte daneben (sie macht aus dem langen
 * lockeren Tag einen harten, und der Abstand harter Tage verschiebt dann den Rest der
 * Woche) und nicht nur Kraft. Nennt der Eintrag eine Sportart, muss die lockere Einheit
 * dazu passen: ein Rad ersetzt keinen langen Lauf. Was sich nicht bestimmen laesst,
 * sperrt nichts (sportFamilie).
 *
 * Vereinbarte (gepinnte) Zeilen hat der Athlet selbst gesetzt: eine harte davon zaehlt
 * nicht, und steht eine an diesem Tag, ist der Tag seine Entscheidung.
 */
function ankerInhaltVerletzt(e: SkelettEintrag, training: VereinbarungsZeile[]): string | null {
  // Ein Anker mit Tageshaelfte gilt fuer seine Haelfte; eine Zeile ohne Haelfte kann sie sein.
  const kandidaten = e.slot ? training.filter((z) => z.slot === e.slot || !z.slot || z.slot === "ganztags") : training;
  const name = e.hinweis ? `"${e.hinweis}"` : "eine lockere Einheit";
  const typ = (z: VereinbarungsZeile) => z.sessionTyp ?? sessionTypAusText(z.title);
  const hart = kandidaten.filter((z) => !z.pinned && HART.has(typ(z)));
  if (hart.length > 0) {
    return `"${hart.map((z) => z.title).join('" + "')}" ist hart — der Tag ist als Anker vereinbart (${name}, locker). Die harte Einheit gehoert auf einen anderen Tag; der Anker wird nie gestrichen.`;
  }
  if (kandidaten.some((z) => z.pinned)) return null;
  const sportart = eintragSportart(e);
  const istKraft = (z: VereinbarungsZeile) => typ(z) === "kraft" || sportFamilie(z.title) === "kraft";
  if (kandidaten.some((z) => !istKraft(z) && passtZurEinheit(sportart, sportFamilie(z.title)))) return null;
  const geplant = kandidaten.length > 0 ? kandidaten.map((z) => `"${z.title}"`).join(" + ") : "an diesem Tagesabschnitt nichts";
  const was = sportart && FAMILIE_NAME[sportart] ? `lockere Einheit (${FAMILIE_NAME[sportart]})` : "lockere Einheit";
  return `keine ${was} am Anker (${name}) — geplant ist ${geplant}. Der Anker wird nie gestrichen; Kraft oder eine andere Sportart ersetzen ihn nicht.`;
}

/** Das vereinbarte am/pm-Paar an diesem Datum — leer, wenn eine Haelfte ausfaellt oder es keins gibt. */
function paarAm(s: TrainingSkeleton, tag: Wochentag, datum: string, level: Level): SkelettEintrag[] {
  const paar = skelettFuerTag(s, tag, level).filter((e) => e.slot && e.rolle !== "ruhe");
  return paar.length === 2 && !paar.some((e) => faelltAus(s, datum, e)) ? paar : [];
}

/** Wie eine Rolle im Auftrag heisst — fuer das Modell, nicht fuer den Athleten. */
const ROLLE_AUFTRAG: Record<SkelettRolle, string> = {
  schluessel: "ein Qualitaetsreiz der Woche (Schwelle, VO2max oder Wettkampftempo; in einer Blockwoche HIT)",
  grundlage: "locker",
  athletik: "Kraft/Athletik",
  ruhe: "frei",
  fix: "fester Termin",
};

/** Was ein Anker an seinem Tag verlangt — dieselbe Regel, die pruefeVereinbarungen prueft. */
function ankerAuftrag(e: SkelettEintrag): string {
  const wo = e.slot ? ` (${e.slot})` : "";
  const was = e.hinweis ? `${e.hinweis} — ` : "";
  if (e.rolle === "grundlage") {
    const sportart = eintragSportart(e);
    const sport = sportart && FAMILIE_NAME[sportart] ? ` (${FAMILIE_NAME[sportart]})` : "";
    return `Anker${wo}: ${was}eine lockere Einheit${sport}, keine harte und nicht nur Kraft; wird nie gestrichen (in Taper oder Entlastung kuerzer, aber da)`;
  }
  return `Anker${wo}: ${was}${ROLLE_AUFTRAG[e.rolle]}; wird nie gestrichen`;
}

/**
 * Die festen Vereinbarungen fuer GENAU die Tage dieser Planung — ans ENDE des
 * Kontexts.
 *
 * Dasselbe Muster wie gemeinsameTermineAuftrag (lib/partnerTermine.ts) und
 * die Gelaende-Grenzen: mitten in einem langen Kontext uebersah das Modell den
 * Skelett-Block. Am 26.10.2026 lagen beim Neuaufbau rund 107'000 Tokens
 * zwischen dem Block und der Stelle, an der das Modell zu schreiben anfing.
 * Leer, wenn das Skelett nichts ueber Anzahl, Tageszeit, Ruhe oder Intensitaet
 * sagt — dann gibt es auch nichts zu wiederholen.
 */
export function vereinbarungenAuftrag(
  s: TrainingSkeleton | null | undefined,
  daten: string[],
  level: Level = "amateur",
  /** Wettkampftage: dort verlangt der Block kein Paar (siehe pruefeVereinbarungen). */
  opts: { ohnePaar?: ReadonlySet<string> } = {},
): string {
  if (!s || daten.length === 0) return "";
  const gruppen: { schluessel: string; text: string; daten: string[] }[] = [];
  const zu = (schluessel: string, text: string, datum: string) => {
    const g = gruppen.find((x) => x.schluessel === schluessel);
    if (g) g.daten.push(datum);
    else gruppen.push({ schluessel, text, daten: [datum] });
  };
  for (const datum of [...daten].sort()) {
    const tag = wochentagAus(datum);
    if (!tag) continue;
    const eintraege = skelettFuerTag(s, tag, level);
    const paar = paarAm(s, tag, datum, level);
    if (paar.length === 2 && !opts.ohnePaar?.has(datum)) {
      const teile = [...paar]
        .sort((a, b) => (a.slot === b.slot ? 0 : a.slot === "am" ? -1 : 1))
        .map((e) => `${e.slot}: ${ROLLE_AUFTRAG[e.rolle]}${e.sport ? ` (${e.sport})` : ""}${e.hinweis ? ` — ${e.hinweis}` : ""}`)
        .join("; ");
      zu(`paar|${tag}`, `zwei Einheiten, zwei Eintraege mit slot "am" und "pm" (${teile})`, datum);
    }
    if (eintraege.length === 1 && eintraege[0].rolle === "ruhe") zu("ruhe", "Ruhetag", datum);
    for (const e of eintraege.filter((x) => x.rolle === "fix" && !faelltAus(s, datum, x))) {
      const name = e.hinweis ? ` (${e.hinweis})` : e.sport ? ` (${e.sport})` : "";
      if (e.freiwillig) {
        zu(
          `fixFrei|${tag}|${e.hinweis ?? e.sport ?? ""}`,
          `freiwilliger fester Termin${name} — er geht hin, wenn es passt: plane ihn ein, wenn die Woche es zulaesst, sonst gestalte den Tag frei; nie auf einen anderen Tag verschieben`,
          datum,
        );
      } else {
        zu(`fix|${tag}|${e.hinweis ?? e.sport ?? ""}`, `fester Termin${name}, nicht verschiebbar`, datum);
      }
    }
    // Die Anker (R-61) gehoeren ans Ende wie die Termine: im Skelett-Block mitten im
    // Kontext ging Fynns Longrun-Anker in einer knappen Woche zuerst verloren
    // (15.11.2026). Ein Wettkampf an diesem Tag ersetzt den Anker.
    if (!opts.ohnePaar?.has(datum)) {
      for (const e of eintraege.filter((x) => x.anker)) zu(`anker|${tag}|${e.slot ?? "-"}`, ankerAuftrag(e), datum);
    }
    if (hatAusschluss(s, tag, "doppel"))
      zu("doppel", 'hoechstens EINE Einheit — keine Doppeleinheit, auch wenn das Wochenbudget knapp wird. Eine gekoppelte Einheit ("Kraft, danach Ride") steht in EINEM Eintrag', datum);
    if (hatAusschluss(s, tag, "vormittag")) zu("vormittag", 'nichts vor 12 Uhr — kein slot "am", keine startTime vor 12:00', datum);
    if (hatAusschluss(s, tag, "intensitaet")) zu("intensitaet", "keine harte Einheit (hit/schwelle)", datum);
    if (hatAusschluss(s, tag, "intensitaetVormittag"))
      zu("intensitaetVormittag", 'eine harte Einheit (hit/schwelle) erst ab 12 Uhr — slot "pm" oder startTime ab 12:00; lockere Einheiten und Kraft duerfen morgens', datum);
    if (hatAusschluss(s, tag, "ruhetag"))
      zu("ruhetag", "KEIN Ruhetag — plane eine Einheit (in Taper oder Deload eine kurze lockere); nur Krankheitszeichen gehen vor", datum);
    const hoechstens = ausschlussMinuten(s, tag, "laenger");
    if (hoechstens != null) zu(`laenger|${hoechstens}`, `zusammen hoechstens ${hoechstens} Min Training — mehr Zeit hat er an diesem Tag nicht`, datum);
    const mindestens = ausschlussMinuten(s, tag, "kuerzer");
    if (mindestens != null) zu(`kuerzer|${mindestens}`, `wenn trainiert wird, zusammen mindestens ${mindestens} Min`, datum);
  }
  if (gruppen.length === 0) return "";
  const zeilen = gruppen.map((g) => {
    const tage = g.daten.map((d) => datumKurz(d, wochentagAus(d) ?? "")).join(", ");
    return `- ${tage}: ${g.text}.`;
  });
  return (
    "\n\n## Feste Vereinbarungen fuer diese Planung\n" +
    "Aus dem Wochenskelett, mit dem Athleten abgemacht. Sie gelten an JEDEM genannten Tag, auch in der zweiten Woche, und gehen dem Wochenbudget, dem bisherigen Plan und jedem Standardmuster vor:\n" +
    zeilen.join("\n")
  );
}

export type SkelettAbweichung = { tag: string; datum: string; erwartet: SkelettRolle; bekommen: string };

/**
 * Hat der erzeugte Plan das Skelett eingehalten?
 *
 * DIE EINZIGE KONTROLLE, DIE ES GIBT — und deshalb wichtiger als sie aussieht:
 * fuer Athleten mit individuellem Plan laeuft der deterministische Fallback
 * gar nicht, das Skelett wirkt dort AUSSCHLIESSLICH ueber den Prompt. Ob das
 * Modell ihm gefolgt ist, weiss sonst niemand.
 *
 * Bewusst BERICHTEN statt MUTIEREN: einen fehlenden Skelett-Tag nachtraeglich
 * einzufuegen wuerde gegen die Abwaegung arbeiten, die das Modell aus
 * Wettkampf, Lager, Testwoche und Ueberlastung gerade getroffen hat.
 */
export function skelettAbgleich(
  s: TrainingSkeleton | null,
  plan: { date: string; day: string; sessionTyp?: SessionTyp | null; title: string }[],
  ctx: { blockwoche: boolean; taper: boolean; level: Level },
): SkelettAbweichung[] {
  if (!s) return [];
  const out: SkelettAbweichung[] = [];
  for (const tagPlan of plan) {
    const erwartet = skelettFuerTag(s, tagPlan.day, ctx.level);
    if (erwartet.length === 0) continue;
    for (const e of erwartet) {
      // Ein vereinbarter Ausfall ist keine Abweichung, sondern die Absprache — und
      // ein freiwilliger Termin, der diese Woche nicht im Plan steht, auch nicht.
      if (e.rolle === "fix" && (e.freiwillig || faelltAus(s, tagPlan.date, e))) continue;
      const soll = rolleZuSessionTyp(e.rolle, ctx);
      // Ist-Typ des Tages: wir vergleichen die KLASSE, nicht den Titel.
      const ist = tagPlan.sessionTyp ?? null;
      if (ist == null) continue; // ohne Typ kein belastbarer Vergleich
      if (ist === soll || ist === "wettkampf") continue;
      // Gating und Wettkampf duerfen abweichen — das ist Vorrang, kein Fehler.
      // Rein struktureller Fall: ein Ruhetag, wo eine Einheit stehen sollte,
      // oder umgekehrt.
      if (soll === "ruhe" && ist !== "ruhe") {
        out.push({ tag: e.tag, datum: tagPlan.date, erwartet: e.rolle, bekommen: ist });
      } else if (soll !== "ruhe" && ist === "ruhe") {
        out.push({ tag: e.tag, datum: tagPlan.date, erwartet: e.rolle, bekommen: "ruhe" });
      } else if (e.rolle === "fix" && ist !== "fix") {
        // Ein fremder Termin ist nicht verschiebbar — das ist der Fall, der
        // den Athleten wirklich stoert.
        out.push({ tag: e.tag, datum: tagPlan.date, erwartet: e.rolle, bekommen: ist });
      }
    }
  }
  return out;
}

/**
 * Wird die Sportart eines Skelett-Eintrags nach dem Wechsel noch betrieben?
 * Triathlon enthaelt Laufen und Rad; Rad und MTB sind dasselbe Rad.
 */
function wirdBetrieben(sport: string, sportarten: ReadonlySet<string>): boolean {
  return sportarten.has(sport) || [...sportarten].some((s) => eigenesProfil(s)?.uebertragbarkeit.enthaelt.includes(sport));
}

/**
 * Nach einem Sportartwechsel: was gehoert der abgelegten Sportart?
 *
 * Bis zum 26.10.2026 nirgends aufgerufen — und als Fassung nur fuer das Feld
 * `sport`. Ein fester Termin wie "Di fix, MX Technik" blieb damit stehen, und
 * die Normalisierung erzwang ihn bei jedem Neuaufbau als Fixtermin (Noe nach
 * dem Ende von Motocross). Jetzt:
 *   - ein FESTER Termin einer abgelegten Sportart faellt ganz weg — erkannt an
 *     seiner Sportart oder daran, dass sein Hinweis sie nennt ("MX Technik");
 *   - jede andere Rolle bleibt: "Di morgens, Do abends" gilt weiter, auch nach
 *     dem Wechsel. Nur die Sportart-Zuordnung war ueberholt und faellt weg.
 * `weggefallen` traegt je abgelegter Sportart die Woerter, an denen ein
 * Hinweis sie nennt (Kennung und Name, z.B. "mx", "motocross").
 */
export function bereinigeSkelettSportarten(
  s: TrainingSkeleton | null,
  sportarten: string[],
  weggefallen: { id: string; worte: string[] }[] = [],
): TrainingSkeleton | null {
  if (!s) return null;
  const { eintraege, entfernt, geaendert } = bereinige(s, sportarten, weggefallen);
  void entfernt;
  if (!geaendert) return s;
  // Durch die Normalisierung: faellt eine Paarhaelfte weg, verliert die andere
  // ihren Slot, und Streichreihenfolge oder Anker auf den Termin fallen mit.
  return normalisiereSkelett({ ...s, eintraege }) ?? null;
}

/** Die Aufraeum-Regel von bereinigeSkelettSportarten, mit dem, was sie entfernt hat. */
function bereinige(
  s: TrainingSkeleton,
  sportarten: string[],
  weggefallen: { id: string; worte: string[] }[],
): { eintraege: SkelettEintrag[]; entfernt: SkelettEintrag[]; geaendert: boolean } {
  const aktiv = new Set(sportarten);
  const nennt = (hinweis: string | undefined) => {
    const t = (hinweis ?? "").toLowerCase();
    return weggefallen.some((w) => w.worte.some((wort) => new RegExp(`(^|[^a-z0-9äöü])${wort.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(t)));
  };
  let geaendert = false;
  const eintraege: SkelettEintrag[] = [];
  const entfernt: SkelettEintrag[] = [];
  for (const e of s.eintraege) {
    const fremd = e.sport != null && !wirdBetrieben(e.sport, aktiv);
    if (e.rolle === "fix" && (fremd || (!e.sport && nennt(e.hinweis)))) {
      geaendert = true;
      entfernt.push(e);
      continue;
    }
    if (fremd) {
      geaendert = true;
      const { sport: _weg, ...rest } = e;
      void _weg;
      eintraege.push(rest);
      continue;
    }
    eintraege.push(e);
  }
  return { eintraege, entfernt, geaendert };
}

/** Die Sportart-Familien, die diese Sportarten betreiben (Triathlon: Laufen, Rad, Schwimmen; Hyrox laeuft). */
export function betriebeneFamilien(sportarten: readonly string[]): Set<SportFamilie> {
  const f = new Set<SportFamilie>();
  for (const id of sportarten) {
    const eigene = sportFamilie(id);
    if (eigene && eigene !== "sonst") f.add(eigene);
    eigenesProfil(id)?.uebertragbarkeit.familien.forEach((x) => f.add(x));
  }
  return f;
}

/**
 * Nach einem Sportartwechsel: aufraeumen UND sagen, was offen ist (Fynns Delta vom
 * 14.11.2026: feste Termine der beendeten Sportart "zur Bestaetigung vorlegen statt still
 * weiterfuehren").
 *
 * Fynn nahm am 10.11.2026 Fussball aus seinen Sportarten. "Mi fix Matchli
 * (freiwillig)" blieb stehen, weil das Aufraeumen nur "fussball" und "Fussball"
 * kannte — still, und die Normalisierung erzwang das Matchli weiter jede Woche.
 * Er spielte es am 11.11. noch: still loeschen waere ebenso falsch gewesen.
 *
 *   - Was das Aufraeumen erkennt (Kennung im Feld `sport`, Name der Sportart im
 *     Hinweis), faellt wie bisher weg — und steht jetzt in `entfernt`.
 *   - Ein fester Termin, den erst die Sportart-Familie erkennt ("Matchli", "Match",
 *     "Moto-Training"), BLEIBT und steht in `offen`: der Coach fragt, /profil zeigt es.
 *
 *
 * Dazu die Wochenzahlen (Fynns Delta, Regel zum Sportartwechsel: gespeicherte Struktur-Eintraege wie "1 harte Einheit"
 * zur Bestaetigung vorlegen, Kontingent neu ableiten):
 *   - eine vereinbarte Sportart je Woche, die nicht mehr betrieben wird ("Rad 1x pro
 *     Woche", Rad abgelegt), faellt weg und steht in `entfernt` — wie ein fester Termin
 *     mit ihrer Kennung;
 *   - eine vereinbarte Qualitaets- oder VO2max-Zahl bleibt und steht in `regeln`: sie
 *     kann neben der abgelegten Sportart vereinbart worden sein ("hoechstens eine harte
 *     Einheit", weil der Match der zweite harte Tag war). Auch wenn eine Sportart NEU
 *     dazukommt — dann ist das Kontingent ebenso neu zu bestaetigen.
 *
 * Unveraendert (dieselbe Referenz), wenn der Wechsel nichts betrifft — dann bleibt
 * auch ein frueherer offener Wechsel stehen.
 */
export function skelettNachSportwechsel(
  s: TrainingSkeleton | null,
  sportarten: string[],
  weggefallen: { id: string; name: string; worte: string[] }[],
  am: string,
  opts: {
    /** Sportarten, die dazukamen. */
    neu?: { id: string; name: string }[];
    /** Das Kontingent zur Bestaetigung vorlegen? Nicht in der Einrichtung — dort ist die Wahl kein Wechsel. */
    kontingent?: boolean;
  } = {},
): TrainingSkeleton | null {
  const neu = opts.neu ?? [];
  // Die Blockphase gilt nur mit Rad oder MTB als Hauptsportart (lib/grundmodell.ts). Wird eine
  // andere Hauptsportart, faellt sie weg und steht in `entfernt` — auch, wenn Rad als Zweitsportart
  // bleibt und sonst nichts wegfaellt.
  const blockWeg = (s?.wochenregeln ?? []).some((r) => r.typ === "block") && !BLOCK_OPTION_SPORTARTEN.has(sportarten[0] ?? "");
  if (!s || (weggefallen.length === 0 && neu.length === 0 && !blockWeg)) return s;
  const { eintraege, entfernt, geaendert } = bereinige(s, sportarten, weggefallen);
  const betrieben = betriebeneFamilien(sportarten);
  // Ueber die Familien der abgelegten Sportart, nicht ueber ihre Kennung allein: auch
  // Triathlon (Laufen, Rad, Schwimmen) legt Familien ab.
  const abgelegtVon = (familie: SportFamilie) => weggefallen.find((x) => betriebeneFamilien([x.id]).has(familie));
  const offen: SkelettSportwechsel["offen"] = [];
  for (const e of eintraege) {
    if (e.rolle !== "fix") continue;
    const familie = sportFamilie(e.hinweis);
    if (!familie || familie === "sonst" || betrieben.has(familie)) continue;
    const w = abgelegtVon(familie);
    if (w) offen.push({ tag: e.tag, ...(e.slot ? { slot: e.slot } : {}), sport: w.id, name: w.name });
  }
  const entfernteRegeln: SkelettWochenregel[] = [];
  const wochenregeln = (s.wochenregeln ?? []).filter((r) => {
    if (r.typ === "block" && blockWeg) {
      entfernteRegeln.push(r);
      return false;
    }
    if (r.typ !== "sport" || !r.sport) return true;
    // Eine freie Sportart («Rudern») hat keine Familie: sie faellt mit ihrem Namen weg.
    if (weggefallen.some((x) => falte(x.id) === falte(r.sport!))) {
      entfernteRegeln.push(r);
      return false;
    }
    const familie = sportFamilie(r.sport);
    if (!familie || familie === "sonst" || betrieben.has(familie) || !abgelegtVon(familie)) return true;
    entfernteRegeln.push(r);
    return false;
  });
  const tag = am.slice(0, 10);
  const regeln = opts.kontingent === false ? [] : [
    ...new Set(
      wochenregeln
        .filter((r) => (r.typ === "qualitaet" || r.typ === "vo2max") && (r.bis == null || r.bis >= tag))
        .map((r) => r.typ as "qualitaet" | "vo2max"),
    ),
  ];
  if (!geaendert && offen.length === 0 && entfernteRegeln.length === 0 && regeln.length === 0) return s;
  const text = (e: SkelettEintrag) => `${eintragName(e)} ${e.hinweis ?? e.sport ?? "fester Termin"}`;
  return (
    normalisiereSkelett({
      ...s,
      eintraege,
      wochenregeln,
      sportwechsel: {
        am,
        offen,
        entfernt: [
          ...entfernt.map(text),
          ...entfernteRegeln.map((r) => (r.typ === "block" ? `Blockphase bis ${datumKurz(r.bis ?? "", wochentagAus(r.bis ?? "") ?? "").trim()}` : `Wochenzahl «${wochenregelLabel(r)}»`)),
        ],
        ...(regeln.length > 0 ? { regeln } : {}),
      },
    }) ?? null
  );
}

/** JSON mit sortierten Schluesseln: dasselbe Objekt ergibt denselben Text, egal in welcher Reihenfolge es gebaut wurde. */
function stabilesJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stabilesJson).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stabilesJson(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/**
 * Der Fingerabdruck eines Skeletts — ohne Ausfaelle und ohne den Vermerk des Sportwechsels.
 * Daran erkennt skelettNachSportwechselFolge, ob das Skelett seit dem letzten Wechsel noch so
 * steht, wie der Wechsel es geschrieben hat. Ein Ausfall aendert ihn nicht: er ist keine
 * Vereinbarung und laeuft neben den Wechseln her (mitAusfall, lib/verfuegbarkeit.ts).
 */
export function skelettFingerabdruck(s: TrainingSkeleton | null | undefined): string {
  if (!s) return "leer";
  const text = stabilesJson({
    eintraege: s.eintraege,
    ausschluesse: s.ausschluesse ?? [],
    streichreihenfolge: s.streichreihenfolge ?? [],
    wochenregeln: s.wochenregeln ?? [],
    // Nur, wenn es sie gibt: der Abdruck eines Bestands ohne sie bleibt derselbe wie vorher.
    ...(s.festeRegeln?.length ? { festeRegeln: s.festeRegeln } : {}),
    // Eine vermerkte Abweichung ist keine neue Vereinbarung ueber die Struktur.
    ...(s.makroplan ? { makroplan: { am: s.makroplan.am, wochen: s.makroplan.wochen } } : {}),
    gesetztAm: s.gesetztAm,
    quelle: s.quelle,
    wortlaut: s.wortlaut ?? null,
  });
  // FNV-1a, 32 Bit: ohne Import, im Browser wie auf dem Server gleich.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16).padStart(8, "0")}-${text.length}`;
}

export type SkelettFolgeErgebnis = {
  /** Das Skelett zum Schreiben. undefined = unveraendert lassen, null = es bleibt keins. */
  skelett: TrainingSkeleton | null | undefined;
  /**
   * Bleibt vom Skelett nichts uebrig, der Stand vor der Folge und die Sportarten davor — er
   * faehrt im Ereignis mit (athlete_profiles.letzter_sportwechsel.skelettFolge), weil es keinen
   * Vermerk mehr gibt, der ihn tragen koennte. Sonst null.
   */
  vorherFuerEreignis: { vorher: TrainingSkeleton; basis: string[] } | null;
};

/**
 * Das Skelett nach einem Wechsel der Sportarten, gerechnet von dem Stand VOR der Folge
 * (30.11.2026, SPORTWECHSEL_FOLGE_MS).
 *
 * skelettNachSportwechsel raeumt auf, was eine abgelegte Sportart betraf — und gab es nie
 * zurueck. Wer auf /profil Radsport ab- und wieder ankreuzte (Konto 9bb8c1ed: 9 Sekunden
 * dazwischen), verlor «Rad 1x pro Woche», die Sportart seiner Eintraege und seine Rad-Termine
 * fuer immer. Hier zaehlt die NETTO-Aenderung seit dem ersten Wechsel der Folge, gerechnet vom
 * Stand davor: kommt die Sportart zurueck, steht das Skelett wieder wie vorher.
 *
 * Der Stand davor gilt nur, solange das Skelett seither nicht anders geaendert wurde
 * (`stand`, skelettFingerabdruck) — eine neue Vereinbarung (mergeSkelett) beantwortet den
 * Wechsel und laesst den Vermerk ohnehin fallen. Ausfaelle sind keine Vereinbarung: es gelten
 * die von heute. Ist das Skelett ganz verschwunden, traegt das Ereignis den Stand
 * (`ereignisVorher`), sonst nichts.
 */
export function skelettNachSportwechselFolge(a: {
  /** Das Skelett heute, normalisiert. */
  aktuell: TrainingSkeleton | null;
  /** Der Stand, den das letzte Ereignis traegt, falls das Skelett verschwunden ist. */
  ereignisVorher?: { skelett?: TrainingSkeleton | null; basis?: string[] | null; am?: string | null } | null;
  /** Die Sportarten vor diesem Schritt. */
  vorherSportarten: readonly string[];
  /** Die Sportarten nach diesem Schritt, die Hauptsportart zuerst. */
  sportarten: readonly string[];
  am: string;
  /** Das Kontingent zur Bestaetigung vorlegen (nach der Einrichtung, wie skelettNachSportwechsel). */
  kontingent: boolean;
  /** Name und Suchwoerter einer Sportart (aus SPORTS) — fuer das Aufraeumen. */
  beschreibe: (id: string) => { id: string; name: string; worte: string[] };
}): SkelettFolgeErgebnis {
  const jetzt = Date.parse(a.am);
  const imFenster = (t: string | null | undefined) => {
    const ms = t ? Date.parse(t) : NaN;
    return Number.isFinite(ms) && Number.isFinite(jetzt) && jetzt - ms >= 0 && jetzt - ms < SPORTWECHSEL_FOLGE_MS;
  };
  const rec = a.aktuell?.sportwechsel;
  let stand: TrainingSkeleton | null;
  let basis: readonly string[];
  let ausFolge = false;
  if (a.aktuell && rec?.vorher && rec.basis && rec.stand === skelettFingerabdruck(a.aktuell) && imFenster(rec.am)) {
    stand = normalisiereSkelett({ ...rec.vorher, ausfaelle: a.aktuell.ausfaelle ?? [] });
    basis = rec.basis;
    ausFolge = true;
  } else if (!a.aktuell && a.ereignisVorher?.skelett && a.ereignisVorher.basis && imFenster(a.ereignisVorher.am)) {
    stand = normalisiereSkelett(ohneFolgeStand(a.ereignisVorher.skelett));
    basis = a.ereignisVorher.basis;
    ausFolge = true;
  } else {
    stand = a.aktuell ? ohneFolgeStand(a.aktuell) : null;
    basis = a.vorherSportarten;
  }
  if (!stand) return { skelett: undefined, vorherFuerEreignis: null };

  const nachher = new Set(a.sportarten);
  const vorher = new Set(basis);
  const weg = [...vorher].filter((id) => !nachher.has(id)).map(a.beschreibe);
  // In der Einrichtung ist eine dazugewaehlte Sportart kein Wechsel (wie bisher: dort gab es kein
  // Ereignis und damit kein `neu`) — sonst raeumte jedes Ankreuzen das Skelett auf.
  const neu = a.kontingent ? [...nachher].filter((id) => !vorher.has(id)).map((id) => ({ id, name: a.beschreibe(id).name })) : [];
  const erg = skelettNachSportwechsel(stand, [...a.sportarten], weg, a.am, { neu, kontingent: a.kontingent });
  // Netto nichts zu raeumen: unveraendert — oder, am Ende einer Folge, der Stand davor kehrt zurueck.
  if (erg === stand) return { skelett: ausFolge ? stand : undefined, vorherFuerEreignis: null };
  if (!erg) return { skelett: null, vorherFuerEreignis: { vorher: ohneFolgeStand(stand), basis: [...vorher] } };
  const vermerk = erg.sportwechsel ?? { am: a.am, offen: [], entfernt: [] };
  const mitStand = normalisiereSkelett({
    ...erg,
    sportwechsel: { ...vermerk, vorher: ohneFolgeStand(stand), basis: [...vorher], stand: skelettFingerabdruck(erg) },
  });
  return { skelett: mitStand ?? erg, vorherFuerEreignis: null };
}

/**
 * Die offenen Wochenzahlen eines Sportwechsels, je mit ihrem Wortlaut fuer den Athleten
 * (/profil, Werkzeug-Rueckmeldung). Leer ohne offenen Wechsel.
 */
export function offeneWochenzahlen(s: TrainingSkeleton | null | undefined): { typ: "qualitaet" | "vo2max"; text: string }[] {
  if (!s?.sportwechsel?.regeln?.length) return [];
  return s.sportwechsel.regeln.flatMap((typ) => {
    const r = [...(s.wochenregeln ?? [])].reverse().find((x) => x.typ === typ);
    return r ? [{ typ, text: wochenregelLabel(r) }] : [];
  });
}

/** Die offenen Fragen eines Sportwechsels, je mit dem Termin, wie er heute im Skelett steht. */
export function offeneSportBezuege(
  s: TrainingSkeleton | null | undefined,
): { tag: Wochentag; slot?: "am" | "pm"; termin: string; sportName: string }[] {
  if (!s?.sportwechsel) return [];
  const out: { tag: Wochentag; slot?: "am" | "pm"; termin: string; sportName: string }[] = [];
  for (const o of s.sportwechsel.offen) {
    const e = s.eintraege.find((x) => x.tag === o.tag && x.rolle === "fix" && (!o.slot || !x.slot || x.slot === o.slot));
    if (!e) continue;
    out.push({ tag: o.tag, ...(e.slot ? { slot: e.slot } : {}), termin: e.hinweis ?? e.sport ?? "fester Termin", sportName: o.name });
  }
  return out;
}

/** Der maschinenlesbare Block fuer den Coach-Kontext. Leer ohne Skelett. */
export function renderSkelett(
  s: TrainingSkeleton | null,
  abweichungen: SkelettAbweichung[] = [],
  /** Nur Ausfaelle ab diesem Tag nennen; ohne Wert alle gespeicherten. */
  heute?: string,
): string {
  if (!s) return "";
  // Anker (nur Trainings-Rollen) und freiwillig (nur fix) schliessen sich aus — eine Spalte.
  const zeilen = s.eintraege.map((e) =>
    [e.tag, e.slot ?? "-", e.rolle, e.sport ?? "", e.hinweis ?? "", e.anker ? "ANKER" : e.freiwillig ? "FREIWILLIG" : ""].join("|").replace(/\|+$/, ""),
  );
  const anker = s.eintraege.filter((e) => e.anker);
  const freiwillige = s.eintraege.filter((e) => e.rolle === "fix" && e.freiwillig);
  const teile = [
    "## Wochenskelett (fest vereinbart, gilt dauerhaft)",
    ...zeilen,
    ...(anker.length > 0
      ? [`Ankereinheiten (R-61, werden NIE gestrichen — auch nicht bei knapper Woche oder Gate): ${anker.map(eintragName).join(", ")}.`]
      : []),
    ...(s.streichreihenfolge?.length
      ? [`Streichreihenfolge bei knapper Woche (R-61, vorab vereinbart): zuerst ${s.streichreihenfolge.map(eintragName).join(", dann ")}.`]
      : []),
    readinessKurzregel(s),
    "Die Rollen fuellst du je Woche mit dem passenden Session-Typ (Abschnitt 1): schluessel = ein Qualitaetsreiz der Woche (Schwelle, VO2max oder Wettkampftempo; in einer Blockwoche HIT), grundlage = locker, athletik = Kraft, ruhe = frei, fix = fremder Termin, nicht verschiebbar.",
    ...(freiwillige.length > 0
      ? [
          `Freiwillige feste Termine (FREIWILLIG: ${freiwillige.map((e) => `${eintragName(e)}${e.hinweis ? ` ${e.hinweis}` : ""}`).join(", ")}): er geht hin, wenn es passt. Ob einer diese Woche im Plan steht, entscheidest du nach der Woche (Belastung, Abstand harter Tage, Ziel) — erzwungen wird er nicht, verschoben auch nicht. Steht er im Plan, zaehlt er wie jeder feste Termin.`,
        ]
      : []),
    "Nicht genannte Tage entscheidest du frei. Das Skelett gilt, bis der Athlet es aendert — auch fuer weit entfernte Wochen.",
  ];
  // Vereinbarte Zahlen je Kalenderwoche. Sie stehen HIER, damit der Coach sieht, was
  // gespeichert ist — gezaehlt werden sie im Wochenvertrag (lib/wochenvertrag.ts), der
  // sie je Woche auf das Soll anwendet. Eine abgelaufene steht nicht mehr da.
  const wochenzahlen = (s.wochenregeln ?? []).filter((r) => r.bis == null || !heute || r.bis >= heute);
  if (wochenzahlen.length > 0) {
    teile.push(
      `Wochenzahlen (vereinbart, je Kalenderwoche Montag bis Sonntag — sie gehen den Standardwerten vor und stehen im Wochenvertrag): ${wochenzahlen.map(wochenregelText).join("; ")}.`,
    );
  }
  const regeln = regelZeilen(s.festeRegeln, heute);
  if (regeln.length > 0) {
    teile.push(
      `Feste Regeln (vom Athleten, der Code prueft sie bei jeder Aenderung; in [] die Kennung fuer festeRegelnAufheben):\n${regeln.join("\n")}`,
    );
  }
  const makro = makroplanBlock(s.makroplan, heute);
  if (makro) teile.push(makro);
  const kommendeAusfaelle = (s.ausfaelle ?? []).filter((a) => !heute || a.datum >= heute).sort((x, y) => (x.datum < y.datum ? -1 : 1));
  if (kommendeAusfaelle.length > 0) {
    teile.push(
      `FAELLT AUS (einmalig, vom Athleten bestaetigt — plane an diesen Tagen den festen Termin NICHT ein, der Tag ist frei zu gestalten): ${kommendeAusfaelle
        .map((a) => `${a.tag} ${a.datum}${a.slot ? ` (${a.slot})` : ""}${a.grund ? ` — ${a.grund}` : ""}`)
        .join("; ")}.`,
    );
  }
  // Fynns Delta vom 14.11.2026: was ein Sportartwechsel entfernt oder offen gelassen hat. Steht hier, bis
  // die naechste Vereinbarung am Skelett ihn beantwortet (mergeSkelett laesst ihn fallen).
  const offeneFragen = offeneSportBezuege(s);
  if (s.sportwechsel) {
    const am = s.sportwechsel.am.slice(0, 10);
    if (s.sportwechsel.entfernt.length > 0) {
      teile.push(`Beim Sportartwechsel am ${am} aus dem Skelett entfernt: ${s.sportwechsel.entfernt.join("; ")}.`);
    }
    if (offeneFragen.length > 0) {
      teile.push(
        `OFFEN seit dem Sportartwechsel am ${am}: ${offeneFragen
          .map((o) => `${eintragName(o)} "${o.termin}" nennt ${o.sportName}, das nicht mehr zu seinen Sportarten gehoert`)
          .join("; ")}. Der Termin gilt weiter, bis er etwas sagt — frag ihn einmal, ob er bleibt (weg: trainingSkeletonEntfernen; bleibt: denselben Tag mit trainingSkeleton bestaetigen).`,
      );
    }
    const offeneZahlen = offeneWochenzahlen(s);
    if (offeneZahlen.length > 0) {
      teile.push(
        `OFFEN seit dem Sportartwechsel am ${am}: ${offeneZahlen.map((z) => `die Wochenzahl "${z.text}"`).join(" und ")} stammt von vor dem Wechsel — vielleicht galt sie nur neben der Sportart, die jetzt wegfaellt. Sie gilt weiter, bis er etwas sagt. Frag ihn einmal, ob sie mit seinen Sportarten von heute so bleibt (bleibt: dieselbe Wochenzahl mit update_athlete_settings wochenregeln bestaetigen; weg: wochenregelnAufheben).`,
      );
    }
  }
  // Ein am/pm-Paar ist eine Abmachung ueber die ANZAHL, nicht nur ueber die
  // Rollen — ausdruecklich sagen, sonst liest das Modell zwei Zeilen
  // "Di|am|grundlage" und "Di|pm|athletik" als Auswahl.
  const paarTage = WOCHENTAGE.filter((t) => s.eintraege.filter((e) => e.tag === t && e.slot && e.rolle !== "ruhe").length === 2);
  if (paarTage.length > 0) {
    teile.push(
      `Doppeltage (vereinbart): an ${paarTage.join(", ")} stehen ZWEI Einheiten, slot "am" und "pm" wie oben — in jeder Woche, nicht nur in der ersten.`,
    );
  }
  const tageMit = (was: AusschlussArt) => (s.ausschluesse ?? []).filter((a) => a.was === was).map((a) => a.tag);
  if (tageMit("intensitaet").length > 0) {
    teile.push(
      `Ausgeschlossen: an ${tageMit("intensitaet").join(", ")} steht NIE eine harte Einheit (hit/schwelle). Der Tag bleibt sonst frei gestaltbar.`,
    );
  }
  if (tageMit("doppel").length > 0) {
    teile.push(
      `Hoechstens EINE Einheit (keine Doppeleinheit) an ${tageMit("doppel").join(", ")} — auch wenn das Wochenbudget sonst nicht aufgeht. Eine gekoppelte Einheit steht in einem Eintrag.`,
    );
  }
  if (tageMit("vormittag").length > 0) {
    teile.push(
      `Nie vormittags an ${tageMit("vormittag").join(", ")}: kein slot "am", keine Startzeit vor 12:00 — der Athlet kann dann nicht trainieren.`,
    );
  }
  if (tageMit("intensitaetVormittag").length > 0) {
    teile.push(
      `Harte Einheiten (hit/schwelle) erst ab 12 Uhr an ${tageMit("intensitaetVormittag").join(", ")} — lockere Einheiten und Kraft duerfen morgens bleiben.`,
    );
  }
  if (tageMit("ruhetag").length > 0) {
    teile.push(
      `Kein Ruhetag an ${tageMit("ruhetag").join(", ")} — dort steht immer eine Einheit; seine Ruhetage sind andere Tage. Ausnahme nur bei Krankheitszeichen.`,
    );
  }
  const dauer = (s.ausschluesse ?? []).filter((a) => a.was === "laenger" || a.was === "kuerzer");
  if (dauer.length > 0) {
    teile.push(
      `Trainingszeit je Tag (vereinbart, alle Einheiten des Tages zusammen): ${dauer
        .map((a) => `${a.tag} ${a.was === "laenger" ? "hoechstens" : "mindestens"} ${a.minuten} Min`)
        .join(", ")}.`,
    );
  }
  if (abweichungen.length > 0) {
    teile.push(
      `Der aktuelle Plan weicht ab: ${abweichungen
        .map((a) => `${a.tag} ${a.datum} (${a.erwartet} vereinbart, ${a.bekommen} geplant)`)
        .join("; ")} — nenne den Grund, wenn es zur Sprache kommt.`,
    );
  }
  return teile.join("\n");
}

/** "Di", "Fr pm" — wie ein Skelett-Eintrag im Text heisst. */
function eintragName(e: { tag: Wochentag; slot?: "am" | "pm" }): string {
  return e.slot ? `${e.tag} ${e.slot}` : e.tag;
}

/**
 * R-61 (16.5.2): die Readiness-Kurzregel im Athleten-Wortlaut — die
 * athletenverstaendliche Fassung der 5.2-Mehrsignal-Logik. Sie nennt die
 * vereinbarten Streich-Einheiten und Anker beim Namen, wenn es sie gibt, und
 * bleibt sonst allgemein. Die rote Linie (Schmerz) steht getrennt davon.
 */
export function readinessKurzregel(s: TrainingSkeleton | null): string {
  const anker = s?.eintraege.filter((e) => e.anker) ?? [];
  const streich = s?.streichreihenfolge ?? [];
  const fallen = streich.length > 0 ? streich.map(eintragName).join(", ") : "die vorab definierten Streich-Einheiten";
  const bleiben = anker.length > 0 ? `die Ankereinheiten (${anker.map(eintragName).join(", ")})` : "die Ankereinheiten";
  return (
    `Readiness-Kurzregel (R-61, fuer den Athleten): "Zwei Morgen hintereinander erhoehter Ruhepuls, schlechter Schlaf oder Infekt -> ${fallen} fallen, ${bleiben} bleiben." ` +
    "Rote Linie, separat: Schmerz in Knie, Achillessehne oder unterem Ruecken ist kein Muskelkater -> nicht weitertrainieren, abklaeren (R-07/12.2)."
  );
}

/**
 * Deckt dieser Tag den fest vereinbarten Termin ab?
 *
 * ── WARUM DAS HIER STEHT UND NICHT ZWEIMAL ─────────────────────────────────
 *
 * Es gab zwei Fassungen dieser Frage, und sie gaben verschiedene Antworten:
 * `passtZumFixen` in lib/planNormalize.ts akzeptierte zusaetzlich einen
 * Sportart-Treffer im Titel, `passtZumHinweis` in lib/planSanity.ts kannte nur
 * den Hinweis-Kern und lieferte ohne `hinweis` immer false.
 *
 * Ein Skeletteintrag MIT Sportart, aber OHNE Hinweis fiel damit auseinander:
 * fuer die Normalisierung war der Tag abgedeckt (sie ergaenzte also nichts),
 * fuer die Pruefung fehlte der Termin — und die meldet das als "fehler", die
 * EINZIGE harte Stufe des Projekts, an der `planUnvollstaendig` haengt. Ein
 * Fehler, den kein Modellaufruf haette aufloesen koennen, weil der Plan in
 * Ordnung war.
 *
 * Eine Frage, eine Antwort. Wer die Regel aendert, aendert sie fuer beide.
 */
export function decktFixenTerminAb(
  tag: { title: string; sessionTyp?: string | null },
  fix: { sport?: string | null; hinweis?: string | null },
): boolean {
  if (tag.sessionTyp === "fix") return true;
  // Ein WETTKAMPF derselben Sportart ERSETZT den Vereinstermin — an einem
  // Spieltag findet kein Training statt. Ohne das stuende beides nebeneinander.
  if (tag.sessionTyp === "wettkampf") return true;
  // BEWUSST NUR DER TITEL, nicht das detail: der Fliesstext ist Prosa des
  // Modells. "Lockere Einheit — 30 Min, morgen ist Fussballmatch" haette den
  // fixen Termin sonst faelschlich als abgedeckt gemeldet und ihn verschluckt.
  const text = falte(tag.title);
  if (fix.sport && text.includes(falte(fix.sport))) return true;
  if (fix.hinweis) {
    // Erstes Wort des Hinweises ("Fussballtraining 19:30" -> "fussballtraining")
    const kern = fix.hinweis.trim().split(/[\s,;(–\-—]/)[0];
    if (kern.length >= 4 && text.includes(falte(kern))) return true;
  }
  return false;
}
