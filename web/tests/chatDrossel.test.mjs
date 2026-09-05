// Die Modell-Routen haben eine Frequenzgrenze und eine Textlaengengrenze.
//
// Der Befund (05.09.2026): Web-Chat, Sprachnachricht, Essensfoto und der
// Messenger-Chat hatten keinerlei Frequenzgrenze — die einzige Bremse war die
// Notbremse bei 50 $ im Monat (lib/budget.ts). Bis dahin konnte ein Konto so
// viele Anfragen pro Minute schicken, wie es wollte, jede mit einem Text
// beliebiger Laenge. Anhaenge waren gedeckelt (3 x 4 MB), der Text nicht.
//
// Was hier gesichert wird: die Regel selbst (gegen die echte Datenbank), dass
// alle vier Pfade sie verdrahtet haben, und — der wichtigste Teil — dass sie
// VOR dem Speichern und VOR jedem Modellaufruf steht. Eine Drossel hinter dem
// Speichern liesse einen Flood die Datenbank fuellen; eine hinter der
// PDF-Auswertung liesse ihn Modellaufrufe kosten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test schreibt in rate_limits — nur gegen eine lokale Datenbank.");
}

const { pruefeUndZaehle, limitZuruecksetzen, CHAT_REGEL, MEAL_REGEL, MAX_NACHRICHT_ZEICHEN, sperrText } = await import(
  "../lib/rateLimit.ts"
);
// Zeilenkommentare weg, bevor gemessen wird — sonst trifft die Suche nach
// "req.json()" den Kommentar ueber der Drossel statt den Aufruf darunter.
const quelle = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\/\/.*$/gm, "");

test("30 Nachrichten in 10 Minuten gehen durch, die 31. nicht — und die Sperre haelt", async () => {
  const id = `test-drossel-${randomUUID()}`;
  await limitZuruecksetzen("chat", id);
  try {
    for (let i = 1; i <= CHAT_REGEL.maxVersuche; i++) {
      const s = await pruefeUndZaehle("chat", id, CHAT_REGEL);
      assert.equal(s.erlaubt, true, `Nachricht ${i} muss durchgehen`);
    }
    const gesperrt = await pruefeUndZaehle("chat", id, CHAT_REGEL);
    assert.equal(gesperrt.erlaubt, false);
    assert.ok(gesperrt.sperreSekunden > 0 && gesperrt.sperreSekunden <= CHAT_REGEL.sperreMinuten * 60);
    const weiter = await pruefeUndZaehle("chat", id, CHAT_REGEL);
    assert.equal(weiter.erlaubt, false, "ein weiterer Versuch waehrend der Sperre bleibt zu");
    await limitZuruecksetzen("chat", id);
    assert.equal((await pruefeUndZaehle("chat", id, CHAT_REGEL)).erlaubt, true);
  } finally {
    await limitZuruecksetzen("chat", id);
  }
});

test("die Regeln treffen niemanden, der tippt — gemessen sind 8.4 Nachrichten am TAG", () => {
  assert.ok(CHAT_REGEL.maxVersuche >= 20 && CHAT_REGEL.fensterMinuten <= 15);
  assert.ok(MEAL_REGEL.maxVersuche >= 10);
  assert.ok(CHAT_REGEL.sperreMinuten <= 30, "eine laengere Sperre traefe einen echten Athleten nach einem Tippfehler");
  assert.ok(MAX_NACHRICHT_ZEICHEN >= 4096, "Telegrams eigenes Limit sind 4096 Zeichen — darunter waere der Messenger-Chat kaputt");
  assert.ok(MAX_NACHRICHT_ZEICHEN <= 20_000);
});

test("sperrText nennt Minuten, nie null", () => {
  assert.match(sperrText(1), /In 1 Min/);
  assert.match(sperrText(0), /In 1 Min/);
  assert.match(sperrText(600), /In 10 Min/);
  assert.match(sperrText(601), /In 11 Min/);
});

test("Web und Messenger teilen sich EINEN Zaehler je Athlet", () => {
  assert.match(quelle("app/api/coach/route.ts"), /pruefeUndZaehle\("chat", user\.sub, CHAT_REGEL\)/);
  assert.match(quelle("lib/chatbot.ts"), /pruefeUndZaehle\("chat", userId, CHAT_REGEL\)/);
});

test("Waechter Web-Chat: Drossel und Laenge stehen VOR dem Speichern, VOR den Anhaengen, VOR dem Kontext", () => {
  const src = quelle("app/api/coach/route.ts");
  const drossel = src.indexOf('pruefeUndZaehle("chat"');
  const laenge = src.indexOf("MAX_NACHRICHT_ZEICHEN)");
  assert.ok(drossel > 0 && laenge > 0);
  const vor = (s, was) => {
    const i = src.indexOf(s);
    assert.ok(i > 0, `${s} nicht gefunden`);
    assert.ok(drossel < i && laenge < i, `Drossel/Laenge muessen VOR ${was} stehen`);
  };
  vor('addCoachMessage(user.sub, "user"', "dem Speichern der Nachricht (sonst fuellt ein Flood die Datenbank)");
  vor('"application/pdf"', "jeder Anhang-Verarbeitung (die PDF-Auswertung ist ein Modellaufruf)");
  vor("getAthleteProfile(user.sub)", "dem Kontext-Aufbau (elf Datenbankabfragen)");
  vor("darfChatten(user.sub)", "der Budgetpruefung");
  assert.ok(src.indexOf("requireUser()") < drossel, "aber NACH der Anmeldung — ein Fremder darf den Zaehler nicht fuellen");
});

test("Waechter Messenger: Drossel nach der Schnellantwort (kostet nichts), vor Speichern und Modell", () => {
  const src = quelle("lib/chatbot.ts");
  const drossel = src.indexOf('pruefeUndZaehle("chat"');
  assert.ok(drossel > 0);
  assert.ok(src.lastIndexOf("beantworteOhneModell(") < drossel, "die Schnellantwort (RPE-Zahl, danke, /plan) bleibt ungezaehlt");
  assert.ok(drossel < src.indexOf("darfChatten(userId)"));
  assert.ok(drossel < src.indexOf("getActivities(userId, LAST_ZEILEN)"), "vor dem Kontext-Aufbau");
  assert.ok(src.indexOf('addCoachMessage(userId, "user"', drossel) > 0, "das Speichern im Modellpfad liegt dahinter");
  assert.ok(src.indexOf("MAX_NACHRICHT_ZEICHEN") > 0 && src.indexOf("MAX_NACHRICHT_ZEICHEN") < drossel);
});

test("Waechter: Sprachnachricht und Essensfoto haben eigene Zaehler, vor der Arbeit", () => {
  const sprache = quelle("app/api/coach/sprachnachricht/route.ts");
  assert.match(sprache, /pruefeUndZaehle\("transkription", user\.sub, CHAT_REGEL\)/);
  assert.ok(sprache.indexOf('pruefeUndZaehle("transkription"') < sprache.indexOf("req.formData()"), "vor dem Einlesen der Aufnahme");
  const meal = quelle("app/api/meal/route.ts");
  assert.match(meal, /pruefeUndZaehle\("meal", user\.sub, MEAL_REGEL\)/);
  assert.ok(meal.indexOf('pruefeUndZaehle("meal"') < meal.indexOf("req.json()"), "vor dem Einlesen des Bildes");
  assert.ok(meal.indexOf('pruefeUndZaehle("meal"') < meal.indexOf("analyzeMealPhoto("));
});
