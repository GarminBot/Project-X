// Der Gespraechsfaden und die Sofort-Antwort (R-138, R-139, R-140; Abnahme F-01 bis F-05 aus dem
// Auftrag «Gespraech und Glaubwuerdigkeit», 23.12.2026).
//
// Rein: kein Netz, keine Datenbank. Alle Texte sind erfunden. Ob das Modell die Nachricht danach
// richtig versteht, prueft kein Test: hier steht, dass es den Bezug direkt vor sich hat, dass eine
// Zusage nie in einem 👍 endet, und dass ein angenommenes Angebot ohne Werkzeug nachgefasst wird.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { alsAngebot, angebotNachfassHinweis, angebotUnerledigt, bietetAn, fadenStandAus, fragtNachZweiZahlen, gespraechsFaden, nimmtAn, renderFaden, FADEN_ANWEISUNG } =
  await import("../lib/engines/gespraechsFaden.ts");
const { fragtNach, schnellAntwort, wartetAufAntwort } = await import("../lib/engines/quickReply.ts");
const { nachfassGrund, nachfassNotiz } = await import("../lib/engines/nachfassen.ts");

const START = Date.parse("2026-12-20T17:00:00Z"); // Sonntag, 18:00 in Zürich
const um = (min) => new Date(START + min * 60_000);
const er = (content, min) => ({ role: "user", content, createdAt: um(min) });
const coach = (content, min) => ({ role: "assistant", content, createdAt: um(min) });
const zustand = (teil = {}) => ({ activities: [], healthDays: [], ...teil });
const EINHEIT = "11111111-2222-4333-8444-555555555555";
const ZONE = "Europe/Zurich";

/** Der Abschnitt, wie ihn das Modell liest, und was die Abkuerzung mit seiner Nachricht macht. */
function zug(verlauf, antwort, stand) {
  const jetzt = um(verlauf.length * 10 + 5);
  const faden = gespraechsFaden(verlauf, jetzt, stand);
  const letzte = verlauf.filter((m) => m.role === "assistant").at(-1)?.content ?? "";
  return { faden, text: renderFaden(faden, jetzt, ZONE), sofort: schnellAntwort(antwort, zustand(), letzte, { wartet: wartetAufAntwort(verlauf, stand) }) };
}

// ── F-01: ein Angebot, ein Ja ───────────────────────────────────────────────

test("F-01: «Soll ich die Einheit auf die Uhr senden?» — «Ja»: kein 👍, die Aktion steht im Faden", () => {
  const verlauf = [er("Was steht morgen an?", 0), coach("Morgen 45 Min locker. Soll ich die Einheit auf die Uhr senden?", 1)];
  const { faden, text, sofort } = zug(verlauf, "Ja");
  assert.equal(sofort, null, "die Zusage geht an den Coach");
  assert.deepEqual(faden.angebot, { satz: "Soll ich die Einheit auf die Uhr senden?", bindung: "frei", tun: true, werkzeug: "push_workout_to_watch" });
  assert.match(text, /Offenes Angebot von dir: «Soll ich die Einheit auf die Uhr senden\?» Sagt er Ja, fuehr es JETZT aus \(push_workout_to_watch\)/);
});

