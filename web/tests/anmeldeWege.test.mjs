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

// ── 4) KEINE Aussage ueber den Code ohne den Schalter ───────────────────────
// Der Grund fuer diesen Waechter ist ein eigener halber Fix: beim ersten
// Anlauf wurde das FELD an den Schalter gehaengt, aber nicht der Satz unter
// dem Google-Knopf. Nach dem Abschalten der Schranke stand dort weiter
// "Auch hier brauchst du einen Einladungscode" — ausgerechnet unter dem
// Knopf, mit dem sich jemand ohne Code anmelden soll.
//
// Geprueft wird deshalb nicht eine bekannte Stelle, sondern die Regel: JEDE
// sichtbare Erwaehnung des Codes muss unter einer Bedingung stehen, die den
// Schalter liest. Die Zuordnung ist eine Heuristik (die Bedingung muss in den
// zwoelf Zeilen davor stehen) — sie kann eine kuenstlich weit verschachtelte
// Stelle verfehlen, faengt aber genau den Fehler, der hier gemacht wurde.
test("keine sichtbare Aussage ueber den Einladungscode ohne den Schalter", () => {
  // Die drei Dateien, die ein Athlet ohne Konto zu sehen bekommt.
  const dateien = [
    "../components/LoginFormular.tsx",
    "../components/WillkommenForm.tsx",
    "../app/willkommen/page.tsx",
  ];

  for (const datei of dateien) {
    const zeilen = lies(datei).split(/\r?\n/);
    for (let i = 0; i < zeilen.length; i++) {
      const z = zeilen[i];
      // Nur sichtbarer Text: Kommentare, Typen und Feldnamen zaehlen nicht.
      if (/^\s*(\/\/|\*|\{\/\*)/.test(z)) continue;
      if (!/Einladungscode|einen Code|Kein Code/.test(z)) continue;

      const umfeld = zeilen.slice(Math.max(0, i - 12), i + 1);
      assert.ok(
        umfeld.some((u) => u.includes("codeNoetig")),
        datei + ", Zeile " + (i + 1) + ": spricht vom Einladungscode, ohne dass codeNoetig in den zwoelf " +
          "Zeilen davor steht — im offenen Betrieb verlangt dieser Text einen Code, den es nicht gibt: " +
          z.trim(),
      );
    }
  }
});

// Und die Gegenrichtung: der Satz unter dem Google-Knopf ist die Stelle, die
// beim ersten Anlauf vergessen wurde — sie bekommt eine eigene Pruefung, damit
// der Fall benannt bleibt und nicht nur von der Heuristik oben lebt.
test("der Hinweis unter dem Google-Knopf haengt am Schalter", () => {
  const f = lies("../components/LoginFormular.tsx");
  const stelle = f.indexOf("Auch hier brauchst du einen Einladungscode");
  assert.ok(stelle > 0, "der Hinweis ist verschwunden — dann gehoert diese Pruefung angepasst");
  const davor = f.slice(Math.max(0, stelle - 400), stelle);
  assert.ok(
    davor.includes('mode === "signup" && codeNoetig &&'),
    "der Hinweis haengt nicht am Schalter — er kuendigt sonst einen Code an, den niemand braucht",
  );
});
