import React from "react";
import { F, SCHRIFT } from "../marke";
import { FOLIEN as T, VON } from "./dazwischenDaten";
import { Chips, Schluss } from "./muster";
import { BildFenster, Folie, Hinweis, Kicker, Schlagzeile, Unterzeile } from "./teile";

/**
 * Karussell «Dazwischen» (KARUSSELL.md): drei Folien 1080×1350 im Bild des
 * Reels. Texte aus dazwischenDaten.ts.
 */

const CHAT = "karussell/chat-planaenderung-dunkel.webp";

/** Was dazukommt: eine Karte aus Glas mit einem Plus, leicht gedreht. */
const Dazu: React.FC<{ text: string; links: number; oben: number; rz: number }> = ({ text, links, oben, rz }) => (
  <div
    style={{
      position: "absolute", left: links, top: oben, display: "flex", alignItems: "center", gap: 22, padding: "20px 38px 22px 24px", borderRadius: 30, transform: `rotate(${rz}deg)`,
      background: "rgba(35,23,21,0.94)", border: `1.5px solid ${F.regel}`, boxShadow: "0 50px 100px -36px rgba(0,0,0,0.95), 0 0 90px -30px rgba(217,43,32,0.45)", fontFamily: SCHRIFT,
    }}
  >
    <span style={{ width: 66, height: 66, borderRadius: "50%", background: F.rot, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <svg width={34} height={34} viewBox="0 0 16 16"><path d="M8 2.5v11M2.5 8h11" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" /></svg>
    </span>
    <span style={{ fontSize: 60, fontWeight: 800, letterSpacing: "-0.03em", color: F.tinte, whiteSpace: "nowrap" }}>{text}</span>
  </div>
);

// ── 1 · Haken ────────────────────────────────────────────
const Folie1: React.FC = () => (
  <Folie nr={1} von={VON} warm={0.55} fuss="wischen" saat={23}>
    <Kicker rot={T.haken.kicker[0]} text={T.haken.kicker[1]} />
    <Schlagzeile text={T.haken.gross} oben={212} groesse={114} />
    <Dazu text={T.haken.karten[0]} links={84} oben={626} rz={-4} />
    <Dazu text={T.haken.karten[1]} links={452} oben={766} rz={3} />
    <Dazu text={T.haken.karten[2]} links={150} oben={912} rz={-2} />
    <Unterzeile text={T.haken.unter} oben={1086} groesse={40} />
  </Folie>
);

// ── 2 · Die Wege, mit dem Chat aus dem Demo-Konto ────────
const Folie2: React.FC = () => (
  <Folie nr={2} von={VON} warm={0.4} saat={43}>
    <Kicker rot={T.wege.kicker[0]} text={T.wege.kicker[1]} />
    <Schlagzeile text={T.wege.gross} oben={206} groesse={108} />
    <BildFenster
      bild={CHAT} quelleB={1200} oben={574} innen={22} abstand={14} ausblenden={86} pose={{ rx: 4, ry: 5, rz: -0.8 }}
      reihen={[[{ x: 195, y: 4, b: 981, h: 134 }], [{ x: 25, y: 184, b: 981, h: 206 }]]}
      striche={[{ reihe: 1, x: 60, y: 247, b: 104 }]}
    />
    <Chips oben={972} texte={T.wege.chips} />
    <Unterzeile text={T.wege.unter} oben={1072} groesse={40} />
    <Hinweis text={T.wege.hinweis} oben={1144} />
  </Folie>
);

// ── 3 · Schluss ──────────────────────────────────────────
const Folie3: React.FC = () => <Schluss nr={3} von={VON} gross={T.schluss.gross} />;

export const DAZWISCHEN: React.FC[] = [Folie1, Folie2, Folie3];
