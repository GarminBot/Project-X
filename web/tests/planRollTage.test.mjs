// Welche Tage der rollende Lauf anfasst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bestimmeRollTage, entscheideLaufAktion, nachNeuaufbauRollen, FENSTER_TAGE, GENAUE_TAGE } from "../lib/planRollTage.ts";

const HEUTE = "2026-08-18";
const tag = (n) => {
  const d = new Date(Date.UTC(2026, 7, 18) + n * 86_400_000);
  return d.toISOString().slice(0, 10);
};
/** Ein volles Fenster ab heute, alles ungepinnt. */
const volles = () => Array.from({ length: FENSTER_TAGE }, (_, i) => ({ date: tag(i), pinned: false }));

test("Normalfall: ein Tag faellt hinten weg, einer kommt dazu", () => {
  // Gestern gerollt, heute ist Tag 1 vergangen -> das Fenster reicht nur noch 13 Tage.
  const v = volles().slice(0, FENSTER_TAGE - 1);
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.deepEqual(r.anhaengen, [tag(13)]);
  assert.equal(r.ausbauen, tag(GENAUE_TAGE - 1));
});

test("volles Fenster: nur der Ausbau, nichts anzuhaengen", () => {
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: volles() });
  assert.deepEqual(r.anhaengen, []);
  assert.equal(r.ausbauen, tag(6));
});

test("ein vereinbarter Tag wird NIE ausgebaut", () => {
  const v = volles().map((w) => (w.date === tag(6) ? { ...w, pinned: true } : w));
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.equal(r.ausbauen, null);
  assert.match(r.grund ?? "", /vereinbart/);
});

test("mehrere ausgefallene Tage werden gedeckelt aufgeholt", () => {
  const v = volles().slice(0, 8); // fuenf Tage fehlen hinten
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v, maxAnhaengen: 3 });
  assert.deepEqual(r.anhaengen, [tag(8), tag(9), tag(10)]);
});

test("eine Luecke MITTEN im Fenster wird nachgeholt, im genauen Teil ausfuehrlich", () => {
  // Bis zum 24.10.2026 hiess dieser Test "ist kein Rollen und wird nicht
  // gefuellt" — die Luecke deckte damals die Saat zu. Seit sie nicht mehr in
  // einen Plan des Coachs laeuft, ist der Planlauf der einzige, der sie fuellt
  // (ein bewusst freier Tag ist eine Ruhetag-Zeile, keine Luecke).
  const v = volles().filter((w) => w.date !== tag(3));
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.deepEqual(r.anhaengen, [tag(3)]);
  assert.deepEqual(r.genau, [tag(3)]);
  assert.equal(r.ausbauen, tag(6));
});

test("gar kein Plan: der Roller uebernimmt nicht das ganze Fenster", () => {
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: [], maxAnhaengen: 3 });
  assert.equal(r.anhaengen.length, 3, "gedeckelt — ein leerer Plan ist ein Fall fuer den Neuaufbau");
  assert.equal(r.ausbauen, null, "es gibt nichts auszubauen, was nicht existiert");
});

test("vergangene Tage werden nie angefasst", () => {
  const v = [{ date: tag(-3), pinned: false }, ...volles()];
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.equal(r.anhaengen.every((d) => d >= HEUTE), true);
  assert.ok((r.ausbauen ?? HEUTE) >= HEUTE);
});

test("Monatswechsel: die Datumsrechnung stimmt", () => {
  const r = bestimmeRollTage({ today: "2026-08-30", vorhanden: [{ date: "2026-08-30", pinned: false }] });
  assert.equal(r.anhaengen[0], "2026-08-31");
  assert.equal(r.anhaengen[1], "2026-09-01", "ueber den Monatswechsel hinweg");
});

