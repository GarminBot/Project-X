import React from "react";
import { Img, interpolate, random, staticFile, useCurrentFrame } from "remotion";
import { Handy, STATUS_H } from "../bausteine/Handy";
import { Kapitel, Schwebe } from "../bausteine/Kapitel";
import { Blase, Kopf, Strom } from "../bausteine/Messenger";
import { Planblock } from "../bausteine/Plan";
import { WISCH } from "../bausteine/Szene";
import { Uhr } from "../bausteine/Uhr";
import { Zeichen } from "../bausteine/Zeichen";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { laenge } from "../takt";
import { ANKUNFT_VERBINDEN, MIT_BLITZ, MORGEN_MARKEN, MORGEN_MITTEILUNG, MORGEN_WECHSEL, UHR_ANKUNFT, UHR_FLUG } from "../cues";

const k = (f: number, a: number, b: number, e = AUS) => interpolate(f, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });

/* ───────────── VERBINDEN ───────────── */
// Wie die Website (site/content/start/geraete.md): sechs in Betrieb, drei vorbereitet (gestrichelt).
const QUELLEN = ["Garmin", "Strava", "Apple Health", "Kalender", "Telegram", "Intervals.icu", "WHOOP", "Oura", "Polar"];
const VORBEREITET = 6;

/** `unter`: die Unterzeile (der Reel nimmt die kurze — fuer elf Woerter steht die Szene dort zu kurz). */
export const Verbinden: React.FC<{ unter?: string }> = ({ unter = "Uhr, Strava, Kalender, Telegram. Der erste Abgleich holt die letzten Wochen." }) => {
  const dauer = laenge("verbinden");
  return (
    <Kapitel
      dach="Einmal verbinden"
      titel="Verbindet, was|du *schon trägst.*"
      titelGroesse={[90, 92]}
      unter={unter}
      dauer={dauer}
      bild={({ hoch, box, f }) => {
        const cx = box.x + box.w / 2 + (hoch ? 0 : -10);
        const cy = box.y + box.h / 2 + (hoch ? -40 : 0);
        const rx = hoch ? 320 : 360;
        const ry = hoch ? 360 : 380;
        const dreh = f * 0.004;
        const puls = QUELLEN.reduce((a, _, i) => {
          const d = f - (ANKUNFT_VERBINDEN[i] + 16);
          return d >= 0 && d < 10 ? Math.max(a, 1 - d / 10) : a;
        }, 0);
        const pos = (i: number) => {
          const a = (i / QUELLEN.length) * Math.PI * 2 + dreh - Math.PI / 2;
          const r = i % 2 ? 0.74 : 1;
          return { x: cx + Math.cos(a) * rx * r, y: cy + Math.sin(a) * ry * r };
        };
        return (
          <>
            <svg style={{ position: "absolute", left: 0, top: 0 }} width={box.x + box.w} height={box.y + box.h}>
              {QUELLEN.map((q, i) => {
                const { x, y } = pos(i);
                const p = k(f, ANKUNFT_VERBINDEN[i] + 6, ANKUNFT_VERBINDEN[i] + 18);
                const zyk = ((f - ANKUNFT_VERBINDEN[i] - 10 + i * 7 + 340) % 30) / 30;
                const sichtbar = f > ANKUNFT_VERBINDEN[i] + 10;
                return (
                  <g key={q} opacity={p}>
                    <line x1={x} y1={y} x2={cx} y2={cy} stroke={F.regel} strokeWidth={1.8} strokeDasharray="2 8" />
                    {sichtbar && <circle cx={x + (cx - x) * zyk} cy={y + (cy - y) * zyk} r={6} fill={F.hellrot} opacity={Math.sin(zyk * Math.PI)} />}
                  </g>
                );
              })}
            </svg>
            {QUELLEN.map((q, i) => {
              const z = pos(i);
              const p = k(f, ANKUNFT_VERBINDEN[i], ANKUNFT_VERBINDEN[i] + 16, SCHLAG);
              const va = random(`va${i}`) * Math.PI * 2;
              const x = z.x + Math.cos(va) * 1000 * (1 - p);
              const y = z.y + Math.sin(va) * 800 * (1 - p);
              const wichtig = i < VORBEREITET;
              return (
                <div
                  key={q}
                  style={{
                    position: "absolute", left: x, top: y, transform: `translate(-50%,-50%) scale(${0.7 + 0.3 * p})`, opacity: Math.min(1, p * 2),
                    fontFamily: SCHRIFT, fontSize: hoch ? (wichtig ? 36 : 30) : wichtig ? 35 : 29, fontWeight: wichtig ? 700 : 600,
                    color: wichtig ? F.tinte : F.blass, background: wichtig ? F.flaeche2 : "rgba(26,15,14,0.9)", border: wichtig ? `1.5px solid ${F.regel}` : `2px dashed ${F.regel}`,
                    padding: "13px 24px", borderRadius: 999, whiteSpace: "nowrap", boxShadow: "0 18px 40px -16px rgba(0,0,0,0.8)",
                    filter: p < 0.6 ? `blur(${(0.6 - p) * 14}px)` : undefined,
                  }}
                >
                  {q}
                </div>
              );
            })}
            <div style={{ position: "absolute", left: cx - 95, top: cy - 95, transform: `scale(${(0.6 + 0.4 * k(f, 0, 14, SCHLAG)) * (1 + puls * 0.05)})` }}>
              <div style={{ position: "absolute", inset: -44 * puls, borderRadius: 70, border: `2px solid ${F.hellrot}`, opacity: puls * 0.5 }} />
              <Zeichen groesse={190} />
            </div>
            <div style={{ position: "absolute", left: cx, top: cy + ry + (hoch ? 60 : 50), transform: "translateX(-50%)", fontFamily: SCHRIFT, fontSize: hoch ? 26 : 22, color: F.blass, opacity: k(f, ANKUNFT_VERBINDEN[8] + 10, ANKUNFT_VERBINDEN[8] + 22), display: "flex", alignItems: "center", gap: 10, whiteSpace: "nowrap" }}>
              <span style={{ width: 26, height: 0, borderTop: `2px dashed ${F.regel}` }} /> vorbereitet
            </div>
          </>
        );
      }}
    />
  );
};

