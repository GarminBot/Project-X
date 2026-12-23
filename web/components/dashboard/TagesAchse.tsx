"use client";

/**
 * Die Tagesachse aus dem Klartext-Entwurf, auf echte Daten gesetzt.
 *
 * DER KERNGEDANKE: ein Tag hat drei Arten von Zeit, und die dritte wird sonst
 * nirgends gezeigt. Belegt (fremde Termine und eigene Zeitangaben),
 * geplant/gemacht (Training) — und RUHIG. Die Stille ist keine Luecke im
 * Bild, sondern ein Messwert mit einer Zahl. Genau das unterscheidet die
 * Achse von einer Terminliste.
 *
 * ZWEI GEOMETRIEN, EINE WAHRHEIT: auf dem Desktop liegt der Tag waagrecht, und
 * dort kommen die Abstaende aus der tatsaechlichen Dauer. Auf dem Handy steht
 * derselbe Tag als kompakte Liste — eine Zeile je Eintrag, in der Reihenfolge
 * des Tages. Die Dauer der ruhigen Strecken steht als Zahl in der Zeile, nicht
 * als Leerraum: bis zum 05.09.2026 wuchsen sie proportional, und "4 Std ruhig"
 * war dann 200 px Nichts zwischen zwei Eintraegen. Das las sich nicht als
 * Achse, sondern als Luecke.
 *
 * MASCHINENLESBAR: die Liste steht IMMER im DOM, auf dem Desktop nur fuer
 * Vorleser und andere Programme (sm:sr-only). Die Grafik ist aria-hidden und
 * traegt keine Auskunft, die nicht auch als Text dasteht. Wer diese Seite
 * ohne Augen liest, verliert nichts.
 *
 * KLIENT, seit jeder Block anklickbar ist: ein Klick oeffnet die Karte mit
 * dem, was zu diesem Block bekannt ist (Distanz, Puls, Ort, Quelle …). Die
 * Zeilen darin kommen fertig vom Server — die Achse rechnet nichts nach.
 * Und die Jetzt-Linie wandert mit der Uhr des Athleten weiter, statt beim
 * Stand des Seitenaufrufs stehenzubleiben.
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import { uhrzeit, dauerText, tageszeitWort } from "@/lib/zeitformat";
import { loescheTagesblockAction } from "@/lib/tagesblockActions";
import { useOrtszeitMinuten } from "@/components/useOrtszeit";
import GarminNennung from "@/components/GarminNennung";

export type AchsenBlock = {
  art: "gemacht" | "geplant" | "belegt";
  /** Dezimalstunden, z.B. 18.5 fuer 18:30 */
  von: number;
  bis: number;
  titel: string;
  detail?: string | null;
  /**
   * true, wenn die Uhrzeit NICHT feststeht (geplante Einheit hat nur einen
   * Tagesabschnitt, keine Startzeit). Solche Bloecke werden gestrichelt
   * gezeichnet und im Text als "vormittags"/"nachmittags" benannt, damit die
   * Achse keine Genauigkeit behauptet, die es nicht gibt.
   */
  unscharf?: boolean;
  /**
   * Das Wort fuer die geplante Tageszeit ("vormittags"), aus dem PLAN.
   *
   * Nicht aus `von` abgeleitet: ein unscharfer Block wird verschoben, wenn er
   * sonst in der Vergangenheit laege — und dann stuende "nachmittags" an einer
   * Einheit, die fuer den Morgen geplant ist. Die Stelle ist Zeichnung, das
   * Wort ist Plan.
   */
  tageszeit?: string;
  /**
   * Abgesagter Wettkampf: der Block bleibt stehen, wird aber durchgestrichen
   * und gedaempft — dieselbe Regel wie im Wochenband und in der Terminliste.
   * Ohne ihn stuende der Kalendertermin des Vereins weiter als "belegt" da,
   * obwohl der Athlet gesagt hat, dass das Spiel ausfaellt.
   */
  abgesagt?: boolean;
  /** Woher der Block stammt — entscheidet ueber Beschriftung und Loeschbarkeit. */
  quelle?: "aktivitaet" | "plan" | "kalender" | "eigen";
  /** Womit aufgezeichnet wurde, wenn eine Garmin-Uhr dabei war (lib/garminNennung.ts) — steht dann statt "von deiner Uhr". */
  nennung?: string | null;
  id?: string;
  /** Fertige Detailzeilen fuer die Karte. */
  info?: string[];
  link?: { href: string; text: string } | null;
  /** Vom Athleten selbst eingetragen — darf hier geloescht werden. */
  loeschbar?: boolean;
  /** Wiederkehrend: die Regel dahinter. Loeschen setzt dann nur eine Ausnahme fuer `datum`. */
  regelId?: string | null;
  datum?: string;
};

