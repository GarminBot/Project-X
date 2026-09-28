import React from "react";
import { F, SCHRIFT } from "../marke";

/**
 * Eine runde Sportuhr ohne Markenzeichen: Gehaeuse, Luenette mit Teilung,
 * Armband oben und unten. Der Inhalt zeichnet auf ein Rund von 400 x 400.
 */
export const Uhr: React.FC<{ d: number; children?: React.ReactNode; ring?: number; style?: React.CSSProperties }> = ({ d, children, ring = 0, style }) => {
  const s = d / 400;
  return (
    <div style={{ position: "relative", width: d, height: d, ...style }}>
      {/* Armband */}
      {[-1, 1].map((r) => (
        <div
          key={r}
          style={{
            position: "absolute", left: d * 0.2, width: d * 0.6, height: d * 0.62,
            top: r < 0 ? -d * 0.5 : d * 0.88, borderRadius: r < 0 ? `${d * 0.06}px ${d * 0.06}px ${d * 0.02}px ${d * 0.02}px` : `${d * 0.02}px ${d * 0.02}px ${d * 0.06}px ${d * 0.06}px`,
            background: "linear-gradient(90deg,#140d0c,#2a201f 50%,#140d0c)",
            boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.03)",
            WebkitMaskImage: r < 0 ? "linear-gradient(0deg,#000 55%,transparent)" : "linear-gradient(180deg,#000 55%,transparent)",
          }}
        >
          {[0.3, 0.5, 0.7].map((p) => (
            <div key={p} style={{ position: "absolute", left: "12%", right: "12%", top: `${p * 100}%`, height: 1.5 * s, background: "rgba(0,0,0,0.5)" }} />
          ))}
        </div>
      ))}
      {/* Gehaeuse */}
      <div
        style={{
          position: "absolute", inset: 0, borderRadius: "50%",
          background: "conic-gradient(from 200deg,#5a4e4c,#1c1514,#3e3432,#141010,#5a4e4c)",
          boxShadow: `0 ${d * 0.1}px ${d * 0.18}px -${d * 0.04}px rgba(0,0,0,0.8)`,
        }}
      />
      {/* Knoepfe */}
      {[0.28, 0.62].map((t, i) => (
        <div key={i} style={{ position: "absolute", right: -d * 0.025, top: d * t, width: d * 0.05, height: d * 0.1, borderRadius: d * 0.015, background: "linear-gradient(90deg,#2b2322,#534846)" }} />
      ))}
      <div style={{ position: "absolute", left: -d * 0.025, top: d * 0.45, width: d * 0.05, height: d * 0.1, borderRadius: d * 0.015, background: "linear-gradient(90deg,#534846,#2b2322)" }} />
      {/* Luenette */}
      <svg style={{ position: "absolute", inset: d * 0.035 }} width={d * 0.93} height={d * 0.93} viewBox="0 0 400 400">
        <circle cx="200" cy="200" r="198" fill="#0c0908" />
        {Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * Math.PI * 2;
          const lang = i % 5 === 0;
          const r1 = 196, r2 = lang ? 182 : 188;
          return <line key={i} x1={200 + Math.sin(a) * r1} y1={200 - Math.cos(a) * r1} x2={200 + Math.sin(a) * r2} y2={200 - Math.cos(a) * r2} stroke={lang ? "#6d5f5c" : "#3b3130"} strokeWidth={lang ? 3 : 1.6} />;
        })}
        {ring > 0 && (
          <circle cx="200" cy="200" r="189" fill="none" stroke={F.hellrot} strokeWidth="5" strokeDasharray={`${ring * 1187} 1187`} transform="rotate(-90 200 200)" strokeLinecap="round" />
        )}
      </svg>
      {/* Anzeige */}
      <div style={{ position: "absolute", inset: d * 0.1, borderRadius: "50%", overflow: "hidden", background: "#000" }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: 400, height: 400, transform: `scale(${(d * 0.8) / 400})`, transformOrigin: "0 0", fontFamily: SCHRIFT, color: F.weiss }}>
          {children}
        </div>
        <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: "linear-gradient(135deg,rgba(255,255,255,0.1),rgba(255,255,255,0) 40%)" }} />
      </div>
    </div>
  );
};
