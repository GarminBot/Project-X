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

test("JEDER Kontext-Aufrufer uebergibt zyklusTage — kein Rest mehr", () => {
  // Bis zum 07.09.2026 stand hier eine Liste von acht Aufrufern, die das
  // Fenster NICHT uebergaben (neun Aufrufe: measure baut den Kontext zweimal).
  // Sie war als "offene Baustelle" markiert und durfte nur nicht wachsen.
  // Jetzt ist sie leer, und der Parameter ist in buildAthleteContext PFLICHT —
  // ein neuer Aufrufer ohne zyklusTage faellt schon am Typecheck, und dieser
  // Test faengt zusaetzlich das, was der Compiler nicht sieht.
  const { mit, ohne } = kontextAufrufer();
  assert.deepEqual(
    ohne,
    [],
    "Diese Aufrufer uebergeben zyklusTage nicht. Dort waere die 90-Tage-Schwelle " +
      "unerreichbar:\n  " + ohne.join("\n  "),
  );
  // Und die Liste ist nicht deshalb leer, weil niemand mehr den Kontext baut. Elf seit
  // dem 12.11.2026 (bis dahin zwoelf, mit dem Nachtlauf lib/planRoll.ts).
  assert.ok(mit.length >= 11, `nur ${mit.length} Aufrufe gefunden — der Waechter misst nicht mehr, was er soll`);
});

test("buildAthleteContext leitet das Fenster NICHT mehr aus healthDays ab", () => {
  // Der alte Rueckfall (`params.zyklusTage ?? healthDays.filter(...)`) war
  // genau der Mechanismus, der neun Aufrufer still auf 60 Tage setzte. Kommt
  // er zurueck, ist der Pflicht-Parameter oben wieder umgehbar.
  const quelle = readFileSync(join(WURZEL, "lib", "coach.ts"), "utf8");
  assert.ok(
    !/zyklusTage\s*\?\?\s*healthDays/.test(quelle) && !/params\.zyklusTage\s*\?\?\s*\n?\s*healthDays/.test(quelle),
    "coach.ts faellt wieder auf healthDays zurueck",
  );
  // Der Parameter selbst ist Pflicht, nicht optional.
  const params = quelle.slice(quelle.indexOf("export function buildAthleteContext(params: {"));
  assert.ok(/\n  zyklusTage: \{ date: string; fluss: string \| null \}\[\];/.test(params), "zyklusTage ist wieder optional (zyklusTage?:)");
  assert.ok(!/\n  zyklusTage\?:/.test(params.slice(0, 20000)));
});

test("der Tresor-Zustand traegt das Fenster aus derselben Quelle", () => {
  // loadAthleteState ist die eine Ladung je Phase (Post-Workout, Alarm,
  // Naehrstoff-Check). Holt es das Fenster nicht ueber getZyklusTage, sehen
  // diese drei Kanaele wieder nur, was healthDays hergibt.
  const quelle = readFileSync(join(WURZEL, "lib", "engines", "state.ts"), "utf8");
  assert.ok(quelle.includes("getZyklusTage(userId)"), "state.ts laedt das Zyklus-Fenster nicht");
  assert.ok(/\n  zyklusTage: Awaited<ReturnType<typeof getZyklusTage>>;/.test(quelle), "AthleteState traegt zyklusTage nicht");
  // Und die Kanaele nehmen es von dort, statt selbst zu laden.
  for (const [datei, erwartet] of [
    ["lib/sync.ts", "zyklusTage, races, memory, garmin, quellenReihenfolge } = engineState"],
    ["lib/healthAlert.ts", "healthDays, zyklusTage } = s"],
    ["lib/nutrition.ts", "s ? s.zyklusTage : await getZyklusTage(userId)"],
  ]) {
    assert.ok(readFileSync(join(WURZEL, datei), "utf8").includes(erwartet), `${datei}: nimmt zyklusTage nicht aus dem Zustand`);
  }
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
