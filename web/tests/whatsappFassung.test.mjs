// Was an WhatsApp geht — die reinen Bausteine (26.09.2026).
//
// lib/whatsappFassung.ts zerlegt eine Coach-Nachricht in Text, Antwort-Knoepfe,
// Skala und Morgen-Karte; lib/whatsappVorlage.ts baut den Anriss fuer die
// Vorlage nach 24 h Stille; lib/whatsappFenster.ts entscheidet, ob das Fenster
// offen ist. Kein Netz, keine Datenbank.
import { test } from "node:test";
import assert from "node:assert/strict";

const F = await import("../lib/whatsappFassung.ts");
const V = await import("../lib/whatsappVorlage.ts");
const { fensterOffen, FENSTER_MS, FENSTER_RESERVE_MS } = await import("../lib/whatsappFenster.ts");

const APP = "https://sniixx.com";
const ID = "0f8e2a4c-1b3d-4e5f-8a9b-0c1d2e3f4a5b";

test("Antworten: bis drei kurze werden Knoepfe, bis zehn Listenzeilen, sonst eine Zeile zum Abtippen", () => {
  const knoepfe = F.whatsappFassung("Heute locker?\n[[antworten: Ja | Nein | Weiss nicht]]", APP);
  assert.deepEqual(knoepfe.antworten, { art: "knoepfe", optionen: ["Ja", "Nein", "Weiss nicht"] });
  assert.deepEqual(knoepfe.stuecke, ["Heute locker?"], "die Antworten stehen NICHT zusaetzlich im Text");

  // Vier Optionen passen nicht in drei Knoepfe — aber in eine Liste.
  const liste = F.whatsappFassung("Sportart?\n[[antworten: Laufsport | Rad | Triathlon | Hyrox]]", APP);
  assert.equal(liste.antworten?.art, "liste");

  // 21 Zeichen sprengen einen Knopf (20), passen aber in eine Listenzeile (24).
  const lang = F.whatsappFassung("?\n[[antworten: Ja, an einem anderen T | Nein]]", APP);
  assert.equal(lang.antworten?.art, "liste");

  // Laenger als 24: bleibt Text — ein abgeschnittener Titel kaeme abgeschnitten als Antwort zurueck.
  const zuLang = F.whatsappFassung("?\n[[antworten: Ja, aber erst naechste Woche bitte | Nein]]", APP);
  assert.equal(zuLang.antworten, null);
  assert.deepEqual(zuLang.stuecke, ["?\n\nJa, aber erst naechste Woche bitte · Nein"]);
});

test("Skala und Morgen-Karte sind eigene Nachrichten — ihre Frage steht nicht doppelt im Text", () => {
  const f = F.whatsappFassung(`Stark gelaufen.\n[[rpe: ${ID}]]\n[[morgencheck: 2026-09-26]]\n[[link: Plan öffnen | /plan]]`, APP);
  assert.equal(f.rpe, ID);
  assert.equal(f.morgenDatum, "2026-09-26");
  assert.deepEqual(f.stuecke, ["Stark gelaufen.\n\nPlan öffnen: https://sniixx.com/plan"]);
  assert.ok(!/1 bis 10|Kurz in Zahlen/.test(f.stuecke.join("")), "die Fragen stehen nicht noch einmal im Text");
});

test("die Skala: genau zehn Zeilen mit der Kennung, die auch Telegram liest", () => {
  const zeilen = F.rpeZeilen(ID);
  assert.equal(zeilen.length, 10);
  assert.deepEqual(zeilen[0], { id: `r:${ID}:1`, titel: "1", beschreibung: zeilen[0].beschreibung });
  assert.equal(zeilen[9].id, `r:${ID}:10`);
  for (const z of zeilen) assert.ok(z.beschreibung && z.beschreibung.length <= 72, z.beschreibung);
  assert.deepEqual(F.leseWhatsAppTipp(`r:${ID}:7`), { daten: { art: "rpe", activityId: ID, wert: 7 }, gesendetSek: null });
});