test("F-01: ein angenommenes Angebot ohne Werkzeug wird nachgefasst, mit Werkzeug nicht", () => {
  const faden = gespraechsFaden([coach("Soll ich die Einheit auf die Uhr senden?", 0)], um(5));
  const p = { faden, athletenText: "Ja", antwortText: "Mach ich.", gelaufeneWerkzeuge: [] };
  const offen = angebotUnerledigt(p);
  assert.equal(offen?.satz, "Soll ich die Einheit auf die Uhr senden?");
  assert.equal(angebotUnerledigt({ ...p, gelaufeneWerkzeuge: ["get_weather"] })?.satz, offen.satz, "nachsehen ist nicht ausfuehren");
  assert.equal(angebotUnerledigt({ ...p, gelaufeneWerkzeuge: ["manage_memory"] })?.satz, offen.satz, "gemerkt ist nicht auf der Uhr");
  assert.equal(angebotUnerledigt({ ...p, gelaufeneWerkzeuge: ["push_workout_to_watch"] }), null);
  assert.equal(angebotUnerledigt({ ...p, gelaufeneWerkzeuge: ["edit_planned_workouts"] }), null, "der Plan-Weg legt sie selbst auf die Uhr");
  // Fehlt eine Angabe, darf er zurueckfragen. Aber nicht «erledigt» sagen und dann etwas anderes fragen.
  assert.equal(angebotUnerledigt({ ...p, antwortText: "Welche der beiden, die am Morgen oder die am Abend?" }), null);
  assert.ok(angebotUnerledigt({ ...p, antwortText: "Ist gesendet. Wie geht es den Beinen?" }));

  const notiz = nachfassNotiz({ planOffen: null, essGrund: null, angebot: offen });
  assert.ok(notiz.startsWith(angebotNachfassHinweis(offen)));
  assert.match(notiz, /NICHTS geschehen/);
  assert.match(notiz, /\[unveraendert\]/, "ein Fehlalarm kostet nie die Antwort");
  assert.equal(nachfassGrund({ planOffen: null, essGrund: null, angebot: offen }), "angebot");
  // Bei einer Planaenderung sagt das Angebot schon, was zu tun ist.
  assert.doesNotMatch(nachfassNotiz({ planOffen: "vereinbart", essGrund: null, angebot: offen }), /vereinbart/);
  assert.match(nachfassNotiz({ planOffen: "vereinbart", essGrund: null }), /vereinbart/);
});

test("Angebote ohne Fragezeichen zählen auch: ein «Passt» darauf ist kein 👍", () => {
  const angebote = [
    "Sag kurz Bescheid, dann räume ich den zweiten Eintrag von der Uhr.",
    "Wenn du willst, pushe ich dir den Block trotzdem drauf.",
    "Ich setze dir den Lauf auf Mittwoch, sag einfach Ja.",
    "Ich trage das Gewicht ein, ein kurzes Ja genügt.",
    "Ich kann dich morgen um 20:00 daran erinnern, wenn du magst.",
  ];
  for (const satz of angebote) {
    assert.ok(alsAngebot(satz), satz);
    assert.equal(fragtNach(satz), true, satz);
    assert.equal(schnellAntwort("Passt", zustand(), satz), null, satz);
  }
  // Was er ohnehin tut, und was er nur feststellt, ist keines.
  for (const satz of [
    "Ich melde mich um 21:15, sag Bescheid, wenn du das nicht willst.",
    "Der Lauf liegt am Mittwoch, wenn die Beine es zulassen.",
    "Gut gemacht heute, morgen steht der lange Lauf an.",
    "Sag mir morgen, wie die Nacht war.",
  ]) {
    assert.equal(alsAngebot(satz), null, satz);
    assert.deepEqual(schnellAntwort("Passt", zustand(), satz), { art: "quittung", text: "👍" }, satz);
  }
});

test("Nur ein klares Ja nimmt an, und «Bitte …» mit einer neuen Bitte nicht", () => {
  const frei = { bindung: "frei" };
  for (const t of ["Ja", "ja bitte", "Jo mach", "Gerne", "Bitte", "Bitte mach das", "ok", "Passt", "👍", "Ja, auf 30 Min", "einverstanden"]) assert.equal(nimmtAn(t, frei), true, t);
  for (const t of ["Nein", "Ja aber erst morgen", "Lieber nicht", "Warum?", "Bitte die Werte nochmals prüfen", "Super, danke", "Ich geh.", "", "Was heisst das?"]) assert.equal(nimmtAn(t, frei), false, t);
  // «Wenn dich der Eintrag stört, nehme ich ihn raus» — «Ok» heisst: lass ihn.
  assert.equal(alsAngebot("Wenn dich der Eintrag stört, sag Bescheid, dann nehme ich ihn raus.").bindung, "bedingung");
  assert.equal(nimmtAn("ok", { bindung: "bedingung" }), false);
  assert.equal(nimmtAn("ja", { bindung: "bedingung" }), true);
  // «Heute noch, oder soll ich sie verschieben?» — «Ja» wählt nichts.
  assert.equal(alsAngebot("Machst du sie heute noch, oder soll ich sie verschieben?").bindung, "wahl");
  assert.equal(nimmtAn("ja", { bindung: "wahl" }), false);
});

