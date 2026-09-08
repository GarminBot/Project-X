// Die Regeln des Bestaetigungs-Flusses — als Quelltext-Waechter.
//
// Warum als Waechter und nicht ausgefuehrt: die drei Regeln sind
// REIHENFOLGEN und AUSSCHLUESSE, keine Rechnungen. Sie zu brechen kostet
// nichts an Typen und faellt in keinem Ablauf auf, sondern erst, wenn ein
// Fremder in einer Sackgasse steht oder ein Konto ohne Mail entsteht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const WURZEL = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const quelle = (p) => readFileSync(join(WURZEL, p), "utf8");
/** Kommentare weg, damit eine Begruendung im Text keinen Treffer vortaeuscht. */
const code = (p) => quelle(p).replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

test("DIE VERRIEGELUNG: ohne Mailversand wird weiterhin bestaetigt angelegt", () => {
  // Der Dashboard-Schalter 'Confirm email' bei Supabase ist AN (gemessen).
  // Wuerde hier bedingungslos unbestaetigt angelegt, koennte sich niemand mehr
  // registrieren, sobald der Mailversand fehlt oder ausfaellt — ohne
  // Fehlermeldung, die auf die Ursache zeigt.
  const src = code("lib/supabase/konto.ts");
  assert.match(src, /mailVersandKonfiguriert\(\)/, "legeKontoAn fragt den Mailversand nicht ab");
  assert.match(src, /email_confirm:\s*true/, "der Rueckfall ohne Mailversand fehlt");
  assert.doesNotMatch(src, /email_confirm:\s*false/, "unbestaetigt anlegen laeuft ueber generateLink, nicht ueber createUser");

  const abfrage = src.indexOf("mailVersandKonfiguriert()");
  const generate = src.indexOf("generateLink");
  const create = src.indexOf("createUser");
  assert.ok(abfrage >= 0 && abfrage < generate && generate < create, "die Abfrage steht vor beiden Wegen, generateLink vor dem Rueckfall");
});

