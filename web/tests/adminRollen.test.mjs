// Zwei Admins, ein Betreiber (03.11.2026, Fynn: „erich kohler ist ja auch
// mitgründer. er soll auch zugriff auf den admin bereich haben. vorallem auf
// die finanzen … so wie ich“).
//
// Erich (Rolle "mitgruender") sieht den Admin-Bereich wie Fynn: Finanzen,
// Export, eigene Buchungen. Freigaben, Berichte, Bewertungen und
// Betriebsalarme per Telegram und das Kostenkonto des Marketings bleiben beim
// Betreiber (Rolle "admin"). Sein Konto ist AELTER als Fynns (01.08. gegen
// 13.08.2026) — genau der Fall, in dem "das aelteste Admin-Konto" ihn zum
// Betreiber gemacht haette. Deshalb legt dieser Test einen Mitgruender an,
// der aelter ist als jedes andere Konto.
//
// Bewusst KEIN Betreiber-Konto: die Marketing-, Bewertungs- und
// Instagram-Tests laufen parallel und nehmen das aelteste Betreiber-Konto als
// Empfaenger. Ein Mitgruender ist fuer sie unsichtbar, im neuen wie im alten
// Code.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
if (!(process.env.DATABASE_URL ?? "").match(/@(localhost|127\.0\.0\.1)/)) {
  throw new Error("Dieser Test legt Zeilen an — nur gegen eine lokale Datenbank.");
}

// Die schweren Module zuerst, vor der ersten Abfrage (Erinnerung „Test-Import-Wettlauf“).
const { db } = await import("../db/index.ts");
const S = await import("../db/schema.ts");
const { asc, eq, inArray } = await import("drizzle-orm");
const { BETREIBER_ROLLE, MITGRUENDER_ROLLE, hatAdminZugang, istBetreiber, rollenBeschriftung } = await import("../lib/rollen.ts");
const { getBetreiberTelegramZiele, isAdmin } = await import("../lib/repo.ts");
const { betreiberId, vergissBetreiber } = await import("../lib/marketing/betreiber.ts");
const { istBetreiberTelegram } = await import("../lib/marketing/telegramBotAblauf.ts");
const { istInsider } = await import("../lib/bewertung.ts");

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// Die Konten entstehen VOR dem ersten test(): ein top-level await zwischen den
// Tests liess das Aufraeumen (after) schon laufen, waehrend das zweite Konto
// noch geschrieben wurde — die ganze Datei fiel dann mit einem Fremdschluessel-
// Fehler, und Gegenproben sahen rot aus, ohne etwas zu pruefen.
const konten = [];
after(async () => {
  if (konten.length) await db.delete(S.users).where(inArray(S.users.id, konten));
});

let chatNr = 7_310_000_000 + Math.floor(Math.random() * 1_000_000);
async function konto({ role, erstellt, telegram = true }) {
  const id = randomUUID();
  konten.push(id);
  const chat = ++chatNr;
  await db.insert(S.users).values({ id, email: `rollen-${id}@test.invalid`, name: `Rollen ${role}`, createdAt: erstellt ?? new Date() });
  await db.insert(S.athleteProfiles).values({ userId: id, role });
  if (telegram) await db.insert(S.connections).values({ userId: id, provider: "telegram", externalId: String(chat) });
  return { id, chat };
}

// Aelter als jedes Konto, das es lokal gibt — wie Erichs gegenueber Fynns.
const erich = await konto({ role: MITGRUENDER_ROLLE, erstellt: new Date("2000-01-01T00:00:00Z") });
const kunde = await konto({ role: "user", erstellt: new Date("2000-01-01T00:00:00Z") });

// ── Rein ─────────────────────────────────────────────────────────────────────

test("Zugang zum Admin-Bereich: Betreiber und Mitgruender, sonst niemand", () => {
  assert.equal(BETREIBER_ROLLE, "admin", "die Rolle des Betreibers steht so in der Datenbank (Migration 0019)");
  assert.equal(hatAdminZugang(BETREIBER_ROLLE), true);
  assert.equal(hatAdminZugang(MITGRUENDER_ROLLE), true);
  for (const r of ["user", "", null, undefined, "Admin", "mitgründer", " admin", "admin "]) {
    assert.equal(hatAdminZugang(r), false, `kein Zugang fuer ${JSON.stringify(r)}`);
  }
});

