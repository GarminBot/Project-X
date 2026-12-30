// Erstellt einen konkreten, datierten Trainingsplan aus dem, was der Coach
// über den Athleten weiss (z.B. aus einem hochgeladenen Phasenplan-PDF) —
// bewusst KEINE stur-mechanische Extraktion von Kalenderdaten aus dem
// Dokument (das schlägt fehl, sobald ein Dokument nur Prinzipien statt
// exakter Termine nennt). Stattdessen leitet Claude selbst einen sinnvollen
// Plan ab: feste Termine (z.B. "Di/Do Vereinstraining") werden exakt
// übernommen, allgemeine Vorgaben ("Aufbauphase") werden konkretisiert,
// orientiert am sportwissenschaftlichen Framework.

import type Anthropic from "@anthropic-ai/sdk";
import { anbieterVon, HAIKU, SONNET } from "./llm/modelle";
import { schluesselVorhanden, type SystemBlock } from "./llm/aufruf";
import { strukturierterAufruf } from "./llm/strukturiert";
import type { WatchSport } from "@/db/schema";
import { frameworkDocFuerPlanung } from "./frameworkDoc";
import { planAuswahlAus, regelnAuswahl, type PlanAuswahl } from "./planAuswahl";
import { INTERNE_GRUNDLAGEN_KURZ } from "./internesWissen";
import { DETAIL_REGEL } from "./nurAusfuehrung";
import { KADENZ_GEFUEHL } from "./kadenz";
import { leseVerbrauch } from "./pricing";
import { SESSION_TYPEN, type SessionTyp } from "./gating";
import { ARBEIT_MIN_REGEL, ARBEIT_MIN_SCHEMA } from "./reiz";
import { WATCH_ELIGIBLE_SCHEMA, WATCH_SPORT_SCHEMA_NULLABLE } from "./watchStepSchema";
import { fensterLaenge, type PlanFenster } from "./planFenster";
import { mitStimmigerDauer } from "./planDauer";
import { shiftIsoDate, weekdayShortZurich } from "./time";

export type ExtractedWorkout = {
  date: string;
  /** Wird beim Schreiben aus dem Datum gerechnet, nicht vom Modell geliefert. */
  day?: string;
  title: string;
  detail: string;
  /** Geplante Dauer in Minuten. 0 = Ruhetag. */
  durationMin?: number;
  /** Echte Arbeitszeit im Zielband, nur hit/schwelle (lib/reiz.ts). Sonst null. */
  arbeitMin?: number | null;
  startTime?: string | null;
  // Watch-Push (lib/garminWorkouts.ts): der Coach entscheidet PRO EINHEIT,
  // ob sie aufs Handgelenk gehört — nie pauschal. Ein fest verankertes
  // Vereinstraining ("Fussballtraining (fix)") oder ein Ruhetag ist nie
  // eligible; JEDE selbst designte Einheit dagegen schon, unabhängig von der
  // Trainingsart (Lauf/Rad/Schwimmen genauso wie Kraft, Cardio, HIIT, Yoga,
  // Rudern — siehe WATCH_SPORTS in db/schema.ts).
  //
  // Die eigentliche Schrittfolge entsteht NICHT mehr hier, sondern erst beim
  // Push (lib/watchStepGen.ts) — siehe dort für die Begründung.
  watchEligible: boolean;
  watchSport?: WatchSport;
  /**
   * Session-Typ nach Abschnitt 16.1 — bestimmt, WIE STARK diese Einheit bei
   * auffaelligen Werten angefasst werden darf. Der Coach setzt ihn selbst mit,
   * weil er ihn beim Planen ohnehin im Kopf hat; aus dem Titel raten
   * (sessionTypAusText) bleibt nur der Rueckfall fuer Altbestand.
   */
  sessionTyp?: SessionTyp;
  /**
   * Tagesabschnitt (Abschnitt 8.4). Nur setzen, wenn an dem Tag WIRKLICH zwei
   * Einheiten stehen — sonst bleibt es beim Normalfall "eine Einheit pro Tag".
   *
   * null moeglich, weil das Antwort-Schema unter strict: true kein optionales
   * Feld kennt (siehe WATCH_SPORT_SCHEMA_NULLABLE). Alle Leser behandeln null
   * und undefined gleich ("ganztags").
   */
  slot?: "am" | "pm" | null;
};
export type PlanPhase = { label: string; focus: string };
export type MacroOutlookWeek = { weekOffset: number; label: string; focus: string };

/** Modell der Plan-Erstellung — auch von der Kostenerfassung gebraucht. */
export const PLAN_MODELL = SONNET;

/**
 * So viele verschiedene Tage seines Fensters muss ein Plan mindestens abdecken:
 * die Haelfte. Ruhetage stehen als eigene Eintraege im Plan (Regel im System-
 * Prompt); was fehlen darf, sind Tage mit Wettkampf oder einer Vereinbarung, die
 * der Neuaufbau selbst setzt — nie die Haelfte. Bei den 14 Tagen von Montag bis
 * Sonntag sind das 7, wie vor den Kalenderwochen; das kuerzeste Fenster (Sonntag
 * vor 18 Uhr: heute und die Vorschau-Woche) hat 8 Tage und verlangt 4.
 */
export function mindestTage(fenster: PlanFenster): number {
  return Math.ceil(fensterLaenge(fenster) / 2);
}

/**
 * Ein Plan, der nur wenige Tage abdeckt, ist ein Anbieter-Aussetzer, keine
 * Planung. Am 24.09.2026 kam in einem echten Neuaufbau (GLM) genau EIN Tag
 * zurück — mit ok: true. Die Füllung in lib/plan.ts endet mit dem letzten
 * gelieferten Tag, der Neuaufbau hätte den ganzen Plan durch diesen einen
 * ersetzt. Gibt die Fehlermeldung zurück, oder null, wenn der Plan reicht.
 */
export function planZuKurz(workouts: readonly { date?: unknown }[], fenster: PlanFenster): string | null {
  const tage = new Set(
    workouts.map((w) => (typeof w.date === "string" ? w.date : "")).filter((d) => d >= fenster.von && d <= fenster.bis),
  ).size;
  if (tage >= mindestTage(fenster)) return null;
  return `Der neue Plan deckte nur ${tage} der ${fensterLaenge(fenster)} Tage ab — das ist ein Aussetzer, kein Plan. Der bisherige Plan bleibt.`;
}

