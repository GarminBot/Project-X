// Probezeit — die eine Quelle der Wahrheit fuer "Tag X von 30" (Punkte 3-5
// der Datenmodell-Session, 07.09.2026), plus die Freischaltung vom Abo-Modell
// (Entscheid des Betreibers, gleicher Tag).
//
// ── WAS AUF DEM SPIEL STEHT ────────────────────────────────────────────────
// setup_completed_at wurde beim Abschluss gesetzt und nirgends gelesen. D3a
// (nach Tag 30: Modellaufrufe aus, Sync 14 Tage weiter, Lesen bleibt) und D4a
// (Restlaufzeit ab Tag 23) standen als Entscheidung fest, nicht im Code.
//
// Die wichtigste Zusage hier ist die NEGATIVE: ohne COACH_PROBEZEIT_AKTIV=1
// darf NICHTS wirken — die Bestandskonten tragen ihr Anmeldedatum als Anker
// und waeren laengst "abgelaufen". Ein Schalter, der versehentlich greift,
// sperrt sie alle in einem Deploy aus. Und die zweite: ein freigeschaltetes
// Konto (dauerhaft oder befristet) ist fuer die Gates ein Abo — nichts ruht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);
delete process.env.COACH_PROBEZEIT_AKTIV;

const {
  PROBEZEIT_TAGE,
  HINWEIS_TAGE_VORHER,
  BESTAND_PROBEZEIT_TAGE,
  BESTAND_HINWEIS_TAGE_VORHER,
  PROBEZEIT_STICHTAG,
  SYNC_NACHLAUF_TAGE,
  FREISCHALTUNG_HINWEIS_TAGE,
  ERINNERUNG_AB_TAG,
  probezeitRegel,
  probezeitTageFuer,
  probezeitSperrtext,
  probezeitLage,
  probezeitAktiv,
  modellRuht,
  syncRuht,
  hinweisAnzeigen,
  probezeitText,
  probezeitFuer,
  probezeitSperre,
  syncRuhtFuer,
  probezeitCacheLeeren,
} = await import("../lib/probezeit.ts");
const { faelligeProbezeitMail, probezeitEndeMail } = await import("../lib/probezeitMail.ts");

