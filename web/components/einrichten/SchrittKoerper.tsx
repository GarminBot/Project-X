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
import EssplanAngaben from "@/components/ernaehrung/EssplanAngaben";
import type { ErnaehrungVorlieben } from "@/db/schema";
import Navigation from "./Navigation";
import { FELD, Kacheln, Quittung, useAktion } from "./Bausteine";

export default function SchrittKoerper({
  birthYear,
  heightCm,
  sex,
  weightKg,
  zyklusErteiltAm,
  essplanVersandtag,
  ernaehrungVorlieben,
}: {
  /** Nur das Jahr ist im Profil lesbar; das volle Datum wird beim Speichern gesetzt. */
  birthYear: number | null;
  heightCm: number | null;
  sex: string | null;
  weightKg: number | null;
  zyklusErteiltAm: Date | string | null;
  essplanVersandtag: string | null;
  ernaehrungVorlieben: ErnaehrungVorlieben | null;
}) {
  const [datum, setDatum] = useState("");
  const [gewicht, setGewicht] = useState(weightKg != null ? String(weightKg) : "");
  const [groesse, setGroesse] = useState(heightCm != null ? String(heightCm) : "");
  const [geschlecht, setGeschlecht] = useState<"m" | "w" | "">(sex === "m" || sex === "w" ? sex : "");
  const datumQ = useAktion();
  const gewichtQ = useAktion();
  const groesseQ = useAktion();
  const geschlechtQ = useAktion();

  const zahl = (s: string) => {
    const n = Number(s.replace(",", "."));
    return s.trim() && Number.isFinite(n) ? n : null;
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <label htmlFor="e-geburt" className="text-[12.5px] text-muted">
            Geburtsdatum
          </label>
          <Quittung zustand={datumQ.zustand} text={datumQ.fehler} />
        </div>
        <input
          id="e-geburt"
          type="date"
          value={datum}
          max={new Date().toISOString().slice(0, 10)}
          onChange={(e) => setDatum(e.target.value)}
          onBlur={() => {
            if (datum) datumQ.fuehreAus(() => speichereKoerper({ birthDate: datum }));
          }}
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
            <Quittung zustand={gewichtQ.zustand} text={gewichtQ.fehler} />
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
            onChange={(e) => setGewicht(e.target.value)}
            onBlur={() => {
              const w = zahl(gewicht);
              if (w != null && w !== weightKg) gewichtQ.fuehreAus(() => speichereKoerper({ weightKg: w }));
            }}
            className={FELD}
          />
        </div>
        <div>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <label htmlFor="e-groesse" className="text-[12.5px] text-muted">
              Grösse (cm)
            </label>
            <Quittung zustand={groesseQ.zustand} text={groesseQ.fehler} />
          </div>
          <input
            id="e-groesse"
            type="number"
            inputMode="numeric"
            min={100}
            max={250}
            placeholder="178"
            value={groesse}
            onChange={(e) => setGroesse(e.target.value)}
            onBlur={() => {
              const h = zahl(groesse);
              if (h != null && Math.round(h) !== heightCm) groesseQ.fuehreAus(() => speichereKoerper({ heightCm: Math.round(h) }));
            }}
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
        wert={geschlecht === "" ? (sex == null ? null : "-") : geschlecht}
        onWahl={(id) => {
          const v = id === "m" || id === "w" ? id : "";
          setGeschlecht(v);
          if (v) geschlechtQ.fuehreAus(() => speichereKoerper({ sex: v }));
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
