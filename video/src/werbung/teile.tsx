import React from "react";
import { AbsoluteFill, Img, OffthreadVideo, Sequence, interpolate, random, staticFile, useCurrentFrame } from "remotion";
import { B, H } from "./schnitt";
import { Logo } from "./logo";

export const ROT = "#d92b20";
export const ROT_HELL = "#ff4a3d"; // Rot als Text auf Schwarz, wie auf der Testwebsite
export const SCHWARZ = "#0a0a0a";
export const WEISS = "#f4f4f2";
export const PLAKAT: React.CSSProperties = { fontFamily: "Teko", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.005em", lineHeight: 0.8 };
export const TEXT: React.CSSProperties = { fontFamily: "Saira", fontWeight: 500, lineHeight: 1.22 };
/** Der sichere Bereich von Reels und Storys: links 60, oben 270, unten bis 1250, rechts bis 850. */
export const RAND = 60;
const NEIGUNG = Math.tan((14 * Math.PI) / 180);
const klemme = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const aus = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 4);

/** Ein Stueck im Bild; auf jedem Schlag (puls) ein kleiner Ruck nach vorn. */
export const Szene: React.FC<{ id: string; ab: number; bis: number; puls?: number[]; zoom?: [number, number]; mitte?: string; stoss?: number }> = ({ id, ab, bis, puls = [], zoom = [1, 1.04], mitte = "50% 40%", stoss = 0.035 }) => (
  <Sequence from={ab} durationInFrames={bis - ab} layout="none">
    <Bewegt id={id} dauer={bis - ab} puls={puls.map((p) => p - ab)} zoom={zoom} mitte={mitte} stoss={stoss} />
  </Sequence>
);
const Bewegt: React.FC<{ id: string; dauer: number; puls: number[]; zoom: [number, number]; mitte: string; stoss: number }> = ({ id, dauer, puls, zoom, mitte, stoss }) => {
  const f = useCurrentFrame();
  const letzter = Math.max(-99, ...puls.filter((p) => p <= f));
  const ruck = stoss * Math.exp(-(f - letzter) / 2.6);
  const s = interpolate(f, [0, dauer], zoom) + ruck;
  return (
    <AbsoluteFill style={{ background: SCHWARZ }}>
      <OffthreadVideo src={staticFile(`werbung/clip/${id}.mp4`)} muted style={{ width: B, height: H, objectFit: "cover", transform: `scale(${s})`, transformOrigin: mitte }} />
    </AbsoluteFill>
  );
};

/** Alles rechts einer 14°-Kante; x ist die Kante auf halber Hoehe. */
export const rechtsVon = (x: number) => { const d = (H / 2) * NEIGUNG; return `polygon(${x + d}px 0px, ${B + 600}px 0px, ${B + 600}px ${H}px, ${x - d}px ${H}px)`; };
/** Die Kante selbst als schmaler roter Strich. */
export const Kante: React.FC<{ x: number; breite?: number }> = ({ x, breite = 10 }) => (
  <div style={{ position: "absolute", left: x - breite / 2, top: -20, width: breite, height: H + 40, background: ROT, transform: "skewX(-14deg)" }} />
);

/** Lesbarkeit: ein Verlauf von unten, dort wo die Titel stehen. */
export const Grund: React.FC<{ hell?: boolean; stark?: number; von?: number; bis?: number; oben?: boolean }> = ({ hell, stark = 0.72, von = 38, bis = 65, oben }) => {
  const c = hell ? "244,244,242" : "6,6,6", a = (x: number) => `rgba(${c},${x})`;
  return <AbsoluteFill style={{ background: `linear-gradient(to bottom, ${oben ? `${a(0.62)} 0%, ${a(0.5)} 14%, ${a(0)} 25%,` : ""} ${a(0)} ${von}%, ${a(stark * 0.8)} ${von + (bis - von) * 0.55}%, ${a(stark * 0.8)} ${bis}%, ${a(stark * 0.2)} ${bis + 7}%, ${a(0)} 100%)` }} />;
};

/** Breite einer Zeile in Teko 600, Versalien (an gerenderten Zeilen gemessen, eher zu gross als zu klein). */
const zeilenBreite = (t: string, gr: number) => gr * [...t.toUpperCase()].reduce((s, c) => s + (" .,:".includes(c) ? 0.2 : c === "I" ? 0.22 : c === "M" || c === "W" ? 0.6 : 0.46), 0);

