// Startet die Tests: npm test
//
//   npm test                              alle Dateien
//   npm test -- tests/abo.test.mjs        nur diese (auch mehrere, auch mit Muster)
//   npm test -- --test-concurrency=3      mit einer Option von Node, immer in der Form --name=wert
//
// Node liest eine Option nur VOR dem ersten Dateinamen, npm haengt sie hinten an. Bis zum 25.12.2026 stand
// "node … --test tests/**" direkt in package.json: "-- --test-concurrency=3" galt dort als weiterer Dateiname
// und wirkte nie, und "-- tests/abo.test.mjs" liess trotzdem die ganze Suite laufen.
import { spawnSync } from "node:child_process";
import { availableParallelism, freemem } from "node:os";
import { spuren } from "./spuren.mjs";

const istOption = (a) => a.startsWith("-");
const optionen = process.argv.slice(2).filter(istOption);
const dateien = process.argv.slice(2).filter((a) => !istOption(a));

if (!optionen.some((o) => o.startsWith("--test-concurrency"))) {
  optionen.push(`--test-concurrency=${spuren(availableParallelism(), freemem() / 2 ** 20)}`);
}

const { status, error } = spawnSync(
  process.execPath,
  [
    "--experimental-strip-types",
    "--import",
    "./tests/register.mjs",
    ...optionen,
    "--test",
    ...(dateien.length ? dateien : ["tests/**/*.test.mjs"]),
  ],
  { stdio: "inherit" },
);
if (error) throw error;
process.exitCode = status ?? 1;
