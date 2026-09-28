import React from "react";
import { F, SCHRIFT } from "../marke";

/**
 * Ein Block des Wochenbands — dieselben Flaechen wie web/components/plan/Wochenband.tsx
 * in der dunklen Fassung (Farben aus der Aufnahme gemessen): Grundlage 25 %
 * Hellrot, Intervalle Signalrot, Schwelle Hellrot, Kraft schraffiert,
 * Fixtermin gestreift.
 */
export type Typ = "grundlage" | "hit" | "schwelle" | "kraft" | "fix" | "wettkampf" | "ruhe";

export const BLOCK: Record<Exclude<Typ, "ruhe">, { bg: string; fg: string; ring?: string; muster?: string }> = {
  grundlage: { bg: "#53221e", fg: F.tinte },
  hit: { bg: F.rot, fg: F.weiss },
  schwelle: { bg: "#fd594e", fg: "#1c1414" },
  kraft: { bg: "#351816", fg: F.tinte, ring: "rgba(255,90,79,0.35)", muster: "repeating-linear-gradient(45deg, rgba(255,90,79,0.16) 0 2px, transparent 2px 13px)" },
  fix: { bg: F.flaeche2, fg: F.tinte, ring: F.linie, muster: "repeating-linear-gradient(0deg, rgba(122,102,99,0.25) 0 1px, transparent 1px 10px)" },
  wettkampf: { bg: F.flaeche2, fg: F.tinte, ring: F.linie, muster: "repeating-linear-gradient(0deg, rgba(122,102,99,0.25) 0 1px, transparent 1px 10px)" },
};

export const Planblock: React.FC<{
  typ: Exclude<Typ, "ruhe">;
  titel: string;
  zeile?: string;
  oben?: string;
  obenFarbe?: string;
  unten?: string;
  breite: number;
  hoehe: number;
  s?: number;
  style?: React.CSSProperties;
  durch?: number;
  gedaempft?: number;
}> = ({ typ, titel, zeile, oben, obenFarbe, unten, breite, hoehe, s = 1, style, durch = 0, gedaempft = 0 }) => {
  const b = BLOCK[typ];
  return (
    <div
      style={{
        position: "relative", width: breite, height: hoehe, borderRadius: 7 * s, background: b.bg, color: b.fg,
        boxShadow: b.ring ? `inset 0 0 0 ${1.2 * s}px ${b.ring}` : undefined, overflow: "hidden",
        fontFamily: SCHRIFT, padding: `${9 * s}px ${11 * s}px`, boxSizing: "border-box", opacity: 1 - gedaempft * 0.45,
        ...style,
      }}
    >
      {b.muster && <div style={{ position: "absolute", inset: 0, backgroundImage: b.muster }} />}
      <div style={{ position: "relative" }}>
        {oben && (
          <div style={{ fontSize: 13 * s, fontWeight: 600, letterSpacing: "0.07em", textTransform: "uppercase", opacity: obenFarbe ? 1 : 0.72, color: obenFarbe, marginBottom: 3 * s, whiteSpace: "nowrap" }}>
            {oben}
          </div>
        )}
        <div style={{ fontSize: 17.5 * s, fontWeight: 600, lineHeight: 1.12, position: "relative", display: "inline" }}>
          {titel}
        </div>
        {zeile && <div style={{ fontSize: 14.5 * s, marginTop: 3 * s, opacity: 0.82, lineHeight: 1.15 }}>{zeile}</div>}
        {unten && <div style={{ fontSize: 12.5 * s, marginTop: 6 * s, letterSpacing: "0.07em", textTransform: "uppercase", opacity: 0.7 }}>{unten}</div>}
      </div>
      {durch > 0 && (
        <svg style={{ position: "absolute", inset: 0 }} width={breite} height={hoehe}>
          <line x1={-4} y1={hoehe * 0.85} x2={-4 + (breite + 8) * durch} y2={hoehe * 0.85 - (hoehe * 0.7) * durch} stroke={F.hellrot} strokeWidth={4 * s} strokeLinecap="round" />
        </svg>
      )}
    </div>
  );
};

/** "Ruhetag" wie im Band: eine Linie mit dem Wort in der Mitte. */
export const Ruhetag: React.FC<{ breite: number; s?: number; style?: React.CSSProperties }> = ({ breite, s = 1, style }) => (
  <div style={{ width: breite, display: "flex", alignItems: "center", gap: 8 * s, fontFamily: SCHRIFT, fontSize: 15 * s, color: F.blass, ...style }}>
    <div style={{ flex: 1, height: 1.2 * s, background: F.tick }} />
    Ruhetag
    <div style={{ flex: 1, height: 1.2 * s, background: F.tick }} />
  </div>
);

/** Hoehe eines Blocks wie in der App: 46 + Anteil an der laengsten Einheit x 78 (CSS-px). */
export const blockHoehe = (min: number, maxMin: number) => 46 + Math.min(1, min / maxMin) * 78;
