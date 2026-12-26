// Der Helfer fuer tests/uhrAusDemText.test.mjs — KEIN Test (kein .test.mjs).
// Rendert die Einheiten-Karte von /plan. Sie importiert Server-Aktionen (nie aufgerufen); die Attrappen dafuer
// wie in tests/gedaechtnisProfilRender.mjs.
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
const { default: EinheitAufbau } = await import("../components/plan/EinheitAufbau.tsx");
const { baueAufbau } = await import("../lib/uhr/aufbau.ts");

const block = (durationMinutes, description) => [{ kind: "single", stepType: "interval", durationMinutes, description }];
const karte = (detail, plan) =>
  renderToStaticMarkup(createElement(EinheitAufbau, { vergangen: false, e: { id: "a", titel: "Einheit", detail, watchEligible: true, grob: false, outcome: null, uhrStrukturHinweis: null, aufbau: baueAufbau(plan) } }));

process.stdout.write(
  JSON.stringify({
    rahmen: karte("Vier Motos à 12 Min, Griffe locker halten.", { sport: "other", steps: block(90, "Motocross-Training"), nurRahmen: true }),
    locker: karte("50 Min locker.", { sport: "running", steps: block(50, "Locker") }),
  }),
);
process.exit(0);
