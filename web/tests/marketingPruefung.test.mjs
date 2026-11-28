// Was nach aussen darf — Marke & Recht im Code (lib/marketing/pruefung.ts),
// der Aktionskatalog mit seinen Stufen (aktionen.ts), die signierten Bilder
// (bilder.ts) und die Freigabe-Knoepfe in Telegram (telegramTasten.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.DATABASE_URL ??= "postgresql://x:y@localhost:5432/ungenutzt";
process.env.ENCRYPTION_KEY ??= "0".repeat(64);

const P = await import("../lib/marketing/pruefung.ts");
const A = await import("../lib/marketing/aktionen.ts");
const B = await import("../lib/marketing/bilder.ts");
const { leseTastenDaten } = await import("../lib/telegramTasten.ts");
const { PREISLISTE, preislisteText } = await import("../lib/marketing/preisliste.ts");
const SITE_ZUSAGEN = readFileSync(new URL("../../site/tests/zusagen.test.mjs", import.meta.url), "utf8");

const JETZT = new Date("2026-10-09T10:00:00Z");
const urteil = (t, art) => P.urteil(P.pruefeText(t, { art, jetzt: JETZT }));
const regeln = (t, art) => P.pruefeText(t, { art, jetzt: JETZT }).map((b) => b.regel).join(" | ");

test("Verbotsliste: dieselbe wie die der Website", () => {
  const m = SITE_ZUSAGEN.match(/const VERBOTEN = \[([\s\S]*?)\];/);
  assert.ok(m, "site/tests/zusagen.test.mjs fuehrt keine Verbotsliste mehr");
  const site = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  assert.deepEqual([...P.VERBOTEN].sort(), site.sort());
});

test("Ein sauberer Text geht durch", () => {
  const t = `Dein Plan rechnet jeden Tag nach: Schlaf, Kalender und das Training von gestern. ${PREISLISTE.probezeitTage} Tage kostenlos testen, ohne Karte. Mehr auf https://sniixx.com/funktionen`;
  assert.equal(urteil(t, "instagram"), "freigeben", regeln(t, "instagram"));
});

test("Gesperrt: unbelegte Zusagen, Anzahl Kunden, Superlative, Vergleiche", () => {
  for (const t of ["Datenschutzkonform nach DSGVO", "Über 500 Athleten trainieren schon", "Der beste Trainingsplan der Schweiz", "Die Nr. 1 für Läufer", "Besser als Garmin Coach", "Garantiert schneller"]) {
    assert.equal(urteil(t, "allgemein"), "sperren", t);
  }
});

test("Gesperrt: Heilversprechen, Abnehmwerbung, Koerperbild, Vorher-nachher", () => {
  for (const t of ["Sniixx verhindert Verletzungen", "Ersetzt deinen Trainer", "5 kg weniger in 4 Wochen", "Endlich Bauchfett weg", "Bist du übergewichtig?", "Vorher-nachher: so sieht es aus"]) {
    assert.equal(urteil(t, "allgemein"), "sperren", t);
  }
});

test("Aufklaerung ist kein Versprechen: ein Artikel darf ueber Heilung und Diagnose schreiben, wir duerfen sie nicht versprechen", () => {
  // Erster echter SEO-Lauf (09.10.2026): die wortweise Regel sperrte genau den
  // verantwortungsvollen Satz „die Diagnose stellt nur eine Fachperson“.
  assert.equal(urteil("Es gibt keinen einzelnen Messwert dafür; die Diagnose stellt nur eine Fachperson durch Ausschluss.", "artikel"), "freigeben");
  assert.equal(urteil("Eine Stressfraktur heilt in sechs bis acht Wochen.", "artikel"), "freigeben");
  assert.equal(urteil("Wer im Training abnehmen will, riskiert eine zu geringe Energieverfügbarkeit.", "artikel"), "freigeben");
  for (const t of ["Sniixx diagnostiziert dein Übertraining.", "Der Coach stellt eine Diagnose aus deinen Daten.", "Diagnose per App", "Der Plan heilt dein Knie.", "Heilt Verletzungen schneller."]) {
    assert.equal(urteil(t, "artikel"), "sperren", t);
  }
  assert.equal(urteil("Wer im Training abnehmen will, ist hier richtig.", "instagram"), "sperren", "in einem Beitrag bleibt es gesperrt");
});

