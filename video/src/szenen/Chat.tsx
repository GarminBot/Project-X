import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Grund } from "../bausteine/Flaeche";
import { Handy } from "../bausteine/Handy";
import { nachBlitz, Schwebe, ZeitBlitz, Zeitmarke } from "../bausteine/Kapitel";
import { WISCH } from "../bausteine/Szene";
import { Blase, Kopf, Strom, Tippt } from "../bausteine/Messenger";
import { Planblock, Ruhetag, type Typ } from "../bausteine/Plan";
import { Zeile } from "../bausteine/Text";
import { useFormat } from "../format";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { laenge } from "../takt";
import { CHAT } from "../cues";

const k = (f: number, a: number, b: number, e = AUS) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

const B = WISCH;

type Blk = { typ: Exclude<Typ, "ruhe">; oben?: string; obenFarbe?: string; titel: string; zeile?: string; unten?: string; min: number };

/**
 * Das Herzstueck: Lea schreibt, der Coach antwortet — und der Plan ordnet
 * sich um. Beide Formate zeigen die Aenderungen auf denselben Bildern
 * (cues.ts CHAT), weil sie denselben Ton haben.
 */
export const ChatSzene: React.FC = () => {
  const f = useCurrentFrame();
  const { hoch } = useFormat();
  const dauer = laenge("chat") + B;
  const aus = k(f, dauer - 8, dauer, INOUT);
  const da = nachBlitz(f, B);
  const push = 1 + 0.035 * k(f, 60, dauer, (v) => v);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Grund hell={0.8} />
      <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: hoch ? "50% 55%" : "70% 55%", opacity: da }}>
        {hoch ? <HochAnsicht f={f} /> : <QuerAnsicht f={f} dauer={dauer} />}
      </AbsoluteFill>

      {/* Titel */}
      <div style={{ position: "absolute", left: hoch ? 80 : 110, top: hoch ? 190 : 70, display: "flex", flexDirection: hoch ? "column" : "row", alignItems: hoch ? "flex-start" : "baseline", gap: hoch ? 18 : 34, opacity: (1 - aus) * da }}>
        <Zeitmarke von="07:05" nach="12:10" tag={hoch ? "Dienstag" : undefined} start={B + 4} groesse={hoch ? 60 : 64} />
        <Zeile text={hoch ? "Ändert den Plan.|*Nicht nur den Chat.*" : "Ändert den Plan. *Nicht nur den Chat.*"} start={B + 8} groesse={hoch ? 88 : 80} stagger={2.4} />
      </div>
      {!hoch && (
        <div
          style={{
            position: "absolute", left: 590, top: 880, width: 1200, fontFamily: SCHRIFT, fontSize: 34,
            color: F.grau, opacity: k(f, CHAT.satz, CHAT.satz + 12) * (1 - aus), transform: `translateY(${(1 - k(f, CHAT.satz, CHAT.satz + 14)) * 16}px)`,
          }}
        >
          Danach steht es so in der App. <span style={{ color: F.tinte }}>Nicht als Vorschlag.</span>
        </div>
      )}
      <ZeitBlitz zeit="12:10" beat={B} />
    </AbsoluteFill>
  );
};

