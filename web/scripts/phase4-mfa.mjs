// Phase 4a: funktioniert der zweite Faktor wirklich — von der Einrichtung bis
// zur Anmeldung?
//
// Der Kern ist ein eigener TOTP-Rechner (RFC 6238, rund 20 Zeilen mit
// node:crypto). Ohne ihn liesse sich der Ablauf nur bis zum QR-Code testen und
// nicht bis zu der Frage, auf die es ankommt: sperrt der Code jemanden aus,
// der ihn nicht hat, und laesst er den durch, der ihn hat?
//
//   A) Einrichtung: enroll -> Code aus dem Geheimnis -> bestaetigen
//   B) Anmeldung:   Passwort allein reicht NICHT mehr
//   C) Der richtige Code kommt durch, ein falscher nicht
//   D) Der Notausgang des Betreibers raeumt den Faktor weg
//
// Aufruf: node scripts/phase4-mfa.mjs   (Dev-Server muss auf :3000 laufen)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHmac } from "node:crypto";
import bcrypt from "bcryptjs";
import pg from "pg";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASIS = "http://localhost:3000";
const PASS = "Wegwerf-Passwort-Phase4!";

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

// ── TOTP nach RFC 6238 ─────────────────────────────────────────────────────
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32ZuBytes(s) {
  let bits = "";
  for (const z of s.toUpperCase().replace(/=+$/, "")) {
    const i = B32.indexOf(z);
    if (i < 0) continue;
    bits += i.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
function totp(geheimnis, zeitMs = Date.now()) {
  const zaehler = Math.floor(zeitMs / 30000);
  const puffer = Buffer.alloc(8);
  puffer.writeBigUInt64BE(BigInt(zaehler));
  const h = createHmac("sha1", base32ZuBytes(geheimnis)).update(puffer).digest();
  const v = h[h.length - 1] & 0x0f;
  const zahl = ((h[v] & 0x7f) << 24) | (h[v + 1] << 16) | (h[v + 2] << 8) | h[v + 3];
  return String(zahl % 1000000).padStart(6, "0");
}

const admin = (pfad, methode, body) =>
  fetch(`${URL_}/auth/v1${pfad}`, {
    method: methode,
    headers: { apikey: SEC, Authorization: `Bearer ${SEC}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

/** Ruft die Supabase-Auth-API im Namen einer Sitzung. */
const alsNutzer = (pfad, methode, token, body) =>
  fetch(`${URL_}/auth/v1${pfad}`, {
    method: methode,
    headers: { apikey: PUB, Authorization: `Bearer ${token}`, "content-type": "application/json" },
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

const aalAus = (token) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).aal;

const pool = new pg.Pool({ connectionString: DB, max: 2 });

async function main() {
  const mail = `phase4-${Date.now()}@example.com`;
  const angelegt = await (
    await admin("/admin/users", "POST", {
      email: mail,
      password_hash: await bcrypt.hash(PASS, 12),
      email_confirm: true,
      user_metadata: { name: "Phase4 MFA" },
    })
  ).json();
  const userId = angelegt.id;
  await pool.query("insert into users (id, email, password_hash, name) values ($1,$2,$3,$4)", [
    userId,
    mail,
    await bcrypt.hash(PASS, 12),
    "Phase4 MFA",
  ]);
  await pool.query("insert into athlete_profiles (user_id) values ($1)", [userId]);
  ok(`Wegwerf-Konto angelegt (${userId.slice(0, 8)}…)`);

  console.log("\n=== A. Einrichtung ===");
  let sitzung = await anmelden(mail, PASS);
  ok(`angemeldet, Stufe ${aalAus(sitzung.access_token)}`);

  const eingeschrieben = await (
    await alsNutzer("/factors", "POST", sitzung.access_token, { factor_type: "totp", friendly_name: "Phase4" })
  ).json();
  if (!eingeschrieben?.totp?.secret) {
    bad(`enroll scheiterte: ${JSON.stringify(eingeschrieben).slice(0, 200)}`);
    return 1;
  }
  const faktorId = eingeschrieben.id;
  const geheimnis = eingeschrieben.totp.secret;
  ok(`Faktor angelegt, Geheimnis erhalten (${geheimnis.length} Zeichen)`);
  if (String(eingeschrieben.totp.qr_code ?? "").includes("<svg")) ok("QR-Code kommt als SVG");
  else info("QR-Code nicht als SVG — die Karte zeigt dann nur das Geheimnis");

  // Bestaetigen: challenge + verify mit einem selbst gerechneten Code.
  const ch = await (await alsNutzer(`/factors/${faktorId}/challenge`, "POST", sitzung.access_token)).json();
  const bestaetigt = await (
    await alsNutzer(`/factors/${faktorId}/verify`, "POST", sitzung.access_token, {
      challenge_id: ch.id,
      code: totp(geheimnis),
    })
  ).json();
  if (bestaetigt.access_token) {
    ok(`bestaetigt — der selbst gerechnete Code stimmt, Stufe jetzt ${aalAus(bestaetigt.access_token)}`);
    sitzung = bestaetigt;
  } else {
    bad(`verify scheiterte: ${JSON.stringify(bestaetigt).slice(0, 200)}`);
    return 1;
  }

  console.log("\n=== B. Anmeldung: Passwort allein reicht nicht mehr ===");
  const neu = await anmelden(mail, PASS);
  const stufe = aalAus(neu.access_token);
  if (stufe === "aal1") ok("Passwort ergibt nur aal1 — der zweite Schritt fehlt");
  else bad(`Passwort ergab sofort ${stufe} — der Faktor wirkt nicht`);

  // Und die App muss das auch durchsetzen: mit dieser halben Sitzung darf
  // keine Seite kommen.
  const ref = new URL(URL_).hostname.split(".")[0];
  const cookieAus = (s) =>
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

  const halb = await fetch(`${BASIS}/plan`, { redirect: "manual", headers: { cookie: cookieAus(neu) } });
  if (halb.status === 307 && (halb.headers.get("location") ?? "").includes("schritt=code")) {
    ok("die App leitet zur Code-Eingabe statt die Seite zu zeigen");
  } else {
    bad(`mit halber Sitzung: ${halb.status} ${halb.headers.get("location") ?? ""}`);
  }

  console.log("\n=== C. Der Code entscheidet ===");
  {
    const ch2 = await (await alsNutzer(`/factors/${faktorId}/challenge`, "POST", neu.access_token)).json();
    const falsch = await alsNutzer(`/factors/${faktorId}/verify`, "POST", neu.access_token, {
      challenge_id: ch2.id,
      code: "000000",
    });
    if (falsch.status >= 400) ok(`falscher Code abgelehnt (${falsch.status})`);
    else bad("ein falscher Code kam durch");

    const ch3 = await (await alsNutzer(`/factors/${faktorId}/challenge`, "POST", neu.access_token)).json();
    const richtig = await (
      await alsNutzer(`/factors/${faktorId}/verify`, "POST", neu.access_token, {
        challenge_id: ch3.id,
        code: totp(geheimnis),
      })
    ).json();
    if (richtig.access_token && aalAus(richtig.access_token) === "aal2") {
      ok("richtiger Code hebt die Sitzung auf aal2");
      const ganz = await fetch(`${BASIS}/plan`, { redirect: "manual", headers: { cookie: cookieAus(richtig) } });
      if (ganz.status === 200 || (ganz.headers.get("location") ?? "").includes("/coach")) {
        ok("und die App laesst die Seite jetzt durch");
      } else {
        bad(`mit voller Sitzung: ${ganz.status} ${ganz.headers.get("location") ?? ""}`);
      }
    } else {
      bad(`verify mit richtigem Code scheiterte: ${JSON.stringify(richtig).slice(0, 160)}`);
    }
  }

  console.log("\n=== D. Der Notausgang des Betreibers ===");
  {
    const liste = await (await admin(`/admin/users/${userId}/factors`, "GET")).json();
    const faktoren = Array.isArray(liste) ? liste : (liste.factors ?? []);
    if (faktoren.length > 0) ok(`Betreiber sieht ${faktoren.length} Faktor(en)`);
    else bad(`keine Faktoren gefunden: ${JSON.stringify(liste).slice(0, 160)}`);

    for (const f of faktoren) {
      const weg = await admin(`/admin/users/${userId}/factors/${f.id}`, "DELETE");
      if (weg.ok) ok(`Faktor entfernt (${weg.status})`);
      else bad(`Entfernen scheiterte: ${weg.status}`);
    }

    const danach = await anmelden(mail, PASS);
    if (aalAus(danach.access_token) === "aal1" && danach.access_token) {
      const s = await fetch(`${BASIS}/plan`, { redirect: "manual", headers: { cookie: cookieAus(danach) } });
      const durch = s.status === 200 || (s.headers.get("location") ?? "").includes("/coach");
      if (durch) ok("der Athlet kommt wieder mit dem Passwort allein hinein");
      else bad(`kommt weiterhin nicht durch: ${s.status} ${s.headers.get("location")}`);
    } else {
      bad("Anmeldung nach dem Entfernen scheiterte");
    }
  }

  console.log("\n=== E. Aufraeumen ===");
  await admin(`/admin/users/${userId}`, "DELETE");
  await pool.query("delete from users where id = $1", [userId]);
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
