// Der Riegel gegen den gespaltenen Zugang (lib/supabase/gespalten.ts).
//
// Gefunden am 08.09.2026: `.env.local` traegt eine LOKALE DATABASE_URL und
// zugleich die GEHOSTETE NEXT_PUBLIC_SUPABASE_URL. Ein lokaler Lauf legt damit
// echte Logins an — und, schlimmer, `loescheKontoUeberall` wuerde den Login
// eines echten Athleten loeschen, waehrend die Kaskade nur lokale Zeilen
// trifft.
//
// Zwei Zusagen werden hier festgehalten:
//   1. Die Erkennung trifft genau die eine gefaehrliche Kombination.
//   2. JEDER schreibende Admin-Aufruf geht durch den Riegel — sonst waere die
//      vergessene Stelle die gefaehrliche.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pruefeZugang } from "../lib/supabase/gespalten.ts";

const LOKAL = "postgresql://postgres:pw@localhost:5432/aicoach";
const GEHOSTET = "postgresql://postgres.abc:pw@aws-0-eu-central-2.pooler.supabase.com:6543/postgres";
const SB_PROD = "https://poabzozwbovukuqpberh.supabase.co";
const SB_LOKAL = "http://127.0.0.1:54321";

test("lokale Datenbank + gehostetes Supabase ist gespalten", () => {
  const lage = pruefeZugang({ DATABASE_URL: LOKAL, NEXT_PUBLIC_SUPABASE_URL: SB_PROD });
  assert.equal(lage.gespalten, true);
  assert.match(lage.grund, /LOKALE Datenbank/);
  assert.match(lage.grund, /GEHOSTETE/);
});

test("stimmige Kombinationen laufen unveraendert durch", () => {
  // Produktion: beides gehostet.
  assert.equal(pruefeZugang({ DATABASE_URL: GEHOSTET, NEXT_PUBLIC_SUPABASE_URL: SB_PROD }).gespalten, false);
  // Voll lokal (supabase start).
  assert.equal(pruefeZugang({ DATABASE_URL: LOKAL, NEXT_PUBLIC_SUPABASE_URL: SB_LOKAL }).gespalten, false);
  // 127.0.0.1 und ::1 sind dasselbe wie localhost.
  assert.equal(
    pruefeZugang({ DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/db", NEXT_PUBLIC_SUPABASE_URL: SB_LOKAL }).gespalten,
    false,
  );
  // Fehlt eine Seite, ist das nicht Sache dieses Riegels.
  assert.equal(pruefeZugang({ NEXT_PUBLIC_SUPABASE_URL: SB_PROD }).gespalten, false);
  assert.equal(pruefeZugang({ DATABASE_URL: LOKAL }).gespalten, false);
});

test("127.0.0.1 gegen gehostetes Supabase wird ebenfalls erkannt", () => {
  assert.equal(
    pruefeZugang({ DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/db", NEXT_PUBLIC_SUPABASE_URL: SB_PROD }).gespalten,
    true,
  );
});

test("der Notausgang hebt den Riegel auf — und nur der exakte Wert", () => {
  const basis = { DATABASE_URL: LOKAL, NEXT_PUBLIC_SUPABASE_URL: SB_PROD };
  assert.equal(pruefeZugang({ ...basis, SUPABASE_ZUGANG_GESPALTEN_OK: "1" }).gespalten, false);
  // "ja", "true", leer: kein Notausgang. Ein Tippfehler soll nicht oeffnen.
  for (const wert of ["", "0", "true", "ja"]) {
    assert.equal(pruefeZugang({ ...basis, SUPABASE_ZUGANG_GESPALTEN_OK: wert }).gespalten, true, `Wert "${wert}"`);
  }
});

test("jeder schreibende Admin-Aufruf geht durch den Riegel", () => {
  const quelle = readFileSync(new URL("../lib/supabase/konto.ts", import.meta.url), "utf8");
  // Die Funktionen, die bei gespaltenem Zugang ECHTE Zugaenge veraendern
  // wuerden. Kommt eine dazu, gehoert sie hier hinein — sonst ist sie die
  // Luecke.
  const schreibend = ["legeKontoAn", "neuerBestaetigungsToken", "setzePasswortAlsAdmin", "loescheKontoUeberall"];
  for (const name of schreibend) {
    const start = quelle.indexOf(`export async function ${name}`);
    assert.ok(start > 0, `${name} nicht gefunden`);
    // Bis zum naechsten export — der Riegel muss im Rumpf stehen, nicht
    // irgendwo in der Datei.
    const rest = quelle.slice(start);
    const ende = rest.indexOf("\nexport ", 1);
    const rumpf = ende > 0 ? rest.slice(0, ende) : rest;
    assert.match(rumpf, /verlangeStimmigenZugang\(\)/, `${name} ruft den Riegel nicht auf`);
  }
});

test("der Riegel sperrt NICHT das Anmelden und Lesen", () => {
  const quelle = readFileSync(new URL("../lib/supabase/konto.ts", import.meta.url), "utf8");
  // Sonst waere lokales Arbeiten gegen ein echtes Konto unmoeglich, und der
  // Riegel waere das groessere Aergernis als die Falle.
  for (const name of ["meldeAn", "istAdresseBestaetigt", "passwortStimmt"]) {
    const start = quelle.indexOf(`export async function ${name}`);
    assert.ok(start > 0, `${name} nicht gefunden`);
    const rest = quelle.slice(start);
    const ende = rest.indexOf("\nexport ", 1);
    const rumpf = ende > 0 ? rest.slice(0, ende) : rest;
    assert.ok(!/verlangeStimmigenZugang/.test(rumpf), `${name} darf nicht gesperrt sein`);
  }
});
