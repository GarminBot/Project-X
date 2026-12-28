/**
 * Die Wortwahl nach aussen — an EINER Stelle.
 *
 * Fynn, 18.10.2026: "nach Begleiter sucht niemand. Ersetzen durch Wörter,
 * welche benutzt werden, wie Trainingsplan." Gemessen über die Vorschläge der
 * Google-Suche (hl=de, gl=ch): zu „trainingsbegleiter“ kein einziger, zu
 * „trainingsplan“ Dutzende („erstellen“, „app“, „ki trainingsplan“,
 * „halbmarathon“, „garmin“).
 *
 * Diese Datei ist die einzige unter web/lib, die das Wort nennen darf
 * (tests/wortwahl.test.mjs) — hier steht es als das, was man NICHT schreibt.
 *
 * Die Prüfung im Code (pruefung.ts) meldet es. Nur das Nomen (Begleiter,
 * Trainingsbegleiter, Begleiterin): „Begleiterscheinung“ steht in
 * Trainingsartikeln zu Recht. Kein \b hinter dem Wort, weil \b neben Umlauten
 * eine Grenze sieht.
 */
export const VERBOTENES_WORT = /\S*begleiter(?:in|innen)?(?![a-zäöüß])/i;
