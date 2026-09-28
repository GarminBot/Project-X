// ERZEUGT von video/aufnahme/baue-saat.mjs aus site/werkzeug/bilder/seed-demo.mjs.
// Testkonto "Lea Brunner" fuer das Launch-Video, nur lokale Datenbank.
// Saet das Demo-Konto "Lea Brunner" (das lokale Testkonto mwensch@test.local)
// mit ERFUNDENEN, in sich stimmigen Daten fuer die Screenshots der Website.
// Nur lokale Datenbank. Loescht vorher alle Zeilen des Kontos in den
// betroffenen Tabellen und schreibt sie neu — wiederholbar.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

import { fileURLToPath } from "node:url";
const WEB = fileURLToPath(new URL("../../web", import.meta.url));
const require = createRequire(WEB + "/package.json");
const { Pool } = require("pg");
const env = Object.fromEntries(
  readFileSync(WEB + "/.env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
if (!/localhost|127\.0\.0\.1/.test(env.DATABASE_URL)) throw new Error("Nur gegen die lokale Datenbank!");
const pool = new Pool({ connectionString: env.DATABASE_URL });
const U = "7e5a1ea0-b7a1-4c0d-9a1e-5e11c0ac4001";
const HEUTE = "2026-09-29"; // Dienstag — das einzige Datum, das von Hand gesetzt wird

// Zeitstempel aus JavaScript, nicht mit now() der Datenbank: mit zeitreise.cjs
// laeuft die JS-Uhr auf dem Demo-Tag, Postgres bliebe beim echten Datum — und
// "vor 6 Minuten" hiesse dann "in 10 Tagen". Ohne Zeitreise dasselbe wie now().
const JETZT = () => `'${new Date().toISOString()}'::timestamptz`;
// Alles, was am Kalender haengt, leitet sich davon ab: der Donnerstag mit der
// Erkaeltung, das Plauschturnier am Samstag der Folgewoche. Sonst aendert wer
// HEUTE anpasst eine Stelle und uebersieht vier.
const AUSFALL_MONTAG = "2026-09-14"; // die Woche mit der Erkaeltung

// Deterministischer Zufall, damit jeder Lauf dieselben Daten liefert.
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const zw = (a, b) => a + rnd() * (b - a);
const rz = (a, b) => Math.round(zw(a, b));
const r1 = (x) => Math.round(x * 10) / 10;

const TAG = 86400000;
const d = (iso) => new Date(iso + "T12:00:00Z");
const iso = (dt) => dt.toISOString().slice(0, 10);
const plus = (isoTag, n) => iso(new Date(d(isoTag).getTime() + n * TAG));
const wt = (isoTag) => ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][d(isoTag).getUTCDay()];
// Ortszeit Zuerich (Sommerzeit, UTC+2) -> UTC-Zeitstempel als Text
const utc = (isoTag, hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  const t = new Date(Date.UTC(...isoTag.split("-").map(Number).map((v, i) => (i === 1 ? v - 1 : v)), h - 2, m));
  // Mit "Z": timestamptz-Spalten lesen sonst Ortszeit, Spalten ohne Zeitzone ignorieren das Z ohnehin.
  return t.toISOString().replace("T", " ").slice(0, 19) + "Z";
};

async function run() {
  const c = await pool.connect();
  try {
    await c.query("begin");

    // ---- Aufraeumen ------------------------------------------------------
    for (const t of [
      "activities", "health_metrics", "planned_workouts", "coach_messages", "meals", "races", "garmin_metrics",
      "calendar_events", "calendars", "tagesbloecke", "memory_entries", "sent_notifications", "scheduled_messages", "watch_ziele",
    ]) {
      await c.query(`delete from ${t} where user_id = $1`, [U]);
    }

    // ---- Konto anlegen (nur beim ersten Lauf) -----------------------------
    await c.query("insert into users (id, email, name) values ($1, 'lea.video@test.local', 'Lea Brunner') on conflict (id) do nothing", [U]);
    await c.query(`insert into athlete_profiles (user_id, einwilligung_am) values ($1, ${JETZT()}) on conflict (user_id) do nothing`, [U]);
    const garminDa = (await c.query("select 1 from connections where user_id=$1 and provider='garmin'", [U])).rowCount;
    if (!garminDa) {
      await c.query(
        `insert into connections (id, user_id, provider, access_token_enc, refresh_token_enc, expires_at, external_id, meta, connected_at, last_synced_at)
         values ($1,$2,'garmin','demo','demo', ${JETZT()} + interval '30 days', 'demo-garmin', '{}', '2026-08-01 08:00:00', ${JETZT()})`,
        [randomUUID(), U],
      );
    }

    // ---- Konto und Profil ------------------------------------------------
    await c.query("update users set name = $2 where id = $1", [U, "Lea Brunner"]);
    const perf = { lthrRun: 172, thresholdPaceMinPerKm: 4.75, lthrRide: 165, ftpWatts: 190 };
    const targets = {
      calories: 2100, carbs: 260, protein: 110, fat: 70,
      rationale: "Ruhiger Tag: Grundumsatz aus Geburtsjahr, Grösse und Gewicht plus Alltag. Protein 1.6 g/kg, Fett 1.1 g/kg, der Rest Kohlenhydrate.",
      day: {
        date: HEUTE, calories: 2450, carbs: 330, protein: 115, fat: 75,
        trainingSummary: "Heute bereits absolviert: Lockerer Dauerlauf, 45 Min. Laut Plan vorgesehen: Lauftreff, 60 Min (19:00).",
        rationale: "Zwei Einheiten mit zusammen 105 Minuten: der Bedarf liegt 350 kcal über dem ruhigen Tag, davon 70 g Kohlenhydrate mehr — die zweite Einheit am Abend braucht volle Speicher.",
        trainingKey: `${HEUTE}:dauerlauf45+lauftreff60`,
      },
    };
    const skelett = {
      eintraege: [
        { tag: "Mo", rolle: "ruhe" },
        { tag: "Di", rolle: "fix", hinweis: "Lauftreff, 19:00" },
        { tag: "Do", rolle: "schluessel", anker: true },
        { tag: "Sa", rolle: "grundlage", sport: "radsport" },
        { tag: "So", rolle: "schluessel", hinweis: "Longrun", anker: true },
      ],
      gesetztAm: "2026-08-02T18:20:00.000Z",
      quelle: "chat",
      wortlaut: "Montag frei, dienstags Lauftreff um 19:00, Donnerstag die harte Einheit, samstags Rad, sonntags der Longrun.",
    };
    await c.query(
      `update athlete_profiles set
         goal=$2, city=$3, timezone='Europe/Zurich', birth_year=1994, height_cm=168, sex='w', training_age_years=6,
         weekly_goal_hours=6, sport='laufsport', secondary_sports=$4, level='amateur', coach_style='partner',
         morning_briefing_enabled=true, morning_briefing_time='06:30', morning_briefing_last_sent_date=$5,
         nutrition_check_last_sent_date=$5, performance_settings=$6, nutrition_targets=$7,
         plan_phase_label='Aufbau', plan_phase_focus=$8, plan_last_regenerated_at=${JETZT()} - interval '20 hours',
         plan_last_attempt_at=${JETZT()} - interval '20 hours', plan_last_regeneration_error=null,
         training_skeleton=$9, setup_completed_at='2026-08-01 07:40:00', setup_schritt=null,
         coach_intro_completed=true, probezeit_frei_dauerhaft=true, cycle_consent_at=null,
         wake_state=null, race_candidates=null, plan_batch=null, coach_last_turn=null, proactive_last_run=null,
         morning_briefing_claimed_at=null, plan_regen_claimed_at=null, ki_zweitmeinung=$10, constraints=$11, preferences=$12
       where user_id=$1`,
      [
        U,
        "Halbmarathon im November unter 1:45",
        "Winterthur",
        JSON.stringify(["radsport"]),
        HEUTE,
        JSON.stringify(perf),
        JSON.stringify(targets),
        "Grundlage halten, eine Qualitätseinheit pro Woche, der Longrun wächst alle zwei Wochen um zehn Minuten.",
        JSON.stringify(skelett),
        JSON.stringify({
          date: HEUTE, einverstanden: true, risiko: "ok",
          befunde: [{ titel: "HRV stabil über drei Wochen", begruendung: "62 bis 71 ms ohne Abwärtstrend, Ruhepuls flach bei 51." }],
          kurztext: "Erholung stabil, keine schleichende Verschiebung. Der Aufbau trägt.",
          modell: "demo", erstelltAm: new Date().toISOString(),
        }),
        "Knie-OP 2023 (Meniskus): keine harten Bergabläufe, Longrun nur auf flachen Strecken.",
        "Läuft am liebsten morgens. Verträgt keine Gels — Riegel und Bananen.",
      ],
    );

    // ---- Verbindungen ----------------------------------------------------
    await c.query(
      `update connections set last_synced_at = ${JETZT()} - interval '6 minutes', external_id='demo-garmin',
         meta = $2 where user_id=$1 and provider='garmin'`,
      [U, JSON.stringify({ letzteLieferung: { at: new Date(Date.now() - 6 * 60000).toISOString(), anzahl: 1 }, letzterSync: { at: new Date(Date.now() - 6 * 60000).toISOString(), teile: [{ name: "Aktivitäten", fehler: false, ergebnis: "1 neue Einheit" }, { name: "Gesundheit", fehler: false, ergebnis: "Schlaf, Ruhepuls, HRV für heute" }] } })],
    );
    const stravaVorhanden = (await c.query("select 1 from connections where user_id=$1 and provider='strava'", [U])).rowCount;
    if (!stravaVorhanden) {
      await c.query(
        `insert into connections (id, user_id, provider, access_token_enc, refresh_token_enc, expires_at, external_id, meta, connected_at, last_synced_at)
         values ($1,$2,'strava','demo','demo', ${JETZT()} + interval '5 hours', '7788123', $3, '2026-08-01 08:05:00', ${JETZT()} - interval '12 minutes')`,
        [randomUUID(), U, JSON.stringify({ letzteLieferung: { at: new Date(Date.now() - 12 * 60000).toISOString(), anzahl: 1 } })],
      );
    }

    const telegramVorhanden = (await c.query("select 1 from connections where user_id=$1 and provider='telegram'", [U])).rowCount;
    if (!telegramVorhanden) {
      await c.query(
        `insert into connections (id, user_id, provider, access_token_enc, refresh_token_enc, expires_at, external_id, meta, connected_at, last_synced_at)
         values ($1,$2,'telegram','','',null,'5551234567',$3,'2026-08-01 08:20:00',null)`,
        [randomUUID(), U, JSON.stringify({ chatId: 5551234567, username: "lea_b" })],
      );
    }
    // ---- Aktivitaeten: 16 Wochen ab Mo 25.05. bis heute -------------------
    // Laenger als das 84-Tage-Fenster der Analyse, damit die Trainingslast am
    // linken Rand schon einen Wert hat statt bei null zu beginnen. Der Faktor
    // je Kalenderwoche ist derselbe wie vorher (w = 8 ist der 20.07.), die
    // gezogenen Zufallswerte sind es NICHT: acht Wochen davor verschieben jede
    // spaetere Ziehung. Was der Coach im Chat an Zahlen nennt, wird deshalb
    // weiter unten aus den Einheiten gerechnet statt getippt.
    const akt = [];
    let n = 0;
    const woche0 = "2026-06-08";
    for (let w = 0; w < 17; w++) {
      const mo = plus(woche0, w * 7);
      const deload = w === 3 || w === 7 || w === 11; // 15.06., 13.07., 10.08.
      const f = deload ? 0.7 : 1 + (w - 8) * 0.03;
      const tag = (o) => plus(mo, o);
      if (d(tag(1)) > d(HEUTE)) break;
      // Dienstag frueh: lockerer Dauerlauf
      akt.push({ date: tag(1), start: "07:05", title: "Morgenlauf Töss", type: "running", km: r1(zw(7.2, 8.2) * f), min: rz(43 * f, 49 * f), hr: rz(135, 140), rpe: 3, art: "easy" });
      // Dienstag Abend: Lauftreff (Tempo)
      if (tag(1) !== HEUTE) akt.push({ date: tag(1), start: "19:05", title: "Lauftreff Winterthur", type: "running", km: r1(zw(11.4, 12.6) * f), min: rz(58 * f, 64 * f), hr: rz(157, 164), rpe: 7, art: "tempo" });
      // Donnerstag: Intervalle (in der Woche vom 31.08. ausgefallen — Erkaeltung).
      // w zaehlt ab 25.05., der 31.08. ist Woche 14 — die Zahl haengt am
      // Startdatum und wandert mit, wenn woche0 sich aendert.
      const krankeWoche = Math.round((d(AUSFALL_MONTAG) - d(woche0)) / 86400000 / 7);
      if (w !== krankeWoche && d(tag(3)) <= d(HEUTE)) akt.push({ date: tag(3), start: "18:10", title: w % 2 ? "Intervalle 5x1000m" : "Intervalle 6x800m", type: "running", km: r1(zw(10.1, 11) * f), min: rz(52 * f, 58 * f), hr: rz(152, 160), rpe: 8, art: "intervall" });
      // Freitag: Kraft
      if (d(tag(4)) <= d(HEUTE)) akt.push({ date: tag(4), start: "18:30", title: "Kraft und Rumpf", type: "strength_training", km: 0, min: rz(36, 42), hr: rz(108, 116), rpe: 5, art: "kraft" });
      // Samstag: Rennrad
      if (d(tag(5)) <= d(HEUTE)) akt.push({ date: tag(5), start: "09:15", title: "Rennrad Thurtal", type: "cycling", km: r1(zw(38, 46) * f), min: rz(84 * f, 100 * f), hr: rz(131, 138), rpe: 4, art: "rad" });
      // Sonntag: Longrun, waechst
      if (d(tag(6)) <= d(HEUTE)) {
        // Derselbe Offset wie bei f: Woche 8 ist der 20.07., dort beginnt
        // die Reihe, die vor der Verlaengerung die einzige war (78 -> 102 Min).
        const lmin = Math.round((78 + (w - 8) * 3) * f);
        const lkm = r1(lmin / 5.55);
        akt.push({ date: tag(6), start: "08:30", title: w % 2 ? "Longrun Eschenberg" : "Longrun Tösstal", type: "running", km: lkm, min: lmin, hr: rz(143, 147), rpe: 6, art: "long" });
      }
    }
    // Der Sonntag vor heute exakt wie im Chat zitiert: 16.2 km in 89 Min, Puls 146.
    const letzterLong = akt.filter((a) => a.art === "long").pop();
    Object.assign(letzterLong, { km: 16.2, min: 89, hr: 146, rpe: 6 });
    // Heute nur der Morgenlauf
    const heute = akt.find((a) => a.date === HEUTE);
    Object.assign(heute, { km: 7.6, min: 45, hr: 137, rpe: 3 });

    const notizen = {
      easy: "Locker gelaufen, Puls sauber in Zone 2. Genau so soll ein Dauerlauf aussehen.",
      tempo: "Tempo passte, der Puls blieb unter der Schwelle. Morgen ist bewusst frei.",
      intervall: "Die Wiederholungen waren gleichmässig, die letzte kaum langsamer als die erste. Gute Einheit.",
      kraft: "Kraft ist notiert. Zählt zur Trainingslast, aber nicht als harter Reiz.",
      rad: "Ruhige Ausfahrt, Puls tief. Das ist die Grundlage, die den Longrun trägt.",
      long: "Longrun im Zone-2-Bereich, das Tempo bei gleichem Puls leicht schneller als vor drei Wochen.",
    };
    const zonen = (art, min) => {
      const v = { easy: [0.12, 0.7, 0.16, 0.02, 0], tempo: [0.05, 0.2, 0.3, 0.4, 0.05], intervall: [0.1, 0.25, 0.2, 0.3, 0.15], long: [0.08, 0.72, 0.18, 0.02, 0], rad: [0.15, 0.65, 0.18, 0.02, 0], kraft: [0.5, 0.4, 0.1, 0, 0] }[art];
      const grenzen = [[0, 138], [139, 152], [153, 165], [166, 176], [177, 195]];
      return v.map((p, i) => ({ zone: i + 1, minuten: Math.round(p * min), von: grenzen[i][0], bis: grenzen[i][1] }));
    };
    for (const a of akt) {
      n++;
      const pace = a.km > 0 ? r1(a.min / a.km) : null;
      const kcal = a.type === "cycling" ? Math.round(a.km * 24) : a.type === "running" ? Math.round(a.km * 62) : 180;
      const juenger14 = d(a.date) >= d(plus(HEUTE, -14));
      const detail = juenger14 && a.type !== "strength_training"
        ? {
            maxHr: a.hr + (a.art === "intervall" ? 22 : a.art === "tempo" ? 14 : 9),
            kalorien: kcal,
            hoehenmeter: a.type === "cycling" ? rz(280, 420) : a.art === "long" ? rz(90, 160) : rz(20, 60),
            trittfrequenz: a.type === "cycling" ? rz(84, 90) : rz(172, 178),
            trainingseffektAerob: { easy: 2.3, tempo: 3.6, intervall: 4.1, long: 3.2, rad: 2.8 }[a.art],
            trainingseffektAnaerob: { easy: 0.2, tempo: 1.8, intervall: 3.1, long: 0.4, rad: 0.5 }[a.art],
            startZeit: `${a.date} ${a.start}:00`,
            zonenMinuten: zonen(a.art, a.min),
            runden: a.art === "intervall" ? Array.from({ length: 6 }, (_, i) => ({ distanzM: 800, sekunden: 172 + i * 2 + rz(-2, 2), paceMinProKm: r1(3.55 + i * 0.04), puls: 168 + i })) : undefined,
            quelle: "demo",
          }
        : null;
      await c.query(
        `insert into activities (id, user_id, date, started_at, title, type, distance_km, duration_min, avg_hr, avg_pace_min_per_km, source, external_id, coach_note, rpe, feeling, calories, garmin_detail, garmin_detail_at, created_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Garmin',$11,$12,$13,$14,$15,$16,$17,$18)`,
        [randomUUID(), U, a.date, `${a.date} ${a.start}:00`, a.title, a.type, a.km, a.min, a.hr, pace, `demo-${n}`, notizen[a.art], a.rpe, a.art === "tempo" ? "stark" : a.art === "long" ? "gut" : null, kcal, detail ? JSON.stringify(detail) : null, detail ? utc(a.date, "12:00") : null, utc(a.date, a.start)],
      );
    }

    // ---- Gesundheit: 60 Tage --------------------------------------------
    const bis = d(HEUTE);
    // 91 Naechte: die Analyse zeigt 84 Tage, die Norm rechnet ueber 60.
    const naechte = [];
    for (let i = 90; i >= 0; i--) {
      const tag = plus(HEUTE, -i);
      const wochenende = ["Sa", "So"].includes(wt(tag));
      const schlaf = r1(zw(6.7, 7.9) + (wochenende ? 0.5 : 0));
      const detailTag = i <= 7;
      const gesamt = Math.round(schlaf * 60);
      const tief = Math.round(gesamt * zw(0.16, 0.22));
      const rem = Math.round(gesamt * zw(0.2, 0.26));
      const wach = rz(6, 22);
      const leicht = gesamt - tief - rem - wach;
      const rhr = i === 0 ? 51 : rz(49, 54);
      const hrv = i === 0 ? 68 : rz(58, 74);
      const ende = i === 0 ? "06:40" : `0${rz(6, 7)}:${String(rz(10, 55)).padStart(2, "0")}`;
      naechte.push({ tag, schlaf: i === 0 ? 7.7 : schlaf, rhr, hrv });
      await c.query(
        `insert into health_metrics (id, user_id, date, source, sleep_hours, sleep_status, sleep_detail, sleep_end_at, resting_hr, resting_hr_method, hrv, body_battery, weight_kg, steps, vo2max, active_kcal, exercise_min)
         values ($1,$2,$3,'Garmin',$4,'ENHANCED_CONFIRMED_FINAL',$5,$6,$7,'device',$8,$9,$10,$11,$12,$13,$14)`,
        [
          randomUUID(), U, tag, i === 0 ? 7.7 : schlaf,
          detailTag ? JSON.stringify({ tiefMin: tief, leichtMin: leicht, remMin: rem, wachMin: wach, score: rz(76, 88), scoreLabel: "GOOD", atmungProMin: rz(13, 15), spo2Prozent: rz(95, 98), unruhigeMomente: rz(2, 6) }) : null,
          utc(tag, ende), rhr, hrv, i === 0 ? 88 : rz(58, 96),
          wt(tag) === "Mo" ? r1(zw(61.2, 62.0)) : null,
          i === 0 ? 9843 : rz(5400, 13800),
          i % 7 === 0 ? 48 : null,
          i === 0 ? 610 : rz(380, 980), i === 0 ? 45 : rz(0, 95),
        ],
      );
    }

    // ---- Plan: 14 Tage zurueck, 14 Tage voraus ---------------------------
    const plan = [];
    const P = (date, title, typ, min, o = {}) => plan.push({ date, title, typ, min, ...o });
    // Vergangenheit (Soll-Ist)
    for (let i = 14; i >= 1; i--) {
      const t = plus(HEUTE, -i);
      const w = wt(t);
      if (w === "Mo") P(t, "Ruhetag", "ruhe", 0, { detail: "Freier Tag. Spazieren oder Mobilität, nichts Zählbares." });
      if (w === "Di") { P(t, "Lockerer Dauerlauf", "z1z2", 45, { slot: "am", start: "07:00", detail: "45 Min Zone 2, Puls unter 145, flach." }); P(t, "Lauftreff", "fix", 60, { slot: "pm", start: "19:00", detail: "Lauftreff Winterthur, Tempo nach Gruppe.", pinned: true }); }
      if (w === "Mi") P(t, "Ruhetag", "ruhe", 0);
      if (w === "Do") P(t, "Intervalle 6x800m", "hit", 55, { start: "18:00", detail: "15 Min ein, 6x800 m in 3:30 mit 2 Min Trab, 10 Min aus.", ...(t === plus(AUSFALL_MONTAG, 3) ? { outcome: "ausgefallen", outcomeNote: "Erkältung" } : {}) });
      if (w === "Fr") P(t, "Kraft und Rumpf", "kraft", 40, { start: "18:30", detail: "Kniebeuge, Ausfallschritte, Rumpf. 3 Sätze." });
      if (w === "Sa") P(t, "Rennrad locker", "z1z2", 90, { start: "09:00", detail: "90 Min Zone 2, Trittfrequenz über 85." });
      if (w === "So") P(t, "Longrun 90 Min", "z1z2", 90, { start: "08:30", detail: "90 Min ruhig, flache Strecke, Verpflegung ab Minute 45." });
    }
    // Heute und voraus
    P(HEUTE, "Lockerer Dauerlauf", "z1z2", 45, { slot: "am", start: "07:00", detail: "45 Min Zone 2, Puls unter 145, flach.", watch: "pushed" });
    P(HEUTE, "Lauftreff", "fix", 60, { slot: "pm", start: "19:00", detail: "Lauftreff Winterthur, Tempo nach Gruppe. Danach nichts Hartes mehr.", pinned: true });
    P(plus(HEUTE, 1), "Ruhetag", "ruhe", 0, { detail: "Freier Tag nach dem Lauftreff." });
    P(plus(HEUTE, 2), "Intervalle 6x800m", "hit", 55, { start: "18:00", detail: "15 Min ein, 6x800 m in 3:30 mit 2 Min Trab, 10 Min aus. Ziel Puls 166 bis 176.", watch: "pushed" });
    P(plus(HEUTE, 3), "Rennrad locker", "z1z2", 60, { start: "18:00", detail: "60 statt 90 Minuten, damit die Beine am Samstag frisch sind.", pinned: true });
    P(plus(HEUTE, 4), "Fussballturnier Verein", "fix", 90, { start: "14:00", detail: "Plauschturnier, zwei bis drei Spiele. Vorher gut essen, danach Beine hoch.", pinned: true });
    P(plus(HEUTE, 5), "Longrun 80 Min", "z1z2", 80, { start: "08:30", detail: "80 statt 100 Minuten nach dem Turnier. Ruhig, flach, Puls unter 150.", watch: "pushed", pinned: true });
    P(plus(HEUTE, 6), "Ruhetag", "ruhe", 0);
    P(plus(HEUTE, 7), "Lockerer Dauerlauf", "z1z2", 45, { slot: "am", start: "07:00", detail: "45 Min Zone 2." });
    P(plus(HEUTE, 7), "Lauftreff", "fix", 60, { slot: "pm", start: "19:00", detail: "Lauftreff Winterthur.", pinned: true });
    P(plus(HEUTE, 8), "Kraft und Rumpf", "kraft", 40, { start: "18:30", detail: "Kniebeuge, Ausfallschritte, Rumpf. 3 Sätze." });
    P(plus(HEUTE, 9), "Tempolauf 3x10 Min", "schwelle", 55, { start: "18:00", detail: "15 Min ein, 3x10 Min an der Schwelle (4:45 bis 4:55) mit 3 Min Trab, 10 Min aus.", watch: "pending_approval" });
    P(plus(HEUTE, 10), "Rennrad locker", "z1z2", 75, { start: "18:00", detail: "75 Min Zone 2." });
    P(plus(HEUTE, 11), "Ruhetag", "ruhe", 0);
    P(plus(HEUTE, 12), "Longrun 100 Min", "z1z2", 100, { start: "08:30", detail: "100 Min ruhig, Verpflegung ab Minute 45, alle 20 Minuten ein Stück Riegel.", watch: "pending_approval" });
    P(plus(HEUTE, 13), "Ruhetag", "ruhe", 0);
    for (const p of plan) {
      await c.query(
        `insert into planned_workouts (id, user_id, date, day, slot, title, detail, herkunft, outcome, outcome_note, session_typ, duration_min, start_time, pinned, watch_eligible, watch_status, garmin_workout_id, garmin_schedule_id)
         values ($1,$2,$3,$4,$5,$6,$7,'coach',$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [randomUUID(), U, p.date, wt(p.date), p.slot ?? "ganztags", p.title, p.detail ?? (p.typ === "ruhe" ? "Freier Tag. Spazieren oder Mobilität, nichts Zählbares." : ""), p.outcome ?? null, p.outcomeNote ?? null, p.typ, p.min, p.start ?? null, !!p.pinned, p.typ !== "ruhe" && p.typ !== "fix", p.watch ?? (p.typ === "ruhe" || p.typ === "fix" ? "none" : "none"), p.watch === "pushed" ? `demo-w-${p.date}` : null, p.watch === "pushed" ? `demo-s-${p.date}` : null],
      );
    }

    // ---- Wettkaempfe -----------------------------------------------------
    const races = [
      ["Seeufer-Halbmarathon", "2026-11-22", "A", "laufsport", "wettkampf", null, "Ziel 1:45. Flache Strecke, Start 10:00."],
      ["Vereinslauf Tösstal 10 km", "2026-10-18", "C", "laufsport", "wettkampf", null, "Tempotest, kein Taper."],
      ["Fussballturnier Verein", plus(HEUTE, 4), "C", "fussball", "wettkampf", null, "Plauschturnier, 14:00."],
      ["Trainingslager Tessin", "2026-10-26", "C", "laufsport", "trainingslager", "2026-11-01", "Eine Woche, mehr Volumen, danach Abklingwoche."],
    ];
    for (const r of races) {
      await c.query(
        `insert into races (id, user_id, name, date, priority, sport, kind, end_date, note, created_at, updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,${JETZT()},${JETZT()})`,
        [randomUUID(), U, r[0], r[1], r[2], r[3], r[4], r[5], r[6]],
      );
    }

    // ---- Kalender und Tagesbloecke --------------------------------------
    // Wie connectIcsFeedAction: eine Verbindung "ics_feed", der Kalender haengt daran.
    await c.query("delete from connections where user_id=$1 and provider='ics_feed'", [U]);
    const kalConn = randomUUID();
    await c.query(
      `insert into connections (id, user_id, provider, access_token_enc, refresh_token_enc, expires_at, external_id, meta, connected_at, last_synced_at)
       values ($1,$2,'ics_feed','','',null,null,'{}','2026-08-01 08:10:00', ${JETZT()} - interval '9 minutes')`,
      [kalConn, U],
    );
    const kal = randomUUID();
    await c.query(
      `insert into calendars (id, user_id, provider, connection_id, external_id, name, timezone, writable, read_enabled, include_titles, write_target, race_source, last_synced_at, created_at)
       values ($1,$2,'ics_feed',$3,'https://kalender.demo.invalid/arbeit.ics','Arbeit','Europe/Zurich',false,true,true,false,false,${JETZT()} - interval '9 minutes','2026-08-01 08:10:00')`,
      [kal, U, kalConn],
    );
    const ev = [
      [HEUTE, "14:00", HEUTE, "15:30", false, "Teamsitzung", "Winterthur"],
      [plus(HEUTE, 2), "08:00", plus(HEUTE, 2), "09:00", false, "Zahnarzt", null],
      [plus(HEUTE, 7), null, plus(HEUTE, 8), null, true, "Offsite Bern", "Bern"],
      [plus(HEUTE, 9), "12:00", plus(HEUTE, 9), "13:30", false, "Mittagessen mit Team", null],
    ];
    for (const e of ev) {
      await c.query(
        `insert into calendar_events (id, user_id, calendar_id, external_id, start_date, start_time, end_date, end_time, all_day, busy, title, location, owned_by_us, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10,$11,false,${JETZT()})`,
        [randomUUID(), U, kal, `demo-ev-${e[0]}-${e[1] ?? "tag"}`, e[0], e[1], e[2], e[3], e[4], e[5], e[6]],
      );
    }
    for (const [von, bisZ] of [["08:30", "12:00"], ["13:30", "17:00"]]) {
      await c.query(
        `insert into tagesbloecke (id, user_id, date, weekdays, regel_id, entfaellt, start_time, end_time, all_day, title, quelle, created_at, updated_at)
         values ($1,$2,null,$3,null,false,$4,$5,false,'Arbeit','chat',${JETZT()},${JETZT()})`,
        [randomUUID(), U, JSON.stringify([1, 2, 3, 4, 5]), von, bisZ],
      );
    }

    // ---- Zahlen, die der Coach nennt: gerechnet, nicht getippt ------------
    // Ein getippter Wert driftet, sobald sich an der Saat irgendetwas aendert:
    // alle Zufallszahlen kommen aus EINER Folge, und schon acht zusaetzliche
    // Wochen davor verschieben jede spaetere Ziehung. Genau so stand im Bild
    // "91.3 km", waehrend das Dashboard daneben 83.2 km zeigte — die Website
    // stellt beide Bilder nebeneinander und behauptet, es sei dieselbe Zahl.
    const summe = (xs, f) => r1(xs.reduce((s, x) => s + f(x), 0));
    const seit7 = akt.filter((a) => d(a.date) >= d(plus(HEUTE, -6)));
    const laeufe7 = seit7.filter((a) => a.type === "running");
    const raeder7 = seit7.filter((a) => a.type === "cycling");
    const kraft7 = seit7.filter((a) => a.type === "strength_training");
    // Der Satz nennt EINE Ausfahrt und mehrere Laeufe — passt die Woche nicht
    // mehr dazu, bricht die Saat, statt einen falschen Satz zu schreiben.
    if (raeder7.length !== 1 || kraft7.length !== 1 || laeufe7.length < 2 || laeufe7.length > 7) {
      throw new Error(`Der Chat-Satz passt nicht zur Woche: ${laeufe7.length} Laeufe, ${raeder7.length} Ausfahrten, ${kraft7.length} Kraft`);
    }
    const ZAHLWORT = ["keine", "einen", "zwei", "drei", "vier", "fünf", "sechs", "sieben"];
    const pace = (minProKm) => {
      const sek = Math.round(minProKm * 60);
      return `${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, "0")}`;
    };
    // Der Schnitt OHNE den Longrun, ueber den gerade gesprochen wird — sonst
    // vergleicht der Satz ihn mit sich selbst.
    const longs8 = akt.filter((a) => a.art === "long" && a !== letzterLong && d(a.date) >= d(plus(HEUTE, -56)));
    const kmSatz = `${summe(seit7, (a) => a.km)} km — ${ZAHLWORT[laeufe7.length]} Läufe mit ${summe(laeufe7, (a) => a.km)} km und die Rennrad-Ausfahrt am Samstag mit ${summe(raeder7, (a) => a.km)} km. Die Kraft am Freitag zählt nicht in Kilometern, ihre ${kraft7.reduce((s, a) => s + a.min, 0)} Minuten stehen aber in der Woche drin.`;
    const tempoSatz = `${pace(letzterLong.min / letzterLong.km)} min/km über ${letzterLong.km} km bei Puls ${letzterLong.hr}, sauber in Zone 2. Dein Schnitt bei Longruns der letzten acht Wochen liegt bei ${pace(longs8.reduce((s, a) => s + a.min / a.km, 0) / longs8.length)} — du wirst also bei gleichem Puls leicht schneller. Genau das soll der Aufbau tun.`;
    const nachtVorLong = naechte.find((x) => x.tag === plus(HEUTE, -2));
    const wocheDavor = naechte.filter((x) => d(x.tag) > d(plus(HEUTE, -9)) && d(x.tag) <= d(plus(HEUTE, -2)));
    const besteNacht = wocheDavor.every((x) => x.schlaf <= nachtVorLong.schlaf);

    // ---- Chat -------------------------------------------------------------
    const msgs = [
      [plus(HEUTE, -2), "07:02", "assistant", `Guten Morgen Lea. ${nachtVorLong.schlaf} h Schlaf, Ruhepuls ${nachtVorLong.rhr}, HRV ${nachtVorLong.hrv} — ${besteNacht ? "die beste Nacht der Woche" : "eine ruhige Nacht"}, und das vor dem Longrun. Heute 90 Minuten ruhig, flache Strecke, Verpflegung ab Minute 45. Bei gleichem Puls darfst du das Tempo laufen lassen, das kommt; nicht drücken.`],
      [plus(HEUTE, -2), "11:20", "user", "Longrun ist durch, 16.2 km. Fühlte sich leicht an."],
      [plus(HEUTE, -2), "11:21", "assistant", "Sauber: 16.2 km in 89 Minuten, Puls 146, das ist Zone 2. Leicht ist das richtige Wort dafür. Wie war es auf einer Skala von 1 bis 10?"],
      [plus(HEUTE, -2), "11:23", "user", "6"],
      [plus(HEUTE, -2), "11:23", "assistant", "Notiert, 6 von 10. Morgen ist frei, Dienstag der lockere Lauf und abends der Lauftreff."],
      [HEUTE, "06:52", "assistant", "Guten Morgen Lea. 7.7 h Schlaf, Ruhepuls 51 — genau deine Norm, HRV 68. Die Nacht passt.\n\nHeute steht der lockere Dauerlauf am Morgen, abends der Lauftreff um 19:00. Zwischen den beiden liegt die Sitzung um 14 Uhr; iss davor richtig, nicht erst um 18 Uhr. Nach dem Lauftreff nichts Hartes mehr dranhängen, die Intervalle kommen am Donnerstag.\n\nEs wird 27 Grad: trink über den Tag verteilt, nicht erst vor dem Lauftreff."],
      [HEUTE, "12:10", "user", "Am Samstag ist ein Fussballturnier dazugekommen, 14 Uhr. Passt das mit der Radtour?"],
      [HEUTE, "12:11", "assistant", "Erledigt. Das Turnier steht am Samstag um 14 Uhr im Plan und im Wettkampfkalender.\n\nDie Radtour habe ich auf Freitagabend gelegt, 60 statt 90 Minuten, damit die Beine am Samstag frisch sind. Der Longrun bleibt am Sonntag, aber mit 80 statt 100 Minuten: nach einem Turnier ist das die bessere Dosis. Donnerstag bleiben die Intervalle."],
      [HEUTE, "12:40", "user", "Was war mein Tempo beim Longrun am Sonntag?"],
      [HEUTE, "12:41", "assistant", tempoSatz],
      [HEUTE, "16:02", "user", "Wie viele Kilometer waren es die letzten sieben Tage?"],
      [HEUTE, "16:03", "assistant", kmSatz],
    ];
    for (const m of msgs) {
      await c.query(`insert into coach_messages (id, user_id, role, content, created_at) values ($1,$2,$3,$4,$5)`, [randomUUID(), U, m[2], m[3], utc(m[0], m[1])]);
    }

    // ---- Mahlzeiten -------------------------------------------------------
    const mahl = [
      [HEUTE, "07:40", "Foto", "Haferflocken mit Beeren, Joghurt und Nüssen", 480, 22, 68, 12],
      [HEUTE, "12:35", "Foto", "Linsen-Curry mit Reis", 720, 28, 96, 22],
      [HEUTE, "15:30", "Chat", "Banane und eine Handvoll Nüsse", 260, 6, 30, 12],
    ];
    const vorlagen = [
      ["Birchermüesli mit Apfel", 430, 16, 62, 12], ["Vollkornbrot mit Ei und Avocado", 520, 24, 40, 28], ["Pasta mit Tomatensauce und Parmesan", 760, 26, 110, 20],
      ["Quinoa-Bowl mit Kichererbsen", 640, 24, 82, 22], ["Lachs mit Kartoffeln und Brokkoli", 690, 42, 58, 30], ["Riegel nach dem Lauf", 210, 8, 30, 6],
      ["Rührei mit Brot", 450, 26, 34, 22], ["Reis mit Gemüse und Tofu", 610, 28, 84, 16], ["Joghurt mit Honig", 240, 12, 30, 7],
    ];
    for (let i = 1; i <= 6; i++) {
      const t = plus(HEUTE, -i);
      const s = [["07:35", 0], ["12:30", 2], ["19:10", 4]].map(([h, k], j) => [t, h, j === 1 ? "Chat" : "Foto", ...vorlagen[(i * 3 + j) % vorlagen.length]]);
      mahl.push(...s);
    }
    const urteile = ["Gute Grundlage für den Tag.", "Passt zum Trainingstag, Kohlenhydrate stimmen.", "Leicht, für einen Zwischenhalt genau richtig.", "Solide Portion, Protein ist dabei."];
    const tipps = ["Wasser dazu, es wird warm heute.", "Nach dem Lauftreff noch etwas Protein.", "Vor dem Abendtraining reicht das.", "Etwas Salz dazu, wenn du viel geschwitzt hast."];
    let mi = 0;
    for (const m of mahl) {
      mi++;
      await c.query(
        `insert into meals (id, user_id, created_at, source, dish, calories, protein, carbs, fat, verdict, tip) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [randomUUID(), U, utc(m[0], m[1]), m[2], m[3], m[4], m[5], m[6], m[7], urteile[mi % urteile.length], tipps[mi % tipps.length]],
      );
    }

    // ---- Garmin-Schnappschuss (heute) -----------------------------------
    const snap = {
      version: 3, date: HEUTE,
      vo2maxRunning: 48, vo2maxCycling: 44, fitnessAge: 27,
      trainingStatus: "PRODUCTIVE", trainingStatusText: null, acuteLoad: 612, loadRatio: 1.05,
      readinessScore: 74, readinessLevel: "HIGH", readinessFeedback: "Gute Erholung, moderate Belastung der letzten Tage.", recoveryTimeHours: 9,
      race5kSec: 1362, race10kSec: 2841, raceHalfSec: 6330, raceMarathonSec: 13380,
      lactateThresholdHr: 172, lactateThresholdPace: 4.75, ftpWatts: 190,
      enduranceScore: 5850, hillScore: 42,
      steps: 9843, intensityMinutes: 98, floors: 7, restingHr: 51, averageStress: 27, respirationAvg: 14, spo2Avg: 97,
      bestleistungen: [], weightKg: 61.6,
      erfolgreich: ["Trainingsstatus", "VO2max", "Fitnessalter", "Training Readiness", "Wettkampfprognosen", "Laktatschwelle", "Tagesübersicht"],
      fehlgeschlagen: [], leer: ["Hill Score"],
    };
    await c.query(`insert into garmin_metrics (id, user_id, date, payload, fetched_at) values ($1,$2,$3,$4, ${JETZT()} - interval '18 minutes')`, [randomUUID(), U, HEUTE, JSON.stringify(snap)]);

    // ---- Gedaechtnis, Dedup -------------------------------------------------
    for (const [q, text] of [
      ["manual", "Knie-OP 2023 (Meniskus). Seither keine harten Bergabläufe, Longrun nur auf flachen Strecken."],
      ["coach-memo", "Verträgt keine Gels. Verpflegung im Wettkampf mit Riegeln und Bananen."],
      ["chat", "Lauftreff dienstags 19:00 ist fix, Vereinstermin."],
    ]) {
      await c.query(`insert into memory_entries (id, user_id, content, source, created_at) values ($1,$2,$3,$4, ${JETZT()} - interval '20 days')`, [randomUUID(), U, text, q]);
    }
    for (const kind of ["morning", "zweitmeinung", "nutrition", "alarm"]) {
      await c.query(`insert into sent_notifications (id, user_id, kind, dedup_key, created_at, confirmed_at) values ($1,$2,$3,$4, ${JETZT()}, ${JETZT()})`, [randomUUID(), U, kind, HEUTE]);
    }

    // Was im Bild steht, steht auch in lib/demoZahlen.ts: die
    // Bildbeschreibungen der Website nennen dieselbe Zahl wie der Screenshot,
    // ohne dass sie jemand von Hand nachfuehren muss. Genau das ist einmal
    // auseinandergelaufen (91.3 gegen 83.2) — und nur im Alt-Text sichtbar,
    // also fuer Vorleser und Suchmaschinen.
    await c.query("commit");
    const z = async (t) => (await c.query(`select count(*)::int n from ${t} where user_id=$1`, [U])).rows[0].n;
    console.log("gesaet:", { aktivitaeten: await z("activities"), gesundheit: await z("health_metrics"), plan: await z("planned_workouts"), chat: await z("coach_messages"), mahlzeiten: await z("meals"), wettkaempfe: await z("races"), termine: await z("calendar_events") });
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}
await run();
