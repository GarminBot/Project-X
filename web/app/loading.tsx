// Ladezustand fuer jede Seite unterhalb des Wurzel-Layouts.
//
// Ohne diese Datei blieb beim Wechsel auf eine Seite mit Datenbankarbeit
// (Dashboard, /plan, /analytics: mehrere Abfragen, teils Sekunden) die ALTE
// Seite eingefroren stehen, bis die neue fertig gerendert war — ein Klick, auf
// den sichtbar nichts folgt, wird nach zwei Sekunden ein zweiter Klick.
//
// Next.js rendert diese Datei sofort als Suspense-Fallback und streamt die
// Seite nach. Bewusst schlicht: kein Text, der eine Aussage macht, nur die
// Form einer Seite — Kopfzeile, zwei Zeilen, eine Karte — in den Farben des
// Designs, damit der Wechsel nicht flackert.
export default function Loading() {
  return (
    <div className="mx-auto max-w-5xl animate-pulse px-1 py-6" role="status" aria-live="polite" aria-label="Lädt">
      <div className="h-7 w-48 rounded-[10px] bg-hairline" />
      <div className="mt-3 h-4 w-80 max-w-full rounded-[10px] bg-hairline" />
      <div className="mt-2 h-4 w-64 max-w-full rounded-[10px] bg-hairline" />
      <div className="mt-8 h-40 w-full rounded-[10px] border border-hairline" />
      <span className="sr-only">Lädt …</span>
    </div>
  );
}
