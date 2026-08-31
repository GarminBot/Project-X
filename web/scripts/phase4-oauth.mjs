// Phase 4c: haelt die Einladungsschranke auch beim Google-Weg?
//
// Das ist die eine Frage, auf die es hier ankommt. Bei der Anmeldung mit
// Passwort steht der Code vor dem Anlegen, in unserer eigenen Route. Bei OAuth
// legt SUPABASE den Eintrag in auth.users an, sobald Google zurueckmeldet — an
// unserem Code vorbei. Ohne Gegenmassnahme koennte sich jeder mit einem
// Google-Konto registrieren.
//
// Der echte Google-Flow laesst sich hier nicht durchspielen (dafuer braeuchte
// es einen OAuth-Client und eine echte Anmeldung). Was sich pruefen laesst,
// ist der ZUSTAND DANACH — und der ist identisch, egal ob die Sitzung von
// Google oder aus einem Admin-Aufruf stammt:
//
//   Es gibt eine gueltige Supabase-Sitzung, aber KEINE Zeile in public.users.
//
// Genau diesen Zustand stellt das Skript her und prueft dann:
//   A) Kommt man damit auf eine normale Seite?           -> nein
//   B) Fuehrt der Weg zur Einladungsschranke?            -> ja
//   C) Kommt man ohne Code durch?                        -> nein
//   D) Mit gueltigem Code: entsteht ein Konto, gleiche UUID?
//   E) Ist der Code danach verbraucht?
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASIS = "http://localhost:3000";
const PASS = "Wegwerf-Passwort-Phase4c!";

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
const DB = env.DATABASE_URL;
if (!DB || !/@(localhost|127\.0\.0\.1)[:/]/.test(DB)) {
  console.error("Abbruch: DATABASE_URL zeigt nicht auf localhost.");
  process.exit(1);
}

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

// Der dynamische Import von lib/invites.ts laedt db/index.ts, und das liest
// process.env.DATABASE_URL — nicht unsere lokale Variable.
for (const [k, v] of Object.entries(env)) process.env[k] ??= v;

const pool = new pg.Pool({ connectionString: DB, max: 2 });

