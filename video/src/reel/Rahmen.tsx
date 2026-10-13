import React from "react";
import { AbsoluteFill, Freeze, interpolate, Sequence, useCurrentFrame } from "remotion";
import { Grund } from "../bausteine/Flaeche";
import { F, SCHLAG, SCHRIFT } from "../marke";
import { innen, KARTEN, laenge, SCHLAG_F, von, type ReelSzene as SzenenName } from "./takt";

/**
 * Eine Szene des Reels: liegt auf ihren Schlaegen (takt.ts SZENEN) und
 * spielt ihren Inhalt ueber die Zeitkarte ab (takt.ts KARTEN) — so laeuft
 * eine Szene der langen Fassung schneller, langsamer oder ab einem spaeteren
 * Bild, ohne dass sie selbst etwas davon weiss. Je Reel-Bild wird die Szene
 * auf genau ein Bild der langen Fassung eingefroren (`<Freeze>`).
 *
 * `children` darf eine Funktion des Reel-Bilds (lokal) sein: so bekommt eine
 * Szene Werte, die in Reel-Zeit laufen, auch wenn ihre eigene Zeit steht
 * (das Raster haelt drei Bilder der langen Fassung ueber zwei Sekunden).
 *
 * `stoss`: der Schnitt schlaegt ein (kurzer Zoom von 106 % auf 100 %).
 * `sicher`: die Szene verkleinern, damit sie in den Sicherheitszonen von Reels
 * bleibt (oben 200 px, unten 25 %, rechts 140 px) — um den Punkt (540, oy).
 * Dahinter liegt der Grund in voller Groesse, und die Kanten der verkleinerten
 * Szene laufen weich aus: sonst stuende ihr eigener Grund als Kasten im Bild.
 * `schub`: die Kamera faehrt in Reel-Zeit langsam heran (Skalierung von → nach
 * um ox/oy, ab dem Reel-Bild `ab`) — gegen Standbilder, wenn eine Szene steht.
 * `puls`: die Szene pumpt auf jedem Schlag um so viel (0.02 = 2 %) mit der
 * Bassdrum — damit der Takt auch ohne Ton im Bild ist.
 * `demo`: der Hinweis "Demo-Konto" an einer App-Ansicht, in Reel-Koordinaten.
 * `stoss` setzt mit 4 px Unschaerfe ein: der Inhalt steht schon auf dem Schlag.
 */
export type Schub = { von?: number; nach: number; ox: number; oy: number; ab?: number };

export const ReelSzene: React.FC<{
  name: SzenenName;
  stoss?: boolean;
  sicher?: { s: number; oy: number; dy?: number; hell?: number };
  schub?: Schub;
  puls?: number;
  demo?: { x: number; y: number; ab?: number; bis?: number; rechts?: boolean };
  children: React.ReactNode | ((f: number) => React.ReactNode);
}> = ({ name, stoss, sicher, schub, puls, demo, children }) => (
  <Sequence from={von(name)} durationInFrames={laenge(name)} name={`reel ${name}`} layout="none">
    <Stoss an={!!stoss}>
      {sicher && <Grund hell={sicher.hell ?? 0.8} />}
      <Kamera name={name} schub={schub} puls={puls}>
        {sicher ? (
          <AbsoluteFill style={{ transform: `translateY(${sicher.dy ?? 0}px) scale(${sicher.s})`, transformOrigin: `540px ${sicher.oy}px`, ...weich(90) }}>
            <AbsoluteFill style={weich(180)}>
              <Umgerechnet name={name}>{children}</Umgerechnet>
            </AbsoluteFill>
          </AbsoluteFill>
        ) : (
          <Umgerechnet name={name}>{children}</Umgerechnet>
        )}
        {/* Der Hinweis faehrt mit der Kamera mit, damit er an seiner Ansicht bleibt */}
        {demo && <DemoKonto {...demo} />}
      </Kamera>
    </Stoss>
  </Sequence>
);

/** Eine Maske, die an beiden Kanten in Richtung `grad` auf 6 % auslaeuft. */
const weich = (grad: number): React.CSSProperties => {
  const m = `linear-gradient(${grad}deg, transparent 0%, #000 6%, #000 94%, transparent 100%)`;
  return { WebkitMaskImage: m, maskImage: m };
};

/** Wie stark eine Szene auf diesem Reel-Bild pumpt (1 auf dem Schlag, nach 5 Bildern 0). */
export const pumpe = (f: number) => Math.max(0, 1 - (((f % SCHLAG_F) + SCHLAG_F) % SCHLAG_F) / 5);

const Kamera: React.FC<{ name: SzenenName; schub?: Schub; puls?: number; children: React.ReactNode }> = ({ name, schub, puls, children }) => {
  const f = useCurrentFrame();
  if (!schub && !puls) return <>{children}</>;
  const p = schub ? interpolate(f, [schub.ab ?? 0, laenge(name)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
  const s = (schub ? (schub.von ?? 1) + ((schub.nach - (schub.von ?? 1)) * p) : 1) * (1 + (puls ?? 0) * pumpe(f));
  const ox = schub?.ox ?? 540, oy = schub?.oy ?? 960;
  return <AbsoluteFill style={{ transform: `scale(${s})`, transformOrigin: `${ox}px ${oy}px` }}>{children}</AbsoluteFill>;
};

const Umgerechnet: React.FC<{ name: SzenenName; children: React.ReactNode | ((f: number) => React.ReactNode) }> = ({ name, children }) => {
  const f = useCurrentFrame();
  const karte = KARTEN[name];
  // Erst in Reel-Zeit auswerten, dann einfrieren
  const inhalt = typeof children === "function" ? children(f) : children;
  if (!karte) return <>{inhalt}</>;
  return <Freeze frame={innen(karte, f)}>{inhalt}</Freeze>;
};

const Stoss: React.FC<{ an: boolean; children: React.ReactNode }> = ({ an, children }) => {
  const f = useCurrentFrame();
  if (!an) return <AbsoluteFill>{children}</AbsoluteFill>;
  const p = interpolate(f, [0, 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: SCHLAG });
  const unschaerfe = interpolate(f, [0, 3], [4, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ transform: `scale(${1.06 - 0.06 * p})`, filter: unschaerfe > 0.2 ? `blur(${unschaerfe}px)` : undefined }}>
      {children}
    </AbsoluteFill>
  );
};

/** Die erfundenen Daten offen sagen: klein an jeder App-Ansicht. */
export const DemoKonto: React.FC<{ x: number; y: number; ab?: number; bis?: number; rechts?: boolean; groesse?: number }> = ({ x, y, ab = 0, bis = 1e6, rechts, groesse = 24 }) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [ab, ab + 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) * interpolate(f, [bis, bis + 4], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute", top: y, ...(rechts ? { right: 1080 - x } : { left: x }), opacity: o,
        fontFamily: SCHRIFT, fontSize: groesse, fontWeight: 600, letterSpacing: "0.02em", color: F.grau,
        padding: `${Math.round(groesse * 0.21)}px ${Math.round(groesse * 0.58)}px`, borderRadius: 999, border: `1.5px solid ${F.regel}`, background: "rgba(18,10,9,0.72)", whiteSpace: "nowrap",
      }}
    >
      Demo-Konto
    </div>
  );
};
