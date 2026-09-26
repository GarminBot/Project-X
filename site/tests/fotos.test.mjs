// Die Fotos der Website (Umbau vom 21.09.2026): jedes Foto im Manifest liegt
// in jeder genannten Breite als AVIF und WebP vor, nichts liegt auf Vorrat,
// jedes Foto wird auf einer Seite gebraucht, jede Quelle ist genannt, und die
// Startseite bleibt unter ihrem Budget. Die Fotos sind Stockfotos von
// Unsplash — wer eigene hat, gibt sie dem Werkzeug unter demselben Namen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const FOTOS = path.join(SITE, "public", "fotos");
const MANIFEST = path.join(SITE, "lib", "fotos.ts");

/** Das Manifest, per Regex aus dem Quelltext gelesen (kein TS-Loader in node:test). */
function manifest() {
  const ts = readFileSync(MANIFEST, "utf8");
  const m = {};
  for (const t of ts.matchAll(/"([a-z0-9-]+)": \{ breiten: \[([\d, ]+)\] as const, seiten: ([\d.]+), fokus: "([^"]+)", alt: "((?:[^"\\]|\\.)*)", fotograf: "((?:[^"\\]|\\.)*)", ort: "((?:[^"\\]|\\.)*)", unsplash: "([^"]+)" \}/g)) {
    m[t[1]] = { breiten: t[2].split(",").map((s) => Number(s.trim())), seiten: Number(t[3]), fokus: t[4], alt: t[5], fotograf: t[6], ort: t[7], unsplash: t[8] };
  }
  return m;
}

function quelltexte(dir, aus = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "node_modules" || name === ".next" || name === "out") continue;
      quelltexte(p, aus);
    } else if (/\.tsx?$/.test(name)) aus.push(p);
  }
  return aus;
}
const QUELLEN = [...quelltexte(path.join(SITE, "app")), ...quelltexte(path.join(SITE, "components"))].map((f) => readFileSync(f, "utf8")).join("\n");

/** Fotos, die nur ein Kopf einer Unterseite zeigt — sie zaehlen nicht zum Budget der Startseite. */
const NUR_UNTERSEITE = ["funktionen", "geraete", "wissenschaft", "ueber"];

test("das Manifest ist erzeugt, nicht getippt, und nennt mindestens die Motive der Startseite", () => {
  const ts = readFileSync(MANIFEST, "utf8");
  assert.match(ts, /ERZEUGT/, "lib/fotos.ts muss als erzeugt gekennzeichnet sein");
  const m = manifest();
  for (const n of ["hero", "hero-hoch", "schluss", "problem", "zuerich"]) assert.ok(m[n], `${n} fehlt im Manifest`);
  assert.ok(Object.keys(m).filter((n) => n.startsWith("sport-")).length >= 9, "weniger als neun Sportarten-Fotos");
});

test("jedes Foto im Manifest liegt in jeder Breite als AVIF und WebP vor", () => {
  const m = manifest();
  assert.ok(Object.keys(m).length >= 10, "das Manifest ist leer oder unvollstaendig");
  for (const [name, e] of Object.entries(m)) {
    assert.ok(e.breiten.length >= 2, `${name}: nur eine Breite — das Handy laedt dann das Bild des Laptops`);
    for (const b of e.breiten) {
      for (const typ of ["avif", "webp"]) {
        const datei = path.join(FOTOS, `${name}-${b}.${typ}`);
        assert.ok(existsSync(datei), `${name}-${b}.${typ} fehlt`);
        assert.ok(statSync(datei).size > 2000, `${name}-${b}.${typ} ist leer`);
      }
    }
  }
});

test("jede Datei unter public/fotos steht im Manifest — nichts auf Vorrat", () => {
  const m = manifest();
  for (const f of readdirSync(FOTOS)) {
    if (f === "QUELLEN.md") continue;
    const t = /^([a-z0-9-]+)-(\d+)\.(avif|webp)$/.exec(f);
    assert.ok(t, `${f}: nicht nach dem Muster <name>-<breite>.avif|webp benannt`);
    assert.ok(m[t[1]], `${f} liegt vor, steht aber nicht im Manifest`);
    assert.ok(m[t[1]].breiten.includes(Number(t[2])), `${f}: diese Breite kennt das Manifest nicht`);
  }
});

test("jedes Manifest-Foto wird auf einer Seite gebraucht", () => {
  for (const name of Object.keys(manifest())) {
    assert.ok(QUELLEN.includes(`"${name}"`), `${name} steht im Manifest, aber keine Seite zeigt es`);
  }
});

