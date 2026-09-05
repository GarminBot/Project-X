// Verdrahtung: der Lauf (lauf.ts) mit den echten Teilen — HealthKit (hk.ts),
// Speicher (speicher.ts), Server (fetch). Dazu die eine Sperre, damit nie
// zwei Laeufe gleichzeitig laufen: Vordergrund beim Oeffnen, der Knopf, und
// ab Phase 3 der Hintergrund koennen sich sonst ueberholen und denselben
// Anker doppelt lesen.

import Constants from "expo-constants";
import { Platform } from "react-native";
import { hkAdapter } from "./hk";
import { syncUrl, type Kopplung } from "./kopplung";
import { lauf, type LaufErgebnis, type UploadErgebnis } from "./lauf";
import { ladeKopplung, ladeZustand, speichereZustand } from "./speicher";
import { tzOffsetMin, type ServerAntwort, type WireBatch } from "./wire";

export type Trigger = "vordergrund" | "manuell" | "hintergrund" | "aufgabe";

const UPLOAD_FRIST_MS = 60_000;

/** Was die App ueber sich selbst mitschickt — der Server zeigt es auf /verbindungen. */
export function appInfo(): WireBatch["app"] {
  const cfg = Constants.expoConfig;
  return {
    version: cfg?.version ?? "0.0.0",
    build: cfg?.ios?.buildNumber ?? null,
    ios: Platform.OS === "ios" ? String(Platform.Version) : null,
  };
}

export function geraetInfo(): WireBatch["device"] {
  const ios = (Constants.platform as { ios?: { model?: string } } | undefined)?.ios;
  return {
    tzOffsetMin: tzOffsetMin(),
    model: typeof ios?.model === "string" ? ios.model : null,
    name: typeof Constants.deviceName === "string" ? Constants.deviceName : null,
  };
}

/** Ein Upload: Bearer-Token, JSON, harte Frist. Antwortet immer mit einem Wert. */
export async function upload(k: Kopplung, batch: WireBatch): Promise<UploadErgebnis> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPLOAD_FRIST_MS);
  try {
    const res = await fetch(syncUrl(k), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${k.token}` },
      body: JSON.stringify(batch),
      signal: ctrl.signal,
    });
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
    let antwort: ServerAntwort;
    try {
      antwort = JSON.parse(text);
    } catch {
      return { ok: false, fehler: "Antwort ist kein JSON", status: res.status };
    }
    if (antwort?.ok !== true || !Array.isArray(antwort.typesWanted)) {
      return { ok: false, fehler: "Antwort ohne ok/typesWanted", status: res.status };
    }
    return { ok: true, antwort };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    return { ok: false, fehler: ctrl.signal.aborted ? `Zeitueberschreitung nach ${UPLOAD_FRIST_MS / 1000} s` : m.slice(0, 160) };
  } finally {
    clearTimeout(timer);
  }
}

let laufend: Promise<LaufErgebnis> | null = null;
const hoerer = new Set<(e: LaufErgebnis) => void>();

/** Benachrichtigung nach jedem Lauf — die Oberflaeche haengt sich hier ein. */
export function nachLauf(fn: (e: LaufErgebnis) => void): () => void {
  hoerer.add(fn);
  return () => hoerer.delete(fn);
}

export function syncLaeuft(): boolean {
  return laufend !== null;
}

/**
 * Ein Lauf. Laeuft schon einer, bekommt der Aufrufer dessen Ergebnis —
 * kein zweiter startet daneben.
 */
export function sync(trigger: Trigger, opt: { zeitbudgetMs?: number } = {}): Promise<LaufErgebnis> {
  if (laufend) return laufend;
  laufend = (async () => {
    try {
      const [kopplung, zustand] = await Promise.all([ladeKopplung(), ladeZustand()]);
      const ergebnis = await lauf({
        trigger,
        kopplung,
        zustand,
        hk: hkAdapter,
        upload,
        app: appInfo(),
        device: geraetInfo(),
        zeitbudgetMs: opt.zeitbudgetMs ?? (trigger === "hintergrund" || trigger === "aufgabe" ? 20_000 : 90_000),
      });
      await speichereZustand(ergebnis.zustand);
      for (const fn of hoerer) {
        try {
          fn(ergebnis);
        } catch {
          // ein kaputter Hoerer darf den Lauf nicht kippen
        }
      }
      return ergebnis;
    } finally {
      laufend = null;
    }
  })();
  return laufend;
}
