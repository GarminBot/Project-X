// Die oeffentliche Datenschutzerklaerung (/datenschutz, content/datenschutz.md).
//
// Apple verlangt fuer TestFlight-Tests mit Fremden und fuer den App Store eine
// erreichbare Datenschutz-Adresse; bei einer HealthKit-App prueft die Review
// ausserdem, ob dort steht, dass Health-Daten weder fuer Werbung noch zum
// Verkauf verwendet werden. Dieser Test haelt fest, dass die Seite OHNE Konto
// erreichbar bleibt, ihre Nachbarn geschuetzt bleiben, und dass die Saetze,
// an denen die Review haengt, nicht still aus der Datei verschwinden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { istOeffentlich } from "../lib/oeffentlichePfade.ts";
import { inhaltsSeite, trenneKopf } from "../lib/landingDoc.ts";

const ROH = readFileSync(new URL("../content/datenschutz.md", import.meta.url), "utf8");

test("/datenschutz ist oeffentlich, seine Nachbarn nicht", () => {
  assert.equal(istOeffentlich("/datenschutz"), true);
  assert.equal(istOeffentlich("/datenschutz/"), true, "der Proxy laeuft VOR Nexts Trailing-Slash-Umleitung");
  for (const nachbar of ["/datenschutzerklaerung", "/datenschutz-intern", "/datenschutzx", "/daten"]) {
    assert.equal(istOeffentlich(nachbar), false, `${nachbar} muss geschuetzt bleiben`);
  }
});

