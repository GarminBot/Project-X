// Die Logos der Anbieter auf /verbindungen (lib/anbieterLogos.ts, 06.12.2026).
//
// Fynn: „Auf der verbindung seite, füge logos zu den verschiedenen geräten
// hinzu, deren originalen logos“ — und zum ersten Stand mit Anfangsbuchstaben
// bei 12 von 16: „Nicht alibi logos, die richtigen logos. Zeig sie mir hier
// zuerste bevor du sie einbaust“, nach der Vorschau: „Einbauen“.
// Festgehalten wird:
//   - Jedes Logo ist die Datei des Anbieters, byte-gleich (Fingerabdruck).
//     Nachgezeichnet, umgefärbt oder aus einer Logo-Sammlung wäre es nicht
//     mehr das Zeichen des Anbieters.
//   - Jeder Anbieter auf der Seite hat ein Logo ODER einen Grund, warum
//     keines steht (OHNE_LOGO) — ein neuer Anbieter fällt hier auf.
//   - Ohne Logo steht nur, wer es selbst zurückgezogen hat (ZURUECKGEZOGEN):
//     die echten Logos sind Fynns Entscheid, kein Platzhalter aus Vorsicht.
//   - Kein Logo führt ein Skript aus oder lädt etwas von fremden Servern.
//   - In public/anbieter liegt nichts ohne Eintrag.
//   - Die Seite zeigt die Logos in allen drei Listen, als Schmuck (alt=""),
//     und nennt die Inhaber im Vermerk.
//   - Ohne Logo steht der erste Buchstabe des Namens in unserer Schrift,
//     kein Bild und keine leere Kachel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { ANBIETER_LOGOS, OHNE_LOGO, anfangsbuchstabe, logoFuer, markenVermerk } from "../lib/anbieterLogos.ts";

const lies = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const ORDNER = new URL("../public/anbieter/", import.meta.url);

// SHA-256 der Dateien, wie die Anbieter sie ausliefern (geholt am 06.12.2026,
// Adressen in lib/anbieterLogos.ts). Ändert sich eine Datei, war es kein
// Anbieter-Update, sondern ein Eingriff — oder das Update gehört mit neuer
// Adresse und neuem Datum eingetragen.
const FINGERABDRUCK = {
  "apple_health.png": "83be5922e0e48ff8f46889b98a18bc2a56d3ac1ae77da7495d277d4a71a81ce6",
  "coros.png": "c664d8d7987cb7aefcc5bc949a8423e02e6e0ace22eca3b58d0808f70fb133ca",
  "garmin.png": "1461f61b9252b4cd6084bc1b7d2036ba5f47ee67ebd93bccb092d8564cfd545e",
  "google_calendar.svg": "7f55cd877b2261948168db3d2e9468c0cf3f07766789489e853a0f9931dff8ea",
  "google_health.png": "3674a7e92243cd6493d86680772136d1b00bb6a1afcb156cb4c71b439c88d34d",
  "health_connect.png": "f0a04c920d6871fe132d6d333bc7627b985ad8ec3242df0f4f54a1a13b9f000e",
  "intervals.png": "02b833ad5f8e0971b3487b544239a888aa160d9635f93d42620e8c73065a092b",
  "mywhoosh.png": "9fecf3b68d70c04d32f4a3c05b74977ddc0063b496e683620cdcad0d8a9b7fa9",
  "oura.png": "e04469d92de0b16de79e34ee03161ccdffd4885e24ca3791c250744cf9ec3472",
  "outlook.png": "78481ec82fa0cc63518b38cc1fdcb70e39275369cc8782ba5b5601a6024df325",
  "polar.png": "3ee1c2f93b372a5d15ca5000f654f99d9f033f063f44b3a18a224a895e1d2f52",
  "strava.png": "3b2dc51ff1be235a5ad3616034ee7f4427d4b955dc0629efc595c6c51c1768cc",
  "suunto.png": "72ebdc611c07683cd197b47881da19485c55d7906b0bc9e301eb7e108bb87e57",
  "wahoo.png": "4a70765a3d33bfaaad8149422004dfe330451effe80b92a227c3a7da0d1666b5",
  "whoop.png": "4099a23af12ca2f2961d0724f17d8209c557fbefa64002cdea10d92cffd36ccf",
  "zwift.png": "fe17a33dd52f396c0fb2c6c4fa632a705730d7450d963c9c62d35c4ff8c59f1c",
};

// Anbieter, die ihr Logo selbst zurückgezogen haben — mit Datum und Beleg im
// Kommentar. Nur sie stehen in OHNE_LOGO. Am 06.12.2026: keiner.
const ZURUECKGEZOGEN = [];

