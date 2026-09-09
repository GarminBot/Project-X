// Die Passwortregel — und die Wege, auf denen sie gilt.
//
// ── DER ANLASS ─────────────────────────────────────────────────────────────
// Der Betreiber meldete am 09.09.2026: "wenn jemand ein Passwort waehlt, was
// zu einfach oder sonst wie nicht geht, dann kommt einfach, dass die
// Registrierung fehlgeschlagen ist."
//
// Gemessen an der echten Supabase-Instanz war die Vermutung falsch: sie prueft
// Passwoerter GAR NICHT ("Ab1!" mit vier Zeichen ging durch, ebenso
// "Password123!"). Der Sammelsatz kam aus legeKontoAn, wo jeder Fehler zu
// einem einzigen Text wurde. Seither gilt: die Regel steht in
// lib/passwortRegeln.ts, sie sagt PUNKT FUER PUNKT was fehlt, und dieselbe
// Funktion rendert die Live-Ansicht im Browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── A) DIE REGEL SELBST ─────────────────────────────────────────────────────

test("zu kurz: der Laengen-Punkt ist offen und nennt die tatsaechliche Zahl", async () => {
  const { pruefePasswort, PASSWORT_MIN_LAENGE } = await import("../lib/passwortRegeln.ts");
  assert.equal(PASSWORT_MIN_LAENGE, 10, "die Mindestlaenge steht an genau einer Stelle");

  const p = pruefePasswort("Kurz-42");
  assert.equal(p.ok, false);
  const laenge = p.punkte.find((x) => x.id === "laenge");
  assert.equal(laenge.erfuellt, false);
  assert.match(laenge.text, /du hast 7/, "die Ansicht zeigt, wie viele Zeichen schon da sind");
  assert.match(p.fehler, /mindestens 10 Zeichen/);
});

test("die Punkte kommen IMMER vollstaendig und in stabiler Reihenfolge", async () => {
  const { pruefePasswort } = await import("../lib/passwortRegeln.ts");
  // Die Live-Ansicht soll zeigen, was schon stimmt — nicht nur, was fehlt.
  // Deshalb darf die Liste nie mittendrin abbrechen.
  for (const wert of ["", "a", "Korrekt-Pferd-Batterie-42", "passwort"]) {
    const ids = pruefePasswort(wert).punkte.map((p) => p.id);
    assert.deepEqual(ids, ["laenge", "trivial", "persoenlich", "lang", "vielfalt"], `Liste unvollstaendig bei "${wert}"`);
  }
});

test("Allerwelts-Passwoerter fallen durch — auch verkleidet", async () => {
  const { pruefePasswort } = await import("../lib/passwortRegeln.ts");
  const raus = [
    "passwort123",       // Stamm + angehaengte Ziffern
    "P4ssw0rt2024",      // Leetspeak zurueckuebersetzt
    "Sommer2024!",       // Jahreszeit + Jahr
    "qwertzuiopa",       // Tastaturfolge
    "abcdefghijkl",      // Alphabet
    "0123456789ab",      // Ziffernfolge
    "aaaaaaaaaaaa",      // ein Zeichen
    "abcabcabcabc",      // wiederholtes Muster
    "willkommen12",
    "Fussball2024",
  ];
  for (const w of raus) {
    const p = pruefePasswort(w);
    assert.equal(p.ok, false, `"${w}" haette abgelehnt werden muessen`);
    assert.equal(p.punkte.find((x) => x.id === "trivial").erfuellt, false, `"${w}": falscher Grund`);
  }
});

test("FEHLALARM-FALLEN: gute Passwoerter bleiben gut", async () => {
  const { pruefePasswort } = await import("../lib/passwortRegeln.ts");
  // Jedes hier enthaelt ein Stueck, ueber das eine zu grobe Regel stolpern
  // wuerde — ein Listenwort in der Mitte, ein Wort das laenger ist als der
  // Stamm, eine Ziffernfolge als Teil.
  const durch = [
    "Trainingslager-Livigno",   // enthaelt "training"
    "Korrekt-Pferd-Batterie-42",
    "Nebelmeer im Jura 88",
    "Gipfel!Ziegen?Wolken",
    "meine-tante-faehrt-velo",  // nur Kleinbuchstaben, aber lang und eigen
    "Schwalbenflug1234",        // Ziffernfolge nur als Anhaengsel
  ];
  for (const w of durch) {
    const p = pruefePasswort(w);
    assert.equal(p.ok, true, `"${w}" wurde faelschlich abgelehnt: ${p.fehler}`);
  }
});

