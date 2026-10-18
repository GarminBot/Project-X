// Die Grundsätze und ihre Studien (/wissenschaft, seit 18.10.2026).
//
// Fynn wollte die Grundsätze mit den Studien zeigen — "dies bringt
// Glaubwürdigkeit und Sicherheit". Glaubwürdig ist das nur, solange jede
// Quelle stimmt: eine falsch zitierte Studie ist schlimmer als keine. Drei
// Zusagen hält dieser Test:
//   1. Jede Quelle steht in der GEPRUEFT-Liste unten, und Erstautor, Jahr und
//      Zeitschrift auf der Seite stimmen mit ihr überein. Die Liste ist am
//      18.10.2026 gegen Crossref abgeglichen (DOI), wo Crossref keine Autoren
//      führt (Meeusen 2013, Sawka 2007) gegen PubMed.
//   2. Jede Quelle steht auch im internen Quellenverzeichnis — die Seite
//      zeigt nur Studien, auf die sich der Plan wirklich stützt.
//   3. Jeder Grundsatz hat mindestens eine Studie; eine Zeile in falscher
//      Form bricht den Build (lib/grundsaetze.ts), statt still zu fehlen.
//
// Wer eine Quelle ergänzt: DOI bei Crossref nachschlagen
// (https://api.crossref.org/works/<doi>), hier eintragen, dann erst in
// content/grundsaetze.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abschnitte, trenneKopf } from "../lib/kopf.ts";
import { grundsaetzeAus, studieAus } from "../lib/grundsaetze.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const DOCS = path.join(SITE, "..", "web", "docs");

/** erst = erster Nachname auf der Seite; intern = das Wort, unter dem die Quelle im internen Verzeichnis steht. */
const GEPRUEFT = {
  "10.2165/11319770-000000000-00000": { erst: "Issurin", jahr: 2010, zeitschrift: "Sports Medicine", intern: "Issurin" },
  "10.1111/j.1600-0838.2012.01485.x": { erst: "Rønnestad", jahr: 2014, zeitschrift: "Scandinavian Journal of Medicine & Science in Sports", intern: "Rønnestad, Hansen & Ellefsen" },
  "10.1123/ijspp.5.3.276": { erst: "Seiler", jahr: 2010, zeitschrift: "International Journal of Sports Physiology and Performance", intern: "Seiler" },
  "10.3389/fphys.2014.00033": { erst: "Stöggl", jahr: 2014, zeitschrift: "Frontiers in Physiology", intern: "Stöggl & Sperlich" },
  // Das "Banister-Modell": Calvert, Banister, Savage & Bach 1976.
  "10.1109/TSMC.1976.5409179": { erst: "Calvert", jahr: 1976, zeitschrift: "IEEE Transactions on Systems, Man, and Cybernetics", intern: "Banister" },
  "10.1519/00124278-200102000-00019": { erst: "Foster", jahr: 2001, zeitschrift: "Journal of Strength and Conditioning Research", intern: "Foster, C. et al. (2001" },
  "10.1136/bjsports-2024-109380": { erst: "Schuster Brandt Frandsen", jahr: 2025, zeitschrift: "British Journal of Sports Medicine", intern: "10.1136/bjsports-2024-109380" },
  "10.1123/ijspp.2019-0864": { erst: "Impellizzeri", jahr: 2020, zeitschrift: "International Journal of Sports Physiology and Performance", intern: "10.1123/ijspp.2019-0864" },
  "10.1136/bjsports-2015-094758": { erst: "Saw", jahr: 2016, zeitschrift: "British Journal of Sports Medicine", intern: "Saw, A.E." },
  "10.3390/ijerph17217999": { erst: "Granero-Gallegos", jahr: 2020, zeitschrift: "International Journal of Environmental Research and Public Health", intern: "Granero-Gallegos" },
  "10.1249/MSS.0b013e318279a10a": { erst: "Meeusen", jahr: 2013, zeitschrift: "Medicine & Science in Sports & Exercise", intern: "Meeusen et al. 2013" },
  "10.1111/sms.12104": { erst: "Rønnestad", jahr: 2014, zeitschrift: "Scandinavian Journal of Medicine & Science in Sports", intern: "Rønnestad, B.R., Mujika, I. (2014)" },
  "10.1007/s40279-017-0835-7": { erst: "Blagrove", jahr: 2018, zeitschrift: "Sports Medicine", intern: "Blagrove" },
  "10.1136/bjsports-2013-092538": { erst: "Lauersen", jahr: 2014, zeitschrift: "British Journal of Sports Medicine", intern: "Lauersen" },
  "10.1249/01.MSS.0000074448.73931.11": { erst: "Mujika", jahr: 2003, zeitschrift: "Medicine & Science in Sports & Exercise", intern: "Mujika & Padilla" },
  "10.1249/mss.0b013e31806010e0": { erst: "Bosquet", jahr: 2007, zeitschrift: "Medicine & Science in Sports & Exercise", intern: "10.1249/mss.0b013e31806010e0" },
  "10.1136/bjsports-2023-106994": { erst: "Mountjoy", jahr: 2023, zeitschrift: "British Journal of Sports Medicine", intern: "Mountjoy, M. et al. (2023)" },
  "10.1007/s40279-014-0148-z": { erst: "Jeukendrup", jahr: 2014, zeitschrift: "Sports Medicine", intern: "Jeukendrup" },
  "10.1249/mss.0b013e31802ca597": { erst: "Sawka", jahr: 2007, zeitschrift: "Medicine & Science in Sports & Exercise", intern: "Sawka" },
  "10.1093/ajcn/33.11.2372": { erst: "Cunningham", jahr: 1980, zeitschrift: "The American Journal of Clinical Nutrition", intern: "Cunningham, J.J. (1980" },
  "10.1371/journal.pone.0108460": { erst: "ten Haaf", jahr: 2014, zeitschrift: "PLoS ONE", intern: "ten Haaf" },
  "10.1093/ajcn/51.2.241": { erst: "Mifflin", jahr: 1990, zeitschrift: "The American Journal of Clinical Nutrition", intern: "Mifflin, M.D." },
  "10.1152/japplphysiol.01177.2001": { erst: "Minetti", jahr: 2002, zeitschrift: "Journal of Applied Physiology", intern: "10.1152/japplphysiol.01177.2001" },
  "10.1152/jappl.1985.59.3.710": { erst: "Byrnes", jahr: 1985, zeitschrift: "Journal of Applied Physiology", intern: "10.1152/jappl.1985.59.3.710" },
  "10.1007/s40279-020-01319-3": { erst: "McNulty", jahr: 2020, zeitschrift: "Sports Medicine", intern: "McNulty, K.L." },
  "10.3389/fspor.2023.1054542": { erst: "Colenso-Semple", jahr: 2023, zeitschrift: "Frontiers in Sports and Active Living", intern: "Colenso-Semple, L.M." },
};

