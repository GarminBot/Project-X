// Abschnitt 17.3: eine geplante Einheit als FIT-Datei herunterladen.
//
// WOFUER: bis zum 07.09.2026 gab es genau EINEN Weg auf ein Geraet — die
// Garmin-Anbindung; seither auch Intervals.icu, Wahoo und COROS
// (lib/uhr/zieleLauf.ts). Polar und Suunto sind weiterhin nur lesend
// angebunden; Whoop, Oura, Strava und Apple Health haben gar kein
// Trainingsvorgabe-Konzept. Wer keines der Push-Ziele hat, tippt sein Training
// sonst von Hand ab. Eine FIT-Datei laesst sich auf COROS, Polar, Suunto, Wahoo
// und Hammerhead laden, ohne Partnerprogramm und ohne inoffizielle API.
//
// DER FEHLER, DEN DIESE FASSUNG BEHEBT: die Struktur entstand bisher NUR auf
// dem Garmin-Push-Pfad. Ohne gespeicherte Struktur antwortete diese Route mit
// 409 "frag den Coach" — und zwar genau bei den Athleten, fuer die die Datei
// gebaut wurde, denn die haben keine Garmin und damit nie einen Push. Jetzt
// holt lib/uhr/struktur.ts die Struktur fuer jedes Ziel: gespeichert, sonst
// erzeugt und gespeichert. Ein Download kostet damit hoechstens einmal einen
// Modellaufruf, danach nichts mehr.
//
// BEWUSST NICHT unter /api/internal/: dieser Praefix ist in proxy.ts oeffentlich
// (die Routen dort tragen ihre eigene Bearer-Auth). Hier gilt die normale
// Session — plus getPlannedWorkoutById, das nach userId filtert. Beides, nicht
// nur eines: die Session sagt WER, die Abfrage sagt OB es ihm gehoert.

import { requireExistingUser } from "@/lib/auth";
import { getPlannedWorkoutById } from "@/lib/repo";
import { bildeAb, verlusteKurz } from "@/lib/uhr/abbildung";
import { FIT } from "@/lib/uhr/faehigkeiten";
import { beschaffeStruktur } from "@/lib/uhr/struktur";
import { baueWorkoutFit, fitDateiname } from "@/lib/workoutFile";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireExistingUser();
  const { id } = await params;

  const w = await getPlannedWorkoutById(user.sub, id);
  if (!w) return new Response("Einheit nicht gefunden.", { status: 404 });
  if (!w.watchEligible) {
    // Ehrlich statt einer leeren Datei: Ruhetage und fixe Termine haben keine
    // Schrittstruktur, und sie sollen auch keine bekommen.
    return new Response(
      "Diese Einheit ist nicht für die Uhr vorgesehen (Ruhetag oder fester externer Termin) — es gibt keine Datei dazu.",
      { status: 409 },
    );
  }

  const struktur = await beschaffeStruktur(user.sub, w);
  if (!struktur.ok && struktur.nichtsFuerDieUhr) return new Response(struktur.error, { status: 409 });
  if (!struktur.ok) {
    return new Response(`Für diese Einheit liess sich keine Schrittstruktur erzeugen: ${struktur.error}`, { status: 409 });
  }

  try {
    // Die Abbildung auf die Datei: Wiederholungen ausgeschrieben, Blockname
    // weg, kein Termin — alles gemeldet, nichts still. Die Datei selbst bleibt
    // byte-gleich zu vorher (tests/uhrFitDatei.test.mjs).
    const ab = bildeAb(struktur.watchPlan, FIT, struktur.schwellen, { startTime: w.startTime });
    if (ab.unmoeglich) return new Response(ab.unmoeglich, { status: 409 });
    const titel = ab.plan.titel ?? w.title;
    const bytes = baueWorkoutFit(ab.plan, titel, new Date(`${w.date}T06:00:00Z`));
    const name = fitDateiname(w.date, titel);
    const verluste = verlusteKurz(ab.verluste);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": "application/octet-stream",
        // filename* nach RFC 5987, damit Umlaute im Titel nicht zerfallen.
        "content-disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "content-length": String(bytes.byteLength),
        "cache-control": "no-store",
        // Fuer Werkzeuge und Tests lesbar; der Athlet sieht dieselbe Aussage
        // auf /plan unter der Uhr-Zeile, bevor er die Datei laedt.
        ...(verluste ? { "x-uhr-verluste": encodeURIComponent(verluste) } : {}),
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
