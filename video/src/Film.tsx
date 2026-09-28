import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { Korn } from "./bausteine/Flaeche";
import { Szene } from "./bausteine/Szene";
import { F } from "./marke";
import { laenge, von } from "./takt";
import { Drop, LebenBruch, Puls } from "./szenen/Auftakt";
import { ChatSzene } from "./szenen/Chat";
import { Essen, Form, Heute, Nacht, Rennen } from "./szenen/Daten";
import { Finale, Sport, Vertrauen } from "./szenen/Schluss";
import { Morgen, UhrSzene, Verbinden } from "./szenen/Tag";

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: F.russTief }}>
    <Sequence from={von("puls")} durationInFrames={laenge("puls")} name="puls" layout="none">
      <Puls />
    </Sequence>
    <Sequence from={von("leben")} durationInFrames={laenge("leben") + laenge("bruch")} name="leben+bruch" layout="none">
      <LebenBruch />
    </Sequence>
    <Sequence from={von("drop")} durationInFrames={laenge("drop")} name="drop" layout="none">
      <Drop />
    </Sequence>
    <Szene name="verbinden" ein="zoom" aus="hart">
      <Verbinden />
    </Szene>
    <Szene name="morgen" ein="strich" aus="hart">
      <Morgen />
    </Szene>
    <Szene name="uhr" ein="strich" aus="hart">
      <UhrSzene />
    </Szene>
    <Szene name="chat" ein="strich" aus="hart">
      <ChatSzene />
    </Szene>
    <Szene name="essen" ein="strich" aus="hart">
      <Essen />
    </Szene>
    <Szene name="heute" ein="strich">
      <Heute />
    </Szene>
    <Szene name="nacht" ein="hoch">
      <Nacht />
    </Szene>
    <Szene name="form">
      <Form />
    </Szene>
    <Szene name="rennen" aus="hart">
      <Rennen />
    </Szene>
    <Sequence from={von("sport")} durationInFrames={laenge("sport")} name="sport" layout="none">
      <Sport />
    </Sequence>
    <Sequence from={von("vertrauen")} durationInFrames={laenge("vertrauen")} name="vertrauen" layout="none">
      <Vertrauen />
    </Sequence>
    <Sequence from={von("finale")} durationInFrames={laenge("finale")} name="finale" layout="none">
      <Finale />
    </Sequence>
    <Korn />
    <Audio src={staticFile("ton/ton.wav")} />
  </AbsoluteFill>
);
