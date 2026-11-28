// Die erste echte Zahlung eines Geworbenen (lib/empfehlungen.ts merkeErsteZahlung
// und holeErsteZahlungenNach, lib/stripeWebhook.ts istEchteZahlung).
//
// Gefunden am 28.11.2026 bei Fynns Frage, wann Kjetil seine 30 Tage bekommt:
// gezählt wurde nur eine Rechnung mit "subscription_create". Wer während der
// Probezeit abschliesst, zahlt bei Stripe zuerst 0 CHF und danach mit
// "subscription_cycle" — seine Empfehlung blieb "offen", der Werber bekam nie
// etwas. Ausgeführt gegen die lokale Datenbank, alles im Jahr 2031: die
// Auszahlung in tests/spezialcode.test.mjs läuft mit der echten Uhr und lässt
// Zeilen mit einer Haltefrist in der Zukunft liegen.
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
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

// Alle Importe vor dem ersten Test (Import-Wettlauf mit DB-Tests).
const E = await import("../lib/empfehlungen.ts");
const { db } = await import("../db/index.ts");
const { users, athleteProfiles, empfehlungen, marketingZahlungen } = await import("../db/schema.ts");
const { eq, inArray } = await import("drizzle-orm");

const TAG = 86_400_000;
const REGISTRIERT = new Date("2031-01-10T08:00:00Z");
const angelegt = { konten: [], zahlungen: [] };

async function konto() {
  const [u] = await db.insert(users).values({ email: `erstzahlung-${randomUUID()}@example.invalid`, name: "Erstzahlung" }).returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id });
  angelegt.konten.push(u.id);
  return u.id;
}
async function empfehlung(werberId, geworbenerId) {
  await db.insert(empfehlungen).values({ werberId, geworbenerId, code: "ERSTZAHLUNG", status: "offen", betragRappen: E.BELOHNUNG_RAPPEN, createdAt: REGISTRIERT });
}
async function zahlung(z) {
  const id = `in_test_${randomUUID()}`;
  await db.insert(marketingZahlungen).values({ id, kanal: "empfehlung", waehrung: "chf", ...z });
  angelegt.zahlungen.push(id);
}
const von = async (geworbenerId) => (await db.select().from(empfehlungen).where(eq(empfehlungen.geworbenerId, geworbenerId)))[0];
const plusHaltefrist = (d) => new Date(d.getTime() + E.HALTEFRIST_TAGE * TAG).toISOString();

after(async () => {
  if (angelegt.zahlungen.length > 0) await db.delete(marketingZahlungen).where(inArray(marketingZahlungen.id, angelegt.zahlungen));
  if (angelegt.konten.length > 0) {
    await db.delete(empfehlungen).where(inArray(empfehlungen.werberId, angelegt.konten));
    await db.delete(users).where(inArray(users.id, angelegt.konten));
  }
});

test("die erste Zahlung startet die Haltefrist — eine Verlängerung verschiebt sie nicht und bringt keine zweite Prämie", async () => {
  const werber = await konto();
  const geworben = await konto();
  await empfehlung(werber, geworben);
  const erste = new Date("2031-02-08T09:00:00Z"); // Ende der Testphase: das erste Geld
  await E.merkeErsteZahlung(geworben, erste);
  let e = await von(geworben);
  assert.equal(e.status, "faellig");
  assert.equal(e.ersteZahlungAm.toISOString(), erste.toISOString());
  assert.equal(e.faelligAm.toISOString(), plusHaltefrist(erste));
  await E.merkeErsteZahlung(geworben, new Date("2031-03-08T09:00:00Z")); // die erste Verlängerung
  e = await von(geworben);
  assert.equal(e.ersteZahlungAm.toISOString(), erste.toISOString(), "die Verlängerung ist keine erste Zahlung");
  assert.equal(e.faelligAm.toISOString(), plusHaltefrist(erste));
});

test("verpasste erste Zahlungen werden aus den gespeicherten Zahlungen nachgeholt — nur Coach-Geld nach der Registrierung", async () => {
  const werber = await konto();
  const bezahlt = new Date("2031-02-08T09:00:00Z");

  // Der Fall von vor dem 28.11.2026: abgeschlossen in der Probezeit, das Geld kam als Verlängerung.
  const verpasst = await konto();
  await empfehlung(werber, verpasst);
  await zahlung({ zahlerId: verpasst, registriertAm: REGISTRIERT, art: "verlaengerung", plan: "monat", betragRappen: 2900, bezahltAm: new Date("2031-03-08T09:00:00Z") });
  await zahlung({ zahlerId: verpasst, registriertAm: REGISTRIERT, art: "verlaengerung", plan: "monat", betragRappen: 2900, bezahltAm: bezahlt });

  // Kein Coach-Geld: das Abo für KI-Apps, eine Erstattung, eine Zahlung vor der Registrierung.
  const nurMcp = await konto();
  await empfehlung(werber, nurMcp);
  await zahlung({ zahlerId: nurMcp, art: "erst", plan: "mcp-monat", betragRappen: 900, bezahltAm: bezahlt });
  const nurErstattung = await konto();
  await empfehlung(werber, nurErstattung);
  await zahlung({ zahlerId: nurErstattung, art: "erstattung", plan: "monat", betragRappen: -2900, bezahltAm: bezahlt });
  const vorher = await konto();
  await empfehlung(werber, vorher);
  await zahlung({ zahlerId: vorher, art: "erst", plan: "monat", betragRappen: 2900, bezahltAm: new Date(REGISTRIERT.getTime() - TAG) });

  await E.holeErsteZahlungenNach();

  const e = await von(verpasst);
  assert.equal(e.status, "faellig", "die Zahlung nach der Testphase bleibt nicht mehr liegen");
  assert.equal(e.ersteZahlungAm.toISOString(), bezahlt.toISOString(), "gerechnet ab der ERSTEN Zahlung");
  assert.equal(e.faelligAm.toISOString(), plusHaltefrist(bezahlt));
  for (const [name, id] of [["nur MCP", nurMcp], ["nur Erstattung", nurErstattung], ["vor der Registrierung", vorher]]) {
    assert.equal((await von(id)).status, "offen", name);
  }

  // Ein zweiter Lauf ändert nichts mehr.
  await E.holeErsteZahlungenNach();
  assert.equal((await von(verpasst)).ersteZahlungAm.toISOString(), bezahlt.toISOString());
});
