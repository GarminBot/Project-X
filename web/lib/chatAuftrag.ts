// Das Gespraech der letzten Tage fuer die PLANUNG.
//
// ── WARUM (22.12.2026) ─────────────────────────────────────────────────────
//
// Der Neuaufbau las Profil, Skelett, Daten und Gedaechtnis, aber nie das Gespraech. Was der
// Athlet und der Coach am Nachmittag abmachten ("26. und 27. kein MX, am 26. dafuer Kraft"),
// kannte der Lauf am naechsten Morgen nur, wenn der Coach es zusaetzlich irgendwo eingetragen
// hatte. Sonst plante er darueber hinweg, und fuer den Athleten sah es nach Vergessen aus.
//
// Woertlich statt zusammengefasst: eine Zusammenfassung waere ein weiterer Modellaufruf, der
// etwas weglassen kann. Gedeckelt, das Neueste bleibt.

import { ohneCodeMarker } from "./chatMarker";
import { getCoachMessageRows } from "./repo";
import { zeitzoneOderZurich } from "./time";

/** Dasselbe Fenster, das der Coach im Chat sieht. */
export const CHAT_AUFTRAG_TAGE = 4;
export const CHAT_AUFTRAG_MAX = 8_000;
const ATHLET_MAX = 1_500;
/** Von der Antwort des Coachs genuegen Anfang (was er tut) und Ende (was er offen laesst). */
const COACH_ANFANG = 200;
const COACH_ENDE = 80;

type Nachricht = { role: string; content: string; createdAt: Date };

/** Ohne Marker, ohne den Hinweis, den der Code bis zum 23.12.2026 an ein Foto haengte (seither lib/fotoHinweis.ts). */
function rein(text: string): string {
  return ohneCodeMarker(text)
    .replace(/\[\[[^\]]*\]\]/g, "")
    .replace(/\(Hinweis für dich:[^)]*\)/g, "")
    .replace(/\(Foto ohne Text geschickt\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function gekuerzt(text: string, athlet: boolean): string {
  if (athlet) return text.length > ATHLET_MAX ? `${text.slice(0, ATHLET_MAX)} […]` : text;
  return text.length > COACH_ANFANG + COACH_ENDE + 20 ? `${text.slice(0, COACH_ANFANG)} […] ${text.slice(-COACH_ENDE)}` : text;
}

/** Der Block fuer den Auftrag, oder "" wenn der Athlet nichts geschrieben hat. */
export function chatAuftrag(nachrichten: readonly Nachricht[], zone = "Europe/Zurich"): string {
  const alle = nachrichten.map((m) => ({ athlet: m.role === "user", text: rein(m.content), am: m.createdAt }));
  // Vom Coach nur, was direkt vor oder nach einer Nachricht des Athleten steht: ein Morgengruss,
  // auf den er nichts sagte, ist kein Gespraech.
  const gespraech = alle.filter((m, i) => m.text && (m.athlet || alle[i - 1]?.athlet || alle[i + 1]?.athlet));
  if (!gespraech.some((m) => m.athlet)) return "";
  const zeit = new Intl.DateTimeFormat("de-CH", { timeZone: zone, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const zeilen: string[] = [];
  let zeichen = 0;
  for (const m of [...gespraech].reverse()) {
    const zeile = m.athlet ? `[${zeit.format(m.am)}] ATHLET: ${gekuerzt(m.text, true)}` : `  Coach: ${gekuerzt(m.text, false)}`;
    if (zeichen + zeile.length > CHAT_AUFTRAG_MAX) break;
    zeilen.unshift(zeile);
    zeichen += zeile.length + 1;
  }
  return (
    `\n\n## Das Gespräch der letzten ${CHAT_AUFTRAG_TAGE} Tage (wörtlich, das Neueste zuletzt)\n` +
    "Was ihr hier abgemacht habt, gilt für jeden Tag dieses Plans, auch wenn es sonst nirgends steht. Bei zwei Aussagen zum selben Thema gilt die spätere, " +
    "und das Gespräch geht älteren Einträgen aus Gedächtnis, Anweisungen und Dokumenten vor. " +
    "Keine Abmachung sind Fragen, verworfene Ideen und Vorschläge des Coachs, denen der Athlet nicht zugestimmt hat. " +
    "Die Sicherheitsregeln (Krankheit, Beschwerden, Abstände, Grenzen des Umfangs) stehen darüber.\n" +
    zeilen.join("\n")
  );
}

/** Der Block fuer EINEN Athleten. Wirft nie: ohne Gespraech entsteht der Plan wie bisher. */
export async function chatAuftragFuer(userId: string, zone?: string | null): Promise<string> {
  try {
    const seit = new Date(Date.now() - CHAT_AUFTRAG_TAGE * 86_400_000);
    return chatAuftrag(await getCoachMessageRows(userId, seit), zeitzoneOderZurich(zone));
  } catch (err) {
    console.error(`Plan ${userId}: das Gespraech ist nicht lesbar — der Plan entsteht ohne es:`, err);
    return "";
  }
}
