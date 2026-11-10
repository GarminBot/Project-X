import React from "react";
import { AbsoluteFill, Easing, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Wortmarke } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { AUFNAHMEN, CHIPS, ENDE, FAZIT, FPS, HAKEN, QUELLE, seite, SPRUECHE, T, TAGE, UHRZEITEN, type Chip } from "./daten";
import { Abtaster, BREITE, Buehne, drift, Fenster, Flecken, Fortschritt, Geisterzeit, GutChip, k, Kapitel, Klein, Kopf, Lichtzug, LINKS, Marken, misch, mischAus, Raffer, Spruch, WertChip, zerlege, type Lage } from "./teile";

/**
 * Reel «Selbstversuch: Ich liess einen Chatbot meinen Plan bauen» (SELBSTVERSUCH.md).
 * Drei Tage, echte Aufnahmen; was im Bild steht, kommt aus daten.ts.
 * Gerendert wird stumm; den Ton legt werkzeug/selbstversuch.mjs darunter.
 */

const klemm = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
/** Oberkante der Fenster (unter Spruch und Chips). */
const OBEN = 600;
const OBEN_TG = 676;
const S = BREITE / QUELLE.b;
/** Die Rampe des Zeitraffers: ruhig los, schnell durch, ruhig an. */
const RAMPE = Easing.bezier(0.5, 0, 0.25, 1);

/** Ein Fenster kommt: kippt aus der Tiefe hoch. */
const rein = (f: number, ab: number, dauer = 16): Lage => {
  const p = k(f, ab, ab + dauer);
  return { rx: (1 - p) * 26, dy: (1 - p) * 110, skala: 0.9 + 0.1 * p, o: Math.min(1, p * 1.6), unscharf: (1 - p) * 10 };
};
/** Ein Fenster geht nach oben weg (die naechste Antwort kommt von unten). */
const rauf = (f: number, ab: number, dauer = 10): Lage => {
  const p = k(f, ab, ab + dauer, INOUT);
  return { rx: -p * 16, dy: -p * 90, skala: 1 - 0.05 * p, o: 1 - p, unscharf: p * 8 };
};
const plus = (...l: Lage[]): Lage => ({
  rx: l.reduce((a, x) => a + (x.rx ?? 0), 0), ry: l.reduce((a, x) => a + (x.ry ?? 0), 0), rz: l.reduce((a, x) => a + (x.rz ?? 0), 0),
  dx: l.reduce((a, x) => a + (x.dx ?? 0), 0), dy: l.reduce((a, x) => a + (x.dy ?? 0), 0),
  skala: l.reduce((a, x) => a * (x.skala ?? 1), 1), o: l.reduce((a, x) => a * (x.o ?? 1), 1), unscharf: l.reduce((a, x) => a + (x.unscharf ?? 0), 0),
});

// ── Haken ────────────────────────────────────────────────
const Haken: React.FC<{ f: number }> = ({ f }) => {
  const A = AUFNAHMEN.a1;
  const p = k(f, 0, 80, (t) => t);
  const d = drift(f, 1, 0.8);
  return (
    <>
      <Fenster
        id="haken" datei={A.datei} bild={12 + f} aus={{ x: 0, y: 305, b: 1180, h: 1500 }} links={160} oben={770} breite={780}
        lage={{ rx: 17 - 6 * p + d.rx, ry: -15 + 5 * p + d.ry, rz: 4 - 1.2 * p, skala: 1 + 0.05 * p, dx: d.dx, dy: d.dy - 30 * p }}
      />
      {/* Grund unter der Schrift, damit sie auch ueber dem Fenster traegt */}
      <AbsoluteFill style={{ background: "linear-gradient(to bottom, rgba(26,15,14,0.96) 0px, rgba(26,15,14,0.9) 640px, rgba(26,15,14,0) 900px)", pointerEvents: "none" }} />
      <div style={{ position: "absolute", left: LINKS, top: 236, fontFamily: SCHRIFT, fontSize: 26, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: F.tinte, padding: "9px 18px", borderRadius: 999, background: "rgba(247,239,238,0.09)", border: "1.5px solid rgba(247,239,238,0.24)", whiteSpace: "nowrap" }}>
        {HAKEN.chip}
      </div>
      <div style={{ transform: `scale(${1.03 - 0.03 * k(f, 0, 22)})`, transformOrigin: `${LINKS}px 520px`, position: "absolute", inset: 0 }}>
        <Spruch f={f} ab={0} bis={T.tag1 + 20} text={HAKEN.gross} oben={318} groesse={112} sofort />
      </div>
    </>
  );
};

