// Abschnitt 4.1 (Fassung v5) — R-41 und R-43.
//
// Der Kern des Abschnitts in einem Satz: die Sport-Cocktails definieren HIT
// und LIT PRO SPORTART, und fuer einen Mehrsport-Athleten fehlte die Regel,
// die verhindert, dass mehrere Disziplinen in derselben Woche gleichzeitig auf
// HIT stehen. Ein HIT-Reiz belastet systemisch, unabhaengig von der
// Muskelgruppe — "Rad-Schwelle" ist muskuloskelettal schonender als
// "Lauf-Schwelle", systemisch aber genauso fordernd.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  disziplinenVon,
  istMehrsport,
  kontingent,
  mehrsportRegeln,
  pruefeMehrsportWoche,
} from "../lib/mehrsport.ts";
import { mxFensterFuer } from "../lib/planPruefKontext.ts";

const tag = (date, sessionTyp, watchSport, title = "Einheit") => ({ date, title, sessionTyp, watchSport });

test("wer gilt als Mehrsport-Athlet", async (t) => {
  await t.test("Triathlon IMMER — er ist drei Disziplinen", () => {
    assert.equal(istMehrsport("triathlon", []), true);
    assert.deepEqual(disziplinenVon("triathlon", []), ["running", "cycling", "swimming"]);
  });

  await t.test("Hybrid ueber die Zweitsportarten", () => {
    assert.equal(istMehrsport("laufsport", ["radsport"]), true);
    assert.deepEqual(disziplinenVon("laufsport", ["radsport"]), ["running", "cycling"]);
  });

  await t.test("eine Sportart ist kein Mehrsport (Regression)", () => {
    assert.equal(istMehrsport("laufsport", []), false);
    assert.equal(mehrsportRegeln({ sport: "laufsport", level: "amateur", disziplinen: ["running"], mehrsport: false, blockwoche: false }), "");
  });

  await t.test("Fussball + Kraft zaehlt als Mehrsport, auch ohne Uhr-Disziplin", () => {
    // Die Koordinationsregel gilt trotzdem — nur die Erhaltungsdosis-Pruefung
    // braucht die Abbildung auf eine Uhr-Disziplin.
    assert.equal(istMehrsport("fussball", ["fitness"]), true);
    assert.deepEqual(disziplinenVon("fussball", ["fitness"]), []);
  });
});

