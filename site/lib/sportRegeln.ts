/**
 * Was für die Seiten je Sportart (/trainingsplan/<adresse>) gelten muss — die
 * reine Prüfung, ohne Dateizugriff und ohne Importe.
 *
 * Gelesen werden die Seiten in lib/sportarten.ts; dort bricht der Bau, sobald
 * diese Prüfung etwas findet. tests/sportarten.test.mjs ruft dieselbe
 * Funktion: der Test und der Bau prüfen damit dasselbe, nicht zwei Fassungen.
 *
 * Die Zusagen:
 * - jede Sportart der App (web/lib/sportProfil.ts) hat genau eine Seite, und
 *   keine Seite gehört zu einer Sportart, die es dort nicht gibt;
 * - jede Seite trägt alles, was Kopf, Karte und Suchergebnis brauchen;
 * - der Titel passt mit der angehängten Marke ins Suchergebnis;
 * - `stand` sagt, ob die Sportart im Alltag erprobt ist — dann steht das am
 *   Ende der Seite. Bei „gebaut“ steht dort nichts dazu (seit 13.11.2026).
 */

/** Im Alltag erprobt, oder gebaut. Nur „erprobt“ zeigt einen Satz auf der Seite. */
export const SPORT_STAENDE = ["erprobt", "gebaut"] as const;
export type SportStand = (typeof SPORT_STAENDE)[number];

/** Die Titelvorlage des Layouts hängt „ · Sniixx“ an (9 Zeichen); Google zeigt rund 62. */
export const SEITENTITEL_MAX = 53;
/** Mit der Marke mindestens 25 Zeichen (tests/strukturdaten.test.mjs). */
export const SEITENTITEL_MIN = 16;
export const BESCHREIBUNG_MAX = 160;
export const BESCHREIBUNG_MIN = 70;

export type SportKopf = {
  /** Dateiname ohne Endung, zugleich die Adresse unter /trainingsplan/. */
  slug: string;
  /** Name der Sportart, wie die App ihn führt. */
  sportart: string;
  titel: string;
  seitentitel: string;
  beschreibung: string;
  untertitel: string;
  kachel: string;
  stand: string;
};

const laenge = (s: string) => [...s].length;

/**
 * Was an den Seiten nicht stimmt. Leer heisst: jede Sportart der App hat
 * genau eine vollständige Seite.
 */
export function sportFehler(seiten: readonly SportKopf[], appSportarten: readonly string[]): string[] {
  const fehler: string[] = [];
  for (const sport of appSportarten) {
    const treffer = seiten.filter((s) => s.sportart === sport);
    if (treffer.length === 0) fehler.push(`Sportart „${sport}“ hat keine Seite unter content/sportarten/`);
    if (treffer.length > 1) fehler.push(`Sportart „${sport}“ hat ${treffer.length} Seiten: ${treffer.map((t) => t.slug).join(", ")}`);
  }
  for (const s of seiten) {
    const wo = `content/sportarten/${s.slug}.md`;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s.slug)) fehler.push(`${wo}: der Dateiname ist keine Adresse (nur Kleinbuchstaben, Ziffern, Bindestrich)`);
    if (!appSportarten.includes(s.sportart)) fehler.push(`${wo}: „${s.sportart}“ ist keine Sportart der App`);
    for (const feld of ["titel", "seitentitel", "beschreibung", "untertitel", "kachel"] as const) {
      if (!s[feld].trim()) fehler.push(`${wo}: das Feld ${feld} fehlt`);
    }
    if (!(SPORT_STAENDE as readonly string[]).includes(s.stand)) fehler.push(`${wo}: stand ist „${s.stand}“ — erlaubt sind ${SPORT_STAENDE.join(" und ")}`);
    const t = laenge(s.seitentitel);
    if (t > SEITENTITEL_MAX) fehler.push(`${wo}: seitentitel hat ${t} Zeichen, höchstens ${SEITENTITEL_MAX} (mit „ · Sniixx“ sonst über 62)`);
    if (s.seitentitel.trim() && t < SEITENTITEL_MIN) fehler.push(`${wo}: seitentitel hat nur ${t} Zeichen`);
    if (/sniixx/i.test(s.seitentitel)) fehler.push(`${wo}: seitentitel nennt die Marke — das Layout hängt sie an`);
    const b = laenge(s.beschreibung);
    if (b > BESCHREIBUNG_MAX) fehler.push(`${wo}: beschreibung hat ${b} Zeichen, höchstens ${BESCHREIBUNG_MAX}`);
    if (s.beschreibung.trim() && b < BESCHREIBUNG_MIN) fehler.push(`${wo}: beschreibung hat nur ${b} Zeichen`);
  }
  const adressen = seiten.map((s) => s.slug);
  if (new Set(adressen).size !== adressen.length) fehler.push("zwei Seiten mit derselben Adresse");
  return fehler;
}

/** Die Seiten in der Reihenfolge der App — so stehen sie in Übersicht, Sitemap und Verweisen. */
export function inAppReihenfolge<T extends { sportart: string }>(seiten: readonly T[], appSportarten: readonly string[]): T[] {
  return [...seiten].sort((a, b) => appSportarten.indexOf(a.sportart) - appSportarten.indexOf(b.sportart));
}

/** Die Adressen aus dem Kopffeld `artikel` („a, b, c“) — ohne Leeres, ohne Doppeltes. */
export function artikelAdressen(feld: string | undefined): string[] {
  const teile = (feld ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  return [...new Set(teile)];
}
