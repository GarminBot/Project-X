// Die Gestaltungsregeln als Waechter (AUFTRAG-MARKETING-SEITE.md, M11 in der
// Fassung vom 21.09.2026): keine der Schriften, die jede generierte Seite
// traegt; Verlauf, Schatten und Glas nur als benannte Klassen in globals.css
// und dort nur an den Stellen, die einen Grund haben; nichts zentriert; keine
// Emojis; die Tokens hell und dunkel; und Bewegung, die unter
// prefers-reduced-motion nachgibt und nie am Scroll-Ereignis haengt.
//
// Ein Design-Entscheid, der nur im Kopf lebt, ist nach drei Wochen weg —
// hier faellt der Test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

function quelltexte(dir, aus = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "node_modules" || name === ".next" || name === "out") continue;
      quelltexte(p, aus);
    } else if (/\.(tsx?|css)$/.test(name)) aus.push(p);
  }
  return aus;
}

const DATEIEN = [...quelltexte(path.join(SITE, "app")), ...quelltexte(path.join(SITE, "components"))];
const CSS_PFAD = path.join(SITE, "app", "globals.css");
const CSS = readFileSync(CSS_PFAD, "utf8");
const KOMPONENTEN = DATEIEN.filter((f) => f !== CSS_PFAD);

test("keine Schrift aus der Liste generierter Seiten", () => {
  const verboten = ["Inter", "Space_Grotesk", "Space Grotesk", "Geist", "Manrope", "DM_Sans", "DM Sans", "Plus_Jakarta", "Sora", "Outfit", "Bricolage", "Instrument"];
  for (const f of DATEIEN) {
    const roh = readFileSync(f, "utf8");
    for (const v of verboten) {
      // "Inter" als Wortteil (Interesse, interval) zaehlt nicht — nur als Schriftname.
      const re = new RegExp(`(font|family|_)[^\\n]{0,40}\\b${v.replace(/[_ ]/g, "[_ ]")}\\b|\\b${v.replace(/[_ ]/g, "[_ ]")}\\b[^\\n]{0,10}\\(`, "i");
      assert.ok(!re.test(roh), `${path.relative(SITE, f)} nutzt ${v}`);
    }
  }
});

