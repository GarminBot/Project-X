import React from "react";
import { Img, interpolate, OffthreadVideo, Sequence, staticFile } from "remotion";
import { Handy, SCREEN_W } from "../bausteine/Handy";
import { AUS, F, INOUT, SCHLAG, SCHRIFT } from "../marke";
import type { Pose } from "./folge5";
import { ORIGINAL, WHATSAPP, type Quelle } from "./quelle";
import { FPS, lies, type Punkt } from "./takt";

export { ORIGINAL, WHATSAPP, type Quelle };
/** Aufnahme-Pixel -> Bildschirm-Pixel des Handys (390 breit). */
export const kFuer = (q: Quelle) => SCREEN_W / q.b;
/** Folge 5 rechnet in der WhatsApp-Fassung. */
export const QUELLE_B = WHATSAPP.b;
export const QUELLE_H = WHATSAPP.h;
export const K = kFuer(WHATSAPP);
/** Groessen, die im Bildschirm gleich bleiben sollen (Band, Strich), sind in WhatsApp-Pixeln gemessen. */
const E = kFuer(WHATSAPP);

const klemm = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
/** Zeigt auf jedem Bildschirm Datei, Sekunde und Bild der Aufnahme (zum Abgleichen). */
const DEBUG = false;
export const k = (f: number, a: number, b: number, easing = AUS) => interpolate(f, [a, b], [0, 1], { ...klemm, easing });

/** Pose eines Handys auf diesem Bild: zwischen den Schluesseln mit der Marken-Kurve. */
export function pose(keys: Pose[], f: number) {
  const voll = (p: Pose) => ({ cx: p.cx, top: p.top, w: p.w, rot: p.rot ?? 0, o: p.o ?? 1, blur: p.blur ?? 0 });
  if (f <= keys[0].f) return voll(keys[0]);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (f <= b.f) {
      const t = INOUT((f - a.f) / (b.f - a.f));
      const va = voll(a), vb = voll(b);
      // Fehlende Werte im Ziel uebernehmen den Stand davor
      const z = { cx: b.cx, top: b.top, w: b.w, rot: b.rot ?? va.rot, o: b.o ?? va.o, blur: b.blur ?? va.blur };
      return {
        cx: va.cx + (z.cx - va.cx) * t, top: va.top + (z.top - va.top) * t, w: va.w + (z.w - va.w) * t,
        rot: va.rot + (z.rot - va.rot) * t, o: va.o + (z.o - va.o) * t, blur: va.blur + (z.blur - va.blur) * t,
      };
    }
  }
  return voll(keys[keys.length - 1]);
}

/** Wo ein Punkt der Aufnahme auf dem Bild landet, fuer ein Handy in dieser Pose. */
export function aufBild(p: ReturnType<typeof pose>, x: number, y: number, q: Quelle = WHATSAPP) {
  const rand = p.w * 0.034;
  const s = (p.w - 2 * rand) / SCREEN_W;
  const kq = kFuer(q);
  return { x: p.cx - p.w / 2 + rand + x * kq * s, y: p.top + rand + y * kq * s, s: kq * s };
}

/**
 * Ein Handy mit einer Aufnahme: die Zeitkarte (`spur`, Bild -> Sekunde)
 * waehlt das Bild der Aufnahme, je Bild neu — so gehen Zeitraffer,
 * Halten und Spruenge mit einer einzigen Mechanik. Die echte Statusleiste
 * (Uhr, Aufnahme-Punkt) deckt ein Streifen im Grund der App ab; darueber
 * zeichnet das Handy seine eigene.
 */