const datei = readFileSync(path.join(SITE, "content", "grundsaetze.md"), "utf8");
const { kopf, text } = trenneKopf(datei);
const liste = grundsaetzeAus(abschnitte(text).teile);
const quellen = liste.flatMap((g) => g.studien);

test("jede Quelle ist geprüft: Erstautor, Jahr und Zeitschrift wie bei Crossref", () => {
  assert.ok(kopf.titel && kopf.untertitel, "Titel und Untertitel fehlen");
  assert.ok(quellen.length >= 10, `nur ${quellen.length} Quellen — ist die Liste verrutscht?`);
  for (const s of quellen) {
    const g = GEPRUEFT[s.doi];
    assert.ok(g, `${s.doi} („${s.titel}“) ist nicht geprüft — erst bei Crossref nachschlagen und hier eintragen`);
    assert.ok(s.autoren.startsWith(g.erst), `${s.doi}: Erstautor „${s.autoren}“, geprüft ist „${g.erst}“`);
    assert.equal(s.jahr, g.jahr, `${s.doi}: Jahr`);
    assert.equal(s.zeitschrift, g.zeitschrift, `${s.doi}: Zeitschrift`);
  }
});

test("jede Quelle steht im internen Quellenverzeichnis — keine Studie, auf die sich der Plan nicht stützt", () => {
  const intern = ["TRAININGSWISSENSCHAFT.md", "TRAININGSWISSENSCHAFT-ATHLETINNEN.md"].map((n) => readFileSync(path.join(DOCS, n), "utf8")).join("\n");
  for (const s of quellen) {
    const g = GEPRUEFT[s.doi];
    assert.ok(intern.includes(g.intern), `${s.autoren} ${s.jahr}: „${g.intern}“ steht nicht in den internen Grundlagen`);
  }
});

test("jeder Grundsatz hat Text und eine bis drei Studien, keine Quelle doppelt", () => {
  assert.ok(liste.length >= 8, `nur ${liste.length} Grundsätze`);
  for (const g of liste) {
    assert.ok(g.text.length > 60, `„${g.titel}“: kein richtiger Text`);
    assert.ok(g.studien.length >= 1 && g.studien.length <= 3, `„${g.titel}“: ${g.studien.length} Studien`);
    // Keine Nummern im Titel — es sind Grundsätze, keine abgezählten Regeln.
    assert.doesNotMatch(g.titel, /\d/, `„${g.titel}“: Ziffer im Titel`);
  }
  const dois = quellen.map((s) => s.doi);
  assert.equal(new Set(dois).size, dois.length, "eine Quelle steht zweimal");
});

test("eine Quelle in falscher Form bricht ab, statt still zu fehlen", () => {
  assert.equal(studieAus("- Seiler 2010, irgendwo"), null);
  assert.equal(studieAus("- **Seiler 2010** · [Titel](https://example.com/x) · IJSPP"), null, "nur DOI-Links");
  assert.deepEqual(studieAus("- **Seiler 2010** · [Titel](https://doi.org/10.1123/ijspp.5.3.276) · IJSPP"), {
    autoren: "Seiler",
    jahr: 2010,
    titel: "Titel",
    doi: "10.1123/ijspp.5.3.276",
    zeitschrift: "IJSPP",
  });
  assert.throws(() => grundsaetzeAus([{ titel: "X", text: "Text.\n\n- Seiler 2010, irgendwo" }]), /vorgesehenen Form/);
  assert.throws(() => grundsaetzeAus([{ titel: "X", text: "Nur Text, keine Studie." }]), /ohne Studie/);
});

const OUT = path.join(SITE, "out");
const gebaut = existsSync(path.join(OUT, "wissenschaft.html"));

test("die Seite zeigt jede Quelle als Link auf ihre DOI", { skip: gebaut ? false : "out/ fehlt — erst `npm run build`" }, () => {
  const html = readFileSync(path.join(OUT, "wissenschaft.html"), "utf8");
  assert.ok(html.includes('id="grundsaetze"'), "kein Abschnitt Grundsätze auf /wissenschaft");
  for (const s of quellen) assert.ok(html.includes(`href="https://doi.org/${s.doi}"`), `${s.doi} fehlt auf der Seite`);
  for (const g of liste) assert.ok(html.includes(g.titel.replace(/&/g, "&amp;")), `„${g.titel}“ fehlt auf der Seite`);
});
