// Die zwei Mails zum Ende des freien Zugangs.
//
// Zwei Teile: die Faelligkeits-Regel rein (ohne Datenbank, ohne Netz) und der
// Versandweg gegen die ECHTE lokale Datenbank mit abgefangenem Resend.
//
// Der wichtigste Test ist der letzte Block: WER am 08.09.2026 in Produktion
// eine Mail bekommen haette. Ein Fehlversand ist nicht zurueckholbar, und die
// vier Bestandskonten sind echte Menschen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

process.env.COACH_PROBEZEIT_AKTIV = "1";
process.env.APP_URL = "https://sniixx.com";

// DATABASE_URL VOR dem ersten Import, der lib/repo → db/index zieht. Wird sie
// erst weiter unten gesetzt, baut der Pool seine Verbindung ohne sie auf und
// verlangt SSL gegen localhost ("The server does not support SSL connections").
// Genau daran ist die erste Fassung dieses Tests gescheitert.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const lokal = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

const {
  faelligeProbezeitMail,
  probezeitWarnungMail,
  probezeitEndeMail,
  MAIL_FRUEHESTENS_STUNDE,
  MAIL_SPAETESTENS_STUNDE,
  ENDE_MAIL_MAX_TAGE,
} = await import("../lib/probezeitMail.ts");
const { probezeitLage, SYNC_NACHLAUF_TAGE } = await import("../lib/probezeit.ts");
const { PREISE } = await import("../lib/abo.ts");

// Ohne `registriert` zaehlt die Einrichtung: "2026-09-01" ist ein Bestandskonto
// mit 30 Tagen (Stichtag 05.11.2026).
const lageFuer = (p) =>
  probezeitLage({
    setupCompletedAt: p.setup ?? null,
    registriertAm: p.registriert ?? null,
    timezone: "Europe/Zurich",
    freiBis: p.freiBis ?? null,
    freiDauerhaft: p.freiDauerhaft ?? false,
    abo: p.abo ?? null,
    heute: p.heute,
    // Das Abo liest probezeitLage zur Uhrzeit `jetzt`. Ohne sie nahm der Test
    // die echte Uhr, und ab dem 02.11.2026 galt das Abo „bis 01.11.“ als
    // abgelaufen („aktives Abo und offene Einrichtung“ wurde rot).
    jetzt: p.heute ? new Date(`${p.heute}T10:00:00Z`) : undefined,
  });

// ── Die Regel ───────────────────────────────────────────────────────────────

test("Vorwarnung: genau ab Tag 23, mit der richtigen Restzahl", () => {
  // Setup am 01.09. → Tag 1 = 01.09., Tag 23 = 23.09., Ende = 30.09.
  const vorher = faelligeProbezeitMail({ lage: lageFuer({ setup: "2026-09-01", heute: "2026-09-22" }), heute: "2026-09-22", stunde: 10 });
  assert.equal(vorher, null, "an Tag 22 darf noch nichts raus");

  const f = faelligeProbezeitMail({ lage: lageFuer({ setup: "2026-09-01", heute: "2026-09-23" }), heute: "2026-09-23", stunde: 10 });
  assert.ok(f, "an Tag 23 fehlt die Vorwarnung");
  assert.equal(f.art, "warnung");
  assert.equal(f.quelle, "probezeit");
  assert.equal(f.letzterTag, "2026-09-30");
  assert.equal(f.verbleibend, 7);
});