/* ───────────── 06:52 MORGEN ───────────── */
const B = WISCH; // der Schlag liegt WISCH Bilder nach dem Szenenanfang

export const Morgen: React.FC = () => {
  const dauer = laenge("morgen") + B;
  return (
    <Kapitel
      beat={B}
      blitzAn={MIT_BLITZ.morgen}
      zeit={{ von: "00:00", nach: "06:52", tag: "Dienstag" }}
      titel="Meldet sich, wenn du *aufwachst.*"
      unter="Erst, wenn die Uhr deine Nacht ausgewertet hat."
      dauer={dauer}
      bild={({ hoch, box, f }) => {
        const breite = hoch ? 440 : 440;
        const hoehe = breite * 2.08;
        const x = box.x + (box.w - breite) / 2 + (hoch ? 0 : 10);
        const y = hoch ? box.y + 20 : (box.h - hoehe) / 2;
        const ein = k(f, B, B + 18, AUS);
        const wechsel = k(f, MORGEN_WECHSEL, MORGEN_WECHSEL + 12, INOUT);
        return (
          <div style={{ position: "absolute", left: x, top: y, transform: `translateY(${(1 - ein) * 140}px)`, opacity: ein }}>
            <Schwebe f={f} dauer={dauer} drehY={hoch ? [10, 3] : [-16, -5]} drehX={[7, 2]}>
              <Handy breite={breite} zeit="06:52">
                {/* Sperrbildschirm */}
                <div style={{ position: "absolute", inset: 0, opacity: 1 - wechsel, transform: `scale(${1 + wechsel * 0.1})` }}>
                  <Img src={staticFile("fotos/nebel.jpg")} style={{ position: "absolute", width: "100%", height: "100%", objectFit: "cover", objectPosition: "38% 50%", transform: `scale(${1.14 - 0.06 * k(f, 0, 70, (v) => v)})` }} />
                  <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(20,12,10,0.2), rgba(20,12,10,0.62))" }} />
                  <div style={{ position: "absolute", top: 112, width: "100%", textAlign: "center", fontFamily: SCHRIFT, color: "rgba(255,255,255,0.93)" }}>
                    <div style={{ fontSize: 19, fontWeight: 600 }}>Dienstag, 29. September</div>
                    <div style={{ fontSize: 100, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.05 }}>6:52</div>
                  </div>
                  <Mitteilung f={f} start={MORGEN_MITTEILUNG} />
                </div>
                {/* Chat: waechst von unten, darueber das Gespraech vom Sonntag */}
                <div style={{ position: "absolute", inset: 0, background: F.russ, opacity: wechsel, transform: `scale(${0.94 + 0.06 * wechsel})` }}>
                  <Kopf />
                  <div style={{ position: "absolute", left: 12, right: 12, bottom: 84, display: "flex", flexDirection: "column", gap: 9 }}>
                    <div style={{ opacity: 0.5, display: "flex", flexDirection: "column", gap: 9 }}>
                      <div style={{ textAlign: "center", fontFamily: SCHRIFT, fontSize: 12, color: F.blass }}>Sonntag</div>
                      <Blase von="du" zeit="11:20" start={-99} breite={290}>Longrun ist durch, 16.2 km. Fühlte sich leicht an.</Blase>
                      <Blase von="coach" zeit="11:21" start={-99} breite={320}>Sauber: 16.2 km in 89 Minuten, ruhig in Zone 2. Leicht ist das richtige Wort dafür.</Blase>
                      <div style={{ textAlign: "center", fontFamily: SCHRIFT, fontSize: 12, color: F.blass, marginTop: 4 }}>Heute</div>
                    </div>
                    <Blase von="coach" zeit="06:52" start={MORGEN_WECHSEL + 4} breite={330}>
                      <Strom
                        start={MORGEN_WECHSEL + 6}
                        tempo={0.8}
                        segmente={[
                          "Guten Morgen Lea. ",
                          { m: "7.7 h Schlaf", bei: MORGEN_MARKEN[0] },
                          ", ",
                          { m: "Ruhepuls 51", bei: MORGEN_MARKEN[1] },
                          " — genau deine Norm, ",
                          { m: "HRV 68", bei: MORGEN_MARKEN[2] },
                          ". Die Nacht passt.\n\nHeute der lockere Dauerlauf am Morgen, abends der Lauftreff um 19:00. Dazwischen die Sitzung um 14 Uhr: iss davor richtig.\n\nEs wird 27 Grad — trink über den Tag verteilt.",
                        ]}
                      />
                    </Blase>
                  </div>
                  <div style={{ position: "absolute", left: 12, right: 12, bottom: 22, height: 48, borderRadius: 24, border: `1px solid ${F.linie}`, display: "flex", alignItems: "center", padding: "0 18px", fontFamily: SCHRIFT, fontSize: 16, color: F.blass }}>
                    Ruben schreiben
                  </div>
                </div>
              </Handy>
            </Schwebe>
          </div>
        );
      }}
    />
  );
};

