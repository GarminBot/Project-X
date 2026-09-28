import React from "react";
import { F } from "../marke";

/**
 * Ein EKG als Streifenschreiber: der Kopf steht bei `kopfX`, die Linie laeuft
 * nach links weg und verblasst. `schlaege` sind die Bilder, in denen ein
 * R-Zacken den Kopf passiert — dieselben Bilder, auf denen der Ton einen
 * Herzschlag setzt.
 */
const g = (x: number, m: number, s: number) => Math.exp(-((x - m) ** 2) / (2 * s * s));

export function ekgWert(tau: number, schlaege: number[]) {
  let y = 0;
  for (const b of schlaege) {
    const d = tau - b;
    if (d < -14 || d > 18) continue;
    y += 0.1 * g(d, -6.5, 1.5);
    y -= 0.12 * g(d, -1.3, 0.42);
    y += 1.0 * g(d, 0, 0.48);
    y -= 0.34 * g(d, 1.25, 0.5);
    y += 0.2 * g(d, 7.5, 2.2);
  }
  return y;
}

export const Ekg: React.FC<{
  f: number;
  breite: number;
  hoehe: number;
  kopfX: number;
  mitteY: number;
  schlaege: number[];
  tempo?: number;
  amp?: number;
  farbe?: string;
  dicke?: number;
  spur?: number;
  kopf?: boolean;
  deckkraft?: number;
}> = ({ f, breite, hoehe, kopfX, mitteY, schlaege, tempo = 22, amp = 190, farbe = F.hellrot, dicke = 5, spur, kopf = true, deckkraft = 1 }) => {
  const id = React.useId().replace(/:/g, "");
  const laenge = spur ?? kopfX / tempo;
  const pts: string[] = [];
  const schritt = 0.2;
  for (let tau = f - laenge; tau <= f + 1e-6; tau += schritt) {
    const x = kopfX - (f - tau) * tempo;
    const y = mitteY - ekgWert(tau, schlaege) * amp;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  const yk = mitteY - ekgWert(f, schlaege) * amp;
  return (
    <svg width={breite} height={hoehe} style={{ position: "absolute", left: 0, top: 0, opacity: deckkraft }}>
      <defs>
        <linearGradient id={`eg${id}`} x1={kopfX - laenge * tempo} x2={kopfX} y1="0" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={farbe} stopOpacity="0" />
          <stop offset="0.55" stopColor={farbe} stopOpacity="0.55" />
          <stop offset="1" stopColor={farbe} stopOpacity="1" />
        </linearGradient>
      </defs>
      <polyline points={pts.join(" ")} fill="none" stroke={`url(#eg${id})`} strokeWidth={dicke} strokeLinejoin="round" strokeLinecap="round" />
      {kopf && (
        <>
          <circle cx={kopfX} cy={yk} r={dicke * 3.2} fill={farbe} opacity={0.18} />
          <circle cx={kopfX} cy={yk} r={dicke * 1.3} fill={F.tinte} />
        </>
      )}
    </svg>
  );
};
