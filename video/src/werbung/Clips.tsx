import React from "react";
import { AbsoluteFill, Html5Audio, interpolate, staticFile, useCurrentFrame } from "remotion";
import { B, H, HEUTE, NEUN, PLAN, KURZ, WELTEN, schlag } from "./schnitt";
import { Absender, Blitz, Ende, Grund, Handy, Kante, Korn, Labor, Marke, PLAKAT, RAND, SCHWARZ, Szene, TEXT, Titel, Umbau, WEISS, aus, rechtsVon } from "./teile";
import { Logo } from "./logo";

const Ton: React.FC<{ id: string; ton: boolean }> = ({ id, ton }) => (ton ? <Html5Audio src={staticFile(`werbung/ton/${id}.wav`)} /> : null);
const klemme = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
type P = { ton?: boolean };

/* 1 ───────────────────────────── Zwei Welten: dieselbe Laeuferin, nachts im Regen und im Labor */
const W = WELTEN.t, s1 = schlag(160);
/** Ein Messwert, der an ihr andockt: Linie vom Koerper zur Zahl (Werte aus dem Testkonto der App). */
const Wert: React.FC<{ ab: number; zahl: string; einheit?: string; name: string; x: number; y: number; zu: [number, number]; rechts?: boolean }> = ({ ab, zahl, einheit, name, x, y, zu, rechts }) => {
  const f = useCurrentFrame() - ab;
  if (f < 0) return null;
  const e = aus(f / 7), xL = rechts ? x : x + 250, yL = y + 128;
  return (
    <>
      <svg width={B} height={H} style={{ position: "absolute", inset: 0 }}>
        <line x1={zu[0]} y1={zu[1]} x2={zu[0] + (xL - zu[0]) * e} y2={zu[1] + (yL - zu[1]) * e} stroke={SCHWARZ} strokeWidth={3} />
        <circle cx={zu[0]} cy={zu[1]} r={9} fill={SCHWARZ} />
      </svg>
      <div style={{ position: "absolute", left: x, top: y, opacity: f < 2 ? 0 : 1, transform: `scale(${1 + 0.3 * Math.exp(-Math.max(0, f - 2) / 1.4)})`, transformOrigin: rechts ? "0 60%" : "60% 60%" }}>
        <div style={{ ...PLAKAT, fontSize: 170, color: SCHWARZ, whiteSpace: "pre", height: 128 }}>{zahl}{einheit && <span style={{ fontSize: 88, textTransform: "none" }}> {einheit}</span>}</div>
        <div style={{ ...TEXT, fontSize: 38, fontWeight: 600, color: SCHWARZ, marginTop: 6 }}>{name}</div>
      </div>
    </>
  );
};
export const ZweiWelten: React.FC<P> = ({ ton = true }) => {
  const f = useCurrentFrame();
  const x = interpolate(f, [W.labor, W.labor + 5], [B + 300, -300], klemme);
  const teil = interpolate(aus((f - W.kante) / 8), [0, 1], [B + 280, 500]) - Math.max(0, f - W.kante) * 1.1;
  const appZwei = W.app + s1(4);
  return (
    <AbsoluteFill style={{ background: SCHWARZ }}>
      <Szene id="w-nacht" ab={0} bis={W.fuesse} puls={[0, 9, 18, 27]} zoom={[1.08, 1.14]} mitte="50% 45%" />
      <Szene id="w-fuesse" ab={W.fuesse} bis={W.nah} puls={[W.fuesse]} />
      <Szene id="w-nah" ab={W.nah} bis={W.labor + 8} puls={[W.nah]} zoom={[1.02, 1.06]} mitte="38% 38%" />
      {f < W.fuesse && <Grund von={30} oben />}
      <Titel zeilen={[{ t: "Run", ab: 0, gr: 300 }, { t: "like a", ab: 9, gr: 300 }, { t: "rebel.", ab: 18, gr: 300 }]} bis={W.fuesse} />
      {f >= W.labor && f < W.app && (
        <AbsoluteFill style={{ clipPath: x > -290 ? rechtsVon(x) : undefined }}>
          <Szene id="w-nahlabor" ab={W.labor} bis={W.werte} puls={[W.labor, W.labor + 18]} zoom={[1.02, 1.05]} mitte="38% 38%" stoss={0.02} />
          <Szene id="w-labor" ab={W.werte} bis={W.app} puls={[]} zoom={[1.08, 1.1]} mitte="50% 45%" />
        </AbsoluteFill>
      )}
      {f >= W.labor + 7 && f < W.werte && <AbsoluteFill style={{ opacity: aus((f - W.labor - 6) / 6) }}><Grund hell stark={0.8} von={44} bis={69} /></AbsoluteFill>}
      {f >= W.labor && f < W.labor + 6 && <Kante x={x} breite={16} />}
      <Titel zeilen={[{ t: "Train like a", ab: W.labor + 9, gr: 184 }, { t: "scientist.", ab: W.labor + 18, gr: 226 }]} bis={W.werte} farbe={SCHWARZ} unten={1330} />
      {f >= W.werte && f < W.app && (
        <>
          <Wert ab={W.werte + s1(0) + 2} zahl="7.7" einheit="h" name="Schlaf" x={60} y={330} zu={[470, 420]} />
          <Wert ab={W.werte + s1(1)} zahl="51" name="Ruhepuls" x={835} y={470} zu={[600, 655]} rechts />
          <Wert ab={W.werte + s1(2)} zahl="74" name="Bereitschaft" x={60} y={860} zu={[430, 1010]} />
        </>
      )}
      {f >= W.app && f < W.finale && (
        <AbsoluteFill>
          <Labor ab={W.app} />
          <Handy schirm={f < appZwei ? "dash-handy.png" : "plan-handy.png"} y={f < appZwei ? 170 + (f - W.app) * 6 : interpolate(aus((f - appZwei) / 12), [0, 1], [1900, 2440]) + (f - appZwei) * 3} breite={800} links={140} oben={760 + 260 * (1 - aus((f - W.app + 2) / 9))} hoehe={1640} />
          <Titel zeilen={[{ t: "Dein KI-Coach liest", ab: W.app, gr: 132 }, { t: "Schlaf, Puls, Training.", ab: W.app + 4, gr: 113 }]} bis={appZwei} unten={600} farbe={SCHWARZ} />
          <Titel zeilen={[{ t: "Und plant", ab: appZwei, gr: 166 }, { t: "jeden Tag neu.", ab: appZwei + 5, gr: 166 }]} bis={W.finale} unten={640} farbe={SCHWARZ} />
        </AbsoluteFill>
      )}
      {/* Derselbe Schritt, und auf jedem Schlag kippt die Welt */}
      {f >= W.finale && f < W.ende && (
        <AbsoluteFill>
          <Szene id="w-kipp-labor" ab={W.finale} bis={W.kante} puls={[0, 2].map((i) => W.finale + s1(i))} zoom={[1.08, 1.1]} mitte="50% 55%" />
          {f >= W.finale + s1(1) && f < W.finale + s1(2) && <Szene id="w-kipp-nacht" ab={W.finale} bis={W.kante} puls={[W.finale + s1(1)]} zoom={[1.08, 1.1]} mitte="50% 55%" />}
          <Szene id="w-kante-nacht" ab={W.kante} bis={W.ende} puls={[W.kante]} zoom={[1.1, 1.14]} mitte="50% 55%" />
          <AbsoluteFill style={{ clipPath: rechtsVon(teil) }}>
            <Szene id="w-kante-labor" ab={W.kante} bis={W.ende} puls={[W.kante]} zoom={[1.1, 1.14]} mitte="50% 55%" />
          </AbsoluteFill>
          {f >= W.kante && <Kante x={teil} breite={12} />}
        </AbsoluteFill>
      )}
      <Ende ab={W.ende} erst="Run like a rebel." />
      <Absender bis={W.labor} />
      <Korn />
      <Ton id="ZweiWelten" ton={ton} />
    </AbsoluteFill>
  );
};

