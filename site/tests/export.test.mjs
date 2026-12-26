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

/**
 * Die HTML-Seiten des Exports, auch in Unterordnern (wissen/<slug>.html), als
 * Pfad relativ zu out/. Bis zum 13.10.2026 zaehlte nur die oberste Ebene —
 * seit dem ersten Wissensartikel stand die Sitemap scheinbar zwei Adressen
 * zu weit, und Titel und Vorschaukarte der Artikel prueft niemand.
 */
const htmlSeiten = () =>
  readdirSync(OUT, { recursive: true })
    .map((n) => String(n).split(path.sep).join("/"))
    .filter((n) => n.endsWith(".html") && !n.startsWith("_next/") && n !== "_not-found.html");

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
  const geschrieben = statSync(seite).mtimeMs;

  // Der Lauf arbeitet auf dem ECHTEN Export — anders ist Idempotenz nicht zu
  // messen. Deshalb wird der Zustand danach in jedem Fall zurueckgeschrieben:
  // faellt dieser Test, darf er nicht den Export beschaedigen und damit jeden
  // weiteren Lauf vergiften. (Genau das ist beim Bauen einmal passiert.)
  let nachher;
  try {
    ohneJs();
    nachher = readFileSync(seite, "utf8");
    // Eine Datei ohne Aenderung wird nicht neu geschrieben: andere Tests lesen sie gleichzeitig.
    assert.equal(statSync(seite).mtimeMs, geschrieben, "der zweite Lauf hat die Seite neu geschrieben");
  } finally {
    if (readFileSync(seite, "utf8") !== vorher) writeFileSync(seite, vorher);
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
test("fremdeSkripte: strukturierte Daten sind erlaubt, ein ausfuehrbares Skript nie", async () => {
  // Die Grenze, die Stripper und Export-Test gemeinsam ziehen (seit
  // 24.09.2026: JSON-LD fuer die Suche). Jeder Fall unten ist so gewaehlt,
  // dass eine zu grosszuegige Fassung ihn durchliesse.
  const { fremdeSkripte } = await import("../scripts/ohne-js.mjs");
  const eigenes = '<script src="/bewegung.js" defer=""></script>';
  const daten = '<script type="application/ld+json">{"@type":"WebSite","name":"Sniixx"}</script>';
  assert.equal(fremdeSkripte(eigenes + daten), 0, "das eigene Skript und gueltige Daten sind erlaubt");
  assert.equal(fremdeSkripte(eigenes + "<script>alert(1)</script>"), 1, "ein Inline-Skript ist fremd");
  assert.equal(fremdeSkripte('<script type="application/ld+json">alert(1)</script>'), 1, "unter dem Daten-Typ, aber kein JSON: fremd");
  assert.equal(fremdeSkripte('<script type="application/ld+json" src="/x.js"></script>'), 1, "Daten-Typ mit src laedt nach: fremd");
  assert.equal(fremdeSkripte('<script type="module">import "/x.js"</script>'), 1, "ein Modul ist fremd");
  assert.equal(fremdeSkripte('<link rel="preload" as="script" href="/x.js">'), 1, "Vorladen zaehlt wie ein Tag");
});

test("die Startseite traegt strukturierte Daten: Seitenname, Logo, Kontakt aus content/kontakt.md", { skip: ohneBau }, () => {
  const html = readFileSync(path.join(OUT, "index.html"), "utf8");
  const bloecke = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.equal(bloecke.length, 1, "genau ein Datenblock auf der Startseite");
  const daten = bloecke[0];
  const website = daten.find((d) => d["@type"] === "WebSite");
  const organisation = daten.find((d) => d["@type"] === "Organization");
  assert.ok(website && organisation, "WebSite und Organization stehen drin");

  // Dieselbe Adresse wie das canonical der Startseite — sonst sind es zwei.
  const kanon = /rel="canonical" href="([^"]+)"/.exec(html)?.[1];
  assert.ok(kanon, "die Startseite hat ein canonical");
  assert.equal(website.url, kanon);
  assert.equal(organisation.url, kanon);
  assert.equal(website.name, "Sniixx");

  // Das Logo muss es im Export geben, sonst zeigt Google ein totes Bild.
  assert.ok(organisation.logo.startsWith(`${kanon}/`), "Logo liegt unter derselben Adresse");
  const logoDatei = path.join(OUT, organisation.logo.slice(kanon.length + 1));
  assert.ok(existsSync(logoDatei), `${organisation.logo} fehlt im Export`);

  // Der Kontakt ist derselbe wie in der Fusszeile.
  const kontakt = /^mail:\s*(\S+)\s*$/m.exec(lies("content/kontakt.md"))?.[1];
  assert.ok(kontakt, "content/kontakt.md nennt eine Adresse");
  assert.equal(organisation.email, kontakt);

  // Unterseiten tragen seit dem 12.11.2026 eigene Daten (Brotkrumen, Artikel,
  // App auf /bewertungen), aber nie Website oder Organisation als eigenen
  // Knoten: die gelten der Website, nicht der Seite. Wie weit Verweise und
  // Herausgeber gehen, prueft tests/strukturdaten.test.mjs.
  for (const n of ["preise.html", "faq.html", "datenschutz.html"]) {
    const t = readFileSync(path.join(OUT, n), "utf8");
    const oben = [...t.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => [JSON.parse(m[1])].flat());
    const fremd = oben.filter((d) => d["@type"] === "WebSite" || d["@type"] === "Organization");
    assert.deepEqual(fremd, [], `${n} traegt Daten, die zur Startseite gehoeren`);
  }
});