test("neue Konten (14 Tage): Vorwarnung ab Tag 11 mit 'noch 3 Tage', Schluss-Mail mit ihrer Laenge", () => {
  // Registriert und eingerichtet am 10.11. → Tag 11 = 20.11., Ende = 23.11.
  const neu = { setup: "2026-11-10T08:00:00Z", registriert: "2026-11-10T07:30:00Z" };
  assert.equal(faelligeProbezeitMail({ lage: lageFuer({ ...neu, heute: "2026-11-19" }), heute: "2026-11-19", stunde: 10 }), null, "an Tag 10 noch nichts");
  const f = faelligeProbezeitMail({ lage: lageFuer({ ...neu, heute: "2026-11-20" }), heute: "2026-11-20", stunde: 10 });
  assert.equal(f?.art, "warnung");
  assert.equal(f?.letzterTag, "2026-11-23");
  assert.equal(f?.verbleibend, 3);
  const ende = faelligeProbezeitMail({ lage: lageFuer({ ...neu, heute: "2026-11-24" }), heute: "2026-11-24", stunde: 10 });
  assert.equal(ende?.art, "ende");
  assert.equal(ende?.tage, 14);
  assert.match(probezeitEndeMail({ name: "Lea", letzterTag: ende.letzterTag, quelle: ende.quelle, tage: ende.tage }).text, /Deine 14 Tage sind vorbei/);
  // Der Bestand (eingerichtet am 01.09.) bekommt seine 30 genannt.
  const alt = faelligeProbezeitMail({ lage: lageFuer({ setup: "2026-09-01", heute: "2026-10-01" }), heute: "2026-10-01", stunde: 9 });
  assert.equal(alt?.tage, 30);
});

test("Schluss-Mail: am ersten Tag danach, und nach drei Tagen nicht mehr", () => {
  // Ende 30.09. → 01.10. ist seit=1.
  const ersterTag = faelligeProbezeitMail({ lage: lageFuer({ setup: "2026-09-01", heute: "2026-10-01" }), heute: "2026-10-01", stunde: 9 });
  assert.ok(ersterTag, "am ersten Tag nach dem Ende fehlt die Mail");
  assert.equal(ersterTag.art, "ende");
  assert.equal(ersterTag.letzterTag, "2026-09-30");

  const grenze = faelligeProbezeitMail({ lage: lageFuer({ setup: "2026-09-01", heute: "2026-10-03" }), heute: "2026-10-03", stunde: 9 });
  assert.ok(grenze, `bis ${ENDE_MAIL_MAX_TAGE} Tage danach soll sie noch gehen`);

  const zuSpaet = faelligeProbezeitMail({ lage: lageFuer({ setup: "2026-09-01", heute: "2026-10-04" }), heute: "2026-10-04", stunde: 9 });
  assert.equal(zuSpaet, null, "vier Tage danach ist es keine Nachricht mehr");
});

test("SCHUTZ BEIM SCHARFSCHALTEN: ein lange abgelaufenes Konto bekommt keine Mail", () => {
  // Genau der Fall, der beim Umlegen von COACH_PROBEZEIT_AKTIV entsteht:
  // viele Konten werden im selben Moment "abgelaufen". Ohne die Grenze ginge
  // an alle gleichzeitig eine Mail raus.
  const f = faelligeProbezeitMail({ lage: lageFuer({ setup: "2026-01-01", heute: "2026-09-08" }), heute: "2026-09-08", stunde: 10 });
  assert.equal(f, null);
});

test("dauerhaft freigeschaltet: nie eine Mail — auch nicht Jahre spaeter", () => {
  for (const heute of ["2026-09-08", "2027-05-01"]) {
    const lage = lageFuer({ setup: "2026-08-01", freiDauerhaft: true, heute });
    assert.equal(lage.status, "freigeschaltet");
    assert.equal(faelligeProbezeitMail({ lage, heute, stunde: 10 }), null, `am ${heute} ging eine Mail raus`);
  }
});

