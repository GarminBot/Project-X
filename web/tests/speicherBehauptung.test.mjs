// Behauptet der Coach, etwas gespeichert zu haben, das nicht gespeichert ist?
// (lib/engines/speicherBehauptung.ts, geprueft in lib/engines/nachfassen.ts)
// — als reine Funktionen mit den Saetzen aus der Produktion und ueber den
// echten Messenger-Weg (askCoach) mit abgefangenem Modell gegen die lokale
// Datenbank.
//
// Die Anlaesse (Analyse aller Chats, 30.10.2026): "Ist so hinterlegt,
// dauerhaft" ohne Gedaechtnis-Eintrag, "Melde mich morgen Abend nach dem
// Training" ohne geplante Nachricht, "Erfasst — 90 Min, RPE 2/10" an Abenden,
// an denen die Zeile kein RPE trug, "Erledigt — 1:15 ist hinterlegt" nach
// drei Ablehnungen, und "super gefühlt, 10 von 10" als RPE 10.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.ENABLE_OPENROUTER = "1";
process.env.OPENROUTER_API_KEY = "sk-or-test-nur-fuer-den-mock";
process.env.LLM_BACKOFF_MS = "10";
process.env.SESSION_SECRET ??= "test-sitzung-geheimnis-speicherbehauptung";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
delete process.env.OPENROUTER_PROVIDER;
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, activities, memoryEntries, scheduledMessages, rateLimits } = await import("../db/schema.ts");
const { and, eq, inArray } = await import("drizzle-orm");
const S = await import("../lib/engines/speicherBehauptung.ts");
const N = await import("../lib/engines/nachfassen.ts");
const { empfindenStattAnstrengung } = await import("../lib/trainingLogTool.ts");
const { askCoach } = await import("../lib/chatbot.ts");
const { getCoachTurn, planeNachricht } = await import("../lib/repo.ts");
const { ortszeitZuDate } = await import("../lib/scheduleTool.ts");
const { todayIsoIn, shiftIsoDate } = await import("../lib/time.ts");

const ZONE = "Europe/Zurich";

// ── 1. Gedaechtnis ─────────────────────────────────────────────────────────

test("Gedaechtnis: die echten Behauptungen ohne Eintrag werden erkannt", () => {
  for (const t of [
    // cfd8, 30.10. (ein Aufruf, kein Werkzeug)
    "Ist so hinterlegt, dauerhaft: bei Doppeltagen bleibt jede Einheit im Plan und auf der Uhr stehen, auch nach dem Training.",
    // Erich, 10.09. — "die Noe-Korrektur" (Bericht L1-25)
    "Ich hab den Gedächtnis-Eintrag korrigiert, damit das nicht wieder passiert.",
    // Erich, 02.09. — das Golf-Wochenende
    "Alles gemerkt: Reise, Rad bleibt zu Hause, Teststrecke, Wochenpensum.",
    "Das merk ich mir alles für den nächsten Planungsdurchlauf, sobald der Plan über den 16.09. hinausgeht.",
    // Erich, 30.09. — Waden- und Kribbel-Beobachtung
    "Ich hab die Beobachtung notiert und schaue in den nächsten Tagen mit drauf.",
    // Alain, 19.10.
    "Gute Rückmeldung — und ich habe sie mir gespeichert: ab jetzt bekommst du bei jeder Änderung die Begründung mit.",
    // Robin, 30.09. und 04.10. (Bericht L3-07)
    "Korrigiert — es steht jetzt El Toni Marte drin. (Mein Gedächtnis merkt sich die Schreibweise auch fürs nächste Mal.)",
    "Ich hab's mir notiert.",
    "Und deine Regel ist gesichert: nach jedem Training melde ich mich und frage nach, wie es war.",
    "Die Absprache ist jetzt im Gedächtnis, sodass sie nach jedem Match und Training kommt.",
  ]) {
    assert.ok(S.behauptetGemerkt(t), t);
  }
});

test("Gedaechtnis: Fragen, Angebote, fruehere Zuege und andere Speicher sind keine Behauptung", () => {
  for (const t of [
    "Gewicht ist bereits hinterlegt — 68,5 kg aus deinem Testtag.",
    "Passt, das ist schon als feste Regel hinterlegt — ich frag jeden Dienstag nach.",
    "Falls du ein Dokument abfotografierst, schreibe ich den Inhalt direkt ins Gedächtnis, damit er nicht mit dem Bild verschwindet.",
    "Soll ich das Ziel offiziell auf «Gippingen unter 30 Min» umstellen und Sub-35 als 2027er-Ziel ins Gedächtnis schreiben?",
    "Ein PDF landet dabei automatisch in meinem Gedächtnis, ich sehe den Inhalt also direkt beim nächsten Aufruf.",
    // Andere Speicher: Leistungsschwellen, Training, Plan, Essplan
    "FTP 200 W ist hinterlegt, die lockeren Rides bekommen ab sofort Watt-Bänder.",
    "Reingekommen, RPE 4/10 ist festgehalten.",
    "Ich habe die Einheit als ausgefallen festgehalten, nachholen würde ich sie nicht.",
    "Alles klar — die Montags-Absprache ist eingetragen und steht ab sofort fest.",
    // Der Athlet, nicht der Coach
    "Danke, dass du's gemerkt und gemeldet hast — so ein Abendessen gehört auf die Tagesbilanz.",
    "Ich habe es mir nicht gemerkt, sorry — sag es mir bitte nochmal.",
    // Pruefer-Befund 31.10.: bemerkt, gelesen, Plan, Empfinden, Wochenstruktur
    "Ich habe gemerkt, dass dein Ruhepuls heute höher ist als sonst.",
    "Wie im Gedächtnis festgehalten: keine Doppeleinheiten Di bis Do.",
    "Hab mir das angeschaut und eingetragen, der Lauf steht jetzt am Donnerstag.",
    "Ich habe deine Rückmeldung notiert, die Einheit war im Rahmen.",
    "Ist jetzt dauerhaft eingetragen: jeden Mittwoch das Matchli.",
    "Di und Do sind dauerhaft aus dem Wochenskelett raus, gespeichert und gemerkt.",
  ]) {
    assert.equal(S.behauptetGemerkt(t), null, t);
  }
});

// ── 2. Angekuendigte Nachricht ─────────────────────────────────────────────

const offen = (iso, anlass = null) => ({ sendAt: new Date(iso), anlass });
const gruss = { an: true, zeit: "07:00" };

function gedeckt(text, jetztIso, offene, morgengruss = gruss) {
  const jetzt = new Date(jetztIso);
  const a = S.angekuendigteNachrichten(text, jetzt, ZONE);
  assert.equal(a.length, 1, `genau eine Ankuendigung in: ${text}`);
  return S.nachrichtGedeckt(a[0], offene, morgengruss, jetzt, ZONE);
}

test("Nachricht: Fynn 05.10. — 'Melde mich morgen Abend' ohne geplante Nachricht ist nicht gedeckt", () => {
  // 22:28 Ortszeit (Sommerzeit bis 25.10.)
  const t = "Melde mich morgen Abend wie abgesprochen nach dem Training.";
  assert.equal(gedeckt(t, "2026-10-05T20:28:00Z", []), false);
  assert.equal(gedeckt(t, "2026-10-05T20:28:00Z", [offen("2026-10-06T19:15:00Z", "RPE nach Fussball")]), true);
  // Eine Nachricht an einem ANDEREN Tag deckt sie nicht.
  assert.equal(gedeckt(t, "2026-10-05T20:28:00Z", [offen("2026-10-08T19:15:00Z")]), false);
});