export const Telefon: React.FC<{
  f: number;
  keys: Pose[];
  zeit: string;
  status: string;
  /** Die Bildschirme: jeder mit eigener Aufnahme und eigenem Versatz (fuer Wischen). `bild` statt einer Spur: ein Standbild (Bildschirmfoto). */
  schirme: { datei: string; spur?: readonly Punkt[]; bild?: boolean; quelle?: Quelle; dy?: number; sichtbar?: boolean; ueber?: React.ReactNode }[];
  ueberAlles?: React.ReactNode;
}> = ({ f, keys, zeit, status, schirme, ueberAlles }) => {
  const p = pose(keys, f);
  const q = pose(keys, f - 1);
  // Bewegungsunschaerfe aus der Geschwindigkeit; ein Sprung ueber mehr als 300 px ist ein harter Schnitt, keine Bewegung
  const tempo = Math.hypot(p.cx - q.cx, p.top - q.top);
  const unschaerfe = (tempo > 300 ? 0 : Math.min(14, tempo / 9)) + p.blur;
  // Ausserhalb des Bildes oder unsichtbar: gar nicht zeichnen (spart das Dekodieren)
  if (p.o <= 0.005 || p.cx + p.w / 2 < -40 || p.cx - p.w / 2 > 1120) return null;
  return (
    <div style={{ position: "absolute", left: p.cx - p.w / 2, top: p.top, width: p.w, perspective: 2000, opacity: p.o }}>
      <div style={{ transform: `rotateY(${p.rot}deg)`, transformOrigin: "50% 40%", filter: unschaerfe > 0.3 ? `blur(${unschaerfe.toFixed(1)}px)` : undefined }}>
        <Handy breite={p.w} zeit={zeit} statusFarbe={status}>
          {schirme.filter((x) => x.sichtbar !== false).map((x, i) => {
            const q = x.quelle ?? WHATSAPP;
            const hoehe = q.h * kFuer(q);
            const t = x.spur ? lies(x.spur, f) : 0;
            return (
              <div key={i} style={{ position: "absolute", left: 0, top: x.dy ?? 0, width: SCREEN_W, height: 844, overflow: "hidden" }}>
                {x.bild ? (
                  <Img src={staticFile(x.datei)} style={{ position: "absolute", left: 0, top: 0, width: SCREEN_W, height: hoehe }} />
                ) : (
                  /* Nicht <Freeze>: das kappt das Bild auf die Laenge der Komposition (28 s) — Sekunde 52
                     der Aufnahme wurde so stillschweigend zu 27.97. Stattdessen beginnt auf jedem Bild
                     eine Sequenz, die die Aufnahme ab genau dieser Stelle zeigt. */
                  <Sequence from={f} durationInFrames={1} layout="none">
                    <OffthreadVideo src={staticFile(x.datei)} startFrom={Math.max(0, Math.round(t * FPS))} muted style={{ position: "absolute", left: 0, top: 0, width: SCREEN_W, height: hoehe }} />
                  </Sequence>
                )}
                <div style={{ position: "absolute", left: 0, top: 0, width: SCREEN_W, height: 64, background: status }} />
                {x.ueber}
                {DEBUG ? <div style={{ position: "absolute", left: 4, top: 60, fontSize: 14, color: "#0f0", background: "#000" }}>{`${x.datei} t=${t.toFixed(3)} bild=${Math.round(t * FPS)} f=${f}`}</div> : null}
              </div>
            );
          })}
          {ueberAlles}
        </Handy>
      </div>
    </div>
  );
};

/**
 * Markierte Stellen in einer Aufnahme (Koordinaten der Aufnahme): der Rest
 * wird abgedunkelt, unter den Zeilen streicht eine rote Linie durch. Liegt im
 * Bildschirm des Handys (Koordinaten 390 breit).
 */
export const Markierung: React.FC<{ f: number; ab: number; bis: number; zeilen: readonly (readonly [number, number, number])[]; id: string; quelle?: Quelle }> = ({ f, ab, bis, zeilen, id, quelle = WHATSAPP }) => {
  const an = k(f, ab, ab + 8) * (1 - k(f, bis - 6, bis));
  if (an <= 0) return null;
  const kq = kFuer(quelle);
  const H = quelle.h * kq;
  return (
    <svg width={SCREEN_W} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
      <defs>
        <mask id={`m${id}`}>
          <rect x={0} y={0} width={SCREEN_W} height={H} fill="#fff" />
          {zeilen.map(([y, x0, x1], i) => (
            <rect key={i} x={x0 * kq - 6 * E} y={y * kq - 11 * E} width={(x1 - x0) * kq + 12 * E} height={22 * E} rx={5} fill="#000" />
          ))}
        </mask>
      </defs>
      <rect x={0} y={66} width={SCREEN_W} height={H - 66} fill="rgba(10,5,5,0.66)" mask={`url(#m${id})`} opacity={an} />
      {zeilen.map(([y, x0, x1], i) => {
        const p = k(f, ab + 4 + i * 4, ab + 14 + i * 4, INOUT) * (1 - k(f, bis - 6, bis));
        return <rect key={i} x={x0 * kq} y={y * kq + 8.5 * E} width={(x1 - x0) * kq * p} height={2.4 * E} rx={1.2} fill={F.hellrot} />;
      })}
    </svg>
  );
};

/**
 * Mehrere markierte Stellen auf einem Bildschirm mit EINER Abdunkelung: jede
 * Stelle hellt ihre Zeilen in der gemeinsamen Maske auf. Als getrennte
 * Markierungen dunkelten sie sich gegenseitig ab (gemessen 02.11.: «57–60 km
 * Laufen» fiel von Helligkeit 250 auf 89, sobald «Schreib mir …» dazukam).
 */
