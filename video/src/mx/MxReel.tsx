import React from "react";
import { AbsoluteFill, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Zeile, zahl } from "../bausteine/Text";
import { Wortmarke } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { EINBLENDUNGEN, FPS, SCHLAEGE, SCHLUSS, TITEL, VIDEO, type Einblendung } from "./daten";

/**
 * Der erste Motocross-Reel (MX.md): das Video des Filmers bleibt, wie es ist —
 * kein Schnitt, keine Farbe —, darueber kommen die Fakten. Jede Einblendung
 * steht von Schnitt zu Schnitt (daten.ts), in einer Zone, die Fahrer und
 * Startnummer frei laesst, und innerhalb der Sicherheitszonen von Reels:
 * oben 200 px frei, unten ab 1440 px nichts Wichtiges, rechts 140 px frei.
 *
 * Gerendert wird stumm; den Ton legt werkzeug/mx.mjs darunter (Originalton,
 * eigener Track oder keiner).
 */

const RAND = 72;
const RECHTS = 150; // die Knoepfe von Reels
const BREITE = 1080 - RAND - RECHTS;
const sek = (s: number) => Math.round(s * FPS);

/** Wie weit der letzte Schlag zurueckliegt, als Puls 1 → 0 (fuer das Mitpumpen). */
function puls(fGlobal: number) {
  const t = fGlobal / FPS;
  let letzter = -99;
  for (const s of SCHLAEGE) {
    if (s <= t + 1e-6) letzter = s;
    else break;
  }
  const d = (t - letzter) * FPS;
  return d < 0 || d > 9 ? 0 : Math.pow(1 - d / 9, 2);
}

/** Abdunkelung hinter der Schrift: oben von der Kante herab, unten zur Kante hin. */
const Schatten: React.FC<{ zone: Einblendung["zone"]; p: number; tiefe?: number }> = ({ zone, p, tiefe = 0.78 }) => {
  const a = tiefe * p;
  const bg =
    zone === "oben"
      ? `linear-gradient(to bottom, rgba(26,15,14,${a}) 0px, rgba(26,15,14,${a * 0.92}) 520px, rgba(26,15,14,${a * 0.5}) 800px, rgba(26,15,14,0) 1060px)`
      : `linear-gradient(to bottom, rgba(26,15,14,0) 760px, rgba(26,15,14,${a * 0.55}) 1000px, rgba(26,15,14,${a * 0.9}) 1240px, rgba(26,15,14,${a}) 1920px)`;
  return <AbsoluteFill style={{ background: bg }} />;
};

/** Der kleine Zaehler "Fakt 2 von 5" — Signalrot mit Weiss (Knopf-Flaeche der Marke). */
const Chip: React.FC<{ text: string; f: number }> = ({ text, f }) => {
  const p = interpolate(f, [0, 7], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: SCHLAG });
  return (
    <div
      style={{
        alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 14,
        padding: "10px 22px 10px 14px", borderRadius: 999, background: F.rot, color: F.weiss,
        fontFamily: SCHRIFT, fontSize: 34, fontWeight: 600, letterSpacing: "0.01em", lineHeight: 1,
        transform: `scale(${0.7 + 0.3 * p})`, transformOrigin: "0 50%", opacity: Math.min(1, p * 2),
      }}
    >
      <Zeichen groesse={34} kachelFarbe="rgba(255,255,255,0.18)" radius={26} />
      {text}
    </div>
  );
};

