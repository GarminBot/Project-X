// Der Wochen-Ernaehrungsplan — die REINEN Teile (23.09.2026).
//
// ── WAS DAS IST ─────────────────────────────────────────────────────────────
//
// Einmal pro Woche, an einem Tag, den der Athlet waehlt, ein praktischer Plan
// fuer die sieben Tage ab diesem Tag: Fruehstueck, Mittag, Abend, Snacks mit
// ungefaehren Portionen, ein Proteinziel pro Tag, die Trinkmenge und eine
// Einkaufsliste. Einfach, ausgewogen, abwechslungsreich — und auf SEIN
// Training dieser Tage abgestimmt, nicht auf einen Durchschnittsmenschen.
//
// Bis zum 26.10.2026 hiess es "leicht wiederholbar", und der Prompt verlangte
// Reste als Mittagessen und zwei bis drei Fruehstuecke im Wechsel — die Plaene
// waren entsprechend Woche fuer Woche dieselben. Was dagegen hilft (Vorwochen,
// Kuechen, Saison, Pruefung), steht in lib/essplanVielfalt.ts.
//
// ── WER HIER WAS ENTSCHEIDET ───────────────────────────────────────────────
//
// Gerechnet wird, was eine Kennzahl ist: das Proteinziel, der Energiebedarf
// je Tag (derselbe Grundumsatz-plus-MET-Weg wie der Tagesbedarf auf /ernaehrung,
// lib/tdee.ts) und die Trinkmenge (lib/hydration.ts). Die Mahlzeiten stellt
// der Coach zusammen — aus diesen Zahlen, dem Trainingsplan und den Angaben
// des Athleten, nicht aus einem festen Menueplan.
//
// Was NICHT dem Modell ueberlassen bleibt: Allergien und Ernaehrungsform.
// Ein Plan mit Nuessen fuer jemanden mit Nussallergie geht nicht raus, egal
// wie gut der Rest ist. Deshalb prueft verstoesse() jeden Entwurf gegen die
// Angaben, bevor er gespeichert wird (Stichwortpruefung, bewusst mit den
// Tuecken der deutschen Zusammensetzungen: Hafermilch, Buchweizen,
// Eierschwaemmli, Butternuss, Honigmelone, Austernpilze).
//
// ── WAS HIER STEHT ──────────────────────────────────────────────────────────
//
// Optionen, Bereinigung der Angaben, Faelligkeit von Plan und Angebot, die
// Pruefung eines Entwurfs, Prompt und Schema, und die Texte fuer Chat,
// Messenger und Coach-Kontext. Ohne Datenbank und ohne Modell: Seite,
// Server-Aktionen, Werkzeug, Cron und Tests lesen dasselbe.

import type { ErnaehrungVorlieben, EssplanGrundlage, EssplanInhalt, EssplanMahlzeit, EssplanSpur, EssplanTag } from "@/db/schema";
import { pdfMarker } from "./chatMarker";
import { PDF_ARTEN } from "./essplanDatei";
import { sauberGekuerzt } from "./textKuerzen";

// ── OPTIONEN ────────────────────────────────────────────────────────────────

/** Spiegel von WOCHENTAGE in db/schema.ts — ohne Laufzeit-Import, damit dieses Modul rein bleibt. */
export const VERSANDTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
export type Versandtag = (typeof VERSANDTAGE)[number];

export const VERSANDTAG_NAMEN: Record<Versandtag, string> = {
  Mo: "Montag",
  Di: "Dienstag",
  Mi: "Mittwoch",
  Do: "Donnerstag",
  Fr: "Freitag",
  Sa: "Samstag",
  So: "Sonntag",
};

/** "aus" = ausdruecklich kein Plan. NULL in der Spalte = nie gefragt. */
export const KEIN_PLAN = "aus";

export const ERNAEHRUNGSFORMEN = [
  { id: "alles", name: "Alles", beschreibung: "Fleisch, Fisch und Vegetarisches" },
  { id: "pescetarisch", name: "Pescetarisch", beschreibung: "Fisch ja, Fleisch nein" },
  { id: "vegetarisch", name: "Vegetarisch", beschreibung: "kein Fleisch, kein Fisch" },
  { id: "vegan", name: "Vegan", beschreibung: "nichts Tierisches" },
] as const;

export const ALLERGIEN = [
  { id: "laktose", name: "Laktose" },
  { id: "gluten", name: "Gluten" },
  { id: "nuesse", name: "Nüsse" },
  { id: "erdnuesse", name: "Erdnüsse" },
  { id: "ei", name: "Ei" },
  { id: "fisch", name: "Fisch" },
  { id: "meeresfruechte", name: "Meeresfrüchte" },
  { id: "soja", name: "Soja" },
  { id: "sesam", name: "Sesam" },
] as const;

export const BUDGETS = [
  { id: "knapp", name: "Knapp", beschreibung: "günstige Grundzutaten, Eigenmarken" },
  { id: "mittel", name: "Mittel", beschreibung: "normaler Wocheneinkauf" },
  { id: "grosszuegig", name: "Grosszügig", beschreibung: "Qualität vor Preis" },
] as const;

export const KOCHZEITEN = [
  { id: "15", name: "Bis 15 Min.", beschreibung: "schnell, wenig Abwasch" },
  { id: "30", name: "Etwa 30 Min.", beschreibung: "normales Kochen" },
  { id: "60", name: "Gerne länger", beschreibung: "Kochen macht Spass" },
] as const;

/**
 * Wie er kocht — seit dem 09.12.2026. Eine Bewertung im App Store: "Die KI
 * Ernährungshilfe versteht das Prinzip von Meal Prep nicht. Ich kann nicht 2
 * mal am Tag kochen mit 5 Zutaten pro Mahlzeit." Die Regeln vom 26.10.2026
 * (sieben verschiedene Abendessen, hoechstens drei Reste-Mittage) hiessen
 * genau das: fast jeden Tag mittags UND abends kochen.
 *
 * Entscheid Fynn (Rueckfrage 09.12.2026, «Wählbar, Standard Meal Prep»):
 * Vorkochen ist die Vorgabe — hoechstens einmal am Tag kochen, mittags
 * Vorgekochtes oder ohne Kochen, am Tag steht, was fuer welche Mahlzeit
 * vorgekocht wird, wenige Zutaten, die mehrmals vorkommen. Wer "jeden Tag
 * frisch" waehlt, bekommt den Plan wie seit dem 26.10. Die Abwechslung von
 * Woche zu Woche (Vorwochen, Kuechen, Saison) gilt in beiden.
 */
export const KOCHWEISEN = [
  { id: "vorkochen", name: "Vorkochen", beschreibung: "höchstens einmal am Tag kochen, mittags Vorgekochtes" },
  { id: "frisch", name: "Jeden Tag frisch", beschreibung: "mittags und abends frisch, mehr Abwechslung" },
] as const;
export type Kochweise = (typeof KOCHWEISEN)[number]["id"];
export const KOCHWEISE_VORGABE: Kochweise = "vorkochen";

/** Wie fuer ihn geplant wird: nur ein ausdrueckliches "frisch" ist frisch. */
export function kochweiseVon(v: ErnaehrungVorlieben | null | undefined): Kochweise {
  return v?.kochweise === "frisch" ? "frisch" : KOCHWEISE_VORGABE;
}

/** Wie eine Mahlzeit auf den Tisch kommt (Feld `zubereitung`). */
export const ZUBEREITUNGEN = ["kochen", "vorgekocht", "ohne_kochen"] as const;
export type Zubereitung = (typeof ZUBEREITUNGEN)[number];
export const ZUBEREITUNG_NAMEN: Record<Zubereitung, string> = {
  kochen: "kochen",
  vorgekocht: "vorgekocht",
  ohne_kochen: "ohne Kochen",
};

/**
 * Der Hinweis neben dem Gericht — nur, wo er etwas sagt: "kochen" ist der
 * Normalfall einer Mahlzeit und steht nirgends dabei.
 */
export function zubereitungHinweis(m: { zubereitung?: string | null }): string | null {
  return m.zubereitung === "vorgekocht" || m.zubereitung === "ohne_kochen" ? ZUBEREITUNG_NAMEN[m.zubereitung] : null;
}

/**
 * Fuer wie viele Personen eingekauft wird (28.09.2026, gewuenscht mit der
 * Vorlage "Einkaufsliste … 3 Personen"). Der Plan bleibt auf den Athleten
 * abgestimmt; Einkaufsliste und Mengen (fuerAlle) gelten fuer alle.
 */
export const PERSONEN_MIN = 1;
export const PERSONEN_MAX = 6;

/** Eine gueltige Personenzahl — oder null. Nimmt auch "3" aus einem Formular. */
export function lesePersonen(v: unknown): number | null {
  const n = typeof v === "string" && /^\s*\d+\s*$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= PERSONEN_MIN && n <= PERSONEN_MAX ? n : null;
}

/** Fuer wie viele Personen ein gespeicherter Plan gerechnet ist — alte Plaene: eine. */
export function planPersonen(g: { personen?: number } | null | undefined): number {
  return lesePersonen(g?.personen) ?? 1;
}

/** "1 Person" / "3 Personen" */
export function personenText(n: number): string {
  return n === 1 ? "1 Person" : `${n} Personen`;
}

export const MAHLZEIT_ARTEN = ["fruehstueck", "mittag", "abend", "snack"] as const;
export type MahlzeitArt = (typeof MAHLZEIT_ARTEN)[number];

export const MAHLZEIT_NAMEN: Record<MahlzeitArt, string> = {
  fruehstueck: "Frühstück",
  mittag: "Mittag",
  abend: "Abend",
  snack: "Snack",
};

/** Laengen der Freitexte — lang genug fuer eine Liste, kurz genug fuer den Prompt. */
export const MAX_ALLERGIEN_TEXT = 200;
export const MAX_ABNEIGUNGEN = 300;
export const MAX_ANWEISUNG = 300;
/**
 * Der <wunsch> im Plan kann aus ZWEI Wuenschen bestehen: dem gemerkten
 * (essplan_spur.wunsch, aus der Frage vor dem naechsten Plan) und dem beim
 * Erstellen genannten — je hoechstens MAX_ANWEISUNG.
 */
export const MAX_WUNSCH_IM_PLAN = 2 * MAX_ANWEISUNG + 1;
/** So lange gilt ein gemerkter Wunsch; danach ist er von einer anderen Woche. */
export const WUNSCH_GILT_TAGE = 14;

// ── BEREINIGUNG ─────────────────────────────────────────────────────────────

export function istVersandtag(v: unknown): v is Versandtag {
  return typeof v === "string" && (VERSANDTAGE as readonly string[]).includes(v);
}

/** Ein Versandtag, "aus" — oder null, wenn der Wert keins von beiden ist. */
export function leseVersandtag(v: unknown): Versandtag | typeof KEIN_PLAN | null {
  if (istVersandtag(v)) return v;
  if (v === KEIN_PLAN) return KEIN_PLAN;
  return null;
}

const ids = <T extends readonly { id: string }[]>(liste: T) => liste.map((o) => o.id) as string[];

/**
 * Nur, was es gibt. Unbekannte Werte fallen still heraus, Freitexte werden
 * gekuerzt — ein Eintrag von Hand in der Datenbank oder ein Modell, das
 * "vegetarian" statt "vegetarisch" schickt, soll nichts umwerfen.
 */
export function bereinigeVorlieben(roh: unknown): ErnaehrungVorlieben {
  const r = (roh && typeof roh === "object" ? roh : {}) as Record<string, unknown>;
  const out: ErnaehrungVorlieben = {};
  if (typeof r.form === "string" && ids(ERNAEHRUNGSFORMEN).includes(r.form)) out.form = r.form;
  if (Array.isArray(r.allergien)) {
    const erlaubt = ids(ALLERGIEN);
    const liste = [...new Set(r.allergien.filter((a): a is string => typeof a === "string" && erlaubt.includes(a)))];
    out.allergien = erlaubt.filter((a) => liste.includes(a));
  }
  if (typeof r.allergienText === "string") out.allergienText = r.allergienText.trim().slice(0, MAX_ALLERGIEN_TEXT);
  if (typeof r.abneigungen === "string") out.abneigungen = r.abneigungen.trim().slice(0, MAX_ABNEIGUNGEN);
  if (typeof r.budget === "string" && ids(BUDGETS).includes(r.budget)) out.budget = r.budget;
  if (typeof r.kochzeit === "string" && ids(KOCHZEITEN).includes(r.kochzeit)) out.kochzeit = r.kochzeit;
  if (typeof r.kochweise === "string" && ids(KOCHWEISEN).includes(r.kochweise)) out.kochweise = r.kochweise;
  const personen = lesePersonen(r.personen);
  if (personen != null) out.personen = personen;
  return out;
}

/** Ein Teil ersetzt nur, was er nennt. */
export function mergeVorlieben(alt: ErnaehrungVorlieben | null | undefined, teil: ErnaehrungVorlieben): ErnaehrungVorlieben {
  return bereinigeVorlieben({ ...(alt ?? {}), ...teil });
}

/** Hat der Athlet ueberhaupt etwas zu seinem Essen gesagt? */
export function hatVorlieben(v: ErnaehrungVorlieben | null | undefined): boolean {
  if (!v) return false;
  return Boolean(v.form || (v.allergien && v.allergien.length > 0) || v.allergienText || v.abneigungen || v.budget || v.kochzeit || v.kochweise);
}

// ── DATUM ───────────────────────────────────────────────────────────────────

