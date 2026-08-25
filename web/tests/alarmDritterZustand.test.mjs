// Die Alarm-Bedingung setzte eine Welt mit genau ZWEI Ausgaengen voraus.
//
// `gescheitert < checked` heisst "nicht alle sind gescheitert, also lebt noch
// etwas". Das stimmt nur, solange jeder Athlet entweder einen Fehler beitraegt
// oder erfolgreich war — was gilt, wenn die Schleife im selben Prozess laeuft.
//
// Sobald die Arbeit an eigene Invocations geht, gibt es einen dritten Ausgang:
// angestossen, nie geantwortet. Der ist WEDER gescheitert (wir wissen es
// nicht) NOCH erfolgreich. Ein einziger solcher Athlet haette die alte
// Bedingung wahr gemacht und den Alarm fuer den ganzen Lauf abgeschaltet —
// ausgerechnet dann, wenn gar nichts mehr arbeitet.
//
// Beobachtet wird ueber console.warn: ohne Admin-Konto mit Telegram kehrt
// sendeOpsAlarm mit genau dieser Warnung zurueck (lib/opsAlarm.ts:31). Damit
// ist die ENTSCHEIDUNG pruefbar, ohne Netz und ohne Admin-Konto.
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
  throw new Error("Dieser Test liest Admin-Konten — nur gegen eine lokale Datenbank.");
}

const { meldeLaufLage } = await import("../lib/opsAlarm.ts");

/** Wurde ein Alarm ausgeloest? Erkennbar an der Warnung von sendeOpsAlarm. */
async function alarmiert(checked, erfolgreich, errors = ["Beispielfehler"]) {
  const echt = console.warn;
  let gesehen = false;
  console.warn = (...a) => {
    if (String(a[0]).includes("Ops-Alarm")) gesehen = true;
  };
  try {
    await meldeLaufLage("activity-check", checked, erfolgreich, errors);
  } finally {
    console.warn = echt;
  }
  return gesehen;
}

test("der Kernfall: kein einziger Athlet hat funktioniert", async (t) => {
  await t.test("4 angesehen, 0 erfolgreich -> Alarm", async () => {
    assert.equal(await alarmiert(4, 0), true);
  });

  await t.test("gemischt aus abgelehnt und unbeantwortet -> trotzdem Alarm", async () => {
    // Genau der Fall, den die alte Bedingung verschluckt haette: 2 mit Fehler,
    // 2 ohne Antwort. Alt: gescheitert(2) < checked(4) -> STUMM.
    assert.equal(await alarmiert(4, 0, ["a", "b"]), true);
  });
});

test("ein einziger Erfolg macht den Alarm stumm — richtig so", async (t) => {
  await t.test("4 angesehen, 1 erfolgreich -> kein Alarm", async () => {
    // Ein abgelaufenes Token bei drei Athleten ist kein Totalausfall.
    assert.equal(await alarmiert(4, 1), false);
  });

  await t.test("alle erfolgreich -> kein Alarm", async () => {
    assert.equal(await alarmiert(4, 4, []), false);
  });
});

test("die Untergrenze bleibt", async (t) => {
  // MIN_FUER_TOTALAUSFALL = 2: bei einem einzigen Athleten waere "alle
  // gescheitert" dasselbe wie "einer gescheitert", und ein abgelaufenes
  // Strava-Token wuerde taeglich melden.
  await t.test("1 angesehen, 0 erfolgreich -> kein Alarm", async () => {
    assert.equal(await alarmiert(1, 0), false);
  });
  await t.test("0 angesehen -> kein Alarm", async () => {
    assert.equal(await alarmiert(0, 0), false);
  });
});

