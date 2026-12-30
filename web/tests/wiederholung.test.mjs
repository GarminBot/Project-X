// Wiederkehrende geplante Nachrichten (lib/wiederholung.ts, schedule_message
// mit `wiederholen`).
//
// ── DER ANLASS (Sabrina, ab 12.10.2026) ────────────────────────────────────
// Sie bat um eine Erinnerung jeden Tag vor dem Mittag- und vor dem Abendessen
// (11:55 und 18:55). schedule_message kannte nur einzelne Nachrichten,
// hoechstens eine pro Tag. Am 12.10. kamen beide fuer den 13.10. trotzdem
// durch — zwei Aufrufe im selben Zug, gleichzeitig an der Tagesgrenze vorbei.
// Danach legte nur noch der Morgengruss eine Mittags-Erinnerung an, wenn das
// Modell daran dachte: an 6 von 17 Tagen, die fuers Abendessen nie.
//
// Geprueft wird hier, was der Code jetzt verspricht: eine Serie hat immer
// genau einen offenen Termin, der naechste kommt zur selben ORTSZEIT, die
// Pruefung beim Einplanen laeuft unter einer Sperre, 'storno' beendet die
// Serie, und eine ungefragte Nachricht legt nie eine an.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// Die Umgebung MUSS vor den Projekt-Importen stehen (dynamische Importe).
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const { leseWiederholung, beschreibeWiederholung, naechsterTermin, ersterTermin, terminAm, istVerpasst, VERPASST_NACH_MS, istUnzustellbar, UNZUSTELLBAR_NACH_MS } = await import(
  "../lib/wiederholung.ts"
);
const { ortszeitZuDate, shiftIsoDate, zonenTeile } = await import("../lib/time.ts");
const { geplanteNachrichtenBlock } = await import("../lib/coach.ts");
const { nachrichtGedeckt, offeneListe } = await import("../lib/engines/speicherBehauptung.ts");
const { proaktiveWerkzeugRunde } = await import("../lib/proaktivRunde.ts");

const ZONE = "Europe/Zurich";
const ALLE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const ort = (d) => zonenTeile(d, ZONE);
const hhmm = (d) => `${String(ort(d).hour).padStart(2, "0")}:${String(ort(d).minute).padStart(2, "0")}`;
const HEUTE = ort(new Date()).iso;
const tagIn = (n) => shiftIsoDate(HEUTE, n);
const um = (tag, zeit) => ortszeitZuDate(`${tag}T${zeit}`, ZONE);

// ── LESEN: was das Modell als `wiederholen` schickt ────────────────────────

test("wiederholen lesen: Sabrinas Worte und die Formen des Modells", () => {
  const faelle = [
    ["täglich", ALLE],
    ["taeglich", ALLE],
    ["jeden Tag", ALLE],
    ["ab sofort täglich", ALLE],
    ["werktags", ["Mo", "Di", "Mi", "Do", "Fr"]],
    ["jeden Werktag", ["Mo", "Di", "Mi", "Do", "Fr"]],
    ["am Wochenende", ["Sa", "So"]],
    ["Mo,Mi,Fr", ["Mo", "Mi", "Fr"]],
    ["dienstags und donnerstags", ["Di", "Do"]],
    [["Di", "Do"], ["Di", "Do"]],
    ["Mo-Fr", ["Mo", "Di", "Mi", "Do", "Fr"]],
    ["Montag bis Samstag", ["Mo", "Di", "Mi", "Do", "Fr", "Sa"]],
    // Ein Bereich ueber das Wochenende: Fr, Sa, So, Mo.
    ["Fr bis Mo", ["Mo", "Fr", "Sa", "So"]],
    ["Mo.", ["Mo"]],
  ];
  for (const [eingabe, erwartet] of faelle) {
    assert.deepEqual(leseWiederholung(eingabe), erwartet, `«${eingabe}»`);
  }
});

