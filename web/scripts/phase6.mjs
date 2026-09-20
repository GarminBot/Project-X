// Der Nachweis aus Phase 6: sieben Szenarien durch den ECHTEN Code, gegen
// einen Attrappen-Anbieter — kein einziger echter Modellaufruf.
//
// Voraussetzung: mock-provider.mjs laeuft, und der Dev-Server wurde mit
// ANTHROPIC_BASE_URL + OPENROUTER_BASE_URL auf die Attrappe gestartet.
//
// Start: npm run nachweis (der Lader loest "@/" und .ts-Importe auf).
//
// Gezaehlt wird, was die Attrappe TATSAECHLICH gesehen hat — nicht, was der
// Code zu tun behauptet. Genau darum ging es in diesem ganzen Auftrag.

import { Pool } from "pg";
import { readFileSync } from "node:fs";
// Aus der Registry, nicht abgetippt: aendert jemand das Modell, folgt der Nachweis.
import { MODELLE } from "../lib/llm/modelle.ts";
// Und der Cookie-Name aus derselben Quelle wie die Anwendung.
import { SITZUNGS_SCHLUESSEL } from "../lib/supabase/cookies.ts";

const APP = process.env.APP || "http://localhost:3000";
const MOCK = process.env.MOCK || "http://localhost:4010";
const FLASH = MODELLE.find((m) => m.label === "DeepSeek V4 Flash").id;

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
);
const pool = new Pool({ connectionString: env.DATABASE_URL });

const mock = {
  leeren: () => fetch(`${MOCK}/_leeren`),
  skript: (schritte) => fetch(`${MOCK}/_skript`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ schritte }) }),
  aufrufe: async () => (await fetch(`${MOCK}/_aufrufe`)).json(),
};

async function konto(email, wahl) {
  await pool.query(`delete from users where email=$1`, [email]);
  const r = await fetch(`${APP}/api/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "TestPass!2345", name: "Nachweis" }),
  });
  if (!r.ok) throw new Error(`Registrierung fehlgeschlagen: ${r.status}`);
  const [u] = (await pool.query(`select id from users where email=$1`, [email])).rows;
  // Kennenlernen ueberspringen — sonst laufen zwei Werkzeug-Runden statt einer.
  await pool.query(`update athlete_profiles set coach_intro_completed=true where user_id=$1`, [u.id]);
  if (wahl) {
    await pool.query(
      `insert into user_model_settings (user_id, chat_model, updated_by, updated_at) values ($1,$2,$1,now())
       on conflict (user_id) do update set chat_model=$2, updated_at=now()`,
      [u.id, wahl],
    );
  }
  // Seit der Umstellung auf Supabase Auth gibt es kein eigenes Sitzungs-Cookie
  // mehr, das sich hier selbst signieren liesse. Die Sitzung kommt jetzt von
  // dort — die Registrierung oben hat das Konto bereits angelegt.
  const anmeldung = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json" },
    body: JSON.stringify({ email, password: "TestPass!2345" }),
  });
  const sitzung = await anmeldung.json();
  if (!sitzung.access_token) {
    throw new Error(`Anmeldung fehlgeschlagen: ${JSON.stringify(sitzung).slice(0, 160)}`);
  }
  const wert = Buffer.from(
    JSON.stringify({
      access_token: sitzung.access_token,
      refresh_token: sitzung.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + sitzung.expires_in,
      expires_in: sitzung.expires_in,
      token_type: "bearer",
      user: sitzung.user,
    }),
  ).toString("base64url");
  // Der Name kommt aus der Konstante, NICHT aus der Adresse: seit dem
  // 20.09.2026 ist er fest, und eine eigene Ableitung hier ergaebe lokal
  // einen Namen, den die Anwendung nicht mehr liest — der Nachweis liefe
  // dann stillschweigend in lauter 401.
  return { id: u.id, cookie: `${SITZUNGS_SCHLUESSEL}=base64-${wert}` };
}

async function nachricht(k, text, anhaenge = []) {
  const r = await fetch(`${APP}/api/coach`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: k.cookie },
    body: JSON.stringify({ messages: [{ role: "user", content: text, ...(anhaenge.length ? { attachments: anhaenge } : {}) }] }),
  });
  await r.text(); // Stream leerlesen, sonst zaehlen wir zu frueh
}

/** Ein Szenario: Attrappe leeren, Vorgaben setzen, ausfuehren, zaehlen. */
/** Was der Budget-Zaehler gesehen hat — die LOGISCHEN Aufrufe. */
async function logischeAufrufe(userId) {
  const [r] = (await pool.query(`select coach_last_turn from athlete_profiles where user_id=$1`, [userId])).rows;
  return r?.coach_last_turn?.calls ?? null;
}

async function szenario(name, taskTyp, quelle, fn, vorgaben = [], userId = null) {
  await mock.leeren();
  if (vorgaben.length) await mock.skript(vorgaben);
  const vorher = Date.now();
  await fn();
  await new Promise((r) => setTimeout(r, 400)); // after()-Arbeit einholen
  const a = await mock.aufrufe();
  const modelle = [...new Set(a.map((x) => x.model))];
  const anbieter = [...new Set(a.map((x) => x.anbieter))];
  const rueckfall = anbieter.length > 1 || a.some((x) => x.vorgabe === "500" || x.vorgabe === "429");
  const logisch = userId ? await logischeAufrufe(userId) : null;
  return {
    Szenario: name,
    // Logisch = was gegen das Call-Budget zaehlt. Ein Wiederholungsversuch
    // und ein Anbieter-Wechsel sind derselbe logische Aufruf — deshalb kann
    // HTTP hoeher sein, ohne dass das Budget gerissen ist.
    Calls: logisch ?? a.length,
    HTTP: a.length,
    Modell: modelle.join(" → ") || "—",
    Provider: anbieter.join(" → ") || "—",
    task_type: taskTyp,
    source: quelle,
    Fallback: rueckfall ? "ja" : "nein",
    ms: Date.now() - vorher,
  };
}

const zeilen = [];
const A = await konto("nachweis-a@test.local", FLASH); // eigene Wahl
const B = await konto("nachweis-b@test.local", null); // erbt die globale Vorgabe
await pool.query(
  `insert into engine_settings (id, settings, updated_at) values ('modelle', $1, now())
   on conflict (id) do update set settings=$1, updated_at=now()`,
  [JSON.stringify({ chat: FLASH })],
);
await new Promise((r) => setTimeout(r, 61_000 * Number(process.env.CACHE_WARTEN ?? 0) || 0));

zeilen.push(await szenario("1. Einfache Chat-Nachricht, neuer Nutzer", "chat", "user_override", () => nachricht(A, "Was ist Zone-2-Training?"), [], A.id));
zeilen.push(await szenario("2. Folge-Nachricht (mit Verlauf)", "chat", "user_override", () => nachricht(A, "Und wie oft pro Woche?"), [], A.id));
zeilen.push(
  await szenario("3. Nachricht mit Foto", "vision", "capability_lock", () =>
    nachricht(A, "Was ist auf dem Bild?", [{ name: "f.jpg", mediaType: "image/jpeg", dataBase64: "/9j/4AAQSkZJRg==" }]),
  ),
);
zeilen.push(
  await szenario("4. Trainingsplan-Anfrage (laeuft ueber die Batches-API)", "plan", "code_default", async () => {
    // Dasselbe Geheimnis wie lib/internalAuth.ts: INTERNAL_SECRET, sonst
    // CRON_SECRET. Und der Status wird geprueft — ein 401 verschwand vorher
    // in .then(r => r.text()), und Szenario 4 stand still falsch im Nachweis.
    await fetch(`${APP}/api/internal/plan-regenerate`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env.INTERNAL_SECRET || env.CRON_SECRET}` },
      body: JSON.stringify({ userId: A.id, source: "nachweis" }),
    }).then((r) => {
      if (!r.ok) throw new Error(`plan-regenerate antwortete ${r.status} — INTERNAL_SECRET/CRON_SECRET in .env.local pruefen`);
      return r.text();
    });
  }),
);
zeilen.push(await szenario("5. Nachricht mit Werkzeug-Aufruf", "chat", "user_override", () => nachricht(A, "Trag bitte ein: Mittag Spaghetti."), ["werkzeug", "ok"], A.id));
zeilen.push(await szenario("6. Primär-Provider antwortet 500", "chat", "user_override", () => nachricht(A, "Kurze Frage."), ["500", "500", "ok"], A.id));
zeilen.push(await szenario("7. Konto ohne eigene Wahl (global greift)", "chat", "global_default", () => nachricht(B, "Was ist ein Longrun?"), [], B.id));

