// Vercel Web Analytics (15.09.2026): eingebaut im Wurzel-Layout, benannt in
// der Datenschutzerklaerung. Beides muss zusammenpassen — ein Zaehlskript im
// Layout ohne Satz in der Erklaerung waere eine unwahre Zusage ("keine
// Analyse-Tracker"), und ein Satz ohne Skript eine leere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const layout = lies("../app/layout.tsx");
const datenschutz = lies("../content/datenschutz.md");
const pkg = JSON.parse(lies("../package.json"));

test("das Layout laedt Vercel Web Analytics — einmal, im Body", () => {
  assert.match(layout, /from "@vercel\/analytics\/next"/, "Import aus dem Next-Einstieg des Pakets");
  assert.equal((layout.match(/<Analytics \/>/g) ?? []).length, 1, "genau ein Zaehlskript");
  assert.ok(layout.indexOf("<Analytics />") < layout.indexOf("</body>"), "innerhalb des Body");
  assert.ok(pkg.dependencies["@vercel/analytics"], "das Paket muss eine Laufzeit-Abhaengigkeit sein");
});

test("die Datenschutzerklaerung nennt es — und behauptet nicht mehr, es gaebe keine Analyse", () => {
  assert.match(datenschutz, /Vercel Web Analytics/);
  assert.match(datenschutz, /cookielos/, "die Eigenschaft, die den Cookie-Banner erspart, muss dastehen");
  assert.match(datenschutz, /Werbe-Tracker setzt Sniixx keine/);
  assert.doesNotMatch(datenschutz, /keine Analyse- oder Werbe-Tracker/, "die alte Zusage ist mit dem Zaehlskript falsch");
});
