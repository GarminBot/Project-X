/**
 * Die aufgezeichnete Strecke als Bild.
 *
 * BEWUSST OHNE KARTENHINTERGRUND. Eine Hintergrundkarte braucht einen
 * Kachel-Anbieter, und damit entweder Geld (MapTiler ab 29 $/Monat, weil die
 * Gratisstufe ausdruecklich nicht-kommerziell ist) oder eine zweite
 * Attributionspflicht auf jeder Seite, auf der die Strecke auftaucht — auch im
 * Telegram-Bild, wo sie niemand mitliest. Die Spur allein beantwortet die
 * Frage, um die es geht ("wo war ich, und wie sah die Runde aus"), kostet
 * nichts und funktioniert offline.
 *
 * SERVER-KOMPONENTE: reines SVG, kein Zustand, kein Client-JS. Dieselbe
 * Zeichnung entsteht mit derselben Funktion im Telegram-Bild
 * (lib/routeBild.ts) — eine zweite Fassung waere die Stelle, an der die beiden
 * Darstellungen auseinanderlaufen.
 */
import { zeichneRoute, type Route } from "@/lib/route";

export function RouteBild({
  route,
  breite = 600,
  hoehe = 340,
  className,
}: {
  route: Route;
  breite?: number;
  hoehe?: number;
  className?: string;
}) {
  const z = zeichneRoute(route, breite, hoehe);
  if (!z.pfad) return null;

  return (
    <svg
      viewBox={`0 0 ${breite} ${hoehe}`}
      className={className ?? "h-auto w-full"}
      role="img"
      aria-label={`Aufgezeichnete Strecke, ${(route.laengeM / 1000).toFixed(1)} km${z.rundkurs ? ", Rundkurs" : ""}`}
    >
      {/* Der breite, blasse Strich darunter laesst die Linie auch dort lesbar
          bleiben, wo sie sich selbst kreuzt — bei einer Runde mit mehreren
          Schleifen sonst ein Knaeuel. */}
      <path
        d={z.pfad}
        fill="none"
        stroke="var(--brand)"
        strokeWidth={6}
        strokeOpacity={0.18}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={z.pfad}
        fill="none"
        stroke="var(--brand)"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Start gefuellt, Ende als Ring — bei einem Rundkurs liegen sie
          uebereinander, dann zeigt der Ring den Schluss. */}
      <circle cx={z.start.x} cy={z.start.y} r={5} fill="var(--brand)" />
      {!z.rundkurs && (
        <circle cx={z.ende.x} cy={z.ende.y} r={5} fill="none" stroke="var(--brand)" strokeWidth={2.5} />
      )}
    </svg>
  );
}
