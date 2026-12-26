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

// ── WELCHE LAENGE EIN CHARAKTER MITBRINGT ────────────────────────────────────
//
// Die Achsen sind unabhaengig — der Athlet kann jede Kombination haben. Aber
// wer "Director" waehlt (Karte: "Knapp, ohne Umschweife") und danach weiter
// ausfuehrliche Antworten bekommt, erlebt einen Coach, der seiner eigenen
// Beschreibung widerspricht. Deshalb bringt jeder Charakter eine Laenge mit.
//
// WICHTIG, WAS HIER NICHT STEHT: der Trainingsansatz. Zwei Gruende, beide
// belegt. Er loest eine Neuplanung aus (settingsTool.ts) — ein "sei direkter
// mit mir" kostete sonst einen Plan-Neuaufbau. Und Ton an Trainingshaerte zu
// koppeln ist genau die Vermischung, die die Pruefung am 31.08. als kritischen
// Befund zurueckgewiesen hat: zwei Athleten mit identischen Daten bekaemen
// unterschiedliche Trainingsentscheidungen, weil sie einen anderen Tonfall
// gewaehlt haben.
//
// "companion" bewusst auf mittel und nicht auf lang: ohne Druck heisst nicht
// laenger, und lange Texte sind fuer jemanden, der es leicht haben will, eher
// abschreckend. (Bestaetigt vom Betreiber am 31.08.)
export const LAENGE_ZU_STIL: Record<CoachStyle, ReplyLength> = {
  director: "kurz",
  partner: "mittel",
  companion: "mittel",
};

/**
 * Die Laenge, die zu einem Charakter gehoert — wenn der Athlet keine eigene
 * genannt hat.
 *
 * Der Aufrufer entscheidet, ob "keine eigene genannt" zutrifft. Im Werkzeug
 * heisst das `input.replyLength == null`; im Formular, dass sich die Laenge
 * gegenueber dem Bestand NICHT geaendert hat. Beide Male gilt: wer beides in
 * einem Zug angibt, meint beides — dann wird nichts vorbelegt.
 */
export function laengeFuerStil(style: CoachStyle): ReplyLength {
  return LAENGE_ZU_STIL[style] ?? REPLY_LENGTH_STANDARD;
}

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

/**
 * Wie der Charakter auftritt — die Saetze, die in den SUFFIX des
 * System-Prompts wandern.
 *
 * DIE WICHTIGSTE ZUSAGE STECKT IN "partner": zusammen mit LAENGEN_TEXTE.mittel
 * ergibt er den Ton, den der Coach bis heute hatte. Bestandskonten stehen alle
 * auf partner/mittel (Migration 0078), sie duerfen von Phase 1 nichts merken.
 * Der frueher im Basisblock stehende Satz "Warm aber nicht kitschig ...
 * Fortschritte konkret feiern ... normalerweise hoechstens zwei" ist deshalb
 * hier woertlich wiederzufinden — tests/coachStilTexte.test.mjs haelt das fest.
 *
 * Was hier NICHT stehen darf: eine Trainingsregel, ein Grenzwert, eine
 * Zonenangabe. Der Charakter aendert den Ton, nicht die Entscheidung; der
 * Waechter in tests/coachStil.test.mjs prueft diese Datei als Ganzes.
 */
export const STIL_TEXTE: Record<CoachStyle, string> = {
  director: `Direkt statt warm, knapp statt ausschmueckend. Deine Empfehlung sagst du als Empfehlung, nicht als Frage, und Risiken benennst du ungeschminkt. Anerkennung kurz und nur, wenn sie verdient ist. Zahlen nennst du, wo sie deine Einschaetzung tragen.`,
  partner: `Warm, aber nicht kitschig. Fortschritte feierst du konkret. Zahlen normalerweise hoechstens zwei.`,
  companion: `Warm und ermutigend, ohne Druck. Rueckschlaege benennst du ohne Vorwurf. Zahlen sparsam und in Alltagssprache.`,
};

