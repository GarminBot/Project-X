import React from "react";
import { F } from "../marke";

/**
 * Das Zeichen: die beiden i auf der Signalrot-Kachel, Form "Schraeg" —
 * dieselbe Zeichnung wie site/public/favicon.svg und web/components/Zeichen.tsx.
 *
 * Fuer die Animation sind die vier Teile einzeln steuerbar: `kachel` (0..1),
 * `striche` und `punkte` je als [erstes i, zweites i] (0..1). Ein Strich
 * gleitet entlang seiner eigenen Schraege herein, von unten links.
 */
export const STRICHE = ["M32.39 47L45.39 47L39.36 78L26.36 78Z", "M57.14 38L70.14 38L62.36 78L49.36 78Z"];
export const PUNKTE = ["M35.89 29L48.89 29L46.36 42L33.36 42Z", "M60.64 20L73.64 20L71.11 33L58.11 33Z"];
// Richtung der Schraege (unten links -> oben rechts), normiert: dx 6.03, dy -31
const RX = 6.03 / 31.58;
const RY = -31 / 31.58;

export const Zeichen: React.FC<{
  groesse: number;
  kachel?: number;
  striche?: [number, number];
  punkte?: [number, number];
  kachelFarbe?: string;
  strichFarbe?: string;
  radius?: number;
  style?: React.CSSProperties;
}> = ({ groesse, kachel = 1, striche = [1, 1], punkte = [1, 1], kachelFarbe = F.rot, strichFarbe = F.weiss, radius = 22, style }) => {
  const id = React.useId().replace(/:/g, "");
  const teil = (d: string, p: number, weg: number, key: string) => {
    const dx = -RX * weg * (1 - p);
    const dy = -RY * weg * (1 - p);
    return <path key={key} d={d} fill={strichFarbe} opacity={p <= 0 ? 0 : 1} transform={`translate(${dx} ${dy})`} />;
  };
  return (
    <svg viewBox="0 0 100 100" width={groesse} height={groesse} style={{ overflow: "visible", ...style }}>
      <defs>
        <clipPath id={`zk${id}`}>
          <rect width="100" height="100" rx={radius} />
        </clipPath>
      </defs>
      <g style={{ transformOrigin: "50px 50px", transform: `scale(${0.6 + 0.4 * kachel})` }} opacity={kachel <= 0 ? 0 : Math.min(1, kachel * 3)}>
        <rect width="100" height="100" rx={radius} fill={kachelFarbe} />
      </g>
      <g clipPath={kachel > 0 ? `url(#zk${id})` : undefined}>
        {teil(STRICHE[0], striche[0], 60, "s0")}
        {teil(STRICHE[1], striche[1], 60, "s1")}
        {teil(PUNKTE[0], punkte[0], 30, "p0")}
        {teil(PUNKTE[1], punkte[1], 30, "p1")}
      </g>
    </svg>
  );
};