test("was sich nicht lesen laesst, wird nicht geraten — und leer heisst einmalig", () => {
  for (const e of ["täglich ausser So", "Mo bis", "bis", "abends", "alle zwei Tage"]) {
    assert.equal(leseWiederholung(e), "ungueltig", `«${e}» haette eine Serie geraten`);
  }
  for (const e of [undefined, null, "", false, "  "]) {
    assert.equal(leseWiederholung(e), null, `«${e}» ist einmalig`);
  }
});

test("beschreiben: so steht eine Serie in Liste und Bestaetigung", () => {
  assert.equal(beschreibeWiederholung(ALLE), "täglich");
  assert.equal(beschreibeWiederholung(["Mo", "Di", "Mi", "Do", "Fr"]), "werktags");
  assert.equal(beschreibeWiederholung(["Sa", "So"]), "am Wochenende");
  assert.equal(beschreibeWiederholung(["Do", "Di"]), "Di, Do");
});

// ── TERMINE ────────────────────────────────────────────────────────────────

test("ZEITUMSTELLUNG: nach dem 25.10. kommt 11:55 Ortszeit, nicht 24 Stunden spaeter", () => {
  // Am 25.10.2026 endet die Sommerzeit. 24 Stunden nach Sa 11:55 waere So 10:55.
  const sa = um("2026-10-24", "11:55");
  const so = naechsterTermin(sa, ALLE, ZONE, sa);
  assert.equal(so.toISOString(), um("2026-10-25", "11:55").toISOString());
  assert.notEqual(so.getTime() - sa.getTime(), 24 * 3_600_000, "24 Stunden spaeter ist 10:55 Ortszeit");
});

test("der naechste Termin: nur an Serientagen, nie in der Vergangenheit", () => {
  const mo = um("2026-11-02", "21:15"); // Montag
  assert.equal(naechsterTermin(mo, ["Mo", "Do"], ZONE, mo).toISOString(), um("2026-11-05", "21:15").toISOString());
  // Lag die Zustellung lange zurueck (der Lauf stand), springt er bis nach "jetzt".
  const spaeter = um("2026-11-12", "08:00");
  assert.equal(naechsterTermin(mo, ["Mo", "Do"], ZONE, spaeter).toISOString(), um("2026-11-12", "21:15").toISOString());
  assert.equal(naechsterTermin(mo, [], ZONE, mo), null);
});

test("der erste Termin: 'jeden Mo und Do um 7', eingeplant an einem Dienstag, beginnt am Donnerstag", () => {
  const di = um("2026-11-03", "07:00");
  assert.equal(ersterTermin(di, ["Mo", "Do"], ZONE).toISOString(), um("2026-11-05", "07:00").toISOString());
  assert.equal(ersterTermin(di, ["Di"], ZONE).toISOString(), di.toISOString(), "passt der Tag, bleibt der Zeitpunkt");
});

test("terminAm: vor dem offenen Termin nichts, am Tag selbst er, danach nur an Serientagen", () => {
  const offen = { sendAt: um("2026-11-01", "11:55"), wiederholung: { tage: ["Mo", "Mi", "So"] } };
  assert.equal(terminAm(offen, "2026-10-31", ZONE), null, "vor dem offenen Termin kommt sie nicht mehr");
  assert.equal(terminAm(offen, "2026-11-01", ZONE).toISOString(), offen.sendAt.toISOString());
  assert.equal(terminAm(offen, "2026-11-02", ZONE).toISOString(), um("2026-11-02", "11:55").toISOString());
  assert.equal(terminAm(offen, "2026-11-03", ZONE), null, "Dienstag gehoert nicht dazu");
  assert.equal(terminAm({ sendAt: offen.sendAt, wiederholung: null }, "2026-11-02", ZONE), null, "einmalig hat keine Folgetermine");
});

test("verpasst: ein Serientermin nach zwei Stunden, eine einmalige nie", () => {
  const vor = (ms) => new Date(Date.now() - ms);
  assert.equal(istVerpasst({ sendAt: vor(VERPASST_NACH_MS + 60_000), wiederholung: { tage: ALLE } }), true);
  assert.equal(istVerpasst({ sendAt: vor(VERPASST_NACH_MS - 60_000), wiederholung: { tage: ALLE } }), false);
  assert.equal(istVerpasst({ sendAt: vor(VERPASST_NACH_MS * 5), wiederholung: null }), false, "eine einmalige kommt sonst nie");
});

