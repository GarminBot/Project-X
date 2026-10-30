// Die Nachfass-Runde der beiden Chat-Schleifen (lib/chatbot.ts und
// app/api/coach/route.ts): was in die Runde geht, und was danach beim
// Athleten ankommt.
//
// ── WARUM ES DIESE DATEI GIBT ──────────────────────────────────────────────
// Erkennt der Code nach einer Antwort, dass ein Werkzeug fehlt (Plan:
// lib/engines/planAbsicht.ts, Essen: lib/engines/essAbsicht.ts), fasst er
// EINMAL nach. Bis zum 29.10.2026 endete jeder Nachsatz mit "Ist wirklich
// nichts einzutragen, antworte normal weiter" — und die Antwort dieser
// Runde ersetzte die vorige ganz. War das Nachfassen ein Fehlalarm, schrieb
// das Modell eine neue Antwort auf den Hinweis statt auf den Athleten:
// Sabrina meldete, sie habe ihre Einheiten nachgeholt; der Coach trug den
// Lauf ein und bestaetigte es, das Nachfassen hielt die Bestaetigung fuer
// eine erfasste Mahlzeit, und sie las "Ich habe von dir gerade keine
// Mahlzeit notiert".
//
// Jetzt antwortet das Modell in dem Fall nur mit UNVERAENDERT, und der Code
// schickt die vorige Antwort. Ein Fehlalarm kostet damit einen kurzen
// Aufruf, aber nie mehr die Antwort.
//
// Dritter Anlass seit dem 30.10.2026: das WOCHENSKELETT. Am 29.10. schrieb der
// Coach Fynn "Di und Do sind aus dem Wochenskelett raus", und beide standen
// weiter drin — der Aufruf hatte nur den Mittwoch getragen. Die Behauptung
// ist pruefbar (lib/engines/skelettBehauptung.ts), also wird sie geprueft.

import type { TrainingSkeleton } from "@/db/schema";
import { ESS_BEHAUPTUNG_NACHFASSEN, ESS_NACHFASSEN, type EssNachfassGrund } from "./essAbsicht";
import { PLAN_BEHAUPTUNG_NACHFASSEN, PLAN_NACHFASSEN, type PlanNachfassGrund } from "./planAbsicht";
import { skelettNachfassHinweis, skelettWiderspruch, type SkelettWiderspruch } from "./skelettBehauptung";

/**
 * Offen beim Plan: true/"vereinbart" (der Athlet hat eine Aenderung
 * angekuendigt), "behauptet" (nur die Antwort klingt nach einer vollzogenen
 * Aenderung, lib/engines/planAbsicht.ts TEIL 2), false/null (nichts offen).
 * Ein Boolean bleibt erlaubt — so riefen es die Schleifen bis zum 30.10.
 */
type PlanOffen = boolean | PlanNachfassGrund | null;

/** Das Zeichen, mit dem das Modell sagt: es bleibt bei der vorigen Antwort. */
export const UNVERAENDERT = "[unveraendert]";
// Auch mit Markdown-Escape ("\[unveraendert\]") und mit Umlaut.
const ZEICHEN = /\\?\[\s*unver(?:ae|ä)ndert\s*\\?\]/i;
const ZEICHEN_ALLE = new RegExp(ZEICHEN.source, "gi");
// Ohne Klammern zaehlt es nur, wenn sonst nichts dasteht ("Unverändert.").
const NUR_DAS_WORT = /^[\s\W]*unver(?:ae|ä)ndert[\s\W]*$/i;

/** Der Schluss jedes Nachsatzes — einmal, auch wenn Plan und Essen zusammen offen sind. */
export const NACHFASS_SCHLUSS =
  `Ist nach diesem Hinweis nichts einzutragen UND stimmt deine vorige Antwort so, antworte NUR mit ${UNVERAENDERT} ` +
  "— dann geht sie unveraendert an den Athleten. Behauptet sie etwas, das nicht passiert ist, schreib sie neu. " +
  "Schreib dem Athleten nie ueber diesen Hinweis.";

