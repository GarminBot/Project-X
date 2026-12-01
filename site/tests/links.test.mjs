// Jeder Weg ins Konto laeuft ueber lib/app.ts — EINE Variable statt vieler
// Adressen. Ein relativer Link wie href="/login" waere auf der Website ein
// 404, weil die App auf einer anderen Domain laeuft; ein fest getipptes
// "https://sniixx.com/login" bricht beim Wechsel auf app.sniixx.com.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { appUrl, registrierenUrl, kiEinstiegUrl, anmeldenUrl, indexieren, siteUrl } from "../lib/app.ts";
import { alleSeiten, HAUPT_SEITEN } from "../lib/navigation.ts";
import { trenneKopf, abschnitte } from "../lib/kopf.ts";
import { slug } from "../lib/slug.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

function dateien(dir, endung, aus = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) {
      if (["node_modules", ".next", "out"].includes(name)) continue;
      dateien(p, endung, aus);
    } else if (endung.test(name)) aus.push(p);
  }
  return aus;
}

const APP_PFADE = ["/login", "/einrichten", "/plan", "/coach", "/profil", "/analytics", "/ernaehrung", "/verbindungen", "/abo", "/admin", "/passwort-neu", "/willkommen", "/tools", "/api/"];

test("kein Quelltext verlinkt relativ in die App", () => {
  for (const f of [...dateien(path.join(SITE, "app"), /\.tsx?$/), ...dateien(path.join(SITE, "components"), /\.tsx?$/)]) {
    const roh = readFileSync(f, "utf8");
    for (const p of APP_PFADE) {
      assert.ok(!roh.includes(`href="${p}`), `${path.relative(SITE, f)} verlinkt relativ auf ${p} — das ist auf der Website ein 404`);
    }
    assert.ok(!/https?:\/\/(app\.)?sniixx\.com\/(login|einrichten|plan|coach|abo|framework)/.test(roh), `${path.relative(SITE, f)} traegt die App-Adresse fest — lib/app.ts benutzen`);
  }
});

