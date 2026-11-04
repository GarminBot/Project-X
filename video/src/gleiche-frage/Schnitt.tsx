import React from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame } from "remotion";
import { Grund, Korn } from "../bausteine/Flaeche";
import { SCREEN_H } from "../bausteine/Handy";
import { Dachzeile, Zeile } from "../bausteine/Text";
import { Wortmarke } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import { type Folge, type Kamera, type Rahmen, type Schirm, von, VS_AB } from "./folge";
import { pumpe } from "./takt";
import { aufBild, Etikett, k, kFuer, Leuchten, Markierungen, ohneUmbruchInZahlen, pose, Telefon, Urteil, Vs, Zeitraffer, Zitatkarte } from "./teile";

/** Papier und Tinte der hellen Fassung (Faktenkarten stehen hell, damit sie kein Zitat sind). */
const PAPIER = "#faf7f6";
const TINTE_HELL = "#1c1414";
const GRAU_HELL = "#6b5a57";
/** Gruen der Urteile (Emerald), fuer alles, was bestaetigt. */
const GRUEN = "#34d399";

/**
 * Ein Reel «Gleiche Frage» ab Folge 1 (GLEICHE-FRAGE.md), ganz aus den Daten
 * der Folge (folge<N>.ts): Haken mit beiden Handys und «VS», Chatbot, Sniixx,
 * die Belege in der App, das Fazit, der Schluss. 1080×1920, 30 fps.
 *
 * Sicherheitszonen von Reels: oben 200 px frei, unten ab 1440 px nichts
 * Wichtiges, rechts 140 px frei.
 */
export const GleicheFrageFolge: React.FC<{ folge: Folge; ton?: boolean; tonDatei?: string }> = ({ folge: fo, ton = true, tonDatei }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: F.russTief, overflow: "hidden", fontFamily: SCHRIFT }}>
      <Grund hell={0.55} />
      <Leuchten f={f} x={470} y={960} staerke={f < von(fo, "fazit") ? 1 : 0.6} />
      <Buehne fo={fo} f={f} />
      <Haken fo={fo} f={f} />
      <Kopf fo={fo} f={f} />
      <Beiwerk fo={fo} f={f} />
      <Fazit fo={fo} f={f} />
      <Ende fo={fo} f={f} />
      <Korn />
      {ton && <Audio src={staticFile(tonDatei ?? `ton/gleiche-frage-${fo.nr}.wav`)} />}
    </AbsoluteFill>
  );
};

/** Kamera auf diesem Bild: zwischen den Schluesseln mit der Marken-Kurve. */
function kamera(keys: Kamera[], f: number): Kamera {
  if (!keys.length) return { f, x: 540, y: 960, zoom: 1 };
  if (f <= keys[0].f) return keys[0];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (f <= b.f) {
      const t = INOUT((f - a.f) / (b.f - a.f));
      return { f, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, zoom: a.zoom + (b.zoom - a.zoom) * t };
    }
  }
  return keys[keys.length - 1];
}

/** Flecken und markierte Stellen auf einem Bildschirm (Bildschirm-Koordinaten). */
const SchirmUeber: React.FC<{ f: number; schirm: Schirm; id: string; rahmenWeg: number }> = ({ f, schirm, id, rahmenWeg }) => {
  const kq = kFuer(schirm.quelle);
  return (
    <>
      {(schirm.flecken ?? []).map((x, i) => (f >= (x.ab ?? -1e6) && f <= (x.bis ?? 1e6) ? (
        <div key={`f${i}`} style={{ position: "absolute", left: x.x * kq, top: x.y * kq, width: x.b * kq, height: x.h * kq, background: x.farbe }} />
      ) : null))}
      {schirm.stellen?.length ? <Markierungen f={f} stellen={schirm.stellen} id={id} quelle={schirm.quelle} /> : null}
      {(schirm.rahmen ?? []).map((r, i) => <RahmenIm key={`r${i}`} f={f} r={r} kq={kq} weg={rahmenWeg} />)}
    </>
  );
};

