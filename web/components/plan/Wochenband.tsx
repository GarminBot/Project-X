"use client";

/**
 * Das Wochenband: der Plan als Kalender, eine Zeile je Woche, ein Block je
 * Einheit — so hoch, wie die Einheit lang ist, so kraeftig, wie sie hart ist.
 * Der Rhythmus der Woche (locker, hart, locker, lang) ist damit sichtbar,
 * bevor man einen Titel liest.
 *
 * ECHTES RASTER STATT SVG. Die erste Fassung zeichnete das Band als SVG mit
 * 10-Punkt-Text in den Bloecken; auf 1600 px waren Titel abgeschnitten
 * ("Longrun Zone 1…") und liefen in die Schraffur. Als HTML bricht der Titel
 * um, jeder Block ist ein Knopf, und die Klickflaeche ist der Block selbst.
 *
 * EIN KLICK ZEIGT DIE EINHEIT — hier, nicht in einer zweiten Liste darunter.
 * Vorher stand unter dem Band derselbe Plan nochmal als Liste; das war die
 * eigentliche Unuebersichtlichkeit. Jetzt klappt die Karte auf, mit
 * Beschreibung, Wettkampf und allem, was man mit der Einheit tun kann (Uhr,
 * .fit) — im Band unter der Woche, in der Agenda auf dem Handy direkt unter
 * dem angetippten Tag (warum, steht bei `Wochenband` unten).
 *
 * NICHTS SIEHT AUS WIE NULL, WAS UNBEKANNT IST: ein Tag ohne Planzeile ist
 * schraffiert und heisst "noch offen"; eine Einheit ohne Dauer ist ein
 * gestrichelter Block mit "Dauer offen", kein kleiner Balken. Vergangene Tage
 * zeigen, was daraus wurde — dieselbe Zuordnung wie der Rueckblick.
 *
 * AUF DEM HANDY IST ES EINE AGENDA, KEIN BAND. Das Raster aus sieben Spalten
 * wird dort zu sieben gestapelten Kacheln, und damit verliert die Hoehe ihren
 * Sinn: man sieht die Tage nie nebeneinander, es gibt nichts zu vergleichen.
 * Gemessen kostete das 72-87 px je Tag — davon 22 px fuer eine Zeile, auf der
 * nur der Wochentag stand — also gut vier Bildschirme fuer drei Wochen. Und
 * weil der Standardplan keine Dauern traegt, stand an zehn von vierzehn
 * Einheiten "Dauer offen": dieselbe Nicht-Aussage, zehnmal untereinander.
 *
 * Die Handy-Fassung zeigt deshalb eine Karte je Tag (seit 23.11.2026, Fynn mit
 * einem Screenshot von RestorTrain: "die trainingsplan übersicht ist etwas
 * unübersichtlich"): Wochentag und Datum links, rechts die Karte mit Symbol der
 * Sportart, Titel, Dauer und dem Intervall-Profil (lib/intensitaetsProfil.ts:
 * Einlaufen, Bloecke, Pausen — so breit, wie sie dauern, so hoch, wie sie hart
 * sind). Eine Zeile Beschreibung steht dort nicht mehr: sie machte jede Zeile
 * anders hoch, und ein Tippen zeigt sie ganz. Ab md bleibt das Band (Fynn:
 * "ähnlich wie jetzt"), mit demselben Symbol und Profil im Block. Beide
 * Ansichten stehen im Markup und werden per hidden/md:hidden umgeschaltet —
 * kein Media-Query-Zustand, kein Flackern beim Hydrieren, und die Karte mit
 * den Einzelheiten ist fuer beide dieselbe.
 *
 * Der Kopf jeder Woche nennt fuer die laufende Woche den Stand: trainiert
 * gegen geplant ("1 Std 5 Min von 5 Std 15 Min"), mit einem Messbalken in
 * Tinte (Rot heisst nie "gut", CLAUDE.md Design).
 */

import { useLayoutEffect, useRef, useState } from "react";
import Erklaerung from "@/components/Erklaerung";
import GarminNennung from "@/components/GarminNennung";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import { pushWorkoutToWatchAction, removeWorkoutFromWatchAction } from "@/lib/actions";
import type { BandEinheit, BandTag, BandWoche, RueckblickEinheit, SportSymbol, Wochenband as WochenbandDaten } from "@/lib/planKlartext";
import type { ProfilAbschnitt, ProfilStufe } from "@/lib/intensitaetsProfil";
import { dauerKurz, istRuhe, strahlKurz, tagMitDatum, WOCHENTAG_LANG, wochentagIndex } from "@/lib/planKlartext";
import { terminKennzahlen, terminTitel, type GemeinsamerTermin } from "@/lib/partnerTermine";
import { uhrAbweichung } from "@/lib/uhr/zuruecklesen";
import EinheitAufbau from "./EinheitAufbau";

/**
 * Ein gemeinsamer Termin als Zeile — Verabredung oder Clublauf. Gruen wie die
 * Marke, nicht Bernstein wie ein Wettkampf: ein Termin mit Menschen, kein
 * Termin gegen die Uhr. Abgesagt: durchgestrichen, wie beim Wettkampf.
 */