/**
 * Wie ausfuehrlich er antwortet.
 *
 * "mittel" ist woertlich der Satz, der bis Phase 1 im Basisblock stand — das
 * ist die Regressionszusage fuer alle Bestandskonten, nicht nur eine
 * Formulierung.
 *
 * Die Laenge wirkt ueber die ANWEISUNG, nicht ueber eine Token-Obergrenze:
 * eine niedrige Grenze spart nichts und schneidet nur ab (so ausdruecklich in
 * lib/budget.ts begruendet) — und sie wuerde einen laufenden Werkzeug-Aufruf
 * mitten im JSON abschneiden, was in diesem Projekt schon einmal dazu fuehrte,
 * dass WEDER Text NOCH eine Aenderung ankam.
 */
export const LAENGEN_TEXTE: Record<ReplyLength, string> = {
  // EINE MITTEILUNG, KEINE GRENZE (Fynn, 22.12.2026: "auch wenn jemand gesagt hat, fass dich
  // kürzer, soll kein token limit herschen, sondern einfach eine mitteilung an den bot"). Vom
  // 30.10. bis dahin stand hier "hoechstens vier Saetze ... Nur was er gefragt hat": wer zwei
  // Tage umgeplant und eine Abmachung gespeichert hat, bringt das darin nicht unter, und das
  // Weggelassene merkt niemand. Kuerzer heisst weniger Worte, nicht weniger Inhalt.
  kurz: `Er will kuerzere Antworten: das Wesentliche, ohne Vorrede, ohne Aufzaehlungen, kein Beiwerk, keine Zusatzthemen. Eine feste Zahl an Saetzen gibt es nicht — Geaendertes, Gespeichertes, Abmachungen, Warnungen und noetige Rueckfragen laesst du nie weg.`,
  mittel: `Laenge nach Frage, kein Limit und kein Aufblasen.`,
  lang: `Nimm dir Raum. Erklaer das Warum hinter deiner Empfehlung, ordne ein, und geh auf das ein, was er zwischen den Zeilen fragt — aber kein Fuellmaterial: jeder Satz muss etwas sagen.`,
};

/**
 * Der Satz, der die Kernzusage des Auftrags im Prompt selbst verankert.
 *
 * ER IST NICHT KOSMETIK. Die adversarische Pruefung vom 31.08.2026 hat genau
 * hier zwei Bruchstellen gefunden, beide belegt:
 *
 *  1. Der Basisblock verlangte bei einem Ueberlastungsurteil REDUZIEREN, die
 *     Massnahme mit edit_planned_workouts WIRKLICH auszufuehren (seit dem
 *     25.12.2026 macht es der Code). Ein Charakter, der stattdessen "die Wahl
 *     lassen" sagt, veraenderte damit die Zeile in planned_workouts — die
 *     Trainingsentscheidung haenge dann am Tonfall, bei einem Sicherheitsbefund.
 *  2. "kurz" sagte "was er nicht gefragt hat, laesst du weg" und schuetzte
 *     ausdruecklich nur die Werkzeug-Aufrufe. Die Pflichtansagen, die der
 *     Basisblock UNAUFGEFORDERT verlangt (Ueberlastung, Flaschenhals,
 *     Schlafdefizit), fielen unter dieselbe Kuerzungsregel.
 *
 * Deshalb steht der Vorbehalt in JEDEM Suffix, nicht nur bei "kurz".
 */
export const PFLICHT_UNBERUEHRT = `Das aendert nur das WIE. Was du entscheidest, was du per Werkzeug ausfuehrst und was du ungefragt ansprechen musst, bleibt in jedem Auftreten gleich — eine Sicherheitsansage wird nie weggelassen, weil sie nicht ins Auftreten passt oder die Antwort sonst laenger wird.`;

/**
 * Sein Name, in jedem Aufruf, dessen Text beim Athleten landet (R-154). Die Gesundheitswarnung nimmt nur
 * diesen Satz: dort soll der Ton gerade nicht wirken (tests/coachStilKanaele.test.mjs).
 */
