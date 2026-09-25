// Die Huelle um jede Mail — und die drei Zusagen, die sie einloest.
//
// Geprueft wird nicht, WIE eine Mail formuliert ist (das darf sich aendern),
// sondern was der Rest des Projekts voraussetzt:
//
//   1. Text und HTML kommen aus EINER Beschreibung. Belegt ueber die Links:
//      jede Adresse, die im HTML anklickbar ist, muss auch in der Textfassung
//      stehen — sonst steht der Empfaenger im Textmodus vor einer Mail, deren
//      Handlung fehlt.
//   2. Ein Name aus der Datenbank kann kein HTML einschleusen.
//   3. Die Anrede ist der Vorname, und ohne Namen "Hallo" — nie "Hallo du".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.APP_URL = "https://sniixx.example";

const { baueMail, anrede } = await import("../lib/mailLayout.ts");
const mail = await import("../lib/mail.ts");
const { probezeitWarnungMail, probezeitEndeMail } = await import("../lib/probezeitMail.ts");
const { PREISE } = await import("../lib/abo.ts");

/** Alle sechs Mails mit realistischen Werten — die Liste, an der alles haengt. */
function alleMails() {
  return [
    ["bestaetigung", mail.bestaetigungsMail("Lena Brunner", "https://sniixx.example/api/auth/bestaetigen?token=abc")],
    ["kontoBesteht", mail.kontoBestehtMail("Lena Brunner")],
    ["reset", mail.resetMail("Lena Brunner", "https://sniixx.example/passwort-neu?token=xyz", 60)],
    ["einladung", mail.einladungsMail("C8QZWGJC", "Fynn Zumstein")],
    ["warnung", probezeitWarnungMail({ name: "Lena Brunner", letzterTag: "2026-09-27", verbleibend: 7, quelle: "probezeit" })],
    ["ende", probezeitEndeMail({ name: "Lena Brunner", letzterTag: "2026-09-19", quelle: "probezeit" })],
  ];
}

test("jede Mail geht in BEIDEN Fassungen raus", () => {
  for (const [name, m] of alleMails()) {
    assert.ok(m.text && m.text.length > 80, `${name}: keine brauchbare Textfassung`);
    assert.ok(m.html && m.html.includes("<!doctype html>"), `${name}: keine HTML-Fassung`);
    assert.ok(m.betreff && m.betreff.length > 5, `${name}: kein Betreff`);
  }
});

test("DIE KERNZUSAGE: jeder Link aus dem HTML steht auch im Text", () => {
  for (const [name, m] of alleMails()) {
    const hrefs = [...m.html.matchAll(/href="([^"]+)"/g)].map((t) => t[1]);
    assert.ok(hrefs.length > 0, `${name}: die HTML-Fassung hat gar keinen Link`);
    for (const h of hrefs) {
      // &amp; im HTML ist im Text ein schlichtes &
      const klar = h.replace(/&amp;/g, "&");
      assert.ok(
        m.text.includes(klar),
        `${name}: ${klar} ist nur im HTML anklickbar — im Textmodus fehlt die Handlung`,
      );
    }
  }
});

test("nichts aus einer Eingabe kann HTML einschleusen", () => {
  // Jede Block-Art einzeln: es reicht nicht, wenn nur der Absatz escaped wird.
  const boese = '<img src=x onerror="alert(1)">';
  const { html, text } = baueMail({
    titel: boese,
    vorschau: boese,
    bloecke: [
      { art: "text", inhalt: boese },
      { art: "klein", inhalt: boese },
      { art: "kasten", inhalt: boese },
      { art: "punkte", punkte: [boese] },
      { art: "code", label: boese, wert: boese },
      { art: "knopf", text: boese, href: 'https://x.test/"onmouseover="alert(1)' },
    ],
    fussnote: boese,
  });
  assert.ok(!html.includes("<img"), "ein Tag ist in die Mail gerutscht");
  assert.ok(!/href="[^"]*"\s*on\w+=/.test(html), "ein Attribut bricht aus dem href aus");
  // Keine feste Zahl: die veraltet, sobald jemand eine Block-Art ergaenzt.
  // Geprueft wird, dass der Inhalt ueberhaupt ankommt — sonst waere "kein
  // rohes Tag" auch dann erfuellt, wenn die Huelle den Text verschluckt.
  assert.ok((html.match(/&lt;img/g) ?? []).length >= 8, "eine Block-Art gibt ihren Inhalt gar nicht aus");
  // Im Text ist nichts zu escapen — dort darf der Rohtext unveraendert stehen.
  assert.ok(text.includes(boese), "die Textfassung escaped unnoetig");
});

