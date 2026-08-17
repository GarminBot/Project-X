// History-Management: rollendes Fenster + einmalig verdichtete Vorgeschichte.
//
// PROBLEM: der Chatverlauf ist der einzige Teil des Kontexts, der unbegrenzt
// waechst. Der gecachte Prefix (System + Werkzeuge) ist konstant, der
// Athletenkontext ist gedeckelt — der Verlauf nicht. In der Messung vom
// 09.08. gingen ueber zwei Aufrufe 45'250 Input-Tokens raus; der Verlauf ist
// der Posten, der das erklaert.
//
// LOESUNG, zweistufig:
//   1. Die letzten Wortwechsel gehen im Original mit — gestuft geschnitten,
//      damit der Cache-Prefix zwischen den Stufen byte-identisch bleibt
//      (siehe lib/conversation.ts), zusaetzlich hart auf ~2'000 Tokens
//      gedeckelt.
//   2. Alles davor wird EINMAL zu einer Kurzfassung verdichtet und statt der
//      Roh-Historie mitgeschickt.
//
// WANN NEU VERDICHTET WIRD: nur wenn wirklich Wortwechsel aus dem Fenster
// fallen — nicht bei jeder Nachricht. Das ist der Punkt, an dem
// History-Management sonst mehr kostet als es spart: ein zusaetzlicher
// Modellaufruf pro Nachricht gegen ein paar hundert gesparte Input-Tokens
// waere ein Verlustgeschaeft.

import { sliceSteppedByUserTurns, type StoredMessage } from "./conversation";
import { frageModell } from "./llm/aufruf";
import { HAIKU } from "./modelRouting";

/**
 * Modell fuer die Verdichtung.
 *
 * ERSTER KANDIDAT FUER DEN ZWEITEN ANBIETER — bewusst dieser: die Kurzfassung
 * sieht nie ein Athlet, sie ist eine reine Umformung nach fester Vorgabe, und
 * sie laeuft schon heute auf dem billigen Modell. Faellt sie schlechter aus,
 * merkt es niemand ausser uns in der Kostenuebersicht; faellt sie ganz aus,
 * bleibt die alte Fassung stehen (siehe verdichte()).
 *
 * Umschaltbar ohne Deploy: COACH_VERDICHTUNGS_MODELL. Eine ID mit
 * Schraegstrich geht ueber OpenRouter, eine ohne direkt an Anthropic.
 */
export const VERDICHTUNGS_MODELL = process.env.COACH_VERDICHTUNGS_MODELL || HAIKU;

/** Obergrenze fuer die Roh-Historie im Kontext. */
export const HISTORIE_MAX_TOKENS = 2000;
/** Obergrenze fuer die verdichtete Vorgeschichte. */
export const ZUSAMMENFASSUNG_MAX_TOKENS = 300;

/**
 * Grobe Token-Schaetzung aus der Zeichenzahl.
 *
 * EHRLICH: das ist eine Schaetzung, kein Messwert — `count_tokens` braeuchte
 * einen gueltigen API-Schluessel. Der Faktor 3.6 stammt aus den Messungen
 * dieses Projekts und liegt eher zu NIEDRIG (ein Vergleich mit einer echten
 * Abrechnung ergab rund 70 % Untererfassung). Fuer eine Obergrenze ist das
 * die richtige Richtung: sie greift dann eher zu frueh als zu spaet.
 */
export function schaetzeTokens(text: string): number {
  return Math.ceil(text.length / 3.6);
}

export type VerlaufsEintrag = StoredMessage & { createdAt: Date };

