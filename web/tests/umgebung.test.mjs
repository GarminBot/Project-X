/**
 * Die Umgebungspruefung darf NIE einen Wert ausgeben — und muss die Fehler
 * finden, die dieses Projekt tatsaechlich getroffen haben.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { pruefeUmgebung, querbezuege, bilanz, VARIABLEN } from "../lib/umgebung.ts";

const HEX = "a".repeat(64);

/** Eine vollstaendig und richtig gesetzte Umgebung. */
function gesund(ueberschreibe = {}) {
  return {
    DATABASE_URL: "postgresql://u:p@aws-0-eu-central-2.pooler.supabase.com:6543/postgres",
    APP_URL: "https://sniixx.com",
    SESSION_SECRET: HEX,
    ENCRYPTION_KEY: HEX,
    NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_xyz",
    SUPABASE_SECRET_KEY: "sb_secret_xyz",
    OPENROUTER_API_KEY: "sk-or-v1-xyz",
    ENABLE_OPENROUTER: "1",
    ANTHROPIC_API_KEY: "sk-ant-xyz",
    CRON_SECRET: "geheim-cron",
    INTERNAL_SECRET: "geheim-intern",
    TELEGRAM_BOT_TOKEN: "123456:AAEabcdefghijklmnopqrstuvwxyz012345",
    TELEGRAM_BOT_USERNAME: "sniixx_bot",
    ...ueberschreibe,
  };
}

test("KEIN Befund enthaelt jemals einen Wert", () => {
  // Die wichtigste Zusage der ganzen Datei. Geprueft mit Werten, die als
  // Teilzeichenkette unverwechselbar sind.
  const geheimnisse = {
    DATABASE_URL: "postgresql://u:GEHEIMNIS1@host:6543/db",
    SESSION_SECRET: "GEHEIMNIS2",
    ENCRYPTION_KEY: "GEHEIMNIS3",
    OPENROUTER_API_KEY: "GEHEIMNIS4",
    SUPABASE_SECRET_KEY: "GEHEIMNIS5",
    CRON_SECRET: "GEHEIMNIS6",
    INTERNAL_SECRET: "GEHEIMNIS7",
    TELEGRAM_BOT_TOKEN: "GEHEIMNIS8",
    APP_URL: "GEHEIMNIS9",
  };
  const text = JSON.stringify([
    pruefeUmgebung(geheimnisse),
    querbezuege(geheimnisse, "sniixx.com"),
  ]);
  for (const wert of Object.values(geheimnisse)) {
    assert.ok(!text.includes(wert), `Wert ${wert} steht im Ergebnis`);
  }
  // Auch nicht in Teilen: die Laenge zu nennen ist erlaubt, der Inhalt nicht.
  assert.ok(!text.includes("GEHEIMNIS"), "ein Wert ist durchgerutscht");
});

test("eine gesunde Umgebung meldet nichts", () => {
  const b = bilanz(pruefeUmgebung(gesund()));
  assert.equal(b.pflichtLuecken, 0);
  assert.equal(b.formfehler, 0);
});