test("Betreiber ist nur die eine Rolle — ein Mitgruender ist es nie", () => {
  assert.equal(istBetreiber(BETREIBER_ROLLE), true);
  for (const r of [MITGRUENDER_ROLLE, "user", null, undefined]) assert.equal(istBetreiber(r), false, String(r));
});

test("Beschriftung auf /admin und Insider bei den Bewertungen", () => {
  assert.equal(rollenBeschriftung(BETREIBER_ROLLE), "Admin");
  assert.equal(rollenBeschriftung(MITGRUENDER_ROLLE), "Mitgründer");
  assert.equal(rollenBeschriftung("user"), null);
  // Eine Mitgruender-Note ist keine Kundenstimme — auch ohne Familien-Freischaltung.
  assert.equal(istInsider({ role: MITGRUENDER_ROLLE, probezeitFreiDauerhaft: false }), true);
  assert.equal(istInsider({ role: "user", probezeitFreiDauerhaft: false }), false);
});

// ── Gegen die lokale Datenbank ───────────────────────────────────────────────

test("Voraussetzung: der Mitgruender ist das aelteste Konto mit Admin-Zugang", async () => {
  const aelter = await db
    .select({ id: S.users.id })
    .from(S.users)
    .innerJoin(S.athleteProfiles, eq(S.athleteProfiles.userId, S.users.id))
    .where(eq(S.athleteProfiles.role, BETREIBER_ROLLE))
    .orderBy(asc(S.users.createdAt))
    .limit(1);
  const [ich] = await db.select({ at: S.users.createdAt }).from(S.users).where(eq(S.users.id, erich.id));
  if (aelter[0]) {
    const [b] = await db.select({ at: S.users.createdAt }).from(S.users).where(eq(S.users.id, aelter[0].id));
    assert.ok(ich.at < b.at, "sonst unterscheidet der Test nichts: der Betreiber waere ohnehin der aelteste");
  }
});

test("das Menue und requireAdmin: der Mitgruender hat Zugang, ein Kunde nicht", async () => {
  assert.equal(await isAdmin(erich.id), true, "Admin-Eintrag im Menue fuer den Mitgruender");
  assert.equal(await isAdmin(kunde.id), false);
});

test("Betreiber fuer das Kostenkonto des Marketings: nie der Mitgruender, auch wenn er aelter ist", async () => {
  vergissBetreiber();
  const id = await betreiberId();
  assert.notEqual(id, erich.id, "mit hatAdminZugang liefen die Modellkosten des Teams auf Erichs Konto");
  if (id) {
    const [p] = await db.select({ role: S.athleteProfiles.role }).from(S.athleteProfiles).where(eq(S.athleteProfiles.userId, id));
    assert.equal(p.role, BETREIBER_ROLLE);
  }
});

test("Telegram: Freigaben, Berichte und Alarme nie in den Chat des Mitgruenders", async () => {
  const ziele = await getBetreiberTelegramZiele();
  assert.ok(!ziele.some((z) => z.userId === erich.id || z.chatId === erich.chat), "der Mitgruender steht nicht unter den Empfaengern");
  // ziele[0] bekommt die Freigaben: es ist dasselbe Konto wie betreiberId(),
  // sofern der Betreiber Telegram verknuepft hat.
  vergissBetreiber();
  const bid = await betreiberId();
  if (bid && ziele.some((z) => z.userId === bid)) assert.equal(ziele[0].userId, bid, "die Freigaben gehen an den Betreiber");
  // Ein Knopf aus seinem Chat entscheidet nichts.
  assert.equal(await istBetreiberTelegram(erich.chat), false);
  assert.equal(await istBetreiberTelegram(kunde.chat), false);
});

// ── Quelltext: eine Regel, kein zweiter Weg ─────────────────────────────────