test("R-41: das Kontingent gilt fuer die SUMME", async (t) => {
  const basis = { sport: "laufsport", level: "amateur", mehrsport: true, disziplinen: ["running", "cycling"] };

  await t.test("ohne Ausdauerkern (Hyrox) traegt eine LIT-Woche EINE harte Einheit, die Blockwoche drei", () => {
    assert.equal(kontingent("amateur", false, null, "hyrox"), 1);
    assert.equal(kontingent("amateur", true, null, "hyrox"), 3);
  });

  await t.test("mit Ausdauerkern der Mindestkatalog nach Wochenstunden — Masters hoechstens zwei", () => {
    assert.equal(kontingent("amateur", false, 8.5, "laufsport"), 3, "6-10 h: 2-3");
    assert.equal(kontingent("amateur", false, 4, "laufsport"), 2);
    assert.equal(kontingent("amateur", false, 8.5, "laufsport", 2), 2, "Masters: dieselbe Zahl wie die Masters-Zeile");
    assert.equal(kontingent("amateur", false, 12, "triathlon", 2), 2);
  });

  await t.test("Einsteiger sind gedeckelt, auch in einer formalen Blockwoche (R-03)", () => {
    assert.equal(kontingent("einsteiger", true), 1);
  });

  // DIE ZAEHLUNG SELBST LIEGT NICHT MEHR HIER, sondern in
  // pruefeQualitaetsreize (lib/planSanity.ts) — dort gilt sie seit R-51 fuer
  // ALLE Athleten, nicht nur fuer Mehrsport.
  //
  // Der Grund war ein WIDERSPRUCH in Produktion: fuer dasselbe Konto und
  // dieselbe Woche meldete diese Datei "2 harte Einheiten, die Woche traegt 1",
  // waehrend /plan gar nichts zeigte. Ursache: zwei verschiedene Ausnahmen
  // fuer denselben Wettkampf — hier faellt er nur aus der ZAEHLUNG, dort wird
  // die Wettkampfwoche GANZ uebersprungen. Eine Regel, zwei Urteile.
  await t.test("die Ueberschreitung meldet diese Datei nicht mehr", () => {
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-20", "hit", "running"), tag("2026-08-22", "z1z2", "cycling")],
      { ...basis, blockwoche: false },
    );
    assert.equal(b.filter((x) => /Kontingent/.test(x.text)).length, 0, JSON.stringify(b));
  });

  await t.test("aber die Zahl steht weiter im Kontext, damit der Coach sie beim Planen kennt", () => {
    // Laufen plant kontinuierlich (lib/grundmodell.ts): auch ohne Wochenstunden mindestens zwei.
    assert.match(mehrsportRegeln({ ...basis, blockwoche: false }), /Kontingent harte Einheiten: 2/);
    assert.match(mehrsportRegeln({ ...basis, blockwoche: false, wochenstunden: 8.5 }), /Kontingent harte Einheiten: 3/);
    assert.match(mehrsportRegeln({ ...basis, blockwoche: false, wochenstunden: 8.5, hartTageMax: 2 }), /Kontingent harte Einheiten: 2/);
    const hyrox = { ...basis, sport: "hyrox" };
    assert.match(mehrsportRegeln({ ...hyrox, blockwoche: false }), /Kontingent harte Einheiten: 1/);
    assert.match(mehrsportRegeln({ ...hyrox, blockwoche: true }), /Kontingent harte Einheiten: 3/);
  });

  await t.test("Verdrahtung: der Coach-Kontext gibt den Masters-Deckel mit", () => {
    const c = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
    // Seit dem 17.11.2026 auch die Blockphase von Rad/MTB (dort das Kontingent des Blockmodells).
    assert.match(c, /mehrsportRegeln\(\{[\s\S]{0,200}hartTageMax,\n\s*blockmodell: blockmodellHeute,\n\s*\}\)/);
    assert.match(c, /pruefeMehrsportWoche\([\s\S]{0,400}wochenstunden: profile\.weeklyGoalHours, hartTageMax, blockmodell: blockmodellHeute \}/);
  });

  await t.test("Kraft zaehlt NICHT ins Kontingent", () => {
    // Woertlich: Kraft zaehlt "ueber ihre TSS-Naeherung mit in die GESAMTLAST,
    // nicht separat" — also nicht in die Zaehlung der Qualitaets-Slots.
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-18", "kraft", "strength"), tag("2026-08-20", "kraft", "strength"), tag("2026-08-22", "z1z2", "cycling")],
      { ...basis, blockwoche: false },
    );
    assert.equal(b.filter((x) => /Kontingent/.test(x.text)).length, 0, JSON.stringify(b));
  });

  await t.test("ein Wettkampf zaehlt auch nicht mit", () => {
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-23", "wettkampf", "running"), tag("2026-08-20", "z1z2", "cycling")],
      { ...basis, blockwoche: false },
    );
    assert.equal(b.filter((x) => /Kontingent/.test(x.text)).length, 0, JSON.stringify(b));
  });
});

test("R-41: nur EINE fuehrende Disziplin — ausser bei Triathlon", async (t) => {
  const zweiDisziplinenHart = [
    tag("2026-08-17", "schwelle", "running"),
    tag("2026-08-20", "hit", "cycling"),
    tag("2026-08-22", "z1z2", "running"),
  ];

  await t.test("Hybrid: harte Einheiten in zwei Disziplinen schlagen an", () => {
    const b = pruefeMehrsportWoche(zweiDisziplinenHart, {
      sport: "laufsport",
      level: "amateur",
      blockwoche: true,
      mehrsport: true,
      disziplinen: ["running", "cycling"],
    });
    const d = b.filter((x) => /Disziplinen gleichzeitig/.test(x.text));
    assert.equal(d.length, 1, JSON.stringify(b));
    assert.match(d[0].text, /running, cycling/);
  });

  await t.test("Triathlon ist die Ausnahme — verteilen ist dort richtig", () => {
    const b = pruefeMehrsportWoche(zweiDisziplinenHart, {
      sport: "triathlon",
      level: "amateur",
      blockwoche: true,
      mehrsport: true,
      disziplinen: ["running", "cycling", "swimming"],
    });
    assert.equal(b.filter((x) => /Disziplinen gleichzeitig/.test(x.text)).length, 0, JSON.stringify(b));
  });

  await t.test("beide harten Einheiten in DERSELBEN Disziplin sind in Ordnung", () => {
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-20", "hit", "running"), tag("2026-08-22", "z1z2", "cycling")],
      { sport: "laufsport", level: "amateur", blockwoche: true, mehrsport: true, disziplinen: ["running", "cycling"] },
    );
    assert.equal(b.filter((x) => /Disziplinen gleichzeitig/.test(x.text)).length, 0, JSON.stringify(b));
  });
});