test("auch ein Name aus der Datenbank landet escaped in der Anrede", () => {
  // Ohne Leerzeichen, sonst schneidet vorname() das Tag ohnehin weg — der
  // Schutz muss auch dann tragen, wenn der gefaehrliche Teil VORNE steht.
  const m = mail.bestaetigungsMail("<b>Lena", "https://sniixx.example/l");
  assert.ok(!m.html.includes("<b>Lena"), "der Name landet als Tag in der Mail");
  assert.ok(m.html.includes("&lt;b&gt;Lena"), "der Name wird nicht escaped");
});

test("auch ein Link mit Sonderzeichen bleibt ein gueltiges Attribut", () => {
  const m = mail.resetMail("Lena", 'https://x.test/p?a=1&b="2"', 60);
  assert.ok(!/href="[^"]*"[^>]*"2"/.test(m.html), "das Anfuehrungszeichen bricht aus dem Attribut aus");
  assert.ok(m.html.includes("&quot;"), "Anfuehrungszeichen im Link werden nicht escaped");
});

test("die Anrede: Vorname, und ohne Namen NIE „Hallo du“", () => {
  assert.equal(anrede("Lena Brunner"), "Hallo Lena");
  assert.equal(anrede("Anna-Lena Brunner"), "Hallo Anna-Lena", "ein Bindestrich gehoert zum Vornamen");
  assert.equal(anrede(""), "Hallo");
  assert.equal(anrede(null), "Hallo");
  assert.equal(anrede("   "), "Hallo");
  for (const [name, m] of alleMails()) {
    assert.ok(!/Hallo du\b/.test(m.text), `${name}: gruesst mit „Hallo du“`);
    assert.ok(!/Brunner/.test(m.text), `${name}: gruesst mit dem vollen Namen statt dem Vornamen`);
  }
});

test("ohne Namen bleibt die Mail vollstaendig — nur die Anrede ist kuerzer", () => {
  const m = mail.resetMail(null, "https://x.test/r", 60);
  assert.match(m.text, /^Neues Passwort setzen/);
  assert.match(m.text, /Hallo —/);
  assert.ok(!/undefined|null/.test(m.text), "ein Platzhalter ist in den Text gerutscht");
});

test("die Vorschauzeile im Postfach ist gesetzt und nicht der Betreff", () => {
  for (const [name, m] of alleMails()) {
    const treffer = m.html.match(/mso-hide:all[^>]*>([^<&]{15,})/);
    assert.ok(treffer, `${name}: keine Vorschauzeile — das Postfach zeigt dann den Anfang des HTML`);
    assert.notEqual(treffer[1].trim(), m.betreff, `${name}: die Vorschau wiederholt nur den Betreff`);
  }
});

test("DER PREIS KOMMT AUS abo.ts, nicht aus dem Text", () => {
  const w = probezeitWarnungMail({ name: "Lena", letzterTag: "2026-09-27", verbleibend: 7, quelle: "probezeit" });
  assert.ok(w.text.includes(`${PREISE.monat.chf} CHF`), "der Monatspreis stimmt nicht mit PREISE ueberein");
  assert.ok(w.text.includes(`${PREISE.jahr.chf} CHF`), "der Jahrespreis stimmt nicht mit PREISE ueberein");

  // Waechter: keine getippte Preiszahl in den zwei Mail-Dateien. Ohne den
  // faellt niemandem auf, wenn der Preis in abo.ts steigt und die Mail den
  // alten weiterverschickt.
  for (const datei of ["lib/probezeitMail.ts", "lib/mail.ts", "lib/mailLayout.ts"]) {
    // Kommentarzeilen raus — auch die mit /** davor: ein Beispiel im Kommentar
    // ist genauso eine Preiskopie, die veraltet, aber der Waechter soll den
    // CODE messen und nicht am Kommentar haengenbleiben.
    const src = readFileSync(new URL(`../${datei}`, import.meta.url), "utf8").replace(/^\s*(\/\*+|\/\/|\*).*$/gm, "");
    assert.doesNotMatch(src, /\d+\s*CHF/, `${datei}: ein Preis steht woertlich im Code statt in PREISE`);
  }
});

