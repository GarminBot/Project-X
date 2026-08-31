// Phase 1: der eigentliche Beweis — laeuft die App mit beiden Anmeldewegen?
//
// Die Waechter in tests/supabaseAuth.test.mjs pruefen den QUELLTEXT. Dass der
// Proxy tatsaechlich durchlaesst und die richtigen Seiten liefert, sagen sie
// nicht. Genau das misst dieses Skript, gegen den laufenden Dev-Server:
//
//   A) Ohne Cookie                      -> Umleitung auf /login   (Gating haelt)
//   B) Mit dem ALTEN Cookie             -> Seite kommt            (Regression!)
//   C) Mit einer SUPABASE-Sitzung       -> Seite kommt            (neuer Weg)
//   D) Die oeffentlichen Pfade          -> unveraendert erreichbar
//
// B ist der wichtigste Fall: er beweist, dass die Umstellung niemanden
// hinauswirft, der gerade angemeldet ist.
//
// Aufruf: node scripts/phase1-beweis.mjs   (Dev-Server muss auf :3000 laufen)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import pg from "pg";
import { SignJWT } from "jose";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASIS = "http://localhost:3000";
const ID = "00000000-dead-4bee-8000-000000000009";
const MAIL = `phase1-beweis-${Date.now()}@example.com`;
const PASS = "Wegwerf-Passwort-Phase1!";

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

// ── NUR GEGEN DIE LOKALE DATENBANK ─────────────────────────────────────────
// In diesem Projekt hat ein Test schon einmal in die Produktion geschrieben.
const DB = env.DATABASE_URL;
if (!DB || !/@(localhost|127\.0\.0\.1)[:/]/.test(DB)) {
  console.error("Abbruch: DATABASE_URL in .env.local zeigt nicht auf localhost.");
  process.exit(1);
}

let fehler = 0;
const ok = (t) => console.log(`  OK    ${t}`);
const bad = (t) => {
  fehler++;
  console.log(`  !!    ${t}`);
};

const pool = new pg.Pool({ connectionString: DB, max: 2 });

/** Ruft eine Seite auf, ohne Umleitungen zu folgen. */
async function hole(pfad, cookie) {
  const r = await fetch(`${BASIS}${pfad}`, {
    redirect: "manual",
    headers: cookie ? { cookie } : {},
  });
  return { status: r.status, ziel: r.headers.get("location") ?? "", text: r.status === 200 ? await r.text() : "" };
}

