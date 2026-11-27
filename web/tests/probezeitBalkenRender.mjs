// Der Helfer fuer tests/probezeitBalken.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert den Erinnerungsbalken (components/ProbezeitBalken.tsx) in drei Lagen
// und einmal auf /abo, wo er nicht stehen soll, und gibt das HTML als JSON aus.
// Laeuft unter tsx, weil die Komponente JSX ist und "@/"-Pfade nutzt
// (dasselbe Muster wie tests/aboPauseAbschnittRender.mjs). Der Pfad kommt
// ueber Nexts eigenen Kontext, den usePathname liest.

process.env.APP_URL ??= "https://sniixx.com";

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { PathnameContext } = await import("next/dist/shared/lib/hooks-client-context.shared-runtime.js");
const { default: ProbezeitBalken } = await import("../components/ProbezeitBalken.tsx");

const auf = (pfad, balken) => renderToStaticMarkup(createElement(PathnameContext.Provider, { value: pfad }, createElement(ProbezeitBalken, { balken })));

const NORMAL = { verbleibend: 9, endetAm: "2026-12-06", dringend: false };
const DRINGEND = { verbleibend: 3, endetAm: "2026-12-06", dringend: true };
const LETZTER = { verbleibend: 0, endetAm: "2026-12-06", dringend: true };

process.stdout.write(
  JSON.stringify({
    normal: auf("/", NORMAL),
    dringend: auf("/plan", DRINGEND),
    letzter: auf("/coach", LETZTER),
    aufAbo: auf("/abo", NORMAL),
    unterAbo: auf("/abo/irgendwas", NORMAL),
    aehnlich: auf("/abonnieren", NORMAL),
  }),
);
