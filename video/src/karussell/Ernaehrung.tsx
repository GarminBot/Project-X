import React from "react";
import { F, SCHRIFT } from "../marke";
import { Wortmarke } from "../bausteine/Wortmarke";
import { Zeichen } from "../bausteine/Zeichen";
import { WertChip } from "../selbstversuch/teile";
import { BEISPIEL, FOLIEN, VON, zahl } from "./ernaehrungDaten";
import { B, BildFenster, Folie, Geist, Hinweis, Karte, Kicker, Knopf, L, Schlagzeile, Unterzeile } from "./teile";

/**
 * Karussell «Ruhetag oder Long Run: isst du gleich viel?» (KARUSSELL.md): sieben Folien
 * 1080×1350 im Bild des Reels. Texte und Zahlen aus ernaehrungDaten.ts.
 */

const ANSICHT = "karussell/ernaehrung-heute-dunkel.webp";
const ANSICHT_B = 1200;
const T = FOLIEN;

const Haken = () => (
  <svg width={46} height={46} viewBox="0 0 42 42" style={{ flexShrink: 0 }}>
    <circle cx={21} cy={21} r={21} fill="#34d399" />
    <path d="M12 21.5l6 6 12-13" fill="none" stroke="#062514" strokeWidth={4.6} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// ── 1 · Haken: zwei Tage, zwei Zahlen ────────────────────
const Folie1: React.FC = () => {
  const anteil = BEISPIEL.ruhetag / BEISPIEL.longrun;
  const zeile = (name: string, kcal: number, breite: number, rot: boolean, oben: number) => (
    <div style={{ position: "absolute", left: L, top: oben, width: B, fontFamily: SCHRIFT }}>
      <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(247,239,238,0.72)" }}>{name}</div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 16, marginTop: 2 }}>
        <span style={{ fontSize: 132, fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 1, color: rot ? F.hellrot : F.tinte }}>{zahl(kcal)}</span>
        <span style={{ fontSize: 46, fontWeight: 700, color: "rgba(247,239,238,0.8)" }}>kcal</span>
      </div>
      <div style={{ marginTop: 14, height: 24, borderRadius: 12, background: "rgba(247,239,238,0.12)", overflow: "hidden" }}>
        <div style={{ width: `${breite * 100}%`, height: "100%", borderRadius: 12, background: rot ? `linear-gradient(90deg, ${F.rot}, ${F.hellrot})` : "rgba(247,239,238,0.88)" }} />
      </div>
    </div>
  );
  return (
    <Folie nr={1} von={VON} warm={0.5} fuss="wischen" saat={11}>
      <Kicker rot={T.haken.kicker[0]} text={T.haken.kicker[1]} />
      <div style={{ position: "absolute", left: L, top: 214, fontFamily: SCHRIFT, fontSize: 56, fontWeight: 700, letterSpacing: "-0.02em", color: "rgba(247,239,238,0.9)" }}>{T.haken.vorzeile}</div>
      <Schlagzeile text={T.haken.gross} oben={282} groesse={138} />
      {zeile(T.haken.a, BEISPIEL.ruhetag, anteil, false, 624)}
      {zeile(T.haken.b, BEISPIEL.longrun, 1, true, 866)}
      <div style={{ position: "absolute", right: L, top: 668 }}>
        <WertChip text={`+${zahl(BEISPIEL.longrun - BEISPIEL.ruhetag)} kcal`} style={{ fontSize: 44, padding: "14px 26px", transform: "rotate(-4deg)", background: "rgba(63,28,25,0.95)", border: `2px solid ${F.hellrot}` }} />
      </div>
      <Hinweis text={T.haken.hinweis} oben={1112} />
    </Folie>
  );
};

// ── 2 · So rechnet Sniixx ────────────────────────────────
const Folie2: React.FC = () => {
  const summe = BEISPIEL.teile.reduce((s, t) => s + t.kcal, 0);
  const farbe = ["rgba(247,239,238,0.9)", "rgba(247,239,238,0.55)", F.hellrot, "rgba(247,239,238,0.3)"];
  return (
    <Folie nr={2} von={VON} warm={0.3} saat={23}>
      <Kicker rot={T.rechnung.kicker[0]} text={T.rechnung.kicker[1]} />
      <Schlagzeile text={T.rechnung.gross} oben={206} groesse={112} />
      <Karte oben={452} pose={{ rx: 3, ry: -4, rz: 0.6 }} style={{ padding: "30px 36px" }}>
        <div style={{ display: "flex", height: 30, borderRadius: 15, overflow: "hidden", gap: 4 }}>
          {BEISPIEL.teile.map((t, i) => <div key={i} style={{ width: `${(t.kcal / summe) * 100}%`, background: farbe[i] }} />)}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 26 }}>
          {BEISPIEL.teile.map((t, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 20 }}>
              <span style={{ width: 22, height: 22, borderRadius: 6, background: farbe[i], flexShrink: 0 }} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 44, fontWeight: 800, letterSpacing: "-0.02em", color: F.tinte, lineHeight: 1.05 }}>{t.name}</span>
                <span style={{ fontSize: 29, fontWeight: 500, color: "rgba(247,239,238,0.7)" }}>{t.woher}</span>
              </div>
              <span style={{ fontSize: 50, fontWeight: 800, letterSpacing: "-0.03em", color: i === 2 ? F.hellrot : F.tinte }}>{zahl(t.kcal)}</span>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: `1.5px solid ${F.regel}`, display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
          <span style={{ fontSize: 32, fontWeight: 700, color: "rgba(247,239,238,0.8)" }}>{T.rechnung.summe}</span>
          <span style={{ fontSize: 68, fontWeight: 800, letterSpacing: "-0.04em", color: F.tinte }}>{zahl(summe)} <span style={{ fontSize: 36, fontWeight: 700 }}>kcal</span></span>
        </div>
      </Karte>
      <Unterzeile text={T.rechnung.unter} oben={1074} groesse={38} />
    </Folie>
  );
};