const ohne = (p) =>
  readFileSync(new URL(p, import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("//") && !l.trimStart().startsWith("*"))
    .join("\n");

const AN = { COACH_PROBEZEIT_AKTIV: "1" };
const AUS = {};

// Abschluss am 1. September, 09:00 Zuerich — ein Bestandskonto (vor dem
// Stichtag vom 05.11.2026): fuer es gelten weiter 30 Tage und die Vorwarnung
// 7 Tage vorher. Ohne Registrierung zaehlt die Einrichtung (probezeitRegel).
const ANKER = { setupCompletedAt: new Date("2026-09-01T07:00:00Z"), timezone: "Europe/Zurich" };
const tag = (n) => {
  const d = new Date(Date.UTC(2026, 8, 1 + (n - 1)));
  return d.toISOString().slice(0, 10);
};

test("die Lage — Kalendertage in der Zone des Athleten (Bestandskonto, 30 Tage)", async (t) => {
  await t.test("Konstanten wie beschlossen (E5, D3a, D4a; 14 Tage seit dem Entscheid vom 04.11.2026)", () => {
    assert.equal(PROBEZEIT_TAGE, 14);
    assert.equal(HINWEIS_TAGE_VORHER, 3);
    assert.equal(BESTAND_PROBEZEIT_TAGE, 30);
    assert.equal(BESTAND_HINWEIS_TAGE_VORHER, 7);
    assert.equal(PROBEZEIT_STICHTAG.toISOString(), "2026-11-04T23:00:00.000Z", "Mitternacht in Zuerich (Winterzeit) am 5.11.");
    assert.equal(SYNC_NACHLAUF_TAGE, 14);
    assert.equal(FREISCHALTUNG_HINWEIS_TAGE, 7, "die Freischaltung ist keine Probezeit — ihre Vorwarnung bleibt bei 7 Tagen");
  });

  await t.test("Tag 1 ist der Tag des Abschlusses, Tag 22 ohne Hinweis", () => {
    const l1 = probezeitLage({ ...ANKER, heute: tag(1) });
    assert.equal(l1.status, "laeuft");
    assert.equal(l1.tag, 1);
    assert.equal(l1.verbleibend, 29);
    assert.equal(l1.hinweis, false);
    assert.equal(l1.endetAm, tag(30));
    assert.equal(probezeitLage({ ...ANKER, heute: tag(22) }).hinweis, false);
  });

  await t.test("ab Tag 23 der Hinweis mit 'noch 7 Tage', am letzten Tag 0", () => {
    const l23 = probezeitLage({ ...ANKER, heute: tag(23) });
    assert.equal(l23.status, "laeuft");
    assert.equal(l23.hinweis, true);
    assert.equal(l23.verbleibend, 7);
    assert.match(probezeitText(l23), /Noch 7 Tage Probezeit \(Tag 23 von 30\)/);
    const l30 = probezeitLage({ ...ANKER, heute: tag(30) });
    assert.equal(l30.status, "laeuft");
    assert.equal(l30.verbleibend, 0);
    assert.match(probezeitText(l30), /letzte Tag/);
  });

  await t.test("Tag 31 ist abgelaufen, der Sync laeuft noch 14 Tage", () => {
    const l31 = probezeitLage({ ...ANKER, heute: tag(31) });
    assert.equal(l31.status, "abgelaufen");
    assert.equal(l31.seitTagen, 1);
    assert.equal(l31.syncLaeuft, true);
    assert.equal(l31.syncBis, tag(44));
    assert.equal(probezeitLage({ ...ANKER, heute: tag(44) }).syncLaeuft, true, "Tag 44 ist der letzte Sync-Tag");
    const l45 = probezeitLage({ ...ANKER, heute: tag(45) });
    assert.equal(l45.status, "abgelaufen");
    assert.equal(l45.syncLaeuft, false);
    assert.match(probezeitText(l45), /der Sync ruht\. Hier siehst du den Stand bis 14\.10\.2026\.$/);
    assert.match(probezeitText(l31), /der Sync läuft noch bis 14\.10\.2026\.$/);
  });

  await t.test("ohne Abschluss laufen keine Probetage; ein Abo hat keine", () => {
    assert.equal(probezeitLage({ setupCompletedAt: null, heute: tag(5) }).status, "keine-einrichtung");
    assert.equal(probezeitLage({ setupCompletedAt: "kein datum", heute: tag(5) }).status, "keine-einrichtung");
    assert.equal(probezeitLage({ ...ANKER, heute: tag(40), aboAktiv: true }).status, "abo");
  });

  await t.test("die Zeitzone entscheidet ueber Tag 1 — nicht UTC", () => {
    // 22:30 UTC am 1.9. ist in Zuerich schon der 2.9.
    const spaet = new Date("2026-09-01T22:30:00Z");
    assert.equal(probezeitLage({ setupCompletedAt: spaet, timezone: "Europe/Zurich", heute: "2026-09-02" }).tag, 1);
    assert.equal(probezeitLage({ setupCompletedAt: spaet, timezone: "UTC", heute: "2026-09-02" }).tag, 2);
  });

  await t.test("ein Abschluss in der Zukunft (Uhr-Schiefstand) ist Tag 1, nicht Tag 0", () => {
    assert.equal(probezeitLage({ ...ANKER, heute: "2026-08-30" }).tag, 1);
  });

  await t.test("ISO-Strings aus der Datenbank werden wie Date gelesen", () => {
    assert.equal(probezeitLage({ setupCompletedAt: "2026-09-01T07:00:00.000Z", timezone: "Europe/Zurich", heute: tag(10) }).tag, 10);
  });
});

test("Freischaltung — ein Abo ohne Rechnung", async (t) => {
  // Bestandskonto: Anker 60 Tage alt, waere laengst abgelaufen.
  const alt = { ...ANKER, heute: tag(60) };

  await t.test("dauerhaft: nichts ruht, kein Hinweis, egal wie alt der Anker", () => {
    const l = probezeitLage({ ...alt, freiDauerhaft: true });
    assert.equal(l.status, "freigeschaltet");
    assert.equal(l.bis, null);
    assert.equal(modellRuht(l, AN), false);
    assert.equal(syncRuht(l, AN), false);
    assert.equal(hinweisAnzeigen(l, AN), false);
    assert.match(probezeitText(l), /dauerhaft/);
  });

  await t.test("befristet, 60 Tage: freigeschaltet, ohne Hinweis", () => {
    const l = probezeitLage({ ...alt, freiBis: new Date(`${tag(60 + 60)}T10:00:00Z`) });
    assert.equal(l.status, "freigeschaltet");
    assert.equal(l.bis, tag(120));
    assert.equal(l.verbleibend, 60);
    assert.equal(l.hinweis, false);
    assert.equal(hinweisAnzeigen(l, AN), false);
    assert.match(probezeitText(l), /Freigeschaltet bis .* \(noch 60 Tage\)/);
  });

  await t.test("die letzten 7 Tage kuendigen sich an, der letzte Tag zaehlt noch", () => {
    const l7 = probezeitLage({ ...alt, freiBis: new Date(`${tag(67)}T10:00:00Z`) });
    assert.equal(l7.verbleibend, 7);
    assert.equal(l7.hinweis, true);
    assert.equal(hinweisAnzeigen(l7, AN), true);
    assert.equal(hinweisAnzeigen(l7, AUS), false, "ohne Schalter kein Hinweis");
    assert.match(probezeitText(l7), /Gratiszugang endet in 7 Tagen/);
    const l0 = probezeitLage({ ...alt, freiBis: new Date(`${tag(60)}T10:00:00Z`) });
    assert.equal(l0.status, "freigeschaltet", "der letzte Tag ist einschliesslich");
    assert.equal(l0.verbleibend, 0);
    assert.match(probezeitText(l0), /endet heute/);
  });

  await t.test("abgelaufene Freischaltung: es gilt wieder der Anker — hier abgelaufen", () => {
    const l = probezeitLage({ ...alt, freiBis: new Date(`${tag(59)}T10:00:00Z`) });
    assert.equal(l.status, "abgelaufen");
    assert.equal(modellRuht(l, AN), true);
  });

  await t.test("nach einer abgelaufenen Freischaltung laeuft der Sync 14 Tage ab IHREM Ende — wie die Schluss-Mail sagt", () => {
    // Die Probezeit endete an Tag 30, die Freischaltung an Tag 59. Bis zum
    // 09.11.2026 zaehlte der Nachlauf ab Tag 30: der Sync ruhte sofort, die
    // Schluss-Mail versprach 14 Tage.
    const freiBis = new Date(`${tag(59)}T10:00:00Z`);
    const l = probezeitLage({ ...alt, freiBis });
    assert.equal(l.status, "abgelaufen");
    assert.equal(l.endetAm, tag(30), "die Probezeit bleibt die Probezeit");
    assert.equal(l.syncBis, tag(59 + SYNC_NACHLAUF_TAGE));
    assert.equal(l.syncLaeuft, true);
    assert.equal(syncRuht(l, AN), false);
    assert.equal(modellRuht(l, AN), true, "der Coach pausiert trotzdem");
    // Dieselbe Zahl wie in der Schluss-Mail.
    const mail = faelligeProbezeitMail({ lage: l, freiBis, timezone: "Europe/Zurich", heute: tag(60), stunde: 10 });
    assert.equal(mail?.art, "ende");
    assert.equal(mail.letzterTag, tag(59));
    const [j, m, d] = l.syncBis.split("-");
    assert.ok(probezeitEndeMail({ name: "X", letzterTag: mail.letzterTag, quelle: mail.quelle }).text.includes(`bis zum ${d}.${m}.${j} weiter ausgelesen`));

    const danach = probezeitLage({ ...ANKER, heute: tag(60 + SYNC_NACHLAUF_TAGE), freiBis });
    assert.equal(danach.syncLaeuft, false, "14 Tage nach dem letzten freien Tag ruht er");
    assert.equal(syncRuht(danach, AN), true);
    // Endete die Freischaltung VOR der Probezeit, zaehlt deren Ende wie bisher.
    const frueh = probezeitLage({ ...alt, freiBis: new Date(`${tag(10)}T10:00:00Z`) });
    assert.equal(frueh.syncBis, tag(30 + SYNC_NACHLAUF_TAGE));
  });

  await t.test("die Zeitzone gilt auch fuer das Ende: 23:30Z am 6.11. ist in Zuerich (Winterzeit, +1) schon der 7.11.", () => {
    const bis = new Date("2026-11-06T23:30:00Z");
    assert.equal(probezeitLage({ ...ANKER, heute: "2026-11-07", freiBis: bis }).status, "freigeschaltet");
    assert.equal(probezeitLage({ ...ANKER, heute: "2026-11-07", freiBis: bis, timezone: "UTC" }).status, "abgelaufen");
  });

  await t.test("Freischaltung schlaegt 'keine Einrichtung' — die Zeile auf /admin sagt dann das Wichtigere", () => {
    assert.equal(probezeitLage({ setupCompletedAt: null, heute: tag(1), freiDauerhaft: true }).status, "freigeschaltet");
  });

  await t.test("kaputte Werte sind keine Freischaltung", () => {
    assert.equal(probezeitLage({ ...alt, freiBis: "kein datum" }).status, "abgelaufen");
    assert.equal(probezeitLage({ ...alt, freiDauerhaft: false, freiBis: null }).status, "abgelaufen");
  });
});

test("ohne Schalter wirkt NICHTS — auch nicht bei 'abgelaufen'", async (t) => {
  const abgelaufen = probezeitLage({ ...ANKER, heute: tag(60) });
  const kurzVorEnde = probezeitLage({ ...ANKER, heute: tag(25) });
  await t.test("Schalter aus", () => {
    assert.equal(probezeitAktiv(AUS), false);
    assert.equal(modellRuht(abgelaufen, AUS), false);
    assert.equal(syncRuht(abgelaufen, AUS), false);
    assert.equal(hinweisAnzeigen(abgelaufen, AUS), false);
    assert.equal(hinweisAnzeigen(kurzVorEnde, AUS), false);
  });
  await t.test("Schalter an", () => {
    assert.equal(probezeitAktiv(AN), true);
    assert.equal(modellRuht(abgelaufen, AN), true);
    assert.equal(syncRuht(abgelaufen, AN), true);
    assert.equal(syncRuht(probezeitLage({ ...ANKER, heute: tag(35) }), AN), false, "im Nachlauf laeuft der Sync");
    assert.equal(hinweisAnzeigen(abgelaufen, AN), true);
    assert.equal(hinweisAnzeigen(kurzVorEnde, AN), true);
    assert.equal(hinweisAnzeigen(probezeitLage({ ...ANKER, heute: tag(10) }), AN), false);
    assert.equal(modellRuht(probezeitLage({ ...ANKER, heute: tag(30) }), AN), false, "am letzten Tag laeuft alles");
  });
  await t.test("nur der Wert '1' schaltet ein", () => {
    assert.equal(probezeitAktiv({ COACH_PROBEZEIT_AKTIV: "true" }), false);
    assert.equal(probezeitAktiv({ COACH_PROBEZEIT_AKTIV: "0" }), false);
  });
});

// ── 14 Tage ab dem 05.11.2026, der Bestand behaelt 30 ───────────────────────
//
// Fynn, 04.11.2026: "ändere den testzeitraum auf 14tagen. überall. alle die
// jetzt bereits im testzeitraum sind, behalten ihre 30 tage". Per Rueckfrage:
// Vorwarnung 3 Tage vor dem Ende, Bonus einer Einladung bleibt 30 (44 statt 14).
// An diesem Tag standen drei Konten in der Probezeit, an Tag 8, 18 und 24 von
// 30 — mit 14 Tagen waeren zwei davon im selben Deploy abgelaufen.

// Ein neues Konto: registriert und eingerichtet am 10. November.
const NEU = { registriertAm: new Date("2026-11-10T07:30:00Z"), setupCompletedAt: new Date("2026-11-10T08:00:00Z"), timezone: "Europe/Zurich" };
const neuTag = (n) => new Date(Date.UTC(2026, 10, 10 + (n - 1))).toISOString().slice(0, 10);

test("14 Tage fuer neue Konten, 30 fuer den Bestand", async (t) => {
  await t.test("neues Konto: Tag 1 von 14, kein Hinweis bis Tag 10", () => {
    const l1 = probezeitLage({ ...NEU, heute: neuTag(1) });
    assert.equal(l1.status, "laeuft");
    assert.equal(l1.laenge, 14);
    assert.equal(l1.verbleibend, 13);
    assert.equal(l1.endetAm, neuTag(14));
    assert.equal(l1.hinweis, false);
    const l10 = probezeitLage({ ...NEU, heute: neuTag(10) });
    assert.equal(l10.hinweis, false, "4 Tage vor dem Ende noch kein Countdown");
    assert.match(probezeitText(l10), /Noch 4 Tage Probezeit \(Tag 10 von 14\)/);
  });

  await t.test("ab Tag 11 der Hinweis mit 'noch 3 Tage', Tag 14 ist der letzte", () => {
    const l11 = probezeitLage({ ...NEU, heute: neuTag(11) });
    assert.equal(l11.hinweis, true);
    assert.equal(l11.verbleibend, 3);
    assert.equal(hinweisAnzeigen(l11, AN), true);
    assert.match(probezeitText(l11), /Noch 3 Tage Probezeit \(Tag 11 von 14\)/);
    const l14 = probezeitLage({ ...NEU, heute: neuTag(14) });
    assert.equal(l14.status, "laeuft");
    assert.equal(l14.verbleibend, 0);
    assert.equal(modellRuht(l14, AN), false, "am letzten Tag laeuft alles");
  });

  await t.test("Tag 15 ist abgelaufen, der Sync laeuft noch 14 Tage", () => {
    const l15 = probezeitLage({ ...NEU, heute: neuTag(15) });
    assert.equal(l15.status, "abgelaufen");
    assert.equal(l15.seitTagen, 1);
    assert.equal(l15.syncBis, neuTag(28));
    assert.equal(modellRuht(l15, AN), true);
    assert.equal(syncRuht(l15, AN), false);
    assert.equal(syncRuht(probezeitLage({ ...NEU, heute: neuTag(29) }), AN), true);
  });

  await t.test("die drei Probezeiten vom 04.11.2026 laufen weiter wie vereinbart", () => {
    // Registrierung und Abschluss wie in der Produktion (Ortszeit Zuerich).
    const am = (iso) => new Date(iso);
    const heute = "2026-11-04";
    const tag24 = probezeitLage({ registriertAm: am("2026-10-12T17:42:00Z"), setupCompletedAt: am("2026-10-12T18:08:00Z"), timezone: "Europe/Zurich", heute });
    assert.deepEqual([tag24.status, tag24.tag, tag24.laenge, tag24.verbleibend, tag24.hinweis], ["laeuft", 24, 30, 6, true]);
    const tag18 = probezeitLage({ registriertAm: am("2026-10-18T05:23:00Z"), setupCompletedAt: am("2026-10-18T05:37:00Z"), timezone: "Europe/Zurich", heute });
    assert.deepEqual([tag18.status, tag18.tag, tag18.laenge, tag18.hinweis], ["laeuft", 18, 30, false]);
    assert.equal(tag18.endetAm, "2026-11-16");
    const tag8 = probezeitLage({ registriertAm: am("2026-10-28T16:24:00Z"), setupCompletedAt: am("2026-10-28T17:10:00Z"), timezone: "Europe/Zurich", heute });
    assert.deepEqual([tag8.status, tag8.tag, tag8.laenge], ["laeuft", 8, 30]);
  });

  await t.test("registriert vor dem Stichtag, eingerichtet danach: 30 Tage (dem AGB mit 30 Tagen zugestimmt)", () => {
    const l = probezeitLage({ registriertAm: new Date("2026-10-18T10:21:00Z"), setupCompletedAt: new Date("2026-11-20T09:00:00Z"), timezone: "Europe/Zurich", heute: "2026-11-30" });
    assert.equal(l.laenge, 30);
    assert.equal(l.tag, 11);
    assert.equal(l.hinweis, false, "11 von 30: die Vorwarnung kommt wie bisher erst 7 Tage vor dem Ende");
  });

  await t.test("die Grenze ist Mitternacht in Zuerich: 23:59:59 am 4.11. Bestand, 00:00 am 5.11. neu", () => {
    assert.deepEqual(probezeitRegel({ registriertAm: new Date("2026-11-04T22:59:59Z") }), { tage: 30, hinweisTage: 7, bestand: true });
    assert.deepEqual(probezeitRegel({ registriertAm: new Date("2026-11-04T23:00:00Z") }), { tage: 14, hinweisTage: 3, bestand: false });
    assert.equal(probezeitRegel({ registriertAm: "2026-11-04T22:59:59.000Z" }).bestand, true, "ISO aus der Datenbank wie ein Date");
  });

  await t.test("die Registrierung entscheidet; nur ohne sie zaehlt die Einrichtung; ohne beides die neue Regel", () => {
    // Real kommt die Einrichtung nie vor der Registrierung — gefragt ist, welche Angabe gilt.
    assert.equal(probezeitRegel({ registriertAm: new Date("2026-11-10T08:00:00Z"), setupCompletedAt: new Date("2026-09-01T08:00:00Z") }).tage, 14);
    assert.equal(probezeitRegel({ registriertAm: null, setupCompletedAt: new Date("2026-09-01T08:00:00Z") }).tage, 30);
    assert.equal(probezeitRegel({ registriertAm: "kein datum", setupCompletedAt: new Date("2026-09-01T08:00:00Z") }).tage, 30);
    assert.equal(probezeitRegel({ registriertAm: null, setupCompletedAt: new Date("2026-11-10T08:00:00Z") }).tage, 14);
    assert.equal(probezeitRegel({}).tage, 14);
  });

  await t.test("Einladung: 44 statt 14, die Vorwarnung 3 Tage vor dem Ende — der Bestand mit Einladung behaelt 60", () => {
    const l11 = probezeitLage({ ...NEU, bonusTage: 30, heute: neuTag(11) });
    assert.equal(l11.laenge, 44);
    assert.equal(l11.hinweis, false, "an Tag 11 von 44 kein Countdown");
    const l41 = probezeitLage({ ...NEU, bonusTage: 30, heute: neuTag(41) });
    assert.equal(l41.hinweis, true);
    assert.equal(l41.verbleibend, 3);
    assert.equal(probezeitLage({ ...ANKER, bonusTage: 30, heute: tag(10) }).laenge, 60);
  });

  await t.test("probezeitTageFuer: die ganze Probezeit eines Kontos, ein unsinniger Bonus verkuerzt nie", () => {
    assert.equal(probezeitTageFuer(NEU), 14);
    assert.equal(probezeitTageFuer({ ...NEU, bonusTage: 30 }), 44);
    assert.equal(probezeitTageFuer({ ...NEU, bonusTage: -5 }), 14);
    assert.equal(probezeitTageFuer({ ...NEU, bonusTage: "abc" }), 14);
    assert.equal(probezeitTageFuer(ANKER), 30);
    assert.equal(probezeitTageFuer({ setupCompletedAt: null, registriertAm: null }), 14, "ein Konto ohne Angaben bekommt das heutige Angebot");
  });

  await t.test("der Sperrtext nennt die eigene Laenge — und ohne sie keine Zahl", () => {
    assert.match(probezeitSperrtext(14), /^Deine 14 Tage Probezeit sind vorbei\. /);
    assert.match(probezeitSperrtext(30), /^Deine 30 Tage Probezeit sind vorbei\. /);
    assert.match(probezeitSperrtext(null), /^Deine Probezeit ist vorbei\. /);
    assert.match(probezeitSperrtext(14), /\/abo\)\.$/);
  });
});

