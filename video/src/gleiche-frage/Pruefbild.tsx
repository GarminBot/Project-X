import React from "react";
import { AbsoluteFill, Freeze, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";

/**
 * Nur zum Abgleich mit ffmpeg: ein Bild der Aufnahme in Originalgroesse an
 * Sekunde `t`, je nach `modus` ueber <Freeze> oder ueber eine Sequenz, die
 * genau auf diesem Bild beginnt und die Aufnahme ab `startFrom` zeigt.
 */
export const Pruefbild: React.FC<{ datei: string; t: number; modus: "freeze" | "sequenz" }> = ({ datei, t, modus }) => {
  const f = useCurrentFrame();
  const bild = Math.round(t * 30);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {modus === "freeze" ? (
        <Freeze frame={bild}>
          <OffthreadVideo src={staticFile(datei)} muted style={{ width: 384, height: 848 }} />
        </Freeze>
      ) : (
        <Sequence from={f} durationInFrames={1} layout="none">
          <OffthreadVideo src={staticFile(datei)} startFrom={bild} muted style={{ width: 384, height: 848 }} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};
