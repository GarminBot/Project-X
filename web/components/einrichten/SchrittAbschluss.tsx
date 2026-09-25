"use client";

// Schritt 10 — "Das habe ich verstanden" und "Los geht's" (E2).
//
// Jede Angabe in einer Zeile mit dem Weg zurueck zu ihrem Schritt; darunter
// die Gedaechtnis-Eintraege aus Schritt 8 und 9, einzeln loeschbar. Der Knopf
// setzt das Flag, stoesst die Planung an und laesst den Coach seine erste
// Nachricht schreiben — das dauert ein paar Sekunden, und der Knopf sagt es.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { loescheEintrag, schliesseEinrichtungAb } from "@/lib/einrichtenActions";
import type { SchrittId } from "@/lib/einrichten";
import { KNOPF_PRIMAER } from "./Navigation";

export type Zeile = { schritt: SchrittId; label: string; wert: string };
export type Eintrag = { id: string; text: string; art: "gemerkt" | "dokument" };

export default function SchrittAbschluss({
  zeilen,
  eintraege,
  coachName,
}: {
  zeilen: Zeile[];
  eintraege: Eintrag[];
  coachName: string;
}) {
  const router = useRouter();
  const [laeuft, starte] = useTransition();
  const [fehler, setFehler] = useState<string | null>(null);
  const [liste, setListe] = useState<Eintrag[]>(eintraege);

  function los() {
    setFehler(null);
    starte(async () => {
      try {
        const r = await schliesseEinrichtungAb();
        if (!r.ok) {
          setFehler(r.text ?? "Das hat nicht geklappt.");
          return;
        }
        router.push("/");
      } catch {
        setFehler("Das hat nicht geklappt. Bitte nochmal.");
      }
    });
  }

  const gemerkt = liste.filter((e) => e.art === "gemerkt");
  const dokumente = liste.filter((e) => e.art === "dokument");

  return (
    <div className="space-y-6">
      <dl className="divide-y divide-hairline rounded-2xl bg-surface border border-hairline">
        {zeilen.map((z) => (
          <div key={z.schritt + z.label} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2.5">
            <dt className="w-32 shrink-0 text-[12.5px] text-muted">{z.label}</dt>
            <dd className="min-w-0 flex-1 text-[13.5px] text-ink">{z.wert}</dd>
            <Link href={`/einrichten?schritt=${z.schritt}`} className="text-[12px] text-faint underline decoration-hairline underline-offset-2 hover:text-ink">
              ändern
            </Link>
          </div>
        ))}
      </dl>

      {gemerkt.length > 0 || dokumente.length > 0 ? (
        <div>
          <p className="mb-1.5 text-[12.5px] text-muted">Das hat sich {coachName} gemerkt</p>
          <ul className="divide-y divide-hairline rounded-2xl bg-surface border border-hairline px-4">
            {[...gemerkt, ...dokumente].map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-3 py-2 text-[13.5px]">
                <span className="text-ink">
                  {e.art === "dokument" ? "📄 " : ""}
                  {e.text}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    loescheEintrag(e.id).then((r) => {
                      if (r.ok) setListe((l) => l.filter((x) => x.id !== e.id));
                    })
                  }
                  className="shrink-0 text-[12px] text-faint hover:text-ink"
                >
                  entfernen
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11.5px] leading-snug text-faint">
            Alles davon findest du später auf deinem Profil unter Gedächtnis — dort kannst du ergänzen und löschen.
          </p>
        </div>
      ) : (
        <p className="text-[12.5px] text-faint">Keine zusätzlichen Einträge — das ist in Ordnung. Alles Weitere erzählst du deinem Coach im Gespräch.</p>
      )}

      <div className="mt-8 border-t border-hairline pt-4">
        <p className="max-w-[70ch] text-[13.5px] leading-snug text-muted">
          Beim Start entsteht dein Trainingsplan aus allem, was hier steht, und {coachName} schreibt dir eine erste Nachricht.
          Dein Gratismonat beginnt jetzt — nicht bei der Registrierung.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <Link href="/einrichten?schritt=plan" className="text-sm text-muted hover:text-foreground">
            ← Zurück
          </Link>
          <button type="button" onClick={los} disabled={laeuft} className={KNOPF_PRIMAER}>
            {laeuft ? `${coachName} schreibt dir gerade…` : "Los geht's"}
          </button>
        </div>
        {fehler ? (
          <p role="alert" className="mt-2 text-right text-[12px] text-rose-600 dark:text-rose-400">
            {fehler}
          </p>
        ) : null}
      </div>
    </div>
  );
}