test("„erste“ ist Sprache, „die erste App“ eine Behauptung", () => {
  assert.equal(urteil("Der erste Schritt: Ruhepuls und Schlaf über mehrere Tage ansehen.", "artikel"), "freigeben");
  assert.equal(urteil("Die erste Reaktion auf Überlastung ist oft Trotz.", "artikel"), "freigeben");
  assert.equal(urteil("Sniixx ist die erste App, die deinen Kalender einrechnet.", "instagram"), "sperren");
  assert.equal(urteil("Der einzige Coach, der nachrechnet.", "instagram"), "sperren");
});

test("Angebote nur aus der Preisliste: Preise, Probetage, kein Rabatt", () => {
  assert.equal(urteil(`Nur ${PREISLISTE.monatChf} CHF im Monat`, "allgemein"), "freigeben");
  assert.equal(urteil(`Ein Jahr für Fr. ${PREISLISTE.jahrChf}.–`, "allgemein"), "freigeben");
  // Bis zum 20.11.2026 stand hier 29 als Beispiel fuer einen falschen Preis —
  // seither ist 29 der Preis. Die alten Preise sperrt die Pruefung jetzt.
  assert.equal(PREISLISTE.monatChf, 29);
  assert.equal(PREISLISTE.jahrChf, 299);
  assert.equal(urteil("Jetzt nur 19 CHF im Monat", "allgemein"), "sperren");
  assert.equal(urteil("Sniixx kostet 39 CHF im Monat", "allgemein"), "sperren", "der alte Monatspreis");
  assert.equal(urteil("Ein Jahr für 399 CHF", "allgemein"), "sperren", "der alte Jahrespreis");
  assert.equal(urteil("60 Tage kostenlos testen", "allgemein"), PREISLISTE.probezeitTage + PREISLISTE.bonusTage === 60 ? "freigeben" : "sperren");
  assert.equal(urteil("45 Tage kostenlos testen", "allgemein"), "sperren");
  // Seit dem 28.11.2026: Probezeit 14, eine Einladung bringt beim Abschluss
  // des Abos 15 Tage dazu und verlaengert die Probezeit nicht (vom 04.11. bis
  // zum 28.11. Bonus 30 als Probetage, mit Einladung 44). Die 15 ist nur als
  // Bonus erlaubt und nie als Probetage.
  assert.equal(PREISLISTE.probezeitTage, 14);
  assert.equal(PREISLISTE.bonusTage, 15);
  assert.equal(urteil("14 Tage kostenlos testen, ohne Karte", "allgemein"), "freigeben");
  assert.equal(urteil("Mit einer Einladung 29 Tage kostenlos testen", "allgemein"), "sperren", "eine Einladung verlängert die Probezeit nicht mehr");
  assert.equal(urteil("Mit einer Einladung 44 Tage kostenlos testen", "allgemein"), "sperren", "das Angebot bis zum 28.11.2026");
  assert.equal(urteil("30 Tage kostenlos testen", "allgemein"), "sperren");
  assert.equal(urteil("Jetzt 30 Tage gratis", "allgemein"), "sperren");
  assert.equal(urteil("15 Tage kostenlos testen", "allgemein"), "sperren", "der Bonus allein ist keine Probezeit");
  assert.equal(urteil("15 Probetage, ohne Karte", "allgemein"), "sperren");
  assert.equal(urteil("Mit Einladung bekommst du 15 zusätzliche Probetage", "allgemein"), "sperren", "der Bonus sind keine Probetage mehr");
  assert.equal(urteil("Wer eingeladen wird, bekommt 15 Probetage zusätzlich", "allgemein"), "sperren");
  assert.equal(urteil("mit 15 zusätzlichen Probetagen", "allgemein"), "sperren");
  assert.equal(urteil("Mit Einladung 15 Tage extra beim Abo", "allgemein"), "freigeben");
  assert.equal(urteil("Mit Einladung gibt es beim Abo 15 zusätzliche Tage gratis", "allgemein"), "freigeben");
  assert.equal(urteil("Mit Einladung bekommst du 30 zusätzliche Probetage", "allgemein"), "sperren", "der Bonus bis zum 28.11.2026");
  assert.equal(urteil("45 zusätzliche Probetage", "allgemein"), "sperren", "auch der Bonus nur mit der Zahl aus der Preisliste");
  for (const t of ["20 % Rabatt bis Sonntag", "Black Friday bei Sniixx", "Ein Monat gratis für alle", "Gutschein im Newsletter"]) {
    assert.equal(urteil(t, "allgemein"), "sperren", t);
  }
});