// ── Tag 1 ────────────────────────────────────────────────
const Tag1: React.FC<{ f: number }> = ({ f }) => {
  const A = AUFNAHMEN.a1;
  let bild: number = A.auftragBild;
  let tempo = 0;
  if (f >= T.b1 && f <= T.b1Ende) {
    const sek = (x: number) => A.auftragBild / FPS + (A.rafferBis - A.auftragBild / FPS) * RAMPE(Math.max(0, Math.min(1, (x - T.b1) / (T.b1Ende - T.b1))));
    bild = sek(f) * FPS;
    tempo = (sek(f + 0.5) - sek(f - 0.5)) * FPS;
  } else if (f > T.b1Ende) bild = A.schlussBild;
  const zuPlan = k(f, T.b1 - 2, T.b1 + 16, INOUT);
  const zuSchluss = k(f, T.b1Ende - 4, T.c1 + 6, INOUT);
  const aus = mischAus(mischAus(A.auftrag, A.plan, zuPlan), A.schluss, zuSchluss);
  // Unschaerfe aus dem Tempo des Zeitraffers und aus der Fahrt zum letzten Absatz
  const fahrt = Math.abs(k(f + 0.5, T.b1Ende - 4, T.c1 + 6, INOUT) - k(f - 0.5, T.b1Ende - 4, T.c1 + 6, INOUT)) * (A.schluss.y - A.plan.y) * S;
  const wisch = Math.min(22, Math.max(0, tempo - 1) * 1.7 + fahrt * 0.12);
  const d = drift(f, 2, 1);
  return (
    <>
      <Fenster id="t1" datei={A.datei} bild={bild} aus={aus} oben={OBEN} glanzAb={T.tag1 + 12} lage={plus(rein(f, T.tag1 + 8), { rx: d.rx, ry: d.ry, dx: d.dx, dy: d.dy })} wischY={wisch}>
        <Marken f={f} id="t1a" aus={aus} stellen={A.stellenAuftrag} zh={33} />
        <Marken f={f} id="t1c" aus={aus} stellen={A.stellenSchluss} />
      </Fenster>
      <Raffer f={f} ab={T.b1 + 6} bis={T.b1Ende - 4} x={LINKS + BREITE - 256} y={OBEN + 22} />
    </>
  );
};

// ── Tag 2: der Chatbot ───────────────────────────────────
const Tag2Chatbot: React.FC<{ f: number }> = ({ f }) => {
  const A = AUFNAHMEN.a2;
  const d = drift(f, 3, 1);
  const weg = k(f, T.wechsel2, T.wechsel2 + 12, INOUT);
  return (
    <>
      {f < T.b2 + 12 ? (
        <Fenster id="t2a" datei={A.datei} bild={A.frage1.bild} aus={A.frage1.aus} oben={OBEN} glanzAb={T.tag2 + 12} lage={plus(rein(f, T.tag2 + 8), rauf(f, T.b2 - 4), { rx: d.rx, ry: d.ry, dx: d.dx, dy: d.dy })}>
          <Marken f={f} id="t2a" aus={A.frage1.aus} stellen={A.frage1.stellen} />
        </Fenster>
      ) : null}
      {f >= T.b2 - 2 ? (
        <Fenster id="t2b" datei={A.datei} bild={A.frage2.bild} aus={A.frage2.aus} oben={OBEN} glanzAb={T.b2 + 4} lage={plus(rein(f, T.b2, 14), { ry: -weg * 40 + d.ry, dx: -weg * 300 + d.dx, o: 1 - weg, unscharf: weg * 10, rx: d.rx, dy: d.dy })}>
          <Marken f={f} id="t2b" aus={A.frage2.aus} stellen={A.frage2.stellen} />
        </Fenster>
      ) : null}
    </>
  );
};