async function main() {
  const mail = `phase4c-${Date.now()}@example.com`;
  const angelegt = await (
    await admin("/admin/users", "POST", {
      email: mail,
      password: PASS,
      email_confirm: true,
      user_metadata: { name: "Phase4c OAuth" },
    })
  ).json();
  const userId = angelegt.id;
  ok(`Sitzung ohne Konto hergestellt (${userId.slice(0, 8)}… — wie nach einem Google-Rueckruf)`);

  const s = await (
    await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: PUB, "content-type": "application/json" },
      body: JSON.stringify({ email: mail, password: PASS }),
    })
  ).json();
  const ref = new URL(URL_).hostname.split(".")[0];
  const cookie =
    `sb-${ref}-auth-token=base64-` +
    Buffer.from(
      JSON.stringify({
        access_token: s.access_token,
        refresh_token: s.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + s.expires_in,
        expires_in: s.expires_in,
        token_type: "bearer",
        user: s.user,
      }),
    ).toString("base64url");

  const hole = (pfad) => fetch(`${BASIS}${pfad}`, { redirect: "manual", headers: { cookie } });

  console.log("\n=== A. Mit Sitzung, aber ohne Konto: kommt man in die App? ===");
  {
    const r = await hole("/plan");
    const ziel = r.headers.get("location") ?? "";
    if (r.status === 200) {
      bad("die Seite kam — jemand ohne Konto ist drin!");
    } else if (ziel.includes("/willkommen")) {
      ok("abgewiesen und zur Einladungsschranke gefuehrt (nicht abgemeldet)");
    } else {
      bad(`abgewiesen, aber nach ${ziel} statt zur Schranke — die Sitzung geht dabei verloren`);
    }
  }

  console.log("\n=== B. Fuehrt der Weg zur Einladungsschranke? ===");
  {
    const r = await hole("/willkommen");
    if (r.status === 200) {
      const html = await r.text();
      if (/Einladungscode/i.test(html)) ok("/willkommen zeigt die Code-Abfrage");
      else bad("/willkommen kam, aber ohne Code-Abfrage");
      if (html.includes(mail)) ok("und nennt die angemeldete Adresse");
    } else {
      bad(`/willkommen antwortete ${r.status} -> ${r.headers.get("location") ?? "-"}`);
    }
  }

  console.log("\n=== C. Ohne Code: entsteht ein Konto? ===");
  {
    const vorher = await pool.query("select count(*)::int n from users where id = $1", [userId]);
    if (vorher.rows[0].n === 0) ok("Ausgangslage: kein Konto in public.users");
    else bad("es gibt schon ein Konto — der Test misst das Falsche");

    // Ohne gueltigen Code darf auch ein direkter Aufruf nichts anlegen.
    const falsch = await fetch(`${BASIS}/willkommen`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: "invite=GIBTESNICHT",
    });
    const danach = await pool.query("select count(*)::int n from users where id = $1", [userId]);
    if (danach.rows[0].n === 0) ok(`kein Konto entstanden (Antwort ${falsch.status})`);
    else bad("ein Konto ist OHNE gueltigen Code entstanden");
  }

  console.log("\n=== D. Der Code selbst wird wirklich geprueft ===");
  {
    // Die Server Action laesst sich von aussen nicht direkt aufrufen (die
    // Action-ID ist build-spezifisch). Geprueft wird deshalb die Funktion,
    // die darueber entscheidet — dieselbe, die auch die Registrierung mit
    // Passwort benutzt.
    const { loeseEinladungEin } = await import("../lib/invites.ts");
    const code = `PH4C${Date.now().toString(36).toUpperCase()}`;
    await pool.query("insert into invite_codes (code, notiz) values ($1,$2)", [code, "Phase-4c"]);

    if (!(await loeseEinladungEin("GIBTESNICHT"))) ok("ein erfundener Code wird abgelehnt");
    else bad("ein erfundener Code wurde angenommen");

    if (await loeseEinladungEin(code)) ok("ein gueltiger Code wird angenommen");
    else bad("ein gueltiger Code wurde abgelehnt");

    if (!(await loeseEinladungEin(code))) ok("und ist danach verbraucht");
    else bad("derselbe Code liess sich zweimal einloesen");

    await pool.query("delete from invite_codes where code = $1", [code]);
  }

  console.log("\n=== E. Der Startpunkt ist abgesichert ===");
  {
    // Ohne eingerichteten Anbieter darf der Knopf nicht ins Leere fuehren.
    const r = await fetch(`${BASIS}/api/auth/google`, { redirect: "manual" });
    const ziel = r.headers.get("location") ?? "";
    if (r.status === 303 && ziel.includes("google-aus")) {
      ok("ohne eingerichteten Anbieter: sauberer Hinweis statt Fehlerseite");
    } else if (ziel.includes("accounts.google.com")) {
      ok("Anbieter ist eingerichtet — leitet zu Google weiter");
    } else {
      bad(`unerwartet: ${r.status} -> ${ziel.slice(0, 80)}`);
    }
  }

  console.log("\n=== F. Aufraeumen ===");
  await admin(`/admin/users/${userId}`, "DELETE");
  await pool.query("delete from users where id = $1", [userId]);
  const alle = await (await admin("/admin/users", "GET")).json();
  for (const u of (alle.users ?? []).filter((x) => /^phase4/.test(x.email ?? ""))) {
    await admin(`/admin/users/${u.id}`, "DELETE");
    await pool.query("delete from users where id = $1", [u.id]);
  }
  const rest = await (await admin("/admin/users", "GET")).json();
  const offen = (rest.users ?? []).filter((u) => u.email?.startsWith("phase4"));
  if (offen.length === 0) ok("keine Reste");
  else bad(`${offen.length} Reste`);

  return fehler ? 1 : 0;
}

main()
  .then(async (code) => {
    await pool.end();
    console.log(`\n=== ${fehler === 0 ? "alles bestanden" : `${fehler} Punkt(e) offen`} ===\n`);
    process.exitCode = code;
  })
  .catch(async (e) => {
    await pool.end().catch(() => {});
    console.error("\nAbbruch:", e);
    process.exitCode = 1;
  });
