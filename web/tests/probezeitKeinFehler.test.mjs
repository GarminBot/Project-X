// Wer sein Probeabo nicht verlaengert, loest keinen Fehler aus (27.10.2026).
//
// Fynn: "Das darf ja kein Fehler ausloesen wenn jemand sein Probeabo nicht
// verlaengert." Gemessen in Produktion (nur lesend, die Entscheidung des
// Planlaufs mit den echten Funktionen nachgestellt):
//
// 1. DER PLANLAUF vergibt je Durchgang EINEN Neuaufbau-Platz, die Reihe nach
//    dem aeltesten Versuch. Glens Probezeit war seit dem 20.10. abgelaufen,
//    sein Neuaufbau faellig. Erst regeneratePlanFromFullContext lehnte ab —
//    da war der Platz vergeben, der Versuch wurde nicht gestempelt, und Glen
//    stand beim naechsten Lauf wieder vorn. Jeder Lauf meldete fehler=1, und
//    dahinter warteten Christof (Ueberlastung), Alain und Noe.
// 2. DER MORGENGRUSS meldete die Absage als "fehler", der Morgenlauf zaehlte
//    sie mit. Oscar (Telegram, Morgengruss an, Probezeit abgelaufen) traf das
//    jeden Morgen.
// 3. DER WOCHEN-ESSPLAN stiess am Versandtag auch ohne Probezeit an; erst die
//    Erstellung lehnte ab, mit "fehler" in der Spur und einem neuen Versuch je
//    Tick. Das Angebot daneben fragte schon vorher.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
// Kein Aufruf nach aussen: faellt eine Sperre weg, scheitert der Modellaufruf
// sofort, statt Geld zu kosten oder eine Nachricht zu verschicken.
globalThis.fetch = async (u) => {
  throw new Error(`Netz im Test gesperrt: ${String(u).slice(0, 60)}`);
};

const { planLaufAktion } = await import("../lib/planFenster.ts");

const ohneKommentare = (s) =>
  s
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//"))
    .join("\n");
const ROUTE = ohneKommentare(readFileSync(new URL("../app/api/cron/plan-review/route.ts", import.meta.url), "utf8"));

/**
 * Die Platzvergabe eines Laufs, wie die Route sie macht: gefragt wird nur bei
 * freiem Platz, gezaehlt wird ein Versuch nur bei "neuaufbau" (die Route
 * erhoeht neuaufbauVersuche genau dort, tests/planReviewZaehler). Am 27.10. gab
 * es einen Platz je Lauf, seit dem 31.10. zwei.
 */
function vergebePlaetze(reihe, { mitAbsage = true, plaetze = 1 } = {}) {
  let versuche = 0;
  const neu = [];
  for (const k of reihe) {
    const erlaubt = k.faellig && versuche < plaetze ? (mitAbsage ? k.erlaubt : true) : true;
    const aktion = planLaufAktion({
      wochenplanungFaellig: false,
      neuaufbauFaellig: k.faellig,
      neuaufbauErlaubt: erlaubt,
      bereitsNeuAufgebaut: versuche,
      maxProLauf: plaetze,
    });
    if (aktion === "neuaufbau") {
      versuche++;
      neu.push(k.name);
    }
  }
  return neu;
}

test("Planlauf: eine Absage belegt den Neuaufbau-Platz nicht", async (t) => {
  await t.test("alle acht Kombinationen", () => {
    for (const faellig of [true, false]) {
      for (const erlaubt of [true, false]) {
        for (const schon of [0, 1]) {
          const soll = faellig && erlaubt && schon < 1 ? "neuaufbau" : "netz";
          const ist = planLaufAktion({ wochenplanungFaellig: false, neuaufbauFaellig: faellig, neuaufbauErlaubt: erlaubt, bereitsNeuAufgebaut: schon, maxProLauf: 1 });
          assert.equal(ist, soll, `faellig=${faellig} erlaubt=${erlaubt} schon=${schon}`);
        }
      }
    }
  });

  await t.test("die Reihe vom 27.10.: Christof bekommt den Platz, nicht Glen", () => {
    // Reihenfolge und Faelligkeit wie in Produktion nachgestellt (aeltester
    // Versuch zuerst). Glen, Oscar und das Zweitkonto: Probezeit abgelaufen.
    const reihe = [
      { name: "Glen", faellig: true, erlaubt: false },
      { name: "Oscar", faellig: true, erlaubt: false },
      { name: "Christof", faellig: true, erlaubt: true },
      { name: "Fynn-2", faellig: true, erlaubt: false },
      { name: "Fynn", faellig: false, erlaubt: true },
      { name: "Robin", faellig: false, erlaubt: true },
      { name: "Sabrina", faellig: false, erlaubt: true },
      { name: "Alain", faellig: true, erlaubt: true },
      { name: "Noe", faellig: true, erlaubt: true },
      { name: "Erich", faellig: false, erlaubt: true },
    ];
    assert.deepEqual(vergebePlaetze(reihe), ["Christof"]);
    // So war es vorher: die Absage kam erst im Neuaufbau, der Platz war weg.
    assert.deepEqual(vergebePlaetze(reihe, { mitAbsage: false }), ["Glen"]);
    // Mit zwei Plaetzen je Lauf (seit dem 31.10.) dieselbe Eigenschaft.
    assert.deepEqual(vergebePlaetze(reihe, { plaetze: 2 }), ["Christof", "Alain"]);
    assert.deepEqual(vergebePlaetze(reihe, { plaetze: 2, mitAbsage: false }), ["Glen", "Oscar"]);
  });

  await t.test("stehen nur abgelaufene Konten an, gibt es keinen Neuaufbau und keinen Fehler", () => {
    assert.deepEqual(vergebePlaetze([{ name: "Glen", faellig: true, erlaubt: false }]), []);
  });
});

