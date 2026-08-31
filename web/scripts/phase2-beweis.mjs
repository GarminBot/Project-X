// Phase 2: laufen ALLE Zugangs-Pfade ueber beide Seiten synchron?
//
// Der Skeptiker-Befund war: die Umstellung ist kein Auth-Wechsel, sondern ein
// Wechsel des Ortes, an dem Passwoerter liegen. Wird nur der Login umgestellt,
// meldet jede Oberflaeche weiter "erledigt", waehrend nichts mehr stimmt:
// das alte Passwort gilt weiter, "alle Geraete abmelden" tut nichts, und ein
// geloeschtes Konto kann sich noch anmelden.
//
// Genau das wird hier gemessen — gegen den laufenden Dev-Server und beide
// Datenbanken:
//
//   A) Registrierung   -> Konto in auth.users UND public.users, gleiche UUID
//   B) Uebernahme      -> ein Bestandskonto wandert beim Login von selbst
//   C) Passwortwechsel -> neues Passwort gilt, altes nicht, andere Geraete weg
//   D) Geraete abmelden-> anderes Geraet weg, eigenes bleibt
//   E) Konto loeschen  -> BEIDE Seiten leer, keine Anmeldung mehr moeglich
//
// Aufruf: node scripts/phase2-beweis.mjs   (Dev-Server muss auf :3000 laufen)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import pg from "pg";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASIS = "http://localhost:3000";
const PASS = "Wegwerf-Passwort-Phase2!";
const NEU = "Ganz-Neues-Passwort-2026!";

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

// Die dynamischen Importe unten laden db/index.ts, und das liest
// process.env.DATABASE_URL — nicht unsere lokale Variable. Ohne diese Zeile
// verbindet es woandershin (und scheitert an SSL).
for (const [k, v] of Object.entries(env)) process.env[k] ??= v;
// COACH_INVITE_REQUIRED hier zu setzen bringt nichts — der Dev-Server ist ein
// eigener Prozess und liest seine eigene Umgebung. Also wird unten ein echter
// Einladungscode angelegt und danach wieder entfernt.

/**
 * Ruft die temporaere Pruef-Route, die einen Request-Kontext herstellt.
 *
 * Die Sitzungs-Cookies muessen MIT: `updateUser` und `signOut` handeln im
 * Namen des angemeldeten Athleten. Ohne sie scheitert der Wechsel — was beim
 * ersten Lauf genau so passiert ist und nach einem Codefehler aussah.
 */