/** luft: Abstand nach oben, wenn die Zeile einen Umlaut traegt (die Punkte ragen sonst in die Zeile darueber) */
export type Zeile = { t: string; ab: number; gr: number; farbe?: string; luft?: number };
/** Titelzeilen, die auf den Schlag einschlagen. unten = Unterkante des Blocks. */
export const Titel: React.FC<{ zeilen: Zeile[]; bis: number; unten?: number; farbe?: string; links?: number }> = ({ zeilen, bis, unten = 1250, farbe = WEISS, links = RAND }) => {
  const f = useCurrentFrame();
  if (f < zeilen[0].ab || f >= bis) return null;
  return (
    <div style={{ position: "absolute", left: links, top: 0, height: unten, display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "flex-start" }}>
      {zeilen.map((z, i) => {
        const d = f - z.ab;
        // Zeilen ab Bild 0 stehen sofort: das erste Bild ist das Vorschaubild
        // Der Ueberschwinger darf eine breite Zeile nicht aus dem Bild druecken
        const s = z.ab === 0 ? 1 : Math.max(1, Math.min(1 + 0.13 * Math.exp(-Math.max(0, d) / 1.4), 955 / zeilenBreite(z.t, z.gr)));
        const wackel = z.ab > 0 && d >= 0 && d < 5 ? (random(`w${i}-${d}`) - 0.5) * 10 * (1 - d / 5) : 0;
        return (
          <div key={i} style={{ ...PLAKAT, fontSize: z.gr, color: z.farbe ?? farbe, whiteSpace: "pre", opacity: d < 0 ? 0 : 1, transform: `translate(${wackel}px, ${-wackel * 0.6}px) scale(${s})`, transformOrigin: "0% 60%", height: z.gr * 0.78, marginTop: z.luft, paddingTop: z.gr * 0.06 }}>
            {z.t}
          </div>
        );
      })}
    </div>
  );
};

/** Kleine schraege Marke mit Text (Tag, Zeit, Zaehler). */
export const Marke: React.FC<{ t: string; ab: number; bis: number; oben: number; links?: number; hell?: boolean; gr?: number; rot?: boolean }> = ({ t, ab, bis, oben, links = RAND, hell = true, gr = 92, rot }) => {
  const f = useCurrentFrame();
  if (f < ab || f >= bis) return null;
  const e = ab === 0 ? 1 : aus((f - ab + 1) / 5);
  return (
    <div style={{ position: "absolute", left: links + 14, top: oben, clipPath: `inset(-20px ${(1 - e) * 104 - 4}% -20px -40px)` }}>
      <div style={{ background: rot ? ROT : hell ? WEISS : SCHWARZ, transform: "skewX(-14deg)", padding: `${gr * 0.16}px ${gr * 0.34}px 0` }}>
        <div style={{ ...PLAKAT, fontSize: gr, lineHeight: 0.86, color: rot ? "#fff" : hell ? SCHWARZ : WEISS, transform: "skewX(14deg)", whiteSpace: "pre" }}>{t}</div>
      </div>
    </div>
  );
};

/** Was das Leben mit dem Plan macht (Texte aus site/components/start/Woche.tsx). */
export const Umbau: React.FC<{ tag: string; leben: string; vorher: string; nachher: string; ab: number; neu: number; bis: number; gr?: number }> = ({ tag, leben, vorher, nachher, ab, neu, bis, gr = 142 }) => {
  const f = useCurrentFrame();
  if (f < ab || f >= bis) return null;
  const strich = aus((f - neu + 5) / 5), da = f - neu, s = Math.max(1, Math.min(1 + 0.13 * Math.exp(-Math.max(0, da) / 1.4), 955 / zeilenBreite(nachher, gr)));
  return (
    <>
      <Marke t={`${tag}  ${leben}`} ab={ab} bis={bis} oben={905} gr={112} />
      <div style={{ position: "absolute", left: RAND, top: 1052, ...TEXT, fontSize: 48, fontWeight: 600, color: WEISS, opacity: aus((f - ab - 3) / 5) * (da >= 0 ? 0.75 : 1), whiteSpace: "pre" }}>
        {vorher}
        <span style={{ position: "absolute", left: -8, right: `${(1 - strich) * 100}%`, top: "52%", height: 7, background: ROT, transform: "skewX(-14deg)" }} />
      </div>
      <div style={{ position: "absolute", left: RAND, top: 1130, ...PLAKAT, fontSize: gr, color: WEISS, opacity: da < 0 ? 0 : 1, transform: `scale(${s})`, transformOrigin: "0 50%", whiteSpace: "pre" }}>{nachher}</div>
    </>
  );
};

