// Harte Tage und ihr Abstand: Abstand geht vor Anzahl.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Der Wochenvertrag (lib/wochenvertrag.ts) zaehlt seit dem 11.11.2026, wie viele
// Qualitaetsreize eine Kalenderwoche traegt, und eine vereinbarte Zahl, die
// fehlt, loest einen zweiten Planungsversuch aus. Was er nicht kannte, war der
// ABSTAND. Stand gegen Wochenende erst ein Reiz im Plan, legte das Modell den
// zweiten auf den einzigen Tag, der noch frei war — den Tag nach dem ersten —
// und strich dafuer die lange Einheit. Die Zahl stimmte, die Woche war falsch.
// Dazu zaehlte ein fester Termin einer intensiven Nebensportart (ein Match, ein
// Fahrtag) gar nicht als harter Tag: ein Reiz am Vortag galt als "frei daneben".
//
// Die Regel aus den Trainingsgrundlagen (Abstand geht vor Anzahl; die
// Nebensportart zaehlt mit):
//
//   - Zwischen zwei harten Tagen liegen mindestens 48 Stunden, ab 45 Jahren 72.
//   - Gezaehlt wird ueber die Wochengrenze und mit ALLEM, was hart ist: Schwelle
//     und HIT, Wettkampf, MX-Fahrtag, der feste Termin einer intensiven
//     Nebensportart — geplant oder gestern aufgezeichnet.
//   - Geht ein Reiz in der laufenden Woche nicht mehr mit Abstand hinein,
//     VERFAELLT er. Er wandert nie auf den Folgetag eines harten Tages.
//
// ── WAS HIER STEHT ──────────────────────────────────────────────────────────
// Reine Rechnung, ohne Datenbank: welche Tage hart sind (harteTage), welche
// Paare zu dicht liegen (abstandsVerstoesse), wo in einer Woche noch ein Reiz
// Platz hat (reizPlaetze) — und der letzte Schritt, wenn das Modell es nach
// einem zweiten Versuch nicht geloest hat (erzwingeAbstand): die veraenderbare
// harte Einheit kommt auf einen anderen Tag derselben Woche (lib/reizVerlegen.ts).
// Gibt es keinen, wird sie eine lockere, und der Reiz verfaellt. Ein Plan mit zwei
// harten Tagen in Folge geht nicht hinaus.
//
// Was sich NICHT aendert: der Coach entscheidet, WELCHE Reize die Woche traegt
// und wo sie liegen. Der Code zieht die Grenze, innerhalb derer er das tut.
//
// Nicht geprueft wird, was der Athlet selbst so hat: zwei feste Termine in
// Folge (Vereinstraining, ein Rennwochenende, zwei Fahrtage) sind seine
// Struktur, kein Planungsfehler. Ebenso die Blockwoche (dort stehen harte Tage
// absichtlich dicht), ein Trainingslager und die MX-Rennserie. Und der eine
// Fahrtag, der mit Absicht auf einen harten Tag folgt: Technik unter Ermuedung
// (lib/rennserie.ts istMx10), die dosierte Ausnahme der Frische-Hierarchie.

import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { planDosis } from "./reiz";
import { istFahrtagTitel, istMx10 } from "./rennserie";
import { sportFamilie } from "./sportFamilie";
import { shiftIsoDate, weekdayShortZurich } from "./time";

/** 48 Stunden zwischen zwei harten Tagen, in Kalendertagen. Ab 45 gilt HARTE_TAGE_ABSTAND_TAGE (lib/masters.ts). */
export const ABSTAND_TAGE = 2;

/**
 * Sportarten, deren FESTER TERMIN als harter Tag zaehlt, ohne dass es jemand
 * dazusagt: ein Fussballtraining oder Match und ein MX-Fahrtag. Alles andere
 * (Lauftreff, Schwimmtraining, eine gemeinsame Ausfahrt) ist erst hart, wenn
 * der Skelett-Eintrag es sagt (`hart`).
 */
export const HARTE_NEBENSPORT: ReadonlySet<string> = new Set(["fussball", "mx"]);

