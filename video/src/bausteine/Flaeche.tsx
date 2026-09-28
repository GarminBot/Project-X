import React from "react";
import { AbsoluteFill, Img, interpolate, random, staticFile, useCurrentFrame } from "remotion";
import { F } from "../marke";

/** Der Grund: Russ, zur Mitte hin eine Spur heller — Tiefe ohne Leuchten. */
export const Grund: React.FC<{ hell?: number }> = ({ hell = 1 }) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(120% 90% at 50% 45%, ${mische(F.russ, "#2a1916", hell * 0.9)} 0%, ${F.russ} 55%, ${F.russTief} 100%)`,
    }}
  />
);

/** Filmkorn und Vignette ueber allem — das Bild atmet, statt digital zu stehen. */
export const Korn: React.FC<{ staerke?: number }> = ({ staerke = 1 }) => {
  const f = useCurrentFrame();
  const x = Math.floor(random(`kx${f}`) * 512);
  const y = Math.floor(random(`ky${f}`) * 512);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill
        style={{
          backgroundImage: `url(${staticFile("korn.png")})`, backgroundPosition: `${x}px ${y}px`,
          opacity: 0.055 * staerke, mixBlendMode: "overlay",
        }}
      />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 85% 75% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.45) 100%)" }} />
    </AbsoluteFill>
  );
};

/** Ein Foto, bildfuellend, mit langsamem Zoom (Ken Burns) und optionaler Rot-Toenung. */
export const Foto: React.FC<{
  src: string;
  zoom?: [number, number];
  dauer: number;
  fokus?: string;
  toenung?: number;
  dunkel?: number;
  verschiebung?: [number, number];
  style?: React.CSSProperties;
}> = ({ src, zoom = [1.08, 1.0], dauer, fokus = "50% 50%", toenung = 0, dunkel = 0.35, verschiebung = [0, 0], style }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, dauer], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const z = zoom[0] + (zoom[1] - zoom[0]) * p;
  const dx = verschiebung[0] * p;
  const dy = verschiebung[1] * p;
  return (
    <AbsoluteFill style={{ overflow: "hidden", ...style }}>
      <Img
        src={staticFile(src)}
        style={{
          width: "100%", height: "100%", objectFit: "cover", objectPosition: fokus,
          transform: `scale(${z}) translate(${dx}%, ${dy}%)`,
          filter: toenung > 0 ? `grayscale(${toenung}) contrast(1.08)` : undefined,
        }}
      />
      {toenung > 0 && <AbsoluteFill style={{ background: F.rot, mixBlendMode: "multiply", opacity: toenung }} />}
      {dunkel > 0 && <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(18,10,9,${dunkel * 0.6}) 0%, rgba(18,10,9,${dunkel}) 100%)` }} />}
    </AbsoluteFill>
  );
};

function mische(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
