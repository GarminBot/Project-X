// Das Widget mit Daten versorgen — nur iPhone (src/einstieg.ios.ts).
//
// Das Widget selbst hat kein Netz und kein Token (widgets/SniixxWidget.tsx).
// Die App holt den Plan beim Server (web/app/api/connections/apple-health/
// widget), baut daraus die Zeitleiste (widgetDaten.ts) und legt sie in die
// App-Gruppe, aus der die Widget-Erweiterung liest.
//
// ── WANN ───────────────────────────────────────────────────────────────────
//
//   Oeffnen / Vordergrund   sofort, hoechstens einmal pro Minute
//   nach jedem Sync-Lauf    im Vordergrund wie oben; im Hintergrund
//                           hoechstens alle 30 Minuten (HealthKit weckt die
//                           App bei einer Uhr dutzendfach am Tag)
//
// Gezaehlt wird ab dem letzten ERFOLG: ein gescheiterter Abruf (Funkloch,
// kalter Server) blockiert den naechsten Anlass nicht. Scheitert er, bleibt
// die alte Zeitleiste stehen — sie reicht zehn Tage (WIDGET_TAGE im Server).
//
// ── NICHTS DARF DEN SYNC KIPPEN ────────────────────────────────────────────
//
// Der Abruf laeuft NACH dem Lauf (nachLauf), ausserhalb der Sperre, mit
// eigener Frist. Im Hintergrund kann iOS die App mitten im Abruf anhalten —
// dann eben ohne neues Widget. Und das Widget-Modul wird erst hier und mit
// `import()` geladen: fehlt das native Modul (ein Entwicklungs-Build von vor
// dem Widget), faellt nur das Widget weg, nicht die App.

import { AppState } from "react-native";
import { widgetUrl } from "./kopplung";
import { ladeKopplung } from "./speicher";
import { nachLauf } from "./sync";
import { HINWEIS_NICHT_GEKOPPELT, hinweisProps, widgetAntwortAus, zeitleiste, type Seite, type WidgetProps } from "./widgetDaten";

type Anlass = "vordergrund" | "hintergrund";

const ABSTAND_MS: Record<Anlass, number> = { vordergrund: 60_000, hintergrund: 30 * 60_000 };
/** Im Hintergrund knapp: das 25-s-Fenster von HealthKit ist nach dem Lauf schon angebrochen. */
const FRIST_MS: Record<Anlass, number> = { vordergrund: 15_000, hintergrund: 8_000 };

type WidgetModul = typeof import("../widgets/SniixxWidget");
let modul: Promise<WidgetModul["default"] | null> | null = null;

function widget(): Promise<WidgetModul["default"] | null> {
  modul ??= import("../widgets/SniixxWidget").then(
    (m) => m.default,
    () => null,
  );
  return modul;
}

let letzterErfolg = 0;
let laeuft: Promise<void> | null = null;

/**
 * Die Seite, die gerade zu sehen ist (der juengste Eintrag, der schon
 * begonnen hat) — damit ein Neuladen am selben Tag nicht auf "Heute"
 * zurueckspringt, waehrend jemand den Wettkampf offen hat.
 */
async function aktuelleSeite(w: NonNullable<Awaited<ReturnType<typeof widget>>>): Promise<Seite> {
  try {
    const jetzt = Date.now();
    const laufend = (await w.getTimeline()).filter((e) => e.date.getTime() <= jetzt).sort((a, b) => b.date.getTime() - a.date.getTime())[0];
    const s = (laufend?.props as Partial<WidgetProps> | undefined)?.seite;
    return s === 1 || s === 2 ? s : 0;
  } catch {
    return 0;
  }
}

async function hole(anlass: Anlass): Promise<void> {
  const w = await widget();
  if (!w) return;
  const k = await ladeKopplung();
  if (!k) {
    w.updateSnapshot(hinweisProps(HINWEIS_NICHT_GEKOPPELT));
    return;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FRIST_MS[anlass]);
  try {
    const res = await fetch(widgetUrl(k), { headers: { Authorization: `Bearer ${k.token}`, Accept: "application/json" }, signal: ctrl.signal });
    if (res.status === 401) {
      // Das Token gilt beim Server nicht mehr (in Sniixx getrennt) — das sagt auch der naechste Sync.
      w.updateSnapshot(hinweisProps(HINWEIS_NICHT_GEKOPPELT));
      return;
    }
    if (!res.ok) return;
    const antwort = widgetAntwortAus(await res.json());
    if (!antwort) return;
    const jetzt = new Date();
    const eintraege = zeitleiste(antwort, jetzt);
    const seite = await aktuelleSeite(w);
    if (eintraege.length > 0 && eintraege[0].props.heute) eintraege[0] = { ...eintraege[0], props: { ...eintraege[0].props, seite } };
    w.updateTimeline(eintraege);
    letzterErfolg = Date.now();
  } finally {
    clearTimeout(timer);
  }
}

/** Plan fuers Widget neu holen — mit Mindestabstand, nie zwei Abrufe gleichzeitig. */
export function aktualisiereWidget(anlass: Anlass): Promise<void> {
  if (laeuft) return laeuft;
  if (Date.now() - letzterErfolg < ABSTAND_MS[anlass]) return Promise.resolve();
  laeuft = hole(anlass)
    .catch(() => {
      // Netz, Zeitueberschreitung, kaputte Antwort: das Widget behaelt den letzten Stand.
    })
    .finally(() => {
      laeuft = null;
    });
  return laeuft;
}

/** Nach dem Entkoppeln: kein Plan mehr im Widget. */
export async function widgetEntkoppelt(): Promise<void> {
  letzterErfolg = 0;
  try {
    (await widget())?.updateSnapshot(hinweisProps(HINWEIS_NICHT_GEKOPPELT));
  } catch {
    // ohne Widget nichts zu tun
  }
}

let gestartet = false;

/** Beim Prozessstart (src/einstieg.ios.ts): nach jedem Lauf und bei jedem Oeffnen nachladen. */
export function starteWidget(): void {
  if (gestartet) return;
  gestartet = true;
  nachLauf((e) => {
    const vorn = e.eintrag.trigger === "vordergrund" || e.eintrag.trigger === "manuell";
    void aktualisiereWidget(vorn ? "vordergrund" : "hintergrund");
  });
  AppState.addEventListener("change", (s) => {
    if (s === "active") void aktualisiereWidget("vordergrund");
  });
  if (AppState.currentState === "active") void aktualisiereWidget("vordergrund");
}
