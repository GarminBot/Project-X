"use client";

import { useState } from "react";
import { Abschnitt, Kennzahlen } from "@/components/analytics/klartext/Rahmen";
import { PCT_FTP } from "@/lib/uhr/zielUmrechnung";
import { gapGiltFuer, zielpaceBand, pacingFaktor, paceText } from "@/lib/gap";
import {
  LAUF_20MIN_FAKTOR_PULS,
  LAUF_20MIN_FAKTOR_TEMPO,
  RAD_20MIN_FAKTOR,
  RAD_MSK_FAKTOR,
  WATT_ZONEN,
  anstieg,
  brickLast,
  css,
  fmtZeit,
  laufFeldtest,
  parseDezimal,
  parsePace,
  parseZeit,
  radFeldtest,
  segmentTrend,
} from "@/lib/werkzeuge";
import { Feld, Fussnote, Hinweistext, eingabe, vorbelegtVon } from "./Rechner";

/**
 * Ausdauer-Rechner: Feldtest (3.2), Watt-Zonen, Anstieg, Steigungs-Pace
 * (Minetti, lib/gap.ts), Brick (15.4), Segment-Trend (3.1).
 */

export type FeldtestDisziplin = "lauf" | "rad" | "css";

const FELDTEST_LABEL: Record<FeldtestDisziplin, string> = { lauf: "Laufen", rad: "Rad", css: "Schwimmen (CSS)" };

