/**
 * Die Startzeit einer GEPLANTEN EINHEIT.
 *
 * NICHT ZU VERWECHSELN mit stundeAus (lib/plan.ts): das liest die Stunde aus
 * dem ISO-Zeitstempel einer AUFGEZEICHNETEN Aktivitaet. Hier geht es um die
 * Uhrzeit, zu der etwas stattfinden SOLL — die steht entweder in einer Spalte
 * oder in Prosa.
 *
 * DER ANLASS (belegt, 01.09.2026): Fynns Zeile "Fussballtraining (fix)" trug
 * im Freitext "Fester Vereinstermin 19:30-21:00 Uhr" und im slot "ganztags".
 * Die Tagesachse setzte sie auf die Slot-Mitte, also 13 Uhr — ein Abendtermin
 * stand mittags.
 *
 * ZWEI QUELLEN, EINE RANGFOLGE:
 *   1. planned_workouts.start_time — was der Coach ausdruecklich gesetzt hat.
 *   2. der Freitext — was in Titel oder Beschreibung steht.
 * Erst wenn beides fehlt, bleibt der Tagesabschnitt (unscharf).
 *
 * DIE REGEL WIRKT PRO TREFFER, NICHT PRO SATZ. Die erste Fassung verwarf den
 * GANZEN Satz, sobald irgendwo ein Fachwort stand — und "Longrun 21 km, Start
 * 07:00 Uhr, Pace 5:20/km" ist die haeufigste Satzform eines Trainingscoachs
 * ueberhaupt. Geprueft wird deshalb nur noch die unmittelbare Umgebung jedes
 * Kandidaten.
 *
 * Eine falsch gelesene Startzeit ist schlimmer als gar keine: sie setzt eine
 * Einheit sichtbar an die falsche Stunde. Deshalb braucht jeder Treffer einen
 * ANKER ("Uhr", ein Zeitbereich, oder ein Wort wie "um"/"ab"/"Start" davor),
 * und alles, was nach Messwert aussieht, faellt raus.
 */

/** Wortstaemme, die eine Zahl als Messwert ausweisen. Rechts offen wegen der
 *  deutschen Komposita ("WATTGESTEUERT", "Pacing-Regel", "Tempolauf"). */
const MESSWERT =
  /\b(pace|tempo|hf\b|puls|bpm|watt|kadenz|zone|z1|z2|z3|z4|z5|schnitt|ftp|lt1|lt2|stryd|schwelle|intervall|block|serie|wiederholung|steigerung|trittfrequenz)/i;

/** Eine Einheit direkt hinter der Zahl — dann ist es keine Uhrzeit. Kein `\b`: vor einem Umlaut
 *  waere das "H" in "19:30 Hügellauf" sonst eine Stunde. */
const EINHEIT_DAHINTER = /^\s*(\/\s*(km|100\s*m|h)|(?:min|minuten|std|h|w|km|m|s)(?![\wäöüß])|%|bpm|sek)/i;

/** "6x 3:00" — ein Faktor davor macht aus der Zahl eine Dauer. */
const FAKTOR_DAVOR = /\d\s*[x×]\s*$/i;

/** Woerter, die eine Uhrzeit ankuendigen. */
const ANKER_DAVOR = /\b(um|ab|start|startzeit|beginn|beginnt|termin|anpfiff|treffpunkt|von|gegen)\s*$/i;

const WOCHENTAGE = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
/** Kurzformen, wie sie in planned_workouts.day stehen. */
const KURZ_ZU_LANG: Record<string, string> = {
  So: "sonntag",
  Mo: "montag",
  Di: "dienstag",
  Mi: "mittwoch",
  Do: "donnerstag",
  Fr: "freitag",
  Sa: "samstag",
};

export type Startzeit = {
  /** Dezimalstunden, z.B. 19.5 fuer 19:30. */
  std: number;
  /** "gesetzt" = aus der Spalte, "gelesen" = aus dem Freitext. */
  herkunft: "gesetzt" | "gelesen";
};

export type LeseOptionen = {
  /**
   * Tagesabschnitt der Zeile. Eine im Text gelesene Zeit muss dazu passen —
   * sonst rutscht eine Morgeneinheit durch den Nebensatz "weil abends um
   * 19:30 Vereinstraining ist" in den Abend.
   *
   * Gilt NUR fuer den Freitext. Was der Coach ausdruecklich in die Spalte
   * schreibt, gewinnt immer.
   */
  slot?: string | null;
  /** Wochentag der Zeile ("Mo".."So"). Nennt der Text einen ANDEREN, ist die
   *  Zeit ein Fremdbezug und gilt nicht fuer diesen Tag. */
  wochentag?: string | null;
};

