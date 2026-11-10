import React from "react";
import { AbsoluteFill, Img, interpolate, OffthreadVideo, random, Sequence, staticFile, useCurrentFrame } from "remotion";
import { noise2D } from "@remotion/noise";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { QUELLE, type Ausschnitt, type Fleck, type Stelle } from "./daten";

/**
 * Bausteine des Reels «Selbstversuch» (SELBSTVERSUCH.md).
 *
 * Eine Aufnahme steht nicht in einem Handy, sondern als Fenster: ein Ausschnitt
 * des echten Bildschirms mit runden Ecken, der im Raum liegt (Perspektive,
 * leichte Drift) und in dem die Kamera faehrt. Die Statusleiste, die Knoepfe der
 * App und die Fusszeile mit dem Namen des Chatbots liegen ausserhalb des
 * Ausschnitts; abgedeckt wird nur, was mitten im Text steht (Fleck).
 */

const klemm = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const k = (f: number, a: number, b: number, easing: (t: number) => number = AUS) => interpolate(f, [a, b], [0, 1], { ...klemm, easing });
export const misch = (a: number, b: number, t: number) => a + (b - a) * t;
export const mischAus = (a: Ausschnitt, b: Ausschnitt, t: number): Ausschnitt => ({ x: misch(a.x, b.x, t), y: misch(a.y, b.y, t), b: misch(a.b, b.b, t), h: misch(a.h, b.h, t) });

/** Der Rand links und die Breite, in der alles steht (rechts bleiben 140 px fuer die Knoepfe von Instagram frei). */
export const LINKS = 76;
export const BREITE = 860;

export type Lage = { rx?: number; ry?: number; rz?: number; skala?: number; o?: number; dx?: number; dy?: number; unscharf?: number };

/** Eine ruhige Drift, damit ein stehendes Bild nicht wie ein Standbild wirkt (Grad und Pixel). */
export function drift(f: number, saat: number, staerke = 1) {
  return {
    rx: noise2D(`rx${saat}`, f / 95, 0) * 1.3 * staerke,
    ry: noise2D(`ry${saat}`, f / 110, 3) * 1.8 * staerke,
    dx: noise2D(`dx${saat}`, f / 120, 7) * 5 * staerke,
    dy: noise2D(`dy${saat}`, f / 100, 11) * 6 * staerke,
  };
}

/**
 * Ein Fenster mit einem Ausschnitt der Aufnahme. `bild` waehlt das Bild der
 * Aufnahme, je Bild des Reels neu (nicht <Freeze>: das kappt die Zeit auf die
 * Laenge der Komposition, GLEICHE-FRAGE.md). Kinder sind SVG in Pixeln der
 * Aufnahme (Markierungen, Flecken), `drueber` ist HTML in Pixeln des Fensters.
 */