// ── 3 · In der App: was heute noch fehlt ─────────────────
const Folie3: React.FC = () => (
  <Folie nr={3} von={VON} warm={0.55} saat={35}>
    <Kicker rot={T.heute.kicker[0]} text={T.heute.kicker[1]} />
    <Schlagzeile text={T.heute.gross} oben={206} groesse={108} />
    <BildFenster
      bild={ANSICHT} quelleB={ANSICHT_B} oben={470} innen={22} abstand={6} pose={{ rx: 5, ry: -6, rz: 1 }}
      reihen={[[{ x: 8, y: 152, b: 590, h: 126 }], [{ x: 610, y: 152, b: 590, h: 126 }]]}
      striche={[{ reihe: 0, x: 17, y: 268, b: 104 }, { reihe: 1, x: 625, y: 268, b: 70 }]}
    />
    <div style={{ position: "absolute", left: L, top: 916, display: "flex", alignItems: "baseline", gap: 20, fontFamily: SCHRIFT }}>
      <span style={{ fontSize: 150, fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 1, color: F.hellrot }}>{T.heute.zahl}</span>
      <span style={{ fontSize: 46, fontWeight: 700, color: F.tinte, lineHeight: 1.1 }}>{T.heute.zahlText}</span>
    </div>
    <Unterzeile text={T.heute.unter} oben={1082} groesse={38} />
    <Hinweis text={T.heute.hinweis} oben={1160} />
  </Folie>
);

// ── 4 · Foto vom Teller ──────────────────────────────────
const Folie4: React.FC = () => {
  const reihe = (y: number) => [{ x: 8, y, b: 500, h: 64 }, { x: 1098, y, b: 94, h: 64 }];
  return (
    <Folie nr={4} von={VON} warm={0.4} saat={47}>
      <Kicker rot={T.foto.kicker[0]} text={T.foto.kicker[1]} />
      <Schlagzeile text={T.foto.gross} oben={206} groesse={112} />
      <BildFenster bild={ANSICHT} quelleB={ANSICHT_B} oben={486} innen={24} abstand={12} pose={{ rx: 4, ry: 6, rz: -0.8 }} reihen={[reihe(293), reihe(362), reihe(431)]}
        striche={[{ reihe: 0, x: 419, y: 325, b: 37 }, { reihe: 1, x: 233, y: 392, b: 37 }, { reihe: 2, x: 321, y: 459, b: 37 }]}
      />
      <div style={{ position: "absolute", left: L, top: 880, display: "flex", gap: 14 }}>
        {T.foto.wege.map((w) => <WertChip key={w} text={w} style={{ fontSize: 40, padding: "12px 26px" }} />)}
      </div>
      <Unterzeile text={T.foto.unter} oben={980} groesse={38} />
      <Hinweis text={T.foto.hinweis} oben={1140} />
    </Folie>
  );
};