test("Nachricht: eine genannte Uhrzeit muss passen (±60 Min), ohne Tag in den naechsten 36 Stunden", () => {
  const t = "RPE-Rückfrage kommt um 21:15 wie immer.";
  assert.equal(gedeckt(t, "2026-10-05T20:47:00Z", []), false);
  assert.equal(gedeckt(t, "2026-10-05T20:47:00Z", [offen("2026-10-06T19:15:00Z")]), true);
  assert.equal(gedeckt(t, "2026-10-05T20:47:00Z", [offen("2026-10-06T16:00:00Z")]), false, "18:00 ist nicht 21:15");
});

test("Nachricht: Wochentag, mehrere Tage im Satz und der Morgengruss", () => {
  // cfd8, Mi 28.10. 21:05 (Winterzeit) — "Am Freitag" ist der 30.10.
  const freitag = "Am Freitag melde ich mich mit der Wetterlage fürs Wochenende.";
  assert.equal(gedeckt(freitag, "2026-10-28T20:05:00Z", []), false);
  assert.equal(gedeckt(freitag, "2026-10-28T20:05:00Z", [offen("2026-10-30T07:00:00Z", "Wochenendcheck MX")]), true);
  // 29.10., woertlich: zwei Tage in einem Satz — gedeckt, sobald einer eine Nachricht hat.
  const zwei =
    "Eine Einschränkung: morgen um 8 geht schon der Wochenendcheck raus, und pro Tag ist nur eine Nachricht drin — der erste reguläre Bericht kommt also übermorgen.";
  assert.equal(gedeckt(zwei, "2026-10-29T06:56:00Z", [offen("2026-10-30T07:00:00Z")]), true);
  assert.equal(gedeckt("Morgen um 8 geht der Wochenendcheck raus.", "2026-10-29T06:56:00Z", []), false);
  // "morgen früh" traegt der Morgengruss — ausser er ist aus.
  assert.equal(gedeckt("Ich melde mich morgen früh.", "2026-10-18T16:01:00Z", []), true);
  assert.equal(gedeckt("Ich melde mich morgen früh.", "2026-10-18T16:01:00Z", [], { an: false, zeit: null }), false);
  // Robin 20.10.: "nach dem Training" ohne Tag — nichts offen in den naechsten 72 Stunden.
  assert.equal(gedeckt("Ich melde mich nach dem Training automatisch.", "2026-10-20T09:01:00Z", []), false);
  assert.equal(gedeckt("Ich melde mich nach dem Training automatisch.", "2026-10-22T04:54:00Z", [offen("2026-10-22T19:15:00Z")]), true);
});

test("Nachricht: Verneinung, Bedingung, Frage, Bitte an den Athleten und Antwort-Knoepfe sind keine Ankuendigung", () => {
  const jetzt = new Date("2026-10-20T09:00:00Z");
  for (const t of [
    "Ich hake nicht mehr nach, du weisst Bescheid.",
    // Mit Zeitpunkt und ohne Frage: nur die Verneinung haelt den Satz draussen.
    "Ich melde mich morgen nicht, du hast frei.",
    "Das Abo hab ich mir gemerkt — ich prüfe das bei jeder Planung mit und melde mich vorab, wenn was kollidiert.",
    "Soll ich dir eine Erinnerung auf den späten Vormittag legen, falls der Lauf noch nicht drin war?",
    "Melde dich nach dem Lauf mit RPE und Wade-Status.",
    "Die Erinnerung war nicht eingeplant — mein Fehler, die Absprache hätte da sein müssen.",
    "Ich melde mich gleich nochmal.",
    "Wie war's? [[antworten: Wade ruhig | Wade zieht kurz | Wade geschwollen, melde mich morgen]]",
    // Pruefer-Befund 31.10.: Bitte an den Athleten und Saetze im Praesens
    "Schreib dir heute Abend auf, wie sich die Wade anfühlt.",
    "Ich erinnere dich: heute Abend Matchli.",
    "Ich schreib dir hier den Plan für morgen zusammen: 45 Min locker.",
    "Ich frage dich, weil morgen der Test ansteht.",
  ]) {
    assert.deepEqual(S.angekuendigteNachrichten(t, jetzt, ZONE), [], t);
  }
});

test("Nachricht: Uhrzeit am Satzende, Zielzeit, Wochenende und 'naechsten Freitag' (Pruefer-Befund 31.10.)", () => {
  // Di 20.10., 11:00 Ortszeit
  const di = "2026-10-20T09:00:00Z";
  assert.equal(gedeckt("Die RPE-Frage kommt heute um 21.15.", di, [offen("2026-10-20T19:15:00Z")]), true);
  assert.equal(gedeckt("Die RPE-Frage kommt heute um 21.15.", di, [offen("2026-10-20T16:00:00Z")]), false, "18:00 ist nicht 21.15");
  // Ohne "heute": "21.15." ist kein Datum (Monat 15), die Uhrzeit gilt in den naechsten 36 Stunden.
  assert.equal(gedeckt("Die RPE-Frage kommt um 21.15.", di, [offen("2026-10-20T19:15:00Z")]), true);
  assert.equal(gedeckt("Melde mich morgen um 7.30.", di, []), true, "morgens traegt der Morgengruss (07:00)");
  const ziel = S.angekuendigteNachrichten("Ich melde mich morgen nach dem Rennen mit deiner Zielzeit 1:15:00.", new Date(di), ZONE);
  assert.equal(ziel[0].minuten, null, "1:15:00 ist keine Uhrzeit 15:00");
  // "Am Wochenende" heisst Samstag und Sonntag, auch wenn das ueber 72 Stunden weg ist.
  assert.equal(gedeckt("Am Wochenende melde ich mich wegen der Wade.", di, [offen("2026-10-24T08:00:00Z")]), true);
  // Fr 23.10.: "naechsten Freitag" ist der 30.10., nicht heute.
  const fr = S.angekuendigteNachrichten("Ich melde mich nächsten Freitag nach dem Training.", new Date("2026-10-23T09:00:00Z"), ZONE);
  assert.deepEqual(fr[0].tage, ["2026-10-30"]);
});

// ── 3. RPE ─────────────────────────────────────────────────────────────────

test("RPE: Fynn 22.10. — 'Erfasst — RPE 2/10' an einem Tag, dessen Zeile kein RPE traegt", () => {
  const jetzt = new Date("2026-10-22T19:33:00Z");
  const b = S.behauptetesRpe("Erfasst — 90 Min, RPE 2/10, das ist locker-regenerativ, genau richtig nach dem gestrigen Test.", jetzt, ZONE);
  assert.deepEqual(b.map((x) => [x.wert, x.tage]), [[2, ["2026-10-22", "2026-10-21"]]]);
  const ohne = [
    { date: "2026-10-22", title: "Fussballtraining", rpe: null },
    { date: "2026-10-21", title: "Künten Laufen", rpe: 9 },
  ];
  const w = S.rpeWiderspruch(b, ohne, "Okee, rpe2/10");
  assert.ok(w);
  assert.deepEqual(w.athlet, [], "der Athlet sagte 2, das passt zur Behauptung");
  assert.equal(S.rpeWiderspruch(b, [{ ...ohne[0], rpe: 2 }, ohne[1]], "Okee, rpe2/10"), null);
  // Ein gleiches RPE an einer Einheit von VORGESTERN deckt sie nicht.
  assert.ok(S.rpeWiderspruch(b, [{ date: "2026-10-20", title: "Fussballtraining", rpe: 2 }], ""));
});

