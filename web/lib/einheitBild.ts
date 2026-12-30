/**
 * Das Bild nach einer Einheit — Kennzahlen, Karte, Verlauf, Pulszonen und
 * Runden auf einer Seite, im Design Signalrot und in Schibsted Grotesk.
 * Aufbau "C Signalrot-Kopf", von Fynn am 24.10.2026 aus drei Entwuerfen
 * gewaehlt (Vorlage: ein Bild von athletedata, das er geschickt hat).
 *
 * WARUM SATORI (next/og) UND NICHT SVG UEBER SHARP WIE lib/routeBild.ts:
 * Das Streckenbild hat genau eine Zeile Text, die Quellenangabe. Diese Seite
 * hat Dutzende — Titel, Kennzahlen, Achsen, eine Tabelle —, und librsvg kennt
 * weder Kuerzen noch die Breite eines Worts. Satori setzt Text mit den Massen
 * der Schrift selbst, und die Schrift kommt als DATEN mit
 * (assets/schrift/SchibstedGrotesk-*.ttf), nicht ueber fontconfig. Fehlt sie,
 * wirft das Laden — es gibt keinen Zustand, in dem still Ersatzkaestchen
 * gezeichnet werden (lib/schrift.ts erzaehlt, wie das beim Streckenbild live
 * passierte).
 *
 * DIE KARTE BLEIBT BEI lib/routeBild.ts: Spur und Quellenangabe werden dort
 * eingebrannt und geprueft (attributionLesbar). Diese Seite setzt das fertige
 * Kartenbild nur ein — eine zweite Kartenzeichnung waere die Stelle, an der
 * Spur oder Quellenangabe auseinanderlaufen.
 */
import { createElement as h, type ReactElement, type ReactNode } from "react";
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";
import type { KurvenArt, Reihe } from "./einheitVerlauf";
import { mercX, mercY, zeichneRoute, type Route } from "./route";
import { kartenAusschnitt } from "./routeBild";
import { massstab, pfad } from "./svgChart";
import { paceMinSek } from "./zeitformat";

// ── Was auf dem Bild steht ──────────────────────────────────────────────────

export type Kennzahl = { label: string; wert: string; einheit?: string };

export type BildKurve = {
  art: KurvenArt;
  /** Gleichmaessiges Raster ueber die ganze Einheit; null = keine Messung. */
  werte: Reihe;
  /** Die Angabe rechts im Kopf, fertig formatiert ("Ø 5:21/km"). */
  mittel: string | null;
};

export type Runde = { zeit: string; distanz: string; tempo: string; puls: string };

export type EinheitBildDaten = {
  titel: string;
  /** "Lauf · Mi 21. Okt · 19:39" */
  zeile: string;
  /** Garmin als Quelle, mit Geraet (lib/garminNennung.ts) — null, wenn keine Garmin-Aufzeichnung dabei ist. */
  nennung: string | null;
  /** Gross im roten Kopf: Distanz, Zeit, Pace (ohne Strecke: Zeit und Puls). */
  hauptzahlen: Kennzahl[];
  /** Bis zu vier darunter. */
  kennzahlen: Kennzahl[];
  route: Route | null;
  kurven: BildKurve[];
  /** Gesamtdauer fuer die Zeitachse unter den Kurven. */
  dauerSek: number | null;
  runden: Runde[];
  /** Wie viele Runden es insgesamt waren, wenn `runden` gekuerzt ist. */
  rundenGesamt: number;
  /** "Pace" (min/km) oder "Tempo" (km/h) — der Kopf der Tabellenspalte. */
  tempoKopf: string;
  /** Minuten je Pulszone, aus Garmins Detail (oder dem Apple-Verlauf gerechnet). */
  zonen: { zone: number; minuten: number }[];
};

// ── Farben: die Tokens aus app/globals.css, fest, weil ein Bild keinen Modus kennt

const SIGNALROT = "#d92b20";
const WEISS = "#ffffff";
/** Weiss mit 86 % auf Signalrot — fuer Zeile und Beschriftung im Kopf. */
const WEISS_LEISE = "rgba(255,255,255,0.86)";
const P = {
  grund: "#faf7f6",
  text: "#1c1414",
  leise: "#62585a",
  linie: "#e8dedc",
  zebra: "#f4efee",
  diagramm: "#f4efee",
};
/**
 * Die Kurven. Rot traegt die Pace, weil sie die Zahl ist, nach der ein
 * Laeufer zuerst sucht — Rot heisst hier "Marke", nicht "gut" oder
 * "schlecht" (CLAUDE.md, Signalrot). Der Rest in Tinte und ihren Stufen.
 */
