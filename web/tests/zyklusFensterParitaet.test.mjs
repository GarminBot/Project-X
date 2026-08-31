// Wer bekommt das laengere Zyklus-Fenster?
//
// ── DIE FEHLERKLASSE ───────────────────────────────────────────────────────
//
// `zyklusTage` ist ein OPTIONALER Parameter von buildAthleteContext. Fehlt er,
// leitet der Kontext die Zyklustage aus `healthDays` ab — und die reichen
// HEALTH_CONTEXT_DAYS = 60 Tage zurueck. Das RED-S-Zyklussignal urteilt aber
// gegen 45 und 90 Tage (lib/reds.ts), und die Menorrhagie-Regel gegen 90
// (lib/eisen.ts). Ohne den Parameter ist die 90-Tage-Schwelle strukturell
// unerreichbar, und zwar lautlos: kein Fehler, keine Typmeldung, nur ein
// Signal, das nie feuert.
//
// Genau diese Klasse hat das Projekt schon zweimal bezahlt (mealsToday in den
// proaktiven Kanaelen, der Kalender in der Plan-Erstellung). Beide Male war
// der Parameter optional, beide Male fiel es erst einem Nutzer auf.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, sep } from "node:path";

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function dateien(ordner, raus = []) {
  for (const name of readdirSync(ordner)) {
    if (name === "node_modules" || name === ".next") continue;
    const pfad = join(ordner, name);
    if (statSync(pfad).isDirectory()) dateien(pfad, raus);
    else if (/\.(ts|tsx)$/.test(name)) raus.push(pfad);
  }
  return raus;
}

/** Argumentblock jedes Aufrufs, ueber Klammerzaehlung. */
function aufrufe(quelle, marke) {
  const raus = [];
  let i = quelle.indexOf(marke);
  while (i >= 0) {
    let tiefe = 0;
    let j = i + marke.length - 1;
    for (; j < quelle.length; j++) {
      const z = quelle[j];
      if (z === "{" || z === "(") tiefe++;
      else if (z === "}" || z === ")") {
        tiefe--;
        if (tiefe === 0) break;
      }
    }
    raus.push(quelle.slice(i, j + 1));
    i = quelle.indexOf(marke, j);
  }
  return raus;
}

function kontextAufrufer() {
  const mit = [];
  const ohne = [];
  for (const pfad of [...dateien(join(WURZEL, "lib")), ...dateien(join(WURZEL, "app"))]) {
    const rel = pfad.slice(WURZEL.length).split(sep).join("/").replace(/^[/]/, "");
    if (rel === "lib/coach.ts") continue; // die Definition selbst
    const quelle = readFileSync(pfad, "utf8");
    if (!quelle.includes("buildAthleteContext({")) continue;
    for (const [n, block] of aufrufe(quelle, "buildAthleteContext({").entries()) {
      const eintrag = `${rel} (Aufruf ${n + 1})`;
      if (/\bzyklusTage\b/.test(block)) mit.push(eintrag);
      else ohne.push(eintrag);
    }
  }
  return { mit, ohne };
}

test("beide Chat-Pfade sehen dasselbe Zyklus-Fenster", () => {
  // DER WICHTIGSTE FALL. Web und Messenger sind Zwillinge; laeuft einer mit 150
  // Tagen und der andere mit 60, bekommt DERSELBE Athlet je nach Kanal ein
  // anderes Urteil ueber seinen Zyklus. Dieselbe Asymmetrie gab es schon
  // einmal bei der Gespraechs-Kurzfassung.
  const { mit } = kontextAufrufer();
  for (const pfad of ["app/api/coach/route.ts", "lib/chatbot.ts"]) {
    assert.ok(
      mit.some((m) => m.startsWith(pfad)),
      `${pfad} uebergibt zyklusTage nicht — dort gilt weiterhin das 60-Tage-Fenster`,
    );
  }
});

test("die Morgennachricht auch", () => {
  // Sie rendert denselben REDs-Block und ist der Kanal, ueber den ein
  // Zyklus-Befund den Athleten ueberhaupt erreicht.
  const { mit } = kontextAufrufer();
  assert.ok(mit.some((m) => m.startsWith("lib/briefing.ts")));
});

test("kein NEUER Aufrufer faellt still in das kurze Fenster zurueck", () => {
  // Die Liste unten ist der Stand, den ich vorgefunden habe — sie ist eine
  // offene Baustelle, kein Sollzustand. Der Test laesst sie stehen, verhindert
  // aber, dass sie WAECHST: wer einen neuen Kontext-Aufrufer schreibt, muss
  // sich hier bewusst eintragen, statt die Luecke unbemerkt zu vergroessern.
  //
  // Wer einen Eintrag behebt, streicht ihn hier — das ist Absicht.
  const NOCH_OHNE = [
    "lib/healthAlert.ts",
    "lib/meal.ts",
    "lib/nutrition.ts",
    "lib/nutritionStore.ts",
    "lib/plan.ts",
    "lib/planRoll.ts",
    "lib/sync.ts",
    "app/api/internal/measure/route.ts",
  ];
  const { ohne } = kontextAufrufer();
  const neu = ohne.filter((o) => !NOCH_OHNE.some((k) => o.startsWith(k)));
  assert.deepEqual(
    neu,
    [],
    "Diese Aufrufer sind NEU ohne zyklusTage. Dort ist die 90-Tage-Schwelle " +
      "unerreichbar:\n  " + neu.join("\n  "),
  );
});

test("getZyklusTage reicht weiter als das Gesundheitsfenster", async () => {
  // Sonst waere der ganze Parameter wirkungslos.
  const { HEALTH_CONTEXT_DAYS } = await import("../lib/coach.ts");
  const quelle = readFileSync(join(WURZEL, "lib", "repo.ts"), "utf8");
  const m = /getZyklusTage\([^)]*tage\s*=\s*(\d+)/.exec(quelle);
  assert.ok(m, "getZyklusTage hat keinen erkennbaren Vorgabewert mehr");
  const fenster = Number(m[1]);
  assert.ok(
    fenster > HEALTH_CONTEXT_DAYS,
    `getZyklusTage deckt ${fenster} Tage ab, HEALTH_CONTEXT_DAYS aber ${HEALTH_CONTEXT_DAYS} — kein Gewinn`,
  );
  // Und weit genug fuer die strengste Schwelle, die dagegen urteilt.
  const { ZYKLUS_WIEDERHOLT_TAGE } = await import("../lib/reds.ts");
  const { BLUTUNG_FENSTER_TAGE } = await import("../lib/eisen.ts");
  assert.ok(fenster > ZYKLUS_WIEDERHOLT_TAGE, "RF-08(a) koennte 'wiederholt' sonst nie erreichen");
  assert.ok(fenster >= BLUTUNG_FENSTER_TAGE, "RF-11 saehe sonst weniger als sein eigenes Fenster");
});
