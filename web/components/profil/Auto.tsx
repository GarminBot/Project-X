"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { patchProfil, type ProfilFeld } from "@/lib/actions";

/**
 * Die Eingabe-Bausteine von /profil — jede Änderung speichert von selbst.
 *
 * ── WARUM ES KEINEN "SPEICHERN"-KNOPF MEHR GIBT ────────────────────────────
 *
 * Ein Knopf ist eine Zusage, die der Athlet einlösen muss: er ändert etwas,
 * geht weg, und die Änderung war nie da. Auf einer Seite mit einem Dutzend
 * Einstellungen ist das der wahrscheinlichste Fehler überhaupt.
 *
 * ── UND WARUM DER ZUSTAND TROTZDEM SICHTBAR IST ────────────────────────────
 *
 * Automatisches Speichern ist NUR dann besser als ein Knopf, wenn ein
 * Fehlschlag genauso deutlich ist wie ein Erfolg. Sonst tauscht man einen
 * sichtbaren Fehler ("ich habe vergessen zu speichern") gegen einen
 * unsichtbaren ("ich dachte, es sei gespeichert") — und der ist schlimmer.
 * Deshalb hat jedes Feld eine Rückmeldung, und ein Fehler bleibt stehen,
 * bis er behoben ist.
 */

type Zustand = "ruht" | "laeuft" | "fertig" | "fehler";

function Status({ zustand, text }: { zustand: Zustand; text?: string }) {
  if (zustand === "ruht") return null;
  return (
    <span
      className={[
        "text-[11.5px]",
        zustand === "fehler" ? "text-rose-600 dark:text-rose-400" : "text-faint",
      ].join(" ")}
      role={zustand === "fehler" ? "alert" : "status"}
    >
      {zustand === "laeuft" ? "speichert…" : zustand === "fertig" ? "gespeichert" : (text ?? "nicht gespeichert")}
    </span>
  );
}

/** Ruft die Server-Aktion und hält fest, was dabei herauskam. */
function useSpeichern(feld: ProfilFeld) {
  const [zustand, setZustand] = useState<Zustand>("ruht");
  const [fehler, setFehler] = useState<string | undefined>(undefined);
  // `laeuft`: noch ein Speichern unterwegs (alle Transitionen dieses Felds zusammen).
  const [laeuft, starte] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const speichere = (wert: string | string[]) => {
    if (timer.current) clearTimeout(timer.current);
    setZustand("laeuft");
    setFehler(undefined);
    starte(async () => {
      try {
        const r = await patchProfil(feld, wert);
        if (r.ok) {
          setZustand("fertig");
          // Die Bestätigung verschwindet wieder — sie ist eine Quittung, kein
          // Dauerzustand. Ein Fehler bleibt dagegen stehen.
          timer.current = setTimeout(() => setZustand("ruht"), 2200);
        } else {
          setZustand("fehler");
          setFehler(r.text);
        }
      } catch {
        setZustand("fehler");
        setFehler("nicht gespeichert — Verbindung?");
      }
    });
  };

  return { zustand, fehler, speichere, laeuft };
}

const FELD_KLASSE =
  "feld";

/**
 * Ein Textfeld, das beim Verlassen speichert — und nur dann, wenn sich
 * wirklich etwas geändert hat. Bei jedem Tastendruck zu speichern hiesse ein
 * Dutzend Schreibvorgänge pro Satz, und beim Anweisungsfeld je einen
 * Plan-Neuaufbau.
 */
export function AutoText({
  feld,
  label,
  wert,
  platzhalter,
  hinweis,
  zeilen,
  typ = "text",
  liste,
  optionen,
}: {
  feld: ProfilFeld;
  label: string;
  wert: string;
  platzhalter?: string;
  hinweis?: ReactNode;
  /** Ab 2 wird daraus ein mehrzeiliges Feld. */
  zeilen?: number;
  /** "date" liefert JJJJ-MM-TT — so, wie die Server-Aktion es prueft. */
  typ?: "text" | "number" | "date";
  liste?: string;
  optionen?: string[];
}) {
  const { zustand, fehler, speichere } = useSpeichern(feld);
  const [text, setText] = useState(wert);
  const gespeichert = useRef(wert);

  const beimVerlassen = () => {
    if (text.trim() === gespeichert.current.trim()) return;
    gespeichert.current = text;
    speichere(text);
  };

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor={`f-${feld}`} className="text-[12.5px] text-muted">
          {label}
        </label>
        <Status zustand={zustand} text={fehler} />
      </div>
      {zeilen && zeilen > 1 ? (
        <textarea
          id={`f-${feld}`}
          rows={zeilen}
          value={text}
          placeholder={platzhalter}
          onChange={(e) => setText(e.target.value)}
          onBlur={beimVerlassen}
          className={`${FELD_KLASSE} leading-snug`}
        />
      ) : (
        <>
          <input
            id={`f-${feld}`}
            type={typ}
            inputMode={typ === "number" ? "decimal" : undefined}
            step={typ === "number" ? 0.5 : undefined}
            min={typ === "number" ? 0 : undefined}
            value={text}
            placeholder={platzhalter}
            list={liste}
            onChange={(e) => setText(e.target.value)}
            onBlur={beimVerlassen}
            // Enter speichert sofort, statt ein Formular abzuschicken, das es
            // hier gar nicht mehr gibt.
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            className={FELD_KLASSE}
          />
          {liste && optionen ? (
            <datalist id={liste}>
              {optionen.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          ) : null}
        </>
      )}
      {hinweis ? <p className="mt-1 text-[11.5px] leading-snug text-faint">{hinweis}</p> : null}
    </div>
  );
}