test("kein Inhaltstext verlinkt relativ oder fest in die App", () => {
  for (const f of dateien(path.join(SITE, "content"), /\.md$/)) {
    const roh = readFileSync(f, "utf8");
    for (const p of APP_PFADE) {
      assert.ok(!roh.includes(`](${p}`), `${path.relative(SITE, f)} verlinkt relativ auf ${p} — {{app_url}} benutzen`);
    }
    assert.ok(!/https?:\/\/(app\.)?sniixx\.com\//.test(roh), `${path.relative(SITE, f)} traegt eine Adresse fest — {{app_url}} benutzen`);
  }
});

test("lib/app.ts: Vorgabe, Bereinigung, Registrierung", () => {
  const alt = { ...process.env };
  try {
    delete process.env.NEXT_PUBLIC_APP_URL;
    assert.equal(appUrl(), "https://sniixx.com");
    assert.equal(registrierenUrl(), "https://sniixx.com/login?neu=1");
    assert.equal(kiEinstiegUrl(), "https://sniixx.com/api/mcp/einstieg");
    assert.equal(anmeldenUrl(), "https://sniixx.com/login");
    process.env.NEXT_PUBLIC_APP_URL = "app.sniixx.com/";
    assert.equal(appUrl(), "https://app.sniixx.com", "Schema ergaenzt, Schraegstrich weg");
    process.env.NEXT_PUBLIC_APP_URL = "nicht eine adresse";
    assert.equal(appUrl(), "https://sniixx.com", "Unlesbares faellt auf die Vorgabe");
    delete process.env.NEXT_PUBLIC_SITE_INDEXIEREN;
    assert.equal(indexieren(), false, "ohne Variable: nicht indexieren");
    process.env.NEXT_PUBLIC_SITE_INDEXIEREN = "1";
    assert.equal(indexieren(), true);
    process.env.NEXT_PUBLIC_SITE_URL = "https://neu.sniixx.com";
    assert.equal(siteUrl(), "https://neu.sniixx.com");
  } finally {
    process.env = alt;
  }
});

test("jede Seite der Navigation existiert als Route, und die Hauptnavigation ist die des Auftrags", () => {
  // Alles, was in die Sitemap geht, nicht nur das Menue — seit dem 19.10.2026
  // auch /bewertungen, das nur ueber das Siegel und den Abschnitt erreichbar ist.
  for (const s of alleSeiten().filter((s) => s.pfad !== "/")) {
    const seite = path.join(SITE, "app", s.pfad.replace(/^\//, ""), "page.tsx");
    assert.ok(statSync(seite).isFile(), `${s.pfad} steht in der Navigation, aber ${path.relative(SITE, seite)} fehlt`);
  }
  assert.deepEqual(
    HAUPT_SEITEN.map((s) => s.pfad),
    ["/funktionen", "/geraete", "/wissenschaft", "/preise", "/faq"],
    "AUFTRAG-MARKETING-SEITE.md 3.1: Funktionen, Geraete, Wissenschaft, Preise, FAQ",
  );
  assert.ok(alleSeiten().some((s) => s.pfad === "/"));
  assert.ok(alleSeiten().some((s) => s.pfad === "/ueber"), "/ueber gehoert in die Sitemap");
  const pfade = alleSeiten().map((s) => s.pfad);
  assert.equal(new Set(pfade).size, pfade.length, "doppelter Pfad in der Navigation");
});

test("jede Funktions-Karte der Startseite hat ihren Abschnitt auf /funktionen", () => {
  // Die Karte verlinkt auf /funktionen#<slug(titel)>; der Anker entsteht aus
  // der Zwischenueberschrift in content/funktionen.md. Weichen die Titel ab,
  // zeigt der Link ins Leere.
  const lese = (p) => abschnitte(trenneKopf(readFileSync(path.join(SITE, "content", p), "utf8")).text).teile.map((t) => t.titel);
  const karten = lese("start/funktionen.md");
  const seite = new Set(lese("funktionen.md").map(slug));
  for (const k of karten) assert.ok(seite.has(slug(k)), `Karte „${k}" hat keinen Abschnitt auf /funktionen`);
  assert.equal(slug("Ernährung"), "ernaehrung");
  assert.equal(slug("Der Coach"), "der-coach");
});

test("jede USP-Kachel der Startseite führt auf einen Abschnitt, den es gibt", () => {
  // Seit dem 01.12.2026 verlinkt jede Kachel (components/UspLeiste.tsx,
  // USP_ZIELE) auf ihre Unterseite. Ein umbenannter Abschnitt auf
  // /funktionen liesse den Link sonst still ins Leere zeigen.
  const quelle = readFileSync(path.join(SITE, "components", "UspLeiste.tsx"), "utf8");
  const block = /USP_ZIELE[^=]*=\s*\{([\s\S]*?)\n\};/.exec(quelle)?.[1] ?? "";
  const ziele = Object.fromEntries([...block.matchAll(/"([^"]+)":\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]));
  const kacheln = abschnitte(trenneKopf(readFileSync(path.join(SITE, "content", "start", "usp.md"), "utf8")).text).teile.map((t) => t.titel);
  assert.equal(kacheln.length, 6);
  const funktionen = new Set(abschnitte(trenneKopf(readFileSync(path.join(SITE, "content", "funktionen.md"), "utf8")).text).teile.map((t) => slug(t.titel)));
  for (const k of kacheln) {
    const ziel = ziele[k];
    assert.ok(ziel, `Kachel „${k}“ hat kein Ziel in USP_ZIELE`);
    const [pfad, anker] = ziel.split("#");
    if (pfad === "") {
      assert.match(readFileSync(path.join(SITE, "components", "Einrichtung.tsx"), "utf8"), new RegExp(`id="${anker}"`), `#${anker} gibt es auf der Startseite nicht`);
    } else if (pfad === "/funktionen") {
      assert.ok(funktionen.has(anker), `Kachel „${k}“: /funktionen#${anker} gibt es nicht`);
    } else {
      assert.ok(alleSeiten().some((s) => s.pfad === pfad), `Kachel „${k}“: ${pfad} ist keine Seite`);
    }
  }
});

test("die Vertrauens-Karten der Startseite führen auf Seiten und Anker, die es gibt", () => {
  const start = readFileSync(path.join(SITE, "app", "page.tsx"), "utf8");
  const block = /VERTRAUEN_LINKS[^=]*=\s*\{([\s\S]*?)\n\};/.exec(start)?.[1] ?? "";
  const ziele = [...block.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ziele.length, 3);
  for (const z of ziele) {
    const [pfad, anker] = z.split("#");
    assert.ok(pfad === "/datenschutz" || alleSeiten().some((s) => s.pfad === pfad), `${pfad} ist keine Seite`);
    if (anker) assert.match(readFileSync(path.join(SITE, "app", pfad.slice(1), "page.tsx"), "utf8"), new RegExp(`id="${anker}"`), `${z}: den Anker gibt es nicht`);
  }
});
