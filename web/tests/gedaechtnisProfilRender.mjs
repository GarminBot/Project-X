// Der Helfer fuer tests/gedaechtnisWerkzeug.test.mjs — KEIN Test (kein .test.mjs).
// Rendert die Gedaechtnis-Liste von /profil. Sie importiert die Server-Aktion zum Loeschen (nie
// aufgerufen); die Attrappen dafuer wie in tests/garminNennungRender.mjs.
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
// Die Liste rechnet mit der echten Uhr: hier steht sie auf dem Tag der Beispiele.
Date.now = () => Date.parse("2027-03-20T12:00:00Z");

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: Gedaechtnis } = await import("../components/profil/Gedaechtnis.tsx");

const e = (id, content, source, tag, felder = {}) => ({ id, content, source, createdAt: new Date(`${tag}T12:00:00Z`), art: null, urheber: null, thema: null, gueltigBis: null, ersetztAm: null, ersetztDurch: null, ...felder });
const liste = (eintraege) => renderToStaticMarkup(createElement(Gedaechtnis, { eintraege }));

process.stdout.write(
  JSON.stringify({
    beides: liste([
      e("a", "Montag ist Ruhetag", "aus-chat", "2027-03-10", { urheber: "athlet", thema: "Ruhetag" }),
      e("b", "[regel] Longrun am Samstag", "coach-memo", "2027-03-10"),
      e("c", "[ersetzt am 05.03.2027] Freitag ist Ruhetag", "coach-memo", "2027-02-10", { ersetztAm: "2027-03-05", ersetztDurch: "a" }),
      e("d", "Hallenbad geschlossen", "coach-memo", "2027-02-10", { gueltigBis: "2027-03-01" }),
      e("f", "Einstellungsänderung: FTP 250", "chat", "2027-01-10"),
    ]),
    leer: liste([]),
  }),
);
