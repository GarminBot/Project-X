import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Grund } from "../bausteine/Flaeche";
import { Strom, Tippt } from "../bausteine/Messenger";
import { WISCH } from "../bausteine/Szene";
import { Zeile } from "../bausteine/Text";
import { CHAT } from "../cues";
import { INOUT } from "../marke";
import { Agenda, GrosseBlase } from "../szenen/Chat";
import { DemoKonto } from "./Rahmen";

/**
 * Das Herzstueck im Reel: dieselben Teile wie die Hochformat-Szene der langen
 * Fassung (Agenda, grosse Blasen, dieselben Bilder aus cues.ts CHAT), aber
 * anders gestapelt — Titel, Gespraech, darunter die Woche. So steht
 * "Erledigt." nicht in der unteren Zone, in der Reels Beschriftung und Knoepfe
 * zeigen. Laeuft in Bildern der langen Szene (takt.ts KARTEN.chat).
 *
 * Nach "Erledigt." faehrt die Woche heran (0.86 → 0.95, links 80 → 50, nach
 * oben bis unter die Antwort): die Aenderungen und ihre Etiketten sind der
 * Beweis, dass sich der Plan aendert — sie sollen auf dem Handy gross stehen.
 * Rechts endet die Woche auch dann vor x 940, unten vor y 1440, und ihre
 * Kopfzeile bleibt unter der Antwort.
 */
export const AGENDA = { s: 0.86, y: 740, x: 80 };
export const AGENDA_NAH = { s: 0.95, y: 703, x: 50 };
/** Die Kopfzeile der Woche in ihren eigenen Koordinaten (Hochformat der langen Fassung). */
const KOPF = { rechts: 1000, y: 527 };

export const ReelChat: React.FC = () => {
  const f = useCurrentFrame();
  const z = interpolate(f, [CHAT.antwort + 4, CHAT.antwort + 16], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT });
  const s = AGENDA.s + (AGENDA_NAH.s - AGENDA.s) * z;
  const x = AGENDA.x + (AGENDA_NAH.x - AGENDA.x) * z;
  const y = AGENDA.y + (AGENDA_NAH.y - AGENDA.y) * z;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Grund hell={0.8} />
      <div style={{ position: "absolute", left: 80, top: 215 }}>
        <Zeile text="Ändert den Plan.|*Nicht nur den Chat.*" start={6} groesse={80} stagger={2.4} />
      </div>
      <div style={{ position: "absolute", left: 80, width: 860, top: 398, display: "flex", flexDirection: "column", gap: 14 }}>
        <GrosseBlase von="du" start={CHAT.frage} groesse={36}>
          Samstag ist ein Fussballturnier dazugekommen. Passt das mit der Radtour?
        </GrosseBlase>
        <Tippt start={CHAT.tippt[0]} ende={CHAT.tippt[1]} style={{ transform: "scale(1.6)", transformOrigin: "0 0", marginBottom: 24 }} />
        <GrosseBlase von="coach" start={CHAT.antwort} groesse={36}>
          <Strom start={CHAT.antwort + 2} tempo={0.8} segmente={[{ m: "Erledigt.", bei: CHAT.antwort + 6 }, " Radtour auf Freitag, der Longrun wird kürzer."]} />
        </GrosseBlase>
      </div>
      {/* Die Woche steht schon beim Schnitt (die Einfahrt der langen Szene faellt weg), die Aenderungen laufen wie dort */}
      <AbsoluteFill style={{ transform: `translate(${x - 80}px, ${y - 534}px) scale(${s})`, transformOrigin: "80px 534px" }}>
        <Agenda f={Math.max(f, WISCH + 24)} />
        <DemoKonto x={KOPF.rechts} y={KOPF.y} rechts groesse={28} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
