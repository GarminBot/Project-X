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

import Anthropic from "@anthropic-ai/sdk";
import { sliceSteppedByUserTurns, type StoredMessage } from "./conversation";
import { HAIKU } from "./modelRouting";
import { protokolliereNutzung } from "./usage";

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
  "für den Coach selbst. Behalte NUR, was für spätere Antworten wichtig bleibt: offene Zusagen, " +
  "vereinbarte Änderungen am Training, genannte Beschwerden oder Einschränkungen, Vorlieben, " +
  "und woran der Athlet gerade arbeitet. Lass Small Talk, Bestätigungen und alles weg, was " +
  "erledigt ist. Schreibe in Stichpunkten, höchstens 8 Zeilen, kein Vorwort.";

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
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;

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
    const client = new Anthropic({ apiKey: key });
    const r = await client.messages.create({
      model: HAIKU,
      max_tokens: ZUSAMMENFASSUNG_MAX_TOKENS,
      // Reine Verdichtung nach fester Vorgabe — Denken bringt hier nichts und
      // wuerde das knappe Token-Budget auffressen.
      thinking: { type: "disabled" },
      system: VERDICHTUNGS_PROMPT,
      messages: [{ role: "user", content: eingabe }],
    });
    await protokolliereNutzung({ userId, model: HAIKU, label: "verdichtung", usage: r.usage });
    const text = r.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    return text || null;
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
export function renderZusammenfassung(zusammenfassung: string | null): string {
  if (!zusammenfassung) return "";
  return `## Früher im Gespräch (verdichtet)\n${zusammenfassung}\n`;
}
