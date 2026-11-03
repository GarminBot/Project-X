// Helfer fuer tests/kalenderEingeklappt.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert components/CalendarAccessPanel.tsx in drei Lagen und gibt das HTML
// als JSON aus. Laeuft unter tsx, weil die Komponente JSX ist und "@/"-Pfade
// nutzt (dasselbe Muster wie tests/garminPanelRender.mjs).
//
// Kein Netz: die Server-Aktionen werden nur importiert, nie aufgerufen. Ihre
// Module ziehen die Datenbank-Verbindung mit — nur die lokale, wie in jedem
// DB-Test, und sie wird hier nie benutzt. Das Garmin-SDK laesst sich unter tsx
// nicht laden (siehe garminPanelRender.mjs); kommt es ueber einen Import mit,
// liefert das Laden eine Attrappe.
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
const { default: CalendarAccessPanel } = await import("../components/CalendarAccessPanel.tsx");

const kalender = (id, name, readEnabled) => ({
  id,
  provider: "caldav",
  name,
  writable: true,
  readEnabled,
  includeTitles: false,
  writeTarget: false,
  raceSource: false,
  racePriority: "B",
  raceSport: null,
  termine: readEnabled ? 3 : 0,
  eintraege: [],
  zuletzt: "vor 5 Min",
  fehler: null,
});
const zwei = [kalender("k1", "Sichtprobe Arbeit", true), kalender("k2", "Sichtprobe Familie", false)];
const sportarten = [{ id: "laufen", label: "Laufsport" }];
const html = (props) => renderToStaticMarkup(createElement(CalendarAccessPanel, { sportarten, ...props }));

process.stdout.write(
  JSON.stringify({
    zu: html({ kalender: zwei }),
    offen: html({ kalender: zwei, offen: true }),
    leer: html({ kalender: [] }),
  }),
);
process.exit(0);
