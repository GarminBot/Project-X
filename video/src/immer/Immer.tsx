import React from "react";
import { AbsoluteFill, Audio, Easing, Freeze, Img, interpolate, OffthreadVideo, random, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Strom, Tippt } from "../bausteine/Messenger";
import { Planblock } from "../bausteine/Plan";
import { Zeile } from "../bausteine/Text";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { Etikett, GrosseBlase, KRAFT, LONG_NACH, LONG_VOR, RAD_NACH, RAD_VOR, TURNIER } from "../szenen/Chat";
import { HRV } from "../szenen/Daten";
import { DAUER, T, TEXT, type Fassung } from "./daten";

/**
 * «Irgendwas ist immer» (IMMER.md): 15 Sekunden, 9:16, für bezahlte Werbung.
 * Die Filmszenen sind KI-generiert und menschenleer (public/immer, lokal),
 * Text, Chat, Woche und Schlusskarte entstehen hier. Das Logo kommt als
 * Originaldatei aus public/logo, nie nachgebaut.
 *
 * Fassung a: das Turnier (die Nachricht ordnet die Woche um).
 * Fassung b: die dritte kurze Nacht (die Erholungswerte stufen die Einheit zurück).
 */
const k = (f: number, a: number, b: number, e: (x: number) => number = AUS) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const LINEAR = Easing.linear;

/** Ein Stück Film: ab Quellbild `ab`, mit Stoss auf dem Schnitt und langsamer Fahrt. */
const Film: React.FC<{ datei: string; von: number; bis: number; ab?: number; stoss?: number; fahrt?: [number, number]; ruettel?: number; steht?: boolean; weich?: number }> = ({ datei, von, bis, ab = 0, stoss = 0, fahrt = [1, 1.03], ruettel = 0, steht, weich = 0 }) => {
  const f = useCurrentFrame();
  if (f < von || f >= bis) return null;
  const l = f - von;
  const s = mix(fahrt[0], fahrt[1], l / Math.max(1, bis - von)) + stoss * (1 - k(l, 0, 9, SCHLAG));
  const r = ruettel * Math.exp(-l / 9);
  const x = (random(`x${f}`) - 0.5) * r, y = (random(`y${f}`) - 0.5) * r;
  const film = <OffthreadVideo src={staticFile(`immer/${datei}`)} startFrom={ab} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />;
  return (
    <AbsoluteFill style={{ transform: `translate(${x}px, ${y}px) scale(${s + ruettel / 900})`, filter: weich > 0 ? `blur(${weich}px)` : undefined }}>
      <Sequence from={von} durationInFrames={bis - von} layout="none">{steht ? <Freeze frame={0}>{film}</Freeze> : film}</Sequence>
    </AbsoluteFill>
  );
};

/** Verlauf oben, damit weisse Schrift auf hellem Himmel steht. */
const Verlauf: React.FC<{ staerke?: number; bis?: number }> = ({ staerke = 0.5, bis = 900 }) => (
  <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: bis, background: `linear-gradient(180deg, rgba(18,10,9,${staerke * 0.35}) 0%, rgba(18,10,9,${staerke}) 32%, rgba(18,10,9,${staerke * 0.9}) 55%, rgba(18,10,9,0) 100%)` }} />
);

/** Als Filter um die ganze Zeile: ein textShadow würde an den Masken der Wörter (Zeile) als Kasten abgeschnitten. */
const SCHATTEN = "drop-shadow(0 2px 8px rgba(18,10,9,0.45)) drop-shadow(0 6px 26px rgba(18,10,9,0.35))";

const Satz: React.FC<{ text: string; von: number; bis: number; groesse: number; oben?: number; sofort?: boolean }> = ({ text, von, bis, groesse, oben = 372, sofort }) => {
  const f = useCurrentFrame();
  if (f < von || f >= bis) return null;
  return (
    <div style={{ position: "absolute", left: 60, top: oben, width: 900, filter: SCHATTEN }}>
      <Zeile text={text} start={sofort ? von - 40 : von} groesse={groesse} stagger={1.4} dauer={9} zeilenhoehe={1.04} rotFarbe={F.hellrot} farbe={F.weiss} />
    </div>
  );
};

/* ───────────── Die App-Karte ───────────── */
const KARTE = { x: 60, y: 470, w: 880, h: 930 };

