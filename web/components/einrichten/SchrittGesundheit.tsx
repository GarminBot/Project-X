"use client";

// Schritt 8 — Gesundheit und Sonstiges (E4).
//
// Ein Freitext. Beim Weiterklicken wird er roh gespeichert und dann in
// einzelne Eintraege zerlegt (lib/einrichtenGesundheit.ts) — der Knopf zeigt
// solange "Ich lese das gerade…". Was schon im Gedaechtnis steht (ein zweiter
// Besuch dieses Schritts), steht darunter, jeder Eintrag loeschbar: der
// Athlet sieht, was der Coach sich gemerkt hat, BEVOR der Coach je etwas
// daraus macht.

import { useState } from "react";
import { loescheEintrag, speichereAufnahme, speichereGesundheit, speichereUebungen } from "@/lib/einrichtenActions";
import Navigation from "./Navigation";
import { FELD, Kacheln, Quittung, useFeld, wahlBlockiert, WahlQuittung } from "./Bausteine";

export type Eintrag = { id: string; text: string };

/** «Nein» ist eine Antwort, «noch nicht gefragt» nicht: null bleibt null (lib/aufnahme.ts). */
export type BeschwerdeAntwort = { beschwerden: "nein" | "ja"; springen?: boolean };

export default function SchrittGesundheit({ eintraege, antwort, uebungen }: { eintraege: Eintrag[]; antwort: BeschwerdeAntwort | null; uebungen: string }) {
  const f = useFeld<BeschwerdeAntwort | null>(antwort, (a) => (a ? speichereAufnahme(a) : Promise.resolve({ ok: true })), {
    verzoegerungMs: 0,
    gleich: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const uebF = useFeld<string>(uebungen, (t) => speichereUebungen(t), {});
  const [text, setText] = useState("");
  const [liste, setListe] = useState<Eintrag[]>(eintraege);
  const [hinweis, setHinweis] = useState<string | null>(null);

  async function vorWeiter() {
    if (!text.trim()) return { ok: true };
    const r = await speichereGesundheit(text);
    if (!r.ok) return r;
    setListe((l) => [...r.eintraege, ...l]);
    setText("");
    setHinweis(r.hinweis);
    return { ok: true };
  }

  return (
    <div className="space-y-6">
      <Kacheln
        label="Hattest du in den letzten sechs Monaten Beschwerden, oder warst du länger krank?"
        spalten={2}
        optionen={[
          { id: "nein", name: "Nein, nichts" },
          { id: "ja", name: "Ja" },
        ]}
        wert={f.wert?.beschwerden ?? null}
        onWahl={(id) => f.setze(id === "ja" ? { beschwerden: "ja", ...(f.jetzt()?.beschwerden === "ja" ? { springen: f.jetzt()?.springen } : {}) } : { beschwerden: "nein" })}
        quittung={<WahlQuittung feld={f} />}
        hinweis={f.wert == null ? "Solange das offen ist, plant dein Coach keine Sprünge." : undefined}
      />
      {f.wert?.beschwerden === "ja" ? (
        <Kacheln
          label="Kannst du heute ohne Schmerzen springen und schnell laufen?"
          spalten={2}
          optionen={[
            { id: "ja", name: "Ja" },
            { id: "nein", name: "Nein oder unsicher" },
          ]}
          wert={f.wert.springen == null ? null : f.wert.springen ? "ja" : "nein"}
          onWahl={(id) => f.setze({ beschwerden: "ja", springen: id === "ja" })}
          hinweis="Schreib unten kurz, was es war und was noch schmerzt."
        />
      ) : null}

      <div>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <label htmlFor="e-uebungen" className="text-[12.5px] text-muted">
            Übungen, die du nicht machst
          </label>
          <Quittung zustand={uebF.zustand} text={uebF.fehler} />
        </div>
        <input id="e-uebungen" value={uebF.wert} onChange={(e) => uebF.setze(e.target.value)} placeholder="z.B. Kniebeugen, Klimmzüge" className={FELD} />
      </div>

      <div>
        <label htmlFor="e-gesundheit" className="mb-1 block text-[12.5px] text-muted">
          Gibt es etwas, das dein Coach wissen sollte?
        </label>
        <textarea
          id="e-gesundheit"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="z.B. Knie-OP 2024, seither kein Bergablaufen. Ich vertrage keine Gels. Arbeite Schicht, Frühschicht in geraden Wochen. Erklär mir bitte immer das Warum."
          className={`${FELD} leading-snug`}
        />
        <p className="mt-2 max-w-[80ch] text-[11.5px] leading-snug text-faint">
          Verletzungen, Einschränkungen, was du magst und was nicht, Ausrüstung, dein Alltag — und wie du es mit deinem
          Coach haben willst. Dein Coach merkt sich das dauerhaft; jeden Eintrag siehst du danach einzeln und kannst ihn
          löschen. Leer lassen ist in Ordnung.
        </p>
        {hinweis ? (
          <p role="status" className="mt-2 text-[12px] text-muted">
            Gespeichert, aber nicht zerlegt: {hinweis}
          </p>
        ) : null}
      </div>

      {liste.length > 0 ? (
        <div className="border-t border-hairline pt-4">
          <p className="mb-1.5 text-[12.5px] text-muted">Das hat sich dein Coach gemerkt</p>
          <ul className="divide-y divide-hairline">
            {liste.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-3 py-2 text-[13.5px]">
                <span className="text-ink">{e.text}</span>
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
        </div>
      ) : null}

      <Navigation
        schritt="gesundheit"
        weiterText={text.trim() ? "Speichern und weiter" : "Weiter"}
        spaeterText={text.trim() || f.wert ? undefined : "Später"}
        blockiert={f.wert ? wahlBlockiert(f) : null}
        vorWeiter={vorWeiter}
        wartetext="Ich lese das gerade…"
      />
    </div>
  );
}
