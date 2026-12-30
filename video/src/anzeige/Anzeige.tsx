import React from "react";
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Handy, SCREEN_H, SCREEN_W, STATUS_H } from "../bausteine/Handy";
import { Zeile } from "../bausteine/Text";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { AUFNAHME, type Aufnahme } from "./aufnahmen";
import { T, TEXT, WOCHE, type Format, type Haken } from "./daten";

/**
 * Produkt-Anzeige (ANZEIGE.md): 20 Sekunden für bezahlte Werbung, 9:16, 4:5 und 16:9.
 * Die App ist echt: gefilmt mit dem product-demo-agent-toolkit im Demo-Konto
 * (public/anzeige, lokal). Hier entstehen Einstieg, Kamera, Sätze und Schlusskarte.
 */
export const k = (f: number, a: number, b: number, e: (x: number) => number = AUS) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const LINEAR = Easing.linear;

export type Lage = {
  text: { x: number; y: number; b: number; gross: number; satz: number };
  woche: { x: number; y: number; b: number; zeile: number };
  /** Wohin die Kamera den Blickpunkt im Handy legt, und wie gross das Handy bei Zoom 1 ist. */
  handy: { x: number; y: number; breite: number };
  demo: { x: number; y: number };
};
export const LAGE: Record<Format, Lage> = {
  hoch: { text: { x: 72, y: 258, b: 930, gross: 136, satz: 112 }, woche: { x: 72, y: 880, b: 868, zeile: 138 }, handy: { x: 540, y: 1010, breite: 800 }, demo: { x: 72, y: 210 } },
  feed: { text: { x: 64, y: 78, b: 950, gross: 116, satz: 92 }, woche: { x: 64, y: 600, b: 952, zeile: 142 }, handy: { x: 540, y: 800, breite: 720 }, demo: { x: 64, y: 34 } },
  quer: { text: { x: 110, y: 300, b: 900, gross: 116, satz: 104 }, woche: { x: 950, y: 244, b: 870, zeile: 148 }, handy: { x: 1400, y: 540, breite: 560 }, demo: { x: 110, y: 1000 } },
};

export const Satz: React.FC<{ text: string; von: number; bis: number; groesse: number; x: number; y: number; b: number; sofort?: boolean; farbe?: string }> = ({ text, von, bis, groesse, x, y, b, sofort, farbe = F.weiss }) => {
  const f = useCurrentFrame();
  if (f < von || f >= bis) return null;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: b }}>
      <Zeile text={text} start={sofort ? von - 40 : von} groesse={groesse} stagger={1.6} dauer={9} zeilenhoehe={1.04} rotFarbe={F.hellrot} farbe={farbe} aus={bis - 7} ausDauer={6} />
    </div>
  );
};

/* ───────────── Einstieg: eine starre Woche, und was dazwischenkommt ───────────── */
const Einstieg: React.FC<{ haken: Haken; l: Lage }> = ({ haken, l }) => {
  const f = useCurrentFrame();
  if (f >= T.schon + 10) return null;
  const { a, b } = TEXT[haken];
  const zeilenA = a.split("|").length;
  const { x, y, b: breite, zeile } = l.woche;
  // «Montag geplant.» muss auf eine Zeile passen, sonst läuft es in die zweite Aussage
  const gross = haken === "montag" ? Math.min(l.text.gross, 118) : l.text.gross;
  let n = -1;
  return (
    <>
      <Satz text={a} von={0} bis={T.schon} sofort groesse={gross} x={l.text.x} y={l.text.y} b={l.text.b} />
      <Satz text={b} von={T.zeile2} bis={T.schon} groesse={gross} x={l.text.x} y={l.text.y + zeilenA * gross * 1.04} b={l.text.b} />
      {WOCHE.map((w, i) => {
        const nr = "dazwischen" in w ? ++n : -1;
        const strich = nr >= 0 ? T.striche[nr] : Infinity;
        const ein = k(f, -14 + i * 5, 6 + i * 5);
        const s = Number.isFinite(strich) ? k(f, strich, strich + 5, SCHLAG) : 0;
        const stoss = Number.isFinite(strich) ? Math.sin(Math.PI * k(f, strich, strich + 9, LINEAR)) : 0;
        const weg = k(f, T.schon - 3 + i, T.schon + 8 + i, Easing.in(Easing.cubic));
        const h = zeile - 16;
        return (
          <div key={w.tag} style={{ position: "absolute", left: x, top: y + i * zeile, width: breite, height: h, transform: `translateY(${(1 - ein) * 220 + weg * 1200}px) rotate(${-stoss * 0.8 + weg * (i % 2 ? 9 : -7)}deg)`, fontFamily: SCHRIFT }}>
            <div style={{ position: "absolute", inset: 0, borderRadius: 16, background: F.flaeche, boxShadow: `inset 0 0 0 2px ${F.linie}`, opacity: 1 - 0.35 * s }} />
            <div style={{ position: "absolute", left: 28, top: 0, height: h, display: "flex", alignItems: "center", gap: 28 }}>
              <span style={{ fontSize: h * 0.3, fontWeight: 600, color: F.grau, width: h * 0.52 }}>{w.tag}</span>
              <span style={{ position: "relative", fontSize: h * 0.4, fontWeight: 800, letterSpacing: "-0.03em", color: F.tinte, whiteSpace: "nowrap" }}>
                {w.titel}
                <span style={{ position: "absolute", left: -10, top: "54%", height: 9, marginTop: -4, borderRadius: 5, background: F.hellrot, width: `calc(${s * 100}% + ${s * 20}px)` }} />
              </span>
              <span style={{ fontSize: h * 0.26, fontWeight: 500, color: F.grau, whiteSpace: "nowrap", opacity: 1 - s }}>{w.unter}</span>
            </div>
            {nr >= 0 && "dazwischen" in w && (
              <>
                <div style={{ position: "absolute", right: 22, top: h * 0.2, height: h * 0.6, padding: `0 ${h * 0.2}px`, borderRadius: 999, background: F.hellrot, color: "#1a0f0e", fontSize: h * 0.27, fontWeight: 800, letterSpacing: "-0.02em", display: "flex", alignItems: "center", whiteSpace: "nowrap", opacity: Math.min(1, s * 2), transform: `scale(${1.5 - 0.5 * s}) rotate(${(1 - s) * -8}deg)` }}>{w.dazwischen}</div>
              </>
            )}
          </div>
        );
      })}
    </>
  );
};