/** Wo ein Punkt der Aufnahme im Reel liegt (Fenster ohne Drehung). */
const imReel = (aus: { x: number; y: number; b: number }, oben: number, x: number, y: number) => {
  const s = BREITE / aus.b;
  return { x: LINKS + (x - aus.x) * s, y: oben + (y - aus.y) * s };
};

// ── Tag 2: Sniixx (Nachricht, Plan, Uhr) ─────────────────
const Tag2Sniixx: React.FC<{ f: number }> = ({ f }) => {
  const G = AUFNAHMEN.tg;
  const P = AUFNAHMEN.plan;
  const U = AUFNAHMEN.uhr;
  const d = drift(f, 4, 0.8);
  const kommt = k(f, T.wechsel2 + 6, T.c2 + 6);
  const tgWeg = k(f, T.d2 - 4, T.d2 + 8, INOUT);
  const planKommt = k(f, T.d2 - 2, T.d2 + 12);
  const sPlan = BREITE / P.aus.b;
  // Die Uhr oeffnet sich als Kreis aus «Auf der Uhr» im Plan
  const auf = k(f, T.uhr2, T.uhr2 + 16, INOUT);
  const punkt = { x: LINKS + (P.uhrPunkt[0] - P.aus.x) * sPlan, y: OBEN + (P.uhrPunkt[1] - P.aus.y) * sPlan };
  const zoom = 1.14 + 0.24 * k(f, T.uhr2, T.tag3 + 4, (t) => t);
  const ring = k(f, T.uhr2 + 14, T.uhr2 + 30, INOUT);
  const umfang = 2 * Math.PI * (U.radius + 22);
  const puls = 0.5 + 0.5 * Math.sin((f - T.uhr2) / 5);
  return (
    <>
      {f < T.d2 + 10 ? (
        <Fenster
          id="tg" datei={G.datei} bild={G.bild} aus={G.aus} oben={OBEN_TG} akzent="rgba(217,43,32,0.5)" glanzAb={T.c2 - 6}
          lage={{ ry: (1 - kommt) * 40 + d.ry * 0.6, dx: (1 - kommt) * 300 - tgWeg * 1100 + d.dx, o: Math.min(1, kommt * 1.6), unscharf: (1 - kommt) * 10 + Math.sin(Math.PI * tgWeg) * 10, rx: d.rx * 0.6, dy: d.dy }}
        >
          <Marken f={f} id="tg" aus={G.aus} stellen={G.stellen} zh={33} />
          <Abtaster f={f} ab={T.c2 + 4} dauer={44} aus={G.aus} id="tg" />
        </Fenster>
      ) : null}
      {f >= T.d2 - 2 ? (
        <Fenster
          id="plan" datei={P.datei} bild={P.bild} aus={P.aus} oben={OBEN} grund="#faf7f6" akzent="rgba(217,43,32,0.5)"
          lage={{ dx: (1 - planKommt) * 1100 + d.dx, unscharf: Math.sin(Math.PI * planKommt) * 10, rx: d.rx * 0.6, ry: d.ry * 0.6, dy: d.dy }}
        >
          <Marken f={f} id="plan" aus={P.aus} stellen={P.stellen} zh={30} tiefe={0.5} />
        </Fenster>
      ) : null}
      {f >= T.uhr2 ? (
        <AbsoluteFill style={{ clipPath: `circle(${auf * 2400}px at ${punkt.x}px ${punkt.y}px)` }}>
          <AbsoluteFill style={{ background: "#000" }} />
          <div style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 1920, transformOrigin: `${U.mitte[0]}px ${U.mitte[1]}px`, transform: `translate(${540 - U.mitte[0]}px, ${950 - U.mitte[1]}px) scale(${zoom})` }}>
            <Sequence from={f} durationInFrames={1} layout="none">
              <OffthreadVideo src={staticFile(U.datei)} startFrom={U.vonBild + (f - T.uhr2)} muted style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 1920 }} />
            </Sequence>
            <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
              <circle cx={U.mitte[0]} cy={U.mitte[1]} r={U.radius + 22} fill="none" stroke={F.hellrot} strokeWidth={5} strokeLinecap="round" strokeDasharray={umfang} strokeDashoffset={umfang * (1 - ring)} transform={`rotate(-90 ${U.mitte[0]} ${U.mitte[1]})`} opacity={0.95} />
              <circle cx={U.mitte[0]} cy={U.mitte[1]} r={U.radius + 22 + 26 * puls} fill="none" stroke={F.hellrot} strokeWidth={2} opacity={ring * 0.35 * (1 - puls)} />
            </svg>
          </div>
          {/* Grund fuer Kopf und Spruch, unten fuer die Zeile der Uhr */}
          <AbsoluteFill style={{ background: "linear-gradient(to bottom, rgba(26,15,14,0.94) 0px, rgba(26,15,14,0.86) 470px, rgba(26,15,14,0) 700px, rgba(26,15,14,0) 1250px, rgba(26,15,14,0.8) 1500px, rgba(26,15,14,0.95) 1920px)" }} />
          <div style={{ position: "absolute", left: LINKS, top: 1352, fontFamily: SCHRIFT, opacity: k(f, T.uhr2 + 20, T.uhr2 + 32), transform: `translateY(${(1 - k(f, T.uhr2 + 20, T.uhr2 + 32)) * 16}px)`, display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: F.hellrot }}>Auf der Uhr steht</span>
            <span style={{ fontSize: 44, fontWeight: 800, color: F.tinte, letterSpacing: "-0.02em" }}>Warm up 10:00 · 140-155bpm</span>
          </div>
        </AbsoluteFill>
      ) : null}
    </>
  );
};