export function namensSatz(stil: CoachStil): string {
  return `Du heisst ${nameFuerStil(stil.style)} — sag das, wenn er dich fragt oder du dich vorstellst; sonst spielt der Name keine Rolle.`;
}

/**
 * Der Suffix-Block fuer den System-Prompt.
 *
 * Er gehoert in den SUFFIX und nicht in den Basisblock, weil auf dem
 * Basisblock ein 1h-Cache-Breakpoint sitzt, den sich alle Athleten und alle
 * Kanaele teilen (lib/coach.ts coachSystemBlocks). Waeren die Stil-Saetze
 * dort, gaebe es statt einem Eintrag neun.
 *
 * EHRLICH DAZU: heute laeuft der Chat ueber OpenRouter, und dort werden die
 * System-Bloecke zu EINEM String zusammengefuegt — die Zersplitterung waere
 * derzeit gar nicht spuerbar. Sie wird es in dem Moment, in dem jemand ueber
 * /admin oder COACH_CHAT_MODEL zurueck auf Anthropic schaltet. Der Ort ist
 * also die Absicherung fuer den dokumentierten Not-Schalter, nicht ein
 * Schutz, der heute schon greift.
 */
export function stilSuffix(stil: CoachStil): string {
  // DER NAME STEHT IM SUFFIX, DIE ERSTE-PERSON-REGEL IM BASISBLOCK.
  //
  // Der Name ist pro Charakter verschieden und gehoert deshalb hierher; die
  // Regel dagegen gilt fuer jeden und wuerde den geteilten Cache zersplittern,
  // stuende sie hier. Sie ist im Basisblock ausdruecklich auf diesen Fall
  // geschrieben ("nie ueber dich selbst in der dritten Person, auch dann
  // nicht, wenn du einen Namen traegst") und wird mit dem Namen erst scharf:
  // Sprachmodelle rutschen bei gegebenem Namen gern in die dritte Person
  // ("Kai hat den Longrun verschoben"), und der Betreiber hat ausdruecklich
  // die Ich-Form verlangt.
  //
  // Der Zusatz "sonst spielt er keine Rolle" ist wichtiger, als er aussieht:
  // ohne ihn baut ein Modell den Namen gern in jede zweite Antwort ein.
  return `

## Wie du auftrittst
${namensSatz(stil)}
${STIL_TEXTE[stil.style]}
${LAENGEN_TEXTE[stil.length]}
${PFLICHT_UNBERUEHRT}`;
}

// ── DER TRAININGSANSATZ (Phase 5) ────────────────────────────────────────────
//
// Die vierte Achse, und die einzige der vier, die das TRAINING beruehrt statt
// nur den Ton. Deshalb liegt sie NICHT im Stil-Suffix, sondern als Datum im
// "## Athlet"-Block — dort, wo Wochenbudget, Ziel und Vorlieben stehen.
//
// WARUM KEINE FORMEL. Der naheliegende Weg waere eine Zahl gewesen: easy +5 %,
// hard +15 % Wochenprogression. Das waere aus zwei Gruenden falsch. Erstens
// ist die richtige Steigerung datenabhaengig — vier Wochen vor einem A-Rennen
// ist JEDE Progressionszahl falsch, weil dort getapert wird. Zweitens
// entscheidet in diesem Projekt der Coach anhand der Daten; Code haelt die
// Grenzen, nicht die Position darin. Eine Formel haette die Entscheidung an
// eine Konstante gehaengt, die den Kontext nicht kennt.
//
// Die Texte enthalten deshalb bewusst KEINE Zahl, keinen Prozentwert und
// keinen Grenzwert. Ein Waechter in tests/coachStilAnsatz.test.mjs prueft das
// — er ist der Grund, warum hier "das obere Ende" steht und nicht "+15 %".
export const ANSATZ_TEXTE: Record<TrainingApproach, string> = {
  easy: `Er will behutsam aufbauen. Wo Framework und Daten eine Spanne zulassen, nimmst du das untere Ende: lieber eine Einheit weniger als eine zu viel, lieber langsamer steigern als schneller. Im Zweifel entscheidest du konservativ. Die Schluesseleinheiten fallen deswegen nicht weg — ohne Reiz gibt es keine Anpassung; sie fallen moderater aus.`,
  balanced: `Kein besonderer Wunsch — du planst in der Mitte dessen, was Framework und Daten hergeben.`,
  hard: `Er will gefordert werden. Wo Framework und Daten eine Spanne zulassen, nimmst du das obere Ende: Schluesseleinheiten mit Anspruch, zuegige Steigerung, Erholungstage nach Bedarf statt nach Gewohnheit.`,
  aggressiv: `Er will so viel Trainingsreiz wie moeglich. Wo Framework und Daten eine Spanne zulassen, gehst du konsequent an das obere Ende und nutzt jeden Tag, an dem die Werte es hergeben.`,
};

