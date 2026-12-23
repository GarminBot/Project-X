"use client";

// Schritt 2 — Ueber dich: Geburtsdatum, Gewicht, Groesse, Geschlecht — und
// darunter, was er isst, fuer den Wochen-Ernaehrungsplan (seit 23.09.2026,
// Wunsch des Betreibers: "ein Punkt beim Onboarding, keine eigene Seite").
//
// Alles freiwillig, jedes Feld speichert fuer sich (beim Verlassen bzw. beim
// Klick), und "Ueberspringen" ist ein normaler Weiterklick. Bei "weiblich"
// folgt darunter die Zyklus-Einwilligung — ausdruecklich zustimmen oder
// lassen, nie aus dem Geschlecht abgeleitet (RF-16).

import { useState } from "react";
import { speichereKoerper } from "@/lib/einrichtenActions";
import { ZyklusSchalter } from "@/components/profil/Schalter";
import GarminNennung from "@/components/GarminNennung";
import EssplanAngaben from "@/components/ernaehrung/EssplanAngaben";
import type { ErnaehrungVorlieben } from "@/db/schema";
import Navigation from "./Navigation";
import { FELD, Kacheln, Quittung, useAktion, useFeld } from "./Bausteine";
import { koerperZahl } from "@/lib/einrichtenWeiter";

const rund = (n: number | null) => (n == null ? null : Math.round(n));

