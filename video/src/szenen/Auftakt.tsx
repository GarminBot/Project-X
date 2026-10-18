import React from "react";
import { AbsoluteFill, interpolate, random, Sequence, useCurrentFrame } from "remotion";
import { Ekg } from "../bausteine/Ekg";
import { Foto, Grund } from "../bausteine/Flaeche";
import { Planblock, Ruhetag, blockHoehe, type Typ } from "../bausteine/Plan";
import { Dachzeile, Zeile } from "../bausteine/Text";
import { Wortmarke, WORTMARKE_VERHAELTNIS } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { useFormat } from "../format";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { laenge } from "../takt";
import { FLATLINE, HERZ_PULS, LEBEN_EREIGNISSE, PULS_ZEILEN } from "../cues";

const k = (f: number, a: number, b: number, e = AUS) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });

/* ───────────── 1  PULS (Takt 0-2) ───────────── */

export const Puls: React.FC = () => {
  const f = useCurrentFrame();
  const { hoch, W, H } = useFormat();
  const mitteY = hoch ? 1250 : 820;
  const kopfX = hoch ? 800 : 1330;
  const aus = k(f, 108, 120, INOUT);
  return (
    <AbsoluteFill style={{ background: F.russTief }}>
      <AbsoluteFill style={{ opacity: k(f, 0, 20) }}>
        <Grund hell={0.35} />
      </AbsoluteFill>
      <Ekg f={f + 24} breite={W} hoehe={H} kopfX={kopfX} mitteY={mitteY} schlaege={HERZ_PULS.map((b) => b + 24)} tempo={hoch ? 17 : 22} amp={hoch ? 170 : 150} dicke={hoch ? 4.5 : 5} deckkraft={1 - aus} />
      <div style={{ position: "absolute", left: hoch ? 80 : 160, top: hoch ? 560 : 170, transform: `translateY(${-aus * 40}px)`, opacity: 1 - aus }}>
        <Zeile text="Dein Trainingsplan" start={PULS_ZEILEN[0]} groesse={hoch ? 104 : 124} farbe={F.tinte} />
        <Zeile text="weiss nicht, wie du" start={PULS_ZEILEN[1]} groesse={hoch ? 104 : 124} farbe={F.tinte} />
        <Zeile text="*geschlafen hast.*" start={PULS_ZEILEN[2]} groesse={hoch ? 104 : 124} />
      </div>
      <div
        style={{
          position: "absolute", left: hoch ? 80 : 160, top: hoch ? 1480 : 950, fontFamily: SCHRIFT, fontSize: hoch ? 36 : 30,
          letterSpacing: "0.01em", color: F.grau, opacity: k(f, 20, 34) * (1 - aus), display: "flex", gap: 36,
        }}
      >
        <span>Nacht · 4 h 12 min</span>
        <span style={{ color: F.hellrot }}>HRV 41 ms</span>
        {!hoch && <span>Ruhepuls 58</span>}
      </div>
    </AbsoluteFill>
  );
};

/* ───────────── 2+3  LEBEN und BRUCH (Takt 2-5) ───────────── */
type Tag = { tag: string; block?: { typ: Exclude<Typ, "ruhe">; oben?: string; titel: string; zeile: string; min: number }; ereignis?: { text: string; bei: number } };
const WOCHE: Tag[] = [
  { tag: "Mo" },
  { tag: "Di", block: { typ: "hit", oben: "18:00", titel: "Intervalle", zeile: "55 Min", min: 55 }, ereignis: { text: "4 h Schlaf", bei: LEBEN_EREIGNISSE[0] } },
  { tag: "Mi", block: { typ: "grundlage", oben: "07:00", titel: "Dauerlauf", zeile: "45 Min", min: 45 }, ereignis: { text: "Sitzung 07:00", bei: LEBEN_EREIGNISSE[1] } },
  { tag: "Do", block: { typ: "schwelle", oben: "18:00", titel: "Tempolauf", zeile: "55 Min", min: 55 }, ereignis: { text: "Halsweh", bei: LEBEN_EREIGNISSE[2] } },
  { tag: "Fr", block: { typ: "kraft", oben: "18:30", titel: "Kraft", zeile: "40 Min", min: 40 } },
  { tag: "Sa", block: { typ: "grundlage", oben: "08:30", titel: "Longrun", zeile: "1 Std 40", min: 100 }, ereignis: { text: "Turnier 14:00", bei: LEBEN_EREIGNISSE[3] } },
  { tag: "So", block: { typ: "grundlage", oben: "09:00", titel: "Rennrad", zeile: "1 Std 30", min: 90 }, ereignis: { text: "Regen", bei: LEBEN_EREIGNISSE[4] } },
];