/* ───────────── Das Handy mit der echten App ───────────── */
/** Kamera: zwischen den Stützpunkten weich, auf jedem Punkt ein Hauch weiter hinein, damit nie etwas steht. */
const kamera = (f: number, s: Aufnahme["kamera"][Format]) => {
  let i = 0;
  while (i < s.length - 1 && f >= s[i + 1].bild) i++;
  const jetzt = s[i], vor = s[Math.max(0, i - 1)];
  const p = i === 0 ? 1 : k(f, jetzt.bild, jetzt.bild + (jetzt.dauer ?? 18), INOUT);
  const drift = 1 + 0.0006 * Math.max(0, f - jetzt.bild);
  return { x: mix(vor.x, jetzt.x, p), y: mix(vor.y, jetzt.y, p), z: mix(vor.z, jetzt.z, p) * drift };
};

/** `ab` und `bis`: wann das Handy kommt und geht. Was darin läuft, steht in aufnahmen.ts (`film`). */
export const App: React.FC<{ format: Format; l: Lage; ab?: number; bis?: number; film?: Aufnahme }> = ({ format, l, ab = T.schon, bis: ende = T.schluss, film = AUFNAHME }) => {
  const f = useCurrentFrame();
  const { height } = useVideoConfig();
  if (f < ab - 2 || f >= ende + 7) return null;
  const c = kamera(f, film.kamera[format]);
  const breite = l.handy.breite * c.z;
  const rand = breite * 0.034;
  const s = (breite - 2 * rand) / SCREEN_W;
  const ein = k(f, ab, ab + 20, SCHLAG);
  const weg = k(f, ende - 5, ende + 7, Easing.in(Easing.cubic));
  const aktiv = [...film.stuecke].reverse().find((a) => f >= a.bild) ?? film.stuecke[0];
  return (
    <div style={{ position: "absolute", left: l.handy.x - rand - c.x * s, top: l.handy.y - rand - c.y * s + (1 - ein) * height + weg * height * 1.1, transform: `rotate(${(1 - ein) * 7}deg)` }}>
      <Handy breite={breite} zeit={aktiv.uhr} glanz={0.5}>
        {film.stuecke.map((a, i) => {
          const bis = film.stuecke[i + 1]?.bild ?? T.schluss + 14;
          if (f < a.bild || f >= bis) return null;
          return (
            <Sequence key={a.datei + a.bild} from={a.bild} durationInFrames={bis - a.bild} layout="none">
              <OffthreadVideo muted src={staticFile(`anzeige/${a.datei}.mp4`)} startFrom={Math.round(a.ab * 30)} playbackRate={a.tempo ?? 1} style={{ position: "absolute", left: 0, top: STATUS_H, width: SCREEN_W, height: SCREEN_H - STATUS_H, objectFit: "cover", objectPosition: "top" }} />
            </Sequence>
          );
        })}
        {film.licht.map((z) => {
          const p = k(f, z.von, z.von + (z.ein ?? 9)) * (1 - k(f, z.bis - (z.aus ?? 4), z.bis, LINEAR));
          return p <= 0 || f >= z.bis ? null : <div key={z.von} style={{ position: "absolute", left: z.x, top: z.y, width: z.b, height: z.h, borderRadius: 12, boxShadow: `0 0 0 1200px rgba(14,7,6,${0.66 * p})` }} />;
        })}
      </Handy>
      {film.zettel.map((z) => {
        const p = k(f, z.bild, z.bild + 9, SCHLAG) * (1 - k(f, T.sport - 4, T.sport, LINEAR));
        return p <= 0 ? null : (
          <div key={z.text} style={{ position: "absolute", right: rand + 14 * s, top: rand + z.y * s, padding: `${4.5 * s}px ${10 * s}px`, borderRadius: 999, background: F.weiss, color: F.russ, fontFamily: SCHRIFT, fontWeight: 800, fontSize: 18 * s, letterSpacing: "-0.02em", whiteSpace: "nowrap", opacity: Math.min(1, p * 2), transform: `scale(${1.4 - 0.4 * p})`, boxShadow: `0 ${6 * s}px ${16 * s}px rgba(0,0,0,0.45)` }}>{z.text}</div>
        );
      })}
    </div>
  );
};

