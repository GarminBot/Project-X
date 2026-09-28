import React from "react";
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { AUS, F, INOUT } from "../marke";
import { laenge, von, type SzenenName } from "../takt";

/**
 * Eine Szene auf der Taktkarte. Schnitte liegen auf dem Schlag.
 *
 * "strich": der rote Jetzt-Strich der Tagesachse wischt von links nach rechts
 * ueber das Bild und legt die neue Szene frei — die Zeit laeuft vorwaerts.
 * Dafuer beginnt die Szene `WISCH` Bilder vor ihrem Schlag und liegt ueber
 * der alten; der Strich erreicht den rechten Rand genau auf dem Schlag.
 */
export type Uebergang = "schub" | "zoom" | "hart" | "hoch" | "strich";
import { WISCH } from "../cues";
export { WISCH };

export const Szene: React.FC<{
  name: SzenenName;
  ein?: Uebergang;
  aus?: Uebergang;
  children: React.ReactNode;
}> = ({ name, ein = "schub", aus = "schub", children }) => {
  const vorlauf = ein === "strich" ? WISCH : 0;
  return (
    <Sequence from={von(name) - vorlauf} durationInFrames={laenge(name) + vorlauf} name={name} layout="none">
      <Rahmen dauer={laenge(name) + vorlauf} vorlauf={vorlauf} ein={ein} aus={aus}>
        {children}
      </Rahmen>
    </Sequence>
  );
};

const Rahmen: React.FC<{ dauer: number; vorlauf: number; ein: Uebergang; aus: Uebergang; children: React.ReactNode }> = ({ dauer, vorlauf, ein, aus, children }) => {
  const f = useCurrentFrame();
  const { width } = useVideoConfig();
  const E = 9;
  const A = 7;
  const pe = interpolate(f, [0, E], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  const pa = interpolate(f, [dauer - A, dauer], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT });
  let tx = 0, ty = 0, sc = 1, blur = 0, op = 1;
  if (ein === "schub") { tx += (1 - pe) * 90; blur += (1 - pe) * 14; }
  if (ein === "zoom") { sc *= 0.92 + 0.08 * pe; blur += (1 - pe) * 10; }
  if (ein === "hoch") { ty += (1 - pe) * 90; blur += (1 - pe) * 14; }
  if (aus === "schub") { tx -= pa * 90; blur += pa * 14; op *= 1 - pa * 0.2; }
  if (aus === "zoom") { sc *= 1 + 0.12 * pa; blur += pa * 12; op *= 1 - pa * 0.3; }
  if (aus === "hoch") { ty -= pa * 90; blur += pa * 14; }

  // Der Strich: von links nach rechts in `vorlauf` Bildern
  const ps = vorlauf > 0 ? interpolate(f, [0, vorlauf], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT }) : 1;
  const kante = ps * (width + 40) - 20;
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          transform: `translate(${tx}px, ${ty}px) scale(${sc})`, filter: blur > 0.3 ? `blur(${blur}px)` : undefined, opacity: op,
          clipPath: ps < 1 ? `inset(0 ${Math.max(0, width - kante)}px 0 0)` : undefined,
        }}
      >
        {children}
      </AbsoluteFill>
      {ps < 1 && (
        <>
          <div style={{ position: "absolute", top: 0, bottom: 0, left: kante - 5, width: 10, background: F.hellrot }} />
          <div style={{ position: "absolute", top: 0, bottom: 0, left: kante - 180, width: 175, background: "linear-gradient(90deg, rgba(255,90,79,0), rgba(255,90,79,0.18))" }} />
        </>
      )}
    </AbsoluteFill>
  );
};