test("der Vorschau-Ausfall: die zwei Supabase-Werte fehlen", () => {
  const befunde = pruefeUmgebung(
    gesund({ NEXT_PUBLIC_SUPABASE_URL: undefined, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: undefined }),
  );
  const fehlend = befunde
    .filter((x) => x.urteil === "fehlt" && x.stufe === "pflicht")
    .map((x) => x.name);
  assert.deepEqual(fehlend.sort(), ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_URL"]);
  assert.equal(bilanz(befunde).pflichtLuecken, 2);
});

test("APP_URL ohne Schema wird als Formfehler erkannt", () => {
  // Genau der Wert, der den Build gerissen hat.
  const b = pruefeUmgebung(gesund({ APP_URL: "sniixx.com" })).find((x) => x.name === "APP_URL");
  assert.equal(b.urteil, "form");
  assert.match(b.formfehler, /https:\/\//);
});

test("ein Schraegstrich am Ende von APP_URL faellt auf", () => {
  const b = pruefeUmgebung(gesund({ APP_URL: "https://sniixx.com/" })).find((x) => x.name === "APP_URL");
  assert.equal(b.urteil, "form");
});

test("ENCRYPTION_KEY mit falscher Laenge faellt auf — ohne die Laenge zu verraten... doch, die schon", () => {
  const b = pruefeUmgebung(gesund({ ENCRYPTION_KEY: "abc" })).find((x) => x.name === "ENCRYPTION_KEY");
  assert.equal(b.urteil, "form");
  assert.match(b.formfehler, /64/);
  // Die Laenge ist kein Geheimnis, der Inhalt schon.
  assert.ok(!b.formfehler.includes("abc"));
});

test("der Session-Pooler wird als Bremse benannt", () => {
  const b = pruefeUmgebung(
    gesund({ DATABASE_URL: "postgresql://u:p@aws-0-eu-central-2.pooler.supabase.com:5432/postgres" }),
  ).find((x) => x.name === "DATABASE_URL");
  assert.equal(b.urteil, "form");
  assert.match(b.formfehler, /6543/);
  // Eine gewoehnliche lokale Datenbank auf 5432 ist dagegen voellig richtig.
  const lokal = pruefeUmgebung(gesund({ DATABASE_URL: "postgresql://u:p@localhost:5432/aicoach" })).find(
    (x) => x.name === "DATABASE_URL",
  );
  assert.equal(lokal.urteil, "ok");
});

test("DER Fall von heute: APP_URL zeigt auf die alte Domain", () => {
  const q = querbezuege(gesund({ APP_URL: "https://project-x-gamma-five.vercel.app" }), "sniixx.com");
  const treffer = q.find((x) => x.titel.includes("APP_URL"));
  assert.equal(treffer.ok, false);
  assert.match(treffer.text, /sniixx\.com/);
  assert.match(treffer.text, /project-x-gamma-five/);
});

test("passt APP_URL zur Adresse der Seite, ist der Querbezug gruen", () => {
  const q = querbezuege(gesund(), "sniixx.com");
  assert.equal(q.find((x) => x.titel.includes("APP_URL")).ok, true);
  // Gross-/Kleinschreibung darf keinen Fehlalarm ausloesen.
  assert.equal(querbezuege(gesund(), "SNIIXX.COM").find((x) => x.titel.includes("APP_URL")).ok, true);
});

test("gleiche Geheimnisse fuer Cron und intern werden gemeldet", () => {
  const q = querbezuege(gesund({ CRON_SECRET: "x", INTERNAL_SECRET: "x" }), null);
  const treffer = q.find((x) => x.titel.includes("CRON_SECRET"));
  assert.equal(treffer.ok, false);
  // Der gemeinsame Wert selbst darf dabei nicht auftauchen.
  assert.ok(!treffer.text.includes('"x"'));
});

test("ein leerer String zaehlt als nicht gesetzt", () => {
  // Vercel laesst eine Variable mit leerem Wert zu — das ist der tueckischste
  // Fall, weil sie im Dashboard vorhanden aussieht.
  const b = pruefeUmgebung(gesund({ CRON_SECRET: "   " })).find((x) => x.name === "CRON_SECRET");
  assert.equal(b.gesetzt, false);
  assert.equal(b.urteil, "fehlt");
});

test("jede Variable traegt eine Folge, keine ist doppelt", () => {
  const namen = VARIABLEN.map((v) => v.name);
  assert.equal(new Set(namen).size, namen.length, "doppelter Eintrag in VARIABLEN");
  for (const v of VARIABLEN) {
    assert.ok(v.folge.length > 20, `${v.name} hat keine brauchbare Folge-Beschreibung`);
  }
});

test("die Liste kennt jede Variable, die der Anwendungscode liest", async () => {
  // Die Liste ist ausdruecklich, nicht aus process.env abgeleitet — also muss
  // etwas sie GEGEN DEN CODE halten, sonst faellt eine neue Variable dort
  // weder als "fehlt" noch als "ok" auf. Am 07.09.2026 fehlten 19 Namen,
  // darunter WHATSAPP_APP_SECRET (Pflicht fuer den Webhook) und RESEND_API_KEY.
  const { readdirSync, readFileSync, statSync } = await import("node:fs");
  const path = await import("node:path");
  const wurzel = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const dateien = [];
  const gehe = (p) => {
    for (const e of readdirSync(p)) {
      const voll = path.join(p, e);
      if (e === "node_modules" || e === ".next") continue;
      if (statSync(voll).isDirectory()) gehe(voll);
      else if (/\.(ts|tsx)$/.test(e)) dateien.push(voll);
    }
  };
  for (const o of ["app", "lib", "components", "db"]) gehe(path.join(wurzel, o));
  for (const einzel of [
    "proxy.ts",
    "drizzle.config.ts",
    "instrumentation.ts",
    "instrumentation-client.ts",
    "sentry.server.config.ts",
    "sentry.edge.config.ts",
  ]) {
    try {
      statSync(path.join(wurzel, einzel));
      dateien.push(path.join(wurzel, einzel));
    } catch {
      // Datei gibt es (noch) nicht — dann liest sie auch nichts.
    }
  }

  const gelesen = new Set();
  for (const d of dateien) {
    for (const m of readFileSync(d, "utf8").matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) gelesen.add(m[1]);
  }
  // Bewusst NICHT in der Liste: was Vercel oder Node selbst setzen, und die
  // Stellschrauben mit Vorgabe im Code (Modelle, Budgets, Fristen) — die sind
  // Einstellungen fuer Experimente, keine Einrichtung.
  const bewusstNicht = (n) =>
    n === "NODE_ENV" ||
    n === "NEXT_RUNTIME" ||
    n.startsWith("VERCEL_") ||
    (n.startsWith("COACH_") && n !== "COACH_INVITE_REQUIRED") ||
    n.startsWith("LLM_") ||
    (n.startsWith("OPENROUTER_") && n !== "OPENROUTER_API_KEY") ||
    n === "ANTHROPIC_FRIST_MS" ||
    // Diese setzt der Code SELBST, damit librsvg die mitgelieferte Schrift
    // findet (lib/schrift.ts). Auf /admin waere sie eine Einrichtung, die
    // niemand vornehmen muss — gelesen wird sie nur, um eine von aussen
    // gesetzte nicht zu ueberschreiben.
    n === "FONTCONFIG_FILE" ||
    // Der Sichtpruefungs-Bypass, der nie committet wird (.local/sichtpruefung).
    n === "TEST_USER_ID";
  const gelistet = new Set(VARIABLEN.map((v) => v.name));
  const fehlend = [...gelesen].filter((n) => !gelistet.has(n) && !bewusstNicht(n)).sort();
  assert.deepEqual(fehlend, [], `Der Code liest Variablen, die /admin nicht kennt: ${fehlend.join(", ")}`);
  // Und umgekehrt: kein Eintrag, den niemand mehr liest.
  const verwaist = [...gelistet].filter((n) => !gelesen.has(n)).sort();
  assert.deepEqual(verwaist, [], `In der Liste, aber nirgends gelesen: ${verwaist.join(", ")}`);
});