test("Verlauf, Glas und Schatten stehen in keiner Komponente — nur als benannte Klasse in globals.css", () => {
  // In TSX ist das alles verboten. Wer einen Effekt braucht, benutzt die
  // Klasse aus globals.css (.schleier, .schwebt, .kopf) — dann gibt es ihn
  // genau einmal, mit Begruendung daneben.
  const verboten = [/linear-gradient/i, /radial-gradient/i, /conic-gradient/i, /backdrop-blur/i, /backdrop-filter/i, /\bshadow-(?!none)/, /box-shadow(?!:\s*none)/i, /drop-shadow/, /blur-\d/, /animate-pulse/, /animate-bounce/, /animate-spin/];
  for (const f of KOMPONENTEN) {
    const roh = readFileSync(f, "utf8");
    for (const v of verboten) assert.ok(!v.test(roh), `${path.relative(SITE, f)} enthaelt ${v} — gehoert als benannte Klasse nach globals.css`);
  }

  // In globals.css darf jeder Effekt nur in der Regel stehen, die ihn
  // begruendet. Zerlegt an den schliessenden Klammern: jeder Block traegt
  // seinen Selektor (und bei Verschachtelung die @-Regel davor) im Kopf.
  const ERLAUBT = [
    [/gradient\(/, /\.schleier(-links|-stark)?::after/, "ein Verlauf nur als Schleier ueber Fotos (Lesbarkeit von Text)"],
    [/backdrop-filter/, /\.kopf\b/, "Glas nur auf der festen Kopfzeile"],
    [/box-shadow/, /\.schwebt\b/, "ein Schatten nur fuer das, was ueber dem Papier schwebt"],
  ];
  for (const block of CSS.split("}")) {
    const kopf = block.slice(0, block.lastIndexOf("{") + 1);
    for (const [effekt, wo, warum] of ERLAUBT) {
      if (!effekt.test(block)) continue;
      assert.ok(wo.test(kopf), `globals.css: ${effekt} ausserhalb von ${wo} — ${warum}. Block: ${kopf.trim().slice(-80)}`);
    }
  }
  // Und der Schatten ist EIN Token, kein zweiter irgendwo daneben.
  assert.equal((CSS.match(/box-shadow:/g) ?? []).length, 1, "box-shadow steht mehr als einmal in globals.css — es gibt einen Schatten, --schatten");
  assert.ok(!/glow|0 0 \d+px .*(rgba|#)/i.test(CSS), "ein Leuchten (0 0 Npx) hat in dieser Gestaltung keinen Platz");
});

test("nichts ist zentriert", () => {
  // Titel, Absaetze, Knoepfe, Bildunterschriften: alles steht links. Die
  // Wortmarke ist Text und braucht die Klasse nicht.
  for (const f of DATEIEN) {
    const zeilen = readFileSync(f, "utf8").split("\n");
    zeilen.forEach((z, i) => {
      if (/\btext-center\b/.test(z)) assert.fail(`${path.relative(SITE, f)}:${i + 1} zentriert Text`);
    });
  }
});

test("keine Emojis in Quelltext und Inhalt", () => {
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const inhalte = quelltexteMd(path.join(SITE, "content"));
  for (const f of [...DATEIEN, ...inhalte]) {
    assert.ok(!emoji.test(readFileSync(f, "utf8")), `${path.relative(SITE, f)} enthaelt ein Emoji`);
  }
});

function quelltexteMd(dir, aus = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) quelltexteMd(p, aus);
    else if (name.endsWith(".md")) aus.push(p);
  }
  return aus;
}

test("die Tokens stehen in globals.css, fuer die Seite und die Nacht — dazu Schrift und die zwei Kurven", () => {
  for (const t of ["--papier", "--tinte", "--grau", "--linie", "--akzent", "--toenung"]) {
    const vorkommen = CSS.split(`${t}:`).length - 1;
    assert.ok(vorkommen >= 2, `${t} muss fuer die Seite UND fuer .nacht definiert sein`);
  }
  // Seit Signalrot (25.09.2026) dasselbe Rot wie die App (web/app/globals.css).
  assert.ok(CSS.includes("#d92b20"), "das Signalrot der App fehlt");
  assert.ok(!CSS.includes("#1e5c3f"), "das Tannengruen von vorher steht noch in globals.css");
  // Seit dem 22.12.2026 der Monster-Stil (website-vorlage/ANLEITUNG.md): immer
  // schwarz, Teko fuer die Titel, Saira fuer den Text statt Schibsted Grotesk.
  assert.ok(/--font-teko/.test(CSS) && /--font-saira/.test(CSS), "Teko oder Saira fehlt");
  assert.ok(!/prefers-color-scheme/.test(CSS), "der Stil ist immer schwarz — kein helles Thema");
  assert.ok(/color-scheme: dark/.test(CSS), "color-scheme: dark fehlt — Formularfelder und Rollbalken waeren hell");
  // Die Nacht setzt nur Tokens neu — sie ist kein zweites Thema.
  const nacht = CSS.slice(CSS.indexOf(".nacht {"), CSS.indexOf("}", CSS.indexOf(".nacht {")));
  assert.ok(nacht.length > 0, ".nacht fehlt");
  for (const t of ["--papier", "--tinte", "--grau", "--linie", "--akzent", "--akzent-text"]) {
    assert.ok(nacht.includes(`${t}:`), `.nacht setzt ${t} nicht neu — dann sieht eine Komponente darin anders aus als geplant`);
  }
  // Genau zwei Kurven. Eine dritte irgendwo im TSX waere der Anfang vom Ende.
  assert.ok(CSS.includes("--ease-out:") && CSS.includes("--ease-in-out:"), "die zwei Kurven fehlen");
  for (const f of KOMPONENTEN) {
    assert.ok(!/cubic-bezier\(/.test(readFileSync(f, "utf8")), `${path.relative(SITE, f)} definiert eine eigene Kurve — die zwei Tokens benutzen`);
  }
});

test("Bewegung gibt unter prefers-reduced-motion nach, und niemand hoert auf das Scroll-Ereignis", () => {
  const ruhig = CSS.slice(CSS.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.ok(ruhig.length > 0, "kein prefers-reduced-motion-Block");
  assert.ok(/\.hebe[\s\S]*?transform:\s*none/.test(ruhig), "unter reduced-motion muss .hebe ohne Weg auskommen (transform: none)");
  assert.ok(/\.parallax[\s\S]*?animation:\s*none/.test(ruhig), "die Parallaxe muss unter reduced-motion aus sein");
  assert.ok(/view-transition-(old|new)\(root\)[\s\S]*?animation:\s*none/.test(ruhig), "der Seitenwechsel muss unter reduced-motion aus sein");
  // Scroll-gebundene Animationen nur hinter @supports UND no-preference.
  // Mit Strichpunkt: die erste Deklaration, nicht die @supports-Bedingung davor.
  const sd = CSS.indexOf("animation-timeline: view();");
  assert.ok(sd > 0, "die Scroll-Animationen fehlen");
  const davor = CSS.slice(0, sd);
  assert.ok(/@supports \(animation-timeline: view\(\)\)/.test(davor) && /prefers-reduced-motion: no-preference/.test(davor), "Scroll-Animationen gehoeren hinter @supports und no-preference");

  // Das eine Skript: klein, ohne Scroll-Ereignis, ohne Framework.
  const js = readFileSync(path.join(SITE, "public", "bewegung.js"), "utf8");
  // 7 statt 6 KB seit dem 18.10.2026: der Filmteil (Punkt 6 — Klick aufs
  // Titelbild startet, das andere Format haelt an, Drehen uebergibt) brauchte
  // rund 800 Bytes, und Edge startete ohne ihn beim Klick aufs Titelbild nichts.
  // Weiter gilt: kein Framework, keine zweite Datei, nichts am Scroll-Ereignis.
  assert.ok(Buffer.byteLength(js, "utf8") <= 7 * 1024, `public/bewegung.js ist ${Buffer.byteLength(js, "utf8")} Bytes — ueber 7 KB. Das war das Versprechen.`);
  assert.ok(!/addEventListener\(\s*["']scroll/.test(js), "bewegung.js hoert auf das Scroll-Ereignis — IntersectionObserver benutzen");
  assert.ok(!/scrollY|pageYOffset|addEventListener\(\s*["']resize/.test(js), "bewegung.js misst Positionen beim Scrollen — das ruckelt auf dem Handy");
  // Eine Messung ist erlaubt: die beim Start, damit das Sichtbare sofort
  // steht. Mehr als eine Stelle waere der Anfang eines Scroll-Handlers.
  assert.equal((js.match(/getBoundingClientRect/g) ?? []).length, 1, "bewegung.js misst an mehr als einer Stelle");
  assert.ok(/IntersectionObserver/.test(js), "bewegung.js benutzt keinen IntersectionObserver");
  assert.ok(/prefers-reduced-motion/.test(js), "bewegung.js fragt reduced-motion nicht ab");
  assert.ok(!/import |require\(/.test(js), "bewegung.js darf nichts laden");
  // Eine Ausnahme seit dem 22.12.2026: das Zaehlskript von Vercel (tests/messung.test.mjs).
  assert.deepEqual([...js.matchAll(/\.src = ("[^"]*"|[^;]+)/g)].map((m) => m[1]), ['"/_vercel/insights/script.js"'], "bewegung.js laedt etwas anderes als das Zaehlskript");
  assert.equal((js.match(/createElement\(/g) ?? []).length, 1);
  // Und es haengt genau einmal im Layout, verzoegert.
  const layout = readFileSync(path.join(SITE, "app", "layout.tsx"), "utf8");
  assert.equal((layout.match(/src="\/bewegung\.js"/g) ?? []).length, 1, "app/layout.tsx bindet /bewegung.js nicht genau einmal ein");
  assert.ok(/<script src="\/bewegung\.js" defer/.test(layout), "/bewegung.js muss defer geladen werden — vor dem Inhalt blockiert es nur");
});

test("jede Bewegung hat einen Grund: keine Endlosschleife in einer Komponente", () => {
  // animate-* aus Tailwind und eigene @keyframes im TSX sind die Wege, auf
  // denen "es sah cool aus" in die Seite kommt. Beides bleibt draussen; die
  // Keyframes der Seite stehen in globals.css und heissen nach dem, was sie tun.
  for (const f of KOMPONENTEN) {
    const roh = readFileSync(f, "utf8");
    assert.ok(!/\banimate-\w+/.test(roh), `${path.relative(SITE, f)} benutzt animate-* — Bewegung kommt aus globals.css`);
    assert.ok(!/@keyframes/.test(roh), `${path.relative(SITE, f)} definiert eigene Keyframes`);
    assert.ok(!/animation-iteration-count:\s*infinite|\binfinite\b/.test(roh), `${path.relative(SITE, f)} laeuft endlos`);
  }
  assert.ok(!/\binfinite\b/.test(CSS), "globals.css enthaelt eine Endlos-Animation");
});

test("Scroll-Animationen haengen am Fenster, nicht an einem Rahmen: kein overflow-hidden ueber ihnen", () => {
  // view() nimmt den naechsten Scroll-Container als Zeitleiste — und
  // overflow: hidden MACHT einen Rahmen zum Scroll-Container, der sich nie
  // bewegt. So stand die Parallaxe bis zum 26.09.2026 auf der Live-Seite
  // still (die Transformation blieb bei 0, 300 und 600 px Scroll gleich).
  // overflow: clip beschneidet genauso und ist keiner.
  // Die Regel am Zeilenanfang — ".foto {position: relative}" steht auch im Kopfkommentar.
  const foto = (CSS.match(/\n\s*\.foto \{[^}]*\}/) ?? [""])[0];
  assert.ok(foto.length > 0, "die Regel .foto fehlt in globals.css");
  assert.ok(/overflow:\s*clip/.test(foto), ".foto muss overflow: clip haben, nicht hidden");
  assert.ok(!/overflow:\s*hidden/.test(foto), ".foto hat overflow: hidden — dann steht jede Parallaxe darin still");
  const scroll = /\b(parallax|zoom-langsam|aufziehen)\b/;
  const mit = KOMPONENTEN.filter((f) => scroll.test(readFileSync(f, "utf8")));
  // 2 statt 3 seit dem 01.12.2026: das Panorama der Startseite (eigene Datei) ist weg;
  // Parallaxe steht noch im Hero und im Schluss (app/page.tsx), der Zoom im Seitenkopf (Unterseite.tsx).
  assert.ok(mit.length >= 2, `nur ${mit.length} Dateien mit Scroll-Animation gefunden — Klassennamen geaendert?`);
  for (const f of mit) {
    assert.ok(!/\boverflow-hidden\b/.test(readFileSync(f, "utf8")), `${path.relative(SITE, f)} hat eine Scroll-Animation und overflow-hidden — overflow-clip benutzen`);
  }
});