/** Ein Rahmen um einen Beleg (Bildschirm-Koordinaten). */
const RahmenIm: React.FC<{ f: number; r: Rahmen; kq: number; weg: number }> = ({ f, r, kq, weg }) => {
  const p = k(f, r.ab, r.ab + 8, SCHLAG);
  if (p <= 0) return null;
  const kraft = r.art === "kraft";
  const wert = r.art === "wert";
  return (
    <div
      style={{
        position: "absolute", left: r.x * kq, top: r.y * kq, width: r.b * kq, height: r.h * kq, borderRadius: 9,
        // Ein Beleg, der stimmt, ist eine Bestaetigung: Gruen wie die Urteile (Rot heisst nie gut)
        border: `2px solid ${kraft ? F.tick : wert ? GRUEN : F.hellrot}`, background: kraft ? "rgba(255,255,255,0.03)" : wert ? "rgba(52,211,153,0.07)" : "rgba(255,90,79,0.07)",
        opacity: p * (1 - weg), transform: `scale(${1.04 - 0.04 * p})`,
      }}
    >
      {r.etikett === "innen" && r.text ? (
        <span style={{ position: "absolute", right: 6, top: -14, fontSize: 13, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: F.toenung, color: F.tinte, border: `1px solid ${F.hellrot}`, whiteSpace: "nowrap" }}>{r.text}</span>
      ) : null}
    </div>
  );
};