/** 3.2: die Feldtests ohne Laktatgeraet, je Disziplin ausgewertet. */
export function FeldtestRechner({
  disziplinen,
  laufLabel = "Laufen",
}: {
  disziplinen: FeldtestDisziplin[];
  /** Beim Langlauf heisst der Lauf-Test gleich, die Disziplin anders. */
  laufLabel?: string;
}) {
  const [disz, setDisz] = useState<FeldtestDisziplin>(disziplinen[0] ?? "lauf");
  const [variante, setVariante] = useState<"30" | "20">("30");
  const [pace, setPace] = useState("4:45");
  const [hf, setHf] = useState("");
  const [watt, setWatt] = useState("");
  const [t400, setT400] = useState("7:20");
  const [t200, setT200] = useState("3:30");

  const paceSek = parsePace(pace);
  const hfWert = hf.trim() === "" ? null : parseInt(hf, 10);
  const hfOk = hfWert == null || (!Number.isNaN(hfWert) && hfWert >= 100 && hfWert <= 220);
  const lauf = paceSek != null && hfOk ? laufFeldtest(variante, paceSek, hfWert) : null;

  const wattWert = parseInt(watt, 10);
  const ftp = !Number.isNaN(wattWert) && wattWert > 0 && wattWert < 2000 ? radFeldtest(wattWert) : null;

  const s400 = parseZeit(t400);
  const s200 = parseZeit(t200);
  const cssWert = s400 != null && s200 != null ? css(s400, s200) : null;

  const labelFuer = (d: FeldtestDisziplin) => (d === "lauf" ? laufLabel : FELDTEST_LABEL[d]);

  return (
    <Abschnitt
      id="feldtest"
      titel="Feldtest auswerten"
      satz="Aus einem Feldtest die Schwelle — so ausgewertet, wie die Analyse sie liest, damit du sie passend einträgst."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {disziplinen.length > 1 ? (
          <Feld label="Disziplin">
            <select value={disz} onChange={(e) => setDisz(e.target.value as FeldtestDisziplin)} className={eingabe}>
              {disziplinen.map((d) => (
                <option key={d} value={d}>
                  {labelFuer(d)}
                </option>
              ))}
            </select>
          </Feld>
        ) : null}

        {disz === "lauf" ? (
          <>
            <Feld label="Test" hilfe={variante === "30" ? "30 Minuten, gewertet werden nur die letzten 20." : `20 Minuten ganz gewertet: Tempo mal ${LAUF_20MIN_FAKTOR_TEMPO}, Puls mal ${LAUF_20MIN_FAKTOR_PULS}.`}>
              <select value={variante} onChange={(e) => setVariante(e.target.value as "30" | "20")} className={eingabe}>
                <option value="30">30 Minuten (letzte 20 gewertet)</option>
                <option value="20">20 Minuten (ganz gewertet)</option>
              </select>
            </Feld>
            <Feld label={variante === "30" ? "Ø Pace der letzten 20 Min" : "Ø Pace über 20 Min"} hilfe="min/km">
              <input value={pace} onChange={(e) => setPace(e.target.value)} className={eingabe} placeholder="4:45" />
            </Feld>
            <Feld label={variante === "30" ? "Ø Puls der letzten 20 Min" : "Ø Puls über 20 Min"} hilfe="optional, bpm">
              <input value={hf} onChange={(e) => setHf(e.target.value)} inputMode="numeric" className={eingabe} placeholder="z.B. 172" />
            </Feld>
          </>
        ) : disz === "rad" ? (
          <Feld label="Ø Leistung über 20 Minuten" hilfe="Watt, nach 10 Minuten Einfahren">
            <input value={watt} onChange={(e) => setWatt(e.target.value)} inputMode="numeric" className={eingabe} placeholder="z.B. 250" />
          </Feld>
        ) : (
          <>
            <Feld label="400 m Zeitfahren" hilfe="mm:ss">
              <input value={t400} onChange={(e) => setT400(e.target.value)} className={eingabe} placeholder="7:20" />
            </Feld>
            <Feld label="200 m Zeitfahren" hilfe="mm:ss, ausgeruht">
              <input value={t200} onChange={(e) => setT200(e.target.value)} className={eingabe} placeholder="3:30" />
            </Feld>
          </>
        )}
      </div>

      <div className="mt-5">
        {disz === "lauf" ? (
          lauf ? (
            <Kennzahlen
              zellen={[
                { label: "Schwellenpace", wert: fmtZeit(lauf.schwellenpaceSek), einheit: "min/km", notiz: variante === "20" ? `Tempo × ${LAUF_20MIN_FAKTOR_TEMPO}` : "letzte 20 Minuten" },
                { label: "Schwellenpuls", wert: lauf.lthr != null ? String(lauf.lthr) : null, einheit: "bpm", leerGrund: "kein Puls eingegeben", notiz: variante === "20" ? `× ${LAUF_20MIN_FAKTOR_PULS}` : "letzte 20 Minuten" },
              ]}
            />
          ) : (
            <Hinweistext>Pace als min/km (z.B. 4:45), Puls zwischen 100 und 220.</Hinweistext>
          )
        ) : disz === "rad" ? (
          ftp != null ? (
            <Kennzahlen zellen={[{ label: "FTP", wert: String(ftp), einheit: "W", notiz: `${wattWert} W × ${RAD_20MIN_FAKTOR}` }]} />
          ) : (
            <Hinweistext>Die Durchschnittsleistung der 20 Minuten in Watt eingeben.</Hinweistext>
          )
        ) : cssWert ? (
          <Kennzahlen
            zellen={[
              { label: "CSS", wert: fmtZeit(cssWert.sekPro100), einheit: "min/100 m", notiz: "Schwellentempo im Wasser" },
              { label: "Geschwindigkeit", wert: cssWert.mProSek.toFixed(2), einheit: "m/s" },
            ]}
          />
        ) : (
          <Hinweistext>Beide Zeiten eingeben — die 400 m müssen länger dauern als die 200 m.</Hinweistext>
        )}
        <Fussnote>
          {disz === "lauf"
            ? "Vorher 10 Minuten einlaufen und 3–4 Steigerungsläufe. Der 20-Minuten-Test fällt all-out leicht zu hoch aus, deshalb der Faktor. Mit Laktatgerät ist der 4–5-Stufen-Test genauer — er liefert LT1 und LT2."
            : disz === "rad"
              ? "3.2 empfiehlt den Rampentest (stufenweise bis Abbruch); dessen FTP-Wert kommt aus der Software. Hier nur der 20-Minuten-Weg mit dem etablierten Faktor 0.95."
              : "Der zweite Test ausgeruht, nicht direkt nach dem ersten — sonst ist die Differenz Ermüdung, nicht Tempo."}
        </Fussnote>
      </div>
    </Abschnitt>
  );
}