test("RPE: Fynn 15.10. — er nannte 2, der Coach bestaetigte 3: der Wert des Athleten gilt", () => {
  const jetzt = new Date("2026-10-15T19:26:00Z");
  const b = S.behauptetesRpe("Erfasst: 90 Min, RPE 3/10 — war ja der Zweck, ein entspanntes Training vor dem Match.", jetzt, ZONE);
  const w = S.rpeWiderspruch(b, [{ date: "2026-10-15", title: "Fussballtraining", rpe: 3 }], "Rpe:2/10 war 0streng, hat nicht so gebockt");
  assert.ok(w, "gespeichert ist 3, gesagt hat er 2");
  assert.deepEqual(w.athlet, [2]);
  assert.match(S.speicherNachfassHinweis({ rpe: w }), /Der Athlet hat selbst RPE 2 genannt — sein Wert gilt/);
});

test("RPE: welche Saetze eine Erfassung behaupten", () => {
  const jetzt = new Date("2026-10-02T16:26:00Z");
  const werte = (t) => S.behauptetesRpe(t, jetzt, ZONE).map((x) => x.wert);
  // Erich 02.10.: ein "nicht" weiter hinten verneint die Erfassung nicht.
  assert.deepEqual(werte("Passt, RPE 3 ist notiert — dann war die Fahrt im Rahmen, und der Long Run morgen ist nicht vorbelastet."), [3]);
  // Robin 18.09.
  assert.deepEqual(werte("Match ist sauber drin: 90 Min ab 20:15, RPE 7 — zählt ab jetzt in die Trainingslast mit."), [7]);
  // Nur das RPE, nicht die Note fuer den Schlussteil.
  assert.deepEqual(werte("Erfasst: Fussballtraining, 90 Min, RPE 6/10, Schlussteil matchintensiv (8/10)."), [6]);
  // Heute und gestern zaehlen immer, ein genannter Tag kommt dazu ("vorgestern").
  assert.deepEqual(S.behauptetesRpe("Das Training von vorgestern ist erfasst und mit RPE 5 bewertet.", jetzt, ZONE)[0].tage.sort(), [
    "2026-09-30",
    "2026-10-01",
    "2026-10-02",
  ]);
  // Robin 13.09.: ein Tag weiter hinten im Satz ersetzt heute nicht.
  const robin = S.behauptetesRpe("Ich hab's festgehalten (RPE 5) — das passt zur kurzen Nacht plus das Spiel am Samstag.", new Date("2026-09-13T10:56:00Z"), ZONE);
  assert.equal(S.rpeWiderspruch(robin, [{ date: "2026-09-13", title: "Lauf", rpe: 5 }, { date: "2026-09-12", title: "Fussballmatch", rpe: null }], ""), null);
  for (const t of [
    "Bei RPE 6 bin ich fast sicher, dass noch Luft drin war.",
    "Die 125er sind Referenz, kein Rekordversuch: RPE 7–8, sauberer Rücken, fertig.",
    "Dein Wort zählt hier: Stress 6/10 ist eingetragen, die Steuerung rechnet damit.",
    "Sag mir nachher RPE und ob die letzten Sätze sauber durchgingen — dann trag ich die Einheit ein.",
    // Ohne Fragezeichen: nur die Verneinung vor dem Vollzugswort haelt den Satz draussen.
    "RPE 3 ist noch nicht erfasst, die Einheit fehlt mir.",
    "Stark — 9:0, 45 Min, RPE 4.",
  ]) {
    assert.deepEqual(werte(t), [], t);
  }
});

test("RPE: was der Athlet selbst nennt", () => {
  assert.deepEqual(S.rpeDesAthleten("Gut, rpe4:10 mit paar antritten"), [4]);
  assert.deepEqual(S.rpeDesAthleten("Doppelt ist egal Rpe 6-7 stimmt ja"), [6, 7]);
  assert.deepEqual(S.rpeDesAthleten("90min gespielt und rpe würd ich sagen 5/10"), [5]);
  assert.deepEqual(S.rpeDesAthleten("rpe max 5/10 (15min laufschule) sonst 3/10").sort(), [3, 5]);
  assert.deepEqual(S.rpeDesAthleten("4:3 gewonnen, wintermeister"), []);
  // Eine Note ohne "RPE" ist keine Anstrengung (Pruefer-Befund 31.10.).
  assert.deepEqual(S.rpeDesAthleten("Schlaf 8/10, fühle mich gut"), []);
});

test("RPE: Fehlalarm-Klassen des Pruefers (31.10.) — mehrere Tage, Wochentag, Vorgabe, Bewertung des Athleten, MX-Teilwert", () => {
  // Mo 26.10., 20:00 Ortszeit
  const jetzt = new Date("2026-10-26T19:00:00Z");
  const rpe = (t) => S.behauptetesRpe(t, jetzt, ZONE);
  // Zwei Tage in einem Satz: beide zaehlen, und der Athlet nannte zwei Werte.
  const zwei = rpe("Eingetragen: Fussball gestern RPE 6, Lauf heute RPE 3.");
  assert.deepEqual(zwei.map((x) => x.wert), [6, 3]);
  const beide = [
    { date: "2026-10-25", title: "Fussball", rpe: 6 },
    { date: "2026-10-26", title: "Lauf", rpe: 3 },
  ];
  assert.equal(S.rpeWiderspruch(zwei, beide, "Gestern Fussball rpe 6, heute Lauf eher 3"), null);
  // "vom Samstag", am Montag gesagt: der Samstag zaehlt dazu.
  const sa = rpe("Der Long Run vom Samstag ist mit RPE 6 erfasst.");
  assert.ok(sa[0].tage.includes("2026-10-24"), sa[0].tage.join());
  assert.equal(S.rpeWiderspruch(sa, [{ date: "2026-10-24", title: "Long Run", rpe: 6 }], ""), null);
  // Keine Behauptung eines Eintrags:
  for (const t of [
    "Den Lauf am Dienstag hast du mit RPE 8 bewertet — das war zu hoch für eine lockere Einheit.",
    "Eingetragen: Do 05.11. Schwelle 3×8 Min bei RPE 7.",
    "Arm-Pump-RPE 8 ist festgehalten, die Griffkraft fiel um 12 %.",
  ]) {
    assert.deepEqual(rpe(t), [], t);
  }
});

// ── 4. Werkzeug hat abgelehnt ──────────────────────────────────────────────

