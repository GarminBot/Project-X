"use client";

// Freischalten bis zu einem frei gewaehlten Tag, mit Nachricht an den
// Athleten (Fynn, 09.11.2026). Steht in der aufgeklappten Kontozeile auf
// /admin. Gerechnet wird mit lib/freischaltung.ts, demselben Modul wie auf dem
// Server; die Aktion prueft alles noch einmal (lib/freischaltungAblauf.ts).
//
// Das Datum im Nachrichtentext folgt dem Datumsfeld, auch nachdem der Text
// umgeschrieben wurde, solange es darin noch in der Form des Vorschlags steht.
// Fehlt es, sagt das Formular es, sperrt aber nicht: "bis Weihnachten" ist
// eine erlaubte Nachricht.

import { useState } from "react";
import { freischaltenBisAction } from "@/lib/adminActions";
import SubmitButton from "@/components/SubmitButton";
import {
  FREISCHALTUNG_MAX_TAGE,
  FREISCHALTUNG_NACHRICHT_MAX,
  FREISCHALTUNG_SCHNELLWAHL,
  datumLang,
  istIsoTag,
  nenntDatum,
  pruefeFreischaltungBis,
  tauscheDatum,
} from "@/lib/freischaltung";
import { shiftIsoDate } from "@/lib/time";

export default function FreischaltungBis({
  userId,
  vorname,
  heuteIso,
  vorschlagIso,
  vorschlagText,
}: {
  userId: string;
  /** Vorname des Kontos, für die Beschriftung; leer, wenn keiner da ist. */
  vorname: string;
  /** Heute in der Zone des Athleten. */
  heuteIso: string;
  vorschlagIso: string;
  vorschlagText: string;
}) {
  const [bis, setBis] = useState(vorschlagIso);
  const [text, setText] = useState(vorschlagText);
  const [senden, setSenden] = useState(true);
  // Das Datum, das gerade im Text steht — nicht zwingend das im Feld: ein
  // halb getipptes Datum ist kein Tag und tauscht nichts aus.
  const [imText, setImText] = useState(vorschlagIso);

  const pruefung = pruefeFreischaltungBis(bis, heuteIso);
  const waehle = (neu: string) => {
    setBis(neu);
    if (!istIsoTag(neu)) return;
    const r = tauscheDatum(text, imText, neu);
    if (r.getauscht) {
      setText(r.text);
      setImText(neu);
    }
  };
  const feldId = `freischaltung-bis-${userId}`;
  const textId = `freischaltung-text-${userId}`;
  const wem = vorname || "das Konto";

  return (
    <form action={freischaltenBisAction} className="space-y-2 border-t border-hairline pt-2.5">
      <input type="hidden" name="userId" value={userId} />
      <div className="flex flex-wrap items-center gap-1.5">
        <label htmlFor={feldId} className="text-faint">
          Freischalten bis und mit
        </label>
        <input
          id={feldId}
          type="date"
          name="bis"
          required
          min={shiftIsoDate(heuteIso, 1)}
          max={shiftIsoDate(heuteIso, FREISCHALTUNG_MAX_TAGE)}
          value={bis}
          onChange={(e) => waehle(e.target.value)}
          className="feld-klein w-[10.5rem]"
        />
        {FREISCHALTUNG_SCHNELLWAHL.map((n) => {
          const ziel = shiftIsoDate(heuteIso, n);
          return (
            <button
              key={n}
              type="button"
              onClick={() => waehle(ziel)}
              aria-pressed={bis === ziel}
              className={`knopf-zweit-klein h-7 px-2.5 text-[12px] ${bis === ziel ? "border-ink" : ""}`}
            >
              {n} Tage
            </button>
          );
        })}
      </div>
      <p className={pruefung.ok ? "text-faint" : "text-rose-700 dark:text-rose-400"} aria-live="polite">
        {pruefung.ok ? `${datumLang(bis)} ist der letzte freie Tag, noch ${pruefung.tage} ${pruefung.tage === 1 ? "Tag" : "Tage"} ab heute.` : pruefung.fehler}
      </p>

      <label className="flex items-center gap-2 text-ink">
        <input type="checkbox" name="senden" checked={senden} onChange={(e) => setSenden(e.target.checked)} className="h-4 w-4 accent-[color:var(--ink)]" />
        Nachricht an {wem} senden
      </label>
      {senden && (
        <div className="space-y-1.5">
          <label htmlFor={textId} className="sr-only">
            Nachricht an {wem}
          </label>
          <textarea
            id={textId}
            name="nachricht"
            required
            rows={9}
            maxLength={FREISCHALTUNG_NACHRICHT_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="feld-klein resize-y leading-relaxed"
          />
          <p className="text-faint">
            Geht per Telegram oder WhatsApp, ohne Messenger per Mail, und steht immer im Chat. **Fett** geht.
          </p>
          {pruefung.ok && !nenntDatum(text, bis) && (
            <p className="text-amber-700 dark:text-amber-400">Das gewählte Datum ({datumLang(bis)}) steht nicht in der Nachricht.</p>
          )}
        </div>
      )}
      <SubmitButton pendingText="Speichert…" className="knopf-klein" disabled={!pruefung.ok}>
        {senden ? "Freischalten und senden" : "Freischalten"}
      </SubmitButton>
    </form>
  );
}
