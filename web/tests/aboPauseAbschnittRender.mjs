// Helfer fuer tests/aboKuendigung.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert den Abschnitt „Pause“ von /abo (components/AboPauseAbschnitt.tsx)
// in vier Lagen und gibt das HTML als JSON aus. Laeuft unter tsx, weil die
// Komponente JSX ist und "@/"-Pfade nutzt (dasselbe Muster wie
// tests/kalenderPanelRender.mjs). Die Server-Aktionen werden nur importiert,
// nie aufgerufen; ihre Module ziehen die lokale Datenbank-Verbindung mit, die
// hier nie benutzt wird.
import { readFileSync } from "node:fs";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen die lokale Datenbank");

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { AboPauseAbschnitt } = await import("../components/AboPauseAbschnitt.tsx");
const { mitternacht } = await import("../lib/aboPause.ts");

const ZONE = "Europe/Zurich";
const um = (iso) => mitternacht(iso, ZONE);
const JETZT = new Date("2026-12-01T09:00:00Z");
/** Pausiert vom 03.11.2026 bis 03.02.2027, 8 Tage haengen an (naechster Zahltag 11.02.2027). */
const PAUSE = {
  status: "trialing",
  bis: um("2027-02-11"),
  plan: "monat",
  kuendigt: false,
  subscriptionId: "sub_r",
  customerId: "cus_r",
  pauseAb: um("2026-11-03"),
  pauseBis: um("2027-02-03"),
};

const lagen = {
  offen: { abo: PAUSE, suche: {} },
  gekuendigt: { abo: { ...PAUSE, kuendigt: true }, suche: {} },
  gekuendigtAktivieren: { abo: { ...PAUSE, kuendigt: true }, suche: { aktivieren: "1" } },
  gekuendigtOhneTageAktivieren: { abo: { ...PAUSE, kuendigt: true, bis: um("2027-02-03") }, suche: { aktivieren: "1" } },
};

const html = {};
for (const [name, l] of Object.entries(lagen)) {
  html[name] = renderToStaticMarkup(createElement(AboPauseAbschnitt, { abo: l.abo, zone: ZONE, jetzt: JETZT, suche: l.suche }));
}
process.stdout.write(JSON.stringify(html), () => process.exit(0));