// ── Tag 3 ────────────────────────────────────────────────
const Tag3: React.FC<{ f: number }> = ({ f }) => {
  const A = AUFNAHMEN.a3a;
  const B = AUFNAHMEN.a3b;
  const d = drift(f, 5, 1);
  const fahrt = k(f, T.a3 + 24, T.a3 + 40, INOUT);
  const aus3a = mischAus(A.oben, A.unten, fahrt);
  const wisch3a = Math.abs(k(f + 0.5, T.a3 + 24, T.a3 + 40, INOUT) - k(f - 0.5, T.a3 + 24, T.a3 + 40, INOUT)) * (A.unten.y - A.oben.y) * S * 0.12;
  const weg = k(f, T.fazit - 4, T.fazit + 10, INOUT);
  return (
    <>
      {f < T.b3 + 12 ? (
        <Fenster id="t3a" datei={A.datei} bild={A.bild} aus={aus3a} oben={OBEN} wischY={wisch3a} glanzAb={T.tag3 + 12} lage={plus(rein(f, T.tag3 + 8), rauf(f, T.b3 - 4), { rx: d.rx, ry: d.ry, dx: d.dx, dy: d.dy })}>
          <Marken f={f} id="t3a" aus={aus3a} stellen={A.stellen} />
        </Fenster>
      ) : null}
      {f >= T.b3 - 2 && f < T.c3 + 12 ? (
        <Fenster id="t3b" datei={B.datei} bild={B.versuch.vonBild + Math.max(0, f - T.b3)} aus={B.versuch.aus} oben={OBEN} glanzAb={T.b3 + 4} lage={plus(rein(f, T.b3, 14), rauf(f, T.c3 - 4), { rx: d.rx, ry: d.ry, dx: d.dx, dy: d.dy })}>
          <Marken f={f} id="t3b" aus={B.versuch.aus} stellen={B.versuch.stellen} zh={34} tiefe={0.4} />
        </Fenster>
      ) : null}
      {f >= T.c3 - 2 ? (
        <Fenster id="t3c" datei={B.datei} bild={B.antwort.bild} aus={B.antwort.aus} oben={OBEN} glanzAb={T.c3 + 4} lage={plus(rein(f, T.c3, 14), { rx: d.rx - weg * 14, ry: d.ry, dx: d.dx, dy: d.dy - weg * 120, o: 1 - weg, unscharf: weg * 10 })}>
          <Flecken flecken={B.antwort.flecken} />
          <Marken f={f} id="t3c" aus={B.antwort.aus} stellen={B.antwort.stellen} />
        </Fenster>
      ) : null}
    </>
  );
};