test("die Morgen-Karte: der Fortschritt steht in der Kennung, die Enden der Skala als Beschreibung", () => {
  const s1 = F.morgenSchritt("2026-09-26", []);
  assert.match(s1.text, /\(1\/4\).*Müdigkeit/s);
  assert.deepEqual(
    s1.zeilen.map((z) => z.id),
    ["m:2026-09-26:1", "m:2026-09-26:2", "m:2026-09-26:3", "m:2026-09-26:4", "m:2026-09-26:5"],
  );
  assert.equal(s1.zeilen[0].beschreibung, "ausgeruht");
  assert.equal(s1.zeilen[4].beschreibung, "erschöpft");
  assert.equal(s1.zeilen[2].beschreibung, undefined);
  const s3 = F.morgenSchritt("2026-09-26", [2, 3]);
  assert.equal(s3.zeilen[0].id, "m:2026-09-26:231");
  assert.deepEqual(F.leseWhatsAppTipp("m:2026-09-26:231"), { daten: { art: "morgen", datum: "2026-09-26", werte: [2, 3, 1] }, gesendetSek: null });
});

test("Antwort-Kennung: mit Sendezeit — ohne sie stammt sie nicht von uns", () => {
  const knoepfe = F.antwortKnoepfe({ art: "knoepfe", optionen: ["Ja", "Nein"] }, 1790000000);
  assert.deepEqual(knoepfe, [
    { id: "a:0~1790000000", titel: "Ja" },
    { id: "a:1~1790000000", titel: "Nein" },
  ]);
  assert.deepEqual(F.leseWhatsAppTipp("a:1~1790000000"), { daten: { art: "antwort", nummer: 1 }, gesendetSek: 1790000000 });
  assert.equal(F.leseWhatsAppTipp("a:1"), null);
  assert.equal(F.leseWhatsAppTipp("irgendwas"), null);
  assert.equal(F.leseWhatsAppTipp(undefined), null);
});

test("ein langer Text wird geteilt, die Knoepfe haengen am letzten Stueck", () => {
  const absatz = "Viel zu erzählen über den Plan. ".repeat(80);
  const f = F.whatsappFassung(`${absatz}\n\n${absatz}\n\n${absatz}\n[[antworten: Ja | Nein]]`, APP);
  assert.ok(f.stuecke.length >= 2, `${f.stuecke.length} Stuecke`);
  for (const s of f.stuecke) assert.ok(s.length <= F.WHATSAPP_ROH_MAX, `${s.length} Zeichen`);
  assert.equal(f.antworten?.art, "knoepfe");
});