const KURVE: Record<KurvenArt, string> = {
  pace: SIGNALROT,
  tempo: SIGNALROT,
  puls: "#1c1414",
  leistung: "#62585a",
  hoehe: "#a69491",
};
const KURVEN_NAME: Record<KurvenArt, string> = {
  pace: "Pace",
  tempo: "Tempo",
  puls: "Puls",
  leistung: "Leistung",
  hoehe: "Höhe",
};

// ── Masse ───────────────────────────────────────────────────────────────────

export const BILD_BREITE = 1080;
const RAND = 60;
const INNEN = BILD_BREITE - 2 * RAND;
const KARTE_MIN = 380;
const KARTE_MAX = 560;
const ACHSE_BREITE = 78;
const RUNDE_HOEHE = 52;
/** Wie viel Grund unter dem letzten Inhalt stehen bleibt. */
const UNTEN = 56;

/** Bis zwei Kurven je 112 px, bei drei und vier enger — sonst wird das Bild zur Rolle. */
function kurvenHoehe(anzahl: number): number {
  return anzahl <= 2 ? 112 : 88;
}

// ── Schrift ─────────────────────────────────────────────────────────────────

type Schnitt = { name: string; data: Buffer; weight: 400 | 600 | 800; style: "normal" };

/**
 * Dieselben Kandidaten wie lib/schrift.ts: auf Vercel ist cwd der Ordner web/,
 * Tests und Skripte laufen auch aus der Wurzel. In den Deploy kommen die
 * Dateien ueber outputFileTracingIncludes ("assets/schrift/*.ttf",
 * next.config.ts) — gelesen statt importiert, also sonst nicht verfolgt.
 */
function schriftOrdner(): string {
  const cwd = process.cwd();
  const kandidaten = [join(cwd, "assets", "schrift"), join(cwd, "web", "assets", "schrift")];
  const ordner = kandidaten.find((v) => existsSync(join(v, "SchibstedGrotesk-800.ttf")));
  if (!ordner) throw new Error("Schibsted Grotesk nicht gefunden (assets/schrift)");
  return ordner;
}

async function schnitte(): Promise<Schnitt[]> {
  const ordner = schriftOrdner();
  return Promise.all(
    ([400, 600, 800] as const).map(async (weight) => ({
      name: "Schibsted Grotesk",
      data: await readFile(join(ordner, `SchibstedGrotesk-${weight}.ttf`)),
      weight,
      style: "normal" as const,
    })),
  );
}

// ── Bausteine ───────────────────────────────────────────────────────────────

type Stil = Record<string, string | number>;

function div(style: Stil, ...kinder: ReactNode[]): ReactElement {
  return h("div", { style: { display: "flex", ...style } }, ...kinder);
}

function text(style: Stil, inhalt: string): ReactElement {
  return h("div", { style: { display: "flex", ...style } }, inhalt);
}

function bild(src: string, breite: number, hoehe: number, style: Stil = {}): ReactElement {
  return h("img", { src, width: breite, height: hoehe, style: { width: breite, height: hoehe, ...style } });
}

function svgDaten(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

const abstand = (px: number) => div({ height: px, width: 1 });

/** Eine Zeile, die zu lang ist, endet mit "…" statt aus dem Bild zu laufen. */
const EINE_ZEILE: Stil = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };

/** Das Zeichen — dieselben Pfade wie public/marke/sniixx.svg (tests/marke.test.mjs). */
export const ZEICHEN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<rect width="100" height="100" rx="22" fill="#d92b20"/>' +
  '<path d="M32.39 47L45.39 47L39.36 78L26.36 78ZM57.14 38L70.14 38L62.36 78L49.36 78Z" fill="#ffffff"/>' +
  '<path d="M35.89 29L48.89 29L46.36 42L33.36 42ZM60.64 20L73.64 20L71.11 33L58.11 33Z" fill="#ffffff"/>' +
  "</svg>";