test("befristete Freischaltung: Vorwarnung 7 Tage vorher, Schluss-Mail am Tag danach", () => {
  // Christofs Lage: Probezeit laengst vorbei, Zugang bis 05.11.
  const setup = "2026-08-17";
  const freiBis = "2026-11-05";

  const frueh = lageFuer({ setup, freiBis, heute: "2026-09-08" });
  assert.equal(frueh.status, "freigeschaltet");
  assert.equal(faelligeProbezeitMail({ lage: frueh, freiBis, heute: "2026-09-08", stunde: 10 }), null, "zwei Monate vorher darf nichts kommen");

  const warn = lageFuer({ setup, freiBis, heute: "2026-10-30" });
  const w = faelligeProbezeitMail({ lage: warn, freiBis, heute: "2026-10-30", stunde: 10 });
  assert.ok(w, "sieben Tage vor Ende der Freischaltung fehlt die Vorwarnung");
  assert.equal(w.art, "warnung");
  assert.equal(w.quelle, "freischaltung");
  assert.equal(w.letzterTag, "2026-11-05");

  // Und der Fall, an dem eine naive Umsetzung scheitert: nach Ablauf traegt
  // die Lage als endetAm das Ende der PROBEZEIT (16.09.), nicht das der
  // Freischaltung. Ohne freiBis waere die Schluss-Mail an der 3-Tage-Grenze
  // haengengeblieben.
  const danach = lageFuer({ setup, freiBis, heute: "2026-11-06" });
  assert.equal(danach.status, "abgelaufen");
  const ohne = faelligeProbezeitMail({ lage: danach, heute: "2026-11-06", stunde: 10 });
  assert.equal(ohne, null, "ohne freiBis darf die Regel nichts finden — das ist der Beleg fuer den Parameter");
  const mit = faelligeProbezeitMail({ lage: danach, freiBis, heute: "2026-11-06", stunde: 10 });
  assert.ok(mit, "mit freiBis fehlt die Schluss-Mail");
  assert.equal(mit.art, "ende");
  assert.equal(mit.quelle, "freischaltung");
  assert.equal(mit.letzterTag, "2026-11-05");
});

test("freiBis wird in der ZEITZONE DES ATHLETEN gelesen, nicht in UTC", () => {
  // probezeit_frei_bis ist ein Zeitstempel mit Zone; die Uhrzeit darin ist
  // die, zu der der Betreiber auf /admin geklickt hat. Klickt er zwischen 23
  // und 24 Uhr UTC, liegt der Tag in Zuerich schon einen weiter. Rechneten
  // probezeitLage (zonenTeile) und die Mail (toISOString) verschieden, trugen
  // Vorwarnung und Schluss-Mail verschiedene Schluessel und nennten dem
  // Athleten verschiedene Daten.
  const freiBis = new Date("2026-11-05T23:30:00.000Z"); // in Zuerich: 06.11.
  const setup = "2026-08-17";

  // Die Lage rechnet in Zuerich → letzter freier Tag ist der 06.11.
  const vorEnde = lageFuer({ setup, freiBis, heute: "2026-11-06" });
  assert.equal(vorEnde.status, "freigeschaltet", "am 06.11. ist der Zugang in Zuerich noch offen");

  // Am 07.11. ist er vorbei — und die Schluss-Mail muss den 06.11. nennen,
  // nicht den 05.11.
  const danach = lageFuer({ setup, freiBis, heute: "2026-11-07" });
  const f = faelligeProbezeitMail({ lage: danach, freiBis, timezone: "Europe/Zurich", heute: "2026-11-07", stunde: 10 });
  assert.ok(f, "am Tag nach dem Ende fehlt die Schluss-Mail");
  assert.equal(f.letzterTag, "2026-11-06", "der letzte freie Tag wurde in UTC statt in der Zeitzone des Athleten gelesen");

  // Und der Schluessel der VORWARNUNG (aus lage.bis) ist derselbe — sonst
  // waeren es zwei Reservierungen fuer denselben Zeitraum.
  const warn = lageFuer({ setup, freiBis, heute: "2026-11-01" });
  const w = faelligeProbezeitMail({ lage: warn, freiBis, timezone: "Europe/Zurich", heute: "2026-11-01", stunde: 10 });
  assert.ok(w);
  assert.equal(w.letzterTag, f.letzterTag, "Vorwarnung und Schluss-Mail nennen verschiedene Tage");
});

