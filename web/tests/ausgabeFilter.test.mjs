// Der letzte Blick auf einen Coach-Text (lib/ausgabeFilter.ts, R-136 und R-154,
// 23.12.2026): Werkzeug- und Feldnamen heraus, das Innenleben umgeformt, und ein
// verdorbener Text als Befund, der eine neue Antwort verlangt.
//
// Gefaehrlich sind beide Richtungen. Ein Name aus dem Code ist peinlich, ein
// verlorener Satz ist schlimmer: deshalb steht hier fuer jede Regel auch, was
// NICHT angefasst wird.
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const { ausgabeStrom, fuerAthleten, gespeicherterText, neuErzeugen, neuErzeugenHinweis, notfassung, pruefeAusgabe } = await import("../lib/ausgabeFilter.ts");
const { COACH_TOOLS } = await import("../lib/coachTools.ts");
const { telegramFassung } = await import("../lib/telegramTasten.ts");
const { whatsappFassung } = await import("../lib/whatsappFassung.ts");
const { nachfassGrund, nachfassNotiz } = await import("../lib/engines/nachfassen.ts");

const FAELLE = [
  // Werkzeugnamen
  ["Ich habe mit get_weather nachgeschaut: 4 Grad und trocken.", "Ich habe nachgeschaut: 4 Grad und trocken."],
  ["Morgen bleibt es trocken (get_weather).", "Morgen bleibt es trocken."],
  ["Laut `get_weather` regnet es ab 16 Uhr.", "Laut Wetterdienst regnet es ab 16 Uhr."],
  ["Ich habe edit_planned_workouts ausgeführt und deinen Lauf auf Donnerstag gelegt.", "Ich habe die Planänderung ausgeführt und deinen Lauf auf Donnerstag gelegt."],
  ["Beim edit_planned_workouts ist etwas schiefgegangen, der Lauf steht noch am Dienstag.", "Bei der Planänderung ist etwas schiefgegangen, der Lauf steht noch am Dienstag."],
  ["Das Werkzeug log_training hat die 45 Minuten nicht angenommen.", "Die Eintragung hat die 45 Minuten nicht angenommen."],
  // Feldnamen mit deutschem Wort
  ["Deine avg_hr lag bei 144, das passt.", "Dein Ø-Puls lag bei 144, das passt."],
  ["Morgen: `durationMin`: 45, ganz locker.", "Morgen: Dauer: 45 Min, ganz locker."],
  ["Die Woche hat gesamt_min = 320 und distance_km: 42.5 km.", "Die Woche hat Gesamtdauer: 320 Min und Distanz: 42.5 km."],
  ["Die niederschlag_wahrscheinlichkeit: 80 % spricht für drinnen.", "Die Regenwahrscheinlichkeit: 80 % spricht für drinnen."],
  ["Die Einheit ist watchEligible und liegt morgen auf der Uhr.", "Die Einheit ist für die Uhr geeignet und liegt morgen auf der Uhr."],
  ["Dein weightKg: 72 ist gespeichert.", "Dein Gewicht: 72 kg ist gespeichert."],
  ["Die weeklyGoalHours: 8 sind notiert.", "Das Wochenziel: 8 h sind notiert."],
  ["Deine lthrRun: 171 gilt ab heute.", "Dein Schwellenpuls beim Laufen: 171 bpm gilt ab heute."],
  ["Die Einheit bleibt locker, arbeitMin: 0.", "Die Einheit bleibt locker, Arbeitszeit: 0 Min."],
  ["Die Nacht kommt aus apple_health, 7 h 20.", "Die Nacht kommt aus Apple Health, 7 h 20."],
  // Lockere Einheiten heissen im Code z1z2 (13 echte Nachrichten und 2 Plantexte bis 25.12.2026)
  ["Ca. 30 Min lockerer Lauf z1z2, komplett im Gesprächstempo.", "Ca. 30 Min lockerer Lauf in Zone 1–2, komplett im Gesprächstempo."],
  ["Bleib heute in z1z2, 40 Min.", "Bleib heute in Zone 1–2, 40 Min."],
  ["Am Dienstag liegt eine z1z2-Einheit.", "Am Dienstag liegt eine Zone-1–2-Einheit."],
  ["Sie ist als z1z2 eingetragen, 45 Min.", "Sie ist als Zone 1–2 eingetragen, 45 Min."],
  ["Lockerer Lauf (z1z2)", "Lockerer Lauf (Zone 1–2)"],
  // … und ohne: Klammer oder Satz
  ["Der Lauf ist gespeichert (user_id 3f2a).", "Der Lauf ist gespeichert."],
  ["Der Wert steht jetzt im Profil (neuerWertBestaetigt: true).", "Der Wert steht jetzt im Profil."],
  ["Dafür brauche ich schwelleBestaetigt: true von dir. Passt dir 250 Watt?", "Passt dir 250 Watt?"],
  ["Der Lauf steht am Donnerstag. Die Zuordnung läuft über activity_id. Schlaf gut!", "Der Lauf steht am Donnerstag. Schlaf gut!"],
  ["Ich habe die 45 Minuten unter athlete_id abgelegt.", "Ich habe die 45 Minuten unter abgelegt."],
  // Innenleben
  ["Der Lauf liegt jetzt am Donnerstag. Das Werkzeug hat es gerade bestätigt.", "Der Lauf liegt jetzt am Donnerstag. Das ist gerade bestätigt."],
  ["Den Puls je Runde kenne ich nicht, das gibt das Werkzeug nicht zurück.", "Den Puls je Runde kenne ich nicht, das sehe ich nicht."],
  ["Das Werkzeug meldet, dass am Mittwoch schon etwas steht.", "Ich sehe, dass am Mittwoch schon etwas steht."],
  ["Das Werkzeug gibt keinen Puls je Runde zurück.", "Ich sehe keinen Puls je Runde."],
  ["Das kann ich dir nicht sagen, weil das Werkzeug keine Werte liefert.", "Das kann ich dir nicht sagen, weil ich keine Werte sehe."],
  ["Das Tool hat die Änderung abgelehnt, der Lauf bleibt am Dienstag.", "Das System hat die Änderung abgelehnt, der Lauf bleibt am Dienstag."],
  ["Aus dem Kontext sehe ich, dass du gestern Rad gefahren bist.", "Aus deinen Daten sehe ich, dass du gestern Rad gefahren bist."],
  ["Die 48 ms HRV stehen im Kontext.", "Die 48 ms HRV stehen in deinen Daten."],
  ["Dein Ruhepuls: null, also keine Messung.", "Dein Ruhepuls: kein Wert, also keine Messung."],
  ["Ruhepuls: null – Schlaf 7 h.\nHRV: NaN ms", "Ruhepuls: kein Wert – Schlaf 7 h.\nHRV: kein Wert ms"],
  // Wie bisher: Verweise auf die internen Grundlagen und angeklebte Werkzeug-Reste
  ["Der Reiz rotiert (R-52).", "Der Reiz rotiert."],
];