// ── 5 · Tipps nur, wenn es zaehlt ────────────────────────
const Folie5: React.FC = () => (
  <Folie nr={5} von={VON} warm={0.3} saat={59}>
    <Kicker rot={T.tipps.kicker[0]} text={T.tipps.kicker[1]} />
    <Schlagzeile text={T.tipps.gross} oben={206} groesse={118} />
    <div style={{ position: "absolute", left: L, top: 486, width: B, display: "flex", justifyContent: "space-between", fontFamily: SCHRIFT }}>
      {T.tipps.tage.map((t, i) => (
        <div key={i} style={{ width: 112, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 108, height: 108, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 40, fontWeight: 800,
              background: t.an ? F.rot : "rgba(247,239,238,0.06)", border: t.an ? "none" : "1.5px solid rgba(247,239,238,0.22)", color: t.an ? F.weiss : "rgba(247,239,238,0.5)",
              boxShadow: t.an ? "0 22px 50px -18px rgba(217,43,32,0.9)" : undefined,
            }}
          >
            {t.tag}
          </div>
          <span style={{ fontSize: 30, fontWeight: 700, color: F.tinte, height: 38 }}>{t.was}</span>
        </div>
      ))}
    </div>
    <div style={{ position: "absolute", left: L, top: 670, fontFamily: SCHRIFT, fontSize: 38, fontWeight: 700, color: "rgba(247,239,238,0.88)" }}>{T.tipps.frage}</div>
    <Karte oben={728} pose={{ rx: 3, ry: 4, rz: -0.5 }} style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 8 }}>
      {T.tipps.stufen.map((s, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, padding: "12px 20px", borderRadius: 20, background: s.an ? "rgba(63,28,25,0.95)" : "transparent", border: s.an ? `2px solid ${F.rot}` : "2px solid transparent" }}>
          <span style={{ width: 40, height: 40, borderRadius: "50%", border: `3px solid ${s.an ? F.hellrot : "rgba(247,239,238,0.4)"}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            {s.an ? <span style={{ width: 20, height: 20, borderRadius: "50%", background: F.hellrot }} /> : null}
          </span>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 42, fontWeight: 800, letterSpacing: "-0.02em", color: s.an ? F.tinte : "rgba(247,239,238,0.8)", lineHeight: 1.1 }}>{s.name}</span>
            <span style={{ fontSize: 30, fontWeight: 500, color: "rgba(247,239,238,0.66)" }}>{s.text}</span>
          </div>
        </div>
      ))}
    </Karte>
    <Hinweis text={T.tipps.hinweis} oben={1152} />
  </Folie>
);

// ── 6 · Der Essplan fuer die Woche ───────────────────────
const Folie6: React.FC = () => (
  <Folie nr={6} von={VON} warm={0.5} saat={71}>
    <Geist text="7" links={690} oben={60} groesse={620} warm />
    <Kicker rot={T.essplan.kicker[0]} text={T.essplan.kicker[1]} />
    <Schlagzeile text={T.essplan.gross} oben={206} groesse={108} />
    <Karte oben={480} pose={{ rx: 3, ry: -4, rz: 0.5 }} style={{ display: "flex", flexDirection: "column", gap: 20, padding: "32px 36px" }}>
      {T.essplan.punkte.map((p) => (
        <div key={p} style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <Haken />
          <span style={{ fontSize: 46, fontWeight: 700, letterSpacing: "-0.02em", color: F.tinte, whiteSpace: "nowrap" }}>{p}</span>
        </div>
      ))}
    </Karte>
    <BildFenster bild={ANSICHT} quelleB={ANSICHT_B} links={L + 96} oben={930} breite={720} innen={22} pose={{ rx: 4, ry: 5, rz: -1 }} reihen={[[{ x: 446, y: 766, b: 392, h: 74 }]]} />
    <Hinweis text={T.essplan.hinweis} oben={1140} />
  </Folie>
);

// ── 7 · Schluss ──────────────────────────────────────────
const Folie7: React.FC = () => (
  <Folie nr={7} von={VON} warm={1} fuss="ohne" saat={83}>
    <div style={{ position: "absolute", left: 0, top: 250, width: 1080, display: "flex", justifyContent: "center", alignItems: "center", gap: 28 }}>
      <Zeichen groesse={132} />
      <Wortmarke hoehe={100} farbe={F.tinte} iFarbe={F.hellrot} />
    </div>
    <Schlagzeile text={T.schluss.gross} oben={470} groesse={96} mitte />
    <Unterzeile text={T.schluss.unter} oben={706} breite={820} groesse={40} mitte />
    <div style={{ position: "absolute", left: 0, top: 880, width: 1080, textAlign: "center", fontFamily: SCHRIFT, fontSize: 44, fontWeight: 700, lineHeight: 1.22, color: F.tinte }}>
      {T.schluss.angebot.split("|").map((z) => <div key={z}>{z}</div>)}
    </div>
    <Knopf text={T.schluss.knopf} oben={1040} />
  </Folie>
);

export const ERNAEHRUNG: React.FC[] = [Folie1, Folie2, Folie3, Folie4, Folie5, Folie6, Folie7];