// ── KONTEXT UND NACHFASS-PRUEFER ───────────────────────────────────────────

test("unzustellbar: erst nach einem Tag, und nur was schon versucht wurde", () => {
  const um10 = um(tagIn(0), "10:00");
  const nach = (ms) => new Date(um10.getTime() + ms);
  assert.equal(istUnzustellbar({ sendAt: um10 }, true, nach(UNZUSTELLBAR_NACH_MS)), false, "zu frueh aufgegeben");
  assert.equal(istUnzustellbar({ sendAt: um10 }, true, nach(UNZUSTELLBAR_NACH_MS + 1)), true);
  assert.equal(istUnzustellbar({ sendAt: um10 }, false, nach(5 * UNZUSTELLBAR_NACH_MS)), false, "eine nie versuchte geht auch spaet noch raus");
});

test("Coach-Kontext: die Termine einer Serie heute und morgen stehen im Block, auch wenn nur einer offen ist", () => {
  // Heute schon zugestellt: offen ist der Termin morgen. Der von uebermorgen
  // steht nicht da (nur heute und morgen).
  const t = geplanteNachrichtenBlock(
    [{ sendAt: um(tagIn(1), "11:55"), anlass: "Mittagessen", text: "Gleich 12:00 — Zeit fuer dein Mittagessen.", wiederholung: { tage: ALLE } }],
    ZONE,
  );
  assert.match(t, /Mittagessen, wiederkehrend täglich/);
  assert.equal((t.match(/Gleich 12:00/g) ?? []).length, 1, "nur der Termin morgen — heute ist er schon vorbei");

  // Offen heute: dann stehen heute UND morgen da.
  const beide = geplanteNachrichtenBlock(
    [{ sendAt: um(tagIn(0), "23:58"), anlass: "Abend", text: "Abendessen?", wiederholung: { tage: ALLE } }],
    ZONE,
  );
  assert.equal((beide.match(/Abendessen\?/g) ?? []).length, 2, "der Termin morgen fehlt");

  // Eine Serie ohne Termin heute oder morgen bekommt die eigene Zeile.
  const weit = geplanteNachrichtenBlock(
    [{ sendAt: um(tagIn(4), "21:15"), anlass: "RPE", text: "Wie war das Training?", wiederholung: { tage: ["Mo"] } }],
    ZONE,
  );
  assert.match(weit, /keine eingeplant/);
  assert.match(weit, /Ausserdem wiederkehrend: Mo um 21:15 \(RPE\)/);
});

test("Nachfass-Pruefer: ein angekuendigter Serientermin in drei Tagen ist gedeckt, ein einmaliger nicht", () => {
  const jetzt = new Date();
  const ank = { satz: "Ich erinnere dich am Mittag wie immer um 11:55.", tage: [tagIn(3)], minuten: 11 * 60 + 55, morgens: false };
  const serie = [{ sendAt: um(tagIn(1), "11:55"), anlass: "Mittagessen", wiederholung: { tage: ALLE } }];
  const einmal = [{ sendAt: um(tagIn(1), "11:55"), anlass: "Mittagessen", wiederholung: null }];
  const ausgeschaltet = { an: false, zeit: null };
  assert.equal(nachrichtGedeckt(ank, serie, ausgeschaltet, jetzt, ZONE), true, "der Termin in drei Tagen kommt aus der Serie");
  assert.equal(nachrichtGedeckt(ank, einmal, ausgeschaltet, jetzt, ZONE), false);
  assert.deepEqual(offeneListe(serie, jetzt, ZONE), ["täglich 11:55 (Mittagessen)"], "eine Serie steht einmal da, nicht mit jedem Termin");
});

