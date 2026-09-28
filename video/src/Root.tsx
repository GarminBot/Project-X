import React from "react";
import { Composition } from "remotion";
import { Film } from "./Film";
import { DAUER, FPS } from "./takt";
import { ladeSchrift } from "./schrift";

ladeSchrift();

export const Root: React.FC = () => (
  <>
    <Composition id="Quer" component={Film} durationInFrames={DAUER} fps={FPS} width={1920} height={1080} />
    <Composition id="Hoch" component={Film} durationInFrames={DAUER} fps={FPS} width={1080} height={1920} />
  </>
);
