// Verdrahtung auf ANDROID: der Lauf (hcLauf.ts) mit den echten Teilen —
// Health Connect (hc.ts), Speicher (hcSpeicher.ts), Server (fetch). Dazu die
// eine Sperre gegen zwei gleichzeitige Laeufe (Oeffnen, Knopf, Aufgabe).
//
// Budgets: Health Connect weckt nicht wie HealthKit (es gibt kein Background
// Delivery), es gibt nur das Oeffnen und die WorkManager-Aufgabe (frueh-
// estens alle 15 Minuten). Die Aufgabe hat bei Android rund zehn Minuten,
// wir nehmen deutlich weniger: im Hintergrund zaehlt Health Connect strenger
// (1000 Lesezugriffe je 15 Minuten), und ein Lauf soll das Telefon nicht
// lange wach halten.

import * as Application from "expo-application";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { hcAdapter } from "./hc";
import { hcLauf, type HcLaufErgebnis, type HcUploadErgebnis, type HcZustand } from "./hcLauf";
import { istHcAntwort, type HcWireBatch } from "./hcWire";
import { gzipJson } from "./komprimiere";
import { syncUrl, type Kopplung } from "./kopplung";
import { ladeHcZustand, ladeKopplung, speichereHcZustand } from "./hcSpeicher";
import { tzOffsetMin } from "./wire";

export type HcTrigger = "vordergrund" | "manuell" | "aufgabe";

const BUDGET: Record<HcTrigger, { zeitbudgetMs: number; uploadFristMs: number }> = {
  vordergrund: { zeitbudgetMs: 60_000, uploadFristMs: 60_000 },
  manuell: { zeitbudgetMs: 60_000, uploadFristMs: 60_000 },
  aufgabe: { zeitbudgetMs: 30_000, uploadFristMs: 30_000 },
};

export function hcAppInfo(): HcWireBatch["app"] {
  const cfg = Constants.expoConfig;
  return {
    version: cfg?.version ?? "0.0.0",
    // Der versionCode aus dem Binary: EAS vergibt ihn beim Bauen, in der
    // Konfiguration steht keiner (siehe appInfo in sync.ts).
    build: Application.nativeBuildVersion ?? (cfg?.android?.versionCode != null ? String(cfg.android.versionCode) : null),
    android: Platform.OS === "android" ? String(Platform.Version) : null,
  };
}

export function hcGeraetInfo(): HcWireBatch["device"] {
  const c = Platform.constants as { Model?: string; Manufacturer?: string; Brand?: string } | undefined;
  return {
    tzOffsetMin: tzOffsetMin(),
    model: typeof c?.Model === "string" ? c.Model : null,
    hersteller: typeof c?.Manufacturer === "string" ? c.Manufacturer : typeof c?.Brand === "string" ? c.Brand : null,
  };
}

/** Gepackt schicken; antwortet der Server mit 400/415, einmal ungepackt — wie auf dem iPhone (sync.ts). */
async function sende(k: Kopplung, batch: HcWireBatch, signal: AbortSignal): Promise<Response> {
  const kopf = { "Content-Type": "application/json", Authorization: `Bearer ${k.token}` };
  const res = await fetch(syncUrl(k), {
    method: "POST",
    headers: { ...kopf, "Content-Encoding": "gzip" },
    body: gzipJson(batch) as unknown as string,
    signal,
  });
  if (res.status !== 400 && res.status !== 415) return res;
  return fetch(syncUrl(k), { method: "POST", headers: kopf, body: JSON.stringify(batch), signal });
}

export async function hcUpload(k: Kopplung, batch: HcWireBatch, fristMs: number): Promise<HcUploadErgebnis> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), fristMs);
  try {
    const res = await sende(k, batch, ctrl.signal);
    const text = await res.text();
    if (!res.ok) {
      let grund = text.slice(0, 120);
      try {
        const j = JSON.parse(text);
        if (typeof j?.error === "string") grund = j.error;
      } catch {
        // kein JSON — der Rohtext reicht
      }
      return { ok: false, fehler: `HTTP ${res.status}${grund ? ` — ${grund}` : ""}`, status: res.status };
    }
    let antwort: unknown;
    try {
      antwort = JSON.parse(text);
    } catch {
      return { ok: false, fehler: "Antwort ist kein JSON", status: res.status };
    }
    if (!istHcAntwort(antwort)) return { ok: false, fehler: "Antwort ohne ok/einheiten", status: res.status };
    return { ok: true, antwort };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    return { ok: false, fehler: ctrl.signal.aborted ? `Zeitüberschreitung nach ${Math.round(fristMs / 1000)} s` : m.slice(0, 160) };
  } finally {
    clearTimeout(timer);
  }
}

let laufend: Promise<HcLaufErgebnis> | null = null;
const hoerer = new Set<(e: HcLaufErgebnis) => void>();

export function nachHcLauf(fn: (e: HcLaufErgebnis) => void): () => void {
  hoerer.add(fn);
  return () => hoerer.delete(fn);
}

export function hcSyncLaeuft(): boolean {
  return laufend !== null;
}

/** Ein Lauf. Laeuft schon einer, bekommt der Aufrufer dessen Ergebnis. */
export function hcSync(trigger: HcTrigger): Promise<HcLaufErgebnis> {
  if (laufend) return laufend;
  laufend = (async () => {
    try {
      const [kopplung, geladen] = await Promise.all([ladeKopplung(), ladeHcZustand()]);
      const zustand: HcZustand =
        trigger === "aufgabe" ? { ...geladen, hintergrundLaeufe: geladen.hintergrundLaeufe + 1, letzterHintergrundAt: new Date().toISOString() } : geladen;
      const b = BUDGET[trigger];
      const e = await hcLauf({
        trigger,
        kopplung,
        zustand,
        hc: hcAdapter,
        upload: hcUpload,
        app: hcAppInfo(),
        device: hcGeraetInfo(),
        zeitbudgetMs: b.zeitbudgetMs,
        uploadFristMs: b.uploadFristMs,
      });
      await speichereHcZustand(e.zustand);
      for (const fn of hoerer) {
        try {
          fn(e);
        } catch {
          // ein kaputter Hoerer darf den Lauf nicht kippen
        }
      }
      return e;
    } finally {
      laufend = null;
    }
  })();
  return laufend;
}
