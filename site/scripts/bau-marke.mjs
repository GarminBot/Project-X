// Schreibt VOR dem Bau einen Zeitstempel nach public/bau.txt.
//
// WARUM: Es ist von aussen nicht zu sehen, WELCHEN Befehl der Host
// ausfuehrt. Der Stripper laeuft dort auf keinem der drei verdrahteten Wege,
// obwohl der gebaute Commit nachweislich der neueste ist (<meta name="x-bau">)
// und vercel.json nachweislich gelesen wird (die Header sind live). Damit
// bleibt genau eine Unbekannte: der Build Command im Projekt.
//
// Dieses Skript beantwortet sie. Es haengt VORNE im npm-Skript "build" und
// schreibt nach public/ — Next kopiert das Verzeichnis beim Bauen nach out/,
// die Datei ist danach also unter /bau.txt abrufbar.
//
//   Frischer Zeitstempel unter /bau.txt  -> der Host fuehrt `npm run build`
//                                           aus, und dann MUSS auch der
//                                           Stripper laufen, der im selben
//                                           Skript steht.
//   Datei fehlt oder ist alt             -> der Host fuehrt einen anderen
//                                           Befehl aus (Dashboard-Override),
//                                           und genau der gehoert korrigiert.
//
// Das ist dieselbe Bauart wie public/ohne-js.txt: eine Frage, die sonst nur
// im Build-Log des Hosts steht, in einen Abruf verwandeln.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const zeit = new Date().toISOString().slice(0, 16).replace("T", " ");
const commit = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "lokal";

writeFileSync(
  path.join(SITE, "public", "bau.txt"),
  [
    `npm run build lief: ${zeit} UTC`,
    `Commit: ${commit}`,
    "",
    "Steht hier ein frischer Zeitstempel, fuehrt der Host das npm-Skript aus —",
    "dann muss auch ohne-js gelaufen sein, das im selben Skript steht.",
    "Fehlt die Datei oder ist sie alt, fuehrt er einen anderen Befehl aus.",
    "",
  ].join("\n"),
);

console.log(`bau-marke: ${zeit} UTC, Commit ${commit}`);
