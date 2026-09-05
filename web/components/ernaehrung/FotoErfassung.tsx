"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MealAnalysis } from "@/app/api/meal/route";
import { Hinweis } from "@/components/dashboard/Bausteine";

/**
 * Ein Foto, eine Schaetzung, ein Eintrag.
 *
 * Nach einer erfolgreichen Analyse ist die Mahlzeit gespeichert — die Seite
 * wird deshalb frisch geladen (router.refresh), damit sie oben unter "Heute"
 * steht, statt dass der Athlet erst einen Reiter wechseln muss. Der Befund
 * (Gericht, Makros, Einordnung, Herkunft der Zahlen) bleibt hier stehen, bis
 * das naechste Foto kommt.
 */
export default function FotoErfassung() {
  const router = useRouter();
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<MealAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File) {
    setError(null);
    setResult(null);
    setBusy(true);

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.onerror = () => reject(new Error("Datei konnte nicht gelesen werden"));
      r.readAsDataURL(file);
    });
    setPreview(dataUrl);

    const [meta, base64] = dataUrl.split(",");
    const mediaType = meta.match(/data:(.*?);/)?.[1] ?? "image/jpeg";

    try {
      const res = await fetch("/api/meal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: base64, mediaType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Analyse fehlgeschlagen");
      setResult(data as MealAnalysis);
      // Der Eintrag ist gespeichert — die Server-Seite kennt ihn jetzt.
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <label
        className={[
          "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[6px] border border-dashed px-4 py-8 text-center transition-colors",
          busy ? "border-hairline opacity-60" : "border-hairline hover:border-rule",
        ].join(" ")}
      >
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          disabled={busy}
          onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
        />
        <span className="text-[13.5px] font-medium text-ink">{busy ? "Analysiere dein Essen…" : "Foto aufnehmen oder hochladen"}</span>
        <span className="text-[12px] text-faint">JPG, PNG oder WebP · der Coach schätzt Portion und Nährwerte</span>
      </label>

      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="Dein Essen" className="max-h-64 rounded-[6px] object-cover" />
      )}

      {error && <Hinweis art="gefahr">{error}</Hinweis>}

      {result && (
        <div className="space-y-3 border-t border-hairline pt-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="text-[15px] font-medium text-ink">{result.dish}</p>
            <p className="tnum text-[13.5px] text-muted">~{result.calories} kcal</p>
          </div>
          <dl className="grid grid-cols-3 gap-x-4">
            {[
              ["Kohlenhydrate", result.carbs],
              ["Protein", result.protein],
              ["Fett", result.fat],
            ].map(([label, wert]) => (
              <div key={String(label)}>
                <dt className="text-[12px] text-muted">{label}</dt>
                <dd className="tnum font-[family-name:var(--font-display)] text-[20px] font-medium leading-none text-ink">
                  {wert} <span className="text-[12px] font-normal text-muted">g</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="max-w-[80ch] text-[13.5px] leading-relaxed text-muted">{result.verdict}</p>
          <Hinweis>{result.tip}</Hinweis>
          {/* Ehrlich zeigen, welche Werte aus der Naehrwertdatenbank kommen
              und welche geschaetzt sind — sonst wirkt eine Schaetzung so
              sicher wie ein Datenbankwert. */}
          {result.herkunft && result.herkunft.length > 0 && (
            <details className="text-[12px] text-faint">
              <summary className="cursor-pointer hover:text-ink">Woher kommen diese Werte?</summary>
              <ul className="mt-1.5 space-y-0.5">
                {result.herkunft.map((h, i) => (
                  <li key={i}>· {h}</li>
                ))}
              </ul>
            </details>
          )}
          <p className="text-[12px] text-faint">Gespeichert — steht oben unter „Heute“. Stimmt etwas nicht, sag es dem Coach im Chat.</p>
        </div>
      )}
    </div>
  );
}
