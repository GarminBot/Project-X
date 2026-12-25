// Der Helfer fuer tests/messreihen.test.mjs — KEIN Test (kein .test.mjs).
// Rendert die Messreihen von /profil. Sie importieren die Server-Aktion zum Loeschen (nie
// aufgerufen); die Attrappen dafuer wie in tests/gedaechtnisProfilRender.mjs.
import { readFileSync } from "node:fs";
import Module from "node:module";

const echtLaden = Module._load;
Module._load = function (anfrage, ...rest) {
  if (anfrage === "garmin-connect-sdk") return new Proxy({}, { get: (_, name) => (name === "__esModule" ? false : class {}) });
  if (anfrage === "server-only") return {};
  return echtLaden.call(this, anfrage, ...rest);
};
for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen die lokale Datenbank");

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: Messreihen } = await import("../components/profil/Messreihen.tsx");

const werte = [
  { datum: "2026-10-18", groesse: "Magermasse", wert: 58, einheit: "kg" },
  { datum: "2026-10-25", groesse: "Magermasse", wert: 59, einheit: "kg" },
  { datum: "2026-10-25", groesse: "Laktat", wert: 2.2, einheit: "mmol/l" },
];
const zeige = (liste, koerperAus) => renderToStaticMarkup(createElement(Messreihen, { werte: liste, heute: "2026-10-31", koerperAus }));
process.stdout.write(JSON.stringify({ voll: zeige(werte, false), aus: zeige(werte, true), leer: zeige([], false) }));