test("Namen aus dem Code werden ersetzt oder umgeformt, zweimal gefiltert aendert nichts mehr", () => {
  for (const [vorher, nachher] of FAELLE) {
    const raus = fuerAthleten(vorher);
    assert.equal(raus, nachher);
    assert.equal(fuerAthleten(raus), raus, `nicht stabil: ${raus}`);
    assert.equal(neuErzeugen(vorher), null, `das waere kein Grund fuer eine neue Antwort: ${vorher}`);
  }
});

test("jeder Werkzeugname des Coachs wird erkannt", () => {
  assert.ok(COACH_TOOLS.length > 25);
  for (const { name } of COACH_TOOLS) {
    const raus = fuerAthleten(`Ich habe ${name} benutzt, der Lauf steht am Donnerstag um 18 Uhr.`);
    assert.ok(!raus.includes(name), raus);
    assert.match(raus, /^Ich habe .*benutzt, der Lauf steht am Donnerstag um 18 Uhr\.$/);
  }
});

/** Jeder Name aus einem Eingabeschema und jeder feste Wert, der im Text wie Code aussieht. */
function namenAusSchemas() {
  const namen = new Set();
  const gehe = (s) => {
    if (!s || typeof s !== "object") return;
    for (const [name, wert] of Object.entries(s.properties ?? {})) {
      namen.add(name);
      gehe(wert);
    }
    for (const w of s.enum ?? []) if (typeof w === "string") namen.add(w);
    for (const unter of [s.items, ...(s.anyOf ?? []), ...(s.oneOf ?? []), ...(s.allOf ?? [])]) gehe(unter);
  };
  for (const t of COACH_TOOLS) gehe(t.input_schema);
  // Ein Grossbuchstabe im Wort oder ein Unterstrich. Zwei Werte sind Woerter, die ein Athlet kennt.
  return [...namen].filter((n) => /^[a-z0-9][a-z0-9]*(?:[A-Z_])/.test(n) || n === "z1z2").filter((n) => n !== "vo2max");
}

