// Wie der Coach mit diesem Athleten redet — EINE Aufloesung fuer das ganze
// Projekt.
//
// WAS HIER NICHT HINEINGEHOERT: irgendeine Trainingsregel. Der Charakter
// aendert den Ton, nicht die Entscheidung. Die Regel, die diesen ganzen
// Auftrag traegt (AUFTRAG-CHARAKTERE.md, Abschnitt 0): zwei Athleten mit
// identischen Daten bekommen dieselbe Trainingsentscheidung, unabhaengig vom
// gewaehlten Tonfall. Steht hier je ein Grenzwert, eine Zonenangabe oder eine
// Progressionsregel, ist diese Zusage gebrochen — tests/coachStil.test.mjs
// prueft genau das.
//
// Dieses Modul hat bewusst KEINE Importe (auch keine aus db/ oder repo),
// damit reine Rechenmodule es genauso nutzen koennen wie die Seiten — und
// damit kein Zyklus entsteht: lib/repo.ts importiert es fuer das Mapping in
// getAthleteProfile, ein Rueckimport waere sofort einer. Dieselbe Ueberlegung
// wie bei lib/sourcePriority.ts, und derselbe Grund, aus dem
// rolleAusSessionTyp nach lib/skeleton.ts ausgelagert werden musste.

/**
 * Der Charakter: wie der Coach auftritt.
 *
 *  - director   trifft die Entscheidung, benennt die Risiken
 *  - partner    zeigt Optionen, der Athlet entscheidet
 *  - companion  ohne Druck, passt sich dem Alltag an
 *
 * Das sind vorlaeufig die Rollennamen aus der Vorlage. Die Anzeigenamen, die
 * der Athlet sieht, kommen mit Phase 4 dazu — die Kennungen hier bleiben
 * davon unberuehrt, damit ein spaeterer Namenswechsel keine Migration
 * braucht.
 */
export const COACH_STYLES = ["director", "partner", "companion"] as const;
export type CoachStyle = (typeof COACH_STYLES)[number];

/** Wie ausfuehrlich der Coach antwortet. */
export const REPLY_LENGTHS = ["kurz", "mittel", "lang"] as const;
export type ReplyLength = (typeof REPLY_LENGTHS)[number];

/**
 * Wie forsch trainiert wird — NUR die Position innerhalb der Baender, die das
 * Referenzdokument ohnehin vorgibt (max. +10 % Umfang/Woche laut
 * lib/framework.ts, CTL-Rampe 3-5 laut lib/zyklus.ts). Die Baender selbst und
 * jedes harte Gate (R-14, Ueberlastung, NFOR, Taper, RED-S) bleiben
 * unberuehrt: ein "aggressiver" Athlet bekommt bei TSB -58 dieselbe Ansage
 * wie ein vorsichtiger, nur anders formuliert.
 *
 * Wirkt noch nirgends — die Verdrahtung ist Phase 5 und bewusst die letzte,
 * weil sie als einzige der drei Achsen die Trainingswissenschaft beruehrt.
 */
export const TRAINING_APPROACHES = ["easy", "balanced", "hard", "aggressiv"] as const;
export type TrainingApproach = (typeof TRAINING_APPROACHES)[number];

/**
 * Werkseinstellung fuer ein neues Konto.
 *
 * `partner` und nicht `director`: ein neuer Athlet kennt sich noch nicht, und
 * die fordernde Variante ist die, die man WAEHLT — nicht die, in die man
 * geworfen wird.
 *
 * ACHTUNG, zweite Wahrheit: dieselben drei Werte stehen als Literale in den
 * `.default(...)` von db/schema.ts, weil db/schema.ts bewusst nichts aus lib/
 * importiert. tests/coachStil.test.mjs liest beide Stellen und vergleicht sie
 * — laufen sie auseinander, bekommt ein neues Konto in der Datenbank etwas
 * anderes, als der Code annimmt.
 */
export const COACH_STYLE_STANDARD: CoachStyle = "partner";
export const REPLY_LENGTH_STANDARD: ReplyLength = "mittel";
export const TRAINING_APPROACH_STANDARD: TrainingApproach = "balanced";