export const Fenster: React.FC<{
  id: string;
  datei: string;
  bild: number;
  aus: Ausschnitt;
  links?: number;
  oben: number;
  breite?: number;
  lage?: Lage;
  akzent?: string;
  /** Senkrechte Bewegungsunschaerfe in Pixeln des Reels (Zeitraffer). */
  wischY?: number;
  grund?: string;
  /** Ab diesem Bild zieht einmal ein Glanz ueber das Glas (das Fenster kommt). */
  glanzAb?: number;
  children?: React.ReactNode;
  drueber?: React.ReactNode;
}> = ({ id, datei, bild, aus, links = LINKS, oben, breite = BREITE, lage = {}, akzent = "rgba(120,140,170,0.20)", wischY = 0, grund = "#141413", glanzAb, children, drueber }) => {
  const lokal = useCurrentFrame();
  const { rx = 0, ry = 0, rz = 0, skala = 1, o = 1, dx = 0, dy = 0, unscharf = 0 } = lage;
  if (o <= 0.004) return null;
  const s = breite / aus.b;
  const hoehe = aus.h * s;
  // Der Glanz wandert mit der Drehung ueber das Glas
  const glanz = 50 + ry * 2.4;
  const blitz = glanzAb === undefined ? -1 : (lokal - glanzAb) / 20;
  return (
    <div style={{ position: "absolute", left: links, top: oben, width: breite, height: hoehe, perspective: 1700, perspectiveOrigin: "50% 40%", opacity: o }}>
      <div
        style={{
          position: "absolute", inset: 0, transformStyle: "preserve-3d",
          transform: `translate(${dx}px, ${dy}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${skala})`,
          filter: unscharf > 0.3 ? `blur(${unscharf.toFixed(1)}px)` : undefined,
        }}
      >
        <div
          style={{
            position: "absolute", inset: 0, borderRadius: 40, overflow: "hidden", background: grund,
            boxShadow: `0 0 0 1.5px rgba(255,255,255,0.13), 0 50px 110px -34px rgba(0,0,0,0.95), 0 0 150px -30px ${akzent}`,
          }}
        >
          {wischY > 0.6 ? (
            <svg width="0" height="0" style={{ position: "absolute" }}>
              <filter id={`w${id}`} x="0" y="-6%" width="100%" height="112%" colorInterpolationFilters="sRGB">
                <feGaussianBlur stdDeviation={`0 ${wischY.toFixed(1)}`} />
              </filter>
            </svg>
          ) : null}
          <div style={{ position: "absolute", left: -aus.x * s, top: -aus.y * s, width: QUELLE.b * s, height: QUELLE.h * s, filter: wischY > 0.6 ? `url(#w${id})` : undefined }}>
            <Sequence from={lokal} durationInFrames={1} layout="none">
              <OffthreadVideo src={staticFile(datei)} startFrom={Math.max(0, Math.round(bild))} muted style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }} />
            </Sequence>
          </div>
          <svg viewBox={`${aus.x} ${aus.y} ${aus.b} ${aus.h}`} width={breite} height={hoehe} style={{ position: "absolute", left: 0, top: 0 }}>
            {children}
          </svg>
          <div style={{ position: "absolute", inset: 0, background: `linear-gradient(104deg, rgba(255,255,255,0) ${glanz - 22}%, rgba(255,255,255,0.055) ${glanz}%, rgba(255,255,255,0) ${glanz + 20}%)`, pointerEvents: "none" }} />
          {blitz > 0 && blitz < 1 ? (
            <div style={{ position: "absolute", top: 0, bottom: 0, left: `${-45 + blitz * 190}%`, width: "42%", transform: "skewX(-11deg)", background: "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.2) 50%, rgba(255,255,255,0) 100%)", opacity: Math.sin(Math.PI * blitz), pointerEvents: "none" }} />
          ) : null}
        </div>
        {drueber}
      </div>
    </div>
  );
};

/**
 * Markierte Stellen in einem Fenster (SVG, Pixel der Aufnahme): eine gemeinsame
 * Abdunkelung, jede Stelle hellt ihre Zeilen auf, darunter laeuft ein roter
 * Strich durch. `zh`: halbe Hoehe des hellen Kastens.
 */
export const Marken: React.FC<{ f: number; id: string; aus: Ausschnitt; stellen: readonly Stelle[]; zh?: number; tiefe?: number }> = ({ f, id, aus, stellen, zh = 38, tiefe = 0.64 }) => {
  const an = stellen.map((x) => k(f, x.ab, x.ab + 8) * (1 - k(f, x.bis - 6, x.bis)));
  const dunkel = Math.max(0, ...an);
  if (dunkel <= 0) return null;
  return (
    <g>
      <defs>
        <mask id={`m${id}`} maskUnits="userSpaceOnUse" x={aus.x} y={aus.y} width={aus.b} height={aus.h}>
          <rect x={aus.x} y={aus.y} width={aus.b} height={aus.h} fill="#fff" />
          {stellen.map((x, si) => (an[si] > 0 ? x.zeilen.map(([y, x0, x1], i) => (
            <rect key={`${si}-${i}`} x={x0 - 16} y={y - zh} width={x1 - x0 + 32} height={zh * 2} rx={14} fill="#000" fillOpacity={an[si] / dunkel} />
          )) : null))}
        </mask>
      </defs>
      <rect x={aus.x} y={aus.y} width={aus.b} height={aus.h} fill={`rgba(8,5,5,${tiefe})`} mask={`url(#m${id})`} opacity={dunkel} />
      {stellen.map((x, si) => x.zeilen.map(([y, x0, x1], i) => {
        const p = k(f, x.ab + 3 + i * 4, x.ab + 14 + i * 4, INOUT) * (1 - k(f, x.bis - 6, x.bis));
        return p > 0 ? <rect key={`u${si}-${i}`} x={x0} y={y + zh - 9} width={(x1 - x0) * p} height={7} rx={3.5} fill={F.hellrot} /> : null;
      }))}
    </g>
  );
};