test("MORGENGRUSS: eine ungefragte Nachricht plant nie eine Serie", async () => {
  // Der Morgengruss legte Sabrina an 6 von 17 Tagen eine Erinnerung an. Hier
  // haette er sie gleich fuer immer anlegen koennen.
  const gesehen = [];
  let runde = 0;
  const r = await proaktiveWerkzeugRunde({
    userId: "u1",
    label: "briefing",
    model: "m",
    maxTokens: 500,
    system: "sys",
    messages: [{ role: "user", content: "Schreib den Morgengruss." }],
    aufruf: async () => {
      runde++;
      const content =
        runde === 1
          ? [{ type: "tool_use", id: "t1", name: "schedule_message", input: { operation: "plan", zeitpunkt: `${tagIn(1)}T11:55`, text: "Mittagessen!", wiederholen: "taeglich" } }]
          : [{ type: "text", text: "Guten Morgen." }];
      return { content, stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, model: "m" };
    },
    dispatch: async (_userId, toolUse) => {
      gesehen.push(toolUse.input);
      return "Eingeplant.";
    },
  });
  assert.equal(gesehen.length, 1);
  assert.equal(gesehen[0].wiederholen, undefined, "die Serie erreichte das Werkzeug");
  assert.equal(gesehen[0].text, "Mittagessen!", "der Rest des Aufrufs bleibt");
  assert.equal(r.text, "Guten Morgen.");
});

// ── DATENBANK: Einplanen, Sperre, Zustellen, Beenden ────────────────────────

let db, users, athleteProfiles, scheduledMessages, coachMessages, eq, and, isNull, inArray;
const konten = [];
if (LOKAL) {
  ({ db } = await import("../db/index.ts"));
  ({ users, athleteProfiles, scheduledMessages, coachMessages } = await import("../db/schema.ts"));
  ({ eq, and, isNull, inArray } = await import("drizzle-orm"));
}
after(async () => {
  if (LOKAL && konten.length > 0) await db.delete(users).where(inArray(users.id, konten));
});

async function konto() {
  const id = randomUUID();
  konten.push(id);
  await db.insert(users).values({ id, email: `serie-${id}@test.invalid`, name: "Serie" });
  await db.insert(athleteProfiles).values({ userId: id, sport: "laufsport", level: "amateur", coachIntroCompleted: true, timezone: ZONE });
  // Ohne Messenger zaehlt die Zustellung nur, wenn er kuerzlich selbst geschrieben hat (lib/deliver.ts).
  await db.insert(coachMessages).values({ userId: id, role: "user", content: "Hallo" });
  return id;
}

const zeilen = (userId) => db.select().from(scheduledMessages).where(eq(scheduledMessages.userId, userId));
const offeneZeilen = (userId) =>
  db
    .select()
    .from(scheduledMessages)
    .where(and(eq(scheduledMessages.userId, userId), isNull(scheduledMessages.sentAt), isNull(scheduledMessages.canceledAt)));

test("SABRINA: taeglich 11:55 und 18:55 — zwei Serien, je genau ein offener Termin", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { executeScheduleTool } = await import("../lib/scheduleTool.ts");
  const uid = await konto();
  const mittag = await executeScheduleTool(uid, {
    operation: "plan", zeitpunkt: `${tagIn(1)}T11:55`, wiederholen: "täglich", anlass: "Mittagessen",
    text: "Gleich 12:00 — Zeit für dein Mittagessen.",
  });
  assert.match(mittag, /Eingeplant: täglich um 11:55/, mittag);
  assert.match(mittag, /storno/, "der Weg zum Beenden fehlt in der Bestaetigung");
  const abend = await executeScheduleTool(uid, {
    operation: "plan", zeitpunkt: `${tagIn(1)}T18:55`, wiederholen: "täglich", anlass: "Abendessen",
    text: "Gleich 19:00 — Zeit für dein Abendessen.",
  });
  assert.match(abend, /Eingeplant: täglich um 18:55/, abend);

  const offen = await offeneZeilen(uid);
  assert.equal(offen.length, 2);
  assert.ok(offen.every((z) => z.wiederholung?.tage.length === 7 && z.wiederholung.kette), "Serie fehlt an der Zeile");
  assert.notEqual(offen[0].wiederholung.kette, offen[1].wiederholung.kette, "zwei Serien, zwei Ketten");

  const liste = await executeScheduleTool(uid, { operation: "liste" });
  assert.match(liste, /wiederkehrend täglich um 11:55/);
  assert.match(liste, /wiederkehrend täglich um 18:55/);
});

