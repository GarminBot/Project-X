// Verfall der HealthKit-Rohwerte (AUFTRAG-IOS-SYNC-APP.md, 2.1).
//
// Taeglich ueber den externen Cron-Dienst (DEPLOYMENT.md, Abschnitt 13):
//   GET /api/cron/healthkit-compact?secret=…        (Antwort sofort)
//   GET /api/cron/healthkit-compact?secret=…&warten=1 (Ergebnis abwarten)
//
// Was er tut: Hochfrequenz-Rohwerte, die aelter sind als ihre Frist, werden
// geloescht — NACHDEM ihre Stunde verdichtet ist (lib/healthkit/tresor.ts
// verfalleRohwerte). Tageswerte, Category-Samples, Workouts bleiben.
// Antwort sofort ueber sofortAnnehmen, weil der Cron-Dienst nach 30 Sekunden
// abbricht und den Job nach 25 Fehlschlaegen abschaltet (lib/cronAntwort.ts).

import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { sofortAnnehmen } from "@/lib/cronAntwort";
import { merkeLauf } from "@/lib/heartbeat";
import { verfalleRohwerte } from "@/lib/healthkit/tresor";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return sofortAnnehmen(req, { name: "healthkit-compact" }, async () => {
    const t0 = Date.now();
    try {
      const e = await verfalleRohwerte();
      const geloescht = Object.values(e.geloescht).reduce((a, b) => a + b, 0);
      await merkeLauf("healthkit-compact", {
        checked: geloescht,
        dauerMs: Date.now() - t0,
        hinweis: geloescht > 0 ? `${Object.keys(e.geloescht).length} Typen, ${e.verdichtet} Stunden verdichtet` : "nichts faellig",
      });
      return { ok: true, geloescht: e.geloescht, verdichtet: e.verdichtet, dauerMs: e.dauerMs };
    } catch (err) {
      await merkeLauf("healthkit-compact", { errors: 1, dauerMs: Date.now() - t0, hinweis: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  });
}