/** "Mo 16.11." — Wochentag und Datum fuer den Auftrag ans Modell. */
function tagText(iso: string): string {
  return `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
}

/**
 * Der Teil des Auftrags, der vom Fenster abhaengt — die echten Daten statt
 * "Tage 1-7" (lib/planFenster.ts). Exportiert, damit der Test den Wortlaut gegen
 * das Fenster pruefen kann.
 */
export function fensterAuftrag(fenster: PlanFenster): string {
  const vorschauAb = shiftIsoDate(fenster.genauBis, 1);
  return `Erstelle aus dem Athletenkontext einen datierten Plan von ${tagText(fenster.von)} (${fenster.von}) bis ${tagText(fenster.bis)} (${fenster.bis}), ${fensterLaenge(fenster)} Tage — jeder dieser Tage (auch Ruhetage) braucht MINDESTENS einen Eintrag, und ausserhalb davon planst du nichts. Zwei Eintraege pro Tag nur bei einem echten AM/PM-Split, siehe die Regel dazu.

WICHTIG, ZWEI DETAILGRADE, NACH KALENDERWOCHEN (Montag bis Sonntag):
- ${tagText(fenster.von)} bis ${tagText(fenster.genauBis)}: GENAU. Vollstaendiges 'detail' mit Umfang, Intensitaet und Struktur.
- ${tagText(vorschauAb)} bis ${tagText(fenster.bis)}: NUR GROB. 'detail' hoechstens ein kurzer Satz (Art und ungefaehrer Umfang, z.B. "Longrun, ca. 100 Min locker"). Diese Woche wird dem Athleten ausdruecklich als Vorschau angezeigt und am Sonntagabend davor genau geplant — ausfuehrliche Beschreibungen dafuer sind verschwendet. Plane sie trotzdem als ganze Woche: Umfang, harte und lockere Tage, Ruhetag und Kraft stimmen schon, damit die genaue Planung daran anschliessen kann.`;
}

export type PhasePlanResult =
  | {
      ok: true;
      workouts: ExtractedWorkout[];
      currentPhase: PlanPhase;
      macroOutlook: MacroOutlookWeek[];
      /** Nur beim direkten Weg gesetzt — der Batch protokolliert selbst. */
      usage?: unknown;
    }
  | { ok: false; error: string };

// Exportiert, damit die strict-Tauglichkeit pruefbar ist: unter strict: true
// muss JEDE Eigenschaft in required stehen, und ein Verstoss zeigt sich sonst
// erst als 400 bei einem Anbieter, zu dem allow_fallbacks nur im Ausfall
// leitet — also genau dann, wenn niemand hinschaut.
export const PLAN_SCHEMA = {
  type: "object",
  properties: {
    workouts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          date: { type: "string", description: "ISO-Datum YYYY-MM-DD" },
          title: { type: "string", description: "Kurztitel der Einheit, z.B. 'Schwelleneinheit' oder 'Ruhetag'" },
          detail: {
            type: "string",
            description:
              "Nur die Ausführung DIESER Einheit (Aufbau, Umfang, Intensität, Technik, Verpflegung) — keine Begründung, kein Bezug auf andere Tage oder Einheiten, kein Tagesabschnitt.",
          },
          durationMin: {
            type: "integer",
            description:
              "Geplante Dauer in MINUTEN, inklusive Ein- und Auslaufen. Bei einem Ruhetag 0. Die Zahl steht ohnehin im detail — hier gehoert sie zusaetzlich strukturiert hin, damit die Wochensumme gegen das Wochenbudget geprueft werden kann.",
          },
          arbeitMin: ARBEIT_MIN_SCHEMA,
          // NUR die Entscheidung "gehört aufs Handgelenk?" plus die
          // Trainingsart — die eigentliche Schrittfolge entsteht erst beim
          // Push (lib/watchStepGen.ts). Sie machte gemessen 48-68 % des
          // erzeugten JSON aus und war für dreizehn von vierzehn Tagen
          // umsonst; zusammen mit rund 36'000 Input-Tokens sprengte dieser
          // eine Aufruf dadurch Vercels 60-Sekunden-Deckel.
          watchEligible: WATCH_ELIGIBLE_SCHEMA,
          watchSport: WATCH_SPORT_SCHEMA_NULLABLE,
          slot: {
            // Nullable und in required, aus demselben Grund wie watchSport
            // (siehe WATCH_SPORT_SCHEMA_NULLABLE): unter strict: true gibt es
            // kein optionales Feld. null heisst "kein Doppeltag".
            type: ["string", "null"],
            enum: ["am", "pm", null],
            description:
              "NUR setzen, wenn an diesem Tag zwei Einheiten stehen (dann zwei Eintraege mit demselben date, einer mit am und einer mit pm). Der Normalfall ist EIN Eintrag pro Tag OHNE dieses Feld.",
          },
          startTime: {
            // Nullable und in required — unter strict: true gibt es kein
            // optionales Feld. null heisst "keine feste Uhrzeit".
            type: ["string", "null"],
            description:
              "Startzeit in Ortszeit als \"HH:MM\", NUR wenn sie wirklich feststeht: ein fixer Vereinstermin, ein Wettkampf mit Startzeit, eine mit dem Athleten vereinbarte Uhrzeit. Sonst null — dann steht die Einheit unter ihrem Tagesabschnitt und die App behauptet keine Genauigkeit, die es nicht gibt.",
          },
          sessionTyp: {
            type: "string",
            enum: SESSION_TYPEN,
            description:
              "Trainingstyp dieser Einheit. z1z2 = lockere Grundlage/Regeneration, schwelle = Tempo/Schwelle, hit = Intervalle/VO2max, kraft = Krafttraining, wettkampf = Wettkampf, ruhe = Ruhetag, fix = fest verankerter externer Termin (Vereins-/Mannschaftstraining). Er steuert, wie stark die Einheit bei schlechten Erholungswerten zurueckgenommen werden darf — locker praktisch nie, Intervalle am ehesten.",
          },
        },
        required: ["date", "title", "detail", "durationMin", "arbeitMin", "watchEligible", "watchSport", "slot", "startTime", "sessionTyp"],
        additionalProperties: false,
      },
    },
    currentPhase: {
      type: "object",
      description:
        "Die aktuelle Trainingsphase/der Block, den dieser Plan gerade umsetzt — ersetzt eine starre Wochen-Rotation, muss zum echten Kontext (Trainingslast/Form, letzte Blöcke, Wettkämpfe, Ziele) passen.",
      properties: {
        label: { type: "string", description: "Kurzer Name, z.B. 'Regenerationswoche', 'Grundlagenblock', 'Formaufbau', 'Taper'" },
        focus: { type: "string", description: "1-2 Sätze: worauf diese Phase abzielt und warum, mit Bezug zum Kontext" },
      },
      required: ["label", "focus"],
      additionalProperties: false,
    },
    macroOutlook: {
      type: "array",
      description: "Grober Ausblick für die 3 Wochen NACH der aktuellen Phase (weekOffset 1, 2, 3) — nur Label + Fokus, keine Tagesgenauigkeit.",
      items: {
        type: "object",
        properties: {
          weekOffset: { type: "integer", description: "1, 2 oder 3" },
          label: { type: "string" },
          focus: { type: "string" },
        },
        required: ["weekOffset", "label", "focus"],
        additionalProperties: false,
      },
    },
  },
  required: ["workouts", "currentPhase", "macroOutlook"],
  additionalProperties: false,
} as const;

// athleteContext ist der volle Kontext-Text aus lib/coach.ts buildAthleteContext
// (Profil, Gedächtnis, letzte Trainings, Gesundheitsdaten/Readiness,
// Wettkämpfe, sportwissenschaftliches Framework) — dieselbe Grundlage, die
// auch der Chat sieht, damit die Planung nicht isoliert von allem anderen
// passiert, was der Coach über den Athleten weiss (Garmin/Strava-Daten,
// Gedächtnis-Einträge, Anweisungen etc. fliessen automatisch mit ein).
// Eigene Frist, DEUTLICH unter Vercels 60-Sekunden-Deckel.
//
// Der Unterschied ist entscheidend: laeuft die Invocation in Vercels Limit,
// wird der Prozess hart abgeschossen — kein try/catch greift, nichts wird
// protokolliert, der Athlet sieht auf /plan gar nichts. Brechen wir dagegen
// SELBST ab, bekommen wir einen normalen Fehler, koennen ihn festhalten und
// anzeigen. Live beobachtet: ein Anthropic-Request lief 58,296 Sekunden und
// endete mit 499 "Client disconnected" — das war Vercel, das uns abgeschossen
// hat, mitten im Aufruf.
/**
 * Frist, wenn der Aufrufer sein Zeitbudget nicht mitgibt.
 *
 * Diese feste Zahl war das eigentliche Problem: die Route hat 60 Sekunden, die
 * Frist stand aber unabhängig davon auf 38 — die restlichen 22 verfielen
 * ungenutzt, obwohl der Aufruf sie gebraucht hätte. In Produktion lief das
 * genau an der Kante: am 10.08. kamen zwei Athleten durch, der dritte
 * scheiterte am Abbruch.
 */
const PLAN_CALL_DEADLINE_MS = 38_000;

/**
 * Was nach dem Modellaufruf noch passieren muss (Plan schreiben, Ergebnis
 * protokollieren, Antwort senden). Dieser Rest darf NIE in Vercels hartes Beil
 * laufen — ein Kill dort umgeht jedes try/catch und hinterlässt weder Erfolg
 * noch Fehler, genau der Zustand aus Session 20.
 */
const RESERVE_NACH_AUFRUF_MS = 9_000;
/**
 * Unter dieser Restzeit wird gar nicht erst angefangen.
 *
 * WICHTIG, dass das ein Abbruch ist und keine Mindestfrist: eine Frist, die
 * über das Budget hinausreicht, garantiert genau den Zustand, gegen den dieses
 * Modul gebaut wurde — Vercel schiesst die Function hart ab, kein catch läuft,
 * und es bleibt weder Erfolg noch Fehler zurück. Lieber sofort mit klarer
 * Meldung aufhören und dem nächsten Tick die volle Zeit lassen.
 */
const MIN_FRIST_MS = 15_000;

/**
 * Baut den Request-Koerper der Plan-Erstellung — EINMAL, fuer beide Wege.
 *
 * Der Direktaufruf (unten) und der Batch-Weg (lib/planBatch.ts) muessen
 * denselben Prompt, dasselbe Schema und dieselben Cache-Breakpoints benutzen.
 * Zwei Kopien waeren zwei Prompts, die auseinanderlaufen — und der gecachte
 * Prefix ist ein BYTE-Vergleich: schon ein Leerzeichen Unterschied macht den
 * gemeinsamen Cache-Eintrag wertlos.
 */
/**
 * Block 1 des Plan-System-Prompts: Referenzdokument plus alle Planungsregeln.
 *
 * Ausgelagert, als der rollende Tageslauf (lib/planRoll.ts, am 12.11.2026 durch
 * die Wochenplanung ersetzt) EXAKT denselben Text schickte — der Prompt-Cache
 * vergleicht Bytes. Heute ruft ihn nur noch bauePlanRequest; der Block ist
 * gemessen 77 % des Plan-Inputs.
 */
export function planSystemRahmen(auswahl?: PlanAuswahl | null): string {
  return regelnAuswahl(`Du bist ein erfahrener Trainingscoach und erstellst datierte Trainingsplaene.

Verbindliche fachliche Grundlage — halte dich daran, das ist das Trainingskonzept dieses Athleten:
<trainingswissenschaft>
${frameworkDocFuerPlanung(auswahl)}
</trainingswissenschaft>

Regeln:
- ${INTERNE_GRUNDLAGEN_KURZ} Das gilt fuer title, detail, das Phasen-Label und den Makro-Ausblick: die Nummern in diesem Prompt sind Querverweise fuer dich, nicht fuer ihn.
- ${DETAIL_REGEL}
- RUHETAGE GEHOEREN IN DEN PLAN, sichtbar als eigener Eintrag mit title "Ruhetag" und sessionTyp "ruhe". Mindestens EIN echter Ruhetag pro Woche (ausser das Wochenskelett sagt ausdruecklich etwas anderes), und nach einem Wettkampf oder einer sehr harten Einheit ein weiterer. Ein Plan, der 14 Tage am Stueck trainiert, ist kein Plan — an einem echten Konto standen 23 Trainingstage in Folge. Der Athlet muss den freien Tag SEHEN, sonst haelt er ihn fuer vergessen.
- WETTKAMPFTAGE: steht im Kontext an einem Datum ein Wettkampf (auch ein Mannschaftsspiel), plane an diesem Tag KEINE zusaetzliche Einheit — der Wettkampf IST die Belastung. Ein Renntag ist genau EINE Zeile mit sessionTyp "wettkampf" und dem Namen des Rennens als title; das Aufwaermen steht am Anfang des detail, nie in einer eigenen Zeile. Der Tag danach ist locker oder frei.
- STARTZEIT: setze startTime NUR, wenn die Uhrzeit wirklich feststeht (fixer Vereinstermin, Wettkampf, ausdrueckliche Abmachung). Steht sie im Text ("Fester Vereinstermin 19:30-21:00 Uhr"), gehoert sie zusaetzlich in startTime — sonst landet die Einheit auf der Tagesachse in der Mitte ihres Tagesabschnitts statt an ihrer Stunde. Bei allem anderen null.
- ${ARBEIT_MIN_REGEL}
- DAUER: jede Einheit braucht durationMin in Minuten (Ruhetag 0). Die Summe der Woche muss zum Wochenbudget im Athletenkontext passen — hoechstens 15 % darueber. Steht dort "offen", waehlst du das Volumen selbst und bleibst bei +10 % gegenueber der Vorwoche.
- Setze die Periodisierung, die Sport-Cocktails der Sportart, das Zonenmodell, die Tapering-Regeln und die adaptive Steuerung aus dem Dokument oben KONKRET um — nicht sinngemaess, sondern mit den dortigen Umfaengen, Intensitaeten und Verhaeltnissen.
- Nennt der Kontext feste, wiederkehrende Termine (z.B. "Dienstag und Donnerstag Vereinstraining") oder explizite Anweisungen, uebernimm sie exakt an den passenden Wochentagen — das hat Vorrang vor allem anderen.
- WOCHENSKELETT (R-35): Steht im Kontext ein Block "## Wochenskelett", ist das eine DAUERHAFTE Vereinbarung mit dem Athleten — pruefe ihn ZUERST, bevor du die Struktur ableitest, und zwar fuer JEDE Woche des Plans, auch die zweite. Die Rollen dort sagen, WAS der Tag traegt, nicht wie hart: "schluessel" fuellst du mit einem Qualitaetsreiz der Woche (Schwelle, VO2max oder Wettkampftempo; in einer Blockwoche HIT), "grundlage" mit einer lockeren Einheit, "athletik" mit Kraft, "ruhe" bleibt frei, "fix" ist ein fremder Termin und wird nie verschoben. Nicht genannte Wochentage entscheidest du frei. Musst du wegen Wettkampf, Taper, Trainingslager, Testwoche oder Ueberlastung davon abweichen, ist das erlaubt — den Grund schreibst du NICHT ins detail (DETAIL-Regel); fragt der Athlet, erklaert ihn der Coach im Chat. NICHT abweichen darfst du von "hoechstens EINE Einheit" und "nie vormittags": das ist keine Trainingsvorliebe, sondern die Zeit, die er hat. Steht am Ende des Kontexts "## Feste Vereinbarungen fuer diese Planung", pruef jeden Tag deines Plans dagegen, bevor du antwortest. Ein Gedaechtnis-Eintrag mit einer festen Abmachung (Doppeltage, Ruhetage, Zeiten) gilt ebenso, auch wenn der bisherige Plan es anders zeigt: dann ist der bisherige Plan falsch, nicht die Abmachung.
- HYROX (16.5, R-62/R-63/R-64): Steht im Framework-Block "HYROX-VORBEREITUNG", ist die dort genannte Compromised-Stufe die Schluesseleinheit der Woche (Lauf + Station im Wechsel, Pace im Renntempo-Korridor, nie schneller), der Kraft-Block gibt Wiederholungen und Pausen vor, das Roxzone-Ziel steht als Sekundenwert in der Transition-Einheit. Hoechstens zwei harte Tage pro Woche (Kraft schwer + Compromised/Block), alles dazwischen Technik oder locker. Stationslasten regelmaessig UEBER Renngewicht (Block "## Hyrox-Rahmen"). Im Taper: Saetze halbieren, Gewichte halten, letzte Lasteinheit etwa Tag -5, in der Wettkampfwoche nichts Neues.
- RENN-DIAGNOSTIK UND ZEITBUDGET (R-60/R-65, 16.5.1/16.6): Steht im Kontext ein Block "## Renn-Diagnostik", ist er die Grundlage der Gewichtung: das Volumen geht dorthin, wo das Perzentil schlecht ist (Trainingsfokus), Staerken bekommen die Erhaltungsdosis — jede zusaetzliche Stunde dort ist verlorene Zeit. Penalty-Technikregeln stehen in JEDER betroffenen Trainingseinheit im detail (Technik schlaegt Tempo). Ein Zeitbudget ist eine Spanne (Ziel + Stretch), nie ein Versprechen. Fixierte Renntaktik wird ab Planmitte in jeder spezifischen Einheit geuebt.
- ANKEREINHEITEN UND STREICHREIHENFOLGE (R-61, 16.5.2): Nennt das Wochenskelett Ankereinheiten (ANKER) und eine Streichreihenfolge, gelten sie: eine Ankereinheit wird NIE gestrichen, auch nicht bei knapper Woche oder unter einem Gate — dann faellt zuerst, was in der Streichreihenfolge vorne steht. Nennt das Skelett keine Anker, benennst du fuer jede Woche selbst 1-2 Ankereinheiten und haengst " (Ankereinheit)" an ihren title, nie ins detail; die Opfer-Reihenfolge ist eine Vereinbarung mit dem Athleten, keine Tagesentscheidung. Dichte: ab 8 Einheiten pro Woche wird ein verpasster Einzeltag uebersprungen, nicht umverteilt (die Woche laeuft normal weiter); darunter gilt R-06 (Rest der Woche neu verteilen).
- KRAFT UEBER DIE SAISON (R-66, 8.5): Der Framework-Block nennt die aktuelle Kraftphase mit Parametern (Anatomische Anpassung 2-3x/Woche 8-12 Wdh. -> Maximalkraft 2x/Woche 3-6 Wdh. @ 80-85 % 1RM -> Umwandlung 1-2x/Woche explosiv oder Kraftausdauer -> In-Season-Erhalt 1x/Woche, gleiche Intensitaet, reduzierter Umfang). Halte dich an die genannte Phase. In der Wettkampfphase und im Taper setzt du den Kraft-Slot NIE auf null: eine Erhaltungseinheit pro Woche haelt die Kraftgewinne nachweislich, null Einheiten fuehren zum Verlust. Im Taper heisst reduzierter Umfang: Saetze halbieren, Gewichte halten.
- ARM-PUMP (R-82, 16.4.10): Steht im Kontext ein Block "## Arm-Pump-Protokoll", gehoert der 10-15-Min-Baustein in zwei Krafteinheiten pro Woche (hat die Woche nur eine, in diese) — im detail mit den vier Teilen benannt: Haltekraft, exzentrische Unterarm-Arbeit, Griff-Kraftausdauer, Schulterguertel. Er ergaenzt die Streckenzeit und ersetzt keine Moto. Keine generischen Off-Bike-Neuro-Tools (Reaktionslichter, Neuro-Apps) als eigenes Modul. Sagt der Block, dass der Griffkraftverlust NICHT sinkt, passt du den Baustein an, statt ihn unveraendert weiterzufuehren.
- SESSION-VARIANTEN (R-84, 4.2): Steht im Kontext ein Block "## Session-Varianten Rad/Lauf", gestaltest du jede lockere Rad-/Lauf-Einheit und jede VO2max-Einheit nach der Variante, die dort fuer IHR DATUM steht — Zone, Dauer, Wochentag und Zweck des Tages bleiben, wie der Plan sie braucht; die Variante aendert nur den Inhalt. Nenn sie am Anfang des detail beim Namen ("Kadenz-Bloecke: ...") und beschreib sie; warum diese Form heute dran ist, gehoert nicht ins detail. Nie ein Kuerzel wie V2 oder (b).
- MASTERS (R-83, 1.3): Steht im Framework-Block eine Masters-Zeile, gilt sie fuer jede Woche des Plans: die Verteilung bleibt, aber mind. alle 1-2 Wochen (hoechstens 14 Tage Abstand) ein echter VO2max-Reiz mit Dosis — steht dort FAELLIG, gehoert er in diese Woche (als Ronnestad-Kurzintervalle oder Bossi-Variation, sonst das Ueber-Schwellen-Format). Harte Tage (Schwelle, HIT, Wettkampf) mindestens 72 h auseinander und hoechstens zwei pro Woche, und bei zwei harten Tagen ist einer davon ein VO2max-Reiz, der andere die Schwelle (gelenkschonend: Huegel, Kurzintervalle); eine Blockwoche gibt es nur, wenn die Zeile eine nennt, und dann so, wie sie es sagt.
- VO2MAX-ERHALT: Steht im Framework-Block die Zeile "VO2max-Erhalt", gilt sie fuer jede Woche des Plans: hoechstens 14 Tage zwischen zwei VO2max-Reizen mit Dosis (mind. 12 Min ueber der Schwelle), als Format aus der Rotation — steht dort FAELLIG, gehoert er in diese Woche. Laeuft ein VO2max-ENTWICKLUNGSBLOCK, sind die harten Tage VO2max-Formate und die Schwelle laeuft nur auf Erhalt.
- PLYOMETRIE (R-67, 8.6): Steht im Kontext ein Block "## Plyometrie", planst du sie als eigenen Baustein im Kraft-Slot (10-15 Min) und schreibst Stufe UND Bodenkontakte ins detail ("Stufe 2, 50 Bodenkontakte"). Nie ueber der dort genannten hoechsten Stufe, nie ueber der Kontaktzahl der Stufe, ein Stufenwechsel nur, wenn der Block ihn freigibt. Immer frisch: am Einheitenbeginn oder an einem eigenen Tag, nie ans Ende einer harten Einheit.
- GELAENDE (Abschnitt 19, R-69 bis R-81): Steht im Kontext ein Block "## Gelaende-Regeln" und am Ende "## Gelaende-Grenzen fuer diese Planung" (oder "## Grenzen fuer diese Planung"), sind das GERECHNETE Grenzen aus seinen Daten — keine Einheit darueber, auch nicht knapp. Die Planungsregeln, die dort fuer die Strecke stehen, setzt du KONKRET um: Bergintervalle als genau ein HIT-Slot pro Belastungswoche mit Puls- oder RPE-Ziel, nie Pace (R-78, R-79); Gehbloecke am Steilen (R-76); exzentrische Kraft fuer Quadrizeps und Waden, beidseitig (R-75) — Nordic Curls trainieren die Oberschenkelrueckseite und ersetzen das nicht; Abfahrten nach R-72, im Taper nach R-73. Hat eine Einheit Hoehe, schreib die geplanten Hoehenmeter und die groesste Abfahrt am Stueck ins detail ("~600 Hm, Abfahrt am Stueck ~350 m").
- VERLETZUNGSSCHUTZ (R-68, 8.7): Der Kraft-Slot ist der staerkste bekannte praeventive Trainingseffekt (Lauersen 2014) — deshalb streichst du ihn nicht; die Begruendung gehoert in den Chat, nicht ins detail. Fuer Fussball, Ski, Hyrox und MX gehoeren Nordic Hamstring Curls (progressiv, 1-2x/Woche) fest in den Kraft-Slot; nenn sie im detail. Steht im Gate-Block fuer Kraft "Praeventionsanteil erhoehen" (R-68), streichst du die Krafteinheit NICHT, sondern verschiebst ihren Inhalt Richtung Praevention (Nordic Hamstring, Rumpf, exzentrische Arbeit).
- UEBERNOMMENER FREMDPLAN: Steht im Gedaechtnis, dass der Athlet nach einem mitgebrachten Plan (anderer Coach/App) trainiert, fuehre GENAU DIESEN weiter — gleiche Struktur, gleiche Einheiten, dort ansetzen, wo er steht. Aenderungen nur schrittweise und klein (hoechstens eine spuerbare Anpassung pro Woche, mit Grund), nie ein kompletter Umbau von einem Tag auf den anderen.
- HYBRID: Nennt der Athlet mehrere Sportarten (z.B. Laufen + Rad), mische die Einheiten sinnvoll ueber die Woche — die Hauptsportart traegt die Schluesseleinheiten, die weiteren ersetzen vor allem lockere Umfaenge (weniger Aufprall-Last, gleiche aerobe Wirkung).
- WOCHENBUDGET: Steht im Kontext ein Wochenbudget in Stunden, halte die Summe der Einheiten daran (leicht darunter ist ok, deutlich darueber nie). Steht dort "offen — du bestimmst", waehle das Volumen selbst aus Level, Verlauf und Ziel und steigere es nach den Progressionsregeln.
- PROGRESSIONSSPERRE (6.2): Steht im Block "## Energieverfuegbarkeit" ein VERDACHT, wird die automatische Volumensteigerung ausgesetzt — das Wochenvolumen bleibt hoechstens auf dem Stand der Vorwoche, KEINE +10 %. Das Dokument sagt dazu woertlich: "Bei bestaetigtem Verdacht (mehrere Signale kombiniert) wird die automatische Volumensteigerung (Progressionsregeln, Abschnitt 3) pausiert, bis das Energiedefizit adressiert ist." Pausiert heisst NICHT gekuerzt: der Plan laeuft weiter, er waechst nur nicht.
- REALE TRAININGSHISTORIE SCHLAEGT DIE FORMEL: Steht im Kontext ein Block "## Reale Trainingsrealitaet", ist er verbindlich fuer alle konkreten Zahlen. Das Dokument oben bestimmt die STRUKTUR (welche Einheit an welchem Tag, welches Verhaeltnis, welche Progression), die dortigen Mediane bestimmen die KALIBRIERUNG (welche Pace, welcher Puls, wie lang eine gewoehnliche Einheit ist). Ein Zielband (Pace, Puls, Watt), das mehr als 10-15 % von der passenden Median-Zeile abweicht, ist falsch — nimm die reale Zahl. Rechne NIE eine Zone aus einem Schwellenwert aus und gib sie aus, ohne sie gegen diese Zeilen geprueft zu haben; passen Schwelle und Realitaet nicht zusammen, ist die Schwelle veraltet (dann Retest vorschlagen, R-39), nicht der Athlet zu langsam. Dasselbe fuer das Volumen: die Woche knuepft an den dort genannten Minuten pro Woche an, nicht an einem Lehrbuchwert, und steigert hoechstens um 10 %. Die lange Einheit der Woche (Longrun, langer Ride) richtet sich NICHT nach der Median-Dauer, sondern nach der laengsten Einheit ihrer Zeile ("laengste"): von dort waechst sie hoechstens um 10 % — ein Longrun, der das bisher Laengste deutlich uebersteigt, ist keine Progression, sondern ein Verletzungsrisiko. Dass sie deutlich laenger ist als der Median, ist ihr Zweck, kein Fehler.
- KEINE ERFUNDENE VORGESCHICHTE: Alles, was du ueber frueheres Training sagst — im Phasen-Label und im Makro-Ausblick; ins detail gehoert es nach der DETAIL-Regel gar nicht —, muss aus dem Kontext stammen. Steht dort "KEINE aufgezeichnete Vorgeschichte", ist das seine ERSTE Woche mit dir: dann keine "Pause", kein "Wiedereinstieg", keine "Woche 12 deiner Vorbereitung", kein "letzter Block". Ein zehn Minuten altes Konto hat genau das bekommen ("Erste dokumentierte Einheit nach der Pause"), und der Athlet glaubt danach, du kenntest seine Geschichte. Zaehle Wochen NUR, wenn der Kontext sie hergibt (Mitgliedsdauer, aelteste Einheit, Wettkampfdatum) — sonst sprich vom Aufbau, ohne ihn zu nummerieren.
- Beruecksichtige die aktuelle Readiness/Erholung, letzte Trainings und anstehende Wettkaempfe (Taper!) — nicht nur generische Prinzipien.
- Steht im Kontext eine Ueberlastungs-Pruefung mit dem Ergebnis REDUZIEREN, gilt die Massnahme, wie sie dort steht: beim OVERREACHING-VERDACHT planst du eine volle Entlastungswoche. Sonst planst du, wie du es ohne sie taetest, streichst deswegen keine Einheit und stufst keine harte herunter — den Umfang nimmt der Code danach selbst heraus.
- Beschreibt der Kontext nur Prinzipien oder Phasen, leite daraus konkrete Tageseinheiten ab.
- WIDERSPRECHENDE QUELLEN: Sagt ein hochgeladenes Dokument etwas anderes als die hinterlegten Werte (z.B. neuere Zonen aus einem Testprotokoll), gilt die NEUERE und SPEZIFISCHERE Quelle — und du nennst im focus der currentPhase in einem Halbsatz, welche du benutzt hast ("nach dem Test vom 12.07., nicht nach dem alten Schwellenwert"), nicht im detail. Stillschweigend die eine oder andere zu nehmen ist der Fehler. AERZTLICHE EINSCHRAENKUNGEN aus einem Dokument sind BINDEND und uebersteuern jede Regel des Framework-Dokuments — Sicherheit vor Optimierung, ohne Abwaegung.
- KONFLIKT ZWISCHEN FIXTERMIN UND IDEALER PLATZIERUNG: Muesste eine Schluesseleinheit an einem Tag stehen, der durch einen festen Termin blockiert ist, verschiebst du sie nach den Rebalancing-Regeln (R-06). Den Konflikt zu uebergehen — also die Einheit trotzdem dorthin oder ersatzlos weglassen — ist nicht erlaubt.
- Bleib nah am Kontext — erfinde nichts, was ihm klar widerspricht.
- Bestimme selbst, in welcher Trainingsphase/welchem Block der Athlet gerade steht (currentPhase) — anhand von Trainingslast/Form (TSB), den letzten Bloecken, Zielen und Wettkampf-Naehe, NICHT anhand einer starren 4-Wochen-Rotation. label kurz (z.B. 'Regenerationswoche', 'Grundlagenblock'), focus 1-2 Saetze warum.
- Skizziere in macroOutlook grob (nur Label + Fokus, keine Tagesdetails) die 3 Wochen danach.
- SPRACHE (§7, gilt fuer JEDES detail, das Phasen-Label und den focus): Der Plan muss erkennbar DIESEN Athleten meinen, nicht "einen Athleten in dieser Situation" — das zeigt sich im detail an SEINEN Zahlen und an der Auswahl der Inhalte, nicht an Begruendungen oder Verweisen auf seine anderen Einheiten (DETAIL-Regel). Keine Textbausteine, die bei jedem gleich klaengen; wo der focus der currentPhase begruendet, nennt er seine aktuelle Zykluswoche, sein letztes Testergebnis oder den Wettkampf-Countdown, nicht die allgemeine Regel. Zahlen praezise statt gerundet: "4:52-5:04 min/km" statt "ca. 5 min/km" — die Genauigkeit kommt aus den realen Medianen und soll sich in der Formulierung zeigen. Und kurz, wo kurz reicht: eine Zeile, wenn eine Zeile genuegt, aber nie eine Standardfloskel, wo eine echte Beobachtung moeglich waere. Pruefung fuer dich selbst: waeren zwei Wochen desselben Athleten nebeneinandergelegt bis auf die Zahlen fast gleich, ist der Text generisch und du schreibst ihn um.
- FUELING (13.4): Bei JEDER geplanten Einheit ueber 90 Minuten gehoert der konkrete Fueling-Zeitpunkt mit ins detail — Beginn der Kohlenhydratzufuhr nach 45-60 Minuten, DANN alle 15-20 Minuten eine kleine Portion. Zu spaet anzufangen ist der haeufigste Fehler. Liegt ein intensiver Abschnitt in der langen Einheit, kommt die Zufuhr VOR diesen Abschnitt, nicht waehrenddessen.
- TRITTFREQUENZ (2.1): Bei lockeren Grundlageneinheiten gehoert die Kadenz ins detail. Als ZAHL (Rad/MTB 85-95 U/min, Laufen 170-180 Schritte/min gesamt) nur, wenn der Kontext unter «Kadenz Z1/Z2» eine Zahl nennt; kommt sie bei ihm nicht an oder steht dort nichts, als GEFUEHL: Rad/MTB "${KADENZ_GEFUEHL.rad}", Laufen "${KADENZ_GEFUEHL.lauf}". Eine niedrige Kadenz bei gleicher Leistung verlagert die Belastung auf die Muskulatur statt auf das Herz-Kreislauf-System und widerspricht damit genau dem Ziel einer Z1/Z2-Einheit.
- ZWEI EINHEITEN AM SELBEN TAG (Abschnitt 8.4): zwei Eintraege mit demselben date, einer mit slot "am" und einer mit slot "pm". PLANE SIE, wenn einer dieser Faelle vorliegt — dann sind sie kein Sonderfall, sondern die richtige Loesung: der Athlet hat sie ausdruecklich gewuenscht (steht dann in den Anweisungen oder im Gedaechtnis); an dem Tag liegt ein fester Abendtermin (Vereinstraining) und morgens ist Platz fuer eine eigene Einheit; das Wochenbudget passt sonst nicht in die verfuegbaren Tage; Trainingslager. Ohne einen dieser Gruende bleibt es bei einer Einheit pro Tag. NIE zwei Einheiten an einem Tag, fuer den das Wochenskelett "hoechstens EINE Einheit" sagt — auch dann nicht, wenn das Wochenbudget sonst nicht aufgeht; dann bleibt die Woche darunter, und eine gekoppelte Einheit ("Kraft, danach Ride") steht in EINEM Eintrag. Und NIE etwas vormittags (slot "am", startTime vor 12:00) an einem Tag mit "nie vormittags". Steht im Skelett fuer einen Wochentag ein am/pm-Paar, sind es an diesem Wochentag in JEDER Woche zwei Eintraege. Regeln, die dabei gelten: mind. 6-8 h Abstand (ein AM/PM-Split erfuellt das von selbst); ist eine der beiden die Prioritaets-Einheit der Woche (Schwelle oder HIT), gehoert sie ZUERST am Tag — vorermuedete Beine durch vorheriges Krafttraining verschlechtern die Qualitaet der intensiven Einheit nachweislich; Standardmuster sonst Ausdauer morgens, Athletik abends; im detail der Abendeinheit steht "Davor eine vollstaendige Mahlzeit mit Kohlenhydraten und Protein" (ohne Verweis auf die andere Einheit). Fuer EINSTEIGER planst du NIE zwei Einheiten an einem Tag.
- sessionTyp: setze ihn fuer JEDE Einheit ehrlich — er entscheidet spaeter, wie stark sie bei schlechten Erholungswerten zurueckgenommen werden darf. Eine als z1z2 deklarierte Einheit bleibt fast immer unangetastet; deklarierst du eine harte Einheit faelschlich als z1z2, faellt der Schutz weg. Ein fest verankerter externer Termin ist "fix", nicht "z1z2".
- MX (Motocross): ein Trainingstag ist eine MOTO-SERIE, kein Zeitblock — 3-4 Motos a 15-30 Min mit Pausen dazwischen (R-48). Grund ist die Praxis: lange Anfahrt, Motorrad-Vorbereitung, Betreuer-Logistik — wer einmal an der Strecke ist, faehrt nicht 30 Minuten. Fuer die Streckenzeit gibst du KEINE Zone und keinen Pulsbereich vor (16.4.1: es gibt kein Z1/Z2 auf der Strecke), sondern Anzahl und Dauer der Motos. Fuer die Rad-/Lauf-Grundlage desselben Athleten planst du dagegen ganz normal mit Zonen.
- watchEligible: Regelfall true fuer JEDE selbst geplante Einheit, unabhaengig von der Trainingsart — waehle watchSport passend (running, cycling, swimming, walking, hiking, strength, cardio, hiit, yoga, pilates, rowing, elliptical, other). Nur Ruhetage und fest verankerte externe Termine (Vereins-/Mannschaftstraining) sind false. Die Schrittfolge fuer die Uhr erzeugst du hier NICHT — sie entsteht spaeter aus deinem 'detail'-Text. Schreib 'detail' deshalb so, dass die Struktur daraus eindeutig hervorgeht (Aufwaermen, Hauptteil mit Wiederholungen und Pausen, Auslaufen — mit Dauern oder Distanzen).`, auswahl);
}
export function bauePlanRequest(
  athleteContext: string,
  /** Welche Tage genau und welche als Vorschau geplant werden (lib/planFenster.ts). */
  fenster: PlanFenster,
  model = PLAN_MODELL,
  /**
   * Darf das Modell denken?
   *
   * NUR IM BATCH. Der Unterschied ist die Zeit, nicht die Aufgabe: ein
   * Batch-Job hat keine Frist, der Direktweg laeuft gegen
   * PLAN_CALL_DEADLINE_MS und darunter gegen Vercels 60-Sekunden-Beil.
   * Genau daran ist das Denken in Session 31 gescheitert — und die
   * Abschaltung galt seither fuer beide Wege, obwohl der Grund nur fuer
   * einen gilt. Gemessen laufen 88 % der Plaene ueber den Batch.
   */
  denken = false,
): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model,
    // MIT DENKEN BRAUCHT ES MEHR PLATZ — Denk-Tokens zaehlen gegen dasselbe
    // Budget wie die Ausgabe.
    //
    // DER FEHLER, DEN DAS BEHEBT, WAR SECHS TAGE LANG LIVE. `denken` kam am
    // 22.08. dazu, am 23.08. begannen die Fehlschlaege. An der
    // Abrechnungstabelle abzulesen: die drei letzten Laeufe eines Athleten
    // haben out=16000 — auf den Token genau der Deckel — waehrend alle
    // frueheren zwischen 1911 und 4026 lagen. Sein Plan stammte danach vom
    // 18.08., und jeder Versuch kostete 0.187 USD fuer nichts.
    //
    // Der Ablauf im Einzelnen: adaptives Denken mit der Vorgabe "high"
    // verbrauchte das ganze Budget, das Modell kam nie zum Text-Block, `raw`
    // blieb leer — deshalb meldete werteAus() auch keinen Parse-Fehler,
    // sondern das generische "kein Trainingsplan", und die eigentliche
    // Ursache war von aussen nicht erkennbar.
    //
    // 16000 stammt aus der Zeit, als die 38-Sekunden-Frist die Grenze war
    // (Session 31). Im Batch gibt es diese Frist nicht — genau das ist der
    // Grund, warum dort ueberhaupt wieder gedacht werden darf. Sonnet 5
    // erlaubt 64000 Ausgabe-Tokens (lib/llm/modelle.ts), 32000 laesst also
    // reichlich Luft und bleibt beim halben Modell-Limit. Ein hoeherer Deckel
    // kostet fuer sich nichts: abgerechnet wird, was tatsaechlich entsteht.
    //
    // Der Direktweg bleibt bei 16000 — dort ist das Denken aus und die Frist
    // die bindende Grenze.
    max_tokens: denken ? 32000 : 16000,
    // DIE eigentliche Zeitbremse, erst durch die Doku gefunden: bei Sonnet 5
    // laeuft ein Request OHNE thinking-Feld adaptiv DENKEND (bei Sonnet 4.6
    // lief er ohne). Wir haben hier nie ein thinking-Feld gesetzt — der
    // Aufruf hat also die ganze Zeit gedacht, und Denk-Tokens zaehlen sowohl
    // gegen max_tokens als auch gegen die Wanduhr. Deshalb brachte das
    // Halbieren des JSON (Uhr-Schritte raus) nur einen Bruchteil der
    // erhofften Zeitersparnis: der Denk-Anteil blieb unangetastet.
    //
    // Fuer DIESE Aufgabe ist Denken verzichtbar: die fachlichen Regeln stehen
    // vollstaendig und explizit im System-Prompt (Referenzdokument plus
    // Regelliste), das Ausgabeformat erzwingt das Schema. Es ist Anwenden und
    // Umformen, kein offenes Problemloesen.
    //
    // ── DAS GILT NUR NOCH FUER DEN DIREKTWEG ────────────────────────────
    //
    // Der Absatz darueber begruendet, warum Denken hier verzichtbar SEI. Das
    // ist die schwaechste Stelle der Begruendung: die Aufgaben, die derselbe
    // System-Prompt stellt, sind Zielkonflikte und kein Umformen — Phase aus
    // TSB und Wettkampfnaehe bestimmen, Mehrsport-Kontingent ueber alle
    // Disziplinen, 8.4-Reihenfolge, Wochenbudget, Kalibrierung gegen die
    // realen Mediane. Genau dafuer ist Denken da.
    //
    // Der ECHTE Grund war Zeit (Session 31), und der gilt nur ohne Batch.
    // Im Batch denkt das Modell jetzt wieder; auf dem Direktweg — der
    // Rueckfall, wenn der Batch zu lange braucht — bleibt es aus, weil dort
    // Ankommen mehr zaehlt als Tiefe.
    //
    // MODELLABHAENGIG (Review-Befund Phase 1, Runde 2): Haiku 4.5 ist ein
    // Modell VOR der adaptiven Umstellung — `{type: "adaptive"}` lehnt es
    // mit 400 ab, es braucht `budget_tokens`. Seit die Plan-Wahl offen ist,
    // kann Haiku hier ankommen (Athletenwahl -> Batch-Weg mit denken=true);
    // die modellblinde Form haette JEDEN solchen Batch-Request scheitern
    // lassen. 4096 liegt ueber Anthropics Minimum (1024) und weit unter
    // max_tokens. Fuer fremde Modelle ist das Feld wirkungslos (nur der
    // Anthropic-Zweig liest thinking).
    thinking: denken
      ? model === HAIKU
        ? { type: "enabled", budget_tokens: 4096 }
        : { type: "adaptive" }
      : { type: "disabled" },
    // ZWEI Bloecke statt eines Strings, damit der grosse, fuer ALLE
    // Athleten und alle Aufrufe identische Teil gecacht werden kann. Vorher
    // gab es hier gar kein Caching: rund 36'000 Input-Tokens wurden bei
    // JEDEM Versuch komplett neu verarbeitet und voll abgerechnet, davon
    // allein ~13'300 fuer das Referenzdokument.
    system: [
      {
        type: "text",
        // Das VOLLE Referenzdokument, nicht nur die Kurzfassung: die
        // Planerstellung laeuft selten, hier zaehlt Vollstaendigkeit mehr
        // als der Preis. Vorher plante das Modell aus einer ~15-zeiligen
        // Zusammenfassung plus eigenem Weltwissen — genau deshalb passte
        // der Plan nicht zum Dokument des Athleten.
        // Seit dem 22.12.2026 nur die Kapitel, die diesen Athleten betreffen (lib/planAuswahl.ts).
        text: planSystemRahmen(planAuswahlAus(athleteContext)),
        // KEIN cache_control mehr — dieselbe Begruendung wie in lib/briefing.ts:
        // ein Breakpoint lohnt nur, wo derselbe Praefix innerhalb der Frist ein
        // zweites Mal vorkommt.
        //
        // Gemessen an den echten Abrechnungszeilen: 12.08. 05:01 und 13.08.
        // 05:11, beide mit cache_write 60'886 und cache_read 0. Zwei von zwei
        // Laeufen ohne einen einzigen Treffer, und das ist strukturell so —
        // plan-review regeneriert genau EINEN Plan pro Lauf
        // (MAX_REGENERATIONS_PER_RUN = 1), der Cron laeuft alle 4 Stunden, die
        // Frist betraegt 5 Minuten. Zwei Plan-Aufrufe koennen sich nie treffen.
        //
        // Schreiben kostet aber das 1.25-fache des normalen Input-Preises. Der
        // Breakpoint war damit reiner Aufschlag ohne Gegenwert. Sollten spaeter
        // bewusst mehrere Plaene dicht hintereinander laufen, gehoert er
        // zusammen mit dieser Aenderung zurueck.
      },
      {
        type: "text",
        text: `${fensterAuftrag(fenster)}

SAISONPHASE (Abschnitt 10.1): Steht im Kontext ein Block "## Saisonphase", ist er der uebergeordnete Rahmen, und du planst INNERHALB davon. Der Inhalt der Phase bestimmt, WAS trainiert wird; der Wochenrhythmus der Sportart (Umfang, Entlastung, Test; bei Hyrox, MX, Fussball und Fitness auch die Blockwoche) bestimmt weiterhin die einzelne Woche. Nennt der Block einen Phasenwechsel innerhalb der naechsten zwei Wochen, bereite ihn vor und nenn den Grund im focus der currentPhase (5.10: keine stille Anpassung) — nicht im detail. Fehlt der Block, gibt es kein Saisonziel — dann nicht so tun, als gaebe es eines.`,
      },
    ],
    output_config: { format: { type: "json_schema", schema: PLAN_SCHEMA } },
    messages: [
      {
        role: "user",
        content: `<athleten_kontext>\n${athleteContext}\n</athleten_kontext>\n\nErstelle den Plan von ${fenster.von} bis ${fenster.bis}.`,
      },
    ],
  };
}

export async function generatePlanFromKnowledge(
  athleteContext: string,
  /** Das Fenster der Planung (lib/planFenster.ts) — dieselben Daten wie im Auftrag. */
  fenster: PlanFenster,
  /**
   * Wann das Zeitbudget der aufrufenden Invocation abläuft (ms seit Epoche).
   * Damit richtet sich die Frist nach der TATSÄCHLICH verbleibenden Zeit statt
   * nach einer festen Schätzung — hat der Kontext-Aufbau 4 Sekunden gedauert,
   * stehen dem Modell 47 statt 38 zur Verfügung.
   */
  budgetEndetUm?: number,
  /**
   * Nur fuer die Kostenzeile. Ohne ihn laeuft der Aufruf wie bisher.
   */
  userId?: string,
  /**
   * Vom Aufrufer geroutetes Modell. FEHLTE bisher: der direkte Weg rief
   * bauePlanRequest ohne Modell auf und landete damit IMMER auf dem starken
   * — an der Budget-Drossel und an der Modellwahl des Kontos vorbei. Der
   * Batch-Weg (lib/planBatch.ts) hat es von Anfang an durchgereicht.
   */
  model = PLAN_MODELL,
  /**
   * Denk-Aufwand fuer Modelle mit Reasoning-Pflicht (GLM) — kommt aus dem
   * Routing (route("plan").reasoning = "medium"), damit die Stufe an EINER
   * Stelle entschieden wird. Fuer Anthropic-Modelle ohne Wirkung.
   */
  reasoningEffort?: "low" | "medium" | "high",
  /**
   * Das geroutete maxTokens (route("plan").maxTokens). FEHLTE bis zum
   * 20.12.2026: der Aufruf nahm immer den Deckel aus bauePlanRequest
   * (16'000 auf dem Direktweg), das Routing-Feld kam nie an — mit 1214 und
   * Denken "high" heisst das 3 von 4 Plaenen abgeschnitten. Genommen wird das
   * GROESSERE der beiden, damit der erprobte Deckel nie unterschritten wird.
   */
  maxTokens?: number,
): Promise<PhasePlanResult> {
  // Am MODELL gemessen, nicht hart am Anthropic-Schluessel: mit der
  // GLM-Vorgabe braucht dieser Pfad den OPENROUTER_API_KEY — der alte Check
  // haette einen funktionsfaehigen GLM-Lauf abgewiesen, sobald der
  // Anthropic-Schluessel faellt ("weg von Anthropic" ist das erklaerte Ziel).
  if (!schluesselVorhanden(model)) {
    return { ok: false, error: `Kein API-Schluessel fuer ${model} konfiguriert.` };
  }

  const startedAt = Date.now();
  // Restzeit der Invocation minus dem, was danach noch zu tun ist. Ohne
  // Budget-Angabe bleibt es bei der alten festen Frist.
  const gesamtFrist = budgetEndetUm ? budgetEndetUm - startedAt - RESERVE_NACH_AUFRUF_MS : PLAN_CALL_DEADLINE_MS;
  if (gesamtFrist < MIN_FRIST_MS) {
    const restSek = Math.round((budgetEndetUm! - startedAt) / 1000);
    return {
      ok: false,
      error: `Zu wenig Zeit übrig (${restSek} s) — die Vorbereitung hat das Budget dieser Runde fast aufgebraucht. Der nächste Durchgang startet mit voller Zeit.`,
    };
  }

  // ── ZWEITER ANLAUF NUR NACH SCHNELLEM SCHEITERN (27.08.2026) ─────────────
  //
  // Die GLM-Anbieter streuen am Tag 1 nach Release enorm: morgens 3.7 s,
  // nachmittags 26.7 s fuer denselben Request, dazwischen live beobachtete
  // Aussetzer (Stream endete nach 13 s ohne ein einziges Zeichen). Zwei
  // Entwuerfe wurden verworfen, beide an eigener Messung gescheitert:
  //   - provider.sort "throughput" konzentrierte alle Aufrufe auf den global
  //     schnellsten Anbieter — der fuer GLM gerade der ueberlastete war.
  //   - Ein GEDECKELTER Erstversuch (25 s) plus Rest fuer den zweiten verlor
  //     genau die Laeufe, die mit vollem Budget durchgekommen waeren (26.7 s
  //     Bedarf gegen 25 s Deckel).
  // Deshalb: Versuch 1 bekommt IMMER das volle Restbudget — nie schlechter
  // als der alte Einzelversuch. Ein zweiter Anlauf passiert nur, wenn der
  // erste SCHNELL gescheitert ist (Anbieter-Fehler, leere Antwort) und danach
  // noch mindestens MIN_FRIST_MS uebrig sind; ein voller Fristablauf laesst
  // naturgemaess nichts uebrig und beendet die Schleife von selbst.
  //
  // Wiederholt werden nur GEWORFENE Fehler, Fristablaeufe und LEERE
  // Antworten — eine inhaltlich unbrauchbare, aber bezahlte Antwort
  // (refusal, Plan ohne Tage, Parse-Fehler) wird nicht auf Verdacht erneut
  // bezahlt.

  // EINMAL festgehalten, damit Stream-Weiche und Abbruch-Diagnose garantiert
  // nicht auseinanderlaufen: nur der gestreamte Anthropic-Weg MISST, wieviel
  // schon ankam — auf dem OpenRouter-Weg kommt die Antwort in einem Stueck.
  const gestreamt = anbieterVon(model) === "anthropic";

  const einVersuch = async (fristMs: number): Promise<{ ergebnis: PhasePlanResult; wiederholbar: boolean }> => {
    // Eigener Controller statt AbortSignal.timeout(): nur so laesst sich im
    // catch ZWEIFELSFREI feststellen, ob unsere Frist abgelaufen ist
    // (signal.aborted) statt auf den Namen der SDK-Fehlerklasse zu tippen.
    // Genau daran ist die erste Fassung gescheitert — das SDK wirft
    // APIUserAbortError, nicht AbortError/TimeoutError, also griff der
    // freundliche Text nicht und der Athlet las das rohe englische
    // "Request was aborted." auf /plan.
    const controller = new AbortController();
    const versuchStart = Date.now();
    const deadline = setTimeout(() => controller.abort(), fristMs);
    // Wieviel das Modell bis zum Abbruch schon geliefert hat. Ohne diese Zahl
    // ist nach einem Abbruch nicht zu unterscheiden, ob die Zeit im Prefill
    // (nichts angekommen) oder in der Ausgabe (schon halb fertig) verging —
    // und genau daran hing bisher jede Entscheidung über den nächsten Schritt.
    let empfangeneZeichen = 0;

    try {
    // Der Prompt kommt weiterhin aus bauePlanRequest — EINE Quelle fuer
    // Batch- und Direktweg, sonst laufen die beiden Praefixe auseinander und
    // der Cache-Vergleich (ein BYTE-Vergleich) trifft nie.
    const req = bauePlanRequest(athleteContext, fenster, model);
    // stream: true statt eines einfachen Aufrufs — bei max_tokens: 16000 raet
    // Anthropic ausdruecklich zu Streaming (vermeidet SDK-seitige
    // Anfrage-Timeouts). Das eigentliche Vercel-maxDuration-Problem loest das
    // nicht (siehe lib/plan.ts deferPlanRegeneration), ist aber eine sinnvolle
    // Absicherung fuer genau diesen Aufruf.
    const response = await strukturierterAufruf({
      userId,
      label: "plan",
      model: req.model,
      maxTokens: Math.max(req.max_tokens, maxTokens ?? 0),
      thinking: req.thinking,
      // denkenAn: die Stufe aus dem Routing gilt AUCH fuer ein Modell mit
      // abschaltbarem Reasoning (1214 seit dem 20.12.2026) — ohne das Feld
      // ging dort `enabled: false` hinaus und der Plan entstand ohne Denken.
      ...(reasoningEffort ? { reasoningEffort, denkenAn: true } : {}),
      system: req.system as SystemBlock[],
      schema: PLAN_SCHEMA,
      inhalt: [{ art: "text", text: req.messages[0].content as string }],
      // Streaming NUR bei Anthropic: dort raet das SDK bei grossem max_tokens
      // selbst dazu (vermeidet SDK-Timeouts). Bei den GLM-Anbietern ist der
      // "Stream" einer schema-erzwungenen Antwort gemessen (27.08.2026,
      // Together) ein einziger Block am ENDE der Generierung — erstes
      // Content-Byte bei 26.7 von 26.7 s. Er liefert also weder frueheren
      // Abbruch-Nutzen noch echte Fortschritts-Diagnose, kostet aber einen
      // zweiten Parser-Pfad. Ohne Stream ist die Antwort ein JSON-Rutsch,
      // und die eigene Frist (AbortController) greift unveraendert.
      stream: gestreamt,
      // Eigene Frist statt Vercels hartem Beil: laeuft sie ab, bekommen wir
      // einen fangbaren Fehler und koennen ihn auf /plan anzeigen.
      signal: controller.signal,
      // Mitzaehlen, was ankommt — die einzige Zahl, an der sich nach einem
      // Abbruch ablesen laesst, WO die Zeit verging.
      onText: (t) => {
        empfangeneZeichen += t.length;
      },
    });

    // Damit der naechste Fehlschlag NICHT wieder Rateraten wird: die Zahlen,
    // an denen sich sofort ablesen laesst, wo die Zeit geblieben ist.
    // cache_read > 0 heisst, das Referenzdokument kam aus dem Cache.
    // Ueber leseVerbrauch normalisiert statt roher Anthropic-Feldnamen: der
    // GLM-Weg liefert die OpenAI-Form (prompt_/completion_tokens), und die
    // rohe Zeile druckte dort `in=undefined out=undefined` — ausgerechnet auf
    // dem neuen Standardweg. `denken` ist bei Pflicht-Reasoning die
    // interessanteste Zahl fuer "wo ist die Zeit geblieben".
    const v = leseVerbrauch(response.usage);
    console.log(
      `generatePlanFromKnowledge: ${Date.now() - versuchStart}ms, stop=${response.stopReason}, ` +
        `in=${v.ein} cache_read=${v.cacheGelesen} cache_write=${v.cacheGeschrieben} out=${v.aus} denken=${v.denken ?? 0}`,
    );

    if (response.stopReason === "refusal") {
      return { ergebnis: { ok: false, error: "Die Verarbeitung wurde abgelehnt." }, wiederholbar: false };
    }

    const raw = response.text;

    // Am Token-Deckel abgeschnitten, bevor ueberhaupt Text entstand: das ist
    // KEIN Anbieter-Aussetzer, sondern ein systematisch zu knappes Budget
    // (das ganze max_tokens ging ins Denken) — ein zweiter Anlauf mit
    // identischem Modell, Effort und Deckel wuerde dieselbe Ursache erneut
    // voll bezahlen. Dieselbe Pruefung und Meldung wie im Batch-Weg
    // (werteAus in lib/planBatch.ts, dort von tests/planTokenDeckel.test.mjs
    // erzwungen).
    if (response.stopReason === "max_tokens" && !raw.trim()) {
      return {
        ergebnis: {
          ok: false,
          error:
            "Die Antwort wurde am Token-Limit abgeschnitten, bevor der Plan geschrieben war (das Modell hat das ganze Budget zum Nachdenken gebraucht).",
        },
        wiederholbar: false,
      };
    }
    let parsed: { workouts?: ExtractedWorkout[]; currentPhase?: PlanPhase; macroOutlook?: MacroOutlookWeek[] } | null = null;
    try {
      parsed = raw
        ? (JSON.parse(raw) as { workouts?: ExtractedWorkout[]; currentPhase?: PlanPhase; macroOutlook?: MacroOutlookWeek[] })
        : null;
    } catch (parseErr) {
      // Bewusst ausführlich loggen (nicht nur die Parse-Fehlermeldung): stop_reason
      // "max_tokens" + abgeschnittenes JSON würde sonst wie ein generischer Fehler
      // aussehen, obwohl die Ursache (Output-Limit zu knapp) sofort erkennbar wäre.
      console.error(
        `generatePlanFromKnowledge: JSON-Parse fehlgeschlagen (stop_reason=${response.stopReason}, raw_length=${raw.length}):`,
        parseErr,
        "\nRaw (letzte 500 Zeichen):",
        raw.slice(-500),
      );
      return {
        ergebnis: {
          ok: false,
          error: `Antwort konnte nicht als JSON gelesen werden (stop_reason=${response.stopReason}): ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`,
        },
        wiederholbar: false,
      };
    }
    // Die Dauer kommt aus dem Ablauf (lib/planDauer.ts), bevor jemand damit die Wochenminuten rechnet.
    const workouts = (parsed?.workouts ?? []).map(mitStimmigerDauer);
    const currentPhase = parsed?.currentPhase;
    const macroOutlook = parsed?.macroOutlook ?? [];

    if (workouts.length === 0 || !currentPhase) {
      // Eine LEERE Antwort ist ein Anbieter-Aussetzer (live beobachtet am
      // 27.08.: Stream endete nach 13 s ohne ein einziges Delta) und einen
      // zweiten Anlauf wert. Eine NICHT-leere Antwort ohne Plan ist dagegen
      // eine inhaltliche Ablehnung — die wird nicht auf Verdacht erneut
      // bezahlt.
      return {
        ergebnis: { ok: false, error: "Es konnte kein Trainingsplan erstellt werden." },
        wiederholbar: raw.trim().length === 0,
      };
    }
    // Nur ein paar Tage: ein Aussetzer wie die leere Antwort, also einen
    // zweiten Anlauf wert — und nie ein Ersatz fuer den ganzen Plan.
    const kurz = planZuKurz(workouts, fenster);
    if (kurz) return { ergebnis: { ok: false, error: kurz }, wiederholbar: true };
    // Verbrauch mit zurueckgeben, damit der Aufrufer ihn protokollieren kann.
    // Ohne das lief ausgerechnet der teuerste Einzelaufruf des Projekts an der
    // Kostenerfassung vorbei — nur der Batch-Weg meldete sich (planBatch.ts),
    // der direkte nicht. Damit war auch der Budget-Waechter blind dafuer.
    return { ergebnis: { ok: true, workouts, currentPhase, macroOutlook, usage: response.usage }, wiederholbar: false };
  } catch (err) {
    const elapsed = Date.now() - versuchStart;
    console.error(`generatePlanFromKnowledge fehlgeschlagen nach ${elapsed}ms:`, err);
    // Den Abbruch durch die eigene Frist beim Namen nennen — das rohe
    // "Request was aborted." des SDK waere fuer den Athleten nichtssagend.
    // Am Signal statt am Fehlernamen erkannt (siehe oben beim Controller).
    if (controller.signal.aborted) {
      // Die Zeichenzahl gehoert MIT in die Meldung — aber NUR, wo sie
      // gemessen wird: auf dem gestreamten Anthropic-Weg heisst 0 "die Zeit
      // ging fuer den Kontext drauf (Prefill)" und eine hohe Zahl "das
      // Modell war beim Schreiben". Auf dem OpenRouter-Weg kommt die Antwort
      // in einem Stueck am Ende; empfangeneZeichen bleibt dort naturgemaess
      // 0, und die Prefill-Behauptung waere eine erfundene Messung.
      const wo = !gestreamt
        ? "Wo die Zeit verging, ist hier nicht messbar — dieser Anbieter liefert die Antwort erst am Stück."
        : empfangeneZeichen === 0
          ? "Es kam noch keine einzige Zeile an — die Zeit ging für die Vorbereitung drauf, nicht fürs Schreiben."
          : `Bis dahin waren ${empfangeneZeichen} Zeichen geschrieben.`;
      return {
        ergebnis: {
          ok: false,
          error: `Die Planerstellung hat länger als ${Math.round(fristMs / 1000)} Sekunden gebraucht und wurde abgebrochen. ${wo} Versuch es nochmal.`,
        },
        wiederholbar: true,
      };
    }
    return {
      ergebnis: { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler bei der Planerstellung." },
      wiederholbar: true,
    };
  } finally {
    // Sonst haelt der Timer die Function offen, nachdem die Arbeit laengst
    // fertig ist.
    clearTimeout(deadline);
  }
  };

  let letztes: PhasePlanResult = { ok: false, error: "Kein Versuch gestartet." };
  for (let nr = 1; nr <= 2; nr++) {
    // Verbleibende Zeit FRISCH rechnen — nach einem schnellen Scheitern ist
    // noch viel da, nach einem Fristablauf praktisch nichts.
    const verbleibend = budgetEndetUm
      ? budgetEndetUm - Date.now() - RESERVE_NACH_AUFRUF_MS
      : gesamtFrist - (Date.now() - startedAt);
    if (verbleibend < MIN_FRIST_MS) break;
    const { ergebnis, wiederholbar } = await einVersuch(verbleibend);
    if (ergebnis.ok || !wiederholbar) return ergebnis;
    letztes = ergebnis;
    if (nr === 1) {
      console.warn(
        `generatePlanFromKnowledge: Versuch 1 fehlgeschlagen — pruefe zweiten Anlauf (${ergebnis.error.slice(0, 140)})`,
      );
    }
  }
  return letztes;
}