/* 1b ─────────────────────────── Zwei Welten in sechs Sekunden */
const K = KURZ.t;
export const ZweiWeltenKurz: React.FC<P> = ({ ton = true }) => {
  const f = useCurrentFrame();
  const x = interpolate(f, [K.labor - 1, K.labor + 4], [B + 300, -300], klemme);
  const teil = interpolate(aus((f - K.kante) / 8), [0, 1], [B + 280, 500]) - Math.max(0, f - K.kante) * 1.1;
  return (
    <AbsoluteFill style={{ background: SCHWARZ }}>
      {f < K.kante && (
        <>
          <Szene id="k-nacht" ab={0} bis={K.kante} puls={[0, s1(1), s1(2)]} zoom={[1.08, 1.14]} mitte="50% 45%" />
          {f < K.labor && <Grund von={30} oben />}
          <Titel zeilen={[{ t: "Run like", ab: 0, gr: 270 }, { t: "a rebel.", ab: s1(1), gr: 270 }]} bis={K.labor + 1} />
          <AbsoluteFill style={{ clipPath: rechtsVon(x) }}>
            <Szene id="k-labor" ab={0} bis={K.kante} puls={[K.labor, s1(4)]} zoom={[1.08, 1.14]} mitte="50% 45%" />
            <Grund hell stark={0.74} von={32} bis={65} />
          </AbsoluteFill>
          {f >= K.labor - 1 && x > -290 && <Kante x={x} breite={16} />}
          <Titel zeilen={[{ t: "Train like", ab: K.labor + 4, gr: 230 }, { t: "a scientist.", ab: s1(4), gr: 204 }]} bis={K.kante} farbe={SCHWARZ} />
        </>
      )}
      {f >= K.kante && f < K.app && (
        <AbsoluteFill>
          <Szene id="w-kante-nacht" ab={K.kante} bis={K.app} puls={[K.kante]} zoom={[1.1, 1.14]} mitte="50% 55%" />
          <AbsoluteFill style={{ clipPath: rechtsVon(teil) }}>
            <Szene id="w-kante-labor" ab={K.kante} bis={K.app} puls={[K.kante]} zoom={[1.1, 1.14]} mitte="50% 55%" />
          </AbsoluteFill>
          <Kante x={teil} breite={12} />
        </AbsoluteFill>
      )}
      {f >= K.app && f < K.ende && (
        <AbsoluteFill>
          <Labor ab={K.app} />
          <Handy schirm="plan-handy.png" y={interpolate(aus((f - K.app) / 12), [0, 1], [1900, 2440]) + (f - K.app) * 3} breite={860} links={110} oben={760 + 200 * (1 - aus((f - K.app + 3) / 8))} hoehe={1740} />
          <Titel zeilen={[{ t: "Dein KI-Coach plant", ab: K.app, gr: 130 }, { t: "jeden Tag neu.", ab: K.app + 5, gr: 166 }]} bis={K.ende} unten={630} farbe={SCHWARZ} />
        </AbsoluteFill>
      )}
      <Ende ab={K.ende} erst="Run like a rebel." />
      <Absender bis={K.labor} />
      <Korn />
      <Ton id="ZweiWeltenKurz" ton={ton} />
    </AbsoluteFill>
  );
};