/** Rechnet in UTC — ein ISO-Tag hat keine Zeitzone mehr, und so kippt nichts an der Sommerzeit. */
function tagDatum(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function verschiebe(iso: string, tage: number): string {
  const d = tagDatum(iso);
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

export function wochentagVon(iso: string): Versandtag {
  return (["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"] as const)[tagDatum(iso).getUTCDay()];
}

/** Die sieben Tage ab dem Starttag. */
export function planZeitraum(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => verschiebe(start, i));
}

/** "Mo 28.09." */
export function datumKurz(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${wochentagVon(iso)} ${d}.${m}.`;
}

/** "Mo 28.09.–So 04.10." */
export function zeitraumText(start: string): string {
  return `${datumKurz(start)}–${datumKurz(verschiebe(start, 6))}`;
}

/** Gilt ein Plan, der an `start` beginnt, heute noch? */
export function planGiltAm(start: string, heute: string): boolean {
  return start <= heute && heute <= verschiebe(start, 6);
}

// ── DER WUNSCH FUER DEN NAECHSTEN PLAN (09.12.2026) ─────────────────────────

/**
 * Der gemerkte Wunsch (essplan_spur.wunsch), solange er gilt — sonst null.
 * Aelter als WUNSCH_GILT_TAGE gehoert er zu einer anderen Woche.
 */
export function offenerWunsch(spur: EssplanSpur | null | undefined, heute: string): { text: string; am: string } | null {
  const w = spur?.wunsch;
  if (!w || typeof w.text !== "string" || !w.text.trim() || typeof w.am !== "string") return null;
  if (w.am < verschiebe(heute, -WUNSCH_GILT_TAGE)) return null;
  return { text: w.text.trim().slice(0, MAX_ANWEISUNG), am: w.am };
}

/**
 * Der <wunsch> eines Plans: der gemerkte zuerst, dann der beim Erstellen
 * genannte. Nennt der Coach beim Erstellen denselben Wunsch nochmals, steht er
 * einmal da.
 */
export function wunschFuerPlan(explizit: string | null | undefined, gemerkt: string | null | undefined): string | null {
  const teile: string[] = [];
  for (const t of [gemerkt, explizit]) {
    const s = t?.trim().slice(0, MAX_ANWEISUNG);
    if (s && !teile.some((x) => x.toLowerCase() === s.toLowerCase())) teile.push(s);
  }
  return teile.length > 0 ? teile.join("\n") : null;
}

// ── FAELLIGKEIT ─────────────────────────────────────────────────────────────

/**
 * Ab wann der Plan am Versandtag kommt (Ortszeit).
 *
 * NACH dem ueblichen Morgengruss und nie in der Nacht: der Plan ist keine
 * Nachricht ueber die letzte Nacht, er ist fuer den Tag und den Einkauf. Der
 * Lauf feuert alle paar Minuten — der Plan geht am ersten Tick nach 08:00
 * raus, spaetestens bis 20:00 (danach waere er fuer diesen Tag zu spaet, und
 * der naechste Versuch waere schon Nachtruhe).
 */
export const VERSAND_AB_STUNDE = 8;
export const VERSAND_BIS_STUNDE = 20;
/** Scheitert ein bezahlter Versuch, gibt es am selben Tag GENAU einen zweiten — frühestens eine Stunde später. */
export const MAX_VERSUCHE_JE_TAG = 2;
export const ZWEITER_VERSUCH_NACH_MIN = 60;
/**
 * Wie lange "laeuft" als laufend gilt. Ein Plan braucht gemessen 1-3 Minuten
 * (GLM 94-120 s, DeepSeek 60-76 s, 23.09.2026); was nach zehn Minuten
 * noch "laeuft", ist ein abgebrochener Lauf (harter Abbruch umgeht jedes
 * finally) und zaehlt wie ein Fehlschlag.
 */
export const LAEUFT_HOECHSTENS_MIN = 10;

/** Laeuft gerade ein Plan fuer diesen Starttag? */
export function laeuftGerade(spur: EssplanSpur | null | undefined, jetztMs: number = Date.now()): boolean {
  if (spur?.status !== "laeuft" || !spur.at) return false;
  const seit = (jetztMs - Date.parse(spur.at)) / 60_000;
  return Number.isFinite(seit) && seit < LAEUFT_HOECHSTENS_MIN;
}

export type Faelligkeit = { faellig: true; versuch: number } | { faellig: false; grund: string };

/**
 * Ist heute der Plan faellig?
 *
 * `planVorhanden`: fuer den heutigen Starttag liegt schon einer (auf der Seite
 * oder im Chat erstellt, oder ein frueherer Tick) — dann nichts tun.
 */
export function essplanFaellig(p: {
  versandtag: string | null;
  coachIntroCompleted: boolean;
  heute: string;
  stunde: number;
  jetztMs: number;
  planVorhanden: boolean;
  spur: EssplanSpur | null;
}): Faelligkeit {
  if (!p.coachIntroCompleted) return { faellig: false, grund: "Einrichtung laeuft noch." };
  if (!istVersandtag(p.versandtag)) {
    return { faellig: false, grund: p.versandtag === KEIN_PLAN ? "Wochenplan ausgeschaltet." : "Nie gefragt." };
  }
  if (wochentagVon(p.heute) !== p.versandtag) return { faellig: false, grund: `Heute ist nicht ${VERSANDTAG_NAMEN[p.versandtag]}.` };
  if (p.stunde < VERSAND_AB_STUNDE) return { faellig: false, grund: `Erst ab ${VERSAND_AB_STUNDE} Uhr.` };
  if (p.stunde >= VERSAND_BIS_STUNDE) return { faellig: false, grund: `Nach ${VERSAND_BIS_STUNDE} Uhr nicht mehr.` };
  if (p.planVorhanden) return { faellig: false, grund: "Für heute liegt schon ein Plan." };

  if (p.spur?.start === p.heute && laeuftGerade(p.spur, p.jetztMs)) return { faellig: false, grund: "Läuft gerade." };
  // Ein gescheiterter Versuch von HEUTE zaehlt mit — ein alter nicht. Ein
  // "laeuft", das laenger als LAEUFT_HOECHSTENS_MIN steht, ist ein
  // abgebrochener Versuch und zaehlt genauso.
  const heuteGescheitert = (p.spur?.status === "fehler" || p.spur?.status === "laeuft") && p.spur.start === p.heute;
  const bisher = heuteGescheitert ? (p.spur?.versuche ?? 1) : 0;
  if (bisher >= MAX_VERSUCHE_JE_TAG) return { faellig: false, grund: `Heute schon ${bisher} Versuche gescheitert.` };
  if (heuteGescheitert && p.spur?.at) {
    const seit = (p.jetztMs - Date.parse(p.spur.at)) / 60_000;
    if (Number.isFinite(seit) && seit < ZWEITER_VERSUCH_NACH_MIN) return { faellig: false, grund: "Zweiter Versuch erst eine Stunde nach dem ersten." };
  }
  return { faellig: true, versuch: bisher + 1 };
}

/**
 * Das einmalige Angebot an alle, die vor dem Start des Features eingerichtet
 * waren (Entscheid des Betreibers, 23.09.2026: "morgen jedem eine Nachricht
 * schicken, ob sie das wollen, und ueber das Feature informieren").
 *
 * Wer sich NACH dem Start einrichtet, hat die Frage im Schritt "Ueber dich"
 * gesehen und bekommt kein Angebot hinterher.
 */
export const ANGEBOT_AB = "2026-09-24";
/** Ende des 23.09.2026 in Zuerich (UTC+2) — wer bis dahin fertig war, hat die Frage nicht gesehen. */
export const ANGEBOT_EINRICHTUNG_VOR = new Date("2026-09-23T22:00:00Z");
export const ANGEBOT_SCHLUESSEL = "wochenplan-2026-09";
export const ANGEBOT_AB_STUNDE = 9;
export const ANGEBOT_BIS_STUNDE = 20;

export function angebotFaellig(p: {
  versandtag: string | null;
  coachIntroCompleted: boolean;
  setupCompletedAt: Date | null;
  heute: string;
  stunde: number;
  spur: EssplanSpur | null;
}): { faellig: boolean; grund: string } {
  if (p.versandtag != null) return { faellig: false, grund: "Schon entschieden." };
  if (!p.coachIntroCompleted) return { faellig: false, grund: "Einrichtung laeuft noch." };
  if (p.spur?.angebotAm) return { faellig: false, grund: `Angebot kam schon am ${p.spur.angebotAm}.` };
  if (p.setupCompletedAt && p.setupCompletedAt.getTime() >= ANGEBOT_EINRICHTUNG_VOR.getTime()) {
    return { faellig: false, grund: "Nach dem Start eingerichtet — die Frage stand in der Einrichtung." };
  }
  if (p.heute < ANGEBOT_AB) return { faellig: false, grund: `Erst ab ${ANGEBOT_AB}.` };
  if (p.stunde < ANGEBOT_AB_STUNDE || p.stunde >= ANGEBOT_BIS_STUNDE) {
    return { faellig: false, grund: `Nur zwischen ${ANGEBOT_AB_STUNDE} und ${ANGEBOT_BIS_STUNDE} Uhr.` };
  }
  return { faellig: true, grund: "" };
}

// ── PRUEFUNG GEGEN DIE ANGABEN ──────────────────────────────────────────────
//
// Eine Stichwortpruefung, keine Garantie — die Garantie ist der Prompt, das
// hier ist das Netz darunter. Sie muss zwei Dinge gleichzeitig koennen:
// Verstoesse finden, die in Zusammensetzungen stecken ("Pouletbrust",
// "Freilandeier", "Rahmsauce"), und die Faelle NICHT melden, in denen das
// Wort nur so aussieht ("Hafermilch", "Buchweizen", "Eierschwaemmli",
// "Butternusskuerbis", "Honigmelone", "Austernpilze", "Muschelnudeln").
// Jeder Fehlalarm kostet einen zweiten Modellaufruf und kann einen guten Plan
// scheitern lassen — deshalb steht zu jeder Ausnahme ein Test.

type Muster = {
  stamm: string;
  /** teil = irgendwo im Wort, anfang = Wortanfang, ende = Wortende, wort = genau das Wort. */
  art: "teil" | "anfang" | "ende" | "wort";
  /** Vorsilben, mit denen das Wort etwas anderes ist ("hafer" + "milch"). */
  frei?: string[];
};

type Regel = {
  id: string;
  label: string;
  muster: Muster[];
  /** Woerter, die den Stamm enthalten, aber etwas anderes sind. */
  ausnahmen: string[];
  /** Das Wort DAVOR entkraeftet den Treffer ("vegane Wurst", "laktosefreie Milch"). */
  davor: string[];
  /**
   * Wie `davor`, aber nur als GANZES Wort. "sin" fuer "Chili sin Carne" ueber
   * `davor` (Wortanfang) haette auch "sind" entkraeftet: "Gute Proteinquellen
   * sind Poulet, Eier" ging bei einem Vegetarier durch (Pruefer, 26.10.2026).
   */
  davorWort?: string[];
  /**
   * Nur bei den Verdachts-Regeln (unten): was im Befund an das Modell geht,
   * damit es weiss, wie es den Namen klarer macht.
   */
  hinweis?: string;
};

const t = (stamm: string, frei?: string[]): Muster => ({ stamm, art: "teil", ...(frei ? { frei } : {}) });
const a = (stamm: string, frei?: string[]): Muster => ({ stamm, art: "anfang", ...(frei ? { frei } : {}) });
const e = (stamm: string, frei?: string[]): Muster => ({ stamm, art: "ende", ...(frei ? { frei } : {}) });
const w = (stamm: string): Muster => ({ stamm, art: "wort" });

/** Woerter davor, die in JEDER Regel entkraeften. */
const DAVOR_IMMER = ["ohne", "kein", "keine", "keinen", "keiner", "statt", "anstatt", "anstelle"];

const PFLANZ_VORSILBEN = ["soja", "tofu", "seitan", "vegan", "veggie", "vegi", "vegetar", "planted", "quorn", "pflanz", "erbsen", "linsen"];
const PFLANZ_DAVOR = ["vegan", "vegetar", "veggie", "vegi", "pflanzlich", "planted", "quorn", "fleischlos"];
/**
 * Vorsilben, mit denen ein Fleischgericht pflanzlich ist ("Linsen-Bolognese",
 * "Pilzgeschnetzeltes", "Kürbis-Burger") — mit dem Gemuese, das die Saison
 * jede Woche in den Mittelpunkt stellt (lib/essplanVielfalt.ts).
 */
const GERICHT_PFLANZLICH = [
  ...PFLANZ_VORSILBEN,
  "gemuese",
  "pilz",
  "champignon",
  "portobello",
  "kichererbsen",
  "bohnen",
  "kuerbis",
  "aubergine",
  "zucchetti",
  "zucchini",
  "peperoni",
  "spinat",
  "randen",
  "blumenkohl",
  "broccoli",
  "sellerie",
  "suesskartoffel",
  "halloumi",
  "falafel",
  "feta",
  "quinoa",
  "jackfruit",
];

const FLEISCH: Regel = {
  id: "fleisch",
  label: "Fleisch",
  muster: [
    t("fleisch", PFLANZ_VORSILBEN),
    t("poulet", PFLANZ_VORSILBEN),
    t("huhn", PFLANZ_VORSILBEN),
    t("huehn", PFLANZ_VORSILBEN),
    t("haehnchen", PFLANZ_VORSILBEN),
    t("chicken", PFLANZ_VORSILBEN),
    t("truthahn"),
    a("pute"),
    a("rind"),
    a("kalb"),
    a("lamm"),
    a("ente"),
    t("entrecote"),
    t("schwein"),
    t("speck", PFLANZ_VORSILBEN),
    t("schinken", PFLANZ_VORSILBEN),
    t("wurst", PFLANZ_VORSILBEN),
    t("salami", PFLANZ_VORSILBEN),
    t("chorizo", PFLANZ_VORSILBEN),
    t("cervelat", PFLANZ_VORSILBEN),
    t("bacon", PFLANZ_VORSILBEN),
    t("prosciutto"),
    t("bresaola"),
    t("pastrami"),
    t("landjaeger"),
    t("gelatine"),
    a("hack", PFLANZ_VORSILBEN),
    a("leber"),
    // Gerichte, die es praktisch nur mit Fleisch gibt (26.10.2026, seit jede
    // Woche andere Kuechen dazukommen). Was es auch vegetarisch gibt
    // (Bolognese, Geschnetzeltes, Burger …), steht bei den VERDACHTS-Regeln.
    t("saltimbocca"),
    t("ossobuco"),
    t("cevapcici"),
    t("pekingente"),
    t("pork"),
  ],
  // Fruchtfleisch, Kokosfleisch: Pflanze. Entkernt, Entsafter: fangen mit
  // "ent" an, nicht mit "ente". Fleischersatz: steht fuer das Gegenteil.
  // Huehnereier sind fuer Vegetarier erlaubt — "huehn" steckt trotzdem drin.
  ausnahmen: ["fruchtfleisch", "kokosfleisch", "huehnerei", "ersatz"],
  davor: PFLANZ_DAVOR,
};

const FISCH: Regel = {
  id: "fisch",
  label: "Fisch",
  muster: [
    t("fisch", ["vegan", "pflanz"]),
    t("lachs", ["vegan", "pflanz"]),
    a("thon"),
    t("thunfisch"),
    a("tuna"),
    a("salmon"),
    t("forelle"),
    t("kabeljau"),
    t("dorsch"),
    t("sardine"),
    t("sardelle"),
    t("anchovi"),
    t("makrele"),
    t("hering"),
    t("pangasius"),
    t("zander"),
    a("egli"),
    t("felchen"),
    t("saibling"),
    t("tilapia"),
    t("surimi"),
    t("scholle"),
    t("seezunge"),
    t("barsch"),
    a("sushi", ["vegan", "vegi", "veggie", "avocado", "gurken", "tofu"]),
    // Fisch, den der Name nicht zeigt: englische Sauce (Sardellen),
    // Bonitoflocken, portugiesischer Stockfisch. Dashi steht beim Verdacht —
    // Kombu-Dashi ist pflanzlich.
    t("worcester"),
    t("bonito"),
    t("bacalhau"),
  ],
  ausnahmen: ["ersatz"],
  davor: ["vegan", "vegi", "veggie", "vegetar", "pflanzlich"],
};

const MEERESFRUECHTE: Regel = {
  id: "meeresfruechte",
  label: "Meeresfrüchte",
  muster: [
    t("crevette"),
    t("garnele"),
    t("shrimp"),
    t("prawn"),
    t("krabbe"),
    t("muschel"),
    t("tintenfisch"),
    t("calamar"),
    t("oktopus"),
    t("octopus"),
    t("hummer"),
    t("languste"),
    t("scampi"),
    t("auster"),
    t("meeresfruecht"),
  ],
  // Muschelnudeln sind Pasta (Conchiglie), Austernpilze sind Pilze.
  ausnahmen: ["muschelnudel", "muschelpasta", "austernpilz", "ersatz"],
  davor: ["vegan", "pflanzlich"],
};

const EI: Regel = {
  id: "ei",
  label: "Ei",
  muster: [
    w("ei"),
    w("eier"),
    a("eier"),
    e("eier"),
    t("ruehrei"),
    t("spiegelei"),
    t("fruehstuecksei"),
    t("huehnerei"),
    t("wachtelei"),
    t("omelett"),
    t("frittata"),
    t("eiklar"),
    t("eigelb"),
    t("mayonnaise"),
    a("mayo"),
    t("spaetzl"),
    t("knoepfl"),
    t("pfannkuchen"),
    t("pancake"),
    t("crepe"),
    t("shakshuka"),
    t("carbonara"),
    t("quiche"),
    t("tiramisu"),
    t("zopf"),
    t("brioche"),
    t("muffin"),
    t("mienudel"),
    t("okonomiyaki"),
    t("kaiserschmarr"),
    t("capuns"),
    t("aioli"),
  ],
  // Eierschwaemmli sind Pfifferlinge. Eiersatz ist das Gegenteil. "Eiweiss"
  // ist Protein und faellt durch kein Muster (weder "ei" noch "eier...").
  ausnahmen: ["eierschwaemm", "eierschwamm", "ersatz"],
  davor: ["vegan", "eifrei", "pflanzlich"],
};

const MILCH_FREI = ["hafer", "soja", "mandel", "reis", "kokos", "erbsen", "cashew", "hanf", "dinkel", "hasel", "nuss", "pflanz", "vegan", "oat"];
const JOGHURT_FREI = ["soja", "kokos", "hafer", "mandel", "cashew", "lupinen", "pflanz", "vegan"];
const BUTTER_FREI = ["erdnuss", "mandel", "cashew", "nuss", "kakao", "shea", "sesam", "pflanz", "vegan", "kokos", "sonnenblumen"];

/**
 * Laktose: nur, was nennenswert davon traegt. Hartkaese (Emmentaler,
 * Gruyere, Appenzeller, Sbrinz, Parmesan) ist von Natur aus laktosefrei und
 * steht in der Schweiz auch so auf der Packung — ihn zu melden, liesse einen
 * korrekten Plan scheitern.
 */
const LAKTOSE: Regel = {
  id: "laktose",
  label: "Laktose",
  muster: [
    t("milch", MILCH_FREI),
    t("joghurt", JOGHURT_FREI),
    t("jogurt", JOGHURT_FREI),
    t("quark", JOGHURT_FREI),
    t("rahm", JOGHURT_FREI),
    t("sahne", JOGHURT_FREI),
    t("frischkaese", JOGHURT_FREI),
    t("huettenkaese"),
    t("cottage"),
    t("ricotta"),
    t("mascarpone"),
    t("mozzarella", ["vegan", "pflanz"]),
    t("burrata"),
    t("skyr"),
    t("kefir", ["wasser"]),
    t("molke"),
    t("whey"),
    t("fraiche"),
    // Zopf und Brioche: Milch und Butter im Teig. Kein "pudding": ein
    // Chiapudding mit Hafermilch waere ein Fehlalarm, und echte Milch darin
    // faellt ohnehin ueber "milch" auf.
    t("zopf"),
    t("brioche"),
    // Aus den Kuechen, die seit dem 26.10.2026 dazukommen. Tzatziki, Raita,
    // Lassi und Béchamel gibt es auch ohne Milch — sie stehen beim Verdacht.
    t("paneer"),
    t("labne"),
  ],
  ausnahmen: ["ersatz", "butternuss", "butternut"],
  davor: ["laktosefrei", "milchfrei", "vegan", "pflanzlich"],
};

/** Vegan: alles Tierische, auch Hartkaese, Butter und Honig. */
const TIERISCH_OHNE_FLEISCH: Regel = {
  id: "tierisch",
  label: "Tierisches",
  muster: [
    ...LAKTOSE.muster,
    t("kaese", ["vegan", "pflanz", "cashew"]),
    t("parmesan", ["vegan"]),
    t("gruyere"),
    t("emmentaler"),
    t("appenzeller"),
    t("sbrinz"),
    t("tilsiter"),
    t("gouda"),
    t("cheddar"),
    t("raclette"),
    a("feta", ["vegan"]),
    t("halloumi"),
    t("gorgonzola"),
    t("butter", BUTTER_FREI),
    t("ghee"),
    t("honig"),
    t("kollagen"),
    t("casein"),
  ],
  // Honigmelone ist eine Melone, Butternusskuerbis ein Kuerbis.
  ausnahmen: ["ersatz", "butternuss", "butternut", "honigmelone"],
  davor: ["vegan", "pflanzlich"],
};

const GLUTEN_FREI = ["reis", "mais", "buch", "hirse", "quinoa", "amaranth", "linsen", "kichererbsen", "erbsen", "bohnen", "kartoffel", "kokos", "mandel", "glas", "zucchini", "gemuese", "salat", "tapioka", "konjak"];

const GLUTEN: Regel = {
  id: "gluten",
  label: "Gluten",
  muster: [
    t("weizen", ["buch"]),
    t("dinkel"),
    t("roggen"),
    t("gerste"),
    t("hafer"),
    t("couscous"),
    t("bulgur"),
    t("seitan"),
    t("gruenkern"),
    t("brot", GLUTEN_FREI),
    t("broetchen", GLUTEN_FREI),
    t("toast", GLUTEN_FREI),
    t("gipfeli"),
    t("zopf"),
    t("brioche"),
    t("semmel"),
    t("baguette"),
    t("ciabatta"),
    t("focaccia"),
    t("bagel"),
    t("nudel", GLUTEN_FREI),
    t("pasta", GLUTEN_FREI),
    t("spaghetti", GLUTEN_FREI),
    t("penne", GLUTEN_FREI),
    t("fusilli", GLUTEN_FREI),
    t("lasagne", GLUTEN_FREI),
    t("tortellini"),
    t("ravioli"),
    t("gnocchi", GLUTEN_FREI),
    t("spaetzl"),
    t("knoepfl"),
    t("wrap", GLUTEN_FREI),
    t("tortilla", GLUTEN_FREI),
    t("pizza", GLUTEN_FREI),
    t("mehl", GLUTEN_FREI),
    t("cracker", GLUTEN_FREI),
    // Drei Schreibweisen: Schweizer "Müesli" wird zu "mueesli", deutsches
    // "Müsli" zu "muesli" — ein Stamm allein haette eine davon verpasst.
    t("mueesli", GLUTEN_FREI),
    t("muesli", GLUTEN_FREI),
    t("musli", GLUTEN_FREI),
    t("granola", GLUTEN_FREI),
    t("porridge", GLUTEN_FREI),
    t("keks"),
    t("guetzli"),
    t("kuchen", GLUTEN_FREI),
    t("pancake", GLUTEN_FREI),
    t("waffel", GLUTEN_FREI),
    t("teig", GLUTEN_FREI),
    t("sojasauce"),
    // Pasta, die nicht "Pasta" heisst, und Teigwaren der Kuechen, die seit
    // dem 26.10.2026 jede Woche wechseln (lib/essplanVielfalt.ts):
    // "Älplermagronen" und "Hörnli" fielen vorher durch kein Muster.
    t("hoernli", GLUTEN_FREI),
    t("magronen", GLUTEN_FREI),
    t("makkaroni", GLUTEN_FREI),
    t("maccheroni", GLUTEN_FREI),
    t("tagliatelle", GLUTEN_FREI),
    t("linguine", GLUTEN_FREI),
    t("farfalle", GLUTEN_FREI),
    t("rigatoni", GLUTEN_FREI),
    t("pappardelle", GLUTEN_FREI),
    t("cannelloni", GLUTEN_FREI),
    t("tortiglioni", GLUTEN_FREI),
    a("orzo"),
    t("risoni"),
    a("udon"),
    a("ramen"),
    e("naan"),
    a("pita"),
    t("chapati"),
    t("gyoza"),
    t("wonton"),
    t("panko"),
    t("paniert"),
    t("panade"),
    t("pizokel"),
    t("capuns"),
    t("hoisin"),
    t("boerek"),
    t("empanada"),
    t("samosa"),
    t("lahmacun"),
  ],
  // Brotaufstrich ist kein Brot, getoastete Kerne sind kein Toast,
  // Pastinaken und Tomatenpaste fallen durch kein Muster.
  // Tortilla-Chips sind aus Mais. Pitaya (auch Pitahaya) ist die
  // Drachenfrucht.
  ausnahmen: ["brotaufstrich", "getoastet", "tortillachip", "pitaya", "pitahaya", "ersatz"],
  davor: ["glutenfrei"],
};

const NUESSE: Regel = {
  id: "nuesse",
  label: "Nüsse",
  muster: [
    t("nuss"),
    t("nuess"),
    t("mandel"),
    t("cashew"),
    t("pistazi"),
    t("pekan"),
    t("macadamia"),
    t("marzipan"),
    t("nougat"),
    t("praline"),
    t("pesto"),
    t("studentenfutter"),
    t("nutella"),
    // Baklava ist Nussgebaeck. Korma (oft mit Cashews gebunden) steht beim
    // Verdacht.
    t("baklava"),
  ],
  // Muskatnuss ist ein Gewuerz, Kokosnuss eine Steinfrucht, Butternuss ein
  // Kuerbis — und Erdnuesse haben ihre eigene Regel (Huelsenfrucht).
  // Nüsslisalat ist Feldsalat: bis zum 26.10.2026 ein Fehlalarm, gefunden,
  // weil die Saison (lib/essplanVielfalt.ts) ihn bei Nussallergie wegliess.
  ausnahmen: ["muskatnuss", "kokosnuss", "erdnuss", "erdnuess", "butternuss", "nuessli", "ersatz"],
  davor: ["nussfrei"],
};

const ERDNUESSE: Regel = {
  id: "erdnuesse",
  label: "Erdnüsse",
  // Gado-Gado: Erdnusssauce. Auch getrennt geschrieben ("Gado Gado").
  muster: [t("erdnuss"), t("erdnuess"), t("peanut"), t("satay"), t("gadogado"), w("gado")],
  ausnahmen: ["ersatz"],
  davor: [],
};

const SOJA: Regel = {
  id: "soja",
  label: "Soja",
  muster: [t("soja"), t("tofu"), t("tempeh"), t("edamame"), t("miso"), t("shoyu"), a("tamari"), t("teriyaki"), t("hoisin"), t("ponzu"), w("natto")],
  ausnahmen: ["ersatz"],
  davor: ["sojafrei"],
};

const SESAM: Regel = {
  id: "sesam",
  label: "Sesam",
  // Baba Ganoush (auch Ghanoush, Ganousch, Ghanouj) wird mit Tahini gemacht,
  // Za'atar und Furikake sind Gewuerzmischungen mit Sesam. "Za'atar"
  // zerfaellt beim Lesen in "za" und "atar" ("Za'atar-Brot": "za" und
  // "atarbrot") — deshalb auch der Wortanfang.
  muster: [
    t("sesam"),
    t("tahin"),
    t("hummus"),
    t("halva"),
    t("halwa"),
    t("gomasio"),
    t("anoush"),
    t("anousch"),
    t("anouj"),
    t("zaatar"),
    a("zatar"),
    a("atar"),
    t("furikake"),
  ],
  ausnahmen: ["ersatz"],
  davor: ["sesamfrei"],
};

const ALLERGIE_REGELN: Record<string, Regel[]> = {
  laktose: [LAKTOSE],
  gluten: [GLUTEN],
  nuesse: [NUESSE],
  erdnuesse: [ERDNUESSE],
  ei: [EI],
  fisch: [FISCH],
  meeresfruechte: [MEERESFRUECHTE],
  soja: [SOJA],
  sesam: [SESAM],
};

const FORM_REGELN: Record<string, Regel[]> = {
  alles: [],
  pescetarisch: [FLEISCH],
  vegetarisch: [FLEISCH, FISCH, MEERESFRUECHTE],
  vegan: [FLEISCH, FISCH, MEERESFRUECHTE, EI, TIERISCH_OHNE_FLEISCH],
};

// ── VERDACHT: GERICHTE, DEREN NAME DIE ZUTAT NUR NAHELEGT ──────────────────
//
// Seit dem 26.10.2026 kommen jede Woche andere Kuechen dazu
// (lib/essplanVielfalt.ts), und mit ihnen Gerichte, deren Name die Zutat
// nicht nennt: "Zürcher Geschnetzeltes", "Burrito", "Tzatziki". Hart
// geprueft liessen sie korrekte Plaene scheitern — das Modell schreibt die
// angepasste Fassung oft mit dem Hinweis HINTER dem Gericht ("Bolognese mit
// Linsen", "Enchiladas mit Maistortillas", "Tzatziki aus laktosefreiem
// Joghurt"), und dort greift weder `davor` noch `frei` (zwei unabhaengige
// Pruefer, 26.10.2026). Faellt beides in beiden Entwuerfen an, gaebe es
// diese Woche keinen Plan.
//
// Deshalb WEICH: einmal nachbessern, mit einem Hinweis, wie der Name klar
// wird. Was tatsaechlich drin ist, nennt fast immer die Portion ("150 g
// Rindshack") — und die prueft die harte Regel weiter.

const FLEISCH_VERDACHT: Regel = {
  id: "fleisch-verdacht",
  label: "Fleisch",
  muster: [
    t("bolognese", GERICHT_PFLANZLICH),
    w("carne"),
    w("burger"),
    e("burger", GERICHT_PFLANZLICH),
    t("kebab", GERICHT_PFLANZLICH),
    t("doener", GERICHT_PFLANZLICH),
    t("gyros", GERICHT_PFLANZLICH),
    t("souvlaki", GERICHT_PFLANZLICH),
    t("geschnetzelt", GERICHT_PFLANZLICH),
    t("gschnetzl", GERICHT_PFLANZLICH),
    t("gschnaetzl", GERICHT_PFLANZLICH),
    t("carbonara", GERICHT_PFLANZLICH),
    a("cordon"),
    t("capuns"),
  ],
  // Freiburger Vacherin, Salzburger Nockerl: Staedte, kein Burger.
  // Gewuerzmischungen stehen auf der Einkaufsliste auch beim Tofu-Gyros.
  ausnahmen: ["freiburger", "salzburger", "luxemburger", "gewuerz", "ersatz"],
  davor: PFLANZ_DAVOR,
  davorWort: ["sin"],
  hinweis: "klingt nach Fleisch — ist es vegetarisch, sag es im Namen («Linsen-Bolognese», «Pilz-Geschnetzeltes»)",
};

const GLUTEN_VERDACHT: Regel = {
  id: "gluten-verdacht",
  label: "Gluten",
  muster: [t("burrito", ["mais"]), t("quesadilla", ["mais"]), t("fajita", ["mais"]), t("enchilada", ["mais"]), t("fruehlingsroll", GLUTEN_FREI)],
  ausnahmen: ["bowl", "gewuerz", "ersatz"],
  davor: ["glutenfrei"],
  hinweis: "klingt nach Weizenfladen — sonst im Namen sagen («Mais-Enchiladas», «Burrito-Bowl»)",
};

const MILCH_VERDACHT_MUSTER: Muster[] = [t("tzatziki", JOGHURT_FREI), t("zaziki", JOGHURT_FREI), t("tsatsiki", JOGHURT_FREI), t("raita", JOGHURT_FREI), e("lassi", JOGHURT_FREI), t("bechamel", MILCH_FREI)];

const LAKTOSE_VERDACHT: Regel = {
  id: "laktose-verdacht",
  label: "Laktose",
  muster: MILCH_VERDACHT_MUSTER,
  ausnahmen: ["ersatz"],
  davor: ["laktosefrei", "milchfrei", "vegan", "pflanzlich"],
  hinweis: "klingt nach Milch — sonst im Namen sagen («laktosefreies Tzatziki», «Hafer-Béchamel»)",
};

const TIERISCH_VERDACHT: Regel = {
  id: "tierisch-verdacht",
  label: "Tierisches",
  muster: MILCH_VERDACHT_MUSTER,
  ausnahmen: ["ersatz"],
  davor: ["vegan", "pflanzlich"],
  hinweis: "klingt nach Milch — ist es vegan, sag es im Namen («Soja-Tzatziki», «Hafer-Béchamel»)",
};

const FISCH_VERDACHT: Regel = {
  id: "fisch-verdacht",
  label: "Fisch",
  muster: [t("dashi", ["kombu", "shiitake", "pilz", "vegan"])],
  ausnahmen: ["ersatz"],
  davor: ["vegan", "vegetar", "pflanzlich"],
  hinweis: "Dashi wird meist mit Bonito gekocht — ist es Kombu-Dashi, sag es im Namen",
};

const NUESSE_VERDACHT: Regel = {
  id: "nuesse-verdacht",
  label: "Nüsse",
  muster: [t("korma")],
  ausnahmen: ["ersatz"],
  davor: ["nussfrei"],
  hinweis: "Korma wird oft mit Cashews oder Mandeln gebunden — sonst «nussfreies Korma»",
};

const ALLERGIE_VERDACHT: Record<string, Regel[]> = {
  laktose: [LAKTOSE_VERDACHT],
  gluten: [GLUTEN_VERDACHT],
  nuesse: [NUESSE_VERDACHT],
  fisch: [FISCH_VERDACHT],
};

const FORM_VERDACHT: Record<string, Regel[]> = {
  alles: [],
  pescetarisch: [FLEISCH_VERDACHT],
  vegetarisch: [FLEISCH_VERDACHT, FISCH_VERDACHT],
  vegan: [FLEISCH_VERDACHT, FISCH_VERDACHT, TIERISCH_VERDACHT],
};

/** Klein, Umlaute ausgeschrieben, Bindestriche in Zusammensetzungen geschlossen ("Soja-Joghurt" = "sojajoghurt"). */
export function normalisiere(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[éèêë]/g, "e")
    .replace(/[àâá]/g, "a")
    .replace(/[ôó]/g, "o")
    .replace(/[îï]/g, "i")
    .replace(/ç/g, "c")
    .replace(/([a-z])-([a-z])/g, "$1$2");
}

function woerter(s: string): string[] {
  return normalisiere(s).split(/[^a-z]+/).filter(Boolean);
}

/** Ein Wort, das eine Abwesenheit beschreibt ("laktosefrei", "glutenfreie"). */
const FREI_ADJEKTIV = /frei(e[nrs]?)?$/;

function passt(m: Muster, wort: string): boolean {
  switch (m.art) {
    case "teil":
      return wort.includes(m.stamm);
    case "anfang":
      return wort.startsWith(m.stamm);
    case "ende":
      return wort.endsWith(m.stamm);
    case "wort":
      return wort === m.stamm;
  }
}

/** «Sag in der Kantine, dass du eine Nussallergie hast» nennt keine Nuss. */
const LEIDEN = /allergi|unvertraeglich|intoleranz/;

/** Das erste Wort eines Textes, das gegen die Regel verstoesst — oder null. */
function treffer(regel: Regel, text: string): string | null {
  const ws = woerter(text);
  for (let i = 0; i < ws.length; i++) {
    const wort = ws[i];
    if (FREI_ADJEKTIV.test(wort) || LEIDEN.test(wort)) continue;
    if (regel.ausnahmen.some((x) => wort.includes(x))) continue;
    const vorher = i > 0 ? ws[i - 1] : "";
    if (vorher && (DAVOR_IMMER.includes(vorher) || regel.davor.some((d) => vorher.startsWith(d)) || regel.davorWort?.includes(vorher))) continue;
    for (const m of regel.muster) {
      if (!passt(m, wort)) continue;
      // Eine Vorsilbe VOR dem Stamm macht es zu etwas anderem (Hafer-Milch,
      // Buch-Weizen) — gilt nur, wenn der Stamm nicht selbst am Anfang steht.
      if (m.frei && !wort.startsWith(m.stamm) && m.frei.some((f) => wort.startsWith(f))) continue;
      return wort;
    }
  }
  return null;
}

/** Was er nicht mag, als Stichworte — nur aus kurzen Listen, nie aus Saetzen. */
const FUELLWOERTER = new Set(["ich", "mag", "keine", "kein", "keinen", "nicht", "gar", "auch", "sehr", "alles", "was", "mit", "vor", "allem", "eher", "lieber", "wie", "zb", "usw", "etc", "bitte", "so", "roh", "rohe", "rohen", "gekocht"]);

export function abneigungsStichworte(text: string | null | undefined): string[] {
  if (!text) return [];
  const teile = text.split(/[,;\n/+]|\bund\b|\boder\b/i).map((s) => s.trim()).filter(Boolean);
  const stich = new Set<string>();
  for (const teil of teile) {
    const ws = woerter(teil).filter((x) => !FUELLWOERTER.has(x));
    // Ein Satz ist keine Liste — "ich mag es nicht so scharf" ergibt kein
    // Stichwort, das gegen jeden Plan feuert.
    if (ws.length === 0 || ws.length > 2) continue;
    for (const x of ws) {
      // Pluralendungen weg, damit "Pilze" auch "Pilzrisotto" trifft.
      let s = x;
      if (s.length > 5 && s.endsWith("en")) s = s.slice(0, -2);
      else if (s.length > 4 && (s.endsWith("n") || s.endsWith("e") || s.endsWith("s"))) s = s.slice(0, -1);
      if (s.length >= 3) stich.add(s);
    }
  }
  return [...stich];
}

export type Verstoss = { art: "hart" | "weich"; regel: string; wort: string; wo: string };

/** Alle Texte eines Entwurfs, die gegen die Angaben geprueft werden. */
function pruefTexte(inhalt: EssplanInhalt): { wo: string; text: string }[] {
  const out: { wo: string; text: string }[] = [];
  for (const tag of inhalt.tage) {
    for (const m of tag.mahlzeiten) {
      out.push({ wo: `${datumKurz(tag.datum)} ${MAHLZEIT_NAMEN[m.art]}`, text: `${m.gericht} — ${m.portion}${m.fuerAlle ? ` — ${m.fuerAlle}` : ""}` });
    }
  }
  for (const k of inhalt.einkaufsliste) for (const x of k.artikel) out.push({ wo: "Einkaufsliste", text: x.name });
  for (const tipp of inhalt.tipps) out.push({ wo: "Tipps", text: tipp });
  return out;
}

/**
 * Prueft einen Entwurf gegen Ernaehrungsform, Allergien und Abneigungen.
 *
 * "hart" = Form und Allergien: ein solcher Plan geht nie raus. "weich" = was
 * er nicht mag: einmal nachbessern lassen, aber daran allein scheitert kein
 * Plan — die Stichworte aus Freitext treffen auch mal daneben (Olive gegen
 * Olivenoel), und ein Plan mit Olivenoel ist besser als keiner. Ebenfalls
 * "weich": ein Gericht, dessen Name die Zutat nur nahelegt (VERDACHT oben).
 */
export function verstoesse(inhalt: EssplanInhalt, v: ErnaehrungVorlieben | null | undefined): Verstoss[] {
  if (!v) return [];
  const harte: Regel[] = [...(FORM_REGELN[v.form ?? "alles"] ?? []), ...(v.allergien ?? []).flatMap((id) => ALLERGIE_REGELN[id] ?? [])];
  const verdacht: Regel[] = [...(FORM_VERDACHT[v.form ?? "alles"] ?? []), ...(v.allergien ?? []).flatMap((id) => ALLERGIE_VERDACHT[id] ?? [])];
  const stich = abneigungsStichworte(v.abneigungen);
  const out: Verstoss[] = [];
  for (const { wo, text } of pruefTexte(inhalt)) {
    for (const r of harte) {
      const wort = treffer(r, text);
      if (wort) out.push({ art: "hart", regel: r.label, wort, wo });
    }
    for (const r of verdacht) {
      const wort = treffer(r, text);
      if (wort) out.push({ art: "weich", regel: r.hinweis ?? r.label, wort, wo });
    }
    const ws = woerter(text);
    for (const s of stich) {
      // Oel ist fast nie gemeint ("keine Oliven" heisst nicht "kein Olivenoel").
      const wort = ws.find((x) => !x.endsWith("oel") && (s.length >= 4 ? x.includes(s) : x === s));
      if (wort) out.push({ art: "weich", regel: `mag nicht: ${s}`, wort, wo });
    }
  }
  return out;
}

/** Nur fuer Tests und das Werkzeug: prueft einen einzelnen Text. */
export function verstoesseImText(text: string, v: ErnaehrungVorlieben | null | undefined): Verstoss[] {
  return verstoesse({ tage: [], einkaufsliste: [{ kategorie: "", artikel: [{ name: text, menge: "" }] }], tipps: [] }, v);
}

/** Wie genau ein Tag das Proteinziel treffen soll: ±10 % in der Anfrage. */
export function proteinSpanne(zielG: number): { von: number; bis: number } {
  return { von: Math.round(zielG * 0.9), bis: Math.round(zielG * 1.1) };
}

/** Ab wann ein Tag als verfehlt gilt — grosszuegiger als die Anfrage, damit Rundung kein Fehlalarm ist. */
export const PROTEIN_UNTEN = 0.8;
export const PROTEIN_OBEN = 1.35;

/**
 * Trifft jeder Tag das Proteinziel? WEICH: die Seite zeigt "Proteinziel 110 g"
 * und daneben die Mahlzeiten mit ihrem Protein — im ersten echten Lauf
 * (23.09.2026) ergaben sie 58-80 g. Einmal nachbessern lassen; bleibt es
 * daneben, gilt der bessere Entwurf. Ohne Ziel (kein Gewicht) wird nichts
 * geprueft.
 */
export function proteinBefunde(inhalt: EssplanInhalt, zielG: number | null): Verstoss[] {
  if (zielG == null || zielG <= 0) return [];
  const out: Verstoss[] = [];
  for (const tag of inhalt.tage) {
    const mitWert = tag.mahlzeiten.filter((m) => m.proteinG != null);
    if (mitWert.length === 0) continue;
    const summe = mitWert.reduce((s, m) => s + (m.proteinG ?? 0), 0);
    if (summe < zielG * PROTEIN_UNTEN || summe > zielG * PROTEIN_OBEN) {
      out.push({ art: "weich", regel: `Protein ${summe} g statt rund ${zielG} g`, wort: "", wo: datumKurz(tag.datum) });
    }
  }
  return out;
}

// ── ENTWURF LESEN ───────────────────────────────────────────────────────────

/**
 * Meint das Datum des Modells diesen Tag? ISO genau, sonst Tag und Monat
 * ("23.09.", "Mi 23.09.2026") — es bleibt das DATUM, das zuordnet, nie die
 * Position: ein ausgelassener Tag soll fehlen, nicht die folgenden
 * verschieben.
 */
export function gleicherTag(roh: unknown, iso: string): boolean {
  if (typeof roh !== "string") return false;
  const t = roh.trim();
  if (t === iso) return true;
  const m = /(\d{1,2})\.(\d{1,2})\./.exec(t);
  return m != null && Number(m[1]) === Number(iso.slice(8, 10)) && Number(m[2]) === Number(iso.slice(5, 7));
}

/** So viele Zeichen fassen die Felder einer Mahlzeit und der Einkaufsliste, auch beim Tausch (lib/essplanTool.ts). */
export const GERICHT_ZEICHEN = 140;
export const PORTION_ZEICHEN = 240;
export const ARTIKEL_ZEICHEN = 80;

/**
 * Ein Text aus dem Entwurf, so wie er angezeigt wird. "ß" wird zu "ss" — der
 * Prompt verlangt es, und im echten Lauf (23.09.2026) stand trotzdem "Soße"
 * da; die Schweizer Schreibweise ist eine feste Regel, keine Stilfrage.
 * Zu lang: er endet an einer sauberen Stelle, nie mitten im Wort (28.12.2026).
 */
function text(x: unknown, max: number, mindestens?: number): string {
  return typeof x === "string" ? sauberGekuerzt(x.replace(/\s+/g, " ").replace(/ß/g, "ss").trim(), max, mindestens) : "";
}

/**
 * Ein Zeitpunkt, der nur die Mahlzeit wiederholt ("Frühstück (Morgen)"), ist
 * Rauschen — der echte Lauf schrieb ihn an fast jede Mahlzeit. Was etwas sagt
 * ("vor dem Lauftreff", "ca. 17:00", "Nachmittag"), bleibt.
 */
const LEERER_ZEITPUNKT = /^(am |zum )?(morgen|morgens|früh|frueh|mittag|mittags|abend|abends|abendessen|mittagessen|frühstück|fruehstueck)\.?$/i;
function zeitpunkt(x: unknown): string | null {
  // Die Zeit steht vorn, danach kommt Beiwerk («12:15 — die kleine Zwischenmahlzeit vor den beiden …»): hier zaehlt schon der Anfang.
  const t = text(x, 60, 0.05);
  return t && !LEERER_ZEITPUNKT.test(t) ? t : null;
}

/** "nichts", "-", "keins": ein Modell, das statt null etwas hinschreibt, kocht an diesem Tag nichts vor. */
const LEERES_VORKOCHEN = /^(-+|–|—|nichts|keins|keines|kein vorkochen|null|none|n\/a)\.?$/i;

/**
 * Macht aus der Modellantwort einen Plan — oder sagt, warum nicht.
 *
 * Das Schema erzwingt die FORM; hier geht es um das, was es nicht kann:
 * sieben Tage in der richtigen Reihenfolge, je Tag die drei Hauptmahlzeiten,
 * eine Einkaufsliste. Die Tage kommen per Datum, nicht per Position — ein
 * Modell, das einen Tag auslaesst, soll auffallen, statt dass die Mahlzeiten
 * still um einen Tag verrutschen.
 */
export function leseEntwurf(
  roh: unknown,
  zeitraum: string[],
  /** Fuer wie viele Personen geplant wurde — bei einer faellt fuerAlle weg, was immer das Modell schrieb. */
  personen = 1,
  /** Mahlzeiten, Einkaufsliste und Tipps in voller Laenge: so liest sie die Allergie-Pruefung (lib/essplanErstellen.ts). */
  ungekuerzt = false,
): { ok: true; inhalt: EssplanInhalt } | { ok: false; fehler: string[] } {
  const fehler: string[] = [];
  const feld = (x: unknown, max: number): string => text(x, ungekuerzt ? Infinity : max);
  const r = (roh && typeof roh === "object" ? roh : {}) as Record<string, unknown>;
  const tageRoh = Array.isArray(r.tage) ? r.tage : [];
  const tage: EssplanTag[] = [];
  for (const datum of zeitraum) {
    const tag = tageRoh.find((x) => x && typeof x === "object" && gleicherTag((x as { datum?: unknown }).datum, datum)) as
      | { fokus?: unknown; mahlzeiten?: unknown; vorkochen?: unknown }
      | undefined;
    if (!tag) {
      fehler.push(`${datumKurz(datum)} fehlt.`);
      continue;
    }
    const mahlzeiten: EssplanMahlzeit[] = (Array.isArray(tag.mahlzeiten) ? tag.mahlzeiten : [])
      .map((m): EssplanMahlzeit | null => {
        const x = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
        const art = MAHLZEIT_ARTEN.find((k) => k === x.art);
        const protein = typeof x.proteinG === "number" && Number.isFinite(x.proteinG) && x.proteinG >= 0 && x.proteinG <= 150 ? Math.round(x.proteinG) : null;
        const fuerAlle = personen > 1 ? feld(x.fuerAlle, PORTION_ZEICHEN) : "";
        const zubereitung = ZUBEREITUNGEN.find((z) => z === x.zubereitung);
        return art
          ? {
              art,
              gericht: feld(x.gericht, GERICHT_ZEICHEN),
              portion: feld(x.portion, PORTION_ZEICHEN),
              proteinG: protein,
              zeitpunkt: zeitpunkt(x.zeitpunkt),
              ...(fuerAlle ? { fuerAlle } : {}),
              ...(zubereitung ? { zubereitung } : {}),
            }
          : null;
      })
      .filter((m): m is EssplanMahlzeit => m != null && m.gericht.length > 0);
    // Reihenfolge fest: Fruehstueck, Mittag, Abend, dann die Snacks — so
    // liest sich jeder Tag gleich, egal wie das Modell sortiert hat.
    mahlzeiten.sort((x, y) => MAHLZEIT_ARTEN.indexOf(x.art) - MAHLZEIT_ARTEN.indexOf(y.art));
    for (const pflicht of ["fruehstueck", "mittag", "abend"] as const) {
      if (!mahlzeiten.some((m) => m.art === pflicht)) fehler.push(`${datumKurz(datum)}: ${MAHLZEIT_NAMEN[pflicht]} fehlt.`);
    }
    if (mahlzeiten.filter((m) => m.art === "snack").length > 3) fehler.push(`${datumKurz(datum)}: mehr als drei Snacks.`);
    const vorkochen = text(tag.vorkochen, 240);
    tage.push({ datum, fokus: text(tag.fokus, 220), mahlzeiten, ...(vorkochen && !LEERES_VORKOCHEN.test(vorkochen) ? { vorkochen } : {}) });
  }

  const einkaufsliste = (Array.isArray(r.einkaufsliste) ? r.einkaufsliste : [])
    .map((k) => {
      const x = (k && typeof k === "object" ? k : {}) as Record<string, unknown>;
      const artikel = (Array.isArray(x.artikel) ? x.artikel : [])
        .map((y) => {
          const z = (y && typeof y === "object" ? y : {}) as Record<string, unknown>;
          return { name: feld(z.name, ARTIKEL_ZEICHEN), menge: text(z.menge, 60) };
        })
        .filter((y) => y.name.length > 0);
      return { kategorie: text(x.kategorie, 60) || "Übriges", artikel };
    })
    .filter((k) => k.artikel.length > 0);
  if (einkaufsliste.length === 0) fehler.push("Die Einkaufsliste fehlt.");

  const tipps = (Array.isArray(r.tipps) ? r.tipps : []).map((x) => feld(x, 240)).filter(Boolean).slice(0, 4);

  return fehler.length > 0 ? { ok: false, fehler } : { ok: true, inhalt: { tage, einkaufsliste, tipps } };
}

// ── TRAININGSZEILE: EIN WETTKAMPF STEHT NUR EINMAL DA ──────────────────────
//
// Ein Wettkampf kommt aus `races` und wird pro Tag aufgeloest (CLAUDE.md,
// Regel 4); die Einheit, die der Coach fuer diesen Tag plant, ist meistens
// der Wettkampf SELBST. Die Zeile nannte beides mit "+" — "Fussballspiel
// (Meisterschaft) FC Muri 2b - FC Tägerig 1a (90 Min.) + Wettkampf: FC Muri
// 2b (4.) - FC Tägerig 1a (4.)" las sich wie zwei Termine (24.09.2026).
//
// Erkannt wird das am Namen, weil der Typ der Einheit es nicht sagt: das
// Spiel oben ist sessionTyp "fix", nicht "wettkampf" (so in Produktion, wie
// "Backyard Ultra (Wettkampf, Prio C)"). Was in Klammern steht, ist Zusatz
// ("(4.)" = Tabellenplatz, "(Heimspiel 18:00)"), nicht der Name.

/** Woerter, die zwei Namen gemeinsam haben, ohne dass sie etwas sagen. */
const NAMENS_FUELLWOERTER = new Set(["der", "die", "das", "den", "dem", "des", "und", "von", "vom", "zum", "zur", "mit", "auf", "bei", "ins", "the", "and"]);

/** Die Woerter, an denen man einen Namen erkennt: ohne Klammerzusatz, reine Zahlen, Kuerzel wie "FC" oder "2b". */
function kernwoerter(s: string): string[] {
  const woerter = normalisiere(s.replace(/\([^)]*\)/g, " ").replace(/-/g, " ")).split(/[^a-z0-9]+/);
  return [...new Set(woerter.filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !NAMENS_FUELLWOERTER.has(w)))];
}

/**
 * «Morgen Longrun: …» am Tag des Longruns selbst: so stand es in 5 von 62 Plaenen. Nennt der Fokus das
 * Training von heute und nicht das von morgen, heisst sein erstes Wort «Heute».
 */
export function fokusAmRichtigenTag(fokus: string, heute: string, morgen: string): string {
  const m = /^morgen(?=\s)/i.exec(fokus);
  if (!m) return fokus;
  const genannt = kernwoerter(fokus.slice(m[0].length).split(/[:.–—]/)[0]);
  const trifft = (training: string) => {
    const titel = kernwoerter(training);
    return genannt.filter((w) => titel.some((t) => t.includes(w) || w.includes(t))).length;
  };
  return trifft(heute) > trifft(morgen) ? `Heute${fokus.slice(m[0].length)}` : fokus;
}

/**
 * Steht diese Einheit fuer diesen Wettkampf? Ja, wenn mindestens zwei Drittel
 * der Kernwoerter seines Namens im Titel der Einheit stehen — auch als Teil
 * eines Wortes ("Hallwilerseelauf" deckt "Lauf um den Hallwilersee").
 *
 * Bewusst nur in dieser Richtung: dass "lauf" in "Aarelauf" steckt, macht den
 * lockeren "Lauf" am Renntag nicht zum Rennen. Und zwei Drittel, weil ein
 * einzelnes gemeinsames Wort bei zwei Woertern nicht reicht ("Lockerer Lauf"
 * neben dem "Gippinger Lauf").
 */
export function stehtFuerWettkampf(einheit: string, wettkampf: string): boolean {
  const name = kernwoerter(wettkampf);
  if (name.length === 0) return false;
  const titel = kernwoerter(einheit);
  const treffer = name.filter((w) => titel.some((t) => t.includes(w))).length;
  return treffer >= Math.ceil((name.length * 2) / 3);
}

/**
 * Dieselbe Regel fuer eine GESPEICHERTE Trainingszeile: ein Teil
 * "Wettkampf: …" oder "Trainingslager: …", den ein Teil davor schon nennt,
 * faellt weg.
 *
 * Gebraucht fuer Plaene, die vor dem 24.09.2026 gespeichert sind — ihre Zeile
 * traegt den Wettkampf doppelt, und ein Plan gilt sieben Tage. Neue Zeilen
 * entstehen in lib/essplanGrundlage.ts schon ohne; auf ihnen aendert diese
 * Funktion nichts. Nur Teile DAVOR zaehlen: dort stehen die Einheiten, danach
 * die Wettkaempfe — so faellt bei zwei gleichen Teilen der hintere weg.
 */
export function ohneDoppeltenWettkampf(training: string): string {
  const teile = training.split(" + ");
  const bleiben = teile.filter((teil, i) => {
    const m = /^(?:Wettkampf|Trainingslager): (.+)$/.exec(teil);
    return !m || !teile.slice(0, i).some((davor) => stehtFuerWettkampf(davor, m[1]));
  });
  return bleiben.join(" + ");
}

// ── PROMPT UND SCHEMA ───────────────────────────────────────────────────────

/**
 * Die Abwechslung als Zahlen (Entscheid Fynn, 26.10.2026) — der Prompt nennt
 * sie, vielfaltBefunde() in lib/essplanVielfalt.ts prueft sie. Hier und nicht
 * dort, weil ESSPLAN_SYSTEM sie beim Laden braucht.
 */
export const RESTE_MITTAG_MAX = 3;
export const FRUEHSTUECK_GLEICH_MAX = 2;
export const VORWOCHEN_GLEICH_MAX = 2;

/**
 * Dasselbe fuer Meal Prep (Entscheid Fynn, 09.12.2026, KOCHWEISEN) — RESTE_
 * MITTAG_MAX und FRUEHSTUECK_GLEICH_MAX gelten nur noch fuer "frisch",
 * VORWOCHEN_GLEICH_MAX fuer beide.
 *
 * Drei Mahlzeiten aus einem Topf und drei Tage im Kuehlschrank (Kochtag
 * mitgezaehlt) gehoeren zusammen: einmal kochen, dreimal essen, und das
 * Dritte ist spaetestens am zweiten Tag danach gegessen. Fuenf Zutaten: Fynns
 * Rueckfrage nannte "wenige Zutaten", die Bewertung "5 Zutaten pro Mahlzeit"
 * zweimal am Tag — Oel, Salz und Gewuerze zaehlen nicht, und die Zutaten
 * kommen mehrmals vor.
 */
export const VORKOCHEN_FRUEHSTUECK_GLEICH_MAX = 3;
export const VORKOCHEN_GERICHT_MAX = 3;
export const VORKOCHEN_HALTBAR_TAGE = 3;
export const VORKOCHEN_ZUTATEN_MAX = 5;

export const ESSPLAN_SCHEMA = {
  type: "object",
  properties: {
    tage: {
      type: "array",
      description: "Genau die sieben vorgegebenen Tage, in dieser Reihenfolge.",
      items: {
        type: "object",
        properties: {
          datum: { type: "string", description: "YYYY-MM-DD, genau wie vorgegeben." },
          fokus: { type: "string", description: "Ein Satz, worauf es an diesem Tag ankommt — mit Bezug auf sein Training." },
          mahlzeiten: {
            type: "array",
            items: {
              type: "object",
              properties: {
                art: { type: "string", enum: [...MAHLZEIT_ARTEN] },
                gericht: { type: "string", description: "Nur der Name des Gerichts, kurz (bis etwa acht Woerter), ohne Mengen — die stehen in portion." },
                portion: { type: "string", description: "Ungefaehre Mengen in Alltagseinheiten (g, ml, Stueck, EL)." },
                proteinG: { type: ["integer", "null"], description: "Geschaetztes Protein dieser Mahlzeit in g." },
                zeitpunkt: { type: ["string", "null"], description: "Nur wenn es zaehlt, z.B. 'vor dem Training', '2 h vor dem Longrun'." },
                fuerAlle: {
                  type: ["string", "null"],
                  description: "Nur wenn mehr als eine Person mitisst (<haushalt>): die Mengen dieser Mahlzeit fuer ALLE zusammen. Sonst null.",
                },
                zubereitung: {
                  type: "string",
                  enum: [...ZUBEREITUNGEN],
                  description: "kochen = heute am Herd oder im Ofen; vorgekocht = an einem frueheren Tag gekocht, nur aufwaermen oder kalt; ohne_kochen = zusammenstellen, belegen, mischen.",
                },
              },
              required: ["art", "gericht", "portion", "proteinG", "zeitpunkt", "fuerAlle", "zubereitung"],
              additionalProperties: false,
            },
          },
          vorkochen: {
            type: ["string", "null"],
            description: "Was heute zusaetzlich fuer spaetere Mahlzeiten gekocht wird, mit Menge und fuer welche Mahlzeiten. Ohne Vorkochen null.",
          },
        },
        required: ["datum", "fokus", "mahlzeiten", "vorkochen"],
        additionalProperties: false,
      },
    },
    einkaufsliste: {
      type: "array",
      description: "Alles fuer die sieben Tage, fuer alle Personen aus <haushalt> (ohne Angabe eine), nach Kategorien, Mengen zusammengezaehlt.",
      items: {
        type: "object",
        properties: {
          kategorie: { type: "string" },
          artikel: {
            type: "array",
            items: {
              type: "object",
              properties: { name: { type: "string" }, menge: { type: "string" } },
              required: ["name", "menge"],
              additionalProperties: false,
            },
          },
        },
        required: ["kategorie", "artikel"],
        additionalProperties: false,
      },
    },
    tipps: { type: "array", description: "Hoechstens drei kurze, praktische Hinweise.", items: { type: "string" } },
  },
  required: ["tage", "einkaufsliste", "tipps"],
  additionalProperties: false,
} as const;

// Mit ECHTEN Umlauten, anders als der Coach-Prompt: was das Modell hier
// schreibt, steht woertlich auf der Seite und in der Mail. Ein Prompt in
// "ae/oe/ue" zieht erfahrungsgemaess eine Antwort in "Fruehstueck" nach sich.
export const ESSPLAN_SYSTEM = [
  // Nicht der ganze Kern-Prompt der anderen Schreiber (R-141): 70'000 Zeichen ueber Gespraech und
  // Werkzeuge fuer eine Tabelle. Was davon hier zaehlt, steht bei FOKUS; den Rest prueft lib/essplanErstellen.ts.
  "Du bist der Coach dieses Athleten und schreibst ihm einen praktischen 7-Tage-Ernährungsplan. Schreib Deutsch mit echten Umlauten (ä, ö, ü), aber immer «ss» statt «ß» — er liest in der Schweiz.",
  "",
  "GRUNDLAGE: sein Ziel, seine Körperdaten, sein Training dieser sieben Tage, seine Essensvorlieben, Allergien, sein Budget und seine verfügbare Kochzeit — alles steht unten.",
  "",
  "JE TAG: Frühstück, Mittagessen, Abendessen und ein bis zwei Snacks, jede Mahlzeit mit ungefährer Portion in Alltagsmengen (g, ml, Stück, Esslöffel) und dem geschätzten Protein.",
  // Im Plan vom 26.10.2026 stand bei 5 von 7 Abendessen das Selbstgespraech
  // des Modells im Namen (lib/essplanVielfalt.ts, selbstgespraech). Ohne
  // Beispiele formuliert: ein zitiertes Verbot kommt sonst als Text zurueck.
  "Schreib nur das Ergebnis: keine Überlegungen, Korrekturen oder Alternativen in einem Feld — entscheide dich vorher. «gericht» ist nur der Name (bis etwa acht Wörter), die Mengen stehen in «portion».",
  "",
  "VERBINDLICH (gerechnet, nicht von dir):",
  "- Das Proteinziel pro Tag: über den Tag verteilen (je Hauptmahlzeit etwa 25-40 g); die Summe eines Tages soll es ungefähr treffen.",
  "- Der Energiebedarf je Tag, wo er angegeben ist: die Portionen richten sich danach. An harten oder langen Trainingstagen mehr Kohlenhydrate, vor allem in der Mahlzeit davor und danach; an Ruhetagen weniger.",
  "- Die Trinkmenge je Tag steht schon beim Athleten — du musst sie nicht wiederholen.",
  "",
  "HART, OHNE AUSNAHME:",
  // Die Laktose-/Gluten-Hinweise stehen NICHT hier, sondern nur dann in der
  // Anfrage, wenn er sie angegeben hat (baueAnfrage). Hier standen sie als
  // Beispiel — und im ersten echten Lauf (23.09.2026) schrieb das Modell
  // daraufhin "glutenfreie Haferflocken", "laktosefreie Milch" und "Eier
  // (glutenfrei, laktosefrei)" fuer jemanden, der nichts davon angegeben hatte.
  "- Ernährungsform, Allergien und Unverträglichkeiten aus <vorlieben>: nichts davon, auch nicht als Zutat (Hummus enthält Sesam, Pesto oft Nüsse, Zopf Ei und Butter, Sojasauce Weizen, Spätzli Ei). Ohne angegebene Unverträglichkeit sind normale Produkte richtig — dann nie «laktosefrei» oder «glutenfrei» dazuschreiben.",
  "- Was er nicht mag, kommt nicht vor.",
  "- Keine Nahrungsergänzungsmittel und kein Proteinpulver, ausser der Kontext sagt, dass er es schon nimmt.",
  "- Kein Kaloriendefizit, wenn unter «## Energieverfuegbarkeit» ein Verdacht oder eine Massnahme steht. Ein Defizit nur, wenn sein Ziel ausdrücklich Gewichtsverlust ist — dann höchstens rund 300-500 kcal an Ruhetagen, nie an harten Tagen.",
  "",
  // Seit dem 09.12.2026 stehen die Regeln INNERHALB der Woche (wie oft
  // gekocht wird, wie oft ein Gericht vorkommt) in <kochweise>, je nach
  // seiner Wahl (kochweiseBlock): Meal Prep als Vorgabe, "jeden Tag frisch"
  // auf Wunsch. Hier stehen sie nicht, damit das Modell nie beide sieht.
  "KOCHWEISE: wie oft er kocht, was vorgekocht wird und wie oft ein Gericht in der Woche vorkommen darf, steht in <kochweise> — das gilt.",
  "- zubereitung je Mahlzeit: «kochen» = heute am Herd oder im Ofen; «vorgekocht» = an einem früheren Tag gekocht, nur aufwärmen oder kalt essen; «ohne_kochen» = zusammenstellen, belegen, mischen, ohne Herd und Ofen (Müesli, Overnight Oats, Joghurt, belegtes Brot, Rohkost).",
  "- vorkochen je Tag: was an diesem Tag zusätzlich für spätere Mahlzeiten gekocht wird, mit Menge und für welche Mahlzeiten («Linsencurry, 3 Portionen: heute Abend, Di- und Mi-Mittag»). An Tagen ohne Vorkochen null.",
  "",
  // Bis zum 26.10.2026 stand hier "LEICHT WIEDERHOLBAR" mit "zwei bis drei
  // Frühstücke im Wechsel, Reste vom Abendessen als Mittagessen am nächsten
  // Tag" — und so sahen die Pläne aus, Woche für Woche (Messung und
  // Entscheid in lib/essplanVielfalt.ts). Die Zahlen hier und in
  // kochweiseBlock sind dieselben, die vielfaltBefunde() prüft.
  "ABWECHSLUNGSREICH, EINFACH, AUSGEWOGEN:",
  `- <vorwochen> zeigt, was in den letzten Plänen stand: davon höchstens ${VORWOCHEN_GLEICH_MAX} Hauptmahlzeiten übernehmen, alles andere neu — auch nicht dasselbe unter anderem Namen. Beim Frühstück mindestens zwei, die dort nicht vorkommen.`,
  "- <abwechslung> nennt die Küchen dieser Woche und was Saison hat: aus jeder dieser Küchen mindestens ein Abendessen, die übrigen Abende frei. Die Gemüse und Früchte im Mittelpunkt kommen in der Woche vor, die übrigen aus der Saison nach Belieben. Ein <wunsch> geht vor.",
  "- Zutaten aus einem normalen Schweizer Supermarkt, auch für die fremden Küchen — nichts aus Spezialgeschäften. Schweizer Begriffe (Poulet, Rahm, Quark, Rüebli).",
  "- Budget und Kochzeit ernst nehmen: bei «knapp» Hülsenfrüchte, Haferflocken, saisonales Gemüse, Eigenmarken; bei «bis 15 Min.» nichts, was länger als 15 Minuten aktiv dauert — lieber vorkochen.",
  "- Training: vor einer harten oder langen Einheit leicht verdauliche Kohlenhydrate (2-3 h vorher eine Mahlzeit, sonst ein Snack), danach Protein plus Kohlenhydrate. Im Feld zeitpunkt steht, wann eine Mahlzeit zum Training gehört. Steht beim Training eine Uhrzeit, «morgens» oder «abends», richte dich danach.",
  "",
  "EINKAUFSLISTE: alles für die sieben Tage — für eine Person, ausser <haushalt> nennt mehr, dann für alle zusammen. Nach Kategorien (z.B. Gemüse & Früchte, Brot & Getreide, Milchprodukte & Eier oder die passenden Alternativen, Proteinquellen, Vorrat, Tiefkühl). Jede Zutat über ALLE Tage zusammengezählt: vier Frühstücke mit je 300 ml Milch sind 1.2 l, nicht 300 ml.",
  "MEHRERE PERSONEN (nur wenn <haushalt> es sagt): die Gerichte bleiben auf den Athleten abgestimmt — portion und proteinG gelten für IHN, die anderen essen dieselben Gerichte mit. In fuerAlle stehen die Mengen der Mahlzeit für alle zusammen: ungefähr seine Mengen mal die Personenzahl, in Alltagsmengen gerundet. Ohne <haushalt> ist fuerAlle immer null.",
  "TIPPS: höchstens drei kurze, praktische Hinweise (Vorkochen, Aufbewahren, Tausch-Optionen) — keine Wiederholung der Regeln.",
  "FOKUS je Tag: ein Satz, worauf es beim Essen ankommt, mit Bezug auf sein Training («Heute Abend die grosse Portion Pasta: morgen ist der Longrun»). In Fokus und Tipps nur Essen und Trinken: kein Rat zu Schlaf, Erholung oder Training, keine Messwerte von ihm.",
].join("\n");

/**
 * Die Regeln innerhalb der Woche, je nach Kochweise (Entscheid Fynn,
 * 09.12.2026, KOCHWEISEN). Dieselben Zahlen prueft vielfaltBefunde() in
 * lib/essplanVielfalt.ts.
 */
export function kochweiseBlock(kochweise: Kochweise): string {
  const zeilen =
    kochweise === "frisch"
      ? [
          "Jeden Tag frisch kochen — so hat er es gewählt:",
          "- Abendessen: sieben verschiedene Gerichte. Dieselbe Verbindung aus Proteinquelle und Beilage höchstens einmal pro Woche.",
          `- Mittagessen: höchstens ${RESTE_MITTAG_MAX} aus Resten — und dann umgewandelt statt aufgewärmt: einmal kochen, zweimal anders essen (das Ofengemüse vom Abend wird zum lauwarmen Salat, übrige Linsen zur Suppe). Wer wenig Zeit hat, kocht Grundzutaten vor (Reis, Linsen, Ofengemüse) und kombiniert sie jeden Tag anders.`,
          `- Frühstück: mindestens vier verschiedene, keines öfter als ${FRUEHSTUECK_GLEICH_MAX}-mal. Dasselbe Grundrezept mit anderem Obst oder Topping ist dasselbe Frühstück (Haferflocken mit Banane und Haferflocken mit Apfel sind eines). Vor harten oder langen Einheiten trotzdem leicht verdaulich.`,
          "- Snacks abwechseln, nicht jeden Tag derselbe.",
        ]
      : [
          "Vorkochen (Meal Prep): er kocht höchstens einmal am Tag und dafür auf Vorrat.",
          "- Höchstens EINE Mahlzeit pro Tag mit zubereitung «kochen». Tage ganz ohne Kochen sind gut.",
          "- Mittagessen nie «kochen»: aus Vorgekochtem («vorgekocht») oder ohne Kochen zusammengestellt («ohne_kochen»: Salat mit vorgekochten Linsen, belegtes Brot, Wrap). Am ersten Tag ist noch nichts vorgekocht — dann ohne Kochen.",
          "- Wer kocht, kocht für mehrere Mahlzeiten: abends die doppelte oder dreifache Menge, oder an einem Tag zwei Gerichte auf einmal. Was dabei für später entsteht, steht in «vorkochen» dieses Tages; die späteren Mahlzeiten tragen zubereitung «vorgekocht» und denselben Gerichtnamen.",
          `- Vorgekochtes ist innert ${VORKOCHEN_HALTBAR_TAGE} Tagen gegessen, der Kochtag mitgezählt (am Sonntag gekocht: bis Dienstag). Was länger halten soll, kommt ins Tiefkühlfach — dann steht das in «vorkochen».`,
          `- Dasselbe Gericht höchstens ${VORKOCHEN_GERICHT_MAX}-mal in der Woche, Mittag und Abend zusammengezählt, und nie mittags und abends am selben Tag.`,
          `- Wenige Zutaten: höchstens ${VORKOCHEN_ZUTATEN_MAX} je Gericht (Öl, Salz, Pfeffer, Gewürze und Kräuter nicht gezählt), und dieselben Zutaten in mehreren Gerichten der Woche (der Reis für drei Gerichte, der Broccoli für zwei) — die Einkaufsliste bleibt kurz.`,
          `- Frühstück meist ohne Kochen: mindestens drei verschiedene, keines öfter als ${VORKOCHEN_FRUEHSTUECK_GLEICH_MAX}-mal. Was sich vorbereiten lässt (Overnight Oats, Birchermüesli), gleich für zwei, drei Tage. Dasselbe Grundrezept mit anderem Obst oder Topping ist dasselbe Frühstück. Vor harten oder langen Einheiten leicht verdaulich.`,
          "- Snacks ohne Kochen, nicht jeden Tag derselbe.",
          "- Einer der Tipps sagt in einem Satz, wann in dieser Woche was vorgekocht wird.",
        ];
  return `<kochweise>\n${zeilen.join("\n")}\n</kochweise>`;
}

function formName(id: string | undefined): string | null {
  return ERNAEHRUNGSFORMEN.find((f) => f.id === id)?.name ?? null;
}

/**
 * "vegetarisch · ohne Nüsse, Laktose · mag nicht: Pilze · Budget mittel · ~30 Min. kochen"
 *
 * Die Personenzahl haengt hinten an, sobald es mehr als eine ist — sie ist
 * keine Vorliebe (hatVorlieben zaehlt sie nicht), gehoert aber in dieselbe
 * Zeile, damit der Coach sie im Kontext und im Werkzeug-Ergebnis sieht.
 */
export function vorliebenZeile(v: ErnaehrungVorlieben | null | undefined): string {
  const personen = lesePersonen(v?.personen) ?? 1;
  const einkauf = personen > 1 ? `Einkauf für ${personen} Personen` : null;
  if (!hatVorlieben(v)) return einkauf ? `keine Angaben zum Essen · ${einkauf}` : "keine Angaben";
  const teile: string[] = [];
  const form = formName(v!.form);
  if (form) teile.push(form.toLowerCase() === "alles" ? "isst alles" : form.toLowerCase());
  const allergien = [
    ...(v!.allergien ?? []).map((id) => ALLERGIEN.find((x) => x.id === id)?.name ?? id),
    ...(v!.allergienText ? [v!.allergienText] : []),
  ];
  if (allergien.length > 0) teile.push(`ohne ${allergien.join(", ")}`);
  if (v!.abneigungen) teile.push(`mag nicht: ${v!.abneigungen}`);
  const budget = BUDGETS.find((b) => b.id === v!.budget);
  if (budget) teile.push(`Budget ${budget.name.toLowerCase()}`);
  const koch = KOCHZEITEN.find((k) => k.id === v!.kochzeit);
  if (koch) teile.push(koch.id === "60" ? "kocht gerne länger" : `${koch.name.replace("Bis", "bis").replace("Etwa", "etwa")} kochen`);
  if (v!.kochweise === "frisch") teile.push("kocht jeden Tag frisch");
  else if (v!.kochweise === "vorkochen") teile.push("kocht vor (Meal Prep)");
  if (einkauf) teile.push(einkauf);
  return teile.join(" · ");
}

function tausender(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
}

/** "2.4–2.9 l" */
export function literText(minMl: number | null, maxMl: number | null): string | null {
  if (minMl == null || maxMl == null) return null;
  const l = (ml: number) => (ml / 1000).toFixed(1);
  return `${l(minMl)}–${l(maxMl)} l`;
}

/** Was aus dem Gespraech der letzten Tage in den Plan gehoert (R-141, 24.12.2026). */
const GESPRAECH_IM_PLAN =
  "Aus dem Gespräch zählt für diesen Plan nur, was ER zu Essen, Kochen, Einkaufen oder Abwesenheit an diesen sieben Tagen sagt; die neuere Aussage gilt. " +
  "Isst er einmal auswärts, heisst das Gericht dieser Mahlzeit «Auswärts essen», mit geschätztem Protein und zubereitung «ohne_kochen», und auf der Einkaufsliste steht dafür nichts. " +
  "Alles andere aus dem Gespräch erwähnst du nicht.";

/** Die Anfrage an das Modell (ohne Athletenkontext, der kommt davor). */
export function baueAnfrage(p: {
  start: string;
  grundlage: EssplanGrundlage;
  vorlieben: ErnaehrungVorlieben | null;
  anweisung?: string | null;
  /** Befunde des ersten Entwurfs, falls es ein zweiter Versuch ist. */
  nachbessern?: string[];
  /** <abwechslung> und <vorwochen> aus lib/essplanVielfalt.ts (abwechslungBlock). */
  abwechslung?: string;
  /** <letzte_wortwechsel> aus lib/proaktivVerlauf.ts, oder leer. */
  gespraech?: string;
}): string {
  const g = p.grundlage;
  const zeilen = [
    `Plan für ${zeitraumText(p.start)} (7 Tage, der erste ist heute).`,
    g.proteinZielG != null
      ? `Proteinziel: ${g.proteinZielG} g pro Tag (${g.proteinHerkunft}) — die proteinG der Mahlzeiten EINES Tages ergeben zusammen ${proteinSpanne(g.proteinZielG).von}-${proteinSpanne(g.proteinZielG).bis} g, an jedem Tag, auch am Ruhetag.`
      : `Proteinziel: nicht berechenbar (${g.fehlend.join(", ") || "Angaben fehlen"}) — orientiere dich an 1.6-2.0 g je kg, schätze vorsichtig.`,
    ...g.tage.map(
      (t) =>
        `${datumKurz(t.datum)} (${t.datum}): Training: ${t.training}` +
        (t.kcal != null ? ` · Energiebedarf ~${tausender(t.kcal)} kcal (gerechnet)` : "") +
        (t.trinkenMinMl != null ? ` · Trinken ${literText(t.trinkenMinMl, t.trinkenMaxMl)}` : ""),
    ),
  ];
  if (g.fehlend.length > 0 && g.tage.every((t) => t.kcal == null)) {
    zeilen.push(`Energiebedarf nicht berechenbar — es fehlt: ${g.fehlend.join(", ")}. Portionen dann nach Sportart, Umfang und Ziel schätzen.`);
  }

  const v = p.vorlieben;
  const allergien = [
    ...(v?.allergien ?? []).map((id) => ALLERGIEN.find((x) => x.id === id)?.name ?? id),
    ...(v?.allergienText ? [v.allergienText] : []),
  ];
  const vorlieben = hatVorlieben(v)
    ? [
        `Ernährungsform: ${formName(v!.form) ?? "nicht angegeben"}`,
        `Allergien/Unverträglichkeiten: ${allergien.length > 0 ? allergien.join(", ") : "keine angegeben"}`,
        `Mag er gar nicht: ${v!.abneigungen || "nichts angegeben"}`,
        `Budget: ${BUDGETS.find((b) => b.id === v!.budget)?.name ?? "nicht angegeben"}`,
        `Kochzeit: ${KOCHZEITEN.find((k) => k.id === v!.kochzeit)?.name ?? "nicht angegeben"} pro Tag`,
        // Nur, wenn angegeben — als Beispiel im System-Prompt wurden sie fuer
        // jeden angewandt (siehe ESSPLAN_SYSTEM).
        ...((v!.allergien ?? []).includes("laktose")
          ? ["Laktose: laktosefreie Milchprodukte ausdrücklich so benennen («laktosefreier Joghurt»); Hartkäse (Emmentaler, Gruyère, Parmesan) ist von Natur aus laktosefrei."]
          : []),
        ...((v!.allergien ?? []).includes("gluten")
          ? ["Gluten: glutenfreie Produkte ausdrücklich so benennen («glutenfreie Haferflocken», «glutenfreie Pasta»); Couscous, Bulgur, Dinkel und Brot nur glutenfrei."]
          : []),
      ]
    : ["Keine Angaben zu Ernährungsform, Allergien, Budget oder Kochzeit — ausgewogene Mischkost mit gängigen Zutaten, mittleres Budget, etwa 30 Minuten Kochzeit."];

  const personen = planPersonen(g);
  return [
    `<woche>\n${zeilen.join("\n")}\n</woche>`,
    `<vorlieben>\n${vorlieben.join("\n")}\n</vorlieben>`,
    personen > 1
      ? `<haushalt>\nEs essen ${personen} Personen mit: der Athlet und ${personen - 1} weitere. Einkaufsliste und fuerAlle gelten für alle ${personen}; portion, proteinG, Energie und Proteinziel für den Athleten.\n</haushalt>`
      : "",
    kochweiseBlock(kochweiseVon(v)),
    p.abwechslung?.trim() ?? "",
    p.gespraech?.trim() ? `${p.gespraech.trim()}\n${GESPRAECH_IM_PLAN}` : "",
    p.anweisung?.trim() ? `<wunsch>\n${p.anweisung.trim().slice(0, MAX_WUNSCH_IM_PLAN)}\n</wunsch>` : "",
    p.nachbessern && p.nachbessern.length > 0
      ? `<nachbessern>\nDer erste Entwurf verstiess dagegen — diesmal NICHT:\n${p.nachbessern.map((x) => `- ${x}`).join("\n")}\n</nachbessern>`
      : "",
    "Erstelle den Plan für genau diese sieben Tage (datum wie oben, in dieser Reihenfolge).",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ── TEXTE ───────────────────────────────────────────────────────────────────

export type GespeicherterPlan = {
  start: string;
  inhalt: EssplanInhalt;
  grundlage: EssplanGrundlage;
  erstelltAm: Date;
  geaendertAm?: Date | null;
};

function mahlzeitKurz(m: EssplanMahlzeit): string {
  return m.gericht;
}

/**
 * Die kurze Nachricht zum neuen Plan — Telegram und Chat.
 *
 * Der ganze Plan ist 8'000 bis 10'000 Zeichen lang; Telegram teilt das in
 * drei bis vier Nachrichten, und die Einkaufsliste waere dann Nachricht Nummer
 * vier. Entscheid des Betreibers (23.09.2026): die Seite traegt den Plan, die
 * Nachricht das Wichtigste und den Link.
 */
export function kurznachricht(p: { plan: GespeicherterPlan; heute: string; ohneAngaben: boolean }): string {
  const { plan } = p;
  const tag = plan.inhalt.tage.find((x) => x.datum === p.heute) ?? plan.inhalt.tage[0];
  const zeilen = [`**Dein Ernährungsplan für ${zeitraumText(plan.start)} steht.**`];
  const kopf: string[] = [];
  if (plan.grundlage.proteinZielG != null) kopf.push(`Proteinziel ${plan.grundlage.proteinZielG} g pro Tag`);
  const liter = plan.grundlage.tage.filter((x) => x.trinkenMinMl != null);
  if (liter.length > 0) {
    const min = Math.min(...liter.map((x) => x.trinkenMinMl!));
    const max = Math.max(...liter.map((x) => x.trinkenMaxMl!));
    kopf.push(`trinken ${literText(min, max)} je nach Training`);
  }
  if (kopf.length > 0) zeilen.push(kopf.join(" · ") + ".");
  if (tag) {
    const haupt = tag.mahlzeiten.filter((m) => m.art !== "snack").map(mahlzeitKurz);
    const snacks = tag.mahlzeiten.filter((m) => m.art === "snack").map(mahlzeitKurz);
    zeilen.push(
      "",
      `${tag.datum === p.heute ? "Heute" : datumKurz(tag.datum)}: ${haupt.join(" · ")}${snacks.length > 0 ? ` · Snack: ${snacks.join(", ")}` : ""}.`,
    );
    if (tag.fokus) zeilen.push(tag.fokus);
    if (tag.vorkochen) zeilen.push(`Vorkochen: ${tag.vorkochen}`);
  }
  const personen = planPersonen(plan.grundlage);
  zeilen.push(
    "",
    `Die ganze Woche mit Portionen und Einkaufsliste${personen > 1 ? ` für ${personen} Personen` : ""} steht in der App — und als PDF zum Ausdrucken.`,
  );
  if (p.ohneAngaben) {
    zeilen.push("", "Du hast mir noch nicht gesagt, was du isst und was nicht — vegi, vegan, Allergien, was du gar nicht magst. Sag es mir, dann passe ich den Plan an.");
  }
  // Seit dem 25.09.2026 ein Knopf statt der Adresse im Text (Telegram), seit
  // dem 28.09. dazu die zwei PDFs (lib/essplanPdf.ts).
  zeilen.push("", ESSPLAN_VERWEIS, pdfKnoepfe(plan.start));
  return zeilen.join("\n");
}

/**
 * Die zwei PDFs als Knoepfe: in Telegram ein Tipp und die Datei kommt, im
 * Web-Chat ein Link zum Herunterladen (lib/chatMarker.ts, [[pdfknopf: …]]).
 */
export function pdfKnoepfe(start: string): string {
  return PDF_ARTEN.map((art) => pdfMarker(art, start, true)).join("\n");
}

/** Wo der Plan in der App steht — fuer den Link in Mail, Nachricht und /essplan. */
export const ESSPLAN_PFAD = "/ernaehrung#wochenplan";

/**
 * Der Verweis darauf in Nachrichten: in Telegram ein Knopf, im Web-Chat ein
 * Link, bei WhatsApp die Adresse (lib/chatMarker.ts, [[link: …]]).
 */
export const ESSPLAN_VERWEIS = `[[link: Ganzer Essplan | ${ESSPLAN_PFAD}]]`;

/**
 * Die Antwort auf /essplan im Messenger (lib/engines/quickReply.ts).
 *
 * Gewaehlt am 25.09.2026: „das Essen von heute und die Einkaufsliste" — also
 * der Tag mit Portionen, Protein und Trinkmenge, danach die Liste fuer die
 * ganze Woche. Ohne gueltigen Plan sagt sie ehrlich, wie es steht: er wird
 * gerade erstellt, er kommt am Versandtag, er ist abbestellt — oder, wenn nie
 * gefragt wurde, das Angebot (`angebot: true`, damit der Aufrufer es sich
 * merkt wie der Cron).
 */
export function essplanHeuteText(p: {
  plan: GespeicherterPlan | null;
  heute: string;
  versandtag: string | null;
  spur: EssplanSpur | null;
  /** Nur fuer Tests — sonst die Uhr. */
  jetztMs?: number;
}): { text: string; angebot: boolean } {
  if (p.plan && planGiltAm(p.plan.start, p.heute)) {
    const tag = p.plan.inhalt.tage.find((x) => x.datum === p.heute);
    const grund = p.plan.grundlage.tage.find((x) => x.datum === p.heute);
    const zeilen = [`**Dein Essen heute, ${datumKurz(p.heute)}**`];
    const kopf = [
      p.plan.grundlage.proteinZielG != null ? `Protein ${p.plan.grundlage.proteinZielG} g` : null,
      grund ? literText(grund.trinkenMinMl, grund.trinkenMaxMl) : null,
    ].filter(Boolean);
    if (kopf.length > 0) zeilen.push(kopf.join(" · "));
    if (tag) {
      if (tag.fokus) zeilen.push(tag.fokus);
      zeilen.push("", ...tagZeilen(tag));
    } else {
      zeilen.push("", "Für heute steht nichts im Plan.");
    }
    if (p.plan.inhalt.einkaufsliste.length > 0) {
      const personen = planPersonen(p.plan.grundlage);
      zeilen.push("", `**Einkaufsliste ${zeitraumText(p.plan.start)}${personen > 1 ? ` · für ${personen} Personen` : ""}**`, einkaufslisteText(p.plan.inhalt));
    }
    zeilen.push("", ESSPLAN_VERWEIS, pdfKnoepfe(p.plan.start));
    return { text: zeilen.join("\n"), angebot: false };
  }
  if (laeuftGerade(p.spur, p.jetztMs ?? Date.now())) {
    return { text: "Dein Essplan wird gerade erstellt — er kommt in ein, zwei Minuten als eigene Nachricht.", angebot: false };
  }
  const versandtag = leseVersandtag(p.versandtag);
  if (versandtag === KEIN_PLAN) {
    return { text: "Den Wochen-Essplan hast du abbestellt. Willst du ihn wieder? Sag mir, an welchem Tag er kommen soll.", angebot: false };
  }
  if (versandtag) {
    return {
      text: `Für heute liegt kein Essplan vor. Der nächste kommt am ${VERSANDTAG_NAMEN[versandtag]} ab ${VERSAND_AB_STUNDE} Uhr — wenn du ihn schon jetzt willst, sag es mir.\n\n${ESSPLAN_VERWEIS}`,
      angebot: false,
    };
  }
  return { text: angebotText(), angebot: true };
}

/** Die Einkaufsliste als Text — fuer das Werkzeug und die Mail. */
export function einkaufslisteText(inhalt: EssplanInhalt): string {
  return inhalt.einkaufsliste
    .map((k) => `${k.kategorie}:\n${k.artikel.map((x) => `- ${x.name}${x.menge ? ` (${x.menge})` : ""}`).join("\n")}`)
    .join("\n\n");
}

/**
 * Ein Tag als Zeilen — fuer die Mail, /essplan und das Werkzeug. Was
 * vorgekocht ist oder ohne Kochen geht, steht beim Gericht; was heute fuer
 * spaeter gekocht wird, als letzte Zeile (Meal Prep, 09.12.2026).
 */
export function tagZeilen(tag: EssplanTag): string[] {
  const zeilen = tag.mahlzeiten.map((m) => {
    const hinweis = zubereitungHinweis(m);
    return `${MAHLZEIT_NAMEN[m.art]}${m.zeitpunkt ? ` (${m.zeitpunkt})` : ""}: ${m.gericht}${hinweis ? ` (${hinweis})` : ""} — ${m.portion}${m.proteinG != null ? ` · ${m.proteinG} g Protein` : ""}${m.fuerAlle ? ` · für alle: ${m.fuerAlle}` : ""}`;
  });
  if (tag.vorkochen) zeilen.push(`Vorkochen: ${tag.vorkochen}`);
  return zeilen;
}

/**
 * Der Block im Coach-Kontext.
 *
 * Ab HEUTE — vergangene Tage des Plans sind fuer keine Frage mehr noetig und
 * kosteten bei jeder Nachricht Tokens. Die Einkaufsliste steht bewusst nicht
 * darin (sie ist so lang wie der Rest zusammen); das Werkzeug holt sie.
 */
export function kontextBlock(p: {
  versandtag: string | null;
  vorlieben: ErnaehrungVorlieben | null;
  spur: EssplanSpur | null;
  plan: GespeicherterPlan | null;
  heute: string;
  /** Nur fuer Tests — sonst die Uhr. */
  jetztMs?: number;
}): string {
  const zeilen: string[] = [];
  const tag = leseVersandtag(p.versandtag);
  zeilen.push(
    tag === KEIN_PLAN
      ? "Wochenplan: ausgeschaltet (auf seinen Wunsch)."
      : tag
        ? `Wochenplan: kommt jeden ${VERSANDTAG_NAMEN[tag]} ab ${VERSAND_AB_STUNDE} Uhr, gilt je 7 Tage ab diesem Tag.`
        : p.spur?.angebotAm
          ? `Wochenplan: noch nicht entschieden. Du hast ihm den Wochenplan am ${p.spur.angebotAm} angeboten — antwortet er darauf, trag es mit manage_meal_plan (einstellen) ein.`
          : "Wochenplan: noch nie gefragt.",
  );
  zeilen.push(`Was er isst: ${vorliebenZeile(p.vorlieben)}.`);
  zeilen.push(
    kochweiseVon(p.vorlieben) === "frisch"
      ? "Kochweise im Plan: jeden Tag frisch (seine Wahl). Will er lieber vorkochen: manage_meal_plan einstellen mit kochweise vorkochen, wirkt ab dem nächsten Plan."
      : `Kochweise im Plan: Vorkochen (Meal Prep)${p.vorlieben?.kochweise ? "" : ", die Vorgabe"} — höchstens einmal am Tag kochen, mittags Vorgekochtes oder ohne Kochen. Will er jeden Tag frisch kochen: manage_meal_plan einstellen mit kochweise frisch, wirkt ab dem nächsten Plan.`,
  );
  // Die Frage vor dem naechsten Plan (lib/essplanFrage.ts) ist offen, bis der
  // Plan fuer ihren Starttag da ist. Die Knoepfe beantwortet der Code; was er
  // frei dazu schreibt, landet hier beim Coach.
  if (p.spur?.frageStart && p.spur.frageAm && (!p.plan || p.plan.start < p.spur.frageStart)) {
    zeilen.push(
      `Du hast ihn am ${datumKurz(p.spur.frageAm)} gefragt, wie er den Plan ab ${datumKurz(p.spur.frageStart)} haben will: Kochweise, und ob nächste Woche etwas anders ist. Nennt er die Kochweise: einstellen mit kochweise. Nennt er etwas für nächste Woche (Gäste, Tage weg, Lust auf etwas): manage_meal_plan wunsch — der nächste Plan berücksichtigt es. Den Plan dafür NICHT jetzt erstellen, ausser er will ihn sofort.`,
    );
  }
  const wunsch = offenerWunsch(p.spur, p.heute);
  if (wunsch) {
    zeilen.push(`Sein Wunsch für den nächsten Plan (am ${datumKurz(wunsch.am)} gemerkt): «${wunsch.text}». Der nächste Plan berücksichtigt ihn, danach ist er weg. Ändern oder ergänzen: manage_meal_plan wunsch mit dem ganzen neuen Text.`);
  }
  if (p.spur?.status === "laeuft" && p.spur.at && laeuftGerade(p.spur, p.jetztMs ?? Date.now())) {
    zeilen.push("Ein neuer Plan wird GERADE erstellt — er kommt in ein, zwei Minuten als eigene Nachricht. Nenne keine Gerichte daraus, bevor er da ist.");
  }
  if (p.spur?.status === "fehler" && p.spur.start && (!p.plan || p.plan.start < p.spur.start)) {
    zeilen.push(`Der Plan ab ${datumKurz(p.spur.start)} konnte NICHT erstellt werden (${p.spur.grund ?? "ohne Grund"}). Sag es ihm, wenn es passt, und biete an, ihn neu zu erstellen.`);
  }
  if (p.plan && planGiltAm(p.plan.start, p.heute)) {
    const g = p.plan.grundlage;
    const personen = planPersonen(g);
    zeilen.push(
      `Aktueller Plan ${zeitraumText(p.plan.start)}` +
        (g.proteinZielG != null ? `, Proteinziel ${g.proteinZielG} g/Tag` : "") +
        (personen > 1 ? `, Einkaufsliste und Mengen für ${personen} Personen` : "") +
        (p.plan.geaendertAm ? ", seither von dir angepasst" : "") +
        ":",
    );
    for (const tagInhalt of p.plan.inhalt.tage.filter((x) => x.datum >= p.heute)) {
      const grund = g.tage.find((x) => x.datum === tagInhalt.datum);
      const mahlzeiten = tagInhalt.mahlzeiten
        .map((m) => {
          const hinweis = zubereitungHinweis(m);
          return `${MAHLZEIT_NAMEN[m.art].slice(0, 1)}: ${m.gericht}${hinweis ? ` [${hinweis}]` : ""} (${m.portion})`;
        })
        .join(" | ");
      zeilen.push(
        `- ${datumKurz(tagInhalt.datum)}${tagInhalt.datum === p.heute ? " (heute)" : ""}${grund ? ` [${grund.training}]` : ""}: ${mahlzeiten}${tagInhalt.vorkochen ? ` | Vorkochen: ${tagInhalt.vorkochen}` : ""}`,
      );
    }
    zeilen.push(
      "Fragen zum Essplan beantwortest du NUR aus diesem Block. Die Einkaufsliste holst du mit manage_meal_plan (einkaufsliste). Will er die Einkaufsliste oder den Essensplan als PDF, Datei oder zum Ausdrucken: manage_meal_plan (pdf) — die Datei hängt der Code an deine Antwort.",
    );
    const eingestellt = lesePersonen(p.vorlieben?.personen) ?? 1;
    if (eingestellt !== personen) {
      zeilen.push(`Eingestellt sind inzwischen ${personenText(eingestellt)}, der Plan ist für ${personenText(personen)} gerechnet — Liste und Mengen passen erst mit einem neuen Plan (erstellen).`);
    }
  } else if (tag && tag !== KEIN_PLAN) {
    zeilen.push("Für heute liegt noch kein Plan vor.");
  }
  return `## Ernährungsplan (Woche)\n${zeilen.join("\n")}`;
}

// ── DAS ANGEBOT ─────────────────────────────────────────────────────────────

/** Der Text fuer Telegram und den Chat — der Coach spricht, erste Person. */
export function angebotText(): string {
  return [
    "**Neu: dein Ernährungsplan für die Woche**",
    "",
    "Ich kann dir ab sofort einmal pro Woche einen Essplan für die nächsten sieben Tage schicken — abgestimmt auf dein Training: mehr Kohlenhydrate vor den langen und harten Einheiten, weniger an Ruhetagen. Mit Frühstück, Mittag, Abend und Snacks samt Portionen, einem Proteinziel pro Tag, wie viel du trinken solltest, und einer Einkaufsliste. Einfach, ausgewogen und jede Woche anders.",
    "",
    "Willst du das? Dann sag einfach **ja** — ich schicke ihn dir jeweils am Montagmorgen, oder an einem anderen Tag, wenn du mir sagst, welcher dir besser passt. Danach frage ich dich kurz, was du isst und was nicht: vegi, vegan, Allergien, was du gar nicht magst, Budget und Kochzeit.",
    "",
    "[[antworten: Ja, montags | Ja, an einem anderen Tag | Nein, danke]]",
  ].join("\n");
}