export type WahlOption = { id: string; name: string; beschreibung?: string };

/**
 * Eine Auswahl aus mehreren — speichert sofort beim Antippen. Hier gibt es
 * nichts zu tippen und damit auch keinen Grund zu warten.
 */
export function AutoWahl({
  feld,
  label,
  optionen,
  wert,
  hinweis,
  spalten = 2,
}: {
  feld: ProfilFeld;
  label: string;
  optionen: WahlOption[];
  wert: string;
  hinweis?: ReactNode;
  spalten?: 1 | 2 | 3;
}) {
  const { zustand, fehler, speichere, laeuft } = useSpeichern(feld);
  const [gewaehlt, setGewaehlt] = useState(wert);
  // Aendert sich der Stand auf dem Server (ein Tausch, das Werkzeug des Coachs), gilt er —
  // siehe AutoMehrfach. Waehrend des Speicherns zeigt die Wahl, was angetippt wurde.
  const [gesehen, setGesehen] = useState(wert);
  if (gesehen !== wert && !laeuft) {
    setGesehen(wert);
    setGewaehlt(wert);
  }

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-[12.5px] text-muted">{label}</span>
        <Status zustand={zustand} text={fehler} />
      </div>
      <div
        className={[
          "grid gap-2",
          spalten === 1 ? "grid-cols-1" : spalten === 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2",
        ].join(" ")}
      >
        {optionen.map((o) => {
          const aktiv = o.id === gewaehlt;
          return (
            <label
              key={o.id}
              className={[
                "cursor-pointer rounded-[10px] border px-3 py-2 text-[13.5px] transition-colors",
                aktiv
                  ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] text-ink"
                  : "border-hairline bg-surface text-muted hover:border-rule",
              ].join(" ")}
            >
              <input
                type="radio"
                name={feld}
                value={o.id}
                checked={aktiv}
                onChange={() => {
                  setGewaehlt(o.id);
                  speichere(o.id);
                }}
                className="sr-only"
              />
              <span className={aktiv ? "font-medium text-ink" : ""}>{o.name}</span>
              {o.beschreibung ? (
                <span className="mt-0.5 block text-[11.5px] leading-snug text-faint">{o.beschreibung}</span>
              ) : null}
            </label>
          );
        })}
      </div>
      {hinweis ? <p className="mt-2 max-w-[80ch] text-[11.5px] leading-snug text-faint">{hinweis}</p> : null}
    </div>
  );
}

/** Mehrfachauswahl (die Zweitsportarten) — speichert die ganze Liste. */
export function AutoMehrfach({
  feld,
  label,
  optionen,
  wert,
  hinweis,
}: {
  feld: ProfilFeld;
  label: string;
  optionen: WahlOption[];
  wert: string[];
  hinweis?: ReactNode;
}) {
  const { zustand, fehler, speichere, laeuft } = useSpeichern(feld);
  const [gewaehlt, setGewaehlt] = useState<string[]>(wert);
  // ── DER SERVER GEWINNT, SOBALD ER SICH AENDERT (30.11.2026) ───────────────
  //
  // Der eigene Stand kam nur beim ersten Zeichnen aus `wert`. Wechselte danach die
  // Hauptsportart, nahm der Server sie aus den Zweitsportarten — die Pillen zeigten aber
  // weiter die alte Auswahl: beim Konto 9bb8c1ed stand Laufsport angekreuzt, waehrend das
  // Profil nur noch Radsport kannte, und der Plan wurde ohne Laufen gebaut. Jetzt gilt nach
  // jedem Speichern (revalidatePath) wieder, was gespeichert ist — aber erst, wenn nichts mehr
  // unterwegs ist: der Stand nach dem ersten von zwei schnellen Klicks wuerde sonst den zweiten
  // Haken wegnehmen, und ein dritter Klick in dieser Luecke schriebe ihn ab (Review 30.11.2026).
  const serverStand = wert.join("|");
  const [gesehen, setGesehen] = useState(serverStand);
  if (gesehen !== serverStand && !laeuft) {
    setGesehen(serverStand);
    setGewaehlt(wert);
  }

  const umschalten = (id: string) => {
    const neu = gewaehlt.includes(id) ? gewaehlt.filter((x) => x !== id) : [...gewaehlt, id];
    setGewaehlt(neu);
    speichere(neu);
  };

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-[12.5px] text-muted">{label}</span>
        <Status zustand={zustand} text={fehler} />
      </div>
      <div className="flex flex-wrap gap-2">
        {optionen.map((o) => {
          const aktiv = gewaehlt.includes(o.id);
          return (
            <label
              key={o.id}
              className={[
                "cursor-pointer rounded-full border px-3 py-1 text-[13px] transition-colors",
                aktiv
                  ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] font-medium text-ink"
                  : "border-hairline text-muted hover:border-rule",
              ].join(" ")}
            >
              <input type="checkbox" checked={aktiv} onChange={() => umschalten(o.id)} className="sr-only" />
              {o.name}
            </label>
          );
        })}
      </div>
      {hinweis ? <p className="mt-2 text-[11.5px] leading-snug text-faint">{hinweis}</p> : null}
    </div>
  );
}