test("aktives Abo und offene Einrichtung: nie eine Mail", () => {
  const abo = lageFuer({ setup: "2026-09-01", heute: "2026-10-01", abo: { status: "active", bis: "2026-11-01", plan: "monat", kuendigt: false } });
  assert.equal(abo.status, "abo");
  assert.equal(faelligeProbezeitMail({ lage: abo, heute: "2026-10-01", stunde: 10 }), null);

  const ohneSetup = lageFuer({ setup: null, heute: "2026-10-01" });
  assert.equal(ohneSetup.status, "keine-einrichtung");
  assert.equal(faelligeProbezeitMail({ lage: ohneSetup, heute: "2026-10-01", stunde: 10 }), null);
});

test("Nachtruhe: keine Mail vor 8 und nach 21 Uhr Ortszeit", () => {
  const lage = lageFuer({ setup: "2026-09-01", heute: "2026-09-23" });
  for (const stunde of [0, 3, 7, 22, 23]) {
    assert.equal(faelligeProbezeitMail({ lage, heute: "2026-09-23", stunde }), null, `um ${stunde} Uhr ging eine Mail raus`);
  }
  for (const stunde of [MAIL_FRUEHESTENS_STUNDE, 14, MAIL_SPAETESTENS_STUNDE]) {
    assert.ok(faelligeProbezeitMail({ lage, heute: "2026-09-23", stunde }), `um ${stunde} Uhr fehlt die Mail`);
  }
});

// ── Die Texte ───────────────────────────────────────────────────────────────

test("die Vorwarnung nennt Datum, Restzeit, Preise, Link — und dass nichts abgebucht wird", () => {
  const m = probezeitWarnungMail({ name: "Fynn", letzterTag: "2026-09-30", verbleibend: 7, quelle: "probezeit" });
  assert.match(m.betreff, /Deine Probezeit endet am 30\.09\.2026/);
  assert.match(m.text, /Hallo Fynn/);
  assert.match(m.text, /30\.09\.2026/);
  assert.match(m.text, /7 Tage/);
  // Die Preise aus PREISE (lib/abo.ts), seit dem 20.11.2026 29 und 299 CHF.
  assert.ok(m.text.includes(`${PREISE.monat.chf} CHF pro Monat`), m.text);
  assert.ok(m.text.includes(`${PREISE.jahr.chf} CHF pro Jahr`), m.text);
  assert.match(m.text, /https:\/\/sniixx\.com\/abo/);
  assert.match(m.text, /es wird nichts abgebucht/i);
  assert.match(m.text, new RegExp(`${SYNC_NACHLAUF_TAGE} Tage weiter ausgelesen`));
  // Ein Tag ist kein "1 Tage" — und seit dem 20.09.2026 auch kein "das sind
  // noch einen Tag" mehr: der Satz beugt jetzt mit ("das ist nur noch ein Tag").
  assert.match(probezeitWarnungMail({ name: "X", letzterTag: "2026-09-30", verbleibend: 1, quelle: "probezeit" }).text, /nur noch ein Tag/);
  // Die Freischaltung heisst nicht Probezeit — das waere schlicht falsch.
  const frei = probezeitWarnungMail({ name: "X", letzterTag: "2026-11-05", verbleibend: 7, quelle: "freischaltung" });
  assert.match(frei.betreff, /Dein freier Zugang endet/);
  assert.ok(!/Probezeit/.test(frei.text));
});