test("Daten in der Vergangenheit gehen nie als Ankuendigung hinaus", () => {
  assert.equal(urteil("Start am Zürich Marathon, 19.04.2026", "allgemein"), "sperren");
  assert.equal(urteil("Am 3. Oktober 2026 geht es los", "allgemein"), "sperren");
  assert.equal(urteil("Am 25. Oktober 2026 geht es los", "allgemein"), "freigeben");
  assert.deepEqual(P.datenIn("12.10.2026 und 5. März 2027").map((d) => d.iso), ["2026-10-12", "2027-03-05"]);
});

test("Links nur auf sniixx.com", () => {
  assert.equal(urteil("Hier lang: https://app.sniixx.com/login?neu=1", "allgemein"), "freigeben");
  assert.equal(urteil("Mehr bei https://runna.com", "allgemein"), "sperren");
  assert.equal(urteil("https://sniixx.com.boese.example/x", "allgemein"), "sperren");
});

test("Marke: ß und Sie-Form werden zurueckgegeben, nicht gesperrt", () => {
  assert.equal(urteil("Trainiere mit Spaß", "allgemein"), "aendern");
  assert.equal(urteil("Testen Sie Sniixx jetzt", "allgemein"), "aendern");
  assert.equal(urteil("Sie läuft gern. Und du?", "allgemein"), "freigeben", "satzanfaengliches „Sie“ ist meist „sie“");
});

test("Marke: „Begleiter“ wird zurückgegeben — danach sucht niemand (18.10.2026)", () => {
  for (const t of ["Dein Trainingsbegleiter für jeden Tag.", "Sniixx ist dein Begleiter im Training.", "Die Begleiterin für deinen Halbmarathon"]) {
    assert.equal(urteil(t, "instagram"), "aendern", t);
    assert.match(regeln(t, "instagram"), /Trainingsplan/, `${t}: der Befund sagt nicht, was stattdessen`);
  }
  // Nur das Nomen: „Begleiterscheinung“ ist ein anderes Wort, „begleitet“ auch.
  assert.equal(urteil("Muskelkater ist eine typische Begleiterscheinung nach dem ersten Bergablauf.", "allgemein"), "freigeben");
  assert.equal(urteil("Dein Plan begleitet dich bis zum Start.", "allgemein"), "freigeben");
});

test("Laengen der Plattformen: Google-Titel 30, Beschreibung 90", () => {
  assert.equal(urteil("Hyrox-Plan, der nachrechnet", "google-titel"), "freigeben");
  assert.equal(urteil("Ein Hyrox-Plan, der jeden Tag nachrechnet", "google-titel"), "sperren");
  assert.equal(urteil("x".repeat(91), "google-beschreibung"), "sperren");
  assert.equal(urteil(`${"#lauf ".repeat(31)}`, "instagram"), "sperren");
});

test("Instagram: hoechstens 5 Hashtags (seit dem 19.12.2025) — 5 gehen durch, 6 sperren, auch im TikTok-Drehbuch", () => {
  const fuenf = "Dein Plan rechnet nach. #laufenschweiz #hyroxschweiz #triathlonschweiz #trainingsplan #ausdauer";
  assert.equal(urteil(fuenf, "instagram"), "freigeben", regeln(fuenf, "instagram"));
  const sechs = `${fuenf} #velo`;
  assert.equal(urteil(sechs, "instagram"), "sperren");
  assert.match(regeln(sechs, "instagram"), /6 Hashtags — Instagram erlaubt seit dem 19\.12\.2025 höchstens 5/);
  assert.equal(P.INSTAGRAM_HASHTAGS_MAX, 5);
  // Das TikTok-Drehbuch nimmt dieselbe Art — die Grenze gilt dort mit.
  const tiktok = A.lesePruefbar("social", "aufgabe.tiktok", { drehbuch: "Szene 1: Uhr am Handgelenk, dann der Plan in der App. Szene 2: der Coach im Chat.", beschriftung: sechs }, { maxAenderung: 0.2 });
  assert.ok(tiktok.ok, tiktok.fehler);
  assert.ok(tiktok.p.texte.length && tiktok.p.texte.every((t) => t.art === "instagram"), "die Beschriftung wird als Instagram-Text geprueft");
});