/**
 * Der Satz, der aus einem Wunsch keine Erlaubnis macht.
 *
 * Ohne ihn ist "so viel Reiz wie moeglich" eine Einladung, das gerechnete
 * Ueberlastungsurteil zu uebergehen — und genau das ist der einzige Weg, auf
 * dem diese Achse jemandem schaden koennte. Er geht bei jedem Ansatz ausser
 * balanced mit (dort wird nichts verschoben, also gibt es nichts zu begrenzen).
 */
export const ANSATZ_GRENZEN = `Das verschiebt NUR die Position innerhalb dessen, was Framework und Daten ohnehin zulassen — die Grenzen selbst bleiben, wo sie sind. Das gerechnete Ueberlastungs- und Gate-Urteil, die Deloadwoche, der Taper, der Wiedereinstieg (nur solange der Block "## Wiedereinstieg" ihn als aktiv fuehrt — nie aus dem Gedaechtnis) und jedes Warnsignal gelten unveraendert; bei einem Befund reduzierst du genauso wie bei jedem anderen Athleten. Der Ansatz ist ein Wunsch, keine Erlaubnis.`;

/**
 * Die Zeile fuer den "## Athlet"-Block. Immer vorhanden, auch bei balanced:
 * sonst kann der Coach nicht sehen, wo der Athlet gerade steht, und eine Bitte
 * wie "mach es haerter" haette keinen Bezugspunkt.
 */
export function ansatzZeile(approach: TrainingApproach): string {
  const kopf = `Trainingsansatz: ${TRAINING_APPROACH_ANZEIGE.find((a) => a.id === approach)!.name.toLowerCase()}`;
  if (approach === "balanced") return `${kopf} — ${ANSATZ_TEXTE.balanced}`;
  return `${kopf}\n${ANSATZ_TEXTE[approach]} ${ANSATZ_GRENZEN}`;
}

/**
 * Was der Athlet auf /profil sieht — Name und Beschreibung an EINER Stelle.
 *
 * DIE NAMEN SIND VORLAEUFIG. Es stehen die Rollenbezeichnungen aus der
 * Vorlage; welche echten Vornamen die drei bekommen, ist noch offen. Genau
 * deshalb liegen sie hier und nicht verstreut in der Oberflaeche: der Wechsel
 * ist spaeter eine Zeile je Charakter, ohne Migration — in der Datenbank
 * stehen die Kennungen (director/partner/companion), nie der Anzeigename.
 *
 * BEWUSST OHNE die "AGGRESSIVE PUSH / BALANCED PUSH / EASY PUSH"-Zeile aus der
 * Bildvorlage. Dort haengt die Trainingsaggressivitaet am Charakter; bei uns
 * ist sie eine eigene Achse (training_approach, Phase 5). Die Zeile hier
 * anzuzeigen wuerde etwas versprechen, das der Charakter nicht tut — und
 * genau diese Vermischung hat die Pruefung am 31.08. als kritischen Befund
 * zurueckgewiesen.
 */
