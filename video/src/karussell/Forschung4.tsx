import React from "react";
import { FOLIEN as T, VON } from "./forschung4Daten";
import { BalkenKarte, Schluss, ZeilenKarte } from "./muster";
import { BildFenster, Folie, Hinweis, Kicker, Schlagzeile, Unterzeile } from "./teile";

/**
 * Karussell «Was sagt die Forschung? · Folge 4» (KARUSSELL.md): fuenf Folien
 * 1080×1350 im Bild des Reels. Texte und Zahlen aus forschung4Daten.ts.
 */

// Die Plan-Ansicht in doppelter Dichte (Aufnahme fuer das Launch-Video): im Fenster bleibt sie scharf
const PLAN = "screens/plan-desktop.png";

/** Eine Langhantel von der Seite, gezeichnet: Stange, Huelsen, drei Scheiben je Seite. */
const Hantel: React.FC<{ links: number; oben: number; breite: number; drehung?: number }> = ({ links, oben, breite, drehung = -9 }) => {
  const scheibe = (x: number, b: number, h: number, fill: string, k: string) => (
    <g key={k}>
      <rect x={x} y={210 - h / 2} width={b} height={h} rx={Math.min(18, b / 2.4)} fill={fill} />
      <rect x={x + b * 0.16} y={210 - h / 2 + 14} width={b * 0.14} height={h - 28} rx={3} fill="rgba(255,255,255,0.22)" />
    </g>
  );
  // von innen nach aussen: gross (rot), mittel (dunkel), klein (hell), Verschluss
  const seite = (spiegel: boolean) => {
    const x = (von: number, b: number) => (spiegel ? 1000 - von - b : von);
    return (
      <>
        {scheibe(x(250, 56), 56, 404, "url(#hRot)", `a${spiegel}`)}
        {scheibe(x(190, 50), 50, 330, "url(#hDunkel)", `b${spiegel}`)}
        {scheibe(x(142, 38), 38, 236, "url(#hHell)", `c${spiegel}`)}
        <rect x={x(108, 24)} y={166} width={24} height={88} rx={7} fill="url(#hStange)" />
      </>
    );
  };
  return (
    <div style={{ position: "absolute", left: links, top: oben, width: breite, height: breite * 0.42, transform: `rotate(${drehung}deg)`, filter: "drop-shadow(0 60px 50px rgba(0,0,0,0.75)) drop-shadow(0 0 70px rgba(217,43,32,0.28))" }}>
      <svg width={breite} height={breite * 0.42} viewBox="0 0 1000 420">
        <defs>
          <linearGradient id="hStange" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f7efee" /><stop offset="0.55" stopColor="#bba9a6" /><stop offset="1" stopColor="#6f5d5a" /></linearGradient>
          <linearGradient id="hRot" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff6a5f" /><stop offset="0.5" stopColor="#d92b20" /><stop offset="1" stopColor="#8f1810" /></linearGradient>
          <linearGradient id="hDunkel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5a4744" /><stop offset="1" stopColor="#231715" /></linearGradient>
          <linearGradient id="hHell" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f7efee" /><stop offset="1" stopColor="#a69491" /></linearGradient>
        </defs>
        <rect x={0} y={199} width={1000} height={22} rx={11} fill="url(#hStange)" />
        <rect x={60} y={188} width={262} height={44} rx={9} fill="url(#hStange)" />
        <rect x={678} y={188} width={262} height={44} rx={9} fill="url(#hStange)" />
        {seite(false)}
        {seite(true)}
      </svg>
    </div>
  );
};

// ── 1 · Haken ────────────────────────────────────────────
const Folie1: React.FC = () => (
  <Folie nr={1} von={VON} warm={0.55} fuss="wischen" saat={13}>
    <Kicker rot={T.haken.kicker[0]} text={T.haken.kicker[1]} />
    <Schlagzeile text={T.haken.gross} oben={212} groesse={122} />
    <Hantel links={40} oben={640} breite={1000} />
    <Unterzeile text={T.haken.unter} oben={1112} />
  </Folie>
);

// ── 2 · Oekonomie (Rønnestad & Mujika 2014) ──────────────
const Folie2: React.FC = () => (
  <Folie nr={2} von={VON} warm={0.3} saat={29}>
    <Kicker rot={T.oekonomie.kicker[0]} text={T.oekonomie.kicker[1]} />
    <Schlagzeile text={T.oekonomie.gross} oben={206} groesse={104} />
    <ZeilenKarte oben={552} zeilen={T.oekonomie.zeilen} />
    <Hinweis text={T.oekonomie.quelle} oben={1150} />
  </Folie>
);

// ── 3 · Verletzungen (Lauersen et al. 2014) ──────────────
const Folie3: React.FC = () => (
  <Folie nr={3} von={VON} warm={0.5} saat={41}>
    <Kicker rot={T.verletzung.kicker[0]} text={T.verletzung.kicker[1]} />
    <Schlagzeile text={T.verletzung.gross} oben={206} groesse={104} />
    <BalkenKarte oben={560} titel={T.verletzung.titel} balken={T.verletzung.balken} />
    <Unterzeile text={T.verletzung.unter} oben={1050} groesse={36} />
    <Hinweis text={T.verletzung.quelle} oben={1156} />
  </Folie>
);

// ── 4 · In der App: Kraft steht im Plan ──────────────────
const Folie4: React.FC = () => (
  <Folie nr={4} von={VON} warm={0.4} saat={53}>
    <Kicker rot={T.plan.kicker[0]} text={T.plan.kicker[1]} />
    <Schlagzeile text={T.plan.gross} oben={206} groesse={104} />
    <BildFenster
      bild={PLAN} quelleB={2880} oben={470} innen={24} abstand={6} pose={{ rx: 4, ry: -5, rz: 0.8 }}
      reihen={[[{ x: 50, y: 2098, b: 620, h: 60 }], [{ x: 444, y: 2176, b: 804, h: 432 }]]}
      rahmen={[{ reihe: 1, x: 846, y: 2220, b: 396, h: 170 }]}
    />
    <Unterzeile text={T.plan.unter} oben={1080} groesse={40} />
    <Hinweis text={T.plan.hinweis} oben={1150} />
  </Folie>
);

// ── 5 · Schluss ──────────────────────────────────────────
const Folie5: React.FC = () => <Schluss nr={5} von={VON} gross={T.schluss.gross} unter={T.schluss.unter} />;

export const FORSCHUNG4: React.FC[] = [Folie1, Folie2, Folie3, Folie4, Folie5];
