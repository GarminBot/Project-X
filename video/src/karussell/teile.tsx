import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { Wortmarke } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { F, SCHRIFT } from "../marke";
import { Buehne, zerlege } from "../selbstversuch/teile";

/**
 * Bausteine fuer Karussell-Folien (1080×1350) im Bild des Reels «Selbstversuch»
 * (KARUSSELL.md). Fynn, 10.11.2026: die Folien bisher seien «zu wenig
 * professionell bzw. zu wenig catchend», das Reel sehe «hammer» aus. Deshalb
 * dieselbe Buehne (Russ, wanderndes Licht, schraege Lichtbahnen, Korn), dasselbe
 * Glas-Fenster im Raum, dieselben Schlagzeilen und Chips — als Standbilder.
 *
 * Kein Foto aus der Bibliothek (CLAUDE.md «Jedes Foto nur einmal»): eine Folie
 * traegt Schrift, eine Grafik oder eine App-Ansicht aus dem Demo-Konto.
 */

/** Rand links und rechts, Breite des Inhalts. */
export const L = 84;
export const B = 1080 - 2 * L;
export const HOEHE = 1350;

/** Der Grund einer Folie: Buehne des Reels, oben die Abschnitte (welche Folie von wie vielen), unten die Marke. */
export const Folie: React.FC<{ nr: number; von: number; warm?: number; saat?: number; fuss?: "wischen" | "marke" | "ohne"; children?: React.ReactNode }> = ({ nr, von, warm = 0.35, saat = 0, fuss = "marke", children }) => (
  <Buehne f={saat || nr * 37} warm={warm}>
    {/* Abschnitte: wo man im Karussell steht (im Reel der Fortschritt der Tage) */}
    <div style={{ position: "absolute", left: L, top: 74, width: B, display: "flex", gap: 10 }}>
      {Array.from({ length: von }, (_, i) => (
        <div key={i} style={{ flex: 1, height: 6, borderRadius: 3, background: i + 1 === nr ? F.hellrot : i + 1 < nr ? "rgba(247,239,238,0.9)" : "rgba(247,239,238,0.2)" }} />
      ))}
    </div>
    {children}
    {fuss !== "ohne" ? (
      <div style={{ position: "absolute", left: L, right: L, bottom: 62, display: "flex", alignItems: "center", justifyContent: "space-between", fontFamily: SCHRIFT }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <Zeichen groesse={44} />
          <Wortmarke hoehe={38} farbe={F.tinte} iFarbe={F.hellrot} />
        </div>
        {fuss === "wischen" ? (
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 36, fontWeight: 700, color: F.tinte }}>
            Wischen
            <svg width={54} height={30} viewBox="0 0 54 30"><path d="M2 15h46M36 3l13 12-13 12" fill="none" stroke={F.hellrot} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" /></svg>
          </div>
        ) : (
          <div style={{ fontSize: 36, fontWeight: 600, color: "rgba(247,239,238,0.6)" }}>sniixx.com</div>
        )}
      </div>
    ) : null}
  </Buehne>
);