export type HartZeile = {
  date: string;
  title: string;
  detail?: string | null;
  sessionTyp?: string | null;
  /** Arbeitszeit im Zielband (planned_workouts.arbeit_min) — unter der Mindestdosis ist es kein harter Tag. */
  arbeitMin?: number | null;
  slot?: string | null;
  pinned?: boolean | null;
  /** planned_workouts.outcome — "ausgefallen" ist kein harter Tag. */
  outcome?: string | null;
  /** Eine Zeile, die der Aufrufer nicht aendern darf (vereinbart, Verabredung, ausserhalb seiner Tage). */
  fest?: boolean;
};

export type AbstandKontext = {
  /** Der Ortstag des Aufrufers: davor liegt, was geschehen ist. */
  heute: string;
  /** Mindestabstand in Kalendertagen (2 = 48 h, ab 45 Jahren 3 = 72 h). */
  mindestTage: number;
  /** Liegt der Tag in einer Blockwoche? Dort stehen harte Tage absichtlich dicht. */
  blockwocheAm?: (datum: string) => boolean;
  /** Der Abstand INNERHALB einer Blockwoche; null = dort wird nicht geprueft. */
  blockMindestTage?: number | null;
  /** Trainingslager, MX-Rennserie: eine eigene Struktur, keine Pruefung. */
  ausgenommenAm?: (datum: string) => boolean;
  /** Die Wettkampftage (aus `races` — sie stehen nicht als Planzeile da). */
  renntage?: ReadonlySet<string>;
  /** Darunter die Pflichttermine von Dritten (lib/pflichttermin.ts) — nur fuer die Benennung im Befund. */
  pflichttage?: ReadonlySet<string>;
  /** Traegt dieser Tag laut Wochenskelett einen festen Termin, der als hart zaehlt? */
  harterFixTag?: (datum: string) => boolean;
  /** Tage VOR heute mit einer aufgezeichneten harten Einheit (Nebensportart, Fahrtag). */
  aufgezeichnetHart?: ReadonlySet<string>;
};

export type HarterTag = {
  datum: string;
  /** Der Tag ist hart, ohne dass die Planung etwas daran aendern koennte (Termin, Wettkampf, Fahrtag, Vergangenes). */
  gegeben: boolean;
  /** Warum er gegeben ist — fuer den Auftrag ans Modell. */
  grund: string | null;
  /** Harte Einheiten des Plans, die der Aufrufer aendern darf. */
  reize: HartZeile[];
  /** Harte Einheiten des Plans, die feststehen (vereinbart oder vergangen). */
  festeReize: HartZeile[];
  /** Ein Fahrtag, der ABSICHTLICH auf einen harten Tag folgt (Technik unter Ermuedung): das Paar davor ist kein Verstoss. */
  nachHartGeplant: boolean;
};

const tageZwischen = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/**
 * Ist diese Planzeile eine harte Einheit der Planung (Schwelle, HIT)?
 *
 * Unter der Mindestdosis nicht: ein paar Steigerungen am Tag vor dem Wettkampf
 * oder das "kurz Antippen" in der Entlastungswoche sind als hart getippt und
 * faerben den Tag nur (lib/reiz.ts, dieselbe Regel wie im Wochenvertrag). Sie
 * als harten Tag zu zaehlen hiesse, die Aktivierung vor dem Rennen zu streichen.
 * Ohne Angabe der Arbeitszeit (Altbestand) gilt die Einheit als hart.
 */
const istReiz = (z: HartZeile) => QUALITAET_SESSION_TYPEN.has(z.sessionTyp ?? "") && planDosis(z)?.dosis !== "darunter";

/**
 * Die harten Tage aus Plan, Wettkaempfen, Skelett und Aufzeichnung.
 *
 * Ein Tag kann beides sein: gegeben (das Match am Abend) UND Traeger eines
 * Reizes (die Intervalle am Morgen). Zwei Einheiten am SELBEN Tag sind kein
 * Abstandsproblem — gezaehlt werden Tage.
 */
