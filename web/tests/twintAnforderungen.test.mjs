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
import { wurzelOhneSitzung } from "../lib/wechsel.ts";
import { PREISE } from "../lib/abo.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("die Wurzel zeigt Ausgeloggten die Startseite, nicht die Anmeldemaske", () => {
  const proxy = lies("../proxy.ts");

  // ── GEPRUEFT WIRD DIE ZUSAGE, NICHT DIE FORMULIERUNG ────────────────────
  // Dieser Waechter hing an einer woertlichen Zeile und fiel um, als der
  // Wurzel-Zweig am 09.09.2026 einen Sonderfall bekam: ein gescheiterter
  // OAuth-Rueckweg landet mit ?error= auf der Wurzel und gehoert auf die
  // Anmeldung, nicht auf die Startseite. Die Zusage war nie verletzt.
  //
  // Was TWINT braucht: wer sniixx.com ohne Konto aufruft, sieht eine
  // Website. Also muss der Wurzel-Zweig als REGELFALL auf /start fuehren,
  // und der allgemeine /login-Rueckfall darf die Wurzel nie erreichen.
  const wurzelStart = proxy.indexOf('pathname === "/"');
  const rueckfallStart = proxy.indexOf('const loginUrl');
  assert.ok(wurzelStart > 0, 'kein eigener Zweig fuer die Wurzel — dann faellt sie auf /login');
  assert.ok(rueckfallStart > wurzelStart, 'der /login-Rueckfall steht vor dem Wurzel-Zweig und ueberholt ihn');

  // Der Regelfall haengt seit dem 25.09.2026 an APP_URL (lib/wechsel.ts):
  // solange die App auf sniixx.com liegt, fuehrt er auf /start. Nach dem
  // Wechsel liegt auf sniixx.com die Website und erfuellt die Zusage selbst;
  // die App auf app.sniixx.com fuehrt dann auf die Anmeldung.
  const wurzelBlock = proxy.slice(wurzelStart, rueckfallStart);
  assert.equal(wurzelOhneSitzung("https://sniixx.com"), "/start", "sniixx.com zeigt Ausgeloggten das Login");
  assert.equal(wurzelOhneSitzung("https://app.sniixx.com"), "/login");

  // Der Regelfall muss der LETZTE Weg im Zweig sein: jeder Sonderfall davor,
  // sonst greift der Regelfall zuerst und die Sonderfaelle nie.
  const letzterWeg = wurzelBlock.slice(wurzelBlock.lastIndexOf('return'));
  assert.ok(
    letzterWeg.includes("new URL(wurzelOhneSitzung(publicAppUrl()), request.url)"),
    'der Wurzel-Zweig endet nicht auf dem Regelfall — ein Sonderfall dahinter waere unerreichbar',
  );

  // Und nur die Wurzel: wer /plan aufruft, gehoert weiter auf die Anmeldung.
  assert.ok(
    proxy.slice(rueckfallStart).includes("NextResponse.redirect(loginUrl)"),
    'der /login-Rueckfall fehlt',
  );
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
  // Die Preise aus lib/abo.ts (seit 20.11.2026 29 und 299 CHF), nicht getippt.
  const preis = (chf) => new RegExp(`(?<![\\d.])${chf} CHF`);
  assert.match(landing, preis(PREISE.monat.chf), "der Monatspreis fehlt auf der Startseite");
  assert.match(landing, preis(PREISE.jahr.chf), "der Jahrespreis fehlt auf der Startseite");
  // Der frühere Satz war seit der Bezahlschranke schlicht falsch.
  assert.ok(
    !/Kein Abo, keine Preisliste/.test(landing),
    "die Startseite behauptet weiterhin, es gebe kein Abo",
  );
  // Die AGB nennen sie ebenfalls — dort sucht der Pruefer zuerst.
  assert.match(lies("../content/agb.md"), preis(PREISE.monat.chf));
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
