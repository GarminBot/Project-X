// Abschnitt 17.3: eine geplante Einheit als FIT-Datei herunterladen.
//
// WOFUER: bis hierher gab es genau EINEN Weg auf ein Geraet — die
// Garmin-Anbindung. Polar und Suunto sind zwar verbunden, aber beide Scopes
// sind nur lesend; Whoop, Oura, Strava und Apple Health haben gar kein
// Trainingsvorgabe-Konzept. Wer keine Garmin hat, tippt sein Training bisher
// von Hand ab. Eine FIT-Datei laesst sich auf COROS, Polar, Suunto, Wahoo und
// Hammerhead laden, ohne Partnerprogramm und ohne inoffizielle API.
//
// BEWUSST NICHT unter /api/internal/: dieser Praefix ist in proxy.ts oeffentlich
// (die Routen dort tragen ihre eigene Bearer-Auth). Hier gilt die normale
// Session — plus getPlannedWorkoutById, das nach userId filtert. Beides, nicht
// nur eines: die Session sagt WER, die Abfrage sagt OB es ihm gehoert.

import { requireExistingUser } from "@/lib/auth";
import { getPlannedWorkoutById } from "@/lib/repo";
import { baueWorkoutFit, fitDateiname } from "@/lib/workoutFile";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireExistingUser();
  const { id } = await params;

  const w = await getPlannedWorkoutById(user.sub, id);
  if (!w) return new Response("Einheit nicht gefunden.", { status: 404 });
  if (!w.watchPlan || w.watchPlan.steps.length === 0) {
    // Ehrlich statt einer leeren Datei: nicht jede Einheit hat eine
    // Schrittstruktur (Ruhetage, fixe Termine, Einheiten aus dem Edit-Werkzeug
    // ohne Uhr-Angaben).
    return new Response(
      "Für diese Einheit gibt es keine Schrittstruktur — frag den Coach, sie für die Uhr vorzubereiten.",
      { status: 409 },
    );
  }

  try {
    const bytes = baueWorkoutFit(w.watchPlan, w.title, new Date(`${w.date}T06:00:00Z`));
    const name = fitDateiname(w.date, w.title);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": "application/octet-stream",
        // filename* nach RFC 5987, damit Umlaute im Titel nicht zerfallen.
        "content-disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "content-length": String(bytes.byteLength),
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    console.error(`FIT-Export für ${id} fehlgeschlagen:`, err);
    return new Response(
      `Die Datei konnte nicht erzeugt werden: ${err instanceof Error ? err.message : "unbekannter Fehler"}`,
      { status: 500 },
    );
  }
}
