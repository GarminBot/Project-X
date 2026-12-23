"use client";

import { useState } from "react";
import { Abschnitt, Kennzahlen } from "@/components/analytics/klartext/Rahmen";
import { BASIS_ML_PRO_KG, HITZE_AB_GRAD, basisBedarf, hitzeZuschlag, nachholBedarf, trainingsZuschlag, type Hitzeexposition } from "@/lib/hydration";
import { energie, metFuer, parseDezimal, parsePace, type EnergieArt } from "@/lib/werkzeuge";
import { Feld, Fussnote, Hinweistext, eingabe, vorbelegtVon } from "./Rechner";

/**
 * Koerper-Rechner, fuer alle Sportarten gleich: Fluessigkeit (14.2, dieselben
 * Bausteine wie der Tagesbedarf des Coachs in lib/hydration.ts) und der
 * Energieumsatz einer Einheit (6.5, dieselbe MET-Tabelle wie lib/tdee.ts).
 */

const ml = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1).replace(".", ",")} l` : `${v} ml`);
const spanne = (a: number, b: number) => (a === b ? ml(a) : `${ml(a)}–${ml(b)}`);

export function FluessigkeitRechner({ gewichtStart, gewichtQuelle, hitze }: { gewichtStart: number | null; gewichtQuelle: string | null; hitze: boolean }) {
  const vorbelegt = gewichtStart ? String(Math.round(gewichtStart)) : "";
  const [gewicht, setGewicht] = useState(vorbelegt);
  const [dauer, setDauer] = useState("60");
  const [temp, setTemp] = useState("22");
  const [feuchte, setFeuchte] = useState("");
  const [indoor, setIndoor] = useState(false);
  const [exposition, setExposition] = useState<Hitzeexposition>(hitze ? "voll" : "keine");

  const kg = parseDezimal(gewicht);
  const min = parseDezimal(dauer);
  const t = parseDezimal(temp);
  const f = feuchte.trim() === "" ? null : parseDezimal(feuchte);
  const kgOk = kg != null && kg >= 30 && kg <= 200;
  const basis = kgOk ? basisBedarf(kg) : null;
  const bed = { tempC: t, feuchtePct: f, quelle: "unbekannt" as const, indoor };
  const training = min != null && min > 0 ? trainingsZuschlag(min, bed) : null;
  const nachhol = min != null && min > 0 ? nachholBedarf(min, bed) : null;
  const hz = !indoor ? hitzeZuschlag(t, exposition) : null;

  return (
    <Abschnitt
      id="fluessigkeit"
      titel="Flüssigkeit"
      nennung={vorbelegtVon({ quelle: gewichtQuelle, unveraendert: gewicht === vorbelegt })}
      satz="Grundbedarf aus dem Gewicht, dazu der Zuschlag für die Einheit und was du danach nachtrinken solltest — nach 14.2, wie der Coach es rechnet."
    >
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Feld label="Gewicht in kg" hilfe={gewichtStart ? "aus deinen Daten" : undefined}>
          <input value={gewicht} onChange={(e) => setGewicht(e.target.value)} inputMode="decimal" className={eingabe} placeholder="z.B. 72" />
        </Feld>
        <Feld label="Dauer in Minuten">
          <input value={dauer} onChange={(e) => setDauer(e.target.value)} inputMode="numeric" className={eingabe} />
        </Feld>
        <Feld label="Temperatur in °C" hilfe={indoor ? "Indoor: 20 °C angenommen" : undefined}>
          <input value={temp} onChange={(e) => setTemp(e.target.value)} inputMode="decimal" className={eingabe} disabled={indoor} />
        </Feld>
        <Feld label="Luftfeuchte in %" hilfe="optional">
          <input value={feuchte} onChange={(e) => setFeuchte(e.target.value)} inputMode="numeric" className={eingabe} />
        </Feld>
        <div className="flex flex-col gap-2 self-end pb-1">
          <label className="flex items-center gap-2 text-[13px] text-ink">
            <input type="checkbox" checked={indoor} onChange={(e) => setIndoor(e.target.checked)} className="h-4 w-4 accent-brand-fill" />
            Indoor
          </label>
          {!indoor && t != null && t > HITZE_AB_GRAD ? (
            <label className="block">
              <span className="mb-1 block text-[12px] text-muted">Zeit in der Hitze heute</span>
              <select value={exposition} onChange={(e) => setExposition(e.target.value as Hitzeexposition)} className={eingabe}>
                <option value="keine">nur die Einheit</option>
                <option value="teilweise">1–2 Stunden</option>
                <option value="voll">über 4 Stunden</option>
              </select>
            </label>
          ) : null}
        </div>
      </div>
      <div className="mt-5">
        {basis ? (
          <Kennzahlen
            zellen={[
              { label: "Grundbedarf am Tag", wert: spanne(basis.minMl, basis.maxMl), notiz: `${BASIS_ML_PRO_KG.min}–${BASIS_ML_PRO_KG.max} ml je kg` },
              { label: "Während der Einheit", wert: training ? spanne(training.minMl, training.maxMl) : null, leerGrund: "Dauer fehlt", notiz: training ? `${training.label}, ${training.stunden} h` : null },
              { label: "Danach nachtrinken", wert: nachhol ? spanne(nachhol.minMl, nachhol.maxMl) : null, leerGrund: "Dauer fehlt", notiz: nachhol?.gedeckelt ? "über 4 h verteilt, gedeckelt" : "in den nächsten Stunden" },
              { label: "Hitzezuschlag", wert: hz ? spanne(hz.minMl, hz.maxMl) : null, leerGrund: t != null && t > HITZE_AB_GRAD ? "nur die Einheit" : `ab ${HITZE_AB_GRAD} °C`, notiz: hz?.label ?? null },
            ]}
          />
        ) : (
          <Hinweistext>Ein Gewicht zwischen 30 und 200 kg eingeben.</Hinweistext>
        )}
        <Fussnote>
          {hitze
            ? "In der Schutzausrüstung staut sich die Hitze — deshalb ist „über 4 Stunden“ vorbelegt, sobald es über 30 °C hat. Nachtrinken heisst nicht den ganzen Schweiss ersetzen: ein Teil kommt über das Essen."
            : "Nachtrinken heisst nicht den ganzen Schweiss ersetzen — ein Teil kommt über das Essen, und mehr als 800 ml je Stunde nimmt der Körper nicht auf. Bei Einheiten über 90 Minuten in der Wärme gehört Natrium dazu."}
        </Fussnote>
      </div>
    </Abschnitt>
  );
}

const ART_LABEL: Record<EnergieArt, string> = {
  laufen: "Laufen",
  rad: "Rad",
  schwimmen: "Schwimmen",
  kraft: "Krafttraining",
  zirkel: "Zirkel / HIIT",
  fussball: "Fussball",
  ski: "Langlauf",
  mx: "Motocross",
  allgemein: "Allgemein",
};

export function EnergieRechner({ gewichtStart, gewichtQuelle, arten }: { gewichtStart: number | null; gewichtQuelle: string | null; arten: EnergieArt[] }) {
  const vorbelegt = gewichtStart ? String(Math.round(gewichtStart)) : "";
  const [art, setArt] = useState<EnergieArt>(arten[0] ?? "allgemein");
  const [gewicht, setGewicht] = useState(vorbelegt);
  const [dauer, setDauer] = useState("60");
  const [pace, setPace] = useState("5:30");
  const [kmh, setKmh] = useState("25");

  const kg = parseDezimal(gewicht);
  const min = parseDezimal(dauer);
  const kgOk = kg != null && kg >= 30 && kg <= 200;
  const minOk = min != null && min > 0 && min <= 600;
  const tempo = art === "laufen" ? (parsePace(pace) != null ? 3600 / parsePace(pace)! : null) : art === "rad" ? parseDezimal(kmh) : null;
  const met = metFuer(art, tempo);
  const erg = kgOk && minOk ? energie(met, kg, min) : null;

  return (
    <Abschnitt
      id="energie"
      titel="Energieumsatz"
      nennung={vorbelegtVon({ quelle: gewichtQuelle, unveraendert: gewicht === vorbelegt })}
      satz="Was eine Einheit kostet — mit derselben MET-Tabelle, aus der der Coach deinen Tagesbedarf rechnet."
    >
      <div className="grid gap-4 sm:grid-cols-4">
        {arten.length > 1 ? (
          <Feld label="Art">
            <select value={art} onChange={(e) => setArt(e.target.value as EnergieArt)} className={eingabe}>
              {arten.map((a) => (
                <option key={a} value={a}>
                  {ART_LABEL[a]}
                </option>
              ))}
            </select>
          </Feld>
        ) : null}
        <Feld label="Gewicht in kg" hilfe={gewichtStart ? "aus deinen Daten" : undefined}>
          <input value={gewicht} onChange={(e) => setGewicht(e.target.value)} inputMode="decimal" className={eingabe} placeholder="z.B. 72" />
        </Feld>
        <Feld label="Dauer in Minuten">
          <input value={dauer} onChange={(e) => setDauer(e.target.value)} inputMode="numeric" className={eingabe} />
        </Feld>
        {art === "laufen" ? (
          <Feld label="Pace" hilfe="min/km — das Tempo bestimmt den Wert">
            <input value={pace} onChange={(e) => setPace(e.target.value)} className={eingabe} placeholder="5:30" />
          </Feld>
        ) : art === "rad" ? (
          <Feld label="Tempo in km/h">
            <input value={kmh} onChange={(e) => setKmh(e.target.value)} inputMode="decimal" className={eingabe} />
          </Feld>
        ) : null}
      </div>
      <div className="mt-5">
        {erg ? (
          <Kennzahlen
            zellen={[
              { label: "Über dem Ruheumsatz", wert: erg.ueberRuhe.toLocaleString("de-CH"), einheit: "kcal", notiz: "das zählt fürs Training" },
              { label: "Gesamt in der Zeit", wert: erg.gesamt.toLocaleString("de-CH"), einheit: "kcal", notiz: "inkl. Ruheumsatz" },
              { label: "Intensität", wert: met.toFixed(1), einheit: "MET", notiz: art === "laufen" || art === "rad" ? "aus dem Tempo" : "Richtwert" },
            ]}
          />
        ) : (
          <Hinweistext>Gewicht (30–200 kg) und Dauer eingeben{art === "laufen" ? ", dazu die Pace" : art === "rad" ? ", dazu das Tempo" : ""}.</Hinweistext>
        )}
        <Fussnote>
          Der Ruheumsatz derselben Stunde steckt sowohl im Grundumsatz als auch im MET-Wert — deshalb zählt für den Tagesbedarf nur der Teil darüber. Eine gemessene Zahl deiner Uhr ist genauer als dieser Richtwert.
        </Fussnote>
      </div>
    </Abschnitt>
  );
}
