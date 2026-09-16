import type { NextConfig } from "next";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

/**
 * Die Website ist ein statischer Export: kein Server, keine Datenbank, kein
 * Cookie. Vercel liefert die Dateien aus `out/` aus. Alles, was nach einem
 * Server aussehen koennte (Weiterleitungen, Kopfzeilen), liegt deshalb in
 * vercel.json und nicht hier — `headers()` und `redirects()` werden bei
 * `output: "export"` still ignoriert, und ein Eintrag, der nichts tut, ist
 * schlimmer als keiner.
 *
 * outputFileTracingRoot zeigt auf das Repo, nicht auf site/: die Rechtstexte
 * werden beim Bauen aus ../web/content gelesen, und Next soll die zweite
 * package-lock.json der App nicht als Fehler werten.
 */
const config: NextConfig = {
  output: "export",
  trailingSlash: false,
  images: { unoptimized: true },
  outputFileTracingRoot: path.join(__dirname, ".."),
};

export default config;

/*
  Der letzte Schritt des Produktionsbaus: dem Export die Hydrierung abnehmen
  (scripts/ohne-js.mjs sagt, warum und was es kostet).

  WARUM HIER und nicht in package.json: an vier Deploys gemessen fuehrt der
  Host weder das build-Skript noch einen postbuild-Hook noch ein buildCommand
  aus vercel.json aus — die ausgelieferte Seite trug den Marker nie und blieb
  bei 172 KB, waehrend sie lokal 67 KB hatte. Die Next-Konfiguration wird
  dagegen von JEDEM geladen, der baut, egal ueber welchen Befehl.

  `process.on("exit")` statt eines Aufrufs hier oben: wenn diese Datei
  gelesen wird, gibt es noch keine HTML-Datei. Der Hook laeuft synchron beim
  Prozessende, und das Strippen ist synchron.

  Als Unterprozess statt als Import: ein `import()` waere asynchron und im
  exit-Hook damit wirkungslos.

  Die Phase steht an `process.argv`, nicht an NEXT_PHASE — die Variable ist
  in Next 16 beim Bauen nachweislich `undefined` (nachgemessen).
*/
try {
  // NICHT mehr "steht build in process.argv".
  //
  // Diese Bedingung war der Grund, warum der Hook bei Vercel nie gegriffen
  // hat: sie setzt voraus, dass jemand `next build` als Befehl aufruft.
  // Startet der Host Next programmatisch — und danach sieht es aus —, steht
  // in argv der Pfad seines eigenen Skripts, und der Hook wird gar nicht
  // erst registriert. Lokal war das unsichtbar, weil dort immer `next build`
  // getippt wird.
  //
  // Am 16.09. gemessen: Vercel baute nachweislich den aktuellen Commit
  // (<meta name="x-bau">), las nachweislich diese vercel.json (die Header
  // sind live) — und out/ohne-js.txt kam trotzdem als Platzhalter zurueck.
  //
  // Jetzt umgekehrt: registrieren, ausser es ist erkennbar der
  // Entwicklungsserver. Ob es etwas zu tun gibt, entscheidet der Hook selbst
  // am Dasein von out/ — das ist eine Tatsache statt einer Annahme darueber,
  // wie der Bau gestartet wurde.
  const istDev = process.argv.some((a) => a === "dev") || process.env.NODE_ENV === "development";
  const g = globalThis as Record<string, unknown>;
  if (!istDev && !g.__ohneJsHaengt) {
    g.__ohneJsHaengt = true;
    process.on("exit", (code) => {
      if (code !== 0) return; // ein gescheiterter Bau hat nichts aufzuraeumen
      // Kein Export, nichts zu tun — und vor allem keine Fehlermeldung bei
      // jedem Prozessende, das zufaellig die Konfiguration geladen hat.
      if (!existsSync(path.join(__dirname, "out"))) return;
      try {
        const r = spawnSync(process.execPath, [path.join(__dirname, "scripts", "ohne-js.mjs")], {
          encoding: "utf8",
          // Damit der Beleg in out/ohne-js.txt sagt, WELCHER der drei Wege
          // gegriffen hat. npm_lifecycle_event wird geleert, weil es sonst
          // vom aufrufenden `npm run build` geerbt wuerde und jeder Weg
          // gleich aussaehe.
          env: { ...process.env, OHNE_JS_AUS_HOOK: "1", npm_lifecycle_event: "" },
        });
        if (r.stdout) process.stdout.write(r.stdout);
        // Laut, aber ohne den fertigen Bau zu verwerfen: die Seite waere
        // dann schwer statt kaputt, und ein Waechter in tests/ faellt
        // ohnehin. Eine Optimierung darf keinen Deploy verhindern.
        if (r.status !== 0) process.stderr.write("ohne-js FEHLGESCHLAGEN:\n" + (r.stderr || "") + "\n");
      } catch (fehler) {
        process.stderr.write("ohne-js nicht ausfuehrbar: " + String(fehler) + "\n");
      }
    });
  }
} catch (fehler) {
  // Auch das Anhaengen selbst darf nicht scheitern: laeuft diese Datei in
  // einer Umgebung ohne process.argv oder ohne Ereignisse, soll der Bau
  // trotzdem durchlaufen — nur eben mit Skripten.
  console.error("ohne-js liess sich nicht anhaengen:", fehler);
}