export function harteTage(zeilen: readonly HartZeile[], k: AbstandKontext): Map<string, HarterTag> {
  const tage = new Map<string, HarterTag>();
  const tag = (datum: string): HarterTag => {
    let t = tage.get(datum);
    if (!t) {
      t = { datum, gegeben: false, grund: null, reize: [], festeReize: [], nachHartGeplant: false };
      tage.set(datum, t);
    }
    return t;
  };
  const gegeben = (datum: string, grund: string) => {
    const t = tag(datum);
    t.gegeben = true;
    t.grund ??= grund;
  };

  for (const z of zeilen) {
    if (z.sessionTyp === "ruhe" || z.outcome === "ausgefallen") continue;
    if (z.sessionTyp === "wettkampf") {
      gegeben(z.date, "Wettkampf");
    } else if (istFahrtagTitel(z.title)) {
      gegeben(z.date, "Fahrtag");
      if (istMx10(z)) tag(z.date).nachHartGeplant = true;
    } else if (z.sessionTyp === "fix" && (k.harterFixTag?.(z.date) === true || HARTE_NEBENSPORT.has(sportFamilie(z.title) ?? ""))) {
      gegeben(z.date, z.title);
    } else if (istReiz(z)) {
      const t = tag(z.date);
      if (z.date < k.heute || z.pinned === true || z.fest === true) t.festeReize.push(z);
      else t.reize.push(z);
    }
  }
  for (const d of k.renntage ?? []) gegeben(d, k.pflichttage?.has(d) ? "Pflichttermin" : "Wettkampf");
  for (const d of k.aufgezeichnetHart ?? []) if (d < k.heute) gegeben(d, "aufgezeichnet");
  // DER HARTE FESTE TERMIN DES SKELETTS ZAEHLT, WIE AUCH IMMER SEINE ZEILE GETIPPT IST.
  // Die Normalisierung laesst die Zeile des Modells stehen, wenn sie den Termin abdeckt
  // (lib/planNormalize.ts) — mit dem Typ, den das Modell gewaehlt hat. Und im Auftrag an
  // die Planung steht der Termin noch gar nicht als Zeile da. Deshalb zaehlt der Wochentag
  // des Skeletts, zwischen dem ersten und dem letzten Tag der Zeilen. Zwei Ausnahmen:
  // ein Datum, an dem er ausfaellt, kennt der Kontext schon; und steht am Tag nur ein
  // Ruhetag, ist der Termin fuer dieses Datum abgesagt ("Ruhetag — Training abgesagt").
  if (k.harterFixTag && zeilen.length > 0) {
    const daten = zeilen.map((z) => z.date).sort();
    for (let d = daten[0]; d <= daten[daten.length - 1]; d = shiftIsoDate(d, 1)) {
      if (!k.harterFixTag(d)) continue;
      const amTag = zeilen.filter((z) => z.date === d);
      if (amTag.length > 0 && amTag.every((z) => z.sessionTyp === "ruhe" || z.outcome === "ausgefallen")) continue;
      gegeben(d, "fester Termin");
    }
  }
  return tage;
}

export type AbstandsVerstoss = {
  /** Der fruehere und der spaetere der beiden harten Tage. */
  vor: string;
  nach: string;
  abstandTage: number;
  mindestTage: number;
  /** Der Tag, dessen harte Einheit weichen kann — null, wenn beide Seiten feststehen. */
  ziel: string | null;
  /** Kann die Planung (oder ein zweiter Versuch) es beheben? */
  behebbar: boolean;
  /** Der Befund fuer das Modell. */
  text: string;
  /** Derselbe Befund in den Worten des Athleten — nur, wenn er selbst entscheiden muss (beide Seiten fest). */
  athletenText: string | null;
};

/**
 * Paare harter Tage, die zu dicht liegen. Nur Paare, an denen die PLANUNG
 * beteiligt ist: stehen auf beiden Seiten ein fester Termin, ein Wettkampf, ein
 * Fahrtag oder eine aufgezeichnete harte Einheit, ist das die Struktur des Athleten.
 */
