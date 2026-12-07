// Verdrahtung: der Lauf (lauf.ts) mit den echten Teilen — HealthKit (hk.ts),
// Speicher (speicher.ts), Server (fetch). Dazu die eine Sperre, damit nie
// zwei Laeufe gleichzeitig laufen: Vordergrund beim Oeffnen, der Knopf, der
// Hintergrund-Wecker und die Aufgabe koennen sich sonst ueberholen und
// denselben Anker doppelt lesen.

import * as Application from "expo-application";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { hkAdapter } from "./hk";
import { gzipJson } from "./komprimiere";
import { syncUrl, type Kopplung } from "./kopplung";
import { lauf, type LaufErgebnis, type UploadErgebnis, type Zustand } from "./lauf";
import { ladeKopplung, ladeZustand, speichereZustand } from "./speicher";
import { tzOffsetMin, type ServerAntwort, type WireBatch } from "./wire";

export type Trigger = "vordergrund" | "manuell" | "hintergrund" | "aufgabe";

/**
 * Budgets je Ausloeser. Der Hintergrund-Wecker hat nativ ein festes Fenster
 * von 25 Sekunden ab dem Ereignis — davon gehen Hermes-Start und die
 * Entprell-Wartezeit ab, bevor JS ueberhaupt dran ist.
 *
 * Die Summe zaehlt, nicht die Einzelposten: das Abfrage-Budget wird nur
 * ZWISCHEN Abfragen geprueft, die Upload-Frist gilt JE STUECK. Deshalb im
 * Hintergrund: kleine Abfragen (eine Abfrage kann das Budget hoechstens um
 * ihre eigene Dauer reissen), hoechstens EIN Stueck (2000 Samples = die
 * Teilungsgrenze), keine Typen-Auffrischung und keine Merkmale — beides
 * kostet je einen weiteren Upload, und beides holt der Vordergrund nach.
 * ── AN ECHTEN LAEUFEN NACHGERECHNET (16.09.2026) ─────────────────────────
 *
 * Die erste Aufteilung (7 s Abfragen / 6 s Upload) war an der falschen Stelle
 * knapp. Im Protokoll eines Testers scheiterten 5 von 9 Hintergrund-Laeufen,
 * ausnahmslos mit "Zeitueberschreitung nach 6 s" beim UPLOAD — zweimal davon
 * am selben Morgen kurz vor der Morgennachricht, die daraufhin auf einem
 * unvollstaendigen Stand rechnete.
 *
 * Die Laufdauern verraten die Aufteilung: 6399, 6594, 6610, 7436, 7823 ms bei
 * je 6000 ms Upload-Frist. Die ABFRAGEN brauchten also nur 0.4-1.8 s, das
 * 7-s-Budget wurde nie ausgeschoepft. Der Engpass ist der Upload — und zwar
 * nicht die Datenmenge (560 Samples scheiterten, 1875 gingen im Vordergrund
 * in 6.2 s KOMPLETT durch), sondern der kalte Server: um 03:50 und 05:18 ist
 * die Vercel-Function garantiert kalt.
 *
 * Deshalb umverteilt statt vergroessert: Abfragen 7 -> 5 s (mit Messreserve
 * ueber dem Dreifachen des Beobachteten), Upload 6 -> 12 s.
 *
 * Worst case neu: 5 s Abfragen + eine ueberziehende Abfrage + 12 s Upload
 * ~ 18 s, plus 1.5 s Entprellen und den JS-Start — gegen 25 s Fenster. Was
 * nicht passt, holt der naechste Vordergrund-Lauf oder die Aufgabe (lauf.ts
 * meldet "mehr da").
 */
type Budget = { zeitbudgetMs: number; uploadFristMs: number; maxSamplesJeLauf: number; abfrageLimit: number; typenAuffrischen: boolean; merkmale: boolean };
const BUDGET: Record<Trigger, Budget> = {
  vordergrund: { zeitbudgetMs: 90_000, uploadFristMs: 60_000, maxSamplesJeLauf: 20_000, abfrageLimit: 2000, typenAuffrischen: true, merkmale: true },
  manuell: { zeitbudgetMs: 90_000, uploadFristMs: 60_000, maxSamplesJeLauf: 20_000, abfrageLimit: 2000, typenAuffrischen: true, merkmale: true },
  hintergrund: { zeitbudgetMs: 5_000, uploadFristMs: 12_000, maxSamplesJeLauf: 2_000, abfrageLimit: 500, typenAuffrischen: false, merkmale: false },
  aufgabe: { zeitbudgetMs: 40_000, uploadFristMs: 30_000, maxSamplesJeLauf: 10_000, abfrageLimit: 2000, typenAuffrischen: false, merkmale: true },
};

/**
 * Was die App ueber sich selbst mitschickt — der Server zeigt es auf
 * /verbindungen und zaehlt daran die 90 Tage eines TestFlight-Builds
 * (web/lib/syncAppStand.ts: je Build der erste Kontakt).
 *
 * Die Build-Nummer kommt aus dem BINARY (CFBundleVersion), nicht aus der
 * Konfiguration: EAS vergibt sie beim Bauen (eas.json, appVersionSource
 * "remote"), in app.config.ts steht keine. Bis zum 07.12.2026 las diese
 * Stelle `expoConfig.ios.buildNumber` und schickte deshalb immer null. Der
 * Server kannte nur "0.1.1", zaehlte die 90 Tage seit dem ERSTEN Build dieser
 * Nummer (16.09.2026) und haette nach jedem Neubau weiter "laeuft ab" gemeldet
 * (in Produktion nachgesehen: bei allen vier Konten nur der Schluessel "0.1.1").
 */
