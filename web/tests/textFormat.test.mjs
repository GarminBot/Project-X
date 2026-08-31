// Eine Schreibweise, drei Ziele — und der teuerste Fehler waere ein
// FALSCH-POSITIVER Treffer.
//
// In diesem Anwendungsgebiet stehen Sternchen, Unterstriche und Tilden mitten
// im Text: "6x400m", "3 * 4 Runden", "Zone_2", "1.5-2h". Wuerde die
// Auszeichnung schon bei EINEM Zeichen greifen, zerrisse sie genau die
// Trainingsangaben, um die es geht. Deshalb doppelte Zeichen — und deshalb
// prueft dieser Test die Nicht-Treffer genauso streng wie die Treffer.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  entferneFormat,
  leseFormat,
  teileText,
  zuTelegramHtml,
  zuWhatsApp,
} from "../lib/textFormat.ts";

/** Kurzschreibweise: welche Stile hat der Abschnitt? */
const stil = (a) => `${a.fett ? "f" : ""}${a.kursiv ? "k" : ""}${a.unterstrichen ? "u" : ""}` || "-";
const bild = (text) => leseFormat(text).map((a) => `${stil(a)}:${a.text}`);

test("die drei Auszeichnungen werden erkannt", async (t) => {
  await t.test("fett", () => {
    assert.deepEqual(bild("Heute **90 Min** locker"), ["-:Heute ", "f:90 Min", "-: locker"]);
  });
  await t.test("kursiv", () => {
    assert.deepEqual(bild("Das ist __wichtig__."), ["-:Das ist ", "k:wichtig", "-:."]);
  });
  await t.test("unterstrichen", () => {
    assert.deepEqual(bild("~~Nicht vergessen~~"), ["u:Nicht vergessen"]);
  });
  await t.test("kombiniert, aussen fett, innen kursiv", () => {
    assert.deepEqual(bild("**__beides__**"), ["fk:beides"]);
  });
  await t.test("alle drei zusammen", () => {
    assert.deepEqual(bild("**__~~alles~~__**"), ["fku:alles"]);
  });
  await t.test("ueberlappend statt verschachtelt — gemeint ist trotzdem klar", () => {
    // Ein strenger Stapel wuerde hier abbrechen. Die offenen Stile sind
    // deshalb eine Menge: fett schliesst, waehrend kursiv noch offen ist.
    assert.deepEqual(bild("**a __b** c__"), ["f:a ", "fk:b", "k: c"]);
  });
  await t.test("mehrere Stellen in einer Nachricht", () => {
    assert.deepEqual(bild("**8.4 h** Schlaf, Ruhepuls **45**"), [
      "f:8.4 h",
      "-: Schlaf, Ruhepuls ",
      "f:45",
    ]);
  });
});

