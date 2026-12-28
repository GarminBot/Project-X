#!/usr/bin/env node
/**
 * Baut die Wissens-PDFs aus den Texten in text/*.md.
 *
 *   node marketing-wissen/bauen.mjs            alle
 *   node marketing-wissen/bauen.mjs ralston    nur eines
 *
 * Braucht pandoc, pdfinfo (poppler) und playwright. Mehrere Durchgänge: Chromium kann keine
 * Seitenzahlen in ein Inhaltsverzeichnis schreiben, darum liest jeder Durchgang die Sprungziele aus,
 * bis sich nichts mehr verschiebt.
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DOKUMENTE } from "./dokumente.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const HIER = dirname(fileURLToPath(import.meta.url));
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const sekunden = (z) => z.split(":").reduce((s, t) => s * 60 + Number(t), 0);

function zuHtml(datei) {
  return execFileSync("pandoc", ["-f", "markdown-smart-implicit_figures", "-t", "html5", "--wrap=none", join(HIER, "text", datei)], { encoding: "utf8" });
}

/** Zeitmarken: {zeit="…"} an Überschriften und am Ende eines Absatzes wird ein Link ins Video. */
function zeitmarken(html, url) {
  const chip = (z) => {
    const kurz = z.replace(/^0:/, "");
    return url ? `<a class="zeit" href="${url}${url.includes("?") ? "&" : "?"}t=${sekunden(z)}">${kurz}</a>` : `<span class="zeit">${kurz}</span>`;
  };
  return html
    .replace(/<colgroup>[\s\S]*?<\/colgroup>/g, "") // sonst alle Spalten gleich breit
    .replace(/(\d) (?=(%|\$|Mio\b))/g, "$1\u00a0")
    .replace(/\(sinngemäss, ([\d:]+)\)/g, (_, z) => chip(z).replace(">", ">sinngemäss, "))
    .replace(/<h(\d)([^>]*?) data-zeit="([\d:]+)"([^>]*)>([\s\S]*?)<\/h\1>/g, (_, n, a, z, b, t) => `<h${n}${a}${b}>${t}${chip(z)}</h${n}>`)
    .replace(/\s*\{zeit=[“"”]?([\d:]+)[“"”]?\}/g, (_, z) => chip(z));
}

function bauHtml(dok, seiten) {
  const koerper = zeitmarken(dok.texte.map(zuHtml).join("\n"), dok.url);
  const offen = koerper.match(/\{zeit|:::/g);
  if (offen) throw new Error(`${dok.name}: nicht umgesetzte Auszeichnung (${offen.length}×)`);
  const eintraege = [...koerper.matchAll(/<h([12])[^>]*? id="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g)]
    .filter(([, n]) => n === "1" || !dok.kurz)
    .map(([, n, id, t]) => ({ n, id, t: t.replace(/<(a|span) class="zeit"[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, "") }));
  const zeile = ({ id, t }) => `<a href="#${id}"><span>${t}</span><span class="seite">${seiten?.[id] ?? "00"}</span></a>`;
  const gruppen = [];
  for (const e of eintraege) e.n === "1" ? gruppen.push([e]) : gruppen.at(-1).push(e);
  const inhalt = gruppen.map(([kopf, ...rest]) => `<li>${zeile(kopf)}${rest.length ? `<ul>${rest.map((e) => `<li>${zeile(e)}</li>`).join("")}</ul>` : ""}</li>`).join("");
  const daten = Object.entries(dok.daten).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("");
  return `<!doctype html><html lang="de-CH"><head><meta charset="utf-8"><title>${esc(dok.titel)}</title>
<base href="${pathToFileURL(HIER).href}/"><link rel="stylesheet" href="stil.css">
<style>@page{@bottom-left{content:"${dok.fuss.replace(/"/g, "'")}"}}</style></head><body>
<section class="deckblatt"><img src="../marke/logo/SVG/sniixx-logo-auf-dunkel.svg" alt="Sniixx"><p class="reihe">${esc(dok.reihe)}</p>
<p class="titel">${esc(dok.titel)}</p><p class="unter">${esc(dok.unter)}</p><dl>${daten}</dl></section>
<section class="vorspann"><h2>Inhalt</h2><ul class="inhalt${dok.kurz && gruppen.length < 14 ? "" : " spalten"}">${inhalt}</ul><h2>Zu diesem Dokument</h2>${dok.vorwort.map((p) => `<p>${p}</p>`).join("")}</section>
<main class="${dok.kurz ? "kurz" : ""}">${koerper}</main></body></html>`;
}

/** Sprungziele des PDFs: { id: Seite }. */
function ziele(pdf) {
  const aus = {};
  for (const z of execFileSync("pdfinfo", ["-dests", pdf], { encoding: "utf8" }).split("\n")) {
    const m = z.match(/^\s*(\d+)\s+\[.*\]\s+"(.+)"$/);
    if (m) aus[decodeURIComponent(m[2])] = Number(m[1]);
  }
  return aus;
}

const wahl = process.argv.slice(2);
const browser = await chromium.launch();
for (const dok of DOKUMENTE.filter((d) => !wahl.length || wahl.includes(d.name))) {
  const pdf = join(HIER, `${dok.datei}.pdf`);
  const zwischen = join(HIER, `.${dok.name}.html`);
  let seiten;
  // Bis die Zahlen im Verzeichnis stimmen: Es kann sich beim zweiten Mal selbst um eine Seite verkürzen.
  for (let i = 0, fertig = false; !fertig; i++) {
    if (i === 5) throw new Error(`${dok.name}: Die Seitenzahlen kommen nicht zur Ruhe`);
    writeFileSync(zwischen, bauHtml(dok, seiten));
    const seite = await browser.newPage();
    await seite.goto(pathToFileURL(zwischen).href);
    await seite.evaluate(() => document.fonts.ready);
    await seite.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
    await seite.close();
    const neu = ziele(pdf);
    fertig = JSON.stringify(neu) === JSON.stringify(seiten);
    seiten = neu;
  }
  rmSync(zwischen);
  const anzahl = execFileSync("pdfinfo", [pdf], { encoding: "utf8" }).match(/Pages:\s+(\d+)/)[1];
  if (readFileSync(pdf).length < 10_000) throw new Error(`${dok.name}: PDF ist leer`);
  console.log(`${dok.datei}.pdf: ${anzahl} Seiten`);
}
await browser.close();
