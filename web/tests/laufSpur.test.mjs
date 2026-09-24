// "Werden Athleten vertagt?" war eine Meinung, keine Messung.
//
// checked, deferred, dauerMs und reserveMs standen NUR im HTTP-Antwortkoerper
// — und den wirft der externe Cron-Dienst weg. Damit liess sich die Frage, ob
// die sequenzielle Schleife noch traegt, nicht mit Daten beantworten. Genau
// daran ist eine frühere Einschaetzung gescheitert: gemessen wurde die Dauer
// eines MODELLAUFRUFS (5-9 s), waehrend die Schranke gegen einen kompletten
// SCHLEIFENDURCHGANG rechnet (13-39 s laut eigenem Repo).
//
// Zweiter Zweck, der ohne diese Spur unmoeglich war: erkennen, dass ein Lauf
// ABGESCHNITTEN wurde. Vercel beendet bei maxDuration hart — das umgeht jedes
// catch und jedes finally. Ist der "lauf-"-Eintrag deutlich aelter als der
// "tick-"-Eintrag, ist genau das passiert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test schreibt in system_pulse — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { systemPulse } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { merkeLauf, lesePuls } = await import("../lib/heartbeat.ts");

const weg = (id) => db.delete(systemPulse).where(eq(systemPulse.id, id));

test("die Zahlen landen in der Datenbank, nicht nur im Antwortkoerper", async (t) => {
  await weg("lauf-activity-check");
  try {
    await merkeLauf("activity-check", {
      checked: 12,
      deferred: 3,
      errors: 1,
      dauerMs: 41_200,
      reserveMs: 13_400,
    });
    const p = await lesePuls("lauf-activity-check");

    await t.test("es gibt einen Eintrag", () => assert.ok(p));

    await t.test("mit allen Zahlen, in Sekunden gerundet", () => {
      assert.match(p.note, /angesehen=12/);
      assert.match(p.note, /vertagt=3/);
      assert.match(p.note, /fehler=1/);
      assert.match(p.note, /dauer=41s/);
      assert.match(p.note, /reserve=13s/);
    });

    await t.test("und einem frischen Zeitstempel", () => {
      assert.ok(Date.now() - p.at.getTime() < 10_000);
    });
  } finally {
    await weg("lauf-activity-check");
  }
});

test("nur die Zahlen, die es gibt", async (t) => {
  // plan-review hat kein Zeitbudget-Objekt und damit keine Reserve. Eine
  // erfundene 0 waere schlimmer als ein fehlendes Feld — sie saehe aus wie
  // eine Messung.
  await weg("lauf-plan-review");
  try {
    await merkeLauf("plan-review", { checked: 4, errors: 0, dauerMs: 8_000 });
    const p = await lesePuls("lauf-plan-review");
    assert.match(p.note, /angesehen=4/);
    assert.match(p.note, /dauer=8s/);
    await t.test("kein vertagt, keine reserve", () => {
      assert.equal(/vertagt/.test(p.note), false);
      assert.equal(/reserve/.test(p.note), false);
    });
  } finally {
    await weg("lauf-plan-review");
  }
});

test("schreiben darf NIE werfen", async (t) => {
  // Dieselbe Regel wie bei merkePuls: ein Diagnose-Eintrag, der den Lauf
  // mitreisst, waere schlimmer als gar keiner.
  const s = readFileSync(new URL("../lib/heartbeat.ts", import.meta.url), "utf8");
  await t.test("merkeLauf geht ueber merkePuls, und das faengt ab", () => {
    const i = s.indexOf("export async function merkeLauf");
    assert.match(s.slice(i, i + 1400), /await merkePuls\(/);
    const j = s.indexOf("export async function merkePuls");
    assert.match(s.slice(j, j + 700), /catch \(err\)/);
  });
});

test("alle vier Routen schreiben ihre Spur", async (t) => {
  for (const f of ["activity-check", "morning-briefing", "nutrition-check", "plan-review"]) {
    const s = readFileSync(new URL(`../app/api/cron/${f}/route.ts`, import.meta.url), "utf8");

    await t.test(`${f} ruft merkeLauf`, () => {
      assert.match(s, new RegExp(`merkeLauf\\("${f}"`), `${f} schreibt keine Spur`);
    });

    await t.test(`${f} schreibt VOR der Rueckgabe`, () => {
      // Danach waere sie unerreichbar.
      const m = s.indexOf(`merkeLauf("${f}"`);
      const r = s.indexOf("return {", m - 400);
      assert.ok(m > 0 && (r < 0 || r > m), `${f}: merkeLauf steht hinter dem return`);
    });
  }
});

test("/admin zeigt die Spur und erkennt einen abgeschnittenen Lauf", async (t) => {
  const s = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");

  await t.test("alle vier Routen werden geladen", () => {
    assert.match(s, /lauf-\$\{r\}/);
    assert.match(s, /"activity-check", "morning-briefing", "nutrition-check", "plan-review"/);
  });

  await t.test("die Zahlen werden angezeigt", () => {
    assert.match(s, /puls\.note \?\? "ohne Zahlen"/);
  });

  await t.test("und ein abgebrochener Lauf wird benannt", () => {
    // Das ist der Teil, den es vorher gar nicht gab: ein harter
    // Vercel-Abbruch hinterlaesst sonst KEINE Spur.
    //
    // Das Kriterium hat sich am 25.08. geaendert, und zwar weil das alte zu
    // schwach war: es verglich das Alter der Lauf-Zeile mit dem des
    // tick-Eintrags und griff deshalb NUR bei activity-check. Die drei
    // anderen Routen konnten gar nicht auffallen — eine Route, die JEDES Mal
    // abbricht, sah aus wie eine, die es noch nie gab (kein Eintrag). Genau
    // so lag plan-review in Produktion: es rollte nachweislich Plaene
    // ("plan-roll" wird ausschliesslich dort beansprucht) und hatte trotzdem
    // nie eine Zeile.
    //
    // Jetzt setzt sofortAnnehmen eine STARTMARKE, und die Erkennung fragt,
    // ob sie noch dasteht. Siehe tests/laufStartmarke.test.mjs.
    assert.match(s, /const abgeschnitten =/);
    assert.match(s, /abgebrochen — der Lauf hat begonnen, aber nie sein Ende erreicht/);
  });

  await t.test("die Karte sagt, wofuer die Zahlen da sind", () => {
    // Ohne das ist es nur eine weitere Zahl auf einer vollen Seite.
    assert.match(s, /Werden Athleten vertagt/);
  });
});
