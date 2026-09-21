// Was der statische Export zusagt (AUFTRAG-MARKETING-SEITE.md, Abschnitt 7).
//
// Zwei Zusagen, die beide still brechen koennen:
//
// 1. Die Website kommt OHNE Skript aus. scripts/ohne-js.mjs nimmt dem Export
//    nach dem Bauen die Hydrierung ab — das ist nur so lange richtig, wie
//    keine Komponente den Browser braucht. Ein "use client" wuerde den
//    Aufklapper oder Knopf tot machen, ohne dass irgendwo ein Fehler
//    erscheint: der Bau laeuft durch, die Seite sieht gleich aus, und erst
//    der Besucher merkt, dass nichts reagiert. Das Skript bricht deshalb
//    selbst ab, und dieser Test haelt dieselbe Bedingung schon vorher fest.
//
// 2. Eine Seite hat EINE Adresse. Das `<link rel="canonical">` im Seitenkopf
//    und der Eintrag in sitemap.xml muessen Zeichen fuer Zeichen dasselbe
//    sagen — sonst sind es fuer ein Suchprogramm zwei Kandidaten derselben
//    Seite, und es entscheidet selbst, welcher zaehlt. Beide lesen deshalb
//    `kanonisch()` aus lib/app.ts.
//
// WAS DIESE DATEI NICHT PRUEFT: ob der Host den Bau wirklich so ausfuehrt,
// wie vercel.json es vorgibt. Der Build Command steht seit dem 16.09. im
// Repo statt nur im Dashboard, womit er wenigstens sichtbar und versioniert
// ist — ob er greift, sagt allein die ausgelieferte Seite. Dafuer gibt es
// zwei Messpunkte, die sich gegenseitig ergaenzen: der Marker im <head> und
// die Datei /ohne-js.txt. Steht der Zeitstempel in der Datei, aber kein
// Marker in der Seite, dann lief der Stripper und der Host serviert das HTML
// von woanders. Steht in der Datei noch der Platzhalter, lief er nicht.
// Vorher war beides von aussen dasselbe Bild.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = path.join(SITE, "out");
const NEXT_APP = path.join(SITE, ".next", "server", "app");
const gebaut = existsSync(OUT) && existsSync(path.join(OUT, "sitemap.xml"));
const ohneBau = gebaut ? false : "out/ fehlt — erst `npm run build`";

function quellen(wurzel, treffer = []) {
  if (!existsSync(wurzel)) return treffer;
  for (const n of readdirSync(wurzel)) {
    const p = path.join(wurzel, n);
    if (statSync(p).isDirectory()) quellen(p, treffer);
    else if (p.endsWith(".ts") || p.endsWith(".tsx")) treffer.push(p);
  }
  return treffer;
}

const ALLE_QUELLEN = ["app", "components", "lib"].flatMap((d) => quellen(path.join(SITE, d)));
const lies = (rel) => readFileSync(path.join(SITE, rel), "utf8");
const kurz = (p) => path.relative(SITE, p).split(path.sep).join("/");