// ── Die Gates ueber die echten Funktionen und die echte Datenbank ─────────

const { db } = await import("../db/index.ts");
const { users, athleteProfiles, mcpKonten } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { darfChatten, darfProaktiv } = await import("../lib/budget.ts");
const { setzeProbezeitFreischaltung } = await import("../lib/repo.ts");

const vorTagen = (n) => new Date(Date.now() - n * 86_400_000);

// Die Registrierung entscheidet ueber 14 oder 30 Tage (probezeitRegel). Fest
// gesetzt, sonst haengt das Ergebnis am Tag des Testlaufs: ab dem 05.11.2026
// bekaeme ein frisch angelegtes Konto 14 Tage.
const BESTAND_REGISTRIERT = new Date("2026-10-01T08:00:00Z");
const NEU_REGISTRIERT = new Date("2026-11-10T08:00:00Z");

async function konto(setupVorTagen, extra = {}, registriert = BESTAND_REGISTRIERT) {
  const [u] = await db
    .insert(users)
    .values({ email: `probe-${randomUUID()}@test.local`, name: "Probe", createdAt: registriert })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({
    userId: u.id,
    sport: "laufsport",
    level: "amateur",
    coachIntroCompleted: true,
    timezone: "Europe/Zurich",
    setupCompletedAt: setupVorTagen == null ? null : vorTagen(setupVorTagen),
    ...extra,
  });
  return u.id;
}

