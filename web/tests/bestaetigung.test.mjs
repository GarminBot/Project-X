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

test("KEINE SACKGASSE: eine bekannte, unbestaetigte Adresse bekommt einen neuen Link statt einer Absage", () => {
  const src = code("app/api/auth/signup/route.ts");
  assert.match(src, /istAdresseBestaetigt\(/, "der Zweig fuer bekannte Adressen prueft den Bestaetigungsstand nicht");
  assert.match(src, /neuerBestaetigungsToken\(/, "es wird kein neuer Token erzeugt");

  // Bis zum 09.09.2026 stand hier "der 409 steht vor der Pruefung" — ein
  // Ordnungsvergleich, der seither nichts mehr misst: den 409 gibt es nur noch
  // im Zweig ohne Mailversand, und OHNE Mailversand wird istAdresseBestaetigt
  // per Kurzschluss gar nicht gerufen. Die beiden Stellen koennen sich in
  // keinem Request mehr begegnen. Geprueft wird deshalb die Zusage selbst.
  const unbestaetigt = src.indexOf("if (bekannt && bestaetigt === false) {");
  const neuversand = src.indexOf("neuerBestaetigungsToken(");
  const bekanntAllgemein = src.indexOf("if (bekannt) {");
  for (const [name, i] of Object.entries({ unbestaetigt, neuversand, bekanntAllgemein })) {
    assert.ok(i >= 0, `Anker "${name}" nicht gefunden — dieser Waechter misst nichts mehr`);
  }
  // Der unbestaetigte Fall wird ZUERST behandelt: sonst faengt ihn der
  // allgemeine bekannt-Zweig ab, und der Athlet bekommt nie einen neuen Link.
  assert.ok(unbestaetigt < bekanntAllgemein, "der allgemeine bekannt-Zweig steht vor dem unbestaetigten — die Sackgasse ist zurueck");
  assert.ok(neuversand > unbestaetigt && neuversand < bekanntAllgemein, "der neue Link wird nicht im unbestaetigt-Zweig verschickt");
  // Und dieser Zweig endet freundlich, nicht mit einer Absage. Abgegrenzt wird
  // bis zu SEINEM return — alles danach (etwa der 403 fuer einen ungueltigen
  // Code) gehoert einem anderen Zweig und darf hier nicht mitgemessen werden.
  const zweigEnde = src.indexOf(";", src.indexOf("return Response.json", unbestaetigt));
  assert.ok(zweigEnde > unbestaetigt && zweigEnde < bekanntAllgemein, "der unbestaetigt-Zweig kehrt gar nicht zurueck");
  const zweig = src.slice(unbestaetigt, zweigEnde);
  assert.match(zweig, /postfach: true/, "der unbestaetigt-Zweig antwortet nicht mit dem Verweis aufs Postfach");
  assert.doesNotMatch(zweig, /status: 4\d\d/, "der unbestaetigt-Zweig weist ab, statt einen neuen Link zu schicken");
});

test("eine bekannte Adresse verbrennt nie einen Einladungscode", () => {
  // Die ZUSAGE ist ueber drei Umbauten hinweg dieselbe geblieben, die geprüfte
  // Mechanik hat zweimal gewechselt:
  //   08.09.2026  der Zweig fuers unbestaetigte Konto rueckte VOR die
  //               Einladungspruefung (ein verbrauchter Code sperrte den Kunden
  //               sonst aus: "registrier dich nochmal" endete mit 403).
  //   09.09.2026  der Einladungs-ZWANG ist ausgebaut. einladungNoetig() gibt es
  //               nicht mehr — der alte Anker lieferte -1, und der Test meldete
  //               "der Neuversand steht hinter der Einladungspruefung", obwohl
  //               es gar keine mehr gibt. Verankert wird jetzt an der Stelle,
  //               an der der Code TATSAECHLICH verbraucht wird.
  const src = code("app/api/auth/signup/route.ts");
  const nachschlagen = src.indexOf("const bekannt = await findUserByEmail(email);");
  const neuversand = src.indexOf("neuerBestaetigungsToken(email, password, name)");
  // Seit dem 04.11.2026 loest pruefeCode den Einladungscode ein (lib/codeEinloesen.ts).
  const einloesen = src.indexOf("await pruefeCode(invite)");
  const bekanntDanach = src.indexOf("if (bekannt) {", einloesen);

  // Jeden Anker absichern, BEVOR verglichen wird. Ohne das wird ein
  // verschwundener Marker (-1) zu einer inhaltlichen Fehlermeldung, die in die
  // falsche Richtung zeigt — genau das ist am 09.09. passiert.
  for (const [name, i] of Object.entries({ nachschlagen, neuversand, einloesen, bekanntDanach })) {
    assert.ok(i >= 0, `Anker "${name}" nicht gefunden — dieser Waechter misst nichts mehr`);
  }

  // Unbestaetigt: der Code wird gar nicht erst angefasst, weil der Zweig vor
  // dem Einloesen zurueckkehrt.
  assert.ok(nachschlagen < neuversand, "der Neuversand fuer unbestaetigte Konten fehlt");
  assert.ok(neuversand < einloesen, "der Neuversand steht hinter dem Einloesen — ein verbrauchter Code sperrt den Kunden aus");

  // Bestaetigt: der Code wurde eingeloest und wird vor JEDEM Ausgang des
  // Zweigs zurueckgegeben. Seit dem 09.09. sind es zwei (409-Rueckfall ohne
  // Mailversand, sonst die Einheitsantwort) — es genuegt nicht mehr, nur gegen
  // den 409 zu pruefen.
  const zurueck = src.indexOf("gibEinladungZurueck", bekanntDanach);
  assert.ok(zurueck > bekanntDanach, "im bekannt-Zweig wird der Code nicht zurueckgegeben");
  const ausgaenge = [...src.slice(bekanntDanach).matchAll(/return Response\.json\(/g)].map((m) => m.index + bekanntDanach);
  assert.ok(ausgaenge.length >= 2, "die zwei Ausgaenge des bekannt-Zweigs (409-Rueckfall, Einheitsantwort) sind nicht auffindbar");
  for (const a of ausgaenge.slice(0, 2)) {
    assert.ok(zurueck < a, "ein Ausgang des bekannt-Zweigs liegt vor der Rueckgabe des Codes");
  }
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
    // Dorthin geht es MIT Sitzung: das Dashboard fragt die Einwilligung und
    // schickt in die Einrichtung oder, fuer ein Konto fuer KI-Apps, auf /ki.
    if (z === "/") continue;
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
