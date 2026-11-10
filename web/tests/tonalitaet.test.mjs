// Abschnitt 7 des Anforderungsdokuments, als Messung statt als Stilrichtlinie.
//
// Der Implementierungs-Auftrag verlangt das woertlich: "Abschnitt 7 ist
// messbar formuliert (siehe der genannte Test: zwei Wochenplaene desselben
// Athleten nebeneinanderlegen) — bitte diesen Test tatsaechlich als Teil der
// Qualitaetssicherung einbauen, nicht nur als Stilrichtlinie verstehen."
//
// DIE NEGATIVKONTROLLE IST DER WICHTIGERE TEIL. Eine Aehnlichkeitsmessung, die
// nur beweist, dass sie zwei identische Texte erkennt, ist wertlos — jede tut
// das. Was sie taugt, entscheidet sich daran, ob sie bei ECHTEN Plaenen
// schweigt. Die Fixtures unten sind deshalb zwei zusammenhaengende Wochen aus
// der Produktionsdatenbank, wortgleich uebernommen; geaendert ist nur der
// Vorname des Athleten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  normalisiereBegruendung,
  pruefeTonalitaet,
  textAehnlichkeit,
  SCHWELLE_HINWEIS,
} from "../lib/tonalitaet.ts";
import { pruefePlan } from "../lib/planSanity.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
// Die echte Form aus lib/trainingsRealitaet.ts — eine erfundene waere hier
// gefaehrlich, weil pruefePlan bei einheiten === 0 frueh aussteigt und damit
// jede Fixture "funktionieren" wuerde.
const LEER = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
const ton = (b) => b.filter((x) => x.art === "tonalitaet");

// ── ECHTE PRODUKTIONSDATEN, 17.-23.08. ────────────────────────────────────
const WOCHE_A = [
  {
    date: "2026-08-17",
    sessionTyp: "ruhe",
    detail:
      "Vollständiger Ruhetag nach Linden (91.8 km/198 Min am Sonntag mit Ø 151 bpm) - kein Training, auch keine kurze Aktivierung. Load Ratio 1.4, Form seit 4 Tagen fallend (-6) und Volumensprung +67% vs. Vorwoche verlangen jetzt echte Erholung statt Ersatztraining.",
  },
  {
    date: "2026-08-18",
    sessionTyp: "z1z2",
    detail:
      "MX heute nicht möglich, nur Rad: ca. 85-90 Min Z1/Z2. 5 Min Einrollen, 75-80 Min gleichmässig sehr locker (Zielkadenz 85-95 U/min, Ø Puls 125-140 bpm, flaches Terrain), 5 Min Ausrollen. Reine aerobe Regeneration, kein Tempoanteil.",
  },
  {
    date: "2026-08-19",
    sessionTyp: "kraft",
    detail:
      "Ca. 25-28 Min, moderate bis niedrige Intensität im Wiederaufbau nach Linden. Aufwärmen 5 Min Mobilisation. Hauptteil: 3 Übungen Griff-/Nacken-/Rumpffokus (Suitcase Carry, Pallof Press, Plank-Varianten), 2-3 Sätze à 30 Sek Haltezeit bzw. 8 Wdh, Pausen 90 Sek zwischen Sätzen.",
  },
  {
    date: "2026-08-21",
    sessionTyp: "z1z2",
    detail:
      "Rad locker, 60 Min Z1/Z2: 5 Min Einrollen, 50 Min gleichmässig locker Ø Puls 130-145 bpm (an deine Rad-locker-Realität von median 119 bpm/60 Min angelehnt, hier am oberen Rand da Wiederaufbau nach Linden), Zielkadenz 85-95 U/min zur Entlastung der Beinmuskulatur, 5 Min Ausrollen.",
  },
  {
    date: "2026-08-22",
    sessionTyp: "schwelle",
    detail:
      "Moto-Serie, ca. 70 Min gesamt: 15 Min Einfahren/Aufwärmen locker, dann 3 Motos à 15 Min mit 8-10 Min Pause dazwischen - Fokus Linienführung und Sprungtechnik, submaximale Intensität (RPE 6-7), kein Renntempo. Aufbau Richtung Roggenburg (30.08., in 8 Tagen), bewusst moderat gehalten wegen Load Ratio 1.34 und fallender Form nach Linden.",
  },
];

