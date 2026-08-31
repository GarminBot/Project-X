// Phase 2: Womit ersetzen wir `users.token_version`?
//
// Heute erhoeht jeder Passwortwechsel, jeder Reset und "alle Geraete abmelden"
// einen Zaehler, und jede Sitzung mit altem Stand ist damit sofort tot.
//
// Bei Supabase gibt es das nicht — und die Ersatz-Mechanismen des Anbieters
// (Refresh-Token-Rotation, Session-Timebox) sind Pro-Plan, den dieses Projekt
// nicht hat. Zugleich laufen Refresh-Tokens laut Doku NIE ab. Ohne Ersatz
// waere ein abgeflossenes Token also unbegrenzt gueltig — schlechter als die
// heutigen 30 Tage.
//
// Deshalb wird hier gemessen, was tatsaechlich widerruft:
//   A) Passwortwechsel ueber die Sitzung des Athleten
//   B) Passwortwechsel ueber die Admin-API
//   C) signOut mit scope "others"
//   D) Loeschen der Zeilen in auth.sessions (unser Notnagel)
//
// Jeweils die Frage: gilt das Refresh-Token der ZWEITEN Sitzung danach noch?
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import pg from "pg";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ID = "00000000-dead-4bee-8000-00000000000a";
const PASS = "Wegwerf-Passwort-Phase2!";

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
const PROD_DB = ladeEnv(".env.production.local").DATABASE_URL;

const ok = (t) => console.log(`  OK    ${t}`);
const info = (t) => console.log(`        ${t}`);

const admin = (pfad, methode, body) =>
  fetch(`${URL_}/auth/v1${pfad}`, {
    method: methode,
    headers: { apikey: SEC, Authorization: `Bearer ${SEC}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

const anmelden = async (mail, pw) =>
  (
    await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: PUB, "content-type": "application/json" },
      body: JSON.stringify({ email: mail, password: pw }),
    })
  ).json();

/** Gilt dieses Refresh-Token noch? Das ist die eigentliche Frage. */
async function giltNoch(refresh) {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: PUB, "content-type": "application/json" },
    body: JSON.stringify({ refresh_token: refresh }),
  });
  return r.status === 200;
}

async function neuesKonto(marke) {
  await admin(`/admin/users/${ID}`, "DELETE").catch(() => {});
  const mail = `phase2-${marke}-${Date.now()}@example.com`;
  await admin("/admin/users", "POST", {
    id: ID,
    email: mail,
    password_hash: await bcrypt.hash(PASS, 12),
    email_confirm: true,
  });
  return mail;
}

async function main() {
  console.log("\n=== A. Passwortwechsel ueber die eigene Sitzung ===");
  {
    const mail = await neuesKonto("a");
    const s1 = await anmelden(mail, PASS);
    const s2 = await anmelden(mail, PASS); // zweites Geraet
    ok("zwei Sitzungen angelegt");

    await fetch(`${URL_}/auth/v1/user`, {
      method: "PUT",
      headers: { apikey: PUB, Authorization: `Bearer ${s1.access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ password: PASS + "-neu" }),
    });
    const nochGueltig = await giltNoch(s2.refresh_token);
    if (nochGueltig) {
      ok("das andere Geraet bleibt angemeldet");
      info("-> Ein Passwortwechsel allein sperrt niemanden aus. Wer das");
      info("   Passwort aendert, weil er einen Einbruch vermutet, waere");
      info("   damit NICHT geschuetzt. Braucht einen ausdruecklichen Widerruf.");
    } else {
      ok("das andere Geraet ist abgemeldet — Supabase widerruft selbst");
    }
  }

  console.log("\n=== B. Passwortwechsel ueber die Admin-API ===");
  {
    const mail = await neuesKonto("b");
    const s2 = await anmelden(mail, PASS);
    await admin(`/admin/users/${ID}`, "PUT", { password: PASS + "-admin" });
    const nochGueltig = await giltNoch(s2.refresh_token);
    ok(`bestehende Sitzung danach ${nochGueltig ? "GUELTIG" : "abgemeldet"}`);
    if (nochGueltig) info("-> Auch der Reset-Weg braucht einen eigenen Widerruf.");
  }

  console.log("\n=== C. signOut mit scope \"others\" ===");
  {
    const mail = await neuesKonto("c");
    const s1 = await anmelden(mail, PASS);
    const s2 = await anmelden(mail, PASS);
    const r = await fetch(`${URL_}/auth/v1/logout?scope=others`, {
      method: "POST",
      headers: { apikey: PUB, Authorization: `Bearer ${s1.access_token}` },
    });
    const zweiteWeg = !(await giltNoch(s2.refresh_token));
    const ersteBleibt = await giltNoch(s1.refresh_token);
    ok(`Antwort ${r.status}; anderes Geraet abgemeldet: ${zweiteWeg}; eigenes bleibt: ${ersteBleibt}`);
    if (zweiteWeg && ersteBleibt) {
      info('-> Genau das Verhalten, das "alle anderen Geraete abmelden" braucht.');
    }
  }

  console.log("\n=== D. Notnagel: auth.sessions per Datenbank leeren ===");
  {
    const mail = await neuesKonto("d");
    const s1 = await anmelden(mail, PASS);
    const pool = new pg.Pool({ connectionString: PROD_DB, ssl: { rejectUnauthorized: false }, max: 1 });
    const vorher = await pool.query("select count(*)::int n from auth.sessions where user_id=$1", [ID]);
    const del = await pool
      .query("delete from auth.sessions where user_id=$1", [ID])
      .then((r) => r.rowCount)
      .catch((e) => `FEHLER: ${e.message.slice(0, 60)}`);
    await pool.end();
    const nochGueltig = await giltNoch(s1.refresh_token);
    ok(`Sitzungen vorher ${vorher.rows[0].n}, geloescht: ${del}, Token danach gueltig: ${nochGueltig}`);
    if (!nochGueltig) {
      info("-> Funktioniert als Notnagel, wenn kein Athleten-Token zur Hand ist");
      info("   (z.B. Admin sperrt jemanden aus). Greift direkt in fremdes");
      info("   Schema — nur benutzen, wo C nicht geht.");
    }
  }

  console.log("\n=== E. Aufraeumen ===");
  {
    const d = await admin(`/admin/users/${ID}`, "DELETE");
    ok(`Wegwerf-Konto geloescht (${d.status})`);
    const pool = new pg.Pool({ connectionString: PROD_DB, ssl: { rejectUnauthorized: false }, max: 1 });
    const r = await pool.query("select count(*)::int n from auth.users");
    ok(`auth.users: ${r.rows[0].n} (erwartet 0)`);
    await pool.end();
  }
}

main()
  .then(() => console.log(""))
  .catch((e) => {
    console.error("\nAbbruch:", e);
    process.exitCode = 1;
  });