const Karte: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const f = useCurrentFrame();
  if (f < T.stopp || f >= T.krete) return null;
  const ein = k(f, T.stopp + 2, T.stopp + 18, SCHLAG);
  const weg = k(f, T.krete - 9, T.krete, Easing.in(Easing.cubic));
  return (
    <div
      style={{
        position: "absolute", left: KARTE.x, top: KARTE.y, width: KARTE.w, height: KARTE.h, borderRadius: 44, overflow: "hidden",
        background: F.russ, boxShadow: `inset 0 0 0 2px ${F.linie}, 0 50px 120px -30px rgba(0,0,0,0.85)`,
        transform: `translateY(${(1 - ein) * 1500 + weg * 1500}px) rotate(${(1 - ein) * 3}deg)`,
      }}
    >
      {children}
      <div style={{ position: "absolute", left: 40, bottom: 22, fontFamily: SCHRIFT, fontSize: 25, color: F.blass }}>{TEXT.demo}</div>
    </div>
  );
};

const Kopf: React.FC<{ rechts: string }> = ({ rechts }) => (
  <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 104, display: "flex", alignItems: "center", gap: 20, padding: "0 36px", borderBottom: `2px solid ${F.linie}`, fontFamily: SCHRIFT, boxSizing: "border-box" }}>
    <div style={{ width: 62, height: 62, borderRadius: 31, background: F.rot, color: F.weiss, fontWeight: 800, fontSize: 30, display: "flex", alignItems: "center", justifyContent: "center" }}>R</div>
    <div style={{ lineHeight: 1.15, flex: 1 }}>
      <div style={{ fontSize: 31, fontWeight: 700, color: F.tinte }}>Ruben</div>
      <div style={{ fontSize: 23, color: F.grau }}>dein Coach</div>
    </div>
    <div style={{ fontSize: 26, color: F.grau }}>{rechts}</div>
  </div>
);

const Tag: React.FC<{ y: number; text: string; heute?: boolean }> = ({ y, text, heute }) => (
  <div style={{ position: "absolute", left: 40, top: y + 34, fontFamily: SCHRIFT, fontSize: 32, fontWeight: heute ? 700 : 500, color: heute ? F.hellrot : F.grau, whiteSpace: "nowrap" }}>{text}</div>
);

/** Fassung a: die Nachricht, die Antwort, darunter die drei Tage, die sich ändern. */
const Turnier: React.FC = () => {
  const f = useCurrentFrame();
  const x = 160, w = 684, h = 110, s = 1.9;
  const Y = (i: number) => 516 + i * 119;
  const pKraft = k(f, T.weg, T.weg + 12, INOUT);
  const pRad = k(f, T.ziehen, T.ziehen + 16, INOUT);
  const heben = Math.sin(Math.PI * pRad);
  const pNeu = k(f, T.neu, T.neu + 9, SCHLAG);
  const pLong = k(f, T.kuerzer, T.kuerzer + 10, INOUT);
  const [e1, e2, e3] = T.etiketten.map((b) => k(f, b, b + 8, SCHLAG));
  return (
    <>
      <Kopf rechts="12:10" />
      <div style={{ position: "absolute", left: 36, right: 36, top: 128, display: "flex", flexDirection: "column", gap: 16 }}>
        <GrosseBlase von="du" start={T.frage} groesse={36}>
          Samstag ist ein Fussballturnier dazugekommen. Passt das mit der Radtour?
        </GrosseBlase>
        <Tippt start={T.tippt} ende={T.antwort} style={{ transform: "scale(1.7)", transformOrigin: "0 0" }} />
        <GrosseBlase von="coach" start={T.antwort} groesse={36}>
          <Strom start={T.antwort + 1} tempo={1} segmente={[{ m: "Erledigt.", bei: T.antwort + 4 }, " Radtour auf Freitag, der Longrun wird kürzer."]} />
        </GrosseBlase>
      </div>
      <div style={{ position: "absolute", left: 40, right: 40, top: 448, height: 44, borderBottom: `2px solid ${F.linie}`, fontFamily: SCHRIFT, fontSize: 27, color: F.tinte }}>
        <b style={{ fontWeight: 700 }}>Diese Woche</b> <span style={{ color: F.blass }}>· KW 40</span>
      </div>
      <Tag y={Y(0)} text="Fr 02" />
      <Tag y={Y(1)} text="Sa 03" />
      <Tag y={Y(2)} text="So 04" />
      <div style={{ position: "absolute", left: x + pKraft * 620, top: Y(0), opacity: 1 - pKraft }}>
        <Planblock {...KRAFT} oben={undefined} zeile="18:30 · 40 Min" breite={w} hoehe={h} s={s} />
      </div>
      {pNeu > 0 && (
        <div style={{ position: "absolute", left: x, top: Y(1), opacity: Math.min(1, pNeu * 2), transform: `scale(${1.16 - 0.16 * pNeu})` }}>
          <Planblock {...TURNIER} oben={undefined} zeile="Wettkampf · 14:00" breite={w} hoehe={h} s={s} />
        </div>
      )}
      <div style={{ position: "absolute", left: x, top: mix(Y(1), Y(0), pRad), zIndex: 5, transform: `scale(${1 + heben * 0.05})`, filter: heben > 0.05 ? `drop-shadow(0 ${24 * heben}px ${30 * heben}px rgba(0,0,0,0.7))` : undefined }}>
        <Planblock {...(pRad < 0.5 ? RAD_VOR : RAD_NACH)} oben={undefined} zeile={pRad < 0.5 ? "09:00 · 1 Std 30" : "18:00 · 1 Std"} breite={w} hoehe={h} s={s} />
      </div>
      <div style={{ position: "absolute", left: x, top: Y(2) }}>
        <Planblock {...(pLong < 0.5 ? LONG_VOR : LONG_NACH)} oben={undefined} zeile={pLong < 0.5 ? "08:30 · 1 Std 40" : "08:30 · 1 Std 20"} breite={mix(w, w * 0.8, pLong)} hoehe={h} s={s} />
      </div>
      <Etikett gross text="60 statt 90" p={e1} style={{ right: 56, top: Y(0) + 30 }} />
      <Etikett gross text="neu" p={e2} style={{ right: 56, top: Y(1) + 30 }} />
      <Etikett gross text="80 statt 100" p={e3} style={{ right: 56, top: Y(2) + 30 }} />
    </>
  );
};