/** Die zwei Handys. Sniixx traegt nach dem Chat die Belege in der App, die nacheinander von unten einwischen. */
const Buehne: React.FC<{ fo: Folge; f: number }> = ({ fo, f }) => {
  const puls = f >= von(fo, "chatbot") && f < von(fo, "fazit") ? 1 + 0.008 * pumpe(f) : 1;
  const kam = kamera(fo.kamera, f);
  const a = fo.chatbot, b = fo.sniixx;
  // Wie weit jeder Bildschirm eingewischt ist: Schirm i ist ab wische[i] ganz oben
  const lage = b.schirme.map((_, i) => (i === 0 ? 0 : k(f, b.wische[i], b.wische[i] + 14, INOUT)));
  // Mit nur einem Bildschirm (Kurzschnitt ohne Beleg) gibt es keinen naechsten: dann bleibt der Chat stehen
  const dy = (i: number) => (i === 0 ? -(lage[1] ?? 0) * SCREEN_H : i + 1 < lage.length ? (1 - lage[i]) * SCREEN_H - lage[i + 1] * SCREEN_H : (1 - lage[i]) * SCREEN_H);
  const zeitIdx = lage.reduce((n, x, i) => (x > 0.5 ? i : n), 0);
  const fazitWeg = k(f, von(fo, "fazit"), von(fo, "fazit") + 12, INOUT);
  const pS = pose(fo.posen.sniixx, f);
  return (
    <AbsoluteFill style={{ transform: `translate(${540 - kam.x * kam.zoom}px, ${960 - kam.y * kam.zoom}px) scale(${kam.zoom * puls})`, transformOrigin: "0 0" }}>
      <Telefon
        f={f} keys={fo.posen.chatbot} zeit={a.zeit} status={a.status}
        schirme={[{ ...a.schirm, ueber: <SchirmUeber f={f} schirm={a.schirm} id="c" rahmenWeg={0} /> }]}
      />
      <Telefon
        f={f} keys={fo.posen.sniixx} zeit={b.zeiten[zeitIdx]} status={b.status}
        schirme={b.schirme.map((x, i) => ({
          ...x, dy: dy(i), sichtbar: Math.abs(dy(i)) < SCREEN_H - 1,
          ueber: <SchirmUeber f={f} schirm={x} id={`s${i}`} rahmenWeg={fazitWeg} />,
        }))}
      />
      {/* Etiketten der Belege rechts neben dem Handy, auf der Hoehe ihres Rahmens */}
      {b.schirme.flatMap((x, si) => (si === 0 ? [] : (x.rahmen ?? []).filter((r) => r.text && r.etikett !== "innen").map((r) => ({ r, q: x.quelle, si })))).map(({ r, q, si }, i) => {
        const pt = aufBild(pS, q.b, r.y + r.h / 2, q);
        const p = k(f, r.ab, r.ab + 8, SCHLAG);
        // Nur solange sein Bildschirm oben steht: der naechste wischt ihn samt Etiketten weg
        const da = Math.min(1, lage[si] * 2) * (1 - Math.min(1, (lage[si + 1] ?? 0) * 2));
        if (p <= 0 || fazitWeg >= 1 || da <= 0) return null;
        const wert = r.art === "wert";
        return (
          <div key={i} style={{ position: "absolute", left: pt.x + 22, top: pt.y - 26, opacity: p * da * (1 - fazitWeg), transform: `translateX(${(1 - p) * 40}px) scale(${0.8 + 0.2 * p})`, transformOrigin: "0 50%" }}>
            <span style={{
              fontSize: 30, fontWeight: 700, padding: "8px 18px", borderRadius: 999, whiteSpace: "nowrap",
              ...(r.art === "kraft" ? { background: F.flaeche2, color: F.grau, border: `1.5px solid ${F.regel}` } : wert ? { background: "rgba(8,32,20,0.94)", color: "#d1fae5", border: `1.5px solid ${GRUEN}` } : { background: F.toenung, color: F.tinte, border: `1.5px solid ${F.hellrot}` }),
            }}>{r.text}</span>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/** Der Haken: die Frage steht ab Bild 0, gross; die Handys steigen auf, «VS» schlägt auf Schlag 2 ein. */
const Haken: React.FC<{ fo: Folge; f: number }> = ({ fo, f }) => {
  if (f > von(fo, "chatbot") + 4) return null;
  const weg = k(f, von(fo, "chatbot") - 18, von(fo, "chatbot") - 2, INOUT);
  const puls = 1 + pumpe(f) * (Math.floor(f / 14) % 4 === 0 ? 0.045 : 0.03) * (1 - weg);
  // Wer antwortet und der Ausschnitt stehen ab Bild 0: in der ersten Sekunde ist die Lage klar (Recherche 02.11.)
  const etikett = 1 - k(f, von(fo, "chatbot") - 20, von(fo, "chatbot") - 8, INOUT);
  // Die Ausschnitte stehen so lange wie moeglich (Pruefer 02.11.: vorher nur 1.1 s bei rund 40 Woertern im Haken)
  const teaser = (1 - k(f, von(fo, "chatbot") - 10, von(fo, "chatbot") - 2, INOUT)) * k(f, 4, 12, SCHLAG);
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 80, top: 214, opacity: 1 - weg, transform: `translateY(${-weg * 60}px)` }}>
        <Dachzeile text={fo.dachzeile} start={-20} groesse={30} />
      </div>
      {/* Die Frage als ruhiger Textkasten, dunkel auf hell: so sieht ein Titel auf TikTok und Instagram aus, keine Untertitel-Animation */}
      <div style={{ position: "absolute", left: 80, top: 268, opacity: 1 - weg, transform: `translateY(${-weg * 90}px) scale(${puls})`, transformOrigin: "0 50%" }}>
        <div style={{ display: "inline-block", background: PAPIER, color: TINTE_HELL, borderRadius: 18, padding: "16px 28px 18px", fontSize: 70, fontWeight: 800, lineHeight: 1.04, letterSpacing: "-0.03em", boxShadow: "0 30px 70px -24px rgba(0,0,0,0.9)" }}>
          {fo.frage.split("|").map((z, i) => <div key={i}>{z.replace(/\*/g, "")}</div>)}
        </div>
      </div>
      {fo.hinweis ? (
        <div style={{ position: "absolute", left: 84, top: 538, fontSize: 26, fontWeight: 600, color: F.grau, opacity: 1 - weg, whiteSpace: "nowrap" }}>{fo.hinweis}</div>
      ) : null}
      {fo.hakenHinweis ? (
        <div style={{ position: "absolute", left: 80, top: 582, opacity: 1 - weg, fontSize: 28, fontWeight: 700, color: F.tinte, background: "rgba(43,30,28,0.96)", border: `1.5px solid ${F.regel}`, borderRadius: 999, padding: "6px 18px", whiteSpace: "nowrap" }}>{fo.hakenHinweis}</div>
      ) : null}
      {[
        { cx: 268, text: "Chatbot", zusatz: "so, wie Fynn ihn nutzt", grund: F.flaeche2, farbe: F.tinteWeich, seite: "chatbot" as const },
        { cx: 732, text: "Sniixx Coach", zusatz: "Fynns eigenes Konto", grund: F.rot, farbe: F.weiss, seite: "sniixx" as const },
      ].map((e) => (
        <React.Fragment key={e.text}>
          <div style={{ position: "absolute", left: e.cx, top: 648, transform: `translateX(-50%) translateY(${(1 - etikett) * 20}px)`, opacity: etikett, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: e.farbe, background: e.grund, padding: "10px 22px", borderRadius: 999, whiteSpace: "nowrap" }}>{e.text}</span>
            <span style={{ fontSize: 26, fontWeight: 600, color: F.grau, whiteSpace: "nowrap" }}>{e.zusatz}</span>
          </div>
          {fo.teaser ? (
            <div style={{
              position: "absolute", left: e.cx, top: 1276, width: 420, transform: `translateX(-50%) translateY(${(1 - teaser) * 30}px) scale(${0.9 + 0.1 * teaser})`, opacity: teaser,
              textAlign: "center", fontSize: 34, fontWeight: 800, lineHeight: 1.12, letterSpacing: "-0.015em", color: F.tinte,
              background: "rgba(26,15,14,0.94)", border: `2px solid ${e.seite === "sniixx" ? F.hellrot : F.regel}`, borderRadius: 18, padding: "16px 20px",
              boxShadow: "0 24px 50px -18px rgba(0,0,0,0.9)",
            }}>
              «{ohneUmbruchInZahlen(fo.teaser[e.seite])}»
            </div>
          ) : null}
        </React.Fragment>
      ))}
      <Vs f={f} ab={VS_AB} x={500} y={1110} aus={von(fo, "chatbot") - 16} />
    </AbsoluteFill>
  );
};

/** Oben: die Frage klein (oder bei den Belegen der Kopf), darunter, wer antwortet. */
const Kopf: React.FC<{ fo: Folge; f: number }> = ({ fo, f }) => {
  const vc = von(fo, "chatbot"), vs = von(fo, "sniixx");
  const da = k(f, vc - 4, vc + 10) * (1 - k(f, von(fo, "fazit"), von(fo, "fazit") + 12, INOUT));
  if (da <= 0) return null;
  const B = fo.beweisKopf.ab;
  const frage = 1 - k(f, B, B + 10, INOUT);
  const plan = k(f, B + 6, B + 18);
  const chatbot = 1 - k(f, vs - 10, vs, INOUT);
  const sniixx = k(f, vs, vs + 12);
  return (
    <AbsoluteFill style={{ opacity: da }}>
      {/* Wenn die Kamera aufs Handy fährt, steht der Kopf auf einem dunklen Verlauf */}
      <div style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 470, background: `linear-gradient(180deg, ${F.russTief} 0%, ${F.russTief} 74%, rgba(18,10,9,0) 100%)` }} />
      <div style={{ position: "absolute", left: 80, top: 204, fontSize: 40, fontWeight: 700, color: F.tinte, letterSpacing: "-0.015em", opacity: frage, whiteSpace: "nowrap" }}>
        {fo.frageKurz}
      </div>
      <div style={{ position: "absolute", left: 80, top: 204, opacity: plan, transform: `translateY(${(1 - plan) * 16}px)` }}>
        <Zeile text={fo.beweisKopf.text} start={B + 4} groesse={40} gewicht={700} stagger={1.4} dauer={12} laufweite={-0.015} />
      </div>
      {chatbot > 0 && <Etikett text="Chatbot" farbe={F.tinteWeich} grund={F.flaeche2} o={chatbot} zusatz="so, wie Fynn ihn nutzt" />}
      {chatbot > 0 && fo.kopfHinweis?.chatbot ? <HinweisChip text={fo.kopfHinweis.chatbot} o={chatbot} /> : null}
      {sniixx > 0 && fo.kopfHinweis?.sniixx ? <HinweisChip text={fo.kopfHinweis.sniixx} o={sniixx * frage} /> : null}
      {/* Auch auf Plan, Dashboard und Analyse stehen Fynns echte Daten (Spielregel 5) */}
      {plan > 0 ? <div style={{ position: "absolute", left: 80, top: 262, fontSize: 26, fontWeight: 600, color: F.grau, opacity: plan, whiteSpace: "nowrap" }}>Sniixx-App · Fynns eigenes Konto</div> : null}
      {sniixx > 0 && <Etikett text="Sniixx Coach" farbe={F.weiss} grund={F.rot} o={sniixx * frage} zusatz="Fynns eigenes Konto" />}
    </AbsoluteFill>
  );
};

/** Ein kleiner Hinweis unter dem Etikett oben, auf eigenem Grund (über der abgedunkelten Antwort sonst kaum lesbar). */
const HinweisChip: React.FC<{ text: string; o: number }> = ({ text, o }) => (
  <div style={{ position: "absolute", left: 160, top: 326, opacity: o, fontSize: 28, fontWeight: 700, color: F.tinte, background: "rgba(43,30,28,0.96)", border: `1.5px solid ${F.regel}`, borderRadius: 999, padding: "5px 16px", whiteSpace: "nowrap" }}>{text}</div>
);

/** Zitate, Faktenkarten, Urteile, Zeitraffer und der Zähler bei den Belegen. */
const Beiwerk: React.FC<{ fo: Folge; f: number }> = ({ fo, f }) => (
  <AbsoluteFill>
    {fo.zeitraffer.map(([a, b], i) => <Zeitraffer key={i} f={f} ab={a} bis={b} x={186} y={1376} />)}
    {fo.zitate.chatbot.map((z, i) => <Zitatkarte key={`c${i}`} f={f} {...z} akzent={F.blass} wer="Chatbot" />)}
    {fo.zitate.sniixx.map((z, i) => <Zitatkarte key={`s${i}`} f={f} {...z} akzent={F.hellrot} wer="Sniixx Coach" />)}
    {fo.karten.map((x, i) => <Faktenkarte key={`k${i}`} f={f} {...x} />)}
    {fo.stempel.chatbot.map((x, i) => <Urteil key={`uc${i}`} f={f} ab={x.ab} text={x.text} y={x.y} bis={von(fo, "sniixx") - 10} />)}
    {fo.stempel.sniixx.map((x, i) => <Urteil key={`us${i}`} f={f} ab={x.ab} text={x.text} y={x.y} bis={fo.beweisKopf.ab - 10} />)}
    {fo.zaehler ? <Zaehler fo={fo} f={f} /> : null}
  </AbsoluteFill>
);

/**
 * Ein Wert aus der App, kein Zitat: grosse Zahl in Weiss (Rot heisst nie gut),
 * darüber was es ist, darunter woher. Springt auf dem Schlag ein.
 */
const Faktenkarte: React.FC<{ f: number; ab: number; bis: number; x: number; y: number; breite: number; titel: string; wert: string; quelle: string }> = ({ f, ab, bis, x, y, breite, titel, wert, quelle }) => {
  if (f < ab || f > bis + 10) return null;
  const p = k(f, ab, ab + 9, SCHLAG);
  const raus = k(f, bis, bis + 8, INOUT);
  const zittern = f - ab < 6 ? Math.sin((f - ab) * 2.7) * (6 - (f - ab)) * 1.2 : 0;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: breite, fontFamily: SCHRIFT, transform: `translate(${zittern}px, ${raus * -26}px) scale(${1.25 - 0.25 * p})`, transformOrigin: "50% 50%", opacity: Math.min(1, p * 1.5) * (1 - raus) }}>
      <div style={{ background: PAPIER, borderRadius: 20, padding: "22px 30px 24px", boxShadow: "0 30px 70px -20px rgba(0,0,0,0.9)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 28, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: GRAU_HELL }}>
          <svg width={28} height={28} viewBox="0 0 28 28"><circle cx={14} cy={14} r={13} fill="none" stroke={GRAU_HELL} strokeWidth={2.4} /><path d="M14 12.5v7" stroke={GRAU_HELL} strokeWidth={2.6} strokeLinecap="round" /><circle cx={14} cy={8.6} r={1.7} fill={GRAU_HELL} /></svg>
          {titel}
        </div>
        <div style={{ fontSize: 112, fontWeight: 800, lineHeight: 1.0, letterSpacing: "-0.035em", color: TINTE_HELL, marginTop: 8 }}>{ohneUmbruchInZahlen(wert)}</div>
        <div style={{ fontSize: 24, fontWeight: 600, color: GRAU_HELL, marginTop: 10 }}>{quelle}</div>
      </div>
    </div>
  );
};