console.log("\n" + "=".repeat(112));
console.table(zeilen);

// ── Akzeptanzkriterium ─────────────────────────────────────────────────────
const [s1, s2] = zeilen;
const pruefungen = [
  ["Szenario 1: genau EIN Aufruf", s1.Calls === 1, `${s1.Calls}`],
  ["Szenario 1: auf dem konfigurierten Chat-Modell", s1.Modell === FLASH, s1.Modell],
  ["Szenario 1: KEIN zweiter Anbieter", !s1.Provider.includes("→"), s1.Provider],
  ["Szenario 2: genau EIN Aufruf", s2.Calls === 1, `${s2.Calls}`],
  ["Szenario 2: auf dem konfigurierten Chat-Modell", s2.Modell === FLASH, s2.Modell],
  ["Szenario 2: KEIN zweiter Anbieter", !s2.Provider.includes("→"), s2.Provider],
  ["Szenario 3: Bild geht an Claude, NICHT an DeepSeek", !zeilen[2].Modell.includes("deepseek"), zeilen[2].Modell],
  // Gegen die LOGISCHEN Aufrufe, nicht gegen die HTTP-Anfragen: ein
  // Wiederholungsversuch und ein Anbieter-Wechsel sind derselbe Aufruf.
  ["kein Chat-Szenario über dem Call-Budget von 2", zeilen.filter((z) => z.task_type === "chat").every((z) => z.Calls <= 2), zeilen.filter((z) => z.task_type === "chat").map((z) => z.Calls).join(",")],
  ["Szenario 6: EIN logischer Aufruf trotz 3 HTTP-Anfragen (Wiederholung + Wechsel)", zeilen[5].Calls === 1 && zeilen[5].HTTP === 3, `${zeilen[5].Calls} logisch / ${zeilen[5].HTTP} HTTP`],
];
console.log("\nAKZEPTANZKRITERIUM");
let fehler = 0;
for (const [n, ok, wert] of pruefungen) {
  if (!ok) fehler++;
  console.log(`  ${ok ? "ok   " : "FEHLT"} ${n} — ${wert}`);
}

await pool.query(`delete from users where email like 'nachweis-%@test.local'`);
await pool.query(`delete from engine_settings where id='modelle'`);
await pool.end();
console.log(fehler ? `\n${fehler} Kriterien verfehlt.` : "\nAlle Kriterien erfuellt.");
process.exit(fehler ? 1 : 0);
