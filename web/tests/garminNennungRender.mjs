// Helfer fuer tests/garminNennungAnsichten.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert die Bausteine, die Garmin als Quelle nennen, je einmal mit und einmal
// ohne Garmin-Werte und gibt das HTML als JSON aus. Laeuft unter tsx (JSX und
// "@/"-Pfade), mit derselben Attrappe fuer das Garmin-SDK wie
// tests/garminPanelRender.mjs — dort steht, warum. `server-only` loest nur Next
// auf; ActivitiesPanel holt es ueber lib/actions. Alle Daten sind erfunden.
import { readFileSync } from "node:fs";
import Module from "node:module";

const echtLaden = Module._load;
Module._load = function (anfrage, ...rest) {
  if (anfrage === "garmin-connect-sdk") return new Proxy({}, { get: (_, name) => (name === "__esModule" ? false : class {}) });
  if (anfrage === "server-only") return {};
  return echtLaden.call(this, anfrage, ...rest);
};

for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
if (!/@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "")) throw new Error("nur gegen die lokale Datenbank");

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { default: GarminNennung } = await import("../components/GarminNennung.tsx");
const { Abschnitt } = await import("../components/analytics/klartext/Rahmen.tsx");
const { BelegZeile } = await import("../components/dashboard/Bausteine.tsx");
const { default: TagesAchse } = await import("../components/dashboard/TagesAchse.tsx");
const { default: TrainingsBogen } = await import("../components/dashboard/TrainingsBogen.tsx");
const { default: WochenvergleichZeile } = await import("../components/dashboard/Wochenvergleich.tsx");
const { default: ActivitiesPanel } = await import("../components/ActivitiesPanel.tsx");
const { default: ActivityLogPanel } = await import("../components/analytics/ActivityLogPanel.tsx");
const { default: Wochenband } = await import("../components/plan/Wochenband.tsx");
const { Vorbelegung } = await import("../components/einrichten/Bausteine.tsx");
const { AnstiegRechner } = await import("../components/tools/RechnerAusdauer.tsx");
const { EnergieRechner, FluessigkeitRechner } = await import("../components/tools/RechnerKoerper.tsx");
const { groupLikelyDuplicateActivities } = await import("../lib/analyticsShaping.ts");
const { gemeinsameNennung } = await import("../lib/garminNennung.ts");
const { baueWochenband } = await import("../lib/planKlartext.ts");
const { baueTrainingsbogen } = await import("../lib/trainingsbogen.ts");
const { baueWochenvergleich } = await import("../lib/wochenvergleich.ts");

const zeichne = (Baustein, props, ...kinder) => renderToStaticMarkup(createElement(Baustein, props, ...kinder));
const NENNUNG = "Garmin Forerunner 965";
const HEUTE = "2026-12-23"; // Mittwoch

const einheit = (id, date, source, geraet) => ({
  id,
  date,
  title: `Runde ${id}`,
  type: "running",
  distanceKm: 10,
  durationMin: 52,
  avgHr: 148,
  avgPaceMinPerKm: 5.2,
  source,
  garminDetail: geraet ? { geraet } : null,
  coachNote: null,
});
const LISTEN = {
  einGeraet: [einheit("a", "2026-12-22", "Garmin", "Forerunner 965"), einheit("b", "2026-12-20", "Garmin", "Garmin Forerunner 965")],
  zweiGeraete: [einheit("a", "2026-12-22", "Garmin", "Forerunner 965"), einheit("b", "2026-12-20", "Garmin", "Edge 1040")],
  ohneGarmin: [einheit("a", "2026-12-22", "Polar", null), einheit("b", "2026-12-20", "Strava", null)],
};

