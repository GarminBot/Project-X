// Instagram-Beitraege auf sniixx.com — die reinen Regeln (lib/instagram.ts).
// Den Ablauf gegen die Datenbank prueft tests/instagramFluss.test.mjs, die
// Adapter fuer Meta und GitHub tests/marketingPlattformen.test.mjs, und dass
// die Website annimmt, was die App schreibt, site/tests/instagram.test.mjs.
//
// Entscheid des Inhabers (20.10.2026): EIN Knopf — „Zeigen“ heisst, die
// Person ist einverstanden; Platz B (bei den Bewertungen); nur Markierungen
// im Bild; sichtbar ab drei.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  ANFRAGE_SATZ,
  artAus,
  auszug,
  INSTAGRAM_MINDESTENS,
  istNutzername,
  istVerschwunden,
  LINK_MUSTER,
  meldeKnoepfe,
  meldeText,
  monatAus,
  normalisiereLink,
  TELEGRAM_BILDTEXT_MAX,
  VERMISST_MINDESTENS_MS,
  WEBSITE_HOECHSTENS,
  websiteDatei,
  websiteStand,
} from "../lib/instagram.ts";
import { leseTastenDaten } from "../lib/telegramTasten.ts";

test("die Art kommt aus Metas media_type — alles andere ist kein Beitrag fuer die Website", () => {
  assert.equal(artAus("IMAGE"), "bild");
  assert.equal(artAus("VIDEO"), "video");
  assert.equal(artAus("CAROUSEL_ALBUM"), "album");
  assert.equal(artAus("STORY"), null);
  assert.equal(artAus(undefined), null);
});

test("ein Instagram-Name: Buchstaben, Ziffern, Punkt, Unterstrich, hoechstens 30", () => {
  for (const ja of ["lea.laeuft", "run_club_zh", "A1", "x".repeat(30)]) assert.equal(istNutzername(ja), true, ja);
  for (const nein of ["", "lea läuft", "x".repeat(31), "<script>", "lea/../", null, 42]) assert.equal(istNutzername(nein), false, String(nein));
});

test("ein Link auf einen Beitrag — in genau einer Form, alles andere wird nichts", () => {
  assert.equal(normalisiereLink("https://www.instagram.com/p/C1a2B3c4D5e/"), "https://www.instagram.com/p/C1a2B3c4D5e/");
  assert.equal(normalisiereLink("https://instagram.com/reel/DAbc_12-xyz?igsh=abc#x"), "https://www.instagram.com/reel/DAbc_12-xyz/");
  assert.equal(normalisiereLink("https://www.instagram.com/tv/ABCDE"), "https://www.instagram.com/tv/ABCDE/");
  for (const nein of ["http://www.instagram.com/p/C1a2B3c4D5e/", "https://www.instagram.com/lea.laeuft/", "https://instagram.com.boese.ch/p/C1a2B3c4D5e/", "javascript:alert(1)", "https://www.instagram.com/p/C1/", "", null]) {
    assert.equal(normalisiereLink(nein), null, String(nein));
  }
  // Was normalisiereLink baut, nimmt die Website (dasselbe Muster dort).
  assert.match(normalisiereLink("https://instagram.com/p/C1a2B3c4D5e"), LINK_MUSTER);
});

test("der Monat ist der in Zuerich — ein Beitrag vom 1. November um 00:30 ist ein November-Beitrag", () => {
  // 31.10. 23:30 UTC = 01.11. 00:30 in Zuerich. Mit toISOString().slice(0, 7) waere es Oktober.
  assert.equal(monatAus(new Date("2026-10-31T23:30:00Z")), "2026-11");
  assert.equal(new Date("2026-10-31T23:30:00Z").toISOString().slice(0, 7), "2026-10", "die naheliegende Rechnung gaebe hier etwas anderes");
  assert.equal(monatAus(new Date("2026-10-20T12:00:00Z")), "2026-10");
});