export function abstandsVerstoesse(zeilen: readonly HartZeile[], k: AbstandKontext): AbstandsVerstoss[] {
  const tage = harteTage(zeilen, k);
  const daten = [...tage.keys()].sort();
  const out: AbstandsVerstoss[] = [];
  for (let i = 1; i < daten.length; i++) {
    const vor = daten[i - 1];
    const nach = daten[i];
    if (nach < k.heute) continue;
    if (k.ausgenommenAm?.(vor) === true || k.ausgenommenAm?.(nach) === true) continue;
    let mindestTage = k.mindestTage;
    if (k.blockwocheAm?.(vor) === true && k.blockwocheAm?.(nach) === true) {
      if (k.blockMindestTage == null) continue;
      mindestTage = k.blockMindestTage;
    }
    const abstandTage = tageZwischen(vor, nach);
    if (abstandTage >= mindestTage) continue;
    const tv = tage.get(vor)!;
    const tn = tage.get(nach)!;
    // Sind BEIDE Tage ohnehin hart (Termin, Wettkampf, Fahrtag, Aufgezeichnetes), ist das
    // die Struktur des Athleten — auch wenn die Planung an einem davon zusaetzlich einen
    // Reiz traegt: ohne ihn bliebe der Tag genauso hart.
    if (tv.gegeben && tn.gegeben) continue;
    // Technik unter Ermuedung: dieser Fahrtag SOLL auf den harten Tag folgen. Fuer den
    // Tag DANACH zaehlt er wie jeder Fahrtag.
    if (tn.nachHartGeplant) continue;
    // Weichen kann nur ein Tag, der ALLEIN durch veraenderbare Einheiten hart ist. An
    // einem Termintag oder neben einer vereinbarten harten Einheit aendert das Streichen
    // nichts: die Intervalle am Morgen eines Matchtags blieben sonst auf der Strecke,
    // und der Tag waere weiter hart. Es weicht der spaetere Tag; steht er fest, der
    // fruehere — sofern er noch vor uns liegt.
    const weichbar = (t: HarterTag) => !t.gegeben && t.festeReize.length === 0 && t.reize.length > 0;
    const ziel = weichbar(tn) ? nach : vor >= k.heute && weichbar(tv) ? vor : null;
    const stunden = mindestTage * 24;
    const vergangen = vor < k.heute;
    const was = (t: HarterTag) => (t.gegeben ? t.grund : null) ?? (t.reize[0] ?? t.festeReize[0])?.title ?? "harter Tag";
    out.push({
      vor,
      nach,
      abstandTage,
      mindestTage,
      ziel,
      behebbar: ziel != null,
      text:
        `${kurz(nach)} ("${was(tn)}") liegt ${abstandTage * 24} h nach dem harten Tag ${kurz(vor)} ("${was(tv)}") — zwischen zwei harten Tagen liegen mindestens ${stunden} h, ` +
        `gezaehlt mit Wettkampf, Fahrtag und dem festen Termin einer intensiven Nebensportart. ` +
        (ziel
          ? `Leg die harte Einheit vom ${kurz(ziel)} auf einen Tag derselben Woche mit Abstand. Nur wenn es keinen gibt: Mach aus der harten Einheit am ${kurz(ziel)} eine lockere. Dann VERFAELLT der Reiz: er wird nicht nachgeholt, und die lange Einheit der Woche bleibt.`
          : vergangen
            ? `Der ${kurz(nach)} steht fest (vereinbart oder Termin), der ${kurz(vor)} ist geschehen — aendere nichts, sag es dem Athleten.`
            : `Beide Tage stehen fest (vereinbart oder Termin) — aendere sie nicht, sag es dem Athleten.`),
      athletenText: ziel
        ? null
        : vergangen
          ? `Am ${kurz(nach)} steht ein harter Tag nur ${abstandTage * 24} Stunden nach dem harten Tag vom ${kurz(vor)}, und er steht fest (abgemacht oder ein fester Termin). Besser wären mindestens ${stunden} Stunden dazwischen: sag dem Coach im Chat, wenn du ihn verschieben oder locker machen willst.`
          : `Am ${kurz(nach)} steht ein harter Tag nur ${abstandTage * 24} Stunden nach dem harten Tag vom ${kurz(vor)}, und beide stehen fest (abgemacht oder ein fester Termin). Besser wären mindestens ${stunden} Stunden dazwischen: sag dem Coach im Chat, wenn du einen der beiden verschieben oder locker machen willst.`,
    });
  }
  return out;
}

/** Darf diese Zeile vom Abstands-Netz angefasst werden? */
const veraenderbarerReiz = (z: HartZeile, heute: string) => istReiz(z) && z.date >= heute && z.pinned !== true && z.fest !== true && z.outcome !== "ausgefallen";