/**
 * Die zwei Situationen der Beispielnachrichten (Einrichtung, Schritt 7).
 *
 * DIESELBE ENTSCHEIDUNG IN DREI TONLAGEN — das ist die Regel, an der die
 * Beispiele haengen. Situation A: kurze Nacht, Intervalle geplant; in allen
 * drei Fassungen wird heute locker trainiert und die Intervalle wandern auf
 * Donnerstag. Situation B: die lange Einheit von gestern ist ausgefallen; in
 * allen drei steht sie am Sonntag. Bewusst "lange Einheit" statt "Longrun"
 * (25.10.2026): die Beispiele sieht jede der neun Sportarten. Wuerde Kai kuerzen und Mila stehen lassen,
 * suggerierte die Auswahl, der Charakter aendere das Training — Abschnitt 0
 * verbietet genau das. tests/einrichtenSchritte.test.mjs prueft es.
 */
export const BEISPIEL_LAGEN = ["Kurze Nacht, Intervalle geplant", "Die lange Einheit von gestern ist ausgefallen"] as const;

export const COACH_STIL_ANZEIGE: {
  id: CoachStyle;
  name: string;
  beschreibung: string;
  /** Feste Beispielnachrichten fuer die Charakterwahl — kein Modellaufruf. */
  beispiele: { lage: (typeof BEISPIEL_LAGEN)[number]; text: string }[];
}[] = [
  {
    id: "director",
    name: "Kai",
    beschreibung: "Sagt dir klar, was er empfiehlt, und benennt Risiken zuerst. Knapp, ohne Umschweife.",
    beispiele: [
      {
        lage: BEISPIEL_LAGEN[0],
        text: "5.8 Stunden Schlaf sind zu wenig für Intervalle. Heute 40 Minuten locker, die Intervalle am Donnerstag. Das ist der Preis der kurzen Nacht.",
      },
      {
        lage: BEISPIEL_LAGEN[1],
        text: "Die lange Einheit von gestern fehlt. Sie steht jetzt am Sonntag, 80 Minuten. Diese Woche hängt daran.",
      },
    ],
  },
  {
    id: "partner",
    name: "Ruben",
    beschreibung: "Warm und ausgewogen. Ordnet ein, feiert Fortschritte, bleibt sachlich.",
    beispiele: [
      {
        lage: BEISPIEL_LAGEN[0],
        text: "Die Nacht war mit 5.8 Stunden kurz, deshalb tausche ich: heute 40 Minuten locker, die Intervalle am Donnerstag. So bleibt die harte Einheit eine gute. Fühlst du dich trotzdem frisch, sag es mir.",
      },
      {
        lage: BEISPIEL_LAGEN[1],
        text: "Gestern ist die lange Einheit ausgefallen, das kommt vor. Ich habe sie auf Sonntag gelegt, 80 Minuten, damit die Woche ihre Grundlage behält. Passt das mit deinen Plänen?",
      },
    ],
  },
  {
    id: "companion",
    name: "Mila",
    beschreibung: "Ohne Druck. Ermutigend, und ein Rückschlag ist nie ein Vorwurf.",
    beispiele: [
      {
        lage: BEISPIEL_LAGEN[0],
        text: "Kurze Nacht, 5.8 Stunden. Ich habe dir für heute eine lockere Runde eingetragen und die Intervalle auf Donnerstag gelegt, dann bist du ausgeruhter. Kein Grund zur Sorge, das ist ganz normal.",
      },
      {
        lage: BEISPIEL_LAGEN[1],
        text: "Die lange Einheit hat gestern nicht geklappt, kein Vorwurf. Ich habe sie auf Sonntag geschoben, 80 Minuten. Wird dir das zu viel, sag Bescheid, dann finden wir etwas Kürzeres.",
      },
    ],
  },
];

