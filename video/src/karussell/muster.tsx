import React from "react";
import { Wortmarke } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { F, SCHRIFT } from "../marke";
import { ANGEBOT, KNOPF } from "./gemeinsamDaten";
import type { Pose } from "./teile";
import { B, Folie, Karte, Knopf, L, Schlagzeile, Unterzeile } from "./teile";

/**
 * Wiederkehrende Folien und Karten der Karussells (KARUSSELL.md): Schluss,
 * Zeilen, Werte, Balken, Mythos. Alles steht auf den Bausteinen aus teile.tsx.
 */

/** Gruener Haken wie im Fazit des Reels: das trifft zu. */
export const Haken: React.FC<{ groesse?: number }> = ({ groesse = 46 }) => (
  <svg width={groesse} height={groesse} viewBox="0 0 42 42" style={{ flexShrink: 0 }}>
    <circle cx={21} cy={21} r={21} fill="#34d399" />
    <path d="M12 21.5l6 6 12-13" fill="none" stroke="#062514" strokeWidth={4.6} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Schlussfolie: Zeichen und Wortmarke, Schlagzeile, ein Satz, das Angebot, der Knopf. */
export const Schluss: React.FC<{ nr: number; von: number; gross: string; unter?: string; saat?: number; groesse?: number }> = ({ nr, von, gross, unter, saat = 83, groesse = 96 }) => {
  const zeilen = gross.split("|").length;
  // Ohne Satz darunter rueckt die Schlagzeile etwas tiefer, damit die Folie nicht kopflastig steht
  const oben = unter || zeilen > 2 ? 470 : 520;
  const ende = oben + zeilen * groesse * 1.02;
  return (
    <Folie nr={nr} von={von} warm={1} fuss="ohne" saat={saat}>
      <div style={{ position: "absolute", left: 0, top: oben - 220, width: 1080, display: "flex", justifyContent: "center", alignItems: "center", gap: 28 }}>
        <Zeichen groesse={132} />
        <Wortmarke hoehe={100} farbe={F.tinte} iFarbe={F.hellrot} />
      </div>
      <Schlagzeile text={gross} oben={oben} groesse={groesse} mitte />
      {unter ? <Unterzeile text={unter} oben={ende + 40} breite={840} groesse={40} mitte /> : null}
      <div style={{ position: "absolute", left: 0, top: 880, width: 1080, textAlign: "center", fontFamily: SCHRIFT, fontSize: 44, fontWeight: 700, lineHeight: 1.22, color: F.tinte }}>
        {ANGEBOT.split("|").map((z) => <div key={z}>{z}</div>)}
      </div>
      <Knopf text={KNOPF} oben={1040} />
    </Folie>
  );
};

/** Karte mit Zeilen: ein Name, darunter ein Satz. Eine Zeile kann betont sein. */
export const ZeilenKarte: React.FC<{ oben: number; zeilen: readonly { name: string; text: string; rot?: boolean }[]; pose?: Pose; nameG?: number; textG?: number }> = ({ oben, zeilen, pose = { rx: 3, ry: -4, rz: 0.5 }, nameG = 44, textG = 34 }) => (
  <Karte oben={oben} pose={pose} style={{ padding: "12px 14px", display: "flex", flexDirection: "column" }}>
    {zeilen.map((z, i) => (
      <React.Fragment key={i}>
        {i > 0 && !z.rot && !zeilen[i - 1].rot ? <div style={{ height: 1.5, background: F.regel, margin: "0 24px" }} /> : null}
        <div style={{ padding: "15px 24px 17px", borderRadius: 22, background: z.rot ? "rgba(63,28,25,0.95)" : "transparent", border: `2px solid ${z.rot ? F.rot : "transparent"}` }}>
          <div style={{ fontSize: nameG, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.1, color: z.rot ? F.hellrot : F.tinte }}>{z.name}</div>
          <div style={{ marginTop: 6, fontSize: textG, fontWeight: 600, lineHeight: 1.24, letterSpacing: "-0.005em", color: "rgba(247,239,238,0.84)" }}>{z.text}</div>
        </div>
      </React.Fragment>
    ))}
  </Karte>
);

/** Karte mit Wertzeilen: links der Name, rechts der Wert. Eine Zeile kann betont sein. */
export const WerteKarte: React.FC<{ oben: number; zeilen: readonly { name: string; wert: string; rot?: boolean }[]; pose?: Pose; nameG?: number; wertG?: number }> = ({ oben, zeilen, pose = { rx: 3, ry: 4, rz: -0.5 }, nameG = 46, wertG = 60 }) => (
  <Karte oben={oben} pose={pose} style={{ padding: "12px 14px", display: "flex", flexDirection: "column" }}>
    {zeilen.map((z, i) => (
      <React.Fragment key={i}>
        {i > 0 && !z.rot && !zeilen[i - 1].rot ? <div style={{ height: 1.5, background: F.regel, margin: "0 24px" }} /> : null}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, padding: "20px 24px", borderRadius: 22, background: z.rot ? "rgba(63,28,25,0.95)" : "transparent", border: `2px solid ${z.rot ? F.rot : "transparent"}` }}>
          <span style={{ fontSize: nameG, fontWeight: 700, letterSpacing: "-0.02em", color: z.rot ? F.tinte : "rgba(247,239,238,0.84)", whiteSpace: "nowrap" }}>{z.name}</span>
          <span style={{ fontSize: wertG, fontWeight: 800, letterSpacing: "-0.035em", lineHeight: 1, color: z.rot ? F.hellrot : F.tinte, whiteSpace: "nowrap" }}>{z.wert}</span>
        </div>
      </React.Fragment>
    ))}
  </Karte>
);