/** Fassung b: 21 Nächte Herzratenvariabilität, drei unter der Norm, die harte Einheit wird zurückgestuft. */
const Nacht: React.FC = () => {
  const f = useCurrentFrame();
  const cw = 740, ch = 330, cx = 90, cy = 216, ymin = 46, ymax = 74;
  const Y = (v: number) => ch - ((v - ymin) / (ymax - ymin)) * ch;
  const X = (i: number) => (i / (HRV.length - 1)) * cw;
  const n = k(f, T.stopp + 12, T.antwort, LINEAR) * (HRV.length - 1);
  const alarm = k(f, T.antwort, T.antwort + 9, SCHLAG);
  const um = k(f, T.neu, T.neu + 12, INOUT);
  const e = k(f, T.etiketten[0], T.etiketten[0] + 8, SCHLAG);
  const pts: string[] = [];
  for (let i = 0; i <= Math.floor(n); i++) pts.push(`${X(i)},${Y(HRV[i])}`);
  if (n < HRV.length - 1) { const i = Math.floor(n), t = n - i; pts.push(`${X(i + t)},${Y(HRV[i] + (HRV[i + 1] - HRV[i]) * t)}`); }
  const by = 700, bw = 640, bh = 132;
  return (
    <>
      <div style={{ position: "absolute", left: 40, right: 40, top: 34, display: "flex", justifyContent: "space-between", alignItems: "baseline", fontFamily: SCHRIFT }}>
        <span style={{ fontSize: 34, fontWeight: 700, color: F.tinte }}>HRV · 21 Nächte</span>
        <span style={{ fontSize: 27, color: F.grau }}>
          <span style={{ display: "inline-block", width: 34, height: 18, background: "rgba(187,169,166,0.28)", marginRight: 12, borderRadius: 3 }} />
          deine Norm
        </span>
      </div>
      <svg style={{ position: "absolute", left: cx, top: cy - 90, overflow: "visible" }} width={cw} height={ch}>
        <rect x={0} y={Y(71)} width={cw} height={Y(60) - Y(71)} rx={6} fill="rgba(187,169,166,0.16)" />
        <rect x={X(17.5)} y={Y(71)} width={(cw - X(17.5)) * alarm} height={Y(60) - Y(71)} fill="rgba(255,90,79,0.16)" />
        {[50, 60, 70].map((v) => (
          <g key={v}>
            <line x1={0} x2={cw} y1={Y(v)} y2={Y(v)} stroke={F.linie} strokeWidth={2} />
            <text x={-14} y={Y(v) + 9} textAnchor="end" fontFamily={SCHRIFT} fontSize={26} fill={F.blass}>{v}</text>
          </g>
        ))}
        <polyline points={pts.join(" ")} fill="none" stroke={F.tinte} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
        {HRV.map((v, i) => (i > n ? null : <circle key={i} cx={X(i)} cy={Y(v)} r={i >= 18 ? 13 : 7} fill={i >= 18 && alarm > 0 ? F.hellrot : F.tinte} stroke={F.russ} strokeWidth={4} />))}
      </svg>
      {alarm > 0 && (
        <div style={{ position: "absolute", right: 50, top: 486, background: F.hellrot, color: "#1c1414", fontFamily: SCHRIFT, fontWeight: 800, fontSize: 42, padding: "12px 24px", borderRadius: 12, whiteSpace: "nowrap", transform: `scale(${1.4 - 0.4 * alarm})`, transformOrigin: "100% 0", opacity: Math.min(1, alarm * 2) }}>
          3 Nächte unter deiner Norm
        </div>
      )}
      <div style={{ position: "absolute", left: 40, right: 40, top: 610, height: 56, borderBottom: `2px solid ${F.linie}`, fontFamily: SCHRIFT, fontSize: 29, color: F.tinte }}>
        <b style={{ fontWeight: 700 }}>Dein Plan</b>
      </div>
      <div style={{ position: "absolute", left: 40, top: by + 24, fontFamily: SCHRIFT, fontSize: 32, color: F.hellrot, fontWeight: 700, lineHeight: 1.25 }}>
        Do 08<div style={{ fontSize: 26, fontWeight: 500, color: F.grau }}>heute</div>
      </div>
      <div style={{ position: "absolute", left: 180, top: by, opacity: 1 - um, transform: `translateY(${-um * 26}px)` }}>
        <Planblock typ="hit" titel="Intervalle 6×800 m" zeile="18:00 · 55 Min" breite={bw} hoehe={bh} s={1.9} durch={k(f, T.weg, T.weg + 11)} />
      </div>
      <div style={{ position: "absolute", left: 180, top: by, opacity: um, transform: `translateY(${(1 - um) * 26}px)` }}>
        <Planblock typ="grundlage" titel="Lockerer Lauf 30 Min" zeile="18:00 · 30 Min" breite={bw} hoehe={bh} s={1.9} />
      </div>
      <Etikett gross text="zurückgestuft" p={e} style={{ right: 74, top: by + 64 }} />
    </>
  );
};

