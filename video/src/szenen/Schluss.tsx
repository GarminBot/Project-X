import React from "react";
import { AbsoluteFill, Img, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Ekg } from "../bausteine/Ekg";
import { Foto, Grund } from "../bausteine/Flaeche";
import { Zaehler, Zeile } from "../bausteine/Text";
import { Wortmarke, WORTMARKE_VERHAELTNIS } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { useFormat } from "../format";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { laenge } from "../takt";
import { FINALE, HERZ_AUFBAU, SPORT_RASTER, SPORT_SCHNITT_F, VERTRAUEN_KARTEN } from "../cues";

const k = (f: number, a: number, b: number, e = AUS) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });

/* ───────────── NEUN SPORTARTEN ───────────── */
const SPORT = [
  { name: "Laufen", src: "laufen", q: "32% 55%", h: "28% 50%" },
  { name: "Rad", src: "rad", q: "55% 50%", h: "58% 50%" },
  { name: "Mountainbike", src: "mtb", q: "45% 18%", h: "45% 30%" },
  { name: "Triathlon", src: "triathlon", q: "45% 42%", h: "40% 45%" },
  { name: "Hyrox", src: "hyrox", q: "50% 40%", h: "50% 45%" },
  { name: "Fussball", src: "fussball", q: "45% 45%", h: "42% 50%" },
  { name: "Fitness", src: "fitness", q: "55% 45%", h: "55% 50%" },
  { name: "Motocross", src: "motocross", q: "45% 45%", h: "45% 50%" },
  { name: "Langlauf", src: "langlauf", q: "50% 40%", h: "50% 45%" },
];

/**
 * Die Schalter fuer den Reel (Vorgaben = das Bild der langen Fassung):
 * `nameUnten`: Abstand des Sportnamens vom unteren Rand (der Reel braucht ihn hoeher).
 * `blitz`: "stoss" statt des hellen Schnittblitzes — das erste Bild jedes Schnitts
 * schlaegt mit 8 % Zoom ein (ein heller Schleier ueber einem Foto wirkt wie Nebel).
 * `raster`: Satzgroesse und Mitte des Satzes (der Reel haelt den rechten Rand frei),
 * `namen` laesst die Sportnamen klein auf den Kacheln stehen, `schub` (0..1, in
 * Reel-Zeit) zoomt die Fotos in ihren Kacheln langsam heran und den Satz mit.
 */
export const Sport: React.FC<{
  nameUnten?: number;
  blitz?: "hell" | "stoss";
  raster?: { groesse?: number; mitteX?: number; namen?: boolean; schub?: number };
}> = ({ nameUnten, blitz = "hell", raster: rasterOpt }) => {
  const f = useCurrentFrame();
  const { hoch, W, H } = useFormat();
  const dauer = laenge("sport");
  // Neun Schnitte zu je SPORT_SCHNITT_F Bildern, jede Sportart bekommt ihren eigenen
  const idx = Math.min(8, Math.floor(f / SPORT_SCHNITT_F));
  const lokal = f - idx * SPORT_SCHNITT_F;
  const raster = f >= SPORT_RASTER;
  const aus = k(f, dauer - 8, dauer, INOUT);
  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden" }}>
      {!raster && (
        <AbsoluteFill>
          <AbsoluteFill style={{ transform: `scale(${(1.12 - 0.07 * k(lokal, 0, SPORT_SCHNITT_F, (v) => v)) * (blitz === "stoss" ? 1 + 0.08 * Math.max(0, 1 - lokal / 5) : 1)})` }}>
            <Img src={staticFile(`fotos/${SPORT[idx].src}.jpg`)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: hoch ? SPORT[idx].h : SPORT[idx].q }} />
          </AbsoluteFill>
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(18,10,9,0.1) 35%, rgba(18,10,9,0.78) 100%)" }} />
          <div style={{ position: "absolute", left: hoch ? 70 : 120, bottom: nameUnten ?? (hoch ? 390 : 110), fontFamily: SCHRIFT, color: F.weiss }}>
            <div style={{ fontSize: hoch ? 42 : 40, fontWeight: 800, color: F.hellrot, letterSpacing: "0.08em", marginBottom: 6, textShadow: "0 2px 18px rgba(0,0,0,0.7)" }}>
              {String(idx + 1).padStart(2, "0")} / 09
            </div>
            <div style={{ fontSize: hoch ? 128 : 210, fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 0.92, transform: `translateY(${(1 - k(lokal, 0, 6, SCHLAG)) * 50}px)`, opacity: k(lokal, 0, 3) }}>
              {SPORT[idx].name}
            </div>
          </div>
          {/* Schnittblitz */}
          {blitz === "hell" && <AbsoluteFill style={{ background: F.weiss, opacity: lokal < 2 ? 0.16 * (2 - lokal) : 0 }} />}
        </AbsoluteFill>
      )}
      {raster && <Raster f={f - SPORT_RASTER} hoch={hoch} W={W} H={H} {...rasterOpt} />}
      <AbsoluteFill style={{ background: F.russTief, opacity: aus }} />
    </AbsoluteFill>
  );
};

