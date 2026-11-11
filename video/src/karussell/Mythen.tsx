import React from "react";
import { F } from "../marke";
import { FOLIEN as T, VON } from "./mythenDaten";
import { FaktMarke, MythosKarte, Schluss } from "./muster";
import { BildFenster, Folie, Geist, Hinweis, Karte, Kicker, Schlagzeile, Unterzeile } from "./teile";

/**
 * Karussell «Mythen zu deinen Daten» (KARUSSELL.md): acht Folien 1080×1350 im
 * Bild des Reels. Jede Mythos-Folie ist gleich gebaut: oben der Mythos als
 * durchgestrichenes Zitat, darunter «Fakt» und die Antwort als Schlagzeile.
 */

// Die Website-Ansicht (1200 px) auf das 2.5-Fache gerechnet (werkzeug/karussell-ansicht.mjs): im Fenster steht sie 2.3-fach
const KALENDER = "karussell/kalender-freigaben-dunkel-gross.png";

// ── 1 · Haken: drei der Mythen als Stapel ────────────────
const Folie1: React.FC = () => {
  const karte = (zitat: string, links: number, oben: number, breite: number, rz: number) => (
    <Karte links={links} oben={oben} breite={breite} pose={{ rz }} style={{ padding: "18px 28px 22px" }}>
      <div style={{ display: "inline-flex", padding: "4px 14px", borderRadius: 999, border: `2px solid ${F.hellrot}`, color: F.hellrot, fontSize: 22, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase" }}>Mythos</div>
      <div style={{ marginTop: 8, fontSize: 40, fontWeight: 700, letterSpacing: "-0.02em", color: F.tinte, whiteSpace: "nowrap" }}>«{zitat}»</div>
    </Karte>
  );
  const z = (i: number) => T.mythen[i].zitat.replace("|", " ");
  return (
    <Folie nr={1} von={VON} warm={0.5} fuss="wischen" saat={17}>
      <Kicker rot={T.haken.kicker[0]} text={T.haken.kicker[1]} />
      <Schlagzeile text={T.haken.gross} oben={212} groesse={130} />
      <Unterzeile text={T.haken.unter} oben={632} groesse={40} />
      {karte(z(0), 60, 766, 690, -2.5)}
      {karte(z(4), 440, 906, 560, 2.5)}
      {karte(z(5), 96, 1046, 650, -1.5)}
    </Folie>
  );
};

// ── 2 bis 7 · je ein Mythos ──────────────────────────────
const Mythos: React.FC<{ i: number }> = ({ i }) => {
  const m = T.mythen[i];
  const kalender = i === 1;
  const zeilen = m.gross.split("|").length;
  const groesse = m.groesse;
  const oben = 598;
  const ende = oben + zeilen * groesse * 1.02;
  return (
    <Folie nr={i + 2} von={VON} warm={i % 2 ? 0.5 : 0.3} saat={31 + i * 12}>
      <Geist text={String(i + 1)} links={724} oben={450} groesse={640} warm={i % 2 === 0} />
      <Kicker rot={`Mythos ${i + 1}`} text={`von ${T.mythen.length}`} />
      <MythosKarte oben={212} zitat={m.zitat} pose={{ rx: 3, ry: i % 2 ? 5 : -5, rz: i % 2 ? 1.2 : -1.2 }} />
      <FaktMarke oben={508} />
      <Schlagzeile text={m.gross} oben={oben} groesse={groesse} />
      {kalender ? (
        <>
          <BildFenster bild={KALENDER} quelleB={3000} oben={ende + 32} innen={24} pose={{ rx: 4, ry: -5, rz: 0.8 }} reihen={[[{ x: 1050, y: 150, b: 930, h: 155 }]]} />
          <Unterzeile text={m.unter} oben={ende + 32 + 192 + 30} groesse={36} />
          <Hinweis text={"hinweis" in m ? m.hinweis : ""} oben={ende + 32 + 192 + 30 + 104} />
        </>
      ) : (
        <>
          <Unterzeile text={m.unter} oben={ende + 36} groesse={44} />
          {"klein" in m ? <Hinweis text={m.klein} oben={ende + 36 + 136} gross /> : null}
        </>
      )}
    </Folie>
  );
};

// ── 8 · Schluss ──────────────────────────────────────────
const Folie8: React.FC = () => <Schluss nr={8} von={VON} gross={T.schluss.gross} unter={T.schluss.unter} />;

export const MYTHEN: React.FC[] = [Folie1, ...T.mythen.map((_, i) => () => <Mythos i={i} />), Folie8];
