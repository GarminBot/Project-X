// Die mit KI erzeugten Bilder und Clips unter public/ki (seit dem 22.12.2026,
// Auftrag in website-vorlage/ANLEITUNG.md: nur erfundene Erwachsene, keine
// fremden Logos). Was ein Test nicht sieht — Logos, Anatomie —, wurde von Hand
// geprueft; hier steht, was sich messen laesst: Dateien und Manifest passen
// zusammen, das Gewicht bleibt klein, der Clip spielt ohne Ton, und die
// Bildnachweise sagen offen, dass die Menschen nicht echt sind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { KI_BILDER } from "../lib/kiBilder.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const KI = path.join(SITE, "public", "ki");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "index.html")) ? false : "out/ fehlt — erst `npm run build`";
const lies = (...p) => readFileSync(path.join(SITE, ...p), "utf8");
const NAMEN = Object.keys(KI_BILDER);
// Seit der neuen Startseite (22.12.2026) laeuft der Clip im Tag um 07:05, auf
// jeder Breite derselbe: das Fenster ist auch am Handy quer. Den hochkanten
// gibt es nicht mehr.
const CLIPS = { "unterfuehrung.mp4": 900 * 1024 };

// FuerWen gehoert seit dem 22.12.2026 dazu: dort steht das helle Bild vom Seeweg.
test("Manifest und Dateien passen zusammen, und jedes Bild wird gebraucht", () => {
  const erwartet = NAMEN.flatMap((n) => KI_BILDER[n].breiten.flatMap((b) => [`${n}-${b}.avif`, `${n}-${b}.webp`])).concat(Object.keys(CLIPS));
  assert.deepEqual(readdirSync(KI).sort(), erwartet.sort());
  const quellen = [...["Held", "Tag", "FuerWen", "Schluss"].map((n) => lies("components", "start", `${n}.tsx`)), lies("app", "page.tsx")].join("\n");
  for (const n of NAMEN) assert.ok(quellen.includes(`"${n}"`), `${n} liegt in public/ki, steht aber nirgends`);
  const liste = JSON.parse(lies("werkzeug", "ki", "ki.json"));
  assert.deepEqual(liste.map((e) => e.name).sort(), [...NAMEN].sort(), "werkzeug/ki/ki.json und lib/kiBilder.ts laufen auseinander");
});

test("jedes Bild ist leicht, beschrieben und traegt keine Metadaten", () => {
  for (const n of NAMEN) {
    const b = KI_BILDER[n];
    assert.ok(b.alt.length > 40, `${n}: der Alt-Text ist zu kurz`);
    const gross = b.breiten[0];
    const avif = statSync(path.join(KI, `${n}-${gross}.avif`)).size;
    assert.ok(avif < 100 * 1024, `${n}-${gross}.avif hat ${Math.round(avif / 1024)} KB — ueber 100 KB`);
    for (const w of b.breiten) {
      const webp = readFileSync(path.join(KI, `${n}-${w}.webp`));
      assert.ok(!webp.includes("EXIF") && !webp.includes("XMP "), `${n}-${w}.webp traegt Metadaten`);
    }
  }
});

test("die Clips: H.264 ohne Ton, sofort abspielbar und klein", () => {
  for (const [datei, hoechstens] of Object.entries(CLIPS)) {
    const b = readFileSync(path.join(KI, datei));
    assert.ok(b.length <= hoechstens, `${datei} hat ${Math.round(b.length / 1024)} KB`);
    assert.ok(b.includes("avc1"), `${datei} ist kein H.264 — Safari spielt es nicht ueberall`);
    assert.ok(!b.includes("soun"), `${datei} hat eine Tonspur`);
    assert.ok(b.indexOf("moov") < b.indexOf("mdat"), `${datei}: moov steht hinten — der Browser muesste erst alles laden`);
  }
});

test("die Bildnachweise sagen, dass Bilder mit KI erzeugt und die Menschen erfunden sind", () => {
  assert.match(lies("app", "ueber", "page.tsx"), /mit KI erzeugt: die Menschen darauf gibt es nicht/);
});

test("die Bilder der Startseite bleiben zusammen leicht — gemessen am Export", { skip: ohneBau }, () => {
  // Die Startseite zeigt seit dem 22.12.2026 vor allem erzeugte Bilder. Das
  // Budget in fotos.test.mjs zaehlt nur public/fotos, sie gingen daran vorbei.
  // Gerechnet wie dort: je Bild die groesste angebotene AVIF-Fassung. Hoch und
  // quer sind zwei Fassungen desselben Bildes, geladen wird eine davon.
  const html = readFileSync(path.join(OUT, "index.html"), "utf8");
  const breite = new Map();
  for (const t of html.matchAll(/\/ki\/([a-z0-9-]+?)-(\d+)\.avif/g)) breite.set(t[1], Math.max(breite.get(t[1]) ?? 0, Number(t[2])));
  assert.ok(breite.size >= 10, `nur ${breite.size} erzeugte Bilder gefunden — misst der Test noch das HTML?`);
  let kb = 0;
  for (const [name, b] of breite) if (!name.endsWith("-hoch")) kb += statSync(path.join(KI, `${name}-${b}.avif`)).size / 1024;
  assert.ok(kb < 1024, `die erzeugten Bilder der Startseite wiegen ${Math.round(kb)} KB — ueber 1 MB`);
});

test("im Export: das Video laeuft stumm, laedt nur ohne Bewegungssperre und laesst sich anhalten", { skip: ohneBau }, () => {
  const html = readFileSync(path.join(OUT, "index.html"), "utf8");
  const video = html.match(/<video[^>]*class="held-film"[^>]*>.*?<\/video>/s)?.[0];
  assert.ok(video, "das Video um 07:05 fehlt");
  for (const a of ["autoplay", "muted", "loop", "playsinline"]) assert.match(video.split(">")[0], new RegExp(`\\b${a}`, "i"), `dem Video fehlt ${a}`);
  const quellen = [...video.matchAll(/<source[^>]*>/g)].map((m) => m[0]);
  assert.equal(quellen.length, 1);
  for (const q of quellen) assert.match(q, /media="\(prefers-reduced-motion: no-preference\) and/, "eine Quelle laedt auch bei reduzierter Bewegung");
  // WCAG 2.2.2: was laenger als fuenf Sekunden laeuft, muss sich anhalten lassen.
  assert.match(html, /<button[^>]*class="held-halt"[^>]*aria-label="Video anhalten"/, "der Knopf zum Anhalten fehlt");
});