test("Abstand: eine zweite Serie in derselben Gegend des Tages und eine einmalige nah am Serientermin werden abgelehnt", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { executeScheduleTool } = await import("../lib/scheduleTool.ts");
  const uid = await konto();
  await executeScheduleTool(uid, { operation: "plan", zeitpunkt: `${tagIn(1)}T11:55`, wiederholen: "taeglich", text: "Mittagessen!", anlass: "Mittagessen" });

  const zweiteSerie = await executeScheduleTool(uid, { operation: "plan", zeitpunkt: `${tagIn(1)}T12:30`, wiederholen: "werktags", text: "Essen!" });
  assert.match(zweiteSerie, /Es laeuft schon eine wiederkehrende Nachricht täglich um 11:55/, zweiteSerie);

  // Morgen um 12:30 waere dieselbe Erinnerung wie die Serie um 11:55 — wie die
  // Mittags-Erinnerungen, die der Morgengruss Sabrina dazulegte.
  const nah = await executeScheduleTool(uid, { operation: "plan", zeitpunkt: `${tagIn(1)}T12:30`, text: "Hast du schon gegessen?" });
  assert.match(nah, /An diesem Tag kommt um 11:55 schon die wiederkehrende Nachricht/, nah);
  // Auch an einem Tag, fuer den noch keine Zeile existiert: der Termin kommt aus der Serie.
  const spaeter = await executeScheduleTool(uid, { operation: "plan", zeitpunkt: `${tagIn(4)}T11:00`, text: "Denk ans Trinken." });
  assert.match(spaeter, /An diesem Tag kommt um 11:55/, spaeter);

  // Mit Abstand geht es, und die Tagesgrenze zaehlt nur einmalige.
  const weg = await executeScheduleTool(uid, { operation: "plan", zeitpunkt: `${tagIn(1)}T15:30`, text: "Wie war das Knie?" });
  assert.match(weg, /Eingeplant fuer/, weg);
  const zweiteAmTag = await executeScheduleTool(uid, { operation: "plan", zeitpunkt: `${tagIn(1)}T20:30`, text: "Und jetzt?" });
  assert.match(zweiteAmTag, /hoechstens eine pro Tag/, zweiteAmTag);

  const unlesbar = await executeScheduleTool(uid, { operation: "plan", zeitpunkt: `${tagIn(2)}T08:00`, wiederholen: "alle zwei Tage", text: "x" });
  assert.match(unlesbar, /konnte ich nicht lesen/);
  assert.equal((await offeneZeilen(uid)).length, 2, "nur die Serie und die eine einmalige");
});

test("GLEICHZEITIG: zwei Aufrufe fuer denselben Tag — die Sperre laesst genau einen durch", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { planeNachrichtGeprueft } = await import("../lib/repo.ts");
  // Direkt an der Sperre, zweimal derselbe Stand: ohne sie lesen beide "noch
  // nichts eingeplant" und schreiben beide — so am 12.10.2026.
  const pruefe = (offen) => (offen.length > 0 ? "schon eine" : null);
  for (let runde = 0; runde < 5; runde++) {
    const uid = await konto();
    const neu = (zeit) => ({ sendAt: um(tagIn(1), zeit), text: `Nachricht ${zeit}`, anlass: null, wiederholung: null });
    const [a, b] = await Promise.all([planeNachrichtGeprueft(uid, neu("11:55"), pruefe), planeNachrichtGeprueft(uid, neu("18:55"), pruefe)]);
    assert.equal([a, b].filter((r) => "id" in r).length, 1, `Runde ${runde}: beide kamen durch`);
    assert.equal((await zeilen(uid)).length, 1);
  }
});