/** Ein Handy mit einer echten Aufnahme der App (public/screens). y = Bildzeile der Aufnahme am oberen Rand. */
export const Handy: React.FC<{ schirm: string; y: number; breite: number; links: number; oben: number; hoehe: number }> = ({ schirm, y, breite, links, oben, hoehe }) => {
  const r = breite * 0.135, rand = breite * 0.026, innen = breite - 2 * rand, k = innen / 1170;
  return (
    <div style={{ position: "absolute", left: links, top: oben, width: breite, height: hoehe, borderRadius: r, background: "linear-gradient(135deg,#3a3a3a,#0b0b0b 22%,#0b0b0b 78%,#2c2c2c)", padding: rand, boxShadow: "0 60px 90px rgba(0,0,0,.34), 60px 40px 0 -26px rgba(0,0,0,.10), inset 0 0 0 2px rgba(255,255,255,.12)", boxSizing: "border-box" }}>
      <div style={{ position: "relative", width: innen, height: hoehe - 2 * rand, borderRadius: r - rand, overflow: "hidden", background: "#1a0f0f" }}>
        <Img src={staticFile(`screens/${schirm}`)} style={{ position: "absolute", left: 0, top: 0, width: innen, transform: `translateY(${-y * k}px)` }} />
      </div>
    </div>
  );
};

/** Das weisse Labor: Hintergrund der Produktbilder, mit dem Schatten des Fensters im Winkel der Marke. */
export const Labor: React.FC<{ ab: number }> = ({ ab }) => {
  const f = useCurrentFrame() - ab;
  return (
    <AbsoluteFill style={{ background: "linear-gradient(180deg,#f7f7f5 0%,#ececea 62%,#dcdcda 100%)", overflow: "hidden" }}>
      {[0, 1, 2].map((i) => <div key={i} style={{ position: "absolute", left: -260 + i * 520 + f * 1.4, top: -100, width: 250, height: 2200, background: "rgba(0,0,0,.035)", transform: "skewX(-14deg)" }} />)}
    </AbsoluteFill>
  );
};

/** Klein und still am Anfang: wer hier spricht. */
export const Absender: React.FC<{ bis: number; farbe?: string }> = ({ bis, farbe = "#fff" }) => {
  const f = useCurrentFrame();
  if (f >= bis) return null;
  return <div style={{ position: "absolute", left: RAND, top: 282, opacity: 0.95 }}><Logo groesse={46} farbe={farbe} /></div>;
};

/** Pflicht, solange eine erzeugte Szene laeuft (AI Act Art. 50, wie in IMMER.md): von Anfang an, nicht erst auf der Schlusskarte. */
export const KiHinweis: React.FC<{ spannen: [number, number, "dunkel"?][]; oben?: number; links?: number }> = ({ spannen, oben = 1296, links = RAND }) => {
  const f = useCurrentFrame(), s = spannen.find(([a, b]) => f >= a && f < b);
  if (!s) return null;
  const dunkel = s[2] === "dunkel";
  return <div style={{ position: "absolute", left: links, top: oben, ...TEXT, fontSize: 28, fontWeight: 500, color: dunkel ? SCHWARZ : "#fff", opacity: 0.86, textShadow: dunkel ? undefined : "0 1px 10px rgba(0,0,0,.9), 0 0 3px rgba(0,0,0,.8)" }}>Filmszenen: KI-generiert</div>;
};