/** Die Wortmarke in Tinte — dieselben Pfade wie components/Wortmarke.tsx (tests/marke.test.mjs). */
export const WORTMARKE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="50 -1951 5974.1 1981">' +
  '<path fill="#1c1414" d="M577 27Q453 27 339.5 -7Q226 -41 148 -115Q70 -189 50 -309L361 -371Q369 -294 417 -254Q465 -214 562 -214Q655 -214 696 -246Q737 -278 737 -320Q737 -357 703 -388.5Q669 -420 578 -433L492 -445Q433 -453 364 -468Q295 -483 233 -514.5Q171 -546 132 -603Q93 -660 93 -752Q93 -860 151 -939.5Q209 -1019 315 -1063Q421 -1107 563 -1107Q686 -1107 791.5 -1072Q897 -1037 969.5 -967.5Q1042 -898 1063 -794L756 -731Q749 -764 732 -796.5Q715 -829 678.5 -850.5Q642 -872 577 -872Q507 -872 470 -845.5Q433 -819 433 -778Q433 -743 460 -721.5Q487 -700 531 -687.5Q575 -675 626 -667L730 -652Q816 -640 896 -605Q976 -570 1027.5 -504Q1079 -438 1079 -331Q1079 -213 1013 -133Q947 -53 833 -13Q719 27 577 27ZM1199.3 0V-1080H1540.3V-890Q1591.3 -991 1673.3 -1047Q1761.3 -1107 1887.3 -1107Q2017.3 -1107 2096.8 -1047.5Q2176.3 -988 2212.3 -884.5Q2248.3 -781 2248.3 -649V0H1898.3V-628Q1898.3 -736 1866.8 -792Q1835.3 -848 1754.3 -848Q1653.3 -848 1601.8 -755.5Q1550.3 -663 1550.3 -467V0Z"/>' +
  '<path fill="#d92b20" fill-rule="evenodd" d="M2422.6 0L2773.6 0L2983.6 -1080L2632.6 -1080ZM2658.8 -1215L3009.8 -1215L3078 -1566L2727 -1566ZM2955.3 0L3306.3 0L3563.5 -1323L3212.5 -1323ZM3238.7 -1458L3589.7 -1458L3657.9 -1809L3306.9 -1809Z"/>' +
  '<path fill="#1c1414" transform="translate(187.5 0)" d="M3370.3 0 3779.3 -559 3397.3 -1080H3787.3L4007.3 -743L4208.3 -1080H4601.3L4208.3 -529L4606.3 0H4211.3L3983.3 -353L3762.3 0ZM4600.6 0 5009.6 -559 4627.6 -1080H5017.6L5237.6 -743L5438.6 -1080H5831.6L5438.6 -529L5836.6 0H5441.6L5213.6 -353L4992.6 0Z"/>' +
  "</svg>";

// ── Kopf ────────────────────────────────────────────────────────────────────

function kopf(d: EinheitBildDaten): ReactElement {
  const zahlen = d.hauptzahlen;
  return div(
    { flexDirection: "column", width: BILD_BREITE, backgroundColor: SIGNALROT, padding: `56px ${RAND}px 52px` },
    text({ fontSize: 58, fontWeight: 800, letterSpacing: -1.4, lineHeight: 1.1, color: WEISS, maxWidth: INNEN, ...EINE_ZEILE }, d.titel),
    // Die Quelle neben Sportart und Datum, direkt unter dem Titel. Reicht der
    // Platz nicht, rueckt sie als Ganzes in die naechste Zeile; gekuerzt wird sie
    // nie (kein EINE_ZEILE): ein halber Geraetename ist keine Quellenangabe.
    div(
      { flexWrap: "wrap", alignItems: "baseline", width: INNEN, marginTop: 10, columnGap: 24, rowGap: 4 },
      text({ fontSize: 28, color: WEISS_LEISE, maxWidth: INNEN, ...EINE_ZEILE }, d.zeile),
      d.nennung ? text({ fontSize: 28, fontWeight: 600, color: WEISS, maxWidth: INNEN }, d.nennung) : "",
    ),
    zahlen.length
      ? div(
          { width: INNEN, marginTop: 40 },
          ...zahlen.map((k) =>
            div(
              { flexDirection: "column", width: INNEN / zahlen.length },
              div(
                { alignItems: "baseline" },
                text({ fontSize: 76, fontWeight: 800, letterSpacing: -2, color: WEISS, lineHeight: 1 }, k.wert),
                k.einheit ? text({ fontSize: 32, fontWeight: 600, color: WEISS_LEISE, marginLeft: 8 }, k.einheit) : "",
              ),
              text({ fontSize: 20, fontWeight: 600, letterSpacing: 1.6, color: WEISS_LEISE, textTransform: "uppercase", marginTop: 12 }, k.label),
            ),
          ),
        )
      : "",
  );
}