// ── DIESELBEN ZWEI WOCHEN, 24.-30.08. ─────────────────────────────────────
const WOCHE_B = [
  {
    date: "2026-08-24",
    sessionTyp: "ruhe",
    detail: "Fixer Wochenstart-Ruhetag laut deiner Wochenstruktur (Mo=Ruhetag).",
  },
  {
    date: "2026-08-25",
    sessionTyp: "schwelle",
    detail:
      "MX-Technik als Moto-Serie, ca. 45 Min: 3 Motos à 12-15 Min mit 6-8 Min Pause, Fokus Linienführung/Kurventechnik, submaximal (RPE 6). Danach vollständige Mahlzeit mit Kohlenhydraten UND Protein (z.B. Reis mit Hühnchen/Fisch plus Gemüse) - dein Di-Nachmittag ist frei, nutz den Abstand für Regeneration.",
  },
  {
    date: "2026-08-26",
    sessionTyp: "kraft",
    detail:
      "Ca. 40 Min, Griff/Nacken/Rumpf-Fokus für die MX-Strecke. 10 Min Aufwärmen (Mobilisation Schulter/Nacken, Rumpfaktivierung), Hauptteil 25 Min als Zirkel: 3 Runden à 8 Min mit 45 Sek Belastung/15 Sek Wechsel - Griffkraft, Nacken, Rumpf. Kein Maximalkraft-Versuch, Ziel ist Haltearbeit statt letzte Wiederholung.",
  },
  {
    date: "2026-08-28",
    sessionTyp: "z1z2",
    detail:
      "Rad locker, 60 Min Z1/Z2 als Taper-Einheit vor Roggenburg (30.08., in 2 Tagen): 10 Min Einrollen, dann 40 Min ruhige Grundlage (Ø Puls 130-145 bpm), darin nach 20 Min 3 kurze Aktivierungen à 20 Sek mit erhöhter Trittfrequenz (100-110 U/min). Bewusst keine Härte: Taper-Logik für deinen B-Wettkampf — Frische konservieren, nicht Reize setzen.",
  },
  {
    date: "2026-08-29",
    sessionTyp: "z1z2",
    detail:
      "Anreisetag, kurze Aktivierung/Fahrtechnik-Schärfung ca. 35 Min, submaximal. Fueling-Protokoll für morgen: heute noch Bananen/Reiswaffeln/Riegel/Sportgetränk einkaufen. Morgen ab spätestens 11 Uhr alle 45-60 Min 60-90g KH/h, zusätzlich Natrium am oberen Richtwert 300-700mg/h wegen deines hohen Schweissverlusts.",
  },
];

test("ECHTE Plaene loesen den Test nicht aus", async (t) => {
  const urteil = pruefeTonalitaet(WOCHE_B, WOCHE_A);

  await t.test("genug Paare fuer ein Urteil", () => {
    assert.ok(urteil.paare >= 3, `nur ${urteil.paare} Paare — der Test kann nichts aussagen`);
    assert.notEqual(urteil.wert, null, "sonst prueft der Test unten nichts");
  });

  await t.test("und der Wert liegt klar unter der Schwelle", () => {
    // Ueber ALLE Wochenpaare der vier Produktionskonten gemessen, mit genau
    // dieser Funktion: hoechster Wert 0.120. Reisst dieser Test, hat entweder
    // die Normalisierung ihre Wirkung verloren oder jemand hat die Schwelle
    // gesenkt, ohne gegen echte Daten zu pruefen.
    assert.ok(
      urteil.wert < SCHWELLE_HINWEIS,
      `echte Plaene ergeben ${urteil.wert?.toFixed(3)} — das waere ein Fehlalarm`,
    );
  });

  await t.test("kein Befund aus pruefePlan", () => {
    assert.equal(ton(pruefePlan(WOCHE_B, LEER, { vorwoche: WOCHE_A })).length, 0);
  });
});