test("die Gates: Chat, proaktiv, Sync — mit und ohne Schalter", async (t) => {
  const laengstVorbei = await konto(60);
  const imNachlauf = await konto(35);
  const mittendrin = await konto(10);
  const ohneEinrichtung = await konto(null);
  const dauerhaftFrei = await konto(60, { probezeitFreiDauerhaft: true });
  const befristetFrei = await konto(60, { probezeitFreiBis: vorTagen(-60) });
  const freiAbgelaufen = await konto(60, { probezeitFreiBis: vorTagen(1) });
  // Sniixx in KI-Apps haelt den Sync am Leben (lib/mcp/zugang.ts mcpHaeltSyncWach).
  const mitKiAbo = await konto(60);
  const mitKiProbe = await konto(60);
  const kiProbeVorbei = await konto(60);
  const alle = [laengstVorbei, imNachlauf, mittendrin, ohneEinrichtung, dauerhaftFrei, befristetFrei, freiAbgelaufen, mitKiAbo, mitKiProbe, kiProbeVorbei];
  t.after(async () => {
    for (const uid of alle) await db.delete(users).where(eq(users.id, uid));
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  });

  await t.test("Schalter aus: alles erlaubt, keine Abfrage noetig", async () => {
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
    assert.equal(await probezeitFuer(laengstVorbei), null, "ohne Schalter gibt es keine Lage — und keine Abfrage");
    assert.equal((await darfChatten(laengstVorbei)).erlaubt, true);
    assert.equal((await darfProaktiv(laengstVorbei, "briefing")).erlaubt, true);
    assert.equal(await syncRuhtFuer(laengstVorbei), false);
  });

  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();

  await t.test("Schalter an, 60 Tage vorbei: Chat und proaktiv gesperrt, Sync ruht", async () => {
    const chat = await darfChatten(laengstVorbei);
    assert.equal(chat.erlaubt, false);
    assert.equal(chat.nachricht, probezeitSperrtext(30));
    const pro = await darfProaktiv(laengstVorbei, "briefing");
    assert.equal(pro.erlaubt, false);
    assert.match(pro.nachricht, /Probezeit abgelaufen — briefing/);
    assert.equal(await syncRuhtFuer(laengstVorbei), true);
    assert.equal((await probezeitSperre(laengstVorbei))?.status, "abgelaufen");
  });

  await t.test("60 Tage vorbei, aber Sniixx in KI-Apps: der Sync laeuft, der Coach bleibt still", async () => {
    await db.insert(mcpKonten).values([
      { userId: mitKiAbo, probeAb: vorTagen(40), aboStatus: "active", aboBis: vorTagen(-20), aboPlan: "monat", aboKuendigt: false },
      { userId: mitKiProbe, probeAb: vorTagen(2) },
      { userId: kiProbeVorbei, probeAb: vorTagen(20) },
    ]);
    probezeitCacheLeeren();
    assert.equal(await syncRuhtFuer(mitKiAbo), false, "Abo fuer KI-Apps: die KI-App braucht frische Daten");
    assert.equal((await darfChatten(mitKiAbo)).erlaubt, false, "der Coach pausiert trotzdem");
    assert.equal((await darfProaktiv(mitKiAbo, "plan")).erlaubt, false, "und plant nichts");
    assert.equal(await syncRuhtFuer(mitKiProbe), false, "Probezeit fuer KI-Apps: der Sync laeuft");
    assert.equal(await syncRuhtFuer(kiProbeVorbei), true, "Probezeit fuer KI-Apps vorbei: der Sync ruht wieder");
  });

  await t.test("der Gesundheitsalarm ist NICHT ausgenommen (Entscheid 07.09.2026)", async () => {
    const alarm = await darfProaktiv(laengstVorbei, "alert");
    assert.equal(alarm.erlaubt, false);
    assert.match(alarm.nachricht, /Probezeit abgelaufen — alert/);
  });

  await t.test("35 Tage: Modell gesperrt, Sync laeuft noch (D3a: 14 Tage Nachlauf)", async () => {
    assert.equal((await darfChatten(imNachlauf)).erlaubt, false);
    assert.equal(await syncRuhtFuer(imNachlauf), false);
  });

  await t.test("Tag 10: alles erlaubt", async () => {
    assert.equal((await darfChatten(mittendrin)).erlaubt, true);
    assert.equal((await darfProaktiv(mittendrin, "briefing")).erlaubt, true);
    assert.equal(await syncRuhtFuer(mittendrin), false);
    assert.equal((await probezeitFuer(mittendrin))?.status, "laeuft");
  });

  await t.test("ohne Abschluss laufen keine Probetage — nichts gesperrt", async () => {
    assert.equal((await darfChatten(ohneEinrichtung)).erlaubt, true);
    assert.equal((await probezeitFuer(ohneEinrichtung))?.status, "keine-einrichtung");
  });

  await t.test("dauerhaft freigeschaltet, Anker 60 Tage alt: alles erlaubt, Sync laeuft", async () => {
    assert.equal((await darfChatten(dauerhaftFrei)).erlaubt, true);
    assert.equal((await darfProaktiv(dauerhaftFrei, "briefing")).erlaubt, true);
    assert.equal((await darfProaktiv(dauerhaftFrei, "alert")).erlaubt, true);
    assert.equal(await syncRuhtFuer(dauerhaftFrei), false);
    assert.equal((await probezeitFuer(dauerhaftFrei))?.status, "freigeschaltet");
  });

  await t.test("befristet freigeschaltet (60 Tage): erlaubt — abgelaufene Frist: gesperrt", async () => {
    assert.equal((await darfChatten(befristetFrei)).erlaubt, true);
    assert.equal((await probezeitFuer(befristetFrei))?.status, "freigeschaltet");
    assert.equal((await darfChatten(freiAbgelaufen)).erlaubt, false);
    assert.equal((await probezeitFuer(freiAbgelaufen))?.status, "abgelaufen");
  });

  await t.test("setzeProbezeitFreischaltung: dauerhaft loescht das Datum, aufheben loescht beides", async () => {
    await setzeProbezeitFreischaltung(befristetFrei, { dauerhaft: true, bis: new Date() });
    let [z] = await db.select({ d: athleteProfiles.probezeitFreiDauerhaft, b: athleteProfiles.probezeitFreiBis }).from(athleteProfiles).where(eq(athleteProfiles.userId, befristetFrei));
    assert.equal(z.d, true);
    assert.equal(z.b, null);
    await setzeProbezeitFreischaltung(befristetFrei, { dauerhaft: false, bis: null });
    [z] = await db.select({ d: athleteProfiles.probezeitFreiDauerhaft, b: athleteProfiles.probezeitFreiBis }).from(athleteProfiles).where(eq(athleteProfiles.userId, befristetFrei));
    assert.equal(z.d, false);
    assert.equal(z.b, null);
    probezeitCacheLeeren();
    assert.equal((await darfChatten(befristetFrei)).erlaubt, false, "ohne Freischaltung gilt der alte Anker: gesperrt");
  });

  await t.test("ein unbekanntes Konto sperrt nichts", async () => {
    assert.equal(await probezeitFuer(randomUUID()), null);
  });
});