/** `mitSatz`: der Satz zum Bruch (der Reel schneidet ohne ihn direkt in den Drop). */
export const LebenBruch: React.FC<{ mitSatz?: boolean }> = ({ mitSatz = true }) => {
  const f = useCurrentFrame();
  const { hoch } = useFormat();
  const BRUCH = laenge("leben"); // 120: ab hier faellt alles
  // Kamera: langsamer Schub hinein, mit jedem Ereignis ein Ruck
  const ruck = WOCHE.reduce((a, t) => {
    if (!t.ereignis) return a;
    const d = f - t.ereignis.bei;
    return d >= 0 && d < 8 ? a + (1 - d / 8) * 1 : a;
  }, 0);
  const shakeX = (random(`sx${f}`) - 0.5) * 14 * ruck;
  const shakeY = (random(`sy${f}`) - 0.5) * 10 * ruck;
  const push = 1 + 0.05 * k(f, 0, BRUCH, (x) => x);
  const fall = f - BRUCH;
  const fotoAn = k(f, BRUCH + 14, BRUCH + 22);
  const schwarz = k(f, FLATLINE, FLATLINE + 4, (x) => x);

  const s = hoch ? 1.55 : 1.62;
  const spalte = hoch ? 0 : 244;
  const x0 = hoch ? 80 : 108;
  const y0 = hoch ? 380 : 470;

  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden" }}>
      <Grund hell={0.4} />
      {/* Foto: das Leben rast vorbei (ab dem Bruch) */}
      <AbsoluteFill style={{ opacity: fotoAn * (1 - schwarz) }}>
        <Sequence from={BRUCH + 12} layout="none">
          <Foto src="fotos/zug.jpg" dauer={60} zoom={[1.16, 1.04]} dunkel={0.86} fokus={hoch ? "46% 50%" : "50% 42%"} verschiebung={[-2, 0]} />
        </Sequence>
      </AbsoluteFill>

      <AbsoluteFill style={{ transform: `translate(${shakeX}px, ${shakeY}px) scale(${push})`, transformOrigin: "50% 45%", opacity: 1 - schwarz }}>
        <div style={{ position: "absolute", left: x0, top: hoch ? 250 : 330, opacity: 1 - k(f, BRUCH, BRUCH + 8) }}>
          <Dachzeile text="Dein Plan · Woche 6 von 12" start={2} groesse={hoch ? 30 : 26} />
        </div>
        {WOCHE.map((t, i) => {
          const auf = k(f, i * 2, i * 2 + 14);
          // Fallen: Schwerkraft mit Drehung, je Tag leicht versetzt
          const tf = Math.max(0, fall + 1 - (hoch ? i * 1.2 : random(`fv${i}`) * 5));
          const fy = tf > 0 ? 1.5 * tf * tf * (hoch ? 1.3 : 1) : 0;
          const rot = tf > 0 ? (random(`fr${i}`) - 0.5) * tf * 2.4 : 0;
          const fx = tf > 0 ? (random(`fx${i}`) - 0.5) * tf * 6 : 0;
          const e = t.ereignis;
          const pe = e ? k(f, e.bei, e.bei + 9, SCHLAG) : 0;
          const px = e ? k(f, e.bei + 2, e.bei + 12) : 0;
          const bh = t.block ? blockHoehe(t.block.min, 100) * s : 0;
          const bw = hoch ? 740 : 228;
          const pos: React.CSSProperties = hoch
            ? { left: x0, top: y0 + i * 176 }
            : { left: x0 + i * spalte, top: y0 };
          return (
            <div
              key={t.tag}
              style={{
                position: "absolute", ...pos, opacity: auf * (1 - k(f, BRUCH + 6, BRUCH + 18)), display: "flex", flexDirection: hoch ? "row" : "column",
                gap: hoch ? 26 : 16, alignItems: hoch ? "center" : "stretch",
                transform: `translate(${fx}px, ${(1 - auf) * 30 + fy}px) rotate(${rot}deg)`,
              }}
            >
              <div style={{ fontFamily: SCHRIFT, fontSize: hoch ? 30 : 27, color: F.blass, width: hoch ? 120 : undefined, paddingBottom: hoch ? 0 : 8, borderBottom: hoch ? undefined : `1.5px solid ${F.linie}` }}>
                {t.tag}
              </div>
              <div style={{ position: "relative" }}>
                {t.block ? (
                  <Planblock
                    typ={t.block.typ} oben={t.block.oben} titel={t.block.titel} zeile={t.block.zeile}
                    breite={bw} hoehe={hoch ? 150 : bh} s={s} durch={px} gedaempft={px}
                  />
                ) : (
                  <Ruhetag breite={bw} s={s} style={{ height: hoch ? 150 : 60 }} />
                )}
                {e && pe > 0 && (
                  <div
                    style={{
                      position: "absolute", left: hoch ? undefined : "50%", right: hoch ? 30 : undefined, top: hoch ? 44 : "46%", background: F.hellrot, color: "#1c1414", translate: hoch ? undefined : "-50% -50%",
                      fontFamily: SCHRIFT, fontWeight: 800, fontSize: hoch ? 34 : 32, padding: hoch ? "8px 16px" : "8px 15px", borderRadius: 8,
                      transform: `scale(${1.9 - 0.9 * pe}) rotate(${-5 + (i % 2) * 8}deg)`, opacity: Math.min(1, pe * 2), whiteSpace: "nowrap",
                      boxShadow: "0 12px 30px -8px rgba(0,0,0,0.7)", letterSpacing: "-0.01em",
                    }}
                  >
                    {e.text}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </AbsoluteFill>

      {/* Der Satz zum Bruch */}
      {mitSatz && (
        <div style={{ position: "absolute", left: hoch ? 80 : 160, top: hoch ? 1180 : 330, opacity: 1 - schwarz }}>
          {/* Hochformat 96 statt 112: bei 112 lief "dazwischenkommt." rechts aus dem Bild (Pruefung 18.10.2026). */}
          <Zeile text="Ein Plan hält," start={BRUCH + 2} groesse={hoch ? 96 : 136} />
          <Zeile text="bis das Leben" start={BRUCH + 12} groesse={hoch ? 96 : 136} />
          <Zeile text="*dazwischenkommt.*" start={BRUCH + 22} groesse={hoch ? 96 : 136} />
        </div>
      )}
      {/* Nulllinie: der alte Plan steht still */}
      <AbsoluteFill style={{ opacity: schwarz * (1 - k(f, FLATLINE + 10, FLATLINE + 14, (x) => x)) }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: hoch ? 1180 : 690, height: hoch ? 4 : 5, background: F.hellrot, transform: `scaleX(${k(f, FLATLINE, FLATLINE + 6)})` }} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ───────────── 4  DROP: das Zeichen (Takt 5-7) ───────────── */
/** `satzGroesse`: der Satz unter dem Zeichen (der Reel setzt ihn groesser — dort steht er auf einem Drittel des Bildes allein). */
export const Drop: React.FC<{ satzGroesse?: number }> = ({ satzGroesse }) => {
  const f = useCurrentFrame();
  const { hoch, W, H } = useFormat();
  const kachel = hoch ? 170 : 200;
  const wmH = Math.round(kachel / 1.149);
  const luecke = Math.round(kachel * 0.34);
  const lockB = kachel + luecke + wmH * WORTMARKE_VERHAELTNIS;
  const cx = W / 2;
  const cy = hoch ? H * 0.42 : H * 0.44;

  // Einschlag: die Kachel fuellt das Bild und zieht sich auf ihre Groesse zusammen
  const z = k(f, 0, 18, SCHLAG);
  const riesig = Math.max(W, H) * 3.6;
  const groesse = riesig + (kachel - riesig) * z;
  // danach gleitet sie nach links, die Wortmarke erscheint rechts
  const seit = k(f, 16, 34, INOUT);
  const kx = cx - groesse / 2 + seit * (-(lockB / 2) + kachel / 2);
  const ky = cy - groesse / 2;
  const shake = f < 10 ? (1 - f / 10) * 18 : 0;
  const sx = (random(`dx${f}`) - 0.5) * shake;
  const sy = (random(`dy${f}`) - 0.5) * shake;
  const aus = k(f, laenge("drop") - 10, laenge("drop"), INOUT);
  const ring = k(f, 2, 30, AUS);

  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden" }}>
      <Grund hell={0.6} />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px) scale(${1 + aus * 0.08})`, opacity: 1 - aus, filter: aus > 0 ? `blur(${aus * 10}px)` : undefined }}>
        {/* Druckwelle */}
        <div
          style={{
            position: "absolute", left: cx - 900 * ring, top: cy - 900 * ring, width: 1800 * ring, height: 1800 * ring,
            borderRadius: "50%", border: `${3 + (1 - ring) * 10}px solid ${F.hellrot}`, opacity: (1 - ring) * 0.55,
          }}
        />
        <div style={{ position: "absolute", left: kx, top: ky }}>
          <Zeichen groesse={groesse} striche={[k(f, 0, 6, SCHLAG), k(f, 2, 8, SCHLAG)]} punkte={[k(f, 12, 20, SCHLAG), k(f, 15, 23, SCHLAG)]} />
        </div>
        <div style={{ position: "absolute", left: cx - lockB / 2 + kachel + luecke, top: cy - wmH / 2, opacity: k(f, 20, 26) }}>
          <Wortmarke hoehe={wmH} teile={[k(f, 20, 34), k(f, 24, 38), k(f, 28, 42)]} />
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, top: cy + kachel / 2 + (hoch ? 110 : 90), display: "flex", justifyContent: "center" }}>
          <Zeile
            text={hoch ? "Ein Trainingsplan,|der weiss,|*was gestern war.*" : "Ein Trainingsplan, der weiss, *was gestern war.*"}
            start={40} groesse={satzGroesse ?? (hoch ? 70 : 64)} gewicht={700} farbe={F.tinte} ausrichtung="center" stagger={2.6}
          />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