/* 2 ───────────────────────────── Brich den Plan: was das Leben macht, und was der Coach daraus macht */
const PL = PLAN.t, s2 = schlag(150);
export const BrichDenPlan: React.FC<P> = ({ ton = true }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: SCHWARZ }}>
      <Szene id="p-riss" ab={0} bis={PL.match} puls={[0, s2(1), s2(2), s2(3)]} mitte="50% 35%" zoom={[1.02, 1.08]} />
      <Szene id="p-match" ab={PL.match} bis={PL.schlaf} puls={[PL.match, PL.match + s2(2)]} mitte="45% 45%" />
      <Szene id="p-kebab" ab={PL.schlaf} bis={PL.ruhig} puls={[PL.schlaf, PL.schlaf + s2(2)]} mitte="45% 40%" />
      <Szene id="p-oma" ab={PL.ruhig} bis={PL.sitzung} zoom={[1.1, 1.14]} mitte="60% 45%" />
      <Szene id="p-sitzung" ab={PL.sitzung} bis={PL.kraft} puls={[PL.sitzung, PL.sitzung + 20]} mitte="50% 35%" />
      <Szene id="p-kraft" ab={PL.kraft} bis={PL.app} puls={[PL.kraft, PL.kraft + s2(1)]} mitte="40% 40%" />
      {f < PL.app && !(f >= PL.ruhig && f < PL.sitzung) && <Grund stark={0.92} oben={f < PL.schlaf} />}
      {f >= PL.ruhig && f < PL.sitzung && <Grund stark={0.6} />}
      <Titel zeilen={[{ t: "Brich", ab: 0, gr: 330 }, { t: "den Plan.", ab: s2(1), gr: 270 }]} bis={PL.match} />
      <Umbau tag="DI" leben="Match 20:00" vorher="Lockerer Lauf 45 Min" nachher="Match statt Lauf" ab={PL.match} neu={PL.match + s2(2)} bis={PL.schlaf} />
      <Umbau tag="MI" leben="4 h Schlaf" vorher="Intervalle 6×800 m" nachher="30 Min ruhig" ab={PL.schlaf} neu={PL.schlaf + s2(2)} bis={PL.ruhig} gr={190} />
      <Titel zeilen={[{ t: "30 Min ruhig.", ab: PL.ruhig, gr: 184 }]} bis={PL.ruhig + s2(3)} />
      <Titel zeilen={[{ t: "Sehr ruhig.", ab: PL.ruhig + s2(3), gr: 214 }]} bis={PL.sitzung} />
      <Umbau tag="FR" leben="Sitzung 14–16" vorher="Kraft 17:00" nachher="Kraft 07:00" ab={PL.sitzung} neu={PL.sitzung + s2(2)} bis={PL.app} gr={190} />
      {f >= PL.app && f < PL.ende && (
        <AbsoluteFill>
          <Labor ab={PL.app} />
          <Handy schirm="plan-handy.png" y={interpolate(aus((f - PL.app) / 16), [0, 1], [1900, 2620]) + (f - PL.app) * 2} breite={980} links={50} oben={690 + 260 * (1 - aus((f - PL.app + 2) / 9))} hoehe={1760} />
          <Titel zeilen={[{ t: "Dein Coach", ab: PL.app, gr: 200 }, { t: "rechnet neu.", ab: PL.app + s2(1), gr: 200 }]} bis={PL.ende} unten={600} farbe={SCHWARZ} />
        </AbsoluteFill>
      )}
      <Ende ab={PL.ende} erst="Run like a rebel." />
      <Absender bis={PL.schlaf} />
      <Blitz bei={PL.app} />
      <Korn />
      <Ton id="BrichDenPlan" ton={ton} />
    </AbsoluteFill>
  );
};

