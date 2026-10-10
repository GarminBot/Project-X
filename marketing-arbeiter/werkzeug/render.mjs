#!/usr/bin/env node
// HTML → PNG in genau den Massen der App: hoch 1080×1350 (Instagram),
// quadrat 1080×1080 (Meta-Anzeige). Die App nimmt nur diese Masse an.
//
//   node werkzeug/render.mjs <folie.html> <hoch|quadrat> [ausgabe.png]
//
// Danach steht hier, was du vor dem Hochladen pruefen musst:
// - ob Schibsted Grotesk wirklich geladen ist (sonst sieht die Folie anders aus),
// - ob etwas ueber den Rand laeuft,
// - welcher Text im Bild steht — genau der gehoert in titel/text des
//   Vorschlags, nur den liest Marke & Recht.
//
// Playwright kommt aus SX_PLAYWRIGHT (Pfad zu einem node_modules-Ordner) oder
// aus der globalen Installation (Setup-Skript der Umgebung: npm install -g).

import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const MASSE = { hoch: { width: 1080, height: 1350 }, quadrat: { width: 1080, height: 1080 } };

function stopp(text) {
  process.stderr.write(`${text}\n`);
  process.exit(1);
}

function ladePlaywright() {
  const orte = [process.env.SX_PLAYWRIGHT, (() => {
    try {
      return execSync("npm root -g", { encoding: "utf8" }).trim();
    } catch {
      return null;
    }
  })()].filter(Boolean);
  for (const ort of orte) {
    try {
      return createRequire(join(ort, "noop.js"))("playwright");
    } catch {
      // naechster Ort
    }
  }
  stopp("Playwright fehlt. In der Cloud installiert es das Setup-Skript der Umgebung (setup.sh); lokal SX_PLAYWRIGHT=<pfad zu node_modules> setzen.");
}

const [html, format = "hoch", ausgabe] = process.argv.slice(2);
if (!html || !existsSync(html)) stopp(`HTML-Datei fehlt: ${html ?? "(keine)"}`);
if (!MASSE[format]) stopp("Format: hoch oder quadrat.");
const ziel = resolve(ausgabe ?? html.replace(/\.html?$/i, "") + ".png");

const { chromium } = ladePlaywright();
const browser = await chromium.launch();
try {
  const seite = await browser.newPage({ viewport: MASSE[format], deviceScaleFactor: 1 });
  await seite.goto(pathToFileURL(resolve(html)).href, { waitUntil: "networkidle", timeout: 60_000 });
  await seite.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
  });
  const befund = await seite.evaluate(({ width, height }) => {
    // NICHT document.fonts.check(): das meldet true, wenn gar keine passende
    // Schrift im Satz liegt (Spezifikation) — also genau dann, wenn
    // signalrot.css fehlt oder fonts.googleapis.com gesperrt ist.
    // Der Browser laedt nur die Schnitte, die auf der Folie vorkommen — also:
    // mindestens einer geladen, und die Folie benutzt die Schrift auch.
    const geladen = [...document.fonts].filter((f) => f.family.replace(/["']/g, "") === "Schibsted Grotesk" && f.status === "loaded");
    const benutzt = getComputedStyle(document.body).fontFamily.includes("Schibsted Grotesk");
    const schrift = geladen.length > 0 && benutzt;
    const ueber = [...document.querySelectorAll("body *")]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && (r.right > width + 1 || r.bottom > height + 1 || r.left < -1 || r.top < -1);
      })
      .map((e) => `${e.tagName.toLowerCase()}${e.className ? "." + String(e.className).split(" ")[0] : ""}`)
      .slice(0, 6);
    const kaputt = [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src.slice(0, 80));
    return { schrift, ueber, kaputt, text: document.body.innerText.replace(/\n{3,}/g, "\n\n").trim() };
  }, MASSE[format]);
  await seite.screenshot({ path: ziel, clip: { x: 0, y: 0, ...MASSE[format] } });
  console.log(`PNG: ${ziel} (${MASSE[format].width}×${MASSE[format].height})`);
  console.log(befund.schrift ? "Schrift: Schibsted Grotesk geladen." : "WARNUNG: Schibsted Grotesk ist NICHT geladen — die Folie sieht anders aus als gedacht. design/signalrot.css einbinden und Netz zu fonts.googleapis.com prüfen.");
  if (befund.ueber.length) console.log(`WARNUNG: über den Rand: ${befund.ueber.join(", ")}`);
  if (befund.kaputt.length) console.log(`WARNUNG: Bild nicht geladen: ${befund.kaputt.join(", ")}`);
  console.log(`Text im Bild (gehört so in titel/text des Vorschlags):\n${befund.text || "(kein Text)"}`);
  console.log("Sieh dir das PNG jetzt an (Read), bevor du es hochlädst.");
} finally {
  await browser.close();
}
