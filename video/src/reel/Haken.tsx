import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Ekg } from "../bausteine/Ekg";
import { Grund } from "../bausteine/Flaeche";
import { Zeile } from "../bausteine/Text";
import { Wortmarke } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { AUS, F, SCHRIFT } from "../marke";
import { HAKEN_HERZ } from "./cues";
import { pumpe } from "./Rahmen";
import { SCHLAG_F } from "./takt";

/**
 * Der Satz des Hakens — derselbe wie in der langen Fassung (Puls). Die rote
 * Zeile ist kuerzer und darf groesser stehen; die zwei weissen enden vor dem
 * rechten Rand, an dem Reels ihre Knoepfe zeigen.
 */
const SATZ = "Dein Trainingsplan|weiss nicht, wie du";
const SATZ_ROT = "*geschlafen hast.*";
const Satz: React.FC<{ g: number; rot: number }> = ({ g, rot }) => (
  <>
    <Zeile text={SATZ} start={-60} groesse={g} />
    <Zeile text={SATZ_ROT} start={-60} groesse={rot} style={{ marginTop: rot * 0.02 }} />
  </>
);
/** Die Linie hat schon Geschichte, wenn das erste Bild steht: zwei Schlaege vor Bild 0. */
const VOR = 40;

/**
 * Der Haken: Bild 0 zeigt schon den ganzen Satz, gross — die ersten zwei
 * Sekunden entscheiden, ob jemand weiterwischt. Darunter schlaegt die
 * EKG-Linie auf jedem Schlag, und der Satz pulst mit.
 */
export const Haken: React.FC = () => {
  const f = useCurrentFrame();
  // Der Satz pumpt mit jeder Bassdrum: 6 % auf der Eins, 4 % auf den anderen
  // Schlaegen — der Takt steht so auch stumm im Bild. Dafuer ist der Satz etwas
  // kleiner gesetzt als im Titelbild: auch auf der Spitze endet er vor dem
  // rechten Rand (x 940), an dem Reels ihre Knoepfe zeigen.
  const schlag = Math.floor(f / SCHLAG_F);
  const puls = pumpe(f) * (schlag % 4 === 0 ? 0.06 : 0.04);
  const strich = interpolate(f, [2 * SCHLAG_F, 2 * SCHLAG_F + 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  const schlaege = [-3, -2, -1].map((i) => i * SCHLAG_F).concat(HAKEN_HERZ, [6 * SCHLAG_F]).map((b) => b + VOR);
  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden" }}>
      <Grund hell={0.5} />
      <Ekg f={f + VOR} breite={1080} hoehe={1920} kopfX={830} mitteY={1160} schlaege={schlaege} tempo={17} amp={180} dicke={5} />
      <AbsoluteFill style={{ transform: `scale(${1 + puls})`, transformOrigin: "80px 640px" }}>
        <div style={{ position: "absolute", left: 80, top: 466 }}>
          <Satz g={88} rot={104} />
          {/* Auf Schlag 2 streicht eine Linie unter "geschlafen hast." */}
          <div style={{ height: 9, width: 810, marginTop: 6, borderRadius: 5, background: F.hellrot, transform: `scaleX(${strich})`, transformOrigin: "0 50%" }} />
        </div>
        <div style={{ position: "absolute", left: 80, top: 850, fontFamily: SCHRIFT, fontSize: 40, fontWeight: 600, color: F.grau, display: "flex", gap: 36 }}>
          <span>Nacht · 4 h 12 min</span>
          <span style={{ color: F.hellrot }}>HRV 41 ms</span>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/**
 * Das Titelbild des Reels (1080×1920): Zeichen und Wortmarke, der Satz des
 * Hakens, die Nacht und die Linie. Alles Wichtige im mittleren 3:4-Ausschnitt
 * (y 240–1680), den das Profilraster zeigt.
 */
export const ReelTitel: React.FC = () => {
  const kachel = 120;
  const wmH = Math.round(kachel / 1.149);
  const schlaege = [-3, -2, -1, 0].map((i) => i * SCHLAG_F + VOR);
  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden" }}>
      <Grund hell={0.6} />
      <Ekg f={VOR + 3} breite={1080} hoehe={1920} kopfX={830} mitteY={1360} schlaege={schlaege} tempo={17} amp={190} dicke={5.5} />
      <div style={{ position: "absolute", left: 80, top: 410, display: "flex", alignItems: "center", gap: Math.round(kachel * 0.34) }}>
        <Zeichen groesse={kachel} />
        <Wortmarke hoehe={wmH} />
      </div>
      <div style={{ position: "absolute", left: 80, top: 650 }}>
        <Satz g={93} rot={110} />
      </div>
      <div style={{ position: "absolute", left: 80, top: 1060, fontFamily: SCHRIFT, fontSize: 42, fontWeight: 600, color: F.grau, display: "flex", gap: 36 }}>
        <span>Nacht · 4 h 12 min</span>
        <span style={{ color: F.hellrot }}>HRV 41 ms</span>
      </div>
    </AbsoluteFill>
  );
};
