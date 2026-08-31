// Der Notausgang: den zweiten Faktor eines Kontos entfernen.
//
// ── WOFUER ─────────────────────────────────────────────────────────────────
// Supabase liefert bewusst KEINE Wiederherstellungs-Codes. Wer sein Geraet
// verliert und nur einen Faktor eingerichtet hat, kommt ohne fremde Hilfe
// nicht mehr hinein.
//
// Fuer Athleten gibt es dafuer den Weg ueber /admin. Fuer den BETREIBER SELBST
// nicht — dort waere er ja gerade ausgesperrt. Deshalb dieses Skript: es
// laeuft mit dem geheimen Schluessel und braucht keine Anmeldung.
//
//   node scripts/mfa-zuruecksetzen.mjs                       (zeigt alle Konten)
//   node scripts/mfa-zuruecksetzen.mjs deine@adresse.tld      (Trockenlauf)
//   node scripts/mfa-zuruecksetzen.mjs deine@adresse.tld --echt
//
// Nebenwirkung, laut Doku und erwuenscht: das Entfernen meldet das Konto auf
// ALLEN Geraeten ab.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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
// Die Supabase-Schluessel stehen in .env.local; .env.production.local traegt
// meist nur die Datenbank. Beides zusammenlegen, Produktion gewinnt.
const env = { ...ladeEnv(".env.local"), ...ladeEnv(".env.production.local") };
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
const SEC = env.SUPABASE_SECRET_KEY;

const adresse = process.argv[2];
const ECHT = process.argv.includes("--echt");

const api = (pfad, methode = "GET") =>
  fetch(`${URL_}/auth/v1${pfad}`, {
    method: methode,
    headers: { apikey: SEC, Authorization: `Bearer ${SEC}`, "content-type": "application/json" },
  });

async function faktorenVon(id) {
  const roh = await (await api(`/admin/users/${id}/factors`)).json();
  return Array.isArray(roh) ? roh : (roh.factors ?? []);
}

async function main() {
  if (!URL_ || !SEC) {
    console.error("NEXT_PUBLIC_SUPABASE_URL oder SUPABASE_SECRET_KEY fehlt.");
    return 1;
  }

  const konten = (await (await api("/admin/users")).json()).users ?? [];

  if (!adresse) {
    console.log(`\n${konten.length} Konto/Konten:\n`);
    for (const k of konten) {
      const bestaetigt = (await faktorenVon(k.id)).filter((x) => x.status === "verified").length;
      console.log(`  ${(k.email ?? "?").padEnd(34)} ${bestaetigt} Faktor(en)  ${k.id}`);
    }
    console.log("\nZum Zuruecksetzen: node scripts/mfa-zuruecksetzen.mjs <adresse> --echt\n");
    return 0;
  }

  const konto = konten.find((k) => k.email?.toLowerCase() === adresse.toLowerCase());
  if (!konto) {
    console.error(`Kein Konto mit der Adresse ${adresse}.`);
    return 1;
  }

  const faktoren = await faktorenVon(konto.id);
  if (faktoren.length === 0) {
    console.log(`Für ${adresse} ist kein zweiter Faktor eingerichtet — nichts zu tun.`);
    return 0;
  }

  console.log(`\n${adresse} hat ${faktoren.length} Faktor(en):`);
  for (const f of faktoren) {
    console.log(`  ${f.factor_type} "${f.friendly_name ?? "-"}" (${f.status})  ${f.id}`);
  }

  if (!ECHT) {
    console.log("\nTrockenlauf. Mit --echt werden sie entfernt (und das Konto ueberall abgemeldet).\n");
    return 0;
  }

  let weg = 0;
  for (const f of faktoren) {
    const r = await api(`/admin/users/${konto.id}/factors/${f.id}`, "DELETE");
    if (r.ok) weg++;
    else console.error(`  Faktor ${f.id} liess sich nicht entfernen (${r.status})`);
  }
  console.log(`\n${weg} Faktor(en) entfernt. ${adresse} meldet sich jetzt wieder nur mit dem Passwort an.`);
  console.log("Das Konto wurde dabei auf allen Geraeten abgemeldet.\n");
  return weg === faktoren.length ? 0 : 1;
}

main()
  .then((code) => {
    // Kein process.exit(): auf Windows bricht das mit einer libuv-Assertion
    // ab, solange noch fetch-Handles offen sind.
    process.exitCode = code;
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
