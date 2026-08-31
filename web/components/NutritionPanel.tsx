"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import type { MealAnalysis } from "@/app/api/meal/route";
import type { NutritionSummary } from "@/lib/nutritionStore";
import SubmitButton from "./SubmitButton";
import { deriveNutritionTargetsAction, refreshDailyNutritionTargetAction } from "@/lib/actions";

// Zwei Ansichten auf dasselbe Thema: links das bestehende Foto-Feature
// (analysiert eine einzelne Mahlzeit), rechts der daraus gefüllte Speicher
// (Summen pro Tag/Woche gegen die Tagesziele). Der Speicher ist bewusst nur
// eine Anzeige der bereits geloggten Mahlzeiten — es gibt keine zweite
// Datenquelle, die auseinanderlaufen könnte.
export default function NutritionPanel({ summary }: { summary: NutritionSummary }) {
  const [tab, setTab] = useState<"foto" | "speicher">("foto");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Ernährung</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Fotografiere dein Essen — dein Coach schätzt die Nährwerte, und alles Fotografierte landet
          im Speicher unten.
        </p>
      </header>

      <div className="flex gap-1 rounded-full bg-zinc-100 p-1 dark:bg-zinc-800">
        <TabButton active={tab === "foto"} onClick={() => setTab("foto")}>
          📸 Foto
        </TabButton>
        <TabButton active={tab === "speicher"} onClick={() => setTab("speicher")}>
          🍽️ Speicher
        </TabButton>
      </div>

      {tab === "foto" ? <PhotoTab /> : <StoreTab summary={summary} />}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
        active
          ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100"
          : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
      }`}
    >
      {children}
    </button>
  );
}

function PhotoTab() {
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
    <div className="space-y-6">
      <label
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
          busy ? "border-zinc-300 opacity-60" : "border-zinc-300 hover:border-emerald-500 dark:border-zinc-700"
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
        <img src={preview} alt="Dein Essen" className="mx-auto max-h-64 rounded-2xl object-cover" />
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
          {/* Ehrlich zeigen, welche Werte aus der Nährwertdatenbank kommen und
              welche geschätzt sind — sonst wirkt eine Schätzung so sicher wie
              ein Datenbankwert. */}
          {result.herkunft && result.herkunft.length > 0 && (
            <details className="text-xs text-zinc-500">
              <summary className="cursor-pointer hover:text-brand">Woher kommen diese Werte?</summary>
              <ul className="mt-2 space-y-1">
                {result.herkunft.map((h, i) => (
                  <li key={i}>· {h}</li>
                ))}
              </ul>
            </details>
          )}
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

function StoreTab({ summary }: { summary: NutritionSummary }) {
  const [range, setRange] = useState<"tag" | "woche">("tag");
  const totals = range === "tag" ? summary.today : summary.week;
  // summary.days ist aufsteigend ueber die letzten 7 Tage sortiert — heute ist
  // der letzte Eintrag.
  const heuteEintraege = summary.days.length > 0 ? summary.days[summary.days.length - 1].eintraege : [];
  // Für heute gilt der tagesgenaue Bedarf, für die Wochenansicht der
  // Basiswert × 7 — ein exaktes Wochenziel gäbe es nur, wenn man für jeden
  // einzelnen Tag rechnen würde, und das wäre für eine Rückschau erfunden.
  const dayTarget = summary.todayTarget;
  const target =
    range === "tag"
      ? dayTarget
      : summary.baseTargets?.calories
        ? {
            calories: summary.baseTargets.calories * 7,
            carbs: (summary.baseTargets.carbs ?? 0) * 7,
            protein: (summary.baseTargets.protein ?? 0) * 7,
            fat: (summary.baseTargets.fat ?? 0) * 7,
          }
        : null;

  // Hat sich das Training des Tages geändert (Einheit absolviert, Plan
  // angepasst), wird der Tagesbedarf einmal automatisch nachgezogen — der
  // Athlet soll dafür nicht selbst einen Knopf suchen müssen.
  const [refreshing, setRefreshing] = useState(false);
  const requested = useRef(false);
  useEffect(() => {
    if (!summary.todayTargetStale || requested.current) return;
    requested.current = true;
    setRefreshing(true);
    startTransition(async () => {
      await refreshDailyNutritionTargetAction();
      setRefreshing(false);
    });
  }, [summary.todayTargetStale]);

  return (
    <div className="space-y-5">
      <div className="flex gap-1 text-sm">
        <RangeButton active={range === "tag"} onClick={() => setRange("tag")}>
          Heute
        </RangeButton>
        <RangeButton active={range === "woche"} onClick={() => setRange("woche")}>
          Letzte 7 Tage
        </RangeButton>
      </div>

      {/* Ohne diesen Satz sieht der Athlet eine Summe, die zu seinen eigenen
          Eintraegen nicht passt, und haelt das Loggen fuer kaputt — genau der
          gemeldete Fall vom 29.08. (594-kcal-Teilbilanz aus Cronometer). */}
      {summary.bilanzHinweisHeute && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
          {summary.bilanzHinweisHeute}
        </div>
      )}

      {totals.entries === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {range === "tag"
            ? "Heute noch nichts fotografiert. Jede analysierte Mahlzeit landet automatisch hier."
            : "In den letzten 7 Tagen wurde nichts fotografiert."}
        </div>
      ) : (
        <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">
              {range === "tag" ? "Heute gegessen" : "Diese 7 Tage gegessen"}
            </h2>
            <span className="text-xs text-zinc-500">
              {totals.entries} {totals.entries === 1 ? "Mahlzeit" : "Mahlzeiten"}
            </span>
          </div>
          <Bar label="Kalorien" unit="kcal" value={totals.calories} target={target?.calories} />
          <Bar label="Kohlenhydrate" unit="g" value={totals.carbs} target={target?.carbs} />
          <Bar label="Protein" unit="g" value={totals.protein} target={target?.protein} />
          <Bar label="Fett" unit="g" value={totals.fat} target={target?.fat} />
          {range === "tag" && dayTarget && (
            <p className="border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-zinc-800">
              Bedarf für heute, abgeleitet aus: {dayTarget.trainingSummary.replace(/\n/g, " ")}
            </p>
          )}
        </div>
      )}

      {refreshing && (
        <p className="text-xs text-zinc-500">Bedarf für heute wird an dein Training angepasst…</p>
      )}

      {summary.baseTargets ? (
        <Remaining summary={summary} />
      ) : (
        <form
          action={deriveNutritionTargetsAction}
          className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5 text-sm dark:border-zinc-800 dark:bg-zinc-900"
        >
          <p className="font-medium">Noch keine Tagesziele hinterlegt</p>
          <p className="text-zinc-600 dark:text-zinc-400">
            Dein Coach kann Richtwerte für Kalorien und Makronährstoffe aus deiner Sportart, deinem
            Umfang und deinem Saisonziel ableiten. Ohne Ziele zeigt der Speicher nur die Summen.
          </p>
          <SubmitButton
            pendingText="Coach rechnet…"
            className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            Tagesziele vom Coach ableiten lassen
          </SubmitButton>
        </form>
      )}

      {/* WAS erfasst wurde, nicht nur WIE VIEL. Bis hierher stand hier eine
          Zahl ("3 Mahlzeiten") und vier Balken — welche Portion wie geschaetzt
          wurde, war nirgends zu sehen, und damit auch kein Fehlgriff des
          Coachs zu erkennen. Genau das ist die haeufigste Ungenauigkeit dieser
          Kette. */}
      {range === "tag" && heuteEintraege.length > 0 && (
        <EintragsListe titel="Heute erfasst" eintraege={heuteEintraege} />
      )}
      {range === "woche" && summary.week.entries > 0 && <WeekDays days={summary.days} />}
    </div>
  );
}

function Remaining({ summary }: { summary: NutritionSummary }) {
  const rest = summary.remainingToday;
  const day = summary.todayTarget;
  if (!rest || !day) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm dark:border-zinc-800 dark:bg-zinc-900">
        <p className="font-medium">Bedarf für heute wird berechnet</p>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Sobald feststeht, was du heute trainierst oder schon trainiert hast, steht hier, wie viel du
          davon noch essen solltest.
        </p>
      </div>
    );
  }
  const missing = [
    { label: "Kohlenhydrate", value: rest.carbs, unit: "g" },
    { label: "Protein", value: rest.protein, unit: "g" },
    { label: "Fett", value: rest.fat, unit: "g" },
    { label: "Kalorien", value: rest.calories, unit: "kcal" },
  ].filter((m) => m.value > 0);

  return (
    <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm dark:border-emerald-900 dark:bg-emerald-950/40">
      <p className="font-medium text-emerald-900 dark:text-emerald-300">Was heute noch fehlt</p>
      {missing.length === 0 ? (
        <p className="text-emerald-800 dark:text-emerald-400">
          Deine Tagesziele sind erreicht — alles Weitere ist Bonus.
        </p>
      ) : (
        <ul className="space-y-1 text-emerald-800 dark:text-emerald-400">
          {missing.map((m) => (
            <li key={m.label}>
              <span className="font-semibold">
                {m.value} {m.unit}
              </span>{" "}
              {m.label}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-emerald-700/80 dark:text-emerald-400/70">
        Heutiges Ziel: {day.calories} kcal · {day.carbs} g KH · {day.protein} g Protein · {day.fat} g
        Fett — {day.rationale}
      </p>
      <form action={deriveNutritionTargetsAction}>
        <SubmitButton
          pendingText="Coach rechnet…"
          className="text-xs font-medium text-emerald-700 underline underline-offset-2 hover:no-underline disabled:opacity-60 dark:text-emerald-400"
        >
          Ziele neu berechnen
        </SubmitButton>
      </form>
    </div>
  );
}

/**
 * Die einzelnen Eintraege eines Tages.
 *
 * Die Quelle steht dabei, weil sie erklaert, wie genau die Zahl ist: "Foto"
 * und "Chat" sind Schaetzungen des Coachs aus Bild bzw. Beschreibung,
 * "Cronometer" ist eine gewogene Tagessumme. Ohne diesen Unterschied wirken
 * alle drei gleich verbindlich.
 */
function EintragsListe({ titel, eintraege }: { titel: string; eintraege: NutritionSummary["days"][number]["eintraege"] }) {
  return (
    <div className="space-y-2 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-sm font-medium">{titel}</p>
      <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
        {eintraege.map((e) => (
          <li key={e.id} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <span className="tabular-nums text-zinc-500">{e.zeit}</span>{" "}
              <span className="font-medium">{e.gericht}</span>
              <span className="ml-2 text-[11px] uppercase tracking-wide text-zinc-400">{e.quelle}</span>
              <div className="text-xs tabular-nums text-zinc-500">
                {e.carbs} g KH · {e.protein} g Protein · {e.fat} g Fett
              </div>
            </div>
            <span className="shrink-0 tabular-nums font-medium">{e.calories} kcal</span>
          </li>
        ))}
      </ul>
      <p className="pt-1 text-[11px] text-zinc-400">
        Stimmt etwas nicht? Sag es dem Coach im Chat — er kann den Eintrag korrigieren oder löschen.
      </p>
    </div>
  );
}

function WeekDays({ days }: { days: NutritionSummary["days"] }) {
  const max = Math.max(1, ...days.map((d) => d.totals.calories));
  return (
    <div className="space-y-2 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-sm font-medium">Pro Tag</p>
      {days.map((d) => (
        <details key={d.date} className="group">
          <summary className={`flex list-none items-center gap-3 text-xs ${d.totals.entries > 0 ? "cursor-pointer" : "cursor-default"}`}>
            <span className="w-16 shrink-0 text-zinc-500">{formatDay(d.date)}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${(d.totals.calories / max) * 100}%` }}
              />
            </div>
            <span className="w-20 shrink-0 text-right text-zinc-500">
              {d.totals.entries === 0 ? "—" : `${d.totals.calories} kcal`}
            </span>
          </summary>
          {d.eintraege.length > 0 && (
            <ul className="mt-1 space-y-1 pl-16 text-xs text-zinc-500">
              {d.eintraege.map((e) => (
                <li key={e.id} className="flex justify-between gap-2 tabular-nums">
                  <span className="truncate">
                    {e.zeit} {e.gericht}
                  </span>
                  <span className="shrink-0">{e.calories} kcal</span>
                </li>
              ))}
            </ul>
          )}
        </details>
      ))}
    </div>
  );
}

function RangeButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 font-medium transition-colors ${
        active
          ? "bg-emerald-600 text-white"
          : "border border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
      }`}
    >
      {children}
    </button>
  );
}

function Bar({
  label,
  unit,
  value,
  target,
}: {
  label: string;
  unit: string;
  value: number;
  target?: number;
}) {
  const pct = target ? Math.min(100, (value / target) * 100) : 0;
  const over = target ? value > target * 1.15 : false;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className="text-zinc-500">
          {value} {target ? `/ ${target} ` : ""}
          {unit}
        </span>
      </div>
      {target ? (
        <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div
            className={`h-full rounded-full ${over ? "bg-amber-500" : "bg-emerald-500"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

function formatDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("de-CH", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });
}
