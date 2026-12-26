"use client";

// Die Bausteine der Einrichtungs-Schritte: eine Auswahl aus Kacheln oder
// Pillen, ein Textfeld, eine Quittung. Alles gesteuert von aussen (der Schritt
// haelt den Zustand, weil er daran entscheidet, ob "Weiter" freigegeben ist)
// — anders als die Auto-Bausteine von /profil, die ihren Wert selbst
// speichern.
//
// Dieselbe Regel wie dort: eine Rueckmeldung nach jedem Speichern, und ein
// Fehler bleibt stehen, bis er behoben ist.

import { createContext, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import GarminNennung from "@/components/GarminNennung";
import { feldSpeicher, sichereAlle, type SpeicherErgebnis, type SpeicherStand } from "@/lib/feldSpeicher";

export type Option = { id: string; name: string; beschreibung?: string };

// ── Nichts geht beim Weitergehen verloren ──────────────────────────────────
//
// Jedes Feld eines Schritts meldet sich beim Rahmen an (useFeld), und die
// Navigation sichert alle, BEVOR sie weitergeht — am Handy loest der Tipp auf
// "Weiter" kein onBlur zuverlaessig aus (lib/feldSpeicher.ts). Ohne Rahmen
// (/ernaehrung) speichert ein Feld trotzdem von selbst, nur fragt dort niemand
// vor dem Weitergehen nach.

type Rahmen = {
  registriere: (sichere: () => Promise<SpeicherErgebnis>) => () => void;
  sichereAlle: () => Promise<SpeicherErgebnis>;
};

const SicherungsKontext = createContext<Rahmen | null>(null);

export function SicherungsRahmen({ children }: { children: ReactNode }) {
  const felder = useRef(new Set<() => Promise<SpeicherErgebnis>>());
  const rahmen = useMemo<Rahmen>(
    () => ({
      registriere: (sichere) => {
        felder.current.add(sichere);
        return () => {
          felder.current.delete(sichere);
        };
      },
      sichereAlle: () => sichereAlle([...felder.current]),
    }),
    [],
  );
  return <SicherungsKontext.Provider value={rahmen}>{children}</SicherungsKontext.Provider>;
}

export function useSicherung(): Rahmen | null {
  return useContext(SicherungsKontext);
}

/**
 * Ein Feld, das von selbst speichert: Text nach einer kurzen Pause
 * (`verzoegerungMs`, Vorgabe 600), eine Wahl sofort (`verzoegerungMs: 0`).
 * `offen` ist wahr, solange das, was dasteht, nicht gespeichert ist — daran
 * haengt eine Wahl, die "Weiter" sperren muss.
 */
export function useFeld<T>(
  anfang: T,
  speichere: (wert: T) => Promise<SpeicherErgebnis>,
  opts: { verzoegerungMs?: number | null; gleich?: (a: T, b: T) => boolean; feldId?: string } = {},
) {
  const [wert, setWert] = useState<T>(anfang);
  const [stand, setStand] = useState<SpeicherStand>({ zustand: "ruht", offen: false });
  const [speicher] = useState(() => {
    let ruhe: ReturnType<typeof setTimeout> | null = null;
    return feldSpeicher<T>({
      gespeichert: anfang,
      speichere,
      gleich: opts.gleich,
      verzoegerungMs: opts.verzoegerungMs,
      melde: (s) => {
        if (ruhe) clearTimeout(ruhe);
        setStand(s);
        if (s.zustand === "fertig") ruhe = setTimeout(() => setStand((x) => ({ ...x, zustand: "ruht" })), 2200);
      },
    });
  });
  useEffect(() => {
    speicher.setzeSpeichere(speichere);
  }, [speicher, speichere]);
  // ── RUECKVERSICHERUNG AM FELD (Browser-Pruefung 01.12.2026) ──────────────
  // In WebKit kam beim Datumsfeld kein change-Ereignis an: der Zustand blieb
  // leer, und das Sichern vor "Weiter" fand nichts zu speichern. Ein Textfeld
  // nennt deshalb seine id (`feldId`), und vor jedem Sichern wird der Wert
  // direkt aus dem Feld gelesen, wenn er vom Zustand abweicht. Ueber die id
  // statt einen Ref: gelesen wird nur im Ereignis, nie beim Rendern.
  const ausDemFeld = (mitZustand: boolean) => {
    if (!opts.feldId || typeof document === "undefined") return;
    const el = document.getElementById(opts.feldId);
    const jetzt = speicher.wert();
    if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && typeof jetzt === "string" && el.value !== jetzt) {
      if (mitZustand) setWert(el.value as T);
      speicher.setze(el.value as T);
    }
  };
  const rahmen = useSicherung();
  useEffect(() => {
    const ab = rahmen?.registriere(() => {
      ausDemFeld(false);
      return speicher.sichere();
    });
    return () => {
      ab?.();
      // Weg ohne "Weiter" ("Zurück", anderer Schritt): was noch wartet, geht
      // trotzdem ab, statt mit dem Timer zu verfallen.
      if (speicher.offen()) void speicher.sichere();
    };
    // ausDemFeld liest nur opts.feldId und den Speicher — beide aendern sich nicht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rahmen, speicher]);
  return {
    wert,
    setze: (v: T) => {
      setWert(v);
      speicher.setze(v);
    },
    sichere: () => {
      ausDemFeld(true);
      return speicher.sichere();
    },
    /** Der neuste Wert, auch vor dem naechsten Rendern (zwei schnelle Tipps). */
    jetzt: () => speicher.wert(),
    zustand: stand.zustand,
    fehler: stand.fehler,
    offen: stand.offen,
  };
}

export { wahlBlockiert } from "@/lib/einrichtenWeiter";

/** Quittung einer Wahl, mit "Nochmal versuchen", wenn sie gescheitert ist. */
export function WahlQuittung({ feld }: { feld: { zustand: Zustand; fehler?: string; offen: boolean; sichere: () => Promise<SpeicherErgebnis> } }) {
  return (
    <span className="inline-flex items-baseline gap-2">
      <Quittung zustand={feld.zustand} text={feld.fehler} />
      {feld.zustand === "fehler" && feld.offen ? (
        <button type="button" onClick={() => void feld.sichere()} className="text-[11.5px] text-ink underline decoration-hairline underline-offset-2">
          Nochmal versuchen
        </button>
      ) : null}
    </span>
  );
}

export type Zustand = "ruht" | "laeuft" | "fertig" | "fehler";

export const FELD =
  "feld";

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
                "rounded-[10px] border px-3 py-2 text-left text-[13.5px] transition-colors",
                aktiv
                  ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] text-ink"
                  : "border-hairline bg-surface text-muted hover:border-rule",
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

/** Eine Antwort als kleine Pillen, fuer Zeilen, in denen Kacheln zu gross waeren. */
export function PillenWahl({ label, optionen, wert, onWahl }: { label: string; optionen: Option[]; wert: string | null; onWahl: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={label}>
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
              "rounded-full border px-2.5 py-1 text-[12.5px] transition-colors",
              aktiv ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] font-medium text-ink" : "border-hairline text-muted hover:border-rule",
            ].join(" ")}
          >
            {o.name}
          </button>
        );
      })}
    </div>
  );
}

/** Kleiner Hinweis auf eine Vorbelegung aus Geraetedaten — nie eine stille Vorauswahl. Kommen sie von Garmin, steht es dabei. */
export function Vorbelegung({ nennung, children }: { nennung: string | null; children: ReactNode }) {
  return (
    <div className="rounded-[10px] border border-dashed border-hairline px-3 py-2 text-[12.5px] leading-snug text-muted">
      <p>
        <span className="font-medium text-ink">Laut deinen Daten:</span> {children}
      </p>
      <GarminNennung text={nennung} className="mt-1" />
    </div>
  );
}
