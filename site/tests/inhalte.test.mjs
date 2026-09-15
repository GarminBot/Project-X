// Die Website liest ihre Inhalte aus Dateien — diese Tests halten fest, dass
// sie die RICHTIGEN liest: den byte-gleichen Markdown-Leser der App und die
// drei Rechtstexte aus web/content, nicht eine Kopie, die auseinanderlaufen kann.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { trenneKopf, abschnitte } from "../lib/kopf.ts";
import { parseMarkdown, nurText } from "../lib/markdownLeicht.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const WEB = path.join(SITE, "..", "web");

test("der Markdown-Leser ist byte-gleich mit dem der App", () => {
  const hier = readFileSync(path.join(SITE, "lib", "markdownLeicht.ts"), "utf8");
  const app = readFileSync(path.join(WEB, "lib", "markdownLeicht.ts"), "utf8");
  assert.equal(hier, app, "site/lib/markdownLeicht.ts weicht von web/lib/markdownLeicht.ts ab — Kopie neu ziehen, nicht anpassen");
});

test("die drei Rechtstexte kommen aus web/content und haben einen Kopf", () => {
  for (const name of ["datenschutz", "impressum", "agb"]) {
    const pfad = path.join(WEB, "content", `${name}.md`);
    assert.ok(existsSync(pfad), `${pfad} fehlt`);
    const { kopf, text } = trenneKopf(readFileSync(pfad, "utf8"));
    assert.ok(kopf.titel, `${name}: kein Titel im Kopf`);
    assert.ok(parseMarkdown(text).length > 3, `${name}: Text zu kurz, Kopf-Trennung verrutscht?`);
  }
});

test("die Website hat keine eigene Kopie der Rechtstexte", () => {
  for (const name of ["datenschutz", "impressum", "agb"]) {
    assert.ok(!existsSync(path.join(SITE, "content", `${name}.md`)), `site/content/${name}.md darf es nicht geben — eine Wahrheit liegt in web/content`);
  }
});

test("trenneKopf: Kommentare im Kopf, Anfuehrungszeichen, Windows-Zeilenenden, BOM", () => {
  const roh = "﻿---\r\n# Kommentar\r\ntitel: \"Hallo\"\r\nknopf_ziel: /login?neu=1\r\n---\r\n\r\nText hier.";
  const { kopf, text } = trenneKopf(roh);
  assert.equal(kopf.titel, "Hallo");
  assert.equal(kopf.knopf_ziel, "/login?neu=1");
  assert.equal(text, "Text hier.");
  assert.equal(trenneKopf("kein Kopf\n---\nmittendrin").kopf.titel, undefined);
});

test("abschnitte zerlegt an ## und behaelt die Einleitung", () => {
  const { einleitung, teile } = abschnitte("Einleitung.\n\n## Erste\nText eins.\n\n## Zweite\nText zwei.\n");
  assert.equal(einleitung, "Einleitung.");
  assert.deepEqual(
    teile.map((t) => [t.titel, t.text]),
    [
      ["Erste", "Text eins."],
      ["Zweite", "Text zwei."],
    ],
  );
});

test("die Startseiten-Dateien sind da und lesbar", () => {
  const hero = trenneKopf(readFileSync(path.join(SITE, "content", "start", "hero.md"), "utf8"));
  assert.ok(hero.kopf.titel && hero.kopf.knopf, "hero.md braucht titel und knopf");
  const fakten = abschnitte(trenneKopf(readFileSync(path.join(SITE, "content", "start", "fakten.md"), "utf8")).text);
  assert.equal(fakten.teile.length, 3);
  for (const f of fakten.teile) assert.ok(nurText(parseMarkdown(f.text)[0].inhalt).length > 20, f.titel);
});