/* ───────────── Schlusskarte ───────────── */
const Schluss: React.FC = () => {
  const f = useCurrentFrame();
  if (f < T.schluss) return null;
  const p1 = k(f, T.schluss, T.schluss + 10, SCHLAG), p2 = k(f, T.schluss + 6, T.schluss + 17, SCHLAG), p3 = k(f, T.schluss + 12, T.schluss + 24);
  // Ein einziger ruhiger Puls auf dem Schlag, damit der Knopf nicht tot ist
  const puls = 1 + 0.03 * Math.sin(Math.PI * k(f, T.schluss + 30, T.schluss + 45, LINEAR));
  return (
    <AbsoluteFill style={{ background: F.russ, alignItems: "center", justifyContent: "center", paddingBottom: 120, boxSizing: "border-box" }}>
      <Img src={staticFile("logo/sniixx-logo-auf-dunkel.svg")} style={{ width: 780, opacity: Math.min(1, p1 * 1.6), transform: `scale(${1.12 - 0.12 * p1})` }} />
      <div style={{ marginTop: 128, background: F.rot, color: F.weiss, fontFamily: SCHRIFT, fontWeight: 800, fontSize: 54, letterSpacing: "-0.02em", padding: "36px 60px", borderRadius: 999, whiteSpace: "nowrap", opacity: Math.min(1, p2 * 1.6), transform: `translateY(${(1 - p2) * 60}px) scale(${puls})` }}>{TEXT.knopf}</div>
      <div style={{ marginTop: 40, color: F.tinte, fontFamily: SCHRIFT, fontWeight: 600, fontSize: 42, opacity: p3 }}>{TEXT.unten}</div>
    </AbsoluteFill>
  );
};

