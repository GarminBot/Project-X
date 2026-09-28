import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { AUS, F, INOUT, SCHRIFT } from "../marke";

/**
 * Text, der Wort fuer Wort aus einer Maske steigt. `*rot*` in `text` faerbt
 * ein Wort (oder mehrere, bis zum naechsten *) Hellrot. `|` bricht die Zeile.
 * `aus` ist das Bild, ab dem die Woerter nach oben wieder verschwinden.
 */
type Wort = { w: string; rot: boolean; umbruch?: boolean };

function zerlege(text: string): Wort[] {
  const r: Wort[] = [];
  let rot = false;
  for (const zeile of text.split("|").map((z, i) => ({ z, i }))) {
    if (zeile.i > 0) r.push({ w: "", rot: false, umbruch: true });
    for (const roh of zeile.z.split(" ").filter(Boolean)) {
      let w = roh;
      let dieses = rot;
      if (w.startsWith("*")) { rot = true; dieses = true; w = w.slice(1); }
      if (w.endsWith("*")) { rot = false; w = w.slice(0, -1); }
      else if (w.includes("*")) { const [a, b] = w.split("*"); w = a + b; rot = false; }
      r.push({ w, rot: dieses });
    }
  }
  return r;
}

export const Zeile: React.FC<{
  text: string;
  start?: number;
  groesse: number;
  gewicht?: number;
  farbe?: string;
  rotFarbe?: string;
  stagger?: number;
  dauer?: number;
  aus?: number;
  ausDauer?: number;
  zeilenhoehe?: number;
  laufweite?: number;
  breite?: number | string;
  ausrichtung?: "left" | "center" | "right";
  style?: React.CSSProperties;
  von?: "unten" | "oben";
}> = ({
  text, start = 0, groesse, gewicht = 800, farbe = F.tinte, rotFarbe = F.hellrot, stagger = 2.2, dauer = 16,
  aus, ausDauer = 10, zeilenhoehe = 1.02, laufweite = -0.035, breite, ausrichtung = "left", style, von = "unten",
}) => {
  const f = useCurrentFrame();
  const woerter = zerlege(text);
  let n = 0;
  return (
    <div
      style={{
        fontFamily: SCHRIFT, fontSize: groesse, fontWeight: gewicht, lineHeight: zeilenhoehe,
        letterSpacing: `${laufweite}em`, color: farbe, width: breite, textAlign: ausrichtung,
        display: "flex", flexWrap: "wrap", justifyContent: ausrichtung === "center" ? "center" : ausrichtung === "right" ? "flex-end" : "flex-start",
        columnGap: "0.24em", ...style,
      }}
    >
      {woerter.map((w, i) => {
        if (w.umbruch) return <div key={i} style={{ flexBasis: "100%", height: 0 }} />;
        const k = n++;
        const t0 = start + k * stagger;
        const p = interpolate(f, [t0, t0 + dauer], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
        let y = (von === "unten" ? 1 : -1) * (1 - p) * 105;
        let o = 1;
        if (aus !== undefined) {
          const a0 = aus + k * (stagger * 0.5);
          const q = interpolate(f, [a0, a0 + ausDauer], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT });
          y -= q * 105;
          o = 1 - q * 0.3;
        }
        return (
          <span key={i} style={{ display: "inline-block", overflow: "hidden", paddingBottom: "0.12em", marginBottom: "-0.12em", paddingTop: "0.04em", marginTop: "-0.04em" }}>
            <span style={{ display: "inline-block", transform: `translateY(${y}%)`, opacity: o, color: w.rot ? rotFarbe : undefined, whiteSpace: "pre" }}>
              {w.w}
            </span>
          </span>
        );
      })}
    </div>
  );
};

/** Kleine Dachzeile: roter Strich und Versalien, wie die Abschnittstitel der App. */
export const Dachzeile: React.FC<{ text: string; start?: number; groesse?: number; style?: React.CSSProperties; farbe?: string }> = ({
  text, start = 0, groesse = 26, style, farbe = F.grau,
}) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [start, start + 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  const q = interpolate(f, [start + 4, start + 20], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  return (
    <div style={{ display: "flex", alignItems: "center", gap: groesse * 0.6, fontFamily: SCHRIFT, ...style }}>
      <div style={{ width: groesse * 1.1 * p, height: Math.max(2, groesse * 0.12), background: F.hellrot, borderRadius: 2 }} />
      <div
        style={{
          fontSize: groesse, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: farbe,
          opacity: q, transform: `translateX(${(1 - q) * -16}px)`, whiteSpace: "nowrap",
        }}
      >
        {text}
      </div>
    </div>
  );
};

/** Eine Zahl, die hochzaehlt — mit Schweizer Tausender-Hochkomma. */
export const Zaehler: React.FC<{
  von?: number; bis: number; start: number; dauer?: number; stellen?: number; style?: React.CSSProperties; vorzeichen?: boolean;
}> = ({ von = 0, bis, start, dauer = 24, stellen = 0, style, vorzeichen = false }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [start, start + dauer], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  const v = von + (bis - von) * p;
  const txt = zahl(v, stellen, vorzeichen);
  return <span style={{ fontVariantNumeric: stellen === 0 ? "tabular-nums" : undefined, ...style }}>{txt}</span>;
};

export function zahl(v: number, stellen = 0, vorzeichen = false) {
  const neg = v < 0;
  const a = Math.abs(v).toFixed(stellen);
  const [ganz, rest] = a.split(".");
  const g = ganz.replace(/\B(?=(\d{3})+(?!\d))/g, "’");
  return (neg ? "−" : vorzeichen ? "+" : "") + g + (rest ? "." + rest : "");
}
