// Ein echtes Leistungsprofil (Bestwerte über 5 s / 1 min / 5 min / 20 min)
// braucht Watt-ZEITREIHEN pro Einheit. Die synchronisiert diese App nicht:
// Garmins Aktivitätsliste liefert sie nicht, und die Detail-Streams holen wir
// bewusst nicht (Rate-Limit der inoffiziellen Anbindung).
//
// Was Garmin dagegen SEHR WOHL liefert, seit es den Kennzahlen-Schnappschuss
// gibt: die FTP. Der frühere Text ("Garmin/Strava liefern hier aktuell keine
// Watt-Werte") war dadurch falsch geworden — er behauptete einen Leerzustand,
// während der Wert bereits in der Datenbank lag.
//
// Und seit die Leistungsfelder pro Einheit gelesen werden (sie lagen die ganze
// Zeit in den Antworten, nur unsere Typdeklaration führte sie nicht auf), gibt
// es hier zusätzlich echte Werte je Einheit: Bestwert und Schnitt der
// normalisierten Leistung. Das ist KEINE Bestwertkurve — aber ehrlich das,
// was vorliegt, statt eines Leerzustands neben vorhandenen Daten.
export type LeistungsEinheit = {
  date: string;
  title: string;
  watts: number;
  /** false = Strava hat aus Tempo/Steigung GESCHÄTZT, kein Leistungsmesser. */
  gemessen: boolean;
};

export default function PowerProfile({
  ftpWatts,
  vonGarmin = false,
  einheiten = [],
}: {
  ftpWatts?: number | null;
  vonGarmin?: boolean;
  einheiten?: LeistungsEinheit[];
}) {
  // Geschätzte Werte fliessen NICHT in den Bestwert ein: ein Strava-Schätzwert
  // von einer Abfahrt kann jeden echten Messwert schlagen und stünde dann als
  // "Bestwert" da. Sie werden separat gezählt und benannt.
  const gemessen = einheiten.filter((e) => e.gemessen);
  const geschaetzt = einheiten.length - gemessen.length;
  const best = gemessen.reduce<LeistungsEinheit | null>((b, e) => (b == null || e.watts > b.watts ? e : b), null);
  const schnitt =
    gemessen.length > 0 ? Math.round(gemessen.reduce((s, e) => s + e.watts, 0) / gemessen.length) : null;

  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-4">
      <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Power Profile</span>
      {ftpWatts != null ? (
        <p className="mt-4 text-center">
          <span className="font-[family-name:var(--font-display)] text-3xl font-medium">{ftpWatts}</span>
          <span className="ml-1 text-sm text-zinc-500">W FTP</span>
        </p>
      ) : null}

      {best != null ? (
        <dl className="mt-4 space-y-1.5 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-zinc-500">Bester Wert</dt>
            <dd className="text-right">
              <span className="font-medium">{best.watts} W</span>
              <span className="ml-1 text-xs text-zinc-500">
                {best.date}
                {ftpWatts ? ` · ${Math.round((best.watts / ftpWatts) * 100)} % FTP` : ""}
              </span>
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-zinc-500">Schnitt</dt>
            <dd className="font-medium">
              {schnitt} W{" "}
              <span className="text-xs font-normal text-zinc-500">
                aus {gemessen.length} {gemessen.length === 1 ? "Einheit" : "Einheiten"}
              </span>
            </dd>
          </div>
        </dl>
      ) : null}

      <p className="mt-3 text-xs text-zinc-500">
        {ftpWatts != null
          ? `FTP ${vonGarmin ? "von Garmin gemessen" : "von dir selbst eingetragen — keine Messung"}. `
          : "Noch keine FTP. Sobald Garmin eine kennt (Radfahren mit Leistungsmesser), steht sie hier. "}
        {best != null
          ? "Werte je Einheit sind normalisierte Leistung (NP), nicht die Bestwertkurve über 5 s bis 20 min — die bräuchte die Watt-Zeitreihe jeder Fahrt, die wir nicht abrufen."
          : "Werte je Einheit erscheinen, sobald eine Radfahrt mit Leistungsmesser synchronisiert wurde."}
        {geschaetzt > 0
          ? ` ${geschaetzt} ${geschaetzt === 1 ? "Einheit hat" : "Einheiten haben"} nur von Strava geschätzte Watt (kein Messer) — die zählen hier bewusst nicht mit.`
          : ""}
      </p>
    </div>
  );
}