test("alle vier Routen geben den Erfolg weiter, nicht den Fehlschlag", async (t) => {
  for (const r of ["morning-briefing", "nutrition-check", "plan-review"]) {
    await t.test(`${r} — sequenziell, also checked minus gescheitert`, () => {
      const s = readFileSync(new URL(`../app/api/cron/${r}/route.ts`, import.meta.url), "utf8");
      // Diese drei kennen nur zwei Ausgaenge: checked - gescheitert ist dort
      // exakt die Zahl der Athleten, die ohne Fehler durchgelaufen sind.
      assert.match(s, new RegExp(`meldeLaufLage\\("${r}", checked, checked - gescheitert, errors\\)`));
    });
  }

  // Die Fehlerliste ist dort zusammengesetzt: errors PLUS die Gruende der
  // unbeantworteten Bahnen. Der Alarm feuert nur bei erfolgreich === 0, und
  // genau dann ist "keine Antwort von <URL>" die einzige brauchbare Angabe —
  // errors ist in dem Fall leer. Siehe tests/offeneBahn.test.mjs.
  await t.test("activity-check — eigener Zaehler, weil es dort drei Ausgaenge gibt", () => {
    // Als EINZIGE Route verteilt sie an eigene Invocations. Dazwischen liegt
    // "angestossen, keine Antwort" — weder erfolgreich noch gescheitert.
    // checked - gescheitert waere dort schlicht falsch.
    const s = readFileSync(new URL("../app/api/cron/activity-check/route.ts", import.meta.url), "utf8");
    assert.match(s, /meldeLaufLage\("activity-check", checked, erfolgreich, \[/);
    assert.match(s, /checked = ergebnisse\.length \+ offen;/);
  });
});

test("der Watchdog sieht den neuen Ausfall — Tick lebt, Athleten nicht", async (t) => {
  const s = readFileSync(new URL("../app/api/cron/watchdog/route.ts", import.meta.url), "utf8");

  await t.test("es gibt einen eigenen Zweig dafuer", () => {
    // Der bestehende verlangt taktTot UND zweiterBeleg. Laeuft der Tick, kann
    // er den Fall prinzipiell nicht sehen.
    assert.match(s, /const athletenTot = !taktTot && athletAlterMin !== null && athletAlterMin > TAKT_GRENZE_MIN;/);
    assert.match(s, /} else if \(athletenTot\) \{/);
  });

  await t.test("mit eigener Alarm-Art, damit die Tagesentdopplung nicht kollidiert", () => {
    // lib/opsAlarm.ts entdoppelt ueber `${art}-${tag}` — dieselbe Art waere
    // eine geteilte Reservierung fuer zwei verschiedene Ausfaelle.
    assert.match(s, /"athleten-nicht-bearbeitet"/);
  });

  await t.test("die Fehlalarm-Bremse bleibt erhalten", () => {
    // athletAlterMin === null heisst "noch nie bearbeitet" (frische Tabelle,
    // erster Deploy). Genau daraus entstand am 19.08. der erste falsche
    // ops-Alarm — der neue Zweig verlangt deshalb einen echten Wert.
    assert.match(s, /athletAlterMin !== null/);
  });

  await t.test("der bestehende Zweig hat Vorrang", () => {
    // Ist der Takt tot, ist DAS die Ursache. Zwei Meldungen fuer eine Ursache
    // sind schlimmer als eine.
    const iTakt = s.indexOf("if (taktTot && zweiterBeleg) {");
    const iNeu = s.indexOf("} else if (athletenTot) {");
    assert.ok(iTakt > 0 && iNeu > iTakt, "der neue Zweig steht nicht hinter dem bestehenden");
  });

  await t.test("Urteil und Antwort kennen ihn", () => {
    // Sonst stuende auf /api/cron/watchdog "ok", waehrend gerade alarmiert wird.
    assert.match(s, /athletenTot \? "alarm" : "ok"/);
    assert.match(s, /athletenTot \? "athleten-nicht-bearbeitet" : "ok"/);
  });

  await t.test("die Meldung sagt, wo NICHT zu suchen ist", () => {
    // Der teure Teil einer Störungssuche ist die falsche Richtung. Hier ist
    // belegt, dass der Takt funktioniert — das gehoert in die Nachricht.
    assert.match(s, /der Takt ist NICHT das Problem/);
  });
});