test("ZUSTELLUNG: nach dem Senden steht der naechste Termin — gleiche Ortszeit, genau einer", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendeGeplanteNachrichten } = await import("../lib/proactive.ts");
  const { speicherStandFuer } = await import("../lib/speicherStand.ts");
  const uid = await konto();
  const kette = randomUUID();
  const faellig = new Date(Date.now() - 60_000);
  const [erste] = await db
    .insert(scheduledMessages)
    .values({ userId: uid, sendAt: faellig, text: "Gleich Mittagessen.", anlass: "Mittagessen", wiederholung: { tage: ALLE, kette } })
    .returning();

  assert.deepEqual(await sendeGeplanteNachrichten(uid), { gesendet: 1, entfallen: 0 });
  const alle = await zeilen(uid);
  assert.ok(alle.find((z) => z.id === erste.id).sentAt, "nicht als gesendet belegt");
  const offen = await offeneZeilen(uid);
  assert.equal(offen.length, 1, "die Serie hat nach dem Senden keinen offenen Termin");
  assert.equal(offen[0].wiederholung.kette, kette);
  assert.equal(ort(offen[0].sendAt).iso, shiftIsoDate(ort(faellig).iso, 1), "nicht am naechsten Tag");
  assert.equal(hhmm(offen[0].sendAt), hhmm(faellig), "nicht zur selben Ortszeit");
  assert.equal(offen[0].text, "Gleich Mittagessen.");

  // Ein zweiter Lauf legt nichts dazu.
  assert.deepEqual(await sendeGeplanteNachrichten(uid), { gesendet: 0, entfallen: 0 });
  assert.equal((await offeneZeilen(uid)).length, 1);
  // Der Nachfass-Pruefer liest die Serie mit.
  const [stand] = await speicherStandFuer(uid).offeneNachrichten();
  assert.deepEqual(stand.wiederholung?.tage, ALLE);
});

test("VERPASST: drei Stunden zu spaet faellt der Termin aus, der naechste kommt", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendeGeplanteNachrichten } = await import("../lib/proactive.ts");
  const uid = await konto();
  const [alt] = await db
    .insert(scheduledMessages)
    .values({ userId: uid, sendAt: new Date(Date.now() - 3 * 3_600_000), text: "Zeit fuers Mittagessen.", wiederholung: { tage: ALLE, kette: randomUUID() } })
    .returning();
  assert.deepEqual(await sendeGeplanteNachrichten(uid), { gesendet: 0, entfallen: 1 });
  const z = (await zeilen(uid)).find((r) => r.id === alt.id);
  assert.ok(z.canceledAt && !z.sentAt, "der verpasste Termin ging trotzdem raus");
  assert.notEqual(z.wiederholung.beendet, true, "ein verpasster Termin beendet die Serie nicht");
  assert.equal((await offeneZeilen(uid)).length, 1, "der naechste Termin fehlt");
  const chat = await db.select().from(coachMessages).where(eq(coachMessages.userId, uid));
  assert.ok(!chat.some((m) => m.content === "Zeit fuers Mittagessen."), "der verpasste Text steht im Verlauf");
});

// ── NICHT ZUSTELLBAR (24.12.2026) ───────────────────────────────────────────
// Der Text kommt VOR dem Senden in den Chat. Scheiterte das Senden, schrieb ihn
// jeder weitere Lauf noch einmal, alle zehn Minuten und ohne Ende. Gefunden vor
// der Nachricht zur Garmin-Umstellung: zwei der sechs Empfaenger hatten seit
// Wochen nichts mehr von sich hoeren lassen.
const imChat = async (uid, text) => (await db.select().from(coachMessages).where(eq(coachMessages.userId, uid))).filter((m) => m.content === text).length;
/** Kein Messenger, und seit einem Monat nichts geschrieben: dieses Konto erreicht gerade niemand. */
async function unerreichbar() {
  const uid = await konto();
  await db.update(coachMessages).set({ createdAt: new Date(Date.now() - 30 * 86_400_000) }).where(eq(coachMessages.userId, uid));
  return uid;
}

