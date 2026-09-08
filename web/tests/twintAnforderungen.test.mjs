// Die Onboarding-Bedingungen von TWINT — als Wächter.
//
// TWINT prueft die Website, bevor die Zahlungsfunktion aus dem Status
// `ausstehend` kommt (docs.stripe.com/payments/twint, Abschnitt "Erfüllen der
// TWINT-Anforderungen für das Händler-Onboarding"). Verlangt wird woertlich:
//
//   - "eine funktionsfähige Website, die erreichbar ist und nicht
//      passwortgeschützt oder im Status 'demnächst verfügbar' ist"
//   - sichtbar in Impressum/AGB: Name und Rechtsform (bei Einzelunternehmen
//     der vollstaendige Vor- und Nachname des Inhabers), vollstaendige Adresse
//     mit Strasse, Hausnummer, Postleitzahl und Ort, Kontaktdaten
//   - Preise in CHF
//
// Warum als Test und nicht als Notiz: die erste Bedingung haengt an einer
// einzigen Zeile im Proxy. Wer sie aendert, merkt sonst erst Wochen spaeter am
// abgelehnten Antrag, dass er sie gebrochen hat. Am 08.09.2026 zeigte
// sniixx.com Ausgeloggten das Anmeldeformular — fuer einen Pruefer nicht von
// einer passwortgeschuetzten Seite zu unterscheiden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { istOeffentlich } from "../lib/oeffentlichePfade.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("die Wurzel zeigt Ausgeloggten die Startseite, nicht die Anmeldemaske", () => {
  const proxy = lies("../proxy.ts");
  // Die Umleitung auf /start muss VOR der auf /login stehen — sonst greift sie nie.
  const zuStart = proxy.indexOf('new URL("/start"');
  const zuLogin = proxy.indexOf('new URL("/login"');
  assert.ok(zuStart > 0, "keine Umleitung auf /start — sniixx.com zeigt dann das Login");
  assert.ok(zuLogin > 0, "die Umleitung auf /login fehlt");
  assert.ok(zuStart < zuLogin, "/start muss vor /login stehen, sonst wird sie nie erreicht");
  // Und nur die Wurzel: wer /plan aufruft, gehoert weiter auf die Anmeldung.
  assert.match(proxy, /pathname === "\/"\) return NextResponse\.redirect\(new URL\("\/start"/);
});

test("Startseite und Rechtstexte sind ohne Konto erreichbar", () => {
  // "nicht passwortgeschuetzt": der Pruefer hat kein Konto.
  for (const pfad of ["/start", "/impressum", "/agb", "/datenschutz"]) {
    assert.equal(istOeffentlich(pfad), true, `${pfad} ist nicht oeffentlich`);
  }
  // Gegenprobe: die Athletenseiten bleiben geschuetzt.
  for (const pfad of ["/plan", "/coach", "/abo", "/admin"]) {
    assert.equal(istOeffentlich(pfad), false, `${pfad} duerfte nicht oeffentlich sein`);
  }
});

test("das Impressum traegt Name, Rechtsform, volle Adresse und Kontakt", () => {
  const t = lies("../content/impressum.md");
  assert.match(t, /Einzelfirma/i, "Rechtsform fehlt");
  // Bei einer Einzelfirma verlangt TWINT Vor- UND Nachnamen des Inhabers.
  assert.match(t, /Inhaber:\s*\*\*[A-ZÄÖÜ][a-zäöüß]+ [A-ZÄÖÜ][a-zäöüß]+\*\*/, "voller Name des Inhabers fehlt");
  assert.match(t, /strasse|straße|weg|gasse/i, "Strasse fehlt");
  assert.match(t, /\b\d{1,4}\b/, "Hausnummer fehlt");
  assert.match(t, /\b\d{4}\s+\S+/, "Postleitzahl und Ort fehlen");
  assert.match(t, /[\w.+-]+@[\w-]+\.[\w.]+|\+41|Telefon/i, "Kontaktdaten fehlen");
});

test("die Preise stehen in CHF auf einer oeffentlichen Seite", () => {
  // TWINT: "Spaetestens waehrend des Bezahlvorgangs muessen Sie die Preise in
  // CHF anzeigen." Der Checkout tut das ohnehin; die oeffentliche Seite nimmt
  // dem Pruefer die Suche ab.
  const landing = lies("../content/landing.md");
  assert.match(landing, /39 CHF/, "der Monatspreis fehlt auf der Startseite");
  assert.match(landing, /399 CHF/, "der Jahrespreis fehlt auf der Startseite");
  // Der frühere Satz war seit der Bezahlschranke schlicht falsch.
  assert.ok(
    !/Kein Abo, keine Preisliste/.test(landing),
    "die Startseite behauptet weiterhin, es gebe kein Abo",
  );
  // Die AGB nennen sie ebenfalls — dort sucht der Pruefer zuerst.
  assert.match(lies("../content/agb.md"), /39 CHF|39\s*CHF/);
});

test("die Zahlungsarten sind auf allen oeffentlichen Seiten dieselben", () => {
  // Drei Seiten nennen sie. Laufen sie auseinander, steht auf einer etwas,
  // das der Athlet an der Kasse nicht findet.
  const landing = lies("../content/landing.md");
  const impressum = lies("../content/impressum.md");
  const abo = lies("../app/abo/page.tsx");
  for (const [name, t] of [["landing", landing], ["impressum", impressum], ["abo", abo]]) {
    assert.match(t, /TWINT/, `${name} nennt TWINT nicht`);
    assert.match(t, /Kreditkarte|Karte/, `${name} nennt die Kartenzahlung nicht`);
  }
});