/** Was `verlege` zurueckgibt: die Zeilen danach, der neue Tag, der Titel (lib/reizVerlegen.ts). */
type VerlegtAuf<T> = { zeilen: T[]; auf: string; vorher: string };
/** Ein Schritt der Sicherung, in der Reihenfolge, in der sie ihn ging: nur so laesst er sich nachspielen. */
export type AbstandsSchritt<V> = { art: "verlegt"; datum: string; vorher: string; weg: V } | { art: "locker"; datum: string; vorher: string };

/**
 * Die letzte Sicherung, solange ein behebbarer Verstoss da ist: zuerst kommt eine der beiden harten
 * Einheiten auf einen anderen Tag (`verlege`), sonst wird die am Zieltag durch `ersatz` ersetzt (eine
 * lockere Einheit). Schritt fuer Schritt und jedes Mal neu gerechnet: von drei harten Tagen in Folge
 * weicht nur der mittlere, danach liegen die aeusseren weit genug auseinander.
 */
export function erzwingeAbstand<T extends HartZeile, V extends VerlegtAuf<T> = VerlegtAuf<T>>(
  zeilen: readonly T[],
  k: AbstandKontext,
  ersatz: (z: T, v: AbstandsVerstoss) => T,
  /** Zeilen VOR dem Plan (die vergangenen Tage): sie zaehlen fuer den Abstand, geaendert wird nur `zeilen`. */
  davor: readonly HartZeile[] = [],
  verlege?: (zeilen: readonly T[], datum: string, behoben: (neu: readonly T[]) => boolean) => V | null,
): { zeilen: T[]; geaendert: { datum: string; vorher: string }[]; schritte: AbstandsSchritt<V>[] } {
  let aktuell = [...zeilen];
  const schritte: AbstandsSchritt<V>[] = [];
  const fest = davor.map((z) => ({ ...z, fest: true }));
  const verstoesse = (zs: readonly T[]) => abstandsVerstoesse([...fest, ...zs], k);
  // Jeder Tausch senkt die Zahl der Verstoesse, jeder Ersatz die Zahl der harten Einheiten.
  for (let runde = 0; runde <= 2 * zeilen.length; runde++) {
    const alle = verstoesse(aktuell);
    const v = alle.find((x) => x.behebbar);
    if (!v || !v.ziel) break;
    // Beide Seiten des Paars, die spaetere zuerst: hat sie keinen anderen Tag, dann vielleicht die fruehere.
    let weg: V | null = null;
    for (const datum of [v.ziel, v.ziel === v.nach ? v.vor : v.nach]) {
      weg = verlege?.(aktuell, datum, (neu) => verstoesse(neu).length < alle.length) ?? null;
      if (!weg) continue;
      schritte.push({ art: "verlegt", datum, vorher: weg.vorher, weg });
      break;
    }
    if (weg) {
      aktuell = weg.zeilen;
      continue;
    }
    let getroffen = false;
    aktuell = aktuell.map((z) => {
      if (z.date !== v.ziel || !veraenderbarerReiz(z, k.heute)) return z;
      getroffen = true;
      schritte.push({ art: "locker", datum: z.date, vorher: z.title });
      return ersatz(z, v);
    });
    // Ohne Treffer liefe die Schleife ins Leere — und ebenso, wenn der Ersatz die
    // Einheit nicht entschaerft hat (er muss den Typ aendern): dann steht derselbe
    // Verstoss wieder da.
    if (!getroffen) break;
    if (aktuell.some((z) => z.date === v.ziel && veraenderbarerReiz(z, k.heute))) break;
  }
  return { zeilen: aktuell, geaendert: schritte.flatMap((s) => (s.art === "locker" ? [{ datum: s.datum, vorher: s.vorher }] : [])), schritte };
}

/**
 * Die Tage einer Woche, an denen ein weiterer Reiz mit Abstand Platz haette.
 *
 * Daran haengt, ob eine fehlende Wochenzahl ueberhaupt ein Befund ist: gibt es
 * keinen Platz mehr, verfaellt der Reiz — die Woche ist dann nicht "zu leer",
 * sondern voll, soweit der Abstand es zulaesst.
 *
 * Ein Platz ist ein Tag ab heute, der selbst nicht hart ist, zu jedem harten
 * Tag davor und danach den Abstand haelt und dessen Zeilen die Planung aendern
 * darf (kein fester Termin, nichts Vereinbartes, kein Wettkampf).
 */