test("was KEINE Auszeichnung ist, bleibt woertlich stehen", async (t) => {
  // Jede dieser Zeichenketten kommt in echten Coach-Nachrichten vor.
  const unberuehrt = [
    "6x400m in 4:45/km",
    "3 * 4 Runden",
    "Zone_2 bis 148 bpm",
    "5*400m mit 90s Pause",
    "ca. 1.5-2h locker",
    "Abschnitt 13.5 im Framework",
    "Preis 2**3 (falls das je vorkommt)",
    "Der Wert liegt bei ** und steigt",
    "snake_case_name",
    "a ~ b",
  ];
  for (const s of unberuehrt) {
    await t.test(JSON.stringify(s), () => {
      assert.deepEqual(bild(s), [`-:${s}`], `"${s}" darf nicht ausgezeichnet werden`);
      // Und die Gegenprobe an der Ausgabe: nichts geht verloren, nichts kommt dazu.
      assert.equal(entferneFormat(s), s);
      assert.equal(zuTelegramHtml(s), s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"));
      assert.equal(zuWhatsApp(s), s);
    });
  }
});

test("ein Marker ohne Partner frisst nicht den Resttext", async (t) => {
  await t.test("einzelnes ** bleibt sichtbar", () => {
    // Ohne diese Regel waere alles ab hier fett UND die Sternchen weg — der
    // Athlet saehe eine stumme Veraenderung statt eines sichtbaren Tippfehlers.
    assert.deepEqual(bild("**Morgen ist Longrun"), ["-:**Morgen ist Longrun"]);
  });
  await t.test("leeres Paar ist Text, keine Auszeichnung", () => {
    assert.deepEqual(bild("****"), ["-:****"]);
  });
  await t.test("eine Auszeichnung endet spaetestens am Zeilenende", () => {
    // Die staerkste Sicherung: ein verirrter Marker kann hoechstens SEINE
    // Zeile beschaedigen. Ohne sie verschluckte ein vergessener Schliesser
    // mehrere Zeilen, sobald irgendwo spaeter ein gueltiger Schliesser stand.
    assert.deepEqual(bild("**offen\nspaeter ** zu"), ["-:**offen\nspaeter ** zu"]);
    assert.deepEqual(bild("**Montag\nDienstag**"), ["-:**Montag\nDienstag**"]);
  });
  await t.test("am Zeilenende geschlossen ist aber voellig in Ordnung", () => {
    assert.deepEqual(bild("Heute **90 Min**\nMorgen frei"), ["-:Heute ", "f:90 Min", "-:\nMorgen frei"]);
  });
});

// ── Befunde der adversarischen Gegenpruefung ────────────────────────────────
// Vier davon waren echte Fehler in der ersten Fassung dieses Moduls. Jeder
// steht hier mit der EXAKTEN Eingabe, mit der er gemessen wurde.
test("Befunde aus der Gegenpruefung bleiben behoben", async (t) => {
  await t.test("ein vergessener Schliesser paart sich NICHT mit der naechsten Zeile", () => {
    // Vorher: "- <b>Longrun: 90 Min\n- </b>Recovery: 30 Min" — eine ganze
    // Zeile faelschlich fett, beide Sternchenpaare spurlos weg. Der
    // wahrscheinlichste reale Fall, weil Aufzaehlungen der Normalfall sind.
    const s = "- **Longrun: 90 Min\n- **Recovery: 30 Min\n- Krafttraining";
    assert.deepEqual(bild(s), [`-:${s}`]);
    assert.equal(zuTelegramHtml(s), s);
  });

  await t.test("und auch nicht mit einem gueltigen Schliesser drei Zeilen spaeter", () => {
    // GENAU DIESER FALL kam erst in der Sichtpruefung im Browser heraus: mit
    // einem gueltigen Schliesser irgendwo weiter unten spannte die
    // Auszeichnung ueber alle Zeilen dazwischen. Der Unit-Test davor traf ihn
    // nicht, weil dort gar kein gueltiger Schliesser mehr folgte.
    const s = "- **Longrun: 90 Min\n- **Recovery: 30 Min\nVerirrt: **   ** danach **wirklich fett**";
    assert.deepEqual(bild(s), [
      "-:- **Longrun: 90 Min\n- **Recovery: 30 Min\nVerirrt: **   ** danach ",
      "f:wirklich fett",
    ]);
  });

  await t.test("***text*** zieht kein Sternchen mehr IN die Auszeichnung", () => {
    // Vorher: "<b>*wichtig</b>*". Die dreifache Schreibweise ist die uebliche
    // Markdown-Form fuer fett+kursiv und kommt vom Modell auch dann, wenn der
    // Prompt nur ** verlangt.
    assert.deepEqual(bild("***wichtig***"), ["f:wichtig"]);
    assert.equal(zuTelegramHtml("***wichtig***"), "<b>wichtig</b>");
    assert.equal(zuWhatsApp("***wichtig***"), "*wichtig*");
    assert.deepEqual(bild("****text****"), ["f:text"]);
  });

  await t.test("ein verirrtes Paar zerreisst die echte Auszeichnung dahinter nicht", () => {
    // Vorher wurde nur der ERSTE Kandidat geprueft: der Oeffner der echten
    // Auszeichnung wurde als Schliesser verbraucht.
    assert.deepEqual(bild("**   ** danach **wirklich fett**"), [
      "-:**   ** danach ",
      "f:wirklich fett",
    ]);
  });

  await t.test("die Zeilengrenze greift auch bei Windows-Zeilenenden", () => {
    // \r\n enthaelt \n, die Grenze greift also unabhaengig vom Zeilenende-Stil.
    assert.deepEqual(bild("**offen\r\nspaeter ** zu"), ["-:**offen\r\nspaeter ** zu"]);
    assert.deepEqual(bild("**offen\r\n\r\nspaeter ** zu"), ["-:**offen\r\n\r\nspaeter ** zu"]);
  });
});

test("Telegram bekommt HTML, und der Text kann nie zu Markup werden", async (t) => {
  await t.test("die drei Tags", () => {
    assert.equal(zuTelegramHtml("**a** __b__ ~~c~~"), "<b>a</b> <i>b</i> <u>c</u>");
  });
  await t.test("verschachtelt", () => {
    assert.equal(zuTelegramHtml("**__x__**"), "<b><i>x</i></b>");
  });
  await t.test("DER KRITISCHE FALL: ein < im Text zerstoert die Nachricht nicht", () => {
    // Ohne Escaping antwortet Telegram mit HTTP 400 — die Nachricht kaeme GAR
    // NICHT an. Genau diese Fehlerklasse (stiller Totalausfall) ist der Grund
    // fuer HTML statt MarkdownV2.
    assert.equal(zuTelegramHtml("HRV < Baseline & RHR > 50"), "HRV &lt; Baseline &amp; RHR &gt; 50");
  });
  await t.test("ein vom Modell geschriebener Tag bleibt Text", () => {
    assert.equal(zuTelegramHtml("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");
  });
  await t.test("Escaping gilt auch INNERHALB einer Auszeichnung", () => {
    assert.equal(zuTelegramHtml("**a < b**"), "<b>a &lt; b</b>");
  });
  await t.test("MarkdownV2-Sonderzeichen brauchen im HTML-Modus keinen Schutz", () => {
    // Punkt, Bindestrich, Klammern und Ausrufezeichen muessten in MarkdownV2
    // alle einzeln maskiert werden; eine Auslassung waere ein 400.
    const satz = "Stark gelaufen! 8.4 km (Zone 2) - weiter so.";
    assert.equal(zuTelegramHtml(satz), satz);
  });
});

test("WhatsApp bekommt je EIN Zeichen", async (t) => {
  await t.test("die drei Auszeichnungen", () => {
    // ~ heisst bei WhatsApp durchgestrichen, nicht unterstrichen — so
    // gewuenscht und im Modul dokumentiert.
    assert.equal(zuWhatsApp("**a** __b__ ~~c~~"), "*a* _b_ ~c~");
  });
  await t.test("kombiniert", () => {
    assert.equal(zuWhatsApp("**__x__**"), "_*x*_");
  });
  await t.test("Leerzeichen am Marker: keine Auszeichnung, woertlicher Text", () => {
    // "** fett **" ist in jedem gaengigen Markdown KEINE Auszeichnung, und
    // das Modell hat genau diese Regel im Kopf. Woertlich stehenzulassen ist
    // ausserdem ehrlicher: der Athlet sieht, dass da etwas schiefging.
    assert.equal(zuWhatsApp("a ** fett ** b"), "a ** fett ** b");
    assert.equal(zuWhatsApp("a **fett** b"), "a *fett* b");
  });
  await t.test("Leerzeichen INNERHALB eines Abschnitts wandern nach aussen", () => {
    // Bei Verschachtelung entstehen Abschnitte mit Randleerzeichen — und
    // WhatsApp formatiert "*fett *" nicht. Der Marker darf deshalb nicht am
    // Leerzeichen kleben, der Abstand selbst bleibt erhalten.
    assert.equal(zuWhatsApp("**fett __und kursiv__**"), "*fett* _*und kursiv*_");
  });
  await t.test("ein Paar mit nur Leerraum darin ist gar keine Auszeichnung", () => {
    // Sonst verschwaenden die Zeichen spurlos und uebrig blieben Leerzeichen.
    assert.equal(zuWhatsApp("**   **"), "**   **");
    assert.deepEqual(bild("**   **"), ["-:**   **"]);
  });
});

test("entferneFormat liefert genau den Klartext", () => {
  assert.equal(entferneFormat("**8.4 h** Schlaf, __gut__ erholt"), "8.4 h Schlaf, gut erholt");
  assert.equal(entferneFormat(""), "");
});

test("teileText verliert nichts und schneidet bevorzugt an Zeilenumbruechen", async (t) => {
  await t.test("kurzer Text bleibt EIN Stueck", () => {
    assert.deepEqual(teileText("kurz", 100), ["kurz"]);
  });
  await t.test("zusammengesetzt ergibt es wieder das Original", () => {
    const lang = Array.from({ length: 60 }, (_, i) => `Zeile ${i} mit etwas Text dahinter`).join("\n");
    const stuecke = teileText(lang, 200);
    assert.ok(stuecke.length > 1);
    assert.equal(stuecke.join(""), lang, "kein Zeichen darf verlorengehen");
    for (const s of stuecke) assert.ok(s.length <= 200, `Stueck zu lang: ${s.length}`);
  });
  await t.test("geschnitten wird am Zeilenumbruch, nicht mitten im Wort", () => {
    const stuecke = teileText("aaaa\nbbbb\ncccc\ndddd", 12);
    assert.ok(
      stuecke.every((s, i) => i === stuecke.length - 1 || s.endsWith("\n")),
      `erwartet Schnitte an Umbruechen, bekam ${JSON.stringify(stuecke)}`,
    );
  });
  await t.test("ohne Umbruch wird hart geschnitten statt endlos zu laufen", () => {
    const lang = "x".repeat(250);
    const stuecke = teileText(lang, 100);
    assert.deepEqual(stuecke.map((s) => s.length), [100, 100, 50]);
    assert.equal(stuecke.join(""), lang);
  });

  await t.test("eine LEERZEILE wird dem Zeilenumbruch vorgezogen", () => {
    // Dort kann per Konstruktion keine Auszeichnung ueber den Schnitt reichen
    // — der Schnitt kann also kein Markerpaar zerreissen.
    const text = "a\nb\nc\n\nd\ne\nf\ng\nh";
    const stuecke = teileText(text, 10);
    assert.ok(stuecke[0].endsWith("\n\n"), `erwartet Schnitt an der Leerzeile, bekam ${JSON.stringify(stuecke)}`);
    assert.equal(stuecke.join(""), text);
  });

  await t.test("ein Emoji wird nicht in der Mitte zerschnitten", () => {
    // Eine halbierte Ersatzhaelfte ist kein gueltiges Zeichen mehr und kann
    // die Nachricht beim Anbieter kippen. Emoji stehen in rund einem Viertel
    // der echten Coach-Nachrichten.
    const text = "x".repeat(9) + "\u{1F4AA}Rest";
    const stuecke = teileText(text, 10);
    for (const s of stuecke) assert.ok(s.isWellFormed(), `kaputte Ersatzhaelfte in ${JSON.stringify(s)}`);
    assert.equal(stuecke.join(""), text);
  });

  await t.test("ein unsinniges Maximum laesst die Schleife nicht haengen", () => {
    // 0 < max < 1 haette frueher endlos gedreht, weil kein Stueck kuerzer wird.
    const stuecke = teileText("abcdef", 0.5);
    assert.equal(stuecke.join(""), "abcdef");
    assert.ok(stuecke.length <= 6);
  });
});

test("eine gewoehnliche Coach-Nachricht geht unveraendert durch", () => {
  // REGRESSION: der weitaus haeufigste Fall ist Text ganz ohne Auszeichnung.
  // Er muss in allen drei Ausgaben byte-identisch bleiben.
  const nachricht =
    "Guten Morgen Fynn! 7.4 h Schlaf, Ruhepuls 45 bpm — beides unauffaellig.\n" +
    "Heute steht der Longrun an: 90 Min in Zone 2, Puls 130-148.\n\n" +
    "Wie fuehlen sich die Beine an?";
  assert.equal(entferneFormat(nachricht), nachricht);
  assert.equal(zuTelegramHtml(nachricht), nachricht);
  assert.equal(zuWhatsApp(nachricht), nachricht);
  assert.deepEqual(teileText(nachricht, 3000), [nachricht]);
});
