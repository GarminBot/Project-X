"use client";

// Die Strava-Beschreibung EINER Einheit in ihrer Karte auf dem Dashboard:
// was Sniixx dort hingeschrieben hat, und die Knoepfe, es zu aendern oder zu
// entfernen (entschieden am 28.09.2026 — anpassen im Chat UND hier).
//
// Laedt seinen Stand selbst (app/api/activities/[id]/strava). Die Karte davor
// kennt die Strava-Kopie gar nicht: bei Garmin-Athleten zeigt sie die
// Garmin-Zeile, und welche Strava-Aktivitaet dazugehoert, entscheidet der
// Server mit derselben Gruppierung wie das Zusammenfuehren.
//
// Nichts zu zeigen (keine Strava-Aktivitaet, Strava nicht verbunden) heisst:
// der Block rendert gar nichts — kein leerer Rahmen.

import { useEffect, useState } from "react";
import type { StravaSicht } from "@/lib/stravaBeschreibungAblauf";
import { MAX_ZUSATZ } from "@/lib/stravaBeschreibung";
import { STRAVA_ORANGE, VIEW_ON_STRAVA } from "@/lib/stravaMarke";

type Antwort = { ok: boolean; meldung: string; sicht?: StravaSicht };

export default function StravaBeschreibungBlock({
  activityId,
  zeigeLink,
}: {
  activityId: string;
  /** "View on Strava" hier zeigen — nur, wenn die Karte ihn nicht schon selbst traegt. */
  zeigeLink: boolean;
}) {
  const [sicht, setSicht] = useState<StravaSicht | null>(null);
  const [bearbeiten, setBearbeiten] = useState(false);
  const [zusatz, setZusatz] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let aktiv = true;
    fetch(`/api/activities/${activityId}/strava`)
      .then((r) => (r.ok ? (r.json() as Promise<StravaSicht>) : null))
      .then((s) => {
        if (aktiv && s) setSicht(s);
      })
      .catch(() => {});
    return () => {
      aktiv = false;
    };
  }, [activityId]);

  if (!sicht || sicht.lage === "keine-strava" || sicht.lage === "nicht-verbunden") return null;

  async function ausfuehren(aktion: "schreiben" | "entfernen", text?: string) {
    setLaeuft(true);
    setMeldung(null);
    try {
      const r = await fetch(`/api/activities/${activityId}/strava`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aktion, zusatz: text ?? null }),
      });
      const a = (await r.json()) as Antwort;
      if (a.sicht) setSicht(a.sicht);
      setMeldung({ ok: a.ok, text: a.meldung });
      if (a.ok) setBearbeiten(false);
    } catch {
      setMeldung({ ok: false, text: "Keine Verbindung — nochmal versuchen." });
    } finally {
      setLaeuft(false);
    }
  }

  const link =
    zeigeLink && sicht.stravaUrl ? (
      // Stravas Markenrichtlinien: genau dieser Text, als Link erkennbar
      // (fett, unterstrichen, Strava-Orange) — lib/stravaMarke.ts.
      <a href={sicht.stravaUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline" style={{ color: STRAVA_ORANGE }}>
        {VIEW_ON_STRAVA}
      </a>
    ) : null;

  const rahmen = (inhalt: React.ReactNode) => (
    <section className="mt-4 border-t border-surface-border pt-3" aria-label="Strava-Beschreibung">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h4 className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Auf Strava</h4>
        {link && <span className="text-xs">{link}</span>}
      </div>
      {inhalt}
      {meldung && (
        <p role="status" className={`mt-2 text-xs ${meldung.ok ? "text-muted" : "text-amber-700 dark:text-amber-400"}`}>
          {meldung.text}
        </p>
      )}
    </section>
  );

  if (sicht.lage === "ohne-recht") {
    return rahmen(
      <p className="text-sm text-muted">
        Sniixx kann diese Einheit in der Strava-Beschreibung nennen. Dafür Strava einmal{" "}
        <a href="/verbindungen#anbieter-strava" className="underline underline-offset-2 hover:text-ink">
          neu verbinden
        </a>
        .
      </p>,
    );
  }

  const st = sicht.stand;
  const geschrieben = st?.stand === "geschrieben" && st.text;
  const frischBelegt = sicht.belegt;

  if (bearbeiten) {
    return rahmen(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ausfuehren("schreiben", zusatz);
        }}
        className="space-y-2"
      >
        <label htmlFor={`strava-zusatz-${activityId}`} className="block text-xs text-faint">
          Dein Text über der Signatur — öffentlich, soweit deine Aktivität auf Strava es ist. Leer lassen für nur die Signatur.
        </label>
        <textarea
          id={`strava-zusatz-${activityId}`}
          value={zusatz}
          onChange={(e) => setZusatz(e.target.value)}
          maxLength={MAX_ZUSATZ}
          rows={3}
          className="feld min-h-[5rem] w-full py-2"
          placeholder="Mit Robin am Stausee, Gegenwind auf dem Rückweg."
        />
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="knopf-klein" disabled={laeuft}>
            {laeuft ? "Schreibe…" : "Auf Strava speichern"}
          </button>
          <button type="button" className="knopf-zweit-klein" onClick={() => setBearbeiten(false)} disabled={laeuft}>
            Abbrechen
          </button>
          <span className="ml-auto text-[11px] text-faint tnum">
            {zusatz.length}/{MAX_ZUSATZ}
          </span>
        </div>
      </form>,
    );
  }

  if (geschrieben) {
    return rahmen(
      <>
        <p className="whitespace-pre-wrap rounded-[10px] bg-surface-2 px-3 py-2 text-sm text-ink">{st.text}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            className="knopf-zweit-klein"
            disabled={laeuft}
            onClick={() => {
              setZusatz(st.zusatz ?? "");
              setMeldung(null);
              setBearbeiten(true);
            }}
          >
            Ändern
          </button>
          <button type="button" className="knopf-zweit-klein" disabled={laeuft} onClick={() => void ausfuehren("entfernen")}>
            {laeuft ? "Entferne…" : "Entfernen"}
          </button>
        </div>
      </>,
    );
  }

  const hinweis = frischBelegt
    ? "Wird gerade geschrieben …"
    : st?.stand === "weg"
      ? "Diese Aktivität gibt es auf Strava nicht mehr."
      : st?.stand === "entfernt"
        ? "Entfernt — Sniixx schreibt hier nichts mehr von selbst."
        : st?.stand === "fehler"
          ? "Der letzte Versuch ist an Strava gescheitert."
          : "Von Sniixx steht dort noch nichts.";

  return rahmen(
    <>
      <p className="text-sm text-muted">{hinweis}</p>
      {!frischBelegt && st?.stand !== "weg" && (
        <div className="mt-2">
          <button type="button" className="knopf-zweit-klein" disabled={laeuft} onClick={() => void ausfuehren("schreiben")}>
            {laeuft ? "Schreibe…" : "Auf Strava schreiben"}
          </button>
        </div>
      )}
    </>,
  );
}