/** Die kleine Zeile ueber der Schlagzeile, als Pille wie der Tages-Chip im Reel. */
export const Kicker: React.FC<{ text: string; rot?: string; oben?: number }> = ({ text, rot, oben = 118 }) => (
  <div style={{ position: "absolute", left: L, top: oben, display: "flex", alignItems: "center", gap: 10, padding: "10px 20px", borderRadius: 999, background: "rgba(247,239,238,0.09)", border: "1.5px solid rgba(247,239,238,0.24)", fontFamily: SCHRIFT, fontSize: 28, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", whiteSpace: "nowrap" }}>
    {rot ? <span style={{ color: F.hellrot }}>{rot}</span> : null}
    {rot ? <span style={{ color: "rgba(247,239,238,0.5)" }}>·</span> : null}
    <span style={{ color: F.tinte }}>{text}</span>
  </div>
);

/** Schlagzeile: `|` bricht, `*…*` Hellrot. */
export const Schlagzeile: React.FC<{ text: string; oben: number; groesse?: number; links?: number; mitte?: boolean }> = ({ text, oben, groesse = 104, links = L, mitte = false }) => (
  <div style={{ position: "absolute", left: mitte ? 0 : links, top: oben, width: mitte ? 1080 : undefined, fontFamily: SCHRIFT, fontSize: groesse, fontWeight: 800, lineHeight: 1.02, letterSpacing: "-0.04em", color: F.tinte, display: "flex", flexDirection: "column", alignItems: mitte ? "center" : "flex-start" }}>
    {zerlege(text).map((zeile, i) => (
      <div key={i} style={{ whiteSpace: "nowrap" }}>
        {zeile.map((w, k) => <span key={k} style={{ color: w.rot ? F.hellrot : undefined }}>{w.w}{k < zeile.length - 1 ? " " : ""}</span>)}
      </div>
    ))}
  </div>
);

/** Die ruhige Zeile unter der Schlagzeile. */
export const Unterzeile: React.FC<{ text: string; oben: number; breite?: number; groesse?: number; mitte?: boolean }> = ({ text, oben, breite = B, groesse = 42, mitte = false }) => (
  <div style={{ position: "absolute", left: mitte ? (1080 - breite) / 2 : L, top: oben, width: breite, fontFamily: SCHRIFT, fontSize: groesse, fontWeight: 600, lineHeight: 1.24, letterSpacing: "-0.01em", color: "rgba(247,239,238,0.88)", textAlign: mitte ? "center" : "left" }}>
    {text}
  </div>
);

/** Gross und nur als Umriss im Grund (im Reel die Uhrzeit der Aufnahme). */
export const Geist: React.FC<{ text: string; links: number; oben: number; groesse?: number; warm?: boolean; drehung?: number }> = ({ text, links, oben, groesse = 330, warm = false, drehung = 0 }) => (
  <div style={{ position: "absolute", left: links, top: oben, fontFamily: SCHRIFT, fontSize: groesse, fontWeight: 800, lineHeight: 1, letterSpacing: "-0.05em", whiteSpace: "nowrap", color: "transparent", WebkitTextStroke: `2.5px ${warm ? "rgba(255,90,79,0.3)" : "rgba(247,239,238,0.14)"}`, transform: drehung ? `rotate(${drehung}deg)` : undefined, transformOrigin: "0 0" }}>
    {text}
  </div>
);

/** Klein und ehrlich: woher eine Zahl oder ein Bild kommt. */
export const Hinweis: React.FC<{ text: string; links?: number; oben: number; breite?: number; gross?: boolean }> = ({ text, links = L, oben, breite = B, gross = false }) => (
  <div style={{ position: "absolute", left: links, top: oben, width: breite, fontFamily: SCHRIFT, fontSize: gross ? 31 : 28, fontWeight: 500, lineHeight: 1.3, color: gross ? "rgba(247,239,238,0.72)" : "rgba(247,239,238,0.62)" }}>{text}</div>
);

export type Teil = { x: number; y: number; b: number; h: number };
export type Pose = { rx?: number; ry?: number; rz?: number };

/**
 * Ein Glas-Fenster mit Ausschnitten einer App-Ansicht (Pixel der Bilddatei).
 * `reihen`: jede Reihe setzt ihre Ausschnitte nebeneinander, alle im selben
 * Massstab — so stehen vier Kennzahlen, die in der breiten Ansicht in einer
 * Zeile liegen, als zwei Reihen da, wie die App sie auf dem Handy umbricht.
 * Am Inhalt wird nichts veraendert, es faellt nur leere Flaeche weg.
 */
export const BildFenster: React.FC<{
  bild: string; quelleB: number; reihen: Teil[][]; links?: number; oben: number; breite?: number; pose?: Pose; akzent?: string; innen?: number; abstand?: number;
  /** Rote Striche unter einer Stelle: Reihe, x und Breite in Pixeln der Bilddatei relativ zum ersten Ausschnitt der Reihe, y unter dem Text. */
  striche?: { reihe: number; x: number; y: number; b: number }[];
  /** Roter Rahmen um eine Stelle (eine Karte im Plan, ein Band): Pixel der Bilddatei, gemessen wie bei `striche`. */
  rahmen?: { reihe: number; x: number; y: number; b: number; h: number }[];
  /** Der Inhalt laeuft unten aus (Pixel der Folie): in der App geht er weiter. */
  ausblenden?: number;
}> = ({ bild, quelleB, reihen, links = L, oben, breite = B, pose = {}, akzent = "rgba(217,43,32,0.5)", innen = 26, abstand = 0, striche = [], rahmen = [], ausblenden = 0 }) => {
  const reihenB = Math.max(...reihen.map((r) => r.reduce((s, t) => s + t.b, 0)));
  const s = (breite - 2 * innen) / reihenB;
  const hoehe = reihen.reduce((sum, r) => sum + Math.max(...r.map((t) => t.h)) * s, 0) + abstand * (reihen.length - 1) + 2 * innen;
  let y = innen;
  return (
    <div style={{ position: "absolute", left: links, top: oben, width: breite, height: hoehe, perspective: 1700, perspectiveOrigin: "50% 40%" }}>
      <div
        style={{
          position: "absolute", inset: 0, transform: `rotateX(${pose.rx ?? 0}deg) rotateY(${pose.ry ?? 0}deg) rotateZ(${pose.rz ?? 0}deg)`, borderRadius: 40, overflow: "hidden", background: "#1c1110",
          boxShadow: `0 0 0 1.5px rgba(255,255,255,0.14), 0 60px 120px -36px rgba(0,0,0,0.95), 0 0 160px -30px ${akzent}`,
        }}
      >
        {reihen.map((reihe, ri) => {
          const h = Math.max(...reihe.map((t) => t.h)) * s;
          const top = y;
          y += h + abstand;
          let x = innen;
          return (
            <React.Fragment key={ri}>
              {reihe.map((t, ti) => {
                const left = x;
                x += t.b * s;
                return (
                  <div key={ti} style={{ position: "absolute", left, top, width: t.b * s, height: t.h * s, overflow: "hidden" }}>
                    <Img src={staticFile(bild)} style={{ position: "absolute", left: -t.x * s, top: -t.y * s, width: quelleB * s, maxWidth: "none" }} />
                  </div>
                );
              })}
              {striche.filter((z) => z.reihe === ri).map((z, zi) => (
                <div key={`s${zi}`} style={{ position: "absolute", left: innen + (z.x - reihe[0].x) * s, top: top + (z.y - reihe[0].y) * s, width: z.b * s, height: 7, borderRadius: 4, background: F.hellrot }} />
              ))}
              {rahmen.filter((z) => z.reihe === ri).map((z, zi) => (
                <div key={`r${zi}`} style={{ position: "absolute", left: innen + (z.x - reihe[0].x) * s, top: top + (z.y - reihe[0].y) * s, width: z.b * s, height: z.h * s, boxSizing: "border-box", borderRadius: 16, border: `5px solid ${F.hellrot}`, boxShadow: "0 0 36px rgba(255,90,79,0.6)" }} />
              ))}
            </React.Fragment>
          );
        })}
        {ausblenden ? <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: ausblenden + innen, background: "linear-gradient(to bottom, rgba(28,17,16,0), #1c1110 80%)", pointerEvents: "none" }} /> : null}
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(104deg, rgba(255,255,255,0) 28%, rgba(255,255,255,0.06) 48%, rgba(255,255,255,0) 66%)", pointerEvents: "none" }} />
      </div>
    </div>
  );
};