test("ein Baustein-Generator wird erkannt", async (t) => {
  // Derselbe Text, andere Zahlen — genau das Muster, das Abschnitt 7 als
  // Warnsignal benennt: "wenn die Begruendungstexte bis auf die Zahlen fast
  // identisch sind".
  const baustein = (typ, tag, min, puls) => ({
    date: `2026-08-${tag}`,
    sessionTyp: typ,
    detail: `Einheit im ${typ}-Bereich. Halte die Intensität konsequent im Zielbereich, damit der Reiz dort ankommt, wo er hingehört. Zielpuls ${puls} bpm über ${min} Minuten. Achte auf ein gleichmässiges Tempo und eine saubere Ausführung.`,
  });
  const a = [baustein("z1z2", 17, 90, "135-148"), baustein("schwelle", 19, 60, "165-172"), baustein("hit", 21, 45, "175-182")];
  const b = [baustein("z1z2", 24, 110, "138-152"), baustein("schwelle", 26, 70, "168-175"), baustein("hit", 28, 50, "178-186")];

  const urteil = pruefeTonalitaet(b, a);

  await t.test("nahezu wortgleich nach Abzug der Zahlen", () => {
    assert.ok(urteil.wert > 0.9, `nur ${urteil.wert?.toFixed(3)}`);
  });

  await t.test("und meldet eine Warnung, keinen blossen Hinweis", () => {
    const befunde = ton(pruefePlan(b, LEER, { vorwoche: a }));
    assert.equal(befunde.length, 1);
    assert.equal(befunde[0].stufe, "warnung");
    assert.match(befunde[0].text, /wiederholen sich/);
    assert.match(befunde[0].text, /nachdem alle Zahlen entfernt wurden/);
  });

  await t.test("der Befund haengt an keinem einzelnen Tag", () => {
    // Er betrifft den Plan als Ganzes. Ein Datum daran wuerde nahelegen, es
    // reiche, diesen einen Tag umzuschreiben.
    assert.equal(ton(pruefePlan(b, LEER, { vorwoche: a }))[0].datum, undefined);
  });
});

test("DER FEHLALARM, an dem eine naive Messung scheitert", async (t) => {
  // Ein Session-Typ, der k-mal pro Woche vorkommt, erzeugt k**2 Paare. Ein
  // Median ueber ALLE Paare wird davon dominiert — und lockere Fuellertage
  // klingen zwangslaeufig aehnlich, auch in einem tadellosen Plan.
  const locker = (tag, min) => ({
    date: `2026-08-${tag}`,
    sessionTyp: "z1z2",
    detail: `Locker in Zone 1 bis 2, rund ${min} Minuten. Gleichmässig bleiben, die Intensität konsequent niedrig halten, Zielkadenz beachten und am Ende ruhig ausrollen.`,
  });
  const schluessel = (tag, text) => ({ date: `2026-08-${tag}`, sessionTyp: "schwelle", detail: text });

  const a = [
    locker(17, 60),
    locker(18, 70),
    locker(19, 55),
    locker(20, 65),
    schluessel(21, "Schwelleneinheit. Nach deinem Test vom 12.07. liegt die Zielpace bei 4:52 bis 5:04 pro Kilometer — heute drei Blöcke à zwölf Minuten, dazwischen drei Minuten locker traben."),
  ];
  const b = [
    locker(24, 62),
    locker(25, 72),
    locker(26, 58),
    locker(27, 68),
    schluessel(28, "Schwelleneinheit. Der Wettkampf ist in neunzehn Tagen, deshalb heute erstmals über zwei Stunden Gesamtdauer mit einem harten Block am Ende, wenn die Beine schon müde sind."),
  ];

  await t.test("vier gleichfoermige Fuellertage dominieren die Paare", () => {
    const u = pruefeTonalitaet(b, a);
    assert.equal(u.paare, 17, "16 Paare aus dem lockeren Typ, 1 aus der Schluesseleinheit");
    assert.equal(u.beispiel.wert, 1, "die Fuellertage SIND wortgleich, das wird auch gesehen");
  });

  await t.test("trotzdem kein Befund — pro Typ zaehlt EIN Wert", () => {
    // Ein Generator, der Bausteine einsetzt, tut das in ALLEN Typen. Eine
    // legitim monotone Einheitenart nur in einer.
    assert.equal(ton(pruefePlan(b, LEER, { vorwoche: a })).length, 0);
  });

  await t.test("sind BEIDE Typen Bausteine, meldet er sehr wohl", () => {
    const b2 = [...b.slice(0, 4), schluessel(28, a[4].detail.replace("12.07.", "19.07.").replace("zwölf", "vierzehn"))];
    assert.equal(ton(pruefePlan(b2, LEER, { vorwoche: a })).length, 1);
  });

  await t.test("bei nur EINEM Session-Typ wird gar nicht geurteilt", () => {
    // Dann gibt es keine zweite Meinung, und ein monotoner Athlet wuerde
    // dauerhaft gemeldet, ohne dass etwas falsch waere.
    const u = pruefeTonalitaet([locker(24, 60), locker(25, 70)], [locker(17, 60), locker(18, 70)]);
    assert.equal(u.wert, null);
    assert.ok(u.paare >= 3, "Paare gibt es genug — es fehlt die Typenvielfalt");
  });
});

