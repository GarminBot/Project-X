/**
 * Der Tonalitaetstest aus Abschnitt 7 des Anforderungsdokuments.
 *
 * Das Dokument formuliert ihn selbst als Messvorschrift, nicht als Stilwunsch:
 * "Ein guter interner Test ist, zwei Wochenplaene desselben Athleten aus
 * unterschiedlichen Wochen nebeneinanderzulegen — wenn die Begruendungstexte
 * bis auf die Zahlen fast identisch sind, ist das ein Warnsignal, dass
 * generisch statt athletenspezifisch generiert wird." Der
 * Implementierungs-Auftrag verlangt ausdruecklich, ihn "tatsaechlich als Teil
 * der Qualitaetssicherung einzubauen, nicht nur als Stilrichtlinie zu
 * verstehen", und die Pre-Generation-Checkliste fuehrt ihn als Pflichtschritt
 * 12: "Sprach-/Tonalitaetspruefung — bevor der Plan ausgegeben wird."
 *
 * WAS DIESER TEST KANN UND WAS NICHT — ehrlich, weil die Grenze die
 * Schwellenwerte bestimmt: er misst Wiederholung, nicht Qualitaet. Ein Text
 * kann jede Woche anders klingen und trotzdem nichtssagend sein; das faellt
 * hier nicht auf. Umgekehrt ist Wiederholung ein hartes, maschinell
 * pruefbares Indiz — und genau das eine, das das Dokument benennt.
 *
 * DIE KALIBRIERUNG KOMMT AUS ECHTEN DATEN, NICHT AUS EINER SCHAETZUNG.
 * Gemessen ueber alle 113 Planzeilen der vier Produktionskonten (204
 * vergleichbare Paare): Median 0.034, p90 0.182, hoechster Einzelwert 0.933.
 * Ein konstruiert generisches Paar (gleicher Text, andere Zahlen) ergibt
 * 1.000, ein konstruiert spezifisches 0.000. Die Schwellen unten liegen
 * dazwischen, mit Abstand nach beiden Seiten.
 */

/**
 * Die drei Ausnahmen — und sie sind der Kern, nicht ein Detail.
 *
 * Die zwei aehnlichsten Paare der gesamten Produktionsdaten waren beide
 * WORTGLEICH (1.000) und beide vollkommen richtig so:
 *
 *   "Fest vereinbarter Ruhetag (Sonntag) - komplett frei."
 *   "Social Ride mit Gruppe, 2h"
 *
 * Ein Ruhetag IST jede Woche derselbe, und ein wiederkehrender Fixtermin
 * (R-35) MUSS jede Woche gleich dastehen — das ist die Vereinbarung, deren
 * stillschweigendes Wegfallen das Framework als Vertrauensbruch fuehrt. Ein
 * Test, der ausgerechnet dort anschlaegt, wo das System richtig arbeitet,
 * waere schlimmer als keiner: er wuerde dazu draengen, genau das kaputt zu
 * machen, was funktioniert.
 */
const AUSGENOMMENE_TYPEN = new Set(["ruhe", "fix"]);

/**
 * Unterhalb davon gibt es keinen Begruendungstext, ueber den man urteilen
 * koennte.
 *
 * Das Dokument spricht von "Begruendungstexten". "Social Ride mit Gruppe, 2h"
 * ist eine Terminangabe — da ist nichts generisch, da ist nur nichts. Der
 * Wert deckt nebenbei einen zweiten Fall ab: die Tage 8-14 werden bewusst nur
 * grob geplant ("hoechstens ein kurzer Satz"), sie sollen also gar keinen
 * ausgearbeiteten Text haben.
 *
 * GEZAEHLT WIRD NACH DER NORMALISIERUNG, nicht davor. Eine Rohlaenge ist hier
 * die falsche Groesse: sie enthaelt die Zahlen, die die Messung gerade
 * entfernt. Gemessen ergaben 60 Rohzeichen nur 7-8 Bigramme — bei so wenigen
 * ist der kleinste moegliche Dice-Schritt 0.14, die Schwelle von 0.35 also
 * schon mit zwei zufaellig gemeinsamen Wortpaaren gerissen. Drei kurze,
 * inhaltlich verschiedene Vorgaben kamen so auf 0.83.
 */