test("jedes Feld und jeder feste Wert der Werkzeuge wird erkannt (Pruefpunkt 32)", () => {
  const namen = namenAusSchemas();
  assert.ok(namen.length > 140, `nur ${namen.length} Namen gelesen`);
  for (const n of ["makroplanVon", "keineDoppelAn", "abUhr", "puls_brustgurt", "z1z2"]) assert.ok(namen.includes(n), `${n} fehlt in der Probe`);
  for (const n of namen) {
    const raus = fuerAthleten(`Ich habe ${n} gesetzt, der Lauf steht am Donnerstag um 18 Uhr.`);
    assert.ok(!raus.includes(n), `Neuer Name? In FELD_LISTE (lib/ausgabeFilter.ts) aufnehmen: ${raus}`);
    assert.match(raus, /^Ich habe .*gesetzt, der Lauf steht am Donnerstag um 18 Uhr\.$/);
  }
});

test("die Bezeichner aus der Produktion kommen in keinem Satzbau durch", () => {
  const namen = "edit_planned_workouts avg_hr user_id durationMin get_weather gesamt_min distance_km watchEligible watchSport niederschlag_wahrscheinlichkeit started_at".split(" ");
  const rahmen = [(n) => `Alles klar, ${n} passt.`, (n) => `${n}: 45`, (n) => `Der Lauf steht (${n}: true, 45 Min).`, (n) => `- **${n}** ist gesetzt\n- Lauf am Dienstag`, (n) => n];
  for (const n of namen) {
    for (const r of rahmen) {
      const raus = fuerAthleten(r(n));
      // Steht sonst nichts da, bleibt der Name lieber stehen als eine leere Nachricht.
      const sonstNichts = !/\p{L}{3,}/u.test(r(n).replace(n, ""));
      if (!sonstNichts || raus !== r(n)) assert.ok(!raus.includes(n), `${r(n)} → ${raus}`);
      assert.ok(/[\p{L}\d]/u.test(raus), `leer: ${r(n)}`);
    }
  }
});

test("normale Saetze bleiben byte-gleich", () => {
  const texte = [
    "Der zweite Block dauert vier Wochen, dann kommt eine leichtere.",
    "Dein Immunsystem braucht Schlaf, dein System ist gerade müde.",
    "Nimm Werkzeug mit: Multitool, Ersatzschlauch und Pumpe.",
    "Pack das Werkzeug in die Satteltasche, das Werkzeug hat letztes Mal gefehlt.",
    "Das ist aus dem Kontext gerissen, im Kontext deiner Saison passt es.",
    "Wichtig ist der Wert nur im Kontext.",
    "TrainingPeaks, VO2max, iPhone, MyFitnessPal, MyWhoosh, eBike und maxHF 188 sind okay.",
    // Fehlende Leerzeichen aus echten Nachrichten: kein Name aus dem Code, und kein Satz faellt weg.
    "Noch nicht erhöhen, dieForm ist nicht so weit. Heute normal essen, keineExtra-Ration nötig.",
    "Nimm das Getränk mit, nicht zweiJacken. Und dass deinSeasonsziel flach liegt, bleibt so.",
    "Locker heisst Z1-Z2, also Zone 1 bis 2, und die Stunden bis Uhr 18 zählen für alle.",
    "Schau hier: https://app.sniixx.com/plan?user_id=3&avg_hr=1 und www.beispiel.ch/get_weather.",
    "Schreib an avg_hr.test@beispiel.ch, dein Code ist CHLAUS_10.",
    "Folge @get_weather_ch und #watchSport_2026, dein Zwift-Name ist max_muster.",
    "Im Anhang liegt plan_user_id.pdf.",
    "Wie anstrengend war es?\n\n[[rpe: 3f2504e0-4f89-11d3-9a0c-0305e82c3301]]",
    "Passt das?\n[[antworten: Ja | Lieber avg_hr]]",
    "Heute 8.4 km bei 5:10/km, Ø 144 bpm, HRV (50.2) — sauber.",
    "Heute: null Intensität, null Stress. Morgen: null bis zwei Einheiten.",
    "",
  ];
  for (const t of texte) {
    const b = pruefeAusgabe(t);
    assert.equal(b.text, t);
    assert.deepEqual(b.bereinigt, []);
    assert.equal(b.neu, null, t);
  }
});

