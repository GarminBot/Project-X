import React from "react";
import { AbsoluteFill, Easing, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { F, SCHLAG, SCHRIFT } from "../marke";
import { App, k, LAGE, Satz, Schluss } from "./Anzeige";
import { LEA, TEXT } from "./daten";

/**
 * «Lea hat Turnier» (ANZEIGE.md): die feste Figur der Anzeigen, vier erzeugte Szenen
 * (public/anzeige/lea-1.mp4 bis lea-4.mp4, lokal) um die echte App-Aufnahme.
 */
const T = LEA.T, X = LEA.text, l = LAGE.hoch;

/** Einstellungen, hart auf dem Schlag: Szene, Sekunde in der Quelle, Zoom und Blickpunkt in Prozent. Köpfe bleiben unter dem Titel. */
type Einstellung = { nr: number; von: number; bis: number; ab: number; z: number; x: number; y: number };
const VORN: Einstellung[] = [
  { nr: 1, von: 0, bis: T.striche[0], ab: 0, z: 1, x: 50, y: 40 },
  { nr: 1, von: T.striche[0], bis: T.striche[2], ab: 1.7, z: 1.3, x: 48, y: 36 },
  { nr: 1, von: T.striche[2], bis: T.absagen, ab: 3.2, z: 1.85, x: 47, y: 32 },
  { nr: 2, von: T.absagen, bis: T.schreib, ab: 0, z: 1, x: 50, y: 50 },
  { nr: 2, von: T.schreib, bis: T.app + 10, ab: 2, z: 1.45, x: 46, y: 20 },
];
const HINTEN: Einstellung[] = [
  { nr: 3, von: T.morgen, bis: T.feld, ab: 0.3, z: 1.16, x: 50, y: 0 },
  { nr: 4, von: T.feld, bis: T.feld + 20, ab: 0.25, z: 1, x: 50, y: 50 },
  { nr: 4, von: T.feld + 20, bis: T.schluss + 12, ab: 1.27, z: 1.3, x: 50, y: 0 }, // läuft unter der Blende zur Schlusskarte weiter
];

const Szene: React.FC<Einstellung> = ({ nr, von, bis, ab, z, x, y }) => {
  const f = useCurrentFrame();
  if (f < von || f >= bis) return null;
  return (
    <Sequence from={von} durationInFrames={bis - von} layout="none">
      <AbsoluteFill style={{ overflow: "hidden" }}>
        {/* jede Einstellung geht einen Hauch weiter hinein */}
        <OffthreadVideo muted src={staticFile(`anzeige/lea-${nr}.mp4`)} startFrom={Math.round(ab * 30)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${z * (1 + 0.0007 * (f - von))})`, transformOrigin: `${x}% ${y}%` }} />
        {/* Die Wände sind hell: oben dunkler, damit die Sätze stehen */}
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(18,10,9,0.9) 0%, rgba(18,10,9,0.78) 22%, rgba(18,10,9,0) 40%)" }} />
      </AbsoluteFill>
    </Sequence>
  );
};

export const Lea: React.FC = () => {
  const f = useCurrentFrame();
  const satz = { groesse: l.text.satz, x: l.text.x, y: l.text.y, b: l.text.b };
  const film = f < T.app + 10 || (f >= T.morgen && f < T.schluss + 12);
  const schein = k(f, T.app, T.app + 20) * (1 - k(f, T.schluss, T.schluss + 15));
  const hoch = (1 - k(f, T.app, T.app + 10, SCHLAG)) * 1920;
  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden" }}>
      {VORN.map((s) => <Szene key={s.von} {...s} />)}
      {f >= T.app && f < T.morgen && (
        <AbsoluteFill style={{ background: F.russTief, transform: `translateY(${hoch}px)` }}>
          <AbsoluteFill style={{ opacity: schein, background: "radial-gradient(circle at 50% 62%, #3f1c19 0%, rgba(63,28,25,0) 62%)" }} />
        </AbsoluteFill>
      )}
      {f < T.morgen && <App format="hoch" l={l} ab={T.app} bis={T.schluss} />}
      {f >= T.app + 2 && f < T.morgen && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: l.text.y + l.text.satz * 2.6 + 60, background: `linear-gradient(180deg, ${F.russTief} 78%, rgba(18,10,9,0) 100%)` }} />
      )}
      {HINTEN.map((s) => <Szene key={s.von} {...s} />)}
      <Satz text={X.samstag} von={0} bis={T.striche[0]} sofort {...satz} />
      <Satz text={X.turnier} von={T.striche[0]} bis={T.absagen} {...satz} />
      <Satz text={X.absagen} von={T.absagen + 2} bis={T.schreib} {...satz} />
      <Satz text={X.schreib} von={T.schreib} bis={T.app} {...satz} />
      <Satz text={X.genuegt} von={T.dazwischen} bis={T.antwort} {...satz} />
      <Satz text={X.antwort} von={T.antwort} bis={T.neu} {...satz} />
      <Satz text={X.neu} von={T.neu} bis={T.morgen} {...satz} />
      <Satz text={X.morgen} von={T.morgen} bis={T.feld} {...satz} />
      <Satz text={X.feld} von={T.feld} bis={T.schluss} {...satz} />
      {f < T.schluss + 12 && (
        <div style={{ position: "absolute", left: l.demo.x, top: l.demo.y, fontFamily: SCHRIFT, fontSize: 28, fontWeight: 500, color: film ? F.tinteWeich : F.blass }}>{film ? X.ki : TEXT.demo}</div>
      )}
      {f >= T.schluss && <AbsoluteFill style={{ background: F.russTief, opacity: k(f, T.schluss, T.schluss + 12, Easing.linear) }} />}
      <Schluss format="hoch" ab={T.schluss} />
    </AbsoluteFill>
  );
};
