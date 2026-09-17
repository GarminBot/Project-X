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
import { zeichneAufKarte, zeichneRoute, type Route } from "@/lib/route";

/** Seitenverhaeltnis der Kartenansicht — muss zu app/api/karte/[id] passen. */
const KARTE_BREITE = 900;
const KARTE_HOEHE = 510;

export function RouteBild({
  route,
  breite = 600,
  hoehe = 340,
  className,
  /**
   * Mit id kommt eine Karte darunter — geladen von /api/karte/[id], also von
   * UNSEREM Server. Der Kartendienst sieht damit nie die IP des Athleten,
   * was die Zusage "Niemand sonst" in der Datenschutzerklaerung haelt.
   *
   * Ohne id bleibt es bei der Spur auf gedecktem Grund. Beides ist gueltig:
   * die Karte ist eine Verbesserung der Darstellung, keine Voraussetzung.
   */
  aktivitaetId,
  stil = "karte",
}: {
  route: Route;
  breite?: number;
  hoehe?: number;
  className?: string;
  aktivitaetId?: string;
  stil?: "karte" | "luftbild";
}) {
  // Mit Karte gilt das Seitenverhaeltnis des Kartenausschnitts, sonst das
  // uebergebene: die Bounding-Box wird auf das Bildformat aufgeweitet, und
  // ein anderes Format hier wuerde die Linie neben die Karte legen.
  const b = aktivitaetId ? KARTE_BREITE : breite;
  const h = aktivitaetId ? KARTE_HOEHE : hoehe;
  const z = aktivitaetId ? zeichneAufKarte(route, b, h) : zeichneRoute(route, b, h);
  if (!z.pfad) return null;

  return (
    <svg
      viewBox={`0 0 ${b} ${h}`}
      className={className ?? "h-auto w-full"}
      role="img"
      aria-label={`Aufgezeichnete Strecke, ${(route.laengeM / 1000).toFixed(1)} km${z.rundkurs ? ", Rundkurs" : ""}`}
    >
      {aktivitaetId && (
        // Die Quellenangabe ist in dieses Bild eingebrannt (lib/routeBild.ts).
        // Liefert der Dienst nichts (ausserhalb der Abdeckung, Ausfall), kommt
        // 204 zurueck und die Flaeche bleibt leer — die Spur steht dann auf
        // dem gewohnten Grund, statt dass ein Loch entsteht.
        <image
          href={`/api/karte/${aktivitaetId}${stil === "luftbild" ? "?stil=luftbild" : ""}`}
          x={0}
          y={0}
          width={b}
          height={h}
          preserveAspectRatio="none"
        />
      )}
      {/* OHNE Karte: ein breiter, blasser Strich darunter haelt die Linie auch
          dort lesbar, wo sie sich selbst kreuzt.
          MIT Karte: ein weisser Saum statt des blassen — die Markenfarbe liegt
          auf einer Karte gemessen auf 77-92 % der Flaeche unter dem
          WCAG-Mindestkontrast, siehe lib/routeBild.ts. */}
      <path
        d={z.pfad}
        fill="none"
        stroke={aktivitaetId ? "#ffffff" : "var(--brand)"}
        strokeWidth={aktivitaetId ? 9 : 6}
        strokeOpacity={aktivitaetId ? 0.9 : 0.18}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={z.pfad}
        fill="none"
        stroke={aktivitaetId ? "#1f6f4e" : "var(--brand)"}
        strokeWidth={aktivitaetId ? 4 : 2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Start gefuellt, Ende als Ring — bei einem Rundkurs liegen sie
          uebereinander, dann zeigt der Ring den Schluss. */}
      <circle
        cx={z.start.x}
        cy={z.start.y}
        r={aktivitaetId ? 7 : 5}
        fill={aktivitaetId ? "#1f6f4e" : "var(--brand)"}
        stroke={aktivitaetId ? "#ffffff" : undefined}
        strokeWidth={aktivitaetId ? 2.5 : undefined}
      />
      {!z.rundkurs && (
        <circle
          cx={z.ende.x}
          cy={z.ende.y}
          r={aktivitaetId ? 7 : 5}
          fill={aktivitaetId ? "#ffffff" : "none"}
          stroke={aktivitaetId ? "#1f6f4e" : "var(--brand)"}
          strokeWidth={aktivitaetId ? 2.5 : 2.5}
        />
      )}
    </svg>
  );
}
