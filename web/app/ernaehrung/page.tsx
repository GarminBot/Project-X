"use client";

import { useState } from "react";
import type { MealAnalysis } from "@/app/api/meal/route";

export default function ErnaehrungPage() {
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Essens-Analyse</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Fotografiere dein Essen — dein Coach schätzt die Nährwerte und sagt dir, ob es zu deinem
          Training passt.
        </p>
      </header>

      <label
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
          busy
            ? "border-zinc-300 opacity-60"
            : "border-zinc-300 hover:border-emerald-500 dark:border-zinc-700"
        }`}
      >
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          disabled={busy}
          onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
        />
        <span className="text-3xl">📸</span>
        <span className="text-sm font-medium">
          {busy ? "Analysiere dein Essen…" : "Foto aufnehmen oder hochladen"}
        </span>
        <span className="text-xs text-zinc-500">JPG, PNG oder WebP</span>
      </label>

      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt="Dein Essen"
          className="mx-auto max-h-64 rounded-2xl object-cover"
        />
      )}

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">{result.dish}</h2>
            <span className="text-sm text-zinc-500">~{result.calories} kcal</span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <Macro label="Protein" value={result.protein} />
            <Macro label="Kohlenhydrate" value={result.carbs} />
            <Macro label="Fett" value={result.fat} />
          </div>
          <p className="text-sm leading-relaxed">{result.verdict}</p>
          <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            💡 {result.tip}
          </div>
        </div>
      )}
    </div>
  );
}

function Macro({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800">
      <div className="text-xl font-semibold">{value} g</div>
      <div className="text-xs text-zinc-500">{label}</div>
    </div>
  );
}
