// Die Verbotsliste der Richtung A als Waechter (AUFTRAG-MARKETING-SEITE.md,
// M11): kein Verlauf, keine Leucht-Effekte, keine der Schriften, die jede
// generierte Seite traegt, nichts zentriert ausser der Wortmarke. Ein
// Design-Entscheid, der nur im Kopf lebt, ist nach drei Wochen weg — hier
// faellt der Test.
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

test("kein Verlauf, kein Glas, kein Schatten, kein Leuchten", () => {
  const verboten = [/linear-gradient/i, /radial-gradient/i, /conic-gradient/i, /backdrop-blur/i, /backdrop-filter/i, /\bshadow-(?!none)/, /box-shadow(?!:\s*none)/i, /blur-\d/, /animate-pulse/, /animate-bounce/];
  for (const f of DATEIEN) {
    const roh = readFileSync(f, "utf8");
    for (const v of verboten) assert.ok(!v.test(roh), `${path.relative(SITE, f)} enthaelt ${v}`);
  }
});

test("nichts ist zentriert ausser dem Platzhalter fuer Bilder", () => {
  // text-center ist erlaubt fuer den Bild-Platzhalter (der eine Bildunterschrift
  // in einer Flaeche braucht), sonst nirgends: Titel, Absaetze und Knoepfe
  // stehen links.
  for (const f of DATEIEN) {
    const zeilen = readFileSync(f, "utf8").split("\n");
    zeilen.forEach((z, i) => {
      if (/\btext-center\b/.test(z) && !/Screenshot|aria-hidden/.test(z) && !/aria-hidden/.test(zeilen[i - 1] ?? "")) {
        assert.fail(`${path.relative(SITE, f)}:${i + 1} zentriert Text`);
      }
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

test("die Tokens der Richtung A stehen in globals.css, hell und dunkel", () => {
  const css = readFileSync(path.join(SITE, "app", "globals.css"), "utf8");
  for (const t of ["--papier", "--tinte", "--grau", "--linie", "--akzent", "--toenung"]) {
    const vorkommen = css.split(`${t}:`).length - 1;
    assert.ok(vorkommen >= 2, `${t} muss hell UND dunkel definiert sein`);
  }
  assert.ok(css.includes("#1e5c3f"), "das Tannengruen der App fehlt");
  assert.ok(/Schibsted Grotesk/.test(css), "die Schrift der Richtung A fehlt");
});