/** Die Anbieter der Seite, aus dem Quelltext gelesen (wie tests/anbieterListen.test.mjs). */
function anbieterDerSeite(seite) {
  const i = seite.indexOf("const PROVIDERS: Provider[]");
  assert.ok(i >= 0, "PROVIDERS nicht gefunden — umbenannt?");
  const block = seite.slice(i, seite.indexOf("\n];", i));
  return [...block.matchAll(/^ {4}id: "([a-z_]+)"/gm)].map((m) => m[1]);
}

/** Eigengrösse einer PNG- oder SVG-Datei. */
function masse(roh, name) {
  if (name.endsWith(".png")) {
    assert.equal(roh.subarray(1, 4).toString("latin1"), "PNG", `${name}: kein PNG`);
    return [roh.readUInt32BE(16), roh.readUInt32BE(20)];
  }
  const kopf = roh.toString("utf8").match(/<svg\b[^>]*>/)?.[0] ?? "";
  const w = kopf.match(/\swidth="([\d.]+)(px)?"/)?.[1];
  const h = kopf.match(/\sheight="([\d.]+)(px)?"/)?.[1];
  if (w && h) return [Number(w), Number(h)];
  const vb = kopf.match(/\sviewBox="[\d.-]+[ ,]+[\d.-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"/);
  assert.ok(vb, `${name}: weder width/height noch viewBox`);
  return [Number(vb[1]), Number(vb[2])];
}

/** Was eine Abweichung ergibt — als reine Funktion, damit die Gegenprobe sie beschädigt prüfen kann. */
function maengel(anbieter, logos, ohne) {
  const out = [];
  for (const a of anbieter) {
    if (logos[a] && ohne[a]) out.push(`${a}: Logo UND Grund ohne Logo`);
    if (!logos[a] && !ohne[a]) out.push(`${a}: weder Logo noch Grund in lib/anbieterLogos.ts`);
  }
  for (const a of Object.keys(logos)) if (!anbieter.includes(a)) out.push(`${a}: Logo für einen Anbieter, den die Seite nicht kennt`);
  return out;
}

test("jeder Anbieter der Seite hat sein Logo oder einen Grund, warum keines steht", () => {
  const anbieter = anbieterDerSeite(lies("app/verbindungen/page.tsx"));
  assert.ok(anbieter.length >= 12, `nur ${anbieter.length} Anbieter gelesen`);
  assert.deepEqual(maengel(anbieter, ANBIETER_LOGOS, OHNE_LOGO), []);
  for (const [a, grund] of Object.entries(OHNE_LOGO)) assert.ok(grund.length > 40, `${a}: der Grund ist kein Grund`);
});

test("ohne Logo steht nur, wer es selbst zurückgezogen hat — Fynn will die echten Logos", () => {
  // Der erste Stand liess 12 von 16 Logos aus Vorsicht weg; Fynn: „Nicht alibi
  // logos, die richtigen logos.“ Wer einen Anbieter nach OHNE_LOGO schiebt,
  // braucht dessen eigene Forderung, eingetragen in ZURUECKGEZOGEN.
  assert.deepEqual(Object.keys(OHNE_LOGO).sort(), [...ZURUECKGEZOGEN].sort(), "OHNE_LOGO nur für Anbieter, die ihr Logo zurückgezogen haben (REGELN.md, „Logos der Anbieter“)");
});

test("GEGENPROBE: ein neuer Anbieter ohne Eintrag fällt auf", () => {
  const anbieter = anbieterDerSeite(lies("app/verbindungen/page.tsx"));
  assert.deepEqual(maengel([...anbieter, "ganz_neu"], ANBIETER_LOGOS, OHNE_LOGO), ["ganz_neu: weder Logo noch Grund in lib/anbieterLogos.ts"]);
  const [erster] = Object.keys(ANBIETER_LOGOS);
  assert.deepEqual(maengel(anbieter, ANBIETER_LOGOS, { ...OHNE_LOGO, [erster]: "doppelt" }), [`${erster}: Logo UND Grund ohne Logo`]);
});

