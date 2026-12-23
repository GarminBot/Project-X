// Eine Schwelle, die den eigenen Aufzeichnungen klar widerspricht (lib/schwellenWiderspruch.ts).
//
// Der Anlass (Analyse aller Konten, 15.11.2026): Schwellenpace 7:01/km bei einem, der 6:37/km
// locker laeuft; 6:16/km bei einem, der 6:05/km mit Ø 136 bpm laeuft; Schwellenpuls 182 bei
// einem Marathon mit Ø 183 bpm. Entscheid 17.11.2026: nie ueberschreiben, dem Coach den
// Widerspruch nennen, er fragt einmal nach oder schlaegt einen Test vor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { schwellenWidersprueche, schwellenWiderspruchBlock, MIN_MINUTEN } = await import("../lib/schwellenWiderspruch.ts");
const { schwelleAusTest } = await import("../lib/thresholds.ts");

const lauf = (date, durationMin, pace, hr) => ({ date, type: "running", durationMin, avgPaceMinPerKm: pace, avgHr: hr });
const rad = (date, durationMin, hr) => ({ date, type: "cycling", durationMin, avgPaceMinPerKm: null, avgHr: hr });

test("Schwellenpace zu langsam: so schnell gelaufen und dabei locker", () => {
  // Wie beim MX-Konto: 7:01/km, gelaufen 6:37/km mit Ø 145 bpm bei Schwellenpuls 179.
  const w = schwellenWidersprueche({ thresholdPaceMinPerKm: 7.01, lthrRun: 179 }, [lauf("2026-11-14", 26, 6.61, 145), lauf("2026-11-10", 40, 7.3, 140)]);
  assert.equal(w.length, 1);
  assert.equal(w[0].feld, "thresholdPaceMinPerKm");
  assert.match(w[0].text, /^Schwellenpace 7:01\/km wirkt zu langsam: am 14\.11\. 26 Min Lauf in 6:37\/km bei Ø 145 bpm, also locker \(Schwellenpuls 179\)\.$/);
  // Wie beim Fitness-Konto: 6:16/km, gelaufen 6:05/km mit Ø 136 bpm bei Schwellenpuls 159.
  assert.equal(schwellenWidersprueche({ thresholdPaceMinPerKm: 6.27, lthrRun: 159 }, [lauf("2026-11-12", 35, 6.09, 136)])[0]?.feld, "thresholdPaceMinPerKm");
  // So schnell, aber hart (Ø ueber 90 % des Schwellenpulses): kein Widerspruch.
  assert.deepEqual(schwellenWidersprueche({ thresholdPaceMinPerKm: 4.5, lthrRun: 175 }, [lauf("2026-11-12", 25, 4.45, 170)]), []);
  // Ohne Puls nur mit deutlichem Abstand.
  assert.equal(schwellenWidersprueche({ thresholdPaceMinPerKm: 6.0 }, [lauf("2026-11-12", 30, 5.8, null)]).length, 0, "3 % schneller ohne Puls: offen");
  assert.equal(schwellenWidersprueche({ thresholdPaceMinPerKm: 6.0 }, [lauf("2026-11-12", 30, 5.6, null)]).length, 1, "7 % schneller ohne Puls");
  // Kuerzer als MIN_MINUTEN zaehlt nicht.
  assert.deepEqual(schwellenWidersprueche({ thresholdPaceMinPerKm: 7.01, lthrRun: 179 }, [lauf("2026-11-14", MIN_MINUTEN - 1, 5.0, 140)]), []);
});

test("ein 20-Minuten-Test ohne Puls widerspricht nie der Schwelle, die aus ihm stammt", () => {
  for (let sek = 180; sek <= 420; sek++) {
    const roh = Math.round((sek / 60) * 100) / 100;
    const { wert } = schwelleAusTest("thresholdPaceMinPerKm", roh, "20min_lauf");
    assert.ok(wert > roh, "Vorbedingung: der Test ist schneller als die Schwelle");
    const einheit = { date: "2026-12-22", type: "Laufen", title: "Test", durationMin: 20, avgHr: null, avgPaceMinPerKm: roh };
    assert.deepEqual(schwellenWidersprueche({ thresholdPaceMinPerKm: wert }, [einheit]), [], `${roh} → ${wert}`);
  }
  // Klar schneller bleibt ein Widerspruch.
  assert.equal(schwellenWidersprueche({ thresholdPaceMinPerKm: 5 }, [{ date: "2026-12-22", type: "Laufen", durationMin: 20, avgHr: null, avgPaceMinPerKm: 4.6 }]).length, 1);
});