export function appInfo(): WireBatch["app"] {
  const cfg = Constants.expoConfig;
  return {
    version: cfg?.version ?? "0.0.0",
    build: Application.nativeBuildVersion ?? cfg?.ios?.buildNumber ?? null,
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
/**
 * Gepackt schicken (komprimiere.ts); antwortet der Server mit 400 oder 415,
 * einmal ungepackt nachschicken — falls ein aelterer Stand oder ein Proxy
 * dazwischen gzip nicht lesen kann. RN schickt ein Uint8Array binaer
 * (convertRequestBody: base64 zum nativen Teil, dort dekodiert) — kein Blob,
 * den RN aus ArrayBuffern ohnehin nicht baut.
 */
async function sende(k: Kopplung, batch: WireBatch, signal: AbortSignal): Promise<Response> {
  const kopf = { "Content-Type": "application/json", Authorization: `Bearer ${k.token}` };
  const gepackt = gzipJson(batch);
  const res = await fetch(syncUrl(k), {
    method: "POST",
    headers: { ...kopf, "Content-Encoding": "gzip" },
    // Die fetch-Typen von RN kennen Uint8Array als Body nicht, die Laufzeit schon.
    body: gepackt as unknown as string,
    signal,
  });
  if (res.status !== 400 && res.status !== 415) return res;
  return fetch(syncUrl(k), { method: "POST", headers: kopf, body: JSON.stringify(batch), signal });
}

export async function upload(k: Kopplung, batch: WireBatch, fristMs = 60_000): Promise<UploadErgebnis> {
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
    return { ok: false, fehler: ctrl.signal.aborted ? `Zeitüberschreitung nach ${Math.round(fristMs / 1000)} s` : m.slice(0, 160) };
  } finally {
    clearTimeout(timer);
  }
}

let laufend: Promise<LaufErgebnis> | null = null;
const hoerer = new Set<(e: LaufErgebnis) => void>();
let nachbereiter: ((z: Zustand) => Promise<Zustand>) | null = null;

/** Benachrichtigung nach jedem Lauf — die Oberflaeche haengt sich hier ein. */
export function nachLauf(fn: (e: LaufErgebnis) => void): () => void {
  hoerer.add(fn);
  return () => hoerer.delete(fn);
}

/**
 * Laeuft INNERHALB der Sperre, bevor der Zustand gespeichert wird — fuer
 * Arbeit, die den Zustand aendert und mit dem naechsten Lauf nicht in ein
 * Rennen geraten darf (hintergrund.ts gleicht dort die Typenliste ab).
 */
export function setzeNachbereiter(fn: ((z: Zustand) => Promise<Zustand>) | null): void {
  nachbereiter = fn;
}

export function syncLaeuft(): boolean {
  return laufend !== null;
}

export type SyncOptionen = {
  zeitbudgetMs?: number;
  uploadFristMs?: number;
  maxSamplesJeLauf?: number;
  zusatz?: string;
  /** Der Lauf kommt von einem Hintergrund-Wecker — zaehlt ihn. */
  wecker?: boolean;
  /** Typen, die zuerst gelesen werden (die, deren Ereignis geweckt hat). */
  vorrang?: readonly string[];
};

/**
 * Ein Lauf. Laeuft schon einer, bekommt der Aufrufer dessen Ergebnis —
 * kein zweiter startet daneben.
 */
export function sync(trigger: Trigger, opt: SyncOptionen = {}): Promise<LaufErgebnis> {
  if (laufend) return laufend;
  laufend = (async () => {
    try {
      const [kopplung, geladen] = await Promise.all([ladeKopplung(), ladeZustand()]);
      const zustand: Zustand = opt.wecker
        ? { ...geladen, hintergrundWecker: geladen.hintergrundWecker + 1, letzterHintergrundAt: new Date().toISOString() }
        : geladen;
      const b = BUDGET[trigger];
      const ergebnis = await lauf({
        trigger,
        kopplung,
        zustand,
        hk: hkAdapter,
        upload,
        app: appInfo(),
        device: geraetInfo(),
        zeitbudgetMs: opt.zeitbudgetMs ?? b.zeitbudgetMs,
        uploadFristMs: opt.uploadFristMs ?? b.uploadFristMs,
        maxSamplesJeLauf: opt.maxSamplesJeLauf ?? b.maxSamplesJeLauf,
        abfrageLimit: b.abfrageLimit,
        typenAuffrischen: b.typenAuffrischen,
        merkmale: b.merkmale,
        zusatz: opt.zusatz,
        vorrang: opt.vorrang,
      });
      let z = ergebnis.zustand;
      if (nachbereiter) {
        try {
          z = await nachbereiter(z);
        } catch {
          // Der Nachbereiter darf den Lauf nicht kippen; der Zustand bleibt der des Laufs.
        }
      }
      await speichereZustand(z);
      const fertig: LaufErgebnis = { ...ergebnis, zustand: z };
      for (const fn of hoerer) {
        try {
          fn(fertig);
        } catch {
          // ein kaputter Hoerer darf den Lauf nicht kippen
        }
      }
      return fertig;
    } finally {
      laufend = null;
    }
  })();
  return laufend;
}