/* ───────────── Quer: Handy links, das Band rechts ───────────── */
const QuerAnsicht: React.FC<{ f: number; dauer: number }> = ({ f, dauer }) => {
  const phoneEin = k(f, B + 4, B + 18);
  return (
    <>
      <div style={{ position: "absolute", left: 110, top: 250, opacity: phoneEin, transform: `translateY(${(1 - phoneEin) * 80}px)` }}>
        <Schwebe f={f} dauer={dauer} drehY={[12, 4]} drehX={[5, 2]} hub={6}>
          <Handy breite={380} zeit="12:10">
            <div style={{ position: "absolute", inset: 0, background: F.russ }} />
            <Kopf />
            <div style={{ position: "absolute", left: 12, right: 12, bottom: 18, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ opacity: 0.45 }}>
                <Blase von="coach" zeit="06:52" start={-20} breite={320}>
                  Guten Morgen Lea. 7.7 h Schlaf, Ruhepuls 51 — genau deine Norm, HRV 68. Die Nacht passt.
                </Blase>
              </div>
              <Blase von="du" zeit="12:10" start={CHAT.frage} breite={300}>
                Am Samstag ist ein Fussballturnier dazugekommen, 14 Uhr. Passt das mit der Radtour?
              </Blase>
              <Tippt start={CHAT.tippt[0]} ende={CHAT.tippt[1]} />
              <Blase von="coach" zeit="12:11" start={CHAT.antwort} breite={330}>
                <Strom
                  start={CHAT.antwort + 2}
                  tempo={0.7}
                  segmente={[
                    { m: "Erledigt.", bei: CHAT.antwort + 6 },
                    " Das Turnier steht am Samstag um 14 Uhr im Plan.\n\nDie Radtour liegt jetzt am Freitag, 60 statt 90 Minuten, die Kraft rutscht in die nächste Woche. Der Longrun bleibt am Sonntag, mit 80 statt 100.",
                  ]}
                />
              </Blase>
              <div style={{ height: 52, borderRadius: 26, border: `1px solid ${F.linie}`, display: "flex", alignItems: "center", padding: "0 18px", fontFamily: SCHRIFT, fontSize: 16, color: F.blass }}>
                Ruben schreiben
              </div>
            </div>
          </Handy>
        </Schwebe>
      </div>
      <Band f={f} />
    </>
  );
};

/* ───────────── Hoch: das Band von Anfang an, die Nachrichten darunter ───────────── */
const HochAnsicht: React.FC<{ f: number }> = ({ f }) => (
  <>
    <Agenda f={f} />
    <div style={{ position: "absolute", left: 60, right: 60, top: 1336, display: "flex", flexDirection: "column", gap: 14 }}>
      <GrosseBlase von="du" start={CHAT.frage}>
        Samstag ist ein Fussballturnier dazugekommen, 14 Uhr. Passt das mit der Radtour?
      </GrosseBlase>
      <Tippt start={CHAT.tippt[0]} ende={CHAT.tippt[1]} style={{ transform: "scale(1.6)", transformOrigin: "0 0", marginBottom: 24 }} />
      <GrosseBlase von="coach" start={CHAT.antwort}>
        <Strom start={CHAT.antwort + 2} tempo={0.8} segmente={[{ m: "Erledigt.", bei: CHAT.antwort + 6 }, " Radtour auf Freitag, der Longrun wird kürzer."]} />
      </GrosseBlase>
    </div>
  </>
);

export const GrosseBlase: React.FC<{ von: "du" | "coach"; start: number; children: React.ReactNode; groesse?: number }> = ({ von, start, children, groesse = 32 }) => {
  const f = useCurrentFrame();
  const p = k(f, start, start + 12);
  if (f < start) return null;
  const du = von === "du";
  return (
    <div style={{ display: "flex", justifyContent: du ? "flex-end" : "flex-start" }}>
      <div
        style={{
          maxWidth: 820, padding: "18px 24px", fontFamily: SCHRIFT, fontSize: groesse, lineHeight: 1.36, color: F.tinte,
          background: du ? F.toenung : F.flaeche2, borderRadius: du ? "28px 28px 8px 28px" : "28px 28px 28px 8px",
          transform: `translateY(${(1 - p) * 30}px) scale(${0.94 + 0.06 * p})`, transformOrigin: du ? "100% 100%" : "0 100%", opacity: p,
          boxShadow: "0 20px 40px -24px rgba(0,0,0,0.8)",
        }}
      >
        {children}
      </div>
    </div>
  );
};

