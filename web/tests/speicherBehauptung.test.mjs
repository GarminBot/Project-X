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
  ]) {
    assert.deepEqual(S.angekuendigteNachrichten(t, jetzt, ZONE), [], t);
  }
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
  // "gestern" grenzt den Tag ein.
  assert.deepEqual(S.behauptetesRpe("Das Vereinstraining von gestern ist erfasst und mit RPE 5 bewertet.", jetzt, ZONE)[0].tage, ["2026-10-01"]);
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
  assert.equal((await getCoachTurn(uid)).nachfassGrund, "gedaechtnis");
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
    assert.match(quelle, /await pruefeSpeicherBehauptung\(\s*rundenText,\s*\{ athletenText: [^,]+, werkzeuge: werkzeugErgebnisse, beginn: new Date\(turnLog\.at\) \},\s*speicherStandFuer\(/, datei);
    assert.match(quelle, /werkzeugErgebnisse\.push\(\.\.\.toolResults\.map\(\(r, k\) => \(\{ name: toolUses\[k\]\.name, text: r\.content \}\)\)\)/, datei);
    assert.match(quelle, /\(planOffen \|\| essOffen \|\| skelett \|\| speicher\)/, datei);
    assert.match(quelle, /nachfassGrund\(\{ planOffen, essGrund, skelett, speicher \}\)/, datei);
    assert.match(quelle, /nachfassNotiz\(\{ planOffen, essGrund, skelett, speicher \}\)/, datei);
  }
});
