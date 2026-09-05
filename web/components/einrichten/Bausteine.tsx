"use client";

// Die Bausteine der Einrichtungs-Schritte: eine Auswahl aus Kacheln oder
// Pillen, ein Textfeld, eine Quittung. Alles gesteuert von aussen (der Schritt
// haelt den Zustand, weil er daran entscheidet, ob "Weiter" freigegeben ist)
// — anders als die Auto-Bausteine von /profil, die ihren Wert selbst
// speichern.
//
// Dieselbe Regel wie dort: eine Rueckmeldung nach jedem Speichern, und ein
// Fehler bleibt stehen, bis er behoben ist.

import { useRef, useState, useTransition, type ReactNode } from "react";

export type Option = { id: string; name: string; beschreibung?: string };

export type Zustand = "ruht" | "laeuft" | "fertig" | "fehler";

export const FELD =
  "w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-[14px] text-ink outline-none transition-colors placeholder:text-faint focus:border-brand";

export function Quittung({ zustand, text }: { zustand: Zustand; text?: string }) {
  if (zustand === "ruht") return null;
  return (
    <span
      className={["text-[11.5px]", zustand === "fehler" ? "text-rose-600 dark:text-rose-400" : "text-faint"].join(" ")}
      role={zustand === "fehler" ? "alert" : "status"}
    >
      {zustand === "laeuft" ? "speichert…" : zustand === "fertig" ? "gespeichert" : (text ?? "nicht gespeichert")}
    </span>
  );
}

/**
 * Fuehrt eine Server-Aktion aus und haelt fest, was dabei herauskam. Die
 * Aktion liefert { ok, text? } — mehr braucht die Quittung nicht.
 */
export function useAktion() {
  const [zustand, setZustand] = useState<Zustand>("ruht");
  const [fehler, setFehler] = useState<string | undefined>(undefined);
  const [, starte] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fuehreAus = (aktion: () => Promise<{ ok: boolean; text?: string }>, danach?: (ok: boolean) => void) => {
    if (timer.current) clearTimeout(timer.current);
    setZustand("laeuft");
    setFehler(undefined);
    starte(async () => {
      try {
        const r = await aktion();
        if (r.ok) {
          setZustand("fertig");
          timer.current = setTimeout(() => setZustand("ruht"), 2200);
        } else {
          setZustand("fehler");
          setFehler(r.text);
        }
        danach?.(r.ok);
      } catch {
        setZustand("fehler");
        setFehler("nicht gespeichert — Verbindung?");
        danach?.(false);
      }
    });
  };
  return { zustand, fehler, fuehreAus };
}

/** Eine Auswahl aus Kacheln (eine Antwort). */
export function Kacheln({
  label,
  optionen,
  wert,
  onWahl,
  spalten = 2,
  quittung,
  hinweis,
}: {
  label?: string;
  optionen: Option[];
  wert: string | null;
  onWahl: (id: string) => void;
  spalten?: 1 | 2 | 3;
  quittung?: ReactNode;
  hinweis?: ReactNode;
}) {
  return (
    <div>
      {label || quittung ? (
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-[12.5px] text-muted">{label}</span>
          {quittung}
        </div>
      ) : null}
      <div
        className={[
          "grid gap-2",
          spalten === 1 ? "grid-cols-1" : spalten === 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2",
        ].join(" ")}
        role="radiogroup"
        aria-label={label}
      >
        {optionen.map((o) => {
          const aktiv = o.id === wert;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={aktiv}
              onClick={() => onWahl(o.id)}
              className={[
                "rounded-lg border px-3 py-2 text-left text-[13.5px] transition-colors",
                aktiv
                  ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] text-ink"
                  : "border-hairline text-muted hover:border-rule",
              ].join(" ")}
            >
              <span className={aktiv ? "font-medium text-ink" : ""}>{o.name}</span>
              {o.beschreibung ? (
                <span className="mt-0.5 block text-[11.5px] leading-snug text-faint">{o.beschreibung}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      {hinweis ? <p className="mt-2 max-w-[80ch] text-[11.5px] leading-snug text-faint">{hinweis}</p> : null}
    </div>
  );
}

/** Mehrere Antworten als Pillen. */
export function Pillen({
  label,
  optionen,
  werte,
  onUmschalten,
  quittung,
  hinweis,
}: {
  label?: string;
  optionen: Option[];
  werte: string[];
  onUmschalten: (id: string) => void;
  quittung?: ReactNode;
  hinweis?: ReactNode;
}) {
  return (
    <div>
      {label || quittung ? (
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-[12.5px] text-muted">{label}</span>
          {quittung}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {optionen.map((o) => {
          const aktiv = werte.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={aktiv}
              onClick={() => onUmschalten(o.id)}
              className={[
                "rounded-full border px-3 py-1 text-[13px] transition-colors",
                aktiv
                  ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] font-medium text-ink"
                  : "border-hairline text-muted hover:border-rule",
              ].join(" ")}
            >
              {o.name}
            </button>
          );
        })}
      </div>
      {hinweis ? <p className="mt-2 text-[11.5px] leading-snug text-faint">{hinweis}</p> : null}
    </div>
  );
}

/** Kleiner Hinweis auf eine Vorbelegung aus Geraetedaten — nie eine stille Vorauswahl. */
export function Vorbelegung({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-hairline px-3 py-2 text-[12.5px] leading-snug text-muted">
      <span className="font-medium text-ink">Laut deinen Daten:</span> {children}
    </p>
  );
}