test("die Ausnahmen aendern das Urteil nicht — sie werden gar nicht erst gezaehlt", async (t) => {
  // Statt zu pruefen, dass eine Woche NUR aus Ruhetagen kein Urteil ergibt
  // (das waere auch ohne die Ausnahme so, mangels Typenvielfalt), wird hier
  // geprueft: identische Ruhetage/Fixtermine/gepinnte Zeilen an eine saubere
  // Woche gehaengt lassen Wert UND Paarzahl unveraendert.
  const basis = pruefeTonalitaet(WOCHE_B, WOCHE_A);
  const anhaengen = (woche, extra) => [...woche, ...extra];

  await t.test("ein Ruhetag ist jede Woche derselbe", () => {
    // Woertlich aus der Produktionsdatenbank, dort mit Aehnlichkeit 1.000.
    const r = (tag) => ({ date: `2026-09-${tag}`, sessionTyp: "ruhe", detail: "Fest vereinbarter Ruhetag — komplett frei, kein Ersatztraining und keine kurze Aktivierung, damit die Erholung wirklich stattfindet." });
    const u = pruefeTonalitaet(anhaengen(WOCHE_B, [r("01"), r("02")]), anhaengen(WOCHE_A, [r("03"), r("04")]));
    assert.deepEqual([u.wert, u.paare], [basis.wert, basis.paare]);
  });

  await t.test("ein R-35-Fixtermin MUSS jede Woche gleich dastehen", () => {
    // Sein Wegfallen ist der Vertrauensbruch, nicht seine Wiederholung.
    const f = (tag) => ({ date: `2026-09-${tag}`, sessionTyp: "fix", detail: "Social Ride mit der Gruppe wie jede Woche, rund zwei Stunden im lockeren Grundlagenbereich, Treffpunkt wie immer." });
    const u = pruefeTonalitaet(anhaengen(WOCHE_B, [f("01"), f("02")]), anhaengen(WOCHE_A, [f("03"), f("04")]));
    assert.deepEqual([u.wert, u.paare], [basis.wert, basis.paare]);
  });

  await t.test("eine vom Athleten vereinbarte Zeile ist seine Ansage, nicht die Formulierung des Coachs", () => {
    const p = (tag) => ({ date: `2026-09-${tag}`, sessionTyp: "z1z2", pinned: true, detail: "Lockere Runde mit dem Verein, immer gleich, so wie ich es mit dir abgemacht habe und ausdruecklich behalten will." });
    const u = pruefeTonalitaet(anhaengen(WOCHE_B, [p("01"), p("02")]), anhaengen(WOCHE_A, [p("03"), p("04")]));
    assert.deepEqual([u.wert, u.paare], [basis.wert, basis.paare]);
  });

  await t.test("die grob geplanten Tage 8-14 haben gar keinen Begruendungstext", () => {
    // Sie sollen laut Prompt "hoechstens ein kurzer Satz" sein — wortgleich
    // sind sie damit fast zwangslaeufig, und es gibt nichts zu bewerten.
    const g = (tag) => ({ date: `2026-09-${tag}`, sessionTyp: "z1z2", detail: "Longrun, ca. 100 Min locker." });
    const u = pruefeTonalitaet(anhaengen(WOCHE_B, [g("01"), g("02")]), anhaengen(WOCHE_A, [g("03"), g("04")]));
    assert.deepEqual([u.wert, u.paare], [basis.wert, basis.paare]);
  });

  await t.test("die Mindestlaenge zaehlt Woerter NACH der Normalisierung", () => {
    // Eine Rohlaenge enthaelt die Zahlen, die die Messung gerade entfernt.
    // Gemessen: 60 Rohzeichen ergaben 7-8 Bigramme, und dort ist der kleinste
    // moegliche Dice-Schritt schon 0.14 — die Schwelle waere mit zwei zufaellig
    // gemeinsamen Wortpaaren gerissen.
    const kurz = (tag, typ, txt) => ({ date: `2026-09-${tag}`, sessionTyp: typ, detail: txt });
    const u = pruefeTonalitaet(
      [kurz("01", "z1z2", "Puls unter 140 bpm, flaches Terrain wählen."), kurz("02", "schwelle", "3x8 Min an der Schwelle, 3 Min Pause.")],
      [kurz("03", "z1z2", "Puls unter 135 bpm, welliges Terrain meiden."), kurz("04", "schwelle", "4x6 Min an der Schwelle, 2 Min Pause.")],
    );
    assert.equal(u.wert, null, "zu kurz fuer eine Aussage");
  });

  await t.test("Deload und Taper werden nicht geprueft", () => {
    // Dort ist der Text sachlich enger ("Umfang zuruecknehmen, Frische
    // konservieren") und aehnelt sich zwangslaeufig — dieselbe Schranke wie
    // bei der Kontinuitaets- und der Intensitaetspruefung.
    const baustein = (typ, tag) => ({
      date: `2026-08-${tag}`,
      sessionTyp: typ,
      detail: `Einheit im ${typ}-Bereich. Halte die Intensität konsequent im Zielbereich, damit der Reiz dort ankommt, wo er hingehört. Achte auf ein gleichmässiges Tempo und eine saubere Ausführung.`,
    });
    const a = [baustein("z1z2", 17), baustein("schwelle", 19), baustein("hit", 21)];
    const b = [baustein("z1z2", 24), baustein("schwelle", 26), baustein("hit", 28)];
    assert.equal(ton(pruefePlan(b, LEER, { vorwoche: a })).length, 1, "ohne Grund meldet er");
    assert.equal(ton(pruefePlan(b, LEER, { vorwoche: a, wechselGrund: "Taper" })).length, 0);
  });
});

