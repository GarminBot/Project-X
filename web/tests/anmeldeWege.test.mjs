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
test("das Einladungsfeld ist keine Aufgabe ohne Loesung", () => {
  // DIESELBE ZUSAGE, ANDERE MECHANIK. Am 09.09.2026, 18:07 stand hier
  // `codeNoetig` aus COACH_INVITE_REQUIRED: das Feld verschwand im offenen
  // Betrieb, weil es sonst einen Code verlangte, den ein Fremder nicht haben
  // konnte. Wenige Stunden spaeter ist der ZWANG selbst ausgebaut — es gibt
  // weder die Variable noch einladungNoetig(), und der Code ist kein Eintritt
  // mehr, sondern ein Empfehlungsbonus.
  //
  // Damit kehrt sich die richtige Loesung um: das Feld MUSS sichtbar bleiben,
  // sonst kann niemand seine Einladung eintragen. Die Zusage haelt jetzt der
  // TEXT — "(freiwillig)" plus der Hinweis, was es bringt.
  const seite = lies("../app/login/page.tsx");
  assert.ok(!/einladungNoetig/.test(seite), "die Login-Seite fragt einen Schalter ab, den es nicht mehr gibt");

  const f = lies("../components/LoginFormular.tsx");
  assert.ok(!/codeNoetig/.test(f), "das Formular kennt noch codeNoetig — der Schalter ist entfallen");
  assert.match(f, /mode === "signup" && \(/, "das Feld haengt nicht mehr schlicht am Registrieren-Modus");
  // Der Kern: freiwillig muss DRANSTEHEN, sonst ist es wieder eine Aufgabe.
  // Seit dem 04.11.2026 nimmt das Feld auch einen Aktionscode (Flyer) — die
  // Beschriftung nennt beide, freiwillig bleibt es.
  assert.match(f, /label="Einladungs- oder Aktionscode \(freiwillig\)"/, "am Feld steht nicht, dass es freiwillig ist");
  // Seit dem 28.11.2026 bringt eine Einladung die Tage beim Abo, nicht als Probetage.
  assert.match(f, /Tage gratis dazu/, "es steht nicht dabei, was ein Code bringt — dann gibt niemand einen ein");
});

// ── 3) Ein OAuth-Fehler an der Wurzel geht nicht in der Startseite unter ────
test("Proxy leitet die Wurzel mit ?error= auf die Anmeldung, sonst auf den Regelfall (heute /start)", () => {
  const p = lies("../proxy.ts");
  const block = p.slice(p.indexOf('if (pathname === "/")'));
  assert.match(block, /searchParams\.get\("error"\)/, "der Fehlerparameter wird nicht gelesen");
  assert.match(block, /searchParams\.get\("error_code"\)/, "error_code wird nicht gelesen");
  assert.match(block, /\/login\?fehler=google/, "es fuehrt kein Weg zur Anmeldung mit Meldung");
  // Der Regelfall kommt aus lib/wechsel.ts: /start, solange die App auf
  // sniixx.com liegt, /login nach dem Wechsel (tests/wechsel.test.mjs).
  assert.match(block, /new URL\(wurzelOhneSitzung\(publicAppUrl\(\)\), request\.url\)/, "die normale Wurzel folgt nicht mehr dem Regelfall");
  const regelfall = block.slice(block.lastIndexOf("return"));
  assert.ok(!regelfall.includes("fehler=google"), "der Regelfall traegt die Fehlermeldung — dann saehe jeder Besucher sie");
});

// ── 4) KEIN sichtbarer Text VERLANGT einen Einladungscode ───────────────────
// DIESELBE ZUSAGE WIE ZUVOR, SCHAERFER GEPRUEFT.
//
// Der Anlass war ein halber Fix: beim ersten Anlauf hing das FELD am Schalter
// COACH_INVITE_REQUIRED, der Satz unter dem Google-Knopf aber nicht — dort
// stand weiter "Auch hier brauchst du einen Einladungscode", ausgerechnet
// unter dem Knopf, mit dem sich jemand ohne Code anmelden soll. Der Waechter
// verlangte daraufhin, dass JEDE Erwaehnung hinter dem Schalter steht.
//
// Seit dem 09.09.2026 ist der ZWANG selbst ausgebaut: es gibt weder
// COACH_INVITE_REQUIRED noch einladungNoetig(), und ein Code ist ein
// Empfehlungsbonus. Eine Bedingung kann es also nicht mehr geben — dafuer
// gilt die Regel jetzt UNBEDINGT: kein sichtbarer Text darf einen Code
// verlangen, egal unter welcher Bedingung er steht. Das faengt denselben
// Fehler und zusaetzlich den Fall, dass jemand eine neue Bedingung erfindet.
test("kein sichtbarer Text verlangt einen Einladungscode", () => {
  // Die drei Dateien, die ein Athlet ohne Konto zu sehen bekommt.
  const dateien = [
    "../components/LoginFormular.tsx",
    "../components/WillkommenForm.tsx",
    "../app/willkommen/page.tsx",
  ];
  // Formulierungen, die den Code zur Voraussetzung machen.
  const verlangt = /brauchst du|braucht es|benötigst|ben[oe]etigst|musst du|erforderlich|n[oö]tig|nur mit einem/i;

  for (const datei of dateien) {
    const zeilen = lies(datei).split(/\r?\n/);
    for (let i = 0; i < zeilen.length; i++) {
      const z = zeilen[i];
      // Nur sichtbarer Text: Kommentare, Typen und Feldnamen zaehlen nicht.
      if (/^\s*(\/\/|\*|\{\/\*)/.test(z)) continue;
      if (!/Einladungscode|einen Code|Kein Code/.test(z)) continue;
      assert.ok(
        !verlangt.test(z),
        datei + ", Zeile " + (i + 1) + ": verlangt einen Einladungscode — seit dem Ausbau der Schranke " +
          "gibt es keinen Zwang mehr, der Text kuendigt also eine Huerde an, die nicht existiert: " + z.trim(),
      );
    }
  }
});

// Und die Gegenrichtung: der Satz unter dem Google-Knopf ist die Stelle, die
// beim ersten Anlauf vergessen wurde — sie bekommt eine eigene Pruefung, damit
// der Fall benannt bleibt und nicht nur von der Regel oben lebt.
test("der Hinweis unter dem Google-Knopf bietet den Code an, statt ihn zu verlangen", () => {
  const f = lies("../components/LoginFormular.tsx");
  const stelle = f.indexOf("Einen Einladungscode kannst du danach eintragen");
  assert.ok(stelle > 0, "der Hinweis ist verschwunden — dann gehoert diese Pruefung angepasst");
  // Er nennt den Gegenwert, sonst traegt ihn niemand ein.
  assert.match(f.slice(stelle, stelle + 200), /Tage gratis dazu/, "der Hinweis sagt nicht, was ein Code bringt");
  assert.ok(
    !/Auch hier brauchst du einen Einladungscode/.test(f),
    "der alte, verlangende Satz steht wieder da — unter dem Knopf fuer die Anmeldung OHNE Code",
  );
});