/**
 * Liest "HH:MM" aus der Spalte. Alles andere wird verworfen, statt es zu
 * raten — eine kaputte Zeile darf keine falsche Stunde behaupten.
 */
export function startzeitAusSpalte(wert: string | null | undefined): number | null {
  if (!wert) return null;
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(wert);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h + min / 60;
}

/**
 * Nennt der Text einen ANDEREN Wochentag als den eigenen?
 *
 * Die erste Fassung blockte jeden Wochentagsnamen — damit fiel auch
 * "Dienstag 19:30-21:00 Fussballtraining" durch, obwohl die Zeile selbst am
 * Dienstag liegt. Ihren eigenen Wochentag zu nennen ist der Normalfall.
 */
function fremderTag(text: string, wochentag: string | null | undefined): boolean {
  const eigen = wochentag ? (KURZ_ZU_LANG[wochentag] ?? wochentag.toLowerCase()) : null;
  for (const tag of WOCHENTAGE) {
    if (tag === eigen) continue;
    if (new RegExp(`\\b${tag}s?\\b`, "i").test(text)) return true;
  }
  return false;
}

/**
 * "gestern"/"morgen" als ADVERB — nicht "am Morgen" (Tageszeit).
 *
 * Im Deutschen trennt die Gross-/Kleinschreibung beides exakt: das Adverb ist
 * klein, das Substantiv gross. Am Satzanfang steht auch das Adverb gross,
 * deshalb zusaetzlich die Praeposition davor als Unterscheidung.
 */
function fremderZeitpunkt(text: string): boolean {
  if (/\b(gestern|vorgestern|übermorgen|uebermorgen)\b/i.test(text)) return true;
  // "morgen" klein = Folgetag. "Morgen" gross nur dann, wenn KEIN Artikel /
  // keine Praeposition davorsteht ("am Morgen", "heute Morgen", "jeden
  // Morgen", "guten Morgen" sind die Tageszeit).
  if (/(^|[^\wäöüßA-ZÄÖÜ])morgen\b/.test(text)) return true;
  // "Morgen" gross ist die Tageszeit, sobald eine Praeposition davorsteht —
  // und die kann selbst gross geschrieben sein ("Heute Morgen").
  return /(?<!\b(?:[Aa]m|[Hh]eute|[Jj]eden|[Gg]uten|[Dd]iesen|[Ff]rühen|[Ss]päten|[Ss]paeten)\s)\bMorgen\b/.test(text);
}

/**
 * Liest eine Startzeit aus Titel und Beschreibung — oder gibt null zurueck,
 * wenn keine belastbare dasteht.
 */