test("Kam nach dem Angebot die Nachricht, dass sich der Plan geändert hat, führt ein Ja es nicht blind aus", () => {
  const geaendert = "**Dein Plan hat sich geändert.** Nach unserem Gespräch habe ich deinen Plan angepasst.\n\n- Sa 26.12.: «Lockerer Lauf» (50 Min) statt «Rad» (120 Min)";
  const angebot = "Soll ich dir am Samstag eine Stunde Rudern eintragen?";
  const alt = zug([er("Mein Rad ist weg", 0), coach(angebot, 1), coach(geaendert, 7)], "Ja");
  assert.equal(alt.faden.angebot.satz, angebot);
  assert.equal(alt.faden.angebotUeberholt, true);
  assert.match(alt.text, /bevor sich sein Plan geaendert hat: «Soll ich dir am Samstag eine Stunde Rudern eintragen\?»[^\n]*pruef es am Plan, wie er jetzt steht/);
  assert.doesNotMatch(alt.text, /JETZT aus/);
  assert.equal(angebotUnerledigt({ faden: alt.faden, athletenText: "Ja", antwortText: "Am Samstag steht jetzt ein lockerer Lauf.", gelaufeneWerkzeuge: [] }), null, "wer prueft und erklaert, wird nicht nachgefasst");
  assert.equal(alt.sofort, null, "ein Ja geht weiterhin an den Coach");
  // Ohne diese Nachricht, oder wenn das Angebot erst danach kam, gilt es wie immer.
  for (const verlauf of [[coach(angebot, 0)], [coach(angebot, 0), coach("Trink heute genug.", 5)], [coach(geaendert, 0), coach(angebot, 5)]]) {
    const { faden, text } = zug(verlauf, "Ja");
    assert.equal(faden.angebotUeberholt, undefined);
    assert.match(text, /JETZT aus/);
    assert.equal(angebotUnerledigt({ faden, athletenText: "Ja", antwortText: "Mach ich.", gelaufeneWerkzeuge: [] })?.satz, angebot);
  }
  // Was nicht am Plan haengt, bleibt stehen.
  const uhr = zug([coach("Soll ich die Einheit auf die Uhr senden?", 0), coach(geaendert, 6)], "Ja");
  assert.equal(uhr.faden.angebotUeberholt, undefined);
  assert.match(uhr.text, /fuehr es JETZT aus \(push_workout_to_watch\)/);
});

test("Erklären und nachsehen braucht kein Werkzeug, das etwas schreibt", () => {
  for (const satz of ["Soll ich dir das genauer erklären?", "Soll ich nachschauen, was gestern war?", "Wenn du willst, rechne ich es dir vor."]) {
    const a = alsAngebot(satz);
    assert.equal(a.tun, false, satz);
    assert.equal(angebotUnerledigt({ faden: { angebot: a }, athletenText: "Ja", antwortText: "Also: …", gelaufeneWerkzeuge: [] }), null, satz);
  }
});

// ── F-02 bis F-04: kurze Nachrichten beziehen sich auf die letzte ────────────

test("F-02: «Warum ist das so tief?» — die Verteilung steht im Wortlaut direkt davor", () => {
  const satz = "Deine Verteilung der letzten vier Wochen: 95 % locker, 5 % hart.";
  const { text, faden } = zug([er("Wie lief der Monat?", 0), coach(satz, 1)], "Warum ist das so tief?");
  assert.ok(text.includes(`«${satz}»`));
  assert.match(text, /Deine letzte Nachricht \(heute 18:01, deine Antwort auf seine Nachricht\)/);
  assert.ok(text.includes(FADEN_ANWEISUNG));
  assert.match(FADEN_ANWEISUNG, /«warum\?»/);
  assert.match(FADEN_ANWEISUNG, /frag mit einem Satz nach, statt ein Thema aus dem uebrigen Kontext zu waehlen/);
  assert.equal(faden.frage, null);
  assert.equal(faden.angebot, null);
});

