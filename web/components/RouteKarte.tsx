"use client";

/**
 * Die Strecke auf einer Karte — mit Umschalter und Zoom.
 *
 * Gemeldet am 19.09.2026: "hintergrund soll aenderbar sein (satelitenmodus und
 * das andere openstreet), ich muss zoomen koennen um es genauer sehen zu
 * koennen, wo ich durchgerannt bin".
 *
 * ── WARUM KEINE KACHELKARTE ─────────────────────────────────────────────────
 * Der uebliche Weg waere Leaflet oder MapLibre mit Kacheln. Beides scheidet
 * hier aus demselben Grund aus, aus dem die Karte ueber unseren Server laeuft:
 * Kacheln laedt der BROWSER, und damit saehe der Kartendienst die IP des
 * Athleten neben den Koordinaten, an denen er trainiert. Die
 * Datenschutzerklaerung zaehlt die Empfaenger auf und schliesst mit "Niemand
 * sonst." Ein eigener Kachel-Proxy waere der Ausweg, kostet aber ein Vielfaches
 * an Abrufen (zwoelf Kacheln je Ansicht gegen ein WMS-Bild) — und OpenStreetMap
 * verbietet ihn ausdruecklich.
 *
 * Stattdessen ist JEDE Zoomstufe ein eigener Kartenabruf mit engerer
 * Bounding-Box. Ein Bild je Ansicht statt zwoelf, und der Athlet kommt in
 * keiner Protokollzeile eines Dritten vor. Der Preis: zwischen zwei Stufen
 * liegt eine Ladezeit, und man zieht nicht fluessig wie in einer Kachelkarte.
 *
 * ── DIE SPUR ZEICHNET DER BROWSER ───────────────────────────────────────────
 * Sie liegt als eigenes SVG ueber dem Bild — so bleibt sie bei jeder
 * Bildschirmgroesse scharf, und beim Zoomen muss nicht auf das neue Bild
 * gewartet werden. Voraussetzung ist, dass beide aus DERSELBEN Box rechnen:
 * deshalb `rundeAusschnitt` auf beiden Seiten (siehe dort).
 */
import { useRef, useState } from "react";
import { rundeAusschnitt, zeichneAufKarte, ZOOM_MAX, type Ausschnitt, type Route } from "@/lib/route";

/** Muss zu app/api/karte/[id] passen — sonst liegt die Spur neben der Karte. */
const BREITE = 900;
const HOEHE = 510;

const STUFEN = [1, 2, 4, 8];