const Mitteilung: React.FC<{ f: number; start: number }> = ({ f, start }) => {
  const p = k(f, start, start + 14, SCHLAG);
  if (f < start) return null;
  return (
    <div
      style={{
        position: "absolute", left: 12, right: 12, top: 318, padding: "14px 15px", borderRadius: 22,
        background: "rgba(38,28,26,0.74)", backdropFilter: "blur(18px)", WebkitBackdropFilter: "blur(18px)",
        fontFamily: SCHRIFT, color: F.tinte, transform: `translateY(${(1 - p) * -60}px) scale(${0.9 + 0.1 * p})`, opacity: p,
        boxShadow: "0 20px 40px -20px rgba(0,0,0,0.6)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
        <Zeichen groesse={30} radius={24} />
        <div style={{ fontSize: 14.5, fontWeight: 700, flex: 1 }}>Ruben · dein Coach</div>
        <div style={{ fontSize: 13, color: F.grau }}>jetzt</div>
      </div>
      <div style={{ fontSize: 15, lineHeight: 1.38 }}>Guten Morgen Lea. 7.7 h Schlaf, Ruhepuls 51 — genau deine Norm, HRV 68. Die Nacht passt.</div>
    </div>
  );
};

/* ───────────── 07:05 UHR ───────────── */

export const UhrSzene: React.FC = () => {
  const dauer = laenge("uhr") + B;
  return (
    <Kapitel
      beat={B}
      blitzAn={MIT_BLITZ.uhr}
      zeit={{ von: "06:52", nach: "07:05", tag: "Dienstag" }}
      titel="Die Einheit ist *schon auf der Uhr.*"
      unter="Mit Zielpuls und Dauer. Auf Garmin, über Intervals.icu oder als Datei."
      dauer={dauer}
      bild={({ hoch, box, f }) => {
        const d = hoch ? 620 : 580;
        const cx = box.x + box.w / 2 + (hoch ? 0 : 20);
        const cy = box.y + box.h / 2 + (hoch ? -30 : 0);
        const ein = k(f, B + 4, B + 22, AUS);
        const flug = k(f, UHR_FLUG, UHR_ANKUNFT, INOUT);
        const kx = (hoch ? -300 : -620) * (1 - flug);
        const ky = (hoch ? -520 : -40) * (1 - flug);
        const ks = 1 - 0.78 * flug;
        const ring = k(f, UHR_ANKUNFT - 2, UHR_ANKUNFT + 16, INOUT);
        const an = k(f, UHR_ANKUNFT + 4, UHR_ANKUNFT + 14);
        return (
          <>
            <div style={{ position: "absolute", left: cx - d / 2, top: cy - d / 2, transform: `scale(${0.88 + 0.12 * ein})`, opacity: ein }}>
              <Schwebe f={f} dauer={dauer} drehY={hoch ? [12, 4] : [-18, -6]} drehX={[14, 6]} hub={8}>
                <Uhr d={d} ring={ring < 1 ? ring : 0}>
                  <Lauf f={f} an={an} />
                </Uhr>
              </Schwebe>
            </div>
            {flug < 1 && f >= B + 4 && (
              <div style={{ position: "absolute", left: cx - 170 + kx, top: cy - 80 + ky, transform: `scale(${ks}) rotate(${(1 - flug) * -6}deg)`, opacity: k(f, B + 4, B + 10) * (1 - k(f, UHR_ANKUNFT - 6, UHR_ANKUNFT)) }}>
                <Planblock typ="grundlage" oben="07:00 · heute" titel="Lockerer Dauerlauf" zeile="45 Min · Zone 2 · unter 145" breite={340} hoehe={160} s={1.55} />
              </div>
            )}
          </>
        );
      }}
    />
  );
};

const Lauf: React.FC<{ f: number; an: number }> = ({ f, an }) => {
  // Um 07:05 laeuft die Einheit seit Sekunden, nicht seit zwoelf Minuten
  const sek = Math.floor(Math.max(0, f - UHR_ANKUNFT) * 1.9) + 8;
  const mm = String(Math.floor(sek / 60)).padStart(2, "0");
  const ss = String(sek % 60).padStart(2, "0");
  const schlag = ((f - B) % 15 + 15) % 15 / 15;
  const herz = 1 + 0.18 * Math.max(0, 1 - schlag * 4);
  const puls = 136 + Math.round(Math.sin(f * 0.07) * 1.6);
  return (
    <div style={{ position: "absolute", inset: 0, opacity: an }}>
      <svg width="400" height="400" style={{ position: "absolute", inset: 0 }}>
        {[0, 1, 2, 3, 4].map((i) => {
          // Unten am Rand, von links (Zone 1) nach rechts (Zone 5)
          const g0 = ((150 - i * 24) * Math.PI) / 180;
          const g1 = ((150 - i * 24 - 20) * Math.PI) / 180;
          const r = 178;
          const x0 = 200 + Math.cos(g0) * r, y0 = 200 + Math.sin(g0) * r;
          const x1 = 200 + Math.cos(g1) * r, y1 = 200 + Math.sin(g1) * r;
          const aktiv = i === 1;
          return <path key={i} d={`M${x0} ${y0} A${r} ${r} 0 0 0 ${x1} ${y1}`} stroke={aktiv ? F.hellrot : "#5a2a26"} strokeWidth={aktiv ? 16 : 10} fill="none" strokeLinecap="round" opacity={aktiv ? 1 : 0.7} />;
        })}
      </svg>
      <div style={{ position: "absolute", top: 70, width: "100%", textAlign: "center", fontSize: 22, fontWeight: 700, letterSpacing: "0.14em", color: F.hellrot }}>DAUERLAUF</div>
      <div style={{ position: "absolute", top: 104, width: "100%", display: "flex", justifyContent: "center", alignItems: "center", gap: 12 }}>
        <svg width="40" height="36" viewBox="0 0 24 22" style={{ transform: `scale(${herz})` }}>
          <path d="M12 21s-8.5-5.3-10.6-10.1C-0.3 6.6 2.5 1.5 7 1.5c2.2 0 3.8 1.2 5 2.9 1.2-1.7 2.8-2.9 5-2.9 4.5 0 7.3 5.1 5.6 9.4C20.5 15.7 12 21 12 21z" fill={F.hellrot} />
        </svg>
        <div style={{ fontSize: 120, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1 }}>{puls}</div>
      </div>
      <div style={{ position: "absolute", top: 236, width: "100%", textAlign: "center", fontSize: 24, color: "#cbbab7", fontWeight: 600 }}>Ziel unter 145 · Zone 2</div>
      <div style={{ position: "absolute", top: 276, width: "100%", textAlign: "center", fontSize: 40, fontWeight: 700 }}>
        {mm}:{ss}
      </div>
    </div>
  );
};
