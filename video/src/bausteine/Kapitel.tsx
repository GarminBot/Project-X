import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { useFormat } from "../format";
import { AUS, F, INOUT, SCHRIFT } from "../marke";
import { Grund } from "./Flaeche";
import { Dachzeile, Zeile } from "./Text";

export type Box = { x: number; y: number; w: number; h: number };

/**
 * Das Geruest einer Funktionsszene. Quer: Text links, Bild rechts. Hoch:
 * Text oben, Bild darunter — und die unteren 16 % bleiben frei, dort liegen
 * bei Reels und TikTok Beschriftung und Knoepfe.
 */
export const Kapitel: React.FC<{
  zeit?: { von: string; nach: string; tag?: string };
  dach?: string;
  titel: string;
  unter?: string;
  dauer: number;
  bild: (a: { hoch: boolean; box: Box; f: number }) => React.ReactNode;
  titelGroesse?: [number, number];
  textBreite?: number;
  hinten?: React.ReactNode;
  /** Bild, auf dem der Schlag liegt (bei einem Strich-Uebergang WISCH, sonst 0). */
  beat?: number;
  /** Die Uhrzeit bildfuellend einschlagen lassen — nur an wenigen Stellen (cues.ts MIT_BLITZ). */
  blitzAn?: boolean;
}> = ({ zeit, dach, titel, unter, dauer, bild, titelGroesse = [96, 92], textBreite = 700, hinten, beat = 0, blitzAn = true }) => {
  const f = useCurrentFrame();
  const { hoch, W, H } = useFormat();
  const box: Box = hoch ? { x: 0, y: 700, w: W, h: 930 } : { x: 900, y: 0, w: W - 900, h: H };
  const b = beat;
  const mitBlitz = !!zeit && blitzAn;
  // Die Uhrzeit schlaegt bildfuellend ein und zieht sich zurueck, waehrend die Szene steht
  const blitz = mitBlitz ? interpolate(f, [b - 1, b, b + 6, b + 13], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
  const blitzS = interpolate(f, [b, b + 13], [1.12, 0.8], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  // Kamera: ein langsamer Schub durch die ganze Szene, wie gefilmt statt gesetzt
  const kamera = 1 + 0.04 * interpolate(f, [b, dauer], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // Mit Einschlag erscheint der Inhalt danach; ohne kommt er schon mit dem Strich
  const inhalt = mitBlitz
    ? interpolate(f, [b + 5, b + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS })
    : zeit ? interpolate(f, [b - 4, b + 4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS }) : 1;
  const ausText = interpolate(f, [dauer - 9, dauer], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT });
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Grund hell={0.8} />
      {hinten}
      <AbsoluteFill style={{ opacity: zeit ? inhalt : 1, transform: `scale(${kamera})`, transformOrigin: hoch ? "50% 70%" : "72% 50%" }}>{bild({ hoch, box, f })}</AbsoluteFill>
      <div
        style={{
          position: "absolute", left: hoch ? 80 : 150, top: hoch ? 170 : 0, height: hoch ? undefined : H, width: hoch ? W - 160 : textBreite,
          display: "flex", flexDirection: "column", justifyContent: hoch ? "flex-start" : "center", gap: hoch ? 26 : 30,
          opacity: (1 - ausText * 0.8) * (zeit ? inhalt : 1),
        }}
      >
        {zeit && <Zeitmarke von={zeit.von} nach={zeit.nach} tag={zeit.tag} start={mitBlitz ? b + 4 : b - 2} groesse={hoch ? 60 : 58} />}
        {dach && <Dachzeile text={dach} start={b} groesse={hoch ? 30 : 25} />}
        <Zeile text={titel} start={b + (mitBlitz ? 8 : zeit ? 2 : 4)} groesse={hoch ? titelGroesse[1] : titelGroesse[0]} stagger={2.4} />
        {unter && (
          <div style={{ fontFamily: SCHRIFT, fontSize: hoch ? 38 : 32, lineHeight: 1.34, color: F.grau, maxWidth: hoch ? 900 : 640, opacity: interpolate(f, [b + 14, b + 26], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }), transform: `translateY(${interpolate(f, [b + 14, b + 26], [18, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS })}px)` }}>
            {unter}
          </div>
        )}
      </div>
      {blitz > 0 && zeit && (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
          <AbsoluteFill style={{ background: F.russTief, opacity: blitz * 0.92 }} />
          <div
            style={{
              fontFamily: SCHRIFT, fontWeight: 800, fontSize: hoch ? 300 : 380, color: F.hellrot, letterSpacing: "-0.05em", lineHeight: 1,
              transform: `scale(${blitzS})`, opacity: blitz, filter: f > b + 7 ? `blur(${(f - b - 7) * 2}px)` : undefined,
            }}
          >
            {zeit.nach}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

/**
 * Schwebt: ein Geraet im Raum, das sich waehrend der Szene langsam dreht und
 * leicht auf und ab geht — wie ein Produktbild, nicht wie ein Screenshot.
 */
export const Schwebe: React.FC<{
  f: number; dauer: number; drehY?: [number, number]; drehX?: [number, number]; hub?: number; children: React.ReactNode; style?: React.CSSProperties; perspektive?: number;
}> = ({ f, dauer, drehY = [-14, -6], drehX = [6, 3], hub = 10, children, style, perspektive = 1800 }) => {
  const p = interpolate(f, [0, dauer], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT });
  const ry = drehY[0] + (drehY[1] - drehY[0]) * p;
  const rx = drehX[0] + (drehX[1] - drehX[0]) * p;
  const y = Math.sin(f / 22) * hub;
  return (
    <div style={{ perspective: perspektive, ...style }}>
      <div style={{ transform: `translateY(${y}px) rotateY(${ry}deg) rotateX(${rx}deg)`, transformStyle: "preserve-3d" }}>{children}</div>
    </div>
  );
};

/**
 * Die Uhrzeit als Rollzaehler: jede Ziffer rollt vorwaerts von der alten zur
 * neuen, wie ein Fallblatt, das sich dreht. So springt der Tag nicht, er laeuft.
 */
export const Zeitmarke: React.FC<{ von: string; nach: string; tag?: string; start: number; groesse: number }> = ({ von, nach, tag, start, groesse }) => {
  const f = useCurrentFrame();
  const zeichen = nach.split("");
  const alt = von.padStart(nach.length, " ").split("");
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: groesse * 0.36, fontFamily: SCHRIFT }}>
      <div style={{ display: "flex", fontSize: groesse, fontWeight: 800, color: F.hellrot, letterSpacing: "-0.02em", lineHeight: 1 }}>
        {zeichen.map((z, i) => {
          if (!/\d/.test(z)) return <span key={i}>{z}</span>;
          const a = /\d/.test(alt[i]) ? Number(alt[i]) : 0;
          const b = Number(z);
          const schritte = (b - a + 10) % 10;
          const p = interpolate(f, [start + i * 2, start + 16 + i * 2], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
          const pos = p * schritte;
          const folge = Array.from({ length: schritte + 1 }, (_, j) => (a + j) % 10);
          return (
            <span key={i} style={{ display: "inline-block", height: "1em", overflow: "hidden", position: "relative", width: "0.62em" }}>
              <span style={{ position: "absolute", left: 0, right: 0, top: 0, transform: `translateY(${-pos}em)`, display: "flex", flexDirection: "column", alignItems: "center" }}>
                {folge.map((d, j) => (
                  <span key={j} style={{ height: "1em", lineHeight: 1 }}>{d}</span>
                ))}
              </span>
            </span>
          );
        })}
      </div>
      {tag && (
        <div style={{ fontSize: groesse * 0.42, color: F.grau, letterSpacing: "0.1em", textTransform: "uppercase", fontWeight: 600, opacity: interpolate(f, [start + 8, start + 20], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>
          {tag}
        </div>
      )}
    </div>
  );
};

/** Der Uhrzeit-Einschlag allein — fuer Szenen, die nicht das Kapitel-Geruest nutzen. */
export const ZeitBlitz: React.FC<{ zeit: string; beat: number }> = ({ zeit, beat }) => {
  const f = useCurrentFrame();
  const { hoch } = useFormat();
  const b = beat;
  const blitz = interpolate(f, [b - 1, b, b + 6, b + 13], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const s = interpolate(f, [b, b + 13], [1.12, 0.8], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  if (blitz <= 0) return null;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
      <AbsoluteFill style={{ background: F.russTief, opacity: blitz * 0.92 }} />
      <div style={{ fontFamily: SCHRIFT, fontWeight: 800, fontSize: hoch ? 300 : 380, color: F.hellrot, letterSpacing: "-0.05em", lineHeight: 1, transform: `scale(${s})`, opacity: blitz, filter: f > b + 7 ? `blur(${(f - b - 7) * 2}px)` : undefined }}>
        {zeit}
      </div>
    </AbsoluteFill>
  );
};

/** Wie weit der Inhalt nach einem Uhrzeit-Einschlag schon da ist (0..1). */
export const nachBlitz = (f: number, beat: number) => interpolate(f, [beat + 5, beat + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
