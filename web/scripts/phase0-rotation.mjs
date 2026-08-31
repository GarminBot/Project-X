// Phase 0, Nachtest: stirbt ein gebrauchtes Refresh-Token wirklich?
//
// Der erste Messlauf zeigte, dass ein soeben eingeloestes Refresh-Token
// SOFORT danach noch einmal funktioniert. Das ist Absicht (Reuse-Interval,
// damit parallele Tabs sich nicht gegenseitig abmelden) — aber es beantwortet
// nicht die eigentliche Frage: gilt es auch NACH dem Fenster noch?
//
// Davon haengt ab, wie gross der Sicherheitsgewinn gegenueber dem heutigen
// 30-Tage-Cookie wirklich ist. Deshalb gemessen statt geglaubt.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ID = "00000000-dead-4bee-8000-000000000004";
const PASS = "Wegwerf-Passwort-Phase0!";
const WARTE_S = 20; // Supabase-Standard fuers Reuse-Interval sind 10 s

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

const erneuern = (refresh_token) =>
  fetch(`${URL_}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: PUB, "content-type": "application/json" },
    body: JSON.stringify({ refresh_token }),
  });

async function main() {
  const mail = `phase0-rotation2-${Date.now()}@example.invalid`;
  await admin("/admin/users", "POST", {
    id: ID,
    email: mail,
    password_hash: await bcrypt.hash(PASS, 12),
    email_confirm: true,
  });

  const j = await (
    await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: PUB, "content-type": "application/json" },
      body: JSON.stringify({ email: mail, password: PASS }),
    })
  ).json();
  const alt = j.refresh_token;
  ok("angemeldet");

  const e1 = await erneuern(alt);
  const j1 = await e1.json();
  ok(`einmal erneuert -> neues Refresh-Token: ${j1.refresh_token !== alt}`);

  console.log(`  ...  warte ${WARTE_S} s, damit das Reuse-Interval sicher abgelaufen ist`);
  await new Promise((r) => setTimeout(r, WARTE_S * 1000));

  const e2 = await erneuern(alt);
  const j2 = await e2.json().catch(() => null);
  if (e2.status === 200) {
    bad(`altes Refresh-Token gilt auch nach ${WARTE_S} s noch (Status 200)`);
    info("-> Keine strikte Rotation. Ein abgeflossenes Refresh-Token bleibt");
    info("   nutzbar, bis die Session ablaeuft. Der Gewinn liegt dann allein");
    info("   in der kurzen Lebensdauer des Access-Tokens (1 h).");
  } else {
    ok(`altes Refresh-Token abgelehnt (${e2.status}: ${j2?.error_code ?? j2?.error ?? "?"})`);
    info(`-> Strikte Rotation nach dem Reuse-Fenster. Ein abgeflossenes`);
    info("   Refresh-Token ist wertlos, sobald der echte Nutzer erneuert.");
  }

  // Und gilt das NEUE Token weiterhin? (Sonst waere die Sitzung tot.)
  const e3 = await erneuern(j1.refresh_token);
  if (e3.status === 200) ok("das neue Refresh-Token funktioniert weiterhin");
  else bad(`das NEUE Refresh-Token wurde abgelehnt (${e3.status}) — Sitzung waere tot`);

  const d = await admin(`/admin/users/${ID}`, "DELETE");
  if (d.ok) ok("Wegwerf-Konto geloescht");
  else bad(`Loeschen antwortete ${d.status}`);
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
