import React from "react";
import { Composition, registerRoot } from "remotion";
import { ladeSchrift } from "../schrift";
import { Anzeige } from "./Anzeige";
import { DAUER, FPS, LEA, MASSE, type Format, type Haken } from "./daten";
import { Lea } from "./Lea";

/** Eigener Einstieg, damit nur diese Anzeige gebündelt wird (werkzeug/anzeige.mjs). */
ladeSchrift();
const FASSUNGEN: { id: string; format: Format; haken: Haken }[] = [
  { id: "LebenHoch", format: "hoch", haken: "leben" },
  { id: "MontagHoch", format: "hoch", haken: "montag" },
  { id: "LebenFeed", format: "feed", haken: "leben" },
  { id: "MontagFeed", format: "feed", haken: "montag" },
  { id: "LebenQuer", format: "quer", haken: "leben" },
];
registerRoot(() => (
  <>
    {FASSUNGEN.map(({ id, format, haken }) => (
      <Composition key={id} id={id} component={Anzeige} durationInFrames={DAUER} fps={FPS} width={MASSE[format].b} height={MASSE[format].h} defaultProps={{ format, haken }} />
    ))}
    <Composition id="LeaHoch" component={Lea} durationInFrames={LEA.dauer} fps={FPS} width={MASSE.hoch.b} height={MASSE.hoch.h} />
  </>
));