test("Ablehnung: was die Werkzeuge zurueckgeben, ein teilweiser Erfolg ist keine", () => {
  for (const t of [
    "Zeitbudget nicht gespeichert: Die Summe der Komponenten geht nicht auf.",
    "zeitbudget braucht zielSek (Zielzeit in Sekunden).",
    'ABGELEHNT: "fortgeschritten" ist kein gültiges Level — NICHT gespeichert.',
    'Fehler bei "manage_races": timeout',
    "Fuer 'plan' brauche ich einen Zeitpunkt im Format YYYY-MM-DDTHH:MM (Ortszeit des Athleten).",
    "Es sind schon 20 Nachrichten eingeplant — nimm erst eine zurueck ('storno'), bevor du eine neue anlegst.",
    "Kein Wettkampf mit dieser id gefunden.",
    "RPE 12 liegt ausserhalb der Skala 1-10.",
    "Keine Operationen angegeben — nichts unternommen.",
    // Pruefer-Befund 31.10.: die zwei Werkzeuge, deren Ablehnung nie erkannt wurde
    "Nichts geändert — keine Operation hat gegriffen: 2026-10-20 liegt in der Vergangenheit — das Soll wird nicht mehr umgeschrieben.",
    "Nichts geaendert. NICHT uebernommen, weil ausserhalb des physiologisch Moeglichen: ftpWatts 900.",
    // "Nichts geändert" am Anfang gilt, auch wenn die Begruendung ein Erfolgswort traegt.
    "Nichts geaendert. Der Wert bleibt wie hinterlegt: FTP 250 W.",
  ]) {
    assert.equal(S.istAblehnung(t), true, t);
  }
  for (const t of [
    'Einstellungen aktualisiert: Saisonziel aktualisiert. ABGELEHNT: "fortgeschritten" ist kein gültiges Level — NICHT gespeichert.',
    "Zeitbudget fuer Aqueduto hinterlegt: 1:15:00 (Stretch 1:12:00) aus 4 Komponenten.",
    'Gemerkt: "Robin braucht nach jedem Training eine Rueckfrage"',
    "Zurueckgenommen — die Nachricht geht nicht mehr raus.",
  ]) {
    assert.equal(S.istAblehnung(t), false, t);
  }
});

test("Ablehnung: Oscar 05.10. — dreimal abgelehnt, dann 'Erledigt' ist nachzufassen, ein gelungener Aufruf danach deckt es", () => {
  const nein = { name: "manage_races", text: "Zeitbudget nicht gespeichert: Die Summe der Komponenten geht nicht auf." };
  const ja = { name: "manage_races", text: "Zeitbudget fuer Aqueduto hinterlegt: 1:15:00 aus 4 Komponenten." };
  assert.deepEqual(S.abgelehnteWerkzeuge([nein, nein, nein]).map((a) => a.werkzeug), ["manage_races"]);
  assert.deepEqual(S.abgelehnteWerkzeuge([nein, ja]), []);
  // Ein Lese-Werkzeug, das scheitert, macht keine Antwort falsch.
  assert.deepEqual(S.abgelehnteWerkzeuge([{ name: "get_weather", text: 'Fehler bei "get_weather": timeout' }]), []);
  assert.ok(S.behauptetErledigt("Erledigt — 1:15:00 ist als Zeitbudget für den Aqueduto hinterlegt, mit vier Komponenten."));
  // Die Antwort zwei Minuten spaeter raeumt es ein — dann stimmt sie.
  assert.equal(S.behauptetErledigt("Kurz und ehrlich: Die 1:15 ist noch nicht gespeichert. Das Werkzeug hat dreimal abgelehnt."), null);
});

test("Ablehnung: die Vollzugsmeldung muss zum abgelehnten Werkzeug passen (Pruefer-Befund 31.10.)", () => {
  const races = { name: "manage_races", text: "zeitbudget braucht zielSek (Zielzeit in Sekunden)." };
  const essen = { name: "log_meal", text: "Erfasst: Pasta, 650 kcal. Tagessumme 1'450 kcal." };
  const werkzeuge = (...e) => S.ablehnungWiderspruch(e[0], e.slice(1)).map((a) => a.werkzeug);
  // Das Essen ist gespeichert, das Zeitbudget nicht — und die Antwort spricht nur vom Essen.
  assert.deepEqual(werkzeuge("Eingetragen: Pasta, 650 kcal.", races, essen), []);
  assert.deepEqual(werkzeuge("Eingetragen: Pasta, 650 kcal. Fürs Zeitbudget brauche ich noch die Zielzeit.", races, essen), []);
  // Vom Zeitbudget als erledigt gesprochen: nachfassen.
  assert.deepEqual(werkzeuge("Erledigt — das Zeitbudget ist hinterlegt, und die Pasta ist auch drin.", races, essen), ["manage_races"]);
  // ... ausser die Antwort raeumt im selben Satz ein, dass etwas fehlt.
  assert.deepEqual(werkzeuge("Das Zeitbudget ist eingetragen, nur die Zielzeit fehlt mir noch.", races), []);
  // "Erledigt." ohne Thema: nur, wenn kein schreibendes Werkzeug gelungen ist.
  assert.deepEqual(werkzeuge("Erledigt.", races), ["manage_races"]);
  assert.deepEqual(werkzeuge("Erledigt.", races, essen), []);
  // Ein Plan-Werkzeug, bei dem keine Operation griff:
  const plan = { name: "edit_planned_workouts", text: "Nichts geändert — keine Operation hat gegriffen: 2026-10-20 liegt in der Vergangenheit." };
  assert.deepEqual(werkzeuge("Erledigt, der Lauf ist auf Donnerstag verschoben.", plan), ["edit_planned_workouts"]);
});

test("Ablehnung: nach einem gescheiterten Senden liegt keine Strecke auf der Uhr", () => {
  const nein = { name: "manage_races", text: "Senden fehlgeschlagen: Garmin antwortet gerade nicht. Versuch es später nochmals." };
  const ja = { name: "manage_races", text: "Liegt in Garmin Connect. Sie kommt beim nächsten Abgleich auf die Uhr." };
  const nachfassen = (antwort, ...e) => S.ablehnungWiderspruch(antwort, e).length > 0;
  for (const a of [
    "Die Strecke liegt jetzt auf deiner Uhr.",
    "Deine Strecke für Sonntag ist in Garmin Connect, synchronisier kurz.",
    "Ich habe dir die Strecke auf die Uhr geschickt.",
    "Erledigt, die Strecke kommt beim nächsten Abgleich.",
  ]) {
    assert.equal(nachfassen(a, nein), true, a);
    assert.equal(nachfassen(a, ja), false, a);
  }
  for (const a of [
    "Das Senden hat nicht geklappt, Garmin antwortet gerade nicht. Ich schicke dir die Strecke später.",
    "Die Strecke ist nicht auf deiner Uhr: Garmin antwortet nicht.",
    "Die Strecke konnte nicht geschickt werden.",
    "Damit die Strecke auf die Uhr kommt, verbinde Garmin unter «Verbindungen» neu.",
    "Soll ich dir sagen, wenn die Strecke auf deiner Uhr ist?",
  ]) {
    assert.equal(nachfassen(a, nein), false, a);
  }
});

test("Nachsatz: ist der Morgengruss aus, sagt der Satz das richtig", () => {
  const aus = S.vonSichAusText({ an: false, zeit: null });
  assert.equal(aus, "Ohne Einplanen kommt von dir nur eine Rueckmeldung, wenn eine aufgezeichnete Einheit hereinkommt (der Morgengruss ist bei ihm ausgeschaltet).");
  assert.match(S.vonSichAusText({ an: true, zeit: "07:15" }), /^Ohne Einplanen kommen von dir nur der Morgengruss um 07:15 und eine Rueckmeldung/);
  assert.match(S.vonSichAusText({ an: true, zeit: null }), /der Morgengruss nach dem Aufwachen/);
});

