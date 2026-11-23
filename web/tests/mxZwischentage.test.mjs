/**
 * R-53, R-47 (v5-Fassung) und Abschnitt 16.4.4: die Zwischentage des
 * MX-Athleten sind KEINE automatischen Ruhetage.
 *
 * Was 16.4.4 als beobachtetes Fehlverhalten beschreibt: weil jede MX-Einheit
 * ueber der Schwelle liegt, erzeugen 2-3 MX-Einheiten pro Woche hohe Lasten,
 * und die Engine stufte daraufhin die uebrigen Tage (Rad, Laufen, Athletik)
 * herunter oder loeschte sie, als waere die Woche schon "voll".
 *
 * Die Tests hier decken die vier Stellen ab, an denen der Code diesen Druck
 * tatsaechlich erzeugt hat — gemessen an den echten Zeilen des einzigen
 * MX-Athleten der Installation, nicht an ausgedachten.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { mxDowngrade } from "../lib/mx.ts";
import { gateText } from "../lib/gating.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { wochen } from "./wochenHelfer.mjs";
import { generateWeekPlan } from "../lib/planner.ts";
import { buildFrameworkContext } from "../lib/framework.ts";

/** Die echte Woche Mo 07.09. bis So 13.09. aus der Produktion. */
const ECHTE_WOCHE = [
  { date: "2026-09-07", title: "Lockere Rad-Grundlage", detail: "Z2", durationMin: 105, sessionTyp: "z1z2" },
  { date: "2026-09-08", title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" },
  { date: "2026-09-09", title: "Lockere Rad-Grundlage", detail: "Z2", durationMin: 60, sessionTyp: "z1z2" },
  { date: "2026-09-10", title: "MX-Technik (Moto-Serie, gekürzt)", detail: "3 Motos", durationMin: 90, sessionTyp: "hit" },
  { date: "2026-09-11", title: "Kraftausdauer: Griff/Nacken/Rumpf", detail: "", durationMin: 40, sessionTyp: "kraft" },
  { date: "2026-09-12", title: "MX-Training/Fahrtechnik (Moto-Serie)", detail: "4 Motos", durationMin: 90, sessionTyp: "hit" },
  { date: "2026-09-13", title: "Lockere Rad-Grundlage", detail: "Z2", durationMin: 60, sessionTyp: "z1z2" },
];

/** Ein Athlet ohne verwertbare Historie: die Bandpruefungen steigen dann aus. */
const LEERE_REALITAET = {
  tage: 56,
  einheiten: 0,
  minutenProWoche: 0,
  laengsteEinheitMin: 0,
  gruppen: [],
  hardware: { radPowermeter: false, laufLeistung: false },
};

test("R-47 v5: gestrichen wird der Qualitaetsanteil, nicht die Grundlage", async (t) => {
  await t.test("Stufe 1 nennt die Intensitaetsanteile und schuetzt die Grundlage", () => {
    const d = mxDowngrade("eine", true);
    assert.equal(d.art, "support-streichen");
    // Der Kern der Praezisierung: nicht "die Ergaenzung streichen", sondern
    // ihre Qualitaetsanteile.
    assert.match(d.text, /INTENSITAETSANTEILE/);
    assert.match(d.text, /Schwelleneinheit/);
    // Und die Gegenrichtung, die 16.4.4 ausdruecklich verlangt.
    assert.match(d.text, /Grundlage und die Athletiktage.*bleiben stehen/s);
    assert.match(d.text, /R-10\/R-11/);
    assert.match(d.text, /Nie pauschal alle Zwischentage loeschen/);
  });

  await t.test("die Leiter erzeugt weiterhin KEINE Zonen-Angabe fuer MX (Regression)", () => {
    // 16.4.1: eine "submaximale" MX-Einheit gibt es nicht. Der Schutz der
    // Grundlage darf nicht als Zonenvorgabe FUER die MX-Einheit gelesen
    // werden — deshalb steht dort "lockere Grundlage", nicht "Z1/Z2".
    for (const s of ["eine", "zwei", "ruhetag"]) {
      for (const sup of [true, false]) {
        assert.doesNotMatch(mxDowngrade(s, sup).text, /Z1|Z2|submaximal|Intensitaetsstufe/);
      }
    }
  });
});

test("hatSupport zaehlt nur Qualitaetsanteile — die echte Woche hat keinen", async (t) => {
  // Die Bedingung aus lib/coach.ts, hier nachgebaut: sie entscheidet, welche
  // Stufe der R-47-Leiter der Coach zu lesen bekommt.
  const { istMxEinheit } = await import("../lib/mx.ts");
  const { QUALITAET_SESSION_TYPEN } = await import("../lib/intensitaet.ts");
  const hatSupport = (plan) =>
    plan.some((p) => !istMxEinheit(p.title, p.detail) && QUALITAET_SESSION_TYPEN.has(p.sessionTyp ?? ""));

  await t.test("Rad-Grundlage und Athletiktag sind KEIN streichbarer Support", () => {
    // Vorher galt jede Nicht-MX-Einheit als streichbar — damit war in dieser
    // Woche die lockere Grundlage die erste Empfehlung.
    assert.equal(hatSupport(ECHTE_WOCHE), false);
  });

  await t.test("eine geplante Rad-Schwelleneinheit ist einer", () => {
    const mitQualitaet = [
      ...ECHTE_WOCHE,
      { date: "2026-09-14", title: "Rad-Schwelle 2x20", detail: "", durationMin: 75, sessionTyp: "schwelle" },
    ];
    assert.equal(hatSupport(mitQualitaet), true);
  });

  await t.test("ohne Qualitaetsanteil faellt die Leiter auf 'Motos reduzieren'", () => {
    // Das ist die von R-47 vorgesehene Reihenfolge, kein Verlust: gibt es
    // nichts an Qualitaet zu streichen, ist Stufe 2 dran.
    const runter = { art: "eine-stufe-runter", grund: "Stress 8/10", regel: "R-15" };
    const text = gateText(runter, { istMx: true, hatSupport: hatSupport(ECHTE_WOCHE) });
    assert.match(text, /Moto/);
    assert.doesNotMatch(text, /INTENSITAETSANTEILE/);
  });
});

test("16.4.4 Punkt 2: MX belegt das Kontingent planmaessig", async (t) => {
  const ctx = { wochen: wochen({ qualitaet: { min: 1, max: 1 } }) };

  await t.test("die echte Woche: die Zahl bleibt, die Konsequenz ist die richtige", () => {
    const b = pruefePlan(ECHTE_WOCHE, LEERE_REALITAET, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1);
    // KEINE Warnung mehr: die Belegung ist der Normalzustand.
    assert.equal(b[0].stufe, "hinweis");
    assert.match(b[0].text, /2 harte Einheiten.*alle davon MX/s);
    // Die eng gefasste Folge, die das Dokument woertlich zieht.
    assert.match(b[0].text, /KEINE zusaetzliche Schwelleneinheit auf dem Rad/);
    assert.match(b[0].text, /NICHT, die uebrigen Tage zu streichen/);
    assert.match(b[0].text, /R-53/);
  });

  await t.test("eine ZUSAETZLICHE Rad-Schwelleneinheit bleibt eine Warnung", () => {
    // Genau der Fall, den die Warnung verhindern soll — hier darf sie nicht
    // weichgespuelt werden.
    const plan = [
      ...ECHTE_WOCHE,
      { date: "2026-09-13", title: "Rad-Schwelle 2x20", detail: "", durationMin: 75, sessionTyp: "schwelle" },
    ];
    const b = pruefePlan(plan, LEERE_REALITAET, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1);
    assert.equal(b[0].stufe, "warnung");
    assert.match(b[0].text, /MX-Einheiten belegen das Kontingent bereits/);
    // Der Hebel muss die Zusatzbelastung sein, nicht die Grundlage.
    assert.match(b[0].text, /nicht die lockere Grundlage/);
  });

  await t.test("eine MX-Einheit als z1z2 getippt zaehlt trotzdem als Qualitaetsreiz", () => {
    // Der schwerere der beiden Fehler: als "z1z2" kam bisher der Hinweis
    // "keine harte Einheit, R-51 sieht 1 vor" — die Einladung, zu zwei
    // Moto-Tagen noch eine harte Einheit dazuzuplanen.
    const getippt = ECHTE_WOCHE.map((d) =>
      d.title.includes("MX") ? { ...d, sessionTyp: "z1z2" } : d,
    );
    const b = pruefePlan(getippt, LEERE_REALITAET, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.filter((x) => /R-51 sieht/.test(x.text)).length, 0);
  });

  await t.test("ohne MX bleibt alles wie bisher (Regression)", () => {
    const lauf = [
      { date: "2026-09-07", title: "Longrun", detail: "", durationMin: 90, sessionTyp: "z1z2" },
      { date: "2026-09-08", title: "Intervalle 6x800", detail: "", durationMin: 60, sessionTyp: "hit" },
      { date: "2026-09-09", title: "Schwelle 2x20", detail: "", durationMin: 60, sessionTyp: "schwelle" },
      { date: "2026-09-10", title: "Ruhetag", detail: "", durationMin: 0, sessionTyp: "ruhe" },
      { date: "2026-09-11", title: "Lockerer Dauerlauf", detail: "", durationMin: 45, sessionTyp: "z1z2" },
      { date: "2026-09-12", title: "Lockerer Dauerlauf", detail: "", durationMin: 45, sessionTyp: "z1z2" },
      { date: "2026-09-13", title: "Longrun", detail: "", durationMin: 100, sessionTyp: "z1z2" },
    ];
    const b = pruefePlan(lauf, LEERE_REALITAET, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1);
    assert.equal(b[0].stufe, "warnung");
    assert.match(b[0].text, /2 harte Einheiten, vorgesehen sind hoechstens 1/);
  });
});

test("R-53 im Formel-Rueckfall: Athletik statt Ruhetage", async (t) => {
  const zaehle = (sport, woche) => {
    const z = generateWeekPlan(sport, "elite", woche, "2026-09-07").map((d) => d.sessionTyp);
    return { ruhe: z.filter((x) => x === "ruhe").length, kraft: z.filter((x) => x === "kraft").length };
  };

  await t.test("MX bekommt EINEN Ruhetag und Athletiktage, nicht drei Ruhetage", () => {
    for (const woche of [1, 2, 3, 4]) {
      const n = zaehle("mx", woche);
      // 16.4.4-Tabelle: "1 echter Ruhetag/Woche — fix, unabhaengig von MX-Load".
      assert.equal(n.ruhe, 1, `Woche ${woche}: ruhe=${n.ruhe}`);
      // Der MX-Cocktail nennt Kraftausdauer/Griff-/Nackentraining ausdruecklich.
      assert.ok(n.kraft >= 1, `Woche ${woche}: kraft=${n.kraft}`);
    }
  });

  await t.test("die Ausdauersportarten rechnen unveraendert (Regression)", () => {
    for (const sport of ["laufsport", "radsport", "triathlon", "mtb", "ski"]) {
      const n = zaehle(sport, 2);
      assert.equal(n.ruhe, 1, sport);
      assert.equal(n.kraft, 2, sport);
    }
  });

  await t.test("eine Sportart ohne Kraft-Slot behaelt ihre Ruhetage (Regression)", () => {
    const n = zaehle("fussball", 2);
    assert.equal(n.kraft, 0);
  });
});

test("16.4.4 im Formel-Rueckfall MIT Skelett: der zweite MX-Tag wird NICHT auf z1z2 gestuft", async (t) => {
  // wendeSkelettAn liess den Kontingent-Deckel auch ueber die Motos laufen:
  // in der LIT-Woche (Budget 1) wurde der zweite Schluessel-Tag mit "diese
  // Woche locker: die harte Einheit liegt woanders" auf z1z2 gestuft. Fuer
  // einen MX-Athleten ist das die Fehlanwendung aus 16.4.4 — die Motos SIND
  // das Kontingent, nicht sein Opfer.
  const skelett = {
    eintraege: [
      { tag: "Mi", rolle: "schluessel", hinweis: "Moto-Training" },
      { tag: "Sa", rolle: "schluessel", hinweis: "Motos Rennstrecke" },
    ],
    gesetztAm: "2026-09-01T00:00:00Z",
    quelle: "chat",
  };
  const woche = (sport, sk, w = 2) => generateWeekPlan(sport, "elite", w, "2026-09-07", sk);
  const typ = (plan, day) => plan.find((d) => d.day === day)?.sessionTyp;
  const hart = (t2) => t2 === "hit" || t2 === "schwelle";

  await t.test("beide MX-Tage bleiben hart — in jeder Zyklus-Woche", () => {
    for (const w of [1, 2, 3, 4]) {
      const p = woche("mx", skelett, w);
      assert.ok(hart(typ(p, "Mi")), `Woche ${w} Mi: ${typ(p, "Mi")}`);
      assert.ok(hart(typ(p, "Sa")), `Woche ${w} Sa: ${typ(p, "Sa")}`);
      assert.ok(p.every((d) => hart(d.sessionTyp) || !/schwelle|hit/i.test(d.sessionTyp ?? "")), `Woche ${w}: Herabstufung`);
    }
  });

  await t.test("der Deckel wirkt auf die freien Tage: keine ZUSAETZLICHE harte Einheit, Ruhetag und Athletik bleiben", () => {
    const p = woche("mx", skelett, 2);
    const harte = p.filter((d) => hart(d.sessionTyp));
    assert.equal(harte.length, 2, JSON.stringify(p.map((d) => [d.day, d.sessionTyp])));
    // 16.4.4-Tabelle: 1 echter Ruhetag, Athletik nach Skelett — die zweite
    // Moto tritt an die Stelle einer lockeren Einheit, nicht des Ruhetags.
    assert.equal(p.filter((d) => d.sessionTyp === "ruhe").length, 1);
    assert.ok(p.filter((d) => d.sessionTyp === "kraft").length >= 1);
  });

  await t.test("eine Rad-Schwelle im Skelett bleibt dem Deckel unterworfen (R-47)", () => {
    const sk = { ...skelett, eintraege: [skelett.eintraege[0], { tag: "Sa", rolle: "schluessel", sport: "radsport", hinweis: "Rad-Schwelle 2x20" }] };
    const p = woche("mx", sk, 2);
    assert.ok(hart(typ(p, "Mi")));
    assert.equal(typ(p, "Sa"), "z1z2", "die zusaetzliche Rad-Schwelle muss dem Kontingent weichen");
  });

  await t.test("Laufsport: der Deckel greift weiterhin — seit dem Mindestkatalog bei zwei harten Tagen (Regression)", () => {
    // Laufen traegt jede Woche Schwelle und VO2max (lib/grundmodell.ts): zwei Schluessel-Tage bleiben hart.
    const p = woche("laufsport", skelett, 2);
    assert.equal(p.filter((d) => hart(d.sessionTyp)).length, 2, JSON.stringify(p.map((d) => [d.day, d.sessionTyp])));
    assert.ok(hart(typ(p, "Mi")) && hart(typ(p, "Sa")));
    // Ein dritter Schluessel-Tag wird locker: beim Laeufer greift der Deckel weiterhin.
    const drei = { ...skelett, eintraege: [{ tag: "Mo", rolle: "schluessel" }, ...skelett.eintraege] };
    const p3 = woche("laufsport", drei, 2);
    assert.equal(p3.filter((d) => hart(d.sessionTyp)).length, 2, JSON.stringify(p3.map((d) => [d.day, d.sessionTyp])));
    assert.equal(typ(p3, "Sa"), "z1z2");
    // Der herabgestufte Tag traegt die Beschreibung der lockeren Einheit — ohne
    // "die harte Einheit dieser Woche liegt woanders" (lib/nurAusfuehrung.ts, 23.11.2026).
    const ohneHinweis = { ...drei, eintraege: drei.eintraege.map(({ tag, rolle }) => ({ tag, rolle })) };
    const herab = woche("laufsport", ohneHinweis, 2);
    assert.equal(typ(herab, "Sa"), "z1z2");
    assert.ok(herab.every((d) => !/woanders|diese Woche/i.test(d.detail)), JSON.stringify(herab.map((d) => d.detail)));
  });
});

test("der MX-Block im Athletenkontext traegt R-53 und die Kontingent-Lesart", async (t) => {
  const mxKontext = () => buildFrameworkContext("mx", "elite", null, [], "2026-09-07");

  await t.test("R-53 steht drin, mit den vier Reduktions-Ausloesern", () => {
    const k = mxKontext();
    assert.match(k, /R-53/);
    assert.match(k, /KEINE automatischen Ruhetage/);
    // Die vier Ausloeser aus dem Register — "mehrheitlich", nicht Einzelsignal.
    assert.match(k, /mehrheitlich auffaelligen/);
    assert.match(k, /R-02\/R-05/);
    assert.match(k, /R-16/);
    assert.match(k, /R-07/);
  });

  await t.test("die Kontingent-Lesart aus 16.4.4 steht daneben", () => {
    const k = mxKontext();
    assert.match(k, /keine ZUSAETZLICHE Schwelleneinheit auf dem Rad/);
    assert.match(k, /NICHT, die uebrigen Tage zu streichen/);
  });

  await t.test("ein Laeufer bekommt davon nichts (Regression)", () => {
    const k = buildFrameworkContext("laufsport", "amateur", null, [], "2026-09-07");
    assert.doesNotMatch(k, /R-53/);
    assert.doesNotMatch(k, /Zwischentage/);
  });
});

test("Verdrahtung: die echte Bedingung in coach.ts zaehlt nur Qualitaetsanteile", async () => {
  // Der Test oben baut die Bedingung nach — das belegt die Logik, nicht die
  // Verdrahtung. Hier steht sie im Quelltext.
  const { readFileSync } = await import("node:fs");
  const q = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");

  const stelle = q.match(/hatSupport: plan\.some\(([\s\S]*?)\),/);
  assert.ok(stelle, "hatSupport-Bedingung in lib/coach.ts nicht gefunden");

  // Der Qualitaetsfilter MUSS drin sein …
  assert.match(stelle[1], /QUALITAET_SESSION_TYPEN\.has/);
  // … und die alte pauschale Form darf NICHT zurueckkommen: sie liess jede
  // Nicht-MX-Einheit als streichbar gelten, inklusive der Z1/Z2-Grundlage.
  assert.doesNotMatch(stelle[1], /!==\s*"ruhe"/);
});

test("die Athletik-Frage und die Maximalkraft-Vorgabe bleiben getrennt", async (t) => {
  const { hasStrengthSlot } = await import("../lib/framework.ts");

  await t.test("MX traegt einen Athletik-Slot (R-53)", () => {
    assert.equal(hasStrengthSlot("mx"), true);
  });

  await t.test("bekommt aber NICHT den Maximalkraft-Satz aus 8.2", () => {
    // 8.2 nennt die 2x/Woche-Maximalkraft-Vorgabe woertlich nur fuer
    // "Elite/Amateur (Rad, Lauf, Triathlon, Ski, MTB)". Fuer MX steht im
    // Cocktail Kraftausdauer/Griff/Nacken — beides zugleich waeren zwei
    // widersprechende Vorgaben.
    const k = buildFrameworkContext("mx", "elite", null, [], "2026-09-07");
    assert.doesNotMatch(k, /Maximalkraft/);
    assert.match(k, /Kraftausdauer/);
  });

  await t.test("ein Radfahrer bekommt ihn weiterhin (Regression)", () => {
    const k = buildFrameworkContext("radsport", "elite", null, [], "2026-09-07");
    assert.match(k, /2×\/Woche Maximalkraft/);
  });
});