const Zaehler: React.FC<{ fo: Folge; f: number }> = ({ fo, f }) => {
  const z = fo.zaehler!;
  if (f < z.ab) return null;
  const p = k(f, z.ab, z.ab + 9, SCHLAG);
  const weg = k(f, von(fo, "fazit"), von(fo, "fazit") + 10, INOUT);
  return (
    <div style={{ position: "absolute", left: 460, top: z.y ?? 392, transform: `translateX(-50%) scale(${(1.5 - 0.5 * p) * (1 - weg * 0.2)})`, opacity: Math.min(1, p * 1.4) * (1 - weg) }}>
      <div style={{ fontSize: 40, fontWeight: 800, color: F.tinte, background: "rgba(26,15,14,0.95)", border: `2px solid ${F.hellrot}`, padding: "14px 30px", borderRadius: 999, whiteSpace: "nowrap", letterSpacing: "-0.01em", boxShadow: "0 24px 50px -18px rgba(0,0,0,0.9)" }}>
        {z.text}
      </div>
    </div>
  );
};

/** Das Fazit, Satz für Satz auf den Schlägen; darunter die Frage an die Kommentare. */
const Fazit: React.FC<{ fo: Folge; f: number }> = ({ fo, f }) => {
  const E = fo.ende;
  if (f < von(fo, "fazit") - 2 || f > E.ab + 10) return null;
  const weg = k(f, E.ab - 2, E.ab + 8, INOUT);
  const puls = 1 + 0.018 * pumpe(f);
  const frage = E.frage && E.frageAb !== undefined ? k(f, E.frageAb, E.frageAb + 10, SCHLAG) : 0;
  return (
    <AbsoluteFill style={{ opacity: 1 - weg, transform: `scale(${puls}) translateY(${-weg * 40}px)`, transformOrigin: "80px 900px" }}>
      {fo.fazit.map((z, i) => (
        <div key={i} style={{ position: "absolute", left: 80, top: z.y }}>
          <Zeile text={z.text} start={z.ab} groesse={z.groesse} gewicht={z.farbe === "grau" ? 700 : 800} farbe={z.farbe === "grau" ? F.grau : undefined} zeilenhoehe={1.04} />
        </div>
      ))}
      {frage > 0 ? (
        <div style={{ position: "absolute", left: 80, top: E.frageY ?? 1200, opacity: frage, transform: `translateY(${(1 - frage) * 24}px) scale(${0.9 + 0.1 * frage})`, transformOrigin: "0 50%" }}>
          <div style={{ display: "inline-block", background: PAPIER, color: TINTE_HELL, borderRadius: 16, padding: "14px 26px 16px", fontSize: 48, fontWeight: 800, letterSpacing: "-0.02em", boxShadow: "0 24px 60px -20px rgba(0,0,0,0.9)" }}>{E.frage}</div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

/**
 * Der Schluss, kurz und ohne Abspann (Recherche 02.11.: hart enden lädt zum
 * Nochmal-Schauen ein): Zeichen und Wortmarke, die nächste Frage der Serie,
 * sniixx.com. Das Video endet auf dem letzten Bild.
 */
const Ende: React.FC<{ fo: Folge; f: number }> = ({ fo, f }) => {
  const E = fo.ende;
  if (f < E.ab - 1) return null;
  const l = f - E.ab;
  const ein = k(l, 0, 10, SCHLAG);
  const naechste = k(f, E.knopf, E.knopf + 10, SCHLAG);
  const adresse = k(f, E.bio, E.bio + 8, SCHLAG);
  const kachel = 96;
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 80, top: 600, display: "flex", alignItems: "center", gap: Math.round(kachel * 0.34), opacity: ein, transform: `translateY(${(1 - ein) * 30}px)` }}>
        <Zeichen groesse={kachel} />
        <Wortmarke hoehe={Math.round(kachel / 1.149)} />
      </div>
      {E.naechste ? (
        <div style={{ position: "absolute", left: 80, top: 800, width: 860, opacity: naechste, transform: `translateY(${(1 - naechste) * 24}px)` }}>
          <Dachzeile text="Nächste Folge" start={E.knopf - 4} groesse={30} />
          <div style={{ marginTop: 22, fontSize: 64, fontWeight: 800, lineHeight: 1.06, letterSpacing: "-0.03em", color: F.tinte }}>{E.naechste}</div>
        </div>
      ) : null}
      <div style={{ position: "absolute", left: 80, top: 1180, display: "flex", alignItems: "center", gap: 22, opacity: adresse, transform: `translateX(${(1 - adresse) * -20}px)` }}>
        <div style={{ background: F.rot, color: F.weiss, fontWeight: 700, fontSize: 40, padding: "16px 30px", borderRadius: 14 }}>sniixx.com</div>
        <div style={{ fontSize: 32, fontWeight: 700, color: F.tinte, border: `2px solid ${F.regel}`, padding: "10px 22px", borderRadius: 999, whiteSpace: "nowrap" }}>Link in Bio</div>
      </div>
    </AbsoluteFill>
  );
};
