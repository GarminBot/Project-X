import React from "react";
import { Composition, registerRoot } from "remotion";
import { WERBUNG } from "./Clips";
import { B, FPS, H } from "./schnitt";
import { ladeWerbeschrift } from "./schrift";

// Eigener Einstieg, damit die Werbeclips ohne die uebrigen Filme buendeln (WERBUNG.md).
ladeWerbeschrift();
registerRoot(() => (
  <>
    {WERBUNG.map((w) => <Composition key={w.id} id={w.id} component={w.clip} durationInFrames={w.dauer} fps={FPS} width={B} height={H} defaultProps={{ ton: true }} />)}
  </>
));
