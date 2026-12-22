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
import { GleicheFrageFolge } from "./gleiche-frage/Schnitt";
import { dauer } from "./gleiche-frage/folge";
import { FOLGE1 } from "./gleiche-frage/folge1";
import { FOLGE4 } from "./gleiche-frage/folge4";
import { FOLGE1KURZ } from "./gleiche-frage/folge1kurz";
import { FOLGE4KURZ } from "./gleiche-frage/folge4kurz";
import { MxReel, MxTitel } from "./mx/MxReel";
import { DAUER as MX_DAUER, FPS as MX_FPS } from "./mx/daten";
import { Selbstversuch, SelbstversuchTitel } from "./selbstversuch/Selbstversuch";
import { DAUER as SV_DAUER } from "./selbstversuch/daten";
import { Immer, IMMER_DAUER } from "./immer/Immer";
import { KARUSSELLS } from "./karussell";

const GleicheFrage1: React.FC<{ ton?: boolean }> = (p) => <GleicheFrageFolge folge={FOLGE1} {...p} />;
const GleicheFrage4: React.FC<{ ton?: boolean }> = (p) => <GleicheFrageFolge folge={FOLGE4} {...p} />;
const GleicheFrage1Kurz: React.FC<{ ton?: boolean }> = (p) => <GleicheFrageFolge folge={FOLGE1KURZ} {...p} />;
const GleicheFrage4Kurz: React.FC<{ ton?: boolean }> = (p) => <GleicheFrageFolge folge={FOLGE4KURZ} {...p} />;

ladeSchrift();

export const Root: React.FC = () => (
  <>
    <Composition id="Quer" component={Film} durationInFrames={DAUER} fps={FPS} width={1920} height={1080} />
    <Composition id="Hoch" component={Film} durationInFrames={DAUER} fps={FPS} width={1080} height={1920} />
    {/* Der 30-Sekunden-Reel (REEL.md): eigene Taktkarte, dieselben Szenen */}
    <Composition id="Reel" component={Reel} durationInFrames={REEL_DAUER} fps={FPS} width={1080} height={1920} defaultProps={{ ton: true }} />
    <Still id="ReelTitel" component={ReelTitel} width={1080} height={1920} />
    {/* Reels «Gleiche Frage» (GLEICHE-FRAGE.md): echte Aufnahmen aus public/gleiche-frage (lokal, nicht versioniert) */}
    <Composition id="GleicheFrage1" component={GleicheFrage1} durationInFrames={dauer(FOLGE1)} fps={FPS} width={1080} height={1920} defaultProps={{ ton: true }} />
    <Composition id="GleicheFrage4" component={GleicheFrage4} durationInFrames={dauer(FOLGE4)} fps={FPS} width={1080} height={1920} defaultProps={{ ton: true }} />
    <Composition id="GleicheFrage1Kurz" component={GleicheFrage1Kurz} durationInFrames={dauer(FOLGE1KURZ)} fps={FPS} width={1080} height={1920} defaultProps={{ ton: true }} />
    <Composition id="GleicheFrage4Kurz" component={GleicheFrage4Kurz} durationInFrames={dauer(FOLGE4KURZ)} fps={FPS} width={1080} height={1920} defaultProps={{ ton: true }} />
    <Composition id="GleicheFrage5" component={GleicheFrage5} durationInFrames={GF5_DAUER} fps={FPS} width={1080} height={1920} defaultProps={{ ton: true }} />
    <Composition id="GFPruefbild" component={Pruefbild} durationInFrames={2000} fps={FPS} width={384} height={848} defaultProps={{ datei: "gleiche-frage/f5/b.mp4", t: 29, modus: "sequenz" as const }} />
    {/* Der erste Motocross-Reel (MX.md): Video des Filmers, darueber die Fakten; 25 fps wie die Quelle */}
    <Composition id="MxReel" component={MxReel} durationInFrames={MX_DAUER} fps={MX_FPS} width={1080} height={1920} />
    <Still id="MxTitel" component={MxTitel} width={1080} height={1920} />
    {/* Reel «Selbstversuch» (SELBSTVERSUCH.md): drei Tage Chatbot und Sniixx, echte Aufnahmen aus public/selbstversuch (lokal) */}
    <Composition id="Selbstversuch" component={Selbstversuch} durationInFrames={SV_DAUER} fps={FPS} width={1080} height={1920} />
    {/* Als Komposition mit 30 fps, nicht als <Still>: ein Still zaehlt mit 1 fps, startFrom={9} waere dann Sekunde 9 der Aufnahme (dort steht das Kontrollzentrum) */}
    <Composition id="SelbstversuchTitel" component={SelbstversuchTitel} durationInFrames={1} fps={FPS} width={1080} height={1920} />
    {/* Anzeige «Irgendwas ist immer» (IMMER.md): 15 Sekunden, zwei Fassungen; Filmszenen aus public/immer (lokal) */}
    <Composition id="ImmerTurnier" component={Immer} durationInFrames={IMMER_DAUER} fps={FPS} width={1080} height={1920} defaultProps={{ fassung: "a" as const }} />
    <Composition id="ImmerNacht" component={Immer} durationInFrames={IMMER_DAUER} fps={FPS} width={1080} height={1920} defaultProps={{ fassung: "b" as const }} />
    {/* Karussell-Folien im Bild des Reels (KARUSSELL.md): je Folie ein Standbild 1080×1350, als Komposition mit 30 fps */}
    {KARUSSELLS.flatMap((k) => k.folien.map((Folie, i) => <Composition key={`${k.name}-${i}`} id={`Karussell-${k.name}-${i + 1}`} component={Folie} durationInFrames={1} fps={FPS} width={1080} height={k.hoehe ?? 1350} />))}
  </>
);
