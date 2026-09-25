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
/**
 * Laengste Kante nach dem Verkleinern. Dieselbe Grenze wie beim Foto-Anhang im
 * Chat (components/CoachChat.tsx): mehr Pixel sieht das Modell nicht, sie
 * kosten nur Upload und Tokens — und ein 12-Megapixel-Handyfoto (4-6 MB als
 * Base64) lag ueber Vercels 4.5-MB-Grenze fuer Anfragekoerper, also endete es
 * bis zum 15.09.2026 mit einem 413 statt einer Analyse.
 */
const MAX_KANTE_PX = 1568;
const JPEG_QUALITAET = 0.85;
/** Unter dieser Groesse lohnt das Neukodieren nicht — das Original geht roh. */
const ROH_OK_BYTES = 1_000_000;

async function dateiAlsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("Die Datei liess sich nicht lesen."));
    r.readAsDataURL(file);
  });
}

/** Verkleinert im Browser, bevor irgendetwas hochgeladen wird. */
async function verkleinere(file: File): Promise<{ dataUrl: string; mediaType: string }> {
  const roh = await dateiAlsDataUrl(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Das Bild liess sich nicht öffnen — ist es ein JPG, PNG oder WebP?"));
    i.src = roh;
  });
  const faktor = Math.min(1, MAX_KANTE_PX / Math.max(img.width, img.height, 1));
  if (faktor >= 1 && file.size <= ROH_OK_BYTES) return { dataUrl: roh, mediaType: file.type || "image/jpeg" };

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * faktor));
  canvas.height = Math.max(1, Math.round(img.height * faktor));
  const ctx = canvas.getContext("2d");
  if (!ctx) return { dataUrl: roh, mediaType: file.type || "image/jpeg" };
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { dataUrl: canvas.toDataURL("image/jpeg", JPEG_QUALITAET), mediaType: "image/jpeg" };
}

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

    try {
      // Verkleinern gehoert INS try: ein kaputtes Bild endete vorher als
      // unbehandelte Ausnahme, und der Knopf blieb fuer immer auf "Analysiere…".
      const { dataUrl, mediaType } = await verkleinere(file);
      setPreview(dataUrl);
      const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);

      const res = await fetch("/api/meal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: base64, mediaType }),
      });
      // Kein res.json() ohne Netz: ein 413 von Vercel oder ein 429 kommt als
      // Text — "Unexpected token" waere die Meldung an den Athleten gewesen.
      const data = (await res.json().catch(() => null)) as (MealAnalysis & { error?: string }) | null;
      if (!res.ok || !data) {
        throw new Error(
          data?.error ??
            (res.status === 429
              ? "Kurze Pause — zu viele Fotos in kurzer Zeit. Versuch es in ein paar Minuten nochmal."
              : "Die Analyse ist gerade nicht möglich. Versuch es gleich nochmal."),
        );
      }
      setResult(data);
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
          "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border border-dashed px-4 py-8 text-center transition-colors",
          busy ? "border-hairline opacity-60" : "border-hairline hover:border-rule",
        ].join(" ")}
      >
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            // Zuruecksetzen, sonst loest dieselbe Datei beim zweiten Mal kein
            // change-Ereignis mehr aus (der Athlet will nach einem Fehler
            // genau dieses Foto nochmal schicken).
            e.target.value = "";
            if (f) void onFile(f);
          }}
        />
        <span className="text-[13.5px] font-medium text-ink">{busy ? "Analysiere dein Essen…" : "Foto aufnehmen oder hochladen"}</span>
        <span className="text-[12px] text-faint">JPG, PNG oder WebP · der Coach schätzt Portion und Nährwerte</span>
      </label>

      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="Dein Essen" className="max-h-64 rounded-[10px] object-cover" />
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
                <dd className="tnum font-[family-name:var(--font-display)] text-[20px] font-bold leading-none text-ink">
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
