"use client";

// Schritt 7 — der Coach: Charakter, Morgengruss, Telegram.
//
// Die drei Karten zeigen dieselbe Situation und DIESELBE Entscheidung in
// drei Tonlagen. Das ist kein Detail: wuerde Kai die Intervalle kuerzen und
// Mila sie stehen lassen, suggerierte die Auswahl, der Charakter aendere das
// Training — und genau das darf er nicht (AUFTRAG-CHARAKTERE, Abschnitt 0).
// Die Beispiele sind feste Texte in lib/coachStil.ts, kein Modellaufruf.

import { useState } from "react";
import { patchProfil, generateLinkCode } from "@/lib/actions";
import { speichereVorlieben } from "@/lib/einrichtenActions";
import { MorgenSchalter } from "@/components/profil/Schalter";
import Navigation from "./Navigation";
import { PillenWahl, useFeld, wahlBlockiert, WahlQuittung, type Option } from "./Bausteine";

export type Charakter = { id: string; name: string; beschreibung: string; beispiele: { lage: string; text: string }[] };

export default function SchrittCoach({
  stil,
  stile,
  morgen,
  vorlieben,
  laengen,
  essen,
  telegram,
}: {
  /** null = noch nicht gewaehlt (die Vorgabe zaehlt nicht als Wahl). */
  stil: string | null;
  stile: Charakter[];
  morgen: { aktiv: boolean; zeit: string };
  /** Laenge, Essen, Trinkmengen: vorgewaehlt, mit «Weiter» bestaetigt (lib/aufnahme.ts). */
  vorlieben: { laenge: string; essen: string; ohneTrinkmengen: boolean };
  laengen: Option[];
  essen: Option[];
  telegram: { verbunden: boolean; konfiguriert: boolean; botUsername?: string; code?: string | null };
}) {
  // Gewaehlt ist erst, was gespeichert ist — sonst ginge es im Funkloch mit
  // der Spaltenvorgabe weiter (wahlBlockiert sperrt "Weiter" bis dahin).
  const q = useFeld<string | null>(stil, (id) => (id ? patchProfil("coachStyle", id) : Promise.resolve({ ok: true })), {
    verzoegerungMs: 0,
  });
  const gewaehlt = q.wert;
  const [wahl, setWahl] = useState(vorlieben);
  const lagen = stile[0]?.beispiele.map((b) => b.lage) ?? [];

  return (
    <div className="space-y-8">
      <div>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <span className="text-[12.5px] text-muted">Wähle deinen Coach</span>
          <WahlQuittung feld={q} />
        </div>
        <div className="grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Charakter">
          {stile.map((s) => {
            const aktiv = s.id === gewaehlt;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={aktiv}
                onClick={() => q.setze(s.id)}
                className={[
                  // flex-col, weil ein <button> seinen Inhalt sonst vertikal zentriert: bei drei
                  // verschieden langen Karten stand "Kai" auf halber Hoehe, "Ruben" oben.
                  "flex flex-col rounded-2xl border px-4 py-4 text-left transition-colors",
                  aktiv ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)]" : "border-hairline bg-surface hover:border-rule",
                ].join(" ")}
              >
                <p className="font-display text-lg font-semibold text-ink">{s.name}</p>
                <p className="mt-1 text-[12.5px] leading-snug text-muted">{s.beschreibung}</p>
                <div className="mt-3 space-y-2">
                  {s.beispiele.map((b) => (
                    <p key={b.lage} className="rounded-[10px] bg-surface-2 px-3 py-2 text-[12.5px] leading-snug text-ink">
                      {b.text}
                    </p>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
        {lagen.length > 0 ? (
          <p className="mt-2 text-[11.5px] leading-snug text-faint">
            Die Beispiele zeigen dieselben zwei Situationen: {lagen.join(" — und: ")}. Der Charakter ändert, wie dein Coach
            spricht, nicht, was er entscheidet. Du kannst ihn jederzeit auf deinem Profil wechseln.
          </p>
        ) : null}
      </div>

      <div className="border-t border-hairline pt-4">
        <p className="mb-1 text-[12.5px] text-muted">Was er schreibt</p>
        <ul className="divide-y divide-hairline">
          <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2">
            <span className="text-[13.5px] text-ink">Länge</span>
            <PillenWahl label="Länge" optionen={laengen} wert={wahl.laenge} onWahl={(laenge) => setWahl({ ...wahl, laenge })} />
          </li>
          <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2">
            <span className="text-[13.5px] text-ink">Tipps zum Essen</span>
            <PillenWahl label="Tipps zum Essen" optionen={essen} wert={wahl.essen} onWahl={(id) => setWahl({ ...wahl, essen: id })} />
          </li>
          <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2">
            <span className="text-[13.5px] text-ink">Trinkmengen in Zahlen</span>
            <PillenWahl
              label="Trinkmengen in Zahlen"
              optionen={[
                { id: "ja", name: "Ja" },
                { id: "nein", name: "Nein" },
              ]}
              wert={wahl.ohneTrinkmengen ? "nein" : "ja"}
              onWahl={(id) => setWahl({ ...wahl, ohneTrinkmengen: id === "nein" })}
            />
          </li>
        </ul>
      </div>

      <div className="border-t border-hairline pt-4">
        <p className="mb-2 text-[12.5px] text-muted">Morgens von deinem Coach hören?</p>
        <MorgenSchalter aktiv={morgen.aktiv} zeit={morgen.zeit} />
        <p className="mt-2 max-w-[80ch] text-[11.5px] leading-snug text-faint">
          Die Uhrzeit ist eine Untergrenze: die Nachricht kommt, sobald du wach bist und die Nacht ausgewertet ist —
          nie davor. Ohne Uhrzeit heisst: direkt nach dem Aufwachen.
        </p>
      </div>

      <div className="border-t border-hairline pt-4">
        <p className="mb-2 text-[12.5px] text-muted">Coach auch auf Telegram</p>
        {telegram.verbunden ? (
          <p className="text-[13px] text-ink">Telegram ist verknüpft — Nachrichten und Fotos gehen dort hin und her.</p>
        ) : !telegram.konfiguriert ? (
          <p className="text-[12.5px] text-faint">Telegram ist auf dieser Instanz nicht eingerichtet.</p>
        ) : telegram.code ? (
          <div className="rounded-2xl bg-surface border border-hairline px-4 py-3 text-[13px]">
            <p className="text-muted">
              Dein Code: <span className="font-mono font-semibold text-ink">{telegram.code}</span> — 15 Minuten gültig.
            </p>
            {telegram.botUsername ? (
              <a
                href={`https://t.me/${telegram.botUsername}?start=${telegram.code}`}
                target="_blank"
                rel="noopener noreferrer"
                className="knopf-klein mt-2"
              >
                Telegram öffnen
              </a>
            ) : (
              <p className="mt-1 text-[12px] text-faint">Schick dem Bot: LINK {telegram.code}</p>
            )}
          </div>
        ) : (
          <form action={generateLinkCode.bind(null, "telegram", "/einrichten")}>
            <button type="submit" className="knopf-zweit-klein">
              Auf Telegram verknüpfen
            </button>
            <p className="mt-2 max-w-[80ch] text-[11.5px] leading-snug text-faint">
              Optional. Ohne Telegram liest du alles hier in der App — auch den Morgengruss.
            </p>
          </form>
        )}
      </div>

      <Navigation schritt="coach" vorWeiter={() => speichereVorlieben(wahl)} blockiert={gewaehlt ? wahlBlockiert(q) : "Wähle deinen Coach."} />
    </div>
  );
}