// ── Kennzahlen ──────────────────────────────────────────────────────────────

function kennzahlLeiste(zahlen: Kennzahl[]): ReactElement {
  const breite = INNEN / Math.max(1, zahlen.length);
  return div(
    { width: INNEN, borderTop: `2px solid ${P.linie}`, borderBottom: `2px solid ${P.linie}`, padding: "24px 0" },
    ...zahlen.map((k, i) =>
      div(
        { flexDirection: "column", width: breite, paddingLeft: i === 0 ? 0 : 18, borderLeft: i === 0 ? "none" : `2px solid ${P.linie}` },
        text({ fontSize: 19, fontWeight: 600, letterSpacing: 1.6, color: P.leise, textTransform: "uppercase" }, k.label),
        div(
          { alignItems: "baseline", marginTop: 8 },
          text({ fontSize: 44, fontWeight: 800, letterSpacing: -0.8, color: P.text }, k.wert),
          k.einheit ? text({ fontSize: 24, fontWeight: 600, color: P.leise, marginLeft: 5 }, k.einheit) : "",
        ),
      ),
    ),
  );
}

// ── Karte ───────────────────────────────────────────────────────────────────

/**
 * Wie hoch die Karte wird. Eine Runde, die nach Norden fuehrt, braucht mehr
 * Hoehe als eine Fahrt dem See entlang — mit fester Hoehe stuende die eine als
 * schmaler Strich in einer breiten, leeren Karte. Gerechnet in der
 * Kartenprojektion, in der swisstopo das Bild liefert.
 */
export function kartenHoehe(route: Route): number {
  const breite = mercX(route.maxLon) - mercX(route.minLon);
  const hoehe = mercY(route.maxLat) - mercY(route.minLat);
  if (!(breite > 0) || !(hoehe > 0)) return KARTE_MIN;
  return Math.round(Math.min(KARTE_MAX, Math.max(KARTE_MIN, (INNEN * hoehe) / breite)));
}

/**
 * Die Karte — oder, wenn kein Kartendienst liefert, die Spur auf gedecktem
 * Grund, wie im Streckenbild vor dem 17.09.2026. Dann gibt es auch nichts zu
 * attribuieren.
 */
async function karte(route: Route): Promise<ReactElement | null> {
  const hoehe = kartenHoehe(route);
  const jpeg = await kartenAusschnitt(route, "karte", INNEN, hoehe, true, "kachel");
  if (jpeg) {
    return bild(`data:image/jpeg;base64,${jpeg.toString("base64")}`, INNEN, hoehe, { borderRadius: 16, border: `2px solid ${P.linie}` });
  }
  const z = zeichneRoute(route, INNEN, hoehe, 40);
  if (!z.pfad) return null;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${INNEN}" height="${hoehe}" viewBox="0 0 ${INNEN} ${hoehe}">` +
    `<path d="${z.pfad}" fill="none" stroke="${SIGNALROT}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="${z.start.x.toFixed(1)}" cy="${z.start.y.toFixed(1)}" r="9" fill="${SIGNALROT}" stroke="${WEISS}" stroke-width="3"/>` +
    (z.rundkurs ? "" : `<circle cx="${z.ende.x.toFixed(1)}" cy="${z.ende.y.toFixed(1)}" r="9" fill="${WEISS}" stroke="${SIGNALROT}" stroke-width="3"/>`) +
    "</svg>";
  return div({ width: INNEN, height: hoehe, backgroundColor: P.diagramm, borderRadius: 16 }, bild(svgDaten(svg), INNEN, hoehe));
}

// ── Kurven ──────────────────────────────────────────────────────────────────