test("Abschluss-Aufruf: ein Werkzeug, das in allen Runden abgelehnt hat, steht als Hinweis davor", async () => {
  const { mitAblehnungsHinweis } = await import("../lib/coachTools.ts");
  const verlauf = [{ role: "user", content: "Trag 1:15 als Ziel ein" }];
  assert.equal(mitAblehnungsHinweis(verlauf, [{ name: "manage_races", text: "Zeitbudget fuer Aqueduto hinterlegt: 1:15:00." }]), verlauf);
  const mit = mitAblehnungsHinweis(verlauf, [{ name: "manage_races", text: "Zeitbudget nicht gespeichert: Summe geht nicht auf." }]);
  assert.match(mit.at(-1).content, /In diesem Zug hat abgelehnt: manage_races \(«Zeitbudget nicht gespeichert: Summe geht nicht auf\.»\)/);
  assert.match(mit.at(-1).content, /melde dafuer keinen Vollzug/);
});

// ── "10 von 10" ist nicht immer ein RPE (Robin, 08.10.) ─────────────────────

test("log_training: ein hohes RPE, das nur als Note neben Stimmung steht, wird nicht gespeichert", () => {
  const robin = "Training-Inhalt beschissen, Trainer nicht der beste — aber ich habe mich super gefühlt, 10/10";
  assert.ok(empfindenStattAnstrengung(10, [robin]));
  assert.ok(empfindenStattAnstrengung(10, ["", "Ich bin 10 von 10, hat Spaß gemacht"]), "auch aus der Nachricht des Athleten, mit ß");
  // Mit einem Wort fuer Anstrengung ist es ein RPE.
  assert.equal(empfindenStattAnstrengung(10, ["Brutal hart heute, 10/10, ich bin am Ende"]), null);
  assert.equal(empfindenStattAnstrengung(9, ["Match war super, rpe 9/10"]), null);
  // Niedrige Werte bremsen nichts, und ohne Note gibt es nichts zu vergleichen.
  assert.equal(empfindenStattAnstrengung(5, ["super gefühlt, 5/10"]), null);
  assert.equal(empfindenStattAnstrengung(10, ["super gefühlt"]), null);
  // Pruefer-Befund 31.10.: "rpe9/10" ist ein RPE, ein Anstrengungswort in IRGENDEINEM
  // Text gibt frei, "schwere Beine" zaehlt, und schlechte Stimmung ist keine Note.
  assert.equal(empfindenStattAnstrengung(9, ["mega spiel, rpe9/10"]), null);
  assert.equal(empfindenStattAnstrengung(9, ["mega Spiel, 9/10", "RPE 9/10, mega Spiel"]), null);
  assert.equal(empfindenStattAnstrengung(9, ["schwere Beine, aber super Stimmung, 9/10"]), null);
  assert.equal(empfindenStattAnstrengung(9, ["fühlte mich schlecht, 9/10"]), null);
});

test("edit_planned_workouts sagt 'Nichts geändert', wenn keine Operation griff — und bleibt sonst beim alten Kopf", async () => {
  const { executePlanEditTool } = await import("../lib/planEditTool.ts");
  const uid = await athlet();
  const gestern = shiftIsoDate(todayIsoIn(ZONE), -1);
  const vergangen = await executePlanEditTool(uid, { operations: [{ action: "set", date: gestern, title: "Lauf", detail: "45 Min locker" }] });
  assert.match(vergangen, /^Nichts geändert — keine Operation hat gegriffen: .*liegt in der Vergangenheit/);
  assert.equal(S.istAblehnung(vergangen), true);
  const morgen = shiftIsoDate(todayIsoIn(ZONE), 1);
  const gesetzt = await executePlanEditTool(uid, { operations: [{ action: "set", date: morgen, title: "Lauf", detail: "45 Min locker" }] });
  assert.match(gesetzt, /^Direkt im Trainingsplan geändert/);
  assert.equal(S.istAblehnung(gesetzt), false);
});

// ── Die Pruefung gegen den Stand ───────────────────────────────────────────

function attrappe({ gedaechtnis = 0, offene = [], einheiten = [], morgengruss = gruss, kaputt = false } = {}) {
  const gelesen = { gedaechtnis: [], offen: 0, profil: 0, einheiten: [] };
  const fehler = async () => {
    throw new Error("Datenbank weg");
  };
  return {
    gelesen,
    stand: {
      gedaechtnisSeit: kaputt ? fehler : async (seit) => (gelesen.gedaechtnis.push(seit), gedaechtnis),
      offeneNachrichten: kaputt ? fehler : async () => (gelesen.offen++, offene),
      profil: kaputt ? fehler : async () => (gelesen.profil++, { zone: ZONE, morgengruss }),
      einheiten: kaputt ? fehler : async (tage) => (gelesen.einheiten.push(tage), einheiten),
    },
  };
}
const zug = (jetzt, extra = {}) => ({ athletenText: "", werkzeuge: [], beginn: new Date(jetzt.getTime() - 20_000), jetzt, ...extra });

test("pruefeSpeicherBehauptung liest nur, was die Antwort behauptet", async () => {
  const jetzt = new Date("2026-10-30T08:07:00Z");
  const a = attrappe();
  assert.equal(await N.pruefeSpeicherBehauptung("Heute ist Ruhetag, iss kohlenhydratbetont.", zug(jetzt), a.stand), null);
  assert.deepEqual(a.gelesen, { gedaechtnis: [], offen: 0, profil: 0, einheiten: [] }, "ohne Behauptung keine Abfrage");

  const b = attrappe();
  const w = await N.pruefeSpeicherBehauptung("Ist so hinterlegt, dauerhaft: bei Doppeltagen bleibt jede Einheit stehen.", zug(jetzt), b.stand);
  assert.ok(w?.gedaechtnis);
  assert.equal(b.gelesen.gedaechtnis.length, 1);
  // Fest 30 Minuten, nicht die Konstante: sonst bliebe der Test gruen, wenn sie auf 0 faellt.
  assert.equal(b.gelesen.gedaechtnis[0].getTime(), jetzt.getTime() - 20_000 - 30 * 60_000, "30 Minuten vor dem Zug");
  assert.equal(b.gelesen.profil + b.gelesen.offen + b.gelesen.einheiten.length, 0, "fuer das Gedaechtnis kein Profil");

  // Ein Eintrag im Fenster deckt die Behauptung (der gescheiterte Zug von Robin, 08.10.).
  assert.equal(await N.pruefeSpeicherBehauptung("Und deine Regel ist gesichert: nach jedem Training frage ich nach.", zug(jetzt), attrappe({ gedaechtnis: 1 }).stand), null);
  // Unlesbarer Stand: nichts behaupten.
  assert.equal(await N.pruefeSpeicherBehauptung("Ist so hinterlegt, dauerhaft.", zug(jetzt), attrappe({ kaputt: true }).stand), null);
  assert.equal(await N.pruefeSpeicherBehauptung("Erfasst — 90 Min, RPE 2/10.", zug(jetzt), attrappe({ kaputt: true }).stand), null);
});

