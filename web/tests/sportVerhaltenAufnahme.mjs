// Was der Code heute je Sportart sagt — eine Aufnahme aller Stellen, die aus dem Sportprofil lesen
// (lib/sportProfil.ts). tests/sportProfilVergleich.test.mjs vergleicht sie mit
// tests/fixtures/sportVerhalten.json, aufgenommen am 26.12.2026 VOR dem Umbau.
//
// Neu aufnehmen nur, wenn sich das Verhalten einer Sportart aendern SOLL:
//   node --experimental-strip-types --import ./tests/register.mjs tests/sportVerhaltenAufnahme.mjs --schreiben
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { testBefehl } from "../lib/zyklus.ts";
import * as fw from "../lib/framework.ts";
import * as mehrsport from "../lib/mehrsport.ts";
import * as familien from "../lib/einheitenFamilien.ts";
import { betriebeneFamilien, bereinigeSkelettSportarten } from "../lib/skeleton.ts";
import { grundmodell, BLOCK_OPTION_SPORTARTEN } from "../lib/grundmodell.ts";
import { NUR_KRITERIUM_1 } from "../lib/fundament.ts";
import { STRECKEN_SPORTARTEN } from "../lib/hoehenmeter.ts";
import { SPRINT_PIVOT_SPORTARTEN } from "../lib/kraftphase.ts";
import { R83_SPORTARTEN } from "../lib/masters.ts";
import { STOSS_FAMILIEN } from "../lib/beschwerdeRueckkehr.ts";
import { erlaubteSportMinuten, stossWort } from "../lib/lastJeSportart.ts";
import { MSK_FAKTOR_RAD_STANDARD, activityLoad, mskFaktor } from "../lib/trainingLoad.ts";
import { TEST_PROTOKOLLE } from "../lib/thresholds.ts";
import { WERKZEUGE, WERKZEUGE_JE_SPORT } from "../lib/werkzeuge.ts";
import { zielbaenderAus, zielbaenderBlock, zielwertAuftrag } from "../lib/zielBaender.ts";
import { hauptsportZielBlock, hauptsportZielLage } from "../lib/hauptsportZiel.ts";
import { folgeText, langeFolgen } from "../lib/folgetage.ts";
import { schwellenFormat } from "../lib/schwellenFormat.ts";

export const NEUN = ["laufsport", "radsport", "mtb", "triathlon", "hyrox", "fitness", "fussball", "mx", "ski"];
const LEVEL = ["einsteiger", "amateur", "elite"];
const HEUTE = "2026-10-05";
const jeLevel = (f) => Object.fromEntries(LEVEL.map((l) => [l, f(l)]));
const skelett = (sport) => ({ eintraege: [{ tag: "Di", rolle: "fix", sport, hinweis: "Training" }, { tag: "Do", rolle: "locker", sport }] });

function eine(sport) {
  const zweit = sport === "radsport" ? ["laufsport"] : ["radsport"];
  return {
    label: fw.sportLabel(sport),
    test: jeLevel((l) => testBefehl(sport, l)),
    cocktail: jeLevel((l) => fw.getCocktail(sport, l)),
    kraftSlot: [fw.hatMaximalkraftSlot(sport), fw.hasStrengthSlot(sport)],
    framework: jeLevel((l) => fw.buildFrameworkContext(sport, l, null, [], HEUTE, undefined, 8)),
    frameworkTest: fw.buildFrameworkContext(sport, "amateur", null, [], HEUTE, { zyklus: null, lager: null, test: { faellig: true, art: "Feldtest", mitDeload: false, wochenBis: 0 } }, 8),
    fuehrung: [mehrsport.fuehrendeDisziplinPflicht(sport), mehrsport.limiterVerteilung(sport)],
    disziplin: mehrsport.disziplinFuerSport(sport),
    disziplinen: [mehrsport.disziplinenVon(sport, null), mehrsport.disziplinenVon(sport, zweit), mehrsport.istMehrsport(sport, null)],
    mehrsport: jeLevel((l) => mehrsport.mehrsportRegeln({ sport, level: l, disziplinen: mehrsport.disziplinenVon(sport, zweit), mehrsport: true, blockwoche: false, wochenstunden: 8 })),
    familien: [familien.familienDisziplinen(sport), familien.familienDisziplinen(sport, true)],
    familienBlock: jeLevel((l) => familien.familienBlock({ heute: HEUTE, sport, level: l, saison: null })),
    schwellenZusatz: familien.schwellenZusatz(sport),
    schwellenFormate: Array.from({ length: 7 }, (_, i) => { const f = schwellenFormat(new Date("2026-01-05T09:00:00Z"), `2026-0${3 + (i > 3)}-${String(2 + (i % 4) * 7).padStart(2, "0")}`, "amateur", sport); return f.gilt ? f.format.name : f.grund; }),
    betrieben: [...betriebeneFamilien([sport])],
    skelettBleibt: Object.fromEntries(NEUN.map((n) => [n, bereinigeSkelettSportarten(skelett(n), [sport], [])?.eintraege ?? null])),
    grundmodell: grundmodell(sport),
    listen: {
      block: BLOCK_OPTION_SPORTARTEN.has(sport),
      nurKriterium1: NUR_KRITERIUM_1.has(sport),
      strecke: STRECKEN_SPORTARTEN.has(sport),
      sprintPivot: SPRINT_PIVOT_SPORTARTEN.has(sport),
      masters: R83_SPORTARTEN.has(sport),
    },
    werkzeuge: WERKZEUGE_JE_SPORT[sport],
    hauptsportZiel: hauptsportZielBlock(hauptsportZielLage({ sport, goal: "FTP 300", heute: HEUTE, races: [] })),
  };
}

