"use client";

// Aufklapp-Ansicht aller Garmin-Abfragen, die Garmins inoffizielle
// Schnittstelle kennt — mit Bedeutung, Pfad, und dem Vermerk, ob wir den Wert
// schon nutzen.
//
// WOZU: Bis jetzt liess sich nicht unterscheiden, ob ein Feld leer ist, weil
// Garmin nichts hat, oder weil wir an der falschen Stelle suchen. Diese Seite
// zeigt beides nebeneinander: was wir erwarten, und was Garmin tatsächlich
// zurückgibt. Bei den offenen Punkten kann man am Rohtext ablesen, was der
// Wert bedeutet, und ihn dann gezielt einbinden.
//
// EIN AUFRUF PRO KLICK, bewusst kein "alle abrufen": Garmins Anti-Bot-System
// hat in diesem Projekt schon nach zwei schnellen Versuchen zugeschlagen.

import { useActionState, useState } from "react";
import { probeGarminAction, type GarminProbeState } from "@/lib/adminActions";
import type { KatalogEintrag, KatalogStatus } from "@/lib/garminCatalog";

const STATUS_TEXT: Record<KatalogStatus, string> = {
  eingebunden: "nutzen wir",
  teilweise: "teilweise",
  offen: "offen",
  // "verzichtet" ist bewusst NICHT dasselbe wie "offen": offen heisst
  // unerledigt, verzichtet heisst entschieden. Ohne diese Unterscheidung sähe
  // Golf neben einem echten Trainingswert aus wie dieselbe Art von Rückstand.
  verzichtet: "bewusst nicht",
  mutierend: "verändert Daten",
};

const STATUS_FARBE: Record<KatalogStatus, string> = {
  eingebunden: "bg-[color:var(--brand-tint)] text-brand",
  teilweise: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  offen: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  verzichtet: "bg-surface-2 text-muted",
  mutierend: "bg-rose-500/10 text-rose-700 dark:text-rose-400",
};