test("pruefeSpeicherBehauptung: Nachricht und RPE lesen Profil, Nachrichten bzw. Einheiten — und der Nachsatz nennt den Stand", async () => {
  const jetzt = new Date("2026-10-05T20:28:00Z");
  const a = attrappe({ offene: [offen("2026-10-08T19:15:00Z", "RPE-Rueckfrage")] });
  const w = await N.pruefeSpeicherBehauptung("Melde mich morgen Abend wie abgesprochen nach dem Training.", zug(jetzt), a.stand);
  assert.ok(w?.nachricht);
  assert.equal(a.gelesen.einheiten.length, 0, "ohne RPE keine Einheiten");
  const notiz = N.nachfassNotiz({ planOffen: false, essGrund: null, speicher: w });
  assert.match(notiz, /Deine Antwort kuendigt eine Nachricht an \(«Melde mich morgen Abend/);
  assert.match(notiz, /Offen geplant: Do 08\.10\. 21:15 \(RPE-Rueckfrage\)/);
  assert.match(notiz, /der Morgengruss um 07:00/);
  assert.match(notiz, /schedule_message/);
  assert.equal(notiz.split(N.UNVERAENDERT).length - 1, 1, "der Schluss steht genau einmal");
  assert.equal(N.nachfassGrund({ planOffen: false, essGrund: null, speicher: w }), "nachricht");

  const r = attrappe({ einheiten: [{ date: "2026-10-22", title: "Fussballtraining", rpe: null }] });
  const wr = await N.pruefeSpeicherBehauptung("Erfasst — 90 Min, RPE 2/10.", zug(new Date("2026-10-22T19:33:00Z"), { athletenText: "Okee, rpe2/10" }), r.stand);
  assert.ok(wr?.rpe);
  assert.deepEqual(r.gelesen.einheiten, [["2026-10-22", "2026-10-21"]]);
  assert.match(N.nachfassNotiz({ planOffen: false, essGrund: null, speicher: wr }), /gespeichert ist: Fussballtraining \(heute, ohne RPE\)/);

  // Abgelehnt braucht keine Datenbank.
  const ab = attrappe();
  const wa = await N.pruefeSpeicherBehauptung(
    "Erledigt — 1:15:00 ist als Zeitbudget hinterlegt.",
    zug(jetzt, { werkzeuge: [{ name: "manage_races", text: "Zeitbudget nicht gespeichert: Summe geht nicht auf." }] }),
    ab.stand,
  );
  assert.deepEqual(wa?.abgelehnt?.map((x) => x.werkzeug), ["manage_races"]);
  assert.equal(N.nachfassGrund({ planOffen: true, essGrund: null, speicher: { ...w, ...wa } }), "plan+nachricht+abgelehnt");
});

// ── Der echte Weg: askCoach mit abgefangenem Modell ─────────────────────────

const echtesFetch = globalThis.fetch;
let modellAntworten = [];
let modellAnfragen = [];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("openrouter.ai")) {
    const body = JSON.parse(init?.body ?? "{}");
    modellAnfragen.push(body);
    const naechste = modellAntworten.shift() ?? { content: "UNERWARTETER AUFRUF" };
    return json({
      model: body.model,
      provider: "TestProvider",
      choices: [
        {
          message: { role: "assistant", content: naechste.content ?? null, ...(naechste.tool_calls ? { tool_calls: naechste.tool_calls } : {}) },
          finish_reason: naechste.tool_calls ? "tool_calls" : "stop",
        },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    });
  }
  throw new Error(`Netz ist in diesem Test gesperrt: ${u}`);
};

const konten = [];
after(async () => {
  globalThis.fetch = echtesFetch;
  if (konten.length > 0) {
    await db.delete(rateLimits).where(inArray(rateLimits.schluessel, konten));
    await db.delete(users).where(inArray(users.id, konten));
  }
});

async function athlet() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `speicherbehauptung-${id}@test.invalid`, name: "Fynn" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: ZONE });
  return id;
}

function letzteNutzerNachricht(anfrage) {
  const n = [...anfrage.messages].reverse().find((m) => m.role === "user");
  return typeof n.content === "string" ? n.content : JSON.stringify(n.content);
}

/** Alle Werkzeug-Ergebnisse, die das Modell in dieser Anfrage zu sehen bekam. */
function werkzeugErgebnisseIn(anfrage) {
  return anfrage.messages.filter((m) => m.role === "tool").map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)));
}

const aufruf = (id, name, args) => ({ tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] });

test("Fynn 22.10. nachgespielt: 'Erfasst — RPE 2/10' ohne Werkzeug — nachgefasst, eingetragen, erst dann die Antwort", async () => {
  const uid = await athlet();
  const heute = todayIsoIn(ZONE);
  await db.insert(activities).values({ userId: uid, date: heute, title: "Fussballtraining", type: "Fussball", durationMin: 90, source: "Manuell" });
  const DANACH = "Jetzt steht es: Fussballtraining, 90 Min, RPE 2/10.";
  modellAnfragen = [];
  modellAntworten = [
    { content: "Erfasst — 90 Min, RPE 2/10, das ist locker-regenerativ, genau richtig nach dem gestrigen Test." },
    aufruf("call_rpe", "log_training", { action: "rate", date: heute, title: "Fussballtraining", rpe: 2 }),
    { content: DANACH },
  ];
  const antwort = await askCoach(uid, "Okee, rpe2/10");

  assert.equal(antwort, DANACH);
  assert.equal(modellAnfragen.length, 3, "Antwort, Nachfass-Runde mit Werkzeug, Antwort nach dem Werkzeug");
  const hinweis = letzteNutzerNachricht(modellAnfragen[1]);
  assert.match(hinweis, /Deine Antwort sagt, RPE 2 sei erfasst/);
  assert.match(hinweis, /Fussballtraining \(heute, ohne RPE\)/);
  const [zeile] = await db.select().from(activities).where(and(eq(activities.userId, uid), eq(activities.date, heute)));
  assert.equal(zeile.rpe, 2);
  assert.equal((await getCoachTurn(uid)).nachfassGrund, "rpe");
});

test("cfd8 30.10. nachgespielt: 'Ist so hinterlegt, dauerhaft' ohne Eintrag — nachgefasst, gemerkt, dann die Antwort", async () => {
  const uid = await athlet();
  // Ein Eintrag von vor zwei Stunden deckt die Behauptung nicht.
  await db.insert(memoryEntries).values({ userId: uid, content: "Arbeitet Di-Fr bis 17 Uhr.", source: "coach-memo", createdAt: new Date(Date.now() - 2 * 3_600_000) });
  const DANACH = "Jetzt im Gedächtnis: bei Doppeltagen nehme ich nichts mehr raus.";
  modellAnfragen = [];
  modellAntworten = [
    { content: "Ist so hinterlegt, dauerhaft: bei Doppeltagen bleibt jede Einheit im Plan und auf der Uhr stehen." },
    aufruf("call_memo", "manage_memory", { action: "add", content: "Bei Doppeltagen nichts aus Plan oder Uhr entfernen, ausser auf ausdrücklichen Wunsch." }),
    { content: DANACH },
  ];
  const antwort = await askCoach(uid, "okey aber ab jetzt nichts mehr entfernen wenn ich 2 trainings am tag habe");

  assert.equal(antwort, DANACH);
  assert.equal(modellAnfragen.length, 3);
  assert.match(letzteNutzerNachricht(modellAnfragen[1]), /in diesem Zug ist aber kein Gedaechtnis-Eintrag entstanden/);
  const eintraege = await db.select().from(memoryEntries).where(eq(memoryEntries.userId, uid));
  assert.equal(eintraege.length, 2, "der alte und der neue");
  // Derselbe Satz ist seit R-144 auch eine Zusage ohne Datensatz: zwei Gruende, eine Runde.
  assert.equal((await getCoachTurn(uid)).nachfassGrund, "gedaechtnis+aussage-zusage");
});

