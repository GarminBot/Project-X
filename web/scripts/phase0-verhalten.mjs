// Phase 0, zweiter Teil: misst das VERHALTEN, das Phase 2 bestimmt.
//
// Zwei Fragen, die die Doku nur halb beantwortet und die man deshalb besser
// misst als glaubt:
//
//  A) Kann sich ein UNBESTAETIGTES Konto anmelden? Davon haengt ab, ob die
//     E-Mail-Bestaetigung ohne SMTP alle aussperrt (der Konflikt aus dem
//     Auftragsdokument) — oder nur eine Warnung erzeugt.
//  B) Wird ein Refresh-Token nach Gebrauch entwertet? Das ist der eigentliche
//     Sicherheitsgewinn gegenueber unserem 30-Tage-Cookie: ein abgeflossenes
//     Token ist nach kurzer Zeit wertlos.
//
// Legt zwei Wegwerf-Konten an (@example.invalid, eigene UUIDs) und raeumt sie
// am Ende restlos ab. Kein Mailversand: die Konten entstehen ueber die
// Admin-API, nicht ueber signUp — das schont zugleich das 2-Mails-pro-Stunde-
// Kontingent des eingebauten SMTP.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import pg from "pg";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PASS = "Wegwerf-Passwort-Phase0!";
const UNBESTAETIGT = "00000000-dead-4bee-8000-000000000002";
const ROTATION = "00000000-dead-4bee-8000-000000000003";

function ladeEnv(datei) {
  const p = path.join(WEB, datei);
  const o = {};
  if (!fs.existsSync(p)) return o;
  for (const z of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = z.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) o[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return o;
}
const env = ladeEnv(".env.local");
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
const PUB = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SEC = env.SUPABASE_SECRET_KEY;
const DB = ladeEnv(".env.production.local").DATABASE_URL;

let fehler = 0;
const ok = (t) => console.log(`  OK    ${t}`);
const bad = (t) => {
  fehler++;
  console.log(`  !!    ${t}`);
};
const info = (t) => console.log(`        ${t}`);

const admin = (pfad, methode, body) =>
  fetch(`${URL_}/auth/v1${pfad}`, {
    method: methode,
    headers: { apikey: SEC, Authorization: `Bearer ${SEC}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

const anmelden = (email, password) =>
  fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: PUB, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

const erneuern = (refresh_token) =>
  fetch(`${URL_}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: PUB, "content-type": "application/json" },
    body: JSON.stringify({ refresh_token }),
  });

async function main() {
  const hash = await bcrypt.hash(PASS, 12);

  console.log("\n=== A. Darf sich ein UNBESTAETIGTES Konto anmelden? ===");
  const mailA = `phase0-unbestaetigt-${Date.now()}@example.invalid`;
  {
    const r = await admin("/admin/users", "POST", {
      id: UNBESTAETIGT,
      email: mailA,
      password_hash: hash,
      email_confirm: false, // genau der Zustand nach einem signUp ohne Mailklick
    });
    if (!r.ok) {
      bad(`Anlegen scheiterte: ${r.status} ${(await r.text()).slice(0, 200)}`);
      return 1;
    }
    const j = await r.json();
    ok(`angelegt, email_confirmed_at = ${j.email_confirmed_at ?? "null (unbestaetigt)"}`);

    const login = await anmelden(mailA, PASS);
    const lj = await login.json().catch(() => null);
    if (login.status === 200 && lj?.access_token) {
      bad("ANMELDUNG GELINGT trotz fehlender Bestaetigung");
      info("-> Die E-Mail-Bestaetigung waere dann keine Zugangsschranke,");
      info("   sondern nur ein Vermerk. Muss in Phase 2 selbst geprueft werden.");
    } else {
      ok(`abgelehnt (${login.status}: ${lj?.error_code ?? lj?.error ?? "?"})`);
      info("-> BESTAETIGT den Konflikt aus dem Auftragsdokument: mit aktiver");
      info("   Bestaetigung und ohne SMTP kommt niemand mehr hinein.");
      info("   Deshalb bleibt der Schalter aus, bis der Mailversand steht.");
    }

    // Gegenprobe: nachtraeglich bestaetigen -> muss dann gehen
    await admin(`/admin/users/${UNBESTAETIGT}`, "PUT", { email_confirm: true });
    const login2 = await anmelden(mailA, PASS);
    if (login2.status === 200) ok("nach nachtraeglicher Bestaetigung: Anmeldung gelingt");
    else bad(`auch nach Bestaetigung abgelehnt (${login2.status}) — unerwartet`);
  }

  console.log("\n=== B. Wird ein Refresh-Token nach Gebrauch entwertet? ===");
  const mailB = `phase0-rotation-${Date.now()}@example.invalid`;
  {
    await admin("/admin/users", "POST", {
      id: ROTATION,
      email: mailB,
      password_hash: hash,
      email_confirm: true,
    });
    const j = await (await anmelden(mailB, PASS)).json();
    const alt = j.refresh_token;
    ok(`Anmeldung liefert Refresh-Token (${alt.length} Zeichen)`);

    const e1 = await erneuern(alt);
    const j1 = await e1.json().catch(() => null);
    if (e1.status !== 200) {
      bad(`Erneuern scheiterte: ${e1.status}`);
    } else {
      ok(`Erneuern liefert neues Access-Token${j1.refresh_token !== alt ? " UND neues Refresh-Token" : ""}`);
      if (j1.refresh_token === alt) info("Hinweis: Refresh-Token bleibt gleich (keine Rotation)");

      // Das ALTE Token erneut einloesen. Zwei legitime Ausgaenge:
      //  - abgelehnt -> strikte Rotation
      //  - akzeptiert -> Reuse-Interval (Schutz gegen Wettlauf paralleler Tabs)
      const e2 = await erneuern(alt);
      if (e2.status === 200) {
        const j2 = await e2.json();
        if (j2.access_token === j1.access_token) {
          ok("altes Token liefert dieselbe Sitzung zurueck -> Reuse-Interval greift");
          info("(Absicht: parallele Tabs sollen sich nicht gegenseitig abmelden)");
        } else ok("altes Token noch gueltig -> Reuse-Interval, neue Sitzung");
      } else {
        const j2 = await e2.json().catch(() => null);
        ok(`altes Token abgelehnt (${e2.status}: ${j2?.error_code ?? "?"}) -> strikte Rotation`);
      }
    }
  }

  console.log("\n=== C. Aufraeumen ===");
  for (const id of [UNBESTAETIGT, ROTATION]) {
    const r = await admin(`/admin/users/${id}`, "DELETE");
    if (r.ok) ok(`geloescht: ${id.slice(-12)}`);
    else bad(`Loeschen von ${id} antwortete ${r.status}`);
  }
  {
    const pool = new pg.Pool({ connectionString: DB, ssl: { rejectUnauthorized: false }, max: 1 });
    const r = await pool.query("select count(*)::int n from auth.users");
    if (r.rows[0].n === 0) ok("auth.users ist wieder leer");
    else bad(`auth.users enthaelt noch ${r.rows[0].n} Zeilen`);
    await pool.end();
  }
  return fehler ? 1 : 0;
}

main()
  .then((code) => {
    console.log(`\n=== Ergebnis: ${fehler === 0 ? "alles bestanden" : `${fehler} Punkt(e) offen`} ===\n`);
    process.exitCode = code;
  })
  .catch((e) => {
    console.error("\nAbbruch mit Ausnahme:", e);
    process.exitCode = 1;
  });
