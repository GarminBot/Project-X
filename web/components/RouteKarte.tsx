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
 * Bounding-Box: ein Bild je Ansicht statt zwoelf, und der Athlet kommt in
 * keiner Protokollzeile eines Dritten vor.
 *
 * ── WARUM DREI ZUSTAENDE ────────────────────────────────────────────────────
 * Gemeldet am selben Tag, nach dem ersten Bau: "wenn ich einmal zoome hinkt das
 * hintergrund hinterher. auch wenn ich dann verschieben moechte. es sollte ja
 * gleichzeitig sein, sonst verschiebe ich die strecke, und dann erst einen
 * moment spaeter, kommt das hintergrundbild hinterher."
 *
 * Zwei Ursachen, beide hier behoben:
 *
 * 1. Die Bildadresse hing direkt am Zeigerwert. Jede Mausbewegung, die cx in
 *    der zweiten Nachkommastelle aenderte, war eine neue Adresse — also ein
 *    neuer Serverlauf mit Auth, Datenbank, WMS-Abruf und drei sharp-Durchgaengen.
 *    Nachgerechnet mit der echten Rundung: eine Ziehbewegung ueber die halbe
 *    Breite ergab 26 Abrufe bei zweifachem Zoom, eine diagonale 50. Sie
 *    ueberholten sich gegenseitig, und der eigene Dateikopf begruendet den
 *    ganzen WMS-Weg mit "ein Abruf statt zwoelf" — das war durch das Ziehen
 *    aufgehoben.
 *
 * 2. Nichts ueberbrueckte die Wartezeit. Die Spur zeichnete sofort neu, das
 *    Bild lag unveraendert darunter, bis der Server antwortete.
 *
 * Deshalb:
 *   ziel        — was der Athlet gerade sieht. Folgt dem Zeiger ROH, ohne
 *                 Rundung, also ohne Stufen.
 *   angefordert — was in der Bildadresse steht. Aendert sich NUR beim Zoomen,
 *                 beim Stilwechsel und beim Loslassen: ein Abruf je Geste.
 *   geladen     — welcher Ausschnitt im tatsaechlich sichtbaren Bild steckt.
 *
 * Jedes Bild wird ueber `bildLage` von SEINEM Ausschnitt auf `ziel` gerechnet
 * und wandert damit mit dem Finger mit, bis das scharfe Bild da ist.
 *
 * ── DIE SPUR HAENGT AN DERSELBEN RECHNUNG ───────────────────────────────────
 * Sie wird EINMAL fuer die ganze Box gezeichnet und mit derselben `bildLage`
 * transformiert wie die Bilder. Das ist nicht nur schneller (ein Attribut statt
 * eines neu gebauten 30-KB-Pfads je Mausbewegung, gemessen 2.4 ms auf dem
 * Rechner und 8-15 ms auf dem Handy) — es macht ein Auseinanderlaufen von Spur
 * und Karte STRUKTURELL unmoeglich. Beide lesen dieselbe Zielbox aus derselben
 * Funktion; es gibt keine zweite Stelle, an der jemand anders runden koennte.
 */
import { useMemo, useRef, useState } from "react";
import {
  bboxAusschnitt,
  bboxFuer,
  bildLage,
  klemmeMitte,
  rundeAusschnitt,
  zeichneAufKarte,
  ZOOM_MAX,
  type Ausschnitt,
  type Route,
} from "@/lib/route";

/** Muss zu app/api/karte/[id] passen — sonst liegt die Spur neben der Karte. */
const BREITE = 900;
const HOEHE = 510;

const STUFEN = [1, 2, 4, 8];

type Stil = "karte" | "luftbild";
/** Ein Bild ist durch Stil UND Ausschnitt bestimmt — beides gehoert in die Adresse. */
type Lage = { stil: Stil; a: Ausschnitt };

const ANFANG: Ausschnitt = { zoom: 1, cx: 0.5, cy: 0.5 };

