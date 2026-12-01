// Der Helfer fuer tests/loadRatioAnzeige.test.mjs — KEIN Test (kein .test.mjs).
// Rendert den Balken der Belastungs-Balance mit und ohne tragfaehige Grundlast.
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { SkalaBalken } = await import("../components/dashboard/Bausteine.tsx");

const balken = (wert) =>
  renderToStaticMarkup(createElement(SkalaBalken, { titel: "Load Ratio", wert, min: 0.5, max: 2, anzeige: "4.00", linksLabel: "0.5", rechtsLabel: "2.0", leerText: "—" }));

process.stdout.write(JSON.stringify({ mit: balken(4), ohne: balken(null) }));
