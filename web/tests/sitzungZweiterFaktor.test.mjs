// Wenn nur der zweite Faktor fehlt, darf die App nicht das Passwort verlangen.
//
// ── DER VORFALL ────────────────────────────────────────────────────────────
// lib/auth.ts leitet eine Sitzung, der nur der TOTP-Schritt fehlt, auf
// "/login?schritt=code" um. Diesen Parameter las bis zum 10.09.2026 NIEMAND:
// app/login/page.tsx nahm nur { fehler, einladung, neu } entgegen, und das
// Formular startete fest im Zugangs-Schritt. Der Athlet tippte E-Mail und
// Passwort neu, obwohl /api/auth/mfa ausschliesslich { code } braucht und auf
// der bestehenden aal1-Sitzung aufsetzt.
//
// Das kostete mehr als Zeit. Jede so erzwungene Passwort-Eingabe legt eine
// NEUE aal1-Sitzung an, und Supabase loescht beim naechsten erfolgreichen
// TOTP-Schritt ALLE aal1-Sitzungen des Kontos (supabase/auth,
// internal/api/mfa.go: InvalidateSessionsWithAALLessThan mit models.AAL2).
// Gemessen an der Produktions-Datenbank: 11 vollstaendige Anmeldungen in zwei
// Tagen, davon ueberlebte genau eine Sitzung — waehrend ein Konto ohne
// zweiten Faktor drei parallele hielt.
//
// ── WARUM DIESER TEST DIE ZUSAGE PRUEFT, NICHT DIE MECHANIK ────────────────
// Der bestehende Waechter in supabaseAuth.test.mjs prueft, DASS die Umleitung
// im Quelltext steht — und blieb deshalb gruen, waehrend ihr Ziel sie gar
// nicht auswertete. Genau die Sorte hohler Waechter, die dieses Projekt
// mehrfach getroffen hat. Hier wird deshalb gefragt: kommt der Athlet mit dem
// Code allein durch, und kommt er wieder heraus, wenn nicht?
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const datei = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

