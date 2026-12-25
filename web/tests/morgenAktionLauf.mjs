// Der Helfer fuer tests/morgenPruefung.test.mjs — KEIN Test (kein .test.mjs).
// Ruft die Server-Aktion der Morgen-Karte als angemeldeter Athlet auf: node … <userId> <JSON-Liste der Argumente>.
// Ersetzt sind nur die Anmeldung und das Neuzeichnen der Seiten; gespeichert wird in der lokalen Datenbank.
import { readFileSync } from "node:fs";
import Module from "node:module";

const [, , userId, schritte] = process.argv;
const echtLaden = Module._load;
Module._load = function (anfrage, ...rest) {
  if (anfrage === "garmin-connect-sdk") return new Proxy({}, { get: (_, name) => (name === "__esModule" ? false : class {}) });
  if (anfrage === "server-only") return {};
  if (anfrage === "next/cache") return { ...echtLaden.call(this, anfrage, ...rest), revalidatePath: () => {} };
  if (anfrage === "./auth") return { ...echtLaden.call(this, anfrage, ...rest), requireUser: async () => ({ sub: userId }) };
  return echtLaden.call(this, anfrage, ...rest);
};
for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen die lokale Datenbank");

const { setzeMorgenItemAction } = await import("../lib/actions.ts");
const antworten = [];
for (const s of JSON.parse(schritte)) antworten.push(await setzeMorgenItemAction(...s));
process.stdout.write(`\n@@${JSON.stringify(antworten)}`);
process.exit(0);