test("Planlauf: die Verdrahtung in der Route", async (t) => {
  await t.test("gefragt wird VOR der Platzvergabe, und nur bei freiem Platz", () => {
    assert.match(ROUTE, /need\.needed && neuaufbauVersuche < MAX_REGENERATIONS_PER_RUN \? await darfProaktiv\(userId, "plan"\) : null/);
    const frage = ROUTE.indexOf('await darfProaktiv(userId, "plan")');
    const entscheid = ROUTE.indexOf("planLaufAktion({");
    assert.ok(frage > 0 && entscheid > 0 && frage < entscheid, "die Absage wird erst nach der Platzvergabe gelesen");
  });

  await t.test("die Antwort geht in die Entscheidung", () => {
    assert.match(ROUTE, /neuaufbauErlaubt: darfNeu\?\.erlaubt \?\? true/);
  });

  await t.test("eine Absage aus dem Neuaufbau selbst zaehlt als uebersprungen, nicht als Fehler", () => {
    const i = ROUTE.indexOf('"ausgesetzt" in result && result.ausgesetzt');
    assert.ok(i > 0, "der Zweig fuer die Absage fehlt");
    const zweig = ROUTE.slice(i, ROUTE.indexOf("} else {", i));
    assert.match(zweig, /skipped\.push/);
    assert.doesNotMatch(zweig, /errors\.push/);
  });

  await t.test("eine Absage bei der Wochenplanung zaehlt als uebersprungen, nicht als Fehler", () => {
    // Seit dem 12.11.2026: die Wochenplanung fragt in wochenplanungAnstossen
    // (lib/wochenplanung.ts) VOR der Beanspruchung; hier kommt nur die Antwort an.
    const i = ROUTE.indexOf('if (aktion === "wochenplanung")');
    assert.ok(i > 0, "der Zweig der Wochenplanung fehlt");
    const zweig = ROUTE.slice(i, ROUTE.indexOf('if (aktion === "neuaufbau")', i));
    assert.ok(zweig.includes('a.anstoss === "ausgesetzt") skipped.push('), "die Absage wird nicht unter uebersprungen vermerkt");
    assert.ok(!zweig.includes("errors.push") && !zweig.includes("gescheitert++"), "die Absage zaehlt als Fehler");
  });

  await t.test("eine Absage im Vorlauf landet unter uebersprungen", () => {
    const i = ROUTE.indexOf("if (darfNeu && !darfNeu.erlaubt)");
    assert.ok(i > 0, "die Absage im Vorlauf wird nicht vermerkt");
    assert.match(ROUTE.slice(i, i + 300), /skipped\.push\(`\$\{userId\}: \$\{need\.reason\} — Neuaufbau ausgesetzt/);
  });
});

test("Morgengruss: die Absage heisst ausgesetzt", async (t) => {
  const { briefingStatusAus } = await import("../lib/proactive.ts");
  const { briefingLage } = await import("../lib/briefingLage.ts");

  await t.test("der Status kommt aus dem Ergebnis", () => {
    assert.equal(briefingStatusAus({ ok: false, error: "Probezeit abgelaufen — briefing ausgesetzt.", ausgesetzt: true }), "ausgesetzt");
    assert.equal(briefingStatusAus({ ok: false, error: "Modellaufruf fehlgeschlagen" }), "fehler");
    assert.equal(briefingStatusAus({ ok: true, sent: true }), "gesendet");
    assert.equal(briefingStatusAus({ ok: true, sent: false }), "schon-gesendet");
  });

  await t.test("der proaktive Lauf nimmt den Status aus genau dieser Funktion", () => {
    const proaktiv = ohneKommentare(readFileSync(new URL("../lib/proactive.ts", import.meta.url), "utf8"));
    assert.match(proaktiv, /out\.briefing = briefingStatusAus\(result\);/);
    assert.doesNotMatch(proaktiv, /out\.briefing = result\.ok \?/, "daneben eine zweite Zuordnung, die ausgesetzt nicht kennt");
  });

  await t.test("der Morgenlauf zaehlt nur fehler", () => {
    const route = ohneKommentare(readFileSync(new URL("../app/api/cron/morning-briefing/route.ts", import.meta.url), "utf8"));
    assert.match(route, /if \(r\.briefing === "fehler" && /);
    assert.doesNotMatch(route, /r\.briefing === "ausgesetzt"[^\n]*errors/);
  });

  await t.test("auf /admin ein Zustand, kein Fehler", () => {
    const lauf = { at: new Date().toISOString(), synced: false, briefing: "ausgesetzt", briefingGrund: "Probezeit abgelaufen — briefing ausgesetzt.", alarm: "wartet", ernaehrung: "nicht-faellig" };
    const l = briefingLage({ aktiv: true, datum: null, reserviertSeit: null, lauf }, "2026-10-27");
    assert.match(l.text, /^ausgesetzt — Probezeit abgelaufen/);
    assert.equal(l.ton, undefined);
  });
});

test("echte Funktionen, lokale Datenbank: Probezeit abgelaufen", { skip: LOKAL ? false : "nur gegen eine lokale Datenbank" }, async (t) => {
  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles, coachMessages } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { probezeitCacheLeeren } = await import("../lib/probezeit.ts");
  const { regeneratePlanFromFullContext } = await import("../lib/plan.ts");
  const { sendMorningBriefing } = await import("../lib/briefing.ts");
  const { pruefeEssplaene } = await import("../lib/essplanRunde.ts");
  const { getAthleteProfile } = await import("../lib/repo.ts");
  const { todayIsoIn } = await import("../lib/time.ts");

  const vorTagen = (n) => new Date(Date.now() - n * 86_400_000);
  const angelegt = [];
  async function konto(setupVorTagen, extra = {}) {
    const [u] = await db.insert(users).values({ email: `probe-kf-${randomUUID()}@test.local`, name: "Probe" }).returning({ id: users.id });
    await db.insert(athleteProfiles).values({
      userId: u.id,
      sport: "laufsport",
      level: "amateur",
      coachIntroCompleted: true,
      timezone: "Europe/Zurich",
      setupCompletedAt: vorTagen(setupVorTagen),
      ...extra,
    });
    angelegt.push(u.id);
    return u.id;
  }
  after(async () => {
    for (const id of angelegt) await db.delete(users).where(eq(users.id, id));
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  });

  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();
  const abgelaufen = await konto(60, { essplanVersandtag: "Mo" });
  const laeuft = await konto(5, { essplanVersandtag: "Mo" });

  await t.test("der Neuaufbau meldet ausgesetzt und stempelt keinen Versuch", async () => {
    const r = await regeneratePlanFromFullContext(abgelaufen, "Test Probezeit");
    assert.equal(r.ok, false);
    assert.equal(r.ausgesetzt, true, JSON.stringify(r));
    assert.match(r.error, /Probezeit abgelaufen — plan ausgesetzt/);
    assert.equal((await getAthleteProfile(abgelaufen)).planLastAttemptAt, null);
  });

  await t.test("der Morgengruss meldet ausgesetzt — mit erreichbarem Konto", async () => {
    // Im Web aktiv: sonst endete der Versand schon an "kein Kanal", vor der Probezeit.
    await db.insert(coachMessages).values({ userId: abgelaufen, role: "user", content: "Guten Morgen" });
    const r = await sendMorningBriefing(abgelaufen, todayIsoIn("Europe/Zurich"));
    assert.equal(r.ok, false);
    assert.equal(r.ausgesetzt, true, JSON.stringify(r));
    assert.match(r.error, /Probezeit abgelaufen — briefing ausgesetzt/);
  });

  await t.test("der Wochen-Essplan stoesst ohne Probezeit gar nicht erst an", async () => {
    const angestossen = [];
    const anstossen = async (userId) => {
      angestossen.push(userId);
      return { ok: true };
    };
    const kandidat = (userId, setupVorTagen) => ({ userId, versandtag: "Mo", timezone: "Europe/Zurich", coachIntroCompleted: true, setupCompletedAt: vorTagen(setupVorTagen), spur: null });
    // Montag, 02.11.2026, 09:30 in Zuerich.
    const r = await pruefeEssplaene({ jetzt: new Date("2026-11-02T08:30:00Z"), anstossen, kandidaten: [kandidat(abgelaufen, 60), kandidat(laeuft, 5)] });
    assert.deepEqual(angestossen, [laeuft], "nur das Konto in der Probezeit");
    assert.deepEqual(r.fehler, []);
  });
});