/** Karte mit Balken: `anteil` von 0 bis 1, der betonte Balken in Rot. */
export const BalkenKarte: React.FC<{ oben: number; titel?: string; balken: readonly { name: string; wert: string; anteil: number; rot?: boolean }[]; pose?: Pose }> = ({ oben, titel, balken, pose = { rx: 3, ry: 4, rz: -0.5 } }) => (
  <Karte oben={oben} pose={pose} style={{ padding: "30px 36px 34px", display: "flex", flexDirection: "column", gap: 24 }}>
    {titel ? <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(247,239,238,0.66)" }}>{titel}</div> : null}
    {balken.map((b, i) => (
      <div key={i}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
          <span style={{ fontSize: 44, fontWeight: 800, letterSpacing: "-0.02em", color: b.rot ? F.hellrot : F.tinte }}>{b.name}</span>
          <span style={{ fontSize: 56, fontWeight: 800, letterSpacing: "-0.035em", lineHeight: 1, color: b.rot ? F.hellrot : F.tinte }}>{b.wert}</span>
        </div>
        <div style={{ marginTop: 10, height: 28, borderRadius: 14, background: "rgba(247,239,238,0.12)", overflow: "hidden" }}>
          <div style={{ width: `${b.anteil * 100}%`, height: "100%", borderRadius: 14, background: b.rot ? `linear-gradient(90deg, ${F.rot}, ${F.hellrot})` : "rgba(247,239,238,0.86)" }} />
        </div>
      </div>
    ))}
  </Karte>
);

/** Der Mythos als Zitat in einer Karte, leicht gedreht und durchgestrichen. Der Fakt steht darunter als Schlagzeile. */
export const MythosKarte: React.FC<{ oben: number; zitat: string; pose?: Pose; groesse?: number; links?: number; breite?: number }> = ({ oben, zitat, pose = { rx: 3, ry: -5, rz: -1.2 }, groesse = 62, links = L, breite = B }) => (
  <Karte oben={oben} links={links} breite={breite} pose={pose} style={{ padding: "24px 34px 30px" }}>
    <div style={{ display: "inline-flex", padding: "6px 18px", borderRadius: 999, border: `2px solid ${F.hellrot}`, color: F.hellrot, fontSize: 26, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase" }}>Mythos</div>
    <div style={{ marginTop: 14, fontSize: groesse, fontWeight: 700, lineHeight: 1.14, letterSpacing: "-0.025em", color: "rgba(247,239,238,0.74)", textDecorationLine: "line-through", textDecorationColor: "rgba(255,90,79,0.9)", textDecorationThickness: 4 }}>
      {zitat.split("|").map((z, i, a) => <div key={i} style={{ whiteSpace: "nowrap" }}>{i === 0 ? "«" : ""}{z}{i === a.length - 1 ? "»" : ""}</div>)}
    </div>
  </Karte>
);

/** «Fakt» mit gruenem Haken, ueber der Schlagzeile. */
export const FaktMarke: React.FC<{ oben: number; text?: string }> = ({ oben, text = "Fakt" }) => (
  <div style={{ position: "absolute", left: L, top: oben, display: "flex", alignItems: "center", gap: 12, padding: "8px 22px 8px 10px", borderRadius: 999, background: "rgba(8,32,20,0.94)", border: "2px solid #34d399", fontFamily: SCHRIFT, fontSize: 30, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "#a7f3d0" }}>
    <Haken groesse={38} />
    {text}
  </div>
);

/** Reihe von Chips (Wege, Stichworte). */
export const Chips: React.FC<{ oben: number; texte: readonly string[]; groesse?: number }> = ({ oben, texte, groesse = 40 }) => (
  <div style={{ position: "absolute", left: L, top: oben, width: B, display: "flex", flexWrap: "wrap", gap: 14 }}>
    {texte.map((t) => (
      <div key={t} style={{ display: "inline-flex", alignItems: "center", padding: "12px 26px", borderRadius: 16, background: "rgba(247,239,238,0.11)", border: "1.5px solid rgba(247,239,238,0.34)", fontFamily: SCHRIFT, fontSize: groesse, fontWeight: 800, color: F.tinte, letterSpacing: "-0.02em", whiteSpace: "nowrap", boxShadow: "0 16px 36px -18px rgba(0,0,0,0.9)" }}>{t}</div>
    ))}
  </div>
);