test("Schwellenpuls zu tief: so lange darueber haelt niemand", () => {
  // Wie beim Laeufer mit dem Marathon: Ø 183 bpm ueber fast vier Stunden, Schwellenpuls 182.
  const w = schwellenWidersprueche({ lthrRun: 182, thresholdPaceMinPerKm: 4.79 }, [lauf("2026-10-25", 235, 5.44, 183)]);
  assert.equal(w.length, 1);
  assert.equal(w[0].feld, "lthrRun");
  assert.match(w[0].text, /^Schwellenpuls Laufen 182 bpm wirkt zu tief: am 25\.10\. 235 Min mit Ø 183 bpm/);
  // 20 bis 60 Minuten: erst mehr als 3 % darueber.
  assert.deepEqual(schwellenWidersprueche({ lthrRun: 171 }, [lauf("2026-10-21", 20, 4.03, 171), lauf("2026-11-14", 30, 3.97, 175)]), [], "ein Feldtest liegt an der Schwelle");
  assert.equal(schwellenWidersprueche({ lthrRun: 160 }, [lauf("2026-11-14", 30, 4.5, 170)]).length, 1);
  // Das Rad fuer sich.
  assert.equal(schwellenWidersprueche({ lthrRide: 133 }, [rad("2026-11-01", 90, 146)])[0]?.feld, "lthrRide");
  assert.deepEqual(schwellenWidersprueche({ lthrRide: 133 }, [lauf("2026-11-01", 90, 6.0, 146)]), [], "ein Lauf sagt nichts ueber den Radpuls");
});

test("ein zu hoher Schwellenpuls laesst sich aus Durchschnitten nicht belegen — kein Hinweis", () => {
  // Wie beim Konto mit dem Feldtest vom 19.09.: der Test steht mit Ein- und Auslaufen da.
  assert.deepEqual(schwellenWidersprueche({ lthrRun: 160, thresholdPaceMinPerKm: 4.53 }, [lauf("2026-09-19", 45, 5.31, 147), lauf("2026-11-10", 60, 6.2, 135)]), []);
});

test("bestaetigt der Athlet die Zahl, kommt der Hinweis nicht wieder — bis sich die Zahl aendert", () => {
  const einheiten = [lauf("2026-11-14", 26, 6.61, 145)];
  assert.deepEqual(schwellenWidersprueche({ thresholdPaceMinPerKm: 7.01, lthrRun: 179, __bestaetigt: { thresholdPaceMinPerKm: 7.01 } }, einheiten), []);
  assert.equal(schwellenWidersprueche({ thresholdPaceMinPerKm: 7.2, lthrRun: 179, __bestaetigt: { thresholdPaceMinPerKm: 7.01 } }, einheiten).length, 1);
  assert.deepEqual(schwellenWidersprueche(null, einheiten), []);
});

test("der Block sagt: nichts selbst aendern, einmal fragen, Bestaetigung speichern", () => {
  assert.equal(schwellenWiderspruchBlock([]), "");
  const b = schwellenWiderspruchBlock(schwellenWidersprueche({ thresholdPaceMinPerKm: 7.01, lthrRun: 179 }, [lauf("2026-11-14", 26, 6.61, 145)]));
  assert.match(b, /^## Schwellen pruefen \(gerechnet\)\n- Schwellenpace 7:01\/km wirkt zu langsam/);
  assert.match(b, /Aendere keine Schwelle von dir aus\. Sprich es EINMAL an/);
  assert.match(b, /setz schwelleBestaetigt mit dem Feld/);
  // Der Coach-Kontext zeigt ihn unter den Leistungsschwellen, aus den zusammengefuehrten Einheiten.
  const coach = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.match(coach, /schwellenWidersprueche\(schwellen, einheiten\.filter/);
  assert.ok(coach.indexOf("${schwellenPruefen ?") > coach.indexOf("## Leistungsschwellen"));
});

test("ueber das Werkzeug: schwelleBestaetigt speichert den Wert, der gilt", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { db } = await import("../db/index.ts");
  const { users } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { getAthleteProfile, updateAthleteProfile } = await import("../lib/repo.ts");
  const { executePerformanceTool } = await import("../lib/performanceTool.ts");
  const [u] = await db.insert(users).values({ email: `schwelle-${randomUUID()}@test.local`, name: "Schwelle" }).returning();
  try {
    await getAthleteProfile(u.id);
    await updateAthleteProfile(u.id, { performanceSettings: { thresholdPaceMinPerKm: 7.01, lthrRun: 179 } });
    const r = await executePerformanceTool(u.id, { schwelleBestaetigt: ["thresholdPaceMinPerKm", "ftpWatts"], reasoning: "Er will 7:01 stehen lassen." });
    assert.match(r, /Bestaetigt, der Hinweis «Schwellen pruefen» kommt nicht wieder/);
    const ps = (await getAthleteProfile(u.id)).performanceSettings;
    assert.deepEqual(ps.__bestaetigt, { thresholdPaceMinPerKm: 7.01 }, "nur ein bestaetigbares Feld mit Wert");
    assert.equal(ps.thresholdPaceMinPerKm, 7.01, "der Wert selbst bleibt");
  } finally {
    await db.delete(users).where(eq(users.id, u.id));
  }
});