test("keine Komponente braucht den Browser — sonst nimmt ohne-js.mjs ihr die Hydrierung", () => {
  const client = ALLE_QUELLEN.filter((p) => /^\s*["']use client["']/m.test(readFileSync(p, "utf8"))).map(kurz);
  assert.deepEqual(
    client,
    [],
    `Diese Dateien brauchen den Browser: ${client.join(", ")}. Entweder serverseitig loesen, ` +
      `oder scripts/ohne-js.mjs aus next.config.ts nehmen — sonst ist der Aufklapper tot.`,
  );
});

test("der Stripper wird auf beiden Wegen gerufen", () => {
  // ZWEI Wege, und das ist Absicht. Der exit-Hook in next.config.ts wirkt
  // bei jedem `next build`, egal wer ihn startet — auch lokal. Der
  // buildCommand in vercel.json ruft das Skript als eigenen Prozess danach;
  // er ist der einzige der beiden, der im Repo sichtbar ist und nicht davon
  // abhaengt, wie der Host Next startet.
  //
  // Frueher stand hier die Zusage "genau EINMAL", weil ein zweiter Lauf zwei
  // Marker uebereinander geschrieben haette. Das ist seit der Idempotenz
  // (siehe naechster Test) kein Grund mehr — und die Zusage war der Sache
  // nach ohnehin falsch: was zaehlt, ist dass der Export am Ende sauber ist,
  // nicht auf welchem Weg.
  const cfg = lies("next.config.ts");
  assert.ok(cfg.includes('"scripts", "ohne-js.mjs"'), "next.config.ts ruft den Stripper");
  assert.ok(cfg.includes('process.on("exit"'), "und zwar am Ende des Baus, wenn die HTML da ist");
  // AUSDRUECKLICH NICHT an process.argv. Genau diese Bedingung hat den Hook
  // bei Vercel wirkungslos gemacht: sie setzt voraus, dass jemand
  // `next build` als BEFEHL aufruft. Startet der Host Next programmatisch,
  // steht in argv sein eigener Pfad, und der Hook wird nie registriert —
  // lokal unsichtbar, weil dort immer `next build` getippt wird.
  assert.ok(
    !/process\.argv\.some\(\(a\) => a === "build"\)/.test(cfg),
    'der Hook haengt wieder an argv "build" — dann greift er beim Host nicht',
  );
  assert.ok(cfg.includes('a === "dev"'), "der Entwicklungsserver ist ausgenommen");
  assert.ok(cfg.includes('existsSync(path.join(__dirname, "out"))'), "und ohne Export tut der Hook still nichts");

  // Das npm-Skript ist der Weg, auf dem ALLES zusammenlaeuft: Bau-Marke,
  // Bau, Stripper. Am 16.09. gemessen, dass weder der exit-Hook noch ein
  // eigener buildCommand beim Host gegriffen haben — also fuehren jetzt
  // beide uebrigen Wege hierher.
  const pkg = JSON.parse(lies("package.json"));
  assert.equal(
    pkg.scripts.build,
    "node scripts/bau.mjs",
    "der Bau laeuft nicht ueber den Wrapper — eine Shell-Kette bricht beim Host nach `next build` ab",
  );
  assert.equal(pkg.scripts.postbuild, undefined, "kein postbuild-Hook: den fuehrt der Host nachweislich nicht aus");

  // KEINE SHELL-KETTE. Am 16.09. gemessen: bei Vercel lief der ERSTE Befehl
  // einer `a && b && c`-Kette (die Bau-Marke kam live an), der DRITTE nicht
  // (der Stripper hinterliess weder Beleg noch Fehler). Dazwischen steht
  // `next build`. In einem Node-Prozess gibt es diese Bruchstelle nicht.
  const bau = lies("scripts/bau.mjs");
  for (const s of ["bau-marke.mjs", "ohne-js.mjs"]) {
    assert.ok(bau.includes(s), `der Wrapper ruft ${s} nicht`);
  }
  assert.ok(bau.indexOf("bau-marke.mjs") < bau.indexOf('"build"'), "die Marke muss VOR dem Bau laufen, sonst landet sie nicht in out/");
  assert.ok(bau.indexOf('"build"') < bau.indexOf("ohne-js.mjs"), "der Stripper muss NACH dem Bau laufen, sonst gibt es keine HTML");
  // Ein gescheiterter Bau bleibt gescheitert; ein gescheiterter Stripper
  // nicht — die Seite waere dann schwer statt kaputt.
  assert.match(bau, /process\.exit\(next\.status/, "ein gescheiterter next build bricht den Bau nicht ab");

  const vercel = JSON.parse(lies("vercel.json"));
  assert.equal(
    vercel.buildCommand,
    "npm run build",
    "vercel.json zeigt nicht auf das npm-Skript — dann laufen zwei verschiedene Befehle, je nachdem wer baut",
  );

  // KEIN Next-Builder. Am 16.09. gemessen: unser Bau laeuft beim Host, und
  // die Nachbearbeitung von out/ erreichte die Auslieferung trotzdem nicht —
  // die live ausgelieferte /ohne-js.txt war die Fassung aus public/. Der
  // Next-Builder erzeugt den Export also NACH unserem Build Command neu.
  assert.equal(vercel.framework, null, "mit einem Framework-Preset baut Vercel nach uns nochmal");
  assert.equal(vercel.outputDirectory, "out", "ohne outputDirectory weiss ein Datei-Uploader nicht, was er nehmen soll");
});

test("ohne Next-Builder haengt jede Adresse an cleanUrls und einer .html", { skip: ohneBau }, () => {
  // Der Next-Builder hat das Routing bisher mitgebracht. Faellt er weg, ist
  // `/preise` nur dann erreichbar, wenn cleanUrls gesetzt ist UND
  // out/preise.html existiert. Dieser Test haelt beides zusammen fest —
  // sonst faellt es erst live auf, und zwar auf JEDER Seite gleichzeitig.
  const vercel = JSON.parse(lies("vercel.json"));
  assert.equal(vercel.cleanUrls, true, "ohne cleanUrls waere /preise ein 404 und nur /preise.html erreichbar");
  assert.equal(vercel.trailingSlash, false, "muss next.config.ts spiegeln — die kanonischen Adressen sind ohne Schraegstrich");

  const sitemap = [...readFileSync(path.join(OUT, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const fehlt = sitemap.filter((u) => {
    const pfad = new URL(u).pathname;
    const datei = pfad === "/" ? "index.html" : pfad.slice(1) + ".html";
    return !existsSync(path.join(OUT, datei));
  });
  assert.deepEqual(fehlt, [], `fuer diese Adressen gibt es keine .html im Export: ${fehlt.join(", ")}`);

  // Und die 404-Seite, die ein Datei-Uploader von sich aus nimmt.
  assert.ok(existsSync(path.join(OUT, "404.html")), "ohne out/404.html zeigt der Host seine eigene Fehlerseite");
});

test("zweimal laufen aendert nichts — sonst stuenden zwei Marker uebereinander", { skip: ohneBau }, async () => {
  // AUSGEFUEHRT, nicht im Quelltext gelesen: seit der Stripper von zwei
  // Wegen gerufen wird, ist Idempotenz keine Eigenschaft mehr, die man
  // behaupten darf. Ein zweiter Lauf darf weder einen zweiten Marker
  // schreiben noch sonst etwas aendern.
  const { ohneJs } = await import("../scripts/ohne-js.mjs");
  const seite = path.join(OUT, "preise.html");
  const vorher = readFileSync(seite, "utf8");

  // Der Lauf arbeitet auf dem ECHTEN Export — anders ist Idempotenz nicht zu
  // messen. Deshalb wird der Zustand danach in jedem Fall zurueckgeschrieben:
  // faellt dieser Test, darf er nicht den Export beschaedigen und damit jeden
  // weiteren Lauf vergiften. (Genau das ist beim Bauen einmal passiert.)
  let nachher;
  try {
    ohneJs();
    nachher = readFileSync(seite, "utf8");
  } finally {
    writeFileSync(seite, vorher);
  }

  assert.equal(nachher, vorher, "der zweite Lauf hat die Seite veraendert");
  assert.equal((nachher.match(/<!-- ohne-js /g) ?? []).length, 1, "der Marker steht nicht genau einmal da");
});

test("der Beleg liegt als abrufbare Datei im Export", { skip: ohneBau }, () => {
  // public/ohne-js.txt ist der Platzhalter, out/ohne-js.txt der Beleg. Der
  // Umweg ueber public/ ist noetig, damit der Pfad im Manifest steht: ein
  // Host, der nur ausliefert was er kennt, wuerde eine erst nachtraeglich
  // erzeugte Datei sonst mit 404 beantworten — und dann waere die Diagnose
  // selbst die Unbekannte.
  const platzhalter = lies("public/ohne-js.txt");
  assert.ok(platzhalter.includes("NICHT gelaufen"), "der Platzhalter sagt, was sein Dasein bedeutet");

  const beleg = readFileSync(path.join(OUT, "ohne-js.txt"), "utf8");
  assert.ok(beleg.startsWith("ohne-js ist gelaufen:"), "der Platzhalter wurde nicht ueberschrieben");
  assert.match(beleg, /Commit: {2,}\S/, "der Beleg nennt den gebauten Commit");
  assert.ok(!/[^\x00-\x7F]/.test(beleg), "der Beleg bleibt ASCII — er wird per curl gelesen, teils ohne Zeichensatz");
});

test("der Stripper bearbeitet beide Verzeichnisse, in die Next schreibt", () => {
  // Gemessen, nicht vermutet: die Live-Seite war Zeichen fuer Zeichen die
  // Fassung aus .next/server/app/, waehrend out/ laengst sauber war.
  const src = lies("scripts/ohne-js.mjs");
  assert.ok(src.includes('path.join(SITE, "out")'), "out/ wird bearbeitet");
  assert.ok(src.includes('path.join(SITE, ".next", "server", "app")'), ".next/server/app/ wird bearbeitet");
});

test("jede kanonische Adresse kommt aus kanonisch() — auch die der Sitemap", () => {
  // Wer `canonical:` schreibt, muss die Funktion benutzen. Ein roher Pfad
  // wuerde von Next gegen metadataBase normalisiert, und genau dabei
  // verliert die Startseite ihren Schraegstrich.
  const roh = [];
  for (const p of ALLE_QUELLEN) {
    for (const z of readFileSync(p, "utf8").split("\n")) {
      if (!/canonical\s*:/.test(z)) continue;
      if (!z.includes("kanonisch(")) roh.push(`${kurz(p)}: ${z.trim()}`);
    }
  }
  assert.deepEqual(roh, [], `canonical ohne kanonisch(): ${roh.join(" | ")}`);
  assert.ok(lies("app/sitemap.ts").includes("url: kanonisch(s.pfad)"), "die Sitemap baut ihre Adressen selbst");
});

test("keine kanonische Adresse endet auf einem Schraegstrich", () => {
  // Gelesen statt ausgefuehrt: die Website hat keinen Loader fuer .ts in
  // node:test. Geprueft wird die Regel, die im Export nachmessbar ist —
  // Next schreibt das canonical nach `trailingSlash: false`, die Sitemap
  // muss also derselben Form folgen.
  const src = lies("lib/app.ts");
  assert.ok(src.includes("export function kanonisch(pfad: string): string"), "kanonisch() gibt es");
  assert.ok(src.includes('.replace(/\\/+$/, "")'), "der Schraegstrich am Ende faellt weg");
  assert.ok(!src.includes('${siteUrl()}/`'), "auch die Wurzel bekommt keinen angehaengt");
});

// --- Der Beweis am gebauten Export. Ohne out/ gibt es nichts zu messen; die
// --- Zusagen darueber gelten trotzdem, sie sind oben am Quelltext gehalten.
test("der Export laedt genau ein Skript, das eigene — kein fremdes, auch nicht auf Vorrat, in keinem der beiden Verzeichnisse", { skip: ohneBau }, () => {
  // Beides zaehlt: ein <script>-Tag fuehrt es aus, ein <link as="script">
  // holt es nur — kostet aber dieselbe Bandbreite fuer etwas, das niemand
  // je ausfuehrt. Genau daran hat Lighthouse 17 KB gemessen, nachdem die
  // Tags schon weg waren.
  //
  // Und beide Verzeichnisse, weil die Live-Seite nach dem ersten Deploy die
  // Fassung aus .next servierte, waehrend out/ sauber war.
  //
  // Seit dem 21.09.2026 bleibt GENAU EINES: /bewegung.js aus public/, das
  // handgeschriebene Skript fuer Einblenden und Zaehler (tests/design.test.mjs
  // misst seine Groesse und Reinheit). Es steht einmal je Seite, als defer.
  const eigenes = /<script src="\/bewegung\.js" defer(?:="")?><\/script>/g;
  // _global-error.html ist Nexts eigene Notseite fuer einen Fehler IM
  // Layout — sie wird ohne unser Layout gerendert, traegt also weder Kopf
  // noch Skript, und wird nie ausgeliefert (out/ enthaelt sie nicht).
  const seiten = [OUT, NEXT_APP]
    .filter(existsSync)
    .flatMap((w) =>
      readdirSync(w)
        .filter((n) => n.endsWith(".html") && n !== "_global-error.html")
        .map((n) => {
          const t = readFileSync(path.join(w, n), "utf8");
          const eigene = (t.match(eigenes) ?? []).length;
          const fremde = (t.match(/<script/g) ?? []).length - eigene + (t.match(/as="script"/g) ?? []).length;
          return { seite: `${path.basename(w)}/${n}`, eigene, fremde };
        }),
    );
  const mitFremden = seiten.filter((s) => s.fremde > 0);
  assert.deepEqual(mitFremden, [], `noch fremde Skripte im Export: ${mitFremden.map((s) => `${s.seite}:${s.fremde}`).join(", ")}`);
  const ohneEigenes = seiten.filter((s) => s.eigene !== 1);
  assert.deepEqual(ohneEigenes, [], `/bewegung.js fehlt oder steht doppelt: ${ohneEigenes.map((s) => `${s.seite}:${s.eigene}`).join(", ")}`);
});

test("Seitenkopf und Sitemap nennen dieselbe Adresse", { skip: ohneBau }, () => {
  const sitemap = [...readFileSync(path.join(OUT, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const seiten = readdirSync(OUT).filter((n) => n.endsWith(".html") && n !== "404.html" && n !== "_not-found.html");

  const canonicals = seiten.map((n) => {
    const m = /rel="canonical" href="([^"]+)"/.exec(readFileSync(path.join(OUT, n), "utf8"));
    assert.ok(m, `${n} hat keine kanonische Adresse`);
    return m[1];
  });

  // Jede ausgelieferte Seite steht in der Sitemap, Zeichen fuer Zeichen.
  for (const c of canonicals) assert.ok(sitemap.includes(c), `${c} steht im Seitenkopf, aber nicht in sitemap.xml`);
  // Und umgekehrt: die Sitemap verspricht keine Seite, die es nicht gibt.
  assert.equal(sitemap.length, canonicals.length, `Sitemap: ${sitemap.length} Adressen, Export: ${canonicals.length} Seiten`);
  assert.equal(new Set(sitemap).size, sitemap.length, "eine Adresse steht zweimal in der Sitemap");
});