const zeile = (extra = {}) => ({
  id: randomUUID(),
  status: "frei",
  nutzer: "lea.laeuft",
  permalink: "https://www.instagram.com/p/C1a2B3c4D5e/",
  art: "bild",
  veroeffentlichtAm: new Date("2026-10-19T08:00:00Z"),
  gefundenAm: new Date("2026-10-19T09:00:00Z"),
  website: { bild: "x", breite: 960, hoehe: 1200, commit: "abc" },
  beschriftung: "Erster Longrun nach Plan, 18 km",
  ...extra,
});

test("auf die Website kommt nur, was frei ist UND dessen Bild im Repo liegt — ohne Beschreibung, die neusten zuerst", () => {
  const neu = zeile({ veroeffentlichtAm: new Date("2026-10-20T08:00:00Z"), nutzer: "neu_er" });
  const alt = zeile({ veroeffentlichtAm: new Date("2026-09-01T08:00:00Z"), nutzer: "alt_er" });
  const stand = websiteStand(
    [
      alt,
      zeile({ status: "gemeldet", nutzer: "gemeldet" }),
      zeile({ status: "nicht", nutzer: null }),
      zeile({ status: "entfernt", nutzer: null }),
      zeile({ website: null, nutzer: "ohne_bild" }),
      zeile({ permalink: "https://www.instagram.com/lea/", nutzer: "profil_statt_beitrag" }),
      zeile({ art: "story", nutzer: "keine_art" }),
      neu,
    ],
    "sniixx",
  );
  assert.deepEqual(
    stand.beitraege.map((b) => b.nutzer),
    ["neu_er", "alt_er"],
  );
  assert.equal(stand.konto, "sniixx");
  const b = stand.beitraege[0];
  assert.deepEqual(Object.keys(b).sort(), ["art", "breite", "hoehe", "id", "link", "monat", "nutzer"], "keine Beschreibung, keine Kennung von Instagram, kein Commit");
  assert.equal(b.id, neu.id);
  assert.equal(b.monat, "2026-10");
  assert.doesNotMatch(websiteDatei(stand), /Longrun/, "die Beschreibung steht nie in der Datei der Website");
});

test("hoechstens WEBSITE_HOECHSTENS in der Datei, und ein ungueltiger Kontoname wird null", () => {
  const viele = Array.from({ length: WEBSITE_HOECHSTENS + 5 }, (_, i) => zeile({ veroeffentlichtAm: new Date(Date.UTC(2026, 9, 1, i)) }));
  const stand = websiteStand(viele, "kein name!");
  assert.equal(stand.beitraege.length, WEBSITE_HOECHSTENS);
  assert.equal(stand.konto, null);
  assert.equal(INSTAGRAM_MINDESTENS, 3);
});

test("weg ist ein Beitrag erst, wenn ihn auch eine zweite Suche mindestens 50 Minuten spaeter nicht findet", () => {
  const jetzt = new Date("2026-10-20T18:00:00Z");
  assert.equal(istVerschwunden({ vermisstSeit: null }, jetzt), false, "nie vermisst");
  assert.equal(istVerschwunden({ vermisstSeit: new Date(jetzt.getTime() - VERMISST_MINDESTENS_MS + 60_000) }, jetzt), false, "vor 49 Minuten zum ersten Mal vermisst");
  assert.equal(istVerschwunden({ vermisstSeit: new Date(jetzt.getTime() - VERMISST_MINDESTENS_MS) }, jetzt), true);
});