test("die Normalisierung nimmt weg, was sich ohnehin unterscheidet", async (t) => {
  await t.test("Zahlen samt Einheit", () => {
    const s = normalisiereBegruendung("Zielpuls 135-148 bpm über 90 Minuten, 12.5 km, 300W.");
    assert.doesNotMatch(s, /\d/);
    assert.match(s, /zielpuls/);
  });

  await t.test("Wochentage", () => {
    // Sie wechseln von Woche zu Woche, ohne dass der Coach dafuer etwas
    // geleistet haette — sie wuerden zwei gleiche Texte kuenstlich trennen.
    assert.equal(
      normalisiereBegruendung("Nach deinem Longrun am Samstag."),
      normalisiereBegruendung("Nach deinem Longrun am Dienstag."),
    );
  });

  await t.test("nur die Zahlen zu tauschen macht einen Text nicht individuell", () => {
    const a = "Longrun im Grundlagenbereich. Halte die Intensität niedrig. Zielpuls 135-148 bpm, 90 Minuten.";
    const b = "Longrun im Grundlagenbereich. Halte die Intensität niedrig. Zielpuls 138-152 bpm, 110 Minuten.";
    assert.equal(textAehnlichkeit(normalisiereBegruendung(a), normalisiereBegruendung(b)), 1);
  });

  await t.test("zwei echte Beobachtungen dagegen teilen fast nichts", () => {
    const a = "Longrun. Nach deinem Schwellentest am 12.07. liegt die Zielpace bei 5:12-5:24 min/km, bleib klar darüber.";
    const b = "Longrun. Der Wettkampf ist in 19 Tagen, deshalb heute erstmals über zwei Stunden mit Gel ab Minute 45.";
    assert.ok(textAehnlichkeit(normalisiereBegruendung(a), normalisiereBegruendung(b)) < 0.2);
  });
});