/* Die Bloecke der Woche, vorher und nachher. Titel kurz, damit nichts umbricht. */
const DI_1: Blk = { typ: "grundlage", oben: "✓ gemacht", titel: "Lockerer Dauerlauf", zeile: "7.6 km", min: 45 };
const DI_2: Blk = { typ: "fix", oben: "19:00", titel: "Lauftreff", zeile: "1 Std", unten: "vereinbart", min: 60 };
const DO: Blk = { typ: "hit", oben: "18:00", titel: "Intervalle 6×800 m", zeile: "55 Min", min: 55 };
export const KRAFT: Blk = { typ: "kraft", oben: "18:30", titel: "Kraft", zeile: "40 Min", min: 40 };
export const RAD_VOR: Blk = { typ: "grundlage", oben: "09:00", titel: "Rennrad", zeile: "1 Std 30", min: 90 };
export const RAD_NACH: Blk = { typ: "grundlage", oben: "18:00", titel: "Rennrad", zeile: "1 Std", min: 60 };
export const TURNIER: Blk = { typ: "wettkampf", oben: "Wettkampf", obenFarbe: "#ffb900", titel: "Fussballturnier", zeile: "14:00 · 1 Std 30", min: 90 };
export const LONG_VOR: Blk = { typ: "grundlage", oben: "08:30", titel: "Longrun", zeile: "1 Std 40", min: 100 };
export const LONG_NACH: Blk = { typ: "grundlage", oben: "08:30", titel: "Longrun", zeile: "1 Std 20", min: 80 };

const TAGE = ["Mo 28", "Di 29", "Mi 30", "Do 01", "Fr 02", "Sa 03", "So 04"];

export const Etikett: React.FC<{ text: string; p: number; style?: React.CSSProperties; gross?: boolean }> = ({ text, p, style, gross }) =>
  p <= 0 ? null : (
    <div
      style={{
        position: "absolute", zIndex: 10, background: F.hellrot, color: "#1c1414", fontFamily: SCHRIFT, fontWeight: 800, fontSize: gross ? 32 : 26,
        padding: gross ? "8px 16px" : "5px 11px", borderRadius: 8, whiteSpace: "nowrap", transform: `scale(${1.6 - 0.6 * p})`, opacity: Math.min(1, p * 2),
        boxShadow: "0 12px 26px -10px rgba(0,0,0,0.8)", ...style,
      }}
    >
      {text}
    </div>
  );

const Kasten: React.FC<{ b: Blk; x: number; y: number; w: number; h: number; s: number; gedaempft?: number; style?: React.CSSProperties }> = ({ b, x, y, w, h, s, gedaempft, style }) => (
  <div style={{ position: "absolute", left: x, top: y, ...style }}>
    <Planblock {...b} breite={w} hoehe={h} s={s} gedaempft={gedaempft} />
  </div>
);