export function startzeitAusText(text: string | null | undefined, opts: LeseOptionen = {}): number | null {
  if (!text) return null;

  // Punkt als Trennzeichen ist gefaehrlich ("23.08" ist ein Datum) und wird
  // nur mit einem unmittelbaren "Uhr" akzeptiert.
  const muster = /(\d{1,2})([:.])(\d{2})/g;
  let m: RegExpExecArray | null;
  while ((m = muster.exec(text)) != null) {
    const h = Number(m[1]);
    const min = Number(m[3]);
    // Unter 5 Uhr trainiert praktisch niemand — dort liegen die Pace-Werte.
    if (h < 5 || h > 23 || min > 59) continue;

    const davor = text.slice(Math.max(0, m.index - 30), m.index);
    const dahinter = text.slice(m.index + m[0].length, m.index + m[0].length + 30);

    // Auch der Fremdbezug wird in der UMGEBUNG geprueft, nicht im ganzen
    // Text: "Fester Vereinstermin 19:30-21:00 — Beine vom Krafttraining
    // gestern Abend" ist ein Termin fuer HEUTE mit einem Rueckblick im
    // Nebensatz. Global geprueft fiel er durch — an echten Produktionszeilen
    // gingen so zwei von dreizehn Terminen verloren.
    const umfeld = davor + " " + dahinter;
    if (fremderZeitpunkt(umfeld)) continue;
    if (fremderTag(umfeld, opts.wochentag)) continue;

    if (FAKTOR_DAVOR.test(davor)) continue;
    if (EINHEIT_DAHINTER.test(dahinter)) continue;

    // Ein Bereich "8:00-10:00 Min" ist eine Dauerspanne, keine Uhrzeit — das
    // faellt nur auf, wenn man auch hinter die ZWEITE Zahl schaut.
    const bereich = /^\s*[-–—]\s*(\d{1,2})[:.](\d{2})/.exec(dahinter);
    const hinterBereich = bereich ? dahinter.slice(bereich[0].length) : "";
    if (bereich && EINHEIT_DAHINTER.test(hinterBereich)) continue;
    // Ein Zeitbereich ist nur dann ein Anker, wenn die Spanne zu einem TERMIN
    // passt. "5:52-6:07" sind 15 Minuten — das ist ein Pace-Band, kein
    // Termin; echte Vereinstermine liegen bei 90 bis 120 Minuten.
    let bereichGueltig = false;
    if (bereich) {
      const bh = Number(bereich[1]);
      const bm = Number(bereich[2]);
      const spanne = (bh + bm / 60 - (h + min / 60)) * 60;
      bereichGueltig = bh <= 23 && bm <= 59 && spanne >= 30 && spanne <= 360;
    }

    const uhrNah = /^\s*(uhr\b|[-–—]\s*\d{1,2}[:.]\d{2}\s*uhr\b)/i.test(dahinter);

    // Messwoerter zaehlen nur in der UNMITTELBAREN Umgebung — und gar nicht,
    // wenn "Uhr" direkt dahintersteht. Deutlicher kann eine Uhrzeit sich
    // nicht als solche ausweisen, und "Longrun 21 km, Start 07:00 Uhr, Pace
    // 5:20/km" ist die haeufigste Satzform eines Trainingscoachs ueberhaupt.
    if (!uhrNah && (MESSWERT.test(davor) || MESSWERT.test(bereich ? hinterBereich : dahinter))) continue;
    if (m[2] === "." && !uhrNah) continue; // Punkt nur mit ausdruecklichem "Uhr"

    if (!uhrNah && !ANKER_DAVOR.test(davor.replace(/[^\wäöüÄÖÜß\s]+\s*$/, " ")) && !bereichGueltig) continue;

    // Passt die gelesene Zeit zum Tagesabschnitt? Sonst hat der Nebensatz die
    // Einheit an eine fremde Stunde gezogen.
    const stunde = h + min / 60;
    if (opts.slot === "am" && stunde >= 12) continue;
    if (opts.slot === "pm" && stunde < 12) continue;

    return stunde;
  }
  return null;
}

/**
 * Die Startzeit einer Planzeile, mit Rangfolge.
 *
 * Gibt null zurueck, wenn weder Spalte noch Text etwas hergeben — dann bleibt
 * es beim Tagesabschnitt, und die Achse zeichnet den Block gestrichelt.
 */
export function startzeitVon(
  eintrag: { startTime?: string | null; title?: string | null; detail?: string | null; slot?: string | null; day?: string | null },
): Startzeit | null {
  const gesetzt = startzeitAusSpalte(eintrag.startTime);
  if (gesetzt != null) return { std: gesetzt, herkunft: "gesetzt" };
  const opts: LeseOptionen = { slot: eintrag.slot, wochentag: eintrag.day };
  const ausTitel = startzeitAusText(eintrag.title, opts);
  if (ausTitel != null) return { std: ausTitel, herkunft: "gelesen" };
  const ausDetail = startzeitAusText(eintrag.detail, opts);
  if (ausDetail != null) return { std: ausDetail, herkunft: "gelesen" };
  return null;
}

/** Dezimalstunden zurueck nach "HH:MM". */
export function alsUhrzeit(std: number): string {
  const h = Math.floor(std);
  const m = Math.round((std - h) * 60);
  if (m === 60) return `${String(h + 1).padStart(2, "0")}:00`;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Die aufgeloeste Startzeit als "HH:MM" — oder null.
 *
 * Diese Funktion gehoert in die EINE Aufloesung (ladePlanSicht), nicht in die
 * einzelnen Verbraucher. Wer sie daneben noch einmal selbst aufruft, baut die
 * zweite Wahrheit, gegen die dieses Projekt seine Waechter-Tests hat.
 */
export function startzeitText(
  eintrag: { startTime?: string | null; title?: string | null; detail?: string | null; slot?: string | null; day?: string | null },
): string | null {
  const s = startzeitVon(eintrag);
  return s ? alsUhrzeit(s.std) : null;
}
