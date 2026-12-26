"use client";

// Schritt 9 — Bestehender Plan.
//
// "Nein" ist ein Weiterklick. "Ja" oeffnet Upload (PDF oder Foto) und ein
// Textfeld. Die Auswertung laeuft inline mit sichtbarem Fortschritt — ein
// Plan, den der Athlet gerade hochlaedt, ist der Inhalt dieses Schritts, und
// ein Ergebnis, das niemand sieht, ist keins (siehe lib/einrichtenActions.ts).

import { useRef, useState } from "react";
import { ladePlanHoch, loescheEintrag, speichereAufnahme, speicherePlanText } from "@/lib/einrichtenActions";
import { dateiFuerUpload } from "./dateiLesen";
import Navigation from "./Navigation";
import { KNOPF_LEISE, KNOPF_PRIMAER } from "./Navigation";
import { FELD, Kacheln, Quittung, useAktion, useFeld, wahlBlockiert, WahlQuittung } from "./Bausteine";

export type Dokument = { id: string; name: string };
type Antwort = "nein" | "ja" | "trainer";

/** `planBeispiel`: ein abgetippter Plan der eigenen Sportart (lib/sportBeispiele.ts) — vorher fest eine Bahneinheit fuer alle. */
export default function SchrittPlan({ dokumente, planBeispiel, trainer }: { dokumente: Dokument[]; planBeispiel: string; /** null = noch nicht gesagt (lib/aufnahme.ts). */ trainer: boolean | null }) {
  // «Trainer» ist eine eigene Antwort: seine Vorgaben gehen dem Plan des Coachs vor.
  const antwortF = useFeld<Antwort | null>(
    trainer ? "trainer" : dokumente.length > 0 ? "ja" : trainer === false ? "nein" : null,
    (a) => (a ? speichereAufnahme({ trainer: a === "trainer" }) : Promise.resolve({ ok: true })),
    { verzoegerungMs: 0 },
  );
  const antwort = antwortF.wert;
  const bringtMit = antwort === "ja" || antwort === "trainer";
  const [liste, setListe] = useState<Dokument[]>(dokumente);
  const [text, setText] = useState("");
  const [laedt, setLaedt] = useState<string | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const datei = useRef<HTMLInputElement | null>(null);
  const textQ = useAktion();

  // Den abgetippten Plan übernehmen. Auch "Weiter" ruft das (vorWeiter): wer
  // getippt und nicht auf "Übernehmen" getippt hat, verlor sonst den Text.
  async function uebernimm(): Promise<{ ok: boolean; text?: string }> {
    if (!bringtMit || !text.trim()) return { ok: true };
    const r = await speicherePlanText(text);
    if (!r.ok) return r;
    if (r.id) setListe((l) => [...l, { id: r.id!, name: "Abgetippter Plan" }]);
    setText("");
    return { ok: true };
  }

  async function hochladen(file: File) {
    setFehler(null);
    setMeldung(null);
    setLaedt(`Ich lese ${file.name} — das kann eine Minute dauern.`);
    try {
      const teil = await dateiFuerUpload(file);
      const r = await ladePlanHoch(teil);
      if (!r.ok) {
        setFehler(r.text);
        return;
      }
      if (r.id) setListe((l) => [...l, { id: r.id!, name: file.name }]);
      setMeldung(`${file.name} gelesen — ${r.zeichen} Zeichen liegen jetzt im Gedächtnis deines Coachs.${r.hinweis ? ` ${r.hinweis}` : ""}`);
    } catch (err) {
      setFehler(err instanceof Error ? err.message : "Die Datei liess sich nicht lesen.");
    } finally {
      setLaedt(null);
      if (datei.current) datei.current.value = "";
    }
  }

  return (
    <div className="space-y-6">
      <Kacheln
        label="Trainierst du schon nach einem Plan?"
        spalten={3}
        optionen={[
          { id: "nein", name: "Nein, ich fange neu an" },
          { id: "ja", name: "Ja, aus einer App oder eigener" },
          { id: "trainer", name: "Ja, von meinem Trainer" },
        ]}
        wert={antwort}
        onWahl={(id) => antwortF.setze(id as Antwort)}
        quittung={<WahlQuittung feld={antwortF} />}
        hinweis="Ein mitgebrachter Plan wird weitergeführt, nicht ersetzt: dein Coach setzt dort an, wo du stehst, und ändert höchstens eine Sache pro Woche — mit Grund."
      />

      {bringtMit ? (
        <div className="space-y-5 rounded-2xl bg-surface border border-hairline px-4 py-4">
          <div>
            <p className="mb-1.5 text-[12.5px] text-muted">PDF oder Foto</p>
            <input
              ref={datei}
              type="file"
              accept="application/pdf,image/*"
              disabled={Boolean(laedt)}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void hochladen(f);
              }}
              className="block w-full text-[13px] text-muted file:mr-3 file:h-9 file:cursor-pointer file:rounded-[8px] file:border file:border-solid file:border-rule file:bg-surface file:px-3.5 file:text-[13.5px] file:font-semibold file:text-ink hover:file:border-ink"
            />
            {laedt ? (
              <p role="status" className="mt-2 flex items-center gap-2 text-[12.5px] text-muted">
                <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-hairline border-t-brand" aria-hidden="true" />
                {laedt}
              </p>
            ) : null}
            {meldung ? (
              <p role="status" className="mt-2 text-[12.5px] text-ink">
                ✓ {meldung}
              </p>
            ) : null}
            {fehler ? (
              <p role="alert" className="mt-2 text-[12.5px] text-rose-600 dark:text-rose-400">
                {fehler}
              </p>
            ) : null}
          </div>

          <div>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <label htmlFor="e-plantext" className="text-[12.5px] text-muted">
                Oder abgetippt
              </label>
              <Quittung zustand={textQ.zustand} text={textQ.fehler} />
            </div>
            <textarea
              id="e-plantext"
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={planBeispiel}
              className={`${FELD} leading-snug`}
            />
            {text.trim() ? (
              <button
                type="button"
                onClick={() => textQ.fuehreAus(uebernimm)}
                className={`${KNOPF_PRIMAER} mt-2`}
              >
                Übernehmen
              </button>
            ) : null}
          </div>

          {liste.length > 0 ? (
            <ul className="divide-y divide-hairline border-t border-hairline pt-1">
              {liste.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-2 text-[13.5px]">
                  <span className="text-ink">📄 {d.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      loescheEintrag(d.id).then((r) => {
                        if (r.ok) setListe((l) => l.filter((x) => x.id !== d.id));
                      })
                    }
                    className={`${KNOPF_LEISE} px-3 py-1 text-[12px]`}
                  >
                    entfernen
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <Navigation
        schritt="plan"
        vorWeiter={uebernimm}
        wartetext={bringtMit && text.trim() ? "Ich übernehme deinen Plan…" : undefined}
        blockiert={laedt ? "Warte, bis die Datei gelesen ist." : antwort == null ? "Sag kurz, ob du schon einen Plan hast." : wahlBlockiert(antwortF)}
      />
    </div>
  );
}