test("der Grund steht dabei: still bereinigt ist etwas anderes als neu erzeugen", () => {
  assert.deepEqual(pruefeAusgabe("Rotiert (R-52), siehe avg_hr 144. Laut Werkzeug gespeichert."), {
    text: "Rotiert, siehe Ø-Puls 144. Laut System gespeichert.",
    bereinigt: ["dokumentverweis", "feldname", "innenleben"],
    neu: null,
  });
  const verdorben = pruefeAusgabe("Deine 恢复 läuft gut.");
  assert.deepEqual(verdorben.bereinigt, []);
  assert.deepEqual(verdorben.neu, { grund: "fremde-schrift", beleg: "恢复" });
});

test("fremde Schriftzeichen verlangen eine neue Antwort", () => {
  for (const t of ["Dein Lauf war 很好 heute.", "Heute ist отдых angesagt.", "Trink genug、dann passt es.", "ランニング morgen", "오늘 locker"]) {
    assert.equal(neuErzeugen(t)?.grund, "fremde-schrift", t);
  }
  for (const t of ["Δ 5 Sekunden, 3 µg, Ω, Ø 144 — „locker“ … 💪🏼 ✅ 1️⃣", "Café, Zürich, Ærø, Łódź, naïve"]) assert.equal(neuErzeugen(t), null, t);
  // Was der Athlet selbst so geschrieben hat, darf der Coach wiederholen — anderes nicht.
  assert.equal(neuErzeugen("Der Lauf in Київ ist notiert.", "Ich laufe in Київ"), null);
  assert.equal(neuErzeugen("Der Lauf in Київ ist 好.", "Ich laufe in Київ")?.beleg, "好");
});

test("ein hingeschriebener Werkzeug-Aufruf verlangt eine neue Antwort, die blosse Nennung nicht", () => {
  for (const t of [
    'get_weather({"ort": "Bern"})',
    "Ich trage es ein: log_training(rpe=4)",
    '{"name": "edit_planned_workouts", "operations": []}',
    'Erledigt!\n```json\n{"rpe": 4}\n```',
    "functions.get_weather",
    '["activity_details"]</arg_value></tool_call>',
    'extern#tool# get_weather {"ort":"Bern"}#result#{"temp":2}extern Guten Morgen!',
    // 29.12.2026, Gespraechsprobe: die ganze Antwort war der Aufruf, ohne die breiten Striche und ohne lesbares JSON.
    '<DSML calls>\n<DSML invoke name="get_weather">\n<DSML parameter name="ort" string="false">[,, ]</DSML parameter>\n</DSML invoke>\n</DSML calls>',
    '<｜DSML｜tool_calls>\n<｜DSML｜invoke name="get_weather">\n</｜DSML｜invoke>\n</｜DSML｜tool_calls>',
    'Ich schau kurz nach, wie das Wetter morgen in Bern wird, damit du weisst, was du anziehen kannst.\n<｜DSML｜invoke name="get_weather">',
    // 30.12.2026, Gespraechsprobe: nur eine Marke, die es nicht gibt. Gestrichen bliebe eine leere Nachricht.
    "[[plan: 2026-10-01T18:30]]",
    " [[plan: 2026-10-01T18:30]]\n[[antworten: Ja | Nein]] ",
  ]) {
    assert.equal(neuErzeugen(t)?.grund, "werkzeug-aufruf", t);
  }
  for (const t of ["[[plan: 2026-10-01T18:30]]", "[[verbinden]]\n"]) assert.equal(notfassung(t), "", t);
  for (const t of ["👍 [[verbinden]]", "Machst du den Lauf noch?\n[[antworten: Ja | Nein]]"]) assert.equal(neuErzeugen(t), null, t);
  assert.equal(neuErzeugen("Ich habe get_weather benutzt (und den Plan angeschaut)."), null);
  // Eine vollstaendige Nachricht mit angeklebtem Rest wird weiter nur gekuerzt (01.09.2026).
  const prosa = "Guten Morgen! Du hast gut geschlafen, und heute steht ein lockerer Lauf von 45 Minuten an. Wie fühlst du dich?";
  assert.equal(neuErzeugen(`${prosa}</arg_value></tool_call>`), null);
  assert.equal(fuerAthleten(`${prosa}</arg_value></tool_call>`), prosa);
  const striche = "</｜DSML｜parameter>\n</｜DSML｜invoke>";
  assert.equal(neuErzeugen(`${prosa}${striche}`), null);
  assert.equal(fuerAthleten(`${prosa}${striche}`), prosa);
});