export default function SchrittKoerper({
  birthYear,
  heightCm,
  sex,
  weightKg,
  gewichtVonGarmin,
  zyklusErteiltAm,
  essplanVersandtag,
  ernaehrungVorlieben,
}: {
  /** Nur das Jahr ist im Profil lesbar; das volle Datum wird beim Speichern gesetzt. */
  birthYear: number | null;
  heightCm: number | null;
  sex: string | null;
  weightKg: number | null;
  /** Das vorbelegte Gewicht kam von Garmin — dann steht die Quelle am Feld, solange er es nicht aendert. */
  gewichtVonGarmin: boolean;
  zyklusErteiltAm: Date | string | null;
  essplanVersandtag: string | null;
  ernaehrungVorlieben: ErnaehrungVorlieben | null;
}) {
  const [geschlecht, setGeschlecht] = useState<"m" | "w" | "-" | "">(sex === "m" || sex === "w" ? sex : sex == null ? "" : "-");
  const geschlechtQ = useAktion();

  // Die drei Felder speichern beim Verlassen UND vor dem Weitergehen (der
  // Rahmen der Einrichtung, lib/feldSpeicher.ts): am Handy kommt das onBlur
  // beim Tipp auf "Weiter" oder "Überspringen" nicht zuverlaessig an. Beim
  // Tippen selbst nicht — eine halb getippte "7" ist kein Gewicht.
  // Das Datum speichert schon bei der Aenderung: ein Datumsfeld meldet nur
  // vollstaendige Daten, eine halbe Eingabe wie bei "7" fuer 72 kg gibt es nicht.
  const datumF = useFeld<string>("", (d: string) => (d ? speichereKoerper({ birthDate: d }) : Promise.resolve({ ok: true })), {
    verzoegerungMs: 0,
    feldId: "e-geburt",
  });
  const gewichtF = useFeld(
    weightKg != null ? String(weightKg) : "",
    (s: string) => {
      const w = koerperZahl(s);
      return w == null ? Promise.resolve({ ok: true }) : speichereKoerper({ weightKg: w });
    },
    { verzoegerungMs: null, gleich: (a, b) => koerperZahl(a) === koerperZahl(b), feldId: "e-gewicht" },
  );
  const groesseF = useFeld(
    heightCm != null ? String(heightCm) : "",
    (s: string) => {
      const h = koerperZahl(s);
      return h == null ? Promise.resolve({ ok: true }) : speichereKoerper({ heightCm: Math.round(h) });
    },
    { verzoegerungMs: null, gleich: (a, b) => rund(koerperZahl(a)) === rund(koerperZahl(b)), feldId: "e-groesse" },
  );
  const datum = datumF.wert;
  const gewicht = gewichtF.wert;
  const groesse = groesseF.wert;

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <label htmlFor="e-geburt" className="text-[12.5px] text-muted">
            Geburtsdatum
          </label>
          <Quittung zustand={datumF.zustand} text={datumF.fehler} />
        </div>
        <input
          id="e-geburt"
          type="date"
          value={datum}
          max={new Date().toISOString().slice(0, 10)}
          onChange={(e) => datumF.setze(e.target.value)}
          onBlur={() => void datumF.sichere()}
          className={FELD}
        />
        {!datum && birthYear ? <p className="mt-1 text-[11.5px] text-faint">Gespeichert: Jahrgang {birthYear}.</p> : null}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <label htmlFor="e-gewicht" className="text-[12.5px] text-muted">
              Gewicht (kg)
            </label>
            <Quittung zustand={gewichtF.zustand} text={gewichtF.fehler} />
          </div>
          <input
            id="e-gewicht"
            type="number"
            inputMode="decimal"
            step="0.1"
            min={25}
            max={250}
            placeholder="72.5"
            value={gewicht}
            onChange={(e) => gewichtF.setze(e.target.value)}
            onBlur={() => void gewichtF.sichere()}
            className={FELD}
          />
          <GarminNennung text={gewichtVonGarmin && weightKg != null && koerperZahl(gewicht) === weightKg ? "von Garmin" : null} className="mt-1" />
        </div>
        <div>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <label htmlFor="e-groesse" className="text-[12.5px] text-muted">
              Grösse (cm)
            </label>
            <Quittung zustand={groesseF.zustand} text={groesseF.fehler} />
          </div>
          <input
            id="e-groesse"
            type="number"
            inputMode="numeric"
            min={100}
            max={250}
            placeholder="178"
            value={groesse}
            onChange={(e) => groesseF.setze(e.target.value)}
            onBlur={() => void groesseF.sichere()}
            className={FELD}
          />
        </div>
      </div>

      <Kacheln
        label="Geschlecht"
        spalten={3}
        optionen={[
          { id: "m", name: "Männlich" },
          { id: "w", name: "Weiblich" },
          { id: "-", name: "Keine Angabe" },
        ]}
        wert={geschlecht === "" ? null : geschlecht}
        onWahl={(id) => {
          const v = id === "m" || id === "w" ? id : "";
          setGeschlecht(v || "-");
          // "Keine Angabe" loescht, was gespeichert ist — vorher aenderte es nur die Anzeige.
          geschlechtQ.fuehreAus(() => speichereKoerper(v ? { sex: v } : { keinGeschlecht: true }));
        }}
        quittung={<Quittung zustand={geschlechtQ.zustand} text={geschlechtQ.fehler} />}
        hinweis="Geht nur in die Kalorienformel ein. Ohne Angabe rechnet dein Coach den Mittelwert und gibt eine etwas breitere Spanne aus."
      />

      {geschlecht === "w" ? (
        <div className="border-t border-hairline pt-4">
          <p className="mb-2 text-[12.5px] text-muted">Zyklus</p>
          <p className="mb-3 max-w-[70ch] text-[13px] leading-snug text-muted">
            Wenn du magst, bezieht dein Coach deinen Zyklus in Monitoring, Hitze und Ernährung ein — nie in die
            Trainingsplanung selbst. Das sind besondere Gesundheitsdaten: sie werden nur mit deiner ausdrücklichen
            Zustimmung gespeichert, und du kannst sie jederzeit wieder löschen.
          </p>
          <ZyklusSchalter erteiltAm={zyklusErteiltAm} />
        </div>
      ) : null}

      <div className="border-t border-hairline pt-4">
        <p className="mb-1 text-[12.5px] text-muted">Ernährung</p>
        <p className="mb-4 max-w-[70ch] text-[13px] leading-snug text-muted">
          Für deinen Wochen-Ernährungsplan: was du isst, was nicht, und an welchem Tag er kommen soll. Alles freiwillig —
          ändern kannst du es jederzeit unter Ernährung.
        </p>
        <EssplanAngaben versandtag={essplanVersandtag} vorlieben={ernaehrungVorlieben} />
      </div>

      <Navigation schritt="koerper" spaeterText="Überspringen" />
    </div>
  );
}