export function istCoachStyle(v: unknown): v is CoachStyle {
  return typeof v === "string" && (COACH_STYLES as readonly string[]).includes(v);
}

export function istReplyLength(v: unknown): v is ReplyLength {
  return typeof v === "string" && (REPLY_LENGTHS as readonly string[]).includes(v);
}

export function istTrainingApproach(v: unknown): v is TrainingApproach {
  return typeof v === "string" && (TRAINING_APPROACHES as readonly string[]).includes(v);
}

/**
 * Ein gesetzter, aber unbekannter Wert ist ein Befund und kein Betriebsfall —
 * alle Schreibwege pruefen (Formular wie Werkzeug). Er kann trotzdem
 * entstehen: durch eine Korrektur von Hand in der Datenbank, durch
 * Altbestand, oder weil ein Modell "balanciert" statt "balanced" liefert
 * (genau so vorgekommen: `level: "fortgeschritten"`, siehe
 * lib/settingsTool.ts). Deshalb einmal laut ins Log — aber niemals werfen.
 *
 * `null`, `undefined` und "" laufen bewusst STILL auf den Standardwert: das
 * ist der Normalfall bei einem Teilobjekt (Tests, ein Profil, das nur ein
 * paar Felder traegt) und keine Auffaelligkeit.
 *
 * Warum ueberhaupt aufloesen, wo die Spalten doch NOT NULL mit Default sind:
 * NOT NULL schuetzt gegen NULL, nicht gegen einen falschen Wert. Und diese
 * Funktion laeuft ueber getAthleteProfile auf praktisch jeder angemeldeten
 * Seite — ein ungeprueftes Nachschlagen hat hier schon einmal JEDE Seite mit
 * einem 500 abstuerzen lassen (getCocktail, lib/framework.ts).
 */
function loese<T extends string>(
  wert: unknown,
  erlaubt: readonly T[],
  standard: T,
  feld: string,
): T {
  if (wert === null || wert === undefined || wert === "") return standard;
  if (typeof wert === "string" && (erlaubt as readonly string[]).includes(wert)) return wert as T;
  console.warn(
    `coachStil: unbekannter Wert fuer ${feld}: ${JSON.stringify(wert)} — Fallback auf "${standard}".`,
  );
  return standard;
}

export function loeseCoachStyle(wert?: unknown): CoachStyle {
  return loese(wert, COACH_STYLES, COACH_STYLE_STANDARD, "coach_style");
}

export function loeseReplyLength(wert?: unknown): ReplyLength {
  return loese(wert, REPLY_LENGTHS, REPLY_LENGTH_STANDARD, "reply_length");
}

export function loeseTrainingApproach(wert?: unknown): TrainingApproach {
  return loese(wert, TRAINING_APPROACHES, TRAINING_APPROACH_STANDARD, "training_approach");
}

/** Der aufgeloeste Stil eines Athleten. */
export type CoachStil = {
  style: CoachStyle;
  length: ReplyLength;
  approach: TrainingApproach;
};

/**
 * Die EINE Stelle, an der ein Profil zu einem Stil wird. Alle Kanaele rufen
 * sie — Web-Chat, Messenger, Morgengruss, Nachricht nach dem Training,
 * Naehrstoff-Hinweis. Kein zweiter Ort, an dem Ton entsteht: genau daran ist
 * in diesem Projekt schon einmal die Plan-Sicht auseinandergelaufen, bevor
 * `ladePlanSicht` sie zusammengefuehrt hat.
 *
 * Die Eingabe ist bewusst strukturell (`unknown`-Felder) statt der importierte
 * `AthleteProfile`-Typ: das haelt dieses Modul importfrei, und es macht die
 * Funktion ohne Datenbank pruefbar.
 */
export function stilFuer(
  profil?: { coachStyle?: unknown; replyLength?: unknown; trainingApproach?: unknown } | null,
): CoachStil {
  return {
    style: loeseCoachStyle(profil?.coachStyle),
    length: loeseReplyLength(profil?.replyLength),
    approach: loeseTrainingApproach(profil?.trainingApproach),
  };
}
