// COROS Partner-API: die "Service Status Check URL" aus dem Antragsformular.
//
// COROS ruft diese Adresse auf, um zu pruefen, ob unser Dienst erreichbar ist,
// bevor und waehrend der Push aktiv ist: "need a get request, when http status
// code is 200, will be work" (1.2). Mehr verlangt die Referenz nicht; das JSON
// ist fuer den Menschen, der die Adresse im Browser aufruft.
//
// Seit dem 15.09.2026 nehmen beide Empfangsadressen an — der Workout-Push
// (../route.ts) und der Tagesdaten-Push (../daily/route.ts). Ob ein Push
// wirklich ankommt, sieht man nicht hier, sondern an der Sync-Spur auf
// /verbindungen: dort steht nach jedem ausgeloesten Sync, was COROS geliefert
// hat.
//
// Oeffentlich ohne Session (lib/oeffentlichePfade.ts): COROS hat kein
// Cookie. Die Route liest nichts, schreibt nichts, gibt nichts ueber Athleten
// preis — es gibt nichts abzusichern.

export const runtime = "nodejs";

export async function GET() {
  return Response.json(
    { status: "ok", service: "sniixx", coros: { push: "ready", daily: "ready" } },
    { headers: { "cache-control": "no-store" } },
  );
}

/** Manche Pruefer schicken HEAD statt GET — dieselbe Antwort ohne Rumpf. */
export async function HEAD() {
  return new Response(null, { status: 200, headers: { "cache-control": "no-store" } });
}