test("die Schluss-Mail sagt, was bleibt, bis wann noch gesynct wird und dass nichts abgebucht wird", () => {
  const m = probezeitEndeMail({ name: "Fynn", letzterTag: "2026-09-30", quelle: "probezeit", tage: 30 });
  assert.match(m.betreff, /Deine Probezeit ist zu Ende/);
  // Gross nach der Anrede: "Hallo Lena" hat kein Komma, also beginnt hier ein
  // neuer Satz. Klein gelesen wirkt eine Mail sofort maschinell.
  assert.match(m.text, /Deine 30 Tage sind vorbei/);
  assert.match(probezeitEndeMail({ name: "Fynn", letzterTag: "2026-09-30", quelle: "probezeit", tage: 44 }).text, /Deine 44 Tage sind vorbei/);
  assert.match(probezeitEndeMail({ name: "Fynn", letzterTag: "2026-09-30", quelle: "probezeit" }).text, /^Deine Probezeit ist vorbei$/m, "ohne Laenge keine Zahl statt einer falschen");
  assert.match(m.text, /bleibt/);
  // 30.09. + 14 Tage Nachlauf = 14.10.
  assert.match(m.text, /14\.10\.2026/);
  assert.match(m.text, /https:\/\/sniixx\.com\/abo/);
  assert.match(m.text, /Es wird nichts abgebucht/i);
  const frei = probezeitEndeMail({ name: "X", letzterTag: "2026-11-05", quelle: "freischaltung" });
  assert.match(frei.betreff, /Dein freier Zugang ist zu Ende/);
  assert.ok(!/Tage sind vorbei/.test(frei.text));
});

// ── Der Versandweg, gegen die echte Datenbank ───────────────────────────────

test("Versand: einmal raus, dann nie wieder — und bei Fehlschlag wieder frei", { skip: !lokal && "nur gegen eine lokale Datenbank" }, async () => {
  process.env.RESEND_API_KEY = "re_test_probezeit";
  process.env.MAIL_ABSENDER = "Sniixx Test <test@sniixx.example>";

  const postfach = [];
  let antworte = () => new Response(JSON.stringify({ id: "test" }), { status: 200, headers: { "content-type": "application/json" } });
  const echtesFetch = globalThis.fetch;
  globalThis.fetch = async (url, opt) => {
    if (String(url).startsWith("https://api.resend.com/")) {
      postfach.push(JSON.parse(opt.body));
      return antworte();
    }
    return echtesFetch(url, opt);
  };

  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles, sentNotifications } = await import("../db/schema.ts");
  const { eq, and } = await import("drizzle-orm");
  const { pruefeProbezeitMail } = await import("../lib/probezeitMail.ts");

  const id = randomUUID();
  try {
    await db.insert(users).values({ id, email: `probezeit-${id}@test.invalid`, name: "Testa Testerin" });
    await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur" });

    const lage = lageFuer({ setup: "2026-09-01", heute: "2026-09-23" });
    const ruf = () => pruefeProbezeitMail({ userId: id, lage, heute: "2026-09-23", stunde: 10 });

    const eins = await ruf();
    assert.equal(eins.status, "gesendet", eins.grund);
    assert.equal(postfach.length, 1);
    assert.deepEqual(postfach[0].to, [`probezeit-${id}@test.invalid`]);
    assert.match(postfach[0].subject, /endet am 30\.09\.2026/);
    // Die Anrede ist der VORNAME, nicht der ganze Name.
    assert.match(postfach[0].text, /Hallo Testa/);
    assert.ok(!/Testerin/.test(postfach[0].text));

    // Der zweite Lauf schickt nichts mehr — ueber Invocations hinweg.
    const zwei = await ruf();
    assert.equal(zwei.status, "schon-gesendet");
    assert.equal(postfach.length, 1, "die Vorwarnung ging ein zweites Mal raus");

    // Und die Zeile ist BESTAETIGT, nicht nur reserviert: nur dann ist sie
    // gegen die Uebernahme durch einen spaeteren Lauf geschuetzt.
    const [zeile] = await db
      .select({ confirmedAt: sentNotifications.confirmedAt })
      .from(sentNotifications)
      .where(and(eq(sentNotifications.userId, id), eq(sentNotifications.kind, "probezeit-warnung")));
    assert.ok(zeile?.confirmedAt, "die Reservierung wurde nie bestaetigt");

    // Fehlschlag beim Versand: die Reservierung wird zurueckgegeben, damit der
    // naechste Lauf es erneut versucht.
    antworte = () => new Response("kaputt", { status: 500 });
    const endeLage = lageFuer({ setup: "2026-09-01", heute: "2026-10-01" });
    const fehl = await pruefeProbezeitMail({ userId: id, lage: endeLage, heute: "2026-10-01", stunde: 10 });
    assert.equal(fehl.status, "fehler");
    const nachFehler = await db
      .select()
      .from(sentNotifications)
      .where(and(eq(sentNotifications.userId, id), eq(sentNotifications.kind, "probezeit-ende")));
    assert.equal(nachFehler.length, 0, "nach einem Fehlschlag blieb die Reservierung stehen — der Anlass waere verbrannt");

    antworte = () => new Response(JSON.stringify({ id: "test" }), { status: 200, headers: { "content-type": "application/json" } });
    const wieder = await pruefeProbezeitMail({ userId: id, lage: endeLage, heute: "2026-10-01", stunde: 10 });
    assert.equal(wieder.status, "gesendet", wieder.grund);
    assert.match(postfach.at(-1).subject, /ist zu Ende/);

    // Ohne Mailversand wird NICHT reserviert — sonst waere der Anlass weg,
    // sobald der Schluessel wieder da ist.
    const gemerkt = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    const id2 = randomUUID();
    await db.insert(users).values({ id: id2, email: `probezeit2-${id2}@test.invalid`, name: "Ohne Versand" });
    await db.insert(athleteProfiles).values({ userId: id2, sport: "laufsport", level: "amateur" });
    const ohne = await pruefeProbezeitMail({ userId: id2, lage, heute: "2026-09-23", stunde: 10 });
    process.env.RESEND_API_KEY = gemerkt;
    assert.equal(ohne.status, "kein-versand");
    assert.equal((await db.select().from(sentNotifications).where(eq(sentNotifications.userId, id2))).length, 0);
    await db.delete(users).where(eq(users.id, id2)).catch(() => {});
  } finally {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, id)).catch(() => {});
  }
});