type NachfassAnlass = {
  planOffen: PlanOffen;
  essGrund: EssNachfassGrund | null;
  /** Die Antwort widerspricht dem gespeicherten Wochenskelett (pruefeSkelettBehauptung). */
  skelett?: SkelettWiderspruch | null;
};

/** Der ganze Nachsatz fuer die Runde. */
export function nachfassNotiz(p: NachfassAnlass): string {
  return [
    p.planOffen === "behauptet" ? PLAN_BEHAUPTUNG_NACHFASSEN : p.planOffen ? PLAN_NACHFASSEN : "",
    p.essGrund === "erzaehlt" ? ESS_NACHFASSEN : p.essGrund === "behauptet" ? ESS_BEHAUPTUNG_NACHFASSEN : "",
    p.skelett ? skelettNachfassHinweis(p.skelett) : "",
    NACHFASS_SCHLUSS,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Fuer die Diagnose-Spur (coach_last_turn): warum nachgefasst wurde. */
export function nachfassGrund(p: NachfassAnlass): string {
  return [
    p.planOffen === "behauptet" ? "plan-behauptet" : p.planOffen ? "plan" : "",
    p.essGrund ? `essen-${p.essGrund}` : "",
    p.skelett ? "skelett" : "",
  ]
    .filter(Boolean)
    .join("+");
}

/**
 * Widerspricht die Antwort dem gespeicherten Wochenskelett?
 *
 * `ladeSkelett` liest den Stand NACH den Werkzeugen dieses Zuges und wird nur
 * gerufen, wenn die Antwort das Skelett ueberhaupt nennt — sonst kostet die
 * Pruefung nichts. Ist der Stand nicht lesbar, wird nichts behauptet.
 */
export async function pruefeSkelettBehauptung(
  antwortText: string,
  ladeSkelett: () => Promise<TrainingSkeleton | null>,
): Promise<SkelettWiderspruch | null> {
  if (!/skelett/i.test(antwortText)) return null;
  const stand = await ladeSkelett().catch(() => undefined);
  return stand === undefined ? null : skelettWiderspruch(antwortText, stand);
}

const hatZeichen = (text: string): boolean => ZEICHEN.test(text) || NUR_DAS_WORT.test(text);

/** Das Zeichen heraus — es erreicht den Athleten nie, auf keinem Weg. */
export function ohneUnveraendert(text: string): string {
  if (NUR_DAS_WORT.test(text)) return "";
  return ZEICHEN.test(text) ? text.replace(ZEICHEN_ALLE, "").trim() : text;
}

/**
 * Was nach der Nachfass-Runde beim Athleten ankommt.
 *
 * Lief seit dem Hinweis KEIN Werkzeug, gilt bei UNVERAENDERT (oder einer
 * leeren Antwort) die Antwort VOR dem Nachfassen. Lief eines (log_meal,
 * edit_planned_workouts), ist die alte Antwort veraltet — im Ess-Fall stuende
 * dort die selbst hochgerechnete Tagessumme, die der Hinweis gerade verbietet.
 * Dann wird nur das Zeichen entfernt; bleibt nichts, schreibt der
 * Abschluss-Aufruf der Schleife die Antwort.
 */
export function antwortNachNachfassen(
  vorher: string,
  nachher: string,
  werkzeugeSeitHinweis = 0,
): { text: string; unveraendert: boolean } {
  if (werkzeugeSeitHinweis > 0) return { text: ohneUnveraendert(nachher), unveraendert: false };
  const zeichen = hatZeichen(nachher);
  if ((zeichen || !nachher.trim()) && vorher.trim()) return { text: vorher, unveraendert: true };
  return { text: zeichen ? ohneUnveraendert(nachher) : nachher, unveraendert: zeichen };
}
