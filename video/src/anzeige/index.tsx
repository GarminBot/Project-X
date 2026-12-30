import React from "react";
import { Composition, registerRoot } from "remotion";
import { ladeSchrift } from "../schrift";
import { Anzeige } from "./Anzeige";
import { DAUER, FOLGEN, FPS, MASSE, PERSON, type Folge, type Format, type Haken } from "./daten";
import { Person } from "./Person";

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
    {(Object.keys(FOLGEN) as Folge[]).map((folge) => (
      <Composition key={folge} id={FOLGEN[folge].id} component={Person} durationInFrames={PERSON.dauer} fps={FPS} width={MASSE.hoch.b} height={MASSE.hoch.h} defaultProps={{ folge }} />
    ))}
  </>
));
