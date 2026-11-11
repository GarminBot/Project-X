import React from "react";
import { Wortmarke } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { F, SCHRIFT } from "../marke";
import { Buehne } from "../selbstversuch/teile";
import { TITEL as T } from "./gleicheFrageTitelDaten";
import { B, Karte, Kicker, Knopf, L, Schlagzeile, Unterzeile } from "./teile";

/**
 * Titelbilder der Reel-Serie «Gleiche Frage» und ihre Schlusskarte (KARUSSELL.md):
 * 1080×1920 im Bild des Reels «Selbstversuch», ohne Foto. Die Frage gross, darunter
 * die zwei, die antworten.
 */

const Punkte: React.FC<{ farbe: string }> = ({ farbe }) => (
  <div style={{ display: "flex", gap: 12 }}>
    {[0.95, 0.6, 0.3].map((o, i) => <span key={i} style={{ width: 20, height: 20, borderRadius: "50%", background: farbe, opacity: o }} />)}
  </div>
);

/** Eine der zwei Seiten: links das Zeichen (oder eine neutrale Sprechblase), der Name, rechts drei Punkte. */
const Seite: React.FC<{ oben: number; name: string; sniixx?: boolean; ry: number; rz: number }> = ({ oben, name, sniixx = false, ry, rz }) => (
  <Karte oben={oben} rot={sniixx} pose={{ rx: 3, ry, rz }} style={{ padding: "30px 40px", display: "flex", alignItems: "center", gap: 28 }}>
    {sniixx ? (
      <Zeichen groesse={92} />
    ) : (
      <span style={{ width: 92, height: 92, borderRadius: 24, background: "rgba(247,239,238,0.1)", border: "2px solid rgba(247,239,238,0.34)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <svg width={52} height={52} viewBox="0 0 24 24"><path d="M4 5.5h16v10.5H10l-4.5 3.6V16H4z" fill="none" stroke="rgba(247,239,238,0.88)" strokeWidth={1.9} strokeLinejoin="round" /></svg>
      </span>
    )}
    <span style={{ flex: 1, fontSize: 72, fontWeight: 800, letterSpacing: "-0.035em", color: F.tinte, whiteSpace: "nowrap" }}>{name}</span>
    <Punkte farbe={sniixx ? F.hellrot : "rgba(247,239,238,0.9)"} />
  </Karte>
);

const Marke: React.FC<{ oben: number }> = ({ oben }) => (
  <div style={{ position: "absolute", left: L, top: oben, display: "flex", alignItems: "center", gap: 16 }}>
    <Zeichen groesse={56} />
    <Wortmarke hoehe={48} farbe={F.tinte} iFarbe={F.hellrot} />
  </div>
);

const Titel: React.FC<{ i: number }> = ({ i }) => (
  <Buehne f={61 + i * 23} warm={0.55}>
    <Kicker rot={T.kicker[0]} text={T.kicker[1]} oben={360} />
    <Schlagzeile text={T.fragen[i]} oben={458} groesse={126} />
    <Seite oben={930} name={T.a} ry={-5} rz={-1.2} />
    <Seite oben={1134} name={T.b} sniixx ry={5} rz={1.2} />
    <div style={{ position: "absolute", left: 0, top: 1076, width: 1080, display: "flex", justifyContent: "center" }}>
      <span style={{ padding: "8px 26px 10px", borderRadius: 999, background: F.russ, border: `2px solid ${F.regel}`, fontFamily: SCHRIFT, fontSize: 34, fontWeight: 800, color: F.tinte, boxShadow: "0 16px 40px -14px rgba(0,0,0,0.95)" }}>{T.oder}</span>
    </div>
    <Unterzeile text={T.unter} oben={1350} breite={B} groesse={39} />
    <Marke oben={1480} />
  </Buehne>
);

const Ende: React.FC = () => (
  <Buehne f={199} warm={1}>
    <div style={{ position: "absolute", left: 0, top: 520, width: 1080, display: "flex", justifyContent: "center", alignItems: "center", gap: 28 }}>
      <Zeichen groesse={132} />
      <Wortmarke hoehe={100} farbe={F.tinte} iFarbe={F.hellrot} />
    </div>
    <Schlagzeile text={T.ende.gross} oben={740} groesse={108} mitte />
    <div style={{ position: "absolute", left: 0, top: 1040, width: 1080, textAlign: "center", fontFamily: SCHRIFT, fontSize: 46, fontWeight: 700, lineHeight: 1.22, color: F.tinte }}>
      {T.ende.angebot.split("|").map((z) => <div key={z}>{z}</div>)}
    </div>
    <Knopf text={T.ende.knopf} oben={1210} />
  </Buehne>
);

/** Folie 1 bis 5 = Titelbild der Folge 1 bis 5, Folie 6 = Schlusskarte. */
export const GLEICHE_FRAGE_TITEL: React.FC[] = [...T.fragen.map((_, i) => () => <Titel i={i} />), Ende];
