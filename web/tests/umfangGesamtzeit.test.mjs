// Etappe 6 des Framework-Deltas vom 14.11.2026 (17.11.2026): zwei Reste aus Etappe 2.
//
// 1. Strava liefert als Dauer die Bewegungszeit, die Planzeile meint die ganze Dauer. Eine
//    Stadtfahrt von 90 Minuten stand mit rund 78 im Schnitt, und die Grenze (Schnitt + 10 %)
//    sank Woche fuer Woche, obwohl der Athlet genau den Plan fuhr. Jetzt zaehlt die Gesamtzeit
//    (activities.gesamt_min), Stopps hoechstens bis zu einem Viertel der Bewegungszeit.
// 2. Eine Woche, die der Plan selbst Entlastung nennt, pruefte nur der Neuaufbau an seinem
//    eigenen Vorschlag. Jetzt merkt sich der Neuaufbau die Woche seines Labels
//    (athlete_profiles.plan_phase_woche), und /plan, Edit-Werkzeug, Netz und Chat pruefen sie.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { umfangsMinuten, STOPP_ANTEIL_MAX, umfangsVerstoesse } = await import("../lib/wochenumfang.ts");
const { baueWochenKontext } = await import("../lib/planPruefKontext.ts");
const { pruefePlan, umfangKontextAus } = await import("../lib/planSanity.ts");
const { fetchStravaActivities } = await import("../lib/strava.ts");
const { shiftIsoDate } = await import("../lib/time.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

const HEUTE = "2026-11-18";
const MO2 = "2026-11-23";
const VORWOCHEN = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"];
const MEMBER = new Date("2026-01-05T00:00:00Z");
const PROFIL = (o = {}) => ({ sport: "laufsport", level: "amateur", memberSince: MEMBER, birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null, beschwerden: null, ...o });
const LEER = { tage: 56, einheiten: 20, minutenProWoche: 250, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };

let nr = 0;
const lauf = (date, min) => ({ id: `g${++nr}`, source: "Garmin", date, title: "Lauf", type: "running", distanceKm: 10, durationMin: min, avgHr: 140, avgPaceMinPerKm: 5.5, startedAt: `${date} 07:00:00` });
/** Vier Wochen mit je 300 Min (eine Einheit je Montag). */
const vierWochen = () => VORWOCHEN.map((m) => lauf(m, 300));
/** Ein Plan von heute bis Sonntag der naechsten Woche: je Tag eine Zeile. */
const plan = (minuten) =>
  Array.from({ length: 12 }, (_, i) => {
    const d = shiftIsoDate(HEUTE, i);
    const m = minuten(d);
    return { date: d, title: m ? "Lockerer Dauerlauf" : "Ruhetag", detail: "", sessionTyp: m ? "z1z2" : "ruhe", durationMin: m };
  });
const baue = (o = {}) =>
  baueWochenKontext({
    profile: PROFIL(o.profile),
    races: [],
    heute: HEUTE,
    aktivitaeten: o.aktivitaeten ?? vierWochen(),
    krank: false,
    terminTage: [],
    rennserien: [],
    vergangen: [],
  });

test("Gesamtzeit: Stopps zaehlen bis zu einem Viertel der Bewegungszeit", () => {
  assert.equal(STOPP_ANTEIL_MAX, 0.25);
  assert.equal(umfangsMinuten({ durationMin: 78 }), 78, "ohne Gesamtzeit die Dauer");
  assert.equal(umfangsMinuten({ durationMin: 78, gesamtMin: null }), 78);
  assert.equal(umfangsMinuten({ durationMin: 78, gesamtMin: 90 }), 90, "die Stadtfahrt: die ganze Dauer");
  assert.equal(umfangsMinuten({ durationMin: 80, gesamtMin: 160 }), 100, "eine Stunde Kaffeepause zaehlt nicht");
  assert.equal(umfangsMinuten({ durationMin: 60, gesamtMin: 55 }), 60, "eine Gesamtzeit unter der Bewegungszeit zaehlt nicht");
  assert.equal(umfangsMinuten({ durationMin: 0, gesamtMin: 30 }), 0);
});

test("Strava: elapsed_time landet als Gesamtzeit, die Dauer bleibt die Bewegungszeit", async () => {
  const echt = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify([
        { id: 1, name: "Stadtfahrt", type: "Ride", start_date_local: "2026-11-10T07:00:00Z", distance: 30000, moving_time: 4680, elapsed_time: 5400 },
        { id: 2, name: "Lauf", type: "Run", start_date_local: "2026-11-11T07:00:00Z", distance: 10000, moving_time: 3600 },
      ]),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  try {
    const zeilen = await fetchStravaActivities("tok", 0);
    assert.deepEqual(zeilen.map((z) => [z.durationMin, z.gesamtMin]), [[78, 90], [60, null]]);
  } finally {
    globalThis.fetch = echt;
  }
});

test("Der Schnitt rechnet die Gesamtzeit mit — wer den Plan faehrt, verliert nichts an der Grenze", () => {
  const fahrt = (date) => ({ id: `s${++nr}`, source: "Strava", date, title: "Stadtfahrt", type: "Rad", distanceKm: 30, durationMin: 78, gesamtMin: 90, avgHr: 130, avgPaceMinPerKm: null, startedAt: `${date}T07:00:00Z` });
  const fahrten = VORWOCHEN.flatMap((m) => [0, 2, 4].map((d) => fahrt(shiftIsoDate(m, d))));
  assert.equal(baue({ aktivitaeten: fahrten }).kontext.umfang.schnitt.minuten, 270, "3 × 90, nicht 3 × 78");
  const ohne = fahrten.map((f) => ({ ...f, gesamtMin: null }));
  assert.equal(baue({ aktivitaeten: ohne }).kontext.umfang.schnitt.minuten, 234, "ohne Gesamtzeit wie bisher");
});

test("Eine Woche, die der gespeicherte Plan Entlastung nennt, prueft auch /plan", () => {
  // Naechste Woche sechs Tage zu 50 Min = 300, so viel wie der Schnitt: als gewoehnliche Woche
  // unter der Grenze, als Entlastungswoche (hoechstens 75 % = 225) zu viel.
  const voll = plan((d) => (d >= MO2 ? 50 : 0));
  const umfang = (k) => pruefePlan(voll, LEER, k.kontext).filter((b) => b.art === "umfang");
  const zyklus = baue();
  assert.equal(zyklus.kontext.umfang.entlastungAm(MO2), false, "die Woche ist keine Entlastungswoche des Zyklus");
  assert.deepEqual(umfang(zyklus), [], "ohne Label nichts");

  const benannt = baue({ profile: { planPhaseLabel: "Entlastungswoche", planPhaseWoche: MO2 } });
  const b = umfang(benannt);
  assert.equal(b.length, 1, JSON.stringify(b.map((x) => x.text)));
  assert.match(b[0].text, /der Plan nennt sie Entlastung/);
  assert.equal(b[0].datum, MO2);

  assert.deepEqual(umfang(baue({ profile: { planPhaseLabel: "Entlastungswoche", planPhaseWoche: null } })), [], "ohne Woche weiss niemand, welche gemeint ist");
  assert.deepEqual(umfang(baue({ profile: { planPhaseLabel: "Aufbauwoche (nach der Entlastung)", planPhaseWoche: MO2 } })), [], "meint eine andere Woche");

  // Der Neuaufbau gibt das Label seines Vorschlags ausdruecklich mit: null heisst "keines",
  // das gespeicherte des letzten Laufs gilt dann nicht.
  const zeilen = voll.map((w) => ({ ...w, pinned: false }));
  const k = umfangKontextAus(benannt.kontext);
  assert.equal(umfangsVerstoesse(zeilen, k).length, 1);
  assert.deepEqual(umfangsVerstoesse(zeilen, k, null), []);
});

test("Verdrahtung: der Neuaufbau merkt sich die Woche seines Labels, alle Leser geben sie mit", () => {
  const p = lies("../lib/plan.ts");
  assert.match(p, /planPhaseLabel: currentPhase\.label, planPhaseFocus: currentPhase\.focus, planPhaseWoche: phaseWoche \?\? null/);
  assert.match(p, /await recordRegenerationOutcome\(userId, null, phase, ausblick, stand, wochenMontag\(von\) === von \? von : null\);/);
  assert.match(lies("../lib/planPruefKontext.ts"), /benanntEntlastung: nenntEntlastung\(profile\.planPhaseLabel\) && profile\.planPhaseWoche \? profile\.planPhaseWoche : null,/);
  // Der Chat baut sein Profil als Literal: dort muessen beide Felder stehen.
  assert.match(lies("../lib/coach.ts"), /planPhaseLabel: profile\.planPhaseLabel \?\? null,\s*planPhaseWoche: profile\.planPhaseWoche \?\? null,/);
  // "Zurueck zum Standardplan" loescht das Label und seine Woche.
  assert.match(lies("../lib/actions.ts"), /planPhaseLabel: null, planPhaseFocus: null, planPhaseWoche: null,/);
  const repo = lies("../lib/repo.ts");
  assert.match(repo, /planPhaseWoche: profile\.planPhaseWoche \?\? null,/, "getAthleteProfile liest die Woche");
  // Die Gesamtzeit: im Kontext-Select, im Upsert (coalesce) und in der Migration.
  assert.match(repo, /gesamtMin: activitiesTable\.gesamtMin,/);
  assert.match(repo, /gesamtMin: sql`coalesce\(\$\{ex\(t\.gesamtMin\)\}, \$\{t\.gesamtMin\}\)`/);
  assert.match(
    lies("../db/migrations/0124_umfang_gesamtzeit_phasenwoche.sql"),
    /ADD COLUMN IF NOT EXISTS "gesamt_min" integer;\s*ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "plan_phase_woche" text;/,
  );
});