function achsenWert(art: KurvenArt, v: number): string {
  if (art === "pace") return paceMinSek(v);
  return String(Math.round(v));
}

/**
 * Die Linie als SVG — ohne Text, die Beschriftung setzt Satori daneben.
 *
 * Pace steht KOPFUEBER: schneller ist eine kleinere Zahl, soll aber oben
 * liegen, wie in jeder Laufuhr. Sonst saehe ein Intervall wie ein Einbruch aus.
 */
export function kurvenBild(k: BildKurve, breite: number, hoehe: number): { svg: string; min: number; max: number } | null {
  const z = k.werte.filter((v): v is number => v != null && Number.isFinite(v));
  if (z.length < 2) return null;
  let min = Math.min(...z);
  let max = Math.max(...z);
  if (max === min) {
    min -= 1;
    max += 1;
  }
  const luft = (max - min) * 0.12;
  const kopfueber = k.art === "pace";
  const y = massstab(min - luft, max + luft, kopfueber ? 6 : hoehe - 6, kopfueber ? hoehe - 6 : 6);
  const x = massstab(0, Math.max(1, k.werte.length - 1), 0, breite);
  const punkte = k.werte.map((v, i) => (v == null || !Number.isFinite(v) ? null : { x: x(i), y: y(v) }));

  // Flaeche unter jedem zusammenhaengenden Stueck, damit Luecken Luecken bleiben.
  const flaechen: string[] = [];
  let stueck: { x: number; y: number }[] = [];
  const schliesse = () => {
    if (stueck.length > 1) {
      const linie = stueck.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
      flaechen.push(`${linie} L${stueck[stueck.length - 1].x.toFixed(1)} ${hoehe} L${stueck[0].x.toFixed(1)} ${hoehe} Z`);
    }
    stueck = [];
  };
  for (const p of punkte) {
    if (p) stueck.push(p);
    else schliesse();
  }
  schliesse();

  const farbe = KURVE[k.art];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${breite}" height="${hoehe}" viewBox="0 0 ${breite} ${hoehe}">` +
    flaechen.map((d) => `<path d="${d}" fill="${farbe}" fill-opacity="0.12"/>`).join("") +
    `<path d="${pfad(punkte)}" fill="none" stroke="${farbe}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>` +
    "</svg>";
  return { svg, min, max };
}

function zeitText(sek: number): string {
  const s = Math.max(0, Math.round(sek));
  const std = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const zwei = (n: number) => String(n).padStart(2, "0");
  return std > 0 ? `${std}:${zwei(m)}:${zwei(r)}` : `${m}:${zwei(r)}`;
}

function kurvenBlock(d: EinheitBildDaten): ReactElement | null {
  const breite = INNEN - ACHSE_BREITE;
  const hoehe = kurvenHoehe(d.kurven.length);
  const gezeichnet = d.kurven.flatMap((k) => {
    const b = kurvenBild(k, breite, hoehe);
    return b ? [{ k, b }] : [];
  });
  if (gezeichnet.length === 0) return null;

  const tafeln = gezeichnet.map(({ k, b }) =>
    div(
      { flexDirection: "column", width: INNEN, marginBottom: 22 },
      div(
        { justifyContent: "space-between", alignItems: "center", width: INNEN, marginBottom: 10 },
        div(
          { alignItems: "center" },
          div({ width: 14, height: 14, borderRadius: 7, backgroundColor: KURVE[k.art], marginRight: 12 }),
          text({ fontSize: 26, fontWeight: 600, color: P.text }, KURVEN_NAME[k.art]),
        ),
        k.mittel ? text({ fontSize: 24, color: P.leise }, k.mittel) : "",
      ),
      div(
        { width: INNEN, height: hoehe },
        div(
          { flexDirection: "column", justifyContent: "space-between", width: ACHSE_BREITE, height: hoehe, paddingRight: 14 },
          text({ fontSize: 19, color: P.leise, justifyContent: "flex-end" }, achsenWert(k.art, k.art === "pace" ? b.min : b.max)),
          text({ fontSize: 19, color: P.leise, justifyContent: "flex-end" }, achsenWert(k.art, k.art === "pace" ? b.max : b.min)),
        ),
        div({ width: breite, height: hoehe, backgroundColor: P.diagramm, borderRadius: 10, overflow: "hidden" }, bild(svgDaten(b.svg), breite, hoehe)),
      ),
    ),
  );

  const achse =
    d.dauerSek != null && d.dauerSek > 0
      ? div(
          { width: INNEN, paddingLeft: ACHSE_BREITE, justifyContent: "space-between", marginTop: -12 },
          text({ fontSize: 19, color: P.leise }, "0:00"),
          text({ fontSize: 19, color: P.leise }, zeitText(d.dauerSek / 2)),
          text({ fontSize: 19, color: P.leise }, zeitText(d.dauerSek)),
        )
      : "";
  return div({ flexDirection: "column", width: INNEN }, ...tafeln, achse);
}

