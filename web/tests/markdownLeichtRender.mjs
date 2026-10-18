// Helfer fuer tests/markdownLeicht.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert components/framework/MarkdownLeicht.tsx fuer die Rechtstexte der
// App und gibt das HTML als JSON aus. Laeuft unter tsx, weil die Komponente
// JSX ist und "@/"-Pfade nutzt — der Test-Loader des Projekts kann beides
// nicht (dasselbe Muster wie tests/garminPanelRender.mjs). Keine Datenbank,
// kein Netz: nur Dateien aus content/.
import { readFileSync } from "node:fs";

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: MarkdownLeicht } = await import("../components/framework/MarkdownLeicht.tsx");

const html = {};
for (const name of ["impressum", "datenschutz"]) {
  const roh = readFileSync(new URL(`../content/${name}.md`, import.meta.url), "utf8");
  const text = roh.replace(/^---[\s\S]*?---/, "");
  html[name] = renderToStaticMarkup(createElement(MarkdownLeicht, { text }));
}
process.stdout.write(JSON.stringify(html));