test("die Meldung sagt, was „Zeigen“ heisst — und gibt den Satz fuer die Direktnachricht mit", () => {
  const b = { nutzer: "lea.laeuft", beschriftung: "Erster Longrun nach Plan", veroeffentlichtAm: new Date("2026-10-19T08:00:00Z"), art: "video" };
  const t = meldeText(b);
  assert.match(t, /^Instagram · @lea\.laeuft hat Sniixx markiert/);
  assert.match(t, /«Zeigen» heisst: @lea\.laeuft ist einverstanden\. Markieren allein reicht nicht/);
  assert.ok(t.includes(`«${ANFRAGE_SATZ}»`), "der Satz zum Kopieren fehlt");
  assert.match(t, /«Erster Longrun nach Plan»/);
  assert.match(t, /Beitrag vom 19\. Oktober 2026 · Video/);
  assert.doesNotMatch(t, /ß/, "Schweizer Schreibweise");
  // Nach dem Entscheid kurz, ohne die Anleitung.
  const frei = meldeText(b, { art: "frei", ergebnis: "auf der Website (3 Beiträge) — sniixx.com baut neu" });
  assert.match(frei, /✓ Freigegeben — auf der Website/);
  assert.doesNotMatch(frei, /Direktnachricht/);
  assert.match(meldeText(b, { art: "nicht" }), /Wird nicht gezeigt/);
  assert.match(meldeText(b, { art: "verschwunden", warGezeigt: true }), /von der Website genommen/);
  assert.match(meldeText(b, { art: "verschwunden", warGezeigt: false }), /erledigt/);
});

test("die Meldung passt immer unter ein Bild (1024 Zeichen) — eine lange Beschreibung wird am Wort gekuerzt", () => {
  const lang = "Heute 30 km im Regen ".repeat(150);
  const t = meldeText({ nutzer: "x".repeat(30), beschriftung: lang, veroeffentlichtAm: new Date(), art: "album" });
  assert.ok(t.length <= TELEGRAM_BILDTEXT_MAX, `${t.length} Zeichen`);
  assert.ok(t.includes(ANFRAGE_SATZ), "gekuerzt wird die Beschreibung, nie die Anleitung");
  assert.match(t, /Regen…»/);
  assert.equal(auszug("  zwei   Zeilen\nhier  "), "zwei Zeilen hier");
  assert.equal(auszug(""), null);
});

test("die Knoepfe: offen zwei Entscheide und zwei Verweise, frei nur „Von der Website nehmen“, danach keine", () => {
  const id = randomUUID();
  const b = { nutzer: "lea.laeuft", permalink: "https://www.instagram.com/p/C1a2B3c4D5e/" };
  const offen = meldeKnoepfe(id, b, "offen");
  assert.deepEqual(
    offen[0].map((k) => k.callback_data),
    [`ig:j:${id}`, `ig:n:${id}`],
  );
  assert.deepEqual(
    offen[1].map((k) => k.url),
    ["https://www.instagram.com/p/C1a2B3c4D5e/", "https://www.instagram.com/lea.laeuft/"],
  );
  for (const k of offen.flat()) if (k.callback_data) assert.ok(Buffer.byteLength(k.callback_data) <= 64, "Telegram erlaubt 64 Byte");
  assert.deepEqual(
    meldeKnoepfe(id, b, "frei")[0].map((k) => k.callback_data),
    [`ig:w:${id}`],
  );
  assert.deepEqual(meldeKnoepfe(id, b, "zu"), []);
  // Ein kaputter Link wird kein Knopf (Telegram lehnte sonst die ganze Nachricht ab).
  assert.equal(meldeKnoepfe(id, { nutzer: "lea", permalink: "javascript:x" }, "offen")[1].length, 1);
});

test("die Knoepfe kommen beim Tipp als Instagram-Entscheid zurueck — fremde Daten nicht", () => {
  const id = randomUUID();
  assert.deepEqual(leseTastenDaten(`ig:j:${id}`), { art: "instagram", entscheid: "ja", beitragId: id });
  assert.deepEqual(leseTastenDaten(`ig:n:${id}`), { art: "instagram", entscheid: "nein", beitragId: id });
  assert.deepEqual(leseTastenDaten(`ig:w:${id}`), { art: "instagram", entscheid: "weg", beitragId: id });
  assert.equal(leseTastenDaten(`ig:x:${id}`), null);
  assert.equal(leseTastenDaten(`ig:j:nicht-eine-uuid`), null);
});
