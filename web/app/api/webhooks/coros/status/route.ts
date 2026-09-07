// COROS Partner-API: die "Service Status Check URL" aus dem Antragsformular.
//
// COROS ruft diese Adresse auf, um zu pruefen, ob unser Dienst erreichbar ist,
// BEVOR (und waehrend) der Workout-Push aktiv ist. Sie muss deshalb schon vor
// der Freigabe antworten — sonst sieht der Antrag nach einem toten Dienst aus.
//
// WAS HIER BEWUSST FEHLT: die COROS-Anbindung selbst. Es gibt heute weder
// OAuth-Verbinden (/api/connections/coros/*), noch einen Sync, noch den
// Empfang der Workout-Daten. Diese Route sagt nur "wir sind da"; die
// Empfangs-Route nebenan (/api/webhooks/coros) antwortet ehrlich mit 501, bis
// die Payload aus Abschnitt 5.3 der COROS-API-Referenz bekannt ist. Erst dann
// wird gebaut — eine geratene Payload-Zuordnung waere die Fehlerklasse, die
// bei Garmin schon zweimal falsche Zahlen in den Kontext geschrieben hat.
//
// Welche Antwort COROS genau erwartet, ist nicht verifiziert (die Referenz
// liegt hinter dem Partner-Login). 200 mit einem kleinen JSON ist die
// gaengige Form fuer solche Pruef-Adressen; sollte COROS etwas anderes
// verlangen, steht es in der Rueckmeldung zum Antrag und ist hier eine Zeile.
//
// Oeffentlich ohne Session (lib/oeffentlichePfade.ts): COROS hat kein
// Cookie. Die Route liest nichts, schreibt nichts, gibt nichts ueber Athleten
// preis — es gibt nichts abzusichern.

export const runtime = "nodejs";

export async function GET() {
  return Response.json(
    { status: "ok", service: "sniixx", coros: { push: "not-implemented" } },
    { headers: { "cache-control": "no-store" } },
  );
}

/** Manche Pruefer schicken HEAD statt GET — dieselbe Antwort ohne Rumpf. */
export async function HEAD() {
  return new Response(null, { status: 200, headers: { "cache-control": "no-store" } });
}