test("die Datei hat einen Kopf mit Titel und den Text, den die App-Review lesen will", () => {
  const { kopf, text } = trenneKopf(ROH);
  assert.equal(kopf.titel, "Datenschutz");
  assert.ok(kopf.untertitel.length > 20);
  assert.ok(kopf.beschreibung.length > 20, "Beschreibung fuer Reiter und Vorschau");
  // Die Saetze, an denen Apples HealthKit-Regel 5.1.3 haengt.
  assert.match(text, /nicht für Werbung verwendet, nicht verkauft/);
  assert.match(text, /Apple Health/);
  assert.match(text, /keine Gesundheitsdaten/);
  // Was der Athlet selbst tun kann — die Rechte muessen konkret sein, nicht nur genannt.
  assert.match(text, /## Deine Rechte/);
  assert.match(text, /Löschung/);
  assert.match(text, /Export/i);
  // Speicherort und Modelle stehen drin — die zwei Fragen, die zuerst kommen.
  assert.match(text, /Zürich/);
  assert.match(text, /OpenRouter/);
  assert.match(text, /data_collection: deny/);
  // Zyklusdaten: eigene Einwilligung, Widerruf loescht.
  assert.match(text, /eigene, zusätzliche Einwilligung/);
});

test("inhaltsSeite liefert dieselbe Datei wie der direkte Lesezugriff — und landing bleibt landing", () => {
  const ds = inhaltsSeite("datenschutz");
  assert.equal(ds.kopf.titel, "Datenschutz");
  assert.equal(ds.text, trenneKopf(ROH).text);
  const landing = inhaltsSeite("landing");
  assert.notEqual(landing.kopf.titel, "Datenschutz");
  assert.ok(landing.text.length > 100);
});

test("die Adresse des Verantwortlichen steht drin — kein Platzhalter mehr", () => {
  // Bis zum 07.09.2026 hielt ein Test den Platzhalter fest, damit die Luecke
  // nicht zu uebersehen war. Seit der Eintragung gilt das Gegenteil: ein
  // eckiger Platzhalter darf hier nie wieder auftauchen.
  assert.doesNotMatch(ROH, /\[(Vorname Nachname|Strasse Nr\.|PLZ Ort|E-Mail)\]/);
  assert.match(ROH, /## Wer verantwortlich ist\n\nSniixx wird betrieben von:\n\n\*\*[^*\[]+\*\*/);
});

test("der Verantwortliche traegt Firma und Rechtsform, und der Zahlungsdienstleister ist benannt (Bezahlschranke, 08.09.2026)", () => {
  // Stripe prueft fuer die TWINT-Freischaltung, dass Anbieter, Rechtsform und
  // Adresse OHNE Konto lesbar sind — und der Athlet soll wissen, was NICHT bei
  // uns liegt: Karten- und TWINT-Daten sieht nur Stripe.
  for (const s of ["Sniixx Intelligence", "Einzelfirma", "Fynn Zumstein", "Haltenstrasse 10", "5444 Künten"]) {
    assert.ok(ROH.includes(s), `Datenschutz ohne "${s}"`);
  }
  assert.ok(ROH.includes("**Zahlung.**"), "Absatz Zahlung fehlt");
  assert.match(ROH, /Stripe Payments Europe/);
  assert.match(ROH, /sieht und speichert sie nie/);
});

test("Übungsvideos (23.09.2026): der Abschnitt steht drin, und der Link aus der Karte trifft ihn", async () => {
  const { anker } = await import("../lib/markdownLeicht.ts");
  const { text } = trenneKopf(ROH);
  assert.match(text, /## Übungsvideos/);
  assert.match(text, /YouTube/);
  assert.match(text, /youtube-nocookie\.com/, "der erweiterte Datenschutzmodus muss benannt sein");
  assert.match(text, /nichts\*\* von YouTube/, "dass vor dem Tippen nichts laedt, ist die Zusage");
  assert.match(text, /nur dieser Browser/, "die gemerkte Einwilligung liegt nicht im Konto");
  // Seit dem 24.09.2026 speichern wir Urteile im Konto und zeigen Gewaehltes allen.
  assert.match(text, /speichern wir in deinem Konto, welche Übungsvideos du abgespielt, als unpassend markiert oder gewählt hast/);
  assert.match(text, /\*\*nie deinen Namen\*\*/, "andere sehen nie, wer gewaehlt hat");
  assert.match(text, /bleibt für die anderen so, wie es ist, ohne Bezug zu dir/, "was beim Loeschen mit Wahl und Sperre passiert");
  assert.match(text, /nur das Video, nicht wer es gewählt oder gesperrt hat/, "uebung_videos hat keinen Personenbezug");
  assert.match(text, /„Ansehen" oder „Übernehmen"/, "auch die Videowahl laedt von YouTube — 'erst nach Video laden' allein stimmte nicht");
  // Seit dem 23.11.2026 auch im Chat (find_exercise_video): dieselbe Zusage, die
  // Suche ueber den Server, und was Telegram und WhatsApp mit dem Link tun.
  assert.match(text, /\*\*Videos im Chat\.\*\*/);
  assert.match(text, /an Google geht nur der Suchbegriff \(der Name der Übung\), nicht deine Nachricht und nicht deine IP-Adresse/);
  assert.match(text, /Telegram zeigt dazu eine Vorschau mit Titel und Bild, die Telegram selbst bei YouTube abholt; WhatsApp zeigt keine/);
  // Die Karte im Chat zeigt denselben Hinweis wie der Plan — samt Link hierher.
  const chatKarte = readFileSync(new URL("../components/coach/ChatVideo.tsx", import.meta.url), "utf8");
  assert.match(chatKarte, /<VideoFlaeche /, "die Chat-Karte nutzt den Hinweis vom Plan, nicht einen eigenen ohne Link");
  // Der Hinweis unter einem Video verlinkt auf die Sprungmarke — sie muss aus
  // der Ueberschrift entstehen, sonst landet der Athlet oben auf der Seite.
  const karte = readFileSync(new URL("../components/plan/UebungVideo.tsx", import.meta.url), "utf8");
  const ziel = karte.match(/href="\/datenschutz#([a-z-]+)"/)?.[1];
  assert.ok(ziel, "die Video-Karte verlinkt die Datenschutzseite mit Sprungmarke");
  assert.equal(anker("Übungsvideos"), ziel);
  const marken = [...text.matchAll(/^## (.+)$/gm)].map((m) => anker(m[1]));
  assert.ok(marken.includes(ziel), `keine Ueberschrift ergibt #${ziel}`);
});

test("Google (24.09.2026): der Limited-Use-Satz steht im Wortlaut, als Link, und die Zusagen dazu", async () => {
  // Ohne diesen Satz verifiziert Google weder den Kalender (calendar.readonly,
  // sensibel) noch Google Health (eingeschraenkt). Geprueft wird die
  // GERENDERTE Form: der Satz muss als Absatz mit echtem Link ankommen, nicht
  // nur in der Datei stehen.
  const { parseMarkdown, nurText } = await import("../lib/markdownLeicht.ts");
  const { text } = trenneKopf(ROH);
  const bloecke = parseMarkdown(text);
  const RICHTLINIE = "https://developers.google.com/terms/api-services-user-data-policy";
  const absatz = bloecke.find((b) => b.art === "p" && b.inhalt.some((i) => i.art === "link" && i.ziel === RICHTLINIE));
  assert.ok(absatz, "kein Absatz mit dem Link auf die Google API Services User Data Policy");
  assert.equal(
    nurText(absatz.inhalt),
    "Sniixx's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
  );

  // Der Abschnitt nennt, was Google in der Pruefung liest: welche Daten,
  // dass sie an ein Sprachmodell gehen, und was damit NICHT geschieht.
  const abschnitt = text.split(/^## /m).find((s) => s.startsWith("Daten aus Google-Diensten"));
  assert.ok(abschnitt, "Abschnitt „Daten aus Google-Diensten“ fehlt");
  for (const s of ["Anmeldung mit Google", "Google Kalender", "Google Health", "Sprachmodelle", "nicht für Werbung", "KI-Modelle zu entwickeln oder zu trainieren"]) {
    assert.ok(abschnitt.includes(s), `Google-Abschnitt ohne „${s}“`);
  }
  assert.match(text.split(/^## /m).find((s) => s.startsWith("Woher die Daten kommen")) ?? "", /Google Health/);
});

test("die Rechtstexte kommen ohne einzelne Sternchen aus — der Leser kennt keine Kursivschrift", () => {
  // Bis zum 24.09.2026 stand auf allen drei Seiten sichtbar „*Stand: …*“:
  // lib/markdownLeicht.ts kennt **fett**, aber kein *kursiv*, und laesst ein
  // einzelnes Sternchen absichtlich als Text stehen.
  const EINZELN = /(?<![*\w])\*(?!\*)(?!\s)[^*\n]+?(?<!\s)\*(?!\*)/;
  for (const datei of ["datenschutz.md", "agb.md", "impressum.md"]) {
    const zeilen = readFileSync(new URL(`../content/${datei}`, import.meta.url), "utf8").split("\n");
    const funde = zeilen.filter((z) => !/^\s*\* /.test(z) && EINZELN.test(z));
    assert.deepEqual(funde, [], `${datei}: Sternchen, die auf der Seite sichtbar blieben`);
  }
});