// ── Pulszonen ───────────────────────────────────────────────────────────────

function zonenBalken(d: EinheitBildDaten): ReactElement | null {
  const zonen = d.zonen.filter((z) => z.minuten > 0);
  const summe = zonen.reduce((s, z) => s + z.minuten, 0);
  if (zonen.length === 0 || summe <= 0) return null;
  // Tinte in fuenf Stufen statt Ampel: eine Zone ist eine Intensitaet, kein Urteil.
  const deckkraft = [0.16, 0.32, 0.5, 0.72, 0.92];
  const breite = (z: { minuten: number }) => Math.max(4, (z.minuten / summe) * INNEN);
  return div(
    { flexDirection: "column", width: INNEN },
    text({ fontSize: 26, fontWeight: 600, color: P.text, marginBottom: 12 }, "Zeit in den Pulszonen"),
    div(
      { width: INNEN, height: 26, borderRadius: 8, overflow: "hidden" },
      ...zonen.map((z) =>
        div({ width: breite(z), height: 26, backgroundColor: `rgba(28,20,20,${deckkraft[Math.min(4, Math.max(0, z.zone - 1))]})` }),
      ),
    ),
    div(
      { width: INNEN, marginTop: 10 },
      ...zonen.map((z) =>
        text(
          { width: breite(z), fontSize: 19, color: P.leise, whiteSpace: "nowrap", overflow: "hidden" },
          breite(z) >= 110 ? `Z${z.zone} · ${z.minuten} Min` : breite(z) >= 40 ? `Z${z.zone}` : "",
        ),
      ),
    ),
  );
}

// ── Runden ──────────────────────────────────────────────────────────────────

function rundenTabelle(d: EinheitBildDaten): ReactElement | null {
  if (d.runden.length < 2) return null;
  const spalten = [140, 205, 205, 230, 180];
  const kopfzeile = ["Runde", "Zeit", "Distanz", d.tempoKopf, "Puls"];
  const zelle = (inhalt: string, i: number, stil: Stil) => text({ width: spalten[i], paddingLeft: 14, ...stil }, inhalt);
  return div(
    { flexDirection: "column", width: INNEN },
    text({ fontSize: 34, fontWeight: 800, letterSpacing: -0.6, color: P.text, marginBottom: 14 }, `Runden · ${d.rundenGesamt}`),
    div(
      { width: INNEN, paddingBottom: 10, borderBottom: `2px solid ${P.linie}` },
      ...kopfzeile.map((t, i) => zelle(t, i, { fontSize: 19, fontWeight: 600, letterSpacing: 1.6, color: P.leise, textTransform: "uppercase" })),
    ),
    ...d.runden.map((r, n) =>
      div(
        { width: INNEN, height: RUNDE_HOEHE, alignItems: "center", backgroundColor: n % 2 === 1 ? P.zebra : "transparent" },
        zelle(String(n + 1), 0, { fontSize: 28, fontWeight: 800, color: P.text }),
        zelle(r.zeit, 1, { fontSize: 28, color: P.text }),
        zelle(r.distanz, 2, { fontSize: 28, color: P.text }),
        zelle(r.tempo, 3, { fontSize: 28, color: P.text }),
        zelle(r.puls, 4, { fontSize: 28, color: P.text }),
      ),
    ),
    d.rundenGesamt > d.runden.length
      ? text({ fontSize: 22, color: P.leise, marginTop: 12, paddingLeft: 14 }, `und ${d.rundenGesamt - d.runden.length} weitere`)
      : "",
  );
}

