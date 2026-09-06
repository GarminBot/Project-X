// Öffentliche Basis-URL der laufenden Instanz.
//
// APP_URL ist die bewusst gesetzte Wunsch-Domain. Fehlt sie (in Vercels
// Projekt-Umgebungsvariablen wird sie leicht vergessen — genau das war der
// Verdacht beim fehlgeschlagenen Hintergrund-Dispatch der Plan-Regenerierung),
// greift Vercels eigene, immer automatisch gesetzte VERCEL_URL. Erst danach
// localhost für die lokale Entwicklung.
//
// ZUSAGE: der Rueckgabewert ist IMMER eine gueltige absolute Adresse, also
// `new URL(publicAppUrl())` wirft nie. Das ist keine Kosmetik — seit die
// Vorschaukarten-Basis im Wurzel-Layout daran haengt (metadataBase), wird die
// Adresse beim BAUEN ausgewertet, fuer jede Seite. Ein APP_URL ohne Schema
// ("sniixx.com" statt "https://sniixx.com") liesse damit nicht eine Karte
// fehlen, sondern die ganze Anwendung nicht mehr bauen. Dieselbe Zusage
// schuetzt die uebrigen Aufrufer, die daraus Adressen zusammensetzen
// (OAuth-Rueckwege, interner Anstoss, Strava-Webhook).
export function publicAppUrl(): string {
  const configured = pruefe(process.env.APP_URL);
  if (configured) return configured;
  // Vercels eigene Variablen tragen nie ein Schema.
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
  const ausVercel = pruefe(vercel);
  if (ausVercel) return ausVercel;
  return "http://localhost:3000";
}

/**
 * Macht aus einer Angabe eine gueltige absolute Adresse — oder nichts.
 *
 * Ein fehlendes Schema wird ergaenzt (https, nicht http: wer eine Domain
 * eintraegt, meint die verschluesselte). Was danach immer noch keine Adresse
 * ist, gilt als nicht gesetzt: lieber der naechste Rueckfall als ein Wert,
 * an dem spaeter jeder Aufrufer scheitert.
 */
function pruefe(roh: string | undefined): string | null {
  const wert = roh?.trim();
  if (!wert) return null;
  const mitSchema = /^https?:\/\//i.test(wert) ? wert : `https://${wert}`;
  try {
    // ERST pruefen, DANN den Schraegstrich am Ende wegnehmen. Andersherum
    // wird aus dem halben Wert "https://" das Fragment "https:", davor
    // landet nochmal ein Schema, und "https://https:" ist eine gueltige
    // Adresse mit dem Rechnernamen "https" — falsch, aber unauffaellig.
    if (!new URL(mitSchema).hostname) return null;
  } catch {
    return null;
  }
  // Ein geprueftes Ziel traegt mindestens "schema://rechner", der Schnitt
  // kann es also nicht leeren. Ein etwaiger Pfad bleibt erhalten — es gibt
  // Aufstellungen, die unter einem Unterpfad laufen.
  return mitSchema.replace(/\/+$/, "");
}