test("eine Freischaltung heisst nie „Probezeit“ — auch nicht im HTML", () => {
  for (const m of [
    probezeitWarnungMail({ name: "Lena", letzterTag: "2026-11-05", verbleibend: 7, quelle: "freischaltung" }),
    probezeitEndeMail({ name: "Lena", letzterTag: "2026-11-05", quelle: "freischaltung" }),
  ]) {
    assert.ok(!/Probezeit/.test(m.text), "Textfassung nennt es Probezeit");
    assert.ok(!/Probezeit/.test(m.html), "HTML-Fassung nennt es Probezeit");
  }
});

test("die Fett-Marker erscheinen nirgends roh", () => {
  for (const [name, m] of alleMails()) {
    assert.ok(!m.text.includes("**"), `${name}: die Textfassung zeigt rohe **Marker**`);
    assert.ok(!m.html.includes("**"), `${name}: die HTML-Fassung zeigt rohe **Marker**`);
  }
});

test("Bausteine: der Knopf wird im Text zu Beschriftung plus Adresse", () => {
  const { text, html } = baueMail({
    titel: "Titel",
    vorschau: "Vorschau",
    bloecke: [
      { art: "text", inhalt: "Ein **wichtiger** Satz." },
      { art: "knopf", text: "Jetzt tun", href: "https://x.test/tun" },
      { art: "punkte", punkte: ["Erstens", "Zweitens"] },
      { art: "code", label: "Dein Code", wert: "ABC123" },
      { art: "kasten", inhalt: "Hervorgehoben." },
      { art: "klein", inhalt: "Kleingedrucktes." },
    ],
    fussnote: "Warum diese Mail kam.",
  });
  assert.match(text, /^Titel\n/);
  assert.match(text, /Ein wichtiger Satz\./);
  assert.match(text, /Jetzt tun:\nhttps:\/\/x\.test\/tun/);
  assert.match(text, /- Erstens\n- Zweitens/);
  assert.match(text, /Dein Code: ABC123/);
  // Seit 24.09.2026 folgt auf die Fussnote der Absender: Firma, Adresse und
  // die Links auf Impressum und Datenschutz (lib/anbieter.ts, APP_URL).
  assert.match(
    text,
    // APP_URL ist hier nicht die Hauptdomain — wie nach dem Wechsel zeigen die
    // Rechtstexte deshalb auf die Fassung der Website (lib/wechsel.ts).
    /Warum diese Mail kam\.\n\nSniixx Intelligence, Haltenstrasse 10, 5444 Künten, Schweiz\nImpressum: https:\/\/sniixx\.com\/impressum · Datenschutz: https:\/\/sniixx\.com\/datenschutz$/,
  );
  assert.ok(!text.includes("Abbestellen"), "ohne abmelden kein Abmeldelink — eine Bestaetigung bestellt man nicht ab");
  assert.ok(html.includes("<strong"), "fett wird im HTML nicht ausgezeichnet");
  assert.ok(html.includes("Vorschau"), "die Vorschauzeile fehlt im HTML");
});

test("Waechter: jede Mail-Funktion geht durch baueMail — keine baut HTML selbst", () => {
  for (const datei of ["lib/mail.ts", "lib/probezeitMail.ts"]) {
    const src = readFileSync(new URL(`../${datei}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /<(table|div|p|a)[\s>]/, `${datei}: baut HTML an der Huelle vorbei`);
  }
});

test("Absender unter JEDER Mail, und ein Abmeldelink nur dort, wo er mitgegeben wird", () => {
  for (const [name, m] of alleMails()) {
    assert.ok(m.text.includes("Sniixx Intelligence, Haltenstrasse 10, 5444 Künten, Schweiz"), `${name}: Absender fehlt im Text`);
    assert.ok(m.html.includes('href="https://sniixx.com/impressum"'), `${name}: kein Link auf das Impressum`);
    assert.ok(m.html.includes('href="https://sniixx.com/datenschutz"'), `${name}: kein Link auf den Datenschutz`);
    assert.ok(!m.text.includes("Abbestellen"), `${name}: Konto- und Abo-Mails bestellt man nicht ab`);
    assert.equal(m.kopfzeilen, undefined, `${name}: traegt Kopfzeilen, die nur der Essplan braucht`);
  }
  const link = "https://sniixx.example/api/abmelden?u=x&z=essplan&t=y";
  const { text, html } = baueMail({ titel: "T", vorschau: "V", bloecke: [{ art: "text", inhalt: "A" }], fussnote: "F", abmelden: link });
  assert.ok(text.includes(`F\nAbbestellen: ${link}\n`), "im Text steht der Link direkt unter der Fussnote");
  assert.ok(html.includes(`href="${link.replace(/&/g, "&amp;")}"`), "im HTML ist er anklickbar");
});
