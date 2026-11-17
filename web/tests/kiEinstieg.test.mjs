// Der kurze Weg fuer ein Konto fuer KI-Apps (lib/mcp/einstieg.ts): wer sich
// ueber eine KI-App registriert, landet auf jedem Geraet auf /ki statt in den
// zehn Schritten der Einrichtung (17.11.2026, Fynn: „wenn jemand ein konto für
// mcp erstellt und auf dem handy oder anderem gerät email bestätigt, muss er
// alle schritte machen wie für ein normales konto. anstatt nur uhr oder so...“).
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
  throw new Error("Dieser Test legt Konten an — nur gegen eine lokale Datenbank.");
}
delete process.env.COACH_PROBEZEIT_AKTIV;

const { zielOhneEinrichtungAus, zielOhneEinrichtung, kommtUeberKiApp, registrierungUeberKiApp, merkeKontoFuerKiApps, einstiegsAntwort } =
  await import("../lib/mcp/einstieg.ts");
const { MCP_AUFTRAG_COOKIE, MCP_EINSTIEG_WERT, auftragAus } = await import("../lib/mcp/auftragCookie.ts");
const { istOeffentlich } = await import("../lib/oeffentlichePfade.ts");

const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
function ohneKommentare(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

test("die Regel: nur ein Konto fuer KI-Apps, das die Einrichtung nie abgeschlossen hat, geht auf /ki", () => {
  assert.equal(zielOhneEinrichtungAus({ setupCompletedAt: null, kontoFuerKiApps: true }), "/ki");
  assert.equal(zielOhneEinrichtungAus({ setupCompletedAt: undefined, kontoFuerKiApps: true }), "/ki");
  assert.equal(zielOhneEinrichtungAus({ setupCompletedAt: null, kontoFuerKiApps: false }), "/einrichten", "ein gewoehnliches Konto");
  assert.equal(
    zielOhneEinrichtungAus({ setupCompletedAt: new Date(), kontoFuerKiApps: true }),
    "/einrichten",
    "einmal eingerichtet, auch nach «Von vorne beginnen»: die Einrichtung",
  );
  assert.equal(zielOhneEinrichtungAus({ setupCompletedAt: "2026-11-01T08:00:00Z", kontoFuerKiApps: false }), "/einrichten");
});

test("das Cookie: jeder Wert heisst «ueber eine KI-App», der Einstieg ist kein Auftrag", () => {
  assert.equal(kommtUeberKiApp(undefined), false);
  assert.equal(kommtUeberKiApp(null), false);
  assert.equal(kommtUeberKiApp(""), false);
  assert.equal(kommtUeberKiApp("  "), false);
  assert.equal(kommtUeberKiApp(MCP_EINSTIEG_WERT), true, "der Knopf auf sniixx.com/mcp");
  assert.equal(kommtUeberKiApp("response_type=code&client_id=abc"), true, "«Connect» in einer KI-App");
  // /api/mcp/weiter liest den Einstieg nicht als Auftrag und schickt deshalb auf /ki.
  assert.equal(auftragAus(new URLSearchParams(MCP_EINSTIEG_WERT)), null);
});

test("ausserhalb einer Anfrage gibt es kein Cookie: die Registrierung laeuft wie bisher", async () => {
  assert.equal(await registrierungUeberKiApp(), false);
});

test("der Einstieg von sniixx.com/mcp: ohne Sitzung Cookie und Registrierung, mit Sitzung gleich /ki", () => {
  const ohne = einstiegsAntwort({
    angemeldet: false,
    basis: "https://app.sniixx.com/",
    suche: "?utm_source=instagram&einladung=CHLAUSLAUF&neu=0",
    sicher: true,
  });
  assert.equal(ohne.status, 303);
  const ziel = new URL(ohne.headers.get("location"));
  assert.equal(`${ziel.origin}${ziel.pathname}`, "https://app.sniixx.com/login");
  assert.equal(ziel.searchParams.getAll("neu").join(), "1", "startet in der Registrierung, was immer die Adresse sagt");
  assert.equal(ziel.searchParams.get("utm_source"), "instagram", "die Kampagne geht mit");
  assert.equal(ziel.searchParams.get("einladung"), "CHLAUSLAUF", "der Code eines Flyers geht mit");
  const cookie = ohne.headers.get("set-cookie");
  assert.ok(cookie.startsWith(`${MCP_AUFTRAG_COOKIE}=${encodeURIComponent(MCP_EINSTIEG_WERT)};`), cookie);
  for (const teil of ["Path=/", "Max-Age=1800", "HttpOnly", "SameSite=Lax", "Secure"]) assert.ok(cookie.includes(teil), `${teil} fehlt: ${cookie}`);

  const mit = einstiegsAntwort({ angemeldet: true, basis: "https://app.sniixx.com", suche: "?utm_source=x", sicher: true });
  assert.equal(mit.status, 303);
  assert.equal(mit.headers.get("location"), "https://app.sniixx.com/ki");
  assert.equal(mit.headers.get("set-cookie"), null, "mit Sitzung braucht es kein Cookie");

  // Nie eine fremde Adresse, auch nicht mit Tricks in den Parametern.
  const trick = einstiegsAntwort({ angemeldet: false, basis: "https://app.sniixx.com", suche: "?weiter=https://boese.example&@boese.example", sicher: false });
  assert.equal(new URL(trick.headers.get("location")).host, "app.sniixx.com");
  assert.ok(!trick.headers.get("set-cookie").includes("Secure"), "ohne https kein Secure (lokal)");
  // Zu lange Parameter gehen nicht mit, die Registrierung schon.
  const lang = einstiegsAntwort({ angemeldet: false, basis: "https://app.sniixx.com", suche: `?utm_source=${"x".repeat(2_000)}`, sicher: true });
  assert.equal(new URL(lang.headers.get("location")).search, "?neu=1");
});

test("der Einstieg ist ohne Sitzung erreichbar, als genauer Pfad", () => {
  assert.equal(istOeffentlich("/api/mcp/einstieg"), true);
  assert.equal(istOeffentlich("/api/mcp/einstieg/"), true);
  assert.equal(istOeffentlich("/api/mcp/einstiegx"), false, "kein Praefix");
  assert.equal(istOeffentlich("/api/mcp/weiter"), false);
  assert.equal(istOeffentlich("/ki"), false);
});

// ── Gegen die echte Datenbank ───────────────────────────────────────────────

const { db } = await import("../db/index.ts");
const { users, athleteProfiles } = await import("../db/schema.ts");
const { eq } = await import("drizzle-orm");
const { starteMcpProbe, leseMcpKonto } = await import("../lib/mcp/kontoRepo.ts");
const { ladeMcpZugang } = await import("../lib/mcp/zugang.ts");

async function konto(extra = {}) {
  const [u] = await db
    .insert(users)
    .values({ email: `ki-einstieg-${randomUUID()}@test.local`, name: "Kim KI" })
    .returning({ id: users.id });
  await db.insert(athleteProfiles).values({ userId: u.id, timezone: "Europe/Zurich", ...extra });
  return u.id;
}

test("gegen die Datenbank: gemerkt bei der Registrierung, danach /ki, die Probezeit erst mit der Zustimmung", async (t) => {
  const neu = await konto();
  const gewoehnlich = await konto();
  const eingerichtet = await konto({ setupCompletedAt: new Date(Date.now() - 20 * 86_400_000) });
  t.after(async () => {
    for (const id of [neu, gewoehnlich, eingerichtet]) await db.delete(users).where(eq(users.id, id));
    delete process.env.COACH_PROBEZEIT_AKTIV;
  });

  assert.equal(await zielOhneEinrichtung(neu, { setupCompletedAt: null }), "/einrichten", "ohne Markierung: die Einrichtung wie bisher");
  await merkeKontoFuerKiApps(neu);
  await merkeKontoFuerKiApps(neu);
  assert.equal(await zielOhneEinrichtung(neu, { setupCompletedAt: null }), "/ki", "auf jedem Geraet, ohne Cookie");
  assert.equal((await leseMcpKonto(neu))?.probeAb, null, "die Registrierung startet keine Probezeit");

  process.env.COACH_PROBEZEIT_AKTIV = "1";
  assert.equal((await ladeMcpZugang(neu)).status, "neu", "auf /ki: 7 Tage gratis ab der ersten Verbindung");
  await starteMcpProbe(neu);
  assert.equal((await ladeMcpZugang(neu)).status, "probe", "die erste Zustimmung startet sie");

  assert.equal(await zielOhneEinrichtung(gewoehnlich, { setupCompletedAt: null }), "/einrichten");
  await merkeKontoFuerKiApps(eingerichtet);
  assert.equal(
    await zielOhneEinrichtung(eingerichtet, { setupCompletedAt: new Date(Date.now() - 20 * 86_400_000) }),
    "/einrichten",
    "einmal eingerichtet bleibt es die Einrichtung",
  );
});

test("die Markierung ueberschreibt nichts: eine laufende Probezeit bleibt", async (t) => {
  const id = await konto();
  t.after(() => db.delete(users).where(eq(users.id, id)));
  const start = new Date(Date.now() - 2 * 86_400_000);
  await starteMcpProbe(id, start);
  await merkeKontoFuerKiApps(id);
  assert.equal(new Date((await leseMcpKonto(id)).probeAb).getTime(), start.getTime());
});

test("Waechter: alle Wege fuehren ueber dieselbe Regel", () => {
  // Die fuenf Seiten (Dashboard, Plan, Coach, Analyse, Ernaehrung) prueft
  // tests/sichtgrenze.test.mjs an ihrer Weiche.
  const bestaetigen = ohneKommentare(lies("app/api/auth/bestaetigen/route.ts"));
  assert.match(bestaetigen, /return zurueck\("\/"\);\s*\}\s*$/, "nach dem Bestaetigen entscheidet das Dashboard, nicht fest die Einrichtung");
  assert.doesNotMatch(bestaetigen, /zurueck\("\/einrichten"\)/);

  for (const datei of ["app/api/auth/signup/route.ts", "lib/willkommenAction.ts"]) {
    const q = ohneKommentare(lies(datei));
    assert.match(
      q,
      /if \(await registrierungUeberKiApp\(\)\) await merkeKontoFuerKiApps\(|const fuerKiApps = await registrierungUeberKiApp\(\);\s*if \(fuerKiApps\) await merkeKontoFuerKiApps\(/,
      `${datei} merkt sich die KI-Apps nicht`,
    );
  }

  // /ki: zuerst die Einwilligung, dann der wartende Auftrag, dann der Start.
  const ki = ohneKommentare(lies("app/ki/page.tsx"));
  const e = ki.indexOf('einwilligungsAdresse(profile, "/ki")');
  const r = ki.indexOf("if (einwilligung) redirect(einwilligung);");
  const w = ki.indexOf('redirect("/api/mcp/weiter")');
  const s = ki.indexOf("So geht es los");
  assert.ok(e > 0 && r > e && w > r && s > w, `Reihenfolge auf /ki (Einwilligung ${e}, Umleitung ${r}, Auftrag ${w}, Start ${s})`);
  assert.match(ki, /href="\/verbindungen\?zurueck=%2Fki"/, "der erste Schritt ist die Uhr");
  assert.match(ki, /href="\/einrichten"/, "der Coach bleibt ein Angebot");
  // Die Einrichtung schickt niemanden zurueck auf /ki: «Coach einrichten» muss gehen.
  assert.doesNotMatch(ohneKommentare(lies("app/einrichten/page.tsx")), /zielOhneEinrichtung/);

  const website = readFileSync(new URL("../../site/app/mcp/page.tsx", import.meta.url), "utf8");
  assert.match(website, /href=\{kiEinstiegUrl\(\)\}/, "der Knopf auf sniixx.com/mcp geht ueber den Einstieg");

  const datenschutz = lies("content/datenschutz.md");
  assert.match(datenschutz, /oder dass du über die Seite für KI-Apps zu uns kamst/);
  assert.match(datenschutz, /Legst du dein Konto über eine KI-App oder über die Seite für KI-Apps an, merkt sich Sniixx das/);
});
