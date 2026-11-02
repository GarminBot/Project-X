// Helfer fuer tests/finanzen.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert die Ansicht von /admin/marketing/finanzen
// (components/marketing/FinanzenAnsicht.tsx) mit der ECHTEN Lage aus
// lib/finanzenRepo.ts gegen die lokale Datenbank und gibt das HTML als JSON
// aus. Laeuft unter tsx (JSX und "@/"-Pfade). Zeitpunkt und Zeitraum kommen
// als Argumente: node --import tsx tests/finanzenRender.mjs <jetzt-iso> <zeitraum> [art]
import { readFileSync } from "node:fs";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen die lokale Datenbank");

const [jetztIso, zeitraum, art] = process.argv.slice(2);
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: FinanzenAnsicht, artAus } = await import("../components/marketing/FinanzenAnsicht.tsx");
const { ladeFinanzen } = await import("../lib/finanzenRepo.ts");

const lage = await ladeFinanzen({ zeitraum, jetzt: new Date(jetztIso) });
const nichts = async () => {};
const html = renderToStaticMarkup(
  createElement(FinanzenAnsicht, { lage, art: artAus(art), offen: 0, aktionen: { anlegen: nichts, beenden: nichts, loeschen: nichts } }),
);
process.stdout.write(JSON.stringify({ html }), () => process.exit(0));