/** Ein Vorsatz: steht gross da und wird auf den Schlag durchgestrichen. */
export const Gestrichen: React.FC<{ zeilen: { t: string; gr: number }[]; ab: number; strich: number; bis: number; unten?: number }> = ({ zeilen, ab, strich, bis, unten = 1250 }) => {
  const f = useCurrentFrame();
  if (f < ab || f >= bis) return null;
  const hoehe = zeilen.reduce((s, z) => s + z.gr * 0.84, 0);
  let y = unten - hoehe;
  return (
    <>
      <Titel zeilen={zeilen.map((z) => ({ ...z, ab }))} bis={bis} unten={unten} farbe={f >= strich ? "rgba(244,244,242,.62)" : WEISS} />
      {zeilen.map((z, i) => {
        const oben = y + z.gr * 0.4, e = aus((f - strich - i * 2) / 4);
        y += z.gr * 0.84;
        return <div key={i} style={{ position: "absolute", left: RAND - 14, top: oben, width: (zeilenBreite(z.t, z.gr) + 34) * e, height: Math.max(16, z.gr * 0.1), background: ROT, transform: "rotate(-1.6deg) skewX(-14deg)", transformOrigin: "0 50%" }} />;
      })}
    </>
  );
};

export const Ende: React.FC<{ ab: number; erst: string; klein?: number }> = ({ ab, erst, klein = 148 }) => {
  const f = useCurrentFrame() - ab;
  if (f < 0) return null;
  const knopf = aus((f - 15) / 7);
  return (
    <AbsoluteFill style={{ background: SCHWARZ }}>
      <Sequence from={ab} layout="none">
        <OffthreadVideo src={staticFile("werbung/clip/ende.mp4")} muted style={{ width: B, height: H, opacity: 0.5 }} />
      </Sequence>
      <AbsoluteFill style={{ background: "linear-gradient(180deg,rgba(6,6,6,.55),rgba(6,6,6,.25) 30%,rgba(6,6,6,.55) 70%,rgba(6,6,6,.75))" }} />
      <div style={{ position: "absolute", left: RAND, top: 400, transform: `scale(${1 + 0.12 * Math.exp(-f / 1.6)})`, transformOrigin: "0 50%" }}><Logo groesse={150} farbe="#fff" /></div>
      <Titel zeilen={[{ t: erst, ab: ab + 5, gr: klein }, { t: "Train like a scientist.", ab: ab + 10, gr: klein * 0.762 }]} bis={99999} unten={900} />
      <div style={{ position: "absolute", left: RAND + 18, top: 955, opacity: f < 15 ? 0 : 1, clipPath: `inset(-10px ${(1 - knopf) * 106 - 6}% -10px -60px)` }}>
        <div style={{ background: ROT, transform: "skewX(-14deg)", padding: "31px 40px 17px" }}>
          <div style={{ ...PLAKAT, fontSize: 83, lineHeight: 0.86, color: "#fff", transform: "skewX(14deg)", whiteSpace: "pre", letterSpacing: "0.02em" }}>14 Tage kostenlos testen</div>
        </div>
      </div>
      <div style={{ position: "absolute", left: RAND, top: 1118, ...TEXT, fontSize: 50, fontWeight: 600, color: "#fff", opacity: aus((f - 20) / 6) }}>sniixx.com</div>
      <div style={{ position: "absolute", left: RAND, top: 1196, ...TEXT, fontSize: 25, fontWeight: 400, color: "rgba(255,255,255,.62)", opacity: aus((f - 20) / 6) }}>Szenen mit KI erzeugt.</div>
    </AbsoluteFill>
  );
};

/** Filmkorn, je Bild verschoben. */
export const Korn: React.FC = () => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ backgroundImage: `url(${staticFile("korn.png")})`, backgroundPosition: `${Math.floor(random(`x${f}`) * 512)}px ${Math.floor(random(`y${f}`) * 512)}px`, mixBlendMode: "overlay", opacity: 0.15 }} />;
};
/** Ein Bild weiss oder schwarz auf harten Wechseln. */
export const Blitz: React.FC<{ bei: number; farbe?: string; dauer?: number }> = ({ bei, farbe = "#fff", dauer = 2 }) => {
  const f = useCurrentFrame() - bei;
  return f < 0 || f >= dauer ? null : <AbsoluteFill style={{ background: farbe, opacity: interpolate(f, [0, dauer], [0.9, 0.1], klemme) }} />;
};