function dateien(ordner) {
  return readdirSync(new URL(`../${ordner}`, import.meta.url), { recursive: true })
    .map((d) => `${ordner}/${String(d).replaceAll("\\", "/")}`)
    .filter((d) => /\.(ts|tsx)$/.test(d) && !d.includes("node_modules"));
}
const QUELLEN = [...dateien("app"), ...dateien("lib"), ...dateien("components"), "proxy.ts"];
const VERBOTEN = [
  /\brole\??\s*[!=]==?\s*["'`](admin|mitgruender)["'`]/,
  /["'`](admin|mitgruender)["'`]\s*[!=]==?\s*[\w.?]*\brole\b/,
  /\.role\s*,\s*["'`](admin|mitgruender)["'`]/,
  /\brole"?\s*(=|<>|!=)\s*'(admin|mitgruender)'/,
];

test("niemand vergleicht die Rolle selbst — nur lib/rollen.ts kennt die Woerter", () => {
  assert.ok(QUELLEN.length > 300, `zu wenige Dateien gelesen (${QUELLEN.length}) — stimmt der Pfad?`);
  const treffer = [];
  for (const d of QUELLEN) {
    if (d === "lib/rollen.ts") continue;
    lies(d)
      .split("\n")
      .forEach((z, i) => {
        const t = z.trim();
        if (t.startsWith("//") || t.startsWith("*")) return;
        if (VERBOTEN.some((r) => r.test(z))) treffer.push(`${d}:${i + 1}: ${t}`);
      });
  }
  assert.deepEqual(treffer, [], "Zugang ueber hatAdminZugang, nur Betreiber ueber istBetreiber oder BETREIBER_ROLLE");
});

test("requireAdmin und istAdmin lassen den Mitgruender herein — mit demselben zweiten Faktor", () => {
  const auth = lies("lib/auth.ts");
  const koerper = (name) => {
    const a = auth.indexOf(`export async function ${name}(`);
    assert.ok(a >= 0, `${name} nicht gefunden`);
    const b = auth.indexOf("\nexport ", a + 10);
    return auth.slice(a, b > a ? b : undefined);
  };
  for (const name of ["istAdmin", "requireAdmin"]) {
    assert.match(koerper(name), /getAthleteProfile\(user\.sub\);[\s\S]{0,40}hatAdminZugang\(profile\.role\)/, `${name}: Zugang ueber hatAdminZugang`);
  }
  const ra = koerper("requireAdmin");
  const rolle = ra.indexOf("hatAdminZugang(profile.role)");
  const faktor = ra.indexOf('redirect("/profil?mfa=pflicht")');
  assert.ok(rolle >= 0 && faktor > rolle, "der zweite Faktor gilt nach der Rolle fuer jedes Konto mit Zugang");
});

test("/profil verlangt den zweiten Faktor von jedem Konto mit Zugang", () => {
  assert.match(lies("app/profil/page.tsx"), /<MfaPanel lage=\{mfa\} pflicht=\{hatAdminZugang\(profile\.role\)\} \/>/);
});

test("die Gefahrenzone loescht kein Konto mit Admin-Zugang — weder in der Liste noch in der Aktion", () => {
  const seite = lies("app/admin/page.tsx");
  assert.match(seite, /const loeschbar = zeilen\.filter\(\(z\) => !hatAdminZugang\(z\.role\)\)/, "die Liste bietet sie nicht an");
  const aktionen = lies("lib/adminActions.ts");
  const a = aktionen.indexOf("export async function deleteAthleteAction(");
  assert.ok(a >= 0, "deleteAthleteAction nicht gefunden");
  const koerper = aktionen.slice(a, aktionen.indexOf("\nexport ", a + 10));
  const sperre = koerper.indexOf("if (hatAdminZugang(konto.role)) redirect(");
  const loeschen = koerper.indexOf("await loescheKontoUeberall(userId);");
  assert.ok(sperre >= 0, "die Aktion prueft die Rolle des Zielkontos");
  assert.ok(loeschen > sperre, "geprueft wird VOR dem Loeschen");
});
