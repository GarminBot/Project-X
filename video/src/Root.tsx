import React from "react";
import { Composition, Still } from "remotion";
import { Film } from "./Film";
import { DAUER, FPS } from "./takt";
import { ladeSchrift } from "./schrift";
import { Reel } from "./reel/Reel";
import { ReelTitel } from "./reel/Haken";
import { DAUER as REEL_DAUER } from "./reel/takt";

ladeSchrift();

export const Root: React.FC = () => (
  <>
    <Composition id="Quer" component={Film} durationInFrames={DAUER} fps={FPS} width={1920} height={1080} />
    <Composition id="Hoch" component={Film} durationInFrames={DAUER} fps={FPS} width={1080} height={1920} />
    {/* Der 30-Sekunden-Reel (REEL.md): eigene Taktkarte, dieselben Szenen */}
    <Composition id="Reel" component={Reel} durationInFrames={REEL_DAUER} fps={FPS} width={1080} height={1920} defaultProps={{ ton: true }} />
    <Still id="ReelTitel" component={ReelTitel} width={1080} height={1920} />
  </>
);
