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

const { ausgabeStrom, fuerAthleten, neuErzeugen, neuErzeugenHinweis, notfassung, pruefeAusgabe } = await import("../lib/ausgabeFilter.ts");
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
  // … und ohne: Klammer oder Satz
  ["Der Lauf ist gespeichert (user_id 3f2a).", "Der Lauf ist gespeichert."],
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
  ]) {
    assert.equal(neuErzeugen(t)?.grund, "werkzeug-aufruf", t);
  }
  assert.equal(neuErzeugen("Ich habe get_weather benutzt (und den Plan angeschaut)."), null);
  // Eine vollstaendige Nachricht mit angeklebtem Rest wird weiter nur gekuerzt (01.09.2026).
  const prosa = "Guten Morgen! Du hast gut geschlafen, und heute steht ein lockerer Lauf von 45 Minuten an. Wie fühlst du dich?";
  assert.equal(neuErzeugen(`${prosa}</arg_value></tool_call>`), null);
  assert.equal(fuerAthleten(`${prosa}</arg_value></tool_call>`), prosa);
});

test("bleibt es auch beim zweiten Mal verdorben, geht der lesbare Rest hinaus — oder nichts", () => {
  assert.equal(notfassung("Deine Erholung (恢复) läuft gut, morgen 45 Minuten locker."), "Deine Erholung läuft gut, morgen 45 Minuten locker.");
  assert.equal(notfassung('Alles notiert.\nlog_training({"rpe": 4, "detail": {"a": 1}})'), "Alles notiert.");
  assert.equal(notfassung('{"name": "log_training", "input": {"rpe": 4}}'), "");
  assert.equal(notfassung("你好"), "");
  assert.equal(notfassung("Alles gut, bis morgen."), "Alles gut, bis morgen.");
  assert.equal(notfassung("Der Lauf in Київ ist 好 notiert.", "Київ"), "Der Lauf in Київ ist notiert.");
});

test("der Strom liefert stueckweise dasselbe wie am Stueck und zeigt nie einen Namen", () => {
  const texte = [...FAELLE.map(([v]) => `Guten Morgen! ${v} Bis später.`), "Erster Satz. Laut get_weather 4 Grad.\n\n[[antworten: Passt | Lieber später]]"];
  for (const text of texte) {
    for (const groesse of [1, 3, 7, 20]) {
      const f = ausgabeStrom();
      let raus = "";
      for (let i = 0; i < text.length; i += groesse) {
        raus += f.schreib(text.slice(i, i + groesse));
        assert.doesNotMatch(raus, /[a-z]_[a-z]|durationMin|watchE|Werkzeug|Kontext|R-5/, `Zwischenstand (${groesse}): ${raus}`);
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