test("F-03: «Sag Bescheid, dann tausche ich morgen.» — «Ich geh.»: das Angebot steht offen im Faden, und es ist kein Ja", () => {
  const verlauf = [er("Morgen ist es glatt.", 0), coach("Sag Bescheid, dann tausche ich morgen mit Freitag.", 1)];
  const { faden, text, sofort } = zug(verlauf, "Ich geh.");
  assert.equal(sofort, null);
  assert.equal(faden.angebot.satz, "Sag Bescheid, dann tausche ich morgen mit Freitag.");
  assert.match(text, /Offenes Angebot von dir: «Sag Bescheid, dann tausche ich morgen mit Freitag\.»/);
  assert.equal(angebotUnerledigt({ faden, athletenText: "Ich geh.", antwortText: "Dann lasse ich morgen stehen, ok?", gelaufeneWerkzeuge: [] }), null, "geraten wird nicht");
});

test("F-04: ein Ausruf bleibt beim Thema der letzten Nachricht, auch wenn sie von selbst kam", () => {
  const { text } = zug([er("Bis morgen", 0), coach("Dein Schwellenlauf am Dienstag fällt aus, am Mittwoch ist er wieder drin.", 90)], "Oh mann");
  assert.ok(text.includes("«Dein Schwellenlauf am Dienstag fällt aus, am Mittwoch ist er wieder drin.»"));
  assert.match(text, /von dir aus geschickt, nicht als Antwort/);
  assert.match(FADEN_ANWEISUNG, /ein Ausruf/);
});

// ── F-05: zwei Fragen, eine Zahl ─────────────────────────────────────────────

test("F-05: nach Anstrengung und Beschwerde zugleich gefragt, verbucht niemand die blanke Zahl", () => {
  const frage = `Wie fühlt sich das Knie an?\n\n[[rpe: ${EINHEIT}]]`;
  const activities = [{ id: EINHEIT, date: "2026-12-20", title: "Lockerer Lauf", rpe: null }];
  assert.deepEqual(fragtNachZweiZahlen(frage), ["Beschwerde, manage_injury", "Empfinden (RPE 1–10) dieser Einheit, log_training"]);
  assert.equal(schnellAntwort("3", zustand({ activities }), frage), null);
  const { text } = zug([er("Bin zurück", 0), coach(frage, 20)], "3");
  assert.match(text, /ACHTUNG: Zwei Fragen von dir stehen offen/);
  assert.match(text, /trag nichts ein und frag mit einem Satz nach/);
  // Nur eine Frage: alles wie bisher.
  const eine = `Sauber gelaufen.\n\n[[rpe: ${EINHEIT}]]`;
  assert.equal(fragtNachZweiZahlen(eine), null);
  assert.deepEqual(schnellAntwort("3", zustand({ activities }), eine)?.rpe, { activityId: EINHEIT, wert: 3 });
  // «Wie hat sich die Wade angefühlt?» ist EINE Frage, die nach der Wade.
  assert.equal(fragtNachZweiZahlen("Wie hat sich die Wade angefühlt?"), null);
  // Das Knie nur erwähnt, nicht gefragt.
  assert.equal(fragtNachZweiZahlen(`Das Knie hat gehalten.\n\n[[rpe: ${EINHEIT}]]`), null);
});

// ── Die Sofort-Antwort (R-139) ───────────────────────────────────────────────

test("Offen ist auch, was er vor der letzten Nachricht fragte: abends folgt oft noch ein Hinweis", () => {
  const verlauf = [er("Bin zurück", 0), coach("Soll ich den Lauf am Freitag kürzen?", 20), coach("Heute fehlt noch etwas Eiweiss.", 60)];
  assert.equal(zug(verlauf, "Ja").sofort, null);
  assert.equal(gespraechsFaden(verlauf, um(90)).angebot.satz, "Soll ich den Lauf am Freitag kürzen?");
  // Hat er seither geschrieben, ist es erledigt.
  const danach = [...verlauf, er("Mach das", 70), coach("Der Freitag ist jetzt 30 Min.", 71)];
  assert.deepEqual(zug(danach, "Danke").sofort, { art: "quittung", text: "👍" });
});