export type Verlaufsfenster = {
  /** Was im Original mitgeht. */
  fenster: StoredMessage[];
  /** Aelteste Nachricht im Fenster — der Schnittpunkt. */
  schnittAb: Date | null;
  /** Was davor liegt und verdichtet gehoert. */
  davor: VerlaufsEintrag[];
  /**
   * Der GESTUFTE Schnittpunkt — bewegt sich nur in Spruengen.
   *
   * Wofuer: `schnittAb` kommt aus dem zweiten, token-basierten Schnitt und
   * wandert dadurch bei praktisch jeder Nachricht ein Stueck weiter. Wird die
   * Verdichtung daran festgemacht, laeuft sie fast jedes Mal (gemessen am
   * 11.08.: 13 Verdichtungen bei 14 Athleten-Nachrichten). Fuer die FRAGE
   * "muss neu verdichtet werden?" ist deshalb dieser Wert der richtige: er
   * springt nur, wenn wirklich ein Wortwechsel aus dem Fenster faellt.
   */
  stufenSchnitt: Date | null;
};

/**
 * Schneidet den Verlauf: gestuft nach Wortwechseln, dann hart nach Tokens.
 *
 * Die zweite Stufe ist noetig, weil ein Wortwechsel beliebig lang sein kann —
 * sechs Nachrichten mit je einem hochgeladenen Plan sind kein kleines Fenster.
 */
export function schneideVerlauf(verlauf: VerlaufsEintrag[]): Verlaufsfenster {
  const gestuft = sliceSteppedByUserTurns(verlauf);
  // Von hinten auffuellen, bis das Token-Budget erreicht ist.
  let tokens = 0;
  let ab = gestuft.length;
  for (let i = gestuft.length - 1; i >= 0; i--) {
    const t = schaetzeTokens(gestuft[i].content);
    // Mindestens die letzte Nachricht bleibt immer drin, auch wenn sie allein
    // schon ueber dem Budget liegt — sonst gaebe es gar keinen Verlauf.
    if (tokens + t > HISTORIE_MAX_TOKENS && i < gestuft.length - 1) break;
    tokens += t;
    ab = i;
  }
  const fenster = gestuft.slice(ab);
  const schnittAb = fenster[0]?.createdAt ?? null;
  const davor = schnittAb ? verlauf.filter((m) => m.createdAt < schnittAb) : verlauf;
  return {
    fenster: fenster.map((m) => ({ role: m.role, content: m.content })),
    schnittAb,
    davor,
    stufenSchnitt: gestuft[0]?.createdAt ?? null,
  };
}

const VERDICHTUNGS_PROMPT =
  "Du verdichtest den bisherigen Verlauf eines Trainingscoach-Gesprächs zu einer Kurzfassung " +
  "für den Coach selbst. Behalte NUR, was für spätere Antworten wichtig bleibt: genannte " +
  "Beschwerden oder Einschränkungen, Vorlieben und Abneigungen, wiederkehrende Umstände, " +
  "und woran der Athlet gerade arbeitet. Lass Small Talk, Bestätigungen und alles weg, was " +
  "erledigt ist. Schreibe in Stichpunkten, höchstens 8 Zeilen, kein Vorwort.\n\n" +
  // ── KEINE PLAN-INHALTE IN DIE KURZFASSUNG ────────────────────────────────
  //
  // Hier stand vorher ausdruecklich "vereinbarte Aenderungen am Training"
  // behalten. Das war der Fehler: die Kurzfassung wird EINMAL geschrieben und
  // danach nur noch fortgeschrieben — sie traegt kein Datum, verfaellt nie,
  // und sie ueberlebt jede spaetere Planaenderung. Ein Satz wie "Di/Do Easy
  // Run morgens plus Kraft abends vereinbart" steht dann noch Wochen im
  // Kontext, waehrend im Plan laengst etwas anderes steht. Genau so entsteht
  // "der Bot sagt Sachen, die schon laenger nicht mehr im Plan stehen".
  //
  // Der Plan selbst steht ohnehin vollstaendig und aktuell im Kontext. Die
  // Kurzfassung muss ihn nicht wiederholen — sie darf es nicht.
  "WICHTIG: Schreibe KEINE konkreten Trainingsinhalte, Wochentage, Einheiten oder Planänderungen " +
  "hinein. Der aktuelle Trainingsplan steht dem Coach ohnehin vollständig zur Verfügung; eine " +
  "hier festgehaltene Planaussage veraltet und widerspricht ihm später. Halte nur fest, was der " +
  "Plan nicht zeigt: wie es dem Athleten geht, was er mag oder meidet, was ihn gerade beschäftigt.";