test("jedes Foto hat einen Bildtext, der etwas sagt, und einen genannten Urheber", () => {
  const quellen = readFileSync(path.join(FOTOS, "QUELLEN.md"), "utf8");
  for (const [name, e] of Object.entries(manifest())) {
    assert.ok(e.alt.length > 30, `${name}: Bildtext zu kurz („${e.alt}")`);
    assert.ok(!/�/.test(e.alt), `${name}: Bildtext ist kaputt kodiert`);
    assert.ok(e.fotograf.length > 2 && e.fotograf !== "?", `${name}: kein Fotograf genannt`);
    assert.ok(quellen.includes(`\`${name}\`: ${e.fotograf}`), `QUELLEN.md nennt ${name} nicht mit ${e.fotograf}`);
    assert.ok(quellen.includes(`https://unsplash.com/photos/${e.unsplash}`), `QUELLEN.md nennt die Adresse von ${name} nicht`);
  }
});

test("jedes Foto nennt seinen Aufnahmeort, und der liegt in der Schweiz", () => {
  // Seit dem 26.09.2026 (Wunsch: „alle Bilder mit Personen Schweizer
  // Bilder"): der Ort kommt von der Fotoseite auf Unsplash (location), nicht
  // aus dem Bild geraten. Steht dort nur das Land, heisst er "Schweiz". Die
  // Liste der Kantone ist die Probe, dass niemand einen Ort ohne Kanton oder
  // ausserhalb eintraegt — ein neues Foto aus Chamonix faellt hier auf.
  const KANTONE = /\b(AG|AI|AR|BE|BL|BS|FR|GE|GL|GR|JU|LU|NE|NW|OW|SG|SH|SO|SZ|TG|TI|UR|VD|VS|ZG|ZH)$/;
  const STAEDTE = new Set(["Schweiz", "Zürich", "Bern", "Basel", "Luzern", "Berner Oberland"]);
  const quellen = readFileSync(path.join(FOTOS, "QUELLEN.md"), "utf8");
  for (const [name, e] of Object.entries(manifest())) {
    assert.ok(e.ort.length > 3, `${name}: kein Aufnahmeort`);
    assert.ok(KANTONE.test(e.ort) || STAEDTE.has(e.ort), `${name}: „${e.ort}" ist kein Ort mit Kanton und keine der bekannten Schweizer Angaben`);
    assert.ok(quellen.includes(`\`${name}\`: ${e.fotograf} auf Unsplash, ${e.ort},`), `QUELLEN.md nennt den Ort von ${name} nicht`);
  }
});

test("die Fotos der Startseite bleiben unter dem Budget, und der Hero bleibt leicht", () => {
  // Gerechnet mit der groessten AVIF-Fassung — mehr laedt kein Browser, der
  // AVIF kann, und der Browser waehlt nach `sizes` meist eine kleinere.
  const m = manifest();
  let summe = 0;
  for (const [name, e] of Object.entries(m)) {
    if (NUR_UNTERSEITE.includes(name)) continue;
    summe += statSync(path.join(FOTOS, `${name}-${Math.max(...e.breiten)}.avif`)).size;
  }
  assert.ok(summe < 1.4 * 1024 * 1024, `groesste AVIF-Fassungen der Startseite zusammen ${Math.round(summe / 1024)} KB — ueber 1.4 MB`);
  // Der Hero ist das groesste Element (LCP): seine breiteste Fassung bleibt klein.
  const hero = m.hero;
  const heroAvif = statSync(path.join(FOTOS, `hero-${Math.max(...hero.breiten)}.avif`)).size;
  const heroWebp = statSync(path.join(FOTOS, `hero-${Math.max(...hero.breiten)}.webp`)).size;
  assert.ok(heroAvif < 300 * 1024, `hero AVIF ${Math.round(heroAvif / 1024)} KB — ueber 300 KB`);
  assert.ok(heroWebp < 520 * 1024, `hero WebP ${Math.round(heroWebp / 1024)} KB — ueber 520 KB`);
});

test("das Foto-Element liest Alt-Text und Fokus aus dem Manifest und laedt nur den Hero sofort", () => {
  const foto = readFileSync(path.join(SITE, "components", "Foto.tsx"), "utf8");
  assert.ok(/alt=\{f\.alt\}/.test(foto), "der Bildtext muss aus dem Manifest kommen");
  assert.ok(/objectPosition: f\.fokus/.test(foto), "der Bildfokus muss aus dem Manifest kommen");
  assert.ok(/type="image\/avif"/.test(foto) && /image\/webp/.test(foto), "AVIF zuerst, WebP als Rueckfall");
  // `sofort` (eager + high priority) nur beim Hero: alles andere waere ein
  // Wettlauf um die Leitung, den das groesste Bild verliert.
  const sofort = [...QUELLEN.matchAll(/<Foto\b[^>]*\bsofort\b/g)].length;
  assert.equal(sofort, 1, `${sofort} Fotos laden sofort — genau eines (der Hero) darf das`);
});