test("weit entfernte Wiederholungs-Termine blockieren den Horizont NICHT", () => {
  // Der echte Fall vom 18.08.: ein Wochenskelett erzeugt Social-Ride-Zeilen
  // am 02.09., 09.09. und 16.09. Vorher galt der 16.09. als letzter belegter
  // Tag — dahinter lag im Fenster keine Luecke, also wurde NIE etwas
  // angehaengt, und der Horizont wuchs nie.
  const v = volles().slice(0, FENSTER_TAGE - 2);
  v.push({ date: tag(15), pinned: false }, { date: tag(22), pinned: false }, { date: tag(29), pinned: false });
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.deepEqual(r.anhaengen, [tag(12), tag(13)], "die Luecke IM Fenster muss gefuellt werden");
});

test("ein Termin genau am Fensterrand zaehlt noch dazu", () => {
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: volles() });
  assert.deepEqual(r.anhaengen, [], "Tag 14 ist der letzte im Fenster — voll");
});

test("ein gepinnter Ausbau-Tag blockiert das Anhaengen NICHT", () => {
  // Im Vergleichslauf sah es am 20.08. und 27.08. so aus, als wuerde ein
  // gepinnter Tag den ganzen Lauf verschlucken. Nachgerechnet stimmte das
  // nicht: an beiden Tagen war das Fenster ZUSAETZLICH voll, es gab also
  // wirklich nichts zu tun. Dieser Test haelt fest, dass beides unabhaengig
  // ist — sonst repariert spaeter jemand etwas, das nie kaputt war, oder es
  // geht unbemerkt kaputt.
  const v = volles().slice(0, FENSTER_TAGE - 1).map((w) => (w.date === tag(6) ? { ...w, pinned: true } : w));
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.equal(r.ausbauen, null, "der vereinbarte Tag bleibt unangetastet");
  assert.deepEqual(r.anhaengen, [tag(13)], "angehaengt wird trotzdem");
  assert.equal(r.grund, undefined, "und der Lauf gilt nicht als uebersprungen");
});

// ── Saat ist keine Planung (24.10.2026) ─────────────────────────────────────
// Vom 25.08. bis 24.10. haengte der Lauf nie etwas an: die Saat des
// Standardplans fuellte das Ende des Fensters, bevor er drankam, und "belegt"
// hiess damals jede Zeile. Gemessen bei allen zehn Konten.
const zeile = (n, herkunft, pinned = false) => ({ date: tag(n), pinned, herkunft });
const coachTage = (von, bis) => Array.from({ length: bis - von + 1 }, (_, i) => zeile(von + i, "coach"));
const saatTage = (von, bis) => Array.from({ length: bis - von + 1 }, (_, i) => zeile(von + i, "standard"));

test("DER BEFUND VOM 24.10.: Saat am Ende zaehlt als frei und wird ersetzt", () => {
  // Alains Fenster an diesem Tag: acht Tage vom Coach, dahinter sechs Tage Saat.
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: [...coachTage(0, 7), ...saatTage(8, 13)] });
  assert.deepEqual(r.anhaengen, [tag(8), tag(9), tag(10)], "vorher [] — das Ende galt als voll");
  assert.deepEqual(r.genau, [], "alles in der zweiten Woche, also grob");
  assert.equal(r.ausbauen, tag(6), "der Ausbau laeuft wie bisher daneben");
  assert.equal(r.grund, undefined);
});

/**
 * Spielt `naechte` Laeufe nacheinander durch, wie der Pflegelauf sie macht:
 * jeder geschriebene Tag ist danach vom Coach, und es kommt KEINE Saat mehr
 * dazu (lib/plan.ts, Grenze 4 von saeeStandardplan).
 */
function spieleNaechte(start, naechte) {
  const zeilen = new Map(start.map((w) => [w.date, w]));
  const protokoll = [];
  for (let k = 0; k < naechte; k++) {
    const heute = tag(k);
    const r = bestimmeRollTage({ today: heute, vorhanden: [...zeilen.values()] });
    for (const d of [...r.anhaengen, ...(r.ausbauen ? [r.ausbauen] : [])]) {
      zeilen.set(d, { date: d, pinned: zeilen.get(d)?.pinned ?? false, herkunft: "coach" });
    }
    const fenster = Array.from({ length: FENSTER_TAGE }, (_, i) => tag(k + i));
    protokoll.push({
      r,
      saatImFenster: fenster.filter((d) => zeilen.get(d)?.herkunft === "standard").length,
      leerImFenster: fenster.filter((d) => !zeilen.has(d)).length,
    });
  }
  return protokoll;
}

