// /bewertungen und das Siegel unten rechts auf der Startseite (Wunsch des
// Inhabers, 19.10.2026: „unten rechts wie so ein popup … man kann drauf
// drücken dann kommt man zu den ganzen bewertungen mit text“; aus drei
// Entwuerfen gewaehlt: das dunkle Siegel). Geprueft am Export mit der echten
// content/bewertungen.json — was gebaut ist, geht live.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { leseBewertungen, zeigeBewertungen } from "../lib/bewertungen.ts";
import { alleSeiten } from "../lib/navigation.ts";
import { websiteStand } from "../../web/lib/bewertung.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "sitemap.xml")) ? false : "out/ fehlt — erst `npm run build`";
const lies = (n) => readFileSync(path.join(OUT, n), "utf8");
const entitaeten = (t) =>
  t
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const siegelIn = (html) => [...html.matchAll(/<a\b[^>]*\bbewertung-schwebt\b[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);

test("die App schreibt alle freigegebenen Stimmen auf die Website, nicht nur die ersten zwoelf", () => {
  const zeilen = Array.from({ length: 30 }, (_, i) => ({
    wert: 5,
    text: `Stimme ${i}`,
    zustimmung: "vorname",
    freigabe: "frei",
    bewertetAm: new Date(Date.UTC(2026, 9, 1, i)),
    vorname: "Mara",
    sportart: "Laufsport",
  }));
  assert.equal(websiteStand(zeilen).stimmen.length, 30, "/bewertungen verspricht alle Stimmen");
});

test("/bewertungen: in der Sitemap und im Export, mit jeder Stimme samt Text und wie sie entstehen", { skip: ohneBau }, () => {
  assert.ok(
    alleSeiten().some((s) => s.pfad === "/bewertungen"),
    "/bewertungen fehlt in der Seitenliste — ohne Eintrag fehlt die Seite in der Sitemap",
  );
  assert.match(lies("sitemap.xml"), /<loc>[^<]*\/bewertungen<\/loc>/);
  const html = entitaeten(lies("bewertungen.html"));
  assert.match(html, /So entstehen die Bewertungen/);
  assert.match(html, /Der Schnitt zählt jede Antwort/);
  const stand = leseBewertungen();
  if (!zeigeBewertungen(stand)) {
    assert.match(html, /Sobald drei Bewertungen da sind/);
    return;
  }
  for (const s of stand.stimmen) {
    if (s.text) assert.ok(html.includes(s.text), `Stimme fehlt auf /bewertungen: «${s.text.slice(0, 40)}…»`);
  }
});

test("das Siegel: nur auf der Startseite, ein Link nach /bewertungen mit Schnitt und Anzahl, nie in Rot", { skip: ohneBau }, () => {
  const stand = leseBewertungen();
  const start = entitaeten(lies("index.html"));
  const siegel = siegelIn(start);
  for (const n of ["preise.html", "faq.html", "bewertungen.html", "ueber.html"]) {
    assert.equal(siegelIn(lies(n)).length, 0, `${n} traegt das Siegel — es gehoert nur auf die Startseite`);
  }
  if (!zeigeBewertungen(stand)) {
    assert.equal(siegel.length, 0, "unter drei Bewertungen kein Siegel");
    return;
  }
  assert.equal(siegel.length, 1, "genau ein Siegel auf der Startseite");
  assert.match(siegel[0], /href="\/bewertungen"/);
  assert.ok(siegel[0].includes(`aria-label="${(stand.schnitt ?? 0).toFixed(1)} von 5 Sternen aus ${stand.anzahl} Bewertungen`), "Schnitt und Anzahl im Siegel stimmen nicht mit der Datei");
  assert.doesNotMatch(siegel[0], /akzent/, "Rot heisst auf dieser Seite nie „gut“");
  // Und der Abschnitt der Startseite fuehrt ebenfalls zu allen.
  assert.match(start, /href="\/bewertungen"[^>]*>Alle Bewertungen lesen/);
});

test("solange der Hinweis zum ersten Besuch offen ist, wartet das Siegel — beide sitzen unten rechts", () => {
  const css = readFileSync(path.join(SITE, "app", "globals.css"), "utf8");
  assert.match(css, /body:has\(#hinweis:not\(\[hidden\]\)\)\s+\.bewertung-schwebt\s*\{\s*display:\s*none\s*!important;/);
  assert.match(readFileSync(path.join(SITE, "components", "Hinweis.tsx"), "utf8"), /id="hinweis"/, "der Selektor braucht die id des Hinweises");
});

test("auf kurzen Handys erscheint das Siegel erst nach ein wenig Rollen — sonst laege es ueber dem Knopf im Hero", () => {
  // Gemessen am 19.10.2026 bei 375x667: in voller Lage deckte das Siegel den
  // Knopf „30 Tage kostenlos testen“. Die Regel muss NACH dem Block fuer
  // weniger Bewegung stehen, der .bewertung-schwebt die Animation nimmt.
  const css = readFileSync(path.join(SITE, "app", "globals.css"), "utf8");
  const regel = /@media \(max-width: 639px\) and \(max-height: 739px\)\s*\{\s*@supports \(animation-timeline: scroll\(\)\)\s*\{\s*\.bewertung-schwebt\s*\{\s*animation: siegel-auf linear both;\s*animation-timeline: scroll\(root\);/.exec(css);
  assert.ok(regel, "die Regel fuer kurze Handys fehlt");
  const wenigerBewegung = css.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(wenigerBewegung >= 0 && regel.index > wenigerBewegung, "die Regel steht vor dem Block fuer weniger Bewegung und wird dort wieder abgeschaltet");
  assert.match(css, /@keyframes siegel-auf\s*\{\s*from\s*\{\s*opacity: 0;\s*visibility: hidden;/, "verborgen heisst auch nicht antippbar");
});
