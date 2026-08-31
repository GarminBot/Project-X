// Phase 0: Beweist den Importweg an einem WEGWERF-Konto, bevor ein echtes
// angefasst wird.
//
// Bewusst ohne @supabase/ssr / supabase-js: Phase 0 soll keine Zeile
// Anwendungscode brauchen. Die Auth-REST-API wird direkt gerufen — was hier
// funktioniert, funktioniert nachher auch ueber die Bibliothek.
//
// Fasst NIE ein echtes Konto an: eigene UUID, eigene Wegwerf-Adresse, und am
// Ende wird geprueft, dass nichts zurueckbleibt.
//
// Aufruf:  node scripts/phase0-import.mjs          (nur pruefen, nichts anlegen)
//          node scripts/phase0-import.mjs --echt   (Wegwerf-Konto anlegen und aufraeumen)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import pg from "pg";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ECHT = process.argv.includes("--echt");

// Feste UUID: sie muss nach dem Import unveraendert in auth.users stehen —
// genau daran haengen die 19 Fremdschluessel der echten Konten.
const TEST_ID = "00000000-dead-4bee-8000-000000000001";
const TEST_MAIL = `phase0-wegwerf-${Date.now()}@example.invalid`;
const TEST_PASS = "Wegwerf-Passwort-Phase0!";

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