/* 3 ───────────────────────────── Heute nicht: die Heldenwerbung, die der Coach abbricht */
const HT = HEUTE.t;
const Nachricht: React.FC<{ ab: number; bis: number }> = ({ ab, bis }) => {
  const f = useCurrentFrame() - ab;
  if (f < 0 || f + ab >= bis) return null;
  const e = aus(f / 7);
  return (
    <div style={{ position: "absolute", left: RAND, top: 945, width: 800, background: WEISS, borderRadius: 34, padding: "30px 36px 36px", boxSizing: "border-box", transform: `translateY(${(1 - e) * 60}px) scale(${0.94 + 0.06 * e})`, opacity: aus(f / 4), boxShadow: "0 30px 80px rgba(0,0,0,.5)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <Logo groesse={40} farbe={SCHWARZ} />
        <span style={{ ...TEXT, fontSize: 30, color: "rgba(10,10,10,.55)" }}>05:58</span>
      </div>
      <div style={{ ...TEXT, fontSize: 51, fontWeight: 600, color: SCHWARZ }}>Nur 4{"\u00a0"}h Schlaf. Die Intervalle sind verschoben. Heute 30{"\u00a0"}Min ruhig, am Abend.</div>
    </div>
  );
};
export const HeuteNicht: React.FC<P> = ({ ton = true }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: SCHWARZ }}>
      <Szene id="h-augen" ab={0} bis={HT.binden} puls={[0, 12]} zoom={[1.02, 1.12]} />
      <Szene id="h-binden" ab={HT.binden} bis={HT.spiegel} puls={[HT.binden, HT.binden + 12]} mitte="45% 60%" />
      <Szene id="h-schlag" ab={HT.spiegel} bis={HT.kapuze} puls={[HT.spiegel]} zoom={[1.12, 1.16]} mitte="65% 38%" />
      <Szene id="h-kapuze" ab={HT.kapuze} bis={HT.tuer} puls={[HT.kapuze, HT.kapuze + 12]} zoom={[1.18, 1.24]} mitte="65% 38%" />
      <Szene id="h-tuer" ab={HT.tuer} bis={HT.ping} puls={[HT.tuer, HT.tuer + 12, HT.tuer + 24, HT.tuer + 36]} zoom={[1.02, 1.14]} mitte="55% 45%" />
      {f < HT.ping && <Grund stark={f < HT.tuer ? 0.8 : 0.95} von={f < HT.tuer ? 38 : 22} oben />}
      <Titel zeilen={[{ t: "05:52", ab: 0, gr: 320 }]} bis={HT.binden} />
      <Titel zeilen={[{ t: "Keine", ab: HT.binden, gr: 280 }, { t: "Ausreden.", ab: HT.binden + 12, gr: 250 }]} bis={HT.spiegel} />
      <Titel zeilen={[{ t: "Kein", ab: HT.spiegel, gr: 280 }, { t: "Mitleid.", ab: HT.kapuze, gr: 280 }]} bis={HT.tuer} />
      <Titel zeilen={[{ t: "Nichts", ab: HT.tuer, gr: 262 }, { t: "hält dich", ab: HT.tuer + 12, gr: 262 }, { t: "auf.", ab: HT.tuer + 24, gr: 262 }]} bis={HT.ping} />
      <Blitz bei={HT.tuer + 20} dauer={3} />
      <Szene id="h-handy" ab={HT.ping} bis={HT.bett} zoom={[1, 1.03]} mitte="55% 35%" />
      <Nachricht ab={HT.ping + 3} bis={HT.bett} />
      <Szene id="h-bett" ab={HT.bett} bis={HT.spaeter} zoom={[1.04, 1.06]} mitte="45% 60%" />
      {f >= HT.bett && f < HT.spaeter && <Grund stark={0.55} />}
      <Titel zeilen={[{ t: "Heute nicht.", ab: HT.bett + 14, gr: 206 }]} bis={HT.spaeter} unten={600} />
      <Szene id="h-spaeter" ab={HT.spaeter} bis={HT.ende} zoom={[1.03, 1.07]} mitte="50% 45%" />
      <Marke t="18:10" ab={HT.spaeter} bis={HT.ende} oben={300} gr={100} hell={false} />
      {f >= HT.spaeter && f < HT.ende && <Grund stark={0.75} />}
      <Titel zeilen={[{ t: "30 Min ruhig", ab: HT.spaeter + 4, gr: 200 }, { t: "reicht.", ab: HT.spaeter + 14, gr: 200 }]} bis={HT.ende} />
      <Ende ab={HT.ende} erst="Run like a rebel." />
      <Absender bis={HT.ping} />
      <Korn />
      <Ton id="HeuteNicht" ton={ton} />
    </AbsoluteFill>
  );
};

