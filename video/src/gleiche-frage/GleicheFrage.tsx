import React from "react";
import { AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame } from "remotion";
import { Foto, Grund, Korn } from "../bausteine/Flaeche";
import { SCREEN_H } from "../bausteine/Handy";
import { Dachzeile, Zeile } from "../bausteine/Text";
import { Wortmarke } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import {
  ENDE, FAZIT, FLECK, FRAGE, FRAGE_KURZ, PLAN_KOPF, POSEN, SPUREN, STELLEN, STEMPEL, von, ZAEHLER, ZEILEN, ZEITRAFFER, ZITATE,
} from "./folge5";
import { pumpe } from "./takt";
import { aufBild, Etikett, k, K, Leuchten, Markierung, pose, Telefon, Urteil, Vs, Zeitraffer, Zitatkarte } from "./teile";

/**
 * Reel «Gleiche Frage», Folge 5 (GLEICHE-FRAGE.md): 28 s, 1080×1920,
 * 128.57 BPM. Haken mit beiden Handys und «VS», dann je 16 Schläge Chatbot
 * und Sniixx (wörtliche Zitate, Urteile, Zeitraffer angeschrieben), der Plan
 * der nächsten Woche, das Fazit, der Schluss.
 *
 * Sicherheitszonen von Reels: oben 200 px frei, unten ab 1440 px nichts
 * Wichtiges, rechts 140 px frei.
 */
export const GleicheFrage5: React.FC<{ ton?: boolean }> = ({ ton = true }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden", fontFamily: SCHRIFT }}>
      <Grund hell={0.55} />
      <Leuchten f={f} x={470} y={960} staerke={f < von("fazit") ? 1 : 0.6} />
      <Buehne f={f} />
      <Haken f={f} />
      <Kopf f={f} />
      <Beiwerk f={f} />
      <Fazit f={f} />
      <Ende f={f} />
      <Korn />
      {ton && <Audio src={staticFile("ton/gleiche-frage-5.wav")} />}
    </AbsoluteFill>
  );
};

