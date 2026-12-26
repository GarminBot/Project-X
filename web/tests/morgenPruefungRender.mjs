// Der Helfer fuer tests/morgenPruefungAnsicht.test.mjs — KEIN Test (kein .test.mjs).
// Rendert das Streudiagramm und die Morgen-Karte in ihren Zustaenden. Die Karte importiert ihre
// Server-Aktion (nie aufgerufen); die Attrappen dafuer wie in tests/garminNennungRender.mjs.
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
const { default: Streu } = await import("../components/analytics/klartext/Streu.tsx");
const { default: MorgenKarte } = await import("../components/coach/MorgenKarte.tsx");

// Fuenf Einheiten auf einer Geraden, die sechste mit einem Ausreisser beim Puls.
const punkte = (ungeprueft) =>
  Array.from({ length: 6 }, (_, i) => ({ x: 5 + i / 10, y: i === 5 ? 170 : 140 + i, date: `2026-12-0${i + 1}`, titel: "Lauf", ungeprueft: i === 5 ? ungeprueft : null }));
const streu = (ungeprueft) =>
  renderToStaticMarkup(createElement(Streu, { punkte: punkte(ungeprueft), xLabel: "Tempo", yLabel: "Puls", xEinheit: "/km", yEinheit: "bpm", xFormat: "zahl0", yFormat: "zahl0", beschreibung: "Tempo gegen Puls" }));
const karte = (stand, offen = true) => renderToStaticMarkup(createElement(MorgenKarte, { datum: "2026-12-25", anfang: stand, offen }));
const ALLE = { muedigkeit: 1, muskelkater: 1, stress: 1, motivation: 1 };

process.stdout.write(
  JSON.stringify({
    streuGeprueft: streu(null),
    streuOffen: streu("Puls ungeprüft"),
    karteFrage: karte({ ...ALLE, nachfrage: ["motivation"] }),
    karteFertig: karte(ALLE),
    karteVorbei: karte({ ...ALLE, nachfrage: ["motivation"] }, false),
  }),
);