test("KEIN KONTO OHNE ZUGESTELLTE MAIL: scheitert der Versand, wird das Konto geloescht", () => {
  const src = code("app/api/auth/signup/route.ts");

  // ── WARUM DIESER TEST DEN BLOCK AUSSCHNEIDET ──────────────────────────
  // Die erste Fassung suchte ab dem ERSTEN "sendeMail(" nach
  // "loescheKontoUeberall" — und fand es, weil die Route es schon im
  // DB-Fehler-Zweig darueber ruft. Der Waechter blieb damit gruen, als die
  // Loeschung nach einem Mailfehler entfernt wurde (in der Gegenprobe
  // belegt). Geprueft wird deshalb genau der Block, um den es geht.
  const start = src.indexOf("if (angelegt.bestaetigungsToken)");
  assert.ok(start >= 0, "der Zweig fuer den Bestaetigungs-Versand fehlt");
  const ende = src.indexOf("await meldeAn(", start);
  assert.ok(ende > start, "der Rueckfall ohne Mailversand fehlt — der Block ist nicht abgrenzbar");
  const block = src.slice(start, ende);

  assert.match(block, /sendeMail\(/, "im Neuanlage-Zweig wird keine Mail verschickt");
  assert.match(block, /loescheKontoUeberall/, "nach einem gescheiterten Versand wird das Konto nicht geloescht");
  assert.match(block, /gibEinladungZurueck/, "nach einem gescheiterten Versand wird die Einladung nicht zurueckgegeben");

  // Und in der richtigen Reihenfolge: erst pruefen, dann aufraeumen.
  const v = block.indexOf("sendeMail(");
  assert.ok(block.indexOf("loescheKontoUeberall") > v, "das Loeschen steht vor dem Versand");
});

test("KEINE SACKGASSE: eine bekannte, unbestaetigte Adresse bekommt einen neuen Link statt 409", () => {
  const src = code("app/api/auth/signup/route.ts");
  assert.match(src, /istAdresseBestaetigt\(/, "der Zweig fuer bekannte Adressen prueft den Bestaetigungsstand nicht");
  assert.match(src, /neuerBestaetigungsToken\(/, "es wird kein neuer Token erzeugt");
  // Der 409 bleibt — aber nur fuer BESTAETIGTE Konten.
  const pruefung = src.indexOf("istAdresseBestaetigt(");
  const status409 = src.indexOf("409");
  assert.ok(pruefung < status409, "der 409 steht vor der Pruefung und trifft damit auch unbestaetigte Konten");
});

test("eine bekannte Adresse verbrennt nie einen Einladungscode", () => {
  // Bis zum 08.09.2026 hielt dieser Test die MECHANIK fest (Code einloesen,
  // dann bei bekannter Adresse zurueckgeben). Seither steht der Zweig fuer das
  // unbestaetigte Konto VOR der Einladungspruefung — der Code wird dort gar
  // nicht erst eingeloest, weil der Kunde nach dem ersten Versuch keinen
  // gueltigen mehr hat (Audit: "registrier dich nochmal" endete mit 403).
  // Geprueft wird jetzt die ZUSAGE, in beiden Zweigen.
  const src = code("app/api/auth/signup/route.ts");
  const nachschlagen = src.indexOf("const bekannt = await findUserByEmail(email);");
  const neuversand = src.indexOf("neuerBestaetigungsToken(email, password, name)");
  const einladung = src.indexOf("if (einladungNoetig()) {");
  assert.ok(nachschlagen >= 0 && neuversand > nachschlagen, "der Neuversand fuer unbestaetigte Konten fehlt");
  // Unbestaetigt: kein Code im Spiel — der Neuversand liegt vor der Einladungspruefung.
  assert.ok(neuversand < einladung, "der Neuversand steht hinter der Einladungspruefung — ein verbrauchter Code sperrt den Kunden aus");
  // Bestaetigt: der Code wurde eingeloest und wird VOR dem 409 zurueckgegeben.
  const bekanntDanach = src.indexOf("if (bekannt) {", einladung);
  const zurueck = src.indexOf("gibEinladungZurueck", bekanntDanach);
  const status409 = src.indexOf("{ status: 409 }", bekanntDanach);
  assert.ok(bekanntDanach > einladung && zurueck > bekanntDanach && zurueck < status409, "bei bekannter, bestaetigter Adresse wird der Code vor dem 409 nicht freigegeben");
});

test("die Bestaetigungs-Route loest mit verifyOtp ein — nicht ueber den PKCE-Weg", () => {
  // exchangeCodeForSession braucht den browser-gebundenen code_verifier
  // (@supabase/ssr erzwingt flowType pkce). Wer die Mail auf einem anderen
  // Geraet oeffnet als dem, auf dem er sich registriert hat, scheitert daran.
  const src = code("app/api/auth/bestaetigen/route.ts");
  assert.match(src, /verifyOtp\(\{\s*token_hash/, "die Route benutzt verifyOtp mit token_hash nicht");
  assert.doesNotMatch(src, /exchangeCodeForSession/, "der PKCE-Weg ist an eine Browser-Sitzung gebunden");
});

test("jedes Ziel der Bestaetigungs-Route ist ohne Anmeldung erreichbar", async () => {
  // Sonst leitet der Proxy den nicht angemeldeten Athleten wortlos auf /login
  // um, BEVOR die Zielseite ihre Meldung zeigen kann.
  const { istOeffentlich } = await import("../lib/oeffentlichePfade.ts");
  const src = quelle("app/api/auth/bestaetigen/route.ts");
  const ziele = [...src.matchAll(/zurueck\("([^"]+)"\)/g)].map((m) => m[1].split("?")[0]);
  assert.ok(ziele.length >= 2, "keine Ziele gefunden");
  for (const z of ziele) {
    if (z === "/einrichten") continue; // dorthin geht es MIT Sitzung
    assert.ok(istOeffentlich(z), `${z} ist nicht oeffentlich — der Athlet sieht die Meldung nie`);
  }
  assert.ok(istOeffentlich("/api/auth/bestaetigen"), "die Route selbst ist nicht oeffentlich");
});

test("PASSWORT VERGESSEN verraet nicht, ob eine Adresse ein Konto hat", () => {
  const src = code("app/api/auth/passwort-vergessen/route.ts");

  // Genau EINE Antwort im ganzen Modul, und sie traegt keinen Status.
  const antworten = [...src.matchAll(/Response\.json\(/g)].length;
  assert.ok(antworten >= 1, "keine Antwort gefunden");
  assert.doesNotMatch(src, /status:\s*4\d\d/, "ein 4xx unterscheidet die Faelle und verraet damit die Existenz");
  assert.doesNotMatch(src, /status:\s*429/, "auch ein 429 waere ein Signal");

  // Gezaehlt wird VOR der Datenbankabfrage und fuer JEDE Anfrage — sonst ist
  // die Antwortzeit das Orakel.
  const drossel = src.indexOf("pruefeUndZaehle(");
  const db = src.indexOf("findUserByEmail(");
  assert.ok(drossel >= 0 && db >= 0 && drossel < db, "die Drossel steht nicht vor der Datenbankabfrage");

  // Eigener Bucket, gezaehlt nach IP: mit dem Login-Bucket und der E-Mail als
  // Schluessel koennte ein Fremder ein beliebiges Konto aussperren.
  assert.match(src, /pruefeUndZaehle\("reset-mail",\s*ipAus\(req\)/, "falscher Bucket oder falscher Schluessel");
  assert.doesNotMatch(src, /pruefeUndZaehle\("login"/, "der Login-Bucket darf hier nicht benutzt werden");
});

test("die Drossel-Regel fuer Mails ist eng genug fuers Tageskontingent", async () => {
  const { RESET_MAIL_REGEL } = await import("../lib/rateLimit.ts");
  // Resend erlaubt im Gratis-Tarif 100 Mails am Tag. Ein offenes Formular ohne
  // Decke waere in Minuten damit fertig — danach kaeme WEDER eine Bestaetigung
  // NOCH ein Reset mehr durch, fuer niemanden.
  assert.ok(RESET_MAIL_REGEL.maxVersuche <= 10, "zu viele Mails pro Fenster");
  assert.ok(RESET_MAIL_REGEL.fensterMinuten >= 30, "das Fenster ist zu kurz");
});