test("bleibt es auch beim zweiten Mal verdorben, geht der lesbare Rest hinaus — oder nichts", () => {
  assert.equal(notfassung("Deine Erholung (恢复) läuft gut, morgen 45 Minuten locker."), "Deine Erholung läuft gut, morgen 45 Minuten locker.");
  assert.equal(notfassung('Alles notiert.\nlog_training({"rpe": 4, "detail": {"a": 1}})'), "Alles notiert.");
  assert.equal(notfassung('{"name": "log_training", "input": {"rpe": 4}}'), "");
  assert.equal(notfassung('<DSML calls>\n<DSML invoke name="log_training">\n<DSML parameter name="rpe">4</DSML parameter>'), "");
  const satz = "Morgen steht ein lockerer Lauf von 45 Minuten an, danach zwei ruhige Tage bis zum langen Lauf am Sonntag.";
  assert.equal(notfassung(`${satz}\n\n<｜DSML｜tool_calls>\n<｜DSML｜invoke name="log_training">4 von 10</｜DSML｜invoke>\nErledigt, ist eingetragen.`), satz, "was danach kommt, baut auf ein Ergebnis, das es nie gab");
  assert.equal(notfassung("你好"), "");
  assert.equal(notfassung("Alles gut, bis morgen."), "Alles gut, bis morgen.");
  assert.equal(notfassung("Der Lauf in Київ ist 好 notiert.", "Київ"), "Der Lauf in Київ ist notiert.");
});

test("ein gespeicherter Text verliert einen hingeschriebenen Aufruf, sonst nichts", () => {
  assert.equal(
    gespeicherterText('45 Min locker laufen. edit_planned_workouts({"date": "2030-01-08"}) Kadenz 170–180.'),
    "45 Min locker laufen. Kadenz 170–180.",
  );
  assert.equal(gespeicherterText('30 Min locker z1z2.\n\n```json\n{"steps":[{"kind":"single"}]}\n```'), "30 Min locker in Zone 1–2.");
  // Was der Athlet selbst genannt hat, bleibt: hier gibt es keine zweite Antwort.
  assert.equal(gespeicherterText("Lauf mit Оля um den See"), "Lauf mit Оля um den See");
  // Bliebe nichts uebrig, steht lieber der alte Text da als ein leerer Titel.
  assert.match(gespeicherterText('get_weather({"ort": "Bern"})'), /\p{L}{3,}/u);
  for (const t of ["", "45 Min locker, Puls unter 140.", "3 × 10 Min (2 Min Trab) bei 4:30/km\nDann auslaufen."]) assert.equal(gespeicherterText(t), t);
});

