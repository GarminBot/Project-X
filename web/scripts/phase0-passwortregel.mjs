// Phase 0: Wie streng ist die Passwortregel des Projekts WIRKLICH?
//
// Zwei Anlaeufe ueber /auth/v1/signup sind gescheitert, ohne die Frage zu
// beantworten — erst an der Adressvalidierung (.invalid wird pauschal
// abgelehnt), dann am Mail-Kontingent des eingebauten SMTP (2 pro Stunde).
// Beide Male meldete der Test etwas, das nichts mit der Passwortlaenge zu tun
// hatte. Deshalb hier der Weg, der garantiert keine Mail ausloest:
//
//   Konto per Admin-API anlegen (bestaetigt, kein Versand)
//   -> anmelden
//   -> Passwort ueber PUT /auth/v1/user aendern
//
// Das ist derselbe Pfad, den ein echter Athlet beim Passwortwechsel nimmt, und
// er laeuft durch dieselbe Policy-Pruefung.
//
// Warum das zaehlt: unsere heutige Registrierung verlangt 8 Zeichen (Zod in
// app/api/auth/signup/route.ts), Supabases Auslieferungszustand sind 6. Faellt
// die eigene Pruefung in Phase 2 weg, ohne dass die Regel im Dashboard
// nachgezogen wurde, waere die Umstellung an dieser Stelle ein Rueckschritt.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ID = "00000000-dead-4bee-8000-000000000005";
const START_PASS = "Wegwerf-Passwort-Phase0!";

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

async function main() {
  const mail = `phase0-pwregel-${Date.now()}@example.com`;
  const r = await admin("/admin/users", "POST", {
    id: ID,
    email: mail,
    password_hash: await bcrypt.hash(START_PASS, 12),
    email_confirm: true,
  });
  if (!r.ok) {
    bad(`Konto anlegen scheiterte: ${r.status} ${(await r.text()).slice(0, 200)}`);
    return 1;
  }
  const j = await (
    await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: PUB, "content-type": "application/json" },
      body: JSON.stringify({ email: mail, password: START_PASS }),
    })
  ).json();
  const token = j.access_token;
  if (!token) {
    bad("Anmeldung scheiterte");
    return 1;
  }
  ok("Wegwerf-Konto angelegt und angemeldet (kein Mailversand beteiligt)");

  const wechsle = (neu) =>
    fetch(`${URL_}/auth/v1/user`, {
      method: "PUT",
      headers: { apikey: PUB, Authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ password: neu }),
    });

  console.log("\n=== Welche Passwoerter laesst das Projekt durch? ===");
  const kandidaten = [
    ["abc12", "5 Zeichen"],
    ["abc123", "6 Zeichen (Supabase-Standard)"],
    ["abcdefg", "7 Zeichen"],
    ["abcdefgh", "8 Zeichen, nur Kleinbuchstaben"],
    ["12345678", "8 Zeichen, nur Ziffern"],
    ["passwort", "8 Zeichen, sehr haeufiges Wort"],
  ];
  let kuerzestes = null;
  for (const [pw, was] of kandidaten) {
    const a = await wechsle(pw);
    const aj = await a.json().catch(() => null);
    if (a.status === 200) {
      console.log(`  durch   ${was.padEnd(32)} "${pw}"`);
      if (!kuerzestes) kuerzestes = pw.length;
    } else {
      console.log(`  blockt  ${was.padEnd(32)} ${aj?.error_code ?? aj?.msg ?? a.status}`);
    }
  }

  console.log("");
  if (kuerzestes === null) {
    ok("keiner der schwachen Kandidaten kam durch");
  } else if (kuerzestes < 8) {
    bad(`kuerzestes akzeptiertes Passwort: ${kuerzestes} Zeichen — schwaecher als unsere heutigen 8`);
    info("-> Entweder die Mindestlaenge im Dashboard auf 8 setzen (Authentication");
    info("   -> Sign In / Providers -> Email -> Minimum password length),");
    info("   ODER die eigene Zod-Pruefung in Phase 2 stehen lassen.");
    info("   Sonst waere die Umstellung an dieser Stelle ein Rueckschritt.");
  } else {
    ok(`kuerzestes akzeptiertes Passwort: ${kuerzestes} Zeichen — mindestens so streng wie heute`);
  }
  if (kuerzestes !== null) {
    info('Hinweis: "passwort" und "12345678" gehoeren zu den meistgeleakten');
    info("Passwoertern. Kommen sie durch, ist der Leak-Abgleich nicht aktiv.");
  }

  const d = await admin(`/admin/users/${ID}`, "DELETE");
  if (d.ok) ok("Wegwerf-Konto geloescht");
  else bad(`Loeschen antwortete ${d.status}`);
  return fehler ? 1 : 0;
}

main()
  .then((code) => {
    console.log(`\n=== ${fehler === 0 ? "keine Verschlechterung" : `${fehler} Punkt(e) zu beachten`} ===\n`);
    process.exitCode = code;
  })
  .catch((e) => {
    console.error("\nAbbruch mit Ausnahme:", e);
    process.exitCode = 1;
  });
