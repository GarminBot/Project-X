import React from "react";
import { AbsoluteFill, Img, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Foto } from "../bausteine/Flaeche";
import { Aufnahme, Handy } from "../bausteine/Handy";
import { Kapitel, Schwebe } from "../bausteine/Kapitel";
import { WISCH } from "../bausteine/Szene";
import { Planblock } from "../bausteine/Plan";
import { Zaehler } from "../bausteine/Text";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { laenge } from "../takt";
import { ESSEN_KARTEN, FORM_WISCH, HEUTE_EINGANG, HEUTE_ZUG, MIT_BLITZ, NACHT_ALARM, NACHT_UMSTUFEN, RENNEN_MARKEN } from "../cues";

const k = (f: number, a: number, b: number, e = AUS) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });

/** Ein Handy mit einer Aufnahme der App, das hereinkommt und langsam rollt. */
const HandyAufnahme: React.FC<{
  f: number; hoch: boolean; box: { x: number; y: number; w: number; h: number }; src: string; zeit: string;
  rollen: [number, number, number, number]; kippen?: number; children?: React.ReactNode; versatzX?: number; beat?: number; dauer: number;
}> = ({ f, hoch, box, src, zeit, rollen, kippen = 1, children, versatzX = 0, beat = 0, dauer }) => {
  // Hoch 440 breit: so endet das Handy ueber der Beschriftungszone von Reels und TikTok
  const breite = hoch ? 440 : 430;
  const hoehe = breite * 2.08;
  const x = box.x + (box.w - breite) / 2 + (hoch ? 0 : 20) + versatzX;
  const y = hoch ? box.y + 10 : (box.h - hoehe) / 2;
  const ein = k(f, beat + 4, beat + 22, AUS);
  const y0 = interpolate(f, [rollen[0], rollen[1]], [rollen[2], rollen[3]], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: INOUT });
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translateY(${(1 - ein) * 140}px)`, opacity: ein }}>
      <Schwebe f={f} dauer={dauer} drehY={hoch ? [10 * kippen, 3] : [-16 * kippen, -5]} drehX={[7, 2]}>
        <Handy breite={breite} zeit={zeit}>
          <Aufnahme src={src} y={y0} />
          {children}
        </Handy>
      </Schwebe>
    </div>
  );
};

/* ───────────── 15:30 ESSEN ───────────── */
const B = WISCH;
const MAHLZEITEN = [
  { zeit: "07:40", was: "Haferflocken mit Beeren, Joghurt und Nüssen", kcal: "480", quelle: "Foto" },
  { zeit: "12:35", was: "Linsen-Curry mit Reis", kcal: "720", quelle: "Foto" },
  { zeit: "15:30", was: "Banane und eine Handvoll Nüsse", kcal: "260", quelle: "Chat" },
];

export const Essen: React.FC = () => (
  <Kapitel
    beat={B}
    blitzAn={MIT_BLITZ.essen}
    textBreite={680}
    zeit={{ von: "12:10", nach: "15:30", tag: "Dienstag" }}
    titel="Weiss, was dir *heute noch fehlt.*"
    unter="Ein Foto vom Teller genügt. Der Bedarf kommt aus deinem Training."
    dauer={laenge("essen") + B}
    bild={({ hoch, box, f }) => (
      <>
        <HandyAufnahme f={f} hoch={hoch} box={box} src="screens/ernaehrung-handy.png" zeit="15:30" rollen={[B + 70, B + 110, 0, 40]} versatzX={hoch ? 170 : 190} beat={B} dauer={laenge("essen") + B} />
        {MAHLZEITEN.map((m, i) => {
          const p = k(f, ESSEN_KARTEN[i], ESSEN_KARTEN[i] + 14, SCHLAG);
          const x = hoch ? 60 : box.x - 20;
          const y = hoch ? box.y + 120 + i * 150 : 330 + i * 150;
          return (
            <div
              key={i}
              style={{
                position: "absolute", left: x, top: y, width: hoch ? 400 : 450, padding: "18px 22px", borderRadius: 16,
                background: "rgba(43,30,28,0.94)", border: `1.5px solid ${F.linie}`, fontFamily: SCHRIFT, color: F.tinte,
                transform: `translateX(${(1 - p) * -120}px) scale(${0.9 + 0.1 * p})`, opacity: Math.min(1, p * 1.6),
                boxShadow: "0 28px 50px -24px rgba(0,0,0,0.85)", zIndex: 3,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20, color: F.grau }}>
                <span>
                  {m.zeit} · <span style={{ letterSpacing: "0.08em", textTransform: "uppercase", fontSize: 16 }}>{m.quelle}</span>
                </span>
                <span style={{ color: F.tinte, fontWeight: 700, fontSize: 24 }}>{m.kcal} kcal</span>
              </div>
              <div style={{ fontSize: 24, fontWeight: 600, marginTop: 6, lineHeight: 1.2 }}>{m.was}</div>
            </div>
          );
        })}
      </>
    )}
  />
);

/* ───────────── 16:31 HEUTE ───────────── */
// Was in den Satz des Tages eingeht — nicht noch einmal die Morgenwerte
const EINGAENGE = ["Schlaf 7.7 h", "Morgenlauf ✓", "Sitzung 14:00", "27 °C", "Lauftreff 19:00"];

export const Heute: React.FC = () => (
  <Kapitel
    beat={B}
    blitzAn={MIT_BLITZ.heute}
    zeit={{ von: "15:30", nach: "16:36", tag: "Dienstag" }}
    titel="Jeden Tag *neu gerechnet.*"
    unter="Nacht, Kalender, Wetter und Training — daraus ein Satz, der stimmt."
    dauer={laenge("heute") + B}
    bild={({ hoch, box, f }) => {
      const breite = hoch ? 440 : 430;
      const hoehe = breite * 2.08;
      const px = box.x + (box.w - breite) / 2 + (hoch ? 170 : 110);
      const py = hoch ? box.y + 10 : (box.h - hoehe) / 2;
      // Ziel: die Schlagzeile oben im Handy
      const zx = px + breite * 0.42;
      const zy = py + breite * 0.42;
      return (
        <>
          <HandyAufnahme f={f} hoch={hoch} box={box} src="screens/dash-handy.png" zeit="16:36" rollen={[B + 66, B + 112, 0, 300]} versatzX={hoch ? 170 : 110} beat={B} dauer={laenge("heute") + B} />
          {EINGAENGE.map((e, i) => {
            const t0 = HEUTE_EINGANG[i];
            const auf = k(f, t0, t0 + 10, SCHLAG);
            const zug = k(f, HEUTE_ZUG + i * 2, HEUTE_ZUG + 14 + i * 2, INOUT);
            const sx = hoch ? 70 : box.x - 30;
            const sy = hoch ? box.y + 60 + i * 118 : 250 + i * 118;
            const x = sx + (zx - sx) * zug;
            const y = sy + (zy - sy) * zug;
            return (
              <div
                key={e}
                style={{
                  position: "absolute", left: x, top: y, transform: `scale(${(0.7 + 0.3 * auf) * (1 - 0.6 * zug)})`, transformOrigin: "0 50%", opacity: auf * (1 - k(f, HEUTE_ZUG + 8 + i * 2, HEUTE_ZUG + 14 + i * 2)),
                  fontFamily: SCHRIFT, fontSize: hoch ? 34 : 32, fontWeight: 700, color: F.tinte, background: F.flaeche2, border: `1.5px solid ${F.regel}`,
                  borderRadius: 999, padding: "12px 24px", whiteSpace: "nowrap", zIndex: 4, boxShadow: "0 16px 30px -14px rgba(0,0,0,0.8)",
                }}
              >
                {e}
              </div>
            );
          })}
        </>
      );
    }}
  />
);

/* ───────────── NACHT FUER NACHT ───────────── */
// Genau drei Naechte unter der Norm (60-71 ms) — so steht es auch im Etikett
export const HRV = [66, 64, 68, 63, 65, 70, 67, 62, 66, 64, 69, 65, 63, 67, 64, 66, 62, 61, 55, 53, 51];

export const Nacht: React.FC = () => (
  <Kapitel
    dach="Nacht für Nacht"
    titel="Merkt es, *bevor du es merkst.*"
    unter="Kippt deine Erholung, wird die harte Einheit zurückgestuft."
    dauer={laenge("nacht")}
    bild={({ hoch, box, f }) => {
      const cw = hoch ? 900 : 860;
      const ch = hoch ? 520 : 400;
      const cx0 = box.x + (box.w - cw) / 2 + (hoch ? 0 : 10);
      const cy0 = hoch ? box.y + 60 : 190;
      const ymin = 44, ymax = 76;
      const Y = (v: number) => ch - ((v - ymin) / (ymax - ymin)) * ch;
      const X = (i: number) => (i / (HRV.length - 1)) * cw;
      const zeichnen = k(f, 6, 54, (v) => v);
      const n = zeichnen * (HRV.length - 1);
      const alarm = k(f, NACHT_ALARM, NACHT_ALARM + 10, SCHLAG);
      const pts: string[] = [];
      for (let i = 0; i <= Math.floor(n); i++) pts.push(`${X(i)},${Y(HRV[i])}`);
      if (n < HRV.length - 1) {
        const i = Math.floor(n), t = n - i;
        pts.push(`${X(i + t)},${Y(HRV[i] + (HRV[i + 1] - HRV[i]) * t)}`);
      }
      const um = k(f, NACHT_UMSTUFEN, NACHT_UMSTUFEN + 14, INOUT);
      const kartY = cy0 + ch + (hoch ? 130 : 96);
      return (
        <>
          <div style={{ position: "absolute", left: cx0, top: cy0 - 56, fontFamily: SCHRIFT, fontSize: 22, color: F.grau, display: "flex", gap: 26, opacity: k(f, 2, 14) }}>
            <span style={{ color: F.tinte, fontWeight: 600 }}>HRV · 21 Nächte</span>
            <span>
              <span style={{ display: "inline-block", width: 22, height: 12, background: "rgba(187,169,166,0.16)", marginRight: 8, borderRadius: 2 }} />
              deine Norm
            </span>
          </div>
          <svg style={{ position: "absolute", left: cx0, top: cy0, overflow: "visible" }} width={cw} height={ch}>
            {/* Norm-Band */}
            <rect x={0} y={Y(71)} width={cw * k(f, 0, 20)} height={Y(60) - Y(71)} fill="rgba(187,169,166,0.13)" />
            <rect x={X(17.5)} y={Y(71)} width={(cw - X(17.5)) * alarm} height={Y(60) - Y(71)} fill="rgba(255,90,79,0.14)" />
            {[50, 60, 70].map((v) => (
              <g key={v}>
                <line x1={0} x2={cw} y1={Y(v)} y2={Y(v)} stroke={F.linie} strokeWidth={1} />
                <text x={-14} y={Y(v) + 7} textAnchor="end" fontFamily={SCHRIFT} fontSize={20} fill={F.blass}>{v}</text>
              </g>
            ))}
            <polyline points={pts.join(" ")} fill="none" stroke={F.tinte} strokeWidth={3.5} strokeLinejoin="round" />
            {HRV.map((v, i) => {
              if (i > n) return null;
              const tief = i >= 18;
              return <circle key={i} cx={X(i)} cy={Y(v)} r={tief ? 9 : 6} fill={tief && alarm > 0 ? F.hellrot : F.tinte} stroke={F.russ} strokeWidth={3} />;
            })}
          </svg>
          {alarm > 0 && (
            <div
              style={{
                position: "absolute", left: hoch ? cx0 : cx0 + X(18) - 300, top: cy0 + Y(51) + 28, background: F.hellrot, color: "#1c1414", fontFamily: SCHRIFT, fontWeight: 800,
                fontSize: hoch ? 30 : 26, padding: "8px 16px", borderRadius: 8, transform: `scale(${1.5 - 0.5 * alarm})`, opacity: Math.min(1, alarm * 2), whiteSpace: "nowrap",
              }}
            >
              3 Nächte unter deiner Norm
            </div>
          )}
          {/* Die harte Einheit wird zurueckgestuft */}
          <div style={{ position: "absolute", left: cx0, top: kartY, opacity: k(f, NACHT_ALARM - 6, NACHT_ALARM + 6), display: "flex", alignItems: "center", gap: 24 }}>
            <div style={{ fontFamily: SCHRIFT, fontSize: hoch ? 30 : 26, color: F.blass, width: hoch ? 110 : 90 }}>Do 08</div>
            <div style={{ position: "relative", width: hoch ? 620 : 560, height: 118 }}>
              <div style={{ position: "absolute", inset: 0, opacity: 1 - um, transform: `translateY(${-um * 20}px)` }}>
                <Planblock typ="hit" oben="18:00" titel="Intervalle 6×800 m" zeile="55 Min · Intervalle" breite={hoch ? 620 : 560} hoehe={118} s={1.4} durch={k(f, NACHT_UMSTUFEN - 10, NACHT_UMSTUFEN)} />
              </div>
              <div style={{ position: "absolute", inset: 0, opacity: um, transform: `translateY(${(1 - um) * 20}px)` }}>
                <Planblock typ="grundlage" oben="18:00" titel="Lockerer Lauf 30 Min" zeile="30 Min · Grundlage" breite={hoch ? 620 : 560} hoehe={118} s={1.4} />
              </div>
            </div>
            <div
              style={{
                fontFamily: SCHRIFT, fontSize: hoch ? 26 : 23, fontWeight: 700, color: F.hellrot, border: `2px solid ${F.hellrot}`, borderRadius: 8, padding: "6px 12px",
                opacity: k(f, NACHT_UMSTUFEN + 8, NACHT_UMSTUFEN + 16), transform: `scale(${1.3 - 0.3 * k(f, NACHT_UMSTUFEN + 8, NACHT_UMSTUFEN + 16, SCHLAG)})`,
                position: hoch ? "absolute" : "relative", left: hoch ? 0 : undefined, top: hoch ? 150 : undefined, whiteSpace: "nowrap",
              }}
            >
              zurückgestuft
            </div>
          </div>
        </>
      );
    }}
  />
);

/* ───────────── FORM ───────────── */
export const Form: React.FC = () => (
  <Kapitel
    dach="Woche für Woche"
    titel="Fitness. Ermüdung. *Form.*"
    unter="Nach Banister, aus Puls und Dauer. Jede Zahl sagt, wie sie gerechnet ist."
    dauer={laenge("form")}
    bild={({ hoch, box, f }) => {
      const bw = hoch ? 900 : 1060;
      const bh = bw * (1420 / 2880);
      const x = hoch ? (1080 - bw) / 2 : box.x - 80;
      const y = hoch ? box.y + 90 : (box.h - bh) / 2 + 30;
      const ein = k(f, 0, 18);
      const wisch = k(f, FORM_WISCH[0], FORM_WISCH[1], (v) => v);
      const kante = 118 + (bw - 150) * wisch;
      const dreh = (1 - ein) * 10;
      return (
        <div style={{ position: "absolute", left: x, top: y, perspective: 2000 }}>
          <div
            style={{
              width: bw, borderRadius: 16, overflow: "hidden", background: F.russ, border: `1.5px solid ${F.linie}`,
              boxShadow: "0 60px 110px -40px rgba(0,0,0,0.9)", transform: `rotateY(${-dreh}deg) rotateX(${dreh * 0.5}deg) translateY(${(1 - ein) * 80}px)`, opacity: ein,
            }}
          >
            <div style={{ height: 38, background: F.flaeche, display: "flex", alignItems: "center", gap: 8, padding: "0 16px", borderBottom: `1px solid ${F.linie}` }}>
              {[0, 1, 2].map((i) => <div key={i} style={{ width: 12, height: 12, borderRadius: 6, background: F.regel }} />)}
              <div style={{ marginLeft: 20, fontFamily: SCHRIFT, fontSize: 15, color: F.blass }}>Sniixx · Analyse</div>
            </div>
            <div style={{ position: "relative", width: bw, height: bh }}>
              <Img src={staticFile("screens/analytics-last.png")} style={{ position: "absolute", left: 0, top: 0, width: bw }} />
              {/* Die Kurven zeichnen sich: alles rechts der Kante ist noch verdeckt */}
              <div style={{ position: "absolute", left: kante, top: bh * 0.2, right: 0, height: bh * 0.66, background: F.russ, opacity: wisch < 1 ? 1 : 0 }} />
              <div style={{ position: "absolute", left: kante, top: bh * 0.2, height: bh * 0.62, width: 2, background: F.hellrot, opacity: wisch < 1 ? 0.8 : 0 }} />
            </div>
          </div>
          <div style={{ position: "absolute", left: hoch ? 20 : 40, top: bh + 70, display: "flex", gap: hoch ? 56 : 70, fontFamily: SCHRIFT }}>
            {[
              { n: "Fitness", v: 57.3, c: F.hellrot },
              { n: "Ermüdung", v: 62.7, c: F.tinte },
              { n: "Form", v: -5.3, c: F.blau },
            ].map((z, i) => (
              <div key={z.n} style={{ opacity: k(f, 40 + i * 6, 52 + i * 6) }}>
                <div style={{ fontSize: hoch ? 26 : 23, color: F.grau, display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 22, height: 4, background: z.c, borderRadius: 2 }} />
                  {z.n}
                </div>
                <div style={{ fontSize: hoch ? 96 : 70, fontWeight: 800, color: F.tinte, letterSpacing: "-0.03em" }}>
                  <Zaehler bis={z.v} start={40 + i * 6} dauer={30} stellen={1} />
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }}
  />
);

/* ───────────── RENNEN ───────────── */

export const Rennen: React.FC = () => (
  <Kapitel
    zeit={{ von: "00.00.", nach: "22.11.", tag: "Seeufer-Halbmarathon" }}
    titel="Bis zur *Ziellinie* geplant."
    unter="A-, B- und C-Rennen, der Taper inklusive. Die Strecke sucht der Coach beim Veranstalter."
    dauer={laenge("rennen")}
    hinten={
      <AbsoluteFill style={{ opacity: 0.55 }}>
        <Sequence layout="none">
          <Foto src="fotos/rennen.jpg" dauer={laenge("rennen")} zoom={[1.18, 1.06]} dunkel={0.8} fokus="50% 40%" />
        </Sequence>
      </AbsoluteFill>
    }
    bild={({ hoch, box, f }) => {
      const lw = hoch ? 820 : 930;
      const x0 = hoch ? 90 : box.x - 10;
      const y0 = hoch ? box.y + 420 : 620;
      const linie = k(f, 6, 30, INOUT);
      // 29.09. bis 22.11. = 54 Tage; Strahl vom 25.09. bis 25.11.
      const T = (tage: number) => ((tage + 4) / 61) * lw;
      const marken = [
        { t: 0, name: "heute", art: "heute" },
        { t: 4, name: "Turnier", sub: "03.10. · C", art: "c" },
        { t: 19, name: "Vereinslauf", sub: "18.10. · C", art: "c" },
        { t: 27, name: "Trainingslager", sub: "26.10.–01.11.", art: "lager", bis: 33 },
        { t: 54, name: "Seeufer-Halbmarathon", sub: "22.11. · A", art: "a" },
      ];
      const taper = k(f, RENNEN_MARKEN[4] - 8, RENNEN_MARKEN[4] + 6, INOUT);
      return (
        <div style={{ position: "absolute", left: x0, top: y0, fontFamily: SCHRIFT }}>
          <div style={{ position: "absolute", left: 0, top: hoch ? -400 : -380, display: "flex", alignItems: "baseline", gap: 18, opacity: k(f, 14, 26) }}>
            <span style={{ fontSize: hoch ? 190 : 190, fontWeight: 800, color: F.tinte, letterSpacing: "-0.04em", lineHeight: 1 }}>
              <Zaehler bis={54} start={14} dauer={34} />
            </span>
            <span style={{ fontSize: hoch ? 40 : 36, color: F.grau, fontWeight: 600, whiteSpace: "nowrap" }}>Tage bis zum A-Rennen</span>
          </div>
          <div style={{ position: "absolute", left: 0, top: 0, width: lw * linie, height: 3, background: F.regel }} />
          {/* Taper-Band */}
          <div style={{ position: "absolute", left: T(40), top: -16, width: (T(54) - T(40)) * taper, height: 35, background: "rgba(217,43,32,0.35)", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17, letterSpacing: "0.14em", color: F.tinte, overflow: "hidden" }}>
            {taper > 0.7 ? "TAPER" : ""}
          </div>
          {marken.map((m, i) => {
            const p = k(f, RENNEN_MARKEN[i], RENNEN_MARKEN[i] + 12, SCHLAG);
            const x = T(m.t);
            const oben = m.art === "c" || m.art === "a";
            return (
              <div key={m.name} style={{ position: "absolute", left: x, top: 0, opacity: Math.min(1, p * 2) }}>
                {m.art === "lager" && <div style={{ position: "absolute", left: 0, top: -10, width: (T(m.bis!) - x) * p, height: 22, background: F.blau, opacity: 0.7, borderRadius: 4 }} />}
                {m.art === "heute" && <div style={{ position: "absolute", left: -1.5, top: -28, width: 3, height: 58, background: F.tinte }} />}
                {m.art === "c" && <div style={{ position: "absolute", left: -9, top: -9, width: 18, height: 18, borderRadius: 9, background: F.tick }} />}
                {m.art === "a" && (
                  <div style={{ position: "absolute", left: -23 * p, top: -23 * p, width: 46 * p, height: 46 * p, borderRadius: 23, background: F.rot, color: F.weiss, fontWeight: 800, fontSize: 24 * p, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 0 0 ${10 * (1 - p)}px rgba(255,90,79,0.3)` }}>A</div>
                )}
                <div
                  style={{
                    position: "absolute", left: m.art === "a" ? undefined : -10, right: m.art === "a" ? -24 : undefined, top: oben ? (hoch ? (m.art === "a" ? -196 : -134) : -128) : 48, whiteSpace: "nowrap",
                    textAlign: m.art === "a" ? "right" : "left", transform: `translateY(${(1 - p) * (oben ? 10 : -10)}px)`,
                  }}
                >
                  <div style={{ fontSize: m.art === "a" ? (hoch ? 36 : 34) : hoch ? 30 : 28, fontWeight: m.art === "a" || m.art === "heute" ? 700 : 600, color: F.tinte }}>{m.name}</div>
                  {m.sub && <div style={{ fontSize: hoch ? 25 : 23, color: F.grau, marginTop: 2 }}>{m.sub}</div>}
                </div>
              </div>
            );
          })}
        </div>
      );
    }}
  />
);

export { Planblock };
