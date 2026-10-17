// Helfer fuer tests/garminVo2max.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert components/GarminPanel.tsx fuer einige Schnappschuesse und gibt das
// HTML als JSON aus. Laeuft unter tsx, weil die Komponente JSX ist und
// "@/"-Pfade nutzt — der Test-Loader des Projekts (tests/hook.mjs) kann beides
// nicht (dasselbe Muster wie tests/marketingBildRender.mjs).
//
// Kein Netz, keine Datenbank: die Komponente bekommt fertige Schnappschuesse,
// und Garmin wird nie gefragt.
//
// Das Garmin-SDK laesst sich unter tsx nicht laden: tsx behandelt die
// .ts-Dateien als CommonJS, das SDK exportiert aber nur fuer "import"
// (ERR_PACKAGE_PATH_NOT_EXPORTED). `--conditions=import` loest das, bricht
// dafuer `pg`. Die Komponente braucht aus dem SDK nichts — es kommt nur ueber
// lib/garminMetrics.ts mit (GarminRateLimitError). Deshalb liefert das Laden
// hier fuer genau dieses Paket eine Attrappe, in der jeder Name eine leere
// Klasse ist.
import { readFileSync } from "node:fs";
import Module from "node:module";

const echtLaden = Module._load;
Module._load = function (anfrage, ...rest) {
  if (anfrage === "garmin-connect-sdk") return new Proxy({}, { get: (_, name) => (name === "__esModule" ? false : class {}) });
  return echtLaden.call(this, anfrage, ...rest);
};

// garminMetrics zieht die Datenbank-Verbindung mit (ueber garminConnect) —
// nur die lokale, wie in jedem DB-Test, und sie wird hier nie benutzt.
for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen die lokale Datenbank");

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: GarminPanel } = await import("../components/GarminPanel.tsx");

const HEUTE = "2026-10-17";
const snap = (vo2) => ({ date: HEUTE, erfolgreich: ["Trainingsstatus"], fehlgeschlagen: [], leer: [], ...vo2 });

const faelle = {
  // Noe nach der Korrektur: nur die Rad-VO2max ist belegt.
  nurRad: snap({ vo2maxRunning: null, vo2maxCycling: 55.5 }),
  nurLauf: snap({ vo2maxRunning: 52.9, vo2maxCycling: null }),
  // Noe, wie Garmin ihn am 17.10. lieferte: Lauf gleich Rad, letzter Lauf 23.08.
  gleich: snap({ vo2maxRunning: 55.4, vo2maxCycling: 55.4, letzterLauf: "2026-08-23" }),
  beide: snap({ vo2maxRunning: 50.6, vo2maxCycling: 47.8 }),
  keine: snap({ vo2maxRunning: null, vo2maxCycling: null, restingHr: 48 }),
};

const ergebnis = {};
for (const [name, s] of Object.entries(faelle)) {
  ergebnis[name] = renderToStaticMarkup(createElement(GarminPanel, { snapshot: s, heute: HEUTE, stand: null, zeitzone: "Europe/Zurich" }));
}
process.stdout.write(JSON.stringify(ergebnis));