/** Quer: sieben Spalten wie das Band auf /plan. Waehrend der Aenderung faehrt die Kamera hinein. */
const Band: React.FC<{ f: number }> = ({ f }) => {
  const x0 = 590, y0 = 360, spalte = 184, bw = 172, s = 1.2;
  const H = (m: number) => (60 + Math.min(1, m / 100) * 80) * s;
  const ein = k(f, B + 8, B + 24);
  const X = (tag: number) => x0 + tag * spalte;
  const Y = y0 + 58;

  const pKraft = k(f, CHAT.kraftWeg, CHAT.kraftWeg + 14, INOUT);
  const pRad = k(f, CHAT.radZiehen, CHAT.radZiehen + 18, INOUT);
  const heben = Math.sin(Math.PI * pRad);
  const pTurnier = k(f, CHAT.turnier, CHAT.turnier + 10, SCHLAG);
  const pLong = k(f, CHAT.longrun, CHAT.longrun + 12, INOUT);
  const [e1, e2, e3] = CHAT.etiketten.map((b) => k(f, b, b + 9, SCHLAG));
  const zoom = 1 + 0.08 * k(f, CHAT.kraftWeg - 10, CHAT.kraftWeg + 6, INOUT) - 0.08 * k(f, CHAT.satz - 6, CHAT.satz + 10, INOUT);

  return (
    <div style={{ position: "absolute", left: 0, top: 0, opacity: ein, transform: `translateY(${(1 - ein) * 30}px) scale(${zoom})`, transformOrigin: `${X(5) + bw / 2}px ${Y + 80}px`, width: 1920, height: 1080 }}>
      <div style={{ position: "absolute", left: x0, top: y0 - 60, width: spalte * 7 - 12, display: "flex", justifyContent: "space-between", fontFamily: SCHRIFT, fontSize: 26, color: F.tinte, borderBottom: `1px solid ${F.linie}`, paddingBottom: 12 }}>
        <span>
          <b style={{ fontWeight: 600 }}>Diese Woche</b> <span style={{ color: F.blass }}>· KW 40</span>
        </span>
        <span style={{ color: F.grau }}>6 Std 30 Min · 6 Einheiten</span>
      </div>
      {TAGE.map((t, i) => (
        <div key={t} style={{ position: "absolute", left: X(i), top: y0, width: bw, whiteSpace: "nowrap", fontFamily: SCHRIFT, fontSize: 22, color: i === 1 ? F.hellrot : F.blass, fontWeight: i === 1 ? 600 : 400 }}>
          {i === 1 ? "Di 29 · heute" : t}
        </div>
      ))}
      <div style={{ position: "absolute", left: X(1) - 6, top: y0 - 8, width: bw + 12, height: H(45) + H(60) + 90, borderRadius: 12, background: "rgba(63,28,25,0.55)", boxShadow: `inset 0 0 0 1.5px rgba(255,90,79,0.36)` }} />
      <Ruhetag breite={bw} s={1.25} style={{ position: "absolute", left: X(0), top: Y + 24 }} />
      <Kasten b={DI_1} x={X(1)} y={Y} w={bw} h={H(45)} s={s} gedaempft={0.45} />
      <Kasten b={DI_2} x={X(1)} y={Y + H(45) + 10} w={bw} h={H(60)} s={s} />
      <Ruhetag breite={bw} s={1.25} style={{ position: "absolute", left: X(2), top: Y + 24 }} />
      <Kasten b={DO} x={X(3)} y={Y} w={bw} h={H(55)} s={s} />
      {/* Kraft geht in die naechste Woche */}
      <Kasten b={KRAFT} x={X(4)} y={Y + pKraft * 180} w={bw} h={H(40)} s={s} style={{ opacity: 1 - pKraft }} />
      <div style={{ position: "absolute", left: X(4) + 8, top: Y + H(40) + 190, fontFamily: SCHRIFT, fontSize: 20, color: F.grau, opacity: pKraft * (1 - k(f, CHAT.kraftWeg + 30, CHAT.kraftWeg + 40)), whiteSpace: "nowrap" }}>Kraft → nächste Woche</div>
      {/* Rad: Samstag -> Freitag, 90 -> 60 */}
      <div style={{ position: "absolute", left: mix(X(5), X(4), pRad), top: Y - heben * 26, zIndex: 5, transform: `scale(${1 + heben * 0.06}) rotate(${-heben * 2}deg)`, filter: heben > 0.05 ? `drop-shadow(0 ${24 * heben}px ${30 * heben}px rgba(0,0,0,0.6))` : undefined }}>
        <Planblock {...(pRad < 0.5 ? RAD_VOR : RAD_NACH)} breite={bw} hoehe={mix(H(90), H(60), pRad)} s={s} />
      </div>
      {/* Turnier faellt auf den Samstag */}
      {pTurnier > 0 && (
        <div style={{ position: "absolute", left: X(5), top: Y - (1 - pTurnier) * 140, opacity: Math.min(1, pTurnier * 2), transform: `scale(${1.25 - 0.25 * pTurnier})`, transformOrigin: "50% 0%" }}>
          <Planblock {...TURNIER} breite={bw} hoehe={H(90)} s={s} />
        </div>
      )}
      {/* Longrun: 100 -> 80 */}
      <div style={{ position: "absolute", left: X(6), top: Y }}>
        <Planblock {...(pLong < 0.5 ? LONG_VOR : LONG_NACH)} breite={bw} hoehe={mix(H(100), H(80), pLong)} s={s} />
      </div>
      <Etikett text="60 statt 90" p={e1} style={{ left: X(4) + 8, top: Y + H(60) + 16 }} />
      <Etikett text="neu" p={e2} style={{ left: X(5) + 8, top: Y + H(90) + 16 }} />
      <Etikett text="80 statt 100" p={e3} style={{ left: X(6) + 8, top: Y + H(80) + 16 }} />
      <div style={{ position: "absolute", left: X(3), top: Y + H(55) + 16, fontFamily: SCHRIFT, fontSize: 22, color: F.grau, opacity: k(f, CHAT.etiketten[2] + 6, CHAT.etiketten[2] + 18) }}>bleibt</div>
    </div>
  );
};

