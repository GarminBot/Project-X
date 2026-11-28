// Was die oeffentliche Startseite ueber den Zugang sagt.
//
// ── WARUM ALS WAECHTER ─────────────────────────────────────────────────────
// Der Zugang hat sich am 09.09.2026 zweimal geaendert: erst wurde die
// Einladungspflicht abschaltbar, dann ganz ausgebaut (ein Code ist seither ein
// Empfehlungsbonus, kein Eintritt). Die Startseite hat beides nicht
// mitbekommen — sie bot weiter "Zugang anfragen" per Mail an den Betreiber und
// "Ich habe einen Einladungscode" als einzige Alternative, obwohl sich
// jederzeit jeder registrieren kann. Gemeldet wurde es vom Athleten, mit
// Screenshot, nachdem die Schranke schon offen war.
//
// Der Text lebt in content/landing.md, damit der Betreiber ihn ohne Code
// aendern kann — deshalb kann kein Schalter ihn richtig halten, nur ein Test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { landingSeite } from "../lib/landingDoc.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("die Startseite stellt einen Code nicht als Eintritt dar", () => {
  const { kopf, text } = landingSeite();
  const sichtbar = [kopf.titel, kopf.untertitel, kopf.knopf, kopf.knopf2, text].join("\n");

  // Ein Code ist ein Bonus. Er darf erwaehnt werden — aber nicht als Bedingung.
  for (const falsch of [
    "Zugang anfragen",
    "Zugang läuft über",
    "brauchst du einen Einladungscode",
    "nur mit Einladung",
    "Geschlossener Testbetrieb",
  ]) {
    assert.ok(
      !sichtbar.includes(falsch),
      `die Startseite sagt "${falsch}" — der Zugang ist seit dem 09.09.2026 offen, das verlangt etwas, das es nicht gibt`,
    );
  }
});

test("der Hauptknopf fuehrt in die Registrierung, nicht in ein Postfach", () => {
  const { kopf } = landingSeite();
  assert.ok(
    !kopf.knopfZiel.startsWith("mailto:"),
    "der Hauptknopf schreibt eine Mail an den Betreiber, statt ein Konto anzulegen",
  );
  assert.match(kopf.knopfZiel, /^\/login/, "der Hauptknopf fuehrt nicht zur Anmeldeseite");
  // Und dort direkt in die Registrierung — sonst sucht ein neuer Athlet den
  // kleinen Knopf ganz unten.
  assert.match(kopf.knopfZiel, /[?&]neu=1/, "ohne ?neu=1 landet der Klick auf dem Anmelde-Formular");
});

test("die Login-Seite wertet ?neu=1 aus", () => {
  const seite = lies("../app/login/page.tsx");
  assert.match(seite, /neu\?: string/, "der Parameter fehlt im searchParams-Typ");
  assert.match(seite, /startInRegistrierung=\{neu === "1"\}/, "das Signal wird nicht durchgereicht");

  const f = lies("../components/LoginFormular.tsx");
  const modus = /useState<"login" [|] "signup">[(]([^)]*)[)]/.exec(f);
  assert.ok(modus, "die Modus-Entscheidung ist nicht auffindbar");
  assert.ok(
    modus[1].includes("startInRegistrierung"),
    "das Formular startet nicht in der Registrierung, wenn ?neu=1 kommt",
  );
});

test("das Empfehlungsprogramm darf die Startseite erwaehnen — als Bonus", () => {
  // Die Gegenrichtung: der Code soll NICHT verschwiegen werden. Wer geworben
  // wurde, muss wissen, dass er seinen Code eintragen kann.
  const { text } = landingSeite();
  // Seit dem 28.11.2026 beim Abschluss des Abos, nicht als Probetage.
  assert.match(text, /Einladung[^.]*Tage gratis dazu/, "der Bonus fuer geworbene Athleten steht nicht auf der Startseite");
});