export function RouteKarte({
  route,
  aktivitaetId,
  className,
}: {
  route: Route;
  aktivitaetId: string;
  className?: string;
}) {
  const [stil, setStil] = useState<"karte" | "luftbild">("karte");
  const [a, setA] = useState<Ausschnitt>({ zoom: 1, cx: 0.5, cy: 0.5 });
  const [laedt, setLaedt] = useState(false);
  const zieh = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const ausschnitt = rundeAusschnitt(a);
  const z = zeichneAufKarte(route, BREITE, HOEHE, ausschnitt.zoom > 1 ? ausschnitt : undefined);
  if (!z.pfad) return null;

  const quelle =
    `/api/karte/${aktivitaetId}?stil=${stil}` +
    (ausschnitt.zoom > 1 ? `&z=${ausschnitt.zoom}&cx=${ausschnitt.cx}&cy=${ausschnitt.cy}` : "");

  function setzeZoom(neu: number) {
    setA((alt) => ({ ...alt, zoom: Math.min(ZOOM_MAX, Math.max(1, neu)) }));
    setLaedt(true);
  }

  // Ziehen verschiebt den Mittelpunkt. Die Strecke, die der Finger im BILD
  // zuruecklegt, entspricht bei Zoom z nur dem z-ten Teil der Gesamtbox —
  // sonst springt die Karte um ein Vielfaches der Bewegung.
  function start(e: React.PointerEvent<SVGSVGElement>) {
    // Bei voller Ansicht gibt es nichts zu verschieben — dann bleibt der
    // Zeiger frei fuer das Rollen der Seite.
    if (ausschnitt.zoom <= 1 || !svgRef.current) return;
    zieh.current = { x: e.clientX, y: e.clientY, cx: ausschnitt.cx, cy: ausschnitt.cy };
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Fremde Zeiger-Id (synthetische Ereignisse) — Ziehen geht trotzdem.
    }
  }

  function bewege(e: React.PointerEvent<SVGSVGElement>) {
    const z0 = zieh.current;
    const r = svgRef.current?.getBoundingClientRect();
    if (!z0 || !r) return;
    const dx = (e.clientX - z0.x) / r.width / ausschnitt.zoom;
    const dy = (e.clientY - z0.y) / r.height / ausschnitt.zoom;
    setA((alt) => ({ ...alt, cx: z0.cx - dx, cy: z0.cy - dy }));
  }

  function ende() {
    if (zieh.current) setLaedt(true);
    zieh.current = null;
  }

  return (
    <div className={className ?? "relative"}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${BREITE} ${HOEHE}`}
        className="h-auto w-full touch-pan-y select-none"
        style={{ cursor: ausschnitt.zoom > 1 ? "grab" : "default" }}
        role="img"
        aria-label={`Aufgezeichnete Strecke, ${(route.laengeM / 1000).toFixed(1)} km${z.rundkurs ? ", Rundkurs" : ""}${ausschnitt.zoom > 1 ? `, ${ausschnitt.zoom}-fach vergroessert` : ""}`}
        onPointerDown={start}
        onPointerMove={bewege}
        onPointerUp={ende}
        onPointerCancel={ende}
      >
        <image
          href={quelle}
          x={0}
          y={0}
          width={BREITE}
          height={HOEHE}
          preserveAspectRatio="xMidYMid slice"
          onLoad={() => setLaedt(false)}
          onError={() => setLaedt(false)}
        />
        <path
          d={z.pfad}
          fill="none"
          stroke="#ffffff"
          strokeWidth={9}
          strokeOpacity={0.9}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={z.pfad}
          fill="none"
          stroke="#1f6f4e"
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={z.start.x} cy={z.start.y} r={8} fill="#1f6f4e" stroke="#ffffff" strokeWidth={3} />
        {!z.rundkurs && (
          <circle cx={z.ende.x} cy={z.ende.y} r={8} fill="#ffffff" stroke="#1f6f4e" strokeWidth={3} />
        )}
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2">
        <div className="pointer-events-auto flex justify-end gap-1">
          {(
            [
              ["karte", "Karte"],
              ["luftbild", "Satellit"],
            ] as const
          ).map(([wert, text]) => (
            <button
              key={wert}
              type="button"
              onClick={() => {
                if (stil !== wert) {
                  setStil(wert);
                  setLaedt(true);
                }
              }}
              aria-pressed={stil === wert}
              className={`rounded px-2 py-1 text-[11px] font-medium shadow-sm transition ${
                stil === wert
                  ? "bg-[var(--brand)] text-white"
                  : "bg-white/90 text-neutral-800 hover:bg-white"
              }`}
            >
              {text}
            </button>
          ))}
        </div>

        <div className="pointer-events-auto flex items-end justify-between gap-2">
          <span
            className={`rounded bg-black/55 px-2 py-1 text-[11px] text-white transition-opacity ${
              laedt ? "opacity-100" : "opacity-0"
            }`}
            aria-live="polite"
          >
            {laedt ? "Karte wird geladen…" : ""}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setzeZoom(STUFEN.filter((s) => s < ausschnitt.zoom).pop() ?? 1)}
              disabled={ausschnitt.zoom <= 1}
              aria-label="Herauszoomen"
              className="h-8 w-8 rounded bg-white/90 text-lg leading-none text-neutral-800 shadow-sm transition hover:bg-white disabled:opacity-40"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setzeZoom(STUFEN.find((s) => s > ausschnitt.zoom) ?? ZOOM_MAX)}
              disabled={ausschnitt.zoom >= ZOOM_MAX}
              aria-label="Hineinzoomen"
              className="h-8 w-8 rounded bg-white/90 text-lg leading-none text-neutral-800 shadow-sm transition hover:bg-white disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