const Raster: React.FC<{ f: number; hoch: boolean; W: number; H: number; groesse?: number; mitteX?: number; namen?: boolean; schub?: number }> = ({
  f, hoch, W, H, groesse, mitteX, namen = false, schub = 0,
}) => {
  const sp = 3, ze = 3;
  const gap = 8;
  const top = hoch ? 330 : 0;
  const hoehe = hoch ? 1080 : H;
  const cw = (W - gap * (sp - 1)) / sp;
  const chh = (hoehe - gap * (ze - 1)) / ze;
  const text = k(f, 6, 18);
  return (
    <AbsoluteFill>
      {SPORT.map((s, i) => {
        const p = k(f, i * 0.9, i * 0.9 + 8, SCHLAG);
        const x = (i % sp) * (cw + gap);
        const y = top + Math.floor(i / sp) * (chh + gap);
        return (
          <div key={s.name} style={{ position: "absolute", left: x, top: y, width: cw, height: chh, overflow: "hidden", opacity: p, transform: `scale(${0.85 + 0.15 * p})` }}>
            <Img src={staticFile(`fotos/${s.src}.jpg`)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: s.q, filter: "grayscale(0.3)", transform: schub ? `scale(${1 + 0.12 * schub})` : undefined }} />
            <div style={{ position: "absolute", inset: 0, background: "rgba(18,10,9,0.35)" }} />
            {!namen && <div style={{ position: "absolute", left: 18, bottom: 14, fontFamily: SCHRIFT, fontSize: 30, fontWeight: 700, color: F.weiss, opacity: 1 - text }}>{s.name}</div>}
          </div>
        );
      })}
      <AbsoluteFill style={{ background: `rgba(18,10,9,${0.72 * text})` }} />
      {/* Die Namen bleiben klein oben auf den Kacheln stehen, ueber der Abdunkelung */}
      {namen && SPORT.map((s, i) => (
        <div
          key={s.name}
          style={{
            position: "absolute", left: (i % sp) * (cw + gap) + 18, top: top + Math.floor(i / sp) * (chh + gap) + 14, fontFamily: SCHRIFT, fontSize: 28, fontWeight: 700,
            color: F.tinteWeich, opacity: k(f, i * 0.9, i * 0.9 + 8, SCHLAG), textShadow: "0 2px 12px rgba(0,0,0,0.8)",
          }}
        >
          {s.name}
        </div>
      ))}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingRight: mitteX === undefined ? 0 : 2 * (W / 2 - mitteX), transform: schub ? `scale(${1 + 0.03 * schub})` : undefined, transformOrigin: `${mitteX ?? W / 2}px 50%` }}>
        <Zeile text={hoch ? "9 Sportarten.|*Echte Logik für jede.*" : "9 Sportarten. *Echte Logik für jede.*"} start={6} groesse={groesse ?? (hoch ? 96 : 104)} ausrichtung="center" stagger={2} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ───────────── VERTRAUEN ───────────── */