/** Eine Karte aus Glas fuer eigene Inhalte (Zeilen, Balken), wie die Karten im Fazit des Reels. */
export const Karte: React.FC<{ links?: number; oben: number; breite?: number; rot?: boolean; pose?: Pose; style?: React.CSSProperties; children?: React.ReactNode }> = ({ links = L, oben, breite = B, rot = false, pose = {}, style, children }) => (
  <div style={{ position: "absolute", left: links, top: oben, width: breite, perspective: 1700 }}>
    <div
      style={{
        transform: `rotateX(${pose.rx ?? 0}deg) rotateY(${pose.ry ?? 0}deg) rotateZ(${pose.rz ?? 0}deg)`, borderRadius: 34, padding: "34px 38px",
        background: rot ? "rgba(63,28,25,0.9)" : "rgba(35,23,21,0.92)", border: rot ? `2px solid ${F.rot}` : `1.5px solid ${F.regel}`,
        boxShadow: rot ? "0 50px 110px -40px rgba(217,43,32,0.6)" : "0 50px 110px -40px rgba(0,0,0,0.95)", fontFamily: SCHRIFT, ...style,
      }}
    >
      {children}
    </div>
  </div>
);

/** Der Knopf der Website: Signalrot mit Weiss, Pfeil im eigenen Feld. */
export const Knopf: React.FC<{ text: string; oben: number }> = ({ text, oben }) => (
  <div style={{ position: "absolute", left: 0, top: oben, width: 1080, display: "flex", justifyContent: "center" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 22, padding: "22px 26px 22px 44px", borderRadius: 18, background: F.rot, color: F.weiss, fontFamily: SCHRIFT, fontSize: 52, fontWeight: 700, letterSpacing: "-0.01em", boxShadow: "0 36px 80px -30px rgba(217,43,32,0.85)" }}>
      {text}
      <span style={{ width: 64, height: 64, borderRadius: 12, background: "rgba(255,255,255,0.18)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width={34} height={34} viewBox="0 0 16 16"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
    </div>
  </div>
);

/** Ganze Folie ohne Buehne (fuer Pruefbilder). */
export const Leer: React.FC = () => <AbsoluteFill style={{ background: F.russ }} />;