test("Aufholen in hoechstens drei Naechten, danach jede Nacht ein Tag grob und einer genau", async (t) => {
  // Der schwerste Fall in Produktion: Erich, sieben Tage Saat (der ganze grobe Teil).
  const p = spieleNaechte([...coachTage(0, 6), ...saatTage(7, 13)], 30);

  await t.test("nach der dritten Nacht steht keine Saat mehr im Fenster", () => {
    assert.deepEqual(p.slice(0, 3).map((n) => n.r.anhaengen.length), [3, 3, 3], "aufholen mit dem Deckel");
    for (const n of p.slice(2)) assert.equal(n.saatImFenster, 0);
  });

  await t.test("und das Fenster ist danach jeden Tag lueckenlos", () => {
    for (const [k, n] of p.slice(3).entries()) assert.equal(n.leerImFenster, 0, `Nacht ${k + 4}`);
  });

  await t.test("ab dann genau ein Tag angehaengt (grob) und einer ausgebaut (genau)", () => {
    for (const [i, n] of p.slice(3).entries()) {
      const k = i + 3;
      assert.deepEqual(n.r.anhaengen, [tag(k + FENSTER_TAGE - 1)], `Nacht ${k + 1}: der neue letzte Tag`);
      assert.deepEqual(n.r.genau, [], `Nacht ${k + 1}: nichts nachzuholen`);
      assert.equal(n.r.ausbauen, tag(k + GENAUE_TAGE - 1), `Nacht ${k + 1}: heute+6`);
    }
  });
});

test("Standardplan (keine Phase vom Coach): der Lauf macht daraus keinen Plan des Coachs", async (t) => {
  // Nach "Zurueck zum Standardplan" oder vor dem ersten Neuaufbau. Vorher baute
  // er jede Nacht heute+6 aus und holte den Standardplan Tag fuer Tag zurueck.
  await t.test("nur Saat", () => {
    const r = bestimmeRollTage({ today: HEUTE, vorhanden: saatTage(0, 13), planVomCoach: false });
    assert.deepEqual(r.anhaengen, []);
    assert.equal(r.ausbauen, null);
    assert.match(r.grund ?? "", /Standardplan/);
  });
  await t.test("auch mit einem im Chat geaenderten Tag", () => {
    const v = [...saatTage(0, 2), zeile(3, "coach"), ...saatTage(4, 13)];
    const r = bestimmeRollTage({ today: HEUTE, vorhanden: v, planVomCoach: false });
    assert.deepEqual(r.anhaengen, [], "die Saat um den Tag herum bleibt der gewaehlte Standardplan");
    assert.equal(r.ausbauen, null);
  });
});

test("Plan des Coachs, im Fenster aber nur noch Saat: wird von vorn ersetzt, genau zuerst", () => {
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: saatTage(0, 13), planVomCoach: true });
  assert.deepEqual(r.anhaengen, [tag(0), tag(1), tag(2)]);
  assert.deepEqual(r.genau, [tag(0), tag(1), tag(2)]);
});

test("Saat vor einem vereinbarten Tag wird ersetzt, nicht als Luecke stehen gelassen", () => {
  // Social Ride am Tag 10, gepinnt — davor und danach Saat.
  const v = [...coachTage(0, 7), ...saatTage(8, 9), zeile(10, "coach", true), ...saatTage(11, 13)];
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.deepEqual(r.anhaengen, [tag(8), tag(9), tag(11)], "von vorn nach hinten, gedeckelt");
  assert.ok(!r.anhaengen.includes(tag(10)), "der vereinbarte Tag bleibt");
});

test("ein Ende im genauen Teil wird ausfuehrlich nachgeholt, nicht grob", () => {
  // Nur nach mehreren ausgefallenen Laeufen: der Plan des Coachs endet vor heute+6.
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: coachTage(0, 3) });
  assert.deepEqual(r.anhaengen, [tag(4), tag(5), tag(6)]);
  assert.deepEqual(r.genau, [tag(4), tag(5), tag(6)], "aus diesen Tagen entsteht die Uhr-Struktur");
  assert.equal(r.ausbauen, null);
});

