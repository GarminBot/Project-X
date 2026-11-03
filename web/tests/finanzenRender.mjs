// Helfer fuer tests/finanzen.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert die Ansicht von /admin/marketing/finanzen
// (components/marketing/FinanzenAnsicht.tsx) mit der ECHTEN Lage aus
// lib/finanzenRepo.ts gegen die lokale Datenbank und gibt das HTML als JSON
// aus. Laeuft unter tsx (JSX und "@/"-Pfade). Zeitpunkt und Zeitraum kommen
// als Argumente: node --import tsx tests/finanzenRender.mjs <jetzt-iso> <zeitraum> [art] [szenario-json]
//
// Das Szenario sagt, was Stripe und OpenRouter antworten (tests/finanzenFakes.mjs):
//   { stripe: { key, zeilen: [bt…] } | { key, fehler: "Text" } | null,
//     openrouter: { usage_monthly } | { status } | null }
// Ohne Szenario sind beide nicht eingerichtet — nie ein echter Aufruf.
import { readFileSync } from "node:fs";

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen die lokale Datenbank");

const [jetztIso, zeitraum, art, szenarioText] = process.argv.slice(2);
const szenario = szenarioText ? JSON.parse(szenarioText) : {};
const { bt, fakeStripe, fakeOpenRouter, setzeStripeUmgebung } = await import("./finanzenFakes.mjs");
const { setzeStripeClientFuerTest } = await import("../lib/stripe.ts");
if (szenario.stripe) {
  setzeStripeUmgebung(szenario.stripe.key);
  const fehler = szenario.stripe.fehler ? new Error(szenario.stripe.fehler) : null;
  setzeStripeClientFuerTest(fakeStripe((szenario.stripe.zeilen ?? []).map(bt), { fehler }).client, szenario.stripe.key);
} else {
  setzeStripeUmgebung(null);
}
if (szenario.openrouter) {
  process.env.OPENROUTER_API_KEY = "sk-or-test";
  fakeOpenRouter(szenario.openrouter);
} else {
  delete process.env.OPENROUTER_API_KEY;
}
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