async function main() {
  // ── Aufbau: Konto in der lokalen Datenbank ──────────────────────────────
  await pool.query("delete from users where id = $1", [ID]);
  await pool.query(
    "insert into users (id, email, password_hash, name) values ($1,$2,$3,$4)",
    [ID, MAIL, await bcrypt.hash(PASS, 12), "Phase1 Beweis"],
  );
  await pool.query(
    "insert into athlete_profiles (user_id, coach_intro_completed, sport, level) values ($1,true,'laufsport','amateur') on conflict (user_id) do update set coach_intro_completed = true",
    [ID],
  );
  ok("Testkonto in der LOKALEN Datenbank angelegt");

  console.log("\n=== A. Ohne Cookie: das Gating muss halten ===");
  {
    const r = await hole("/plan");
    if (r.status === 307 && r.ziel.includes("/login")) ok(`umgeleitet auf ${r.ziel}`);
    else bad(`erwartet 307 -> /login, bekommen ${r.status} ${r.ziel}`);
  }

  console.log("\n=== B. Mit dem ALTEN Cookie (Regression) ===");
  {
    const token = await new SignJWT({ email: MAIL, name: "Phase1 Beweis", ver: 0 })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(ID)
      .setIssuedAt()
      .setExpirationTime("30d")
      .sign(new TextEncoder().encode(env.SESSION_SECRET));
    const r = await hole("/plan", `aicoach_session=${token}`);
    if (r.status === 200) ok("Seite kommt — wer angemeldet ist, bleibt es");
    else bad(`erwartet 200, bekommen ${r.status} ${r.ziel}`);

    // Und der Name aus dem alten Cookie erscheint weiterhin im Menue.
    const nav = await hole("/", `aicoach_session=${token}`);
    if (nav.status === 200 && nav.text.includes("Phase1 Beweis")) ok("Name aus dem alten Cookie steht im Menue");
    else if (nav.status === 200) console.log("        (Name nicht im HTML — Dashboard leitet ggf. um)");
    else bad(`Startseite: ${nav.status}`);
  }

  console.log("\n=== C. Mit einer SUPABASE-Sitzung (neuer Weg) ===");
  {
    // Konto mit DERSELBEN UUID in Supabase anlegen — genau wie der spaetere
    // Cut-over es tun wird.
    await fetch(`${URL_}/auth/v1/admin/users`, {
      method: "POST",
      headers: { apikey: SEC, Authorization: `Bearer ${SEC}`, "content-type": "application/json" },
      body: JSON.stringify({
        id: ID,
        email: MAIL,
        password_hash: await bcrypt.hash(PASS, 12),
        email_confirm: true,
        user_metadata: { name: "Phase1 Beweis" },
      }),
    });
    const j = await (
      await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: PUB, "content-type": "application/json" },
        body: JSON.stringify({ email: MAIL, password: PASS }),
      })
    ).json();
    if (!j.access_token) {
      bad(`Anmeldung bei Supabase scheiterte: ${JSON.stringify(j).slice(0, 160)}`);
      return 1;
    }
    ok("bei Supabase angemeldet");

    // Das Cookie so zusammensetzen, wie @supabase/ssr es speichert:
    // base64url-kodierte Sitzung unter sb-<ref>-auth-token.
    const ref = new URL(URL_).hostname.split(".")[0];
    const sitzung = {
      access_token: j.access_token,
      refresh_token: j.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + j.expires_in,
      expires_in: j.expires_in,
      token_type: "bearer",
      user: j.user,
    };
    const wert = "base64-" + Buffer.from(JSON.stringify(sitzung)).toString("base64url");
    const cookie = `sb-${ref}-auth-token=${wert}`;

    const r = await hole("/plan", cookie);
    if (r.status === 200) ok("Seite kommt — die Supabase-Sitzung wird akzeptiert");
    else bad(`erwartet 200, bekommen ${r.status} ${r.ziel}`);

    const nav = await hole("/", cookie);
    if (nav.status === 200 && nav.text.includes("Phase1 Beweis")) {
      ok("Name aus user_metadata steht im Menue");
    } else if (nav.status === 200) {
      console.log("        (Name nicht im HTML — Dashboard leitet ggf. um)");
    } else bad(`Startseite: ${nav.status}`);

    // Gegenprobe: ein verfaelschtes Token darf NICHT durchkommen.
    const kaputt = cookie.slice(0, -8) + "XXXXXXXX";
    const g = await hole("/plan", kaputt);
    if (g.status === 307) ok("verfaelschtes Token wird abgewiesen");
    else bad(`verfaelschtes Token ergab ${g.status} — die Signatur wird nicht geprueft!`);
  }

  console.log("\n=== D. Die oeffentlichen Pfade bleiben erreichbar ===");
  for (const [pfad, erwartet] of [
    ["/login", 200],
    ["/api/cron/activity-check", 401],
    ["/api/internal/proactive", 405], // nur POST — 405 beweist: erreichbar
  ]) {
    const r = await hole(pfad);
    if (r.status === erwartet) ok(`${pfad} -> ${r.status}`);
    else bad(`${pfad} -> ${r.status}, erwartet ${erwartet}${r.ziel ? ` (${r.ziel})` : ""}`);
  }

  console.log("\n=== E. Aufraeumen ===");
  {
    const d = await fetch(`${URL_}/auth/v1/admin/users/${ID}`, {
      method: "DELETE",
      headers: { apikey: SEC, Authorization: `Bearer ${SEC}` },
    });
    if (d.ok) ok("Supabase-Konto geloescht");
    else bad(`Loeschen antwortete ${d.status}`);
    await pool.query("delete from users where id = $1", [ID]);
    const rest = await pool.query("select count(*)::int n from users where id = $1", [ID]);
    if (rest.rows[0].n === 0) ok("lokales Konto geloescht");
    else bad("lokales Konto blieb liegen");
  }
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
    console.error("\nAbbruch mit Ausnahme:", e);
    process.exitCode = 1;
  });
