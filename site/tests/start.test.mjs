// Oben auf der Startseite (18.10.2026, Entwurf B): sechs USP-Punkte direkt
// unter dem Hero — bis zum 22.12.2026 als Kacheln mit Zeichen, seither als ein
// grosser Satz aus sechs Links (components/UspLeiste.tsx) —, der Vergleich „Persönlicher Coach oder KI-Coach?" und die
// kostenlose persoenliche Einrichtung. Geprueft wird, was der Inhaber verlangt
// hat und was sonst still kaputtginge — nicht die Formulierung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abschnitte, trenneKopf } from "../lib/kopf.ts";
import { parseMarkdown } from "../lib/markdownLeicht.ts";
import { uspPunkteAus } from "../lib/usp.ts";
import { vergleichAus } from "../lib/vergleich.ts";
import { fuelle, ZAHLEN } from "../lib/zahlen.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const lies = (rel) => readFileSync(path.join(SITE, rel), "utf8");

test("sechs USP-Punkte, jeder mit einem kurzen Satz", () => {
  const punkte = uspPunkteAus(abschnitte(trenneKopf(lies("content/start/usp.md")).text).teile);
  assert.equal(punkte.length, 6);
  for (const p of punkte) {
    assert.ok(p.text.length >= 30 && p.text.length <= 140, `${p.titel}: Satz mit ${p.text.length} Zeichen — ein Satz, kein Absatz`);
  }
  // Was der Inhaber ausdruecklich auf den ersten Blick sehen wollte.
  const titel = punkte.map((p) => p.titel);
  for (const t of ["Alles per Chat", "Training auf der Uhr", "Analyse am Morgen", "Persönlich eingerichtet"]) assert.ok(titel.includes(t), `Punkt fehlt: ${t}`);
  const chat = punkte.find((p) => p.titel === "Alles per Chat");
  assert.match(chat.text, /Telegram/);
  assert.match(chat.text, /WhatsApp/);
});

test("ein USP-Titel ohne Satz bricht den Bau", () => {
  assert.throws(() => uspPunkteAus([{ titel: "Neuer Punkt", text: "" }]), /USP ohne Satz/);
});

test("der Vergleich: Kriterium, Coach, Sniixx — fair, mit Preis aus dem Code", () => {
  const roh = trenneKopf(lies("content/start/vergleich.md")).text;
  const t = vergleichAus(parseMarkdown(fuelle(roh, {})));
  assert.deepEqual(t.spalten, ["Persönlicher Coach", "Sniixx Coach"]);
  assert.ok(t.zeilen.length >= 6, `nur ${t.zeilen.length} Zeilen`);
  // Wo ein Mensch besser ist, steht es da — ein Vergleich, der nur gewinnt, glaubt niemand.
  const technik = t.zeilen.find((z) => /Technik/.test(z[0]));
  assert.ok(technik, "die ehrliche Zeile zur Technik fehlt");
  assert.equal(technik[1], "ja");
  // Der eigene Preis nur als Platzhalter; fuer Trainer kein Preis, den wir nicht belegen koennen.
  assert.match(roh, /\{\{preis_monat\}\}/);
  const preis = t.zeilen.find((z) => z[0] === "Preis");
  assert.ok(preis, "Zeile Preis fehlt");
  assert.ok(preis[2].includes(`${ZAHLEN.preis_monat} CHF`), preis[2]);
  assert.doesNotMatch(preis[1], /\d/, "ein getippter Trainerpreis waere eine unbelegte Behauptung");
});

test("vergleichAus lehnt eine Zeile ohne drei gefuellte Zellen ab", () => {
  const md = "| | Persönlicher Coach | Sniixx Coach |\n| --- | --- | --- |\n| Plan | wöchentlich | |";
  assert.throws(() => vergleichAus(parseMarkdown(md)), /drei gefüllte Zellen/);
  assert.throws(() => vergleichAus(parseMarkdown("Kein Tisch.")), /keine Tabelle/);
});

test("die persoenliche Einrichtung ist kostenlos — in Kachel, Abschnitt und FAQ gleich", () => {
  const e = trenneKopf(lies("content/start/einrichtung.md"));
  assert.ok(e.kopf.betreff, "ohne Betreff landet die Anfrage ungeordnet im Postfach");
  assert.ok(e.kopf.knopf);
  assert.match(e.text, /kostenlos/);
  const kachel = abschnitte(trenneKopf(lies("content/start/usp.md")).text).teile.find((t) => t.titel === "Persönlich eingerichtet");
  assert.match(kachel.text, /kostenlos/);
  const faq = abschnitte(trenneKopf(lies("content/faq/coach.md")).text).teile.find((t) => t.titel === "Hilft mir jemand beim Einrichten?");
  assert.ok(faq, "FAQ-Frage fehlt");
  assert.match(faq.text, /kostenlos/);
});