/* ───────────── Schlusskarte ───────────── */
export const Schluss: React.FC<{ format: Format; ab?: number }> = ({ format, ab = T.schluss }) => {
  const f = useCurrentFrame();
  if (f < ab) return null;
  const g = format === "quer" ? 0.86 : format === "feed" ? 0.92 : 1;
  const p0 = k(f, ab + 6, ab + 17, SCHLAG), p1 = k(f, ab + 15, ab + 27, SCHLAG);
  const p2 = k(f, ab + 22, ab + 34, SCHLAG), p3 = k(f, ab + 30, ab + 42);
  // Die Karte kommt bis zum letzten Bild näher, sonst steht der Schluss still
  const naeher = 1 + 0.05 * k(f, ab, ab + 105, LINEAR);
  const puls = 1 + 0.035 * Math.sin(Math.PI * k(f, ab + 60, ab + 75, LINEAR));
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingBottom: format === "hoch" ? 130 : 0, transform: `scale(${naeher})`, boxSizing: "border-box", fontFamily: SCHRIFT }}>
      <Img src={staticFile("logo/sniixx-logo-auf-dunkel.svg")} style={{ width: 560 * g, opacity: Math.min(1, p0 * 1.6), transform: `scale(${1.12 - 0.12 * p0})` }} />
      <div style={{ marginTop: 84 * g, textAlign: "center", color: F.weiss, fontWeight: 800, fontSize: 100 * g, lineHeight: 1.04, letterSpacing: "-0.035em", opacity: Math.min(1, p1 * 1.6), transform: `translateY(${(1 - p1) * 50}px)` }}>
        {TEXT.claim.split("|").map((z) => <div key={z}>{z}</div>)}
      </div>
      <div style={{ marginTop: 84 * g, background: F.rot, color: F.weiss, fontWeight: 800, fontSize: 56 * g, letterSpacing: "-0.02em", padding: `${36 * g}px ${62 * g}px`, borderRadius: 999, whiteSpace: "nowrap", opacity: Math.min(1, p2 * 1.6), transform: `translateY(${(1 - p2) * 60}px) scale(${puls})` }}>{TEXT.knopf}</div>
      <div style={{ marginTop: 40 * g, color: F.tinte, fontWeight: 600, fontSize: 44 * g, opacity: p3 }}>{TEXT.unten}</div>
    </AbsoluteFill>
  );
};

export type AnzeigeProps = { format: Format; haken: Haken; ton?: string };

export const Anzeige: React.FC<AnzeigeProps> = ({ format, haken, ton }) => {
  const f = useCurrentFrame();
  const l = LAGE[format];
  const satz = { groesse: l.text.satz, x: l.text.x, y: l.text.y, b: l.text.b };
  // Der Grund atmet: ein weicher warmer Schein hinter dem Handy, sonst steht das Bild auf reinem Dunkel
  const schein = k(f, T.schon, T.schon + 30) * (1 - k(f, T.schluss - 5, T.schluss + 15));
  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden" }}>
      <AbsoluteFill style={{ opacity: schein, background: `radial-gradient(circle at ${(l.handy.x / (format === "quer" ? 1920 : 1080)) * 100}% 62%, #3f1c19 0%, rgba(63,28,25,0) 62%)` }} />
      <App format={format} l={l} />
      {format !== "quer" && f >= T.schon && f < T.schluss + 7 && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: l.text.y + l.text.satz * 2.6 + 60, background: `linear-gradient(180deg, ${F.russTief} 78%, rgba(18,10,9,0) 100%)` }} />
      )}
      <Einstieg haken={haken} l={l} />
      <Satz text={TEXT[haken].schon} von={T.schon + 4} bis={T.nacht} {...satz} />
      <Satz text={TEXT.nacht} von={T.nacht} bis={T.dazwischen} {...satz} />
      <Satz text={TEXT.dazwischen} von={T.dazwischen} bis={T.senden - 15} {...satz} />
      <Satz text={TEXT.schreib} von={T.senden - 15} bis={T.antwort} {...satz} />
      <Satz text={TEXT.antwort} von={T.antwort} bis={T.neu} {...satz} />
      <Satz text={TEXT.neu} von={T.neu} bis={T.sport} {...satz} />
      <Satz text={TEXT.sport} von={T.sport} bis={T.schluss} {...satz} />
      {f >= T.schon + 10 && f < T.schluss && (
        <div style={{ position: "absolute", left: l.demo.x, top: l.demo.y, fontFamily: SCHRIFT, fontSize: 25, fontWeight: 500, color: F.blass }}>{TEXT.demo}</div>
      )}
      <Schluss format={format} />
      {ton && <Audio src={staticFile(ton)} />}
    </AbsoluteFill>
  );
};