export const Vertrauen: React.FC = () => {
  const f = useCurrentFrame();
  const { hoch } = useFormat();
  const karte = f < 40 ? 0 : f < 80 ? 1 : 2;
  const lokal = f - VERTRAUEN_KARTEN[karte];
  const aus = k(lokal, 32, 40, INOUT);
  const letzte = karte === 2;
  const ausL = letzte ? k(f, laenge("vertrauen") - 8, laenge("vertrauen"), INOUT) : aus;
  const gross = hoch ? 200 : 230;
  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden" }}>
      <Grund hell={0.5} />
      {karte === 2 && (
        <AbsoluteFill style={{ opacity: 0.4 * k(lokal, 0, 20) }}>
          <Foto src="fotos/zuerich.jpg" dauer={40} zoom={[1.1, 1.04]} dunkel={0.7} />
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ alignItems: hoch ? "flex-start" : "center", justifyContent: "center", padding: hoch ? "0 80px" : 0, opacity: 1 - ausL, transform: `scale(${1 + ausL * 0.04})`, filter: ausL > 0 ? `blur(${ausL * 8}px)` : undefined }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: hoch ? "flex-start" : "center", gap: hoch ? 30 : 26, fontFamily: SCHRIFT, textAlign: hoch ? "left" : "center" }}>
          {/* Seit dem 13.10.2026 nennt nichts nach aussen eine Anzahl Regeln (Trainingsgrundlagen intern) —
              vorher stand hier "81 Regeln.". Die 14 ist PLAN_TAGE, dieselbe Zahl wie auf der Startseite. */}
          {karte === 0 && (
            <>
              <div style={{ display: "flex", alignItems: "baseline", gap: 26 }}>
                <span style={{ fontSize: gross, fontWeight: 800, color: F.hellrot, letterSpacing: "-0.05em", lineHeight: 0.9 }}>
                  <Zaehler bis={14} start={0} dauer={20} />
                </span>
                <span style={{ fontSize: hoch ? 84 : 96, fontWeight: 800, color: F.tinte, letterSpacing: "-0.035em" }}>Tage.</span>
              </div>
              <Zeile text={hoch ? "Im Voraus geplant.|*In Code gerechnet.*" : "Im Voraus geplant. *In Code gerechnet.*"} start={8} groesse={hoch ? 56 : 62} gewicht={700} ausrichtung={hoch ? "left" : "center"} />
            </>
          )}
          {karte === 1 && (
            <>
              <Zeile text={hoch ? "Eine Zahl,|*eine Quelle.*" : "Eine Zahl, *eine Quelle.*"} start={0} groesse={hoch ? 118 : 130} ausrichtung={hoch ? "left" : "center"} />
              <Unterzeile text="App und Coach lesen dieselbe Zeile." f={lokal} hoch={hoch} />
            </>
          )}
          {karte === 2 && (
            <>
              {/* Wie die Website (content/start/daten.md): die DATENBANK steht in Zuerich. "Deine Daten bleiben
                  in Zuerich" waere falsch — fuer die Antworten gehen Trainingsdaten an ein Sprachmodell eines Drittanbieters. */}
              <Zeile text={hoch ? "Die Datenbank|steht *in Zürich.*" : "Die Datenbank steht *in Zürich.*"} start={0} groesse={hoch ? 110 : 120} ausrichtung={hoch ? "left" : "center"} breite={hoch ? 900 : 1600} />
              <Unterzeile text="Export und Löschung machst du selbst." f={lokal} hoch={hoch} />
            </>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Unterzeile: React.FC<{ text: string; f: number; hoch: boolean }> = ({ text, f, hoch }) => (
  <div style={{ fontFamily: SCHRIFT, fontSize: hoch ? 42 : 38, color: F.grau, maxWidth: hoch ? 900 : 1100, lineHeight: 1.3, opacity: k(f, 6, 14), transform: `translateY(${(1 - k(f, 6, 16)) * 14}px)` }}>
    {text}
  </div>
);

/* ───────────── FINALE ───────────── */

/**
 * `bio`: fuer den Reel — eine Adresse im Reel kann man nicht antippen. Statt
 * "sniixx.com · Ohne Karte." steht dann gross "Link in Bio" (so viele Bilder
 * nach dem Knopf) und die Adresse klein darunter. `satzGroesse`: der Satz unter
 * dem Zeichen (der Reel setzt ihn kleiner, damit er vor dem rechten Rand endet).
 */
export const Finale: React.FC<{ bio?: number; satzGroesse?: number }> = ({ bio, satzGroesse }) => {
  const f = useCurrentFrame();
  const { hoch, W, H } = useFormat();
  const E = FINALE.einschlag;
  const vor = f < E;
  // Aufbau: zwei Zeilen, die Kamera faehrt hinein, der Puls rast
  const zoom = 1 + 0.12 * k(f, 0, E, (v) => v * v);
  const kachel = hoch ? 200 : 230;
  const wmH = Math.round(kachel / 1.149);
  const luecke = Math.round(kachel * 0.34);
  const lockB = kachel + luecke + wmH * WORTMARKE_VERHAELTNIS;
  const cy = hoch ? 690 : 370;
  const e = f - E;
  const pz = k(e, 0, 16, SCHLAG);
  const shake = e >= 0 && e < 8 ? (1 - e / 8) * 14 : 0;
  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden" }}>
      {vor && (
        <AbsoluteFill>
          <Grund hell={0.5} />
          <Ekg f={f + 40} breite={W} hoehe={H} kopfX={W * 0.8} mitteY={hoch ? 1340 : 820} schlaege={HERZ_AUFBAU.map((b) => b + 40)} tempo={hoch ? 30 : 42} amp={hoch ? 150 : 140} dicke={5} />
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", transform: `scale(${zoom})` }}>
            <Zeile text={hoch ? "Ein Plan,|der *nachrechnet.*" : "Ein Plan, der *nachrechnet.*"} start={2} groesse={hoch ? 108 : 128} ausrichtung="center" stagger={6} dauer={14} />
          </AbsoluteFill>
          <AbsoluteFill style={{ background: F.russTief, opacity: k(f, E - 4, E, (v) => v) * 0.85 }} />
        </AbsoluteFill>
      )}
      {!vor && (
        <AbsoluteFill style={{ transform: `translate(${shake * Math.sin(e * 2.1)}px, ${shake * Math.cos(e * 1.7)}px)` }}>
          <Sequence from={E} layout="none">
            <Foto src="fotos/bruecke.jpg" dauer={laenge("finale") - E} zoom={[1.22, 1.06]} dunkel={0.42} fokus={hoch ? "50% 50%" : "50% 58%"} />
          </Sequence>
          <AbsoluteFill style={{ background: "radial-gradient(ellipse 70% 60% at 50% 45%, rgba(18,10,9,0.5), rgba(18,10,9,0.8))" }} />
          {/* Zeichen und Wortmarke */}
          <div style={{ position: "absolute", left: (W - lockB) / 2, top: cy - kachel / 2, transform: `scale(${1.5 - 0.5 * pz})`, transformOrigin: `${lockB / 2}px ${kachel / 2}px`, opacity: Math.min(1, pz * 1.5) }}>
            <Zeichen groesse={kachel} striche={[k(e, 0, 7, SCHLAG), k(e, 2, 9, SCHLAG)]} punkte={[k(e, 7, 14, SCHLAG), k(e, 9, 16, SCHLAG)]} />
            <div style={{ position: "absolute", left: kachel + luecke, top: (kachel - wmH) / 2 }}>
              <Wortmarke hoehe={wmH} teile={[k(e, 6, 18), k(e, 9, 21), k(e, 12, 24)]} />
            </div>
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: cy + kachel / 2 + (hoch ? 70 : 56), display: "flex", justifyContent: "center" }}>
            <Zeile text={hoch ? "Ein Trainingsplan,|der weiss, *was gestern war.*" : "Ein Trainingsplan, der weiss, *was gestern war.*"} start={E + 18} groesse={satzGroesse ?? (hoch ? 66 : 64)} gewicht={700} ausrichtung="center" stagger={2.2} />
          </div>
          <Knopf f={f - FINALE.knopf} hoch={hoch} y={cy + kachel / 2 + (hoch ? 330 : 200)} bio={bio} />
          {/* Der Herzschlag kehrt zurueck: zwei Schlaege unter dem Aufruf, dann Ruhe */}
          <Ekg f={f} breite={W} hoehe={H} kopfX={W * 0.86} mitteY={hoch ? 1530 : 985} schlaege={FINALE.herz} tempo={hoch ? 16 : 24} amp={hoch ? 60 : 52} dicke={3} deckkraft={k(f, 150, 172) * 0.85} kopf={f > 150} />
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

/** "Link in Bio" schlaegt ein, die Adresse steht klein darunter. */
const LinkInBio: React.FC<{ f: number }> = ({ f }) => {
  const p = k(f, 0, 10, SCHLAG);
  const q = k(f, 8, 20);
  if (f < 0) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
      <div style={{ fontSize: 68, fontWeight: 800, color: F.tinte, letterSpacing: "-0.03em", lineHeight: 1, transform: `scale(${1.35 - 0.35 * p})`, opacity: Math.min(1, p * 2) }}>
        Link in <span style={{ color: F.hellrot }}>Bio</span>
      </div>
      <div style={{ fontSize: 34, fontWeight: 600, color: F.grau, opacity: q }}>sniixx.com · Ohne Karte.</div>
    </div>
  );
};

const Knopf: React.FC<{ f: number; hoch: boolean; y: number; bio?: number }> = ({ f, hoch, y, bio }) => {
  const p = k(f, 0, 14, SCHLAG);
  const q = k(f, 8, 22);
  const glanz = k(f, 30, 60, INOUT);
  if (f < 0) return null;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: y, display: "flex", flexDirection: "column", alignItems: "center", gap: hoch ? 30 : 24, fontFamily: SCHRIFT }}>
      <div
        style={{
          position: "relative", overflow: "hidden", background: F.rot, color: F.weiss, fontWeight: 700, fontSize: hoch ? 50 : 48,
          padding: hoch ? "28px 58px" : "26px 60px", borderRadius: 16, transform: `scale(${0.8 + 0.2 * p})`, opacity: p, letterSpacing: "-0.01em",
          boxShadow: "0 30px 60px -24px rgba(217,43,32,0.55)",
        }}
      >
        14 Tage kostenlos testen
        <div style={{ position: "absolute", top: 0, bottom: 0, width: 120, left: `${-20 + glanz * 140}%`, background: "linear-gradient(100deg, transparent, rgba(255,255,255,0.25), transparent)", transform: "skewX(-18deg)" }} />
      </div>
      {bio === undefined ? (
        <div style={{ display: "flex", gap: 22, alignItems: "baseline", opacity: q, transform: `translateY(${(1 - q) * 12}px)` }}>
          <span style={{ fontSize: hoch ? 52 : 50, fontWeight: 800, color: F.tinte, letterSpacing: "-0.02em" }}>sniixx.com</span>
          <span style={{ fontSize: 40, color: F.tinte, fontWeight: 600 }}>Ohne Karte.</span>
        </div>
      ) : (
        <LinkInBio f={f - bio} />
      )}
    </div>
  );
};