function Abzeichen({ status }: { status: KatalogStatus }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_FARBE[status]}`}>
      {STATUS_TEXT[status]}
    </span>
  );
}

export default function GarminKatalog({ katalog, userId }: { katalog: KatalogEintrag[]; userId: string }) {
  const [ergebnis, abrufen, laeuft] = useActionState<GarminProbeState, FormData>(probeGarminAction, {
    id: null,
    ok: true,
    text: "",
  });
  const [datum, setDatum] = useState("");
  const [filter, setFilter] = useState<KatalogStatus | "alle">("alle");
  const [suche, setSuche] = useState("");

  const sichtbar = katalog.filter((e) => {
    if (filter !== "alle" && e.status !== filter) return false;
    if (!suche.trim()) return true;
    const s = suche.toLowerCase();
    return e.id.toLowerCase().includes(s) || e.titel.toLowerCase().includes(s) || e.bedeutung.toLowerCase().includes(s);
  });

  const kategorien = [...new Set(sichtbar.map((e) => e.kategorie))];
  const zaehle = (s: KatalogStatus) => katalog.filter((e) => e.status === s).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
        {(["alle", "offen", "teilweise", "eingebunden", "verzichtet", "mutierend"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-[12.5px] transition-colors ${
              filter === f ? "bg-brand text-[color:var(--brand-foreground)]" : "border border-hairline text-muted hover:border-rule hover:text-ink"
            }`}
          >
            {f === "alle" ? `alle (${katalog.length})` : `${STATUS_TEXT[f]} (${zaehle(f)})`}
          </button>
        ))}
        <input
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
          placeholder="suchen…"
          className="ml-auto rounded-[6px] border border-hairline bg-transparent px-3 py-1.5 text-[13px] text-ink placeholder:text-faint focus:border-ink focus:outline-none"
        />
        <label className="flex items-center gap-2 text-muted">
          Datum
          <input
            type="date"
            value={datum}
            onChange={(e) => setDatum(e.target.value)}
            className="rounded-[6px] border border-hairline bg-transparent px-3 py-1.5 text-[13px] text-ink placeholder:text-faint focus:border-ink focus:outline-none"
          />
        </label>
      </div>

      <p className="text-[12.5px] text-muted [overflow-wrap:anywhere]">
        Jeder Abruf geht live an Garmins inoffizielle Schnittstelle. Deshalb nur einzeln und sparsam — zu viele
        Anfragen kurz hintereinander können das Konto vorübergehend sperren. Leeres Datum heisst heute.
      </p>

      {kategorien.map((kat) => (
        <details key={kat} className="border-t border-hairline pt-1">
          <summary className="cursor-pointer py-2 text-[13.5px] font-medium text-ink">
            {kat}{" "}
            <span className="text-[12.5px] font-normal text-muted">({sichtbar.filter((e) => e.kategorie === kat).length})</span>
          </summary>
          <div className="space-y-1 pb-2">
            {sichtbar
              .filter((e) => e.kategorie === kat)
              .map((e) => (
                <details key={e.id} className="rounded-[8px] bg-surface-2 px-3 py-2">
                  <summary className="flex cursor-pointer items-center gap-2 text-[13.5px]">
                    <Abzeichen status={e.status} />
                    <span className="truncate">{e.titel}</span>
                    <code className="ml-auto hidden shrink-0 text-[11px] text-faint sm:inline">{e.id}</code>
                  </summary>

                  <div className="mt-2 space-y-2 text-[13.5px]">
                    <p>{e.bedeutung}</p>

                    {e.verwendetIn && (
                      <p className="text-[12.5px] text-brand">
                        Verwendet in: <code>{e.verwendetIn}</code>
                      </p>
                    )}
                    {e.luecke && <p className="text-[12.5px] text-amber-700 dark:text-amber-400">Lücke: {e.luecke}</p>}

                    <p className="text-[12.5px] text-muted [overflow-wrap:anywhere]">
                      {e.pfad ? (
                        <>
                          <code>
                            {e.http} {e.pfad}
                          </code>
                          {e.parameter.length > 0 && <> · Parameter: {e.parameter.join(", ")}</>}
                        </>
                      ) : (
                        "Kein belegter Pfad hinterlegt — von hier nicht aufrufbar."
                      )}
                    </p>

                    {e.status !== "mutierend" && e.pfad && (
                      <form action={abrufen}>
                        <input type="hidden" name="userId" value={userId} />
                        <input type="hidden" name="katalogId" value={e.id} />
                        <input type="hidden" name="datum" value={datum} />
                        <button
                          type="submit"
                          disabled={laeuft}
                          className="inline-flex items-center rounded-full border border-hairline px-3 py-1 text-[12.5px] text-ink transition-colors hover:border-rule disabled:opacity-50"
                        >
                          {laeuft && ergebnis.id === e.id ? "läuft…" : "Jetzt bei Garmin abrufen"}
                        </button>
                      </form>
                    )}

                    {ergebnis.id === e.id && ergebnis.text && (
                      <div className="space-y-1">
                        {ergebnis.pfad && <p className="text-[11.5px] text-muted">Aufgerufen: {ergebnis.pfad}</p>}
                        <pre
                          className={`max-h-96 overflow-auto rounded-[6px] p-3 font-[family-name:var(--font-mono)] text-[11.5px] leading-relaxed ${
                            ergebnis.ok ? "bg-surface-2" : "bg-rose-500/10 text-rose-700 dark:text-rose-400"
                          }`}
                        >
                          {ergebnis.text}
                        </pre>
                      </div>
                    )}
                  </div>
                </details>
              ))}
          </div>
        </details>
      ))}

      {sichtbar.length === 0 && <p className="text-[13.5px] text-muted">Keine Abfrage passt zu Filter und Suche.</p>}
    </div>
  );
}
