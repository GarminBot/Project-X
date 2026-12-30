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
import { ARTIKEL_FOTOS } from "../lib/wissenBild.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const FOTOS = path.join(SITE, "public", "fotos");
const MANIFEST = path.join(SITE, "lib", "fotos.ts");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "index.html")) ? false : "out/ fehlt — erst `npm run build`";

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

/**
 * Was ein Stueck HTML an Fotos anbietet: je Foto die groesste Breite, die ein
 * <img>, <source> oder <link> darin nennt (src, srcset). Mehr laedt kein
 * Browser; meist waehlt er nach `sizes` eine kleinere.
 */
function angeboten(html) {
  const breite = new Map();
  for (const [tag] of html.matchAll(/<(?:img|source|link)\b[^>]*>/g)) {
    for (const t of tag.matchAll(/\/fotos\/([a-z0-9-]+?)-(\d+)\.(?:avif|webp)/g)) breite.set(t[1], Math.max(breite.get(t[1]) ?? 0, Number(t[2])));
  }
  return breite;
}

const avifKb = (name, b) => statSync(path.join(FOTOS, `${name}-${b}.avif`)).size / 1024;

/** Die Fassung, die eine Karte hoechstens anbietet (components/ArtikelKarten.tsx, KARTE_BIS_BREITE). */
const KARTE_BIS_BREITE = 1400;
/** Was ein Foto kosten darf, das auf der Startseite nur eine Artikelkarte zeigt. */
const KARTE_KB = 100;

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
  // Gebraucht heisst: eine Seite zeigt es, oder ein Wissensartikel kann es
  // waehlen (ARTIKEL_FOTOS).
  // So bleibt „ueber“ (Huegel bei Hirzel) im Manifest, seit /ueber am
  // 18.10.2026 die Menschen statt eines Stockfotos zeigt.
  //
  // „hero-hoch“ zeigte bis zum 22.12.2026 der alte Hero am Handy. Die Website
  // braucht es nicht mehr, das Marketing schon: es holt es aus demselben
  // Ordner. Darum bleibt es, solange das Register es nennt (bis zum Umzug der
  // Marketing-Zentrale aus der App stand das in web/lib/marketing/bilder.ts).
  const artikel = new Set(ARTIKEL_FOTOS);
  const marketing = readFileSync(path.join(SITE, "..", "web", "lib", "marketing", "fotoVerwendung.json"), "utf8");
  for (const name of Object.keys(manifest())) {
    if (name === "hero-hoch") {
      assert.ok(marketing.includes("hero-hoch"), "hero-hoch braucht niemand mehr — aus dem Manifest nehmen");
      continue;
    }
    assert.ok(QUELLEN.includes(`"${name}"`) || artikel.has(name), `${name} steht im Manifest, aber keine Seite zeigt es und kein Artikel kann es waehlen`);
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

/** Schweizer Angaben: Ort mit Kanton oder eine der wenigen ohne. */
const KANTONE = /\b(AG|AI|AR|BE|BL|BS|FR|GE|GL|GR|JU|LU|NE|NW|OW|SG|SH|SO|SZ|TG|TI|UR|VD|VS|ZG|ZH)$/;
const STAEDTE = new Set(["Schweiz", "Zürich", "Bern", "Basel", "Luzern", "Berner Oberland"]);
const inDerSchweiz = (ort) => KANTONE.test(ort) || STAEDTE.has(ort);
/** Ausland: "<Ort>, <Land>", das Land ausgeschrieben, wie es die Fotoseite nennt. */
const AUSLAND = /^[^,]{3,}, (Deutschland|Österreich|Frankreich|Italien|Liechtenstein|Spanien|Norwegen|Schweden|Finnland|Grossbritannien|Niederlande|Slowenien|USA|Kanada|Australien|Neuseeland)$/;
const OHNE_ORT = "ohne Ortsangabe";

test("jedes Foto nennt seinen Aufnahmeort — in der Schweiz, nur die Sportarten-Kacheln auch im Ausland", () => {
  // Seit dem 26.09.2026 (Wunsch: „alle Bilder mit Personen Schweizer
  // Bilder"): der Ort kommt von der Fotoseite auf Unsplash (location), nicht
  // aus dem Bild geraten. Steht dort nur das Land, heisst er "Schweiz". Die
  // Liste der Kantone ist die Probe, dass niemand einen Ort ohne Kanton oder
  // ausserhalb eintraegt — ein neues Foto aus Chamonix faellt hier auf.
  //
  // Seit dem 20.10.2026 (Entscheid Fynn, als er je Sportart selbst gewaehlt
  // hat): die Kacheln der Sportarten (sport-*) duerfen aus dem Ausland sein,
  // fuer Hyrox und Fitness gab es kaum ein Schweizer Bild. Der Ort muss
  // trotzdem stimmen — "<Ort>, <Land>" wie auf der Fotoseite, oder "ohne
  // Ortsangabe", wenn dort keiner steht. Alle anderen Fotos bleiben Schweiz.
  const quellen = readFileSync(path.join(FOTOS, "QUELLEN.md"), "utf8");
  for (const [name, e] of Object.entries(manifest())) {
    assert.ok(e.ort.length > 3, `${name}: kein Aufnahmeort`);
    if (name.startsWith("sport-")) {
      assert.ok(inDerSchweiz(e.ort) || AUSLAND.test(e.ort) || e.ort === OHNE_ORT, `${name}: „${e.ort}" ist weder ein Schweizer Ort mit Kanton noch „<Ort>, <Land>" noch „${OHNE_ORT}"`);
    } else {
      assert.ok(inDerSchweiz(e.ort), `${name}: „${e.ort}" ist kein Ort mit Kanton und keine der bekannten Schweizer Angaben — nur die Kacheln der Sportarten duerfen aus dem Ausland sein`);
    }
    assert.ok(quellen.includes(`\`${name}\`: ${e.fotograf} auf Unsplash, ${e.ort},`), `QUELLEN.md nennt den Ort von ${name} nicht`);
  }
});

test("die Bildnachweise auf /ueber behaupten nur, was das Manifest hergibt", () => {
  // Bis zum 20.10.2026 stand dort „Alle sind in der Schweiz aufgenommen“.
  // Mit dem ersten Foto aus dem Ausland waere der Satz falsch geworden, ohne
  // dass ihn jemand anfasst. Ob ein Foto in der Schweiz liegt, sagt nur der Ort.
  const seite = readFileSync(path.join(SITE, "app", "ueber", "page.tsx"), "utf8");
  const ausserhalb = Object.entries(manifest()).filter(([, e]) => !inDerSchweiz(e.ort)).map(([n]) => n);
  if (ausserhalb.length > 0) {
    assert.doesNotMatch(seite, /Alle (Fotos )?sind in der Schweiz aufgenommen/, `/ueber sagt „alle in der Schweiz“, aber ${ausserhalb.join(", ")} nicht`);
  }
});

test("die Fotos der Startseite bleiben unter dem Budget — gemessen am Export, nicht an einer Liste", { skip: ohneBau }, () => {
  // Gerechnet je Foto mit der groessten AVIF-Fassung, die die Seite anbietet.
  //
  // Bis zum 13.10.2026 rechnete der Test das ganze Manifest ohne eine feste
  // Liste von Fotos, die „nur eine Unterseite zeigt“. Seit „Aus dem Wissen“
  // zeigt die Startseite die Fotos der neusten Artikel — und die Liste nahm
  // eines davon heraus: 1317 KB gerechnet, 1447 KB angeboten, Grenze 1434,
  // Test gruen. Deshalb zaehlt jetzt, was out/index.html tatsaechlich nennt.
  //
  // Zwei Teile, bewusst so entschieden:
  // - Die Erzaehlung (alles ausser „Aus dem Wissen“) bleibt unter 1.4 MB, wie
  //   seit dem 21.09.
  // - Die Karten wechseln mit jedem neuen Artikel.
  //   Ein gemeinsames Budget koennte der naechste Artikel
  //   sprengen, ohne dass am Code etwas falsch ist. Dort gilt deshalb eine
  //   Regel je Karte, die fuer JEDES waehlbare Artikelfoto gilt: hoechstens
  //   die 1400er-Fassung, und ein Foto, das sonst nicht auf der Startseite
  //   steht, kostet darin unter 100 KB. Die ganze Seite bleibt damit unter
  //   1.4 MB plus drei Karten zu 100 KB, mit welchen Artikeln auch immer.
  const html = readFileSync(path.join(OUT, "index.html"), "utf8");
  const start = html.indexOf('<section id="wissen"');
  const ende = start < 0 ? -1 : html.indexOf("</section>", start);
  const karten = start < 0 ? "" : html.slice(start, ende);
  const erzaehlung = start < 0 ? html : html.slice(0, start) + html.slice(ende);

  const e = angeboten(erzaehlung);
  // Gegen einen hohlen Waechter: misst er nichts, ist er gruen.
  // Bis zum 22.12.2026 standen auch „hero“ und „schluss“ hier. Beide sind jetzt
  // erzeugte Bilder und haben ihr eigenes Budget (kiBilder.test.mjs); echte
  // Fotos zeigt die Erzaehlung nur noch zu den neun Sportarten.
  assert.equal([...e.keys()].filter((n) => n.startsWith("sport-")).length, 9, `nur ${e.size} Fotos in der Startseite gefunden — misst der Test noch das HTML?`);
  let summe = 0;
  for (const [name, b] of e) summe += avifKb(name, b);
  assert.ok(summe < 1.4 * 1024, `groesste angebotene AVIF-Fassungen der Erzaehlung zusammen ${Math.round(summe)} KB — ueber 1.4 MB`);

  const k = angeboten(karten);
  if (start >= 0) assert.ok(k.size > 0, "„Aus dem Wissen“ steht da, aber ohne ein Foto");
  for (const [name, b] of k) assert.ok(b <= KARTE_BIS_BREITE, `die Karte bietet ${name}-${b} an — mehr als ${KARTE_BIS_BREITE} braucht keine Karte`);
  // Fuer jedes Foto, das ein Artikel waehlen kann, nicht nur fuer die heutigen.
  const m = manifest();
  for (const name of ARTIKEL_FOTOS) {
    if (e.has(name)) continue;
    const b = Math.max(...m[name].breiten.filter((x) => x <= KARTE_BIS_BREITE), Math.min(...m[name].breiten));
    const kb = avifKb(name, b);
    assert.ok(kb < KARTE_KB, `${name}-${b}.avif hat ${Math.round(kb)} KB — als Karte auf der Startseite ueber ${KARTE_KB} KB`);
  }
  let mitKarten = summe;
  for (const [name, b] of k) if (!e.has(name)) mitKarten += avifKb(name, b);
  assert.ok(mitKarten < 1.4 * 1024 + 3 * KARTE_KB, `Startseite mit Karten ${Math.round(mitKarten)} KB`);
});

test("der Hero bleibt leicht", () => {
  const m = manifest();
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
  // Seit dem 22.12.2026 ist der Hero ein erzeugtes Bild (components/KiBild.tsx),
  // darum zaehlen beide Elemente zusammen.
  // Seit dem 30.12.2026 hat auch jede Unterseite ihren Hero: das Foto in
  // UnterseiteKopf fuellt die linke Haelfte des ersten Bildschirms. Es bleibt
  // bei einem Bild je Seite, denn die Startseite benutzt UnterseiteKopf nicht.
  const sofort = [...QUELLEN.matchAll(/<(Foto|KiBild)\b[^>]*\bsofort\b/g)].map((m) => m[1]).sort();
  assert.deepEqual(sofort, ["Foto", "KiBild"], `${sofort.length} Bilder laden sofort — je Seite darf es genau eines, der Hero`);
  const kopf = readFileSync(path.join(SITE, "components", "Unterseite.tsx"), "utf8");
  assert.match(kopf, /<Foto\b[^>]*\bsofort\b/, "das sofort geladene Foto gehoert in den Seitenkopf");
  assert.ok(!readFileSync(path.join(SITE, "app", "page.tsx"), "utf8").includes("UnterseiteKopf"), "die Startseite hat ihren eigenen Hero");
});