test("die Startseite zeigt die App: das Dashboard im Handyrahmen und Ausschnitte im Tag", () => {
  // Bis zum 22.12.2026 sah man auf der Startseite kein Bild der App. Die
  // Ausschnitte muessen in der Datei liegen und gross genug bleiben: wer die
  // Ansichten in anderer Groesse neu schiesst, merkt es hier.
  const seite = readFileSync(path.join(SITE, "app", "page.tsx"), "utf8");
  assert.match(seite, /name="dashboard-handy"\s+rahmen="handy"/);
  const tag = readFileSync(path.join(SITE, "components", "start", "Tag.tsx"), "utf8");
  const manifest = readFileSync(path.join(SITE, "lib", "bilder.ts"), "utf8");
  const ausschnitte = [...tag.matchAll(/app: \{ name: "([a-z-]+)", (quer: \[[\d, ]+\](?:, hoch: \[[\d, ]+\])?)/g)];
  assert.ok(ausschnitte.length >= 3, `nur ${ausschnitte.length} Ausschnitte der App im Tag`);
  for (const [, name, wahl] of ausschnitte) {
    const m = new RegExp(`"${name}": \\{[^}]*breite: (\\d+), hoehe: (\\d+)`).exec(manifest);
    assert.ok(m, `${name} fehlt in lib/bilder.ts`);
    for (const [, x, y, b, h] of wahl.matchAll(/\[(\d+), (\d+), (\d+), (\d+)\]/g)) {
      assert.ok(+x + +b <= +m[1] && +y + +h <= +m[2], `${name}: der Ausschnitt ragt aus dem Bild`);
      assert.ok(+b <= 600, `${name}: ein Ausschnitt von ${b} px Breite wird auf der Seite zu klein zum Lesen`);
    }
  }
});

// --- Seit dem 22.12.2026, zweite Runde Kritik (Fynn: „behebe das was dich
// stoert, alles“): der Rebell zuerst, „Warum nicht gratis?“, keine Fachwoerter
// im Tag, nur echte Stimmen. ---

test("der starre Plan bricht direkt nach dem Hero", () => {
  const seite = lies("app/page.tsx");
  const stelle = (s) => {
    const i = seite.indexOf(s);
    assert.ok(i > 0, `${s} fehlt in app/page.tsx`);
    return i;
  };
  assert.ok(stelle("<Held />") < stelle("<Woche />"));
  assert.ok(stelle("<Woche />") < stelle("<UspLeiste />"), "ohne die Geschichte davor bleibt „Run like a rebel“ eine Behauptung");
});

test("„Warum nicht gratis?“ sagt, wann gratis reicht, und nennt kein fremdes Produkt", () => {
  const { kopf, text } = trenneKopf(lies("content/start/gratis.md"));
  const t = vergleichAus(parseMarkdown(fuelle(text, {})));
  assert.deepEqual(t.spalten, ["Gratis reicht, wenn", "Sniixx lohnt sich, wenn"]);
  assert.ok(t.zeilen.length >= 3);
  // Ueber fremde Produkte nur, was auf deren eigenen Seiten steht (REGELN.md): hier also gar nichts.
  const sichtbar = [kopf.titel, kopf.untertitel, text].join(" ");
  assert.doesNotMatch(sichtbar, /ChatGPT|Claude|Gemini|Garmin|Strava|Polar|Runna|TrainingPeaks|Nike|Adidas/i);
});

const EXPORT = path.join(SITE, "out", "index.html");
const ohneExport = existsSync(EXPORT) ? false : "kein out/ — zuerst npm run build";
/** Ein Abschnitt der gebauten Startseite, von seiner id bis zur naechsten. */
function gebaut(von, bis) {
  const html = readFileSync(EXPORT, "utf8").split("<!-- -->").join("");
  const a = html.indexOf(`id="${von}"`);
  const b = html.indexOf(`id="${bis}"`, a);
  assert.ok(a > 0 && b > a, `Abschnitt ${von} bis ${bis} nicht gefunden`);
  return html.slice(a, b);
}

test("im Export: der Tag kommt ohne Fachwoerter aus", { skip: ohneExport }, () => {
  const text = gebaut("funktionen", "fuer-wen").replace(/<[^>]+>/g, " ");
  assert.match(text, /06:52/);
  const fach = text.match(/\b(HRV|CTL|ATL|TSB|TSS|FTP|VO2max|Zone \d|Grundumsatz|Periodisierung|Tapering)\b/g);
  assert.equal(fach, null, `Fachwort im Tag: ${fach}. Wer gerade anfaengt, steigt hier aus.`);
});

// Am Handy hat die Kopfzeile keinen Testknopf. Bis zum 22.12.2026 lagen darum
// zwischen dem Hero und dem Preis dreizehn Bildschirme ohne einen.
test("im Export: der Testknopf steht auch mitten auf der Seite", { skip: ohneExport }, () => {
  for (const [von, bis] of [["fuer-wen", "vertrauen"], ["film", "bewertungen"], ["vergleich", "fragen"]]) {
    assert.match(gebaut(von, bis), /<a\b[^>]*href="[^"]*\/login\?neu=1[^"]*"/, `zwischen ${von} und ${bis} fehlt der Weg ins Konto`);
  }
});

test("im Export: jede Stimme steht so in bewertungen.json, und keine traegt ein Bild", { skip: ohneExport }, () => {
  const teil = gebaut("bewertungen", "vergleich");
  const ausHtml = (s) => s.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").trim();
  const gezeigt = [...teil.matchAll(/<blockquote>([\s\S]*?)<\/blockquote>/g)].map((m) => ausHtml(m[1]).replace(/^«|»$/g, ""));
  const echt = JSON.stringify(JSON.parse(lies("content/bewertungen.json")));
  assert.ok(gezeigt.length > 0);
  for (const z of gezeigt) assert.ok(echt.includes(JSON.stringify(z).slice(1, -1)), `Diese Stimme gibt es nicht: ${z}`);
  assert.doesNotMatch(teil, /<img|<picture/, "ein fremdes Foto neben einem Namen gaebe sich als die Person aus");
});