/**
 * Verdichtet die Vorgeschichte. Gibt null zurueck, wenn es nichts zu
 * verdichten gibt oder der Aufruf scheitert (dann bleibt die alte Fassung
 * stehen — eine fehlende Kurzfassung ist besser als eine falsche).
 */
export async function verdichte(
  userId: string,
  davor: VerlaufsEintrag[],
  bisherige: string | null,
): Promise<string | null> {
  if (davor.length === 0) return null;
  // Ein Schluessel muss da sein — welcher, entscheidet VERDICHTUNGS_MODELL.
  // Bei einem Rueckfall auf Claude braucht es zusaetzlich den Anthropic-Key,
  // deshalb reicht hier die Oder-Pruefung.
  if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENROUTER_API_KEY) return null;

  const roh = davor
    .map((m) => `${m.role === "user" ? "Athlet" : "Coach"}: ${m.content}`)
    .join("\n")
    // Der Verlauf kann sehr lang sein; fuer die Verdichtung reicht das
    // Neueste, und der Rest steckt bereits in der bisherigen Kurzfassung.
    .slice(-12000);

  const eingabe = bisherige
    ? `<bisherige_kurzfassung>\n${bisherige}\n</bisherige_kurzfassung>\n\n` +
      `<neu_dazugekommen>\n${roh}\n</neu_dazugekommen>\n\n` +
      "Führe beides zu EINER Kurzfassung zusammen. Was in der bisherigen Kurzfassung inzwischen erledigt ist, fällt weg."
    : `<verlauf>\n${roh}\n</verlauf>`;

  try {
    const r = await frageModell({
      userId,
      label: "verdichtung",
      model: VERDICHTUNGS_MODELL,
      maxTokens: ZUSAMMENFASSUNG_MAX_TOKENS,
      system: VERDICHTUNGS_PROMPT,
      frage: eingabe,
      // Reine Verdichtung nach fester Vorgabe — Denken bringt hier nichts und
      // wuerde das knappe Token-Budget auffressen. (Gilt nur fuer Claude;
      // OpenRouter-Aufrufe denken in aufruf.ts grundsaetzlich nicht.)
      thinking: { type: "disabled" },
    });
    return r.text || null;
  } catch (err) {
    console.error("Verlaufs-Verdichtung fehlgeschlagen:", err);
    return null;
  }
}

/**
 * Rendert die Kurzfassung als Kontext-Block.
 *
 * Bewusst als eigener Block und nicht als Pseudo-Nachricht im Verlauf: eine
 * erfundene assistant-Zeile wuerde die Rollen-Abwechslung stoeren, die
 * lib/conversation.ts gerade erst geradezieht.
 */
export function renderZusammenfassung(zusammenfassung: string | null, stand?: Date | null): string {
  if (!zusammenfassung) return "";
  // ── DAS DATUM GEHOERT DAZU ───────────────────────────────────────────────
  //
  // Ohne Datum liest sich die Kurzfassung wie eine Aussage ueber HEUTE. Sie
  // ist aber ein Rueckblick, teils Wochen alt, und sie wird nur fortgeschrieben
  // statt neu bewertet. Dieselbe Regel gilt seit Session 45 schon fuer die
  // Gedaechtnis-Eintraege; die Kurzfassung war die letzte undatierte Quelle im
  // Kontext.
  const datum = stand ? ` — Stand ${stand.toISOString().slice(0, 10)}` : "";
  return (
    `## Früher im Gespräch (verdichtet${datum})\n` +
    `Rückblick, nicht der aktuelle Stand. Für alles zum Training gilt der Trainingsplan-Block, nicht diese Zeilen.\n` +
    `${zusammenfassung}\n`
  );
}