const MIN_WOERTER = 12;

/**
 * Unter drei Paaren entscheidet ein Zufall.
 *
 * Zwei lockere Z2-Einheiten zwei Wochen auseinander haben legitim fast
 * dieselbe Vorgabe — die Zonen aendern sich ja nicht. Erst wenn sich das ueber
 * mehrere Paare hinweg zeigt, ist es ein Muster statt einer Wiederholung.
 */
const MIN_PAARE = 3;

/**
 * Mindestens zwei Session-Typen muessen sich einig sein.
 *
 * DER GRUND IST EINE ECHTE FEHLALARM-QUELLE, keine Vorsicht auf Verdacht. Ein
 * Typ, der k-mal pro Woche vorkommt, erzeugt k**2 Paare und dominiert damit
 * jeden Median ueber alle Paare. Nachgestellt: eine Woche mit vier
 * gleichfoermigen lockeren Fuellertagen und zwei individuell begruendeten
 * Schluesseleinheiten ergab 1.000 — 16 der 18 Paare stammten von den
 * Fuellertagen, und die klingen zwangslaeufig aehnlich. Der Plan war richtig,
 * die Messung sagte "Baustein".
 *
 * Deshalb wird pro Typ EIN Wert gebildet und erst darueber der Median. Ein
 * Generator, der Bausteine einsetzt, tut das in ALLEN Typen; eine legitim
 * monotone Einheitenart nur in einer. Und weil der Median bei zwei Werten den
 * kleineren nimmt (siehe unten), muessen sich bei zwei Typen beide einig sein.
 */
const MIN_TYPEN = 2;

/** Auffaellig. Rund das Fuenffache des schlechtesten real gemessenen Kontos. */
export const SCHWELLE_HINWEIS = 0.35;

/** Unmissverstaendlich templatiert: die Haelfte aller Paare teilt ueber die
 * Haelfte ihrer Wortpaare, nachdem jede Zahl entfernt wurde. */
export const SCHWELLE_WARNUNG = 0.55;

export type TonTag = {
  date: string;
  title?: string | null;
  detail?: string | null;
  sessionTyp?: string | null;
  /**
   * Eine gepinnte Zeile hat der Athlet selbst so vereinbart
   * (`edit_planned_workouts` mit `vereinbart`). Ihr Text ist seine Ansage,
   * nicht die Formulierungsleistung des Coachs — sie hier zu bewerten hiesse,
   * ihm seine eigene Wiederholung vorzuwerfen.
   */
  pinned?: boolean | null;
};

export type TonUrteil = {
  /** Median ueber alle vergleichbaren Paare, oder null bei zu wenigen. */
  wert: number | null;
  paare: number;
  /** Das aehnlichste Paar — damit die Meldung konkret werden kann. */
  beispiel?: { a: string; b: string; wert: number };
};

/**
 * Alles entfernen, was sich zwischen zwei Wochen zwangslaeufig unterscheidet,
 * ohne dass der Text deshalb individuell waere.
 *
 * Das ist der "bis auf die Zahlen"-Teil der Vorschrift: gerade WEIL ein
 * generischer Text mit eingesetzten Zahlen oberflaechlich verschieden aussieht
 * ("Zielpuls 135-148" gegen "Zielpuls 138-152"), muss die Messung sie
 * wegnehmen. Sonst misst man die Zahlen statt der Sprache.
 *
 * Wochentage fallen aus demselben Grund weg — sie wechseln von Woche zu Woche,
 * ohne dass der Coach dafuer etwas geleistet haette.
 */