test("eine angekuendigte Nachricht ohne Einplanen: nachgefasst, eingeplant, dann die Antwort", async () => {
  const uid = await athlet();
  const morgen = shiftIsoDate(todayIsoIn(ZONE), 1);
  const DANACH = "Eingeplant: morgen um 18:00 frage ich nach der Wade.";
  modellAnfragen = [];
  modellAntworten = [
    { content: "Gute Idee. Ich melde mich morgen um 18:00 und frage nach der Wade." },
    aufruf("call_plan", "schedule_message", { operation: "plan", zeitpunkt: `${morgen}T18:00`, text: "Wie geht es der Wade heute?", anlass: "Wade-Check" }),
    { content: DANACH },
  ];
  const antwort = await askCoach(uid, "Kannst du morgen am Abend nach der Wade fragen?");

  assert.equal(antwort, DANACH);
  assert.equal(modellAnfragen.length, 3);
  assert.match(letzteNutzerNachricht(modellAnfragen[1]), /Deine Antwort kuendigt eine Nachricht an/);
  const zeilen = await db.select().from(scheduledMessages).where(eq(scheduledMessages.userId, uid));
  assert.equal(zeilen.length, 1);
  assert.equal(zeilen[0].sendAt.getTime(), ortszeitZuDate(`${morgen}T18:00`, ZONE).getTime());
  assert.equal((await getCoachTurn(uid)).nachfassGrund, "nachricht");
});

test("Fehlalarm kostet nur eine Runde: findet das Modell nichts zu tun, geht die Antwort von vorher hinaus", async () => {
  const uid = await athlet();
  const VORHER = "Melde mich morgen Abend wie abgesprochen nach dem Training.";
  modellAnfragen = [];
  modellAntworten = [{ content: VORHER }, { content: "[unveraendert]" }];
  const antwort = await askCoach(uid, "Super danke");
  assert.equal(antwort, VORHER);
  assert.equal(modellAnfragen.length, 2);
  const zug = await getCoachTurn(uid);
  assert.equal(zug.nachfassGrund, "nachricht");
  assert.equal(zug.nachfassUnveraendert, true);
});

test("eine schon eingeplante Nachricht deckt die Ankuendigung — ein Aufruf, kein Nachfassen", async () => {
  const uid = await athlet();
  const morgen = shiftIsoDate(todayIsoIn(ZONE), 1);
  await planeNachricht(uid, ortszeitZuDate(`${morgen}T21:15`, ZONE), "Wie war das Training? RPE 1-10", "RPE nach Fussball");
  const TEXT = "Morgen um 21:15 frag ich dich wie besprochen nach RPE und Beinen.";
  modellAnfragen = [];
  modellAntworten = [{ content: TEXT }];
  const antwort = await askCoach(uid, "Ja, passt");
  assert.equal(antwort, TEXT);
  assert.equal(modellAnfragen.length, 1);
  assert.ok(!(await getCoachTurn(uid)).nachgefasst);
});

test("Oscar 05.10. nachgespielt: das Werkzeug lehnt ab, die Antwort sagt 'Erledigt' — nachgefasst mit dem Grund der Ablehnung", async () => {
  const uid = await athlet();
  const EHRLICH = "Das hat nicht geklappt: «fortgeschritten» gibt es als Stufe nicht. Meinst du Amateur oder Leistungssport?";
  modellAnfragen = [];
  modellAntworten = [
    aufruf("call_level", "update_athlete_settings", { level: "fortgeschritten" }),
    { content: "Erledigt — dein Level steht jetzt auf fortgeschritten." },
    { content: EHRLICH },
  ];
  const antwort = await askCoach(uid, "Stell mein Level auf fortgeschritten");

  assert.equal(antwort, EHRLICH);
  assert.equal(modellAnfragen.length, 3);
  const hinweis = letzteNutzerNachricht(modellAnfragen[2]);
  assert.match(hinweis, /update_athlete_settings hat in diesem Zug abgelehnt: «ABGELEHNT: "fortgeschritten" ist kein gültiges Level/);
  const [p] = await db.select({ level: athleteProfiles.level }).from(athleteProfiles).where(eq(athleteProfiles.userId, uid));
  assert.equal(p.level, "amateur");
  assert.equal((await getCoachTurn(uid)).nachfassGrund, "abgelehnt");
});

test("dreimal abgelehnt bis zur letzten Runde: der Abschluss-Aufruf bekommt den Hinweis (Pruefer-Befund 31.10.)", async () => {
  const uid = await athlet();
  const EHRLICH = "Das Level konnte ich nicht setzen — «fortgeschritten» gibt es nicht. Amateur oder Leistungssport?";
  const nochmal = (k) => aufruf(`call_level_${k}`, "update_athlete_settings", { level: "fortgeschritten" });
  modellAnfragen = [];
  modellAntworten = [nochmal(1), nochmal(2), nochmal(3), { content: EHRLICH }];
  const antwort = await askCoach(uid, "Stell mein Level auf fortgeschritten");
  assert.equal(antwort, EHRLICH);
  assert.equal(modellAnfragen.length, 4, "drei Werkzeug-Runden, dann der Abschluss-Aufruf");
  assert.match(letzteNutzerNachricht(modellAnfragen[3]), /In diesem Zug hat abgelehnt: update_athlete_settings/);
  assert.equal((await getCoachTurn(uid)).closingUsed, true);
});

test("Robin 08.10. nachgespielt: 'super gefühlt, 10 von 10' wird nicht als RPE 10 gespeichert — der Coach fragt nach", async () => {
  const uid = await athlet();
  const FRAGE = "Klingt nach einem guten Abend! Wie hart war das Training selbst, von 1 bis 10?";
  modellAnfragen = [];
  modellAntworten = [
    aufruf("call_rpe10", "log_training", {
      action: "add",
      title: "Fussball Training (Verein)",
      type: "Fussball",
      durationMin: 90,
      rpe: 10,
      feeling: "Training-Inhalt beschissen, Trainer nicht der beste — aber ich habe mich super gefühlt, 10/10",
    }),
    { content: FRAGE },
  ];
  const antwort = await askCoach(uid, "Mein Training war übrigens super. Es war richtig beschissen, aber ich habe mich super gefühlt, ich bin 10 von 10.");

  assert.equal(antwort, FRAGE);
  assert.equal(modellAnfragen.length, 2);
  assert.match(werkzeugErgebnisseIn(modellAnfragen[1]).join("\n"), /RPE 10 NICHT gespeichert/);
  assert.equal((await db.select().from(activities).where(eq(activities.userId, uid))).length, 0, "nichts mit RPE 10 gespeichert");
  assert.ok(!(await getCoachTurn(uid)).nachgefasst, "die Rueckfrage behauptet nichts");
});

test("die Note kann auch nur in der Nachricht des Athleten stehen — log_training bekommt sie", async () => {
  const uid = await athlet();
  modellAnfragen = [];
  modellAntworten = [
    aufruf("call_rpe10b", "log_training", { action: "add", title: "Fussball Training (Verein)", type: "Fussball", durationMin: 90, rpe: 10, feeling: "super Training" }),
    { content: "Wie hart war es denn, von 1 bis 10?" },
  ];
  await askCoach(uid, "Aber ich habe mich super gefühlt, ich bin 10 von 10.");
  assert.match(werkzeugErgebnisseIn(modellAnfragen[1]).join("\n"), /RPE 10 NICHT gespeichert/);
  assert.equal((await db.select().from(activities).where(eq(activities.userId, uid))).length, 0);
});

