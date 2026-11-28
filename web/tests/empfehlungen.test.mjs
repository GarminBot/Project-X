// Empfehlungsprogramm, Probezeit-Anrechnung und der Ausbau des Einladungszwangs.
//
// Der Kern dieser Datei sind die Regeln, die ueber GELD entscheiden — sie
// werden AUSGEFUEHRT, nicht im Quelltext gesucht. Ein Waechter, der die
// Anwesenheit eines Strings misst statt seiner Wirkung, haelt nichts (siehe
// lib/signupSchema.ts, 09.09.2026).

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";

const { probezeitLage, testphaseTage, PROBEZEIT_TAGE, BESTAND_PROBEZEIT_TAGE, BESTAND_HINWEIS_TAGE_VORHER, HINWEIS_TAGE_VORHER } = await import("../lib/probezeit.ts");
const { istEchteZahlung } = await import("../lib/stripeWebhook.ts");

// Eingerichtet am 1.9.2026 — ein Bestandskonto mit 30 Tagen (lib/probezeit.ts,
// Bestandsschutz vom 04.11.2026). NEU ist ein Konto von nach dem Stichtag: 14 Tage.
const ANKER = { setupCompletedAt: "2026-09-01T08:00:00Z", timezone: "Europe/Zurich" };
const NEU = { registriertAm: "2026-11-10T07:00:00Z", setupCompletedAt: "2026-11-10T08:00:00Z", timezone: "Europe/Zurich" };

// ── DIE PROBEZEIT MIT BONUS ────────────────────────────────────────────────

test("Bestand ohne Bonus bleibt wie bisher: Tag 12 von 30", () => {
  const l = probezeitLage({ ...ANKER, heute: "2026-09-12" });
  assert.equal(l.status, "laeuft");
  assert.equal(l.tag, 12);
  assert.equal(l.laenge, BESTAND_PROBEZEIT_TAGE);
  assert.equal(l.verbleibend, 18);
  assert.equal(l.endetAm, "2026-09-30");
});

test("mit 30 Bonustagen wird aus 30 eine 60 — dieselbe Probezeit, nur laenger", () => {
  const l = probezeitLage({ ...ANKER, bonusTage: 30, heute: "2026-09-12" });
  assert.equal(l.status, "laeuft");
  assert.equal(l.tag, 12);
  assert.equal(l.laenge, 60);
  assert.equal(l.verbleibend, 48);
  assert.equal(l.endetAm, "2026-10-30");
});

test("an Tag 45 von 60 laeuft die Probezeit noch — ohne Bonus waere sie laengst abgelaufen", () => {
  const mit = probezeitLage({ ...ANKER, bonusTage: 30, heute: "2026-10-15" });
  assert.equal(mit.status, "laeuft");
  assert.equal(mit.tag, 45);
  const ohne = probezeitLage({ ...ANKER, heute: "2026-10-15" });
  assert.equal(ohne.status, "abgelaufen");
});

test("der Hinweis haengt an der RESTZEIT, nicht an der Tagesnummer", () => {
  // Ohne diese Regel saehe ein 60-Tage-Konto die Warnung an Tag 23 — also 37
  // Tage vor dem Ende.
  const anTag23 = probezeitLage({ ...ANKER, bonusTage: 30, heute: "2026-09-23" });
  assert.equal(anTag23.hinweis, false, "Tag 23 von 60 ist kein Grund fuer eine Warnung");
  const spaet = probezeitLage({ ...ANKER, bonusTage: 30, heute: "2026-10-23" });
  assert.equal(spaet.verbleibend, BESTAND_HINWEIS_TAGE_VORHER);
  assert.equal(spaet.hinweis, true);
});

