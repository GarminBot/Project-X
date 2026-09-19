/**
 * Die aufgezeichnete Strecke als Bild.
 *
 * MIT `aktivitaetId` kommt die bedienbare Karte (components/RouteKarte.tsx):
 * Umschalter Karte/Satellit und Zoom. OHNE sie bleibt es bei der Spur auf
 * gedecktem Grund — eine Server-Komponente aus reinem SVG, ohne Zustand und
 * ohne Client-JS.
 *
 * Der Kopf dieser Datei begruendete frueher, warum es GAR KEINEN Hintergrund
 * gibt: ein Kachel-Anbieter kostet Geld oder bringt eine zweite
 * Attributionspflicht. Das galt fuer Kacheln und gilt dort weiter — swisstopos
 * OGD-Bedingungen erlauben die Nutzung dagegen ausdruecklich auch kommerziell,
 * und ein WMS-Bild ist EIN Abruf statt zwoelf. Begruendung im Kopf von
 * lib/kartenHintergrund.ts.
 *
 * Dieselbe Zeichnung entsteht mit derselben Funktion im Telegram-Bild
 * (lib/routeBild.ts) — eine zweite Fassung waere die Stelle, an der die
 * Darstellungen auseinanderlaufen.
 */
import { zeichneRoute, type Route } from "@/lib/route";
import { RouteKarte } from "@/components/RouteKarte";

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
}: {
  route: Route;
  breite?: number;
  hoehe?: number;
  className?: string;
  aktivitaetId?: string;
}) {
  // Mit Karte uebernimmt die bedienbare Fassung — sie bringt das
  // Seitenverhaeltnis des Kartenausschnitts mit, denn die Bounding-Box wird
  // darauf aufgeweitet und ein anderes Format legte die Linie daneben.
  if (aktivitaetId) return <RouteKarte route={route} aktivitaetId={aktivitaetId} className={className} />;

  const z = zeichneRoute(route, breite, hoehe);
  if (!z.pfad) return null;

  return (
    <svg
      viewBox={`0 0 ${breite} ${hoehe}`}
      className={className ?? "h-auto w-full"}
      role="img"
      aria-label={`Aufgezeichnete Strecke, ${(route.laengeM / 1000).toFixed(1)} km${z.rundkurs ? ", Rundkurs" : ""}`}
    >
      {/* Ein breiter, blasser Strich darunter haelt die Linie auch dort
          lesbar, wo sie sich selbst kreuzt. */}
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
