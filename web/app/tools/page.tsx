"use client";

import { useState } from "react";

// Kleine Lauf-Rechner, inspiriert von den Free Tools auf athletedata.health.
// Bewusst rein clientseitig — kein API-Call nötig.

export default function ToolsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Lauf-Tools</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Pace, Trainingszonen und Wettkampf-Prognose — die Zahlen hinter deinem Training. Dein
          Coach nutzt dieselben Formeln.
        </p>
      </header>
      <PaceRechner />
      <ZonenRechner />
      <PrognoseRechner />
    </div>
  );
}

// "47:30" oder "1:02:00" → Sekunden; null bei ungültiger Eingabe.
function parseTime(input: string): number | null {
  const parts = input.trim().split(":").map(Number);
  if (parts.some((p) => Number.isNaN(p) || p < 0) || parts.length < 1 || parts.length > 3) return null;
  const secs = parts.reduce((acc, p) => acc * 60 + p, 0);
  return secs > 0 ? secs : null;
}

function fmtTime(totalSecs: number): string {
  const s = Math.round(totalSecs);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? h + ":" : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">{title}</h2>
      {children}
    </section>
  );
}

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-950";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block flex-1">
      <span className="mb-1 block text-xs font-medium text-zinc-500">{label}</span>
      {children}
    </label>
  );
}

function Result({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm dark:bg-emerald-950/40">
      {children}
    </div>
  );
}

function PaceRechner() {
  const [dist, setDist] = useState("10");
  const [time, setTime] = useState("55:00");

  const km = parseFloat(dist.replace(",", "."));
  const secs = parseTime(time);
  const valid = !Number.isNaN(km) && km > 0 && secs !== null;

  return (
    <Card title="Pace-Rechner">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Field label="Distanz (km)">
          <input value={dist} onChange={(e) => setDist(e.target.value)} inputMode="decimal" className={inputClass} />
        </Field>
        <Field label="Zeit (h:mm:ss oder mm:ss)">
          <input value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} placeholder="55:00" />
        </Field>
      </div>
      {valid ? (
        <Result>
          Pace: <strong>{fmtTime(secs / km)} min/km</strong> · Tempo:{" "}
          <strong>{((km / secs) * 3600).toFixed(1)} km/h</strong> · 5-km-Split:{" "}
          <strong>{fmtTime((secs / km) * 5)}</strong>
        </Result>
      ) : (
        <p className="mt-3 text-xs text-zinc-400">Distanz und Zeit eingeben, z.B. 10 km in 55:00.</p>
      )}
    </Card>
  );
}

const zonen = [
  { name: "Zone 1 · Regeneration", lo: 0.5, hi: 0.6, desc: "ganz locker, Erholung" },
  { name: "Zone 2 · Grundlage", lo: 0.6, hi: 0.7, desc: "hier läufst du die meisten Kilometer" },
  { name: "Zone 3 · Aerob", lo: 0.7, hi: 0.8, desc: "zügig, aber kontrolliert" },
  { name: "Zone 4 · Schwelle", lo: 0.8, hi: 0.9, desc: "Tempowechsel & Wettkampf" },
  { name: "Zone 5 · Maximal", lo: 0.9, hi: 1.0, desc: "kurze Spitzen, sparsam einsetzen" },
];

function ZonenRechner() {
  const [hfmax, setHfmax] = useState("192");
  const max = parseInt(hfmax, 10);
  const valid = !Number.isNaN(max) && max >= 120 && max <= 230;

  return (
    <Card title="Trainingszonen (Herzfrequenz)">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Maximalpuls (HFmax)">
          <input value={hfmax} onChange={(e) => setHfmax(e.target.value)} inputMode="numeric" className={inputClass} />
        </Field>
        <p className="pb-2 text-xs text-zinc-400 sm:flex-[2]">
          Kennst du deinen HFmax nicht? Faustregel: 220 − Alter. Genauer wird es mit einem
          Leistungstest — frag deinen Coach.
        </p>
      </div>
      {valid && (
        <table className="mt-3 w-full text-sm">
          <tbody>
            {zonen.map((z) => (
              <tr key={z.name} className="border-b border-zinc-100 last:border-0 dark:border-zinc-800">
                <td className="py-2 font-medium">{z.name}</td>
                <td className="py-2 text-zinc-600 dark:text-zinc-400">
                  {Math.round(z.lo * max)}–{Math.round(z.hi * max)} bpm
                </td>
                <td className="hidden py-2 text-xs text-zinc-400 sm:table-cell">{z.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

const zielDistanzen = [
  { label: "5 km", km: 5 },
  { label: "10 km", km: 10 },
  { label: "Halbmarathon", km: 21.0975 },
  { label: "Marathon", km: 42.195 },
];

function PrognoseRechner() {
  const [dist, setDist] = useState("5");
  const [time, setTime] = useState("28:00");
  const [ziel, setZiel] = useState(10);

  const km = parseFloat(dist.replace(",", "."));
  const secs = parseTime(time);
  const valid = !Number.isNaN(km) && km > 0 && secs !== null;
  // Riegel-Formel: T2 = T1 × (D2/D1)^1.06 — bewährte Näherung für Ausdauerläufe.
  const prognose = valid ? secs * Math.pow(ziel / km, 1.06) : 0;

  return (
    <Card title="Wettkampf-Prognose">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Field label="Bekannte Distanz (km)">
          <input value={dist} onChange={(e) => setDist(e.target.value)} inputMode="decimal" className={inputClass} />
        </Field>
        <Field label="Deine Zeit">
          <input value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} placeholder="28:00" />
        </Field>
        <Field label="Ziel-Distanz">
          <select value={ziel} onChange={(e) => setZiel(Number(e.target.value))} className={inputClass}>
            {zielDistanzen.map((z) => (
              <option key={z.label} value={z.km}>
                {z.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {valid ? (
        <Result>
          Prognose: <strong>{fmtTime(prognose)}</strong> ({fmtTime(prognose / ziel)} min/km) — nach
          Riegel, setzt passendes Training für die Ziel-Distanz voraus.
        </Result>
      ) : (
        <p className="mt-3 text-xs text-zinc-400">
          Eine kürzliche Bestzeit eingeben, z.B. 5 km in 28:00.
        </p>
      )}
    </Card>
  );
}