/** Hoch: die Woche als Tagesliste wie auf dem Handy, dieselben Aenderungen auf denselben Bildern. */
export const Agenda: React.FC<{ f: number }> = ({ f }) => {
  const ein = k(f, B + 8, B + 24, INOUT);
  const x0 = 80, y0 = 600, zeile = 104, lx = 215, bw = 785, bh = 88, s = 1.2;
  const Y = (i: number) => y0 + i * zeile;
  const pKraft = k(f, CHAT.kraftWeg, CHAT.kraftWeg + 14, INOUT);
  const pRad = k(f, CHAT.radZiehen, CHAT.radZiehen + 18, INOUT);
  const heben = Math.sin(Math.PI * pRad);
  const pTurnier = k(f, CHAT.turnier, CHAT.turnier + 10, SCHLAG);
  const pLong = k(f, CHAT.longrun, CHAT.longrun + 12, INOUT);
  const [e1, e2, e3] = CHAT.etiketten.map((b) => k(f, b, b + 9, SCHLAG));
  return (
    <div style={{ position: "absolute", left: 0, top: 0, opacity: ein, transform: `translateY(${(1 - ein) * 60}px)` }}>
      <div style={{ position: "absolute", left: x0, top: y0 - 66, width: 920, fontFamily: SCHRIFT, fontSize: 28, color: F.tinte, borderBottom: `1px solid ${F.linie}`, paddingBottom: 10 }}>
        <b style={{ fontWeight: 600 }}>Diese Woche</b> <span style={{ color: F.blass }}>· KW 40</span>
      </div>
      {TAGE.map((t, i) => (
        <div key={t} style={{ position: "absolute", left: x0, top: Y(i) + 28, whiteSpace: "nowrap", fontFamily: SCHRIFT, fontSize: 28, color: i === 1 ? F.hellrot : F.blass, fontWeight: i === 1 ? 700 : 400 }}>
          {i === 1 ? "Di 29" : t}
        </div>
      ))}
      <Ruhetag breite={bw} s={1.45} style={{ position: "absolute", left: lx, top: Y(0) + 32 }} />
      <Kasten b={{ ...DI_1, titel: "✓ Morgenlauf · 19:00 Lauftreff", oben: undefined, zeile: "gemacht · vereinbart" }} x={lx} y={Y(1)} w={bw} h={bh} s={s} gedaempft={0.3} />
      <Ruhetag breite={bw} s={1.45} style={{ position: "absolute", left: lx, top: Y(2) + 32 }} />
      <Kasten b={DO} x={lx} y={Y(3)} w={bw} h={bh} s={s} />
      <Kasten b={KRAFT} x={lx + pKraft * 500} y={Y(4)} w={bw} h={bh} s={s} style={{ opacity: 1 - pKraft }} />
      <div style={{ position: "absolute", left: lx - heben * 20, top: mix(Y(5), Y(4), pRad), zIndex: 5, transform: `scale(${1 + heben * 0.05})`, filter: heben > 0.05 ? `drop-shadow(0 ${24 * heben}px ${30 * heben}px rgba(0,0,0,0.6))` : undefined }}>
        <Planblock {...(pRad < 0.5 ? RAD_VOR : RAD_NACH)} breite={bw} hoehe={bh} s={s} />
      </div>
      {pTurnier > 0 && (
        <div style={{ position: "absolute", left: lx, top: Y(5) - (1 - pTurnier) * 110, opacity: Math.min(1, pTurnier * 2), transform: `scale(${1.12 - 0.12 * pTurnier})` }}>
          <Planblock {...TURNIER} breite={bw} hoehe={bh} s={s} />
        </div>
      )}
      <Kasten b={pLong < 0.5 ? LONG_VOR : LONG_NACH} x={lx} y={Y(6)} w={mix(bw, bw * 0.8, pLong)} h={bh} s={s} />
      <Etikett gross text="60 statt 90" p={e1} style={{ left: 640, top: Y(4) + 20 }} />
      <Etikett gross text="neu" p={e2} style={{ left: 640, top: Y(5) + 20 }} />
      <Etikett gross text="80 statt 100" p={e3} style={{ left: 640, top: Y(6) + 20 }} />
    </div>
  );
};
