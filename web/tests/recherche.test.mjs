// Phase 2 des Recherche-Auftrags.
//
// Die drei Zusagen, die hier haengen:
//   1. Eine Gesundheitsfrage landet NIE in der freien Websuche. Live gemessen
//      am 31.08.2026 kam von dort brain-effect.com — ein Supplement-Shop — als
//      Quelle fuer "wie viel Tiefschlaf ist normal".
//   2. Der Coach kann keine Studie erfinden. Bei Wissenschaft kommen die
//      Fundstellen aus UNSEREM Europe-PMC-Abruf; das Modell waehlt nur per
//      Index aus, und ein Index ausserhalb der Liste faellt weg.
//   3. PDF-Auswertung und Websuche heben sich nicht gegenseitig auf. Beide
//      sind OpenRouter-`plugins`, und zwei Spreads mit demselben Schluessel
//      loeschen einander lautlos.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bestimmeArt,
  europePmcSuche,
  istGesundheitsnah,
  renderRecherche,
} from "../lib/recherche.ts";
import { openrouterGrundgeruest, FACHDOMAINS } from "../lib/llm/openrouterBody.ts";

// ── 1. Gesundheitsfragen erkennen ──────────────────────────────────────────

test("Gesundheitsnahes wird erkannt, auch in Komposita", () => {
  const treffer = [
    "Wie viel Tiefschlaf ist normal?",
    "Hilft Kreatin auch beim Laufen?",
    "Mein Eisenmangel ist bestaetigt, was heisst das furs Training?",
    "Was sagt die Studienlage zu zwei Schwelleneinheiten?",
    "Wie hoch darf die Koffeindosis vor dem Wettkampf sein?",
    "Muskelkater seit drei Tagen — trainieren?",
    "Wie wirkt sich der Zyklus auf die HRV aus?",
  ];
  for (const t of treffer) {
    assert.ok(istGesundheitsnah(t), `nicht erkannt: ${t}`);
  }
});

test("harmlose Sachfragen werden NICHT hochgestuft", () => {
  const harmlos = [
    "Wann oeffnet die Anmeldung fuer den Zuerich Marathon?",
    "Welche Laufschuhe gibt es aktuell mit Carbonplatte?",
    "Wo findet das Rennen in Gippingen statt?",
    "Wie spaet startet mein Verein am Dienstag?",
  ];
  for (const t of harmlos) {
    assert.ok(!istGesundheitsnah(t), `faelschlich hochgestuft: ${t}`);
  }
});

test("die Art wird hochgestuft, aber nie herunter", () => {
  // Modell schlaegt "sache" vor, Frage ist gesundheitsnah -> Wissenschaft.
  assert.equal(bestimmeArt("sache", "Wie viel Tiefschlaf ist normal?", "deep sleep"), "wissenschaft");
  // Modell schlaegt "wissenschaft" vor -> bleibt, egal wie harmlos die Frage.
  assert.equal(bestimmeArt("wissenschaft", "Welche Schuhe?", "shoes"), "wissenschaft");
  // Nichts vorgeschlagen, harmlose Frage -> sache.
  assert.equal(bestimmeArt(undefined, "Wann startet das Rennen?", "race start"), "sache");
  // Der gefaehrliche Fall: das Modell versucht, ueber "sache" an der
  // Fachliteratur vorbei zu suchen. Der Suchbegriff verraet es.
  assert.equal(bestimmeArt("sache", "Was hilft?", "iron supplementation athletes"), "wissenschaft");
});

// ── 2. Europe PMC ──────────────────────────────────────────────────────────

/** Gekuerzte, aber echte Antwortform (Live-Abruf vom 31.08.2026). */
const PMC_ANTWORT = {
  hitCount: 2410,
  resultList: {
    result: [
      {
        id: "42389749",
        pmid: "42389749",
        doi: "10.3389/fphys.2026.1878492",
        title: "Training variability and threshold density: East African and Norwegian endurance training systems.",
        pubYear: "2026",
        citedByCount: 0,
        abstractText: "A".repeat(1500),
        isOpenAccess: "Y",
      },
      {
        id: "31234567",
        doi: "10.1234/abc",
        title: "Effects of double threshold sessions on 5k performance.",
        pubYear: "2023",
        citedByCount: 42,
        abstractText: "Kurzes Abstract.",
      },
      // Ohne Abstract -> faellt raus, weil das Modell sonst nichts auswerten kann.
      { title: "Nur ein Titel", pubYear: "2020", citedByCount: 9 },
      // Ohne Titel -> ebenfalls raus.
      { abstractText: "Text ohne Titel", pubYear: "2019" },
    ],
  },
};

function holenMit(antwort, ok = true) {
  return async () => ({ ok, json: async () => antwort });
}

test("Europe PMC: Treffer werden sauber gelesen, Unbrauchbares faellt weg", async () => {
  const t = await europePmcSuche("double threshold", holenMit(PMC_ANTWORT));
  assert.equal(t.length, 2, "nur die zwei Treffer mit Titel UND Abstract");
  assert.equal(t[0].jahr, "2026");
  assert.equal(t[0].doi, "10.3389/fphys.2026.1878492");
  assert.equal(t[1].zitate, 42);
  assert.equal(t[0].quelle, "Europe PMC");
});

