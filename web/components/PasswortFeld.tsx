"use client";

// Passwort-Eingabe mit LIVE-Ansicht dessen, was noch fehlt.
//
// ── WARUM DIE PRUEFUNG NICHT HIER STEHT ────────────────────────────────────
// Sie kommt aus lib/passwortRegeln.ts — demselben Modul, das der Server
// benutzt. Eine zweite Fassung im Browser waere die Stelle, an der die
// Oberflaeche gruen zeigt und der Server trotzdem ablehnt.
//
// ── DREI EINSATZORTE, EIN BAUSTEIN ─────────────────────────────────────────
//   Registrierung   (components/LoginFormular.tsx)   — gesteuert von aussen
//   Reset einloesen (components/PasswortNeuFormular)  — im Formular, per name=
//   Passwortwechsel (components/KontoPanel.tsx)      — im Formular, per name=
// Deshalb haelt die Komponente ihren Zustand selbst UND meldet ihn nach
// aussen: die zwei Formulare mit Server Action brauchen nichts weiter als das
// name-Attribut, das Login-Formular schickt den Wert als JSON.

import { useId, useState } from "react";
import { pruefePasswort, type PasswortPunkt } from "@/lib/passwortRegeln";

const eingabeStandard =
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 pr-11 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none disabled:opacity-60";

function Auge({ offen }: { offen: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M1.6 10S4.7 4.6 10 4.6 18.4 10 18.4 10 15.3 15.4 10 15.4 1.6 10 1.6 10Z" />
      <circle cx="10" cy="10" r="2.6" />
      {!offen && <path d="M3.5 3.5 16.5 16.5" />}
    </svg>
  );
}

function Zeile({ punkt, beruehrt }: { punkt: PasswortPunkt; beruehrt: boolean }) {
  // Vor der ersten Eingabe ist alles grau — auch das Symbol (siehe unten):
  // ein Formular, das rot leuchtet, bevor jemand getippt hat, liest sich wie
  // ein Vorwurf.
  const farbe = !beruehrt
    ? "text-faint"
    : punkt.erfuellt
      ? "text-emerald-600 dark:text-emerald-400"
      : punkt.pflicht
        ? "text-rose-600 dark:text-rose-400"
        : // Eine offene EMPFEHLUNG ist nicht rot — sie blockiert nichts, und
          // rot hiesse hier "geht nicht", was schlicht nicht stimmt.
          "text-faint";
  // Vor der ersten Eingabe steht ueberall ein Punkt. Ein Haken beim LEEREN
  // Feld ("erfuellt: kein Allerwelts-Passwort") ist schlicht keine Aussage —
  // die Punkte, die ein leeres Passwort formal erfuellt, haetten sonst schon
  // gruen dagestanden, bevor jemand tippt.
  const symbol = !beruehrt ? "·" : punkt.erfuellt ? "✓" : punkt.pflicht ? "✕" : "·";
  const vorlesen = !beruehrt ? "" : punkt.erfuellt ? "erfüllt: " : punkt.pflicht ? "fehlt noch: " : "offen: ";
  return (
    <li className={`flex gap-1.5 leading-snug ${farbe}`}>
      <span aria-hidden="true" className="w-[0.9em] shrink-0">
        {symbol}
      </span>
      <span>
        {vorlesen && <span className="sr-only">{vorlesen}</span>}
        {punkt.text}
      </span>
    </li>
  );
}

export default function PasswortFeld({
  name,
  label = "Passwort",
  wert,
  beiAenderung,
  email,
  athletName,
  autoFocus,
  disabled,
  klasse,
  /** Zusatzzeile unter der Liste — z.B. dort, wo der Kontext fehlt. */
  fussnote,
  ohnePunkte,
}: {
  name: string;
  label?: string;
  /** Nur setzen, wenn der Wert von aussen gehalten wird (Login-Formular). */
  wert?: string;
  beiAenderung?: (wert: string) => void;
  /** Fuer den Persoenlich-Punkt. Fehlt er, entfaellt die Pruefung im Browser. */
  email?: string | null;
  athletName?: string | null;
  autoFocus?: boolean;
  disabled?: boolean;
  klasse?: string;
  fussnote?: string;
  /**
   * Punkte, die diese Seite nicht beurteilen KANN.
   *
   * Ohne Kontext meldet `pruefePasswort` den Persoenlich-Punkt als erfuellt —
   * er stuende dort also dauerhaft auf gruen, obwohl der Server ihn sehr wohl
   * prueft. Eine Ansicht, die gruen zeigt und danach abgelehnt wird, ist
   * schlimmer als eine, die den Punkt weglaesst und ihn in der Fussnote
   * ankuendigt.
   */
  ohnePunkte?: PasswortPunkt["id"][];
}) {
  const [eigen, setEigen] = useState("");
  const [beruehrt, setBeruehrt] = useState(false);
  const [sichtbar, setSichtbar] = useState(false);
  const feldId = useId();
  const listeId = useId();

  const aktuell = wert ?? eigen;
  const pruefung = pruefePasswort(aktuell, { email, name: athletName });

  return (
    <div>
      <label htmlFor={feldId} className="mb-1 block text-[12.5px] text-muted">
        {label}
      </label>
      {/* Der Knopf steht bewusst NEBEN dem Feld und nicht im <label>:
          ein interaktives Element im Label wuerde bei jedem Klick zusaetzlich
          den Fokus ins Eingabefeld werfen. */}
      <div className="relative">
        <input
          id={feldId}
          name={name}
          value={aktuell}
          onChange={(e) => {
            const v = e.target.value;
            setEigen(v);
            setBeruehrt(true);
            beiAenderung?.(v);
          }}
          onBlur={() => aktuell.length > 0 && setBeruehrt(true)}
          type={sichtbar ? "text" : "password"}
          autoComplete="new-password"
          required
          autoFocus={autoFocus}
          disabled={disabled}
          aria-describedby={listeId}
          className={klasse ?? eingabeStandard}
        />
        {/* Auf dem Handy tippt niemand zuverlaessig ein 14-Zeichen-Passwort
            blind — ohne diesen Knopf bleibt ein Tippfehler unsichtbar, und
            genau der laesst die Registrierung "grundlos" scheitern. */}
        <button
          type="button"
          onClick={() => setSichtbar((s) => !s)}
          aria-label={sichtbar ? "Passwort verbergen" : "Passwort anzeigen"}
          aria-pressed={sichtbar}
          className="absolute right-0 top-0 flex h-full w-10 items-center justify-center text-faint transition-colors hover:text-ink"
        >
          <Auge offen={sichtbar} />
        </button>
      </div>

      <ul id={listeId} aria-live="polite" className="mt-2 space-y-0.5 text-[12px]">
        {pruefung.punkte.filter((p) => !ohnePunkte?.includes(p.id)).map((p) => (
          <Zeile key={p.id} punkt={p} beruehrt={beruehrt} />
        ))}
      </ul>
      {fussnote && <p className="mt-1.5 text-[12px] leading-snug text-faint">{fussnote}</p>}
    </div>
  );
}
