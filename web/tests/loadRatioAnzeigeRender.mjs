// Der Helfer fuer tests/loadRatioAnzeige.test.mjs — KEIN Test (kein .test.mjs).
// Rendert den Balken der Belastungs-Balance mit und ohne tragfaehige Grundlast.
const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { SkalaBalken } = await import("../components/dashboard/Bausteine.tsx");

const balken = (wert) =>
  renderToStaticMarkup(createElement(SkalaBalken, { titel: "Load Ratio", wert, min: 0.5, max: 2, anzeige: "4.00", linksLabel: "0.5", rechtsLabel: "2.0", leerText: "—" }));

// Die Kachel «Rampe» fuer tests/rampeTraegt.test.mjs: steil gestiegen, mit und ohne sechs Wochen Daten.
const { default: Heute } = await import("../components/analytics/klartext/Heute.tsx");
const rampe = (rampTraegt) =>
  renderToStaticMarkup(
    createElement(Heute, {
      readiness: { score: 50, status: "normal", asOfDate: null, components: [], ohneHrv: false },
      garminReadiness: null,
      acwr: 1,
      injuryRisk: { score: 0, label: "niedrig", drivers: [] },
      rampRate: 9.4,
      rampTraegt,
      monotony: null,
      strain: null,
      sportSplit: null,
    }),
  );

process.stdout.write(JSON.stringify({ mit: balken(4), ohne: balken(null), rampe: rampe(true), rampeNeu: rampe(false) }));
