/**
 * Die Adresse der App — EINE Variable, sonst nichts.
 *
 * Heute laeuft die App unter sniixx.com, nach dem Wechsel unter
 * app.sniixx.com. Jeder Knopf, der ins Konto fuehrt, holt sich die Adresse
 * hier; ein Wechsel aendert eine Umgebungsvariable, keinen Text. Die Werte
 * werden beim Bauen eingebrannt (statischer Export): NEXT_PUBLIC_, damit sie
 * auch in Client-Komponenten lesbar sind.
 *
 * Ohne gesetzte Variable gilt der heutige Zustand (sniixx.com), nicht ein
 * localhost — eine gebaute Seite mit toten Knoepfen faellt sonst erst dem
 * ersten Besucher auf.
 */
function bereinigt(wert: string | undefined, vorgabe: string): string {
  const v = wert?.trim();
  if (!v) return vorgabe;
  const mitSchema = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    new URL(mitSchema);
  } catch {
    return vorgabe;
  }
  return mitSchema.replace(/\/+$/, "");
}

/** Wo die App laeuft (Anmelden, Konto erstellen). */
export function appUrl(): string {
  return bereinigt(process.env.NEXT_PUBLIC_APP_URL, "https://sniixx.com");
}

/** Wo DIESE Website laeuft — fuer kanonische Adressen, Sitemap und Vorschaukarten. */
export function siteUrl(): string {
  return bereinigt(process.env.NEXT_PUBLIC_SITE_URL, "https://sniixx.com");
}

/**
 * Suchmaschinen erst nach dem Wechsel. Bis dahin steht die Seite unter einer
 * Uebergangsadresse und soll nicht vor der echten in den Index — deshalb
 * standardmaessig AUS, und nur "1" schaltet ein. Wirkt auf robots.txt und
 * den Robots-Meta-Eintrag im Layout, aus derselben Funktion.
 */
export function indexieren(): boolean {
  return process.env.NEXT_PUBLIC_SITE_INDEXIEREN?.trim() === "1";
}

/** Der Weg ins Konto: ?neu=1 startet direkt in der Registrierung. */
export function registrierenUrl(): string {
  return `${appUrl()}/login?neu=1`;
}

/**
 * Der Weg ins Konto fuer KI-Apps (web/app/api/mcp/einstieg): registriert wie
 * oben, merkt sich aber, dass es um KI-Apps geht. Danach fuehrt die App auf
 * /ki (Uhr verbinden, KI-App verbinden) statt in die Einrichtung des Coachs,
 * auch wenn der Bestaetigungslink auf einem anderen Geraet geoeffnet wird.
 */
export function kiEinstiegUrl(): string {
  return `${appUrl()}/api/mcp/einstieg`;
}

export function anmeldenUrl(): string {
  return `${appUrl()}/login`;
}

/**
 * Die kanonische Adresse einer Seite — die EINE Form, die im `<link rel=
 * "canonical">` und in der Sitemap steht.
 *
 * Warum eine eigene Funktion: die Sitemap schrieb `https://sniixx.com/`, der
 * Seitenkopf `https://sniixx.com`. Zwei Schreibweisen derselben Seite sind
 * fuer ein Suchprogramm zwei Kandidaten, und dann entscheidet es selbst,
 * welcher gilt.
 *
 * Nachgemessen am Export: Next schreibt das canonical nach `trailingSlash`,
 * und das steht auf `false` — der Schraegstrich der Wurzel wird ENTFERNT,
 * auch wenn man ihn als absolute Adresse vorgibt. Also folgt die Sitemap dem
 * Seitenkopf und nicht umgekehrt: keine Adresse endet auf einem Schraegstrich,
 * so wie die Seiten auch ausgeliefert werden (`/funktionen`, nicht
 * `/funktionen/`). Ein Waechter in tests/ haelt beide gegeneinander.
 */
export function kanonisch(pfad: string): string {
  const p = pfad.startsWith("/") ? pfad : `/${pfad}`;
  return `${siteUrl()}${p.replace(/\/+$/, "")}`;
}