test("die Gates mit der Registrierung aus der Datenbank: 14 Tage neu, 30 im Bestand", async (t) => {
  // Ein neues Konto mit Abschluss vor 20 Tagen ist echt nicht moeglich (die
  // Einrichtung kommt nach der Registrierung) — hier zeigt es, dass die
  // Registrierung aus users.created_at gelesen wird und vor der Einrichtung zaehlt.
  const neuAbgelaufen = await konto(20, {}, NEU_REGISTRIERT);
  const neuOhneSync = await konto(30, {}, NEU_REGISTRIERT);
  const neuMittendrin = await konto(5, {}, NEU_REGISTRIERT);
  const bestandTag21 = await konto(20);
  const alle = [neuAbgelaufen, neuOhneSync, neuMittendrin, bestandTag21];
  process.env.COACH_PROBEZEIT_AKTIV = "1";
  probezeitCacheLeeren();
  t.after(async () => {
    for (const uid of alle) await db.delete(users).where(eq(users.id, uid));
    delete process.env.COACH_PROBEZEIT_AKTIV;
    probezeitCacheLeeren();
  });

  await t.test("neu, Tag 21 von 14: Chat gesperrt mit '14 Tage', der Sync laeuft noch", async () => {
    const lage = await probezeitFuer(neuAbgelaufen);
    assert.equal(lage?.status, "abgelaufen");
    assert.equal(lage?.laenge, 14);
    const chat = await darfChatten(neuAbgelaufen);
    assert.equal(chat.erlaubt, false);
    assert.equal(chat.nachricht, probezeitSperrtext(14));
    assert.equal(await syncRuhtFuer(neuAbgelaufen), false);
  });

  await t.test("neu, Tag 31 von 14: der Sync ruht (14 Tage Nachlauf vorbei)", async () => {
    assert.equal(await syncRuhtFuer(neuOhneSync), true);
  });

  await t.test("neu, Tag 6 von 14: alles erlaubt", async () => {
    const lage = await probezeitFuer(neuMittendrin);
    // Die Tagesnummer selbst rechnet der Test oben; hier zaehlt, welche Regel aus der Datenbank kommt.
    assert.deepEqual([lage?.status, lage?.laenge], ["laeuft", 14]);
    assert.equal((await darfChatten(neuMittendrin)).erlaubt, true);
  });

  await t.test("Bestand, Tag 21: laeuft weiter, Tag 21 von 30", async () => {
    const lage = await probezeitFuer(bestandTag21);
    assert.deepEqual([lage?.status, lage?.laenge], ["laeuft", 30]);
    assert.equal((await darfChatten(bestandTag21)).erlaubt, true);
  });

  await t.test("trichter_lesen der Marketing-Rollen zaehlt an derselben Lage — Tag 15 eines neuen Kontos ist vorbei", async () => {
    const { zaehleProbezeit, werkzeugeFuer } = await import("../lib/marketing/werkzeuge.ts");
    const heute = "2026-11-24";
    const lagen = [
      probezeitLage({ ...NEU, heute: "2026-11-21" }), // neu, Tag 12 von 14: laeuft, endet bald
      probezeitLage({ ...NEU, heute }), // neu, Tag 15 von 14: vorbei (die alte SQL zaehlte "Einrichtung in den letzten 30 Tagen")
      probezeitLage({ ...ANKER, heute: tag(18) }), // Bestand, Tag 18 von 30: laeuft
      probezeitLage({ ...ANKER, heute: tag(25) }), // Bestand, Tag 25 von 30: laeuft, endet bald
      probezeitLage({ ...ANKER, heute: tag(40), aboAktiv: true }),
      probezeitLage({ setupCompletedAt: null, registriertAm: null, heute }),
    ];
    assert.deepEqual(zaehleProbezeit(lagen), { laeuft: 3, endetBald: 2, abgelaufen: 1 });
    // Und das Werkzeug selbst laeuft gegen die Datenbank durch (Join auf users).
    const w = werkzeugeFuer("lebenszyklus", 0, "takt").find((x) => x.definition.name === "trichter_lesen");
    const text = await w.ausfuehren({}, { jetzt: new Date() });
    assert.match(text, /- in der Probezeit \(kein Abo, keine Freischaltung\): \d+, davon endet sie in den nächsten 7 Tagen bei \d+/);
    assert.doesNotMatch(text, /letzten 30 Tagen/);
  });

  await t.test("die Mail-Kandidaten tragen die Registrierung mit", async () => {
    const { leseProbezeitKandidaten } = await import("../lib/repo.ts");
    const k = (await leseProbezeitKandidaten()).find((x) => x.userId === neuAbgelaufen);
    assert.equal(k?.registriertAm?.toISOString(), NEU_REGISTRIERT.toISOString());
  });
});