test("UNZUSTELLBAR: weitere Versuche schreiben nichts mehr in den Chat, und sobald er wieder da ist, gilt sie als zugestellt", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendeGeplanteNachrichten } = await import("../lib/proactive.ts");
  const uid = await unerreichbar();
  const text = "Bitte stell deine Verbindung einmal um.";
  await db.insert(scheduledMessages).values({ userId: uid, sendAt: new Date(Date.now() - 60_000), text });
  for (let lauf = 1; lauf <= 3; lauf++) {
    assert.deepEqual(await sendeGeplanteNachrichten(uid), { gesendet: 0, entfallen: 0 }, `Lauf ${lauf}`);
    assert.equal(await imChat(uid, text), 1, `nach Lauf ${lauf} steht der Text nicht genau einmal im Chat`);
  }
  assert.equal((await offeneZeilen(uid)).length, 1, "die Nachricht ging verloren, statt es weiter zu versuchen");

  await db.insert(coachMessages).values({ userId: uid, role: "user", content: "Bin wieder da" });
  assert.deepEqual(await sendeGeplanteNachrichten(uid), { gesendet: 1, entfallen: 0 });
  assert.equal(await imChat(uid, text), 1);
  assert.equal((await offeneZeilen(uid)).length, 0);
});

test("UNZUSTELLBAR: nach einem Tag ist Schluss — eine nie versuchte geht aber auch nach drei Tagen noch raus", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendeGeplanteNachrichten } = await import("../lib/proactive.ts");
  const vor = (stunden) => new Date(Date.now() - stunden * 3_600_000);

  const weg = await unerreichbar();
  const text = "Bitte stell deine Verbindung einmal um.";
  const [n] = await db.insert(scheduledMessages).values({ userId: weg, sendAt: vor(25), text }).returning();
  await db.insert(coachMessages).values({ userId: weg, role: "assistant", content: text, createdAt: vor(24.9) });
  assert.deepEqual(await sendeGeplanteNachrichten(weg), { gesendet: 0, entfallen: 1 });
  const z = (await zeilen(weg)).find((r) => r.id === n.id);
  assert.ok(z.canceledAt && !z.sentAt, "sie laeuft weiter oder gilt als gesendet");
  assert.equal(await imChat(weg, text), 1);

  const da = await konto();
  await db.insert(scheduledMessages).values({ userId: da, sendAt: vor(72), text });
  assert.deepEqual(await sendeGeplanteNachrichten(da), { gesendet: 1, entfallen: 0 });
  assert.equal(await imChat(da, text), 1);
});

test("UNZUSTELLBAR: auch ein Text, den der Ausgabefilter beim Speichern kuerzt, steht nur einmal da", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendeGeplanteNachrichten } = await import("../lib/proactive.ts");
  const { pruefeAusgabe } = await import("../lib/ausgabeFilter.ts");
  const uid = await unerreichbar();
  const roh = "Morgen locker, der Reiz rotiert (R-52).";
  const gespeichert = pruefeAusgabe(roh).text;
  assert.notEqual(gespeichert, roh, "der Text ist kein Beispiel mehr: der Filter laesst ihn stehen");
  await db.insert(scheduledMessages).values({ userId: uid, sendAt: new Date(Date.now() - 60_000), text: roh });
  await sendeGeplanteNachrichten(uid);
  await sendeGeplanteNachrichten(uid);
  assert.equal(await imChat(uid, gespeichert), 1);
});

test("GLEICHER TEXT, NEUER TERMIN: die Erinnerung von heute steht im Chat, auch wenn die von gestern gleich lautet", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { sendeGeplanteNachrichten } = await import("../lib/proactive.ts");
  const uid = await konto();
  const text = "Gleich Mittagessen.";
  await db.insert(coachMessages).values({ userId: uid, role: "assistant", content: text, createdAt: new Date(Date.now() - 86_400_000) });
  // Und dieselben Worte vom Athleten zaehlen nicht als Nachricht des Coachs.
  await db.insert(coachMessages).values({ userId: uid, role: "user", content: text });
  await db.insert(scheduledMessages).values({ userId: uid, sendAt: new Date(Date.now() - 60_000), text });
  assert.deepEqual(await sendeGeplanteNachrichten(uid), { gesendet: 1, entfallen: 0 });
  assert.equal(await imChat(uid, text), 3, "gestern, vom Athleten, heute");
});