test("Die Rollen nennen dieselbe Hashtag-Grenze wie die Pruefung — App-Auftrag, Routinen-Anleitung, Handwerk", async () => {
  const { ROLLE_VON } = await import("../lib/marketing/rollen.ts");
  const texte = [
    ["rollen.ts (Social)", ROLLE_VON.social.auftrag],
    ["marketing-arbeiter/rollen/social.md", readFileSync(new URL("../../marketing-arbeiter/rollen/social.md", import.meta.url), "utf8")],
    ["marketing-arbeiter/ANWEISUNG.md", readFileSync(new URL("../../marketing-arbeiter/ANWEISUNG.md", import.meta.url), "utf8")],
  ];
  for (const [name, text] of texte) {
    assert.match(text, new RegExp(`3–${P.INSTAGRAM_HASHTAGS_MAX} (passende )?Hashtags|höchstens ${P.INSTAGRAM_HASHTAGS_MAX} Hashtags|Hashtags: 3–${P.INSTAGRAM_HASHTAGS_MAX}`, "iu"), `${name} nennt die Grenze nicht`);
    assert.doesNotMatch(text, /3–6 (passende )?Hashtags|Hashtags: 3–6/, `${name} nennt noch die alte Spanne`);
  }
});

test("Preisliste im Prompt: aus dem Code, mit TWINT und Karte (TWINT seit Oktober 2026 an der Kasse)", () => {
  const t = preislisteText();
  assert.ok(t.includes(`${PREISLISTE.monatChf} CHF`) && t.includes(`${PREISLISTE.jahrChf} CHF`));
  assert.match(t, /TWINT oder Karte/);
  assert.doesNotMatch(t, /TWINT nicht erwähnen/, "die alte Sperre aus der Zeit vor der Freischaltung");
  assert.match(t, /Erfinde keine/);
});

// ── Aktionskatalog ─────────────────────────────────────────────────────────

const K = { maxAenderung: 0.2 };

test("Katalog: unbekannte Aktion, fremde Rolle und falsches Schema werden abgewiesen", () => {
  assert.equal(A.lesePruefbar("social", "gratis.monat", {}, K).ok, false);
  assert.equal(A.lesePruefbar("social", "google.budget", { kampagneId: "1", tagesbudgetChf: 5 }, K).ok, false, "Social darf kein Google-Budget");
  const r = A.lesePruefbar("google", "google.budget", { kampagneId: "1", tagesbudgetChf: -5 }, K);
  assert.equal(r.ok, false);
  assert.match(r.fehler, /tagesbudgetChf/);
});

test("Katalog: Ziel-URLs nur auf sniixx.com", () => {
  const r = A.lesePruefbar("google", "google.anzeige", { anzeigengruppeId: "1", titel: ["Plan", "Coach", "Probezeit"], beschreibungen: ["Ein Plan, der nachrechnet.", "Mit deiner Uhr verbunden."], url: "https://boese.example" }, K);
  assert.equal(r.ok, false);
});

test("Stufen: Budget im Tempo ist Pflegen (2), darueber, ohne heutigen Wert oder ueber dem Kanalbudget dein Ja (4)", () => {
  const st = (neu, k) => {
    const r = A.lesePruefbar("google", "google.budget", { kampagneId: "1", tagesbudgetChf: neu }, { ...K, ...k });
    assert.equal(r.ok, true);
    return r.p.stufe;
  };
  assert.equal(st(12, { tagesbudgetAltRappen: 1000 }), 2);
  assert.equal(st(12.5, { tagesbudgetAltRappen: 1000 }), 4);
  assert.equal(st(10, {}), 4, "ohne den heutigen Wert kein Pflegen");
  assert.equal(st(11, { tagesbudgetAltRappen: 1000, kanalbudgetRappen: 30000 }), 4, "11 CHF × 30 Tage > 300 CHF Kanalbudget");
  assert.equal(st(9, { tagesbudgetAltRappen: 1000, kanalbudgetRappen: 30000 }), 2);
});

test("Stufen: Pausieren ist Pflegen, Einschalten und Neues sind mehr, Kampagnen und Nachrichten immer dein Ja", () => {
  const stufe = (rolle, typ, n) => {
    const r = A.lesePruefbar(rolle, typ, n, K);
    assert.equal(r.ok, true, r.fehler);
    return r.p.stufe;
  };
  assert.equal(stufe("google", "google.status", { kampagneId: "1", status: "pausieren" }), 2);
  assert.equal(stufe("google", "google.status", { kampagneId: "1", status: "einschalten" }), 3);
  assert.equal(stufe("meta", "meta.kampagne", { name: "Test", tagesbudgetChf: 5 }), 4);
  assert.equal(stufe("community", "aufgabe.nachricht", { an: "LC Zürich", kanal: "E-Mail", text: "x".repeat(60), warum: "Grosser Verein in Zürich" }), 4);
});