test("mit gueltiger Sitzung reicht der Code — kein Passwort", async (t) => {
  const seite = ohneKommentare(datei("../app/login/page.tsx"));
  const formular = ohneKommentare(datei("../components/LoginFormular.tsx"));

  await t.test("die Login-Seite nimmt den Schritt aus der Adresse entgegen", () => {
    assert.match(seite, /searchParams[\s\S]{0,300}schritt\?:\s*string/, "schritt fehlt im searchParams-Typ");
    assert.match(seite, /schritt[\s\S]{0,120}await searchParams/, "schritt wird nicht ausgelesen");
  });

  await t.test("und reicht ihn ans Formular durch", () => {
    assert.match(seite, /startImCode=\{/, "startImCode wird nicht uebergeben");
  });

  await t.test("das Formular startet damit im Code-Schritt", () => {
    assert.match(
      formular,
      /useState<Schritt>\(\s*startImCode\s*\?\s*"code"\s*:\s*"zugang"\s*\)/,
      "der Startschritt haengt nicht an startImCode",
    );
  });

  await t.test("der Code-Weg braucht nichts aus der Passwort-Eingabe", () => {
    // Das ist der Grund, warum ein Neuladen ueberhaupt funktionieren kann:
    // kein gemerktes Konto, keine faktorId, kein Challenge-Token im Client.
    const i = formular.indexOf("async function codeAbsenden");
    assert.ok(i > 0, "codeAbsenden ist weg");
    const block = formular.slice(i, formular.indexOf("\n  }", i));
    assert.match(block, /JSON\.stringify\(\{\s*code\s*\}\)/, "codeAbsenden schickt mehr als den Code");
    assert.doesNotMatch(block, /\bemail\b|\bpassword\b/, "codeAbsenden haengt an Zugangsdaten");
  });
});

test("ohne gueltige Sitzung fuehrt der Code-Schritt nicht in die Irre", async (t) => {
  const seite = ohneKommentare(datei("../app/login/page.tsx"));
  const formular = ohneKommentare(datei("../components/LoginFormular.tsx"));
  const mfa = ohneKommentare(datei("../lib/supabase/mfa.ts"));

  await t.test("die Seite prueft die Sitzung, bevor sie ein Code-Feld zeigt", () => {
    assert.match(seite, /schritt === "code" && \(await fehltDerCode\(\)\)/, "die Pruefung fehlt oder ist anders");
  });

  await t.test("und nimmt dafuer die BILLIGE Pruefung — /login ist oeffentlich", () => {
    // mfaLage() ruft zusaetzlich listFactors() ueber das Netz. Auf einer Seite,
    // die jeder Fremde und jeder Crawler aufruft, waere das ein Netzaufruf pro
    // Besuch.
    assert.doesNotMatch(seite, /mfaLage/, "die Login-Seite benutzt die teure Pruefung");
  });

  await t.test("eine abgelaufene Sitzung wird als solche benannt", () => {
    const i = mfa.indexOf("export async function pruefeAnmeldeCode");
    assert.ok(i > 0, "pruefeAnmeldeCode ist weg");
    const block = mfa.slice(i, mfa.indexOf("\n}", i));
    assert.match(block, /!lage\.sitzung/, "die fehlende Sitzung wird nicht geprueft");
    assert.match(block, /neuAnmelden:\s*true/, "der Client bekommt kein Signal zum Zurueckspringen");
    // Die Reihenfolge entscheidet: sonst gewinnt die Faktor-Meldung, und der
    // Athlet liest die falsche Ursache.
    assert.ok(
      block.indexOf("!lage.sitzung") < block.indexOf("!lage.faktorId"),
      "die Faktor-Pruefung steht vor der Sitzungs-Pruefung",
    );
  });

  await t.test("der Code-Schritt hat einen Rueckweg", () => {
    const i = formular.indexOf('schritt === "code"');
    assert.ok(i > 0, "der Code-Zweig ist weg");
    const block = formular.slice(i, formular.indexOf("</form>", i));
    assert.match(block, /setSchritt\("zugang"\)/, "der Code-Zweig hat keinen Weg zurueck zur Anmeldung");
  });

  await t.test("und der Client springt bei toter Sitzung selbst zurueck", () => {
    const i = formular.indexOf("async function codeAbsenden");
    const block = formular.slice(i, formular.indexOf("\n  }", i));
    assert.match(block, /data\.neuAnmelden[\s\S]{0,160}setSchritt\("zugang"\)/, "das Signal wird nicht ausgewertet");
  });
});

test("oeffentliche SEITEN frischen die Sitzung auf, oeffentliche API-Routen nicht", async (t) => {
  // Diese beiden laufen wirklich — eine Quelltext-Pruefung koennte die Regel
  // nicht von ihrer Umkehrung unterscheiden.
  const { istOeffentlich, istOeffentlicheSeite } = await import("../lib/oeffentlichePfade.ts");

  await t.test("die sieben oeffentlichen Seiten gelten als Seite", () => {
    for (const p of ["/login", "/start", "/datenschutz", "/impressum", "/agb", "/willkommen", "/passwort-neu"]) {
      assert.equal(istOeffentlich(p), true, `${p} ist nicht oeffentlich`);
      assert.equal(istOeffentlicheSeite(p), true, `${p} gilt nicht als Seite`);
    }
  });

  await t.test("keine einzige API-Route gilt als Seite", () => {
    // Sie haben kein Layout, koennen den Fehler also gar nicht haben — und ein
    // Supabase-Aufruf waere dort reine Last (Cron, Webhooks, iOS-Sync).
    for (const p of [
      "/api/telegram/webhook",
      "/api/whatsapp/webhook",
      "/api/cron/activity-check",
      "/api/internal/proactive",
      "/api/auth/logout",
      "/api/auth/callback",
      "/api/connections/apple-health/sync",
    ]) {
      assert.equal(istOeffentlich(p), true, `${p} ist nicht oeffentlich`);
      assert.equal(istOeffentlicheSeite(p), false, `${p} wuerde unnoetig aufgefrischt`);
    }
  });

  await t.test("geschuetzte Pfade sind weder das eine noch das andere", () => {
    for (const p of ["/plan", "/coach", "/admin", "/"]) {
      assert.equal(istOeffentlicheSeite(p), false, `${p} gilt faelschlich als oeffentliche Seite`);
    }
  });

  await t.test("der Proxy leitet auf einer oeffentlichen Seite NICHT um", () => {
    const proxy = ohneKommentare(datei("../proxy.ts"));
    assert.match(proxy, /oeffentlicheSeite \|\| data\?\.claims/, "die Rueckgabe haengt nicht an der Seiten-Weiche");
    // Ohne diese Zeile faellt eine oeffentliche Seite ohne Supabase-
    // Konfiguration in die Umleitung auf /login — also in eine Schleife.
    assert.match(proxy, /if \(oeffentlicheSeite\) return NextResponse\.next\(\);/, "der Fall ohne Konfiguration fehlt");
  });
});

test("Abmelden trifft das eigene Geraet, nicht alle", () => {
  const konto = ohneKommentare(datei("../lib/supabase/konto.ts"));
  const i = konto.indexOf("export async function meldeAb");
  assert.ok(i > 0, "meldeAb ist weg");
  const block = konto.slice(i, konto.indexOf("\n}", i));
  assert.match(block, /signOut\(\{\s*scope:\s*"local"\s*\}\)/, "meldeAb meldet global ab");

  // Die Gegenrichtung muss erhalten bleiben: wer wirklich ueberall abmelden
  // will, hat dafuer einen eigenen Weg.
  assert.match(konto, /signOut\(\{\s*scope:\s*"others"\s*\}\)/, "meldeAndereGeraeteAb ist weg");
});