test("ohne Vergleichsgrundlage schweigt der Test", async (t) => {
  await t.test("ein neuer Athlet hat keine Vorwoche", () => {
    assert.equal(ton(pruefePlan(WOCHE_B, LEER, {})).length, 0);
    assert.equal(ton(pruefePlan(WOCHE_B, LEER, { vorwoche: [] })).length, 0);
  });

  await t.test("unter drei Paaren entscheidet ein Zufall", () => {
    const eins = [{ date: "2026-08-24", sessionTyp: "z1z2", detail: WOCHE_B[3].detail }];
    const u = pruefeTonalitaet(eins, [{ date: "2026-08-17", sessionTyp: "z1z2", detail: WOCHE_B[3].detail }]);
    assert.equal(u.wert, null);
    assert.equal(u.paare, 1);
  });
});

test("der Befund loest KEINEN zweiten Modellaufruf aus", async (t) => {
  const s = lies("../lib/planRoll.ts");

  await t.test("tonalitaet steht nicht im kritisch-Filter", () => {
    // DER GRUND, und er ist teuer erkauft: der Befund wird ueber das ganze
    // Fenster gerechnet, der Zweitversuch darf aber nur die angeforderten
    // Tage schreiben. Von rund sieben messbaren Tagen sind sechs aus
    // frueheren Laeufen und unantastbar — nachgestellt bewegt sich der Median
    // nach der Nachbesserung nicht (1.000 vorher wie nachher). Er wuerde also
    // JEDEN TAG einen vollen Aufruf kosten, den kein Tag aufloesen kann.
    const i = s.indexOf("const kritisch");
    assert.ok(i > 0);
    assert.doesNotMatch(s.slice(i, i + 300), /b\.art === "tonalitaet"/);
  });

  await t.test("und die Begruendung dafuer steht im Code", () => {
    assert.match(s, /TONALITAET STEHT HIER BEWUSST NICHT DRIN/);
  });
});

test("beide Aufrufer reichen den Text durch", async (t) => {
  // Ohne detail/pinned im Kontext laeuft die Pruefung ins Leere, ohne dass
  // irgendwo ein Fehler entstuende — sie faende schlicht nie Paare.
  for (const [name, pfad] of [
    ["/plan", "../app/plan/page.tsx"],
    ["die taegliche Rollplanung", "../lib/planRoll.ts"],
  ]) {
    await t.test(`${name}: die vergangenen Planzeilen gehen in den Kontext`, () => {
      assert.match(lies(pfad), /baueWochenKontext\(\{[\s\S]{0,700}vergangen/, pfad + ": keine vergangenen Planzeilen");
    });
  }

  await t.test("und der Kontext reicht sie als vorwoche MIT Text und Pin durch", () => {
    const s = lies("../lib/planPruefKontext.ts");
    const i = s.indexOf("vorwoche:");
    assert.ok(i > 0, "kein vorwoche im gemeinsamen Kontext");
    const block = s.slice(i, i + 700);
    for (const feld of ["title", "detail", "pinned"]) {
      assert.match(block, new RegExp(feld + ":"), feld + " fehlt in vorwoche");
    }
  });

  await t.test("und BEIDE Seiten tragen pinned", () => {
    // Die Ausnahme wirkte zuerst nur halb: `PruefbarerTag` hatte gar kein
    // pinned, also ging eine gepinnte Zeile der AKTUELLEN Woche trotzdem in
    // die Messung ein — und `plan as TonTag[]` macht daraus stillschweigend
    // undefined, ohne dass TypeScript etwas meldet.
    assert.match(lies("../lib/planSanity.ts"), /watchSport\?: string \| null;[\s\S]{0,600}pinned\?: boolean \| null;\n\};/);
    assert.match(lies("../lib/planner.ts"), /pinned\?: boolean \| null;/);
    assert.match(lies("../lib/plan.ts"), /pinned: w\.pinned,/);
    assert.match(lies("../app/plan/page.tsx"), /pinned: p\.pinned,/);
  });
});
