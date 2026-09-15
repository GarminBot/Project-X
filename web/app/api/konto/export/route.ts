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
import { EXPORT_REGEL, pruefeUndZaehle, retryAfter } from "@/lib/rateLimit";

export const runtime = "nodejs";
// Ein Export laeuft ueber 19 Tabellen. Bei einem Konto mit langer Historie
// (Chatverlauf, Aktivitaeten, Gesundheitsdaten) reichen die 10 Sekunden der
// Vorgabe nicht sicher.
export const maxDuration = 60;

export async function GET() {
  const user = await requireExistingUser();

  // Der teuerste Lesezugriff der App (19 Tabellen, die komplette Historie) —
  // drei je Stunde reichen jedem Athleten, und ein Skript mit gestohlenem
  // Cookie bekommt nicht die ganze Datenbank im Sekundentakt.
  const drossel = await pruefeUndZaehle("export", user.sub, EXPORT_REGEL);
  if (!drossel.erlaubt) {
    return new Response("Zu viele Exporte in kurzer Zeit — versuch es in einer Stunde nochmal.", {
      status: 429,
      headers: { ...retryAfter(drossel.sperreSekunden), "content-type": "text/plain; charset=utf-8" },
    });
  }

  let daten: unknown;
  try {
    daten = await baueKontoExport(user.sub);
  } catch (err) {
    // Ohne diesen Zweig endete ein Datenbankfehler auf Next' englischer
    // Standardseite — und zwar genau dann, wenn jemand seine Daten VOR dem
    // Loeschen sichern will.
    console.error("kontoExport fehlgeschlagen:", err);
    return new Response("Der Export ist gerade nicht möglich. Versuch es in ein paar Minuten nochmal.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  const datum = new Date().toISOString().slice(0, 10);

  // Kein Pretty-Print: die Einrueckung macht die Datei rund ein Drittel
  // groesser, ohne dass jemand sie im Editor liest — sie geht an ein Werkzeug
  // oder ins Archiv. Komprimiert wird nicht hier: Vercels Edge liefert
  // Textantworten von selbst als gzip/brotli aus, sobald der Browser es
  // annimmt; ein eigenes content-encoding wuerde das nur ausschalten.
  return new Response(JSON.stringify(daten), {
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