export const Markierungen: React.FC<{
  f: number; id: string; quelle?: Quelle;
  stellen: readonly { ab: number; bis: number; zeilen: readonly (readonly [number, number, number])[] }[];
}> = ({ f, stellen, id, quelle = WHATSAPP }) => {
  const an = stellen.map((x) => k(f, x.ab, x.ab + 8) * (1 - k(f, x.bis - 6, x.bis)));
  const dunkel = Math.max(0, ...an);
  if (dunkel <= 0) return null;
  const kq = kFuer(quelle);
  const H = quelle.h * kq;
  return (
    <svg width={SCREEN_W} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
      <defs>
        <mask id={`m${id}`}>
          <rect x={0} y={0} width={SCREEN_W} height={H} fill="#fff" />
          {stellen.map((x, si) => (an[si] > 0 ? x.zeilen.map(([y, x0, x1], i) => (
            <rect key={`${si}-${i}`} x={x0 * kq - 6 * E} y={y * kq - 11 * E} width={(x1 - x0) * kq + 12 * E} height={22 * E} rx={5} fill="#000" fillOpacity={an[si] / dunkel} />
          )) : null))}
        </mask>
      </defs>
      <rect x={0} y={66} width={SCREEN_W} height={H - 66} fill="rgba(10,5,5,0.66)" mask={`url(#m${id})`} opacity={dunkel} />
      {stellen.map((x, si) => x.zeilen.map(([y, x0, x1], i) => {
        const p = k(f, x.ab + 4 + i * 4, x.ab + 14 + i * 4, INOUT) * (1 - k(f, x.bis - 6, x.bis));
        return p > 0 ? <rect key={`u${si}-${i}`} x={x0 * kq} y={y * kq + 8.5 * E} width={(x1 - x0) * kq * p} height={2.4 * E} rx={1.2} fill={F.hellrot} /> : null;
      }))}
    </svg>
  );
};

/** «50–70 km» und «85–90 %» brechen nie um (sonst stand «50-» am Zeilenende). */
export const ohneUmbruchInZahlen = (t: string) => t.replace(/(\d)–(\d)/g, "$1–⁠$2").replace(/(\d) (%|km|Min)/g, "$1 $2");

/** Ein woertliches Zitat aus einer Antwort: Karte mit Akzentstrich, springt auf dem Schlag ein. */
export const Zitatkarte: React.FC<{
  f: number; ab: number; bis: number; x: number; y: number; breite: number; text: string; seite: "links" | "rechts"; akzent: string; wer: string;
}> = ({ f, ab, bis, x, y, breite, text, seite, akzent, wer }) => {
  if (f < ab || f > bis + 10) return null;
  const p = k(f, ab, ab + 9, SCHLAG);
  const raus = k(f, bis, bis + 8, INOUT);
  const dreh = (seite === "links" ? -1.6 : 1.6) * (1 - raus * 0.5);
  return (
    <div
      style={{
        position: "absolute", left: x, top: y, width: breite, fontFamily: SCHRIFT,
        transform: `translate(${(seite === "links" ? -1 : 1) * (1 - p) * 60}px, ${raus * -26}px) scale(${0.86 + 0.14 * p}) rotate(${dreh}deg)`,
        transformOrigin: seite === "links" ? "0% 50%" : "100% 50%", opacity: p * (1 - raus),
      }}
    >
      <div
        style={{
          background: "rgba(35,23,21,0.96)", border: `1.5px solid ${F.linie}`, borderRadius: 18, padding: "22px 28px 24px 34px",
          position: "relative", boxShadow: "0 28px 60px -20px rgba(0,0,0,0.85)",
        }}
      >
        <div style={{ position: "absolute", left: 0, top: 18, bottom: 18, width: 7, borderRadius: 4, background: akzent }} />
        <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: F.blass, marginBottom: 8 }}>{wer}</div>
        <div style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.14, letterSpacing: "-0.015em", color: F.tinte }}>«{ohneUmbruchInZahlen(text)}»</div>
      </div>
    </div>
  );
};

/** Das Urteil: ein Stempel mit Haken, gruen (Positives in Emerald, Rot heisst nie gut). */
export const Urteil: React.FC<{ f: number; ab: number; text: string; y: number; bis?: number }> = ({ f, ab, text, y, bis = 1e6 }) => {
  if (f < ab || f > bis + 8) return null;
  const p = k(f, ab, ab + 8, SCHLAG);
  const raus = k(f, bis, bis + 8, INOUT);
  const zittern = f - ab < 6 ? Math.sin((f - ab) * 2.7) * (6 - (f - ab)) * 1.4 : 0;
  return (
    <div
      style={{
        position: "absolute", right: 150, top: y, fontFamily: SCHRIFT, display: "flex", alignItems: "center", gap: 16,
        padding: "14px 26px 14px 16px", borderRadius: 999, background: "rgba(8,32,20,0.94)", border: "2.5px solid #34d399",
        transform: `translate(${zittern}px, ${raus * -20}px) scale(${1.7 - 0.7 * p}) rotate(${-5 + 2 * p}deg)`, transformOrigin: "100% 50%",
        opacity: Math.min(1, p * 1.4) * (1 - raus), boxShadow: "0 18px 40px -16px rgba(0,0,0,0.9)",
      }}
    >
      <svg width={42} height={42} viewBox="0 0 42 42">
        <circle cx={21} cy={21} r={21} fill="#34d399" />
        <path d="M12 21.5l6 6 12-13" fill="none" stroke="#062514" strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span style={{ fontSize: 38, fontWeight: 700, color: "#d1fae5", letterSpacing: "-0.01em", whiteSpace: "nowrap" }}>{text}</span>
    </div>
  );
};

