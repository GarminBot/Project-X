"use client";

import { useSyncExternalStore } from "react";

/**
 * Hell, dunkel oder wie das System.
 *
 * DREI ZUSTAENDE, NICHT ZWEI. "System" ist der Ausgangszustand — ohne ihn
 * kaeme man nach dem ersten Klick nie wieder dorthin zurueck, und ein Geraet,
 * das abends automatisch dunkel schaltet, waere dauerhaft festgenagelt.
 *
 * WIE ES OHNE AUFBLITZEN GEHT: das Attribut wird von einem winzigen Skript im
 * <head> gesetzt, bevor der erste Pixel faellt (siehe app/layout.tsx). Diese
 * Komponente liest danach nur noch, was dort schon steht — sie rendert beim
 * ersten Durchgang bewusst NICHTS Zustandsabhaengiges, weil der Server die
 * Wahl des Besuchers nicht kennen kann und jede Annahme ein Hydrations-
 * Konflikt waere.
 */
type Wahl = "system" | "light" | "dark";

const SPEICHER = "theme";

function lies(): Wahl {
  try {
    const v = localStorage.getItem(SPEICHER);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    // Privater Modus, gesperrte Seitendaten: dann gilt eben die Systemwahl.
    return "system";
  }
}

/**
 * Der Zustand liegt AUSSERHALB von React — im localStorage und am
 * html-Element. useSyncExternalStore ist genau dafuer da: kein setState im
 * Effect (das loest eine Render-Kaskade aus), und der Server liefert einen
 * eigenen, ehrlichen Wert, weil er die Wahl des Besuchers nicht kennen kann.
 */
// Exportiert, weil components/PwaStart.tsx darauf hoert: nach einem Wechsel
// muss die theme-color (Fensterrahmen der installierten App) nachziehen.
export const THEME_EREIGNIS = "theme-gewechselt";
const EREIGNIS = THEME_EREIGNIS;

function abonniere(melde: () => void) {
  // storage feuert nur in ANDEREN Tabs — deshalb zusaetzlich ein eigenes
  // Ereignis fuer diesen hier.
  const ab = () => melde();
  window.addEventListener("storage", ab);
  window.addEventListener(EREIGNIS, ab);
  return () => {
    window.removeEventListener("storage", ab);
    window.removeEventListener(EREIGNIS, ab);
  };
}

function anwenden(w: Wahl) {
  const el = document.documentElement;
  if (w === "system") el.removeAttribute("data-theme");
  else el.setAttribute("data-theme", w);
  try {
    if (w === "system") localStorage.removeItem(SPEICHER);
    else localStorage.setItem(SPEICHER, w);
  } catch {
    /* siehe oben — die Wahl gilt dann nur fuer diese Sitzung */
  }
  window.dispatchEvent(new Event(EREIGNIS));
}

export default function ThemeSchalter({ voll = false }: { voll?: boolean }) {
  // Der Server kennt die Wahl nicht — er liefert "system", und der erste
  // Client-Durchgang korrigiert das. Deshalb ist "system" hier kein geratener
  // Wert, sondern der ehrliche Ausgangszustand.
  const wahl = useSyncExternalStore(abonniere, lies, () => "system" as Wahl);

  function setze(w: Wahl) {
    anwenden(w);
  }

  if (voll) {
    // Auf /profil unter «Darstellung» die vollstaendige Wahl, inklusive
    // Rueckweg zur Systemvorgabe — in derselben Form wie die anderen Wahlen
    // dort (AutoWahl, components/profil/Auto.tsx): Toenung und Tinte fuer die
    // gewaehlte, Signalrot bleibt der Hauptaktion. Bis zum 02.12.2026 stand
    // sie im Menue der Kopfzeile, das es nicht mehr gibt (components/Nav.tsx).
    return (
      <div className="grid max-w-md grid-cols-3 gap-2" role="radiogroup" aria-label="Farbschema">
        {(
          [
            ["system", "System"],
            ["light", "Hell"],
            ["dark", "Dunkel"],
          ] as const
        ).map(([w, label]) => (
          <button
            key={w}
            type="button"
            role="radio"
            aria-checked={wahl === w}
            onClick={() => setze(w)}
            className={`rounded-[10px] border px-3 py-2 text-[13.5px] transition-colors ${
              wahl === w
                ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] font-medium text-ink"
                : "border-hairline bg-surface text-muted hover:border-rule"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    );
  }

  // In der Kopfzeile die schnelle Geste: ein Knopf, hell gegen dunkel.
  // Solange die Wahl noch nicht gelesen ist, steht hier ein neutrales Symbol
  // statt einer geratenen Beschriftung.
  const dunkelAktiv = wahl === "dark";
  return (
    <button
      type="button"
      onClick={() => setze(dunkelAktiv ? "light" : "dark")}
      aria-label={dunkelAktiv ? "Auf helle Darstellung wechseln" : "Auf dunkle Darstellung wechseln"}
      title={
        wahl === "system"
          ? "Folgt gerade deinem System — klicken für dunkel"
          : dunkelAktiv
            ? "Dunkel — klicken für hell"
            : "Hell — klicken für dunkel"
      }
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted transition-transform duration-150 ease-out hover:bg-surface-2 hover:text-ink active:scale-[0.94]"
    >
      {dunkelAktiv ? <IconSonne /> : <IconMond />}
    </button>
  );
}

function IconMond() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
    </svg>
  );
}

function IconSonne() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
    </svg>
  );
}
