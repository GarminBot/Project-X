// Waechter fuer die drei Stellen, an denen eine Anmeldung lautlos scheitern
// konnte — alle drei sind am 09.09.2026 aufgefallen, als eine Google-Anmeldung
// kommentarlos auf der Startseite endete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── 1) Zu jedem ?fehler=… gibt es einen Text ────────────────────────────────
// Die eigentliche Luecke: /api/auth/google und /api/auth/callback leiten mit
// ?fehler=google bzw. ?fehler=google-aus auf /login um, und das Formular kannte
// nur "bestaetigung". Der Athlet sah nichts.
test("jedes ?fehler= aus dem Code hat einen Text auf /login", async () => {
  const { LOGIN_FEHLER } = await import("../lib/loginFehler.ts");

  // Alle Werte einsammeln, die irgendwo im Code als ?fehler=… erzeugt werden.
  const quellen = [
    "../app/api/auth/google/route.ts",
    "../app/api/auth/callback/route.ts",
    "../app/api/auth/bestaetigen/route.ts",
    "../proxy.ts",
  ];
  const erzeugt = new Set();
  for (const q of quellen) {
    let text;
    try {
      text = lies(q);
    } catch {
      continue; // Route gibt es (noch) nicht — kein Grund, den Waechter zu kippen.
    }
    for (const m of text.matchAll(/[?&]fehler=([a-zA-Z0-9_-]+)/g)) erzeugt.add(m[1]);
  }

  assert.ok(erzeugt.size > 0, "keine ?fehler=-Weiterleitung gefunden — misst der Test noch das Richtige?");
  for (const schluessel of erzeugt) {
    assert.ok(
      LOGIN_FEHLER[schluessel],
      `?fehler=${schluessel} wird erzeugt, hat aber keinen Text in lib/loginFehler.ts — der Athlet saehe eine leere Anmeldemaske.`,
    );
  }
});

test("das Formular baut die Meldung aus dem gemeinsamen Modul", () => {
  const f = lies("../components/LoginFormular.tsx");
  assert.match(f, /loginFehlerText\(fehler\)/, "Formular liest die Texte nicht mehr zentral");
  assert.doesNotMatch(
    f,
    /fehler === "bestaetigung"/,
    "der alte Einzelfall steht wieder im Formular — dann fehlen die uebrigen Faelle erneut",
  );
});

// ── 2) Das Einladungsfeld verschwindet im offenen Betrieb ───────────────────
test("Einladungsfeld haengt am Server-Schalter, nicht an einer Annahme", () => {
  const seite = lies("../app/login/page.tsx");
  assert.match(seite, /einladungNoetig\(\)/, "die Login-Seite fragt den Schalter nicht ab");
  assert.match(seite, /codeNoetig=\{einladungNoetig\(\)\}/, "der Schalter wird nicht ans Formular durchgereicht");

  const f = lies("../components/LoginFormular.tsx");
  assert.match(
    f,
    /mode === "signup" && codeNoetig &&/,
    "das Feld wird weiterhin unabhaengig vom Schalter gerendert — ein Fremder saehe ein Feld fuer einen Code, den es nicht gibt",
  );
  // Die Vorgabe muss die SICHERE sein: wer sie vergisst, versteckt das Feld
  // nicht in einem geschlossenen Betrieb.
  assert.match(f, /codeNoetig = true/, "die Vorgabe ist nicht mehr true — eine vergessene Angabe sperrte dann aus");
});

// ── 3) Ein OAuth-Fehler an der Wurzel geht nicht in der Startseite unter ────
test("Proxy leitet die Wurzel mit ?error= auf die Anmeldung, sonst auf /start", () => {
  const p = lies("../proxy.ts");
  const block = p.slice(p.indexOf('if (pathname === "/")'));
  assert.match(block, /searchParams\.get\("error"\)/, "der Fehlerparameter wird nicht gelesen");
  assert.match(block, /searchParams\.get\("error_code"\)/, "error_code wird nicht gelesen");
  assert.match(block, /\/login\?fehler=google/, "es fuehrt kein Weg zur Anmeldung mit Meldung");
  assert.match(block, /new URL\("\/start", request\.url\)/, "die normale Wurzel zeigt nicht mehr die Startseite");
});