export function normalisiereBegruendung(text: string): string {
  return text
    .toLowerCase()
    .replace(/\d+[.,:]?\d*\s*(min|minuten|km|m|std|h|stunden|bpm|w|watt|%|x|kcal|g)?/g, " ")
    .replace(
      /\b(mo|di|mi|do|fr|sa|so|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\b\.?/g,
      " ",
    )
    .replace(/[^a-zäöüß\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wortBigramme(s: string): Set<string> {
  const w = s.split(" ").filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i < w.length - 1; i++) out.add(`${w[i]} ${w[i + 1]}`);
  if (w.length === 1) out.add(w[0]);
  return out;
}

/**
 * Dice-Koeffizient auf Wort-Bigrammen: 0 = nichts gemeinsam, 1 = identisch.
 *
 * Bigramme statt einzelner Woerter, weil zwei Trainingstexte zwangslaeufig
 * dieselbe Fachsprache benutzen ("locker", "Zone", "Kadenz"). Erst die
 * Wortfolge unterscheidet eine eigene Beobachtung von einem Baustein.
 */
export function textAehnlichkeit(a: string, b: string): number {
  const A = wortBigramme(a);
  const B = wortBigramme(b);
  if (A.size === 0 || B.size === 0) return 0;
  let treffer = 0;
  for (const x of A) if (B.has(x)) treffer++;
  return (2 * treffer) / (A.size + B.size);
}

function vergleichbar(t: TonTag): boolean {
  const typ = t.sessionTyp ?? "";
  if (!typ || AUSGENOMMENE_TYPEN.has(typ)) return false;
  if (t.pinned) return false;
  const woerter = normalisiereBegruendung(t.detail ?? "").split(" ").filter(Boolean).length;
  return woerter >= MIN_WOERTER;
}

/**
 * Der KLEINERE der beiden mittleren Werte bei gerader Anzahl.
 *
 * Bewusst nicht `Math.floor(n/2)`: bei genau zwei Typen waere das der GROESSERE
 * von beiden, ein einzelner auffaelliger Typ wuerde also allein ausloesen.
 * So muessen sich mindestens die Haelfte der Typen einig sein.
 */
function unterMedian(werte: number[]): number {
  const s = [...werte].sort((a, b) => a - b);
  return s[Math.ceil(s.length / 2) - 1];
}

/**
 * Zwei Wochen nebeneinandergelegt.
 *
 * Verglichen wird jeweils GLEICHER Sessiontyp gegen gleichen Sessiontyp — eine
 * Schwelleneinheit gegen einen Longrun zu halten sagt nichts, die sollen ja
 * verschieden klingen. Und der MEDIAN, nicht das Maximum: ein einzelnes
 * aehnliches Paar ist eine Wiederholung, erst die Haelfte aller Paare ist ein
 * Generator, der Bausteine einsetzt.
 */
export function pruefeTonalitaet(aktuell: TonTag[], vorwoche: TonTag[]): TonUrteil {
  const a = aktuell.filter(vergleichbar);
  const b = vorwoche.filter(vergleichbar);

  const werte: { a: TonTag; b: TonTag; wert: number }[] = [];
  for (const x of a) {
    for (const y of b) {
      if (x.sessionTyp !== y.sessionTyp) continue;
      werte.push({
        a: x,
        b: y,
        wert: textAehnlichkeit(normalisiereBegruendung(x.detail ?? ""), normalisiereBegruendung(y.detail ?? "")),
      });
    }
  }
  if (werte.length < MIN_PAARE) return { wert: null, paare: werte.length };

  // Erst pro Typ EIN Wert, dann darueber der Median — sonst entscheidet der
  // haeufigste Session-Typ allein (siehe MIN_TYPEN).
  const proTyp = new Map<string, number[]>();
  for (const w of werte) {
    const typ = w.a.sessionTyp ?? "";
    (proTyp.get(typ) ?? proTyp.set(typ, []).get(typ)!).push(w.wert);
  }
  if (proTyp.size < MIN_TYPEN) return { wert: null, paare: werte.length };

  const typWerte = [...proTyp.values()].map(unterMedian);
  const sortiert = [...werte].sort((p, q) => p.wert - q.wert);
  const top = sortiert[sortiert.length - 1];
  return {
    wert: unterMedian(typWerte),
    paare: werte.length,
    beispiel: { a: top.a.date, b: top.b.date, wert: top.wert },
  };
}