test("jede Seite nennt ihre Adresse auch in der Vorschaukarte (og:url = canonical)", { skip: ohneBau }, () => {
  // Next fuellt og:title und og:description aus den Seitenmetadaten nach,
  // og:url nicht. Bis zum 24.09.2026 fehlte es deshalb ueberall.
  const seiten = htmlSeiten().filter((n) => n !== "404.html");
  assert.ok(seiten.length >= 10, `nur ${seiten.length} Seiten im Export`);
  const falsch = seiten.flatMap((n) => {
    const t = readFileSync(path.join(OUT, n), "utf8");
    const kanon = /rel="canonical" href="([^"]+)"/.exec(t)?.[1];
    const og = /property="og:url" content="([^"]+)"/.exec(t)?.[1];
    // Das Vorschaubild darf dabei nicht verloren gehen: eine Seite mit eigenem
    // openGraph ersetzt den des Layouts ganz.
    const bild = /property="og:image" content="([^"]+)"/.test(t);
    return og === kanon && og && bild ? [] : [`${n}: og:url=${og ?? "-"}, canonical=${kanon ?? "-"}, og:image=${bild}`];
  });
  assert.deepEqual(falsch, []);
});

test("Titel nennen die Marke einmal, Beschreibungen passen ins Suchergebnis", { skip: ohneBau }, () => {
  // Gemessen am Export, also nach der Titelvorlage "%s · Sniixx" und nach dem
  // Fuellen der Platzhalter: "Über Sniixx · Sniixx" stand so im Reiter und
  // im Suchergebnis, und drei Beschreibungen waren laenger, als Google zeigt.
  const seiten = htmlSeiten();
  const funde = seiten.flatMap((n) => {
    const t = readFileSync(path.join(OUT, n), "utf8");
    const titel = /<title>([^<]*)<\/title>/.exec(t)?.[1] ?? "";
    const beschreibung = /<meta name="description" content="([^"]*)"/.exec(t)?.[1];
    const f = [];
    if ((titel.match(/Sniixx/g) ?? []).length > 1) f.push(`${n}: Titel „${titel}"`);
    if (beschreibung && [...beschreibung.replace(/&amp;/g, "&")].length > 160) f.push(`${n}: Beschreibung ${[...beschreibung].length} Zeichen`);
    return f;
  });
  assert.deepEqual(funde, []);
});

test("favicon.ico und Logo liegen im Export — Browser und Google fragen danach, ohne dass eine Seite sie nennt", { skip: ohneBau }, () => {
  const ico = readFileSync(path.join(OUT, "favicon.ico"));
  assert.equal(ico.readUInt16LE(2), 1, "Typ 1 = Icon");
  const groessen = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico.readUInt8(6 + 16 * i));
  // Google verlangt fuer das Suchergebnis ein Vielfaches von 48 px.
  assert.ok(groessen.includes(48), `favicon.ico ohne 48 px: ${groessen.join("/")}`);
  const png = readFileSync(path.join(OUT, "logo.png"));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  const breite = png.readUInt32BE(16);
  const hoehe = png.readUInt32BE(20);
  assert.equal(breite, hoehe, "das Logo ist quadratisch");
  assert.ok(breite >= 112, `Google verlangt mindestens 112 px, das Logo hat ${breite}`);
});

test("der Export laedt genau ein Skript, das eigene — kein fremdes, auch nicht auf Vorrat, in keinem der beiden Verzeichnisse", { skip: ohneBau }, async () => {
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
  // Daneben seit dem 24.09.2026 die strukturierten Daten der Startseite —
  // JSON, nicht ausfuehrbar; die Grenze zieht fremdeSkripte (Test oben).
  const { fremdeSkripte } = await import("../scripts/ohne-js.mjs");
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
          return { seite: `${path.basename(w)}/${n}`, eigene, fremde: fremdeSkripte(t) };
        }),
    );
  const mitFremden = seiten.filter((s) => s.fremde > 0);
  assert.deepEqual(mitFremden, [], `noch fremde Skripte im Export: ${mitFremden.map((s) => `${s.seite}:${s.fremde}`).join(", ")}`);
  const ohneEigenes = seiten.filter((s) => s.eigene !== 1);
  assert.deepEqual(ohneEigenes, [], `/bewegung.js fehlt oder steht doppelt: ${ohneEigenes.map((s) => `${s.seite}:${s.eigene}`).join(", ")}`);
});

test("Seitenkopf und Sitemap nennen dieselbe Adresse", { skip: ohneBau }, () => {
  const sitemap = [...readFileSync(path.join(OUT, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const seiten = htmlSeiten().filter((n) => n !== "404.html");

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

test("security.txt liegt im Export, byte-gleich mit public/ (und damit mit der App)", { skip: ohneBau }, () => {
  // Next kopiert public/ samt Punkt-Ordnern; gemessen, nicht angenommen.
  const aus = readFileSync(path.join(OUT, ".well-known", "security.txt"));
  const quelle = readFileSync(path.join(SITE, "public", ".well-known", "security.txt"));
  assert.ok(aus.equals(quelle), "out/.well-known/security.txt weicht von public/ ab");
});