test("jedes Logo ist die Datei des Anbieters, unverändert, mit Herkunft", () => {
  for (const [a, logo] of Object.entries(ANBIETER_LOGOS)) {
    const pfad = new URL(logo.datei, ORDNER);
    assert.ok(existsSync(pfad), `${a}: public/anbieter/${logo.datei} fehlt`);
    const roh = readFileSync(pfad);
    const soll = FINGERABDRUCK[logo.datei];
    assert.ok(soll, `${a}: für ${logo.datei} ist kein Fingerabdruck hinterlegt — nur Dateien der Anbieter, unverändert`);
    assert.equal(createHash("sha256").update(roh).digest("hex"), soll, `${a}: ${logo.datei} ist nicht mehr die Datei des Anbieters — nie umfärben, nie nachzeichnen`);
    assert.deepEqual(masse(roh, logo.datei), [logo.breite, logo.hoehe], `${a}: Masse in lib/anbieterLogos.ts`);
    assert.match(logo.quelle, /^https:\/\//, `${a}: Quelle ohne Adresse`);
    assert.match(logo.seite, /^https:\/\//, `${a}: Seite ohne Adresse`);
    assert.match(logo.geholt, /^\d{2}\.\d{2}\.\d{4}$/, `${a}: Datum TT.MM.JJJJ`);
    assert.ok(logo.inhaber.length > 2, `${a}: Inhaber fehlt`);
    // Nie aus einer Logo-Sammlung: die Quelle ist der Anbieter selbst.
    assert.doesNotMatch(`${logo.quelle} ${logo.seite}`, /wikimedia|wikipedia|simpleicons|simple-icons|seeklogo|worldvectorlogo|brandfetch|logowik|logotyp|freepng|iconfinder/i, `${a}: Quelle ist eine Logo-Sammlung`);
    // Ein App-Symbol aus Apples Bildserver gehört zu einem App-Store-Eintrag —
    // dem, dessen Herausgeber der Anbieter ist (Kommentar in lib/anbieterLogos.ts).
    if (/mzstatic\.com/.test(logo.quelle)) {
      assert.match(logo.quelle, /^https:\/\/is\d-ssl\.mzstatic\.com\/image\/thumb\/.+\/180x180bb\.png$/, `${a}: App-Symbol in der Fassung 180×180 von Apples Bildserver`);
      assert.match(logo.seite, /^https:\/\/apps\.apple\.com\/[a-z]{2}\/app\/[^/]+\/id\d+$/, `${a}: die Seite ist der App-Store-Eintrag`);
      assert.equal(logo.art, "flaeche", `${a}: ein App-Symbol bringt seine Fläche mit`);
    }
    // Der feine Rand für weisse Flächen gilt nur für App-Symbole; die weisse
    // Kachel hat ihren Rand schon.
    if (logo.weiss) assert.equal(logo.art, "flaeche", `${a}: weiss nur bei art "flaeche"`);
    assert.equal(logoFuer(a), logo);
  }
});

test("die Logos führen nichts aus und laden nichts nach", () => {
  for (const name of readdirSync(ORDNER).filter((n) => n.endsWith(".svg"))) {
    const svg = readFileSync(new URL(name, ORDNER), "utf8");
    assert.match(svg, /^(<\?xml[^>]*>\s*)?<svg[\s>]/, `${name}: kein SVG`);
    // Verweise innerhalb der Datei (url(#a), href="#b") sind erlaubt, nach aussen nichts.
    assert.doesNotMatch(svg, /<script|<foreignObject|\son[a-z]+\s*=|(xlink:)?href\s*=\s*["'](?!#)|url\(\s*["']?(?!#)/i, `${name}: Skript, Ereignis oder Verweis nach aussen`);
  }
});

test("in public/anbieter liegt nur, was die Seite zeigt", () => {
  const erwartet = Object.values(ANBIETER_LOGOS).map((l) => l.datei).sort();
  assert.equal(new Set(erwartet).size, erwartet.length, "eine Datei steht doppelt");
  assert.deepEqual(readdirSync(ORDNER).sort(), erwartet);
  assert.deepEqual(Object.keys(FINGERABDRUCK).sort(), erwartet, "Fingerabdruck ohne Datei oder Datei ohne Fingerabdruck");
});

test("die Seite zeigt die Logos in allen drei Listen, als Schmuck, und nennt die Inhaber", () => {
  const seite = lies("app/verbindungen/page.tsx");
  const verbunden = seite.slice(seite.indexOf("const verbundeneZeile ="), seite.indexOf("const offeneZeile ="));
  assert.match(verbunden, /<summary className=\{zeilenKopf\}>\s*<Chevron mitte \/>\s*<AnbieterLogo anbieter=\{p\.id\} name=\{p\.name\} \/>/);
  const offen = seite.slice(seite.indexOf("const offeneZeile ="), seite.indexOf("const aktion ="));
  assert.match(offen, /<AnbieterLogo anbieter=\{p\.id\} name=\{p\.name\} \/>/);
  const bald = seite.slice(seite.indexOf("BALD VERFUEGBAR"), seite.indexOf("Betriebsdiagnose"));
  assert.match(bald, /<AnbieterLogo anbieter=\{p\.id\} name=\{p\.name\} klein \/>/);
  assert.match(seite, /\{vermerk && <p [^>]*>\{vermerk\}<\/p>\}/, "der Markenvermerk steht nicht mehr auf der Seite");
  // Eine Quelle ohne Verbindung, deren Daten noch zaehlen, steht mit derselben
  // Kachel in «Verbunden»: seit dem 06.12.2026 ist die Liste zugleich die
  // Reihenfolge der Quellen, den eigenen Abschnitt dafuer gibt es nicht mehr.
  const nurDaten = seite.slice(seite.indexOf("const nurDatenZeile ="), seite.indexOf("const offeneZeile ="));
  assert.match(nurDaten, /<AnbieterLogo anbieter=\{anbieter \?\? quelle\} name=\{name\} \/>/);
  assert.ok(!existsSync(new URL("../components/SourcePriorityPanel.tsx", import.meta.url)), "der Abschnitt «Welche Quelle gilt» ist wieder da");

  // Ohne Kommentare: die Komponente erklaert dort, warum sie <img> nimmt.
  const kachel = lies("components/AnbieterLogo.tsx").replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  const bilder = [...kachel.matchAll(/<img\s[\s\S]*?\/>/g)].map((m) => m[0]);
  assert.equal(bilder.length, 2, "die Kachel hat zwei Bild-Faelle (auf der Kachel, mit eigener Flaeche)");
  for (const b of bilder) assert.match(b, /\salt=""/, "das Logo ist Schmuck — der Name steht daneben");
  assert.doesNotMatch(kachel, /loading="lazy"/, "lazy laedt die Logos oben auf der Seite zu spaet");
  // Die Kachel ist in beiden Themen weiss: die Logos sind für helle Flächen gemacht.
  assert.match(kachel, /bg-white/);
  assert.doesNotMatch(kachel, /dark:bg-/, "eine dunkle Kachel setzte dunkle Logos auf dunklen Grund");
  // Ohne Logo: der Anfangsbuchstabe in den Farben des Themas, kein Bild, keine
  // leere Kachel (die sah aus wie ein Bild, das nicht lädt).
  const ohne = kachel.slice(kachel.indexOf("if (!logo)"), kachel.indexOf('if (logo.art === "flaeche")'));
  assert.match(ohne, /\{anfangsbuchstabe\(name\)\}/);
  assert.match(ohne, /bg-background-alt/);
  assert.doesNotMatch(ohne, /<img|bg-white|border-dashed/);
});

test("der Platzhalter ohne Logo ist der erste Buchstabe des Namens", () => {
  assert.equal(anfangsbuchstabe("Garmin Connect"), "G");
  assert.equal(anfangsbuchstabe("Intervals.icu"), "I");
  assert.equal(anfangsbuchstabe("ŌURA"), "Ō");
  assert.equal(anfangsbuchstabe("myWhoosh"), "M");
  assert.equal(anfangsbuchstabe("  365 Tage"), "3");
  assert.equal(anfangsbuchstabe(""), "·");
  // Jeder Anbieter ohne Logo bekommt einen echten Buchstaben, keinen Punkt.
  const seite = lies("app/verbindungen/page.tsx");
  const namen = [...seite.matchAll(/^ {4}id: "([a-z_]+)",\n {4}name: "([^"]+)"/gm)].map((m) => [m[1], m[2]]);
  assert.ok(namen.length >= 12, `nur ${namen.length} Namen gelesen`);
  for (const [id, name] of namen) if (!ANBIETER_LOGOS[id]) assert.match(anfangsbuchstabe(name), /^\p{Lu}$/u, `${id}: ${name}`);
});

test("der Markenvermerk nennt Google, sobald ein Google-Logo steht — sonst nur den allgemeinen Satz", () => {
  assert.equal(markenVermerk([]), null);
  assert.equal(markenVermerk(["microsoft_calendar"]), "Namen und Logos der Anbieter sind Marken ihrer Inhaber.");
  assert.equal(
    markenVermerk(["google_health", "microsoft_calendar"]),
    "Namen und Logos der Anbieter sind Marken ihrer Inhaber. Google Health ist eine Marke von Google LLC.",
  );
  assert.equal(
    markenVermerk(["google_health", "google_calendar", "health_connect"]),
    "Namen und Logos der Anbieter sind Marken ihrer Inhaber. Google Health, Google Kalender und Health Connect sind Marken von Google LLC.",
  );
  // Kein Logo, kein Vermerk für diesen Anbieter.
  assert.equal(markenVermerk(["ganz_neu"]), null);
  // Alle Anbieter zusammen: ein Satz für alle, dazu Googles Marken mit Namen.
  assert.equal(
    markenVermerk(Object.keys(ANBIETER_LOGOS)),
    "Namen und Logos der Anbieter sind Marken ihrer Inhaber. Google Health, Health Connect und Google Kalender sind Marken von Google LLC.",
  );
});