test("Anriss fuer die Vorlage: eine Zeile, ohne Marker und Format, ganze Saetze wenn moeglich", () => {
  assert.equal(V.anriss("Kurz."), "Kurz.");
  // Ganze Saetze, solange sie in 110 Zeichen passen und mindestens 40 ergeben.
  const zwei = "Gut geschlafen, die HRV liegt im Normalbereich. Heute passt der lockere Dauerlauf über 45 Minuten, ruhig im Grundlagenbereich.";
  assert.equal(V.anriss(zwei), "Gut geschlafen, die HRV liegt im Normalbereich.");
  // Kein Umbruch, keine Auszeichnung, kein Marker — Metas Regeln fuer einen Parameter.
  const roh = "**Guten Morgen!**\n\nDeine Nacht: 7.8 h, HRV __stabil__.\n\tHeute 8.4 km locker, danach Mobilisation, und am Abend nichts mehr, bitte wirklich nichts.\n[[antworten: Passt | Zu viel]]";
  const a = V.anriss(roh);
  assert.ok(!/[\n\t]| {5}/.test(a), JSON.stringify(a));
  assert.ok(!/\*\*|__|\[\[/.test(a), a);
  assert.ok(a.length <= V.ANRISS_MAX, `${a.length}`);
  // "8.4 km" ist kein Satzende.
  assert.ok(!a.endsWith("8."), a);
  // Ein EINZELNER Umbruch oder Tabulator — den faengt die Regel fuer
  // mehrfachen Leerraum nicht ab (die Gegenprobe blieb ohne diese Zeilen gruen).
  assert.equal(V.anriss("Erste Zeile\nzweite Zeile"), "Erste Zeile zweite Zeile");
  assert.equal(V.anriss("Links\trechts"), "Links rechts");
  // Ein zu kurzer erster Satz ("Hey!") reicht nicht; dann an einer Wortgrenze mit Auslassungszeichen.
  const hey = `Hey! ${"Heute steht ein langer Lauf an und danach gibt es viel zu essen ".repeat(3)}`;
  const b = V.anriss(hey);
  assert.ok(b.endsWith("…") && b.length <= V.ANRISS_MAX, b);
  assert.ok(!/\s…$/.test(b), "kein Leerzeichen vor dem Auslassungszeichen");
  // Nichts Lesbares: leer — dann nimmt der Versand die kurze Vorlage.
  assert.equal(V.anriss("[[antworten: Ja | Nein]]"), "");
  assert.equal(V.anriss("[[quelle: Garmin Forerunner 965]]"), "");
});

test("Anriss mit Messwerten einer Garmin-Uhr nennt sie, auch gekuerzt und mit zwei Geraeten", () => {
  assert.equal(V.anriss("8.4 km in 45 Minuten, Puls 141.\n\n[[quelle: Garmin Forerunner 965]]"), "8.4 km in 45 Minuten, Puls 141. (Daten von Garmin Forerunner 965)");
  const lang = "Gut geschlafen, die HRV liegt im Normalbereich. Heute passt der lockere Dauerlauf über 45 Minuten, ruhig im Grundlagenbereich.";
  const a = V.anriss(`${lang}\n\n[[quelle: Garmin Forerunner 965]]`);
  assert.equal(a, "Gut geschlafen, die HRV liegt im Normalbereich. (Daten von Garmin Forerunner 965)");
  const b = V.anriss(`${lang}\n\n[[quelle: Garmin Forerunner 965 und Garmin Edge 1040]]`);
  assert.match(b, /\(Daten von Garmin-Geräten\)$/);
  for (const x of [a, b]) assert.ok(x.length <= V.ANRISS_MAX, `${x.length}`);
});

test("die Vorlagen: Parameter weder am Anfang noch am Ende, der Knopf heisst wie im Eingang erwartet", () => {
  const [lang, kurz] = V.VORLAGEN;
  assert.equal(lang.name, V.VORLAGE_LANG);
  assert.equal(kurz.name, V.VORLAGE_KURZ);
  for (const v of V.VORLAGEN) {
    assert.equal(v.language, "de");
    assert.equal(v.category, "UTILITY");
    const body = v.components.find((c) => c.type === "BODY").text;
    assert.ok(!/^\{\{|\}\}$/.test(body.trim()), `Parameter am Rand: ${body}`);
    assert.ok(body.length <= 1024);
    const knopf = v.components.find((c) => c.type === "BUTTONS").buttons[0];
    assert.deepEqual(knopf, { type: "QUICK_REPLY", text: V.KNOPF_GANZE_NACHRICHT });
  }
  // Genau ein Parameter in der langen, mit Beispiel; keiner in der kurzen.
  const bodyLang = lang.components.find((c) => c.type === "BODY");
  assert.equal((bodyLang.text.match(/\{\{\d\}\}/g) ?? []).length, 1);
  assert.equal(bodyLang.example.body_text[0].length, 1);
  assert.equal((kurz.components.find((c) => c.type === "BODY").text.match(/\{\{/g) ?? []).length, 0);
  // Die Kennung im Knopf: nur was wir selbst erzeugen, kommt durch.
  assert.equal(V.idAusPayload(V.payloadFuer("AbC_12-xyz")), "AbC_12-xyz");
  assert.equal(V.idAusPayload("n:../../etc"), null);
  assert.equal(V.idAusPayload("Ganze Nachricht"), null);
  assert.equal(V.idAusPayload(undefined), null);
});

test("das 24-Stunden-Fenster: mit zehn Minuten Reserve, ohne Eingang zu", () => {
  const jetzt = new Date("2026-09-26T12:00:00Z");
  const vor = (ms) => new Date(jetzt.getTime() - ms).toISOString();
  assert.equal(fensterOffen(null, jetzt), false);
  assert.equal(fensterOffen("kaputt", jetzt), false);
  assert.equal(fensterOffen(vor(60 * 60 * 1000), jetzt), true);
  assert.equal(fensterOffen(vor(FENSTER_MS - FENSTER_RESERVE_MS - 1000), jetzt), true);
  assert.equal(fensterOffen(vor(FENSTER_MS - FENSTER_RESERVE_MS + 1000), jetzt), false, "in den letzten zehn Minuten schon zu");
  assert.equal(fensterOffen(vor(25 * 60 * 60 * 1000), jetzt), false);
  // Eine Zeit knapp in der Zukunft (Uhrenabweichung) zaehlt als eben.
  assert.equal(fensterOffen(new Date(jetzt.getTime() + 5000).toISOString(), jetzt), true);
});