test("der Strom liefert stueckweise dasselbe wie am Stueck und zeigt nie einen Namen", () => {
  const texte = [...FAELLE.map(([v]) => `Guten Morgen! ${v} Bis später.`), "Erster Satz. Laut get_weather 4 Grad.\n\n[[antworten: Passt | Lieber später]]"];
  for (const text of texte) {
    for (const groesse of [1, 3, 7, 20]) {
      const f = ausgabeStrom();
      let raus = "";
      for (let i = 0; i < text.length; i += groesse) {
        raus += f.schreib(text.slice(i, i + groesse));
        assert.doesNotMatch(raus, /[a-z]_[a-z]|durationMin|watchE|Werkzeug|Kontext|R-5|z1z2|weightKg|arbeitMin|weekly|lthr|Bestaetigt/, `Zwischenstand (${groesse}): ${raus}`);
      }
      raus += f.ende();
      assert.equal(raus, fuerAthleten(text), `Stueckgroesse ${groesse}`);
    }
  }
});

test("ein Satz mit unbekanntem Feldnamen: der Strom zeigt nichts, was am Schluss nicht dasteht", () => {
  const texte = [
    "Die interne_session_score ist auffällig. Morgen läufst du 8 km locker, übermorgen ist Ruhe.",
    "Die foo_bar_score. Die baz_qux_count ist hoch. Alles gut soweit, weiter so!",
    "Ok. Die foo_bar_score ist hoch. Morgen locker laufen!",
    "Die foo_bar_score ist hoch. Ok.",
    "Die foo_bar_score ist hoch.",
  ];
  for (const text of texte) {
    for (const groesse of [1, 3, 7, 20, 200]) {
      const f = ausgabeStrom();
      let raus = "";
      for (let i = 0; i < text.length; i += groesse) raus += f.schreib(text.slice(i, i + groesse));
      raus += f.ende();
      assert.equal(raus, fuerAthleten(text), `Stueckgroesse ${groesse}`);
    }
  }
});

test("der Strom haelt hoechstens den laufenden Satz zurueck", () => {
  const f = ausgabeStrom();
  assert.equal(f.schreib("Guten Morgen! Du hast gut geschlafen. Heute"), "Guten Morgen! Du hast gut geschlafen.");
});

// ── Die Ausgaenge ───────────────────────────────────────────────────────────

test("Telegram und WhatsApp verschicken keinen Namen aus dem Code, der Marker bleibt", () => {
  const roh = "Deine avg_hr: 144, gut. Das Werkzeug hat es bestätigt.\n\n[[rpe: 3f2504e0-4f89-11d3-9a0c-0305e82c3301]]";
  const tg = telegramFassung(roh, "https://app.sniixx.com");
  assert.match(tg.text, /^Dein Ø-Puls: 144 bpm, gut\. Das ist bestätigt\./);
  assert.ok(tg.tastatur, "die Skala fehlt");
  const wa = whatsappFassung(roh, "https://app.sniixx.com");
  assert.equal(wa.stuecke.join("\n"), "Dein Ø-Puls: 144 bpm, gut. Das ist bestätigt.");
  assert.equal(wa.rpe, "3f2504e0-4f89-11d3-9a0c-0305e82c3301");
});

test("das Nachfassen nennt den Grund und verlangt die ganze Antwort", () => {
  const ausgabe = neuErzeugen("Deine 恢复 läuft gut.");
  assert.equal(nachfassGrund({ planOffen: false, essGrund: null, ausgabe }), "ausgabe-fremde-schrift");
  const notiz = nachfassNotiz({ planOffen: false, essGrund: null, ausgabe });
  assert.ok(notiz.includes(neuErzeugenHinweis(ausgabe)));
  assert.match(notiz, /«恢复»/);
  // "[unveraendert]" waere hier die falsche Antwort: die alte ist verdorben.
  assert.doesNotMatch(notiz, /\[unveraendert\]/);
});

test("beide Chat-Schleifen fragen nach und schicken nie einen verdorbenen Text", () => {
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const s = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.match(s, /const ausgabe = nachgefasst \? null : neuErzeugen\(rundenText, /, datei);
    assert.match(s, /if \(!nachgefasst && \([^)]*\bausgabe\b[^)]*\)\)/, datei);
    assert.match(s, /nachfassNotiz\(\{[^}]*\bausgabe\b[^}]*\}\)/, datei);
    assert.match(s, /notfassung\(/, datei);
  }
});
