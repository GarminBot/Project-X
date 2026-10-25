// Helfer fuer tests/sportReihenfolge.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert den Uhr-Block (components/GarminPanel.tsx) und die Zonen
// (components/analytics/klartext/ZonenHeute.tsx) einmal fuer eine
// Radsport- und einmal fuer eine Laufsport-Reihenfolge und gibt das HTML als
// JSON aus. Laeuft unter tsx (JSX und "@/"-Pfade), mit derselben Attrappe fuer
// das Garmin-SDK wie tests/garminPanelRender.mjs — dort steht, warum.
import { readFileSync } from "node:fs";
import Module from "node:module";

const echtLaden = Module._load;
Module._load = function (anfrage, ...rest) {
  if (anfrage === "garmin-connect-sdk") return new Proxy({}, { get: (_, name) => (name === "__esModule" ? false : class {}) });
  return echtLaden.call(this, anfrage, ...rest);
};

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen die lokale Datenbank");

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: GarminPanel } = await import("../components/GarminPanel.tsx");
const { default: ZonenHeute } = await import("../components/analytics/klartext/ZonenHeute.tsx");
const { disziplinReihenfolge } = await import("../lib/sportreihe.ts");

const HEUTE = "2026-10-25";
// Das Radsport-Konto aus der Produktion (0240b3d0, nur lesend): VO2max Rad
// 56, Lauf 53.5, FTP 242 — dazu Lauf-Schwellen, Prognosen, Rekorde und
// Ausruestung beider Sportarten, damit jede Reihenfolge etwas zu ordnen hat.
const snap = {
  date: HEUTE,
  erfolgreich: ["Trainingsstatus"],
  fehlgeschlagen: [],
  leer: [],
  vo2maxRunning: 53.5,
  vo2maxCycling: 56,
  lactateThresholdHr: 171,
  lactateThresholdPace: 4.5,
  ftpWatts: 242,
  race5kSec: 1260,
  race10kSec: 2640,
  bestleistungen: [
    { typeId: 3, label: null, wert: 1290, einheit: "sekunden", datum: "2026-08-17" },
    { typeId: 8, label: null, wert: 114940, einheit: "meter", datum: "2026-08-30" },
    { typeId: 12, label: null, wert: 24000, einheit: "schritte", datum: "2026-07-01" },
  ],
  wochenblock: {
    schuhe: [
      { uuid: "s1", name: "Laufschuh Alpha", km: 420, typ: "shoes" },
      { uuid: "r1", name: "Rennvelo Beta", km: 8000, typ: "bike" },
    ],
  },
};
const settings = { lthrRun: 171, lthrRide: 160, thresholdPaceMinPerKm: 4.5, ftpWatts: 242 };

const ergebnis = {};
for (const sport of ["radsport", "laufsport"]) {
  const reihenfolge = disziplinReihenfolge(sport);
  ergebnis[`panel_${sport}`] = renderToStaticMarkup(createElement(GarminPanel, { snapshot: snap, heute: HEUTE, stand: null, zeitzone: "Europe/Zurich", reihenfolge }));
  ergebnis[`zonen_${sport}`] = renderToStaticMarkup(createElement(ZonenHeute, { settings, reihenfolge }));
}
process.stdout.write(JSON.stringify(ergebnis));
