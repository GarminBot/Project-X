// Öffentliche Basis-URL der laufenden Instanz.
//
// APP_URL ist die bewusst gesetzte Wunsch-Domain. Fehlt sie (in Vercels
// Projekt-Umgebungsvariablen wird sie leicht vergessen — genau das war der
// Verdacht beim fehlgeschlagenen Hintergrund-Dispatch der Plan-Regenerierung),
// greift Vercels eigene, immer automatisch gesetzte VERCEL_URL. Erst danach
// localhost für die lokale Entwicklung.
export function publicAppUrl(): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  return "http://localhost:3000";
}