/** Ein Lichtstrich, der einmal von oben nach unten durch das Fenster laeuft (SVG, Pixel der Aufnahme). */
export const Abtaster: React.FC<{ f: number; ab: number; dauer: number; aus: Ausschnitt; id: string }> = ({ f, ab, dauer, aus, id }) => {
  const p = (f - ab) / dauer;
  if (p <= 0 || p >= 1) return null;
  const y = aus.y + INOUT(p) * aus.h;
  return (
    <g opacity={Math.sin(Math.PI * p)}>
      <defs>
        <linearGradient id={`ab${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff5a4f" stopOpacity="0" />
          <stop offset="1" stopColor="#ff5a4f" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <rect x={aus.x} y={y - 240} width={aus.b} height={240} fill={`url(#ab${id})`} />
      <rect x={aus.x} y={y - 3} width={aus.b} height={6} fill="#ff5a4f" />
    </g>
  );
};

/** Deckt den Namen des Chatbots ab: ein sichtbarer Balken, kein nachgemalter Text. */
export const Flecken: React.FC<{ flecken: readonly Fleck[] }> = ({ flecken }) => (
  <g>
    {flecken.map((x, i) => <rect key={i} x={x.x} y={x.y} width={x.b} height={x.h} rx={12} fill="#55524e" />)}
  </g>
);

/** Der Grund: Russ, zwei wandernde Lichter (kuehl beim Chatbot, Signalrot bei Sniixx), Korn, Vignette. */
export const Buehne: React.FC<{ f: number; warm: number; children?: React.ReactNode }> = ({ f, warm, children }) => {
  const ax = 300 + Math.sin(f / 80) * 110;
  const ay = 560 + Math.cos(f / 100) * 90;
  const bx = 820 + Math.cos(f / 70) * 100;
  const by = 1350 + Math.sin(f / 90) * 110;
  const kx = Math.floor(random(`kx${f}`) * 512);
  const ky = Math.floor(random(`ky${f}`) * 512);
  // Schraege Lichtbahnen in der Neigung des Zeichens: kaum sichtbar, aber der Grund steht nie still
  const bahnen = [[-260, 170, 0.05, 0.42], [150, 54, 0.045, 0.7], [470, 250, 0.034, 0.3], [860, 84, 0.05, 0.56], [1180, 190, 0.04, 0.36]] as const;
  const ton = `${Math.round(misch(150, 255, warm))},${Math.round(misch(170, 104, warm))},${Math.round(misch(205, 92, warm))}`;
  return (
    <AbsoluteFill style={{ background: F.russ, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: ax - 800, top: ay - 800, width: 1600, height: 1600, borderRadius: "50%", background: `radial-gradient(circle, rgba(126,146,178,${0.17 * (1 - warm)}) 0%, rgba(126,146,178,${0.06 * (1 - warm)}) 40%, rgba(126,146,178,0) 68%)` }} />
      <div style={{ position: "absolute", left: ax - 800, top: ay - 800, width: 1600, height: 1600, borderRadius: "50%", background: `radial-gradient(circle, rgba(217,43,32,${0.34 * warm}) 0%, rgba(217,43,32,${0.11 * warm}) 40%, rgba(217,43,32,0) 68%)` }} />
      <div style={{ position: "absolute", left: bx - 700, top: by - 700, width: 1400, height: 1400, borderRadius: "50%", background: `radial-gradient(circle, rgba(217,43,32,${0.1 + 0.14 * warm}) 0%, rgba(217,43,32,${0.03 + 0.05 * warm}) 42%, rgba(217,43,32,0) 70%)` }} />
      {bahnen.map(([x0, b, o, v], i) => {
        const x = ((((x0 + f * v) % 1800) + 1800) % 1800) - 420;
        return <div key={i} style={{ position: "absolute", left: x, top: -200, width: b, height: 2320, transform: "skewX(-11deg)", background: `linear-gradient(to bottom, rgba(${ton},0) 0%, rgba(${ton},${o}) 30%, rgba(${ton},${o}) 62%, rgba(${ton},0) 100%)` }} />;
      })}
      {children}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 75% 62% at 50% 46%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.42) 100%)", pointerEvents: "none" }} />
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile("korn.png")})`, backgroundPosition: `${kx}px ${ky}px`, opacity: 0.07, mixBlendMode: "overlay", pointerEvents: "none" }} />
    </AbsoluteFill>
  );
};

/** Drei Abschnitte oben: wie weit die drei Tage sind. */
export const Fortschritt: React.FC<{ f: number; tage: readonly { ab: number; bis: number }[]; o?: number }> = ({ f, tage, o = 1 }) => (
  <div style={{ position: "absolute", left: LINKS, top: 212, width: BREITE, display: "flex", gap: 10, opacity: o }}>
    {tage.map((t, i) => {
      const p = Math.max(0, Math.min(1, (f - t.ab) / (t.bis - t.ab)));
      const aktiv = f >= t.ab && f < t.bis;
      // Im Haken leuchten die drei Abschnitte einmal nacheinander auf: drei Tage
      const x = (f - 14 - i * 10) / 16;
      const blitz = f < tage[0].ab && x > 0 && x < 1 ? Math.sin(Math.PI * x) : 0;
      return (
        <div key={i} style={{ flex: 1, height: 6, borderRadius: 3, background: `rgba(247,239,238,${0.2 + 0.7 * blitz})`, overflow: "hidden" }}>
          <div style={{ width: `${p * 100}%`, height: "100%", borderRadius: 3, background: aktiv ? F.hellrot : "rgba(247,239,238,0.9)" }} />
        </div>
      );
    })}
  </div>
);

/** Die Zeile ueber dem Spruch: welcher Tag, wer antwortet. */
export const Kopf: React.FC<{ f: number; tag: { ab: number; nr: number; tag: string } | null; wer: "chatbot" | "sniixx" | null; werAb: number; o?: number }> = ({ f, tag, wer, werAb, o = 1 }) => {
  const pt = tag ? k(f, tag.ab + 13, tag.ab + 24) : 0;
  const pw = k(f, werAb, werAb + 10, SCHLAG);
  return (
    <div style={{ position: "absolute", left: LINKS, top: 240, display: "flex", alignItems: "center", gap: 14, fontFamily: SCHRIFT, opacity: o }}>
      {tag ? (
        <div style={{ opacity: pt, transform: `translateY(${(1 - pt) * 12}px)`, display: "flex", alignItems: "center", gap: 10, padding: "9px 18px", borderRadius: 999, background: "rgba(247,239,238,0.09)", border: "1.5px solid rgba(247,239,238,0.24)", fontSize: 26, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", whiteSpace: "nowrap" }}>
          <span style={{ color: F.hellrot }}>Tag {tag.nr}</span>
          <span style={{ color: "rgba(247,239,238,0.5)" }}>·</span>
          <span style={{ color: F.tinte }}>{tag.tag}</span>
        </div>
      ) : null}
      {wer ? (
        <div style={{ display: "flex", alignItems: "center", gap: 12, opacity: Math.min(1, pw * 1.5), transform: `perspective(600px) rotateX(${(1 - pw) * -70}deg)`, transformOrigin: "50% 0%" }}>
          <span style={{ fontSize: 26, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", whiteSpace: "nowrap", padding: "9px 18px", borderRadius: 999, color: wer === "sniixx" ? F.weiss : F.tinte, background: wer === "sniixx" ? F.rot : "rgba(247,239,238,0.16)" }}>
            {wer === "sniixx" ? "Sniixx" : "Ein Chatbot"}
          </span>
          {wer === "sniixx" ? <span style={{ fontSize: 26, fontWeight: 600, color: F.grau, whiteSpace: "nowrap" }}>Fynns eigenes Konto</span> : null}
        </div>
      ) : null}
    </div>
  );
};

type Wort = { w: string; rot: boolean };
/** `*rot*` faerbt, `|` bricht die Zeile. */
export function zerlege(text: string): Wort[][] {
  let rot = false;
  return text.split("|").map((zeile) => zeile.split(" ").filter(Boolean).map((roh) => {
    let w = roh;
    let dieses = rot;
    if (w.startsWith("*")) { rot = true; dieses = true; w = w.slice(1); }
    if (w.endsWith("*")) { rot = false; w = w.slice(0, -1); }
    else if (w.includes("*")) { w = w.replace("*", ""); rot = false; }
    return { w, rot: dieses };
  }));
}

/**
 * Der Spruch einer Einstellung: Wort fuer Wort aus einer Maske, mit leichter
 * Unschaerfe, die sich loest. Rote Woerter bekommen einen Strich, der sich zieht.
 */
export const Spruch: React.FC<{ f: number; ab: number; bis: number; text: string; oben?: number; groesse?: number; links?: number; sofort?: boolean; mitte?: boolean }> = ({ f, ab, bis, text, oben = 318, groesse = 76, links = LINKS, sofort = false, mitte = false }) => {
  if (f < ab - 1 || f > bis + 2) return null;
  const zeilen = zerlege(text);
  let n = 0;
  return (
    <div style={{ position: "absolute", left: links, top: oben, width: mitte ? 1080 - 2 * links : undefined, fontFamily: SCHRIFT, fontSize: groesse, fontWeight: 800, lineHeight: 1.04, letterSpacing: "-0.035em", color: F.tinte, display: "flex", flexDirection: "column", alignItems: mitte ? "center" : "flex-start" }}>
      {zeilen.map((zeile, zi) => (
        <div key={zi} style={{ display: "flex", columnGap: "0.23em", whiteSpace: "nowrap" }}>
          {zeile.map((w, i) => {
            const t0 = ab + n++ * 2.2;
            const p = sofort ? 1 : k(f, t0, t0 + 13);
            const raus = k(f, bis - 9 + zi * 2, bis - 1 + zi * 2, INOUT);
            return (
              <span key={i} style={{ display: "inline-block", overflow: "hidden", paddingBottom: "0.14em", marginBottom: "-0.14em", paddingTop: "0.05em", marginTop: "-0.05em" }}>
                <span
                  style={{
                    display: "inline-block", whiteSpace: "pre", color: w.rot ? F.hellrot : undefined,
                    transform: `translateY(${(1 - p) * 105 - raus * 108}%)`, filter: p < 0.98 ? `blur(${((1 - p) * 7).toFixed(1)}px)` : undefined, opacity: 1 - raus * 0.4,
                  }}
                >
                  {w.w}
                </span>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

/** Die kleine Zeile unter dem Spruch; mehrere wechseln sich ab. */
export const Klein: React.FC<{ f: number; bis: number; zeilen: readonly { ab: number; text: string }[]; oben?: number }> = ({ f, bis, zeilen, oben = 492 }) => (
  <>
    {zeilen.map((z, i) => {
      const ende = zeilen[i + 1]?.ab ?? bis;
      const p = k(f, z.ab, z.ab + 10) * (1 - k(f, ende - 7, ende - 1, INOUT));
      if (p <= 0) return null;
      return (
        <div key={i} style={{ position: "absolute", left: LINKS, top: oben, fontFamily: SCHRIFT, fontSize: 40, fontWeight: 600, color: "rgba(247,239,238,0.86)", letterSpacing: "-0.01em", whiteSpace: "nowrap", opacity: p, transform: `translateY(${(1 - k(f, z.ab, z.ab + 10)) * 14}px)` }}>
          {z.text}
        </div>
      );
    })}
  </>
);

/** Ein gruener Chip mit Haken: eine Bestaetigung (Positives in Emerald, Rot heisst nie gut). */
export const GutChip: React.FC<{ p: number; text: string }> = ({ p, text }) => (
  <div
    style={{
      display: "flex", alignItems: "center", gap: 12, padding: "10px 22px 10px 12px", borderRadius: 999, background: "rgba(8,32,20,0.94)", border: "2px solid #34d399",
      fontFamily: SCHRIFT, opacity: Math.min(1, p * 1.5), transform: `scale(${1.5 - 0.5 * p}) rotate(${(1 - p) * -5}deg)`, transformOrigin: "0% 50%", boxShadow: "0 16px 36px -16px rgba(0,0,0,0.9)",
    }}
  >
    <svg width={34} height={34} viewBox="0 0 42 42">
      <circle cx={21} cy={21} r={21} fill="#34d399" />
      <path d="M12 21.5l6 6 12-13" fill="none" stroke="#062514" strokeWidth={4.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={30} strokeDashoffset={30 * (1 - k(p, 0.35, 1, (t) => t))} />
    </svg>
    <span style={{ fontSize: 32, fontWeight: 700, color: "#d1fae5", letterSpacing: "-0.01em", whiteSpace: "nowrap" }}>{text}</span>
  </div>
);

/** Ein Wert aus der Nachricht (Tinte auf Glas, nie Rot: Rot heisst nicht gut). */
export const WertChip: React.FC<{ text: string; style?: React.CSSProperties }> = ({ text, style }) => (
  <div
    style={{
      display: "inline-flex", alignItems: "center", padding: "10px 22px", borderRadius: 16, background: "rgba(247,239,238,0.11)", border: "1.5px solid rgba(247,239,238,0.34)",
      fontFamily: SCHRIFT, fontSize: 36, fontWeight: 800, color: F.tinte, letterSpacing: "-0.02em", whiteSpace: "nowrap", boxShadow: "0 16px 36px -18px rgba(0,0,0,0.9)", ...style,
    }}
  >
    {text}
  </div>
);

/** «Zeitraffer» offen sagen: schneller als echt laeuft nur, was so angeschrieben ist. */
export const Raffer: React.FC<{ f: number; ab: number; bis: number; x: number; y: number }> = ({ f, ab, bis, x, y }) => {
  const o = k(f, ab, ab + 6) * (1 - k(f, bis, bis + 6));
  if (o <= 0) return null;
  const blink = 0.72 + 0.28 * Math.sin(f * 0.55);
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: o, display: "flex", alignItems: "center", gap: 12, fontFamily: SCHRIFT, background: "rgba(18,10,9,0.9)", border: `1.5px solid ${F.regel}`, padding: "8px 18px 8px 14px", borderRadius: 999 }}>
      <svg width={34} height={22} viewBox="0 0 34 22" style={{ opacity: blink }}>
        <path d="M2 2l14 9-14 9zM17 2l14 9-14 9z" fill={F.tinte} />
      </svg>
      <span style={{ fontSize: 30, fontWeight: 600, color: F.tinte, letterSpacing: "0.02em" }}>Zeitraffer</span>
    </div>
  );
};

/**
 * Der Uebergang zum naechsten Tag: ein schraeger Vorhang in Russ zieht von
 * links durch, voraus und hinterher je ein roter Streifen in der Schraege des
 * Zeichens. Solange er das Bild deckt, steht der Tag gross da.
 */
export const Kapitel: React.FC<{ f: number; ab: number; nr: number; tag: string; zeit: string }> = ({ f, ab, nr, tag, zeit }) => {
  if (f < ab - 10 || f > ab + 20) return null;
  // Lage der linken Kante des Vorhangs (Breite 1700): deckt das Bild von ab-1 bis ab+5
  const x = interpolate(f, [ab - 10, ab - 1, ab + 5, ab + 18], [-2150, -330, -290, 1400], { ...klemm, easing: (t) => t });
  const weich = interpolate(f, [ab - 10, ab - 1], [0, 1], { ...klemm, easing: AUS });
  const xa = f <= ab - 1 ? misch(-2150, -330, weich) : f <= ab + 5 ? x : misch(-290, 1400, INOUT((f - ab - 5) / 13));
  const text = k(f, ab - 4, ab + 3, SCHLAG) * (1 - k(f, ab + 7, ab + 13, INOUT));
  const zug = k(f, ab + 7, ab + 13, INOUT);
  return (
    <AbsoluteFill style={{ overflow: "hidden", pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: xa, top: -200, width: 1700, height: 2320, transform: "skewX(-11deg)", background: F.russTief }} />
      <div style={{ position: "absolute", left: xa + 1730, top: -200, width: 46, height: 2320, transform: "skewX(-11deg)", background: F.rot }} />
      <div style={{ position: "absolute", left: xa + 1806, top: -200, width: 18, height: 2320, transform: "skewX(-11deg)", background: F.hellrot }} />
      <div style={{ position: "absolute", left: xa - 76, top: -200, width: 46, height: 2320, transform: "skewX(-11deg)", background: F.rot }} />
      <div style={{ position: "absolute", left: xa - 124, top: -200, width: 18, height: 2320, transform: "skewX(-11deg)", background: F.hellrot }} />
      <div style={{ position: "absolute", left: 0, top: 640, width: 1080, display: "flex", flexDirection: "column", alignItems: "center", fontFamily: SCHRIFT, opacity: Math.min(1, text * 1.3), transform: `translate(${zug * 160}px, ${(1 - Math.min(1, text * 1.2)) * 40 * (zug > 0 ? 0 : 1)}px) scale(${1.16 - 0.16 * Math.min(1, text)})` }}>
        <div style={{ fontSize: 60, fontWeight: 700, letterSpacing: "0.3em", color: "rgba(247,239,238,0.75)", marginRight: "-0.3em" }}>TAG</div>
        <div style={{ fontSize: 520, fontWeight: 800, lineHeight: 0.86, color: F.hellrot, letterSpacing: "-0.05em" }}>{nr}</div>
        <div style={{ marginTop: 26, fontSize: 56, fontWeight: 700, color: F.tinte, letterSpacing: "-0.01em" }}>{tag}, {zeit}</div>
      </div>
    </AbsoluteFill>
  );
};

/** Ein weiches Licht, das einmal schraeg ueber das Bild zieht (der Wechsel zu Sniixx). */
export const Lichtzug: React.FC<{ f: number; ab: number; dauer?: number }> = ({ f, ab, dauer = 22 }) => {
  if (f < ab || f > ab + dauer) return null;
  const p = (f - ab) / dauer;
  const o = Math.sin(Math.PI * p);
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "screen", opacity: o * 0.85 }}>
      <div style={{ position: "absolute", left: -900 + p * 2300, top: -300, width: 620, height: 2520, transform: "skewX(-11deg)", background: "linear-gradient(90deg, rgba(255,90,79,0) 0%, rgba(255,90,79,0.5) 45%, rgba(255,214,208,0.75) 55%, rgba(255,90,79,0) 100%)", filter: "blur(40px)" }} />
    </AbsoluteFill>
  );
};

/**
 * Die Uhrzeit der Aufnahme gross und nur als Umriss im Grund: wann das war
 * (aus der Statusleiste der Aufnahme bzw. der Sendezeit der Nachricht).
 */
export const Geisterzeit: React.FC<{ f: number; zeiten: readonly { ab: number; bis: number; zeit: string; warm?: boolean }[] }> = ({ f, zeiten }) => (
  <>
    {zeiten.map((z, i) => {
      const p = k(f, z.ab, z.ab + 16) * (1 - k(f, z.bis - 10, z.bis, INOUT));
      if (p <= 0) return null;
      const zug = (f - z.ab) * 0.22;
      return (
        <div
          key={i}
          style={{
            position: "absolute", left: 54 - zug, top: 1456, fontFamily: SCHRIFT, fontSize: 330, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.05em", whiteSpace: "nowrap",
            color: "transparent", WebkitTextStroke: `2.5px ${z.warm ? "rgba(255,90,79,0.34)" : "rgba(247,239,238,0.17)"}`, opacity: p, transform: `translateY(${(1 - k(f, z.ab, z.ab + 16)) * 60}px)`,
          }}
        >
          {z.zeit}
        </div>
      );
    })}
  </>
);

/** Ein Standbild der Aufnahme ohne Fenster (fuer das Titelbild und Pruefbilder). */
export const Bild: React.FC<{ datei: string; style?: React.CSSProperties }> = ({ datei, style }) => <Img src={staticFile(datei)} style={style} />;