export function RouteKarte({
  route,
  aktivitaetId,
  className,
}: {
  route: Route;
  aktivitaetId: string;
  className?: string;
}) {
  const [ziel, setZiel] = useState<Ausschnitt>(ANFANG);
  const [angefordert, setAngefordert] = useState<Lage>({ stil: "karte", a: ANFANG });
  const [geladen, setGeladen] = useState<Lage | null>(null);
  /**
   * Die Adresse, die zuletzt KEIN Bild geliefert hat (Status 204: kein
   * Kartenmaterial fuer diesen Ausschnitt, oder die Quellenangabe war
   * unlesbar). Als Adresse gespeichert, nicht als Schalter — so setzt sie sich
   * von selbst zurueck, sobald etwas anderes angefordert wird.
   */
  const [fehlAdresse, setFehlAdresse] = useState<string | null>(null);

  const zieh = useRef<{ x: number; y: number; von: Ausschnitt; jetzt: Ausschnitt } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const ganz = useMemo(() => bboxFuer(route, BREITE, HOEHE), [route]);
  // Einmal fuer die GANZE Box — die Zoomstufe macht daraus nur eine
  // Transformation, keinen neuen Pfad.
  const z = useMemo(() => zeichneAufKarte(route, BREITE, HOEHE), [route]);

  const adresse = (l: Lage) =>
    `/api/karte/${aktivitaetId}?stil=${l.stil}` +
    (l.a.zoom > 1 ? `&z=${l.a.zoom}&cx=${l.a.cx}&cy=${l.a.cy}` : "");

  const sicht = bboxAusschnitt(ganz, ziel.zoom, ziel.cx, ziel.cy);
  const lageVon = (l: Lage) =>
    bildLage(bboxAusschnitt(ganz, l.a.zoom, l.a.cx, l.a.cy), sicht, BREITE, HOEHE);

  const aAdresse = adresse(angefordert);
  const gAdresse = geladen ? adresse(geladen) : null;
  const leer = fehlAdresse === aAdresse;
  const laedt = !leer && gAdresse !== aAdresse;

  // Die Spur deckt die ganze Box ab — ihre Lage ist die des Zoom-1-Bildes.
  const spur = bildLage(ganz, sicht, BREITE, HOEHE);
  const massstabX = spur.breite / BREITE;
  const massstabY = spur.hoehe / HOEHE;

  /** Eine neue Ansicht: die Anzeige folgt sofort, das Bild wird nachgeladen. */
  function zeige(a: Ausschnitt) {
    setZiel(a);
    setAngefordert((alt) => ({ ...alt, a }));
  }

  function setzeZoom(neu: number) {
    const stufe = Math.min(ZOOM_MAX, Math.max(1, neu));
    // Beim Herauszoomen wird der erlaubte Bereich fuer die Mitte enger — ohne
    // Nachklemmen bliebe ein Wert stehen, der nicht mehr erreichbar ist.
    const mitte = klemmeMitte(ganz, stufe, ziel.cx, ziel.cy);
    zeige(rundeAusschnitt({ zoom: stufe, cx: mitte.cx, cy: mitte.cy }));
  }

  // Ziehen verschiebt den Mittelpunkt. Die Strecke, die der Finger im BILD
  // zuruecklegt, entspricht bei Zoom z nur dem z-ten Teil der Gesamtbox —
  // sonst springt die Karte um ein Vielfaches der Bewegung.
  function start(e: React.PointerEvent<SVGSVGElement>) {
    // Bei voller Ansicht gibt es nichts zu verschieben — dann bleibt der
    // Zeiger frei fuer das Rollen der Seite.
    if (ziel.zoom <= 1 || !svgRef.current) return;
    zieh.current = { x: e.clientX, y: e.clientY, von: ziel, jetzt: ziel };
    try {
      svgRef.current.setPointerCapture(e.pointerId);
    } catch {
      // Fremde Zeiger-Id (synthetische Ereignisse) — Ziehen geht trotzdem.
      // Genau deshalb braucht `bewege` den Riegel unten: ohne Capture kann das
      // Ende-Ereignis ausserhalb des SVG landen und uns nie erreichen.
    }
  }

  function bewege(e: React.PointerEvent<SVGSVGElement>) {
    const z0 = zieh.current;
    if (!z0) return;
    // Maustaste laengst losgelassen, ohne dass ein Ende-Ereignis ankam. Ohne
    // diesen Riegel bliebe die Geste offen: die Spur folgte weiter dem Zeiger,
    // waehrend die Karte auf dem alten Stand stehen bleibt — das Gegenteil
    // dessen, was hier gebaut wird.
    if (e.pointerType === "mouse" && e.buttons === 0) {
      ende();
      return;
    }
    const r = svgRef.current?.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return;
    const dx = (e.clientX - z0.x) / r.width / z0.von.zoom;
    const dy = (e.clientY - z0.y) / r.height / z0.von.zoom;
    // Sofort auf den tatsaechlich erreichbaren Bereich klemmen. Sonst driftet
    // der gespeicherte Wert am Anschlag weiter und der Rueckweg beginnt mit
    // einer toten Zone (gemessen: 450 Pixel bei zweifachem Zoom).
    const mitte = klemmeMitte(ganz, z0.von.zoom, z0.von.cx - dx, z0.von.cy - dy);
    const neu = { zoom: z0.von.zoom, cx: mitte.cx, cy: mitte.cy };
    zieh.current = { ...z0, jetzt: neu };
    setZiel(neu);
  }

  function ende() {
    const z0 = zieh.current;
    zieh.current = null;
    if (!z0) return;
    // Die Adresse rundet. Damit das nachgeladene Bild danach EXAKT in der
    // Flaeche liegt (und kein Streifen am Rand leer bleibt), schnappt die
    // Ansicht auf denselben Wert. Bei drei Nachkommastellen sind das
    // hoechstens 3.6 Pixel — unsichtbar.
    zeige(rundeAusschnitt(z0.jetzt));
  }

  if (!z.pfad) return null;

  const zoom = ziel.zoom;
  const bilder: Array<{ adr: string; l: Lage; oben: boolean }> = [];
  // Das zuletzt geladene Bild liegt unten und ueberbrueckt die Wartezeit.
  if (geladen && gAdresse && gAdresse !== aAdresse && !leer) {
    bilder.push({ adr: gAdresse, l: geladen, oben: false });
  }
  if (!leer) bilder.push({ adr: aAdresse, l: angefordert, oben: true });

  return (
    <div className={className ?? "relative"}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${BREITE} ${HOEHE}`}
        className="h-auto w-full touch-pan-y select-none"
        style={{ cursor: zoom > 1 ? "grab" : "default" }}
        role="img"
        aria-label={`Aufgezeichnete Strecke, ${(route.laengeM / 1000).toFixed(1)} km${z.rundkurs ? ", Rundkurs" : ""}${zoom > 1 ? `, ${zoom}-fach vergroessert` : ""}`}
        onPointerDown={start}
        onPointerMove={bewege}
        onPointerUp={ende}
        onPointerCancel={ende}
        onLostPointerCapture={ende}
      >
        {bilder.map(({ adr, l, oben }) => {
          const p = lageVon(l);
          return (
            <image
              // Der Schluessel haelt jedes Bild an SEINEM Element. Damit feuert
              // das onLoad eines ueberholten Abrufs nicht mehr fuer die neue
              // Lage: das alte Element ist dann samt Handler weg.
              key={adr}
              href={adr}
              x={p.x}
              y={p.y}
              width={p.breite}
              height={p.hoehe}
              // NICHT "slice": der WMS bildet die Bounding-Box immer auf die
              // volle Bildflaeche ab, Ecke auf Ecke. Wichen die Verhaeltnisse
              // je ab, wuerde "slice" zur Mitte hin beschneiden und die Karte
              // still gegen die Spur verschieben; "none" bleibt linear und
              // damit lagerichtig.
              preserveAspectRatio="none"
              onLoad={oben ? () => setGeladen(l) : undefined}
              onError={
                oben
                  ? () => {
                      // Kein Bild fuer diesen Ausschnitt. Das alte stehen zu
                      // lassen waere die schlechtere Wahl: es zeigt zwar
                      // lagerichtig, traegt seine Quellenangabe aber
                      // ausserhalb der Flaeche — und die ist keine
                      // Hoeflichkeit, sondern Lizenzbedingung.
                      setGeladen(null);
                      setFehlAdresse(adr);
                    }
                  : undefined
              }
            />
          );
        })}

        {/*
          Die Spur im Massstab der ganzen Box. Kein neuer Pfad beim Ziehen —
          dieselbe Transformation wie die Bilder darunter.
        */}
        <g transform={`translate(${spur.x} ${spur.y}) scale(${massstabX} ${massstabY})`}>
          <path
            d={z.pfad}
            fill="none"
            stroke="#ffffff"
            strokeWidth={9}
            strokeOpacity={0.9}
            strokeLinecap="round"
            strokeLinejoin="round"
            // Ohne das waere die Linie beim Hineinzoomen achtmal so dick.
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={z.pfad}
            fill="none"
            stroke="#1f6f4e"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {/* Der Radius wird mitskaliert, also vorher herausgerechnet. */}
          <circle
            cx={z.start.x}
            cy={z.start.y}
            r={8 / massstabX}
            fill="#1f6f4e"
            stroke="#ffffff"
            strokeWidth={3}
            vectorEffect="non-scaling-stroke"
          />
          {!z.rundkurs && (
            <circle
              cx={z.ende.x}
              cy={z.ende.y}
              r={8 / massstabX}
              fill="#ffffff"
              stroke="#1f6f4e"
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </g>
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
                if (angefordert.stil !== wert) setAngefordert((alt) => ({ ...alt, stil: wert }));
              }}
              aria-pressed={angefordert.stil === wert}
              className={`rounded px-2 py-1 text-[11px] font-medium shadow-sm transition ${
                angefordert.stil === wert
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
              laedt || leer ? "opacity-100" : "opacity-0"
            }`}
            aria-live="polite"
          >
            {leer ? "Für diesen Ausschnitt gibt es keine Karte." : laedt ? "Karte wird geladen…" : ""}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setzeZoom(STUFEN.filter((s) => s < zoom).pop() ?? 1)}
              disabled={zoom <= 1}
              aria-label="Herauszoomen"
              className="h-8 w-8 rounded bg-white/90 text-lg leading-none text-neutral-800 shadow-sm transition hover:bg-white disabled:opacity-40"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setzeZoom(STUFEN.find((s) => s > zoom) ?? ZOOM_MAX)}
              disabled={zoom >= ZOOM_MAX}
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