test("STORNO: nurDiesen laesst einen Termin aus, ohne beendet die Serie", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { executeScheduleTool } = await import("../lib/scheduleTool.ts");
  const uid = await konto();
  await executeScheduleTool(uid, { operation: "plan", zeitpunkt: `${tagIn(1)}T18:55`, wiederholen: "täglich", text: "Abendessen!", anlass: "Abendessen" });
  const [erster] = await offeneZeilen(uid);

  const einer = await executeScheduleTool(uid, { operation: "storno", id: erster.id, nurDiesen: true });
  assert.match(einer, /Nur dieser Termin .* entfaellt — die Serie täglich um 18:55 laeuft weiter, naechster Termin/, einer);
  const [zweiter] = await offeneZeilen(uid);
  assert.ok(zweiter && zweiter.id !== erster.id, "nach dem Auslassen fehlt der naechste Termin");
  assert.equal(ort(zweiter.sendAt).iso, tagIn(2));
  assert.equal(hhmm(zweiter.sendAt), "18:55");

  const ende = await executeScheduleTool(uid, { operation: "storno", id: zweiter.id });
  assert.match(ende, /Beendet — die wiederkehrende Nachricht täglich um 18:55 \(Abendessen\) kommt nicht mehr/, ende);
  assert.equal((await offeneZeilen(uid)).length, 0);
  assert.ok((await zeilen(uid)).every((z) => z.wiederholung.beendet === true), "eine Zeile der Kette ist nicht als beendet markiert");
});

test("STORNO WAEHREND DER ZUSTELLUNG: der Versandbeleg legt keinen Folgetermin mehr an", async (t) => {
  if (!LOKAL) return t.skip("nur gegen eine lokale Datenbank");
  const { reserviereFaelligeNachrichten, storniereNachricht, bestaetigeNachricht, entfalleNachricht } = await import("../lib/repo.ts");
  const uid = await konto();
  const [n] = await db
    .insert(scheduledMessages)
    .values({ userId: uid, sendAt: new Date(Date.now() - 60_000), text: "Mittag!", wiederholung: { tage: ALLE, kette: randomUUID() } })
    .returning();
  const [reserviert] = await reserviereFaelligeNachrichten(uid);
  assert.equal(reserviert.id, n.id);
  assert.deepEqual(reserviert.wiederholung?.tage, ALLE, "die Reservierung kennt die Serie nicht");
  // Der Athlet bestellt ab, waehrend die Nachricht unterwegs ist.
  assert.equal(await storniereNachricht(uid, n.id), true);
  assert.equal(await bestaetigeNachricht(uid, n.id), null, "die beendete Serie lief weiter");
  assert.equal((await offeneZeilen(uid)).length, 0);

  // Nur DIESEN Termin auslassen, waehrend er unterwegs ist: der Folgetermin
  // entsteht beim Auslassen, der Versandbeleg legt keinen zweiten dazu.
  const [x] = await db
    .insert(scheduledMessages)
    .values({ userId: uid, sendAt: new Date(Date.now() - 60_000), text: "Abend!", wiederholung: { tage: ALLE, kette: randomUUID() } })
    .returning();
  await reserviereFaelligeNachrichten(uid);
  assert.ok((await entfalleNachricht(uid, x.id)).folgt, "beim Auslassen fehlt der Folgetermin");
  assert.equal(await bestaetigeNachricht(uid, x.id), null, "der Beleg legte einen zweiten Folgetermin an");
  assert.equal((await offeneZeilen(uid)).length, 1);

  // Eine einmalige faellt mit entfalleNachricht einfach weg.
  const [eins] = await db.insert(scheduledMessages).values({ userId: uid, sendAt: um(tagIn(1), "10:00"), text: "Einmal." }).returning();
  assert.deepEqual(await entfalleNachricht(uid, eins.id), { folgt: null });
  assert.equal(await entfalleNachricht(uid, eins.id), null, "zweimal entfallen geht nicht");
  assert.equal((await offeneZeilen(uid)).length, 1, "nur die Serie von oben ist offen");
});