test("Einladung seit dem 28.11.2026: die Probezeit bleibt 14, die 15 Tage kommen beim Abschluss", async () => {
  // Fynn: „die andere person soll die 15 tage erst bekommen wenn sie ein abo
  // abgeschlossen hat nicht schon vorher“.
  const { BONUS_TAGE } = await import("../lib/empfehlungen.ts");
  assert.equal(BONUS_TAGE, 15);
  const l = probezeitLage({ ...NEU, heute: "2026-11-19" });
  assert.equal(l.laenge, 14, "eine Einladung verlängert die Probezeit nicht mehr");
  assert.equal(l.tag, 10);
  assert.equal(testphaseTage(l, BONUS_TAGE), 5 + 15, "an Tag 10 von 14: 5 Resttage plus die 15 der Einladung");
  const vorbei = probezeitLage({ ...NEU, heute: "2026-12-01" });
  assert.equal(vorbei.status, "abgelaufen");
  assert.equal(testphaseTage(vorbei, BONUS_TAGE), 15, "nach der Probezeit die 15 allein");
  for (const unsinn of [-15, Number.NaN, undefined]) assert.equal(testphaseTage(l, unsinn), 5, String(unsinn));
});

test("wer vor dem 28.11.2026 mit Einladung kam, behaelt 30 Bonustage: aus 14 werden 44", () => {
  const l = probezeitLage({ ...NEU, bonusTage: 30, heute: "2026-11-21" });
  assert.equal(l.tag, 12);
  assert.equal(l.laenge, PROBEZEIT_TAGE + 30);
  assert.equal(l.laenge, 44);
  assert.equal(l.hinweis, false, "Tag 12 von 44: keine Warnung — ohne Bonus waere es Tag 12 von 14, also 2 Tage vor dem Ende");
  assert.equal(probezeitLage({ ...NEU, heute: "2026-11-21" }).hinweis, true);
  const spaet = probezeitLage({ ...NEU, bonusTage: 30, heute: "2026-12-20" });
  assert.equal(spaet.verbleibend, HINWEIS_TAGE_VORHER);
  assert.equal(spaet.hinweis, true);
});

test("ein negativer oder unsinniger Bonus kann die Probezeit nie verkuerzen", () => {
  for (const b of [-10, -1, Number.NaN, undefined, null]) {
    const l = probezeitLage({ ...ANKER, bonusTage: b, heute: "2026-09-12" });
    assert.equal(l.laenge, BESTAND_PROBEZEIT_TAGE, `bonusTage=${String(b)}`);
    assert.equal(probezeitLage({ ...NEU, bonusTage: b, heute: "2026-11-12" }).laenge, PROBEZEIT_TAGE, `neu, bonusTage=${String(b)}`);
  }
});

test("der Bonus verlaengert auch den Sync-Nachlauf, nicht nur die Probezeit", () => {
  const l = probezeitLage({ ...ANKER, bonusTage: 30, heute: "2026-11-05" });
  assert.equal(l.status, "abgelaufen");
  assert.equal(l.endetAm, "2026-10-30");
  assert.equal(l.syncLaeuft, true, "6 Tage nach dem Ende laeuft der Sync noch");
});

// ── DIE ANRECHNUNG BEIM CHECKOUT ───────────────────────────────────────────

/** Seit dem 28.11.2026 dieselbe Funktion wie in lib/aboActions.ts (testphaseTage), ohne Einladung. */
const trialTageAus = (lage) => testphaseTage(lage);

test("wer an Tag 10 von 14 abschliesst, bekommt 5 Trial-Tage — wie im Beispiel der AGB", () => {
  const l = probezeitLage({ ...NEU, heute: "2026-11-19" });
  assert.equal(l.tag, 10);
  assert.equal(l.laenge, 14);
  assert.equal(trialTageAus(l), 5, "4 verbleibende plus den heutigen Tag");
  assert.match(readFileSync(new URL("../content/agb.md", import.meta.url), "utf8"), /Wer an Tag 10 von 14 abschliesst, zahlt also erst fünf Tage später/);
});

test("wer an Tag 20 von 30 abschliesst (Bestand), bekommt 11 Trial-Tage — inklusive heute", () => {
  const l = probezeitLage({ ...ANKER, heute: "2026-09-20" });
  assert.equal(l.tag, 20);
  assert.equal(trialTageAus(l), 11, "10 verbleibende plus den heutigen Tag");
});

