/**
 * Die Wortwahl nach aussen — an EINER Stelle, weil sie in mehreren
 * Anweisungen steht: in den Regeln für alle Rollen (prompt.ts, auch für die
 * Routinen über das Abo), beim SEO-Experten, bei Marke & Recht und im Wissen.
 *
 * Fynn, 18.10.2026: "nach Begleiter sucht niemand. Ersetzen durch Wörter,
 * welche benutzt werden, wie Trainingsplan." Gemessen über die Vorschläge der
 * Google-Suche (hl=de, gl=ch): zu „trainingsbegleiter“ kein einziger, zu
 * „trainingsplan“ Dutzende („erstellen“, „app“, „ki trainingsplan“,
 * „halbmarathon“, „garmin“).
 *
 * Diese Datei ist die einzige unter web/lib, die das Wort nennen darf
 * (tests/wortwahl.test.mjs) — hier steht es als das, was man NICHT schreibt.
 * Ohne Importe, damit jede Rolle es lesen kann, ohne einen Kreis zu bauen.
 */

/** Ein Satz für die Regeln aller Rollen. */
export const WORTWAHL_REGEL =
  "Für das Produkt die Wörter, nach denen gesucht wird: „Trainingsplan“, „Trainingsplan-App“, „Coach“ — nie „Begleiter“ oder „Trainingsbegleiter“.";

/** Die Suchbegriffe für den SEO-Experten. */
export const SUCHBEGRIFFE =
  "„Trainingsplan“ und seine Formen: „Trainingsplan erstellen“, „Trainingsplan App“, „KI Trainingsplan“, je Sportart „Trainingsplan Halbmarathon“, „Trainingsplan Marathon“, „Trainingsplan Triathlon“ …";

/**
 * Was Marke & Recht zurückgibt — die Prüfung im Code (pruefung.ts) meldet es
 * zusätzlich. Nur das Nomen (Begleiter, Trainingsbegleiter, Begleiterin):
 * „Begleiterscheinung“ steht in Trainingsartikeln zu Recht. Kein \b hinter dem
 * Wort, weil \b neben Umlauten eine Grenze sieht.
 */
export const VERBOTENES_WORT = /\S*begleiter(?:in|innen)?(?![a-zäöüß])/i;