/** Die zwei Handys. Sniixx traegt im Plan einen zweiten Bildschirm (c), der von unten einwischt. */
const Buehne: React.FC<{ f: number }> = ({ f }) => {
  // Leises Pumpen mit der Bassdrum, ab dem Chatbot; im Sniixx-Teil faehrt die Kamera langsam heran
  const puls = f >= von("chatbot") && f < von("fazit") ? 1 + 0.008 * pumpe(f) : 1;
  const ran = 1 + 0.045 * interpolate(f, [330, 532], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) * (1 - k(f, 532, 552, INOUT));
  const wisch = k(f, von("plan"), von("plan") + 14, INOUT);
  const a = SPUREN.chatbot, b = SPUREN.sniixx, c = SPUREN.plan;
  const pPlan = pose(POSEN.sniixx, f);
  return (
    <AbsoluteFill style={{ transform: `scale(${puls * ran})`, transformOrigin: "470px 940px" }}>
      <Telefon f={f} keys={POSEN.chatbot} zeit={a.zeit} status={a.status} schirme={[{ datei: a.datei, spur: a.spur }]} />
      <Telefon
        f={f} keys={POSEN.sniixx} zeit={f < von("plan") ? b.zeit : c.zeit} status={b.status}
        schirme={[
          {
            datei: b.datei, spur: b.spur, dy: -wisch * SCREEN_H, sichtbar: wisch < 1,
            ueber: <>{STELLEN.map((x, i) => <Markierung key={i} f={f} ab={x.ab} bis={x.bis} zeilen={x.zeilen} id={`s${i}`} />)}</>,
          },
          {
            datei: c.datei, spur: c.spur, dy: (1 - wisch) * SCREEN_H, sichtbar: wisch > 0,
            ueber: <PlanUeber f={f} />,
          },
        ]}
      />
      {/* Die Etiketten der Tage stehen neben dem Handy (rechts davon), auf der Höhe ihrer Zeile */}
      {f >= von("plan") && f < von("fazit") + 14 && ZEILEN.map((z, i) => {
        const pt = aufBild(pPlan, 384, z.mitte);
        const p = k(f, z.ab, z.ab + 8, SCHLAG);
        const weg = k(f, von("fazit"), von("fazit") + 12, INOUT);
        return (
          <div key={i} style={{ position: "absolute", left: pt.x + 22, top: pt.y - 26, opacity: p * (1 - weg), transform: `translateX(${(1 - p) * 40}px) scale(${0.8 + 0.2 * p})`, transformOrigin: "0 50%" }}>
            <span style={{
              fontSize: 30, fontWeight: 700, padding: "8px 18px", borderRadius: 999, whiteSpace: "nowrap",
              ...(z.art === "locker" ? { background: F.toenung, color: F.tinte, border: `1.5px solid ${F.hellrot}` } : { background: F.flaeche2, color: F.grau, border: `1.5px solid ${F.regel}` }),
            }}>{z.art === "locker" ? "locker" : "Kraft"}</span>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/** Auf dem Plan: der Fleck über dem Typ-Kürzel und die Rahmen um die Tage (Bildschirm-Koordinaten). */
const PlanUeber: React.FC<{ f: number }> = ({ f }) => (
  <>
    <div style={{ position: "absolute", left: FLECK.x * K, top: FLECK.y * K, width: FLECK.b * K, height: FLECK.h * K, background: FLECK.farbe }} />
    {ZEILEN.map((z, i) => {
      const p = k(f, z.ab, z.ab + 8, SCHLAG);
      if (p <= 0) return null;
      const weg = k(f, von("fazit"), von("fazit") + 12, INOUT);
      const locker = z.art === "locker";
      return (
        <div
          key={i}
          style={{
            position: "absolute", left: 5 * K, top: (z.y0 + 3) * K, width: 374 * K, height: (z.y1 - z.y0 - 6) * K, borderRadius: 9,
            border: `2px solid ${locker ? F.hellrot : F.tick}`, background: locker ? "rgba(255,90,79,0.07)" : "rgba(255,255,255,0.03)",
            opacity: p * (1 - weg), transform: `scale(${1.04 - 0.04 * p})`,
          }}
        />
      );
    })}
  </>
);

/** Der Haken: die Frage steht ab Bild 0, gross; die Handys steigen auf, «VS» schlägt auf Schlag 2 ein. */
const Haken: React.FC<{ f: number }> = ({ f }) => {
  if (f > von("chatbot") + 4) return null;
  const weg = k(f, 66, 82, INOUT);
  const puls = 1 + pumpe(f) * (Math.floor(f / 14) % 4 === 0 ? 0.045 : 0.03) * (1 - weg);
  const etikett = (1 - k(f, 64, 76, INOUT)) * k(f, 6, 16);
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 80, top: 214, opacity: 1 - weg, transform: `translateY(${-weg * 60}px)` }}>
        <Dachzeile text="Gleiche Frage · Folge 5" start={-20} groesse={30} />
      </div>
      <div style={{ position: "absolute", left: 80, top: 266, opacity: 1 - weg, transform: `translateY(${-weg * 90}px) scale(${puls})`, transformOrigin: "0 50%" }}>
        <Zeile text={FRAGE} start={-60} groesse={96} zeilenhoehe={1.0} />
      </div>
      {/* Wer antwortet: über den Handys */}
      {/* Unter dem Etikett klein, wessen Konto zu sehen ist: im Sniixx-Handy stehen schon im Haken Fynns echte Werte */}
      {[
        { cx: 268, text: "Chatbot", zusatz: "so, wie Fynn ihn nutzt", grund: F.flaeche2, farbe: F.tinteWeich },
        { cx: 732, text: "Sniixx Coach", zusatz: "Fynns eigenes Konto", grund: F.rot, farbe: F.weiss },
      ].map((e) => (
        <div key={e.text} style={{ position: "absolute", left: e.cx, top: 584, transform: `translateX(-50%) translateY(${(1 - etikett) * 20}px)`, opacity: etikett, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: e.farbe, background: e.grund, padding: "10px 22px", borderRadius: 999, whiteSpace: "nowrap" }}>{e.text}</span>
          <span style={{ fontSize: 26, fontWeight: 600, color: F.grau, whiteSpace: "nowrap" }}>{e.zusatz}</span>
        </div>
      ))}
      <Vs f={f} ab={28} x={500} y={1110} aus={68} />
    </AbsoluteFill>
  );
};

/** Oben: die Frage klein (oder im Plan der Kopf), darunter, wer antwortet. */
const Kopf: React.FC<{ f: number }> = ({ f }) => {
  const da = k(f, 80, 94) * (1 - k(f, von("fazit"), von("fazit") + 12, INOUT));
  if (da <= 0) return null;
  const frage = 1 - k(f, PLAN_KOPF.ab, PLAN_KOPF.ab + 10, INOUT);
  const plan = k(f, PLAN_KOPF.ab + 6, PLAN_KOPF.ab + 18);
  const chatbot = 1 - k(f, 296, 306, INOUT);
  const sniixx = k(f, 306, 318);
  return (
    <AbsoluteFill style={{ opacity: da }}>
      <div style={{ position: "absolute", left: 80, top: 204, fontSize: 40, fontWeight: 700, color: F.tinte, letterSpacing: "-0.015em", opacity: frage, whiteSpace: "nowrap" }}>
        {FRAGE_KURZ}
      </div>
      <div style={{ position: "absolute", left: 80, top: 204, opacity: plan, transform: `translateY(${(1 - plan) * 16}px)` }}>
        <Zeile text={PLAN_KOPF.text} start={PLAN_KOPF.ab + 4} groesse={40} gewicht={700} stagger={1.4} dauer={12} laufweite={-0.015} />
      </div>
      {chatbot > 0 && <Etikett text="Chatbot" farbe={F.tinteWeich} grund={F.flaeche2} o={chatbot} zusatz="so, wie Fynn ihn nutzt" />}
      {sniixx > 0 && <Etikett text="Sniixx Coach" farbe={F.weiss} grund={F.rot} o={sniixx} zusatz="Fynns eigenes Konto" />}
    </AbsoluteFill>
  );
};

/** Zitate, Urteile, Zeitraffer und der Zähler im Plan. */
const Beiwerk: React.FC<{ f: number }> = ({ f }) => (
  <AbsoluteFill>
    {ZEITRAFFER.map(([a, b], i) => <Zeitraffer key={i} f={f} ab={a} bis={b} x={186} y={1376} />)}
    {ZITATE.chatbot.map((z, i) => <Zitatkarte key={`c${i}`} f={f} {...z} akzent={F.blass} wer="Chatbot" />)}
    {ZITATE.sniixx.map((z, i) => <Zitatkarte key={`s${i}`} f={f} {...z} akzent={F.hellrot} wer="Sniixx Coach" />)}
    {STEMPEL.chatbot.map((x, i) => <Urteil key={`uc${i}`} f={f} ab={x.ab} text={x.text} y={x.y} bis={298} />)}
    {STEMPEL.sniixx.map((x, i) => <Urteil key={`us${i}`} f={f} ab={x.ab} text={x.text} y={x.y} bis={528} />)}
    <Zaehler f={f} />
  </AbsoluteFill>
);

const Zaehler: React.FC<{ f: number }> = ({ f }) => {
  if (f < ZAEHLER.ab) return null;
  const p = k(f, ZAEHLER.ab, ZAEHLER.ab + 9, SCHLAG);
  const weg = k(f, von("fazit"), von("fazit") + 10, INOUT);
  return (
    <div style={{ position: "absolute", left: 460, top: 392, transform: `translateX(-50%) scale(${(1.5 - 0.5 * p) * (1 - weg * 0.2)})`, opacity: Math.min(1, p * 1.4) * (1 - weg) }}>
      <div style={{ fontSize: 40, fontWeight: 800, color: F.tinte, background: "rgba(26,15,14,0.95)", border: `2px solid ${F.hellrot}`, padding: "14px 30px", borderRadius: 999, whiteSpace: "nowrap", letterSpacing: "-0.01em", boxShadow: "0 24px 50px -18px rgba(0,0,0,0.9)" }}>
        {ZAEHLER.text}
      </div>
    </div>
  );
};

/** Das Fazit, Satz für Satz auf den Schlägen. */
const Fazit: React.FC<{ f: number }> = ({ f }) => {
  if (f < von("fazit") - 2 || f > ENDE.ab + 6) return null;
  const weg = k(f, ENDE.ab - 4, ENDE.ab + 4, INOUT);
  const puls = 1 + 0.018 * pumpe(f);
  const [z0, z1, z2, z3] = FAZIT.zeilen;
  return (
    <AbsoluteFill style={{ opacity: 1 - weg, transform: `scale(${puls})`, transformOrigin: "80px 900px" }}>
      <div style={{ position: "absolute", left: 80, top: 560 }}>
        <Zeile text={z0.text} start={z0.ab} groesse={z0.groesse} gewicht={700} farbe={F.grau} />
      </div>
      <div style={{ position: "absolute", left: 80, top: 640 }}>
        <Zeile text={z1.text} start={z1.ab} groesse={z1.groesse} />
      </div>
      <div style={{ position: "absolute", left: 80, top: 830 }}>
        <Zeile text={z2.text} start={z2.ab} groesse={z2.groesse} zeilenhoehe={1.04} />
      </div>
      <div style={{ position: "absolute", left: 80, top: 1030 }}>
        <Zeile text={z3.text} start={z3.ab} groesse={z3.groesse} />
      </div>
    </AbsoluteFill>
  );
};

/** Der Schluss: Hängebrücke, Zeichen, «Gleiche Frage. Du entscheidest.», Knopf und «Link in Bio». */
const Ende: React.FC<{ f: number }> = ({ f }) => {
  if (f < ENDE.ab - 1) return null;
  const l = f - ENDE.ab;
  const ein = k(l, 0, 8, SCHLAG);
  const knopf = k(f, ENDE.knopf, ENDE.knopf + 12, SCHLAG);
  const bio = k(f, ENDE.bio, ENDE.bio + 10, SCHLAG);
  const glanz = k(f, ENDE.knopf + 16, ENDE.knopf + 40, INOUT);
  const kachel = 104;
  return (
    <AbsoluteFill style={{ transform: `scale(${1.08 - 0.08 * ein})`, filter: l < 3 ? `blur(${(3 - l) * 1.5}px)` : undefined }}>
      <Foto src="fotos/bruecke.jpg" dauer={84} zoom={[1.1, 1.0]} dunkel={0.62} fokus="50% 40%" />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(18,10,9,0.55) 0%, rgba(18,10,9,0.1) 30%, rgba(18,10,9,0.55) 55%, rgba(18,10,9,0.92) 100%)" }} />
      <div style={{ position: "absolute", left: 80, top: 232, display: "flex", alignItems: "center", gap: Math.round(kachel * 0.34) }}>
        <Zeichen groesse={kachel} />
        <Wortmarke hoehe={Math.round(kachel / 1.149)} />
      </div>
      <div style={{ position: "absolute", left: 80, top: 930 }}>
        <Zeile text="Gleiche Frage." start={ENDE.ab - 4} groesse={92} />
        <Zeile text="*Du entscheidest.*" start={ENDE.ab + 4} groesse={92} style={{ marginTop: 4 }} />
      </div>
      <div style={{ position: "absolute", left: 80, top: 1148, width: 760, fontSize: 34, fontWeight: 600, color: F.tinteWeich, lineHeight: 1.3, opacity: k(l, 8, 20) }}>
        30 Tage kostenlos, ohne Karte, ab Abschluss der Einrichtung.
      </div>
      <div style={{ position: "absolute", left: 80, top: 1268, display: "flex", alignItems: "center", gap: 26 }}>
        <div style={{ position: "relative", overflow: "hidden", background: F.rot, color: F.weiss, fontWeight: 700, fontSize: 46, padding: "22px 40px", borderRadius: 16, opacity: knopf, transform: `scale(${0.8 + 0.2 * knopf})`, transformOrigin: "0 50%", boxShadow: "0 30px 60px -24px rgba(217,43,32,0.6)", display: "flex", alignItems: "center", gap: 18 }}>
          sniixx.com
          <svg width={30} height={30} viewBox="0 0 16 16"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke={F.weiss} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></svg>
          <div style={{ position: "absolute", top: 0, bottom: 0, width: 110, left: `${-25 + glanz * 150}%`, background: "linear-gradient(100deg, transparent, rgba(255,255,255,0.28), transparent)", transform: "skewX(-18deg)" }} />
        </div>
        <div style={{ fontSize: 36, fontWeight: 700, color: F.tinte, opacity: bio, transform: `translateX(${(1 - bio) * -20}px)`, border: `2px solid ${F.regel}`, padding: "12px 24px", borderRadius: 999, whiteSpace: "nowrap", background: "rgba(18,10,9,0.6)" }}>
          Link in Bio
        </div>
      </div>
    </AbsoluteFill>
  );
};