test("der eigene Name und die eigene Adresse zaehlen nicht als Passwort", async () => {
  const { pruefePasswort } = await import("../lib/passwortRegeln.ts");
  const ich = { email: "fynn.zumstein@icloud.com", name: "Fynn Zumstein" };

  for (const w of ["Zumstein-Rakete-9", "fynn-und-das-meer", "F1nn.Zumste1n-99"]) {
    const p = pruefePasswort(w, ich);
    assert.equal(p.ok, false, `"${w}" enthaelt Persoenliches und haette auffallen muessen`);
    assert.equal(p.punkte.find((x) => x.id === "persoenlich").erfuellt, false);
  }
  // Ohne Kontext gibt es keinen Fehlalarm: die Seite /passwort-neu ist
  // oeffentlich und kennt weder Namen noch Adresse.
  assert.equal(pruefePasswort("Zumstein-Rakete-9").ok, true, "ohne Kontext darf der Punkt nicht anschlagen");
  // Und kurze Namensstuecke sind Zufallstreffer, keine Preisgabe.
  assert.equal(pruefePasswort("Miami-Vice-1984", { name: "Mia" }).ok, true, "drei Zeichen sind zu kurz zum Pruefen");
});

test("Empfehlungen blockieren nichts", async () => {
  const { pruefePasswort } = await import("../lib/passwortRegeln.ts");
  // Genau 10 Zeichen, nur Kleinbuchstaben, kein Listenwort: beide
  // Empfehlungen offen — und trotzdem gueltig.
  const p = pruefePasswort("gurkenglas");
  assert.equal(p.ok, true, "eine offene Empfehlung darf nicht sperren");
  assert.equal(p.fehler, null);
  assert.equal(p.punkte.find((x) => x.id === "lang").erfuellt, false);
  assert.equal(p.punkte.find((x) => x.id === "vielfalt").erfuellt, false);
  assert.equal(
    p.punkte.filter((x) => !x.pflicht).length,
    2,
    "genau die zwei Empfehlungen — sonst faerbt die Ansicht etwas rot, das gar nicht sperrt",
  );
});

test("die Supabase-Beschwerde wird als Passwortfehler erkannt, alles andere nicht", async () => {
  const { istPasswortFehler } = await import("../lib/passwortRegeln.ts");
  assert.equal(istPasswortFehler("Password should be at least 6 characters"), true);
  assert.equal(istPasswortFehler("weak_password"), true);
  // Das darf NIE durchgereicht werden: es verriete, dass die Adresse ein
  // Konto hat.
  assert.equal(istPasswortFehler("A user with this email address has already been registered"), false);
  assert.equal(istPasswortFehler(undefined), false);
});

// ── B) DIE WEGE, AUF DENEN DIE REGEL GILT ───────────────────────────────────

test("die Registrierung LEHNT ein schwaches Passwort ab — ausgefuehrt, nicht gelesen", async () => {
  // Der erste Anlauf dieses Waechters las nur, ob `pruefePasswort(` in der
  // Route vorkommt. Die Gegenprobe zeigte, dass er gruen bleibt, wenn man das
  // Ergebnis wegwirft (`if (false) ctx.addIssue`) — deshalb liegt das Schema
  // jetzt in lib/signupSchema.ts und wird hier wirklich AUSGEFUEHRT.
  const { SignupSchema } = await import("../lib/signupSchema.ts");
  const basis = { name: "Lena Brunner", email: "lena.brunner@example.com", invite: "ABC" };

  const kurz = SignupSchema.safeParse({ ...basis, password: "Kurz-42" });
  assert.equal(kurz.success, false, "ein 7-Zeichen-Passwort kommt durch die Registrierung");
  assert.match(kurz.error.issues[0].message, /mindestens 10 Zeichen/);
  assert.deepEqual(kurz.error.issues[0].path, ["password"], "der Fehler haengt am falschen Feld");

  const trivial = SignupSchema.safeParse({ ...basis, password: "Sommer2024!" });
  assert.equal(trivial.success, false, "ein Allerwelts-Passwort kommt durch die Registrierung");
  assert.match(trivial.error.issues[0].message, /zu leicht zu raten/);

  const eigen = SignupSchema.safeParse({ ...basis, password: "Brunner-Rakete-9" });
  assert.equal(eigen.success, false, "der eigene Nachname kommt als Passwort durch");

  const gut = SignupSchema.safeParse({ ...basis, password: "Korrekt-Pferd-Batterie-42" });
  assert.equal(gut.success, true, `ein gutes Passwort wurde abgelehnt: ${gut.error?.issues[0]?.message}`);
});