test("Selbst darf eine Rolle nur bis Stufe 3 und nur bis zu ihrer Autonomie", () => {
  assert.equal(A.darfSelbst(2, 1), false);
  assert.equal(A.darfSelbst(2, 2), true);
  assert.equal(A.darfSelbst(3, 3), true);
  assert.equal(A.darfSelbst(4, 3), false, "Stufe 4 nie selbst");
});

test("Jede oeffentliche Aktion bringt ihre Texte zur Pruefung mit", () => {
  for (const e of A.KATALOG.filter((k) => k.oeffentlich)) {
    assert.ok(e.texte.length === 1, `${e.typ} ohne texte()`);
  }
  const r = A.lesePruefbar("social", "instagram.beitrag", { folien: [{ vorlage: "titel", titel: "Plan", text: "rechnet nach" }], beschriftung: "Ein Plan, der nachrechnet.", geplantFuer: "2026-10-12T18:00:00+02:00" }, K);
  assert.equal(r.ok, true, r.fehler);
  assert.deepEqual(r.p.texte.map((t) => t.art), ["instagram", "allgemein"]);
});

// ── Bilder ─────────────────────────────────────────────────────────────────

test("Bild-Adressen: gueltig nur mit Signatur — jede Aenderung am Text macht sie ungueltig", () => {
  const f = { vorlage: "titel", titel: "Ein Plan, der nachrechnet", text: "Jeden Tag." };
  const url = new URL(B.bildUrl("https://app.sniixx.com", f, "hoch"));
  const g = B.folieAusAdresse(url.searchParams);
  assert.equal(B.signaturGueltig(g.folie, g.format, url.searchParams.get("s")), true);
  url.searchParams.set("t", "Ein Plan, der garantiert gewinnt");
  const h = B.folieAusAdresse(url.searchParams);
  assert.equal(B.signaturGueltig(h.folie, h.format, url.searchParams.get("s")), false);
  assert.equal(B.signaturGueltig(g.folie, "quadrat", url.searchParams.get("s")), false, "das Format ist mitsigniert");
  assert.equal(B.signaturGueltig(g.folie, g.format, null), false);
});

test("Bibliothek: nur bekannte Screenshots und Fotos, nie eine fremde Adresse", () => {
  assert.equal(B.bibliothekUrl("screenshot", "plan-woche"), "https://sniixx.com/bilder/plan-woche-hell.webp");
  assert.equal(B.bibliothekUrl("screenshot", "plan-woche-dunkel"), "https://sniixx.com/bilder/plan-woche-dunkel.webp");
  assert.equal(B.bibliothekUrl("foto", "sport-hyrox"), "https://sniixx.com/fotos/sport-hyrox-800.webp");
  assert.equal(B.bibliothekUrl("foto", "../../etc/passwd"), null);
  assert.equal(B.bibliothekUrl("screenshot", "https://boese.example/x"), null);
  assert.equal(B.bibliothekUrl("titel", "plan-woche"), null, "die Titel-Vorlage hat kein Bild");
});

test("Jeder Screenshot und jedes Foto existiert auf der Website", () => {
  for (const name of Object.keys(B.SCREENSHOTS)) {
    for (const v of ["hell", "dunkel"]) {
      assert.doesNotThrow(() => readFileSync(new URL(`../../site/public/bilder/${name}-${v}.webp`, import.meta.url)), `${name}-${v}.webp fehlt`);
    }
  }
  for (const name of Object.keys(B.FOTOS)) {
    const pfad = new URL(B.bibliothekUrl("foto", name)).pathname;
    assert.doesNotThrow(() => readFileSync(new URL(`../../site/public${pfad}`, import.meta.url)), `${pfad} fehlt`);
  }
});

// ── Telegram ───────────────────────────────────────────────────────────────

test("Freigabe-Knoepfe: nur gueltige Kennungen werden gelesen", () => {
  const id = "0f5e2b1c-7a3d-4e8f-9b0a-1c2d3e4f5a6b";
  assert.deepEqual(leseTastenDaten(`mk:j:${id}`), { art: "marketing", entscheid: "ja", aktionId: id });
  assert.deepEqual(leseTastenDaten(`mk:n:${id}`), { art: "marketing", entscheid: "nein", aktionId: id });
  assert.equal(leseTastenDaten(`mk:x:${id}`), null);
  assert.equal(leseTastenDaten("mk:j:drop table"), null);
  assert.ok(`mk:j:${id}`.length <= 64, "Telegram erlaubt hoechstens 64 Bytes callback_data");
});