/** Eine Zahl, die aus der Maske steigt und dabei hochzaehlt. */
const GrosseZahl: React.FC<{ e: NonNullable<Einblendung["zahl"]>; f: number; pump: number }> = ({ e, f, pump }) => {
  const p = interpolate(f, [2, 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: SCHLAG });
  const z = interpolate(f, [3, 3 + (e.zaehlen ?? 14)], [e.ab ?? 0, e.wert], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  const txt = `${e.vor ?? ""}${zahl(z, e.stellen ?? 0)}${e.nach ?? ""}`;
  return (
    <div style={{ overflow: "hidden", paddingBottom: 6, marginBottom: -6 }}>
      <div
        style={{
          fontFamily: SCHRIFT, fontSize: e.groesse ?? 230, fontWeight: 800, lineHeight: 0.9, letterSpacing: "-0.045em",
          color: F.hellrot, whiteSpace: "nowrap", transform: `translateY(${(1 - p) * 100}%) scale(${1 + pump * 0.035})`,
          transformOrigin: "0 80%", textShadow: "0 6px 40px rgba(26,15,14,0.35)",
        }}
      >
        {txt}
      </div>
    </div>
  );
};

/** Kleine Zeile unter dem Satz (Quelle oder Zusatz), blendet nach dem Satz ein. */
const Klein: React.FC<{ text: string; f: number; ab: number; deckkraft?: number; groesse?: number }> = ({ text, f, ab, deckkraft = 0.78, groesse = 30 }) => {
  const p = interpolate(f, [ab, ab + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  return (
    <div style={{ fontFamily: SCHRIFT, fontSize: groesse, fontWeight: 400, lineHeight: 1.25, color: `rgba(250,247,246,${deckkraft})`, opacity: p, transform: `translateY(${(1 - p) * 14}px)` }}>
      {text}
    </div>
  );
};

/** Eine Einblendung von `von` bis `bis` (Sekunden der Quelle). */
const Karte: React.FC<{ e: Einblendung; nr: number }> = ({ e, nr }) => {
  const f = useCurrentFrame();
  const start = sek(e.von);
  const dauer = sek(e.bis) - start;
  const fg = f + start;
  const aus = dauer - 6; // die letzten 6 Bilder: raus, bevor der naechste Schnitt kommt
  const rein = interpolate(f, [0, 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  const raus = e.bleibt ? 0 : interpolate(f, [aus, dauer], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT });
  const pump = puls(fg);
  const satzStart = e.zahl ? 7 : 1;
  const woerter = e.satz.replace(/[|*]/g, " ").split(/\s+/).filter(Boolean).length;
  const block: React.CSSProperties =
    e.zone === "oben" ? { top: e.y ?? 236 } : { bottom: 1920 - (e.y ?? 1420) };
  return (
    <AbsoluteFill style={{ opacity: 1 - raus }}>
      <Schatten zone={e.zone} p={rein} tiefe={e.schatten} />
      <div
        style={{
          position: "absolute", left: RAND, width: BREITE, display: "flex", flexDirection: "column", gap: 18, ...block,
          transform: `translateY(${-raus * 40}px)`,
        }}
      >
        {e.chip && <Chip text={e.chip.replace("#", String(nr))} f={f} />}
        {e.zahl && <GrosseZahl e={e.zahl} f={f} pump={pump} />}
        <Zeile text={e.satz} start={satzStart} groesse={e.satzGroesse ?? 70} farbe={F.weiss} rotFarbe={F.hellrot} stagger={1.6} dauer={11} breite={BREITE} zeilenhoehe={1.04} />
        {e.klein && <Klein text={e.klein} f={f} ab={satzStart + woerter * 1.6 + 2} deckkraft={0.92} groesse={38} />}
        {e.quelle && <Klein text={e.quelle} f={f} ab={satzStart + woerter * 1.6 + 6} />}
      </div>
    </AbsoluteFill>
  );
};

/** Der Schluss: Zeichen, Wortmarke, Satz, Angebot — oben, weil das Logo des Filmers mitten im Bild steht. */
const Schluss: React.FC = () => {
  const f = useCurrentFrame();
  const fg = f + sek(SCHLUSS.von);
  const pump = puls(fg);
  const p = interpolate(f, [0, 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: SCHLAG });
  const knopf = interpolate(f, [16, 26], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: SCHLAG });
  return (
    <AbsoluteFill>
      <Schatten zone="oben" p={p} tiefe={0.86} />
      <div style={{ position: "absolute", left: RAND, top: 236, width: BREITE, display: "flex", flexDirection: "column", gap: 26 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 26, opacity: Math.min(1, p * 1.5), transform: `scale(${1 + pump * 0.03})`, transformOrigin: "0 50%" }}>
          <Zeichen groesse={86} kachel={p} striche={[p, p]} punkte={[p, p]} />
          <Wortmarke hoehe={74} farbe={F.weiss} iFarbe={F.hellrot} teile={[p, p, p]} />
        </div>
        <Zeile text={SCHLUSS.satz} start={4} groesse={SCHLUSS.satzGroesse ?? 76} farbe={F.weiss} stagger={1.6} dauer={11} breite={BREITE} />
        <div
          style={{
            alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 22, padding: "16px 16px 16px 34px",
            borderRadius: 20, background: F.rot, color: F.weiss, fontFamily: SCHRIFT, fontSize: 46, fontWeight: 600, lineHeight: 1,
            letterSpacing: "-0.01em", whiteSpace: "nowrap", opacity: knopf, transform: `translateY(${(1 - knopf) * 24}px) scale(${1 + pump * 0.025})`, transformOrigin: "0 50%",
          }}
        >
          {SCHLUSS.knopf}
          <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 64, height: 64, borderRadius: 12, background: "rgba(255,255,255,0.18)" }}>
            <svg viewBox="0 0 16 16" width={28} height={28} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
          </span>
        </div>
        <Klein text={SCHLUSS.klein} f={f} ab={22} deckkraft={0.9} groesse={36} />
      </div>
    </AbsoluteFill>
  );
};

export const MxReel: React.FC = () => (
  <AbsoluteFill style={{ background: F.russ }}>
    <OffthreadVideo src={staticFile(VIDEO)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    {EINBLENDUNGEN.map((e, i) => (
      <Sequence key={i} from={sek(e.von)} durationInFrames={sek(e.bis) - sek(e.von)} name={`fakt ${i}`} layout="none">
        <Karte e={e} nr={EINBLENDUNGEN.slice(0, i + 1).filter((x) => x.chip).length} />
      </Sequence>
    ))}
    <Sequence from={sek(SCHLUSS.von)} name="schluss" layout="none">
      <Schluss />
    </Sequence>
  </AbsoluteFill>
);

/**
 * Titelbild (1080×1920): ein Bild aus dem Video oder ein Foto, darauf der Haken.
 * Alles Wichtige im mittleren 3:4-Ausschnitt (y 240–1680), den das Profilraster zeigt.
 */
export const MxTitel: React.FC = () => (
  <AbsoluteFill style={{ background: F.russ }}>
    <img src={staticFile(TITEL.bild)} style={{ position: "absolute", width: "100%", height: "100%", objectFit: "cover", objectPosition: TITEL.ausschnitt }} />
    <AbsoluteFill style={{ background: "linear-gradient(to bottom, rgba(26,15,14,0.82) 0px, rgba(26,15,14,0.7) 760px, rgba(26,15,14,0) 1100px)" }} />
    <div style={{ position: "absolute", left: RAND, top: 300, width: 1080 - 2 * RAND, display: "flex", flexDirection: "column", gap: 30 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
        <Zeichen groesse={70} />
        <Wortmarke hoehe={60} farbe={F.weiss} iFarbe={F.hellrot} />
      </div>
      <Zeile text={TITEL.satz} start={-60} groesse={TITEL.groesse ?? 112} farbe={F.weiss} breite={1080 - 2 * RAND} zeilenhoehe={0.98} />
      {TITEL.klein && <div style={{ fontFamily: SCHRIFT, fontSize: 44, fontWeight: 600, color: "rgba(250,247,246,0.9)" }}>{TITEL.klein}</div>}
    </div>
  </AbsoluteFill>
);