/* 4 ───────────────────────────── Neun Sportarten in sieben Sekunden, dann Stille */
const N = NEUN.t, s4 = schlag(174);
const GROESSE: Record<string, number> = { Motocross: 208, Mountainbike: 174, Rennrad: 270, Hyrox: 380, Fitness: 310, Langlauf: 262, Triathlon: 244, Fussball: 262, Laufen: 330 };
export const NeunSportarten: React.FC<P> = ({ ton = true }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: SCHWARZ }}>
      {NEUN.sport.map((s, i) => {
        const bis = i + 1 < NEUN.sport.length ? NEUN.sport[i + 1].ab : N.app;
        return (
          <React.Fragment key={s.name}>
            <Szene id={s.stueck} ab={s.ab} bis={bis} puls={i ? [s.ab, s.ab + s4(1)] : [0, s4(1), s4(2), s4(3)]} zoom={i ? [1.02, 1.05] : [1.08, 1.16]} mitte={i ? "50% 42%" : "48% 48%"} />
            {f >= s.ab && f < bis && <Grund stark={0.85} oben={i < 5} von={40} />}
            <Titel zeilen={[{ t: s.name, ab: s.ab, gr: GROESSE[s.name] }]} bis={bis} />
            <Marke t={`${i + 1}/9`} ab={s.ab} bis={bis} oben={1250 - GROESSE[s.name] * 0.84 - 118} gr={92} />
          </React.Fragment>
        );
      })}
      {f >= N.app && f < N.ende && (
        <AbsoluteFill>
          <Labor ab={N.app} />
          <Handy schirm="plan-handy.png" y={interpolate(aus((f - N.app - 4) / 18), [0, 1], [1500, 2620]) + (f - N.app) * 2} breite={940} links={70} oben={800 + 300 * (1 - aus((f - N.app) / 10))} hoehe={1600} />
          <Titel zeilen={[{ t: "Ein Coach.", ab: N.app + 3, gr: 250 }]} bis={N.ende} unten={560} farbe={SCHWARZ} />
          <div style={{ position: "absolute", left: RAND, top: 590, width: 800, ...TEXT, fontSize: 48, fontWeight: 600, color: SCHWARZ, opacity: aus((f - N.app - 16) / 6) }}>Plant deine Sportarten zusammen. Und jeden Tag neu.</div>
        </AbsoluteFill>
      )}
      <Ende ab={N.ende} erst="Ride like a rebel." />
      <Absender bis={NEUN.sport[5].ab} />
      <Korn />
      <Ton id="NeunSportarten" ton={ton} />
    </AbsoluteFill>
  );
};
export const WERBUNG = [
  { id: WELTEN.id, clip: ZweiWelten, dauer: W.schluss },
  { id: KURZ.id, clip: ZweiWeltenKurz, dauer: K.schluss },
  { id: PLAN.id, clip: BrichDenPlan, dauer: PL.schluss },
  { id: HEUTE.id, clip: HeuteNicht, dauer: HT.schluss },
  { id: NEUN.id, clip: NeunSportarten, dauer: N.schluss },
];