test("Eine angetippte Skala ist beantwortet: ein «danke» danach bleibt eine Quittung", () => {
  const verlauf = [er("Bin zurück", 0), coach(`Sauber gelaufen.\n\n[[rpe: ${EINHEIT}]]`, 20)];
  assert.equal(zug(verlauf, "danke").sofort, null, "noch offen");
  const stand = fadenStandAus([{ id: EINHEIT, rpe: 4 }, { id: "andere", rpe: null }], [{ date: "2026-12-20", morgenCheck: null }]);
  assert.deepEqual([...stand.rpe], [[EINHEIT, 4]]);
  assert.equal(stand.morgen.size, 0);
  assert.deepEqual(zug(verlauf, "danke", stand).sofort, { art: "quittung", text: "👍" });
  const { faden, text } = zug(verlauf, "danke", stand);
  assert.equal(faden.frage, null);
  assert.match(text, /beantwortet: «4\/10 eingetragen»/);
});

test("Die Morgenkarte: offen, bis die Werte dieses Tages da sind", () => {
  const verlauf = [coach("Guten Morgen.\n\n[[morgencheck: 2026-12-20]]", 0)];
  assert.equal(wartetAufAntwort(verlauf), true);
  assert.equal(gespraechsFaden(verlauf, um(5)).frage.feld, "Morgenwerte (je 1–5), log_health_metric");
  const stand = fadenStandAus([], [{ date: "2026-12-20", morgenCheck: { muedigkeit: 2 } }]);
  assert.equal(wartetAufAntwort(verlauf, stand), false);
  assert.equal(gespraechsFaden(verlauf, um(5), stand).frage, null);
});

// ── Was in den letzten 48 Stunden schon gefragt wurde (R-138) ────────────────

test("Gestellte Fragen mit Status: beantwortet, offen, und nach 48 Stunden weg", () => {
  const TAG = 24 * 60;
  const verlauf = [
    coach("Wie war dein Schlaf vor dem Rennen?", 0),
    er("Kommt drauf an", 1),
    coach("Wie viel wiegst du gerade?", 2 * TAG),
    er("72 kg", 2 * TAG + 1),
    coach("Notiert. Was hast du heute gegessen?", 2 * TAG + 2),
    er("Morgen lieber Rad", 2 * TAG + 3),
    coach("Geht klar, morgen Rad.", 2 * TAG + 4),
  ];
  const jetzt = um(2 * TAG + 30);
  const f = gespraechsFaden(verlauf, jetzt);
  assert.deepEqual(
    f.gefragt.map((g) => [g.satz, g.status, g.text]),
    [
      ["Wie viel wiegst du gerade?", "beantwortet", "72 kg"],
      ["Was hast du heute gegessen?", "offen", "Morgen lieber Rad"],
    ],
  );
  const text = renderFaden(f, jetzt, ZONE);
  assert.match(text, /In den letzten 48 Stunden schon gefragt:/);
  assert.match(text, /«Was hast du heute gegessen\?» — offen, er schrieb danach: «Morgen lieber Rad»/);
  assert.match(FADEN_ANWEISUNG, /Was schon beantwortet ist, fragst du nicht noch einmal/);
});

test("Dieselbe Frage zweimal gestellt steht einmal da, und eine offene ist hoechstens eine", () => {
  const verlauf = [coach("Wie war dein Schlaf?", 0), er("Bin im Zug", 1), coach("Alles klar. Wie war dein Schlaf? Und was hast du gegessen?", 30)];
  const f = gespraechsFaden(verlauf, um(40));
  assert.equal(f.frage.satz, "Und was hast du gegessen?");
  assert.equal(f.gefragt.filter((g) => g.satz === "Wie war dein Schlaf?").length, 1);
});

// ── Der Abschnitt selbst ─────────────────────────────────────────────────────

test("Seine neue Nachricht darf schon im Verlauf stehen: beide Chat-Wege bekommen denselben Faden", () => {
  const verlauf = [er("Hallo", 0), coach("Soll ich den Lauf kürzen?", 1)];
  const ohne = renderFaden(gespraechsFaden(verlauf, um(5)), um(5), ZONE);
  const mit = renderFaden(gespraechsFaden([...verlauf, er("Ja", 5)], um(5)), um(5), ZONE);
  assert.equal(mit, ohne);
  assert.doesNotMatch(mit, /«Ja»/);
});