test("heute+6 als Saat gehoert dem Anhaengen, nicht dem Ausbau", () => {
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: [...coachTage(0, 5), ...saatTage(6, 13)] });
  assert.deepEqual(r.anhaengen, [tag(6), tag(7), tag(8)]);
  assert.deepEqual(r.genau, [tag(6)]);
  assert.equal(r.ausbauen, null, "sonst stuende derselbe Tag zweimal im Auftrag");
});

test("REVIEW-BEFUND: ein fixer Termin am Fensterende laesst den Tag davor nicht offen", () => {
  // Ein Neuaufbau ueber 12 Tage (bis heute+11); normalisierePlan setzt den
  // fixen Skelett-Termin aber fuer das ganze Fenster, also auch auf heute+13.
  // heute+12 hat keine Zeile — vorher blieb er acht Naechte offen, weil er vor
  // dem letzten belegten Tag lag.
  const v = [...coachTage(0, 11), zeile(13, "coach", true)];
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.deepEqual(r.anhaengen, [tag(12)]);
  assert.deepEqual(r.genau, []);
  assert.equal(r.ausbauen, tag(6));
});

test("im Fenster bleibt nach dem Aufholen kein Tag offen, auch mit Luecken und Fix-Terminen", () => {
  // Durcheinander aus Produktion und Review: Luecke im genauen Teil, Saat,
  // vereinbarter Tag in der Saat, leerer Tag vor einem Fix-Termin.
  const start = [...coachTage(0, 2), ...coachTage(4, 7), ...saatTage(8, 9), zeile(10, "coach", true), zeile(13, "coach", true)];
  const p = spieleNaechte(start, 10);
  for (const [k, n] of p.slice(3).entries()) {
    assert.equal(n.saatImFenster, 0, `Nacht ${k + 4}: Saat`);
    assert.equal(n.leerImFenster, 0, `Nacht ${k + 4}: Luecke`);
  }
});

// ── Neuaufbau oder Rollen ───────────────────────────────────────────────────
// Der Bug war kein falscher Zweig, sondern ein FEHLENDER: "faellig, aber der
// Platz ist vergeben" traf weder den einen noch den anderen. Deshalb prueft
// dieser Block alle vier Kombinationen, nicht nur die drei bekannten.
test("entscheideLaufAktion deckt alle vier Kombinationen ab", async (t) => {
  const e = (neuaufbauFaellig, bereitsNeuAufgebaut) =>
    entscheideLaufAktion({ neuaufbauFaellig, neuaufbauErlaubt: true, bereitsNeuAufgebaut, maxProLauf: 1 });

  await t.test("nicht faellig, Platz frei -> rollen", () => {
    assert.equal(e(false, 0), "rollen");
  });

  await t.test("nicht faellig, Platz vergeben -> rollen", () => {
    // Der Normalfall ab dem zweiten Athleten eines Laufs.
    assert.equal(e(false, 1), "rollen");
  });

  await t.test("faellig, Platz frei -> neuaufbau", () => {
    assert.equal(e(true, 0), "neuaufbau");
  });

  await t.test("DER FALL, DER DURCHFIEL: faellig, Platz vergeben -> rollen", () => {
    // Vorher: weder Neuaufbau noch Rollvorgang. Der Horizont schrumpfte um
    // einen Tag, und die Tagesreservierung war fuer heute verbraucht.
    assert.equal(e(true, 1), "rollen");
  });

  await t.test("es gibt keinen fuenften Ausgang", () => {
    for (const faellig of [true, false]) {
      for (const schon of [0, 1, 2, 7]) {
        const a = entscheideLaufAktion({ neuaufbauFaellig: faellig, neuaufbauErlaubt: true, bereitsNeuAufgebaut: schon, maxProLauf: 1 });
        assert.ok(a === "neuaufbau" || a === "rollen", `${faellig}/${schon} ergab ${a}`);
      }
    }
  });

  await t.test("mit mehreren Plaetzen pro Lauf verschiebt sich nur die Grenze", () => {
    const m = (schon) => entscheideLaufAktion({ neuaufbauFaellig: true, neuaufbauErlaubt: true, bereitsNeuAufgebaut: schon, maxProLauf: 3 });
    assert.equal(m(0), "neuaufbau");
    assert.equal(m(2), "neuaufbau");
    assert.equal(m(3), "rollen");
  });
});

