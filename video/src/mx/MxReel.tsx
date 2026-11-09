import React from "react";
import { AbsoluteFill, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { zahl } from "../bausteine/Text";
import { Wortmarke } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { FPS, KARTEN, PHRASEN, SCHLAEGE, TITEL, VIDEO, type Karte } from "./daten";

/**
 * Der erste Motocross-Reel (MX.md): das Video des Filmers bleibt, wie es ist —
 * kein Schnitt, keine Farbe —, darueber kommen die Karten aus daten.ts.
 *
 * Eine Karte ist ein ruhiger Kasten (Russ, 86 %, Radius 14) mit Schibsted 800:
 * auf diesem Video wechselt der Grund zwischen weissem Himmel, Wald und Sand,
 * ein Verlauf allein hielte die Schrift nicht lesbar. Der Kasten oeffnet sich
 * auf dem Schnitt, die Woerter steigen nach, eine Zahl zaehlt hoch, und die
 * roten Teile pumpen auf den Schlaegen der Musik mit (der Takt steht so auch
 * stumm im Bild). Gerendert wird stumm; den Ton legt werkzeug/mx.mjs darunter.
 */

const LINKS = 76;
const RECHTS_KANTE = 850;
const MAX_BREITE = RECHTS_KANTE - LINKS;
const sek = (s: number) => Math.round(s * FPS);

/** 1 auf dem Schlag, faellt in 8 Bildern auf 0 (quadratisch). Auf einer Phrase staerker. */
function puls(fGlobal: number) {
  const t = fGlobal / FPS;
  let letzter = -99;
  for (const s of SCHLAEGE) {
    if (s <= t + 0.02) letzter = s;
    else break;
  }
  const d = (t - letzter) * FPS;
  if (d < 0 || d > 8) return 0;
  const p = Math.pow(1 - d / 8, 2);
  return PHRASEN.some((x) => Math.abs(x - letzter) < 0.03) ? p * 1.6 : p;
}

type Wort = { w: string; rot: boolean; zahl: boolean; umbruch?: boolean };
/** `*rot*`, `|` (Zeilenumbruch), `{z}` (die Zahl) — wie Text.tsx, plus Zahl. */
function zerlege(text: string): Wort[] {
  const r: Wort[] = [];
  let rot = false;
  text.split("|").forEach((zeile, i) => {
    if (i > 0) r.push({ w: "", rot: false, zahl: false, umbruch: true });
    for (const roh of zeile.split(" ").filter(Boolean)) {
      let w = roh;
      let dieses = rot;
      if (w.startsWith("*")) { rot = true; dieses = true; w = w.slice(1); }
      if (w.endsWith("*")) { rot = false; w = w.slice(0, -1); }
      r.push({ w, rot: dieses, zahl: w.includes("{z}") });
    }
  });
  return r;
}

/** Woerter in Zeilen (an den `|`). */
function zeilen(woerter: Wort[]): Wort[][] {
  const r: Wort[][] = [[]];
  for (const w of woerter) {
    if (w.umbruch) r.push([]);
    else r[r.length - 1].push(w);
  }
  return r;
}

const Kasten: React.FC<{ k: Karte; naechsteDirekt: boolean }> = ({ k, naechsteDirekt }) => {
  const f = useCurrentFrame();
  const fg = f + sek(k.von);
  const dauer = sek(k.bis) - sek(k.von);
  const ende = k.bis >= 29.7;
  const ausLaenge = naechsteDirekt ? 3 : 6;
  // Der Haken steht ab Bild 0 ganz da: die ersten zwei Sekunden entscheiden, ob jemand weiterwischt
  const g = k.von === 0 ? f + 40 : f;
  const auf = interpolate(g, [0, 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: SCHLAG });
  const raus = ende ? 0 : interpolate(f, [dauer - ausLaenge, dauer], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT });
  const pump = puls(fg);
  // kurz zaehlen: wer anhaelt, soll fast nur den richtigen Wert sehen
  const zaehl = interpolate(g, [3, 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  const zahlText = k.zahl ? `${zahl(k.zahl.wert * zaehl, k.zahl.stellen ?? 0)}${k.zahl.nach ?? ""}` : "";
  const zahlEnde = k.zahl ? `${zahl(k.zahl.wert, k.zahl.stellen ?? 0)}${k.zahl.nach ?? ""}` : "";
  const woerter = zerlege(k.gross);
  const wortZahl = woerter.filter((w) => !w.umbruch).length;
  const kleinAb = 3 + wortZahl * 1.5;
  const kleinStart = k.kleinAb ? Math.max(kleinAb, sek(k.kleinAb) - sek(k.von)) : kleinAb;
  const klein = interpolate(g, [kleinStart, kleinStart + 9], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
  // Unterkante je Einstellung: auf dem Schnitt springt der Kasten mit (k.lagen)
  const t = fg / FPS;
  const unten = (k.lagen ?? []).filter((l) => t >= l.ab - 1e-6).pop()?.unten ?? 1440;
  const pos: React.CSSProperties = {
    ...(k.zone === "unten" ? { bottom: 1920 - unten } : { top: 230 }),
    ...(k.rechts ? { right: 1080 - RECHTS_KANTE, alignItems: "flex-end" } : { left: LINKS, alignItems: "flex-start" }),
  };
  // Der Kasten oeffnet sich von seiner Kante her (links oder rechts)
  const clip = k.rechts ? `inset(0 0 0 ${(1 - auf) * 100}% round 14px)` : `inset(0 ${(1 - auf) * 100}% 0 0 round 14px)`;
  let n = 0;
  return (
    <div style={{ position: "absolute", maxWidth: MAX_BREITE, display: "flex", flexDirection: "column", gap: 16, ...pos, opacity: 1 - raus, transform: `translateY(${-raus * 26}px)` }}>
      <div
        style={{
          background: "rgba(26,15,14,0.86)", borderRadius: 14, padding: "22px 30px 24px", clipPath: clip,
          transform: `scale(${0.94 + 0.06 * auf})`, transformOrigin: k.rechts ? "100% 0" : "0 0",
          display: "flex", flexDirection: "column", alignItems: k.rechts ? "flex-end" : "flex-start", gap: 12,
          boxShadow: "0 18px 50px rgba(0,0,0,0.28)",
        }}
      >
        {/* Zeile fuer Zeile: so ist der Kasten so breit wie die laengste Zeile, nicht wie die Folie */}
        <div style={{ fontFamily: SCHRIFT, fontSize: k.groesse, fontWeight: 800, lineHeight: 1.0, letterSpacing: "-0.03em", color: F.tinte, display: "flex", flexDirection: "column", alignItems: k.rechts ? "flex-end" : "flex-start" }}>
          {zeilen(woerter).map((zeile, zi) => (
            <div key={zi} style={{ display: "flex", columnGap: "0.24em", whiteSpace: "nowrap" }}>
              {zeile.map((w, i) => {
                const t0 = 2 + n++ * 1.5;
                const p = interpolate(g, [t0, t0 + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: AUS });
                const text = w.zahl ? w.w.replace("{z}", zahlText) : w.w;
                // Die Zahl bekommt die Breite ihres Endwerts, sonst springt das Wort daneben beim Zaehlen
                const inhalt = w.zahl ? (
                  <span style={{ display: "inline-grid", justifyItems: "end" }}>
                    <span style={{ gridArea: "1 / 1", visibility: "hidden" }}>{w.w.replace("{z}", zahlEnde)}</span>
                    <span style={{ gridArea: "1 / 1" }}>{text}</span>
                  </span>
                ) : text;
                return (
                  <span key={i} style={{ display: "inline-block", overflow: "hidden", paddingBottom: "0.1em", marginBottom: "-0.1em" }}>
                    <span
                      style={{
                        display: "inline-block", whiteSpace: "pre", color: w.rot ? F.hellrot : undefined,
                        transform: `translateY(${(1 - p) * 105}%) scale(${w.rot ? 1 + pump * 0.035 : 1})`,
                        transformOrigin: "50% 70%", fontVariantNumeric: w.zahl ? "tabular-nums" : undefined,
                      }}
                    >
                      {inhalt}
                    </span>
                  </span>
                );
              })}
            </div>
          ))}
        </div>
        {((k.klein && !(k.kleinAb && t < k.kleinAb - 1e-6)) || k.quelle) && (
          <div style={{ fontFamily: SCHRIFT, lineHeight: 1.2, opacity: klein, transform: `translateY(${(1 - klein) * 10}px)`, display: "flex", flexDirection: "column", gap: 4, alignItems: k.rechts ? "flex-end" : "flex-start" }}>
            {k.klein && !(k.kleinAb && t < k.kleinAb - 1e-6) && <span style={{ fontSize: 40, fontWeight: 600, color: k.kleinRot ? F.hellrot : "rgba(247,239,238,0.94)" }}>{k.klein}</span>}
            {k.quelle && <span style={{ fontSize: 34, fontWeight: 400, color: "rgba(247,239,238,0.76)" }}>{k.quelle}</span>}
          </div>
        )}
      </div>
    </div>
  );
};

export const MxReel: React.FC = () => (
  <AbsoluteFill style={{ background: F.russ }}>
    <OffthreadVideo src={staticFile(VIDEO)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
    {KARTEN.map((k, i) => {
      const naechste = KARTEN[i + 1];
      const direkt = !!naechste && Math.abs(naechste.von - k.bis) < 0.05;
      return (
        <Sequence key={i} from={sek(k.von)} durationInFrames={Math.max(1, sek(k.bis) - sek(k.von))} name={`karte ${i}`} layout="none">
          <Kasten k={k} naechsteDirekt={direkt} />
        </Sequence>
      );
    })}
  </AbsoluteFill>
);

/**
 * Titelbild (1080×1920) aus einem scharfen Foto: Zeichen, Wortmarke, der Haken.
 * Alles Wichtige im mittleren 3:4-Ausschnitt (y 240–1680), den das Profilraster
 * zeigt, und mindestens 120 px vom Rand.
 */
export const MxTitel: React.FC = () => {
  const woerter = zerlege(TITEL.gross);
  return (
    <AbsoluteFill style={{ background: F.russ }}>
      <img src={staticFile(TITEL.bild)} style={{ position: "absolute", width: "100%", height: "100%", objectFit: "cover", objectPosition: TITEL.ausschnitt }} />
      {/* oben ruhiger Grund fuer die Marke, unten Russ fuer die Schrift (das Rad reicht bis y 1215) */}
      <AbsoluteFill style={{ background: "linear-gradient(to bottom, rgba(26,15,14,0.55) 0px, rgba(26,15,14,0.35) 380px, rgba(26,15,14,0) 520px)" }} />
      <AbsoluteFill style={{ background: "linear-gradient(to bottom, rgba(26,15,14,0) 980px, rgba(26,15,14,0.62) 1120px, rgba(26,15,14,0.9) 1225px, rgba(26,15,14,0.97) 1400px, rgba(26,15,14,0.98) 1920px)" }} />
      <div style={{ position: "absolute", left: 120, top: 360, display: "flex", alignItems: "center", gap: 20 }}>
        <Zeichen groesse={64} />
        <Wortmarke hoehe={54} farbe={F.weiss} iFarbe={F.hellrot} />
      </div>
      <div style={{ position: "absolute", left: 120, right: 120, top: 1226, display: "flex", flexDirection: "column", gap: 26 }}>
        <div style={{ fontFamily: SCHRIFT, fontSize: 112, fontWeight: 800, lineHeight: 0.98, letterSpacing: "-0.035em", color: F.tinte }}>
          {woerter.map((w, i) => (w.umbruch ? <br key={i} /> : <span key={i} style={{ color: w.rot ? F.hellrot : undefined }}>{w.w}{" "}</span>))}
        </div>
        <div style={{ fontFamily: SCHRIFT, lineHeight: 1.25, display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 40, fontWeight: 600, color: "rgba(247,239,238,0.92)" }}>{TITEL.klein}</span>
          <span style={{ fontSize: 36, fontWeight: 400, color: "rgba(247,239,238,0.72)" }}>{TITEL.quelle}</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