/**
 * Der Name, den der Coach traegt — DIESELBE Quelle wie die Auswahl auf
 * /profil. Wer den Namen dort aendert, aendert ihn auch im Prompt; zwei
 * Listen koennten auseinanderlaufen, und der Coach hiesse dann in der
 * Oberflaeche anders als in seiner eigenen Vorstellung.
 */
export function nameFuerStil(style: CoachStyle): string {
  return COACH_STIL_ANZEIGE.find((s) => s.id === style)?.name ?? "";
}

/**
 * Damit der Coach versteht, was der Athlet meint, wenn er einen NAMEN nennt.
 *
 * In der Datenbank stehen nur die Kennungen. Sagt jemand "ich haette lieber
 * Mila", muss das Werkzeug `companion` setzen — ohne diese Zuordnung in der
 * Werkzeug-Beschreibung kann der Coach den Wunsch nicht umsetzen und wuerde
 * den Namen fuer einen Tippfehler halten.
 */
export const NAMEN_ZUORDNUNG = COACH_STIL_ANZEIGE.map((s) => `${s.name} = ${s.id}`).join(", ");

/** Dasselbe fuer die Antwortlaenge. */
export const REPLY_LENGTH_ANZEIGE: { id: ReplyLength; name: string }[] = [
  { id: "kurz", name: "Kurz" },
  { id: "mittel", name: "Mittel" },
  { id: "lang", name: "Ausführlich" },
];

/**
 * Und fuer den Trainingsansatz.
 *
 * Die Beschreibungen sagen bewusst NICHT "mehr Volumen" oder "haertere
 * Einheiten" — das waere ein Versprechen ueber das Ergebnis, und das Ergebnis
 * haengt an den Daten. Sie sagen, wie im Zweifel entschieden wird.
 */
export const TRAINING_APPROACH_ANZEIGE: { id: TrainingApproach; name: string; beschreibung: string }[] = [
  { id: "easy", name: "Behutsam", beschreibung: "Im Zweifel die vorsichtigere Variante." },
  { id: "balanced", name: "Ausgewogen", beschreibung: "Die Mitte dessen, was deine Daten hergeben." },
  { id: "hard", name: "Fordernd", beschreibung: "Im Zweifel die anspruchsvollere Variante." },
  { id: "aggressiv", name: "Maximal", beschreibung: "So viel Reiz, wie deine Werte an dem Tag zulassen." },
];

/**
 * Wie viele Saetze eine proaktive Nachricht haben soll.
 *
 * Warum eine eigene Funktion statt LAENGEN_TEXTE: eine ungefragte Nachricht
 * hat Pflichtinhalte, die eine reine "fass dich kurz"-Anweisung wegkuerzen
 * wuerde. Der Morgengruss muss nach R-50 JEDEN vorliegenden Morgenwert nennen
 * (Schlaf, Score, Ruhepuls, HRV, je mit Abweichung von der Norm) — deshalb
 * eine UNTERGRENZE und nicht nur eine Obergrenze.
 *
 * "mittel" ist woertlich die Vorgabe, die bis Phase 2 fest im Briefing-Prompt
 * stand. Bestandskonten stehen alle auf mittel und merken damit nichts.
 */
export function satzzahlFuer(
  length: ReplyLength,
  art: "morgengruss" | "kurznachricht" = "morgengruss",
  /**
   * Steht heute ein Essensvorschlag an (lib/essensvorschlag.ts)? Ohne ihn
   * faellt der Platz weg, den er brauchte — sonst fuellt das Modell die alte
   * Spanne mit etwas anderem.
   */
  mitEssen = true,
): string {
  if (art === "kurznachricht") {
    // Nach dem Training: eine Push-Nachricht, die auf den Sperrbildschirm
    // passen soll. Die Spanne ist deshalb enger als beim Morgengruss.
    if (length === "kurz") return "kurz, nur das Wesentliche, in wenigen Saetzen";
    if (length === "lang") return "sechs bis neun Saetze";
    return "drei bis sechs Saetze";
  }
  if (!mitEssen) {
    if (length === "kurz") return "Kurz und ohne Beiwerk, er will knappe Nachrichten — die Morgenzahlen gehoeren trotzdem vollstaendig hinein";
    if (length === "lang") return "Acht bis zwoelf Saetze";
    return "Vier bis acht Saetze";
  }
  if (length === "kurz") return "Kurz, er will knappe Nachrichten — die Morgenzahlen gehoeren trotzdem vollstaendig hinein";
  if (length === "lang") return "Zehn bis vierzehn Saetze";
  return "Sechs bis zehn Saetze";
}