// ── Fuss ────────────────────────────────────────────────────────────────────

function fuss(): ReactElement {
  return div(
    { width: INNEN, justifyContent: "space-between", alignItems: "center" },
    div({ alignItems: "center" }, bild(svgDaten(ZEICHEN_SVG), 46, 46), bild(svgDaten(WORTMARKE_SVG), 109, 36, { marginLeft: 14 })),
    text({ fontSize: 22, color: P.leise }, "sniixx.com"),
  );
}

// ── Hoehe und Zusammenbau ───────────────────────────────────────────────────

/**
 * Eine Obergrenze fuer die Hoehe — Satori braucht eine feste.
 *
 * Bewusst grosszuegig und NICHT auf den Pixel gerechnet: eine von Hand
 * nachgefuehrte Summe aller Abstaende laeuft bei der ersten Stilaenderung
 * auseinander und schneidet dann den Fuss ab. Gerendert wird mit Luft, und
 * `zuschneiden` nimmt danach weg, was unter dem letzten Inhalt leer blieb.
 */
function hoeheHoechstens(d: EinheitBildDaten): number {
  return Math.round(
    900 +
      (d.route ? KARTE_MAX + 60 : 0) +
      d.kurven.length * (kurvenHoehe(d.kurven.length) + 90) +
      (d.zonen.length ? 160 : 0) +
      (d.runden.length ? 200 + d.runden.length * RUNDE_HOEHE : 0),
  );
}

/**
 * Schneidet das Bild unter dem letzten Inhalt ab.
 *
 * Gesucht wird von unten die erste Zeile, in der ein Pixel deutlich vom Grund
 * abweicht — der Fuss mit Zeichen und Adresse ist immer das Letzte.
 */
async function zuschneiden(png: Buffer): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  const { data, info } = await sharp(png).flatten({ background: P.grund }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(P.grund.slice(i, i + 2), 16));
  const breite = info.width;
  const kanal = info.channels;
  let letzte = info.height - 1;
  suche: for (; letzte > 0; letzte--) {
    const zeile = letzte * breite * kanal;
    for (let x = 0; x < breite; x++) {
      const i = zeile + x * kanal;
      if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) > 24) break suche;
    }
  }
  const hoehe = Math.min(info.height, letzte + 1 + UNTEN);
  return sharp(png).extract({ left: 0, top: 0, width: breite, height: hoehe }).toBuffer();
}

/**
 * Das fertige Bild als JPEG — oder null, wenn etwas fehlt (Schrift, sharp,
 * next/og). Der Aufrufer faellt dann auf das Streckenbild zurueck; eine
 * Trainings-Rueckmeldung darf an einem Bild nie scheitern.
 */
export async function einheitAlsBild(d: EinheitBildDaten): Promise<Buffer | null> {
  try {
    const [fonts, kartenBild] = await Promise.all([schnitte(), d.route ? karte(d.route) : null]);

    const rumpf: ReactNode[] = [];
    if (d.kennzahlen.length) rumpf.push(kennzahlLeiste(d.kennzahlen));
    if (kartenBild) rumpf.push(abstand(36), kartenBild);
    const kurven = kurvenBlock(d);
    if (kurven) rumpf.push(abstand(40), kurven);
    const zonen = zonenBalken(d);
    if (zonen) rumpf.push(abstand(36), zonen);
    const runden = rundenTabelle(d);
    if (runden) rumpf.push(abstand(40), runden);
    rumpf.push(abstand(48), fuss());

    const hoehe = hoeheHoechstens(d);
    const seite = div(
      { flexDirection: "column", width: BILD_BREITE, height: hoehe, backgroundColor: P.grund, fontFamily: "Schibsted Grotesk" },
      kopf(d),
      div({ flexDirection: "column", padding: `36px ${RAND}px 0` }, ...rumpf),
    );

    const antwort = new ImageResponse(seite, { width: BILD_BREITE, height: hoehe, fonts });
    const png = await zuschneiden(Buffer.from(await antwort.arrayBuffer()));
    const { default: sharp } = await import("sharp");
    return await sharp(png).flatten({ background: P.grund }).jpeg({ quality: 90 }).toBuffer();
  } catch (err) {
    console.warn(`[einheitBild] nicht erzeugt: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}