const planTag = (date, title, sessionTyp, durationMin) => ({
  date,
  day: "x",
  title,
  detail: "",
  status: "geplant",
  id: `id-${date}`,
  durationMin,
  sessionTyp,
  slot: "ganztags",
  startTime: null,
  herkunft: "coach",
  wettkaempfe: [],
  gemeinsam: [],
  grob: false,
  watchEligible: false,
  watchStatus: "none",
});
const band = (aufzeichnungen) =>
  baueWochenband({
    tage: [planTag(HEUTE, "Grundlage", "z1z2", 40), planTag("2026-12-26", "Schwelle", "schwelle", 60), planTag("2026-12-29", "Intervalle", "hit", 55)],
    heute: HEUTE,
    budgetStunden: 6,
    rueckblick: [],
    aufzeichnungen,
    vergangen: [{ date: "2026-12-22", title: "Grundlage", durationMin: 50, sessionTyp: "z1z2" }],
  });

const last = Array.from({ length: 30 }, (_, i) => ({ date: `2026-11-${String(1 + i).padStart(2, "0")}`, type: "running", durationMin: 45, avgHr: 145, title: "Lauf" }));
const bogen = baueTrainingsbogen({ einheiten: last, settings: { lthrRun: 170 }, heute: "2026-12-01", plan: [], rennen: null });
const vergleich = baueWochenvergleich(LISTEN.einGeraet, HEUTE);
const achse = { von: 6, bis: 22, jetzt: null, bloecke: [{ art: "gemacht", von: 7, bis: 8, titel: "Runde", quelle: "aktivitaet", id: "a" }], stille: [], nachtBis: 6.5, nachtDauerStd: 7.5 };
const belege = [{ label: "Ruhepuls", wert: "47", einheit: "bpm" }];
const energie = { gewichtStart: 71.6, arten: ["laufen"] };

const html = { leer: zeichne(GarminNennung, { text: null }) };
for (const [fall, nennung] of [["mit", NENNUNG], ["ohne", null]]) {
  const quelle = nennung ? "Garmin" : "Polar";
  html[fall] = {
    abschnitt: zeichne(Abschnitt, { id: "t", titel: "Tempo", meta: "12 Wochen", info: { titel: "Tempo", text: "Wie die Zahl entsteht." }, nennung }, "Inhalt"),
    belege: zeichne(BelegZeile, { titel: "Woraus dieses Urteil entsteht", zellen: belege, nennung }),
    achse: zeichne(TagesAchse, { ...achse, nennung }),
    bogen: zeichne(TrainingsBogen, { bogen, nennung }),
    vergleich: zeichne(WochenvergleichZeile, { vergleich, nennung }),
    vorbelegung: zeichne(Vorbelegung, { nennung }, "meist Laufen."),
    anstieg: zeichne(AnstiegRechner, { ftpStart: 240, ftpQuelle: nennung ? "Garmin" : null, gewichtStart: 71.6, gewichtQuelle: "Polar", untergrund: "strasse" }),
    fluessigkeit: zeichne(FluessigkeitRechner, { gewichtStart: 71.6, gewichtQuelle: quelle, hitze: false }),
    energie: zeichne(EnergieRechner, { ...energie, gewichtQuelle: quelle }),
    wochenband: zeichne(Wochenband, {
      band: band([{ date: "2026-12-22", durationMin: 51, source: quelle, garminDetail: { geraet: "Forerunner 965", ...(nennung ? {} : { quelle: "Polar" }) } }]),
      garminVerbunden: false,
    }),
  };
}
html.liste = {};
html.log = {};
for (const [fall, einheiten] of Object.entries(LISTEN)) {
  html.liste[fall] = zeichne(ActivitiesPanel, { activities: einheiten, last7Dates: [], nurListe: true });
  html.log[fall] = zeichne(ActivityLogPanel, { groups: groupLikelyDuplicateActivities(einheiten), quelleImKopf: gemeinsameNennung(einheiten) != null });
}
// Die Nacht im Band: neben einer Einheit gleich nach dem Aufstehen ist kein Platz fuer ihre Beschriftung.
html.nacht = { frueh: zeichne(TagesAchse, achse), spaet: zeichne(TagesAchse, { ...achse, bloecke: [{ ...achse.bloecke[0], von: 12, bis: 13 }] }) };
process.stdout.write(JSON.stringify(html));