test("am LETZTEN Probetag ist es genau 1 — Stripes Untergrenze", () => {
  const l = probezeitLage({ ...ANKER, heute: "2026-09-30" });
  assert.equal(l.verbleibend, 0);
  assert.equal(trialTageAus(l), 1, "0 waere fuer Stripe ungueltig");
});

test("nach dem Ende und bei Freischaltung wird nichts angerechnet", () => {
  assert.equal(trialTageAus(probezeitLage({ ...ANKER, heute: "2026-10-15" })), 0);
  assert.equal(
    trialTageAus(probezeitLage({ ...ANKER, freiDauerhaft: true, heute: "2026-09-20" })),
    0,
    "eine Freischaltung ist ein Geschenk des Betreibers, kein Guthaben",
  );
});

test("mit Empfehlungsbonus rechnet der Checkout die laengere Probezeit an", () => {
  const l = probezeitLage({ ...ANKER, bonusTage: 30, heute: "2026-09-20" });
  assert.equal(trialTageAus(l), 41, "40 verbleibende plus heute");
});

// ── DIE ECHTE ZAHLUNG (der Gutschein-Riegel) ──────────────────────────────

test("echte Zahlung: jede bezahlte Rechnung mit Betrag — beim Abschluss wie nach der Testphase", () => {
  assert.equal(istEchteZahlung({ billing_reason: "subscription_create", amount_paid: 2900 }), true);
  // Wer waehrend der Probezeit abschliesst (der Normalfall), zahlt zuerst
  // 0 CHF; das erste Geld kommt nach der Testphase als "subscription_cycle".
  // Bis zum 28.11.2026 wurde es uebergangen, der Werber bekam nie etwas.
  assert.equal(istEchteZahlung({ billing_reason: "subscription_cycle", amount_paid: 2900 }), true);
  // Dass eine Verlaengerung keine ZWEITE Praemie bringt, haelt merkeErsteZahlung
  // fest (nur eine offene Empfehlung) — ausgefuehrt in tests/empfehlungErstzahlung.test.mjs.
});

test("ein 100-%-Gutschein loest KEINE Praemie aus", () => {
  // allow_promotion_codes steht im Checkout auf true — das ist kein
  // theoretischer Fall, es gibt bereits einen Test100-Gutschein.
  assert.equal(istEchteZahlung({ billing_reason: "subscription_create", amount_paid: 0 }), false);
  assert.equal(istEchteZahlung({ billing_reason: "subscription_cycle", amount_paid: 0 }), false);
});

test("Muell wirft nicht", () => {
  for (const x of [null, undefined, {}, "nein", 42, { billing_reason: "subscription_create" }, { amount_paid: "2900" }, { amount_paid: -100 }]) {
    assert.equal(istEchteZahlung(x), false);
  }
});

// ── WER ALS ZAHLENDER KUNDE GILT ───────────────────────────────────────────

const { zahlenderKunde } = await import("../lib/empfehlungen.ts");
const JETZT = new Date("2026-09-09T10:00:00Z");
const SPAETER = new Date("2026-10-09T10:00:00Z");

test("trialing zaehlt NICHT als zahlender Kunde", () => {
  // Seit der Probezeit-Anrechnung startet jedes Abo mit einer Testphase, in
  // der noch nichts abgebucht wurde. Wer das uebersieht, verschenkt den Bonus
  // an eine Kette, die nie zahlt.
  assert.equal(zahlenderKunde({ status: "trialing", bis: SPAETER }, JETZT), false);
});

test("active und past_due zaehlen, canceled und null nicht", () => {
  assert.equal(zahlenderKunde({ status: "active", bis: SPAETER }, JETZT), true);
  assert.equal(zahlenderKunde({ status: "past_due", bis: SPAETER }, JETZT), true);
  assert.equal(zahlenderKunde({ status: "canceled", bis: SPAETER }, JETZT), false);
  assert.equal(zahlenderKunde({ status: null, bis: null }, JETZT), false);
});

