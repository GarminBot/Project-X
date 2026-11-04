import React from "react";
import { Img, staticFile } from "remotion";
import { F, SCHRIFT } from "../marke";

/**
 * Ein Handy ohne Markenzeichen: Rahmen, Insel, Statusleiste. Der Inhalt
 * zeichnet in den Koordinaten des Bildschirms der App (390 CSS-px breit,
 * 844 hoch) und wird auf die gewuenschte Breite skaliert — die Aufnahmen
 * sind mit DPR 3 geschossen und bleiben bis 3x scharf.
 */
export const SCREEN_W = 390;
export const SCREEN_H = 844;
export const STATUS_H = 54;

export const Handy: React.FC<{
  breite: number;
  zeit?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  hintergrund?: string;
  glanz?: number;
  /** Grund der Statusleiste — der Grund der App darunter (eine fremde App ist nicht Russ). */
  statusFarbe?: string;
}> = ({ breite, zeit = "16:31", children, style, hintergrund = F.russ, glanz = 1, statusFarbe = "#1a0f0e" }) => {
  const rand = breite * 0.034;
  const innenB = breite - 2 * rand;
  const s = innenB / SCREEN_W;
  const innenH = SCREEN_H * s;
  const hoehe = innenH + 2 * rand;
  const r = breite * 0.155;
  return (
    <div style={{ position: "relative", width: breite, height: hoehe, ...style }}>
      {/* Schatten */}
      <div
        style={{
          position: "absolute", inset: 0, borderRadius: r,
          boxShadow: `0 ${breite * 0.12}px ${breite * 0.22}px -${breite * 0.06}px rgba(0,0,0,0.75), 0 ${breite * 0.02}px ${breite * 0.05}px rgba(0,0,0,0.5)`,
        }}
      />
      {/* Tasten */}
      {[
        { links: true, top: 0.19, h: 0.045 },
        { links: true, top: 0.255, h: 0.075 },
        { links: true, top: 0.345, h: 0.075 },
        { links: false, top: 0.27, h: 0.11 },
      ].map((k, i) => (
        <div
          key={i}
          style={{
            position: "absolute", top: hoehe * k.top, height: hoehe * k.h, width: breite * 0.012,
            [k.links ? "left" : "right"]: -breite * 0.009,
            borderRadius: breite * 0.006,
            background: "linear-gradient(90deg,#3b3130,#1b1413)",
          }}
        />
      ))}
      {/* Gehaeuse */}
      <div
        style={{
          position: "absolute", inset: 0, borderRadius: r,
          background: "linear-gradient(145deg,#4a3f3d 0%,#1d1716 22%,#120d0c 55%,#2c2322 100%)",
          padding: breite * 0.006,
        }}
      >
        <div style={{ position: "absolute", inset: breite * 0.006, borderRadius: r - breite * 0.006, background: "#070504" }} />
      </div>
      {/* Bildschirm */}
      <div
        style={{
          position: "absolute", left: rand, top: rand, width: innenB, height: innenH,
          borderRadius: r - rand * 0.9, overflow: "hidden", background: hintergrund,
          transform: "translateZ(0)",
        }}
      >
        <div style={{ position: "absolute", left: 0, top: 0, width: SCREEN_W, height: SCREEN_H, transform: `scale(${s})`, transformOrigin: "0 0" }}>
          {children}
          <Statusleiste zeit={zeit} farbe={statusFarbe} />
        </div>
        {glanz > 0 && (
          <div
            style={{
              position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.55 * glanz,
              background: "linear-gradient(115deg, rgba(255,255,255,0.07) 0%, rgba(255,255,255,0.02) 28%, rgba(255,255,255,0) 42%)",
            }}
          />
        )}
      </div>
    </div>
  );
};

const Statusleiste: React.FC<{ zeit: string; farbe: string }> = ({ zeit, farbe }) => (
  <div style={{ position: "absolute", left: 0, top: 0, width: SCREEN_W, height: STATUS_H, pointerEvents: "none" }}>
    <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: STATUS_H, background: `linear-gradient(${farbe} 70%, ${farbe}00)` }} />
    <div
      style={{
        position: "absolute", left: 38, top: 17, fontFamily: SCHRIFT, fontWeight: 600, fontSize: 16.5,
        color: F.tinte, letterSpacing: -0.2,
      }}
    >
      {zeit}
    </div>
    {/* Insel */}
    <div style={{ position: "absolute", left: (SCREEN_W - 122) / 2, top: 11, width: 122, height: 35, borderRadius: 18, background: "#000" }} />
    {/* Empfang, WLAN, Akku */}
    <svg style={{ position: "absolute", right: 30, top: 19 }} width="78" height="14" viewBox="0 0 78 14">
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={i * 5} y={10 - i * 2.6} width="3.4" height={3 + i * 2.6} rx="0.9" fill={F.tinte} />
      ))}
      <path d="M31 4.2a9.5 9.5 0 0 1 12.6 0l-1.5 1.6a7.3 7.3 0 0 0-9.6 0zM33.3 6.8a6.1 6.1 0 0 1 8 0l-1.5 1.6a3.9 3.9 0 0 0-5 0zM35.6 9.4a2.8 2.8 0 0 1 3.4 0l-1.7 1.9z" fill={F.tinte} />
      <rect x="50.5" y="1.5" width="23" height="11" rx="3.2" fill="none" stroke={F.tinte} strokeOpacity="0.45" strokeWidth="1" />
      <rect x="52.3" y="3.3" width="16.5" height="7.4" rx="1.8" fill={F.tinte} />
      <rect x="74.6" y="5" width="1.8" height="4" rx="0.8" fill={F.tinte} fillOpacity="0.45" />
    </svg>
  </div>
);

/** Eine Aufnahme der App im Handy: 1170 px breit (DPR 3), gezeigt ab `y` CSS-px. */
export const Aufnahme: React.FC<{ src: string; y?: number; oben?: number; style?: React.CSSProperties }> = ({ src, y = 0, oben = STATUS_H, style }) => (
  <Img
    src={staticFile(src)}
    style={{ position: "absolute", left: 0, top: oben - y, width: SCREEN_W, height: "auto", ...style }}
  />
);
