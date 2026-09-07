// COROS Partner-API: die "Workout Data Receiving Endpoint URL" aus dem
// Antragsformular — der Platz, an den COROS kuenftig jede Einheit pusht.
//
// NOCH NICHT GEBAUT, und zwar absichtlich. Die Payload steht in Abschnitt 5.3
// der COROS-API-Referenz, die erst mit der Partner-Freigabe zugaenglich ist.
// Bis dahin gibt es zwei ehrliche Moeglichkeiten: 404 (sieht fuer COROS wie
// eine falsche Adresse aus) oder 501 "nicht umgesetzt" (sagt, dass die
// Adresse stimmt und der Empfang fehlt). Das hier ist das Zweite.
//
// Was hier NICHT passiert: kein 200, kein Ablegen des Rumpfs. Ein Endpunkt,
// der Daten annimmt und verwirft, meldet COROS "zugestellt" — die Einheit
// waere dann fuer immer weg, und niemand wuesste es.
//
// Sobald die Referenz vorliegt, kommt hierher: Echtheitspruefung (Signatur
// oder Token — je nachdem, was COROS vorsieht), Zuordnung ueber die
// COROS-Nutzerkennung zu connections.externalId, upsertActivities mit Quelle
// "Coros", danach syncAllProviders-Nachlauf wie beim Strava-Webhook
// (app/api/webhooks/strava/route.ts als Vorlage).
//
// Oeffentlich ohne Session (lib/oeffentlichePfade.ts): COROS hat kein Cookie.
// Solange die Route nichts annimmt, ist auch nichts abzusichern.

export const runtime = "nodejs";

const HINWEIS =
  "COROS-Empfang ist noch nicht umgesetzt. Die Adresse stimmt, aber der Dienst nimmt noch keine Workout-Daten an.";

export async function POST() {
  return new Response(HINWEIS, { status: 501, headers: { "cache-control": "no-store" } });
}

export async function GET() {
  return new Response(HINWEIS, { status: 501, headers: { "cache-control": "no-store" } });
}