// ── Chips unter dem Spruch ───────────────────────────────
/** Geschaetzte Breite eines Wert-Chips (36 px, 800): fuer den Flug vom Wert in der Nachricht zum Platz in der Reihe. */
const chipBreite = (text: string) => text.length * 19.5 + 47;
const Chips: React.FC<{ f: number }> = ({ f }) => {
  const g = CHIPS.find((x) => f >= x.ab - 1 && f < x.bis + 2);
  if (!g) return null;
  const raus = k(f, g.bis - 8, g.bis - 1, INOUT);
  // Plaetze der Wert-Chips: Reihen zu hoechstens BREITE, Abstand 12
  let x = 0, reihe = 0;
  const platz = g.chips.map((c: Chip) => {
    const b = c.art === "wert" ? chipBreite(c.text) : 0;
    if (x > 0 && x + b > BREITE) { x = 0; reihe++; }
    const p = { x: LINKS + x + b / 2, y: 506 + reihe * 76 + 32 };
    x += b + 12;
    return p;
  });
  return (
    <div style={{ position: "absolute", left: LINKS, top: 506, width: BREITE, display: "flex", flexWrap: "wrap", gap: 12, opacity: 1 - raus, transform: `translateY(${-raus * 14}px)` }}>
      {g.chips.map((c: Chip, i: number) => {
        if (c.art === "gut") return <GutChip key={i} p={k(f, c.ab, c.ab + 10, SCHLAG)} text={c.text} />;
        const p = k(f, c.ab, c.ab + 15);
        const von = c.aus ? imReel(AUFNAHMEN.tg.aus, OBEN_TG, c.aus[0], c.aus[1]) : platz[i];
        return (
          <WertChip
            key={i} text={c.text}
            style={{ opacity: Math.min(1, p * 2.4), transform: `translate(${(1 - p) * (von.x - platz[i].x)}px, ${(1 - p) * (von.y - platz[i].y)}px) scale(${0.62 + 0.38 * p})`, visibility: f < c.ab ? "hidden" : "visible" }}
          />
        );
      })}
    </div>
  );
};