// ── Was der Lauf aus der Rechnung macht (lib/planRoll.ts) ───────────────────
// Der Modellaufruf laesst sich hier nicht ausfuehren; wie planRollNachbesserung
// prueft dieser Block deshalb den Code selbst, ohne Kommentare.
test("der Lauf gibt Herkunft und Phase weiter und baut den Auftrag daraus", async (t) => {
  const { readFileSync } = await import("node:fs");
  const code = readFileSync(new URL("../lib/planRoll.ts", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

  await t.test("Herkunft je Zeile und Phase des Coachs gehen in die Rechnung", () => {
    assert.match(code, /herkunft: w\.herkunft/, "ohne Herkunft gilt jede Saat-Zeile als belegt — der Befund vom 24.10.");
    assert.match(code, /planVomCoach: Boolean\(profile\.planPhaseLabel\)/);
  });

  await t.test("Tage im genauen Teil kommen ausfuehrlich, nicht im groben Auftrag", () => {
    assert.match(code, /tage\.anhaengen\.filter\(\(d\) => !tage\.genau\.includes\(d\)\)/);
    assert.match(code, /NACHHOLEN \(vollstaendiges detail/);
    assert.match(code, /date === tage\.ausbauen \|\| tage\.genau\.includes\(date\)/, "und zaehlen als ausgebaut");
  });

  await t.test("das Modell erfaehrt, wo nur ein Platzhalter stand", () => {
    assert.match(code, /w\.herkunft === "standard"/);
    assert.match(code, /Platzhalter aus dem Standard-Rhythmus\. Er ist KEINE Vorgabe des Coachs/);
  });
});

test("nach einem GESCHEITERTEN Neuaufbau wird trotzdem gerollt — sonst schrumpft der Plan jede Nacht (Audit R-2)", () => {
  // Gelungen oder im Hintergrund angestossen: das Fenster ist voll.
  assert.equal(nachNeuaufbauRollen({ ok: true, zeitImBudget: true }), false);
  assert.equal(nachNeuaufbauRollen({ ok: false, batchLaeuft: true, zeitImBudget: true }), false);
  // Ausgesetzt (Probezeit, Notbremse): das Rollen bekaeme dieselbe Absage.
  assert.equal(nachNeuaufbauRollen({ ok: false, ausgesetzt: true, zeitImBudget: true }), false);
  // Gescheitert: rollen — aber nur, solange der Lauf Zeit hat.
  assert.equal(nachNeuaufbauRollen({ ok: false, zeitImBudget: true }), true);
  assert.equal(nachNeuaufbauRollen({ ok: false, zeitImBudget: false }), false);

  // Verdrahtet: die Route kehrt im Neuaufbau-Zweig nur zurueck, wenn nicht gerollt wird,
  // und fragt die Zeit gegen dasselbe Budget wie die Schleife.
  const s = readFileSync(new URL("../app/api/cron/plan-review/route.ts", import.meta.url), "utf8");
  const zweig = s.slice(s.indexOf('if (aktion === "neuaufbau")'), s.indexOf("EINEN TAG WEITERROLLEN"));
  assert.match(zweig, /trotzdemRollen = nachNeuaufbauRollen\(\{[\s\S]{0,400}?zeitImBudget: Date\.now\(\) - startedAt <= ROLL_BUDGET_MS/);
  assert.match(zweig, /if \(!trotzdemRollen\) return;/);
  assert.equal((zweig.match(/\breturn;/g) ?? []).length, 1, "genau eine Rueckkehr im Neuaufbau-Zweig — die bedingte");
});
