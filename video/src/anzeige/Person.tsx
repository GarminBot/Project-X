import React from "react";
import { AbsoluteFill, Easing, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { F, SCHLAG, SCHRIFT } from "../marke";
import { App, k, LAGE, Satz, Schluss } from "./Anzeige";
import { FOLGEN, PERSON, TEXT, type Folge } from "./daten";
import { DREHBUCH, type Einstellung } from "./personen";

/** Filme mit Person (ANZEIGE.md): vier erzeugte Szenen um die echte App-Aufnahme. Schnitte und Szenen in personen.ts, Sätze in daten.ts. */
const T = PERSON.T, l = LAGE.hoch;

const Szene: React.FC<Einstellung & { szene: string }> = ({ szene, nr, von, bis, ab, z, x, y }) => {
  const f = useCurrentFrame();
  if (f < von || f >= bis) return null;
  return (
    <Sequence from={von} durationInFrames={bis - von} layout="none">
      <AbsoluteFill style={{ overflow: "hidden" }}>
        {/* jede Einstellung geht einen Hauch weiter hinein */}
        <OffthreadVideo muted src={staticFile(`anzeige/${szene}-${nr}.mp4`)} startFrom={Math.round(ab * 30)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${z * (1 + 0.0007 * (f - von))})`, transformOrigin: `${x}% ${y}%` }} />
        {/* Die Wände sind hell: oben dunkler, damit die Sätze stehen */}
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(18,10,9,0.9) 0%, rgba(18,10,9,0.78) 22%, rgba(18,10,9,0) 40%)" }} />
      </AbsoluteFill>
    </Sequence>
  );
};

export const Person: React.FC<{ folge: Folge }> = ({ folge }) => {
  const X = FOLGEN[folge].text, { szene, vorn, hinten, film: aufnahme } = DREHBUCH[folge];
  const f = useCurrentFrame();
  const satz = { groesse: l.text.satz, x: l.text.x, y: l.text.y, b: l.text.b };
  const film = f < T.app + 10 || (f >= T.morgen && f < T.schluss + 12);
  const schein = k(f, T.app, T.app + 20) * (1 - k(f, T.schluss, T.schluss + 15));
  const hoch = (1 - k(f, T.app, T.app + 10, SCHLAG)) * 1920;
  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden" }}>
      {vorn.map((s) => <Szene key={s.von} szene={szene} {...s} />)}
      {f >= T.app && f < T.morgen && (
        <AbsoluteFill style={{ background: F.russTief, transform: `translateY(${hoch}px)` }}>
          <AbsoluteFill style={{ opacity: schein, background: "radial-gradient(circle at 50% 62%, #3f1c19 0%, rgba(63,28,25,0) 62%)" }} />
        </AbsoluteFill>
      )}
      {f < T.morgen && <App format="hoch" l={l} ab={T.app} bis={T.schluss} film={aufnahme} />}
      {f >= T.app + 2 && f < T.morgen && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: l.text.y + l.text.satz * 2.6 + 60, background: `linear-gradient(180deg, ${F.russTief} 78%, rgba(18,10,9,0) 100%)` }} />
      )}
      {hinten.map((s) => <Szene key={s.von} szene={szene} {...s} />)}
      <Satz text={X.auftakt} von={0} bis={T.striche[0]} sofort {...satz} />
      <Satz text={X.aber} von={T.striche[0]} bis={T.absagen} {...satz} />
      <Satz text={X.frage} von={T.absagen + 2} bis={T.schreib} {...satz} />
      <Satz text={X.schreib} von={T.schreib} bis={T.app} {...satz} />
      <Satz text={X.genuegt} von={T.dazwischen} bis={T.antwort} {...satz} />
      <Satz text={X.antwort} von={T.antwort} bis={T.neu} {...satz} />
      <Satz text={X.neu} von={T.neu} bis={T.morgen} {...satz} />
      <Satz text={X.dann} von={T.morgen} bis={T.feld} {...satz} />
      <Satz text={X.danach} von={T.feld} bis={T.schluss} {...satz} />
      {f < T.schluss + 12 && (
        <div style={{ position: "absolute", left: l.demo.x, top: l.demo.y, fontFamily: SCHRIFT, fontSize: 28, fontWeight: 500, color: film ? F.tinteWeich : F.blass }}>{film ? PERSON.ki : TEXT.demo}</div>
      )}
      {f >= T.schluss && <AbsoluteFill style={{ background: F.russTief, opacity: k(f, T.schluss, T.schluss + 12, Easing.linear) }} />}
      <Schluss format="hoch" ab={T.schluss} />
    </AbsoluteFill>
  );
};