async function auth(pfad, { methode = "GET", key, body } = {}) {
  const r = await fetch(`${URL_}/auth/v1${pfad}`, {
    method: methode,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, json, text };
}

function mitDb(fn) {
  const pool = new pg.Pool({ connectionString: DB, ssl: { rejectUnauthorized: false }, max: 1 });
  return fn(pool).finally(() => pool.end());
}

async function main() {
  console.log("\n=== 1. Umgebungsvariablen ===");
  if (!URL_) bad("NEXT_PUBLIC_SUPABASE_URL fehlt");
  else ok(`URL ${URL_}`);
  for (const [name, wert, praefix] of [
    ["Publishable Key", PUB, "sb_publishable_"],
    ["Secret Key", SEC, "sb_secret_"],
  ]) {
    if (!wert) bad(`${name} fehlt`);
    else if (wert.startsWith(praefix)) ok(`${name} (neues Format, ${wert.length} Zeichen)`);
    else if (wert.startsWith("eyJ")) bad(`${name} ist ein ALTER JWT-Schluessel — wird Ende 2026 abgeschaltet`);
    else bad(`${name}: unerwartetes Format (${wert.slice(0, 8)}…)`);
  }
  if (fehler) {
    console.log("\nAbbruch: ohne die Schluessel geht nichts weiter.\n");
    return 1;
  }

  console.log("\n=== 2. Signaturschluessel: kann getClaims() lokal verifizieren? ===");
  {
    const r = await fetch(`${URL_}/auth/v1/.well-known/jwks.json`);
    const j = await r.json().catch(() => null);
    const keys = j?.keys ?? [];
    if (keys.length === 0) {
      bad("JWKS ist leer -> das Projekt signiert noch symmetrisch (HS256)");
      info("Folge: getClaims() muesste bei jeder Anfrage das Netz fragen.");
      info("Im Dashboard auf asymmetrische Signing Keys umstellen.");
    } else {
      ok(`JWKS liefert ${keys.length} Schluessel (${keys.map((k) => k.alg ?? k.kty).join(", ")})`);
      info("-> lokale Verifikation moeglich, kein Netzaufruf pro Anfrage.");
    }
  }

  console.log("\n=== 3. Auth-Einstellungen des Projekts ===");
  {
    const { status, json } = await auth("/settings", { key: PUB });
    if (status !== 200) bad(`/settings antwortet ${status}`);
    else {
      ok(`Registrierung offen: ${json.disable_signup === false ? "ja" : "nein"}`);
      const bestaetigung = json.mailer_autoconfirm === false;
      ok(`E-Mail-Bestaetigung verlangt: ${bestaetigung ? "JA" : "nein"}`);
      if (bestaetigung) {
        info("ACHTUNG: solange kein SMTP eingerichtet ist, kommt die");
        info("Bestaetigungsmail nicht an — eine Registrierung ueber signUp");
        info("bliebe unbestaetigt. Betrifft Phase 2, nicht den Import.");
      }
      const anbieter = Object.entries(json.external ?? {})
        .filter(([, an]) => an === true)
        .map(([n]) => n);
      ok(`Aktive Anbieter: ${anbieter.join(", ") || "keine"}`);
    }
  }

  console.log("\n=== 4. Ist auth.users wirklich unbenutzt? ===");
  await mitDb(async (pool) => {
    const r = await pool.query("select count(*)::int n from auth.users");
    if (r.rows[0].n === 0) ok("auth.users ist leer — nichts kann kollidieren");
    else bad(`auth.users enthaelt bereits ${r.rows[0].n} Zeilen — vor dem Import klaeren!`);
  });

  if (!ECHT) {
    console.log("\n=== Trockenlauf zu Ende. Mit --echt wird das Wegwerf-Konto angelegt. ===\n");
    return fehler ? 1 : 0;
  }

  // ── Ab hier wird geschrieben ──────────────────────────────────────────────
  const hash = await bcrypt.hash(TEST_PASS, 12);
  console.log(`\n=== 5. Import mit vorgegebener UUID + bcrypt-Hash (${hash.slice(0, 4)}) ===`);
  {
    const { status, json, text } = await auth("/admin/users", {
      methode: "POST",
      key: SEC,
      body: { id: TEST_ID, email: TEST_MAIL, password_hash: hash, email_confirm: true },
    });
    if (status !== 200 && status !== 201) {
      bad(`Anlegen scheiterte: ${status} ${text.slice(0, 300)}`);
      return 1;
    }
    if (json.id === TEST_ID) ok(`UUID erhalten: ${json.id}`);
    else bad(`UUID WURDE ERSETZT: angefordert ${TEST_ID}, bekommen ${json.id}`);
    if (json.email_confirmed_at) ok("email_confirmed_at gesetzt (keine Bestaetigungsmail noetig)");
    else bad("email_confirmed_at fehlt — das Konto koennte gesperrt sein");
  }

  console.log("\n=== 6. Was steht wirklich in der Datenbank? ===");
  await mitDb(async (pool) => {
    const u = await pool.query(
      `select email, left(encrypted_password,4) variante,
              email_confirmed_at is not null bestaetigt, role, aud, is_sso_user, banned_until
         from auth.users where id=$1`,
      [TEST_ID],
    );
    if (u.rowCount === 1) {
      const r = u.rows[0];
      ok(`auth.users: ${r.email} | role=${r.role} | aud=${r.aud} | bestaetigt=${r.bestaetigt}`);
      if (r.variante === hash.slice(0, 4)) ok(`Hash-Variante unveraendert uebernommen (${r.variante})`);
      else bad(`Hash-Variante weicht ab: gespeichert ${r.variante}, geliefert ${hash.slice(0, 4)}`);
      if (r.banned_until) bad(`Konto ist gesperrt bis ${r.banned_until}`);
    } else bad("auth.users-Zeile fehlt");

    // Der bekannte Stolperstein: ohne identities-Zeile scheitert der Login bei
    // manchen Anbietern still. Hier wird gemessen, statt der Doku zu glauben.
    const i = await pool.query(
      "select provider, provider_id, identity_data->>'email' mail from auth.identities where user_id=$1",
      [TEST_ID],
    );
    if (i.rowCount > 0) ok(`auth.identities: ${i.rows.map((r) => `${r.provider}(${r.mail ?? "-"})`).join(", ")}`);
    else bad("KEINE auth.identities-Zeile — Login koennte trotzdem gehen, aber OAuth-Verknuepfung nicht");
  });

  console.log("\n=== 7. Anmeldung mit dem URSPRUENGLICHEN Passwort ===");
  {
    const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: PUB, "content-type": "application/json" },
      body: JSON.stringify({ email: TEST_MAIL, password: TEST_PASS }),
    });
    const j = await r.json().catch(() => null);
    if (r.status === 200 && j?.access_token) {
      ok("Anmeldung erfolgreich — der importierte bcrypt-Hash wird akzeptiert");
      const [kopfB64, inhaltB64] = j.access_token.split(".");
      const kopf = JSON.parse(Buffer.from(kopfB64, "base64url").toString());
      const inhalt = JSON.parse(Buffer.from(inhaltB64, "base64url").toString());
      if (kopf.alg === "HS256") bad(`Signatur ${kopf.alg} — symmetrisch, getClaims() braeuchte das Netz`);
      else ok(`Signatur ${kopf.alg} (asymmetrisch, kid=${(kopf.kid ?? "").slice(0, 8)}…)`);
      if (inhalt.sub === TEST_ID) ok(`sub == unsere UUID (${inhalt.sub})`);
      else bad(`sub weicht ab: ${inhalt.sub}`);
      ok(`Access-Token gilt ${inhalt.exp - inhalt.iat} s (${((inhalt.exp - inhalt.iat) / 3600).toFixed(1)} h)`);
      ok(`aal=${inhalt.aal ?? "-"} | role=${inhalt.role ?? "-"} | refresh-token vorhanden: ${!!j.refresh_token}`);
    } else {
      bad(`Anmeldung scheiterte: ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
    }
  }

  console.log("\n=== 8. Gegenprobe: falsches Passwort ===");
  {
    const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: PUB, "content-type": "application/json" },
      body: JSON.stringify({ email: TEST_MAIL, password: TEST_PASS + "x" }),
    });
    if (r.status === 400 || r.status === 401) ok(`abgelehnt (${r.status}) — der Hash wird wirklich geprueft`);
    else bad(`unerwarteter Status ${r.status} — Passwortpruefung greift nicht?`);
  }

  console.log("\n=== 9. Aufraeumen ===");
  {
    const { status } = await auth(`/admin/users/${TEST_ID}`, { methode: "DELETE", key: SEC });
    if (status === 200 || status === 204) ok("Wegwerf-Konto geloescht");
    else bad(`Loeschen antwortete ${status}`);
  }
  await mitDb(async (pool) => {
    const r = await pool.query(
      `select (select count(*) from auth.users where id=$1) u,
              (select count(*) from auth.identities where user_id=$1) i,
              (select count(*) from auth.sessions where user_id=$1) s,
              (select count(*) from auth.users) gesamt`,
      [TEST_ID],
    );
    const { u, i, s, gesamt } = r.rows[0];
    if (+u === 0 && +i === 0 && +s === 0) ok("keine Reste (users/identities/sessions je 0)");
    else bad(`Reste geblieben: users=${u} identities=${i} sessions=${s}`);
    if (+gesamt === 0) ok("auth.users ist wieder leer");
    else bad(`auth.users enthaelt noch ${gesamt} Zeilen`);
  });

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
