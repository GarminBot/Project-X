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

/**
 * Die Suchbegriffe für den SEO-Experten. Der erste Satz seit dem 18.10.2026;
 * der zweite gemessen am 12.11.2026 für die Schweiz (Google Trends,
 * Google-Suchvorschläge mit gl=ch, Ubersuggest) — Begriffe mit Nachfrage, zu
 * denen sniixx.com noch keinen Artikel hat. marketing-arbeiter/rollen/seo.md
 * nennt denselben Satz für die Routinen.
 */
export const SUCHBEGRIFFE =
  "„Trainingsplan“ und seine Formen: „Trainingsplan erstellen“, „Trainingsplan App“, „KI Trainingsplan“, je Sportart „Trainingsplan Halbmarathon“, „Trainingsplan Marathon“, „Trainingsplan Triathlon“ … " +
  "Gemessen im November 2026 für die Schweiz und noch ohne Artikel: „Hyrox Training“ und „Hyrox Trainingsplan“ (steigend), „individueller Trainingsplan“ und was er kostet (steigend), „Trainingsplan Marathon unter 4 Stunden“, „Trainingsplan 10 km“ (Anfänger, unter 60 und unter 50 Minuten), „Trainingsplan Triathlon“ für Mitteldistanz und olympische Distanz, „Trainingsplan Rennrad“, „Trainingsplan nach Herzfrequenz“, „HRV“ und „VO2max verbessern“, „Zone 2 Training“, „Marathon: die letzte Woche“, „Lauftraining für Anfänger“, „Laufen nach langer Pause“, Schweizer Rennen wie der GP Bern, der Jungfrau-Marathon und die Halbmarathons in Zürich, Luzern und im Aargau.";

/**
 * Was Marke & Recht zurückgibt — die Prüfung im Code (pruefung.ts) meldet es
 * zusätzlich. Nur das Nomen (Begleiter, Trainingsbegleiter, Begleiterin):
 * „Begleiterscheinung“ steht in Trainingsartikeln zu Recht. Kein \b hinter dem
 * Wort, weil \b neben Umlauten eine Grenze sieht.
 */
export const VERBOTENES_WORT = /\S*begleiter(?:in|innen)?(?![a-zäöüß])/i;
