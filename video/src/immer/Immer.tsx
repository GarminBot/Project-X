import React from "react";
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Strom, Tippt } from "../bausteine/Messenger";
import { Planblock } from "../bausteine/Plan";
import { Zeile } from "../bausteine/Text";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { Etikett, GrosseBlase, KRAFT, LONG_NACH, LONG_VOR, RAD_NACH, RAD_VOR, TURNIER } from "../szenen/Chat";
import { DAUER, SCHNITTE, T, TEXT, type Schnitt } from "./daten";

/**
 * «Irgendwas ist immer» (IMMER.md): 15 Sekunden, 9:16, für bezahlte Werbung.
 * Die Filmszenen sind KI-generiert, sollen aber aussehen wie vom Handy eines
 * Kollegen: normale Leute, Echtzeit, harte Schnitte, keine Zooms, Blitze oder
 * Lichteffekte darüber (public/immer, lokal). Text, Chat, Woche und Schlusskarte
 * entstehen hier. Das Logo kommt als Originaldatei aus public/logo, nie nachgebaut.
 */
const k = (f: number, a: number, b: number, e: (x: number) => number = AUS) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const LINEAR = Easing.linear;

/** Eine Einstellung: harter Schnitt, die Bewegung kommt nur aus der Aufnahme. */
const Film: React.FC<Schnitt & { weich?: number }> = ({ datei, von, bis, ab, nah = [1, 50, 50], weich = 0 }) => {
  const f = useCurrentFrame();
  if (f < von || f >= bis) return null;
  return (
    <AbsoluteFill style={{ transform: `scale(${nah[0]})`, transformOrigin: `${nah[1]}% ${nah[2]}%`, filter: weich > 0.05 ? `blur(${weich}px)` : undefined }}>
      <Sequence from={von} durationInFrames={bis - von} layout="none">
        <OffthreadVideo src={staticFile(`immer/${datei}.mp4`)} startFrom={ab} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </Sequence>
    </AbsoluteFill>
  );
};

/** Weiches dunkles Band hinter einem Satz: die Handybilder sind hell, weisse Schrift braucht Halt. */
const Band: React.FC<{ mitte: number; hoehe: number; staerke: number }> = ({ mitte, hoehe, staerke }) => (
  <div style={{ position: "absolute", left: 0, right: 0, top: mitte - hoehe / 2, height: hoehe, background: `linear-gradient(180deg, rgba(18,10,9,0) 0%, rgba(18,10,9,${staerke}) 38%, rgba(18,10,9,${staerke}) 62%, rgba(18,10,9,0) 100%)` }} />
);

/** Als Filter um die ganze Zeile: ein textShadow würde an den Masken der Wörter (Zeile) als Kasten abgeschnitten. */
const SCHATTEN = "drop-shadow(0 2px 8px rgba(18,10,9,0.45)) drop-shadow(0 6px 26px rgba(18,10,9,0.35))";

const Satz: React.FC<{ text: string; von: number; bis: number; groesse: number; oben: number; sofort?: boolean; band?: number }> = ({ text, von, bis, groesse, oben, sofort, band = 0.42 }) => {
  const f = useCurrentFrame();
  if (f < von || f >= bis) return null;
  const h = text.split("|").length * groesse * 1.04;
  return (
    <>
      {band > 0 && <Band mitte={oben + h / 2} hoehe={h + 420} staerke={band} />}
      <div style={{ position: "absolute", left: 60, top: oben, width: 900, filter: SCHATTEN }}>
        <Zeile text={text} start={sofort ? von - 40 : von} groesse={groesse} stagger={1.2} dauer={7} zeilenhoehe={1.04} rotFarbe={F.hellrot} farbe={F.weiss} />
      </div>
    </>
  );
};

/* ───────────── Die App-Karte ───────────── */
const KARTE = { x: 60, y: 446, w: 880, h: 930 };

const Karte: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const f = useCurrentFrame();
  if (f < T.karte || f >= T.karteWeg + 9) return null;
  const ein = k(f, T.karte, T.karte + 14, SCHLAG);
  const weg = k(f, T.karteWeg, T.karteWeg + 9, Easing.in(Easing.cubic));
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

/** Die Nachricht, die Antwort, darunter die drei Tage, die sich ändern. */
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

export const Immer: React.FC<{ ton?: string }> = ({ ton }) => {
  const f = useCurrentFrame();
  // Hinter der Karte wird es ruhiger und dunkler, vorher und nachher sieht man ihn klar
  const ruhe = k(f, T.karte, T.karte + 12) * (1 - k(f, T.karteWeg, T.karteWeg + 9));
  // Der Satz zum Coach steht zuerst unter seinem Gesicht und steigt dann vor der Karte nach oben
  const hoch = k(f, T.karte - 5, T.karte + 9, INOUT);
  return (
    <AbsoluteFill style={{ background: F.russ, overflow: "hidden" }}>
      {SCHNITTE.map((s) => <Film key={s.von} {...s} weich={s.datei === "tippen" ? 5 * ruhe : 0} />)}
      {ruhe > 0 && <AbsoluteFill style={{ background: `rgba(18,10,9,${0.5 * ruhe})` }} />}

      {f < 90 && (
        <>
          {/* Ein Verlauf vom Rand her, wie eine Vignette: ein freies Band im weissen Himmel fällt auf */}
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 760, background: `linear-gradient(180deg, rgba(18,10,9,${f < T.blick ? 0.62 : 0.45}) 0%, rgba(18,10,9,${f < T.blick ? 0.5 : 0.25}) 55%, rgba(18,10,9,0) 100%)` }} />
          <Img src={staticFile("logo/sniixx-logo-auf-dunkel.svg")} style={{ position: "absolute", left: 60, top: 232, height: 62, opacity: 1 - k(f, 82, 90, LINEAR), filter: SCHATTEN }} />
        </>
      )}

      {/* Liegt unter der Karte, damit sie beim Ein- und Ausfahren darüber gleitet */}
      {f < T.schluss && (
        <div style={{ position: "absolute", left: 60, top: 1392, padding: "5px 14px", borderRadius: 10, background: "rgba(18,10,9,0.6)", fontFamily: SCHRIFT, fontSize: 24, lineHeight: "32px", fontWeight: 600, color: "rgba(255,255,255,0.92)" }}>{TEXT.ki}</div>
      )}
      <Karte><Turnier /></Karte>

      <Satz text={TEXT.haken} von={0} bis={T.blick} groesse={112} oben={372} sofort band={0} />
      <Satz text={TEXT.frage} von={T.blick} bis={T.immer} groesse={98} oben={730} />
      <Satz text={TEXT.immer} von={T.immer} bis={T.stopp} groesse={148} oben={1010} />
      <Satz text={TEXT.stopp} von={T.stopp} bis={T.satz} groesse={98} oben={mix(1080, 222, hoch)} band={0.42 * (1 - hoch)} />
      <Satz text={TEXT.satz} von={T.satz} bis={T.karteWeg + 4} groesse={98} oben={222} band={0} />
      <Satz text={TEXT.lauf} von={T.lauf} bis={T.trainierst} groesse={116} oben={610} />
      <Satz text={TEXT.trainierst} von={T.trainierst} bis={T.schluss} groesse={128} oben={1090} />

      <Schluss />
      {ton && <Audio src={staticFile(ton)} />}
    </AbsoluteFill>
  );
};

export const IMMER_DAUER = DAUER;