/** Die sieben Coggan-Zonen aus der FTP — dieselben Prozente wie Analyse und Uhr-Push. */
export function WattZonenRechner({ ftpStart, herkunft }: { ftpStart: number | null; herkunft: string | null }) {
  const [ftp, setFtp] = useState(ftpStart ? String(ftpStart) : "");
  const wert = parseInt(ftp, 10);
  const valid = !Number.isNaN(wert) && wert >= 50 && wert <= 600;
  const vorbelegt = ftpStart != null && String(ftpStart) === ftp;
  const grenzen = valid ? PCT_FTP.map((p) => Math.round(wert * p)) : [];

  return (
    <Abschnitt
      id="watt-zonen"
      titel="Watt-Zonen"
      meta={vorbelegt && herkunft ? `FTP ${herkunft}` : undefined}
      satz="Sieben Leistungszonen aus deiner FTP — dieselben Prozente wie unter Analyse und beim Push auf die Uhr."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="FTP in Watt" hilfe="Kennst du sie nicht: Feldtest oben, 20 Minuten mal 0.95.">
          <input value={ftp} onChange={(e) => setFtp(e.target.value)} inputMode="numeric" className={eingabe} placeholder="z.B. 250" />
        </Feld>
      </div>
      <div className="mt-5">
        {valid ? (
          <ol className="divide-y divide-hairline border-t border-hairline">
            {WATT_ZONEN.map((z, i) => {
              const von = i === 0 ? null : grenzen[i - 1] + 1;
              const bis = i === WATT_ZONEN.length - 1 ? null : grenzen[i];
              return (
                <li key={z.name} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2.5">
                  <div className="min-w-0 flex-1 basis-[14rem]">
                    <span className="text-[13.5px] text-ink">
                      {z.name} · {z.rolle}
                    </span>
                    <span className="block text-[12.5px] text-muted">{z.desc}</span>
                  </div>
                  <span className="tnum font-[family-name:var(--font-display)] text-[17px] font-semibold text-ink">
                    {von == null ? `bis ${bis}` : bis == null ? `ab ${von}` : `${von}–${bis}`}
                    <span className="ml-1 text-[12px] font-normal text-muted">W</span>
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <Hinweistext>Eine FTP zwischen 50 und 600 Watt eingeben.</Hinweistext>
        )}
      </div>
    </Abschnitt>
  );
}

/** Anstieg aus Watt, Gewicht und Gefaelle — Physik, windstill, Standardwerte. */
export function AnstiegRechner({
  ftpStart,
  ftpQuelle,
  gewichtStart,
  gewichtQuelle,
  untergrund,
}: {
  ftpStart: number | null;
  /** Quellenname der vorbelegten FTP; null, wenn er sie selbst eingetragen hat. */
  ftpQuelle: string | null;
  gewichtStart: number | null;
  gewichtQuelle: string | null;
  untergrund: "strasse" | "mtb";
}) {
  const wattStart = ftpStart ? String(Math.round(ftpStart * 0.9)) : "220";
  const fahrerStart = gewichtStart ? String(Math.round(gewichtStart)) : "75";
  const [watt, setWatt] = useState(wattStart);
  const [fahrer, setFahrer] = useState(fahrerStart);
  const [rad, setRad] = useState(untergrund === "mtb" ? "12" : "8");
  const [steigung, setSteigung] = useState("8");
  const [laenge, setLaenge] = useState("5");

  const w = parseDezimal(watt);
  const f = parseDezimal(fahrer);
  const r = parseDezimal(rad);
  const s = parseDezimal(steigung);
  const l = parseDezimal(laenge);
  const ok = w != null && f != null && r != null && s != null && l != null && w > 0 && f > 20 && r >= 0 && s >= 0 && s <= 30 && l > 0;
  const erg = ok ? anstieg({ watt: w, fahrerKg: f, radKg: r, steigungPct: s, laengeKm: l, untergrund }) : null;

  return (
    <Abschnitt
      id="anstieg"
      titel="Anstieg und Watt je Kilo"
      nennung={vorbelegtVon({ quelle: ftpQuelle, unveraendert: watt === wattStart }, { quelle: gewichtQuelle, unveraendert: fahrer === fahrerStart })}
      satz="Wie lange du für einen Anstieg brauchst, wenn du eine Leistung hältst — und was sie je Kilo bedeutet."
    >
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Feld label="Leistung in Watt" hilfe={ftpStart ? "vorbelegt: 90 % deiner FTP" : undefined}>
          <input value={watt} onChange={(e) => setWatt(e.target.value)} inputMode="numeric" className={eingabe} />
        </Feld>
        <Feld label="Dein Gewicht in kg">
          <input value={fahrer} onChange={(e) => setFahrer(e.target.value)} inputMode="decimal" className={eingabe} />
        </Feld>
        <Feld label="Rad in kg" hilfe="mit Flaschen">
          <input value={rad} onChange={(e) => setRad(e.target.value)} inputMode="decimal" className={eingabe} />
        </Feld>
        <Feld label="Steigung in %">
          <input value={steigung} onChange={(e) => setSteigung(e.target.value)} inputMode="decimal" className={eingabe} />
        </Feld>
        <Feld label="Länge in km">
          <input value={laenge} onChange={(e) => setLaenge(e.target.value)} inputMode="decimal" className={eingabe} />
        </Feld>
      </div>
      <div className="mt-5">
        {erg ? (
          <Kennzahlen
            zellen={[
              { label: "Zeit", wert: fmtZeit(erg.sekunden), notiz: `${l} km bei ${s} %` },
              { label: "Tempo", wert: erg.kmh.toFixed(1), einheit: "km/h" },
              { label: "Höhenmeter je Stunde", wert: String(Math.round(erg.vam)), einheit: "m/h" },
              { label: "Watt je Kilo", wert: erg.wProKg.toFixed(2), einheit: "W/kg", notiz: "ohne Rad" },
            ]}
          />
        ) : (
          <Hinweistext>Leistung, beide Gewichte, Steigung (0–30 %) und Länge eingeben.</Hinweistext>
        )}
        <Fussnote>
          Näherung ohne Wind, mit Standardwerten für Rollwiderstand ({untergrund === "mtb" ? "Trail" : "Strasse"}) und Luftwiderstand in Kletterposition. Am Berg trifft sie gut, im Flachen ist sie zu grob — dort dominiert der Luftwiderstand.
        </Fussnote>
      </div>
    </Abschnitt>
  );
}

/** Steigungs-Pace nach Minetti (lib/gap.ts) — nur fuer Laufen, mit Grund. */
export function SteigungsPaceRechner({ sport }: { sport: string }) {
  const [pace, setPace] = useState("5:00");
  const [steigung, setSteigung] = useState("6");
  const flach = parsePace(pace);
  const s = parseDezimal(steigung);
  const ok = flach != null && s != null && s >= -45 && s <= 45;
  const band = ok ? zielpaceBand(flach, s / 100) : null;
  const faktor = ok ? pacingFaktor(s / 100) : null;
  if (!gapGiltFuer(sport)) return null;

  return (
    <Abschnitt
      id="steigung"
      titel="Steigungs-Pace"
      satz="Welche Pace am Berg derselben Anstrengung entspricht wie deine flache Pace — nach Minetti, wie beim Wettkampf-Pacing."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Flache Pace" hilfe="min/km, die du halten willst">
          <input value={pace} onChange={(e) => setPace(e.target.value)} className={eingabe} placeholder="5:00" />
        </Feld>
        <Feld label="Steigung in %" hilfe="negativ = bergab, bis ±45">
          <input value={steigung} onChange={(e) => setSteigung(e.target.value)} inputMode="decimal" className={eingabe} />
        </Feld>
      </div>
      <div className="mt-5">
        {band && faktor != null ? (
          <Kennzahlen
            zellen={[
              { label: "Ziel-Pace am Berg", wert: band.text.replace("/km", ""), einheit: "min/km", notiz: `Faktor ${faktor.toFixed(2)}` },
              { label: "Flach", wert: paceText(flach!), einheit: "min/km", notiz: "gleiche Anstrengung" },
            ]}
          />
        ) : (
          <Hinweistext>Pace als min/km und eine Steigung zwischen −45 und 45 %.</Hinweistext>
        )}
        <Fussnote>
          Bergab ist ab −10 % gedeckelt: Minetti überschätzt dort die reale Rennleistung. Fürs Rad gilt das Modell nicht — dort ist Watt die Steuergrösse.
        </Fussnote>
      </div>
    </Abschnitt>
  );
}

/** 15.4: Rad in gleicher Zone ist metabolisch gleich, muskuloskelettal nur 50-70 %. */
export function BrickRechner() {
  const [lauf, setLauf] = useState("60");
  const [rad, setRad] = useState("90");
  const l = parseDezimal(lauf);
  const r = parseDezimal(rad);
  const ok = l != null && r != null && l >= 0 && r >= 0 && l + r > 0;
  const erg = ok ? brickLast(l, r) : null;

  return (
    <Abschnitt
      id="brick"
      titel="Rad und Laufen zusammen"
      satz="Eine Woche mit Rad-Anteil: gleich viel für Herz und Kreislauf, deutlich weniger für Beine und Sehnen."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Laufen in Minuten" hilfe="in derselben Zone">
          <input value={lauf} onChange={(e) => setLauf(e.target.value)} inputMode="numeric" className={eingabe} />
        </Feld>
        <Feld label="Rad in Minuten">
          <input value={rad} onChange={(e) => setRad(e.target.value)} inputMode="numeric" className={eingabe} />
        </Feld>
      </div>
      <div className="mt-5">
        {erg ? (
          <Kennzahlen
            zellen={[
              { label: "Metabolisch", wert: String(Math.round(erg.metabolischMin)), einheit: "Min", notiz: "Herz und Kreislauf, beide gleich" },
              { label: "Für die Beine", wert: `${Math.round(erg.mskMin)}–${Math.round(erg.mskMax)}`, einheit: "Lauf-Min", notiz: `Rad zählt ${RAD_MSK_FAKTOR.min * 100}–${RAD_MSK_FAKTOR.max * 100} %` },
            ]}
          />
        ) : (
          <Hinweistext>Minuten für Laufen und Rad eingeben.</Hinweistext>
        )}
        <Fussnote>
          Laufen ist Stossbelastung mit exzentrischem Anteil, Rad nicht — der Faktor ist ein Richtwert, keine validierte Konstante. Für den Wochenvolumen-Sprung zählt die Beinlast, nicht die Gesamtstunden.
        </Fussnote>
      </div>
    </Abschnitt>
  );
}

/** 3.1: Segment-Zeiten als Zwischen-Signal zwischen den Tests. */
export function SegmentTrendRechner() {
  const [ref, setRef] = useState("12:40");
  const [neu, setNeu] = useState("12:05");
  const [laenge, setLaenge] = useState("");
  const rs = parseZeit(ref);
  const ns = parseZeit(neu);
  const l = laenge.trim() === "" ? null : parseDezimal(laenge);
  const erg = rs != null && ns != null ? segmentTrend(rs, ns, l) : null;
  const schneller = erg ? erg.pct < 0 : false;

  return (
    <Abschnitt
      id="segment"
      titel="Segment-Trend"
      satz="Dieselbe Strecke, zwei Zeiten — der Vergleich, den 3.1 als Zwischen-Signal vorsieht, nicht als Ersatz für den Test."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Feld label="Referenzzeit" hilfe="mm:ss, frühere Fahrt">
          <input value={ref} onChange={(e) => setRef(e.target.value)} className={eingabe} placeholder="12:40" />
        </Feld>
        <Feld label="Neue Zeit">
          <input value={neu} onChange={(e) => setNeu(e.target.value)} className={eingabe} placeholder="12:05" />
        </Feld>
        <Feld label="Länge in km" hilfe="optional, für das Tempo">
          <input value={laenge} onChange={(e) => setLaenge(e.target.value)} inputMode="decimal" className={eingabe} />
        </Feld>
      </div>
      <div className="mt-5">
        {erg ? (
          <Kennzahlen
            zellen={[
              { label: "Veränderung", wert: `${erg.pct > 0 ? "+" : ""}${erg.pct.toFixed(1)}`, einheit: "%", ton: schneller ? "gut" : erg.pct > 0 ? "warn" : null, notiz: schneller ? "schneller" : erg.pct > 0 ? "langsamer" : "gleich" },
              { label: "Differenz", wert: `${erg.differenzSek > 0 ? "+" : "−"}${fmtZeit(Math.abs(erg.differenzSek))}`, notiz: "neu gegen Referenz" },
              { label: "Tempo neu", wert: erg.kmhNeu != null ? erg.kmhNeu.toFixed(1) : null, einheit: "km/h", leerGrund: "ohne Länge" },
            ]}
          />
        ) : (
          <Hinweistext>Zwei Zeiten derselben Strecke eingeben.</Hinweistext>
        )}
        <Fussnote>Wind, Untergrund und Verkehr stecken mit drin — ein einzelner Vergleich ist ein Hinweis, ein Trend über Wochen ein Signal.</Fussnote>
      </div>
    </Abschnitt>
  );
}