export function reizPlaetze(
  zeilen: readonly HartZeile[],
  k: AbstandKontext,
  montag: string,
  sonntag: string,
  /** Tage, die aus anderem Grund keinen Reiz aufnehmen (Ruhetag des Skeletts, "keine harte Einheit", Termin). */
  gesperrt?: (datum: string) => boolean,
): string[] {
  const hart = [...harteTage(zeilen, k).keys()];
  const plaetze: string[] = [];
  for (let d = montag > k.heute ? montag : k.heute; d <= sonntag; d = shiftIsoDate(d, 1)) {
    if (gesperrt?.(d) === true || k.ausgenommenAm?.(d) === true) continue;
    if (hart.includes(d)) continue;
    // In der Blockwoche stehen harte Tage absichtlich dicht: dort sperrt ein harter
    // Nachbar derselben Blockwoche den Platz nicht (ausser im reduzierten Block).
    const noetig = (h: string) => (k.blockwocheAm?.(h) === true && k.blockwocheAm?.(d) === true ? (k.blockMindestTage ?? 0) : k.mindestTage);
    if (hart.some((h) => Math.abs(tageZwischen(h, d)) < noetig(h))) continue;
    const amTag = zeilen.filter((z) => z.date === d && z.outcome !== "ausgefallen");
    if (amTag.some((z) => z.pinned === true || z.fest === true || z.sessionTyp === "fix" || z.sessionTyp === "wettkampf")) continue;
    plaetze.push(d);
  }
  return plaetze;
}

/**
 * Der Auftrag fuer den Neuaufbau, ans Ende des Kontexts (wie wochenvertragAuftrag):
 * die Regel, und die harten Tage, die schon feststehen — damit das Modell sie
 * mitzaehlt, bevor es einen Reiz daneben legt.
 */
export function abstandAuftrag(zeilen: readonly HartZeile[], k: AbstandKontext, von: string, bis: string): string {
  const stunden = k.mindestTage * 24;
  const tage = harteTage(zeilen, k);
  // Die festen Termine des Skeletts stehen noch nicht als Zeile da (die Normalisierung
  // setzt sie erst nach dem Vorschlag) — sie zaehlen trotzdem.
  for (let d = shiftIsoDate(von, -k.mindestTage); d <= shiftIsoDate(bis, k.mindestTage); d = shiftIsoDate(d, 1)) {
    if (k.harterFixTag?.(d) === true && !tage.has(d)) tage.set(d, { datum: d, gegeben: true, grund: "fester Termin", reize: [], festeReize: [], nachHartGeplant: false });
  }
  const fest = [...tage.values()]
    .filter((t) => (t.gegeben || t.festeReize.length > 0) && t.datum >= shiftIsoDate(von, -k.mindestTage) && t.datum <= shiftIsoDate(bis, k.mindestTage))
    .sort((a, b) => a.datum.localeCompare(b.datum))
    .map((t) => `- ${kurz(t.datum)}: ${t.festeReize[0]?.title ?? t.grund ?? "harter Tag"}${t.datum < k.heute ? " (schon geschehen)" : ""}`);
  return (
    `\n\n## Abstand harter Tage (gerechnet) — Abstand geht vor Anzahl\n` +
    `Zwischen zwei harten Tagen liegen mindestens ${stunden} h. Hart ist: Schwelle, HIT, Wettkampf, ein MX-Fahrtag und der feste Termin einer intensiven Nebensportart (Match, Vereinstraining) — ueber die Wochengrenze hinweg.\n` +
    (fest.length > 0 ? `Diese harten Tage stehen fest und zaehlen mit:\n${fest.join("\n")}\n` : "") +
    `Passt ein Qualitaetsreiz des Wochenvertrags in der laufenden Woche nicht mehr mit diesem Abstand hinein, VERFAELLT er: er wird nicht auf den Tag nach einem harten Tag gelegt, nicht in die Folgewoche nachgeholt, und er ersetzt nie die lange Einheit oder eine Ankereinheit. ` +
    `Zwei harte Tage in Folge gibt es nur in einer Blockwoche, im Trainingslager und in der Rennserie.`
  );
}
