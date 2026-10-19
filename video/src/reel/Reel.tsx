import React from "react";
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile } from "remotion";
import { Korn } from "../bausteine/Flaeche";
import { F } from "../marke";
import { Drop, LebenBruch } from "../szenen/Auftakt";
import { Nacht } from "../szenen/Daten";
import { Finale, Sport } from "../szenen/Schluss";
import { Verbinden } from "../szenen/Tag";
import { ReelChat } from "./Chat";
import { FINALE_BIO } from "./cues";
import { Haken } from "./Haken";
import { ReelSzene } from "./Rahmen";
import { KARTEN, laenge, von } from "./takt";

/** Ab diesem Reel-Bild (lokal) steht das Raster der Sportarten. */
const RASTER_AB = KARTEN.sport!.find(([, lang]) => lang === 90)![0];

/**
 * Der Reel: 30 s, 1080×1920, 128.57 BPM (REEL.md). Die Szenen der langen
 * Fassung, schneller geschnitten und ueber Zeitkarten auf die Schlaege des
 * Reels gelegt; der Ton (public/ton/reel.wav) rechnet mit denselben Karten.
 *
 * Wo eine Szene steht, faehrt die Kamera in Reel-Zeit heran (`schub`) und
 * pumpt mit der Bassdrum (`puls`) — der Druck soll auch stumm im Bild sein.
 */
export const Reel: React.FC<{ ton?: boolean }> = ({ ton = true }) => (
  <AbsoluteFill style={{ background: F.russTief }}>
    <Sequence from={von("haken")} durationInFrames={laenge("haken")} name="reel haken" layout="none">
      <Haken />
    </Sequence>
    <ReelSzene name="leben" stoss sicher={{ s: 0.86, oy: 250, hell: 0.4 }} demo={{ x: 144, y: 296, bis: 58 }}>
      <LebenBruch mitSatz={false} />
    </ReelSzene>
    <ReelSzene name="drop" schub={{ nach: 1.06, ox: 540, oy: 900, ab: 20 }} puls={0.025}>
      <Drop satzGroesse={90} />
    </ReelSzene>
    <ReelSzene name="verbinden" stoss sicher={{ s: 0.82, oy: 300, dy: 34 }} schub={{ nach: 1.035, ox: 470, oy: 560 }} puls={0.015}>
      <Verbinden unter="Uhr, Strava, Kalender, Telegram oder WhatsApp." />
    </ReelSzene>
    <ReelSzene name="chat" stoss>
      <ReelChat />
    </ReelSzene>
    <ReelSzene name="nacht" stoss sicher={{ s: 0.8, oy: 330, dy: 30 }} schub={{ nach: 1.04, ox: 470, oy: 900 }} demo={{ x: 900, y: 648, ab: 4, rechts: true }}>
      <Nacht />
    </ReelSzene>
    <ReelSzene name="sport" puls={0.02}>
      {(f) => (
        <Sport
          nameUnten={640}
          blitz="stoss"
          raster={{ groesse: 86, mitteX: 480, namen: true, schub: interpolate(f, [RASTER_AB, laenge("sport")], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}
        />
      )}
    </ReelSzene>
    <ReelSzene name="finale">
      <Finale bio={FINALE_BIO} satzGroesse={60} />
    </ReelSzene>
    <Korn />
    {ton && <Audio src={staticFile("ton/reel.wav")} />}
  </AbsoluteFill>
);
