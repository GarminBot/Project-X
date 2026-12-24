"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { updateMorningBriefingAction, updateZyklusEinwilligungAction } from "@/lib/actions";

/**
 * Die zwei Schalter von /profil, die eine eigene Aktion haben — Morgennachricht
 * und Zyklusdaten. Beide speichern beim Umlegen, keiner hat einen Knopf.
 *
 * Sie liegen bewusst NICHT in patchProfil: die Morgennachricht hat zwei Felder,
 * die zusammengehören (an/aus und die Untergrenze), und die Zyklus-Einwilligung
 * ist eine Einwilligung nach Art. 9 DSGVO mit eigener Lösch-Wirkung. Beides in
 * die allgemeine Feld-Aktion zu ziehen hiesse, genau die Trennung aufzugeben,
 * derentwegen es die eigenen Aktionen gibt.
 */

function Quittung({ zustand }: { zustand: "ruht" | "laeuft" | "fertig" | "fehler" }) {
  if (zustand === "ruht") return null;
  return (
    <span
      className={["text-[11.5px]", zustand === "fehler" ? "text-rose-600 dark:text-rose-400" : "text-faint"].join(" ")}
      role={zustand === "fehler" ? "alert" : "status"}
    >
      {zustand === "laeuft" ? "speichert…" : zustand === "fertig" ? "gespeichert" : "nicht gespeichert"}
    </span>
  );
}

function useQuittung() {
  const [zustand, setZustand] = useState<"ruht" | "laeuft" | "fertig" | "fehler">("ruht");
  const [, starte] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fuehreAus = (fn: () => Promise<unknown>) => {
    if (timer.current) clearTimeout(timer.current);
    setZustand("laeuft");
    starte(async () => {
      try {
        await fn();
        setZustand("fertig");
        timer.current = setTimeout(() => setZustand("ruht"), 2200);
      } catch {
        setZustand("fehler");
      }
    });
  };

  return { zustand, fuehreAus };
}

/** Ein Kästchen mit Beschriftung im Klartext-Stil. */
function Kaestchen({
  an,
  onChange,
  children,
}: {
  an: boolean;
  onChange: (an: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-ink">
      <input
        type="checkbox"
        checked={an}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-brand-fill"
      />
      {children}
    </label>
  );
}

export function MorgenSchalter({
  aktiv,
  zeit,
  spaetestens,
  vorgabe,
}: {
  aktiv: boolean;
  zeit: string;
  /** Spätester Zeitpunkt, "" = Vorgabe. Ohne Angabe erscheint das Feld nicht (Einrichtung). */
  spaetestens?: string;
  vorgabe?: string;
}) {
  const { zustand, fuehreAus } = useQuittung();
  const [an, setAn] = useState(aktiv);
  const [uhrzeit, setUhrzeit] = useState(zeit);
  const [bis, setBis] = useState(spaetestens ?? "");

  const sende = (neuAn: boolean, neuZeit: string, neuBis = bis) => {
    const fd = new FormData();
    if (neuAn) fd.set("morningBriefingEnabled", "on");
    // Ein leeres Feld heisst hier "keine Untergrenze" und muss als solches
    // ankommen — die Aktion kennt dafür einen eigenen Weg, weil sich ein
    // <input type="time"> auf dem Handy kaum leeren lässt.
    if (neuZeit) fd.set("morningBriefingTime", neuZeit);
    else fd.set("clearMorningTime", "1");
    if (spaetestens != null) fd.set("morningBriefingLatest", neuBis);
    fuehreAus(() => updateMorningBriefingAction(fd));
  };

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <Kaestchen
        an={an}
        onChange={(v) => {
          setAn(v);
          sende(v, uhrzeit);
        }}
      >
        Morgennachricht schicken
      </Kaestchen>

      <label className="flex items-center gap-2 text-[13px] text-muted">
        frühestens ab
        <input
          type="time"
          value={uhrzeit}
          onChange={(e) => {
            setUhrzeit(e.target.value);
            sende(an, e.target.value);
          }}
          className="feld-klein w-auto"
        />
      </label>

      {uhrzeit ? (
        <button
          type="button"
          onClick={() => {
            setUhrzeit("");
            sende(an, "");
          }}
          className="text-[12.5px] text-muted underline decoration-hairline underline-offset-2 hover:text-ink"
        >
          Uhrzeit löschen
        </button>
      ) : null}

      {spaetestens != null ? (
        <label className="flex items-center gap-2 text-[13px] text-muted">
          spätestens um
          <input
            type="time"
            value={bis || vorgabe || ""}
            onChange={(e) => {
              setBis(e.target.value);
              sende(an, uhrzeit, e.target.value);
            }}
            className="feld-klein w-auto"
          />
        </label>
      ) : null}

      <Quittung zustand={zustand} />

      {spaetestens != null ? (
        <p className="w-full text-[12.5px] text-muted">
          Die Nachricht wartet auf deine Nacht. Ist sie bis zu dieser Zeit nicht übertragen, kommt der Bericht ohne Schlafwerte, und
          dein Coach reicht sie nach.
        </p>
      ) : null}
    </div>
  );
}

export function ZyklusSchalter({ erteiltAm }: { erteiltAm: Date | string | null }) {
  const { zustand, fuehreAus } = useQuittung();
  const [an, setAn] = useState(Boolean(erteiltAm));

  const umlegen = (v: boolean) => {
    // ── DIE EINE STELLE, DIE NACHFRAGT ──────────────────────────────────
    //
    // Sonst speichert auf dieser Seite alles wortlos. Hier nicht: ein
    // Widerruf LÖSCHT die Daten, er blendet sie nicht aus. Für eine
    // Handlung, die sich nicht rückgängig machen lässt, ist ein
    // versehentlicher Klick ein zu teurer Fehler. Das Erteilen bleibt
    // wortlos — dort ist der Klick selbst die ausdrückliche Einwilligung.
    if (!v && !window.confirm("Deine gespeicherten Zyklusdaten werden dabei gelöscht. Fortfahren?")) return;
    setAn(v);
    const fd = new FormData();
    if (v) fd.set("cycleConsent", "on");
    fuehreAus(() => updateZyklusEinwilligungAction(fd));
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Kaestchen an={an} onChange={umlegen}>
        Zyklusdaten einbeziehen
      </Kaestchen>
      {erteiltAm && an ? (
        <span className="text-[11.5px] text-faint">
          erteilt am {new Date(erteiltAm).toLocaleDateString("de-CH")}
        </span>
      ) : null}
      <Quittung zustand={zustand} />
    </div>
  );
}
