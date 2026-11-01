import React from "react";
import { Composition, Still } from "remotion";
import { Film } from "./Film";
import { DAUER, FPS } from "./takt";
import { ladeSchrift } from "./schrift";
import { Reel } from "./reel/Reel";
import { ReelTitel } from "./reel/Haken";
import { DAUER as REEL_DAUER } from "./reel/takt";
import { GleicheFrage5 } from "./gleiche-frage/GleicheFrage";
import { DAUER as GF5_DAUER } from "./gleiche-frage/folge5";
import { Pruefbild } from "./gleiche-frage/Pruefbild";

ladeSchrift();

export const Root: React.FC = () => (
  <>
    <Composition id="Quer" component={Film} durationInFrames={DAUER} fps={FPS} width={1920} height={1080} />
    <Composition id="Hoch" component={Film} durationInFrames={DAUER} fps={FPS} width={1080} height={1920} />
    {/* Der 30-Sekunden-Reel (REEL.md): eigene Taktkarte, dieselben Szenen */}
    <Composition id="Reel" component={Reel} durationInFrames={REEL_DAUER} fps={FPS} width={1080} height={1920} defaultProps={{ ton: true }} />
    <Still id="ReelTitel" component={ReelTitel} width={1080} height={1920} />
    {/* Reels «Gleiche Frage» (GLEICHE-FRAGE.md): echte Aufnahmen aus public/gleiche-frage (lokal, nicht versioniert) */}
    <Composition id="GleicheFrage5" component={GleicheFrage5} durationInFrames={GF5_DAUER} fps={FPS} width={1080} height={1920} defaultProps={{ ton: true }} />
    <Composition id="GFPruefbild" component={Pruefbild} durationInFrames={2000} fps={FPS} width={384} height={848} defaultProps={{ datei: "gleiche-frage/f5/b.mp4", t: 29, modus: "sequenz" as const }} />
  </>
);