export type AchsenStille = {
  von: number;
  bis: number;
  /** kurz, fuer die Achse: "4 Std ruhig" */
  label: string;
};

// Liegen in lib/zeitformat.ts — eine Bibliothek darf nicht von einer
// Komponente abhaengen. Hier nur weitergereicht, damit bestehende Importe
// unveraendert weiterlaufen.
export { uhrzeit, dauerText } from "@/lib/zeitformat";

const ART_WORT: Record<AchsenBlock["art"], string> = {
  gemacht: "absolviert",
  geplant: "geplant",
  belegt: "belegt",
};

const QUELLE_WORT: Record<NonNullable<AchsenBlock["quelle"]>, string> = {
  aktivitaet: "Aufgezeichnet von deiner Uhr",
  plan: "Aus deinem Trainingsplan",
  kalender: "Aus deinem Kalender",
  eigen: "Von dir eingetragen, über den Coach",
};

export default function TagesAchse({
  von,
  bis,
  jetzt,
  bloecke,
  stille,
  nachtBis,
  nachtDauerStd,
  fenster,
  karte,
  zeitzone,
  nennung,
}: {
  von: number;
  bis: number;
  /** Dezimalstunden. null, wenn die Uhrzeit ausserhalb des Fensters liegt. */
  jetzt: number | null;
  bloecke: AchsenBlock[];
  stille: AchsenStille[];
  /** Ende der Nacht laut Geraet, falls bekannt und im Fenster — gezeichnet als Block vom linken Rand. */
  nachtBis?: number | null;
  /** Schlafdauer in Stunden, fuer die Beschriftung des Nachtblocks. */
  nachtDauerStd?: number | null;
  /**
   * Die freie Strecke, von der die Schlagzeile spricht. Kommt von aussen,
   * damit Ueberschrift und Einfaerbung dieselbe Rechnung benutzen statt zwei.
   */
  fenster?: { von: number; bis: number } | null;
  /** Die Rufkarte ueber der naechsten Einheit. */
  karte?: { von: number; titel: string; marke?: string | null; zeile?: string | null } | null;
  /** Zeitzone des Athleten — die Jetzt-Linie tickt darin weiter. */
  zeitzone?: string | null;
  /** Garmin als Quelle der Nacht und der aufgezeichneten Bloecke — im Kopf, nicht erst in der Karte. */
  nennung?: string | null;
}) {
  const spanne = Math.max(1, bis - von);
  const pct = (h: number) => ((h - von) / spanne) * 100;
  const breite = (a: number, b: number) => ((b - a) / spanne) * 100;

  // Die Uhr laeuft im Browser weiter. Bis zur Hydrierung gilt der Wert vom
  // Server, danach die Minute jetzt — nur innerhalb des Fensters.
  const liveMin = useOrtszeitMinuten(zeitzone);
  const jetztLive =
    liveMin == null ? jetzt : liveMin / 60 >= von && liveMin / 60 <= bis ? liveMin / 60 : null;

  const sortiert = [...bloecke].sort((a, b) => a.von - b.von);

  // Welcher Block ist aufgeklappt — ueber einen SCHLUESSEL, nicht einen
  // Index: nach "Von der Achse nehmen" ruecken die Bloecke nach, und ein
  // Index zeigte dann die Karte des NAECHSTEN Blocks, samt dessen Loeschknopf.
  // Fuer Liste und Band gemeinsam, damit beide Geometrien dasselbe zeigen.
  const schluessel = (b: AchsenBlock) => `${b.quelle ?? b.art}:${b.id ?? `${b.von}-${b.titel}`}`;
  const [offen, setOffen] = useState<string | null>(null);
  useEffect(() => {
    if (offen == null) return;
    const zu = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOffen(null);
    };
    document.addEventListener("keydown", zu);
    return () => document.removeEventListener("keydown", zu);
  }, [offen]);
  const umschalten = (b: AchsenBlock) => {
    const k = schluessel(b);
    setOffen((o) => (o === k ? null : k));
  };
  const istOffen = (b: AchsenBlock) => offen === schluessel(b);

  const stunden: number[] = [];
  for (let h = Math.ceil(von); h <= Math.floor(bis); h++) stunden.push(h);

  // Nur EIN Termin wird ueber dem Band beschriftet: der breiteste. Zwei
  // Zeilen nebeneinander lagen sonst uebereinander und waren zusammen
  // unlesbar — und jeder einzelne steht ohnehin oben im Text.
  // Wo im Fenster ist Platz fuer sein Wort? Faengt gleich am Anfang eine
  // Einheit an, deckt sie die Beschriftung zu — dann steht sie rechts.
  const fensterLinks =
    fenster == null ||
    (sortiert.filter((b) => b.art !== "belegt" && b.bis > fenster.von).sort((a, b) => a.von - b.von)[0]?.von ??
      fenster.bis) -
      fenster.von >=
      (fenster.bis - fenster.von) * 0.2;

  const termin =
    sortiert
      .filter((b) => b.art === "belegt")
      .sort((a, b) => b.bis - b.von - (a.bis - a.von))[0] ?? null;

  // ── ZEILEN UEBER DEM BAND ─────────────────────────────────────────────
  // Jede absolvierte Einheit traegt ihren Namen und ihre Zeit darueber — so
  // ist sie als Aufzeichnung erkennbar, nicht nur als gefuellter Block. Dazu
  // der breiteste Termin. Was sich ueberlagern wuerde, faellt weg: die
  // Beschriftungen stehen nach Position sortiert, und eine, die zu nah an der
  // vorigen beginnt, wird nicht gezeichnet (im Text oben steht sie ohnehin).
  const beschriftungen: { left: number; text: string; ton: "ink" | "muted" }[] = [];
  const kandidaten = [
    ...sortiert
      .filter((b) => b.art === "gemacht")
      .map((b) => ({ left: pct(b.von), text: `${b.titel}, ${uhrzeit(b.von)} bis ${uhrzeit(b.bis)}`, ton: "ink" as const })),
    ...(termin ? [{ left: pct(termin.von), text: `${termin.titel}, ${uhrzeit(termin.von)} bis ${uhrzeit(termin.bis)}`, ton: "muted" as const }] : []),
  ].sort((a, b) => a.left - b.left);
  for (const k of kandidaten) {
    const letzte = beschriftungen[beschriftungen.length - 1];
    if (letzte && k.left - letzte.left < 16) continue;
    beschriftungen.push(k);
  }

  // Ein gemeinsamer, chronologischer Strom aus Bloecken und Stille — das ist
  // die Reihenfolge, in der ein Mensch (und ein Vorleser) den Tag liest.
  type Eintrag =
    | { typ: "block"; von: number; bis: number; b: AchsenBlock; i: number }
    | { typ: "stille"; von: number; bis: number; s: AchsenStille }
    | { typ: "nacht"; von: number; bis: number }
    | { typ: "jetzt"; von: number; bis: number };

  // Die Nacht: vom Fensteranfang bis zum Aufwachen. Sie steht VOR allem
  // anderen — der Tag beginnt nicht um 06:00, sondern wenn der Athlet wach ist.
  const nacht = nachtBis != null && nachtBis > von ? { von, bis: nachtBis } : null;
  const nachtText = nacht
    ? `Nacht bis ${uhrzeit(nacht.bis)}${nachtDauerStd != null ? ` · ${dauerText(nachtDauerStd * 60)}` : ""}`
    : "";

  const strom: Eintrag[] = [
    ...(nacht ? [{ typ: "nacht", von: nacht.von, bis: nacht.bis } as Eintrag] : []),
    ...sortiert.map((b, i): Eintrag => ({ typ: "block", von: b.von, bis: b.bis, b, i })),
    ...stille.map((s): Eintrag => ({ typ: "stille", von: s.von, bis: s.bis, s })),
    ...(jetztLive != null ? [{ typ: "jetzt", von: jetztLive, bis: jetztLive } as Eintrag] : []),
  ].sort((a, b) => a.von - b.von || (a.typ === "jetzt" ? -1 : 1));

  // Findet sich der Schluessel nicht mehr (Block geloescht, Seite neu
  // geladen), ist keine Karte offen.
  const offenerBlock = offen != null ? (sortiert.find((b) => schluessel(b) === offen) ?? null) : null;

  return (
    /* Die Einblend-Animation (rise) macht die Sektion zu einem eigenen
       Stapelkontext — eine geoeffnete Karte mit z-20 blieb deshalb HINTER der
       Belegzeile darunter, die spaeter im DOM steht. Solange eine Karte offen
       ist, hebt sich die ganze Sektion an. */
    <section aria-labelledby="tagesachse-titel" className={offen != null ? "rise rise-2 relative z-30" : "rise rise-2"}>
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 id="tagesachse-titel" className="abschnitt-titel">
            Dein Tag, {uhrzeit(von)} bis {uhrzeit(bis)}
          </h2>
          <GarminNennung text={nennung} className="mt-0.5" />
        </div>
        <p className="text-[11px] text-faint">Nacht, belegt, ruhig und geplant: vier Arten von Zeit. Antippen für Details.</p>
      </div>

      {/* ── DER TAG ALS TEXT ────────────────────────────────────────────────
          Auf dem Handy die eigentliche Darstellung, auf dem Desktop dieselben
          Fakten fuer Vorleser und andere Programme. */}
      <div className="sm:sr-only">
        {strom.length === 0 ? (
          <p className="text-sm text-muted">
            Für heute ist nichts eingetragen, weder ein Training noch ein Termin.
          </p>
        ) : (
          <ol className="relative flex flex-col">
            {/* Keine Mindesthoehe und kein Dehnen: die Liste ist so hoch wie
                ihre Zeilen. Eine aufgeklappte Detailkarte verlaengert sie. */}
            <li aria-hidden="true" className="pointer-events-none absolute bottom-1 left-[4.25rem] top-1 w-px bg-hairline" />
            {strom.map((e, i) => {
              if (e.typ === "jetzt") {
                return (
                  <li key={`jetzt-${i}`} className="relative flex shrink-0 items-center gap-4 py-1">
                    <span className="tnum w-16 shrink-0 text-right text-[11px] font-medium leading-tight text-ink">
                      jetzt
                      <br />
                      {uhrzeit(e.von)}
                    </span>
                    {/* Mittig auf der Linie (4.25rem), und rechts der Uhrzeit
                        (die endet bei 4rem) — bei 3.9rem lag der Punkt auf der
                        letzten Ziffer. */}
                    <span aria-hidden="true" className="absolute left-[4.03rem] h-[7px] w-[7px] rounded-full bg-ink" />
                    <span className="text-sm text-muted">Hier stehst du gerade.</span>
                  </li>
                );
              }

              if (e.typ === "nacht") {
                return (
                  <li
                    key={`nacht-${i}`}
                    className="relative flex items-center gap-4 py-1.5"
                  >
                    <span className="w-16 shrink-0" />
                    {/* Gepunktet wie der Block auf dem Desktop — dieselbe Zeitart, dieselbe Schreibweise. */}
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 left-[4.25rem] top-1 w-[5px] -translate-x-[2px] bg-[radial-gradient(var(--tick)_1px,transparent_1.2px)] [background-size:5px_5px]"
                    />
                    <span className="tnum text-[11px] uppercase tracking-[0.06em] text-muted">{nachtText}</span>
                  </li>
                );
              }

              if (e.typ === "stille") {
                return (
                  <li
                    key={`ruhig-${i}`}
                    className="relative flex items-center gap-4 py-1.5"
                  >
                    <span className="w-16 shrink-0" />
                    <span className="tnum text-[11px] uppercase tracking-[0.06em] text-faint">{e.s.label}</span>
                  </li>
                );
              }

              const b = e.b;
              const auf = istOffen(b);
              return (
                <li key={`b-${i}`} className="relative flex shrink-0 items-start gap-4 py-1">
                  {/* Ohne feste Uhrzeit bleibt die Spalte leer — das Wort
                      "nachmittags" ist breiter als sie und stand sonst halb
                      ausserhalb. Es steht dafuer in der Beschreibung. */}
                  <span className="tnum w-16 shrink-0 pt-0.5 text-right text-[11px] text-faint">
                    {b.unscharf ? "" : uhrzeit(b.von)}
                  </span>
                  <span
                    aria-hidden="true"
                    className={[
                      "absolute left-[4.25rem] mt-[0.55rem] h-px w-2 -translate-x-px",
                      b.art === "belegt" ? "bg-tick" : "bg-brand",
                    ].join(" ")}
                  />
                  <span className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => umschalten(b)}
                      aria-expanded={auf}
                      className="block w-full text-left"
                    >
                      <span
                        className={[
                          "block text-sm font-medium",
                          b.abgesagt ? "text-muted line-through decoration-hairline" : "text-ink",
                        ].join(" ")}
                      >
                        {b.art === "gemacht" ? <span aria-hidden="true" className="mr-1 text-brand">✓</span> : null}
                        {b.titel}
                      </span>
                      <span className="block text-xs text-muted">
                        {b.unscharf ? `${b.tageszeit ?? tageszeitWort(b.von)}, ` : ""}
                        {b.abgesagt ? "abgesagt" : ART_WORT[b.art]}
                        {b.bis > b.von ? `, ${dauerText((b.bis - b.von) * 60)}` : ""}
                        {b.detail ? ` — ${b.detail}` : ""}
                      </span>
                    </button>
                    {auf && <BlockKarte b={b} inline />}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* ── DER TAG ALS ACHSE ───────────────────────────────────────────────
          Erst ab sm, und ausdruecklich ohne eigene Auskunft: alles hier steht
          oben schon als Text.

          EIN BAND, nicht drei Spuren — so wie im Entwurf. Das geht nur, weil
          die Beschriftungen NICHT im Band stehen: der Termin traegt seine
          Zeile darueber, die geplante Einheit ihre Karte oben. Ueberschneiden
          sich zwei Bloecke wirklich, deckt das Training den Termin teilweise
          ab und bleibt an beiden Seiten sichtbar. Genau das ist die Aussage. */}
      {/* Der Rahmen ist NICHT aria-hidden, nur das Band darin: die Detailkarte
          (unten) steht als Geschwister neben dem Band, damit ihre Knoepfe fuer
          Tastatur und Vorleser erreichbar bleiben. */}
      <div className="relative hidden sm:block">
        <div aria-hidden="true" className="relative h-[11.75rem]">
          {/* Stundenraster, hinter allem */}
          {stunden.map((h) => (
            <span
              key={`g${h}`}
              style={{ left: `${pct(h)}%` }}
              className="absolute top-[4.9rem] h-[3.2rem] w-px bg-hairline"
            />
          ))}

          {/* ── DAS FENSTER ───────────────────────────────────────────────
              Die freie Strecke, von der die Schlagzeile spricht. Dieselbe
              Groesse an derselben Stelle: die Ueberschrift oben und die
              Einfaerbung hier duerfen nicht auseinanderlaufen. */}
          {fenster && fenster.bis > fenster.von && (
            <span
              style={{ left: `${pct(fenster.von)}%`, width: `${breite(fenster.von, fenster.bis)}%` }}
              className={[
                "absolute top-[5.9rem] flex h-[1.7rem] items-center overflow-hidden rounded-[3px] bg-brand/[0.07] px-1.5 text-[11px] font-semibold text-rose-700 dark:text-brand",
                fensterLinks ? "justify-start" : "justify-end",
              ].join(" ")}
            >
              {breite(fenster.von, fenster.bis) >= 7 ? "Fenster" : ""}
            </span>
          )}

          {/* ── DIE RUFKARTE ──────────────────────────────────────────────
              Was als Naechstes ansteht, mit Namen und Zustand. Sie haengt per
              Steg am Block, statt ihn zu beschriften: im Band waere der Titel
              entweder abgeschnitten oder ueber dem Nachbarn.

              min() haelt sie im Bild, wenn der Block weit rechts liegt. Der
              Steg sitzt weiterhin am BLOCK und trifft dann die Unterkante der
              Karte weiter innen — verbunden bleibt es in jedem Fall. */}
          {karte && (
            <>
              <span
                style={{ left: `min(${pct(karte.von)}%, calc(100% - 15.5rem))` }}
                className="absolute top-0 w-[15.5rem] rounded-[4px] border border-hairline border-l-2 border-l-brand bg-surface px-2.5 py-1.5"
              >
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-[12.5px] font-medium text-ink">{karte.titel}</span>
                  {karte.marke && (
                    <span className="ml-auto shrink-0 whitespace-nowrap rounded-full bg-brand-tint px-2 py-[2px] text-[10.5px] font-semibold text-ink">
                      {karte.marke}
                    </span>
                  )}
                </span>
                {karte.zeile && <span className="mt-[1px] block truncate text-[11.5px] text-muted">{karte.zeile}</span>}
              </span>
              <span
                style={{ left: `${pct(karte.von)}%` }}
                className="absolute top-[3.1rem] h-[2.8rem] w-[2px] bg-brand"
              />
            </>
          )}

          {/* ── DIE NACHT ─────────────────────────────────────────────────
              Ein Block im Band, vom linken Rand bis zum Aufwachen — gepunktet,
              damit er sich von belegt (schraffiert) und ruhig (Linien)
              unterscheidet. Die Beschriftung steht IM Block auf einem kleinen
              Untergrund; ist er zu schmal dafuer, steht sie wie frueher
              darueber, ausser dort beginnt gleich der Name einer Einheit. Vorher stand hier nur der Text, und das Band darunter
              war leer, als haette der Tag um 06:00 begonnen. */}
          {nacht && (
            <>
              <span
                style={{ left: `${pct(nacht.von)}%`, width: `${breite(nacht.von, nacht.bis)}%` }}
                className="absolute top-[5.95rem] flex h-[1.6rem] items-center overflow-hidden rounded-r-[2px] border-y border-r border-hairline bg-[radial-gradient(var(--tick)_1px,transparent_1.2px)] [background-size:6px_6px] px-1.5"
              >
                {breite(nacht.von, nacht.bis) >= 14 && (
                  <span className="whitespace-nowrap rounded-[2px] bg-surface px-1 text-[11px] leading-tight text-muted">{nachtText}</span>
                )}
              </span>
              {breite(nacht.von, nacht.bis) < 14 && (beschriftungen[0]?.left ?? 100) >= 16 && (
                <span className="absolute left-0 top-[4.5rem] whitespace-nowrap text-[11px] leading-tight text-faint">{nachtText}</span>
              )}
            </>
          )}

          {/* ── ZEILEN UEBER DEM BAND ─────────────────────────────────────
              Jede Aufzeichnung mit Name und Zeit, der breiteste Termin. Was
              sich ueberlagern wuerde, ist oben schon aussortiert. */}
          {beschriftungen.map((z, i) => (
            <span
              key={`z${i}`}
              style={{ left: `${z.left}%` }}
              className={[
                "absolute top-[4.5rem] max-w-[38%] truncate whitespace-nowrap text-[11px] leading-tight",
                z.ton === "ink" ? "font-medium text-ink" : "text-muted",
              ].join(" ")}
            >
              {z.text}
            </span>
          ))}

          {/* ── DAS BAND ──────────────────────────────────────────────────
              Belegtes zuerst, Training darueber: bei einer echten
              Ueberschneidung soll das Training oben liegen. Jeder Block ist
              ein Knopf — ausserhalb der Tab-Reihenfolge, weil das Band
              aria-hidden ist und die Liste oben dieselben Knoepfe traegt. */}
          {sortiert.map((b, i) =>
            b.art === "belegt" ? (
              <button
                key={`belegt${i}`}
                type="button"
                tabIndex={-1}
                onClick={() => umschalten(b)}
                style={{ left: `${pct(b.von)}%`, width: `${Math.max(0.6, breite(b.von, b.bis))}%` }}
                className={[
                  "absolute top-[5.95rem] h-[1.6rem] rounded-[2px] border bg-[repeating-linear-gradient(45deg,var(--rule)_0_1px,transparent_1px_5px)] transition-[border-color] duration-150",
                  istOffen(b) ? "border-ink" : "border-hairline hover:border-tick",
                  b.quelle === "eigen" ? "bg-[repeating-linear-gradient(-45deg,var(--rule)_0_1px,transparent_1px_5px)]" : "",
                ].join(" ")}
              />
            ) : null,
          )}

          {stille.map((s, i) => {
            const w = breite(s.von, s.bis);
            return (
              <span
                key={`s${i}`}
                style={{ left: `${pct(s.von)}%`, width: `${w}%` }}
                className="absolute top-[5.95rem] flex h-[1.6rem] items-center gap-2 overflow-hidden border-x border-tick text-[11px] text-faint"
              >
                <span className="h-px flex-1 bg-tick" />
                {w >= 13 && <span className="tnum shrink-0 whitespace-nowrap">{s.label}</span>}
                <span className="h-px flex-1 bg-tick" />
              </span>
            );
          })}

          {/* Training. Eine absolvierte Einheit traegt ihren Namen im Block
              (und ihre Zeile darueber), eine geplante ihre Startzeit — der
              Name steht dann in der Karte. Ohne feste Uhrzeit bleibt der Block
              gestrichelt und ungefuellt: er behauptet dann nichts ueber den
              Zeitpunkt. */}
          {sortiert.map((b, i) => {
            if (b.art === "belegt") return null;
            const w = Math.max(1.2, breite(b.von, b.bis));
            return (
              <button
                key={`t${i}`}
                type="button"
                tabIndex={-1}
                onClick={() => umschalten(b)}
                style={{ left: `${pct(b.von)}%`, width: `${w}%` }}
                className={[
                  "tnum absolute top-[5.85rem] flex h-[1.8rem] items-center justify-center overflow-hidden whitespace-nowrap rounded-[3px] px-1.5 text-[11px] font-medium transition-transform duration-150 ease-out active:scale-[0.97]",
                  b.abgesagt
                    ? "bg-surface-2 text-muted line-through decoration-1 ring-1 ring-inset ring-hairline"
                    : b.unscharf
                      ? "border border-dashed border-brand bg-surface text-brand"
                      : "bg-brand-fill text-[color:var(--brand-foreground)]",
                  istOffen(b) ? "ring-2 ring-ink ring-offset-1 ring-offset-[color:var(--background)]" : "",
                ].join(" ")}
              >
                {w < 5 ? "" : b.abgesagt ? "abgesagt" : b.art === "geplant" ? (b.unscharf ? (b.tageszeit ?? tageszeitWort(b.von)) : uhrzeit(b.von)) : `✓ ${b.titel}`}
              </button>
            );
          })}

          {/* Die Jetzt-Linie trennt, was war, von dem, was kommt — und
              wandert mit der Uhr. */}
          {jetztLive != null && (
            <>
              <span style={{ left: `${pct(jetztLive)}%` }} className="absolute top-[4.1rem] h-[4.5rem] w-[1.5px] bg-ink" />
              <span style={{ left: `${pct(jetztLive)}%` }} className="absolute top-[4.1rem] -ml-[3px] h-[7px] w-[7px] rounded-full bg-ink" />
              <span
                style={{ left: `${pct(jetztLive)}%` }}
                className="tnum absolute top-[3.15rem] -translate-x-full whitespace-nowrap pr-2 text-[11px] text-ink"
                suppressHydrationWarning
              >
                jetzt {uhrzeit(jetztLive)}
              </span>
            </>
          )}

          <div className="absolute left-0 right-0 top-[8.1rem] border-t border-rule">
            {stunden.map((h) => (
              <span key={`t${h}`}>
                <span
                  style={{ left: `${pct(h)}%` }}
                  className={`absolute top-0 w-px ${h % 2 === 0 ? "h-[5px] bg-tick" : "h-[3px] bg-hairline"}`}
                />
                {h % 2 === 0 && (
                  <span
                    style={{ left: `${pct(h)}%` }}
                    className="tnum absolute top-[8px] -translate-x-1/2 text-[10px] text-faint"
                  >
                    {uhrzeit(h)}
                  </span>
                )}
              </span>
            ))}
          </div>

        </div>

        {/* ── DIE DETAILKARTE (Desktop) ───────────────────────────────────
            Unter dem Band, am Block ausgerichtet, im Bild gehalten — und
            AUSSERHALB des aria-hidden-Bands, damit Schliessen, Link und
            Loeschknopf erreichbar sind. Escape schliesst sie. */}
        {offenerBlock && (
          <div
            style={{ left: `min(${pct(offenerBlock.von)}%, calc(100% - 19rem))` }}
            className="absolute top-[10.4rem] z-20 w-[19rem]"
          >
            <BlockKarte b={offenerBlock} schliessen={() => setOffen(null)} />
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Die Karte zu einem Block: was, wann, woher — und was man damit tun kann.
 *
 * Inline (Handy-Liste) oder schwebend (Desktop-Band), derselbe Inhalt.
 */
function BlockKarte({ b, inline, schliessen }: { b: AchsenBlock; inline?: boolean; schliessen?: () => void }) {
  const zeit = b.unscharf
    ? `${b.tageszeit ?? tageszeitWort(b.von)}, ${dauerText((b.bis - b.von) * 60)}`
    : `${uhrzeit(b.von)} bis ${uhrzeit(b.bis)}${b.bis > b.von ? `, ${dauerText((b.bis - b.von) * 60)}` : ""}`;
  return (
    <div
      role="group"
      aria-label={`Details: ${b.titel}`}
      className={[
        "rounded-[10px] border border-hairline bg-surface px-3 py-2.5 text-[12.5px] leading-relaxed text-ink",
        inline ? "mt-2" : "shadow-[0_8px_24px_-12px_rgba(0,0,0,0.25)]",
      ].join(" ")}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{b.titel}</p>
          <GarminNennung text={b.nennung ? `Aufgezeichnet mit ${b.nennung}` : null} />
          <p className="tnum text-muted">
            {b.abgesagt ? "abgesagt" : ART_WORT[b.art]}, {zeit}
          </p>
        </div>
        {schliessen && (
          <button
            type="button"
            onClick={schliessen}
            aria-label="Schliessen"
            className="-mr-1 -mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
      {b.quelle && !b.nennung && <p className="mt-1 text-[11.5px] text-faint">{QUELLE_WORT[b.quelle]}</p>}
      {b.info && b.info.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 border-t border-hairline pt-1.5 text-muted">
          {b.info.map((z, i) => (
            <li key={i} className="tnum">
              {z}
            </li>
          ))}
        </ul>
      )}
      {(b.link || (b.loeschbar && b.id)) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {b.link && (
            <Link href={b.link.href} className="text-brand underline underline-offset-2">
              {b.link.text}
            </Link>
          )}
          {b.loeschbar && b.id && (
            <form action={loescheTagesblockAction.bind(null, { id: b.id, regelId: b.regelId ?? null, datum: b.datum })}>
              {/* Bei einer Wochenregel ist das eine Ausnahme fuer heute — die
                  Regel bleibt. Das Wort sagt es, damit niemand "nie mehr"
                  erwartet oder befuerchtet. */}
              <button type="submit" className="text-[12px] text-muted underline underline-offset-2 hover:text-ink">
                {b.regelId ? "Heute nicht" : "Von der Achse nehmen"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