test("Europe PMC: lange Abstracts werden gekuerzt", async () => {
  const t = await europePmcSuche("x", holenMit(PMC_ANTWORT));
  assert.ok(t[0].abstract.length <= 701, `Abstract zu lang: ${t[0].abstract.length}`);
  assert.ok(t[0].abstract.endsWith("…"), "Kuerzung wird nicht kenntlich gemacht");
});

test("Europe PMC: Ausfall wirft nicht, sondern liefert nichts", async () => {
  assert.deepEqual(await europePmcSuche("x", holenMit({}, false)), [], "HTTP-Fehler");
  assert.deepEqual(await europePmcSuche("x", async () => { throw new Error("Netz weg"); }), [], "Netzfehler");
  assert.deepEqual(await europePmcSuche("x", holenMit({ resultList: {} })), [], "leere Antwort");
  assert.deepEqual(await europePmcSuche("x", holenMit({ resultList: { result: "kaputt" } })), [], "Muell");
});

test("Europe PMC: der Suchbegriff wird auf Treffer MIT Abstract begrenzt", async () => {
  let gesehen = "";
  await europePmcSuche("double threshold", async (url) => {
    gesehen = String(url);
    return { ok: true, json: async () => PMC_ANTWORT };
  });
  assert.match(gesehen, /HAS_ABSTRACT/, "Abstract-Filter fehlt");
  // KEINE Sortierung: live geprueft liefert sort=CITED desc fuer eine
  // Schlaf-Frage die "Heart Disease and Stroke Statistics".
  assert.ok(!gesehen.includes("sort="), "es darf keine Sortierung mitgehen");
});

// ── 3. Darstellung fuer den Coach ──────────────────────────────────────────

const ERGEBNIS = {
  ok: true,
  art: "wissenschaft",
  antwort: "Bei gesunden Erwachsenen liegt der Tiefschlafanteil meist zwischen 13 und 23 Prozent.",
  fundstellen: [{ titel: "Sleep architecture in adults", jahr: "2021", doi: "10.1/x", zitate: 88, quelle: "Europe PMC" }],
  belastbarkeit: "mittel",
  hinweis: "Die Spanne schwankt mit dem Alter.",
};

test("das Ergebnis ist als RECHERCHIERT gekennzeichnet", () => {
  const s = renderRecherche(ERGEBNIS);
  assert.match(s, /RECHERCHIERT/, "ohne Kennzeichnung wird ein Suchtreffer zu Projektwissen");
  assert.match(s, /weder gerechnet noch aus deinen internen Grundlagen/);
  assert.match(s, /Belastbarkeit mittel/);
  assert.match(s, /DOI 10\.1\/x/, "die Fundstelle muss nachpruefbar sein");
  assert.match(s, /Die Spanne schwankt/);
});

test("ohne Ergebnis kommt ein ehrlicher Hinweis, keine leere Antwort", () => {
  const s = renderRecherche({ ok: false, art: "wissenschaft", antwort: "", fundstellen: [], belastbarkeit: "niedrig", hinweis: "Kein Treffer." });
  assert.match(s, /ohne Ergebnis/);
  assert.match(s, /Kein Treffer/);
  assert.ok(!s.includes("RECHERCHIERT"), "nichts gefunden darf nicht wie ein Fund aussehen");
});

// ── 4. Der Rumpf: plugins duerfen sich nicht gegenseitig loeschen ──────────

test("PDF-Auswertung und Websuche stehen NEBENEINANDER", () => {
  const b = openrouterGrundgeruest("z-ai/glm-5.3-flash", { dokument: true, webSuche: { treffer: 3 } });
  const ids = b.plugins.map((p) => p.id);
  assert.deepEqual(ids, ["file-parser", "web"], "eines der beiden Plugins ist verlorengegangen");
});

test("ohne Anlass geht gar kein plugins-Feld mit", () => {
  const b = openrouterGrundgeruest("z-ai/glm-5.3-flash", {});
  assert.ok(!("plugins" in b), "ein leeres plugins-Feld waere unnoetiger Ballast");
});

test("die Websuche laesst sich auf Fachdomains begrenzen", () => {
  const frei = openrouterGrundgeruest("z-ai/glm-5.3-flash", { webSuche: {} });
  assert.ok(!("include_domains" in frei.plugins[0]), "ohne Anforderung kein Filter");

  const eng = openrouterGrundgeruest("z-ai/glm-5.3-flash", { webSuche: { nurFachdomains: true } });
  assert.deepEqual(eng.plugins[0].include_domains, FACHDOMAINS);
  assert.ok(FACHDOMAINS.includes("pubmed.ncbi.nlm.nih.gov"));
  // Der Fall, der die Liste ueberhaupt noetig gemacht hat.
  assert.ok(!FACHDOMAINS.some((d) => d.includes("brain-effect")), "Shop-Domains gehoeren nie hierher");
});

test("REGRESSION: nur PDF verhaelt sich wie vor der Aenderung", () => {
  const b = openrouterGrundgeruest("z-ai/glm-5.3-flash", { dokument: true });
  assert.equal(b.plugins.length, 1);
  assert.equal(b.plugins[0].id, "file-parser");
  assert.equal(b.plugins[0].pdf.engine, "mistral-ocr");
});