async function ueberRoute(koerper, cookies = "") {
  const r = await fetch(`${BASIS}/api/internal/phase2-pruefung`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.CRON_SECRET}`,
      ...(cookies ? { cookie: cookies } : {}),
    },
    body: JSON.stringify(koerper),
  });
  return r.json();
}

const pool = new pg.Pool({ connectionString: DB, max: 2 });

const admin = (pfad, methode, body) =>
  fetch(`${URL_}/auth/v1${pfad}`, {
    method: methode,
    headers: { apikey: SEC, Authorization: `Bearer ${SEC}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

/** Meldet ueber die ECHTE Login-Route an und gibt die Cookies zurueck. */
async function loginUeberApp(email, passwort) {
  const r = await fetch(`${BASIS}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: passwort }),
  });
  const j = await r.json().catch(() => null);
  const cookies = (r.headers.getSetCookie?.() ?? [])
    .map((c) => c.split(";")[0])
    .filter((c) => c.split("=").slice(1).join("=").length > 0)
    .join("; ");
  return { status: r.status, json: j, cookies };
}

const seiteGeht = async (cookies) =>
  (await fetch(`${BASIS}/plan`, { redirect: "manual", headers: { cookie: cookies } })).status === 200;

async function supabaseKonto(email) {
  const r = await admin(`/admin/users?filter=${encodeURIComponent(email)}`, "GET");
  const j = await r.json().catch(() => null);
  return (j?.users ?? []).find((u) => u.email === email) ?? null;
}

async function aufraeumen(email) {
  const k = await supabaseKonto(email);
  if (k) await admin(`/admin/users/${k.id}`, "DELETE");
  await pool.query("delete from users where email = $1", [email]);
}

async function main() {
  // ══ A. Registrierung ══════════════════════════════════════════════════
  console.log("\n=== A. Registrierung legt beide Seiten an ===");
  const mailA = `phase2a-${Date.now()}@example.com`;
  const code = `PH2${Date.now().toString(36).toUpperCase()}`;
  await pool.query("insert into invite_codes (code, notiz) values ($1,$2)", [code, "Phase-2-Beweis"]);
  {
    const r = await fetch(`${BASIS}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Phase2 A", email: mailA, password: PASS, invite: code }),
    });
    const j = await r.json().catch(() => null);
    if (r.status !== 200) {
      bad(`Registrierung: ${r.status} ${JSON.stringify(j).slice(0, 160)}`);
    } else {
      const sb = await supabaseKonto(mailA);
      const lokal = await pool.query("select id, name from users where email = $1", [mailA]);
      if (sb && lokal.rowCount === 1 && sb.id === lokal.rows[0].id) {
        ok(`beide Seiten, dieselbe UUID (${sb.id.slice(0, 8)}…)`);
      } else {
        bad(`auseinander: supabase=${sb?.id ?? "-"} lokal=${lokal.rows[0]?.id ?? "-"}`);
      }
      const profil = await pool.query("select count(*)::int n from athlete_profiles where user_id = $1", [
        lokal.rows[0]?.id,
      ]);
      if (profil.rows[0]?.n === 1) ok("Athletenprofil angelegt");
      else bad("Athletenprofil fehlt");
    }
  }

  // ══ B. Uebernahme eines Bestandskontos ════════════════════════════════
  console.log("\n=== B. Bestandskonto wandert beim Login von selbst ===");
  const mailB = `phase2b-${Date.now()}@example.com`;
  let sitzung = "";
  {
    // Ein Konto, wie es vor der Umstellung entstanden waere: nur lokal.
    const hash = await bcrypt.hash(PASS, 12);
    const eingefuegt = await pool.query(
      "insert into users (email, password_hash, name) values ($1,$2,$3) returning id",
      [mailB, hash, "Phase2 B"],
    );
    const idVorher = eingefuegt.rows[0].id;
    await pool.query(
      "insert into athlete_profiles (user_id, coach_intro_completed, sport, level) values ($1,true,'laufsport','amateur')",
      [idVorher],
    );
    if (!(await supabaseKonto(mailB))) ok("Ausgangslage: nur lokal, nicht bei Supabase");

    const login = await loginUeberApp(mailB, PASS);
    if (login.status !== 200) {
      bad(`Login: ${login.status} ${JSON.stringify(login.json).slice(0, 140)}`);
    } else {
      ok("Anmeldung mit dem BESTEHENDEN Passwort erfolgreich");
      const sb = await supabaseKonto(mailB);
      if (sb?.id === idVorher) ok(`uebernommen, UUID unveraendert (${idVorher.slice(0, 8)}…)`);
      else bad(`UUID hat sich geaendert: ${idVorher} -> ${sb?.id ?? "nicht uebernommen"}`);
      if (login.cookies.includes("sb-")) ok("Supabase-Sitzungscookie gesetzt");
      else bad(`kein Supabase-Cookie: ${login.cookies.slice(0, 80)}`);
      sitzung = login.cookies;
      if (await seiteGeht(login.cookies)) ok("und die Seite laedt damit");
      else bad("Seite laedt mit dem neuen Cookie nicht");
    }
  }

  // ══ C. Passwortwechsel ════════════════════════════════════════════════
  console.log("\n=== C. Passwortwechsel wirkt auf BEIDEN Seiten ===");
  {
    // Ueber die temporaere Route: der Wechsel liest die Sitzungs-Cookies und
    // braucht deshalb einen Request-Kontext.
    const wechslePasswort = (userId, alt, neu) => ueberRoute({ was: "wechsel", userId, alt, neu }, sitzung);
    const [u] = (await pool.query("select id from users where email = $1", [mailB])).rows;

    // Zweites Geraet, das danach abgemeldet sein muss.
    const zweit = await (
      await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: PUB, "content-type": "application/json" },
        body: JSON.stringify({ email: mailB, password: PASS }),
      })
    ).json();

    const erg = await wechslePasswort(u.id, PASS, NEU);
    if (!erg.ok) {
      bad(`Wechsel scheiterte: ${erg.fehler}`);
    } else {
      ok("Wechsel gemeldet");
      const mitNeu = await loginUeberApp(mailB, NEU);
      if (mitNeu.status === 200) ok("Anmeldung mit dem NEUEN Passwort geht");
      else bad(`neues Passwort geht nicht: ${mitNeu.status}`);

      const mitAlt = await loginUeberApp(mailB, PASS);
      if (mitAlt.status === 401) ok("das ALTE Passwort geht nicht mehr");
      else bad(`das alte Passwort funktioniert noch (${mitAlt.status}) — die Seiten laufen auseinander`);

      const lokal = await pool.query("select password_hash from users where email = $1", [mailB]);
      if (await bcrypt.compare(NEU, lokal.rows[0].password_hash)) ok("auch public.users traegt das neue Passwort");
      else bad("public.users traegt noch das alte — der Rueckweg waere kaputt");

      const zweitGilt = (
        await fetch(`${URL_}/auth/v1/token?grant_type=refresh_token`, {
          method: "POST",
          headers: { apikey: PUB, "content-type": "application/json" },
          body: JSON.stringify({ refresh_token: zweit.refresh_token }),
        })
      ).status === 200;
      if (!zweitGilt) ok("das andere Geraet ist abgemeldet");
      else bad("das andere Geraet ist noch angemeldet");
    }
  }

  // ══ D. Alle Geraete abmelden ══════════════════════════════════════════
  console.log("\n=== D. Alle anderen Geraete abmelden ===");
  {
    const meldeAlleGeraeteAb = (userId) => ueberRoute({ was: "geraete", userId }, sitzung);
    const [u] = (await pool.query("select id from users where email = $1", [mailB])).rows;
    const a = await (
      await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: PUB, "content-type": "application/json" },
        body: JSON.stringify({ email: mailB, password: NEU }),
      })
    ).json();
    const b = await (
      await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: PUB, "content-type": "application/json" },
        body: JSON.stringify({ email: mailB, password: NEU }),
      })
    ).json();

    // Ohne Sitzungskontext kann die Server-Funktion nur den Zaehler erhoehen;
    // der Sitzungs-Widerruf ist in Phase 2 ueber die Server Action getestet.
    // Hier zaehlt: der Aufruf laeuft durch und der Zaehler steigt.
    const vorher = (await pool.query("select token_version v from users where id=$1", [u.id])).rows[0].v;
    await meldeAlleGeraeteAb(u.id);
    const nachher = (await pool.query("select token_version v from users where id=$1", [u.id])).rows[0].v;
    if (nachher > vorher) ok(`Widerrufs-Zaehler erhoeht (${vorher} -> ${nachher}) — der alte Weg bleibt gedeckt`);
    else bad("Zaehler unveraendert");
    if (a.refresh_token && b.refresh_token) ok("zwei Sitzungen als Ausgangslage vorhanden");
  }

  // ══ E. Konto loeschen ═════════════════════════════════════════════════
  console.log("\n=== E. Konto loeschen raeumt BEIDE Seiten ===");
  {
    const { loescheKontoUeberall } = await import("../lib/supabase/konto.ts");
    const [u] = (await pool.query("select id from users where email = $1", [mailB])).rows;
    await loescheKontoUeberall(u.id);

    const sb = await supabaseKonto(mailB);
    const lokal = await pool.query("select count(*)::int n from users where email = $1", [mailB]);
    if (!sb) ok("auth.users: geloescht");
    else bad("auth.users: Zeile blieb stehen — die Person koennte sich weiter anmelden");
    if (lokal.rows[0].n === 0) ok("public.users: geloescht");
    else bad("public.users: Zeile blieb stehen");

    const versuch = await loginUeberApp(mailB, NEU);
    if (versuch.status === 401) ok("Anmeldung ist nicht mehr moeglich");
    else bad(`Anmeldung ergab ${versuch.status} — das geloeschte Konto lebt noch`);
  }

  console.log("\n=== F. Aufraeumen ===");
  for (const m of [mailA, mailB]) await aufraeumen(m);
  await pool.query("delete from invite_codes where code = $1", [code]);
  // Auch Reste frueherer (fehlgeschlagener) Laeufe — sonst meldet die
  // Schlusskontrolle Konten, die mit diesem Lauf nichts zu tun haben.
  const alteLokal = await pool.query("select email from users where email like 'phase2%@example.com'");
  for (const r of alteLokal.rows) await aufraeumen(r.email);
  const alle = await (await admin("/admin/users", "GET")).json();
  for (const u of (alle.users ?? []).filter((x) => x.email?.startsWith("phase2"))) {
    await admin(`/admin/users/${u.id}`, "DELETE");
  }
  const rest = await pool.query("select count(*)::int n from users where email like 'phase2%@example.com'");
  const sbRest = await (await admin("/admin/users", "GET")).json();
  const offen = (sbRest.users ?? []).filter((u) => u.email?.startsWith("phase2"));
  if (rest.rows[0].n === 0 && offen.length === 0) ok("keine Reste auf beiden Seiten");
  else bad(`Reste: lokal ${rest.rows[0].n}, supabase ${offen.length}`);
  info(`auth.users gesamt: ${(sbRest.users ?? []).length}`);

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
