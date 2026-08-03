// Ein echtes Leistungsprofil (Bestwerte über 5 s / 1 min / 5 min / 20 min)
// braucht Watt-ZEITREIHEN pro Einheit. Die synchronisiert diese App nicht:
// Garmins Aktivitätsliste liefert sie nicht, und die Detail-Streams holen wir
// bewusst nicht (Rate-Limit der inoffiziellen Anbindung).
//
// Was Garmin dagegen SEHR WOHL liefert, seit es den Kennzahlen-Schnappschuss
// gibt: die FTP. Der frühere Text ("Garmin/Strava liefern hier aktuell keine
// Watt-Werte") war dadurch falsch geworden — er behauptete einen Leerzustand,
// während der Wert bereits in der Datenbank lag.
export default function PowerProfile({ ftpWatts, vonGarmin = false }: { ftpWatts?: number | null; vonGarmin?: boolean }) {
  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-4">
      <span className="text-xs font-medium uppercase tracking-wide text-zinc-500">Power Profile</span>
      {ftpWatts != null ? (
        <>
          <p className="mt-4 text-center">
            <span className="font-[family-name:var(--font-display)] text-3xl font-medium">{ftpWatts}</span>
            <span className="ml-1 text-sm text-zinc-500">W FTP</span>
          </p>
          <p className="mt-3 text-center text-xs text-zinc-500">
            {vonGarmin ? "Von Garmin gemessen." : "Von dir selbst eingetragen — keine Messung."} Ein Bestwert-Profil
            über 5 s bis 20 min bräuchte die Watt-Kurve jeder einzelnen Einheit — die holen wir nicht, um Garmins
            Schnittstelle nicht zu überlasten.
          </p>
        </>
      ) : (
        <p className="py-10 text-center text-sm text-zinc-500">
          Noch keine Leistungswerte. Sobald Garmin eine FTP kennt (Radfahren mit Leistungsmesser), steht sie hier.
        </p>
      )}
    </div>
  );
}