/** Ein Etikett ueber dem Handy: wer antwortet. */
export const Etikett: React.FC<{ text: string; farbe: string; grund: string; zusatz?: string; o?: number; x?: number; y?: number }> = ({ text, farbe, grund, zusatz, o = 1, x = 160, y = 266 }) => (
  <div style={{ position: "absolute", left: x, top: y, display: "flex", alignItems: "center", gap: 18, opacity: o, fontFamily: SCHRIFT }}>
    <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: farbe, background: grund, padding: "8px 18px", borderRadius: 999 }}>{text}</span>
    {zusatz && <span style={{ fontSize: 26, fontWeight: 600, color: F.blass }}>{zusatz}</span>}
  </div>
);

/** Zeitraffer offen sagen: ein kleines Etikett mit Vorspul-Zeichen. */
export const Zeitraffer: React.FC<{ f: number; ab: number; bis: number; x: number; y: number }> = ({ f, ab, bis, x, y }) => {
  const o = k(f, ab, ab + 5) * (1 - k(f, bis, bis + 5));
  if (o <= 0) return null;
  const blink = 0.75 + 0.25 * Math.sin(f * 0.6);
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: o, display: "flex", alignItems: "center", gap: 12, fontFamily: SCHRIFT, background: "rgba(18,10,9,0.86)", border: `1.5px solid ${F.regel}`, padding: "8px 18px 8px 14px", borderRadius: 999 }}>
      <svg width={34} height={22} viewBox="0 0 34 22" style={{ opacity: blink }}>
        <path d="M2 2l14 9-14 9zM17 2l14 9-14 9z" fill={F.tinte} />
      </svg>
      <span style={{ fontSize: 30, fontWeight: 600, color: F.tinte, letterSpacing: "0.02em" }}>Zeitraffer</span>
    </div>
  );
};

/** «VS» zwischen den Handys: schlaegt ein, ein Ring laeuft aus. */
export const Vs: React.FC<{ f: number; ab: number; x: number; y: number; aus: number }> = ({ f, ab, x, y, aus }) => {
  if (f < ab - 1) return null;
  const p = k(f, ab, ab + 8, SCHLAG);
  const ring = k(f, ab, ab + 18);
  const weg = k(f, aus, aus + 10, INOUT);
  const d = 176;
  return (
    <div style={{ position: "absolute", left: x - d / 2, top: y - d / 2, width: d, height: d, opacity: 1 - weg, transform: `scale(${(2.2 - 1.2 * p) * (1 - weg * 0.4)})` }}>
      <div style={{ position: "absolute", inset: -ring * 120, borderRadius: "50%", border: `${6 * (1 - ring)}px solid ${F.hellrot}`, opacity: 1 - ring }} />
      <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: F.rot, boxShadow: "0 0 0 10px rgba(26,15,14,0.9), 0 30px 70px -20px rgba(217,43,32,0.7)", display: "flex", alignItems: "center", justifyContent: "center", opacity: Math.min(1, p * 2) }}>
        <span style={{ fontFamily: SCHRIFT, fontWeight: 800, fontSize: 78, color: F.weiss, letterSpacing: "-0.04em", fontStyle: "italic" }}>VS</span>
      </div>
    </div>
  );
};

/** Ein Leuchten hinter der Buehne, das langsam wandert. */
export const Leuchten: React.FC<{ f: number; x: number; y: number; staerke?: number }> = ({ f, x, y, staerke = 1 }) => {
  const dx = Math.sin(f / 70) * 60;
  const dy = Math.cos(f / 90) * 40;
  return (
    <div
      style={{
        position: "absolute", left: x + dx - 700, top: y + dy - 700, width: 1400, height: 1400, borderRadius: "50%",
        background: `radial-gradient(circle, rgba(217,43,32,${0.2 * staerke}) 0%, rgba(217,43,32,${0.07 * staerke}) 38%, rgba(217,43,32,0) 68%)`,
      }}
    />
  );
};