function GemeinsamZeile({ g, klein }: { g: GemeinsamerTermin; klein?: boolean }) {
  const aus = g.status === "abgesagt";
  // Ein Clublauf, fuer den der Athlet nicht eingetragen ist, ist Information:
  // blass, mit dem Wort dazu — er steht nicht im Plan, er koennte es.
  const info = !g.eingetragen;
  return (
    <span className={`flex items-baseline gap-2 ${klein ? "text-[11.5px] leading-tight" : "py-1.5 text-[13px]"}`}>
      <span aria-hidden="true" className={`relative top-[3px] h-3.5 w-[3px] shrink-0 rounded-full ${aus || info ? "bg-rule" : "bg-brand"}`} />
      <span className="min-w-0 break-words">
        <span className={aus ? "text-muted line-through decoration-hairline" : info ? "text-faint" : "font-medium text-brand"}>
          {klein ? strahlKurz(terminTitel(g), 36) : terminTitel(g)}
        </span>
        {!klein ? <span className="tnum ml-1.5 text-[12px] text-muted">{terminKennzahlen(g)}</span> : null}
        {info ? <span className="ml-1.5 text-[11px] text-faint">nicht eingetragen</span> : null}
        {g.status !== "offen" ? (
          <span className={`ml-1.5 text-[12px] ${aus ? "text-rose-600 dark:text-rose-400" : "text-muted"}`}>
            {g.status === "abgesagt" ? "abgesagt" : g.status === "kleiner" ? "kleiner" : "gehalten"}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** "mit Anna" / "Runclub Zuerich" als Etikett an der Einheit, die den Termin traegt. */
function gemeinsamEtikett(e: BandEinheit): string | null {
  if (e.gemeinsam.length === 0) return null;
  return e.gemeinsam.map((g) => (g.art === "runclub" ? g.mit : `mit ${g.mit}`)).join(", ");
}

const RUECKBLICK_WORT: Record<string, string> = {
  gemacht: "gemacht",
  ausgefallen: "ausgefallen",
  teilweise: "teilweise",
  ruhetag: "Ruhetag",
  "trotzdem trainiert": "trotzdem trainiert",
};

/** Die Haerte als Flaeche: drei Staerken der Akzentfarbe, Muster fuer Kraft und Fixtermin. */
function blockKlasse(e: BandEinheit): string {
  const offen = e.dauerMin == null || e.dauerMin <= 0;
  if (offen) return "border border-dashed border-brand/70 bg-brand/[0.06] text-ink";
  switch (e.typ) {
    case "wettkampf":
      // Dunkle Schrift in BEIDEN Fassungen: Weiss auf amber-500 hat 2.1:1.
      return "bg-amber-500 text-[#1a1200]";
    case "hit":
      // Die Flaeche eines Knopfs: Signalrot mit Weiss, auch dunkel.
      return "bg-brand-fill text-[color:var(--brand-foreground)]";
    case "schwelle":
      // Eine Stufe heller: Hellrot mit Tinte. Weiss auf 65 % Signalrot
      // hatte nur 2.9:1.
      return "bg-rose-400 text-[#1c1414]";
    case "kraft":
      return "bg-brand/12 text-ink ring-1 ring-inset ring-brand/35";
    case "fix":
      return "bg-surface-2 text-ink ring-1 ring-inset ring-hairline";
    default:
      return "bg-brand/25 text-ink";
  }
}

/**
 * Das Muster als eigene, gedaempfte Ebene — nicht als Hintergrund unter der
 * Schrift. Ganzflaechig hinter dem Text war der Kraft-Block unlesbar
 * ("kann man fast nicht lesen").
 */
function muster(e: BandEinheit): string | null {
  if (e.dauerMin == null || e.dauerMin <= 0) return null;
  if (e.typ === "kraft") return "bg-[repeating-linear-gradient(45deg,var(--brand)_0_1.5px,transparent_1.5px_10px)] opacity-[0.14]";
  if (e.typ === "fix") return "bg-[repeating-linear-gradient(0deg,var(--tick)_0_1px,transparent_1px_8px)] opacity-[0.22]";
  return null;
}

/**
 * Die Tageszeit ueber dem Block — nur wo sie etwas sagt.
 *
 * Bei einer Doppelbelastung (8.4) stehen zwei Bloecke untereinander, und die
 * Reihenfolge ist zwar richtig (morgens vor ganztags vor abends, sortiert in
 * der Datenbank), aber unbeschriftet: man sieht zwei Einheiten und weiss
 * nicht, welche die erste ist. Genau danach wurde gefragt.
 *
 * Eine Uhrzeit ist die genauere Angabe und gewinnt. Bei einer einzelnen
 * ganztags-Einheit ohne Uhrzeit steht nichts — "ganztags" waere Rauschen.
 */
function tageszeit(e: BandEinheit): string | null {
  if (e.startTime) return e.startTime;
  if (e.slot === "am") return "morgens";
  if (e.slot === "pm") return "abends";
  return null;
}

function kennzahlen(e: BandEinheit): string[] {
  return [
    e.slot === "am" ? "morgens" : e.slot === "pm" ? "abends" : null,
    // Am Renntag beide Zeiten beim Namen: der Start ist nicht der Beginn der Einheit, davor liegt das Einlaufen.
    e.rennzeiten ? `Start ${e.rennzeiten.start}` : e.startTime ? `${e.startTime} Uhr` : null,
    e.rennzeiten?.ab ? `${e.rennzeiten.wort} ab ${e.rennzeiten.ab}` : null,
    e.dauerMin != null && e.dauerMin > 0 ? `${e.dauerMin} Min` : "Dauer offen",
    e.typLabel && e.typLabel !== "Ruhetag" ? e.typLabel : null,
    e.vereinbart ? "vereinbart" : null,
    e.herkunft === "standard" ? "Standard-Rhythmus" : null,
  ].filter((x): x is string => Boolean(x));
}

/** Wo getippt wurde — dort steht die Karte (siehe Wochenband). */
type Ansicht = "agenda" | "band";
type Offen = { key: string; ansicht: Ansicht };

/**
 * Die Kopfzeile der App klebt oben (components/Nav.tsx: h-14 und ihre Linie,
 * 57 px), dazu etwas Luft. Darunter soll die angetippte Zeile stehen bleiben.
 */
const UNTER_KOPFZEILE = 64;

export default function Wochenband({
  band,
  garminVerbunden,
}: {
  band: WochenbandDaten;
  garminVerbunden: boolean;
}) {
  // Ein Schluessel "datum#index" — bei zwei Einheiten am selben Tag (8.4)
  // waere das Datum allein nicht eindeutig.
  //
  // DIE KARTE STEHT, WO GETIPPT WURDE. Gemeldet am 19.10.2026 mit
  // Screenshot: "wenn ich auf eine einheit klicke kommt die detail ansicht
  // einfach nach dieser woche … sollte direkt unterhalb der angeklickten
  // einheit erscheinen". In der Agenda stand sie bis zu sieben Zeilen tiefer,
  // oft unter dem Bildschirmrand. Jetzt steht sie dort direkt unter dem
  // angetippten Tag; im Band bleibt sie unter der Woche — dort ist die Woche
  // EINE Zeile, die Karte steht also schon direkt darunter.
  //
  // Gemerkt wird die Ansicht des Tipps, NICHT die Breite des Bildschirms.
  // Es gibt genau eine Karte im Dokument (ihr Aufbau holt beim Oeffnen die
  // Struktur, der Spieler darf nur einmal da sein — EinheitAufbau.tsx), und
  // ein gedrehtes Handy wechselt ab 768 px von der Agenda zum Band. Hinge der
  // Ort an matchMedia, wanderte die Karte beim Drehen, und ein verschobener
  // <iframe> laedt neu: das Video, fuer das man das Handy quer haelt, bricht
  // ab. So bleibt sie stehen; ab md zeigt die Agenda nur noch ihre Karte.
  const [offen, setOffen] = useState<Offen | null>(null);
  const karteRef = useRef<HTMLDivElement>(null);
  const tipp = useRef<{ el: HTMLElement; oben: number; ansicht: Ansicht } | null>(null);

  const waehle = (key: string, ansicht: Ansicht, el: HTMLElement) => {
    tipp.current = { el, oben: el.getBoundingClientRect().top, ansicht };
    setOffen(offen?.key === key ? null : { key, ansicht });
  };

  // DIE ANGETIPPTE ZEILE BLEIBT UNTER DEM FINGER. Ist weiter oben eine Karte
  // offen, faellt sie mit dem Tipp weg, und alles darunter rueckt um ihre
  // Hoehe nach oben — samt der Zeile, die man eben angetippt hat (gemessen
  // bei 390 px: 931 px, aus dem Bild). Der Browser faengt das nicht ab:
  // Safari kennt kein Scroll-Anchoring, und Chrome haelt sich an das oberste
  // sichtbare Element — oft die Karte, die gerade wegfaellt. Deshalb wird vor
  // dem Malen nachgemessen und zurueckgerollt; im Band genauso, wenn die
  // Karte von einer Woche in die naechste wechselt.
  useLayoutEffect(() => {
    const t = tipp.current;
    tipp.current = null;
    if (!t || !t.el.isConnected) return;
    const verschoben = t.el.getBoundingClientRect().top - t.oben;
    if (Math.abs(verschoben) >= 1) window.scrollBy(0, verschoben);

    // Liegt die Karte in der Agenda (fast) ganz unter dem Bildschirmrand,
    // saehe man nach dem Tipp nichts passieren. Dann sanft so weit hoch, dass
    // sie zu sehen ist — hoechstens, bis die Zeile unter der Kopfzeile steht.
    const karte = karteRef.current;
    if (t.ansicht !== "agenda" || !karte) return;
    const k = karte.getBoundingClientRect();
    const unten = window.innerHeight;
    if (unten - k.top >= Math.min(k.height, unten / 3)) return;
    const weg = Math.min(k.bottom - unten + 16, t.el.getBoundingClientRect().top - UNTER_KOPFZEILE);
    if (weg <= 0) return;
    const ruhig = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollBy({ top: weg, behavior: ruhig ? "auto" : "smooth" });
  }, [offen]);

  return (
    <div className="space-y-8">
      {band.wochen.map((w) => (
        <Woche
          key={w.montag}
          w={w}
          band={band}
          offen={offen}
          waehle={waehle}
          schliessen={() => setOffen(null)}
          karteRef={karteRef}
          garminVerbunden={garminVerbunden}
        />
      ))}
    </div>
  );
}

function Woche({
  w,
  band,
  offen,
  waehle,
  schliessen,
  karteRef,
  garminVerbunden,
}: {
  w: BandWoche;
  band: WochenbandDaten;
  offen: Offen | null;
  waehle: (key: string, ansicht: Ansicht, el: HTMLElement) => void;
  schliessen: () => void;
  karteRef: React.RefObject<HTMLDivElement | null>;
  garminVerbunden: boolean;
}) {
  const gewaehlt = w.tage.flatMap((t) => t.einheiten.map((e, i) => ({ t, e, key: `${t.date}#${i}` }))).find((x) => x.key === offen?.key);
  // EINE Karte, an EINER Stelle: unter dem angetippten Tag der Agenda oder
  // unter dem Band der Woche — je nachdem, wo getippt wurde.
  const karte = gewaehlt ? (
    <Karte
      ref={karteRef}
      t={gewaehlt.t}
      e={gewaehlt.e}
      garminVerbunden={garminVerbunden}
      videoSucheIntern={Boolean(band.videoSucheIntern)}
      schliessen={schliessen}
    />
  ) : null;
  const tagMitKarte = gewaehlt && offen?.ansicht === "agenda" ? gewaehlt.t.date : null;
  return (
    // Das gedrehte Handy mit einer Karte aus der Agenda: sie steht dann wie
    // im Band unter der Woche (order-last der Agenda), nicht darueber.
    <section aria-label={`${w.label}, KW ${w.kw}`} className={tagMitKarte ? "md:flex md:flex-col" : undefined}>
      <WochenKopf w={w} budgetMin={band.budgetMin} />

      {/* ── HANDY: eine Zeile je Tag ───────────────────────────────────
          Siehe den Kopf der Datei: gestapelte Kacheln kosten hier gut vier
          Bildschirme, und die Hoehe eines Blocks sagt nichts mehr, sobald die
          Tage untereinander stehen. Die Karte steht im angetippten Tag; ab md
          bleibt von der Agenda nur sie sichtbar (Wochenband: das gedrehte
          Handy behaelt seine Karte), jede Zeile blendet sich selbst aus. */}
      <ol className={tagMitKarte ? "md:order-last" : "md:hidden"}>
        {handyTage(w.tage).map((eintrag) =>
          eintrag.art === "tag" ? (
            <TagZeile
              key={eintrag.t.date}
              t={eintrag.t}
              offen={offen?.key ?? null}
              waehle={(key, el) => waehle(key, "agenda", el)}
              karte={eintrag.t.date === tagMitKarte ? karte : null}
            />
          ) : (
            <li key={`offen-${eintrag.von.date}`} className="flex items-start gap-3 py-1.5 md:hidden">
              {/* Zwei Zeilen, bewusst: "Sa 19–So 20" passt nicht in die
                  Datumsspalte. So steht der Anfang oben und das Ende darunter. */}
              <span className="tnum w-10 shrink-0 whitespace-nowrap pt-2 text-center text-[11px] leading-[1.25] text-faint">
                {kurzTag(eintrag.von)}
                <br />
                –{kurzTag(eintrag.bis)}
              </span>
              <span className="flex min-w-0 flex-1 items-center rounded-[16px] border border-dashed border-rule px-3.5 py-2.5 text-[13px] text-faint">
                {eintrag.anzahl} Tage noch nicht geplant
              </span>
            </li>
          ),
        )}
      </ol>

      {/* ── AB md: das Band ──────────────────────────────────────────── */}
      <ol className="hidden gap-x-2 gap-y-1 md:grid md:grid-cols-7">
        {w.tage.map((t) => (
          // HEUTE traegt die ganze Spalte, nicht nur eine farbige Kopfzeile.
          // Unter sieben gleich aussehenden Spalten faellt eine Unterstreichung
          // nicht auf — gesucht wird der Tag aber als ERSTES. Dieselbe
          // Hervorhebung wie in der Agenda auf dem Handy.
          <li
            key={t.date}
            className={[
              "min-w-0",
              t.heute ? "-mx-1 rounded-[10px] bg-[color:var(--brand-tint)] px-1 pb-1 ring-1 ring-inset ring-[color:var(--brand-line)]" : "",
            ].join(" ")}
          >
            <div
              className={[
                "mb-1 flex items-baseline gap-1.5 border-b pb-1 text-[11.5px] md:justify-between",
                t.heute ? "border-[color:var(--brand-line)] text-brand" : "border-transparent text-faint",
              ].join(" ")}
            >
              <span className={t.heute ? "font-semibold" : ""}>
                <span className="md:hidden">{WOCHENTAG_LANG[wochentagIndex(t.date)]}, </span>
                <span className="hidden md:inline">{t.wochentag} </span>
                {t.tagNr}
                {t.heute ? " · heute" : ""}
              </span>
            </div>

            <div className="space-y-1">
              {/* Nur die Wettkaempfe OHNE eigene Einheit — die anderen stehen
                  im Block, statt als zweite Zeile daneben. */}
              {t.wettkaempfe.map((r) => (
                <p
                  key={r.raceId}
                  className={[
                    "flex items-start gap-1.5 text-[11.5px] font-medium leading-tight",
                    r.abgesagt ? "text-muted" : "text-amber-700 dark:text-amber-400",
                  ].join(" ")}
                >
                  <span aria-hidden="true" className="mt-[3px] inline-block h-2.5 w-[2px] shrink-0 rounded bg-current" />
                  <span className="min-w-0 break-words">
                    <span className={r.abgesagt ? "line-through decoration-hairline" : ""}>{strahlKurz(r.name, 36)}</span>
                    {r.abgesagt ? <span className="block text-[11px] font-normal text-rose-600 dark:text-rose-400">abgesagt</span> : null}
                  </span>
                </p>
              ))}

              {t.gemeinsam.map((g) => (
                <GemeinsamZeile key={g.id + g.datum} g={g} klein />
              ))}

              {t.vergangen ? (
                <Rueckblickmarke t={t} />
              ) : !t.geplant ? (
                <div className="flex min-h-[3.5rem] items-center justify-center rounded-[5px] bg-[repeating-linear-gradient(-45deg,var(--rule)_0_1px,transparent_1px_6px)] px-2 py-2 text-[11.5px] text-faint">
                  noch offen
                </div>
              ) : (
                t.einheiten.map((e, i) => {
                  const key = `${t.date}#${i}`;
                  const ruhe = istRuhe(e);
                  if (ruhe) {
                    return (
                      <div key={key} className="flex items-center gap-2 py-2 text-[11.5px] text-faint">
                        <span aria-hidden="true" className="h-px flex-1 bg-tick" />
                        Ruhetag
                        <span aria-hidden="true" className="h-px flex-1 bg-tick" />
                      </div>
                    );
                  }
                  const dauer = e.dauerMin ?? 0;
                  const hoehe = dauer > 0 ? Math.round(46 + (Math.min(1, dauer / band.maxMin) * 78)) : 58;
                  const aktiv = offen?.key === key;
                  const abgesagt = e.outcome === "ausgefallen";
                  const fertig = e.erledigt ?? null;
                  const m = muster(e);
                  const zeit = tageszeit(e);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={(ev) => waehle(key, "band", ev.currentTarget)}
                      aria-expanded={aktiv}
                      style={{ ["--h" as string]: `${hoehe}px` }}
                      className={[
                        "relative block w-full overflow-hidden rounded-[5px] px-2 py-1.5 text-left transition-[transform,box-shadow] duration-150 ease-out active:scale-[0.985] md:min-h-[var(--h)]",
                        blockKlasse(e),
                        // Erledigt sieht aus wie erledigt: gedaempft, aber nicht
                        // durchgestrichen — sie ist gemacht, nicht ausgefallen.
                        abgesagt || fertig ? "opacity-[0.72]" : "",
                        aktiv ? "ring-2 ring-ink ring-offset-1 ring-offset-[color:var(--background)]" : "",
                      ].join(" ")}
                    >
                      {m ? <span aria-hidden="true" className={"pointer-events-none absolute inset-0 " + m} /> : null}
                      <span className="relative block">
                        {fertig ? (
                          <span className="mb-0.5 flex items-center gap-1 text-[10.5px] font-medium uppercase tracking-[0.06em]">
                            <span aria-hidden="true">✓</span>
                            {fertig.wort}
                          </span>
                        ) : e.wettkampf ? (
                          <span className="mb-0.5 block text-[10.5px] font-medium uppercase tracking-[0.06em] text-amber-700 dark:text-amber-400">
                            {e.wettkampf.kind === "trainingslager" ? "Trainingslager" : e.wettkampf.kind === "pflichttermin" ? "Pflichttermin" : "Wettkampf"}
                          </span>
                        ) : zeit ? (
                          <span className="mb-0.5 block text-[10.5px] font-medium uppercase tracking-[0.06em] opacity-70">{zeit}</span>
                        ) : null}
                        <span className={["block text-[12.5px] font-medium leading-tight hyphens-auto [overflow-wrap:break-word]", abgesagt ? "line-through decoration-1" : ""].join(" ")}>{e.titel}</span>
                        {/* Das Symbol vor der Dauer, nicht vor dem Titel: in Spalten von 100 px
                            schnitt es den Titel ab ("Schwellenla"). */}
                        <span className="mt-0.5 block text-[11px] leading-tight opacity-80">
                          <SportZeichen symbol={e.symbol} className="-mt-[2px] mr-1 inline-block h-3 w-3 align-middle" />
                          {abgesagt
                            ? "abgesagt"
                            : fertig?.aufzeichnung
                              ? fertig.aufzeichnung
                              : `${e.dauerMin != null && e.dauerMin > 0 ? dauerKurz(e.dauerMin) : "Dauer offen"}${e.typLabel && e.typLabel !== "Fixtermin" && e.typLabel !== "Ruhetag" ? " · " + e.typLabel : ""}`}
                        </span>
                        {gemeinsamEtikett(e) ? (
                          <span className="mt-1 block text-[10.5px] font-medium leading-tight text-brand">★ {gemeinsamEtikett(e)}</span>
                        ) : null}
                        {e.vereinbart && !abgesagt ? <span className="mt-1 block text-[10.5px] uppercase tracking-[0.06em] opacity-70">vereinbart</span> : null}
                        {/* Das Profil in der Farbe der Schrift: auf dem roten Block der
                            Intervalle waeren die roten Stufen sonst unsichtbar. */}
                        {/* Nur mit Struktur: einen einzelnen Balken sagt die Farbe des Blocks schon. */}
                        {e.profil && e.profil.length > 1 && !abgesagt ? <ProfilBalken profil={e.profil} einfarbig className="mt-1.5 h-2.5 w-full max-w-[96px]" /> : null}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </li>
        ))}
      </ol>

      {tagMitKarte ? null : karte}
    </section>
  );
}

/**
 * Ein Tag als Agenda-Zeile: Datum links in fester Spalte, Inhalt rechts, die
 * Haerte als schmaler Streifen. Was fehlt, bleibt sichtbar leer und sagt
 * warum — dieselbe Regel wie im Band, nur ohne Flaeche.
 */
/**
 * Aufeinanderfolgende ungeplante Tage zu EINER Zeile buendeln.
 *
 * Am Ende des Plans stehen sonst drei bis sechs Zeilen "noch nicht geplant"
 * untereinander — dieselbe Nicht-Aussage, einmal je Tag, und auf dem Handy
 * jede davon eine eigene Zeile. Zusammengefasst sagt sie dasselbe in einer:
 * "Fr 18–So 20 · 3 Tage noch nicht geplant".
 *
 * Ab zwei Tagen; ein einzelner offener Tag bleibt eine normale Zeile, sonst
 * stuende dort "1 Tage" oder eine Spanne von einem Tag zu sich selbst.
 */
type HandyEintrag =
  | { art: "tag"; t: BandTag }
  | { art: "offen"; von: BandTag; bis: BandTag; anzahl: number };

function handyTage(tage: BandTag[]): HandyEintrag[] {
  const raus: HandyEintrag[] = [];
  for (let i = 0; i < tage.length; i++) {
    const t = tage[i];
    // Nur wirklich ungeplante Tage buendeln — ein Ruhetag ist eine Aussage.
    if (t.geplant || t.vergangen || t.wettkaempfe.length > 0 || t.gemeinsam.length > 0) {
      raus.push({ art: "tag", t });
      continue;
    }
    let j = i;
    while (
      j + 1 < tage.length &&
      !tage[j + 1].geplant &&
      !tage[j + 1].vergangen &&
      tage[j + 1].wettkaempfe.length === 0 &&
      tage[j + 1].gemeinsam.length === 0
    )
      j++;
    if (j > i) {
      raus.push({ art: "offen", von: t, bis: tage[j], anzahl: j - i + 1 });
      i = j;
    } else {
      raus.push({ art: "tag", t });
    }
  }
  return raus;
}

/** "Fr 18" — dieselbe Schreibweise wie in der Tagesspalte. */
function kurzTag(t: BandTag): string {
  return `${t.wochentag} ${t.tagNr}`;
}

function TagZeile({
  t,
  offen,
  waehle,
  karte,
}: {
  t: BandTag;
  offen: string | null;
  waehle: (key: string, el: HTMLElement) => void;
  /** Die Karte, wenn sie unter diesem Tag aufgeklappt ist — sonst null. */
  karte: React.ReactNode;
}) {
  // Wettkaempfe OHNE eigene Einheit stehen als eigene Karte; die anderen
  // traegt die Einheit selbst (dieselbe Regel wie im Band).
  const karten: React.ReactNode[] = [];

  if (t.vergangen) {
    if (t.rueckblickEinheiten.length === 0) {
      karten.push(
        <span key="leer" className="block px-1 py-2.5 text-[12.5px] text-faint">
          —
        </span>,
      );
    }
    for (const [i, r] of t.rueckblickEinheiten.entries()) karten.push(<RueckblickKarte key={`r${i}`} r={r} />);
  } else if (!t.geplant) {
    karten.push(
      <span key="offen" className="flex items-center rounded-[16px] border border-dashed border-rule px-3.5 py-2.5 text-[13px] text-faint">
        noch nicht geplant
      </span>,
    );
  } else {
    for (const [i, e] of t.einheiten.entries()) {
      const key = `${t.date}#${i}`;
      karten.push(
        istRuhe(e) ? (
          <RuheKarte key={key} titel={e.titel} />
        ) : (
          <EinheitKarte key={key} e={e} heute={t.heute} aktiv={offen === key} waehle={(el) => waehle(key, el)} />
        ),
      );
    }
  }

  for (const g of t.gemeinsam) {
    karten.push(
      <span key={g.id + g.datum} className="block rounded-[16px] border border-hairline bg-surface px-3.5 py-1">
        <GemeinsamZeile g={g} />
      </span>,
    );
  }

  for (const r of t.wettkaempfe) {
    karten.push(
      <span
        key={r.raceId}
        className={[
          "flex items-center gap-2 rounded-[16px] border px-3.5 py-2.5 text-[13.5px]",
          r.abgesagt ? "border-hairline text-muted" : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
        ].join(" ")}
      >
        <SportZeichen symbol="wettkampf" className="h-4 w-4 shrink-0" />
        <span className="min-w-0">
          <span className={r.abgesagt ? "line-through decoration-hairline" : "font-semibold"}>{r.name}</span>
          {r.abgesagt ? <span className="ml-1.5 text-[12px] text-rose-600 dark:text-rose-400">abgesagt</span> : null}
        </span>
      </span>,
    );
  }

  // Die Karte mit den Einzelheiten steht IM Tag, unter seinen Karten — sie gehoert zu ihm.
  return (
    <li className={["py-1.5", karte ? "pb-3 md:p-0" : "md:hidden"].join(" ")}>
      <div className="flex items-start gap-3 md:hidden">
        <span className="w-10 shrink-0 pt-2 text-center">
          <span className={["block text-[11px] leading-none", t.heute ? "font-semibold text-brand" : "text-faint"].join(" ")}>{t.wochentag}</span>
          <span
            className={[
              "tnum mt-1 block text-[19px] font-semibold leading-none",
              t.heute ? "text-brand" : t.vergangen ? "text-muted" : "text-ink",
            ].join(" ")}
          >
            {Number(t.tagNr)}
          </span>
          {t.heute ? <span className="mt-1 block text-[9.5px] font-semibold uppercase tracking-[0.08em] text-brand">heute</span> : null}
        </span>
        <span className="min-w-0 flex-1 space-y-1.5">{karten}</span>
      </div>
      {karte}
    </li>
  );
}

/**
 * Eine geplante Einheit als Karte: Symbol und Titel, darunter Tageszeit und
 * Dauer, rechts das Intervall-Profil. Ein Tippen klappt die Einzelheiten auf.
 */
function EinheitKarte({ e, heute, aktiv, waehle }: { e: BandEinheit; heute: boolean; aktiv: boolean; waehle: (el: HTMLElement) => void }) {
  const abgesagt = e.outcome === "ausgefallen";
  const fertig = e.erledigt ?? null;
  const offeneDauer = e.dauerMin == null || e.dauerMin <= 0;
  const wettkampf = e.wettkampf
    ? `${e.wettkampf.kind === "trainingslager" ? "Trainingslager" : e.wettkampf.kind === "pflichttermin" ? "Pflichttermin" : `Wettkampf · Prio ${e.wettkampf.priority}`}`
    : null;
  const meta = [
    tageszeit(e),
    abgesagt ? "abgesagt" : offeneDauer ? "Dauer offen" : dauerKurz(e.dauerMin ?? 0),
    e.vereinbart && !abgesagt ? "vereinbart" : null,
  ].filter((x): x is string => Boolean(x));
  const etikett = gemeinsamEtikett(e);
  return (
    <button
      type="button"
      onClick={(ev) => waehle(ev.currentTarget)}
      aria-expanded={aktiv}
      className={[
        "block w-full rounded-[16px] border bg-surface px-3.5 py-3 text-left transition-[transform,box-shadow] duration-150 ease-out active:scale-[0.99]",
        aktiv ? "border-ink ring-1 ring-ink" : heute ? "border-[color:var(--brand-line)]" : "border-hairline",
        // 2 px weniger Innenabstand fuer den dickeren Rand: der Titel bleibt buendig mit den anderen Karten.
        e.wettkampf && !abgesagt ? "border-l-[3px] border-l-amber-500 pl-3" : "",
      ].join(" ")}
    >
      {/* Das Symbol steht links, alles andere in EINER Spalte daneben: Dauer und Profil
          beginnen buendig mit dem Titel, nicht unter dem Symbol (Fynn, 24.11.2026). */}
      <span className={["flex items-start gap-2", abgesagt || fertig ? "opacity-75" : ""].join(" ")}>
        <SportZeichen symbol={e.symbol} className="mt-[2px] h-4 w-4 shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <span className={["line-clamp-2 text-[14.5px] font-semibold leading-snug", abgesagt ? "text-muted line-through decoration-1" : "text-ink"].join(" ")}>
            {e.titel}
          </span>
          {wettkampf ? <span className="mt-1 block text-[11.5px] font-medium text-amber-700 dark:text-amber-400">{wettkampf}</span> : null}
          {/* Dauer links, Profil rechts. */}
          <span className="mt-1.5 flex items-end justify-between gap-3">
            <span className="tnum min-w-0 text-[12px] leading-snug text-muted">
              {fertig ? (
                <>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">✓ {fertig.wort}</span>
                  {fertig.aufzeichnung ? ` · ${fertig.aufzeichnung}` : ""}
                </>
              ) : (
                meta.join(" · ")
              )}
              {etikett ? <span className="font-medium text-brand"> · ★ {etikett}</span> : null}
            </span>
            {e.profil && !abgesagt ? <ProfilBalken profil={e.profil} gestrichelt={offeneDauer} className="mb-[2px] w-[88px] shrink-0" /> : null}
          </span>
        </span>
      </span>
    </button>
  );
}

/** Ein Ruhetag: leiser als eine Einheit, aber sichtbar — sonst haelt man ihn fuer vergessen. */
function RuheKarte({ titel }: { titel: string }) {
  return (
    <span className="flex items-center gap-2 rounded-[16px] bg-surface-2 px-3.5 py-2.5 text-[13.5px] text-muted">
      <SportZeichen symbol="ruhe" className="h-4 w-4 shrink-0" />
      {titel}
    </span>
  );
}

/** Was aus einer vergangenen Einheit dieser Woche wurde — dieselben Woerter wie im Band. */
function RueckblickKarte({ r }: { r: RueckblickEinheit }) {
  if (r.outcome === "ruhetag") return <RuheKarte titel={r.titel} />;
  const [wort, farbe] =
    r.outcome === "gemacht"
      ? ["✓ gemacht", "text-emerald-700 dark:text-emerald-400"]
      : r.outcome === "ausgefallen"
        ? r.ohneAufzeichnung
          ? ["keine Aufzeichnung", "text-faint"]
          : ["ausgefallen", "text-rose-600 dark:text-rose-400"]
        : [RUECKBLICK_WORT[r.outcome] ?? r.outcome, "text-amber-700 dark:text-amber-400"];
  return (
    <span className="flex items-start gap-2 rounded-[16px] border border-hairline bg-surface px-3.5 py-2.5">
      <SportZeichen symbol={r.symbol} className="mt-[2px] h-4 w-4 shrink-0 text-faint" />
      <span className="min-w-0">
        <span className="block text-[13.5px] font-medium leading-snug text-muted">{r.titel}</span>
        <span className="tnum mt-0.5 block text-[12px] leading-snug">
          <span className={`font-medium ${farbe}`}>{wort}</span>
          {r.text ? <span className="text-faint"> · {r.text}</span> : null}
        </span>
      </span>
    </span>
  );
}

/**
 * Der Kopf einer Woche. Fuer die laufende Woche der Stand — trainiert gegen
 * geplant, mit einem Messbalken in Tinte —, fuer die anderen der Umfang.
 */
function WochenKopf({ w, budgetMin }: { w: BandWoche; budgetMin: number | null }) {
  const s = w.stand;
  const anteil = s && s.geplantMin > 0 ? Math.min(1, s.trainiertMin / s.geplantMin) : null;
  return (
    <div className="mb-3">
      <h3 className="font-[family-name:var(--font-display)] text-[18px] font-extrabold leading-tight tracking-[-0.01em] text-ink">
        {w.label}
        {w.label.startsWith("KW") ? null : <span className="ml-1.5 text-[12.5px] font-normal tracking-normal text-faint">KW {w.kw}</span>}
      </h3>
      <GarminNennung text={w.nennung} className="mt-0.5" />
      <p className="tnum mt-0.5 text-[13px] text-muted">
        {s && s.geplantMin > 0 ? (
          <>
            <span className="font-semibold text-ink">{dauerKurz(s.trainiertMin)}</span> von {dauerKurz(s.geplantMin)}
            {w.einheiten > 0 ? ` · noch ${w.einheiten} ${w.einheiten === 1 ? "Einheit" : "Einheiten"}` : ""}
          </>
        ) : (
          umfangText(w, budgetMin)
        )}
        {w.einheiten > 0 || (s && s.trainiertMin > 0) ? <Erklaerung zu="Wochenumfang" {...ERKLAERUNG.wochenUmfang()} /> : null}
      </p>
      {/* Nur auf dem Handy: die Laptop-Ansicht bleibt, wie sie ist. */}
      {w.beitrag ? <p className="mt-0.5 text-[13px] leading-snug text-muted md:hidden">{w.beitrag}</p> : null}
      {anteil != null ? (
        <span
          role="img"
          aria-label={`${s ? dauerKurz(s.trainiertMin) : ""} von ${s ? dauerKurz(s.geplantMin) : ""} trainiert`}
          className="mt-2 block h-[5px] max-w-[22rem] overflow-hidden rounded-full bg-surface-2"
        >
          <span className="block h-full rounded-full bg-ink" style={{ width: `${Math.round(anteil * 100)}%` }} />
        </span>
      ) : null}
    </div>
  );
}

/** Hoehe und Farbe je Stufe — dieselben Farben wie die Bloecke im Band. */
const STUFE: Record<ProfilStufe, { hoehe: string; klein: string; farbe: string; deckkraft: string }> = {
  leicht: { hoehe: "h-[4px]", klein: "h-[3px]", farbe: "bg-tick", deckkraft: "opacity-25" },
  grundlage: { hoehe: "h-[8px]", klein: "h-[5px]", farbe: "bg-brand/45", deckkraft: "opacity-40" },
  schwelle: { hoehe: "h-[12px]", klein: "h-[7px]", farbe: "bg-rose-400", deckkraft: "opacity-55" },
  hart: { hoehe: "h-[16px]", klein: "h-[10px]", farbe: "bg-brand-fill", deckkraft: "opacity-70" },
};

/**
 * Das Intervall-Profil (lib/intensitaetsProfil.ts): je Abschnitt ein Balken,
 * so breit, wie er dauert, so hoch, wie er hart ist. `einfarbig` zeichnet in der
 * Schriftfarbe (im Band, auf farbigen Bloecken), `gestrichelt` bei offener Dauer.
 */
function ProfilBalken({
  profil,
  einfarbig = false,
  gestrichelt = false,
  className = "",
}: {
  profil: ProfilAbschnitt[];
  einfarbig?: boolean;
  gestrichelt?: boolean;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={`flex items-end gap-[2px] ${einfarbig ? "" : "h-4"} ${gestrichelt ? "opacity-50" : ""} ${className}`}>
      {profil.map((a, i) => {
        const st = STUFE[a.stufe];
        return (
          <span
            key={i}
            className={["min-w-[2px] rounded-[1.5px]", einfarbig ? `${st.klein} bg-current ${st.deckkraft}` : `${st.hoehe} ${st.farbe}`].join(" ")}
            style={{ flexGrow: a.anteil, flexBasis: 0 }}
          />
        );
      })}
    </span>
  );
}

/** Die Symbole der Tageskarte — eigene Zeichnungen, Linie in der Schriftfarbe. */
function SportZeichen({ symbol, className = "" }: { symbol: SportSymbol; className?: string }) {
  const pfade: Record<SportSymbol, React.ReactNode> = {
    lauf: (
      <>
        <circle cx="14.5" cy="4" r="2" />
        <path d="M13 7.5 10.5 13l3.5 2.5-1.5 5.5" />
        <path d="M10.5 13 9 16.5H5" />
        <path d="M7 9.5 10 7h3.5l2 3 3 .5" />
      </>
    ),
    rad: (
      <>
        <circle cx="6" cy="16" r="3.5" />
        <circle cx="18" cy="16" r="3.5" />
        <path d="M6 16 10.5 8.5H15l3 7.5M10.5 8.5 13 16H6M13.5 5.5H16" />
      </>
    ),
    schwimmen: (
      <>
        <circle cx="17" cy="7" r="2" />
        <path d="M4 13.5 9 9.5l3 2 3-2" />
        <path d="M2 17.5c1.7 0 1.7 1.2 3.3 1.2S7 17.5 8.7 17.5s1.7 1.2 3.3 1.2 1.7-1.2 3.3-1.2 1.7 1.2 3.4 1.2 1.6-1.2 3.3-1.2" />
      </>
    ),
    kraft: <path d="M4 9.5v5M7 7v10M17 7v10M20 9.5v5M7 12h10" />,
    ski: <path d="M3 19.5 21 15M5 16.5 16 5M19 5.5 16 15" />,
    mx: (
      <>
        <circle cx="5.5" cy="16" r="3" />
        <circle cx="18.5" cy="16" r="3" />
        <path d="M5.5 16 9.5 10h5l4 6M11 10l1.5-3H16" />
      </>
    ),
    fussball: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="m12 8 3 2.2-1.1 3.5h-3.8L9 10.2Z" />
        <path d="M12 8V3.5M15 10.2l4.2-1.4M13.9 13.7l2.6 3.6M10.1 13.7l-2.6 3.6M9 10.2 4.8 8.8" />
      </>
    ),
    ruhe: (
      <>
        <path d="M3 6.5V19M3 16h18v3M21 16v-2.5a3 3 0 0 0-3-3h-7V16" />
        <circle cx="7" cy="12.5" r="1.8" />
      </>
    ),
    wettkampf: <path d="M5 21V4M5 4h12l-2.5 4L17 12H5" />,
    termin: (
      <>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M4 10h16M8 3v4M16 3v4" />
      </>
    ),
    allgemein: <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {pfade[symbol]}
    </svg>
  );
}

function umfangText(w: BandWoche, budgetMin: number | null): string {
  if (w.einheiten === 0 && w.geplanteTage === 0) return "noch nichts geplant";
  if (w.einheiten === 0) return "Erholung";
  const teile: string[] = [];
  // "geplant" ausgeschrieben: "von" steht im Kopf der laufenden Woche fuer trainiert gegen geplant.
  if (w.minuten > 0) teile.push(`${dauerKurz(w.minuten)} geplant${budgetMin ? ` (Wochenziel ${dauerKurz(budgetMin)})` : ""}`);
  teile.push(`${w.einheiten} ${w.einheiten === 1 ? "Einheit" : "Einheiten"}${w.ohneDauer > 0 ? `, ${w.ohneDauer} ohne Dauer` : ""}`);
  if (w.standard) teile.push("Standard-Rhythmus");
  else if (w.grob) teile.push("grob geplant");
  return teile.join(" · ");
}

function Rueckblickmarke({ t }: { t: BandTag }) {
  // Je Einheit eine Marke (bei zwei Einheiten stand vorher nur die letzte da), und eine
  // Einheit ohne Aufzeichnung heisst so, nicht "ausgefallen" (lib/plan.ts ohneAufzeichnung).
  const marken = t.rueckblickEinheiten.length > 0 ? t.rueckblickEinheiten : null;
  if (!marken) return <div className="py-2 text-[11.5px] text-faint">—</div>;
  return (
    <div className="space-y-1">
      {marken.map((r, i) => {
        const [punkt, farbe, wort] =
          r.outcome === "gemacht"
            ? ["bg-emerald-500", "text-muted", "gemacht"]
            : r.outcome === "ausgefallen"
              ? r.ohneAufzeichnung
                ? ["bg-tick", "text-faint", "keine Aufzeichnung"]
                : ["bg-rose-500", "text-rose-600 dark:text-rose-400", "ausgefallen"]
              : r.outcome === "ruhetag"
                ? ["bg-tick", "text-faint", "Ruhetag"]
                : ["bg-amber-500", "text-amber-700 dark:text-amber-400", RUECKBLICK_WORT[r.outcome] ?? r.outcome];
        return (
          <div key={i} className={`flex items-start gap-1.5 py-1 text-[11.5px] leading-tight ${farbe}`}>
            <span aria-hidden="true" className={`mt-[5px] inline-block h-1.5 w-1.5 shrink-0 rounded-full ${punkt}`} />
            <span className="min-w-0">
              {wort}
              {r.outcome !== "ruhetag" ? <span className="block text-faint">{r.text ?? r.titel}</span> : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Die Einheit im Klartext — alles, was man ueber sie wissen und mit ihr tun kann. */
function Karte({
  ref,
  t,
  e,
  garminVerbunden,
  videoSucheIntern,
  schliessen,
}: {
  /** Fuer den Bildlauf nach dem Tipp (Wochenband). */
  ref: React.Ref<HTMLDivElement>;
  t: BandTag;
  e: BandEinheit;
  garminVerbunden: boolean;
  /** Videosuche in der App eingerichtet (lib/uebungVideoWahl.ts mitVideoWahl). */
  videoSucheIntern: boolean;
  schliessen: () => void;
}) {
  return (
    <div ref={ref} className="mt-3 rounded-[10px] border border-hairline bg-surface px-4 py-3.5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11.5px] uppercase tracking-[0.06em] text-faint">
            {tagMitDatum(t.date)}
            {t.heute ? " · heute" : ""}
          </p>
          {[...(e.wettkampf ? [e.wettkampf] : []), ...t.wettkaempfe].map((r) => (
            <p key={r.raceId} className="mt-1 text-[13.5px] font-medium text-amber-700 dark:text-amber-400">
              {r.kind === "trainingslager" ? "Trainingslager" : r.kind === "pflichttermin" ? "Pflichttermin" : "Wettkampf"}: {r.name}
              {r.kind === "trainingslager" ? "" : r.kind === "pflichttermin" ? " · nicht verschiebbar" : ` · Prio ${r.priority}`}
            </p>
          ))}
          <h4 className="mt-1 font-[family-name:var(--font-display)] text-[20px] font-bold leading-tight text-ink">{e.titel}</h4>
          <p className="tnum mt-1 text-[12.5px] text-muted">{kennzahlen(e).join(" · ")}</p>
        </div>
        <button
          type="button"
          onClick={schliessen}
          aria-label="Schliessen"
          className="-mr-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>

      {e.outcome ? (
        <p className="mt-2 text-[13.5px] text-ink">
          <span className="font-medium">
            {e.outcome === "ausgefallen" ? "Abgesagt" : e.outcome === "teilweise" ? "Teilweise gemacht" : "Erledigt"}
          </span>
          {e.outcomeNote ? ` \u2014 \u201E${e.outcomeNote}\u201C` : ""}
          <span className="mt-0.5 block text-[12.5px] text-faint">So hat der Coach es festgehalten — sag ihm im Chat, wenn es anders war.</span>
        </p>
      ) : null}
      {/* Der Aufbau zum Nachmachen — Block, Uebung, Wiederholungen, Video —
          und der Text des Coachs eine Ebene tiefer. Auf Handy UND Laptop
          derselbe (23.09.2026, vom Betreiber ausdruecklich so gewollt: "auf
          dem laptop soll natuerlich auch die youtube videos sein, gleich wie
          auf dem handy" — eine Ausnahme von der Handy-only-Regel fuer /plan).
          Der key ist Pflicht: die Karte bleibt beim Wechsel zu einer anderen
          Einheit DERSELBEN Woche stehen, und ohne key behielt der Aufbau den
          Zustand der vorigen — deren Fehlermeldung, das offene Video und die
          einmalige Einwilligung "Video laden" fuer Position B, die dann ein
          ANDERES Video ohne Einwilligung geladen haette (im Browser gesehen,
          24.09.2026). */}
      <EinheitAufbau key={e.id ?? `${t.date}:${e.titel}`} e={e} vergangen={t.vergangen} videoSucheIntern={videoSucheIntern} />

      <UhrZeile e={e} garminVerbunden={garminVerbunden} />
    </div>
  );
}

/**
 * Uhr-Status und -Bedienung. Seit die Schrittfolge erst beim Push entsteht
 * (lib/watchStepGen.ts), ist jede Einheit jederzeit pushbar; nur der
 * Bulk-Push bleibt auf sieben Tage begrenzt. "Auf der Uhr" steht nur, wenn
 * der Push tatsaechlich gelungen ist.
 */
function UhrZeile({ e, garminVerbunden }: { e: BandEinheit; garminVerbunden: boolean }) {
  if (!e.watchEligible) return null;
  const knopf = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink hover:decoration-ink";
  const punkt = (k: string) => <span aria-hidden="true" className={`inline-block h-1.5 w-1.5 rounded-full ${k}`} />;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-hairline pt-2.5 text-[12.5px]">
      {e.watchStatus === "pushed" ? (
        <>
          <span className="flex items-center gap-1.5 text-ink">
            {punkt("bg-emerald-500")}
            Auf der Uhr
          </span>
          {e.watchPushError ? (
            <span className="text-rose-600 dark:text-rose-400">{uhrAbweichung(e) ? e.watchPushError : `Entfernen fehlgeschlagen: ${e.watchPushError}`}</span>
          ) : null}
          {e.id ? (
            <>
              <form action={pushWorkoutToWatchAction.bind(null, e.id)}>
                <button type="submit" className={knopf}>
                  Erneut pushen
                </button>
              </form>
              <form action={removeWorkoutFromWatchAction.bind(null, e.id)}>
                <button type="submit" className={knopf}>
                  Von der Uhr entfernen
                </button>
              </form>
            </>
          ) : null}
        </>
      ) : e.watchStatus === "push_failed" ? (
        <>
          <span className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
            {punkt("bg-rose-500")}
            Push fehlgeschlagen{e.watchPushError ? `: ${e.watchPushError}` : ""}
          </span>
          {e.id ? (
            <form action={pushWorkoutToWatchAction.bind(null, e.id)}>
              <button type="submit" className={knopf}>
                Erneut versuchen
              </button>
            </form>
          ) : null}
        </>
      ) : (
        <>
          <span className="flex items-center gap-1.5 text-muted">
            {punkt("bg-amber-500")}
            Bereit für die Uhr
          </span>
          {e.id && garminVerbunden ? (
            <form action={pushWorkoutToWatchAction.bind(null, e.id)}>
              <button type="submit" className={knopf}>
                Jetzt auf die Uhr pushen
              </button>
            </form>
          ) : null}
        </>
      )}
      {/* 17.3: die Datei gibt es immer — der Weg auf Polar, Suunto und Hammerhead, der Rueckfall fuer COROS und Wahoo. */}
      {e.id ? (
        <a href={`/api/workout/${e.id}/fit`} className={knopf} download>
          .fit laden
        </a>
      ) : null}
      {/* Was am Ziel verloren geht, steht VOR dem Druecken da (lib/uhr/abbildung.ts). */}
      {/* Weitere Ziele ausser Garmin. Bewusst eine Zeile ohne eigene Knoepfe:
          sie laufen automatisch, sobald das Ziel verbunden ist — ein Knopf
          „jetzt pushen" waere ein Angebot fuer etwas, das ohnehin passiert.
          Sichtbar sind sie trotzdem, damit „liegt das auch dort?" beantwortbar
          bleibt und ein Fehlschlag nicht nur im Log steht. */}
      {e.ziele && e.ziele.length > 0 ? (
        <span className="w-full text-[11.5px] leading-snug">
          {e.ziele.map((z, i) => (
            <span key={z.ziel} className={z.status === "fehler" ? "text-rose-600 dark:text-rose-400" : "text-faint"}>
              {i > 0 ? " · " : ""}
              {z.text}
            </span>
          ))}
        </span>
      ) : null}
      {(garminVerbunden && e.uhrHinweisGarmin) || e.uhrHinweisDatei ? (
        <span className="w-full text-[11.5px] leading-snug text-faint">
          {[garminVerbunden ? e.uhrHinweisGarmin : null, e.uhrHinweisDatei].filter(Boolean).join(" ")}
        </span>
      ) : null}
      {/* Die Struktur auf der Uhr bildet die Beschreibung nicht ab — bernstein
          statt grau, weil es keine Eigenschaft des Ziels ist (wie die fehlende
          Uhrzeit bei Garmin), sondern eine Abweichung von dem, was hier steht.
          Am 19.09.2026 fehlten sechs Antritte, und der Athlet merkte es erst
          auf der Strecke. */}
      {/* Gibt es einen Aufbau, steht derselbe Hinweis dort, mit dem Knopf,
          der ihn behebt (components/plan/EinheitAufbau.tsx) — hier nur, wenn
          keiner da ist. */}
      {e.uhrStrukturHinweis && !e.aufbau ? (
        <span className="w-full text-[11.5px] leading-snug text-amber-700 dark:text-amber-400">
          ⚠ {e.uhrStrukturHinweis} Sag dem Coach Bescheid, dann baut er sie neu.
        </span>
      ) : null}
    </div>
  );
}