test("Ohne Nachricht des Coachs gibt es keinen Abschnitt, und Marken des Codes stehen nie darin", () => {
  assert.equal(renderFaden(gespraechsFaden([er("Hallo", 0)], um(1)), um(1), ZONE), "");
  assert.equal(renderFaden(gespraechsFaden([], um(1)), um(1), ZONE), "");
  const text = renderFaden(gespraechsFaden([coach(`Sauber.\n\n[[rpe: ${EINHEIT}]]`, 0)], um(1)), um(1), ZONE);
  assert.ok(!text.includes("[["), text);
  assert.ok(!text.includes(EINHEIT));
  assert.match(text, /nach dem Training, mit der Skala 1–10 darunter/);
});

test("Uhrzeit und Tag stehen in der Zone des Athleten", () => {
  const verlauf = [coach("Alles klar.", 0)];
  assert.match(renderFaden(gespraechsFaden(verlauf, um(60)), um(60), ZONE), /heute 18:00/);
  assert.match(renderFaden(gespraechsFaden(verlauf, um(60)), um(60), "America/New_York"), /heute 12:00/);
  assert.match(renderFaden(gespraechsFaden(verlauf, um(24 * 60)), um(24 * 60), ZONE), /gestern 18:00/);
  assert.match(renderFaden(gespraechsFaden(verlauf, um(72 * 60)), um(72 * 60), ZONE), /So 20\.12\. 18:00/);
});

// ── Verdrahtung: beide Chat-Wege ─────────────────────────────────────────────

for (const [name, pfad, seine] of [
  ["Messenger", "../lib/chatbot.ts", '{ type: "text" as const, text: newestUserText || "(ohne Text)" },'],
  ["Web-Chat", "../app/api/coach/route.ts", '{ type: "text" as const, text: newestMessage.content || "(siehe Foto)" },'],
]) {
  test(`${name}: der Faden steht direkt vor seiner Nachricht, hinter <jetzt> und jeder Cache-Grenze`, () => {
    const q = readFileSync(new URL(pfad, import.meta.url), "utf8");
    const nachricht = q.indexOf(seine);
    assert.ok(nachricht > 0);
    const davor = q.slice(0, nachricht).trimEnd().split("\n").at(-1).trim();
    assert.equal(davor, '...(fadenText ? [{ type: "text" as const, text: fadenText }] : []),');
    const jetzt = q.lastIndexOf("</jetzt>", nachricht);
    assert.ok(jetzt > 0, "der fluechtige Teil steht davor");
    assert.doesNotMatch(q.slice(jetzt, nachricht), /cache_control|role: /, "derselbe Block, ohne Cache-Grenze dazwischen");
    if (name === "Web-Chat") assert.match(q, /\.\.\.priorMessages,\s*\.\.\.newestTurn,\s*\];/, "seine Nachricht ist die letzte im Aufruf");
  });

  test(`${name}: ein angenommenes Angebot ohne Werkzeug loest die Nachfass-Runde aus`, () => {
    const q = readFileSync(new URL(pfad, import.meta.url), "utf8");
    assert.match(q, /angebotUnerledigt\(\{ faden, athletenText: [^}]+, antwortText: rundenText, gelaufeneWerkzeuge: turnLog\.tools \}\)/);
    assert.match(q, /if \(!nachgefasst && \(angebot \|\| /);
    assert.match(q, /nachfassNotiz\(\{ angebot, /);
    assert.match(q, /nachfassGrund\(\{ angebot, /);
  });
}

test("Die Sofort-Antwort im Messenger kennt alles, was offen steht", () => {
  const q = readFileSync(new URL("../lib/chatbot.ts", import.meta.url), "utf8");
  assert.match(q, /wartet: wartetAufAntwort\(zeilen, fadenStandAus\(state\.activities, state\.healthDays\)\)/);
});

test("bietetAn liest die ganze Nachricht", () => {
  assert.equal(bietetAn("Der Mittwoch ist voll. Soll ich den Lauf auf Donnerstag legen? Dann bleibt der Freitag frei. Schlaf gut."), true);
  assert.equal(bietetAn("Der Mittwoch ist voll. Schlaf gut."), false);
});
