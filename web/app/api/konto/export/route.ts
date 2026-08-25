// Eigene Daten herunterladen.
//
// Gegenstueck zum unwiderruflichen Loeschknopf auf /profil: bis hierher konnte
// man loeschen, aber vorher nichts sichern. Siehe lib/kontoExport.ts fuer die
// Begruendung, WAS mitgeht und was bewusst nicht.
//
// Kein Cron-Endpunkt und nichts Oeffentliches — die Sitzung entscheidet, wessen
// Daten kommen. Der Athlet kann nur die EIGENEN herunterladen: die userId
// stammt aus dem Cookie, nicht aus der Anfrage.

import { requireExistingUser } from "@/lib/auth";
import { baueKontoExport } from "@/lib/kontoExport";

export const runtime = "nodejs";
// Ein Export laeuft ueber 19 Tabellen. Bei einem Konto mit langer Historie
// (Chatverlauf, Aktivitaeten, Gesundheitsdaten) reichen die 10 Sekunden der
// Vorgabe nicht sicher.
export const maxDuration = 60;

export async function GET() {
  const user = await requireExistingUser();
  const daten = await baueKontoExport(user.sub);
  const datum = new Date().toISOString().slice(0, 10);

  return new Response(JSON.stringify(daten, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      // attachment, nicht inline: sonst zeigt der Browser mehrere Megabyte
      // JSON an, statt sie zu speichern.
      "content-disposition": `attachment; filename="ai-coach-export-${datum}.json"`,
      // Ein Export gehoert in keinen Zwischenspeicher.
      "cache-control": "no-store",
    },
  });
}