test("Verdrahtung (Waechter)", async (t) => {
  await t.test("beide Budget-Gates fragen die Probezeit — und zwar VOR der Alarm-Ausnahme", () => {
    const b = ohne("../lib/budget.ts");
    assert.equal((b.match(/await probezeitSperre\(userId\)/g) ?? []).length, 2, "darfChatten und darfProaktiv");
    const proaktiv = b.indexOf("export async function darfProaktiv(");
    const sperre = b.indexOf("await probezeitSperre(userId)", proaktiv);
    const geschuetzt = b.indexOf("if (istGeschuetzt(label)) return", proaktiv);
    assert.ok(proaktiv >= 0 && sperre > proaktiv && geschuetzt > sperre, "die Probezeit-Sperre muss VOR der Alarm-Ausnahme stehen (Entscheid 07.09.2026)");
  });
  await t.test("der Gesundheitsalarm haelt die Sperre ein, bevor er den Tag reserviert", () => {
    // Bis zum 16.11.2026 nahm healthAlert nur die Budget-Lage aus darfProaktiv und
    // pruefte `erlaubt` nicht: ein Konto bekam sechs Tage nach dem Ende der Probezeit
    // einen Alarm samt Rueckfrage, und der Alarm baute seinen Plan um.
    const a = ohne("../lib/healthAlert.ts");
    const frage = a.indexOf('await darfProaktiv(userId, "alert")');
    const ab = a.indexOf('if (!entscheid.erlaubt) return { sent: false, grund: "ausgesetzt" };', frage);
    const modell = a.indexOf("await routeFuerAthlet(", frage);
    const claim = a.indexOf("await claimNotification(userId", frage);
    assert.ok(frage >= 0 && ab > frage, "die Absage von darfProaktiv wird nicht geprueft");
    assert.ok(ab < modell && ab < claim, "die Absage kommt erst nach Modellwahl oder Reservierung");
  });
  await t.test("jedes Etikett eines Modellaufrufs im Alarm steht auf der Schutzliste des Budgets", () => {
    // Pruefer 16.11.2026: darfProaktiv fragt mit "alert", der Modellaufruf traegt "alarm".
    // Stand nur "alert" auf der Liste, scheiterte der Alarm an Notbremse und Gesamtgrenze.
    const a = ohne("../lib/healthAlert.ts");
    const b = ohne("../lib/budget.ts");
    const liste = /const GESCHUETZT = new Set\(\[([^\]]*)\]\)/.exec(b);
    assert.ok(liste, "GESCHUETZT nicht gefunden");
    const geschuetzt = new Set([...liste[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]));
    const etiketten = [...a.matchAll(/\blabel: "([^"]+)"/g)].map((m) => m[1]);
    assert.ok(etiketten.length > 0, "kein Modellaufruf mit Etikett im Alarm gefunden");
    for (const e of etiketten) assert.ok(geschuetzt.has(e), `Etikett «${e}» des Alarms ist nicht geschuetzt`);
    assert.ok(geschuetzt.has("alert"), "darfProaktiv fragt mit «alert»");
  });
  await t.test("der Hintergrund-Sync fragt die Probezeit als Erstes", () => {
    const s = ohne("../lib/sync.ts");
    const kopf = s.indexOf("): Promise<SyncAllResult> {");
    const ruht = s.indexOf("await syncRuhtFuer(userId)", kopf);
    const verbindungen = s.indexOf("await getConnections(userId)", kopf);
    assert.ok(kopf >= 0 && ruht > kopf && ruht < verbindungen, "syncRuhtFuer steht nicht vor dem Laden der Verbindungen");
  });
  await t.test("der Anker aus der Datenbank traegt die Freischaltung", () => {
    const r = ohne("../lib/repo.ts");
    const fn = r.indexOf("export async function leseProbezeitAnker(");
    const block = r.slice(fn, r.indexOf("\n}\n", fn));
    assert.match(block, /probezeitFreiBis/);
    assert.match(block, /probezeitFreiDauerhaft/);
  });
  await t.test("Anker, Mail-Kandidaten und /admin lesen die Registrierung (14 oder 30 Tage)", () => {
    const r = ohne("../lib/repo.ts");
    for (const name of ["leseProbezeitAnker", "leseProbezeitKandidaten", "getBackendUeberblick", "ladeKontenFuerAdmin"]) {
      const fn = r.indexOf(`export async function ${name}(`);
      assert.ok(fn >= 0, `${name} fehlt`);
      const block = r.slice(fn, r.indexOf("\n}\n", fn));
      assert.match(block, /registriertAm: users\.createdAt/, `${name} liest users.created_at nicht`);
    }
  });
  await t.test("jeder Aufruf von probezeitLage mit eigenem Anker gibt die Registrierung mit", () => {
    // tsc verlangt das Feld schon; npm test laeuft aber ohne Typpruefung.
    const dateien = [];
    const sammle = (dir) => {
      for (const name of readdirSync(dir)) {
        const pfad = `${dir}/${name}`;
        if (statSync(pfad).isDirectory()) sammle(pfad);
        else if (/\.(ts|tsx)$/.test(name)) dateien.push(pfad);
      }
    };
    const wurzel = fileURLToPath(new URL("..", import.meta.url));
    for (const d of ["app", "lib", "components"]) sammle(fileURLToPath(new URL(`../${d}`, import.meta.url)));
    let geprueft = 0;
    for (const datei of dateien) {
      const text = readFileSync(datei, "utf8");
      for (const m of text.matchAll(/probezeitLage\(\{/g)) {
        let tiefe = 0;
        let ende = m.index + "probezeitLage".length;
        for (; ende < text.length; ende++) {
          if (text[ende] === "(") tiefe++;
          else if (text[ende] === ")" && --tiefe === 0) break;
        }
        geprueft++;
        assert.match(text.slice(m.index, ende), /registriertAm/, `${datei.slice(wurzel.length)}: probezeitLage ohne registriertAm`);
      }
    }
    assert.ok(geprueft >= 5, `nur ${geprueft} Aufrufe gefunden — sucht der Waechter noch am richtigen Ort?`);
  });
  await t.test("ob der Sync eines Athleten ruht, fragen nur syncRuhtFuer und syncRuhtBei", () => {
    // `syncRuht` allein kennt Sniixx in KI-Apps nicht: damit schwieg die Meldung ueber
    // eine ausgefallene Quelle bei einem Abo fuer KI-Apps, obwohl der Sync lief (17.11.2026).
    const dateien = [];
    const sammle = (dir) => {
      for (const name of readdirSync(dir)) {
        const pfad = `${dir}/${name}`;
        if (statSync(pfad).isDirectory()) sammle(pfad);
        else if (/\.(ts|tsx)$/.test(name)) dateien.push(pfad);
      }
    };
    const wurzel = fileURLToPath(new URL("..", import.meta.url));
    for (const d of ["app", "lib", "components"]) sammle(fileURLToPath(new URL(`../${d}`, import.meta.url)));
    const roh = dateien
      .map((d) => d.slice(wurzel.length))
      .filter((d) => d !== "lib/probezeit.ts")
      .filter((d) => /\bsyncRuht\(/.test(ohne(`../${d}`)));
    assert.deepEqual(roh, [], "syncRuht( direkt aufgerufen — syncRuhtFuer oder syncRuhtBei nehmen");
    assert.match(ohne("../lib/quellenAusfall.ts"), /syncRuhtBei\(p\.userId, lage, env\)/);
  });
  await t.test("die AGB nennen beide Regeln, mit dem Stichtag aus dem Code", () => {
    const agb = readFileSync(new URL("../content/agb.md", import.meta.url), "utf8");
    const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
    const [jahr, monat, tagNr] = PROBEZEIT_STICHTAG.toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }).split("-").map(Number);
    const datum = `${tagNr}. ${MONATE[monat - 1]} ${jahr}`;
    assert.match(agb, new RegExp(`\\*\\*${PROBEZEIT_TAGE} Tage kostenlos und im vollen Umfang\\*\\*`));
    assert.ok(agb.includes(`Hast du dein Konto vor dem ${datum} eröffnet, dauert deine Probezeit wie damals vereinbart ${BESTAND_PROBEZEIT_TAGE} Tage`), `die AGB nennen den Stichtag ${datum} nicht`);
    // Seit dem 27.11.2026 zaehlt der Balken ueber jeder Seite die Restzeit ab
    // Tag 5 herunter, fuer jede Laenge (ERINNERUNG_AB_TAG). Bis dahin nannten
    // die AGB Tag 11, im Bestand Tag 23 und bei einem Aktionscode drei Tage
    // vor dem Ende: den Tag der Vorwarnung, der damals auch der Tag der Anzeige war.
    assert.ok(agb.includes(`Ab dem ${ERINNERUNG_AB_TAG}. Tag zeigt die App, wie lange sie noch läuft.`), "die AGB nennen den Tag des Erinnerungsbalkens nicht");
    assert.doesNotMatch(agb, /zeigt die Restzeit ab|Ab dem (11|23)\. Tag zeigt/, "die AGB nennen fuer die Restzeit noch einen spaeteren Tag");
  });
  await t.test("/abo nennt die Probezeit des Kontos, nicht das heutige Angebot", () => {
    // Sonst stuende ueber "Tag 18 von 30" eines Bestandskontos "14 Tage Probezeit".
    const a = ohne("../app/abo/page.tsx");
    assert.match(a, /const eigeneTage = probezeitTageFuer\(lageAnker\)/);
    assert.match(a, /\{eigeneTage\} Tage Probezeit ohne Karte/);
    assert.doesNotMatch(a, /\{PROBEZEIT_TAGE\} Tage Probezeit ohne Karte/);
  });
  await t.test("das Dashboard zeigt die Restlaufzeit nur ueber hinweisAnzeigen", () => {
    const p = ohne("../app/page.tsx");
    assert.match(p, /hinweisAnzeigen\(probezeit\)/);
    // Seit dem 16.11.2026 mit dem Sync fuer KI-Apps (lib/mcp/zugang.ts mcpHaeltSyncWach).
    assert.match(p, /probezeitText\(probezeit, \{ syncFuerKiApps \}\)/);
  });
  await t.test("/admin zeigt die Lage samt Freischaltung, nennt den Schalterzustand und kann sie setzen", () => {
    const a = ohne("../app/admin/page.tsx");
    assert.match(a, /probezeitText\(pz\)/);
    assert.match(a, /probezeitAktiv\(\)/);
    assert.match(a, /freiBis: \w+\.probezeitFreiBis/);
    assert.match(a, /freiDauerhaft: \w+\.probezeitFreiDauerhaft/);
    assert.match(a, /setzeFreischaltungAction/);
  });
  await t.test("DEPLOYMENT.md kennt den Schalter", () => {
    assert.match(readFileSync(new URL("../../DEPLOYMENT.md", import.meta.url), "utf8"), /COACH_PROBEZEIT_AKTIV/);
  });
});