test("Reset und Passwortwechsel benutzen dieselbe Funktion", async () => {
  const reset = lies("../lib/passwordReset.ts");
  // Dreimal: loeseResetEin (grob + genau) und wechslePasswort. Die Wirkung
  // dieser drei belegen der Reihenfolge-Test und der Datenbank-Test unten.
  assert.ok((reset.match(/pruefePasswort\(/g) ?? []).length >= 3, "Reset oder Passwortwechsel prueft nicht");
  assert.doesNotMatch(reset, /PASSWORT_MIN_LAENGE = /, "die Konstante wird hier neu definiert statt importiert");
  const route = lies("../app/api/auth/signup/route.ts");
  assert.doesNotMatch(route, /z\.string\(\)\.min\(8/, "die alte Mindestlaenge steht noch in der Route");
});

test("der Reset prueft VOR dem Verbrauchen des Links", async () => {
  // Sonst verbrennt ein zu schwaches Passwort den Link, und der naechste
  // Versuch scheitert an einem "ungueltigen" Link statt am Passwort — der
  // Athlet suchte den Fehler garantiert an der falschen Stelle.
  const t = lies("../lib/passwordReset.ts");
  const grob = t.indexOf("const grob = pruefePasswort(neuesPasswort)");
  const genau = t.indexOf("const genau = pruefePasswort(neuesPasswort, inhaber)");
  const verbrauch = t.indexOf("const verbraucht = await db");
  assert.ok(grob > 0 && genau > 0 && verbrauch > 0, "eine der drei Stellen fehlt");
  assert.ok(grob < verbrauch, "die grobe Pruefung steht hinter dem Verbrauchen");
  assert.ok(genau < verbrauch, "die genaue Pruefung steht hinter dem Verbrauchen");
});

test("BEIM ANMELDEN gilt keine Laengengrenze", async () => {
  // Die Regel gilt fuer NEUE Passwoerter. Ein minLength am Login-Feld wuerde
  // jeden aussperren, dessen bestehendes Passwort kuerzer ist als 10.
  const t = lies("../components/LoginFormular.tsx");
  // Nur das FELD, nicht die Begruendung davor: der erste Anlauf schnitt 400
  // Zeichen vor dem Feld heraus und fand das Wort "minLength" im Kommentar,
  // der genau erklaert, warum es dort keines gibt. Ein Waechter, der den
  // eigenen Kommentar misst, haelt nichts.
  const von = t.indexOf('<Feld label="Passwort">');
  const login = t.slice(von, t.indexOf("</Feld>", von));
  assert.ok(von > 0, "das Anmeldefeld ist nicht mehr auffindbar");
  assert.match(login, /current-password/, "der ausgeschnittene Block ist nicht das Anmeldefeld");
  assert.doesNotMatch(login, /minLength/, "das Anmeldefeld hat wieder eine Laengengrenze");
  assert.match(t, /<PasswortFeld/, "die Registrierung nutzt die Live-Ansicht nicht");

  const konto = lies("../components/KontoPanel.tsx");
  assert.match(konto, /<PasswortFeld/, "der Passwortwechsel nutzt die Live-Ansicht nicht");
  assert.doesNotMatch(konto, /minLength=\{8\}/, "die alte Acht steht noch im Formular");

  const neu = lies("../components/PasswortNeuFormular.tsx");
  assert.match(neu, /<PasswortFeld/, "die Reset-Seite nutzt die Live-Ansicht nicht");
});

test("die Live-Ansicht rechnet nicht selbst", async () => {
  // Eine zweite Fassung im Browser waere die Stelle, an der die Oberflaeche
  // gruen zeigt und der Server trotzdem ablehnt.
  const t = lies("../components/PasswortFeld.tsx");
  assert.match(t, /from "@\/lib\/passwortRegeln"/);
  assert.doesNotMatch(t, /\.length\s*>=\s*\d/, "die Komponente prueft die Laenge selbst");
});

test("die Reset-Anfrage hinterlaesst eine Spur — und antwortet trotzdem sofort", async () => {
  // Der Dateikopf versprach schon immer "der Mailversand laeuft NACH der
  // Antwortentscheidung"; der Code hielt es nicht (await sendeMail vor dem
  // return). Eine Adresse MIT Konto brauchte damit messbar laenger.
  const t = lies("../app/api/auth/passwort-vergessen/route.ts");
  assert.match(t, /after\(async \(\) => \{/, "der Versand laeuft nicht hinter der Antwort");
  const after = t.indexOf("after(async () => {");
  const versand = t.indexOf("await sendeMail(");
  assert.ok(after > 0 && versand > after, "sendeMail steht noch vor der Antwort");
  assert.match(t, /merkePuls\("reset-anfrage"/, "es gibt keine Spur fuer den Betreiber");
  // Die Adresse gehoert NICHT in ein Betriebslog.
  assert.doesNotMatch(t, /merkePuls\("reset-anfrage",\s*`[^`]*\$\{email\}/, "die Adresse landet in der Spur");
});

// ── C) GEGEN DIE ECHTE DATENBANK ────────────────────────────────────────────
// DATABASE_URL VOR jedem Import, der repo -> db zieht: sonst waehlt der Pool
// SSL gegen localhost (dokumentierte Falle).
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const lokal = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");

test(
  "ein zu schwaches Passwort verbrennt den Reset-Link NICHT",
  { skip: !lokal && "nur gegen eine lokale Datenbank" },
  async () => {
    const { db } = await import("../db/index.ts");
    const { users, athleteProfiles, passwordResetTokens } = await import("../db/schema.ts");
    const { eq } = await import("drizzle-orm");
    const { erzeugeReset, loeseResetEin } = await import("../lib/passwordReset.ts");

    const id = randomUUID();
    await db.insert(users).values({ id, name: "Fynn Zumstein", email: `pwtest-${id}@example.invalid` });
    await db.insert(athleteProfiles).values({ userId: id });
    try {
      const token = await erzeugeReset(id);
      const offen = async () => {
        const [z] = await db.select().from(passwordResetTokens).where(eq(passwordResetTokens.userId, id)).limit(1);
        return z && !z.usedAt;
      };
      assert.equal(await offen(), true, "das Token wurde gar nicht erst angelegt");

      // 1) zu kurz — faellt schon ohne Datenbankzugriff durch
      let r = await loeseResetEin(token, "Kurz-42");
      assert.equal(r.ok, false);
      assert.match(r.fehler, /mindestens 10 Zeichen/);
      assert.equal(await offen(), true, "der Link ist an einem zu kurzen Passwort verbrannt");

      // 2) enthaelt den eigenen Namen — das merkt erst die Pruefung MIT
      //    Kontext, also nach dem Nachschlagen des Kontos. Auch sie darf den
      //    Link nicht verbrauchen.
      r = await loeseResetEin(token, "Zumstein-Rakete-9");
      assert.equal(r.ok, false);
      assert.match(r.fehler, /Namen oder deine E-Mail/);
      assert.equal(await offen(), true, "der Link ist am Namens-Punkt verbrannt");

      // 3) ein gutes Passwort verbraucht den Link — auch wenn Supabase
      //    danach nicht erreichbar ist (lokal ist der Zugang gespalten und
      //    verlangeStimmigenZugang wirft). Genau diese Reihenfolge ist im
      //    Modul dokumentiert: lieber ein verbrauchtes Token als eines, das
      //    nach einem Fehlschlag noch einmal gilt.
      await loeseResetEin(token, "Korrekt-Pferd-Batterie-42").catch(() => {});
      assert.equal(await offen(), false, "ein gueltiges Passwort hat den Link nicht verbraucht");
    } finally {
      await db.delete(users).where(eq(users.id, id));
    }
  },
);