test("der Durchgang findet einen Athleten OHNE Geraeteverbindung — und laesst die Freigeschalteten in Ruhe", { skip: !lokal && "nur gegen eine lokale Datenbank" }, async () => {
  // Genau die Luecke, wegen der der Durchgang nicht im Athleten-Lauf haengt:
  // dessen Kandidatenliste verlangt eine Verbindung. Dieses Konto hat keine.
  process.env.RESEND_API_KEY = "re_test_durchgang";
  process.env.MAIL_ABSENDER = "Sniixx Test <test@sniixx.example>";
  const postfach = [];
  const echtesFetch = globalThis.fetch;
  globalThis.fetch = async (url, opt) => {
    if (String(url).startsWith("https://api.resend.com/")) {
      postfach.push(JSON.parse(opt.body));
      return new Response(JSON.stringify({ id: "t" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return echtesFetch(url, opt);
  };

  const { db } = await import("../db/index.ts");
  const { users, athleteProfiles } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const { pruefeProbezeitMails } = await import("../lib/probezeitMail.ts");
  const { shiftIsoDate: schieb } = await import("../lib/time.ts");
  const { todayIsoIn } = await import("../lib/time.ts");

  // Setup so legen, dass HEUTE Tag 23 ist — unabhaengig vom Testdatum.
  const heute = todayIsoIn("Europe/Zurich");
  const setupTag23 = schieb(heute, -(23 - 1));

  const ohneGeraet = randomUUID();
  const freigeschaltet = randomUUID();
  try {
    await db.insert(users).values({ id: ohneGeraet, email: `ohnegeraet-${ohneGeraet}@test.invalid`, name: "Ohne Geraet" });
    await db.insert(athleteProfiles).values({
      userId: ohneGeraet, sport: "laufsport", level: "amateur",
      coachIntroCompleted: true, setupCompletedAt: new Date(`${setupTag23}T08:00:00Z`),
    });
    // Dauerhaft freigeschaltet: darf NIE etwas bekommen — das sind heute die
    // drei Bestandskonten.
    await db.insert(users).values({ id: freigeschaltet, email: `frei-${freigeschaltet}@test.invalid`, name: "Frei Dauerhaft" });
    await db.insert(athleteProfiles).values({
      userId: freigeschaltet, sport: "laufsport", level: "amateur",
      coachIntroCompleted: true, setupCompletedAt: new Date(`${setupTag23}T08:00:00Z`),
      probezeitFreiDauerhaft: true,
    });

    const r = await pruefeProbezeitMails();
    const anMich = postfach.filter((m) => m.to[0].startsWith("ohnegeraet-"));
    const anFrei = postfach.filter((m) => m.to[0].startsWith("frei-"));

    // Die Stunde entscheidet: laeuft der Test nachts, ist korrekt nichts faellig.
    const stunde = Number(new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", hour: "2-digit", hour12: false }).format(new Date()));
    if (stunde >= MAIL_FRUEHESTENS_STUNDE && stunde <= MAIL_SPAETESTENS_STUNDE) {
      assert.equal(anMich.length, 1, "der Athlet ohne Geraet bekam keine Vorwarnung");
      assert.ok(r.gesendet >= 1);
    }
    assert.equal(anFrei.length, 0, "ein dauerhaft freigeschalteter Athlet bekam eine Mail");
  } finally {
    globalThis.fetch = echtesFetch;
    await db.delete(users).where(eq(users.id, ohneGeraet)).catch(() => {});
    await db.delete(users).where(eq(users.id, freigeschaltet)).catch(() => {});
  }
});

test("ohne COACH_PROBEZEIT_AKTIV geht keine Mail raus", async () => {
  const gemerkt = process.env.COACH_PROBEZEIT_AKTIV;
  delete process.env.COACH_PROBEZEIT_AKTIV;
  const { pruefeProbezeitMail } = await import("../lib/probezeitMail.ts");
  const r = await pruefeProbezeitMail({
    userId: "egal",
    lage: lageFuer({ setup: "2026-09-01", heute: "2026-09-23" }),
    heute: "2026-09-23",
    stunde: 10,
    env: {},
  });
  assert.equal(r.status, "nicht-faellig");
  if (gemerkt) process.env.COACH_PROBEZEIT_AKTIV = gemerkt;
});

// ── Verdrahtung ─────────────────────────────────────────────────────────────

test("die Mail laeuft NICHT durch darfProaktiv — dort steht die Probezeit-Sperre an erster Stelle", () => {
  const mail = readFileSync(new URL("../lib/probezeitMail.ts", import.meta.url), "utf8");
  // Gemeint ist der AUFRUF, nicht das Wort: im Dateikopf steht ausdruecklich,
  // warum die Mail nicht dort haengt. Ein Test, der den Kommentar verbietet,
  // der die Entscheidung begruendet, waere absurd.
  assert.ok(!/darfProaktiv\s*\(/.test(mail), "die Mail ruft die Budget-Pruefung auf, die sie blockieren wuerde");
  assert.ok(!/import[^;]*darfProaktiv/.test(mail), "die Mail importiert die Budget-Pruefung");
});

test("der Durchgang haengt am Cron, nicht am Athleten-Lauf mit seiner Geraete-Bedingung", () => {
  // Die Kandidatenliste des Athleten-Laufs verlangt eine Geraeteverbindung
  // (repo.getUserIdsForBackgroundWork). Wer nichts verbunden hat, bekaeme die
  // Mail dort nie — und ist genau der, den man erreichen muss.
  const cron = readFileSync(new URL("../app/api/cron/activity-check/route.ts", import.meta.url), "utf8");
  assert.match(cron, /^\s*const probezeitMails = await pruefeProbezeitMails\(\);/m, "der Durchgang laeuft nicht im Cron");
  assert.match(cron, /probezeitMails,/, "das Ergebnis steht nicht in der Antwort — ein Ausfall waere unsichtbar");

  const p = readFileSync(new URL("../lib/proactive.ts", import.meta.url), "utf8");
  assert.ok(!/pruefeProbezeitMail\s*\(/.test(p), "zwei Ausloeser fuer dieselbe Mail — einer genuegt");
});
