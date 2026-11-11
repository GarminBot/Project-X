import React from "react";
import { F, SCHRIFT } from "../marke";
import { FOLIEN as T, VON } from "./forschung5Daten";
import { Schluss, WerteKarte } from "./muster";
import { B, BildFenster, Folie, Hinweis, Kicker, L, Schlagzeile, Unterzeile } from "./teile";

/**
 * Karussell «Was sagt die Forschung? · Folge 5» (KARUSSELL.md): vier Folien
 * 1080×1350 im Bild des Reels. Texte und Zahlen aus forschung5Daten.ts.
 */

// Die Plan-Ansicht in doppelter Dichte (Aufnahme fuer das Launch-Video): im Fenster bleibt sie scharf
const SAISON = "screens/plan-desktop.png";

/**
 * Tapering als Schema: 14 Tage, der Umfang (Balken) faellt exponentiell auf 45 %,
 * die Intensitaet (Linie) bleibt auf ihrer Hoehe. Am Ende das Rennen.
 */
const TaperGrafik: React.FC<{ oben: number }> = ({ oben }) => {
  const g = T.haken.grafik;
  const tage = 14;
  const bb = 40;
  const luecke = 16;
  const hoch = 270;
  const k = Math.log(1 / 0.45) / (tage - 1);
  const breit = tage * bb + (tage - 1) * luecke;
  return (
    <div style={{ position: "absolute", left: L, top: oben, width: B, height: hoch + 120, fontFamily: SCHRIFT }}>
      {/* Intensitaet: eine Linie auf gleicher Hoehe */}
      <div style={{ position: "absolute", left: 0, top: 0, fontSize: 28, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: F.hellrot }}>{g.intensitaet}</div>
      <div style={{ position: "absolute", left: 0, top: 46, width: breit, height: 8, borderRadius: 4, background: `linear-gradient(90deg, ${F.rot}, ${F.hellrot})`, boxShadow: "0 0 26px rgba(255,90,79,0.7)" }} />
      {/* Umfang: Balken je Tag */}
      {Array.from({ length: tage }, (_, i) => {
        const h = hoch * Math.exp(-k * i);
        return <div key={i} style={{ position: "absolute", left: i * (bb + luecke), top: 66 + hoch - h, width: bb, height: h, borderRadius: 10, background: `linear-gradient(180deg, rgba(247,239,238,${0.95 - i * 0.02}), rgba(247,239,238,${0.55 - i * 0.015}))` }} />;
      })}
      {/* Das Rennen */}
      <div style={{ position: "absolute", left: breit + 28, top: 66 + hoch - 104, width: 104, height: 104, borderRadius: "50%", background: F.rot, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 26px 60px -18px rgba(217,43,32,0.95)" }}>
        <svg width={52} height={56} viewBox="0 0 26 28"><path d="M4 26V3M4 4h16l-4 5 4 5H4" fill="none" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
      <div style={{ position: "absolute", left: 0, top: 66 + hoch + 16, width: B, display: "flex", justifyContent: "space-between", fontSize: 30, fontWeight: 700, color: "rgba(247,239,238,0.82)" }}>
        <span>{g.start} · <span style={{ color: F.tinte, fontWeight: 800 }}>{g.umfang}</span> sinkt</span>
        <span style={{ width: 132, textAlign: "center", color: F.tinte, fontWeight: 800 }}>{g.ziel}</span>
      </div>
    </div>
  );
};

// ── 1 · Haken ────────────────────────────────────────────
const Folie1: React.FC = () => (
  <Folie nr={1} von={VON} warm={0.55} fuss="wischen" saat={19}>
    <Kicker rot={T.haken.kicker[0]} text={T.haken.kicker[1]} />
    <Schlagzeile text={T.haken.gross} oben={212} groesse={114} />
    <TaperGrafik oben={610} />
    <Unterzeile text={T.haken.unter} oben={1030} groesse={40} />
    <Hinweis text={T.haken.grafik.schema} oben={1146} />
  </Folie>
);

// ── 2 · Die Zahlen (Bosquet et al. 2007) ─────────────────
const Folie2: React.FC = () => (
  <Folie nr={2} von={VON} warm={0.3} saat={37}>
    <Kicker rot={T.zahlen.kicker[0]} text={T.zahlen.kicker[1]} />
    <Schlagzeile text={T.zahlen.gross} oben={206} groesse={116} />
    <WerteKarte oben={482} zeilen={T.zahlen.zeilen} />
    <Unterzeile text={T.zahlen.unter} oben={980} groesse={38} />
    <Hinweis text={T.zahlen.quelle} oben={1100} />
  </Folie>
);

// ── 3 · In der App: das Taper-Band vor dem Rennen ────────
const Folie3: React.FC = () => (
  <Folie nr={3} von={VON} warm={0.45} saat={49}>
    <Kicker rot={T.plan.kicker[0]} text={T.plan.kicker[1]} />
    <Schlagzeile text={T.plan.gross} oben={206} groesse={124} />
    <BildFenster
      bild={SAISON} quelleB={2880} oben={504} innen={24} abstand={12} pose={{ rx: 4, ry: -5, rz: 0.8 }}
      reihen={[[{ x: 1000, y: 742, b: 640, h: 152 }], [{ x: 2140, y: 1048, b: 640, h: 78 }]]}
      rahmen={[{ reihe: 1, x: 2156, y: 1056, b: 568, h: 64 }]}
    />
    <Unterzeile text={T.plan.unter} oben={924} groesse={46} />
    <Hinweis text={T.plan.hinweis} oben={1070} />
  </Folie>
);

// ── 4 · Schluss ──────────────────────────────────────────
const Folie4: React.FC = () => <Schluss nr={4} von={VON} gross={T.schluss.gross} unter={T.schluss.unter} groesse={112} />;

export const FORSCHUNG5: React.FC[] = [Folie1, Folie2, Folie3, Folie4];
