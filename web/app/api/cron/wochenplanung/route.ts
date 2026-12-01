// Der Takt der Wochenplanung (12.11.2026, lib/wochenplanung.ts).
//
// Laeuft laut vercel.json alle 15 Minuten, jeden Tag. Was faellig ist,
// entscheidet lib/planFenster.ts: ab Sonntag 18 Uhr Zuercher Zeit die naechste
// Woche, nachgeholt bis Dienstag 18 Uhr. Ausserhalb davon findet ein Takt
// niemanden und kostet eine Abfrage. Der Zeitplan ist bewusst breiter als das
// Fenster: er deckt Sommer- und Winterzeit ab, ohne dass jemand ihn zweimal im
// Jahr umstellt, und er bleibt beim einfachen Ausdruck, den tests/cronPlan
// fuer alle Eintraege verlangt.
//
// Je Takt stoesst er hoechstens WOCHENPLANUNG_JE_TAKT Neuaufbauten an, jeden in
// einer eigenen Invocation. Der Planlauf (plan-review) stoesst faellige
// Wochenplanungen ebenfalls an — als zweiter Weg, falls dieser Takt ausfaellt.
//
// Sicherheit: identisch zu den anderen Cron-Routen (lib/cronAuth.ts).

import { isAuthorizedCronCall } from "@/lib/cronAuth";
import { sofortAnnehmen } from "@/lib/cronAntwort";
import { merkeLauf } from "@/lib/heartbeat";
import { wochenplanungsTakt } from "@/lib/wochenplanung";

export const runtime = "nodejs";
// Je Anstoss hoechstens 4 Sekunden Wartezeit (dispatchWochenplanung), zehn je
// Takt: 120 Sekunden reichen mit Reserve.
export const maxDuration = 120;

export async function GET(req: Request) {
  if (!isAuthorizedCronCall(req)) {
    return new Response("Unauthorized", { status: 401 });
  }
  return sofortAnnehmen(req, { name: "wochenplanung" }, lauf);
}

async function lauf() {
  const start = Date.now();
  const t = await wochenplanungsTakt();
  // Kein Fehlerzaehler: ein Anstoss, der scheitert, ist "spaeter" — der naechste
  // Takt versucht es wieder, und ob der Neuaufbau gelingt, steht am Profil
  // (plan_last_regenerated_at, plan_last_regeneration_error) und auf /plan.
  await merkeLauf("wochenplanung", {
    checked: t.angesehen,
    dauerMs: Date.now() - start,
    hinweis: `faellig=${t.faellig} angestossen=${t.angestossen.length} erstePlaene=${t.erstePlaene.length} ausgesetzt=${t.ausgesetzt.length} spaeter=${t.spaeter}`,
  });
  return t;
}
