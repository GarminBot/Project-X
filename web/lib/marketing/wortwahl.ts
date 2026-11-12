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
 * der Rest gemessen am 12.11.2026 für die Schweiz (Google Trends,
 * Google-Suchvorschläge mit gl=ch, Ubersuggest, Search Console) — Begriffe
 * mit Nachfrage, zu denen sniixx.com noch keinen Artikel hat, in der
 * Reihenfolge der Vorschläge aus ANLEITUNG-SEO.md. Seit demselben Tag hat
 * jede Sportart eine Seite unter /trainingsplan; „Trainingsplan Rennrad“
 * und „Hyrox Trainingsplan“ sind damit keine offenen Artikel mehr.
 * marketing-arbeiter/rollen/seo.md nennt denselben Wortlaut für die Routinen.
 */
export const SUCHBEGRIFFE =
  "„Trainingsplan“ und seine Formen: „Trainingsplan erstellen“, „Trainingsplan App“, „KI Trainingsplan“, je Sportart „Trainingsplan Halbmarathon“, „Trainingsplan Marathon“, „Trainingsplan Triathlon“ … " +
  "Gemessen im November 2026 für die Schweiz und noch ohne Artikel: „Trainingsplan 10 km“ (Anfänger, unter 60 und unter 50 Minuten), „Trainingsplan Marathon unter 4 Stunden“, „Joggen für Anfänger“ (wie oft, wie lange, welcher Puls), „Laufen nach langer Pause“, „Zone 2 Training“ (Puls, Dauer, wie oft), „VO2max verbessern“ (welcher Wert gut ist, warum er sinkt), „HRV“ im Training, „Tapering“ vor Halbmarathon und Marathon, „Fussball Winterpause“ (fit bleiben, Trainingsplan), „Hyrox Training für Anfänger“ (steigend), „Halbmarathon Ernährung“ (vor dem Lauf, am Wettkampftag), „Trainingsplan Triathlon“ für Berufstätige, olympische Distanz und Mitteldistanz, „FTP steigern“, „Trainingsplan Laufen ab 50“, Schweizer Rennen wie der GP Bern, der Zürich Marathon und der Engadin Skimarathon (gesucht werden dort Strecke, Höhenmeter und Datum; solche Angaben nur von der Seite des Veranstalters). " +
  "Seit dem 12.11.2026 hat jede Sportart eine eigene Seite unter sniixx.com/trainingsplan: ein Artikel zu einer Sportart geht tiefer als diese Seite und verweist auf sie, statt sie zu wiederholen. Was ein individueller Trainingsplan kostet, beantwortet die Seite Preise, kein Artikel.";

/**
 * Was Marke & Recht zurückgibt — die Prüfung im Code (pruefung.ts) meldet es
 * zusätzlich. Nur das Nomen (Begleiter, Trainingsbegleiter, Begleiterin):
 * „Begleiterscheinung“ steht in Trainingsartikeln zu Recht. Kein \b hinter dem
 * Wort, weil \b neben Umlauten eine Grenze sieht.
 */
export const VERBOTENES_WORT = /\S*begleiter(?:in|innen)?(?![a-zäöüß])/i;
