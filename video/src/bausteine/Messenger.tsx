import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { AUS, F, SCHRIFT } from "../marke";
import { STATUS_H } from "./Handy";

/**
 * Ein Messenger im Allgemeinen, keine Kopie einer bestimmten App — wie die
 * nachgestellte Ansicht auf der Website (site/components/Telegram.tsx):
 * der Coach "Ruben" mit rundem Signalrot-Zeichen, Blasen in Russ und Toenung.
 */
export const Kopf: React.FC<{ name?: string }> = ({ name = "Ruben" }) => (
  <div style={{ position: "absolute", left: 0, right: 0, top: STATUS_H, height: 64, display: "flex", alignItems: "center", gap: 12, padding: "0 16px", borderBottom: `1px solid ${F.linie}`, background: F.russ, fontFamily: SCHRIFT }}>
    <div style={{ fontSize: 26, color: F.hellrot, width: 18, marginRight: 2 }}>‹</div>
    <div style={{ width: 40, height: 40, borderRadius: 20, background: F.rot, color: F.weiss, fontWeight: 800, fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>{name[0]}</div>
    <div style={{ lineHeight: 1.2 }}>
      <div style={{ fontSize: 16.5, fontWeight: 700, color: F.tinte }}>{name}</div>
      <div style={{ fontSize: 12.5, color: F.grau }}>dein Coach · Sniixx</div>
    </div>
  </div>
);

export const Blase: React.FC<{
  von: "coach" | "du";
  zeit?: string;
  children: React.ReactNode;
  start: number;
  style?: React.CSSProperties;
  breite?: number;
}> = ({ von, zeit, children, start, style, breite = 300 }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [start, start + 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  if (f < start) return null;
  const du = von === "du";
  return (
    <div style={{ display: "flex", justifyContent: du ? "flex-end" : "flex-start", ...style }}>
      <div
        style={{
          maxWidth: breite, padding: "10px 14px 8px", fontFamily: SCHRIFT, fontSize: 15.5, lineHeight: 1.42, color: F.tinte,
          background: du ? F.toenung : F.flaeche2, borderRadius: du ? "18px 18px 5px 18px" : "18px 18px 18px 5px",
          transform: `translateY(${(1 - p) * 26}px) scale(${0.94 + 0.06 * p})`, transformOrigin: du ? "100% 100%" : "0 100%", opacity: p,
        }}
      >
        {children}
        {zeit && <div style={{ fontSize: 11, color: F.blass, textAlign: "right", marginTop: 3 }}>{zeit}</div>}
      </div>
    </div>
  );
};

export const Tippt: React.FC<{ start: number; ende: number; style?: React.CSSProperties }> = ({ start, ende, style }) => {
  const f = useCurrentFrame();
  if (f < start || f >= ende) return null;
  const p = interpolate(f, [start, start + 6], [0, 1], { extrapolateRight: "clamp" });
  return (
    <div style={{ display: "flex", ...style }}>
      <div style={{ background: F.flaeche2, borderRadius: "18px 18px 18px 5px", padding: "14px 16px", display: "flex", gap: 6, opacity: p }}>
        {[0, 1, 2].map((i) => {
          const w = Math.sin((f - start) * 0.45 - i * 0.9);
          return <div key={i} style={{ width: 8, height: 8, borderRadius: 4, background: F.grau, opacity: 0.45 + 0.55 * Math.max(0, w), transform: `translateY(${-Math.max(0, w) * 3}px)` }} />;
        })}
      </div>
    </div>
  );
};

/**
 * Text, der Wort fuer Wort erscheint — wie eine Antwort, die ankommt.
 * Segmente sind Text oder hervorgehobene Werte ({ m: "7.7 h Schlaf", bei }).
 */
export type Segment = string | { m: string; bei: number };
export const Strom: React.FC<{ segmente: Segment[]; start: number; tempo?: number }> = ({ segmente, start, tempo = 1.2 }) => {
  const f = useCurrentFrame();
  let n = 0;
  return (
    <span style={{ whiteSpace: "pre-wrap" }}>
      {segmente.map((seg, si) => {
        if (typeof seg !== "string") {
          const j = n;
          n += seg.m.split(" ").length;
          return (
            <span key={si} style={{ opacity: f >= start + j * tempo ? 1 : 0 }}>
              <Marke bei={seg.bei}>{seg.m}</Marke>
            </span>
          );
        }
        return seg.split(/(\s+)/).map((t, i) => {
          if (t === "") return null;
          if (/^\s+$/.test(t)) return <span key={si + "-" + i}>{t}</span>;
          const j = n++;
          return (
            <span key={si + "-" + i} style={{ opacity: f >= start + j * tempo ? 1 : 0 }}>
              {t}
            </span>
          );
        });
      })}
    </span>
  );
};

/** Ein hervorgehobener Wert in einer Blase: ein roter Balken wischt darunter. */
export const Marke: React.FC<{ children: React.ReactNode; bei: number }> = ({ children, bei }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [bei, bei + 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  return (
    <span style={{ position: "relative", whiteSpace: "nowrap" }}>
      <span style={{ position: "absolute", left: -3, right: -3, top: "8%", bottom: "4%", background: F.rot, borderRadius: 4, transform: `scaleX(${p})`, transformOrigin: "0 50%" }} />
      <span style={{ position: "relative", color: p > 0.5 ? F.weiss : undefined, fontWeight: p > 0.5 ? 700 : undefined }}>{children}</span>
    </span>
  );
};