/**
 * Die Erinnerung am ENDE des Zugs, hinter der Nachricht des Athleten — in
 * beiden Chat-Schleifen (lib/chatbot.ts, app/api/coach/route.ts).
 *
 * WARUM ES SIE BRAUCHT, gemessen am 30.10.2026 seit dem Modellwechsel am
 * 25.10.: Konten auf "kurz" bekamen im Chat im Median 500 bis 700 Zeichen,
 * "mittel" 710 bis 907 — "kurz" war ein Viertel kuerzer statt hoechstens vier
 * Saetze. Die Laengen-Anweisung steht im System-Prompt hinter rund 50'000
 * Zeichen Regeln, und danach kommen 40'000 Zeichen Kontext und der Verlauf.
 * Was das Modell zuletzt liest, wiegt mehr.
 *
 * Und gegen die Anhaengsel: Fynn, am selben Tag, "essensvorschläge sollten
 * nicht jeden tag und schon gar nicht jede nachricht kommen". 17 von 35
 * seiner Chat-Antworten seit dem 25.10. sprachen Essen an, auch die auf
 * "Hallo, wie geht's?". Eine Pflichtansage bleibt (PFLICHT_UNBERUEHRT), aber
 * einmal — "drei kurze Naechte in Folge" stand am 29.10. in drei Antworten
 * binnen 40 Minuten.
 *
 * Steht im Zug und nicht im System-Prompt, ist also nicht gecacht — das sind
 * rund 120 Tokens frisch je Aufruf.
 */
export function schlussErinnerung(length: ReplyLength): string {
  const laenge =
    length === "kurz"
      ? "Laenge: eingestellt ist kurz, weil er das frueher so wollte. Das Wesentliche, ohne Vorrede und ohne Aufzaehlung — aber was du geaendert oder gespeichert hast, eine Abmachung und eine Warnung stehen immer drin."
      : length === "lang"
        ? "Laenge: ausfuehrlich ist erlaubt, aber jeder Satz traegt etwas."
        : "Laenge: so lang, wie die Frage es verlangt — eine einfache Frage bekommt eine kurze Antwort.";
  return (
    `<auftreten>\n${laenge}\n` +
    "Antworte auf das, was er gerade geschrieben hat. Essen, Trinken, Schlaf oder Wetter haengst du nicht ungefragt an. " +
    "Eine Pflichtansage machst du, aber einmal: steht sie in deinen letzten Nachrichten schon, wiederholst du sie nicht. " +
    "Diese Notiz ist von mir, nicht von ihm — erwaehne sie nicht.\n</auftreten>"
  );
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
  profil?: { coachStyle?: unknown; replyLength?: unknown; trainingApproach?: unknown; aufnahme?: { ab?: string; vorliebenAm?: string } | null } | null,
): CoachStil {
  // Ein neues Konto, das die Laenge nie bestaetigt hat, bekommt kurze Texte (lib/aufnahme.ts).
  const unbestaetigt = Boolean(profil?.aufnahme?.ab) && !profil?.aufnahme?.vorliebenAm;
  return {
    style: loeseCoachStyle(profil?.coachStyle),
    length: unbestaetigt ? "kurz" : loeseReplyLength(profil?.replyLength),
    approach: loeseTrainingApproach(profil?.trainingApproach),
  };
}