export function aufnahme() {
  const einheit = (type, title, mehr = {}) => ({ type, title, durationMin: 60, date: HEUTE, ...mehr });
  const werte = { lthrRun: 170, lthrRide: 160 };
  const fahrt = (n) => ({ date: `2026-10-${String(n).padStart(2, "0")}`, sessionTyp: "hit", title: "MX Fahrtag: Motos", detail: "", arbeitMin: 40 });
  const verein = (n) => ({ date: `2026-10-${String(n).padStart(2, "0")}`, sessionTyp: "fix", title: "Fussballtraining", detail: "", durationMin: 90 });
  const k = { heute: HEUTE, mindestTage: 2 };
  const leer = zielbaenderAus({ ftpWatts: 250, thresholdPaceMinPerKm: 4.5 }, { rad: "kein Leistungsmesser", lauf: "Schwelle in Klaerung" });
  return JSON.parse(
    JSON.stringify({
      je: Object.fromEntries(NEUN.map((s) => [s, eine(s)])),
      sports: fw.SPORTS,
      stoss: [...STOSS_FAMILIEN].map((f) => [f, stossWort(f)]),
      msk: [MSK_FAKTOR_RAD_STANDARD, mskFaktor("ride"), mskFaktor("run"), mskFaktor("swim"), mskFaktor("other"), mskFaktor("ride", 0.5), mskFaktor("swim", 0.5)],
      protokolle: TEST_PROTOKOLLE,
      werkzeuge: Object.keys(WERKZEUGE),
      steigerung: [[40, 1, 0], [100, 1, 0], [100, 2, 0], [300, 1, 0], [300, 3, 0], [20, 1, 250]].map(([a, b, c]) => erlaubteSportMinuten(a, b, c)),
      folgen: [
        [fahrt(8), fahrt(9)],
        [fahrt(8), fahrt(9), fahrt(10)],
        [verein(6), verein(7), verein(8)],
        [verein(6), fahrt(7), verein(8)],
      ].map((z) => langeFolgen(z, k).map(folgeText)),
      ohneZahl: [zielbaenderBlock(leer), zielwertAuftrag(leer)],
      last: [
        activityLoad(einheit("running", "Dauerlauf", { avgHr: 150, rpe: 5 }), werte),
        activityLoad(einheit("cycling", "Ausfahrt", { rpe: 5 }), werte),
        activityLoad(einheit("cycling", "Ausfahrt"), werte),
        activityLoad(einheit("soccer", "Match", { rpe: 8 }), werte),
        activityLoad(einheit("motocross", "MX Training", { avgHr: 175, rpe: 8 }), werte),
        activityLoad(einheit("motocross", "MX Training", { avgHr: 175 }), werte),
      ],
    }),
  );
}

export const DATEI = fileURLToPath(new URL("./fixtures/sportVerhalten.json", import.meta.url));
if (process.argv.includes("--schreiben")) {
  writeFileSync(DATEI, JSON.stringify(aufnahme(), null, 1) + "\n");
  console.log("geschrieben:", DATEI);
}