// ── Fazit ────────────────────────────────────────────────
const FazitKarte: React.FC<{ f: number; ab: number; oben: number; wer: "chatbot" | "sniixx"; zeilen: readonly { ab: number; text: string; gut: boolean }[] }> = ({ f, ab, oben, wer, zeilen }) => {
  const p = k(f, ab, ab + 14);
  if (p <= 0) return null;
  const sniixx = wer === "sniixx";
  return (
    <div style={{ position: "absolute", left: LINKS, top: oben, width: BREITE, perspective: 1600, opacity: Math.min(1, p * 1.5) }}>
      <div
        style={{
          transform: `rotateX(${(1 - p) * 34}deg) translateY(${(1 - p) * 70}px)`, transformOrigin: "50% 0%", borderRadius: 30, padding: "26px 34px 30px",
          background: sniixx ? "rgba(63,28,25,0.9)" : "rgba(35,23,21,0.92)", border: sniixx ? `2px solid ${F.rot}` : `1.5px solid ${F.regel}`,
          boxShadow: sniixx ? "0 40px 90px -36px rgba(217,43,32,0.55)" : "0 40px 90px -36px rgba(0,0,0,0.9)", fontFamily: SCHRIFT, display: "flex", flexDirection: "column", gap: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 4 }}>
          <span style={{ fontSize: 26, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", padding: "8px 18px", borderRadius: 999, color: sniixx ? F.weiss : F.tinte, background: sniixx ? F.rot : "rgba(247,239,238,0.16)" }}>{sniixx ? "Sniixx" : "Ein Chatbot"}</span>
          {sniixx ? <span style={{ fontSize: 26, fontWeight: 600, color: F.grau }}>Fynns eigenes Konto</span> : null}
        </div>
        {zeilen.map((z, i) => {
          const q = k(f, z.ab, z.ab + 11);
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 18, opacity: q, transform: `translateX(${(1 - q) * -26}px)` }}>
              {z.gut ? (
                <svg width={44} height={44} viewBox="0 0 42 42" style={{ flexShrink: 0 }}>
                  <circle cx={21} cy={21} r={21} fill="#34d399" />
                  <path d="M12 21.5l6 6 12-13" fill="none" stroke="#062514" strokeWidth={4.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={30} strokeDashoffset={30 * (1 - k(f, z.ab + 4, z.ab + 13, INOUT))} />
                </svg>
              ) : (
                <svg width={44} height={44} viewBox="0 0 42 42" style={{ flexShrink: 0 }}>
                  <circle cx={21} cy={21} r={19.5} fill="none" stroke="rgba(247,239,238,0.5)" strokeWidth={3} />
                  <circle cx={21} cy={21} r={6} fill="rgba(247,239,238,0.7)" />
                </svg>
              )}
              <span style={{ fontSize: 46, fontWeight: 700, color: F.tinte, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>{z.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const Fazit: React.FC<{ f: number }> = ({ f }) => {
  const pointe = k(f, T.pointe - 6, T.pointe + 8, INOUT);
  const weg = k(f, T.ende - 8, T.ende + 2, INOUT);
  const titel = k(f, T.fazit + 2, T.fazit + 16);
  const fn = k(f, FAZIT.fussnote.ab, FAZIT.fussnote.ab + 12);
  const zeilen = zerlege(FAZIT.pointe.text);
  let n = 0;
  return (
    <AbsoluteFill style={{ opacity: 1 - weg }}>
      <div style={{ position: "absolute", inset: 0, opacity: 1 - pointe * 0.9, filter: pointe > 0.02 ? `blur(${(pointe * 14).toFixed(1)}px)` : undefined, transform: `scale(${1 - pointe * 0.05})`, transformOrigin: "50% 45%" }}>
        <div style={{ position: "absolute", left: LINKS, top: 252, fontFamily: SCHRIFT, fontSize: 84, fontWeight: 800, letterSpacing: "-0.035em", color: F.tinte, opacity: titel, transform: `translateY(${(1 - titel) * 26}px)` }}>
          Nach <span style={{ color: F.hellrot }}>3 Tagen</span>
        </div>
        <FazitKarte f={f} ab={FAZIT.chatbot.ab} oben={384} wer="chatbot" zeilen={FAZIT.chatbot.zeilen} />
        <FazitKarte f={f} ab={FAZIT.sniixx.ab} oben={806} wer="sniixx" zeilen={FAZIT.sniixx.zeilen} />
        <div style={{ position: "absolute", left: LINKS, top: 1178, width: BREITE, fontFamily: SCHRIFT, fontSize: 32, fontWeight: 500, lineHeight: 1.28, color: "rgba(247,239,238,0.78)", opacity: fn, transform: `translateY(${(1 - fn) * 12}px)` }}>
          {FAZIT.fussnote.text}
        </div>
      </div>
      {f >= T.pointe - 2 ? (
        <div style={{ position: "absolute", left: LINKS, top: 560, fontFamily: SCHRIFT, fontSize: 104, fontWeight: 800, lineHeight: 1.02, letterSpacing: "-0.04em", color: F.tinte, display: "flex", flexDirection: "column" }}>
          {zeilen.map((zeile, zi) => (
            <div key={zi} style={{ display: "flex", columnGap: "0.23em", whiteSpace: "nowrap", marginTop: zi === 2 ? 26 : 0 }}>
              {zeile.map((w, i) => {
                const t0 = (zi === 2 ? T.pointe + 30 : T.pointe + 2) + (zi === 2 ? i : n++) * 2.4;
                const p = k(f, t0, t0 + 14);
                return (
                  <span key={i} style={{ display: "inline-block", overflow: "hidden", paddingBottom: "0.14em", marginBottom: "-0.14em" }}>
                    <span style={{ display: "inline-block", whiteSpace: "pre", color: w.rot ? F.hellrot : undefined, transform: `translateY(${(1 - p) * 105}%)`, filter: p < 0.98 ? `blur(${((1 - p) * 8).toFixed(1)}px)` : undefined }}>{w.w}</span>
                  </span>
                );
              })}
            </div>
          ))}
          <div style={{ marginTop: 18, height: 10, borderRadius: 5, background: F.hellrot, width: 560 * k(f, T.pointe + 38, T.pointe + 54, INOUT) }} />
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// ── Ende ─────────────────────────────────────────────────
const Ende: React.FC<{ f: number }> = ({ f }) => {
  const a = ENDE.ab;
  const kachel = k(f, a + 2, a + 14, SCHLAG);
  const strich = (i: number) => k(f, a + 8 + i * 3, a + 20 + i * 3);
  const punkt = (i: number) => k(f, a + 16 + i * 3, a + 26 + i * 3, SCHLAG);
  const teil = (i: number) => k(f, a + 10 + i * 4, a + 26 + i * 4);
  const z = (ab: number) => k(f, a + ab, a + ab + 14);
  const frage = zerlege(ENDE.frage);
  return (
    <AbsoluteFill style={{ fontFamily: SCHRIFT }}>
      <div style={{ position: "absolute", left: 0, top: 470, width: 1080, display: "flex", justifyContent: "center", alignItems: "center", gap: 30 }}>
        <Zeichen groesse={150} kachel={kachel} striche={[strich(0), strich(1)]} punkte={[punkt(0), punkt(1)]} />
        <Wortmarke hoehe={112} farbe={F.tinte} iFarbe={F.hellrot} teile={[teil(0), teil(1), teil(2)]} />
      </div>
      <div style={{ position: "absolute", left: 0, top: 690, width: 1080, textAlign: "center", fontSize: 64, fontWeight: 800, letterSpacing: "-0.03em", color: F.tinte, opacity: z(22), transform: `translateY(${(1 - z(22)) * 20}px)` }}>{ENDE.zeile}</div>
      <div style={{ position: "absolute", left: 0, top: 812, width: 1080, display: "flex", justifyContent: "center", opacity: z(30), transform: `translateY(${(1 - z(30)) * 20}px) scale(${0.94 + 0.06 * z(30)})` }}>
        <span style={{ fontSize: 44, fontWeight: 700, color: F.weiss, background: F.rot, padding: "20px 40px", borderRadius: 18, letterSpacing: "-0.01em", boxShadow: "0 30px 70px -28px rgba(217,43,32,0.8)" }}>{ENDE.angebot}</span>
      </div>
      <div style={{ position: "absolute", left: 0, top: 950, width: 1080, textAlign: "center", fontSize: 44, fontWeight: 600, color: "rgba(247,239,238,0.86)", opacity: z(36) }}>{ENDE.adresse} · Link in Bio</div>
      <div style={{ position: "absolute", left: 0, top: 1130, width: 1080, display: "flex", flexDirection: "column", alignItems: "center", fontSize: 58, fontWeight: 800, lineHeight: 1.08, letterSpacing: "-0.03em", color: F.tinte, opacity: z(42), transform: `translateY(${(1 - z(42)) * 22}px)` }}>
        {frage.map((zeile, i) => <div key={i} style={{ whiteSpace: "nowrap", color: i === 0 ? F.hellrot : F.tinte }}>{zeile.map((w) => w.w).join(" ")}</div>)}
      </div>
    </AbsoluteFill>
  );
};

// ── Das Reel ─────────────────────────────────────────────
export const Selbstversuch: React.FC = () => {
  const f = useCurrentFrame();
  // Licht: kuehl beim Chatbot, Signalrot bei Sniixx, im Fazit dazwischen, am Ende warm
  const warm = interpolate(f, [T.wechsel2, T.c2, T.tag3 - 6, T.tag3 + 6, T.fazit, T.fazit + 30, T.ende - 10, T.ende + 20], [0, 1, 1, 0, 0, 0.45, 0.45, 1], klemm);
  const tag = TAGE.find((t) => f >= t.ab && f < t.bis) ?? null;
  const wer = seite(f);
  const werAb = wer === "sniixx" ? T.wechsel2 + 8 : tag ? tag.ab + 15 : 0;
  const kopfWeg = k(f, T.fazit - 6, T.fazit + 4, INOUT);
  const spruch = SPRUECHE.find((x) => f >= x.ab - 1 && f <= x.bis + 2);
  return (
    <Buehne f={f} warm={warm}>
      <Geisterzeit f={f} zeiten={UHRZEITEN} />
      {f < T.tag1 + 4 ? <Haken f={f} /> : null}
      {f >= T.tag1 - 1 && f < T.tag2 + 6 ? <Tag1 f={f} /> : null}
      {f >= T.tag2 - 1 && f < T.c2 + 4 ? <Tag2Chatbot f={f} /> : null}
      {f >= T.wechsel2 && f < T.tag3 + 6 ? <Tag2Sniixx f={f} /> : null}
      {f >= T.tag3 - 1 && f < T.fazit + 12 ? <Tag3 f={f} /> : null}
      {f >= T.fazit - 2 && f < T.ende + 4 ? <Fazit f={f} /> : null}
      {f >= T.ende - 2 ? <Ende f={f} /> : null}

      {f >= T.tag1 && f < T.fazit + 6 ? <Kopf f={f} tag={tag} wer={wer} werAb={werAb} o={1 - kopfWeg} /> : null}
      {SPRUECHE.map((x, i) => <Spruch key={i} f={f} ab={x.ab} bis={x.bis} text={x.gross} groesse={x.groesse} />)}
      {spruch?.klein ? <Klein f={f} bis={spruch.bis} zeilen={spruch.klein} /> : null}
      <Chips f={f} />
      <Lichtzug f={f} ab={T.wechsel2 - 2} />
      {TAGE.map((t) => <Kapitel key={t.nr} f={f} ab={t.ab} nr={t.nr} tag={t.tag} zeit={t.zeit} />)}
      <Fortschritt f={f} tage={TAGE} o={1 - k(f, T.ende - 6, T.ende + 6)} />
    </Buehne>
  );
};

/**
 * Titelbild (1080×1920): der Haken auf einem ruhigen Bild der Aufnahme.
 * Alles Wichtige im mittleren 3:4-Ausschnitt (y 240–1680) und 120 px vom Rand.
 */
export const SelbstversuchTitel: React.FC = () => {
  const A = AUFNAHMEN.a1;
  return (
    <Buehne f={40} warm={0.25}>
      <Fenster id="titel" datei={A.datei} bild={A.auftragBild} aus={{ x: 0, y: 305, b: 1180, h: 1320 }} links={170} oben={900} breite={740} lage={{ rx: 14, ry: -12, rz: 3 }} />
      <AbsoluteFill style={{ background: "linear-gradient(to bottom, rgba(26,15,14,0.97) 0px, rgba(26,15,14,0.92) 800px, rgba(26,15,14,0) 1060px)" }} />
      <div style={{ position: "absolute", left: 120, top: 300, display: "flex", alignItems: "center", gap: 20 }}>
        <Zeichen groesse={64} />
        <Wortmarke hoehe={54} farbe={F.weiss} iFarbe={F.hellrot} />
      </div>
      <Spruch f={100} ab={0} bis={9999} text={"Ich liess einen|*Chatbot* meinen|Plan bauen."} oben={424} groesse={106} links={120} sofort />
      <div style={{ position: "absolute", left: 120, top: 780, fontFamily: SCHRIFT, fontSize: 44, fontWeight: 600, color: "rgba(247,239,238,0.9)" }}>Selbstversuch · 3 Tage</div>
    </Buehne>
  );
};