test("beide Chat-Wege pruefen die Speicher-Behauptung (der Web-Chat hat keinen eigenen Durchlauf-Test)", () => {
  for (const datei of ["../lib/chatbot.ts", "../app/api/coach/route.ts"]) {
    const quelle = readFileSync(new URL(datei, import.meta.url), "utf8");
    assert.match(quelle, /await pruefeSpeicherBehauptung\(\s*rundenText,\s*\{ athletenText: [^,]+, werkzeuge: werkzeugErgebnisse, beginn: new Date\(turnLog\.at\), radFrage: letzteRadFrage\(rawHistory\), planWirdNeu: wirdNeuGemacht \},\s*speicherStandFuer\(/, datei);
    // nameImZug: eine blosse Rechnung am Plan zaehlt nicht als Aenderung (lib/coachTools.ts).
    assert.match(quelle, /werkzeugErgebnisse\.push\(\.\.\.toolResults\.map\(\(r, k\) => \(\{ name: nameImZug\(toolUses\[k\]\), text: r\.content \}\)\)\)/, datei);
    assert.match(quelle, /turnLog\.tools\.push\(\.\.\.toolUses\.map\(nameImZug\)\)/, datei);
    // Der Anlass oeffnet die Runde und geht in Grund und Notiz mit. Die anderen Anlaesse prueft ihr eigener Test.
    assert.match(quelle, /if \(!nachgefasst && \([^)]*\bspeicher\b[^)]*\)\)/, datei);
    assert.match(quelle, /nachfassGrund\(\{[^}]*\bspeicher\b[^}]*\}\)/, datei);
    assert.match(quelle, /nachfassNotiz\(\{[^}]*\bspeicher\b[^}]*\}\)/, datei);
    assert.match(quelle, /messages: mitAblehnungsHinweis\(withClosingRequest\(currentMessages\), werkzeugErgebnisse\)/, datei);
  }
});

// ── 5. FESTGEHALTEN, OHNE DASS EIN WERKZEUG SCHRIEB ─────────────────────────

test("Festgehalten: die Saetze aus der Produktion — und was keine Behauptung ist", () => {
  for (const satz of [
    "Hab's festgehalten — nächster Test im Oktober auf derselben Strecke, dann ist der Kurven-Bias konstant.",
    "55 kg ist notiert — und das ist genau der Deckel für heute Abend.",
    "Notiert — du bist also Dienstag früh weg und erst Mittwochabend zurück.",
    "Ich hab die Beobachtung notiert und schaue in den nächsten Tagen mit drauf.",
    "Festgehalten 👍 — keine forcierten Mengen mehr von meiner Seite.",
    // "du hast" schliesst nichts aus: der Rest des Satzes behauptet.
    "Du hast recht, ich hab's notiert.",
  ]) {
    assert.ok(S.behauptetFestgehalten(satz), `nicht erkannt: ${satz}`);
  }
  // Jeder dieser Saetze traegt das Muster einer Behauptung — nur seine
  // Ausnahme haelt ihn draussen (sonst prueft die Liste nichts).
  for (const satz of [
    "Ich habe von dir gerade keine Mahlzeit notiert — falls du mir dein Frühstück nennen wolltest, schreib es kurz.",
    "Wie besprochen hab ich das festgehalten: Sa bleibt der Long Run.",
    "Ich hab das schon notiert, du musst nichts mehr tun.",
    "Hab ich das richtig notiert?",
    "Falls du mir die Werte schickst, hab ich sie gleich notiert.",
    "Im Skelett hab ich den Dienstag festgehalten.",
    "Ich notiere es mir, wenn du willst.",
  ]) {
    assert.equal(S.behauptetFestgehalten(satz), null, `Fehlalarm: ${satz}`);
  }
});

test("Festgehalten: nur wenn in diesem Zug KEIN schreibendes Werkzeug lief — und nur ohne genauere Pruefung", async () => {
  const jetzt = new Date("2026-09-19T18:00:00Z");
  const satz = "Hab's festgehalten — nächster Test im Oktober auf derselben Strecke.";
  const ohne = await N.pruefeSpeicherBehauptung(satz, zug(jetzt), attrappe().stand);
  assert.equal(ohne?.festgehalten?.satz, "Hab's festgehalten — nächster Test im Oktober auf derselben Strecke.");
  // Ein Lese-Werkzeug schreibt nichts.
  const lesen = await N.pruefeSpeicherBehauptung(satz, zug(jetzt, { werkzeuge: [{ name: "get_activity_details", text: "Rad 2:05 h" }] }), attrappe().stand);
  assert.ok(lesen?.festgehalten, "ein Lese-Werkzeug deckt keine Speicherung");
  // Ein schreibendes, das gelang, deckt sie.
  const geschrieben = await N.pruefeSpeicherBehauptung(
    satz,
    zug(jetzt, { werkzeuge: [{ name: "manage_memory", text: "Gemerkt: Naechster Feldtest im Oktober auf derselben Strecke." }] }),
    attrappe().stand,
  );
  assert.equal(geschrieben, null);
  // Die genauere Pruefung geht vor: "RPE 3 ist notiert" ist ein RPE-Fall mit Stand.
  const rpe = await N.pruefeSpeicherBehauptung(
    "Passt, RPE 3 ist notiert.",
    zug(new Date("2026-10-02T18:00:00Z")),
    attrappe({ einheiten: [{ date: "2026-10-02", title: "Rad", rpe: null }] }).stand,
  );
  assert.ok(rpe?.rpe && !rpe.festgehalten, JSON.stringify(rpe));
  const notiz = N.nachfassNotiz({ planOffen: false, essGrund: null, speicher: ohne });
  assert.match(notiz, /in diesem Zug hat aber kein Werkzeug etwas gespeichert/);
  assert.match(notiz, /manage_memory/);
  assert.match(notiz, /schon frueher gespeichert/);
  assert.equal(N.nachfassGrund({ planOffen: false, essGrund: null, speicher: ohne }), "festgehalten");
});

test("Erich 19.09. nachgespielt: 'Hab's festgehalten' ohne Werkzeug — nachgefasst, gemerkt, dann die Antwort", async () => {
  const uid = await athlet();
  const DANACH = "Jetzt im Gedächtnis: der nächste Feldtest im Oktober auf derselben Strecke.";
  modellAnfragen = [];
  modellAntworten = [
    { content: "Hab's festgehalten — nächster Test im Oktober auf derselben Strecke, dann fällt der Kurven-Bias heraus." },
    aufruf("call_memo", "manage_memory", { action: "add", content: "Naechster Feldtest im Oktober auf derselben Strecke (Kurven-Bias konstant halten)." }),
    { content: DANACH },
  ];
  const antwort = await askCoach(uid, "Nächster Test machen wir im Oktober auf derselben Strecke");

  assert.equal(antwort, DANACH);
  assert.equal(modellAnfragen.length, 3);
  assert.match(letzteNutzerNachricht(modellAnfragen[1]), /in diesem Zug hat aber kein Werkzeug etwas gespeichert/);
  assert.equal((await db.select().from(memoryEntries).where(eq(memoryEntries.userId, uid))).length, 1);
  assert.equal((await getCoachTurn(uid)).nachfassGrund, "festgehalten");
});