test("ein abgelaufenes active zaehlt nicht mehr", () => {
  assert.equal(zahlenderKunde({ status: "active", bis: "2026-08-01T00:00:00Z" }, JETZT), false);
});

// ── WAECHTER: DER EINLADUNGSZWANG IST WEG ──────────────────────────────────

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("einladungNoetig und COACH_INVITE_REQUIRED werden nirgends mehr AUFGERUFEN", () => {
  // Eine Erwaehnung im Kommentar ist Dokumentation und erwuenscht — gesucht
  // sind Aufrufe, Importe und die Definition.
  for (const datei of [
    "lib/invites.ts",
    "lib/umgebung.ts",
    "app/api/auth/signup/route.ts",
    "lib/willkommenAction.ts",
    "app/admin/page.tsx",
    "app/admin/technik/page.tsx",
    "app/willkommen/page.tsx",
    "components/LoginFormular.tsx",
  ]) {
    const s = lies(datei);
    // Kommentarzeilen raus — eine Erwaehnung dort ist Dokumentation.
    const code = s
      .split("\n")
      .filter((z) => !/^\s*(\/\/|\*|\/\*)/.test(z))
      .join("\n");
    assert.ok(!/einladungNoetig\s*\(/.test(code), `${datei} ruft einladungNoetig noch auf`);
    assert.ok(!/function einladungNoetig/.test(code), `${datei} definiert einladungNoetig noch`);
    assert.ok(
      !/process\.env\.COACH_INVITE_REQUIRED|"COACH_INVITE_REQUIRED"/.test(code),
      `${datei} liest COACH_INVITE_REQUIRED noch`,
    );
  }
});

test("die Registrierung verlangt keinen Code mehr, weist einen falschen aber ab", () => {
  const s = lies("app/api/auth/signup/route.ts");
  assert.ok(!/brauchst du einen Einladungscode/.test(s), "der Zwang steht noch im Text");
  assert.ok(/ungültig oder schon benutzt/.test(s), "ein falscher Code muss weiterhin auffallen");
  assert.ok(/auch ohne Code registrieren/.test(s), "die Meldung muss den Ausweg nennen");
});

test("der 409 ist durch eine Einheitsantwort ersetzt — kein Kundenverzeichnis", () => {
  const s = lies("app/api/auth/signup/route.ts");
  assert.ok(/kontoBestehtMail/.test(s), "die Hinweismail fehlt");
  // Der 409 darf nur noch als Rueckfall ohne Mailversand vorkommen.
  const stellen = s.split("status: 409").length - 1;
  assert.equal(stellen, 1, "genau ein 409 — der Rueckfall ohne Mailversand");
  assert.ok(/!mailVersandKonfiguriert\(\)/.test(s), "der Rueckfall muss an den Mailversand geknuepft sein");
});

test("die Praemie haengt an invoice.paid, nicht an checkout.session.completed", () => {
  const s = lies("lib/stripeWebhook.ts");
  const i = s.indexOf("merkeErsteZahlung(");
  assert.ok(i > 0, "merkeErsteZahlung wird nicht aufgerufen");
  const davor = s.slice(Math.max(0, i - 900), i);
  assert.ok(/istEchteZahlung/.test(davor), "ohne die Pruefung wuerde ein Gutschein eine Praemie ausloesen");
  assert.ok(/invoice\.paid/.test(davor), "der Ausloeser muss invoice.paid sein");
});

test("bei angerechneten Probetagen ist die Karte Pflicht", () => {
  // if_required verlangt bei einem Trial KEINE Karte (Stripe-Doku). Fuer eine
  // Akquise-Testphase richtig — hier falsch: der Athlet hat bewusst gekauft,
  // und ohne Karte scheitert die erste Belastung.
  const s = lies("lib/stripe.ts");
  assert.ok(
    /payment_method_collection: trial > 0 \? "always" : "if_required"/.test(s),
    "die Kartenpflicht bei Trial fehlt",
  );
  assert.ok(/missing_payment_method: "cancel"/.test(s), "das Netz gegen past_due fehlt");
});

test("die AGB sagen die Anrechnung zu und widersprechen sich nicht mehr", () => {
  const s = lies("content/agb.md");
  assert.ok(!/Probetage werden nicht angerechnet/.test(s), "die alte Zusage steht noch drin");
  assert.ok(/restlichen Probetage werden angerechnet/i.test(s), "die neue Zusage fehlt");
  assert.ok(/Freunde einladen/.test(s), "das Empfehlungsprogramm fehlt in den AGB");
  assert.ok(/untersagt, sich selbst zu empfehlen/.test(s), "die Selbst-Empfehlungs-Klausel fehlt");
  assert.ok(/fünf Prämien pro Person und Jahr/.test(s), "die Obergrenze fehlt");
});

test("die Einladung kommt als Link, nicht als Mail von uns (BGH I ZR 208/12)", () => {
  const s = lies("components/EmpfehlungsBlock.tsx");
  assert.ok(/Link kopieren/.test(s), "der kopierbare Link fehlt");
  assert.ok(!/type="email"/.test(s), "ein Adressfeld waere unverlangte Werbung mit unserem Absender");
});

// ── WAECHTER: DIE TAGE EINER EINLADUNG STEHEN NIE GETIPPT (28.11.2026) ────

test("die Tage einer Einladung stehen in Formular, Startseite und AGB so, wie der Code sie gibt", async () => {
  // Als der Bonus am 28.11.2026 auf 15 sank, stand „30“ noch dreimal getippt
  // im Anmeldeformular und auf der Startseite.
  const { BONUS_TAGE, WERBER_TAGE } = await import("../lib/empfehlungen.ts");
  const formular = lies("components/LoginFormular.tsx");
  assert.doesNotMatch(formular, /\d+ (Probe)?[Tt]age (extra|gratis)/, "das Formular tippt die Bonustage — bonusTage benutzen");
  assert.match(formular, /\$\{bonusTage\} Tage gratis dazu/);
  assert.doesNotMatch(formular, /Probetage extra/, "seit dem 28.11.2026 kommen die Tage beim Abo, es sind keine Probetage");
  assert.match(lies("app/login/page.tsx"), /bonusTage=\{BONUS_TAGE\}/);

  const startseite = [...lies("content/landing.md").matchAll(/(\d+) Tage gratis dazu/g)].map((m) => Number(m[1]));
  assert.ok(startseite.length > 0, "die Startseite nennt den Bonus nicht mehr — dann gehoert diese Pruefung angepasst");
  assert.deepEqual(startseite.filter((n) => n !== BONUS_TAGE), [], "die Startseite nennt andere Bonustage als BONUS_TAGE");

  const agb = lies("content/agb.md");
  assert.ok(agb.includes(`**${BONUS_TAGE} Tage gratis**`), "AGB 5a nennt nicht den Bonus aus BONUS_TAGE");
  assert.doesNotMatch(agb, /zusätzliche Probetage\*\*/, "AGB 5a verspricht noch Probetage statt Tagen beim Abschluss");
  assert.ok(agb.includes(`**${WERBER_TAGE} Gratistage**`), "AGB 5a nennt nicht die Prämie aus WERBER_TAGE");
  assert.match(agb, /persönlichen Code/, "AGB 5a: der Spezialcode fehlt — er gilt mehrfach, anders als jede Einladung");

  for (const datei of ["app/abo/page.tsx", "components/EmpfehlungsBlock.tsx", "lib/marketing/preisliste.ts"]) {
    assert.doesNotMatch(lies(datei), /einen Monat (gratis|gutgeschrieben)/, `${datei}: die Prämie ist seit dem 28.11.2026 kein ganzer Monat mehr`);
  }
});