test("R-43-Leitplanke: keine Disziplin faellt ganz weg", async (t) => {
  await t.test("fehlt eine Disziplin komplett, ist das ein Hinweis", () => {
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-20", "z1z2", "running")],
      { sport: "laufsport", level: "amateur", blockwoche: false, mehrsport: true, disziplinen: ["running", "cycling"] },
    );
    const e = b.filter((x) => x.regel === "R-43");
    assert.equal(e.length, 1, JSON.stringify(b));
    assert.match(e[0].text, /cycling/);
    assert.equal(e[0].stufe, "hinweis");
  });

  await t.test("Erhaltungsdosis erfuellt: eine lockere Einheit reicht", () => {
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-20", "z1z2", "cycling")],
      { sport: "laufsport", level: "amateur", blockwoche: false, mehrsport: true, disziplinen: ["running", "cycling"] },
    );
    assert.equal(b.filter((x) => x.regel === "R-43").length, 0, JSON.stringify(b));
  });

  await t.test("eine LEERE Woche loest nichts aus", () => {
    // Ferien, Krankheit, Saisonpause — daraus "du vernachlaessigst das Rad" zu
    // machen waere eine Unterstellung.
    const b = pruefeMehrsportWoche([], {
      sport: "laufsport",
      level: "amateur",
      blockwoche: false,
      mehrsport: true,
      disziplinen: ["running", "cycling"],
    });
    assert.equal(b.length, 0);
  });
});

test("MX ist eine Disziplin — die Erhaltungsdosis-Pruefung war fuer den MX-Athleten blind", async (t) => {
  // SPORT_ZU_DISZIPLIN kannte mx nicht: disziplinenVon("mx", ["radsport"]) war
  // ["cycling"], R-43 konnte "keine MX-Einheit diese Woche" nie melden, und
  // die Moto-Serie selbst lief ueber watchSport "other" als "other".
  const a = { sport: "mx", level: "elite", blockwoche: false, mehrsport: true, disziplinen: disziplinenVon("mx", ["radsport"]) };
  // Wie die echten Zeilen des MX-Athleten: "<Ort> Mo", watchSport other.
  const moto = (date, sessionTyp = "hit") => tag(date, sessionTyp, "other", "Balm bei Guensberg Mo");

  await t.test("mx + radsport sind zwei Disziplinen", () => {
    assert.deepEqual(disziplinenVon("mx", ["radsport"]), ["mx", "cycling"]);
  });

  await t.test("eine Woche MIT Motos und Rad-Grundlage: keine R-43-Meldung", () => {
    const woche = [moto("2026-09-09"), moto("2026-09-12"), tag("2026-09-10", "z1z2", "cycling")];
    assert.deepEqual(pruefeMehrsportWoche(woche, a).filter((b) => b.regel === "R-43"), []);
  });

  await t.test("eine Woche OHNE Moto meldet die fehlende MX-Disziplin", () => {
    const woche = [tag("2026-09-08", "z1z2", "cycling"), tag("2026-09-10", "z1z2", "cycling")];
    const b = pruefeMehrsportWoche(woche, a).filter((x) => x.regel === "R-43");
    assert.equal(b.length, 1);
    assert.match(b[0].text, /Keine Einheit fuer mx/);
  });

  await t.test("Motos als z1z2 getippt plus eine Rad-Schwelle: R-41 sieht ZWEI Disziplinen", () => {
    // 16.4.4 Punkt 2: die Motos belegen das Kontingent, egal wie sie getippt
    // sind — die zusaetzliche Rad-Schwelle ist der zweite harte Reiz.
    const woche = [moto("2026-09-09", "z1z2"), moto("2026-09-12", "z1z2"), tag("2026-09-10", "schwelle", "cycling", "Rad-Schwelle 2x20")];
    const b = pruefeMehrsportWoche(woche, a).filter((x) => x.regel === "R-41");
    assert.equal(b.length, 1);
    assert.match(b[0].text, /2 Disziplinen gleichzeitig \(mx, cycling\)/);
  });

  await t.test("nur Motos: keine R-41-Warnung — eine Disziplin traegt den Reiz", () => {
    const woche = [moto("2026-09-09"), moto("2026-09-12"), tag("2026-09-10", "z1z2", "cycling")];
    assert.deepEqual(pruefeMehrsportWoche(woche, a).filter((b) => b.regel === "R-41"), []);
  });

  await t.test("Lauf + Rad rechnet unveraendert (Regression)", () => {
    const b = { sport: "laufsport", level: "amateur", blockwoche: false, mehrsport: true, disziplinen: disziplinenVon("laufsport", ["radsport"]) };
    const woche = [tag("2026-09-08", "schwelle", "running"), tag("2026-09-10", "z1z2", "cycling")];
    assert.deepEqual(pruefeMehrsportWoche(woche, b), []);
    // Ein Montag ist kein Moto: die Kurzform "Mo" zaehlt nur am Titelende.
    assert.deepEqual(pruefeMehrsportWoche([tag("2026-09-08", "z1z2", "running", "Mo Lauf locker"), tag("2026-09-10", "z1z2", "cycling")], b), []);
  });
});

