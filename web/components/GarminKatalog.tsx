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
  eingebunden: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  teilweise: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  offen: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  verzichtet: "bg-zinc-500/10 text-zinc-500 dark:text-zinc-500",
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
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(["alle", "offen", "teilweise", "eingebunden", "verzichtet", "mutierend"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 ${
              filter === f ? "bg-brand text-white" : "bg-surface-2 text-zinc-600 dark:text-zinc-400"
            }`}
          >
            {f === "alle" ? `alle (${katalog.length})` : `${STATUS_TEXT[f]} (${zaehle(f)})`}
          </button>
        ))}
        <input
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
          placeholder="suchen…"
          className="ml-auto rounded-lg border border-surface-border bg-surface px-3 py-1"
        />
        <label className="flex items-center gap-2 text-zinc-500">
          Datum
          <input
            type="date"
            value={datum}
            onChange={(e) => setDatum(e.target.value)}
            className="rounded-lg border border-surface-border bg-surface px-2 py-1"
          />
        </label>
      </div>

      <p className="text-xs text-zinc-500">
        Jeder Abruf geht live an Garmins inoffizielle Schnittstelle. Deshalb nur einzeln und sparsam — zu viele
        Anfragen kurz hintereinander können das Konto vorübergehend sperren. Leeres Datum heisst heute.
      </p>

      {kategorien.map((kat) => (
        <details key={kat} className="rounded-xl border border-surface-border bg-surface-2/40">
          <summary className="cursor-pointer px-4 py-2 text-sm font-medium">
            {kat}{" "}
            <span className="text-xs font-normal text-zinc-500">({sichtbar.filter((e) => e.kategorie === kat).length})</span>
          </summary>
          <div className="space-y-1 px-2 pb-2">
            {sichtbar
              .filter((e) => e.kategorie === kat)
              .map((e) => (
                <details key={e.id} className="rounded-lg bg-surface px-3 py-2">
                  <summary className="flex cursor-pointer items-center gap-2 text-sm">
                    <Abzeichen status={e.status} />
                    <span className="truncate">{e.titel}</span>
                    <code className="ml-auto shrink-0 text-[11px] text-zinc-400">{e.id}</code>
                  </summary>

                  <div className="mt-2 space-y-2 text-sm">
                    <p>{e.bedeutung}</p>

                    {e.verwendetIn && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400">
                        Verwendet in: <code>{e.verwendetIn}</code>
                      </p>
                    )}
                    {e.luecke && <p className="text-xs text-amber-700 dark:text-amber-400">Lücke: {e.luecke}</p>}

                    <p className="text-xs text-zinc-500">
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
                          className="rounded-lg bg-surface-2 px-3 py-1 text-xs disabled:opacity-50"
                        >
                          {laeuft && ergebnis.id === e.id ? "läuft…" : "Jetzt bei Garmin abrufen"}
                        </button>
                      </form>
                    )}

                    {ergebnis.id === e.id && ergebnis.text && (
                      <div className="space-y-1">
                        {ergebnis.pfad && <p className="text-[11px] text-zinc-500">Aufgerufen: {ergebnis.pfad}</p>}
                        <pre
                          className={`max-h-96 overflow-auto rounded-lg p-3 text-[11px] leading-relaxed ${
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

      {sichtbar.length === 0 && <p className="text-sm text-zinc-500">Keine Abfrage passt zu Filter und Suche.</p>}
    </div>
  );
}
