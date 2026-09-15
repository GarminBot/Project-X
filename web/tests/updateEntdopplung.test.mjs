// `update_id` lag seit jeher im Payload und wurde nie gelesen.
//
// Telegram wiederholt ein Update, wenn es keine schnelle 200 bekommt. Seit die
// Verarbeitung in after() laeuft, ist dieses Fenster klein — aber nicht null:
// ein Cold Start oder ein Netzabbruch nach dem Handler-Start reicht.
//
// Tritt es ein, wird DIESELBE Nachricht ein zweites Mal voll verarbeitet: ein
// zweiter bezahlter Modellaufruf, eine zweite Antwort im Chat, und schreibende
// Werkzeuge feuern doppelt — log_meal traegt die Mahlzeit zweimal ein,
// edit_planned_workouts schreibt den Tag zweimal. Nichts davon repariert sich
// von selbst.
//
// Ein Set im Prozessspeicher reicht NICHT: jede Vercel-Invocation hat ihren
// eigenen, und die Wiederholung kommt in einer anderen an. Deshalb dieselbe
// Bauart wie sent_notifications — das Einfuegen IST die Reservierung.
//
// Diese Pruefung laeuft gegen die ECHTE lokale Datenbank; ohne DATABASE_URL
// wird sie uebersprungen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const envPfad = new URL("../.env.local", import.meta.url);
if (existsSync(envPfad)) {
  for (const zeile of readFileSync(envPfad, "utf8").split("\n")) {
    const m = zeile.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

// SICHERHEITSRIEGEL: nur gegen eine lokale Datenbank. In dieser Testreihe hat
// ein Lauf schon einmal versehentlich gegen Produktion geschrieben.
const url = process.env.DATABASE_URL ?? "";
const istLokal = /localhost|127\.0\.0\.1/.test(url);

test("Entdopplung eingehender Updates", { skip: !istLokal && "keine lokale DATABASE_URL" }, async (t) => {
  const { beanspruecheUpdate, raeumeVerarbeiteteUpdates } = await import("../lib/repo.ts");
  const { db } = await import("../db/index.ts");
  const { verarbeiteteUpdates } = await import("../db/schema.ts");
  const { and, eq, sql } = await import("drizzle-orm");

  const QUELLE = "test-telegram";
  const weg = async () => db.delete(verarbeiteteUpdates).where(eq(verarbeiteteUpdates.quelle, QUELLE));
  await weg();

  await t.test("das erste Mal darf verarbeitet werden", async () => {
    assert.equal(await beanspruecheUpdate(QUELLE, 4711), true);
  });

  await t.test("die Wiederholung nicht", async () => {
    assert.equal(await beanspruecheUpdate(QUELLE, 4711), false);
    assert.equal(await beanspruecheUpdate(QUELLE, 4711), false);
  });

  await t.test("ein anderes Update ist davon unberuehrt", async () => {
    assert.equal(await beanspruecheUpdate(QUELLE, 4712), true);
  });

  await t.test("fuenf gleichzeitige Laeufe: genau einer gewinnt", async () => {
    // DER eigentliche Fall. Ein Lesen-dann-Schreiben saehe hier fuenfmal
    // "frei" — deshalb ist das Einfuegen selbst die Reservierung.
    const ergebnisse = await Promise.all(
      Array.from({ length: 5 }, () => beanspruecheUpdate(QUELLE, 9999)),
    );
    assert.equal(ergebnisse.filter(Boolean).length, 1, `Gewinner: ${ergebnisse.filter(Boolean).length}`);
  });

  await t.test("die Zahl wird als Text abgelegt — auch sehr grosse", async () => {
    // Telegrams update_id waechst unbegrenzt; als Zahl gespeichert waere das
    // irgendwann ein Genauigkeitsproblem.
    const gross = "9007199254740993";
    assert.equal(await beanspruecheUpdate(QUELLE, gross), true);
    assert.equal(await beanspruecheUpdate(QUELLE, gross), false);
  });

  await t.test("aufraeumen loescht nur ALTE Zeilen", async () => {
    const vorher = await db
      .select({ n: sql`count(*)::int` })
      .from(verarbeiteteUpdates)
      .where(eq(verarbeiteteUpdates.quelle, QUELLE));
    await raeumeVerarbeiteteUpdates();
    const nachher = await db
      .select({ n: sql`count(*)::int` })
      .from(verarbeiteteUpdates)
      .where(eq(verarbeiteteUpdates.quelle, QUELLE));
    assert.equal(nachher[0].n, vorher[0].n, "frische Reservierungen wurden weggeraeumt");
  });

  await t.test("eine fuenf Tage alte Zeile faellt weg", async () => {
    await db
      .insert(verarbeiteteUpdates)
      .values({ quelle: QUELLE, updateId: "alt-1", createdAt: new Date(Date.now() - 5 * 24 * 3600_000) });
    await raeumeVerarbeiteteUpdates();
    const rest = await db
      .select({ id: verarbeiteteUpdates.id })
      .from(verarbeiteteUpdates)
      .where(and(eq(verarbeiteteUpdates.quelle, QUELLE), eq(verarbeiteteUpdates.updateId, "alt-1")));
    assert.equal(rest.length, 0, "die alte Zeile steht noch");
  });

  await t.test("eine zwei Tage alte Zeile BLEIBT — Stripe wiederholt bis zu drei Tage", async () => {
    // Bis zum 15.09.2026 fiel sie nach 24 Stunden. Stripe stellt ein nicht
    // bestaetigtes Ereignis bis zu drei Tage lang erneut zu; ohne die Kennung
    // liefe die Wiederholung als "neu" durch — die Praemie zweimal gebucht.
    await db
      .insert(verarbeiteteUpdates)
      .values({ quelle: QUELLE, updateId: "jung-1", createdAt: new Date(Date.now() - 48 * 3600_000) });
    await raeumeVerarbeiteteUpdates();
    const rest = await db
      .select({ id: verarbeiteteUpdates.id })
      .from(verarbeiteteUpdates)
      .where(and(eq(verarbeiteteUpdates.quelle, QUELLE), eq(verarbeiteteUpdates.updateId, "jung-1")));
    assert.equal(rest.length, 1, "eine zwei Tage alte Kennung wurde weggeraeumt — Stripes Wiederholung kaeme als neu durch");
  });

  await weg();
});

test("der Webhook reserviert VOR after()", async (t) => {
  const s = readFileSync(new URL("../app/api/telegram/webhook/route.ts", import.meta.url), "utf8");

  await t.test("die Reservierung steht vor der Verarbeitung", () => {
    const reservierung = s.indexOf("beanspruecheUpdate(");
    const nachher = s.indexOf("after(async");
    assert.ok(reservierung > 0, "es wird gar nicht reserviert");
    assert.ok(nachher > reservierung, "reserviert wird erst innerhalb von after() — zu spaet");
  });

  await t.test("eine Wiederholung antwortet trotzdem mit 200", () => {
    // Sonst wiederholt Telegram endlos.
    const i = s.indexOf("beanspruecheUpdate(");
    const block = s.slice(i, i + 400);
    assert.match(block, /return new Response\("ok"\)/, "die Wiederholung bekommt kein ok");
  });

  await t.test("ohne update_id wird normal verarbeitet", () => {
    // Lieber einmal zu viel als eine Nachricht verschlucken.
    assert.match(s, /update\.update_id != null &&/, "ein Update ohne id wuerde verworfen");
  });
});
