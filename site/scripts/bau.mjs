// Der ganze Produktionsbau in EINEM Node-Prozess: Marke, next build, Stripper.
//
// WARUM NICHT ALS SHELL-KETTE: an einem Deploy vom 16.09. gemessen laeuft bei
// Vercel der ERSTE Befehl einer `a && b && c`-Kette (die Bau-Marke landete
// live unter /bau.txt, mit dem richtigen Commit), der DRITTE aber nicht (der
// Stripper hinterliess weder seinen Beleg noch seinen Fehler). Dazwischen
// steht `next build`. Woran die Kette dort bricht, ist von aussen nicht
// einsehbar — sichtbar ist nur, dass sie bricht.
//
// Ein Node-Prozess hat dieses Problem nicht: was hier nach dem Bau steht,
// laeuft nach dem Bau. Es gibt keine Shell, die etwas abschneiden koennte,
// und keinen Exit-Code, den jemand anders auswertet als wir.
//
// DER BAU SELBST ENTSCHEIDET UEBER ERFOLG. Scheitert `next build`, endet
// dieses Skript mit demselben Code — ein kaputter Bau soll ein kaputter Bau
// bleiben. Scheitert nur der Stripper, ist das KEIN Grund, den Deploy zu
// verwerfen: die Seite ist dann schwer statt kaputt, und out/ohne-js.txt
// sagt warum.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const node = (datei) => spawnSync(process.execPath, [path.join(SITE, "scripts", datei)], { stdio: "inherit", cwd: SITE });

// 1. Die Marke VOR dem Bau — Next kopiert public/ nach out/.
node("bau-marke.mjs");

// 2. Der Bau. `next` ueber den Paket-Einstieg statt ueber die Shell, damit
//    kein Interpreter dazwischensteht.
const next = spawnSync(process.execPath, [path.join(SITE, "node_modules", "next", "dist", "bin", "next"), "build"], {
  stdio: "inherit",
  cwd: SITE,
});
if (next.status !== 0) {
  console.error(`bau: next build endete mit ${next.status} — abgebrochen.`);
  process.exit(next.status ?? 1);
}

// 3. Der Stripper. Ein Fehlschlag wird laut, bricht aber nichts ab.
const strip = node("ohne-js.mjs");
if (strip.status !== 0) {
  console.error("bau: ohne-js ist gescheitert — die Seite bleibt schwer. Der Grund steht in out/ohne-js.txt.");
}

console.log("bau: fertig.");