test("MX ausserhalb einer Rennserie: die Fahrtage zaehlen zuerst, wie im Wochenvertrag", async (t) => {
  // 28.12.2026: im Kontext eines MX-Kontos ohne Motorrad bis Januar stand «Kontingent 1», «kein harter
  // Reiz im Rad» und «keine in der Hauptsportart», waehrend Wochenvertrag und Auftrag die harten
  // Einheiten auf dem Rad verlangten. Eine Anfrage, zwei Regeln.
  const fenster = (level = "amateur", wochenstunden = 8) => mxFensterFuer({ wochenstunden, level });
  const a = { sport: "mx", level: "amateur", blockwoche: false, mehrsport: true, disziplinen: ["mx", "cycling", "running"], wochenstunden: 8 };
  const regeln = (o = {}) => mehrsportRegeln({ ...a, mxFenster: fenster(), ...o });

  await t.test("der Block nennt die Zahlen aus dem Fenster und verbietet dem Rad den harten Reiz nicht", () => {
    const r = regeln();
    assert.match(r, /^## Mehrsport \(Abschnitt 4\.1\)\nDisziplinen: mx, cycling, running\.\nHarte Tage: bei Motocross zaehlen die Fahrtage zuerst, hoechstens 3 je Woche/);
    assert.match(r, /Ab 2 Fahrtagen in der Woche bleiben Rad und Lauf Grundlage\. Bei 1 Fahrtag kommt eine harte Einheit im Rad oder Lauf dazu\./);
    assert.match(r, /Ohne Fahrtag \(Winter, Bike-Pause, abgesagt\) uebernehmen Rad und Lauf die harten Einheiten, hoechstens 3 in der Woche\./);
    assert.match(regeln({ mxFenster: fenster("amateur", 4) }), /uebernehmen Rad und Lauf die harten Einheiten, hoechstens 2 in der Woche/, "unter 6 Stunden zwei");
    assert.doesNotMatch(r, /Kontingent harte Einheiten|Nur EINE Disziplin|kein harter Reiz/);
    assert.match(r, /Die MISCHUNG haelt/);
  });

  await t.test("Einsteiger bekommen zum einen Fahrtag nichts dazu", () => {
    assert.match(regeln({ level: "einsteiger", mxFenster: fenster("einsteiger") }), /Bei 1 Fahrtag bleibt es bei diesem harten Tag\. Ohne Fahrtag .* hoechstens 1 in der Woche/);
  });

  await t.test("in der Entlastungswoche ein harter Tag, egal in welcher Sportart", () => {
    const r = regeln({ hartTageMax: 1 });
    assert.match(r, /hoechstens 1 in dieser Entlastungswoche, ueber ALLE Sportarten zusammen — Fahrtag, Rad oder Lauf/);
    assert.doesNotMatch(r, /hoechstens 3|kommt eine harte Einheit/);
  });

  await t.test("harte Einheiten nur auf dem Rad sind ohne Fahrtag richtig, in der Rennserie nicht", () => {
    const woche = [tag("2026-12-29", "hit", "cycling"), tag("2026-12-31", "schwelle", "cycling"), tag("2027-01-03", "z1z2", "running")];
    const r41 = (o) => pruefeMehrsportWoche(woche, { ...a, ...o }).filter((x) => x.regel === "R-41");
    assert.deepEqual(r41({ mxFenster: fenster() }), []);
    assert.match(r41({})[0].text, /keine in der Hauptsportart \(mx\)/, "in der Serie traegt das Motorrad den Reiz");
    // Ein Fahrtag und ein Reiz auf dem Rad: genau das verlangt die Regel.
    const mitFahrtag = [tag("2026-12-29", "hit", "other", "MX-Fahrtag"), tag("2026-12-31", "schwelle", "cycling"), tag("2027-01-03", "z1z2", "running")];
    assert.deepEqual(pruefeMehrsportWoche(mitFahrtag, { ...a, mxFenster: fenster() }), []);
  });

  await t.test("die Erhaltungsdosis bleibt: fehlt eine Sportart ganz, steht das weiter da", () => {
    const b = pruefeMehrsportWoche([tag("2026-12-29", "hit", "cycling")], { ...a, mxFenster: fenster() });
    assert.deepEqual(b.map((x) => x.regel), ["R-43"]);
  });

  await t.test("Verdrahtung: nur MX, nur ausserhalb der Serie, in Block und Pruefung dasselbe", () => {
    const c = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
    assert.match(c, /const mxFenster = profile\.sport === "mx" && !serieAktiv \? mxFensterFuer\(\{ wochenstunden: profile\.weeklyGoalHours, level: zyklusLevel \}\) : null;/);
    assert.match(c, /mehrsportRegeln\(\{[\s\S]{0,120}\n\s*mxFenster,\n/);
    assert.match(c, /pruefeMehrsportWoche\([\s\S]{0,400}disziplinen, mxFenster,/);
  });
});

test("der Regelblock fuer den Prompt", async (t) => {
  await t.test("Hybrid bekommt die Ein-Disziplin-Regel — fuehrend ist die Hauptsportart, nicht der Limiter", () => {
    // Seit dem 30.11.2026: der Limiter (R-43) gilt laut Trainingsdokument nur bei Triathlon und
    // Hyrox (4.1; 16.4.9 "bisher nur Triathlon/Hyrox"). Bei Lauf + Rad stand er hier trotzdem,
    // gegen den HYBRID-Satz des Planungsprompts — und das Konto 9bb8c1ed bekam alle harten
    // Einheiten aufs Velo, obwohl Laufen die Hauptsportart war.
    const r = mehrsportRegeln({ sport: "laufsport", level: "amateur", disziplinen: ["running", "cycling"], mehrsport: true, blockwoche: false });
    assert.match(r, /Nur EINE Disziplin/);
    assert.match(r, /R-41/);
    assert.match(r, /die HAUPTSPORTART \(Laufsport\)/);
    assert.match(r, /Die weiteren \(Rad\) bleiben auf LIT\/Erhaltung und ersetzen lockere Umfaenge/);
    assert.match(r, /mind\. 1 Einheit pro Woche/);
    assert.doesNotMatch(r, /LIMITER/);
    // Radsport als Hauptsportart: dann fuehrt das Rad.
    assert.match(mehrsportRegeln({ sport: "radsport", level: "amateur", disziplinen: ["cycling", "running"], mehrsport: true, blockwoche: false }), /die HAUPTSPORTART \(Radsport\)[\s\S]*Die weiteren \(Laufen\)/);
  });

  await t.test("Hyrox behaelt den Limiter (R-43): Laufen gehoert zum Wettkampf und ist oft der Limiter", () => {
    // Review 30.11.2026: der Satz "die Hauptsportart fuehrt, die weiteren bleiben locker" verbot einem
    // Hyrox-Athleten mit Laufsport dazu jeden harten Lauf. Fuer Hyrox gilt der Wortlaut von davor.
    const r = mehrsportRegeln({ sport: "hyrox", level: "amateur", disziplinen: ["running"], mehrsport: true, blockwoche: false });
    assert.match(r, /Nur EINE Disziplin traegt den harten Reiz dieser Woche, die anderen bleiben auf LIT\/Erhaltung/);
    assert.match(r, /Verteilung nach LIMITER \(R-43\)/);
    assert.match(r, /Erhaltungsdosis/);
    assert.doesNotMatch(r, /HAUPTSPORTART/);
    assert.doesNotMatch(r, /kein harter Reiz dort/);
    // Und die Wochenpruefung meldet harte Laeufe bei Hyrox nicht als falsche Fuehrung.
    const woche = [
      { date: "2026-12-07", sessionTyp: "schwelle", watchSport: "running", title: "Lauf Schwelle" },
      { date: "2026-12-09", sessionTyp: "z1z2", watchSport: "other", title: "Stationen locker" },
    ];
    const befunde = pruefeMehrsportWoche(woche, { sport: "hyrox", level: "amateur", disziplinen: ["running"], mehrsport: true, blockwoche: false });
    assert.ok(!befunde.some((b) => /keine in der Hauptsportart/.test(b.text)), JSON.stringify(befunde));
  });

  await t.test("Triathlon bekommt stattdessen den Verteilungs-Satz", () => {
    const r = mehrsportRegeln({ sport: "triathlon", level: "amateur", disziplinen: ["running", "cycling", "swimming"], mehrsport: true, blockwoche: false });
    assert.match(r, /Ausnahme von "eine fuehrende Disziplin"/);
    assert.doesNotMatch(r, /Nur EINE Disziplin traegt/);
  });

  await t.test("KEIN erfundener Limiter — nur die Regel und die Rueckfrage (Triathlon)", () => {
    const r = mehrsportRegeln({ sport: "triathlon", level: "amateur", disziplinen: ["running", "cycling", "swimming"], mehrsport: true, blockwoche: false });
    assert.match(r, /LIMITER/);
    assert.match(r, /frag den Athleten/);
  });
});

test("R-41 Teil 3: die harten Einheiten gehoeren in die Hauptsportart (30.11.2026)", async (t) => {
  const lauf = { sport: "laufsport", level: "amateur", blockwoche: false, mehrsport: true, disziplinen: ["running", "cycling"] };

  await t.test("alle harten Einheiten auf dem Velo bei Laufen als Hauptsportart: Warnung", () => {
    // Der Vorschlag vom 30.11. (Konto 9bb8c1ed): Rad Schwelle, Rad VO2max, langer Ride mit Schwelle-Block.
    const woche = [
      tag("2026-12-09", "schwelle", "cycling", "Rad Schwelle: Über-Schwellen-Mikrointervalle"),
      tag("2026-12-11", "hit", "cycling", "Rad VO2max: klassische Intervalle"),
      tag("2026-12-12", "z1z2", "running", "Lauf locker"),
    ];
    const b = pruefeMehrsportWoche(woche, lauf).filter((x) => /Hauptsportart/.test(x.text));
    assert.equal(b.length, 1, JSON.stringify(b));
    assert.equal(b[0].regel, "R-41");
    assert.equal(b[0].stufe, "warnung");
    assert.match(b[0].text, /nur in cycling, keine in der Hauptsportart \(running\)/);
  });

  await t.test("die Hauptsportart traegt den Reiz: still", () => {
    const woche = [tag("2026-12-09", "schwelle", "running"), tag("2026-12-11", "z1z2", "cycling")];
    assert.deepEqual(pruefeMehrsportWoche(woche, lauf), []);
  });

  await t.test("eine Beschwerde sperrt die Hauptsportart: der Reiz darf aufs Rad", () => {
    const woche = [tag("2026-12-09", "schwelle", "cycling"), tag("2026-12-11", "z1z2", "cycling")];
    assert.equal(pruefeMehrsportWoche(woche, { ...lauf, hauptsportGesperrt: true }).filter((x) => /Hauptsportart/.test(x.text)).length, 0);
  });

  await t.test("eine harte Einheit ohne bestimmbare Disziplin ist kein Beleg", () => {
    const woche = [tag("2026-12-09", "hit", "other", "Hyrox-Simulation"), tag("2026-12-11", "z1z2", "cycling")];
    assert.equal(pruefeMehrsportWoche(woche, lauf).filter((x) => /Hauptsportart/.test(x.text)).length, 0);
  });

  await t.test("Triathlon verteilt — dort gibt es keine fuehrende Hauptsportart", () => {
    const woche = [tag("2026-12-09", "schwelle", "cycling"), tag("2026-12-11", "hit", "swimming")];
    const b = pruefeMehrsportWoche(woche, { ...lauf, sport: "triathlon", disziplinen: ["running", "cycling", "swimming"] });
    assert.equal(b.filter((x) => /Hauptsportart/.test(x.text)).length, 0);
  });

  await t.test("Verdrahtung: der Coach-Kontext gibt die Sperre der Hauptsportart mit", () => {
    const c = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
    assert.match(c, /const hauptsportGesperrt = beschwerdeAusnahme\(profile\.beschwerden, today, profile\.sport\)\?\.gilt\.includes\("qualitaet"\)/);
    assert.match(c, /pruefeMehrsportWoche\([\s\S]{0,400}hauptsportGesperrt, wochenstunden/);
  });
});