export const Immer: React.FC<{ fassung: Fassung; ton?: string }> = ({ fassung, ton }) => {
  const f = useCurrentFrame();
  const a = fassung === "a";
  const inApp = f >= T.stopp && f < T.krete;
  const blitz = f >= T.krete ? 1 - k(f, T.krete, T.krete + 10) : 0;
  return (
    <AbsoluteFill style={{ background: F.russ, overflow: "hidden" }}>
      {a ? (
        <>
          <Film datei="baelle.mp4" von={0} bis={T.immer} ab={46} fahrt={[1, 1.05]} />
          <Film datei="bett.mp4" von={T.immer} bis={T.wechsel} ab={16} stoss={0.07} />
          <Film datei="bett.mp4" von={T.wechsel} bis={T.stopp} ab={60} stoss={0.07} />
        </>
      ) : (
        <>
          <Film datei="bett.mp4" von={0} bis={T.immer} ab={0} fahrt={[1, 1.02]} />
          <Film datei="bett.mp4" von={T.immer} bis={T.wechsel} ab={76} stoss={0.07} />
          <Film datei="baelle.mp4" von={T.wechsel} bis={T.stopp} ab={90} stoss={0.07} />
        </>
      )}
      {/* Stopp: die Flut steht mitten im Flug, dann läuft sie zurück */}
      <Film datei="baelle-zurueck.mp4" von={T.stopp} bis={T.antwort} steht fahrt={[1.05, 1.09]} ruettel={18} weich={3 * k(f, T.stopp + 4, T.stopp + 20)} />
      <Film datei="baelle-zurueck.mp4" von={T.antwort} bis={T.krete} fahrt={[1.09, 1.02]} weich={3} />
      <Film datei="krete.mp4" von={T.krete} bis={T.schluss} fahrt={[1.12, 1]} stoss={0.05} />

      {!inApp && f < T.schluss && <Verlauf staerke={f >= T.krete ? 0.34 : 0.5} bis={f >= T.krete ? 820 : 900} />}
      {inApp && <AbsoluteFill style={{ background: `rgba(18,10,9,${0.3 * k(f, T.stopp, T.stopp + 10)})` }} />}
      {inApp && <Verlauf staerke={0.36} bis={620} />}
      {/* Die Sonne bricht durch: warmes Licht vom Sonnenstand der Szene aus */}
      {f >= T.krete && f < T.schluss && <AbsoluteFill style={{ mixBlendMode: "screen", opacity: 0.25 + 0.6 * k(f, T.krete, T.krete + 50, LINEAR), background: "radial-gradient(circle at 33% 35%, rgba(255,205,130,0.75) 0%, rgba(255,180,100,0.28) 26%, rgba(255,170,90,0) 58%)" }} />}
      {blitz > 0 && <AbsoluteFill style={{ background: `rgba(255,236,205,${0.75 * blitz})` }} />}

      {f < 90 && <Img src={staticFile("logo/sniixx-logo-auf-dunkel.svg")} style={{ position: "absolute", left: 60, top: 272, height: 62, opacity: 1 - k(f, 82, 90, LINEAR) }} />}

      <Satz text={TEXT[fassung].haken} von={0} bis={T.immer} groesse={98} sofort />
      <Satz text={TEXT.immer} von={T.immer} bis={T.stopp} groesse={148} />
      <Satz text={TEXT[fassung].stopp} von={T.stopp} bis={T.satz} groesse={98} oben={232} />
      <Satz text={TEXT[fassung].satz} von={T.satz} bis={T.krete} groesse={98} oben={232} />
      <Satz text={TEXT.krete} von={T.krete} bis={T.schluss} groesse={116} oben={250} />

      <Karte>{a ? <Turnier /> : <Nacht />}</Karte>

      {f < T.schluss && !inApp && (
        <div style={{ position: "absolute", left: 60, top: 1384, padding: "7px 14px", borderRadius: 10, background: "rgba(18,10,9,0.6)", fontFamily: SCHRIFT, fontSize: 25, fontWeight: 600, color: "rgba(255,255,255,0.92)" }}>{TEXT.ki}</div>
      )}
      <Schluss />
      {ton && <Audio src={staticFile(ton)} />}
    </AbsoluteFill>
  );
};

export const IMMER_DAUER = DAUER;
